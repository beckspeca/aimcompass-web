// 여러 모듈이 함께 쓰는 진행 상태와 화면 요소
import { $ } from './util.js';

export const G = { phase: 'menu', prev: null, phaseT: 0, sim: false, locked: false, rawInput: null, last: 0, soundOn: true, gameId: 'valorant',
  inScale: 1, fsT: -1e9, unlockT: -1e9, wantT: -1e9, relock: 0, quiet: false, skipMove: false, resumeTimer: 0 };

// 마우스의 원래 값(윈도우 포인터 속도·가속을 거치지 않은 값)은 크롬 계열 브라우저에서만 확실히 받는다
export const CHROMIUM = /Chrom(e|ium)\//.test(navigator.userAgent);
export const RESUME_DELAY = 700;  // 일시정지에서 돌아온 뒤 표적이 다시 나오기까지

// 원래 값을 못 받는 브라우저에서, DPI 확인으로 구한 보정 배율
export const inK = () => G.rawInput === false ? G.inScale : 1;
export let S = null;   // 진행 중인 측정
export const setS = v => { S = v; };

// 화면에 표시하고 기록에 남기는 판 번호
export const APP_REV = '6.22';

// id 로 찾아 둔 화면 요소
export const el = {};
for (const id of ['crosshair', 'hud', 'hudSens', 'hudCm', 'hudRound', 'hudPips', 'hudCount', 'hudCountLabel', 'hudAcc', 'hudHint', 'card', 'menu', 'games', 'inDpi', 'inSens', 'inFov', 'fovFixed', 'rowFov', 'rowYaw', 'inYaw', 'lblSens', 'derived', 'menuError', 'btnStart', 'btnTrack', 'optSound', 'optFull', 'rowFull', 'optQual', 'envInfo', 'menuRec', 'btnMenuRecSave', 'btnMenuRecClear', 'menuRecMsg', 'btnCalib', 'calib', 'calibMsg', 'calibOut', 'btnCalibGo', 'btnCalibUse', 'btnCalibFix', 'btnCalibClose', 'previewTag', 'pause', 'pauseMsg', 'btnResume', 'btnFull', 'btnQuit', 'btnPractice', 'btnPracticeEnd', 'practiceBox', 'practiceDrill', 'practiceDir', 'practiceDirRow', 'practiceAdapt', 'practiceLen', 'btnPracticeGo', 'btnPracticeClose', 'result', 'resultSheet', 'cfgBadge', 'btnCfgReset', 'cfgSize', 'cfgDist', 'cfgCount', 'cfgStyle', 'cfgSpeed', 'cfgTune', 'cfgChShape', 'cfgChColor', 'cfgTColor', 'chMini', 'cfgSummary', 'rulerZone', 'rulerMark', 'rulerTicks', 'startMeta', 'session', 'touchNote']) el[id] = $(id);

// 설정과 요약 기록 (localStorage). 이름을 AimCompass로 통일하기 전의 키(aimfit.*)를 그대로 써야 지난 기록이 이어진다
export const store = {
  load() { try { return JSON.parse(localStorage.getItem('aimfit.v1')) || {}; } catch (e) { return {}; } },
  save(d) { if (G.sim) return; try { localStorage.setItem('aimfit.v1', JSON.stringify(d)); } catch (e) { /* 저장이 막혀 있어도 그냥 진행 */ } },
};
export const saved = store.load();
// 창을 둘 이상 열어 두면 저장할 때마다 전체를 덮어쓴다. 다른 창이 저장한 내용을 바로 받아 두어야 그 창의 기록을 지우지 않는다
export function adoptSaved(text) {
  let next; try { next = JSON.parse(text); } catch (e) { return false; }
  if (!next || typeof next !== 'object' || Array.isArray(next)) return false;
  for (const k of Object.keys(saved)) if (!(k in next)) delete saved[k];
  Object.assign(saved, next);
  return true;
}

export const running = () => !!S && (G.phase === 'ready' || G.phase === 'playing' || G.phase === 'between');
