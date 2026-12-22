// 마우스 입력, 전체 화면, 마우스 고정, 일시정지
import { clamp, wrap180, q2 } from './util.js';
import { canvas, QL, Q, resize, hideTargets, setPhase } from './engine.js';
import { G, CHROMIUM, RESUME_DELAY, inK, S, el, running } from './state.js';
import { recQ, recClose } from './record.js';
import { waitBox } from './run.js';
import { CAL, CAL_TEXT, calibIdle } from './calib.js';

export function addMouse(dx, dy, tEv) {
  if (!S || G.phase === 'paused' || G.phase === 'result') return;
  const k = S.k * inK();
  // 한 번에 150° 넘게 도는 값은 마우스 고정이 걸리거나 풀릴 때 끼는 튄 값으로 보고 버린다.
  // (카운트 수로 거르면 DPI가 아주 높은 마우스의 정상 움직임까지 버리게 되므로 각도로 거른다)
  if (!(Math.hypot(dx, dy) * k <= 150)) return;
  if (G.phase === 'playing') {
    tEv = q2(tEv);
    if (S.rec) recQ(1, tEv, dx, dy);
    S.yaw += dx * k;
    S.pitch = clamp(S.pitch - dy * k, -89, 89);
    if (dx || dy) S.mT = tEv;
    return;
  }
  // 라운드 시작을 기다리는 동안: 새 감도를 느껴 볼 수 있게 시선은 움직이되, 연습 구역 밖으로는 더 나가지 못한다
  const w = waitBox(), y = wrap180(S.yaw), p = S.pitch;
  S.yaw = clamp(y + dx * k, Math.min(y, w.y0), Math.max(y, w.y1));
  S.pitch = clamp(p - dy * k, Math.min(p, w.p0), Math.max(p, w.p1));
}

// 마우스 값이 온 때. 브라우저가 알려 주는 시각이 이상하면 지금 시각을 쓴다
export const evTime = e => { const t = e.timeStamp, n = performance.now(); return t > 0 && Math.abs(t - n) < 250 ? t : n; };
export const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement || null;

export function fsOk() {
  const d = document.documentElement;
  return !!(d.requestFullscreen || d.webkitRequestFullscreen) && document.fullscreenEnabled !== false && document.webkitFullscreenEnabled !== false;
}

export function enterFull() {
  if (fsEl() || !fsOk()) return;
  const d = document.documentElement;
  G.fsT = performance.now();
  try {
    const p = d.requestFullscreen ? d.requestFullscreen({ navigationUI: 'hide' }) : d.webkitRequestFullscreen();
    if (p && p.catch) p.catch(() => {});
  } catch (e) { /* 전체 화면이 안 돼도 진행에는 지장 없음 */ }
}

