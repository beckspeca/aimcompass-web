// 트래킹 연습의 진행과 결과
import { createTrackingModel } from './tracking.js';
import { RAD, clamp, wrap180, $, angDist } from './util.js';
import { degPerCount, fmtSens, fmtExact, fmtPct } from './sens.js';
import { DEFAULT_CFG, normCfg, boundsFor, targetColorOf } from './rounds.js';
import { targets, setFov, setTargetColor, placeTarget, hideTargets, setPhase } from './engine.js';
import { buildArena } from './arenas.js';
import { sfx } from './sound.js';
import { G, inK, S, setS, el, store, saved } from './state.js';
import { readCfg, readInputs, onInput, toMenu } from './menu.js';
import { requestLock } from './input.js';
import { updateHud, setPipFill } from './hud.js';
import { bindShare } from './share.js';
import { KEEP } from './backup.js';

// 감도 측정(8라운드)과는 따로 도는 연습입니다. 같은 화면·마우스 고정·일시정지를 쓰되 감도를 바꾸지 않고,
// 좌우로 계속 움직이는 표적을 조준점으로 얼마나 오래, 얼마나 가깝게 따라가는지만 잽니다.
export const { TRK_DRILLS, trkRad, trkPos, trkNew, trkAdvance, trkSummary, trkOverall, trkAdvice } = createTrackingModel({ clamp, wrap180, angDist, RAD });

export function trkHud(c, i) {
  const left = Math.max(0, Math.ceil((c.dur - c.t) / 1000));
  el.hudRound.textContent = `트래킹 ${i + 1} / ${TRK_DRILLS.length} · ${TRK_DRILLS[i].name}`;
  el.hudCount.textContent = `${left}초`;
  el.hudAcc.textContent = c.tot ? `표적 위 ${Math.round(c.on / c.tot * 100)}%` : '';
  setPipFill(c.t / c.dur);
}

export function startTrack(opt = {}) {
  let base;
  if (opt.keep && S) base = { game: S.game, dpi: S.dpi, fov: S.fov, cfg: S.cfg, sens: opt.sens ?? S.sens };
  else {
    const v = readInputs();
    if (v.err) { if (G.phase !== 'menu') { const keep = el.inSens.value; toMenu(); el.inSens.value = keep; onInput(); } return; }
    base = { game: v.game, dpi: v.dpi, fov: v.fov, cfg: G.sim ? normCfg(DEFAULT_CFG) : readCfg(), sens: v.sens };
  }
  const now = performance.now();
  setS({
    game: base.game, dpi: base.dpi, fov: base.fov, cfg: base.cfg, startSens: base.sens, sens: base.sens, k: degPerCount(base.game, base.sens),
    round: 0, rounds: TRK_DRILLS.map(d => ({ name: d.name, desc: d.desc, n: 1 })), bounds: boundsFor(base.game.style, base.cfg), hist: [], R: null, yaw: 0, pitch: 3,
    cross: null, mT: 0, poll: 8, fps: { n: 0, sum: 0 }, jams: 0, small: false, rec: null,
    trk: { i: 0, res: [], cur: null, rad: trkRad(base.cfg) },
  });
  buildArena(base.game.arena); setTargetColor(targetColorOf(base.game, base.cfg)); setFov(base.game, base.fov); hideTargets();
  el.menu.hidden = true; el.result.hidden = true; el.pause.hidden = true;
  el.hud.hidden = false; el.crosshair.hidden = false; el.hudHint.hidden = false;
  el.hudPips.innerHTML = TRK_DRILLS.map(() => '<li></li>').join('');
  setPhase('ready', now);
  updateHud();
  trkCard();
  requestLock();
}

function trkCard() {
  const T = S.trk, d = TRK_DRILLS[T.i], g = S.game, last = T.res[T.res.length - 1];
  let html = '';
  if (last) html += `<p class="eyebrow">${last.name} 끝</p><p class="stat">표적 위에 머문 시간 <b>${last.on}%</b> · 가장 길게 이어서 따라간 시간 ${last.best}초</p>
    <div class="next"><p class="eyebrow">다음 · ${T.i + 1} / ${TRK_DRILLS.length}</p><h3>${d.name}</h3><p class="stat">${d.desc}</p></div>`;
  else html += `<p class="eyebrow">${g.name} · ${g.arenaName} · 트래킹 연습</p><h3>${T.i + 1} / ${TRK_DRILLS.length} · ${d.name}</h3>
    <p class="stat">${d.desc}</p><p class="stat">${Math.round(d.dur / 1000)}초 동안 이어서 따라갑니다. 지금 감도 ${fmtSens(g, S.sens)} · 감도는 바뀌지 않습니다.</p>`;
  html += '<p class="go">마우스 왼쪽 단추를 누르면 시작합니다</p>';
  el.card.innerHTML = html; el.card.hidden = false;
}

function trkBegin(now) {
  const T = S.trk, d = TRK_DRILLS[T.i];
  T.cur = trkNew(d, T.rad);
  S.yaw = 0; S.pitch = 3;
  el.card.hidden = true;
  setPhase('playing', now);
  placeTarget(0, T.cur.ty, T.cur.tp, T.rad, now, true);
  updateHud();
}

export function trkFire(now) {
  if (G.phase === 'ready' || G.phase === 'between') { if (now - G.phaseT > 450) trkBegin(now); }
}

export function trkStep(now, dt) {
  const T = S.trk, c = T.cur;
  if (!c) return;
  const over = trkAdvance(c, dt, S.yaw, S.pitch);
  if (!G.sim) {
    placeTarget(0, c.ty, c.tp, T.rad, now, false);
    targets[0].core.material.emissiveIntensity = c.hit ? 1.3 : 0.55;
    if (now - c.hudT > 120) { c.hudT = now; trkHud(c, T.i); }
  }
  if (over) trkEnd(now);
}

