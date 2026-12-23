// 8라운드 측정의 진행
import { RAD, clamp, lerp, wrap180, angDist, q2 } from './util.js';
import { degPerCount } from './sens.js';
import { benchmark, analyzeRound, roundNote, roundAimStats } from './analysis.js';
import { DEFAULT_CFG, normCfg, roundsFor, boundsFor, targetColorOf } from './rounds.js';
import { camera, targets, Q, setQuality, setFov, setTargetColor, placeTarget, hideTargets, burst, setPhase } from './engine.js';
import { buildArena } from './arenas.js';
import { sfx } from './sound.js';
import { G, setS, S, el, store, saved } from './state.js';
import { recQ, recStart, recRound, recSpawn, recClose, recRoundEnd } from './record.js';
import { readCfg, readInputs, onInput, toMenu } from './menu.js';
import { newTrial, planeOf, measure, shotAt, trialOut } from './trial.js';
import { startComparison, endComparisonBlock } from './comparison.js';
import { ladderChoice } from './ladder-run.js';
import { trkFire } from './tracking-run.js';
import { practiceTarget } from './practice.js';
import { requestLock } from './input.js';
import { updateHud, flashShot, showCard } from './hud.js';
import { showResult } from './result.js';

// 교차 확인은 앞선 시작 감도와 후보의 근거를 보존한 채 후보를 8라운드 더 측정한다.
export function startRun(now = performance.now(), opt = {}) {
  const v = readInputs();
  if (v.err) {   // 결과 화면의 단추로 들어왔는데 시작할 수 없는 값이면, 아무 일도 안 일어나는 대신 처음 화면에서 까닭을 보여 준다
    if (G.phase !== 'menu') { const keep = el.inSens.value; toMenu(); el.inSens.value = keep; onInput(); }
    return;
  }
  const cfg = G.sim ? normCfg(opt.cfg || DEFAULT_CFG) : readCfg();
  if (!G.sim && !opt.control) {
    saved.gameId = v.game.id; saved.dpi = v.dpi; saved.cfg = cfg; saved.games = saved.games || {};
    const old = saved.games[v.game.id] || {};
    saved.games[v.game.id] = { ...old, sens: opt.cross ? old.sens ?? v.sens : v.sens, fov: v.fov, yaw: v.game.yaw };
    store.save(saved);
  }
  setS({
    game: v.game, dpi: v.dpi, fov: v.fov, cfg, startSens: v.sens, sens: v.sens, k: degPerCount(v.game, v.sens),
    round: 0, rounds: roundsFor(v.game.style, cfg), bounds: boundsFor(v.game.style, cfg), hist: [], R: null, yaw: 0, pitch: 2,
    cross: opt.cross || null, synthetic: G.sim && !G.simKeep,
    mT: 0, poll: 8, fps: { n: 0, sum: 0 }, jams: 0, small: false, rec: null,
  });
  S.rec = recStart();
  if (S.rec) S.rec.cfg = cfg;
  buildArena(v.game.arena); setTargetColor(targetColorOf(v.game, cfg)); setFov(v.game, v.fov); hideTargets();
  if (opt.ladder) {
    if (S.rec) S.rec.kind = 'ladder';
    // values: 8라운드 결과에서 넘겨받은 넓은 비교의 감도
    const pick = opt.values ? { values: opt.values, wide: true } : ladderChoice(v, cfg);
    startComparison(pick.values, { ladder: true, wide: pick.wide });
    return;
  }
  if (opt.control) {
    if (S.rec) S.rec.kind = 'same-sensitivity';
    startComparison([v.sens, v.sens], { control: true });
    return;
  }
  el.menu.hidden = true; el.result.hidden = true; el.pause.hidden = true;
  el.hud.hidden = false; el.crosshair.hidden = false; el.hudHint.hidden = false;
  el.hudPips.innerHTML = S.rounds.map(() => '<li></li>').join('');
  setPhase('ready', now);
  updateHud(); showCard();
  requestLock();
}

export function setSens(v) { S.sens = v; S.k = degPerCount(S.game, v); }

// 라운드 시작을 기다리는 동안(안내 카드가 떠 있을 때) 시선이 머물 수 있는 범위: 연습 구역에 여유 WAIT_PAD 도를 더한 곳
const WAIT_PAD = 4;
export const waitBox = () => { const b = S.bounds; return { y0: b.y0 - WAIT_PAD, y1: b.y1 + WAIT_PAD, p0: b.p0 - WAIT_PAD, p1: b.p1 + WAIT_PAD }; };

