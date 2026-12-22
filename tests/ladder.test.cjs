const { test } = require('node:test');
const assert = require('node:assert/strict');
const { benchmark, ladder, randomFrom } = require('./paired-fixture.cjs');

const list = [0.4, 0.36, 0.44];
function blocks(seed, timeOf, arms = list, hitsOf = () => true) {
  return ladder.plan(arms, 12, 1, 3000, randomFrom(seed)).map((spec, i) => benchmark.scoreBlock(spec, spec.targets.map(t => {
    const hit = hitsOf(spec.slot, t, i);
    return { targetId: t.id, direction: t.direction, yaw: t.yaw, pitch: t.pitch, rad: t.rad, hit, time: timeOf(spec.slot, t, i), click: { d: hit ? 0 : 9 } };
  })));
}
const session = (seed, ...rest) => ladder.summarize(blocks(seed, ...rest)).arms;
const wobble = (seed, id) => 1 + 0.1 * Math.sin(seed * 7.3 + id * 2.9);

test('위아래 값은 게임 단위로 반올림하고, 쓸 수 없거나 차이가 너무 작은 쪽은 뺀다', () => {
  assert.deepEqual([...ladder.values(0.4, 0.001, 3, () => true)], [0.4, 0.36, 0.44]);
  assert.deepEqual([...ladder.values(0.4, 0.001, 3, v => v < 0.42)], [0.4, 0.36, null]);
  assert.deepEqual([...ladder.values(6, 1, 0, () => true)], [6, null, null]);
});

test('세 감도를 한 번씩 쓴 뒤 순서를 뒤집고, 같은 반복에서는 같은 표적을 쓴다', () => {
  for (const seed of [1, 2, 3, 4]) {
    const plan = ladder.plan(list, 12, 1, 3000, randomFrom(seed)), slots = Array.from(plan, p => p.slot);
    assert.deepEqual(slots.slice(3), slots.slice(0, 3).reverse());
    assert.deepEqual(slots.slice(0, 3).sort(), [0, 1, 2]);
    const shape = b => Array.from(b.targets, t => [t.id, t.yaw, t.pitch, t.rad].join()).sort();
    assert.deepEqual(shape(plan[0]), shape(plan[1])); assert.deepEqual(shape(plan[3]), shape(plan[5]));
    assert.notDeepEqual(shape(plan[0]), shape(plan[3]));
  }
  assert.deepEqual(Array.from(ladder.plan([0.4, 0.36, null], 12, 1, 3000, randomFrom(1)), p => p.slot).sort(), [0, 0, 1, 1]);
});

test('뒤로 갈수록 빨라지는 영향은 감도 차이로 세지 않는다', () => {
  const arms = session(3, (slot, t, i) => 600 * Math.exp(-0.05 * i));
  // 두 번의 반복을 합치면 감도마다 순서의 합이 같다
  for (const slot of [1, 2]) assert.ok(Math.abs(arms[slot].sum / arms[slot].n) < 1e-9);
});

test('세 번 모이기 전에는 판정하지 않고, 되풀이된 단축만 변경으로 본다', () => {
  const faster = seed => ({ arms: session(seed, (slot, t) => 600 * wobble(seed + slot, t.id) * (slot === 2 ? 0.88 : 1)) });
  const same = seed => ({ arms: session(seed, (slot, t) => 600 * wobble(seed + slot, t.id)) });
  assert.equal(ladder.combine([faster(1), faster(2)]).state, 'collect');
  const got = ladder.combine([faster(1), faster(2), faster(3)]);
  assert.equal(got.state, 'change'); assert.equal(got.winner, 2);
  assert.ok(got.arms[2].gain > 0.08 && got.arms[2].gain < 0.16);
  assert.equal(ladder.combine([1, 2, 3, 4, 5, 6, 7, 8].map(same)).state, 'keep');
});

test('한 번만 크게 빨랐던 기록이나 정확도를 버린 단축은 변경으로 보지 않는다', () => {
  const flat = seed => ({ arms: session(seed, () => 600) });
  const spike = { arms: session(9, slot => slot === 1 ? 400 : 600) };
  assert.notEqual(ladder.combine([flat(1), flat(2), spike]).state, 'change');
  const sloppy = seed => {
    const b = blocks(seed, slot => slot === 1 ? 480 : 600);
    for (const x of b) if (x.slot === 1) x.targets.slice(0, 3).forEach(t => { t.first = false; });
    return { arms: ladder.summarize(b).arms };
  };
  assert.notEqual(ladder.combine([1, 2, 3].map(sloppy)).state, 'change');
});

test('화면 지연, 낮은 적중, 어긋난 표적은 모으지 않는다', () => {
  assert.equal(ladder.summarize(blocks(1, () => 600), true).status, '화면 지연');
  assert.equal(ladder.summarize(blocks(1, () => 600, list, (slot, t) => slot !== 1 || t.id > 2)).status, '자료 부족');
  const bad = blocks(1, () => 600); bad[1].targets[0].yaw += 1;
  assert.equal(ladder.summarize(bad).status, '자료 부족');
  assert.equal(ladder.summarize(blocks(1, () => 600).slice(0, 5)).status, '자료 부족');
});

test('작은 쏠림은 세 번 이상 되풀이될 때만 알린다', () => {
  const t = means => ladder.tendency(means, [-0.07, 0.02]).sign;
  assert.equal(t([0.05, 0.05]), 0);
  assert.equal(t([0.05, 0.052, 0.048]), 1);
  assert.equal(t([-0.1, -0.098, -0.103]), -1);
  assert.equal(t([-0.03, -0.028, -0.033]), 0);
  assert.equal(t([0.1, -0.05, 0.06]), 0);
});
