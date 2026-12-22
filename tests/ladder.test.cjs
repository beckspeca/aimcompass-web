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

test('넓은 비교는 쏠림을 한 번, 두 번 되돌린 감도를 쓰고, 지금과 너무 가깝거나 쓸 수 없는 쪽은 뺀다', () => {
  const at = (...a) => [...ladder.wideValues(...a)];
  assert.deepEqual(at(0.6, 0.25, 0.001, 3, () => true), [0.6, 0.48, 0.384]);
  assert.deepEqual(at(0.3, -0.2, 0.001, 3, () => true), [0.3, 0.375, 0.469]);
  assert.deepEqual(at(0.6, 0.25, 0.001, 3, v => v > 0.4), [0.6, 0.48, null]);
  assert.deepEqual(at(0.6, 0.03, 0.001, 3, () => true), [0.6, null, 0.566]);
  assert.deepEqual(at(0.6, 9, 0.001, 3, () => true), at(0.6, ladder.rules.maxExcess, 0.001, 3, () => true));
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

test('같은 감도 비교를 흔들림의 근거로 줄이고, 지연되거나 모자란 기록은 버린다', () => {
  const four = (seed, timeOf) => benchmark.comparisonPlan([0.4, 0.4], 12, 1, 3000, randomFrom(seed)).map(spec => benchmark.scoreBlock(spec, spec.targets.map(t => ({
    targetId: t.id, direction: t.direction, yaw: t.yaw, pitch: t.pitch, rad: t.rad, hit: true, time: timeOf(spec.slot, t), click: { d: 0 } }))));
  const arm = ladder.control(four(1, slot => slot ? 660 : 600));
  assert.equal(arm.n, 22); assert.ok(Math.abs(arm.sum / arm.n - Math.log(1.1)) < 1e-9);
  assert.equal(ladder.control(four(1, () => 600), true), null);
  assert.equal(ladder.control(four(1, () => 600).slice(0, 3)), null);
});

test('기록에서 되찾은 흔들림이 넣은 값과 맞고, 흔들림이 클수록 차이를 찾을 확률이 낮다', () => {
  const random = randomFrom(5), gauss = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  const row = (sd, drift, shift = 0) => { const m = shift + drift * gauss(), a = { n: 22, sum: 0, sq: 0, first: 0, diff: 7 }; for (let i = 0; i < 22; i++) { const d = m + sd * gauss(); a.sum += d; a.sq += d * d; } return a; };
  const many = (n, ...o) => Array.from({ length: n }, () => row(...o));
  assert.equal(ladder.spread(many(1, 0.2, 0), []), null);
  const calm = ladder.spread(many(100, 0.2, 0.01), []), rough = ladder.spread([], [many(100, 0.35, 0.06, -0.2), many(100, 0.35, 0.06)]);
  assert.ok(Math.abs(calm.sd - 0.2) < 0.01 && calm.drift < 0.025, JSON.stringify(calm));
  assert.ok(Math.abs(rough.sd - 0.35) < 0.015 && Math.abs(rough.drift - 0.06) < 0.015, JSON.stringify(rough));   // 한쪽이 정말 빨라도 흔들림으로 세지 않는다
  const a = ladder.power(calm, 0.08, randomFrom(1)), b = ladder.power(rough, 0.08, randomFrom(1));
  assert.ok(a[8] > 0.8 && b[8] < 0.5 && a[3] <= a[8] && a[2] === 0, `${a} / ${b}`);
});

test('작은 쏠림은 세 번 이상 되풀이될 때만 알린다', () => {
  const t = means => ladder.tendency(means, [-0.07, 0.02]).sign;
  assert.equal(t([0.05, 0.05]), 0);
  assert.equal(t([0.05, 0.052, 0.048]), 1);
  assert.equal(t([-0.1, -0.098, -0.103]), -1);
  assert.equal(t([-0.03, -0.028, -0.033]), 0);
  assert.equal(t([0.1, -0.05, 0.06]), 0);
});
