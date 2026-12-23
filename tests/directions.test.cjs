'use strict';
const { test } = require('node:test'), assert = require('node:assert/strict');
const { directionCounts, directionStats, practiceEffect, repeatedDirections, validCounts, weakOnce } = require('../js/directions.js');
const { directionNote, effectText } = require('../js/advice.js');

const shots = (direction, n, hits, D0 = 12, extra) => Array.from({ length: n }, (_, i) => ({ direction, rad: 1, D0, click: { d: i < hits ? 0.5 : 2 }, ...extra }));
const key = { sens: 0.4, dpi: 800, yaw: 0.07, conditions: 'a' };

test('먼 표적이 많아서 낮게 나온 방향은 약하다고 하지 않는다', () => {
  // 오른쪽·왼쪽에는 맞히기 어려운 먼 표적이 몰려 있다. 같은 거리끼리는 방향 차이가 없다
  const trials = [0, 4].flatMap(d => [...shots(d, 20, 6, 40), ...shots(d, 5, 4, 6)]).concat([1, 2, 3, 5, 6, 7].flatMap(d => shots(d, 10, 8, 6)));
  const counts = directionCounts(trials), right = directionStats([counts])[0];
  assert.equal(right.n, 25); assert.equal(right.hits, 10);
  assert.ok(Math.abs(right.gap) < 1e-3);
  assert.equal(weakOnce(counts), null);
});

test('비슷한 표적에서 정말 낮은 방향을 찾고, 움직이는 표적과 끊긴 표적은 뺀다', () => {
  const trials = [...shots(0, 15, 4), ...[1, 2, 3, 4, 5, 6, 7].flatMap(d => shots(d, 10, 9)), ...shots(4, 20, 0, 12, { moving: true }), ...shots(4, 20, 0, 12, { jam: true })];
  const counts = directionCounts(trials);
  assert.equal(counts[4][0], 10); assert.equal(validCounts(counts), true);
  const weak = weakOnce(counts);
  assert.equal(weak.name, '오른쪽');
  assert.ok(Math.abs(weak.gap - (4 / 15 - 0.9)) < 1e-3);
});

test('조건이 같은 세 판부터 합치고, 조건이 다르거나 옛 기록은 섞지 않는다', () => {
  const dirs = directionCounts([...shots(3, 9, 5), ...[0, 1, 2, 4, 5, 6, 7].flatMap(d => shots(d, 12, 11))]), run = extra => ({ ...key, dirs, ...extra });
  assert.equal(repeatedDirections([]).runs, 0);
  assert.equal(repeatedDirections([run(), run()]).weak, null);
  const got = repeatedDirections([run(), run({ sens: 0.5 }), run({ conditions: 'b' }), run({ dirs: undefined }), run(), run()]);
  assert.equal(got.runs, 3); assert.equal(got.weak.name, '왼쪽 위'); assert.equal(got.weak.n, 27);
  assert.match(directionNote(got, null), /왼쪽 위 방향이 되풀이해서 약합니다\. 최근 3판의 왼쪽 위 표적 27개/);
  assert.equal(repeatedDirections(Array(12).fill(run())).runs, 8);
});

test('첫 클릭을 모두 맞히거나 표적이 없어도 셈이 깨지지 않는다', () => {
  for (const trials of [[], shots(0, 1, 1), [0, 4].flatMap(d => shots(d, 10, 10))]) {
    const counts = directionCounts(trials);
    assert.equal(validCounts(counts), true); assert.equal(weakOnce(counts), null);
  }
});

test('집중 연습 전후를 같은 조건의 측정끼리만 견준다', () => {
  const dirs = hits => directionCounts([...shots(0, 12, hits), ...[1, 2, 3, 4, 5, 6, 7].flatMap(d => shots(d, 12, 11))]);
  const run = (at, hits, extra) => ({ ...key, at, dirs: dirs(hits), ...extra }), drill = { drill: 'dir', dir: 0, sens: 0.4, dpi: 800, yaw: 0.07, sec: 60, at: 10 };
  const before = [run(1, 5), run(2, 5), run(3, 5)];
  assert.equal(practiceEffect(before, []), null);
  assert.equal(practiceEffect(before, [{ ...drill, sens: 0.5 }]), null);
  const wait = practiceEffect([...before, run(11, 11), run(12, 11, { conditions: 'b' }), run(13, 11)], [drill]);
  assert.equal(wait.ready, false); assert.equal(wait.after.runs, 2); assert.match(effectText(wait), /지금 2판/);
  const up = practiceEffect([...before, run(11, 11), run(12, 11), run(13, 11)], [drill, { ...drill, at: 12.5 }]);
  assert.equal(up.sign, 1); assert.equal(up.times, 2); assert.match(effectText(up), /-50%p에서 연습 뒤 0%p.*연습 덕분인지까지는/);
  const flat = practiceEffect([...before, run(11, 6), run(12, 5), run(13, 6)], [drill]);
  assert.equal(flat.sign, 0); assert.match(effectText(flat), /우연히도 나올 수 있는/);
  assert.match(effectText(practiceEffect([run(1, 5), run(11, 9)], [drill])), /1판뿐이라/);
});
