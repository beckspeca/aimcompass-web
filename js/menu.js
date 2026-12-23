// 처음 화면과 입력값
import { GAMES, gameById } from './games.js';
import { clamp, $ } from './util.js';
import { cm360 } from './sens.js';
import { TUNE, benchmark, ladder, sensLimits, rangeText } from './analysis.js';
import { DEFAULT_CFG, normCfg, isDefaultCfg, makeCrosshairUrl, roundsFor, targetColorOf } from './rounds.js';
import { Q, setQuality, setFov, setTargetColor, placeTarget, setPhase } from './engine.js';
import { buildArena } from './arenas.js';
import { G, setS, APP_REV, el, store, saved, adoptSaved } from './state.js';
import { recStore, syncMenuRec, recSaveWhenReady } from './record.js';
import { startRun } from './run.js';
import { changedAt, menuNext } from './advice.js';
import { ladderChoice } from './ladder-run.js';
import { startTrack } from './tracking-run.js';
import { fsEl, fsOk, enterFull, exitFull, requestLock } from './input.js';
import { CAL, openCalib, calibFix, closeCalib } from './calib.js';
import { DRILLS, closePractice, finishPractice, openPractice, startPractice, syncPracticeDir } from './practice.js';
import { DIR_NAMES } from './directions.js';
import { showHistory } from './history.js';

export function readCfg() {
  if (!el.cfgSize) return { ...DEFAULT_CFG };
  return normCfg({
    size: el.cfgSize.value, dist: el.cfgDist.value, count: el.cfgCount.value,
    style: el.cfgStyle.value, speed: el.cfgSpeed.value, tune: el.cfgTune.value,
    chShape: el.cfgChShape.value, chColor: el.cfgChColor.value, tColor: el.cfgTColor.value,
  });
}

export function applyCfgToDom(cfg) {
  const c = normCfg(cfg);
  if (!el.cfgSize) return c;
  el.cfgSize.value = String(c.size);
  el.cfgDist.value = String(c.dist);
  el.cfgCount.value = String(c.count);
  el.cfgStyle.value = c.style;
  el.cfgSpeed.value = String(c.speed);
  el.cfgTune.value = String(c.tune);
  el.cfgChShape.value = c.chShape;
  el.cfgChColor.value = c.chColor;
  el.cfgTColor.value = c.tColor;
  return c;
}

export function syncCfgUI(saveIt = false) {
  const c = readCfg(), g = gameById(G.gameId || 'valorant');
  const chUrl = makeCrosshairUrl(c.chShape, c.chColor);
  document.documentElement.style.setProperty('--ch-bg', chUrl);
  if (el.chMini) el.chMini.style.backgroundImage = chUrl;
  setTargetColor(targetColorOf(g, c));
  const rds = roundsFor(g.style, c), totN = rds.reduce((a, r) => a + r.n, 0);
  const def = isDefaultCfg(c);
  if (el.cfgBadge) el.cfgBadge.textContent = def ? '표준' : '맞춤 설정';
  if (el.startMeta) el.startMeta.textContent = `${rds.length}라운드 · 표적 ${totN}개 · 약 ${c.count < 1 ? 3 : c.count > 1 ? 5 : 4}분`;
  if (el.session) el.session.innerHTML = rds.map(r => `<li><b>${r.name}</b><span>${r.n}</span></li>`).join('');
  const tuneTxt = c.tune === 0 ? '감도 고정(에임 측정)' : c.tune === 1 ? '표준 후보 폭 (최대 5%, 큰 오차는 10%)' : `후보 폭 가중치 ${Math.round(c.tune * 100)}%`;
  const styleMap = { auto: '게임 기본 배치', tactical: '수평 헤드라인', mobile: '입체·대각 기동', micro: '미세·근접 집중', flick: '넓은 플릭 집중' };
  if (el.cfgSummary) el.cfgSummary.innerHTML = `크기 ${Math.round(c.size * 100)}% · 거리 ${Math.round(c.dist * 100)}% · ${styleMap[c.style] || '기본'} · ${tuneTxt}`;
  if (G.phase === 'menu') {
    const now = performance.now();
    [[-13, 3, 1.5 * c.size], [7, 6, 1.0 * c.size], [21, 2, 1.8 * c.size]].forEach((p, i) => placeTarget(i, p[0], p[1], clamp(p[2], 0.35, 3.5), now, false));
  }
  if (saveIt && !G.sim) { saved.cfg = c; store.save(saved); syncLadderButton(readInputs()); }
  return c;
}

