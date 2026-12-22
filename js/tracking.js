'use strict';

// 이동 표적의 경로, 시간 가중 측정값, 구간별 결과 해석.
function createTrackingModel({ clamp, wrap180, angDist, RAD }) {
  const TRK_GRACE = 800;   // 시작 직후 조준점을 표적에 가져가는 시간(ms)은 기록하지 않는다
  const TRK_DRILLS = [
    { name: '느린 추적', desc: '천천히 좌우로 움직이는 표적을 조준점으로 계속 따라가세요.', V: 10, dur: 14000 },
    { name: '보통 추적', desc: '속도가 오르고 방향이 바뀝니다. 클릭은 필요 없습니다.', V: 20, dur: 14000 },
    { name: '빠른 추적', desc: '빠르고 갑자기 방향을 바꿉니다. 표적을 앞지르지 않게 따라가세요.', V: 32, dur: 14000 },
  ];
  const trkRad = cfg => clamp(+(1.7 * ((cfg && cfg.size) || 1)).toFixed(2), 0.6, 3);
  // 표적 위치: 서로 다른 주기의 사인 두 개를 겹쳐 방향이 불규칙하게 바뀌게 한다 (속도 최대치가 대략 V도/초)
  function trkPos(c, t) {
    const s = t / 1000;
    const A = c.V / (2 * Math.PI * (0.62 / 3.4 + 0.38 / 1.9));
    return { y: A * (0.62 * Math.sin(2 * Math.PI * s / 3.4 + c.a1) + 0.38 * Math.sin(2 * Math.PI * s / 1.9 + c.a2)), p: 3 + 2.2 * Math.sin(2 * Math.PI * s / 5.1 + c.a3) };
  }
  function trkNew(d, rad) {
    const c = { V: d.V, dur: d.dur, rad, a1: Math.random() * 6.283, a2: Math.random() * 6.283, a3: Math.random() * 6.283, t: 0, ty: 0, tp: 0, ly: 0,
      tot: 0, on: 0, off: 0, lagS: 0, lagW: 0, latS: 0, aimTravel: 0, targetTravel: 0, run: 0, best: 0, hudT: 0, hit: false, lastPitch: 3, hasMovement: false };
    const p0 = trkPos(c, 0); c.ty = p0.y; c.tp = p0.p;
    return c;
  }
  // 화면 한 장만큼 진행한다. 돌려주는 값: 이 연습 시간이 다 됐는가
  function trkAdvance(c, dt, yaw, pitch) {
    const py = c.ty;
    const elapsed = Math.min(dt, c.dur - c.t);
    c.t += elapsed;
    const pos = trkPos(c, c.t); c.ty = pos.y; c.tp = pos.p;
    const wy = wrap180(yaw), cosP = Math.cos(c.tp * RAD);
    const sampleMs = Math.min(elapsed, c.t - TRK_GRACE);
    if (sampleMs > 0) {
      if (wy !== c.ly || pitch !== c.lastPitch) c.hasMovement = true;
      const d = angDist(yaw, pitch, c.ty, c.tp), tv = (c.ty - py) * cosP / (elapsed / 1000), av = wrap180(wy - c.ly) * Math.cos(pitch * RAD) / (elapsed / 1000);
      c.tot += sampleMs; c.off += d / c.rad * sampleMs;
      c.hit = d <= c.rad;
      if (c.hit) { c.on += sampleMs; c.run += sampleMs; if (c.run > c.best) c.best = c.run; } else c.run = 0;
      if (Math.abs(tv) > 0.35 * c.V) { c.lagS += wrap180(wy - c.ty) * cosP * Math.sign(tv) * sampleMs; c.lagW += sampleMs; }
      c.latS += Math.abs(pitch - c.tp) * sampleMs;
      c.aimTravel += Math.abs(av) * sampleMs / 1000;
      c.targetTravel += Math.abs(tv) * sampleMs / 1000;
    }
    c.ly = wy; c.lastPitch = pitch;
    return c.t >= c.dur;
  }
  function trkSummary(c, d) {
    const tot = Math.max(1, c.tot);
    return { name: d.name, V: d.V, hasMovement: c.hasMovement, on: +(c.on / tot * 100).toFixed(1), off: +(c.off / tot * 100).toFixed(0), lag: c.lagW ? +(c.lagS / c.lagW).toFixed(2) : 0,
      lat: +(c.latS / tot).toFixed(2), gain: c.targetTravel ? +(c.aimTravel / c.targetTravel).toFixed(2) : 0, best: +(c.best / 1000).toFixed(1), rad: c.rad, tot, lagSum: c.lagS, lagMs: c.lagW, aimTravel: c.aimTravel, targetTravel: c.targetTravel };
  }
  function trkOverall(res) {
    const w = res.reduce((a, r) => a + r.tot, 0) || 1, avg = k => res.reduce((a, r) => a + r[k] * r.tot, 0) / w;
    const sum = key => res.reduce((total, r) => total + r[key], 0);
    const lagMs = sum('lagMs'), targetTravel = sum('targetTravel');
    return { on: +avg('on').toFixed(1), off: Math.round(avg('off')), lag: lagMs ? +(sum('lagSum') / lagMs).toFixed(2) : 0, lat: +avg('lat').toFixed(2), gain: targetTravel ? +(sum('aimTravel') / targetTravel).toFixed(2) : 0, best: Math.max(...res.map(r => r.best)), rad: res[0].rad };
  }
  // 참고용 해석. 한 번의 기록으로 감도를 바꾸라고 하지는 않는다
  function trkAdvice(o, res) {
    const out = [];
    const lagR = o.lag / o.rad;
    if (o.on >= 75) out.push('표적 위에 머문 시간이 길어요. 지금 감도에서 추적이 안정적입니다.');
    else if (o.on >= 50) out.push('표적을 절반 넘게 따라갔지만 자주 벗어납니다.');
    else out.push('표적 위에 머문 시간이 짧아요. 먼저 느린 추적부터 안정되게 맞춰 보세요.');
    if (lagR <= -0.35) out.push(`표적이 빠르게 이동할 때 조준점이 평균 ${Math.abs(o.lag).toFixed(1)}° 뒤에 머물렀어요. 방향이 바뀐 뒤 표적 중심을 다시 잡는 구간을 연습해 보세요.`);
    else if (lagR >= 0.35) out.push(`표적이 빠르게 이동할 때 조준점이 평균 ${o.lag.toFixed(1)}° 앞에 머물렀어요. 방향을 미리 짐작해 앞서가기보다 표적 중심을 보며 따라가세요.`);
    else out.push('좌우 이동 방향을 기준으로 앞이나 뒤에 치우치는 경향이 작았어요.');
    // 앞뒤 치우침은 왕복하는 동안 서로 지워지므로, 움직인 거리의 비율로 따로 본다
    if (o.gain > 0 && o.gain <= 0.88) out.push(`조준점이 좌우로 움직인 거리가 표적의 ${Math.round(o.gain * 100)}%였어요. 방향이 바뀌는 끝 구간까지 따라가지 못하고 있습니다.`);
    else if (o.gain >= 1.15) out.push(`조준점이 좌우로 움직인 거리가 표적의 ${Math.round(o.gain * 100)}%였어요. 표적을 지나쳤다가 되돌아오는 움직임이 섞여 있습니다.`);
    if (o.lat > 0.7 * o.rad) out.push('위아래로도 자주 벗어났어요. 좌우로 따라갈 때 표적의 높이가 어떻게 변하는지 살펴보세요.');
    const slow = res[0], fast = res[res.length - 1];
    if (slow && fast && slow.on - fast.on >= 35) out.push(`느린 추적(${slow.on}%)에 비해 빠른 추적(${fast.on}%)에서 크게 떨어집니다. 속도가 올라갈 때 손이 따라가는 훈련이 필요한 구간입니다.`);
    return out;
  }
  return { TRK_DRILLS, trkRad, trkPos, trkNew, trkAdvance, trkSummary, trkOverall, trkAdvice };
}
