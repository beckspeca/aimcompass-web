// 자유 연습: 과제 하나를 원하는 시간만큼 쏜다. 감도 판정에는 쓰지 않는다
import { $, clamp } from './util.js';
import { cm360, degPerCount, fmtSens } from './sens.js';
import { analyzeRound } from './analysis.js';
import { DEFAULT_CFG, boundsFor, normCfg, roundsFor, targetColorOf } from './rounds.js';
import { hideTargets, setFov, setPhase, setTargetColor } from './engine.js';
import { buildArena } from './arenas.js';
import { KEEP } from './backup.js';
import { sfx } from './sound.js';
import { G, S, el, saved, setS, store } from './state.js';
import { onInput, readCfg, readInputs, toMenu } from './menu.js';
import { requestLock } from './input.js';
import { updateHud } from './hud.js';
import { plotLines } from './dashboard.js';
import { bindShare } from './share.js';
import { nextScale, settledScale, adaptRules } from './adaptive.js';
import { DIR_NAMES, repeatedDirections } from './directions.js';

// round: roundsFor 가 돌려주는 8라운드 중 어느 과제를 되풀이하는지
export const DRILLS = [
  { id: 'mix', name: '종합', round: 6 }, { id: 'wide', name: '넓은 플릭', round: 1 }, { id: 'prec', name: '정밀 플릭', round: 2 },
  { id: 'micro', name: '미세 조정', round: 5 }, { id: 'move', name: '움직이는 표적', round: 4 },
  { id: 'dir', name: '방향 집중', round: 6 },
];
const LENGTHS = [60, 180, 300, 0];   // 초. 0이면 멈출 때까지
const MIN_TARGETS = 5;               // 이보다 적게 쏜 연습은 기록하지 않는다
export const clock = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

// 방향 집중: 정밀, 중간, 넓은 표적을 고른 방향에서 더 자주 낸다. 위아래로도 나올 자리가 있게 연습 구역을 넓힌다
const focusBounds = { y0: -46, y1: 46, p0: -4, p1: 20 };
const focusRound = (rounds, dir) => ({ ...rounds[6], desc: `${DIR_NAMES[dir]} 표적이 더 자주 나옵니다.`, mix: [rounds[2], rounds[2], rounds[3], rounds[1]].map(r => ({ ...r, dir: 'focus', focus: dir })) });
export const syncPracticeDir = () => { el.practiceDirRow.hidden = el.practiceDrill.value !== 'dir'; };

export function openPractice() {
  const last = saved.practiceOpt || {};
  el.practiceDrill.value = DRILLS.some(d => d.id === last.drill) ? last.drill : 'mix';
  // 되풀이된 약한 방향이 있으면 그 방향을, 없으면 지난번에 고른 방향을 미리 골라 둔다
  el.practiceDir.value = String(repeatedDirections(saved.games?.[G.gameId]?.runs || []).weak?.dir ?? (DIR_NAMES[last.dir] ? last.dir : 0));
  syncPracticeDir();
  el.practiceAdapt.checked = !!last.adapt;
  el.practiceLen.value = String(LENGTHS.includes(last.len) ? last.len : 60);
  el.practiceBox.hidden = false;
  el.btnPracticeGo.focus();
}
export const closePractice = () => { el.practiceBox.hidden = true; };