export function buildMenu() {
  el.games.innerHTML = GAMES.map(g => `<button type="button" class="game" data-id="${g.id}" style="--c:${g.color}" aria-pressed="false"><b>${g.name}</b><small>${g.arenaName}</small></button>`).join('');
  el.games.addEventListener('click', e => { const b = e.target.closest('.game'); if (b) selectGame(b.dataset.id); });
  for (const i of [el.inDpi, el.inSens, el.inFov, el.inYaw]) i.addEventListener('input', onInput);
  el.btnStart.addEventListener('click', () => startRun());
  el.btnTrack.addEventListener('click', () => startTrack());
  $('btnControl').addEventListener('click', () => startRun(performance.now(), { control: true }));
  $('menuNext').querySelector('button').addEventListener('click', () => $('btnLadder').click());
  $('btnLadder').addEventListener('click', () => startRun(performance.now(), { ladder: true }));
  el.optSound.checked = saved.sound !== false; G.soundOn = el.optSound.checked;
  el.optSound.addEventListener('change', () => { G.soundOn = el.optSound.checked; saved.sound = G.soundOn; store.save(saved); });
  el.optFull.checked = saved.full !== false;
  el.optFull.addEventListener('change', () => { saved.full = el.optFull.checked; store.save(saved); });
  el.rowFull.hidden = !fsOk();
  el.optQual.value = Q.mode;
  el.optQual.addEventListener('change', () => {
    Q.mode = el.optQual.value; saved.qual = Q.mode; store.save(saved);
    Q.frozen = false; Q.base = null; Q.strikes = 0;
    setQuality(Q.mode === 'low' ? 2 : 0);
  });
  if (saved.inScale > 0) G.inScale = clamp(+saved.inScale, 0.2, 5);
  el.btnCalibFix.addEventListener('click', calibFix);
  el.btnFull.addEventListener('click', () => {
    const on = !fsEl();
    el.optFull.checked = on; saved.full = on; store.save(saved);
    if (on) enterFull(); else exitFull();
  });
  el.btnCalib.addEventListener('click', openCalib);
  el.btnCalibGo.addEventListener('click', () => { CAL.st = 'arming'; el.calibOut.hidden = true; el.btnCalibUse.hidden = true; requestLock(false); });
  el.btnCalibUse.addEventListener('click', () => { el.inDpi.value = CAL.val; onInput(); closeCalib(); });
  el.btnCalibClose.addEventListener('click', closeCalib);
  el.btnResume.addEventListener('click', () => requestLock());
  el.btnQuit.addEventListener('click', () => toMenu());
  el.btnPracticeEnd.addEventListener('click', () => finishPractice());
  el.practiceDrill.innerHTML = DRILLS.map(d => `<option value="${d.id}">${d.name}</option>`).join('');
  el.practiceDir.innerHTML = DIR_NAMES.map((n, i) => `<option value="${i}">${n}</option>`).join('');
  el.practiceDrill.addEventListener('change', syncPracticeDir);
  el.btnPractice.addEventListener('click', openPractice);
  el.btnPracticeClose.addEventListener('click', () => { closePractice(); el.btnPractice.focus(); });
  el.btnPracticeGo.addEventListener('click', () => startPractice({ drill: el.practiceDrill.value, dir: +el.practiceDir.value, len: +el.practiceLen.value, adapt: el.practiceAdapt.checked }));
  el.practiceBox.addEventListener('keydown', e => { if (e.key === 'Escape') el.btnPracticeClose.click(); });
  $('btnHistory').addEventListener('click', () => showHistory());
  if (el.btnMenuRecSave) el.btnMenuRecSave.addEventListener('click', () => {
    recSaveWhenReady(el.menuRecMsg, '저장하지 못했습니다.');
  });
  if (el.btnMenuRecClear) el.btnMenuRecClear.addEventListener('click', () => { recStore.clear(); if (el.menuRecMsg) el.menuRecMsg.textContent = ''; });
  buildRuler();
  el.touchNote.hidden = !window.matchMedia || matchMedia('(any-pointer: fine)').matches;
  applyCfgToDom(saved.cfg || DEFAULT_CFG);
  for (const s of [el.cfgSize, el.cfgDist, el.cfgCount, el.cfgStyle, el.cfgSpeed, el.cfgTune, el.cfgChShape, el.cfgChColor, el.cfgTColor]) {
    if (s) s.addEventListener('change', () => syncCfgUI(true));
  }
  if (el.btnCfgReset) el.btnCfgReset.addEventListener('click', () => { applyCfgToDom(DEFAULT_CFG); syncCfgUI(true); });
  if (saved.dpi) el.inDpi.value = saved.dpi;
  selectGame(saved.gameId && GAMES.some(g => g.id === saved.gameId) ? saved.gameId : 'valorant');
  syncCfgUI(false);
  { const v = document.getElementById('verRev'); if (v) v.textContent = APP_REV; }
  recStore.load();
  window.addEventListener('storage', e => { if (e.key === 'aimfit.v1' && e.newValue && adoptSaved(e.newValue) && G.phase === 'menu') onInput(); });
}

