'use strict';
const { test } = require('node:test'), assert = require('node:assert/strict');
const { adaptRules, nextScale, settledScale } = require('../js/adaptive.js');

test('크기는 열에 일곱쯤 맞히는 곳에 머물고, 잘 쏠수록 작아진다', () => {
  let seed = 5; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const run = skill => { let s = 1, hits = 0; const scales = []; for (let i = 0; i < 4000; i++) { const hit = rnd() < 1 - Math.exp(-((s / skill) ** 2)); scales.push(s); hits += hit; s = nextScale(s, hit); } return { rate: hits / 4000, size: settledScale(scales) }; };
  const good = run(0.6), poor = run(0.9);
  for (const r of [good, poor]) assert.ok(Math.abs(r.rate - 0.7) < 0.03, String(r.rate));
  assert.ok(good.size < poor.size * 0.75);
});

test('정해 둔 범위를 벗어나지 않고, 표적이 적으면 결과를 내지 않는다', () => {
  assert.equal(nextScale(adaptRules.min, true), adaptRules.min); assert.equal(nextScale(adaptRules.max, false), adaptRules.max);
  assert.equal(settledScale(Array(adaptRules.need - 1).fill(1)), null);
  assert.ok(Math.abs(settledScale([...Array(adaptRules.skip).fill(2), ...Array(20).fill(0.5)]) - 0.5) < 1e-9);
});
