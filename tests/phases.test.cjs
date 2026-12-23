'use strict';
const { test } = require('node:test'), assert = require('node:assert/strict');
const { phaseTimes } = require('../js/phases.js');
const { phaseAdvice } = require('../js/advice.js');

const shots = (n, { err = 0, finish = 100, D0 = 10, ...extra } = {}) => Array.from({ length: n }, () => ({ hit: true, rad: 1, D0, react: 200, flick: 150, time: 350 + finish, how: 'stop', primary: { D: D0, err, lat: 0 }, ...extra }));

test('세 부분의 합은 맞히는 시간과 같고, 재지 못한 표적은 뺀다', () => {
  const p = phaseTimes([...shots(15), ...shots(15, { finish: 0, how: 'hit', flick: 0, time: 380 }), ...shots(9, { react: 0 }), ...shots(9, { moving: true }), ...shots(9, { hit: false }), ...shots(9, { jam: true })]);
  assert.equal(p.n, 30);
  assert.equal(p.react + p.flick + p.finish, (450 + 380) / 2);
  assert.equal(p.extra, null);
  assert.equal(phaseTimes(shots(19)), null);
});

test('밖에서 끝난 첫 이동에 더 든 시간은 비슷한 표적끼리만 견준다', () => {
  // 먼 표적은 밖에서 끝나기 쉽고 원래 마무리도 길다
  const p = phaseTimes([...shots(20, { finish: 80 }), ...shots(5, { err: 3, finish: 180 }), ...shots(5, { D0: 40, finish: 300 }), ...shots(20, { D0: 40, err: -3, finish: 400 })]);
  assert.equal(p.outside, 0.5); assert.ok(Math.abs(p.extra - 100) < 1e-9);
  assert.match(phaseAdvice(p).text, /밖에서 끝난 표적은.*0\.10초 길었습니다/); assert.equal(phaseAdvice(p).drill, 'micro');   // 더 든 시간 50ms, 마무리 평균 240ms
  assert.equal(phaseAdvice(phaseTimes([...shots(15, { finish: 20 }), ...shots(15, { err: 3, finish: 220 })])).drill, 'prec');
  assert.equal(phaseAdvice(phaseTimes(shots(30))).drill, 'micro');
});
