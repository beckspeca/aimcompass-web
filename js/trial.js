// 표적 하나의 첫 움직임 측정 (화면·소리와 분리)
import { RAD, wrap180, angDist } from './util.js';
import { TUNE } from './analysis.js';
import { inK, S } from './state.js';

// 표적 하나를 재는 부분. 저장한 측정 기록을 페이지 밖에서 똑같이 다시 돌려 볼 때도 이 부분을 그대로 가져다 쓴다.
// 그래서 화면·소리와 섞지 않고, 진행 중인 측정 S에서는 yaw·pitch·mT·poll·k·bounds·jams만 읽고 쓴다.
const JAM_MS = 100;        // 화면 한 장이 이보다 오래 걸리면 그 표적은 감도 판단에서 뺀다

export function newTrial(now, cy, cp, ty, tp, rad, move, tmo) {
  return {
    t0: now, yaw0: cy, pitch0: cp, c0: Math.cos(cp * RAD), ty, tp, rad, D0: angDist(cy, cp, ty, tp), move,
    st: 0, vs: 0, peak: 0, vmin: 0, tMove: 0, lx: 0, ly: 0, lt: now, still: true, mt: -1e9, big: false,
    back: 0, turnM: null, turnT: 0, minT: 0, buf: [], primary: null, click: null, shots: 0, tmo,
    how: '', prT: 0, endT: 0, jam: false, fN: 0, fSum: 0,   // how: 첫 움직임이 끝난 것을 어떻게 알았는지 (stop 멈춤 · back 되돌아감 · re 다시 빨라짐 · hit 가는 길에 맞힘)
  };
}

// 조준점과 표적을 이번 움직임의 출발점 기준 평면 좌표(도)로 옮긴다
export const planeOf = (tr, yaw, pitch) => [wrap180(yaw - tr.yaw0) * tr.c0, pitch - tr.pitch0];

// 조준점이 표적(움직이는 표적은 그 순간의 자리)을 얼마나 지나쳤는지(+) 못 미쳤는지(-)
export function measure(tr, x, y) {
  const [gx, gy] = planeOf(tr, tr.ty, tr.tp), D = Math.hypot(gx, gy) || 1e-6, ux = gx / D, uy = gy / D, along = x * ux + y * uy;
  return { D, err: along - D, p: along / D, ux, uy, lat: Math.abs(y * ux - x * uy) };
}

