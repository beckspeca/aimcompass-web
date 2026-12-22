// 라운드 하나의 첫 움직임과 측정 품질 해석
import { createAimBenchmark } from './benchmark.js';
import { createSensitivityLadder } from './ladder.js';
import { clamp } from './util.js';

// 정지 표적의 첫 움직임과 측정 품질을 해석하는 기준.
export const TUNE = {
  B0: -0.025, LO: -0.07, HI: 0.02, SE_MIN: 0.012, D_REF: 8,
  SHORT_P: 0.25, REACT_MS: 120, SHORT_LAT: 0.35,
  GLIDE_P: 0.85, GLIDE_GAP: 29, RE_DIP: 0.75, RE_RISE: 0.05, RE_RATIO: 1.2, LAG: 25,
  CM_MIN: 5, CM_MAX: 150, OUT_MAX: 0.34, OUT_SIDE: 1, FPS_MIN: 45,
};

// 엉뚱하게 움직인 표적 한두 개에 끌려가지 않도록, 가운데 값에서 멀리 떨어진 것은 빼고 평균을 낸다
export function robustBias(items) {
  if (!items.length) return { bias: 0, se: 0, w: 0, n: 0, split: false };
  const wmed = arr => {
    const s = [...arr].sort((a, b) => a.v - b.v), half = s.reduce((a, b) => a + b.w, 0) / 2;
    let c = 0;
    for (const it of s) { c += it.w; if (c >= half) return it.v; }
    return s[s.length - 1].v;
  };
  const med = wmed(items.map(i => ({ v: i.e, w: i.w })));
  const mad = wmed(items.map(i => ({ v: Math.abs(i.e - med), w: i.w })));
  const lim = 2.5 * Math.max(0.03, 1.4826 * mad);
  let kept = items.filter(i => Math.abs(i.e - med) <= lim);
  // 지나친 것과 못 미친 것이 반반으로 갈리면 가운데 값이 한쪽 무리에 얹히고, 그 무리가 촘촘하면 반대쪽 무리가 통째로 "엉뚱한 것"이 되어 빠진다.
  // 그러면 표적 거리가 조금만 달라도 어느 쪽이 남느냐가 뒤집힌다. 많이 빼야 하는 라운드는 하나도 빼지 않고, 그만큼 커진 오차로 판단한다.
  let split = items.length - kept.length > Math.max(1, Math.floor(items.length * TUNE.OUT_MAX));
  // 다만 가운데 무리가 정상 범위 밖에 있고 빠지는 것도 거의 다 같은 쪽 밖이면 갈린 것이 아니다. 어느 무리가 남아도 고칠 방향이 같으므로 가운데 무리만 쓴다.
  // (감도가 크게 안 맞으면 절반 넘는 표적이 잴 수 있는 한계에 몰려, 한계에 못 미친 나머지가 모두 "먼 것"이 된다.
  //  이것까지 갈린 것으로 보면 방향이 뻔한데도 오차가 커져서 조금밖에 못 고친다.)
  const edge = med > TUNE.HI ? 1 : med < TUNE.LO ? -1 : 0;
  if (split && edge) {
    const other = items.filter(i => Math.abs(i.e - med) > lim && (edge > 0 ? i.e <= TUNE.HI : i.e >= TUNE.LO)).length;
    if (other <= TUNE.OUT_SIDE) split = false;
  }
  const nUnder = items.filter(i => i.e < TUNE.LO).length, nOver = items.filter(i => i.e > TUNE.HI).length;
  if (items.length >= 6 && nUnder >= Math.max(3, Math.ceil(items.length * 0.25)) && nOver >= Math.max(3, Math.ceil(items.length * 0.25))) split = true;
  if (split) kept = items;
  let sw = 0, se = 0, ss = 0;
  for (const i of kept) { sw += i.w; se += i.w * i.e; }
  const bias = se / sw;
  for (const i of kept) ss += i.w * (i.e - bias) ** 2;
  const sd = kept.length > 1 ? Math.sqrt(ss / (kept.length - 1)) : 0.08;
  return { bias, se: Math.max(TUNE.SE_MIN, sd / Math.sqrt(sw)), w: sw, n: kept.length, split };
}
export const benchmark = createAimBenchmark(TUNE.LO, TUNE.HI);
export const ladder = createSensitivityLadder(benchmark);

