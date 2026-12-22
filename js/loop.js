// 화면 한 장마다 하는 일과 자동 화질
import { RAD, clamp, q2 } from './util.js';
import { renderer, scene, camera, QL, Q, setQuality, placeTarget, updateFx } from './engine.js';
import { sfx } from './sound.js';
import { G, S } from './state.js';
import { recQ } from './record.js';
import { settleView, spawnTarget, flipMove, closeTrial } from './run.js';
import { stepTrial } from './trial.js';
import { trkStep } from './tracking-run.js';
import { practiceStep } from './practice.js';
import { updateEnv } from './input.js';
import { updateHud } from './hud.js';

export function tick(now) {
  now = q2(now);
  const rawDt = now - G.last, dt = clamp(rawDt, 0, 100); G.last = now;
  if (S && (G.phase === 'ready' || G.phase === 'between')) settleView(dt);
  let yaw, pitch;
  if (G.phase === 'menu' || G.phase === 'result') { yaw = Math.sin(now / 7000) * 14; pitch = 3 + Math.sin(now / 9000) * 1.5; }
  else { yaw = S.yaw; pitch = S.pitch; }
  if (G.phase === 'playing') {
    if (rawDt > 0 && rawDt < 1000) { S.fps.n++; S.fps.sum += rawDt; }
    if (S.trk) { trkStep(now, dt); }
    else {
      const tr = S.R.trial;
      if (S.rec) recQ(0, now);
      if (!tr) { if (now >= S.R.spawnAt) { spawnTarget(now); updateHud(); } }   // 일시정지나 화질 변경 뒤에는 잠깐 기다렸다가 표적을 낸다
      else {
        const over = stepTrial(tr, now, rawDt, dt, flipMove);
        if (tr.move) placeTarget(0, tr.ty, tr.tp, tr.rad, now, false);
        if (over) { sfx.timeout(); closeTrial(now, false); }
      }
      if (S.practice) practiceStep(now, dt);
    }
  }
  if (!G.sim) { camera.rotation.set(pitch * RAD, -yaw * RAD, 0); updateFx(now, dt); }
}

export function frame(ts) {
  requestAnimationFrame(frame);
  if (G.sim) return;
  const raw = ts - Q.lastTs; Q.lastTs = ts;
  if (Q.probe && probeHz(raw)) return;
  tick(ts);
  if (Q.want !== Q.lv && G.phase !== 'playing') setQuality(Q.want);
  if (Q.lost) return;
  if (G.phase === 'result' && ts - Q.lastDraw < 30) return;   // 결과 화면 뒤의 배경은 천천히 그린다
  Q.lastDraw = ts;
  renderer.render(scene, camera);
  watchFps(ts, raw);
}

// 모니터 주사율 재기: 페이지를 연 직후 화면 24장 동안(0.1~0.4초) 그리기를 쉬면서 브라우저가 화면을 부르는 간격을 잰다
const HZ_LIST = [50, 60, 72, 75, 90, 100, 120, 144, 165, 180, 200, 240, 280, 300, 360, 480, 540];

function probeHz(raw) {
  const p = Q.probe;
  if (p.skip > 0) { p.skip--; return false; }
  if (raw > 0 && raw < 200) p.v.push(raw);
  if (p.v.length < 24 && !S && ++p.tries < 90) return true;
  if (p.v.length >= 8) {
    const v = p.v.slice().sort((a, b) => a - b), hz = 1000 / v[v.length >> 1];
    Q.hz = HZ_LIST.find(c => Math.abs(hz / c - 1) < 0.04) || clamp(Math.round(hz), 20, 600);
  }
  Q.probe = null; Q.hold = performance.now() + 600; updateEnv();
  return false;
}

// 측정하는 동안 화면이 모니터 주사율(120Hz를 넘으면 120 기준)의 85%보다 느린 상태가 2초 이어지면 화질을 한 단계 낮춘다
function watchFps(ts, raw) {
  if (G.phase !== 'playing') { Q.acc = Q.n = 0; return; }
  const last = Q.lv >= QL.length - 1;   // 이미 가장 낮은 단계: 더 낮추지는 않고, 낮춘 보람이 있었는지만 본다
  if (Q.mode !== 'auto' || Q.frozen || Q.want !== Q.lv || (last && !Q.base)) return;
  if (ts < Q.hold || raw > 250) { Q.acc = Q.n = 0; return; }
  Q.acc += raw; Q.n++;
  if (Q.acc < 1000) return;
  const fps = Q.n * 1000 / Q.acc; Q.acc = Q.n = 0;
  if (fps >= Math.min(Q.hz, 120) * 0.85) { Q.strikes = 0; Q.base = null; return; }
  if (++Q.strikes < 2) return;
  Q.strikes = 0;
  // 두 단계를 낮춰도 그대로면 화질 탓이 아니다(브라우저 절전, 다른 프로그램 등). 원래 단계로 돌리고 더 낮추지 않는다
  if (Q.base && Q.lv - Q.base.lv >= 2 && fps < Q.base.fps * 1.08) { Q.want = Q.base.lv; Q.frozen = true; return; }
  if (last) { Q.base = null; return; }
  if (!Q.base) Q.base = { lv: Q.lv, fps };
  Q.want = Q.lv + 1;
}
