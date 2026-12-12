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
      assert.ok(r.pairs.every(p => p.wins[faster] === 8));
    }
  }
});

test('한 표적의 큰 개선, 10/16, 4+7개, 순서 반전은 유지하고 5+6개부터 통과한다', () => {
  const check = (n, m, expected) => {
    const r = compare(makeBlocks(randomFrom(5), (slot, t, rep) => ({
      time: slot && t.id < [n, m][rep] ? 300 : 600
    })));
    assert.equal(r.legacy, 1);
    assert.equal(r.winner, expected);
  };
  check(1, 1, '우열 보류'); check(5, 5, '우열 보류'); check(4, 7, '우열 보류'); check(5, 6, 1);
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
