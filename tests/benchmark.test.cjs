const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = readFileSync(path.join(__dirname, '../js/benchmark.js'), 'utf8');
const { sector, directionProfile, comparisonPlan, scoreBlock, compareBlocks } =
  vm.runInNewContext(source + '\ncreateAimBenchmark(-0.07, 0.02)');

test('각 방향의 화면 좌표를 같은 구간에 분류한다', () => {
  for (let i = 0; i < 8; i++) {
    for (const offset of [-0.3, 0, 0.3]) {
      const angle = i * Math.PI / 4 + offset;
      assert.equal(sector(Math.cos(angle), Math.sin(angle)), i);
    }
  }
});

test('반복된 방향 차이와 표본 부족을 구분하고 이동·끊김을 제외한다', () => {
  const trial = (direction, bias) => ({ direction, rad: 1, primary: { D: 10, err: 10 * bias } });
  const profile = directionProfile([
    trial(0, 0.12), trial(0, 0.06), trial(0, 0.08),
    ...Array(3).fill(trial(4, -0.12)), ...Array(2).fill(trial(2, 0.2)),
    { ...trial(4, 0), moving: true }, { ...trial(4, 0), jam: true },
    { direction: 0, rad: 1, click: { d: 0.4 } },
  ]);
  assert.equal(profile[0].targets, 4);
  assert.equal(profile[0].firstHits, 1);
  assert.equal(profile[0].median, 0.08);
  assert.equal(profile[0].sign, 1);
  assert.equal(profile[4].n, 3);
  assert.equal(profile[4].sign, -1);
  assert.equal(profile[2].median, null);
  assert.equal(profile[2].sign, 0);
});

test('두 후보의 과제 구성은 같고 두 번째 쌍의 감도 순서는 뒤집힌다', () => {
  for (const seed of [0.12, 0.81]) {
    const plan = comparisonPlan([0.5, 0.6], 12, 1, 3000, () => seed);
    const slots = Array.from(plan, p => p.slot);
    assert.deepEqual(slots, seed < 0.5 ? [0, 1, 1, 0] : [1, 0, 0, 1]);
    const geometry = b => Array.from(b.targets, t => JSON.stringify(t)).sort();
    assert.deepEqual(geometry(plan[0]), geometry(plan[1]));
    assert.deepEqual(geometry(plan[2]), geometry(plan[3]));
    assert.notDeepEqual(geometry(plan[0]), geometry(plan[2]));
    for (const b of plan) {
      assert.equal(b.n, 11);
      assert.equal(new Set(b.targets.map(t => sector(t.yaw * Math.cos(Math.PI / 15), t.pitch - 12))).size, 8);
    }
  }
});

test('클릭하지 않은 표적을 명중률 분모와 평균 소요 시간에 반영한다', () => {
  const block = scoreBlock({ slot: 0, timeout: 3000 }, [
    { hit: true, time: 400, rad: 1, click: { d: 0.5 } }, { hit: false, time: 3015, rad: 1 },
  ]);
  assert.equal(block.ms, 1700);
  assert.equal(block.first, 1);
  assert.equal(block.n, 2);
});

test('반복 우세, 속도와 정확도 엇갈림, 동률, 저적중, 순서 효과를 구분한다', () => {
  const block = (slot, first, ms, hits = 11) => ({ slot, n: 11, hits, first, ms });
  const a = block(0, 6, 700), b = block(1, 6, 760);
  assert.equal(compareBlocks([a, b, b, a]), 0);
  assert.equal(compareBlocks([b, a, a, b]), 0);
  const faster = block(1, 5, 650);
  assert.equal(compareBlocks([a, faster, faster, a]), '우열 보류');
  assert.equal(compareBlocks([a, { ...a, slot: 1 }, b, a]), '우열 보류');
  assert.equal(compareBlocks([a, b, block(1, 7, 600), a]), '우열 보류');
  assert.equal(compareBlocks([a, b, block(1, 3, 600, 3), a]), '자료 부족');
  assert.equal(compareBlocks([]), '자료 부족');
});

const { assessBaseline, candidateValue, decide } = vm.runInNewContext(source + '\ncreateAimBenchmark(-0.07, 0.02)');
const trial = (direction, error, hit = true) => ({ direction, hit, rad: 1, primary: { D: 10, err: 10 * error } });
function round(round, error, n = 16) {
  return { round, fps: 100, trials: Array.from({ length: n }, (_, i) => trial(i % 8, error)) };
}
const baseline = (error, n = 16) => [1, 2, 7].map(r => round(r, error, n));
const candidate = (e, strength = 1, start = 0.6) => candidateValue(start, e, strength, 0.001, 3, [0.1, 20]);
const block = (slot, ms, first = 9, hits = 11) => ({ slot, n: 11, ms, first, hits });