export function analyzeRound(trials) {
  let hits = 0, tSum = 0, shots = 0, tp = 0, cN = 0, cHit = 0, cOff = 0, cOver = 0, cUnder = 0, cSide = 0, fN = 0, fSum = 0;
  let cCenterSum = 0, cCenterW = 0, corrSum = 0, corrW = 0, reN = 0, backN = 0, stopN = 0, hitFlyN = 0;
  const items = [], movItems = [], clickItems = [];
  for (const t of trials) {
    shots += t.shots;
    if (t.fN > 0 && t.fSum > 0) { fN += t.fN; fSum += t.fSum; }
    if (t.how === 're') reN++;
    else if (t.how === 'back') backN++;
    else if (t.how === 'stop') stopN++;
    else if (t.how === 'hit') hitFlyN++;
    // 첫 클릭 순간 조준점이 표적 중심에서 떨어진 거리(반지름 대비)와, 빗나갔다면 진행 방향(지나침·못 미침)인지 옆 방향인지 구분한다
    const c = t.click;
    if (c) {
      cN++; cOff += c.d / t.rad;
      const lat = c.lat ?? Math.sqrt(Math.max(0, c.d * c.d - c.err * c.err));
      const axial = c.d <= t.rad || (Math.abs(c.err) > lat && Math.abs(c.err) > 0.5 * t.rad);
      if (c.d <= t.rad) cHit++;
      else if (axial) { if (c.err > 0) cOver++; else cUnder++; }
      else cSide++;
      if (axial && t.D0 >= Math.max(2, 2.5 * t.rad)) {
        const wC = (t.D0 * t.D0 / (t.D0 * t.D0 + TUNE.D_REF * TUNE.D_REF)) * (t.moving ? 0.45 : 1) * (c.d <= t.rad ? 1 : 0.75);
        clickItems.push({ e: clamp(c.err / Math.max(t.D0, 4 * t.rad), -0.32, 0.32), w: wC });
        if (t.rad > 0) { cCenterSum += clamp(c.err / t.rad, -1.6, 1.6) * wC; cCenterW += wC; }
      }
    }
    if (t.hit) { hits++; tSum += t.time; tp += Math.log2(t.D0 / (2 * t.rad) + 1) / (t.time / 1000); }
    const m = t.primary;
    if (m && m.D >= Math.max(2, 2.5 * t.rad)) {
      const wM = m.D * m.D / (m.D * m.D + TUNE.D_REF * TUNE.D_REF);
      if (!t.moving) {
        items.push({ e: clamp(m.err / m.D, -0.45, 0.45), w: wM });
        if (c) { corrSum += clamp((c.err - m.err) / m.D, -0.35, 0.35) * wM; corrW += wM; }
      } else {
        movItems.push({ e: clamp(m.err / m.D, -0.35, 0.35), w: 0.45 * wM });
      }
    }
  }
  const rb = robustBias(items);
  const directions = benchmark.directionProfile(trials);
  const directionConflict = directions.some(d => d.sign > 0) && directions.some(d => d.sign < 0);
  const rbMov = robustBias(movItems);
  const rbClick = robustBias(clickItems);
  const movingOnly = trials.length > 0 && trials.every(t => t.moving);
  const clickBias = rbClick.n >= 3 ? rbClick.bias : 0;
  const clickSe = rbClick.n >= 3 ? rbClick.se : 0.03;
  const clickCenter = cCenterW > 0 ? cCenterSum / cCenterW : 0;
  const corrBias = corrW > 0 ? corrSum / corrW : 0;
  const detailBias = movingOnly
    ? (rbMov.n >= 4 ? clamp(0.65 * rbMov.bias + 0.35 * clickBias, -0.25, 0.25) : 0)
    : (rb.n > 0 ? rb.bias + 0.24 * clamp(clickBias, -0.06, 0.06) : 0);
  return {
    n: trials.length, hits, shots, acc: shots ? hits / shots : 0, avgTime: hits ? tSum / hits : 0,
    bias: rb.bias, se: rb.se, weight: rb.w, usable: rb.n, aimed: items.length, split: rb.split, tp: hits ? tp / hits : 0,
    movingOnly, directionConflict, clicks: cN, firstHits: cHit, clickOff: cN ? cOff / cN : 0, clickOver: cOver, clickUnder: cUnder, clickSide: cSide,
    clickBias, clickSe, clickCenter, corrBias, reN, backN, stopN, hitFlyN,
    movBias: rbMov.bias, movSe: rbMov.se, movWeight: rbMov.w, movUsable: rbMov.n, detailBias,
    fps: fN >= 15 && fSum > 0 ? +(fN * 1000 / fSum).toFixed(1) : 0,
  };
}
const slowFrames = st => st.fps > 0 && st.fps < TUNE.FPS_MIN;
export const sensLimits = (game, dpi) => [Math.max(game.min, 360 * 2.54 / (game.yaw * dpi * TUNE.CM_MAX)), Math.min(game.max, 360 * 2.54 / (game.yaw * dpi * TUNE.CM_MIN))];