export function exitFull() {
  if (!fsEl()) return;
  try { const p = document.exitFullscreen ? document.exitFullscreen() : document.webkitExitFullscreen(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* 그대로 둔다 */ }
}

function syncFullBtn() { el.btnFull.hidden = !fsOk(); el.btnFull.textContent = fsEl() ? '전체 화면 끄기' : '전체 화면 켜기'; }

export function onFullChange() {
  const on = !!fsEl(), now = performance.now();
  if (on) G.fsT = now;
  syncFullBtn(); resize();
  // 전체 화면으로 바뀌는 사이에 마우스 고정이 거절되거나 풀리는 브라우저가 있다. 방금 사용자가 청한 것이면 한 번만 다시 청한다
  if (on && S && !CAL.on && now - G.wantT < 3000) setTimeout(() => {
    if (S && !G.locked && !G.relock && fsEl() && (running() || G.phase === 'paused')) { G.relock = 1; requestLock(false, true); }
  }, 250);
}

// quiet: 사용자가 누른 것이 아니라 페이지가 스스로 다시 청하는 것 (안 되면 조용히 일시정지로 둔다)
export async function requestLock(full = true, quiet = false) {
  if (G.sim) return;
  if (!canvas.requestPointerLock) { lockFailed(true); return; }
  G.quiet = quiet;
  if (!quiet) { G.wantT = performance.now(); G.relock = 0; }
  try {
    const p = canvas.requestPointerLock({ unadjustedMovement: true });
    if (full && el.optFull.checked) enterFull();   // 같은 클릭 안에서 마우스 고정을 먼저, 전체 화면을 그다음에 청한다
    if (p && p.then) { await p; G.rawInput = CHROMIUM; } else G.rawInput = false;
  } catch (err) {
    if (err && err.name === 'NotSupportedError') {
      try { const p2 = canvas.requestPointerLock(); if (p2 && p2.then) await p2; G.rawInput = false; } catch (e2) { lockFailed(false); }
    } else lockFailed(false);
  }
  updateHint(); updateEnv();
}

export function lockFailed(noApi) {
  if (CAL.on) {
    calibIdle(noApi ? '이 브라우저에서는 마우스를 화면에 고정할 수 없어 잴 수 없습니다. PC의 크롬이나 엣지에서 열어 주세요.' : '마우스를 화면에 고정하지 못했습니다. 1~2초 뒤에 [재기 시작]을 다시 눌러 주세요.');
    return;
  }
  if (!S || G.phase === 'result' || G.locked) return;
  const quiet = G.quiet; G.quiet = false;
  const msg = noApi ? '이 브라우저에서는 마우스를 화면에 고정할 수 없습니다. PC의 크롬이나 엣지에서 열어 주세요.'
    : quiet ? '' : '마우스를 화면에 고정하지 못했습니다. 잠시 뒤 [계속하기]를 다시 눌러 주세요.';
  if (G.phase !== 'paused') pauseRun(msg);
  else { if (msg) el.pauseMsg.textContent = msg; holdResume(); }
}

// 마우스 고정이 풀렸을 때, 다른 창으로 갔을 때, 그래픽 장치가 끊겼을 때 부른다
export function pauseRun(msg) {
  if (G.sim || !running()) return;
  G.prev = G.phase; setPhase('paused', performance.now());
  el.pauseMsg.textContent = msg || (S.trk ? '계속하면 멈춘 구간부터 다시 따라갑니다.' : '계속하면 새 표적부터 다시 나옵니다.');
  el.btnPracticeEnd.hidden = !(S.practice && S.R && S.R.trials.length);
  el.pause.hidden = false;
  syncFullBtn();
  if (document.pointerLockElement) document.exitPointerLock();
  holdResume();
}

// 크롬은 Esc로 고정을 푼 뒤 1.25초 동안 다시 고정하는 것을 막는다. 그동안은 [계속하기]를 누를 수 없게 해 둔다
function holdResume() {
  clearTimeout(G.resumeTimer);
  const wait = G.unlockT + 1300 - performance.now();
  const open = () => { el.btnResume.disabled = false; if (!el.pause.hidden) { try { el.btnResume.focus({ preventScroll: true }); } catch (e) { /* 초점을 못 줘도 지장 없음 */ } } };
  if (wait > 0) { el.btnResume.disabled = true; G.resumeTimer = setTimeout(open, wait); } else open();
}

function resumeRun(now) {
  clearTimeout(G.resumeTimer); el.btnResume.disabled = false;
  setPhase(G.prev, now); el.pause.hidden = true;
  if (S.trk && S.trk.cur) { G.last = now; S.trk.cur.run = 0; }
  if (G.phase === 'playing' && S.R) {   // 멈췄던 표적은 버리고, 손을 다시 올릴 틈을 준 뒤 새로 낸다
    if (S.R.trial) recClose(S.R.trial, now, false, true);
    S.R.trial = null; hideTargets(); S.R.spawnAt = now + RESUME_DELAY;
  }
  Q.hold = now + 1200;
}

// 처음 화면 아래에 이 PC에서 알아낸 환경을 한 줄로 보여 준다
export function envParts() {
  const dpr = window.devicePixelRatio || 1, a = [`화면 ${Math.round(window.innerWidth * dpr)}×${Math.round(window.innerHeight * dpr)}`];
  if (Math.abs(dpr - 1) > 0.01) a.push(`배율 ${Math.round(dpr * 100)}%`);
  a.push(Q.probe ? '주사율 재는 중' : `주사율 약 ${Q.hz}Hz`);
  a.push(`화질 ${QL[Q.lv].name}${Q.mode === 'auto' ? '(자동)' : ''}`);
  if (Q.soft) a.push('그래픽 가속 꺼짐');
  if (G.rawInput != null) a.push(G.rawInput ? '마우스 원래 값 사용' : '마우스 값이 윈도우 설정을 거침' + (G.inScale !== 1 ? ` (보정 ×${G.inScale.toFixed(2)})` : ''));
  return a;
}

export function updateEnv() { if (el.envInfo) el.envInfo.textContent = '이 PC · ' + envParts().join(' · '); }

function updateHint() {
  el.hudHint.textContent = G.rawInput !== false ? 'Esc 일시정지'
    : CHROMIUM ? 'Esc 일시정지 · 윈도우 마우스 설정의 "포인터 정확도 향상"을 끄면 더 정확합니다'
    : 'Esc 일시정지 · 이 브라우저는 마우스 값이 윈도우 설정을 거쳐 들어옵니다. 크롬이나 엣지에서 하면 더 정확합니다';
}

export function onLockChange() {
  G.locked = document.pointerLockElement === canvas;
  const now = performance.now();
  if (G.locked) { G.skipMove = true; G.quiet = false; } else G.unlockT = now;
  if (CAL.on) {
    if (G.locked) { CAL.st = 'armed'; el.btnCalibGo.hidden = true; el.calibMsg.textContent = '왼쪽 단추를 누른 채로 마우스를 오른쪽으로 정확히 10 cm 옮긴 뒤 단추를 떼세요. (Esc: 취소)'; }
    else if (CAL.st !== 'done' && CAL.st !== 'idle') calibIdle(CAL_TEXT);
    return;
  }
  if (G.locked) { if (S && G.phase === 'paused') resumeRun(now); return; }
  if (G.phase === 'paused') { holdResume(); return; }
  if (!running()) return;
  // 전체 화면으로 바뀐 직후에 브라우저가 마우스 고정을 푸는 경우가 있다(사용자가 Esc를 누른 것이 아님). 한 번은 조용히 다시 건다
  if (fsEl() && now - G.fsT < 1500 && now - G.wantT < 4000 && !G.relock) {
    G.relock = 1; requestLock(false, true);
    setTimeout(() => { if (!G.locked) pauseRun(); }, 800);
    return;
  }
  pauseRun();
}