// 표적을 향한 첫 움직임이 어디에서 끝났는지 찾는다.
// 끝난 것으로 보는 경우: 멈췄다 / 표적 반대쪽으로 되돌아가기 시작했다 / 덜 멈춘 채 다시 빨라졌다(고치는 움직임이 겹침)
// 속도는 화면 한 장마다가 아니라 마우스 값이 온 때를 기준으로 잰다. 마우스가 값을 보내는 간격이 화면 한 장보다 길면
// (폴링레이트가 낮은 마우스 + 주사율이 높은 모니터) 값이 안 온 장이 사이사이 끼는데, 그것을 "멈췄다"로 읽지 않기 위해서다.
function trackTrial(tr, frameNow, dt) {
  if (tr.st === 2 || dt <= 0) return;
  const [x, y] = planeOf(tr, S.yaw, S.pitch);
  const sx = x - tr.lx, sy = y - tr.ly, dist = Math.hypot(sx, sy);
  let h;
  if (dist > 0) {
    const te = S.mT > tr.lt && Math.abs(S.mT - frameNow) < 60 ? S.mT : frameNow;   // 이 값이 온 때
    h = te - tr.lt;
    if (!(h > 0)) return;   // 때가 겹친 값은 다음 값과 합쳐서 본다
    // 이 마우스가 값을 보내는 간격: 넉넉히 움직이는 중에 잇달아 온 두 값 사이의 시간으로 익히되, 낮은 화면 주사율(30~60FPS)이 폴링 간격으로 오인되지 않게 16ms로 상한을 둔다
    const big = dist >= 4 * S.k * inK(), gap = te - tr.mt;
    if (big && tr.big && gap <= 20) S.poll = Math.min(16, gap > S.poll ? gap : S.poll + (gap - S.poll) * 0.1);
    tr.mt = te; tr.big = big; tr.lt = te; tr.still = false;
  } else {
    if (!tr.still && frameNow - tr.lt < Math.min(45, 1.6 * S.poll + 1)) return;   // 다음 값이 올 때가 아직 안 됐다
    h = frameNow - tr.lt;
    if (!(h > 0)) return;
    tr.lt = frameNow; tr.still = true;
  }
  const now = tr.lt, v = dist / (h / 1000);
  tr.lx = x; tr.ly = y;
  const tau = v < tr.vs ? 15 : 22;
  tr.vs += (v - tr.vs) * (1 - Math.exp(-h / tau));
  const von = Math.max(8, 0.5 * tr.D0);
  if (tr.st === 0) {
    if (tr.vs > von) { tr.st = 1; tr.peak = tr.vmin = tr.vs; tr.tMove = now; tr.back = 0; tr.turnM = null; tr.minT = 0; tr.buf = []; }
    else if (tr.vs < 0.3 * von) {   // 쉬는 동안에는 출발점이 조준점을 따라간다 (앞 표적을 쏜 직후 손이 밀린 만큼을 뺀다)
      tr.yaw0 = S.yaw; tr.pitch0 = S.pitch; tr.c0 = Math.cos(S.pitch * RAD); tr.lx = tr.ly = 0;
    }
    return;
  }
  const m = measure(tr, x, y), da = sx * m.ux + sy * m.uy;
  if (da >= 0) { tr.back = 0; tr.turnM = m; tr.turnT = now; } else tr.back -= da;
  tr.buf.push({ t: now, m }); if (tr.buf.length > 24) tr.buf.shift();
  if (tr.vs > tr.peak) { tr.peak = tr.vmin = tr.vs; tr.minT = 0; }
  else if (tr.vs < tr.vmin) { tr.vmin = tr.vs; tr.minT = now; }
  const ready = now - tr.tMove >= 40;
  let end = null, how = '', endT = now;
  // 표적 바로 앞(반지름 1.25배 안)에서 느려져도 같은 방향으로 계속 접근 중이면 멈춤으로 보지 않는다. 실제 정지·되돌림·표적 밖 감속 정지는 그대로 분리한다.
  const near = q => !tr.move && q.p >= TUNE.GLIDE_P && q.p < 1 && q.err >= -1.25 * tr.rad && q.lat <= tr.rad;
  const quietMs = Math.max(TUNE.GLIDE_GAP, Math.min(45, 2.2 * S.poll + 5));
  const approaching = da > 0 && v >= 0.12 * tr.peak && m.p <= 1 + tr.rad / m.D && m.lat <= tr.rad && now - tr.mt < quietMs;
  if (tr.turnM && tr.back > Math.max(0.12, 0.015 * m.D)) { end = tr.turnM; how = 'back'; endT = tr.turnT; }
  else if (ready && tr.minT && tr.vmin < TUNE.RE_DIP * tr.peak && tr.vs > tr.vmin + TUNE.RE_RISE * tr.peak && tr.vs > TUNE.RE_RATIO * tr.vmin) {
    // 매끄럽게 만든 속도는 실제보다 늦게 따라오므로, 가장 느렸던 때보다 조금 앞선 자리를 첫 움직임의 끝으로 본다
    end = tr.buf[0].m; how = 're'; endT = tr.buf[0].t;
    for (const b of tr.buf) { if (b.t <= tr.minT - TUNE.LAG) { end = b.m; endT = b.t; } else break; }
    // 표적 반지름 안까지 이미 들어온 뒤의 미세 흔들림만 무시하고, 표적 밖에서 일어난 2차 교정 재가속은 그대로 첫 움직임 끝으로 분리한다
    if (!tr.move && Math.abs(end.err) <= 0.6 * tr.rad && end.lat <= tr.rad && approaching && m.p >= end.p) { end = null; tr.vmin = tr.vs; tr.minT = 0; }
  }
  else if (ready && tr.vs < 0.25 * tr.peak && (!near(m) || !approaching)) { end = m; how = 'stop'; }
  // 거리의 40%도 못 간 움직임은 보통 앞 표적을 쏜 뒤 손이 밀린 것이라 버린다. 다만 표적이 나온 뒤 반응할 만큼 지나서 출발해
  // 표적 쪽으로 곧게 간 것은 감도가 많이 낮아 덜 간 첫 움직임이다. 버리면 뒤따르는 고치는 움직임이 "정확한 첫 움직임"으로 잘못 재진다.
  if (end) {
    const short = end.p >= TUNE.SHORT_P && tr.tMove - tr.t0 >= TUNE.REACT_MS && end.lat <= TUNE.SHORT_LAT * end.p * end.D;
    if (end.p >= 0.4 || short) { tr.primary = end; tr.st = 2; tr.how = how; tr.prT = now; tr.endT = endT; } else tr.st = 0;
  }
}