test('지나침과 못 미침에서 각각 반대쪽 후보를 만들고 후보의 두 번 우세 후에만 권장한다', () => {
  for (const [error, value] of [[0.18, 0.57], [-0.18, 0.63]]) {
    const evidence = assessBaseline(baseline(error)), proposed = candidate(evidence, 1.2);
    assert.equal(evidence.supporting, 8);
    assert.equal(proposed, value);
    const verdict = blocks => decide(evidence, 0.6, proposed, blocks && compareBlocks(blocks));
    const a = block(0, 600), b = block(1, 500);
    assert.equal(verdict(null).value, 0.6);
    assert.equal(verdict([a,b,b,a]).status, '변경 권장');
    assert.equal(verdict([a,b,b,a]).value, value);
    assert.equal(verdict([b,a,a,b]).value, value);
    assert.equal(verdict([a,b,block(1,700),a]).status, '유지');
    assert.equal(verdict([a,b,block(1,400,5,5),a]).status, '데이터 부족');
    assert.equal(verdict([a,block(1,550,8,9),block(1,550,8,9),a]).status, '유지');
    assert.equal(decide(evidence, 0.6, proposed, '화면 지연').status, '데이터 부족');
  }
});

test('허용 범위, 0을 포함하는 구간, 라운드 간 반전, 한 방향만 다른 경우에는 유지한다', () => {
  for (const rounds of [baseline(0), baseline(0.041), [round(1, 0), round(7, 0.16)], [round(1, 0.35), round(2, -0.11), round(7, 0.2)]]) {
    const e = assessBaseline(rounds);
    assert.equal(e.status, '유지');
    assert.equal(candidate(e), null);
  }
  const noisy = assessBaseline([round(1, 0), round(7, 0.16)]);
  assert.ok(noisy.interval[0] < 0 && noisy.interval[1] > 0);
  const opposite = baseline(0.22).map(r => ({ ...r, trials: r.trials.map(t => t.direction === 4 ? trial(4,-0.2) : t) }));
  assert.equal(assessBaseline(opposite).conflict, true);
  assert.equal(candidate(assessBaseline(opposite)), null);
});

test('전체 적중률, 마지막 라운드, 표본·방향 하한을 확인하고 워밍업·이동·지연을 제외한다', () => {
  const input = baseline(0.2);
  const onlyTwoHits = r => ({ ...r, trials: r.trials.map((t,i) => ({ ...t, hit: i < 2 })) });
  const noPrimary = r => ({ ...r, trials: r.trials.map(t => ({ ...t, primary: null })) });
  for (const rows of [
    input.map(onlyTwoHits), input.map(noPrimary), [round(7,0.2)], [round(1,0.2,7), round(7,0.2,7)],
    input.map(r => ({ ...r, trials: r.trials.map(t => ({ ...t, direction:t.direction % 3 })) })),
    input.map(r => ({ ...r, trials: r.trials.map(t => ({ ...t, moving:true })) })),
    input.map(r => ({ ...r, trials: r.trials.map((t,i) => ({ ...t, jam:i < 4 })) })),
    [ ...input.slice(0,2), { ...input[2], fps:44 } ],
    [ ...input, ...[3,4,5,6].map(n => onlyTwoHits(round(n,0.2))) ],
    [round(0,0.2),round(7,0.2)]
  ]) assert.equal(assessBaseline(rows).status, '데이터 부족');
});

test('방향별 표본이 서로 다른 라운드에 걸쳐 반복돼야 하고 4방향·75% 경계는 포함한다', () => {
  const make = r => ({ round:r, fps:120, trials: Array.from({length:8}, (_,i) => trial(i % 4, (r === 1 ? i < 2 : i >= 2 && i < 4) ? 0 : 0.25)).concat(trial(4, 0.25), trial(5, 0.25)) });
  const e = assessBaseline([make(1), make(7)]);
  assert.equal(e.sign, 1);
  assert.equal(e.supporting, 4);
  const single = [round(1,0.2),round(7,0.2)].map((r,i) => ({ ...r, trials:r.trials.map(t => ({ ...t, direction: (t.direction % 4) + i*4 })) }));
  assert.equal(assessBaseline(single).status, '데이터 부족');
});