// 한 바퀴 거리 눈금자: 배로 늘어날 때마다 같은 간격이 되게 로그 눈금을 쓴다
const rulerPos = cm => +(clamp(Math.log(cm / TUNE.CM_MIN) / Math.log(TUNE.CM_MAX / TUNE.CM_MIN), 0, 1) * 100).toFixed(2);

function buildRuler() {
  const { min, max } = benchmark.studyRange;
  el.rulerZone.style.left = rulerPos(min) + '%'; el.rulerZone.style.width = rulerPos(max) - rulerPos(min) + '%';
  el.rulerTicks.innerHTML = [TUNE.CM_MIN, 10, min, 40, max, TUNE.CM_MAX].map(v => `<span style="left:${rulerPos(v)}%">${v}</span>`).join('');
}

export function selectGame(id) {
  const g = gameById(id); G.gameId = g.id;
  for (const b of el.games.children) b.setAttribute('aria-pressed', String(b.dataset.id === g.id));
  document.documentElement.style.setProperty('--accent', g.color);
  const my = (saved.games || {})[g.id] || {};
  el.inSens.step = g.step; el.inSens.value = my.sens ?? g.sens;
  el.lblSens.textContent = g.custom ? '감도 값' : `게임 감도${g.unit ? ' (' + g.unit + ')' : ''}`;
  el.rowYaw.hidden = !g.custom;
  if (g.custom && my.yaw) el.inYaw.value = my.yaw;
  el.inFov.hidden = !!g.fovFixed; el.fovFixed.hidden = !g.fovFixed;
  if (g.fovFixed) el.fovFixed.textContent = `${g.fov}° (고정)`;
  else { el.inFov.min = g.fovMin; el.inFov.max = g.fovMax; el.inFov.value = my.fov ?? g.fov; }
  el.previewTag.textContent = g.arenaName;
  buildArena(g.arena);
  const c = G.sim ? DEFAULT_CFG : readCfg();
  setTargetColor(targetColorOf(g, c));
  if (!G.sim) syncCfgUI(false);
  onInput();
  if (G.phase === 'menu') showPreviewTargets();
}