// 화면 한 장만큼 표적 하나를 진행한다. flip(tr, now): 움직이는 표적이 방향을 바꿀 때가 됐을 때 부른다. 돌려주는 값: 제한 시간이 지났는가
export function stepTrial(tr, now, rawDt, dt, flip) {
  if (dt > 0 && dt < 1000) { tr.fN++; tr.fSum += dt; }
  // 손이 움직이는 도중에 화면이 크게 끊긴 표적은 눈에 보인 것과 손이 어긋났으므로 감도 판단에서 뺀다 (맞히는 것은 그대로 된다).
  // 아직 손이 출발하기 전에 끊긴 것은 첫 움직임에 영향이 없으므로 그대로 쓴다.
  if (rawDt > JAM_MS && tr.st !== 2) {
    const [jx, jy] = planeOf(tr, S.yaw, S.pitch);
    if (tr.st === 1 || Math.hypot(jx - tr.lx, jy - tr.ly) > Math.max(0.5, 0.03 * tr.D0)) { tr.st = 2; tr.primary = null; tr.jam = true; S.jams++; }
  }
  if (tr.move) {
    const m = tr.move;
    tr.ty += m.w * dt / 1000;
    if (tr.ty > S.bounds.y1 + 4) m.w = -Math.abs(m.w); else if (tr.ty < S.bounds.y0 - 4) m.w = Math.abs(m.w);
    else if (now > m.flip) flip(tr, now);
  }
  trackTrial(tr, now, dt);
  return now - tr.t0 > tr.tmo;
}

// 클릭 한 번: 그 순간 조준점이 표적 중심에서 떨어진 거리(도)와 맞았는지
export function shotAt(tr) {
  tr.shots++;
  const d = angDist(S.yaw, S.pitch, tr.ty, tr.tp), [x, y] = planeOf(tr, S.yaw, S.pitch), m = measure(tr, x, y);
  if (!tr.click) tr.click = { d, err: m.err, lat: m.lat };   // 첫 클릭 순간 조준점이 표적 중심에서 떨어진 거리(도), 진행 방향(+ 지나침) 및 옆 오차
  const hit = d <= tr.rad;
  if (hit && tr.st !== 2 && m.p >= 0.4) { tr.primary = m; tr.how = 'hit'; }
  return { d, hit, err: m.err, lat: m.lat };
}

// 끝난 표적 하나에서 라운드 판단에 쓰는 것
export const trialOut = (tr, now, hit) => ({ hit, time: now - tr.t0, D0: tr.D0, rad: tr.rad, primary: tr.primary, click: tr.click, shots: tr.shots, moving: !!tr.move, fN: tr.fN, fSum: tr.fSum });
