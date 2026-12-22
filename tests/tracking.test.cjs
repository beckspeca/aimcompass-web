'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');

const RAD = Math.PI / 180, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), wrap180 = d => ((d + 180) % 360 + 360) % 360 - 180;
const angDist = (y1, p1, y2, p2) => Math.hypot(wrap180(y1 - y2) * Math.cos((p1 + p2) / 2 * RAD), p1 - p2);
const source = fs.readFileSync(path.join(__dirname, '../js/tracking.js'), 'utf8');
const T = vm.runInNewContext(source + '\ncreateTrackingModel')({ clamp, wrap180, angDist, RAD });

// aim(c, t): 시각 t(ms)의 조준 방향. 4 ms 간격으로 보통 추적을 끝까지 돌린다.
function play(aim) {
  const drill = T.TRK_DRILLS[1], c = T.trkNew(drill, 1.7);
  for (let t = 4; ; t += 4) { const a = aim(c, Math.min(t, drill.dur)); if (T.trkAdvance(c, 4, a.y, a.p)) break; }
  const s = T.trkSummary(c, drill);
  return { s, o: T.trkOverall([s]) };
}

test('표적을 그대로 따라가면 100% 머물고 앞뒤 치우침과 거리 비율이 중립이다', () => {
  const { s } = play((c, t) => T.trkPos(c, t));
  assert.equal(s.on, 100);
  assert.equal(s.lag, 0);
  assert.equal(s.gain, 1);
});

test('늦게 따라가면 뒤처짐(음수), 미리 가면 앞섬(양수)으로 기록한다', () => {
  const late = play((c, t) => T.trkPos(c, t - 100)).s, early = play((c, t) => T.trkPos(c, t + 100)).s;
  assert.ok(late.lag < -0.5 && early.lag > 0.5);
  assert.ok(Math.abs(late.lag + early.lag) < 0.2);
});

test('덜 움직이거나 더 움직인 추적은 앞뒤 치우침 없이도 거리 비율로 알려 준다', () => {
  const short = play((c, t) => { const p = T.trkPos(c, t); return { y: p.y * 0.8, p: p.p }; });
  assert.ok(Math.abs(short.s.lag) < 0.05);
  assert.equal(short.s.gain, 0.8);
  assert.ok(T.trkAdvice(short.o, [short.s]).some(line => line.includes('80%')));
  const long = play((c, t) => { const p = T.trkPos(c, t); return { y: p.y * 1.2, p: p.p }; });
  assert.ok(T.trkAdvice(long.o, [long.s]).some(line => line.includes('120%')));
  const exact = play((c, t) => T.trkPos(c, t));
  assert.ok(!T.trkAdvice(exact.o, [exact.s]).some(line => line.includes('움직인 거리')));
});

test('마우스를 움직이지 않으면 움직임 없음으로 표시한다', () => {
  assert.equal(play(() => ({ y: 0, p: 3 })).s.hasMovement, false);
});
