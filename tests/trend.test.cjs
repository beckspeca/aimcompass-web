'use strict';
const { test } = require('node:test'), assert = require('node:assert/strict');
const { usualRange, withinRun } = require('../js/trend.js');
const { changeText } = require('../js/advice.js');

const shots = (round, n, hits, D0, time) => Array.from({ length: n }, (_, i) => ({ round, rad: 1, D0, hit: true, time: time * (i % 2 ? 1.1 : 0.9), click: { d: i < hits ? 0.5 : 2 } }));

test('후반에 어려운 표적이 많아도 비슷한 표적끼리 같으면 변화가 없다고 한다', () => {
  const c = withinRun([...shots(0, 30, 24, 5, 500), ...shots(3, 10, 4, 30, 900), ...shots(5, 10, 8, 5, 500), ...shots(7, 30, 12, 30, 900)]);
  assert.ok(Math.abs(c.first) < 1e-9 && Math.abs(c.time) < 1e-9);
  assert.equal(c.firstSign, 0); assert.equal(c.timeSign, 0);
  assert.match(changeText(c), /1~4라운드\) 40개와 후반\(5~8라운드\) 40개.*뚜렷한 차이는 없습니다/);
});

test('비슷한 표적에서 정말 달라지면 방향과 크기를 알린다', () => {
  const better = withinRun([...shots(1, 30, 10, 10, 800), ...shots(6, 30, 26, 10, 640)]);
  assert.equal(better.firstSign, 1); assert.equal(better.timeSign, -1);
  assert.ok(Math.abs(better.time + 0.2) < 1e-9);
  assert.match(changeText(better), /약 53%p 높았습니다.*약 20% 짧았습니다.*몸을 풀어/);
  const worse = withinRun([...shots(1, 30, 26, 10, 640), ...shots(6, 30, 26, 10, 800)]);
  assert.match(changeText(worse), /약 25% 길었습니다.*쉬었다가/);
  const trade = withinRun([...shots(1, 30, 26, 10, 800), ...shots(6, 30, 10, 10, 640)]);
  assert.match(changeText(trade), /실력의 변화로 보기는 어렵습니다/);
});

test('겹치는 표적이 적으면 견주지 않고, 끊긴 표적은 뺀다', () => {
  assert.equal(withinRun([]), null);
  assert.equal(withinRun([...shots(0, 30, 20, 5, 500), ...shots(6, 30, 20, 40, 900)]), null);
  assert.equal(withinRun([...shots(0, 30, 20, 5, 500), ...shots(6, 30, 20, 5, 500).map(t => ({ ...t, jam: true }))]), null);
  assert.match(changeText(null), /모이지 않았습니다/);
});

test('지난 판이 셋 이상일 때만 평소 범위를 말한다', () => {
  assert.deepEqual(usualRange([], 50), { n: 0, mean: null, range: null, side: 0 });
  assert.equal(usualRange([50, 60], 99).range, null);
  const past = [50, 54, 52, 56, 53];
  assert.equal(usualRange(past, 55).side, 0); assert.equal(usualRange(past, 70).side, 1); assert.equal(usualRange(past, 40).side, -1);
  assert.equal(usualRange([...Array(20).fill(0), ...Array(10).fill(50)], 50).n, 10);
});