function trkEnd(now) {
  const T = S.trk, d = TRK_DRILLS[T.i];
  T.res.push(trkSummary(T.cur, d)); T.cur = null;
  hideTargets();
  if (!G.sim) targets[0].core.material.emissiveIntensity = 0.55;
  if (T.i >= TRK_DRILLS.length - 1) { trkFinish(now); return; }
  T.i++; S.round = T.i;
  setPhase('between', now);
  sfx.round(); updateHud(); trkCard();
}

function trkFinish(now) {
  const T = S.trk, g = S.game, o = trkOverall(T.res);
  setPhase('result', now);
  if (document.pointerLockElement) document.exitPointerLock();
  el.hud.hidden = true; el.card.hidden = true; el.crosshair.hidden = true; el.hudHint.hidden = true;
  sfx.round();
  saved.track = saved.track || {};
  const hist = (saved.track[g.id] || []).filter(h => h && typeof h.on === 'number');
  const complete = T.res.every(r => r.hasMovement);
  const settings = { sens: S.sens, dpi: S.dpi, yaw: g.yaw, fov: S.fov, rad: T.rad, inputScale: inK(), raw: G.rawInput };
  const near = hist.filter(h => Object.keys(settings).every(key => h[key] === settings[key]));
  const prevAvg = near.length ? near.reduce((a, h) => a + h.on, 0) / near.length : null;
  if (!G.sim && complete) { saved.track[g.id] = hist.concat({ at: Date.now(), ...settings, on: o.on, off: o.off, lag: o.lag, gain: o.gain }).slice(-KEEP.track); store.save(saved); }
  const rows = T.res.map(r => `<tr><td>${r.name} (좌우 최대 ${r.V}°/초)</td>${r.hasMovement ? `<td>${r.on}%</td><td>${r.off}%</td><td>${r.lag > 0 ? '앞섬 ' : r.lag < 0 ? '뒤처짐 ' : ''}${Math.abs(r.lag).toFixed(1)}°</td><td>${Math.round(r.gain * 100)}%</td><td>${r.best}초</td>` : '<td colspan="5">조준 움직임 없음</td>'}</tr>`).join('');
  const cmp = !complete ? '움직임이 없는 구간이 있어 전체 점수와 이전 기록 비교를 보류합니다.' : prevAvg == null ? '같은 설정으로 마친 첫 기록입니다. 같은 조건으로 두세 번 더 하면 비교할 수 있어요.' : `같은 설정의 지난 ${near.length}번 평균 ${prevAvg.toFixed(1)}% → 이번 ${o.on}% (${fmtPct(o.on - prevAvg, 1).replace('%', '%p')})`;
  const advice = complete ? trkAdvice(o, T.res).map(t => `<li>${t}</li>`).join('') : '<li>마우스를 움직여 표적을 따라간 뒤 다시 비교해 주세요.</li>';
  el.resultSheet.innerHTML = `
    <div class="res-head">
      <div>
        <p class="eyebrow">${g.name} · ${S.dpi} DPI · ${g.arenaName} · 트래킹 연습</p>
        <h2>표적 위에 머문 시간</h2>
        <div class="hero"><span class="num">${complete ? o.on + '%' : '측정 보류'}</span></div>
        <p class="sub">${cmp}</p>
      </div>
      <div class="kpis">
        <div><small>사용한 감도</small><b>${fmtExact(g, S.sens)}${g.unit || ''}</b></div>
        ${complete ? `<div><small>평균 중심 거리</small><b>표적 반지름의 ${o.off}%</b></div>
        <div><small>가장 길게 이어서</small><b>${o.best}초</b></div>
        <div><small>좌우 조준 속도 / 표적 속도</small><b>${Math.round(o.gain * 100)}%</b></div>` : ''}
      </div>
    </div>
    <h3 class="sec">해석 (참고용)</h3>
    <ul class="notes">${advice}</ul>
    <h3 class="sec">구간별 기록</h3>
    <div class="tbl"><table><thead><tr><th>구간</th><th>표적 위</th><th>중심 거리</th><th>쏠림</th><th>좌우 속도 비율</th><th>최장 유지</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="fine">표적 위는 조준점이 표적 안에 있던 시간의 비율입니다. 쏠림은 표적이 빠르게 움직일 때 조준점이 표적보다 뒤(−) 또는 앞(+)으로 얼마나 치우쳤는지입니다. 좌우 속도 비율은 조준점이 좌우로 움직인 각거리를 표적이 좌우로 움직인 각거리로 나눈 값입니다. 각 구간의 첫 0.8초는 제외합니다. 한 번의 기록으로 감도를 바꾸지 말고, 같은 조건으로 반복해 비교하세요.</p>
    <div class="actions">
      <button type="button" class="primary" id="btnTrkAgain">다시 하기</button>
      ${complete ? '<button type="button" class="ghost" id="btnTrkShare">결과 이미지 저장</button>' : ''}
      <button type="button" class="ghost" id="btnTrkBack">처음으로</button>
    </div>`;
  $('btnTrkAgain').addEventListener('click', () => startTrack({ keep: true }));
  if (complete) bindShare($('btnTrkShare'), () => ({ eyebrow: `${g.name} · 트래킹 연습`, value: o.on + '%', caption: '표적 위에 머문 시간', accent: g.color,
    stats: [['평균 중심 거리', `반지름의 ${o.off}%`], ['가장 길게 이어서', o.best + '초'], ['감도', `${fmtSens(g, S.sens)} · ${S.dpi} DPI`]] }));
  $('btnTrkBack').addEventListener('click', () => toMenu());
  el.result.hidden = false; el.result.scrollTop = 0;
}
