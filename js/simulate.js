// 자동 점검용 가상 사용자
import { RAD, wrap180, mulberry32, angDist } from './util.js';
import { degPerCount } from './sens.js';
import { camera } from './engine.js';
import { G, inK, S, el } from './state.js';
import { gameById } from './games.js';
import { selectGame, onInput } from './menu.js';
import { startRun, fire } from './run.js';
import { tick } from './loop.js';
import { addMouse } from './input.js';
import { startPractice } from './practice.js';
import { startComparison } from './comparison.js';

// 손에 익은 감도(ideal)가 정해진 가상 사용자가 다른 감도(start)에서 시작했을 때 어디로 가는지 본다.
// natural: 첫 움직임이 원래 못 미치는 정도(손버릇), noise: 표적마다 흔들리는 정도
// carry: 새 감도에 계속 적응해 가는 사용자(adaptMax 1이면 어떤 감도든 끝까지 적응), 없으면 라운드마다 절반까지만 적응
// overlap: 첫 움직임이 끝나기 몇 ms 전에 고치는 움직임이 겹쳐 시작되는지, clickFirst: 첫 움직임 끝에 바로 쏘는 비율
// lean: 오른쪽 표적에서만 첫 움직임이 더 나가는 비율 (감도와 무관한 손버릇)
// wild: 엉뚱하게 움직이는 표적의 비율, drift: 앞 표적을 쏜 직후 손이 밀리는 각도, frame: 화면 한 장의 시간(ms)
export function simulate(o = {}) {
  const base = gameById(o.game || 'valorant'), ideal = o.ideal || base.sens, start0 = o.start || ideal * 1.6;
  const rnd = mulberry32(o.seed || 7), gauss = () => { let u = 0; for (let i = 0; i < 6; i++) u += rnd(); return (u - 3) / Math.SQRT1_2; };
  const FR = o.frame || 4, natural = o.natural ?? -0.03, noise = o.noise ?? 0.05, aMax = o.adaptMax ?? (o.carry ? 1 : 0.5), aRate = o.adaptRate ?? 0.05;
  const mj = u => u <= 0 ? 0 : u >= 1 ? 1 : u * u * u * (10 - 15 * u + 6 * u * u);
  const realRandom = Math.random; Math.random = rnd;
  // compare: 후보가 생기면 블라인드 비교까지 이어서 한다 · rec: 사람이 할 때처럼 측정 기록을 남긴다 · idle: 마우스를 전혀 안 움직인다 · side: 첫 움직임이 거리는 맞지만 옆으로 표적 반지름의 몇 배 빗나간다
  // noFix: 고치는 움직임 없이 첫 움직임 끝에 한 번 쏘고 만다
  G.sim = true; G.simKeep = !!o.keep; G.simRec = !!o.rec;
  // 마우스는 hz로 값을 보내고, 브라우저는 화면 한 장(FR ms)마다 그 사이 값을 합쳐서 한 번에 넘긴다
  // aspect: 화면 가로세로 비율, osScale: 브라우저가 마우스 값에 곱해서 넘기는 배율(원래 값을 못 받는 브라우저), fix: 그 배율을 DPI 확인으로 보정했는지
  // hitch·hitchMs: 화면 몇 장마다 한 번씩 몇 ms 멈추는지, noStamp: 마우스 값이 온 시각을 브라우저가 알려 주지 않는 경우, phase: 마우스와 화면이 어긋난 정도(ms)
  const POLL = 1000 / (o.hz || 1000);
  const keepEnv = [G.rawInput, G.inScale, camera.aspect];
  if (o.aspect) { camera.aspect = o.aspect; camera.updateProjectionMatrix(); }
  G.rawInput = o.osScale ? false : true; G.inScale = o.osScale && o.fix ? 1 / o.osScale : 1;
  const OS = o.osScale || 1;
  let t = 1000, tf = 0, pf = o.phase || 0, rawX = 0, rawY = 0, penX = 0, penY = 0, penT = 0, fN = 0, FRc = FR;
  const flush = () => { penX += rawX; penY += rawY; rawX = rawY = 0; if (penX || penY) addMouse(penX, penY, t); penX = penY = 0; };
  const step = () => {
    t += 1; pf += 1; tf += 1;
    if (pf >= POLL) { pf -= POLL; if (rawX || rawY) { penX += rawX; penY += rawY; rawX = rawY = 0; penT = t; } }
    if (tf >= FRc) {
      tf -= FRc; if (penX || penY) addMouse(penX, penY, o.noStamp ? t : penT); penX = penY = 0; tick(t);
      FRc = o.hitch && ++fN % o.hitch === 0 ? (o.hitchMs || 150) : FR;
    }
  };
  const shoot = () => { flush(); fire(t); };
  const run = ms => { for (let e = 0; e < ms; e++) step(); };
  // 부드럽게 가속했다 멈추는 움직임 여러 개를 겹쳐서 재생한다 (at: 시작 ms, dur: 걸리는 ms, yaw·pitch: 도)
  const play = (moves, total) => {
    const k = S.k * inK(); let ax = 0, ay = 0;
    for (let e = 1; e <= total; e++) {
      let x = 0, y = 0;
      for (const m of moves) { const f = mj((e - m.at) / m.dur); x += m.yaw * f; y += m.pitch * f; }
      const dx = Math.round(x / k - ax), dy = Math.round(-y / k - ay);
      ax += dx; ay += dy;
      rawX += dx; rawY += dy;
      step();
      if (!S.R) break;
    }
  };
  const once = (start, cross) => {
    selectGame(base.id); el.inDpi.value = o.dpi || 800; el.inSens.value = start; onInput();
    G.last = t;
    if (o.practice) startPractice(o.practice); else startRun(t, { ...(o.values ? { values: o.values } : {}), ...(cross ? { cross } : {}), ...(o.ladder ? { ladder: true } : {}), ...(o.control ? { control: true } : {}), ...(o.cfg ? { cfg: o.cfg } : {}) });
    if (G.phase !== 'ready') throw new Error('시작하지 못했습니다: ' + el.menuError.textContent);
    return drive(start);
  };
  // 지금 준비된 측정을 결과 화면까지 쏜다
  const drive = start => {
    // 손이 실제로 느끼는 감도: 마우스가 보낸 값 1당 도는 각도 (브라우저가 곱한 배율과 보정을 모두 거친 값)
    const felt = () => Math.log(S.k * OS * inK());
    const kStar = Math.log(degPerCount(S.game, ideal));
    let kExp = kStar * (1 - aMax) + felt() * aMax;
    const trk = { n: 0, miss: 0, sum: 0, abs: 0 };
    let guard = 0;
    while (G.phase !== 'result' && guard++ < 4000) {
      if (G.phase === 'ready' || G.phase === 'between') { if (o.stopAfter && S.hist.length >= o.stopAfter) break; run(600); shoot(); continue; }
      if (G.phase !== 'playing') break;
      const R = S.R, tr = R.trial, kCur = felt(), idx = R.trials.length, fresh = !tr.sim;
      tr.sim = true;
      if (o.idle) { run(tr.tmo + 20); continue; }
      if (o.carry) kExp += (kStar * (1 - aMax) + kCur * aMax - kExp) * aRate;
      else { const ad = Math.min(aMax, idx * aRate); kExp = kStar * (1 - ad) + kCur * ad; }
      // drift: 앞 표적을 쏜 뒤 손이 밀리는 크기(도), driftAt: 새 표적이 나오고 몇 ms 뒤에 밀리는지, driftTo: 1이면 늘 표적 쪽으로 밀림
      if (o.drift) {
        if (o.driftAt) run(o.driftAt);
        const a = o.driftTo ? Math.atan2(tr.tp - S.pitch, wrap180(tr.ty - S.yaw) * Math.cos(S.pitch * RAD)) + gauss() * 0.15 : rnd() * Math.PI * 2;
        play([{ at: 0, dur: 70, yaw: o.drift * Math.cos(a) / (o.driftTo ? Math.cos(S.pitch * RAD) : 1), pitch: o.drift * Math.sin(a) }], 70);
      }
      run(170 + Math.round(rnd() * 60));
      let dy = wrap180(tr.ty - S.yaw), dp = tr.tp - S.pitch;
      const D = Math.hypot(dy * Math.cos(S.pitch * RAD), dp);
      let gain = Math.exp(kCur - kExp) * (1 + natural) * (1 + gauss() * noise);
      if (o.lean && dy > 0) gain *= 1 + o.lean;   // 오른쪽으로 갈 때만 지나치는 손버릇
      if (o.wild && rnd() < o.wild) gain *= rnd() < 0.5 ? 0.55 : 1.45;
      const a = gauss() * 0.02, dur = Math.round(110 + 45 * Math.log2(D / (2 * tr.rad) + 1));
      const p1 = { at: 0, dur, yaw: (dy * Math.cos(a) - dp * Math.sin(a)) * gain, pitch: (dy * Math.sin(a) + dp * Math.cos(a)) * gain };
      if (o.side) {
        const c = Math.cos(S.pitch * RAD), ph = Math.atan2(dp, dy * c), off = o.side * tr.rad * (rnd() < 0.5 ? -1 : 1);
        p1.yaw -= Math.sin(ph) * off / c; p1.pitch += Math.cos(ph) * off;
      }
      const moves = [p1], early = !!o.clickFirst && rnd() < o.clickFirst;
      let total = dur, lapped = false;
      if (!early && o.overlap != null) {
        const ry = dy - p1.yaw, rp = dp - p1.pitch;
        if (Math.hypot(ry * Math.cos(S.pitch * RAD), rp) > tr.rad * 0.6) {
          moves.push({ at: dur - o.overlap, dur: 90, yaw: ry + gauss() * tr.rad * 0.25, pitch: rp + gauss() * tr.rad * 0.25 });
          total = dur - o.overlap + 90; lapped = true;
        }
      }
      play(moves, total);
      if (early && S.R === R && R.trial === tr) shoot();
      run(lapped ? 40 : (o.pause ?? 110));
      if (o.noFix) {
        if (S.R === R && R.trial === tr) shoot();
        for (let w = 0; w < 400 && S.R === R && R.trial === tr; w++) run(20);
      }
      for (let c = 0; c < 6 && S.R === R && R.trial === tr; c++) {
        if (angDist(S.yaw, S.pitch, tr.ty, tr.tp) > tr.rad * 0.6) {
          dy = wrap180(tr.ty - S.yaw) + (tr.move ? tr.move.w * 0.13 : 0); dp = tr.tp - S.pitch;
          play([{ at: 0, dur: 90, yaw: dy + gauss() * tr.rad * 0.25, pitch: dp + gauss() * tr.rad * 0.25 }], 90); run(40);
        }
        if (S.R === R && R.trial === tr) shoot();
      }
      // 측정기가 잰 첫 움직임과 실제 첫 움직임의 차이 (서 있는 표적만)
      const recd = R.trials[idx];
      if (fresh && recd && !recd.moving && D >= Math.max(2, 2.5 * tr.rad)) {
        trk.n++;
        if (!recd.primary) trk.miss++;
        else { const e = recd.primary.err / recd.primary.D - (gain - 1); trk.sum += e; trk.abs += Math.abs(e); }
      }
    }
    const m = Math.max(1, trk.n - trk.miss);
    const result = G.phase !== 'result' || S.practice ? null : S.ladderResult ? S.ladderResult : { ...S.decision, candidate: S.candidate, evidence: S.evidence, tendency: S.tendency };
    return {
      result,
      phase: G.phase, game: base.id, start: +(+start).toFixed(4), ideal, final: +S.sens.toFixed(4), ratio: +(S.sens / ideal).toFixed(3), vsStart: +(S.sens / start).toFixed(3),
      track: { n: trk.n, miss: trk.miss, mean: +(trk.sum / m).toFixed(4), abs: +(trk.abs / m).toFixed(4) }, poll: +S.poll.toFixed(2), jams: S.jams,
      rounds: S.hist.map(h => ({ sens: +h.sens.toFixed(4), hits: `${h.hits}/${h.n}`, usable: h.usable, w: +h.weight.toFixed(1), bias: +h.bias.toFixed(3), se: +h.se.toFixed(3), note: h.note, delta: +h.delta.toFixed(3), first: `${h.firstHits}/${h.n}`, off: +h.clickOff.toFixed(2) })),
    };
  };
  try {
    const A = once(start0);
    // compare: 후보가 생기면 이어서 블라인드 비교까지 한다
    if (o.compare) {
      if (G.phase !== 'result' || S.candidate == null) return { ...A, blind: null };
      const parent = S; startComparison([start0, S.candidate]); drive(start0);
      return { ...A, blind: parent.blind, result: { ...parent.decision, candidate: parent.candidate, evidence: parent.evidence } };
    }
    if (!o.cross || G.phase !== 'result') return A;
    if (S.candidate == null) return { A, B: null };
    const B = once(S.candidate, { start: start0, candidate: S.candidate, evidence: S.evidence });
    return { A, B };
  } finally {
    Math.random = realRandom; G.sim = false; G.simKeep = false; G.simRec = false; G.last = performance.now();
    [G.rawInput, G.inScale, camera.aspect] = keepEnv; camera.updateProjectionMatrix();
  }
}