export function startPractice({ drill = 'mix', len = 60, dir = 0, adapt = false, keep = false } = {}) {
  let base;
  const focus = drill === 'dir' ? (DIR_NAMES[dir] ? dir : 0) : undefined;
  if (keep && S) base = { game: S.game, dpi: S.dpi, fov: S.fov, cfg: S.cfg, sens: S.sens };
  else {
    const v = readInputs();
    if (v.err) { onInput(); return; }
    base = { ...v, cfg: G.sim ? normCfg(DEFAULT_CFG) : readCfg() };
    if (!G.sim) { saved.practiceOpt = { drill, len, ...(adapt ? { adapt: 1 } : {}), ...(focus != null ? { dir: focus } : {}) }; store.save(saved); }
  }
  const found = DRILLS.find(x => x.id === drill) || DRILLS[0], d = focus == null ? found : { ...found, name: `방향 집중 · ${DIR_NAMES[focus]}` };
  const all = roundsFor(base.game.style, base.cfg);
  setS({
    game: base.game, dpi: base.dpi, fov: base.fov, cfg: base.cfg, startSens: base.sens, sens: base.sens, k: degPerCount(base.game, base.sens),
    round: 0, rounds: [{ ...(focus == null ? all[d.round] : focusRound(all, focus)), n: Infinity }], bounds: focus == null ? boundsFor(base.game.style, base.cfg) : focusBounds, hist: [], R: null, yaw: 0, pitch: 2,
    cross: null, mT: 0, poll: 8, fps: { n: 0, sum: 0 }, jams: 0, small: false, rec: null,
    practice: { drill: d, dir: focus, len, limit: len ? len * 1000 : Infinity, t: 0, streak: 0, best: 0, adapt: adapt ? 1 : undefined, scale: 1, scales: [] },
  });
  buildArena(base.game.arena); setTargetColor(targetColorOf(base.game, base.cfg)); setFov(base.game, base.fov); hideTargets();
  el.menu.hidden = el.result.hidden = el.pause.hidden = el.practiceBox.hidden = true;
  el.hud.hidden = el.crosshair.hidden = el.hudHint.hidden = false;
  el.hudPips.innerHTML = '<li></li>';
  setPhase('ready', performance.now());
  updateHud();
  el.card.innerHTML = `<p class="eyebrow">${base.game.name} · ${base.game.arenaName} · 자유 연습</p><h3>${d.name}</h3><p class="stat">${S.rounds[0].desc}</p>
    <p class="stat">${len ? `${clock(len * 1000)} 동안 표적이 계속 나옵니다.` : '멈출 때까지 표적이 계속 나옵니다.'} ${adapt ? '첫 클릭으로 맞히면 표적이 조금씩 작아지고, 놓치면 커집니다. ' : ''}Esc를 누르면 멈추고 그때까지의 결과를 볼 수 있습니다.</p>
    <p class="go">마우스 왼쪽 단추를 누르면 시작합니다</p>`;
  el.card.hidden = false;
  requestLock();
}

// 표적 하나가 끝날 때마다: 첫 클릭으로 이어서 맞힌 수를 센다
export function practiceTarget(trial) {
  const p = S.practice;
  p.streak = trial.click && trial.click.d <= trial.rad ? p.streak + 1 : 0;
  p.best = Math.max(p.best, p.streak);
  if (!p.adapt || (p.dir != null && trial.direction !== p.dir)) return;   // 방향 집중에서는 고른 방향의 표적으로만 크기를 맞춘다
  p.scales.push(p.scale); p.scale = nextScale(p.scale, p.streak > 0);
}
// 화면 한 장마다. 일시정지한 동안은 불리지 않으므로 쏜 시간만 쌓인다
export function practiceStep(now, dt) {
  const p = S.practice, before = Math.floor(p.t / 1000);
  p.t += dt;
  if (p.t >= p.limit) { finishPractice(now); return; }
  if (Math.floor(p.t / 1000) !== before && !G.sim) practiceHud();
}
export function practiceHud() {
  const p = S.practice, R = S.R, trials = R ? R.trials : [], prev = trials[trials.length - 1];
  el.hudRound.textContent = `자유 연습 · ${p.drill.name}`;
  el.hudCount.textContent = clock(p.len ? Math.ceil((p.limit - p.t) / 1000) * 1000 : p.t);
  el.hudAcc.textContent = !prev ? '' : `명중 ${R.hits} · ${p.adapt ? `크기 ${Math.round(p.scale * 100)}%` : `연속 ${p.streak}`}`;
  const li = el.hudPips.children[0];
  if (li) { li.className = 'now'; li.style.setProperty('--fill', p.len ? clamp(p.t / p.limit, 0, 1).toFixed(3) : 0); }
}

