const { test } = require('node:test');
const assert = require('node:assert/strict');
const { benchmark, makeBlocks, randomFrom } = require('./paired-fixture.cjs');
const compare = benchmark.comparePaired;

test('두 감도 순서와 표적 순서가 바뀌어도 같은 표적을 비교한다', () => {
  for (const seed of [1, 1024]) {
    for (const faster of [0, 1]) {
      const blocks = makeBlocks(randomFrom(seed), (slot, t) => ({ time: (slot === faster ? 500 : 600) + t.id * 10 }));
      assert.notDeepEqual(Array.from(blocks[0].targets, t => t.id), Array.from(blocks[1].targets, t => t.id));
      const r = compare(blocks);
      assert.equal(r.legacy, faster);
      assert.equal(r.winner, faster);
      assert.ok(r.pairs.every(p => p.wins[faster] === 11));
    }
  }
});

test('한 표적의 큰 개선, 14/22, 6+9개, 순서 반전은 유지하고 7+8개부터 통과한다', () => {
  const check = (n, m, expected) => {
    const r = compare(makeBlocks(randomFrom(5), (slot, t, rep) => ({
      time: slot && t.id < [n, m][rep] ? 240 : 600
    })));
    assert.equal(r.legacy, 1);
    assert.equal(r.winner, expected);
  };
  check(1, 1, '우열 보류'); check(7, 7, '우열 보류'); check(6, 9, '우열 보류'); check(7, 8, 1);
  const flip = makeBlocks(randomFrom(9), (slot, t, rep) => ({ time: slot === rep ? 400 : 600 }));
  assert.equal(compare(flip).winner, '우열 보류');
});

test('같은 시간의 초탄 개선은 세고, 속도와 정확도가 엇갈리거나 2% 미만이면 보류한다', () => {
  const build = cb => compare(makeBlocks(randomFrom(42), cb));
  assert.equal(build(slot => ({ first: !!slot, time: 600 })).winner, 1);
  assert.equal(build(slot => ({ first: !slot, time: slot ? 400 : 600 })).winner, '우열 보류');
  const ties = build(slot => ({ time: slot ? 589 : 600 }));
  assert.ok(ties.pairs.every(p => p.wins[0] + p.wins[1] === 0));
});

test('무입력, 누락·중복 표적, 다른 기하, 화면 지연은 변경 근거에서 제외한다', () => {
  const build = () => makeBlocks(randomFrom(12), slot => ({ time: slot ? 400 : 600 }));
  assert.equal(compare(makeBlocks(randomFrom(3), () => ({ first: false, hit: false }))).winner, '자료 부족');
  for (const corrupt of [
    b => b.targets.pop(), b => b.targets[0].id = b.targets[1].id, b => b.targets[0].rad += 0.01,
    b => b.targets[0].pitch += 1, b => b.targets[0].ms = NaN, b => delete b.targets,
    b => b.slot = 1 - b.slot
  ]) {
    const blocks = build();
    corrupt(blocks[1]);
    assert.equal(compare(blocks).winner, '자료 부족');
  }
  assert.equal(compare(build(), true).winner, '화면 지연');
  const misses = makeBlocks(randomFrom(9), (slot, t) => ({ first: t.id !== 0, hit: t.id !== 0, time: 530 }));
  assert.equal(misses[0].targets.find(t => t.id === 0).ms, 3000);
});

test('추가 방향 여섯 곳을 나누고 양쪽 감도에 같은 거리와 크기를 배정한다', () => {
  for (let rotation = 0; rotation < 8; rotation++) {
    const plan = benchmark.comparisonPlan([0.6, 0.57], 12, 1, 3000, () => (rotation + 0.5) / 8);
    for (const slot of [0, 1]) {
      const group = plan.filter(block => block.slot === slot);
      const all = group.flatMap(block => block.targets);
      const counts = Array(8).fill(0);
      for (const block of group) {
        assert.equal(new Set(block.targets.map(t => [t.yaw,t.pitch,t.rad].join(','))).size, 11);
        for (const t of block.targets) {
          const measured = benchmark.sector(t.yaw * Math.cos(Math.PI / 15), t.pitch - 12);
          assert.equal(t.direction, measured);
          counts[measured]++;
        }
      }
      assert.deepEqual(counts.sort(), [2,2,3,3,3,3,3,3]);
      assert.equal(all.filter(t => t.rad === 1.25).length, 11);
      assert.equal(all.filter(t => t.rad === 0.75).length, 11);
    }
  }
});

test('구간에서 9/11 적중까지 비교하고 8/11부터 부족으로 표시한다', () => {
  const run = hits => compare(makeBlocks(randomFrom(42), (slot, t) => ({
    first: t.id < hits, hit: t.id < hits, time: slot ? 400 : 650
  }))).winner;
  assert.equal(run(9), 1);
  assert.equal(run(8), '자료 부족');
});
