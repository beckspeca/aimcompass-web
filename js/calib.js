// DPI 확인
import { clamp } from './util.js';
import { fmtPct } from './sens.js';
import { TUNE, benchmark } from './analysis.js';
import { G, inK, el, store, saved } from './state.js';
import { REC, recStore } from './record.js';
import { updateEnv } from './input.js';

export const CAL = { on: false, st: 'idle', x: 0, y: 0, val: 0, fix: 0 };
export const CAL_TEXT = '마우스 옆에 자를 두세요. [재기 시작]을 누른 다음, 왼쪽 단추를 누른 채로 마우스를 오른쪽으로 정확히 10 cm 옮기고 단추를 떼면 됩니다.';

export function calibIdle(msg) { CAL.st = 'idle'; el.calibMsg.textContent = msg; el.btnCalibGo.hidden = false; }

export function openCalib() { CAL.on = true; CAL.fix = 0; el.calibOut.hidden = true; el.btnCalibUse.hidden = true; el.btnCalibGo.textContent = '재기 시작'; calibIdle(CAL_TEXT); syncCalibFix(); el.calib.hidden = false; }

// 원래 값을 못 받는 브라우저에서 잰 값이 입력한 DPI와 다르면 그 차이만큼 보정하는 단추를, 보정이 걸려 있으면 지우는 단추를 보여 준다
function syncCalibFix() {
  const b = el.btnCalibFix;
  if (CAL.fix) { b.hidden = false; b.textContent = `DPI는 맞음 · 이 브라우저 차이 보정하기 (×${CAL.fix.toFixed(2)})`; }
  else if (G.inScale !== 1) { b.hidden = false; b.textContent = `입력 보정 지우기 (지금 ×${G.inScale.toFixed(2)})`; }
  else b.hidden = true;
}

export function calibFix() {
  G.inScale = CAL.fix || 1; CAL.fix = 0;
  saved.inScale = G.inScale; store.save(saved);
  el.calibMsg.textContent = G.inScale === 1 ? '입력 보정을 지웠습니다.' : `이 브라우저로 들어오는 마우스 값에 ${G.inScale.toFixed(2)}를 곱해서 측정합니다. 다시 재면 입력한 DPI와 맞게 나옵니다.`;
  el.btnCalibUse.hidden = true; el.calibOut.hidden = true;
  syncCalibFix(); updateEnv();
}

export function closeCalib() { CAL.on = false; CAL.st = 'idle'; el.calib.hidden = true; if (document.pointerLockElement) document.exitPointerLock(); }

export function calibDown() { if (CAL.st === 'armed') { CAL.st = 'drag'; CAL.x = CAL.y = 0; el.calibMsg.textContent = '재는 중입니다. 10 cm 자리에서 단추를 떼세요.'; } }

export function calibUp() { if (CAL.st === 'drag') calibDone(Math.hypot(CAL.x, CAL.y)); }

export function calibDone(counts) {
  CAL.st = 'done'; CAL.fix = 0;
  if (document.pointerLockElement) document.exitPointerLock();
  el.btnCalibGo.textContent = '다시 재기';
  if (counts < 150) { calibIdle('움직임이 너무 짧았습니다. 단추를 누른 채로 10 cm를 옮겨 주세요.'); syncCalibFix(); return; }
  const soft = G.rawInput === false, k = inK(), rawDpi = counts / (10 / 2.54), dpi = rawDpi * k;
  const cur = parseFloat(el.inDpi.value), diff = (dpi / cur - 1) * 100, far = !(Math.abs(diff) <= 8);
  // 측정 기록에 함께 남긴다: 10 cm 동안 들어온 값(counts), 그것으로 계산한 DPI, 그때 DPI 칸에 있던 값
  recStore.checkStale();   // 입력을 기록하는 순간의 삭제 표식을 확인한다
  REC.cal.push({ at: new Date().toISOString(), counts: +counts.toFixed(1), dpi: +dpi.toFixed(1), input: cur > 0 ? cur : 0, raw: G.rawInput, ik: k }); if (REC.cal.length > 12) REC.cal.shift();
  recStore.save();
  CAL.val = Math.round(dpi / 10) * 10;
  if (far && soft && cur > 0) CAL.fix = +clamp(cur / rawDpi, 0.2, 5).toFixed(3);
  el.calibMsg.textContent = far
    ? (soft ? '입력한 값과 차이가 큽니다. 이 브라우저는 마우스 값을 윈도우 포인터 속도나 화면 배율을 거쳐 받아서 그럴 수 있습니다. 마우스 DPI가 입력한 값이 확실하면 [이 브라우저 차이 보정하기]를 누르세요. DPI를 모른다면 크롬이나 엣지에서 하는 편이 정확합니다.'
      : '입력한 값과 차이가 큽니다. 마우스 프로그램에서 DPI를 다시 확인하거나 한 번 더 재 보세요.')
    : '입력한 값과 맞습니다. 손으로 재는 것이라 몇 % 차이는 정상입니다.' + (soft && k !== 1 ? ` (입력 보정 ×${k.toFixed(2)} 적용 중)` : '');
  el.calibOut.innerHTML = `잰 값 <b>약 ${CAL.val} DPI</b>${cur > 0 ? ` · 입력한 ${cur} DPI와 ${fmtPct(diff, 0)} 차이` : ''}<br><small>DPI 칸은 한 바퀴 거리(cm)를 계산하고, 그 거리가 ${TUNE.CM_MIN}~${TUNE.CM_MAX} cm 안인지 보는 데 쓰입니다. DPI가 틀리면 한 바퀴 거리와 ${benchmark.studyRange.min}~${benchmark.studyRange.max} cm 구간 판단이 함께 틀어집니다.</small>`;
  el.calibOut.hidden = false; el.btnCalibGo.hidden = false; el.btnCalibUse.hidden = !far;
  syncCalibFix();
}