export function readInputs() {
  const base = gameById(G.gameId);
  const game = base.custom ? { ...base, yaw: parseFloat(el.inYaw.value) } : base;
  const dpi = parseFloat(el.inDpi.value), fov = base.fovFixed ? base.fov : parseFloat(el.inFov.value);
  let sens = parseFloat(el.inSens.value), err = '';
  if (!(dpi >= 100 && dpi <= 64000)) err = '마우스 DPI는 100에서 64000 사이로 넣어 주세요.';
  else if (!(game.yaw > 0)) err = '감도 1당 회전 각도를 0보다 큰 값으로 넣어 주세요.';
  else if (!(sens >= game.min && sens <= game.max)) err = `감도는 ${game.min}에서 ${game.max} 사이로 넣어 주세요.`;
  else if (!base.fovFixed && !(fov >= base.fovMin && fov <= base.fovMax)) err = `시야각은 ${base.fovMin}에서 ${base.fovMax} 사이로 넣어 주세요.`;
  else {
    const cm = cm360(game, sens, dpi);
    // 한계 값을 칸에 여섯 자리로 적으면서 끝자리가 한계를 살짝 넘는 일이 있다. 그 정도(0.1%)는 한계에 맞춰서 받는다
    if (cm < TUNE.CM_MIN * 0.999 || cm > TUNE.CM_MAX * 1.001) err = `이 설정이면 한 바퀴 도는 데 ${cm.toFixed(1)} cm입니다. 이 페이지는 ${TUNE.CM_MIN}~${TUNE.CM_MAX} cm 사이만 잴 수 있으니, DPI와 감도를 다시 확인해 주세요.`;
    else { const [lo, hi] = sensLimits(game, dpi); if (lo <= hi) sens = clamp(sens, lo, hi); }
  }
  return { game, dpi, sens, fov, err };
}

// 비교할 위아래 감도가 하나도 없으면(범위 끝 등) 단추를 끄고, 모으는 중이면 몇 번 모았는지 적는다
function syncLadderButton(v) {
  const pick = v.err ? null : ladderChoice(v, readCfg()), arms = pick ? pick.values.slice(1).filter(x => x != null) : [], n = pick ? pick.series.length : 0;
  $('btnLadder').disabled = !arms.length;
  $('ladderName').textContent = pick?.wide ? '넓은 감도 비교' : '위아래 감도 비교';
  const next = !arms.length ? null : menuNext({ name: $('ladderName').textContent, series: pick.series, change: changedAt(saved.games?.[v.game.id] || {}, v.sens, v.dpi), now: Date.now(), ...ladder.rules });
  $('menuNext').hidden = !next;
  if (next) { $('menuNext').querySelector('span').textContent = next.text; $('menuNext').querySelector('button').hidden = !next.act; }
  $('ladderMeta').textContent = pick && !arms.length ? '비교할 감도 없음'
    : n ? `${n}번 모음 · ${new Date(pick.series[n - 1].at).toDateString() === new Date().toDateString() ? '오늘 쟀음' : '이어서 재기'}` : `±10% · 표적 ${(arms.length + 1) * 2 * benchmark.blindRules.targets || 66}개`;
}

export function onInput() {
  const v = readInputs();
  el.menuError.hidden = !v.err; el.menuError.textContent = v.err;
  el.btnStart.disabled = el.btnTrack.disabled = $('btnControl').disabled = el.btnPractice.disabled = !!v.err;
  syncLadderButton(v);
  el.rulerMark.hidden = !!v.err;
  if (v.err) { el.derived.textContent = ''; return; }
  const cmNow = cm360(v.game, v.sens, v.dpi);
  el.rulerMark.style.left = rulerPos(cmNow) + '%';
  el.derived.innerHTML = `<b>${cmNow.toFixed(1)} cm</b><span>마우스로 한 바퀴(360°) 도는 거리입니다. ${rangeText(cmNow)}</span>`;
  setFov(v.game, v.fov);
}

function showPreviewTargets() {
  const now = performance.now();
  [[-13, 3, 1.5], [7, 6, 1.0], [21, 2, 1.8]].forEach((p, i) => placeTarget(i, p[0], p[1], p[2], now, true));
}

export function toMenu() {
  if (document.pointerLockElement) document.exitPointerLock();
  clearTimeout(G.resumeTimer);
  setS(null); setPhase('menu', performance.now());
  el.menu.hidden = false; el.result.hidden = true; el.pause.hidden = true; el.hud.hidden = true; el.card.hidden = true; el.crosshair.hidden = true; el.hudHint.hidden = true;
  syncMenuRec();
  selectGame(G.gameId);
}
