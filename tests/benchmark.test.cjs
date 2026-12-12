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
      assert.equal(b.n, 8);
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
  const block = (slot, first, ms, hits = 8) => ({ slot, n: 8, hits, first, ms });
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
