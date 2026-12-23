// 시작과 이벤트 연결
import { GAMES } from './games.js';
import { $ } from './util.js';
import { TUNE, robustBias, benchmark, analyzeRound, sensLimits } from './analysis.js';
import { DEFAULT_CFG } from './rounds.js';
import { renderer, camera, arena, QL, Q, initEngine, resize, setQuality } from './engine.js';
import { G, S, el, saved } from './state.js';
import { REC, recStore, recSub, recExport, recSave } from './record.js';
import { readCfg, applyCfgToDom, syncCfgUI, buildMenu, selectGame, toMenu } from './menu.js';
import { fire } from './run.js';
import { TRK_DRILLS, trkPos, trkNew, trkAdvance, trkSummary, trkOverall, trkAdvice, startTrack } from './tracking-run.js';
import { tick, frame } from './loop.js';
import { addMouse, evTime, fsEl, onFullChange, lockFailed, pauseRun, envParts, onLockChange } from './input.js';
import { CAL, openCalib, closeCalib, calibDown, calibUp, calibDone } from './calib.js';
import { summarizeAimRun } from './dashboard.js';
import { simulate } from './simulate.js';
import { startPractice } from './practice.js';
import { showHistory } from './history.js';
import { wideValuesFor } from './ladder-run.js';
import { drawShare } from './share.js';

function boot() {
  try { initEngine(); } catch (e) {
    $('menu').querySelector('.lead').textContent = '이 브라우저에서 3D 화면(WebGL)을 켤 수 없습니다. 크롬이나 엣지의 하드웨어 가속 설정을 확인해 주세요.';
    el.btnStart.disabled = el.btnTrack.disabled = $('btnControl').disabled = $('btnLadder').disabled = el.btnPractice.disabled = true; return;
  }
  buildMenu();
  document.addEventListener('pointerlockchange', onLockChange);
  document.addEventListener('pointerlockerror', () => lockFailed(false));
  for (const n of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(n, onFullChange);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pauseRun('다른 창에 가 있는 동안 멈춰 두었습니다. 계속하면 새 표적부터 다시 나옵니다.'); });
  document.addEventListener('mousemove', e => {
    if (!G.locked) return;
    if (G.skipMove) { G.skipMove = false; return; }   // 고정이 걸린 직후의 첫 값은 튀는 일이 있어 버린다
    if (CAL.on) { if (CAL.st === 'drag') { CAL.x += e.movementX; CAL.y += e.movementY; } } else addMouse(e.movementX, e.movementY, evTime(e));
  });
  // 화면 한 장 안에 묶이기 전의 마우스 값: 표적이 떠 있는 동안 기록만 한다 (측정에는 위의 값만 쓴다)
  document.addEventListener('pointermove', e => {
    if (G.locked && !G.skipMove && !CAL.on && S && S.rec && G.phase === 'playing' && S.R && S.R.trial) recSub(e);
  });
  // 가운데·옆 단추가 스크롤이나 뒤로 가기를 일으켜 측정이 끊기지 않게 막는다
  document.addEventListener('mousedown', e => {
    if (!G.locked) return;
    if (e.button !== 0) { e.preventDefault(); return; }
    if (CAL.on) calibDown(); else fire(performance.now());
  });
  document.addEventListener('mouseup', e => {
    if (!G.locked) return;
    if (e.button !== 0) { e.preventDefault(); return; }
    if (CAL.on) calibUp();
  });
  document.addEventListener('auxclick', e => { if (G.locked) e.preventDefault(); });
  document.addEventListener('contextmenu', e => { if (G.locked) e.preventDefault(); });
  document.addEventListener('wheel', e => { if (G.locked) e.preventDefault(); }, { passive: false });
  window.addEventListener('beforeunload', e => {
    if (S && !G.sim && G.phase !== 'result' && (S.hist.length || S.R)) { e.preventDefault(); e.returnValue = ''; }   // 측정 도중에 실수로 창을 닫지 않게
  });
  G.last = performance.now();
  requestAnimationFrame(frame);
  // 자동 점검용 내부 접근. 주소에 ?debug 가 있을 때만 연다.
  if (new URLSearchParams(location.search).has('debug')) window.__aimcompass = {
    simulate, state: () => ({ phase: G.phase, prev: G.prev, locked: G.locked, rawInput: G.rawInput, inScale: G.inScale, arena: arena && arena.id, meshes: arena ? arena.group.children.length : 0, S,
      q: { mode: Q.mode, lv: Q.lv, want: Q.want, hz: Q.hz, gpu: Q.gpu, soft: Q.soft, lost: Q.lost, frozen: Q.frozen, pr: renderer.getPixelRatio(), shadow: !!(arena && arena.sun && arena.sun.castShadow) },
      ui: getComputedStyle(document.documentElement).getPropertyValue('--ui'), full: !!fsEl() }),
    viewShifted: () => !!(camera.view && camera.view.enabled), games: GAMES, selectGame, toMenu, TUNE, analyzeRound, robustBias, benchmark, sensLimits, calib: { open: openCalib, done: calibDone, close: closeCalib },
    G, Q, QL, setQuality, resize, pauseRun, addMouse, fire, tick, env: envParts, REC, recStore, recExport, recSave, recSub,
    practiceLog: (id, h) => ((saved.practice ||= {})[id] ||= []).push(h),
    startPractice, showHistory, wideValuesFor, drawShare, startTrack, trkAdvance, trkPos, trkNew, trkSummary, trkOverall, trkAdvice, TRK_DRILLS, DEFAULT_CFG, readCfg, applyCfgToDom, syncCfgUI, summarizeAimRun,
  };
}
boot();