// 기다리는 동안 시선이 그 범위 밖에 있으면 안쪽으로 부드럽게 되돌린다 (시작할 수 있게 되는 0.45초 안에 거의 다 돌아온다)
export function settleView(dt) {
  const w = waitBox(), f = 1 - Math.exp(-dt / 90), y = wrap180(S.yaw), p = S.pitch;
  const gy = clamp(y, w.y0, w.y1), gp = clamp(p, w.p0, w.p1);
  S.yaw = Math.abs(gy - y) < 0.05 ? gy : y + (gy - y) * f;
  S.pitch = Math.abs(gp - p) < 0.05 ? gp : p + (gp - p) * f;
}

function beginRound(now) {
  const w = waitBox();   // 첫 표적이 화면 밖에 나오지 않게, 시선이 연습 구역 안에 있는 상태에서 시작한다
  S.yaw = clamp(wrap180(S.yaw), w.y0, w.y1); S.pitch = clamp(S.pitch, w.p0, w.p1);
  S.R = { spec: S.rounds[S.round], trials: [], shots: 0, hits: 0, trial: null, spawnAt: 0 };
  if (!G.sim && window.innerHeight < 0.8 * (screen.height || 0)) S.small = true;   // 모니터보다 꽤 작은 창에서 쟀다
  recRound();
  el.card.hidden = true;
  setPhase('playing', now);
  spawnTarget(now); updateHud();
}

export function spawnTarget(now) {
  if (S.comparison) {
    const R = S.R, target = R.spec.targets[R.trials.length];
    S.yaw = 0; S.pitch = 12;
    R.trial = newTrial(now, 0, 12, target.yaw, target.pitch, target.rad, null, R.spec.timeout);
    R.trial.targetId = target.id;
    recSpawn(R.trial);
    placeTarget(0, target.yaw, target.pitch, target.rad, now, true);
    return;
  }
  const R = S.R, base = R.spec.mix ? R.spec.mix[Math.floor(Math.random() * R.spec.mix.length)] : R.spec, b = S.bounds;
  const sp = S.practice?.adapt ? { ...base, rad: Math.max(0.2, base.rad * S.practice.scale) } : base;
  S.yaw = wrap180(S.yaw);
  const cy = S.yaw, cp = S.pitch;
  const halfV = camera.fov / 2, halfH = Math.atan(Math.tan(halfV * RAD) * camera.aspect) / RAD;
  const limH = Math.max(6, halfH * 0.86 - sp.rad), limV = Math.max(4, halfV * 0.8 - sp.rad);
  let ty = 0, tp = 0, ok = false;
  for (let i = 0; i < 50 && !ok; i++) {
    let D = lerp(sp.dist[0], sp.dist[1], Math.random());
    let phi;
    if (sp.dir === 'horiz') phi = (Math.random() < 0.5 ? 0 : Math.PI) + (Math.random() - 0.5) * 0.5;
    else if (sp.dir === 'line') phi = (Math.random() < 0.5 ? 0 : Math.PI) + (Math.random() - 0.5) * 0.14;
    else if (sp.dir === 'diag') phi = Math.PI / 4 * (1 + 2 * Math.floor(Math.random() * 4)) + (Math.random() - 0.5) * 0.7;
    // 방향 집중: 고른 방향에서 더 자주 낸다. 그쪽에 자리가 없으면 다른 방향의 표적으로 가운데에 돌아온다
    else if (sp.focus != null && Math.random() < 0.7) phi = sp.focus * Math.PI / 4 + (Math.random() - 0.5) * 0.7;
    else phi = Math.random() * Math.PI * 2;
    D = Math.min(D, limH / Math.max(1e-6, Math.abs(Math.cos(phi))), limV / Math.max(1e-6, Math.abs(Math.sin(phi))));
    ty = cy + D * Math.cos(phi) / Math.max(0.5, Math.cos(cp * RAD));
    tp = cp + D * Math.sin(phi);
    ok = ty >= b.y0 && ty <= b.y1 && tp >= b.p0 && tp <= b.p1;
  }
  if (!ok) {   // 조준이 연습 구역 밖에 있으면 구역 안 아무 곳에나 낸다
    let best = Infinity;
    for (let i = 0; i < 60 && best > 0; i++) {
      const y = lerp(b.y0, b.y1, Math.random()), p = lerp(b.p0, b.p1, Math.random()), d = angDist(cy, cp, y, p);
      const score = d < sp.dist[0] ? sp.dist[0] - d : Math.max(0, d - Math.min(sp.dist[1], limH));
      if (score < best) { best = score; ty = y; tp = p; }
    }
  }
  const move = sp.move ? { w: lerp(sp.move[0], sp.move[1], Math.random()) * (Math.random() < 0.5 ? -1 : 1), flip: now + 500 + Math.random() * 900 } : null;
  R.trial = newTrial(now, cy, cp, ty, tp, sp.rad, move, R.spec.timeout || 3000);
  recSpawn(R.trial);
  placeTarget(0, ty, tp, sp.rad, now, true);
}