// 회전 거리가 연구에서 성과가 고르게 좋았던 구간 안인지 알려 주는 문구
export function rangeText(cm) {
  const { min, max } = benchmark.studyRange, where = benchmark.rangeNote(cm);
  return where === 'inside' ? `연구에서 조준 성과가 고르게 좋았던 ${min}~${max} cm 구간 안입니다.`
    : `연구에서 조준 성과가 고르게 좋았던 ${min}~${max} cm 구간보다 ${where === 'fast' ? '짧습니다(감도가 높은 편)' : '깁니다(감도가 낮은 편)'}.`;
}

export function roundNote(st) {
  if (st.movingOnly) return 'moving';
  if (!st.fps || slowFrames(st)) return 'fps';
  if (st.usable < 6) return 'few';
  if (st.directionConflict || st.split) return 'direction';
  return st.bias > benchmark.band[1] ? 'over' : st.bias < benchmark.band[0] ? 'under' : 'ok';
}

export function roundAimStats(trials, st) {
  let rN = 0, rSum = 0, flN = 0, flSum = 0, crN = 0, crSum = 0, pkN = 0, pkSum = 0;
  for (const t of trials) {
    if (t.react > 0 && t.react < 2000) { rN++; rSum += t.react; }
    if (t.flick > 0 && t.flick < 2500) { flN++; flSum += t.flick; }
    if (t.hit && t.corr >= 0 && t.corr < 2500) { crN++; crSum += t.corr; }
    if (t.peak > 0) { pkN++; pkSum += t.peak; }
  }
  const firstRate = st.n ? st.firstHits / st.n : 0;   // 클릭 없이 끝난 표적도 분모에 넣는다
  const centerScore = st.clicks ? clamp(1 - st.clickOff / 1.45, 0, 1) : 0;
  const speedScore = st.hits ? clamp((st.tp - 2.2) / 5.3, 0, 1) : 0;
  const biasScore = st.usable ? clamp(1 - Math.abs(st.bias - TUNE.B0) / 0.22, 0, 1) : 0;
  const aimScore = Math.round(clamp(firstRate * 36 + centerScore * 24 + speedScore * 24 + biasScore * 16, 0, 100));
  return {
    firstRate: +(firstRate * 100).toFixed(1),
    avgReact: rN ? Math.round(rSum / rN) : 0,
    avgFlick: flN ? Math.round(flSum / flN) : 0,
    avgCorr: crN ? Math.round(crSum / crN) : 0,
    avgPeak: pkN ? Math.round(pkSum / pkN) : 0,
    aimScore,
  };
}