const practiceKey = s => ({ drill: s.practice.drill.id, dir: s.practice.dir, adapt: s.practice.adapt, sens: s.sens, dpi: s.dpi, yaw: s.game.yaw, cfg: JSON.stringify([s.fov, s.cfg.size, s.cfg.dist, s.cfg.style, s.cfg.speed]) });

export function finishPractice(now = performance.now()) {
  const g = S.game, p = S.practice, shot = S.R ? S.R.trials : [], focused = p.dir != null;
  // 방향 집중은 고른 방향의 표적만 기록한다. 나머지 방향은 돌아오는 표적이라 견주는 데에만 쓴다
  const trials = focused ? shot.filter(t => t.direction === p.dir) : shot, others = focused ? shot.filter(t => t.direction !== p.dir) : [], n = trials.length;
  S.R = null; hideTargets();
  setPhase('result', now);
  if (document.pointerLockElement) document.exitPointerLock();
  el.hud.hidden = el.card.hidden = el.crosshair.hidden = el.hudHint.hidden = el.pause.hidden = true;
  sfx.round();
  const rest = others.length ? Math.round(analyzeRound(others).firstHits / others.length * 100) + '%' : '-';
  const st = analyzeRound(trials), first = n ? Math.round(st.firstHits / n * 100) : 0, ms = Math.round(st.avgTime);
  const key = practiceKey(S), all = ((saved.practice ||= {})[g.id] ||= []);
  const past = all.filter(h => Object.keys(key).every(k => h[k] === key[k]));
  const settled = p.adapt ? settledScale(p.scales) : null, size = settled == null ? null : Math.round(settled * 100), need = p.adapt ? adaptRules.need : MIN_TARGETS;
  const enough = p.adapt ? size != null : n >= MIN_TARGETS;
  if (enough && !G.sim) { saved.practice[g.id] = [...all, { at: Date.now(), ...key, sec: Math.round(p.t / 1000), n, first, ms, ...(p.adapt ? { size } : {}) }].slice(-KEEP.practice); store.save(saved); }
  const avg = k => Math.round(past.reduce((s, h) => s + h[k], 0) / past.length);
  const cmp = !enough ? `${focused ? '이 방향의 ' : ''}표적을 ${need}개 이상 쏘면 기록에 남습니다.` : past.length ? `같은 조건의 지난 ${past.length}번 평균은 ${p.adapt ? `표적 크기 ${avg('size')}%` : `첫 클릭 명중 ${avg('first')}%`}, 명중 시간 ${(avg('ms') / 1000).toFixed(2)}초입니다.` : '같은 조건으로 마친 첫 연습입니다. 다음부터 지난 기록과 비교합니다.';
  const hero = p.adapt ? (size == null ? '기록 없음' : size + '%') : n ? first + '%' : '기록 없음';
  el.resultSheet.innerHTML = `
    <div class="res-head"><div><p class="eyebrow">${g.name} · ${S.dpi} DPI · 자유 연습</p><h2>${p.drill.name} · ${p.adapt ? '열에 일곱쯤 맞히는 표적 크기' : '첫 클릭 명중률'}</h2>
      <div class="hero"><span class="num">${hero}</span></div><p class="sub">${cmp}</p></div>
      <div class="kpis"><div><small>맞힌 표적</small><b>${st.hits} / ${n}</b></div><div><small>평균 명중 시간</small><b>${st.hits ? (ms / 1000).toFixed(2) + '초' : '-'}</b></div>
      ${focused ? `<div><small>다른 방향 첫 클릭 명중</small><b>${rest}</b></div>` : `<div><small>첫 클릭 최다 연속</small><b>${p.best}개</b></div>`}<div><small>연습한 시간</small><b>${clock(p.t)}</b></div></div></div>
    <div class="dash-viz" id="practiceChart"></div>
    <p class="fine">${p.adapt ? '표적 크기는 이 과제의 기본 크기를 100%로 한 값이고, 작을수록 잘 쏜 것입니다. 크기를 찾아가는 처음 10개는 뺍니다. 1분 연습에서는 실력이 그대로여도 15%p쯤 달라질 수 있으니 여러 번의 흐름으로 보세요. ' : ''}사용한 감도 ${fmtSens(g, S.sens)} · 한 바퀴 ${cm360(g, S.sens, S.dpi).toFixed(1)} cm. 자유 연습 기록은 감도 판정에 쓰지 않습니다.</p>
    <div class="actions"><button type="button" class="primary" id="btnPracticeAgain">한 번 더</button><button type="button" class="ghost" id="btnPracticeShare">결과 이미지 저장</button><button type="button" class="ghost" id="btnPracticeBack">처음으로</button></div>`;
  // 연습하는 동안의 변화: 표적을 순서대로 비슷한 수씩 나눈다
  const parts = Math.min(8, Math.floor(n / MIN_TARGETS));
  if (p.adapt && p.scales.length >= 2) {
    const all = p.scales.map(s => Math.round(s * 100)), hi = Math.ceil(Math.max(120, ...all) / 40) * 40;
    plotLines($('practiceChart'), { title: '연습하는 동안의 표적 크기', cap: '첫 클릭으로 맞히면 작아지고 놓치면 커집니다. 내려갈수록 작은 표적을 맞히고 있다는 뜻입니다.', yUnit: '%', lo: 0, hi, stepY: 40, dots: false,
      pts: all.map((s, i) => ({ label: `${i + 1}`, s1: s, tip: `<b>${i + 1}번째 표적</b><span>크기 ${s}%</span>` })), series: [{ key: 's1', name: '표적 크기', color: '#338ced' }] });
  } else if (parts >= 2) {
    const pts = Array.from({ length: parts }, (_, i) => {
      const from = Math.floor(n * i / parts), to = Math.floor(n * (i + 1) / parts), s = analyzeRound(trials.slice(from, to)), rate = Math.round(s.firstHits / s.n * 100);
      return { label: `${from + 1}~${to}`, s1: rate, tip: `<b>${from + 1}~${to}번째 표적</b><span>첫 클릭 명중 ${s.firstHits} / ${s.n}</span><span>평균 명중 시간 ${s.hits ? (s.avgTime / 1000).toFixed(2) + '초' : '-'}</span>` };
    });
    plotLines($('practiceChart'), { title: '연습하는 동안의 첫 클릭 명중률', cap: `${focused ? DIR_NAMES[p.dir] + ' ' : ''}표적을 나온 순서대로 나눠 묶은 값입니다.`, yUnit: '%', lo: 0, hi: 100, stepY: 25, pts, series: [{ key: 's1', name: '첫 클릭 명중률', color: '#338ced' }] });
  } else $('practiceChart').remove();
  const again = { drill: p.drill.id, len: p.len, dir: p.dir, adapt: !!p.adapt };
  $('btnPracticeAgain').addEventListener('click', () => startPractice({ ...again, keep: true }));
  $('btnPracticeBack').addEventListener('click', () => toMenu());
  bindShare($('btnPracticeShare'), () => ({ eyebrow: `${g.name} · 자유 연습 · ${p.drill.name}`, value: hero, caption: p.adapt ? '열에 일곱쯤 맞히는 표적 크기 (작을수록 좋음)' : '첫 클릭 명중률', accent: g.color,
    stats: [['맞힌 표적', `${st.hits} / ${n}`], ['평균 명중 시간', st.hits ? (ms / 1000).toFixed(2) + '초' : '-'], focused ? ['다른 방향', rest] : ['최다 연속', p.best + '개'], ['감도', `${fmtSens(g, S.sens)} · ${S.dpi} DPI`]] }));
  $('btnPracticeShare').hidden = !enough;
  el.result.hidden = false; el.result.scrollTop = 0;
}