// 움직이는 표적이 방향을 바꿀 때 (기록을 다시 돌릴 때는 여기서 정해진 값을 그대로 읽어 쓴다)
export function flipMove(tr, now) {
  const m = tr.move;
  if (Math.random() < 0.6) m.w = -m.w;
  m.flip = now + 500 + Math.random() * 900;
  if (tr.rq) tr.rq.fl.push(m.w, m.flip);
}

export function closeTrial(now, hit) {
  const R = S.R, tr = R.trial, out = trialOut(tr, now, hit);
  if (S.comparison) Object.assign(out, { targetId: tr.targetId, yaw: tr.ty, pitch: tr.tp });
  const [gx, gy] = planeOf(tr, tr.ty, tr.tp);
  out.direction = benchmark.sector(gx, gy);
  out.jam = tr.jam;
  out.react = tr.tMove > tr.t0 ? +(tr.tMove - tr.t0).toFixed(1) : 0;
  out.flick = tr.endT > tr.tMove ? +(tr.endT - tr.tMove).toFixed(1) : 0;
  out.corr = tr.endT > tr.t0 && now >= tr.endT ? +(now - tr.endT).toFixed(1) : 0;
  out.peak = tr.peak ? +tr.peak.toFixed(1) : 0;
  out.how = tr.how || '';
  R.trials.push(out);
  if (S.practice) practiceTarget(out);
  recClose(tr, now, hit);
  R.trial = null;
  if (R.trials.length >= R.spec.n) endRound(now);
  else if (!G.sim && Q.want !== Q.lv) {   // 화질은 표적과 표적 사이에만 바꾸고, 바꾼 직후의 끊김이 지나간 뒤 다음 표적을 낸다
    setQuality(Q.want); hideTargets(); R.spawnAt = now + 300; updateHud();
  } else { spawnTarget(now); updateHud(); }
}

export function fire(now = performance.now()) {
  if (!S) return;
  now = q2(now);
  if (S.trk) { trkFire(now); return; }
  if (G.phase === 'ready' || G.phase === 'between') { if (now - G.phaseT > 450) beginRound(now); return; }
  if (G.phase !== 'playing') return;
  const R = S.R, tr = R.trial;
  if (!tr) return;
  if (S.rec) recQ(2, now);
  const firstShot = !tr.click;
  const shot = shotAt(tr);
  if (firstShot && tr.click) {
    const [x, y] = planeOf(tr, S.yaw, S.pitch), [gx, gy] = planeOf(tr, tr.ty, tr.tp), m = measure(tr, x, y);
    tr.click.ox = +(x - gx).toFixed(4);
    tr.click.oy = +(y - gy).toFixed(4);
    tr.click.sLat = +(y * m.ux - x * m.uy).toFixed(4);
  }
  if (tr.rq) tr.rq.cl.push(Math.round((now - tr.t0) * 100) / 100, +shot.d.toFixed(4), +shot.err.toFixed(4));
  if (shot.hit) {
    R.hits++;
    if (!G.sim) burst(targets[0].g.position, targetColorOf(S.game, S.cfg), targets[0].r);
    sfx.hit(); flashShot('hit');
    closeTrial(now, true);
  } else { sfx.miss(); flashShot('miss'); }
}

function endRound(now) {
  if (S.comparison) { endComparisonBlock(now); return; }
  const R = S.R, st = analyzeRound(R.trials), aim = roundAimStats(R.trials, st), last = S.round >= S.rounds.length - 1;
  const upd = { sens: S.sens, delta: 0, adj: 0, note: roundNote(st) };
  S.hist.push({ round: S.round, name: R.spec.name, sens: S.sens, next: upd.sens, delta: upd.delta, adj: upd.adj, note: upd.note, fine: !!upd.fine, confirm: last, ...st, ...aim, trials: R.trials.slice() });
  recRoundEnd(st, upd);
  hideTargets(); S.R = null;
  setSens(upd.sens);
  if (last) { finish(now); return; }
  S.round++;
  setPhase('between', now);
  sfx.round(); updateHud(); showCard();
}

function finish(now) {
  setPhase('result', now);
  if (document.pointerLockElement) document.exitPointerLock();
  el.hud.hidden = true; el.card.hidden = true; el.crosshair.hidden = true; el.hudHint.hidden = true;
  sfx.round();
  showResult();
}