test('사용 강도·게임 단위·측정 한계까지 적용한 실제 후보는 오차 크기에 맞는 상한 이내다', () => {
  for (const start of [0.101,0.111,0.6,0.617,1.001,19.999]) {
    for (const [err, cap] of [[-0.3,0.10],[0.3,0.10],[-0.19,0.05],[0.19,0.05]]) {
      const e = assessBaseline(baseline(err)), got = candidate(e,2,start);
      if (got != null) assert.ok(got >= start * (1 - cap) - 1e-12 && got <= start * (1 + cap) + 1e-12);
      assert.equal(candidate(e,0,start),null);
    }
  }
  assert.equal(candidateValue(1,assessBaseline(baseline(0.2)),1,1,0,[1,10]),null);
});

test('평균 오차 20%부터 후보 상한이 5%에서 10%로 넓어진다', () => {
  assert.equal(candidate(assessBaseline(baseline(0.19)), 2), 0.57);
  assert.equal(candidate(assessBaseline(baseline(0.2)), 2), 0.54);
  assert.equal(candidate(assessBaseline(baseline(-0.3)), 2), 0.66);
  assert.equal(candidate(assessBaseline(baseline(0.3)), 0.5), 0.555);
  assert.equal(candidate(assessBaseline(baseline(0.3)), 1), 0.54);
});

test('정지 표적 적중 20개와 라운드당 유효 움직임 7개의 경계를 확인한다', () => {
  const enough = [round(1, 0.25, 10), round(7, 0.25, 10)];
  for (const r of enough) r.trials.forEach((t, i) => { t.direction = i % 4; });
  assert.equal(assessBaseline(enough).sign, 1);
  enough[0].trials[0].hit = false;
  assert.equal(assessBaseline(enough).status, '데이터 부족');
  const last = round(7, 0.25, 8);
  last.trials[0].primary = null;
  assert.equal(assessBaseline([round(1, 0.25), last]).sign, 1);
  last.trials[1].primary = null;
  assert.equal(assessBaseline([round(1, 0.25), last]).status, '데이터 부족');
});

test('후보가 20~80 cm 구간을 벗어나거나 더 멀어지면 비교하지 않는다', () => {
  const { withinStudyRange, rangeNote, studyRange } = vm.runInNewContext(source + '\ncreateAimBenchmark(-0.07, 0.02)');
  assert.deepEqual([studyRange.min, studyRange.max], [20, 80]);
  assert.deepEqual([rangeNote(19.9), rangeNote(20), rangeNote(80), rangeNote(80.1)], ['fast', 'inside', 'inside', 'slow']);
  assert.equal(withinStudyRange(40, 44), true);    // 구간 안에서 이동
  assert.equal(withinStudyRange(21, 19.5), false); // 안에서 밖으로
  assert.equal(withinStudyRange(78, 82), false);
  assert.equal(withinStudyRange(18, 19), true);    // 밖에서 구간 쪽으로
  assert.equal(withinStudyRange(18, 17), false);   // 밖에서 더 멀리
  assert.equal(withinStudyRange(90, 86), true);
  assert.equal(withinStudyRange(90, 95), false);
  assert.equal(withinStudyRange(18, 21), true);
});

// 좌우 표적이 대부분인 배치: 오른쪽·왼쪽 8개씩, 대각선 둘에 3개씩
const sideRound = (r, errOf) => ({ round: r, fps: 100, trials: [0,0,0,0,0,0,0,0,4,4,4,4,4,4,4,4,1,1,1,3,3,3].map((d, i) => trial(d, errOf(d, i))) });
const horizontal = { horizontal: true };

test('좌우 배치에서는 양쪽 절반이 모두 같은 쏠림일 때만 후보를 만든다', () => {
  // 대각선 방향이 표를 못 채워도(3개 중 1개가 범위 안) 양쪽 절반의 쏠림이 분명하면 후보가 된다
  const noisyDiagonals = [1, 2, 7].map(r => sideRound(r, (d, i) => d % 2 ? (i % 3 ? 0.12 : 0.02) : 0.1));
  assert.equal(assessBaseline(noisyDiagonals).sign, 0);
  const e = assessBaseline(noisyDiagonals, horizontal);
  assert.equal(e.halves, 2);
  assert.equal(e.sign, 1);
  // 오른쪽으로 갈 때만 지나치는 손버릇은 라운드 평균이 범위를 벗어나도 감도 문제로 보지 않는다
  const lean = [1, 2, 7].map(r => sideRound(r, d => d === 4 || d === 3 ? 0 : 0.25));
  const one = assessBaseline(lean, horizontal);
  assert.equal(one.halves, 1);
  assert.equal(one.sign, 0);
  assert.equal(assessBaseline([1, 2, 7].map(r => sideRound(r, () => 0)), horizontal).sign, 0);
});
