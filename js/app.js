/* 감도 찾기 3D : 표적 8라운드로 마우스 감도를 자동으로 찾는 웹페이지 */
(() => {
'use strict';

// ═════════════════════════ 1. 게임 프로필 ═════════════════════════
// yaw: 감도 1일 때 마우스 1카운트가 돌리는 각도(도)
// fovType: h169 = 16:9 가로 시야각, h43 = 4:3 가로 시야각, v = 세로 시야각
// style: tactical = 머리 높이 위주의 좌우 조준, mobile = 위아래까지 넓게 움직이는 조준
const GAMES = [
  { id: 'valorant', name: 'VALORANT', yaw: 0.07, sens: 0.4, step: 0.001, dec: 3, uiStep: 0.001, uiDec: 3, min: 0.01, max: 10,
    fov: 103, fovType: 'h169', fovFixed: true, style: 'tactical', arena: 'lanes', arenaName: '실내 사격 레인', color: '#ffb020' },
  { id: 'cs2', name: 'Counter-Strike 2', yaw: 0.022, sens: 1.25, step: 0.001, dec: 3, uiStep: 0.01, uiDec: 2, min: 0.05, max: 20,
    fov: 90, fovType: 'h43', fovFixed: true, style: 'tactical', arena: 'warehouse', arenaName: '창고 훈련장', color: '#2ee6d6' },
  { id: 'apex', name: 'Apex Legends', yaw: 0.022, sens: 1.5, step: 0.001, dec: 3, uiStep: 0.1, uiDec: 1, min: 0.1, max: 20,
    fov: 90, fovMin: 70, fovMax: 110, fovType: 'h43', style: 'mobile', arena: 'canyon', arenaName: '협곡 야외 사격장', color: '#a4ff3d' },
  { id: 'ow2', name: 'Overwatch 2', yaw: 0.0066, sens: 5, step: 0.01, dec: 2, uiStep: 0.01, uiDec: 2, min: 0.1, max: 100,
    fov: 103, fovMin: 80, fovMax: 103, fovType: 'h169', style: 'mobile', arena: 'plaza', arenaName: '도심 훈련 광장', color: '#ff4d2e' },
  { id: 'fortnite', name: 'Fortnite', yaw: 0.005555, sens: 7, step: 0.01, dec: 2, uiStep: 0.1, uiDec: 1, min: 0.1, max: 100, unit: '%',
    fov: 80, fovType: 'h169', fovFixed: true, style: 'mobile', arena: 'island', arenaName: '초원 섬 훈련장', color: '#ff3d9a' },
  { id: 'cod', name: 'Call of Duty', yaw: 0.0066, sens: 5, step: 0.01, dec: 2, uiStep: 0.01, uiDec: 2, min: 0.1, max: 100,
    fov: 80, fovMin: 60, fovMax: 120, fovType: 'h169', style: 'mobile', arena: 'depot', arenaName: '컨테이너 야적장', color: '#00e0ff' },
  { id: 'r6', name: 'Rainbow Six Siege', yaw: 0.00572957795, sens: 6, step: 0.01, dec: 2, uiStep: 1, uiDec: 0, min: 1, max: 100,
    fov: 60, fovMin: 60, fovMax: 90, fovType: 'v', style: 'tactical', arena: 'killhouse', arenaName: '실내 진입 훈련장', color: '#4dff88' },
  { id: 'custom', name: '직접 설정', yaw: 0.022, sens: 1, step: 0.001, dec: 3, uiStep: 0.001, uiDec: 3, min: 0.001, max: 1000, custom: true,
    fov: 103, fovMin: 60, fovMax: 130, fovType: 'h169', style: 'mobile', arena: 'grid', arenaName: '기본 격자 훈련장', color: '#ff5a36' },
];

// ═════════════════════════ 2. 작은 도구 ═════════════════════════
const RAD = Math.PI / 180;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const wrap180 = d => ((d + 180) % 360 + 360) % 360 - 180;
const $ = id => document.getElementById(id);
function mulberry32(a) {
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
// 두 방향(도) 사이의 각도
function angDist(y1, p1, y2, p2) {
  const c = Math.sin(p1 * RAD) * Math.sin(p2 * RAD) + Math.cos(p1 * RAD) * Math.cos(p2 * RAD) * Math.cos((y1 - y2) * RAD);
  return Math.acos(clamp(c, -1, 1)) / RAD;
}
const dirOf = (yaw, pitch) => ({ x: Math.sin(yaw * RAD) * Math.cos(pitch * RAD), y: Math.sin(pitch * RAD), z: -Math.cos(yaw * RAD) * Math.cos(pitch * RAD) });

// ═════════════════════════ 3. 감도 계산 ═════════════════════════
const degPerCount = (game, sens) => game.yaw * sens;
const cm360 = (game, sens, dpi) => 360 / (game.yaw * sens * dpi) * 2.54;
function vfovOf(game, fov) {
  if (game.fovType === 'v') return fov;
  const k = game.fovType === 'h43' ? 3 / 4 : 9 / 16;
  return 2 * Math.atan(Math.tan(fov * RAD / 2) * k) / RAD;
}
const roundToStep = (game, v) => clamp(+(Math.round(v / game.step) * game.step).toFixed(game.dec), game.min, game.max);
const fmtSens = (game, v) => v.toFixed(game.dec) + (game.unit || '');
const fmtExact = (game, v) => v.toFixed(Math.max(3, game.dec));
const fmtPct = (v, d = 0) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(d) + '%';

// ═════════════════════════ 4. 감도 조절 규칙 ═════════════════════════
// 표적을 향한 첫 움직임이 멈춘 곳을 잰다. 표적을 지나쳤으면 감도가 높은 것이고, 못 미쳤으면 낮은 것이다.
// 첫 움직임이 조금 못 미치는 정도는 사람마다 다른 손버릇이라, 정상 범위(LO~HI) 안이면 감도를 건드리지 않는다.
// 범위를 확실히 벗어났을 때만 범위 가운데(B0)를 향해 고치고, 감도를 바꿔도 쏠림이 그대로면 손버릇으로 보고 멈춘다.
// 1~7라운드 뒤에만 고치고, 8라운드는 찾은 감도를 확인만 한다.
const TUNE = {
  B0: -0.025, LO: -0.07, HI: 0.02,   // 정상 범위와 그 가운데 (음수 = 못 미침)
  SE_MIN: 0.012,   // 라운드 쏠림의 오차를 이보다 작게 보지 않는다
  SE_OK: 0.03,     // 오차가 이보다 큰 라운드는 고치는 폭을 줄인다
  D_REF: 8,        // 이보다 가까운 표적은 손 떨림 몫이 커서 가볍게 센다 (도)
  PROVEN_GAIN: 0.87,  // 감도에 따라 쏠림이 줄었다는 근거가 있을 때만 남은 라운드의 보정을 충분히 한다
  GAIN: [0.9, 0.85, 0.75, 0.65, 0.55, 0.5, 0.45],
  CAP: [0.22, 0.2, 0.17, 0.14, 0.11, 0.09, 0.07],   // 한 라운드에 바꿀 수 있는 최대 비율
  UNDER_EDGE: -0.095,  // 약한 못 미침만으로는 감도를 올리지 않는다. 감도에 반응한 근거가 없으면 이 선을 오차까지 넘어야 한다.
  UNDER_FAST: -0.135,  // 이보다 확실히 못 미칠 때만 한 라운드로 올린다. 그 외에는 두 유효 라운드에서 확인한다.
  HABIT_MOVE: 0.05, HABIT_RESP: 0.5,    // 감도를 이만큼 넘게 바꿨는데 쏠림이 그 절반도 안 따라오면 손버릇
  SAT: 0.3,        // 쏠림이 이보다 크면 잴 수 있는 한계에 가까워(실제보다 작게 재진다) 반응 비교의 기준으로 계속 쓰지 않는다
  WARM_MIN: 0.15,  // 워밍업(1라운드)은 손이 덜 풀려 있어, 가운데에서 이만큼 넘게 벗어났을 때만 감도를 고친다
  // 거리의 40%도 못 간 첫 움직임을 "많이 못 미침"으로 받아 주는 조건: 이만큼은 갔고, 표적이 나온 뒤 이만큼 지나 출발했고, 표적 쪽으로 곧게 갔다
  // SHORT_P를 0.15로 낮추면 표적 쪽으로 조금 움찔한 뒤 본 움직임을 하는 사람의 감도를 크게 올려 버린다(가상 사용자: 3° 움찔 → 1.5배). 0.25면 시작이 0.2배여도 잡는다
  SHORT_P: 0.25, REACT_MS: 120, SHORT_LAT: 0.35,
  GLIDE_P: 0.85, GLIDE_GAP: 29,  // 표적 가까이에서 계속 접근하면 감속만으로 잘라내지 않는다 (도달 비율·ms)
  RE_DIP: 0.75, RE_RISE: 0.05, RE_RATIO: 1.2, LAG: 25,    // 덜 멈춘 채 다시 빨라진 것으로 보는 기준 (가장 빨랐던 속도 대비)
  STABLE: 0.035, RANGE: 0.045,
  CM_MIN: 5, CM_MAX: 150,
  // 아래 다섯은 사람이 직접 한 측정 기록으로 다시 맞출 임시값이다
  // OUT_MAX: 가운데에서 멀다고 뺄 수 있는 표적은 한 라운드의 이 비율(3분의 1)까지. 더 많이 빼야 한다면 엉뚱한 몇 개가 아니라 두 갈래로 갈린 것이라 하나도 빼지 않는다.
  // 0.25로 두면 표적 일곱 개에 하나꼴로 엉뚱하게 움직이는 사람이 열 라운드에 한 번 "가릴 수 없음"이 되고(0.34면 서른 번에 한 번), 0.5면 반반으로 갈렸을 때 결과가 뒤집힌다(check/outmax.mjs)
  OUT_MAX: 0.34,
  OUT_SIDE: 1,     // 빠지는 표적 가운데 정상 범위 안이나 건너편에 있는 것이 이 개수까지면, 많이 빠지더라도 갈린 것으로 보지 않는다 (나머지는 모두 같은 쪽으로 벗어난 것)
  HIT_MIN: 0.5,   // 이 비율 미만이면 새 감도 보정과 최종 확인을 보류한다
  FPS_MIN: 45,    // 초당 프레임이 이보다 낮으면 첫 움직임과 미세 보정을 가리기 어려워 8라운드 확정 추천을 보류한다
  SE_PASS: 0.05,   // 라운드 쏠림의 오차가 이보다 크면 정상 범위 안인지 밖인지 가릴 수 없다고 본다 (정상 범위 폭의 절반이 0.045)
  CROSS_MIN: 0.06, // 교차 확인은 앞 결과에서 이만큼(로그) 넘게 떨어진 감도에서 시작해야 뜻이 있다
  CROSS_SPREAD: 0.05, // 두 감도의 차이는 작은 값에 대한 실제 비율로 비교한다
};

// 엉뚱하게 움직인 표적 한두 개에 끌려가지 않도록, 가운데 값에서 멀리 떨어진 것은 빼고 평균을 낸다
function robustBias(items) {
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

const benchmark = createAimBenchmark(TUNE.LO, TUNE.HI);
function analyzeRound(trials) {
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

const fewData = st => st.usable < 4 || st.weight < 1.5;
const lowHit = st => st.n > 0 && st.hits < TUNE.HIT_MIN * st.n;
const passed = note => note === 'ok' || note === 'habit' || note === 'accurate';
const judged = note => passed(note) || note === 'over' || note === 'under';
const slowFrames = st => st.fps > 0 && st.fps < TUNE.FPS_MIN;
const closeSens = (a, b) => Math.max(a, b) <= Math.min(a, b) * (1 + TUNE.CROSS_SPREAD) * (1 + Number.EPSILON);
// 5%를 넘는 범위가 표시 자릿수 때문에 5% 이내로 보이면 원래 숫자로 표시한다.
function rangeEndFormatter(game, lo, hi) {
  const format = v => fmtExact(game, v);
  return !closeSens(lo, hi) && closeSens(Number(format(lo)), Number(format(hi))) ? String : format;
}
const biasSide = st => st.bias - st.se > TUNE.HI ? 1 : st.bias + st.se < TUNE.LO ? -1 : 0;
const newCtl = (cross = 0) => ({
  seek: 0, habit: 0, habitMove: 0, habitBias: 0, habitSe: 0, check: 0, proven: 0, warm: 0,
  refBias: 0, refSe: 0, cum: 0, stuck: 0, underVotes: 0, edges: 0, baseline: null, probe: null, cross,
  obs: [], moved: 0, reversals: 0, lastSign: 0, bracket: null, fineCount: 0, zeroSens: 0, totalMove: 0, slope: 0.82,
});
const inBand = b => b >= TUNE.LO && b <= TUNE.HI;
const firstHitsSteady = st => st.clicks >= 4 && st.firstHits >= 0.75 * st.n;
const sensLimits = (game, dpi) => [Math.max(game.min, 360 * 2.54 / (game.yaw * dpi * TUNE.CM_MAX)), Math.min(game.max, 360 * 2.54 / (game.yaw * dpi * TUNE.CM_MIN))];

// 누적 관측치(ctl.obs)를 바탕으로 현재 감도에서의 사후 오차(postBias, postSe)와 로그-선형 영점 감도(zeroSens)를 정밀 추정한다
function estimatePosterior(sens, r, ctl) {
  const obs = ctl.obs || [];
  if (!obs.length) return { postBias: TUNE.B0, postSe: 0.04, zeroSens: sens, slope: 0.82, hasBracket: false };
  const logCur = Math.log(sens);
  let sw = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (const o of obs) {
    const w = (0.86 ** Math.max(0, r - o.r)) / Math.max(o.se * o.se, TUNE.SE_MIN * TUNE.SE_MIN);
    const y = Math.log1p(clamp(o.detailBias, -0.45, 0.45));
    sw += w; sx += w * o.logS; sy += w * y; sxx += w * o.logS * o.logS; sxy += w * o.logS * y;
  }
  const varX = sxx - (sx * sx) / Math.max(1e-9, sw);
  const rawSlope = varX > 1e-4 ? (sxy - (sx * sy) / sw) / varX : 0.82;
  const slope = clamp(varX > 4e-4 ? 0.55 * rawSlope + 0.45 * 0.82 : 0.82, 0.48, 1.22);

  let pw = 0, pb = 0;
  for (const o of obs) {
    const dLog = logCur - o.logS;
    const shifted = (1 + o.detailBias) * Math.exp(slope * dLog) - 1;
    const v = o.se * o.se + (0.20 * dLog) ** 2;
    const w = (0.86 ** Math.max(0, r - o.r)) / Math.max(v, TUNE.SE_MIN * TUNE.SE_MIN);
    pw += w; pb += w * shifted;
  }
  const postBias = pw > 0 ? pb / pw : TUNE.B0;
  const postSe = pw > 0 ? Math.max(0.005, 1 / Math.sqrt(pw)) : 0.03;

  let zeroLog = logCur - (Math.log1p(clamp(postBias, -0.45, 0.45)) - Math.log1p(TUNE.B0)) / slope;
  let hasBracket = false;
  if (ctl.bracket && ctl.bracket.loSens && ctl.bracket.hiSens && ctl.bracket.loBias < TUNE.B0 && ctl.bracket.hiBias > TUNE.B0) {
    const bLo = ctl.bracket.loBias, bHi = ctl.bracket.hiBias;
    const t = clamp((TUNE.B0 - bLo) / Math.max(1e-6, bHi - bLo), 0.1, 0.9);
    const brkLog = Math.log(ctl.bracket.loSens) * (1 - t) + Math.log(ctl.bracket.hiSens) * t;
    zeroLog = 0.55 * brkLog + 0.45 * zeroLog;
    hasBracket = true;
  }
  const zeroSens = Math.exp(clamp(zeroLog, logCur - 0.25, logCur + 0.25));
  return { postBias, postSe, zeroSens, slope, hasBracket };
}

function checkUnderProbe(sens, st, r, ctl) {
  const p = ctl.probe;
  const usable = !fewData(st) && !slowFrames(st) && !st.split && !st.directionConflict && !lowHit(st) && st.se <= TUNE.SE_OK;
  const step = Math.log(sens / p.sens);
  const closer = Math.abs(Math.log1p(p.bias) - Math.log1p(TUNE.B0)) - Math.abs(Math.log1p(st.bias) - Math.log1p(TUNE.B0));
  let pW = p.w || 0, pBias = p.avgBias ?? st.bias, minC = p.minC ?? Infinity, nU = p.nU || 0;
  if (usable) {
    const w = 1 / Math.max(st.se, TUNE.SE_MIN) ** 2;
    pBias = (pW * (p.avgBias ?? 0) + w * st.bias) / (pW + w);
    pW += w; nU++;
    if (closer < minC) minC = closer;
  }
  const cumCloser = Math.abs(Math.log1p(p.bias) - Math.log1p(TUNE.B0)) - Math.abs(Math.log1p(pBias) - Math.log1p(TUNE.B0));
  const pSe = pW > 0 ? Math.max(TUNE.SE_MIN, 1 / Math.sqrt(pW)) : st.se;
  const improved = usable && closer >= Math.max(TUNE.HABIT_RESP * step, 1.3 * Math.hypot(p.se, st.se));
  const support = p.support + Number(improved);
  if (r < TUNE.GAIN.length - 1) {
    ctl.probe = { ...p, support: improved ? support : p.support, w: pW, avgBias: pBias, minC, nU };
    const note = lowHit(st) ? 'miss' : fewData(st) ? 'few' : slowFrames(st) ? 'fps' : st.directionConflict ? 'direction' : st.split ? 'loose' : 'probeWait';
    return { sens, delta: 0, adj: 0, note };
  }
  ctl.probe = null;
  const steadyImprove = usable && nU >= 3 && minC >= 0.35 * step && cumCloser >= Math.max(0.45 * step, 1.45 * Math.hypot(p.se, pSe)) && closer >= Math.max(0.62 * step, 1.45 * Math.hypot(p.se, st.se));
  if ((improved && support >= 2) || steadyImprove) {
    ctl.proven = 1; ctl.moved = 1;
    const rem7 = (st.detailBias ?? st.bias) - TUNE.B0;
    if (rem7 < -0.012) {
      const d7 = clamp(-rem7 * 0.42, 0.004, 0.032);
      const next7 = sens * Math.exp(d7);
      return { sens: next7, delta: Math.log(next7 / sens), adj: rem7, note: 'probeKept', fine: true };
    }
    return { sens, delta: 0, adj: 0, note: 'probeKept' };
  }
  return { sens: p.sens, delta: -step, adj: 0, note: 'restore' };
}

function tuneStep(sens, st, r, game, dpi, ctl) {
  // 시험 감도는 마지막 관찰에서도 근거가 부족하면 기존 값으로 복귀한다.
  if (ctl.probe) return checkUnderProbe(sens, st, r, ctl);
  if (lowHit(st)) {
    ctl.underVotes = 0;
    ctl.stuck = 0;
    return { sens, delta: 0, adj: 0, note: 'miss' };
  }
  let adj = 0, note = 'ok', undo = 0, startProbe = false, isFine = false;
  const [lo, hi] = sensLimits(game, dpi);

  if (st.directionConflict || (!fewData(st) && (slowFrames(st) || st.split))) {
    ctl.underVotes = 0; ctl.stuck = 0;
    return { sens, delta: 0, adj: 0, note: slowFrames(st) ? 'fps' : st.directionConflict ? 'direction' : 'loose' };
  }

  // 5라운드(이동 표적): 이미 감도 반응성이 확인되었거나 지나침 보정이 진행 중이면 누적 사후 영점과 이동 표적 탄착 오차로 미세 보정을 수행한다
  if (fewData(st)) {
    if (st.movingOnly && (ctl.proven || ctl.cross || (ctl.moved && (ctl.totalMove || 0) < -0.005)) && !ctl.habit && !slowFrames(st) && st.movUsable >= 5) {
      const post = estimatePosterior(sens, r, ctl);
      const mErr = 0.72 * (post.postBias - TUNE.B0) + 0.28 * ((st.clickBias || st.detailBias) - TUNE.B0 * 0.4);
      if (Math.abs(mErr) > 0.008) {
        const cap5 = Math.abs(ctl.totalMove || 0) >= 0.14 ? 0.026 : 0.016;
        const d5 = clamp(-mErr * 0.36, -cap5, cap5);
        const next5 = clamp(sens * Math.exp(d5), lo, hi), realD5 = Math.log(next5 / sens);
        if (Math.abs(realD5) >= 0.0008) {
          if (ctl.seek) ctl.cum += realD5;
          ctl.totalMove = (ctl.totalMove || 0) + realD5;
          ctl.fineCount = (ctl.fineCount || 0) + 1;
          return { sens: next5, delta: realD5, adj: mErr, note: mErr > 0 ? 'over' : 'under', fine: true };
        }
      }
    }
    if (!st.movingOnly) ctl.underVotes = 0;
    return { sens, delta: 0, adj: 0, note: 'few' };
  }

  // 시험 전 기준값에는 같은 감도로 잰 유효 라운드를 모두 반영한다.
  if (!ctl.cross && !ctl.proven && st.se <= TUNE.SE_OK) {
    const prev = ctl.baseline?.sens === sens ? ctl.baseline : null;
    const w = 1 / Math.max(st.se, TUNE.SE_MIN) ** 2, weight = (prev?.weight || 0) + w;
    const bias = ((prev ? prev.weight * prev.bias : 0) + w * st.bias) / weight;
    const nObs = (prev?.nObs || 0) + 1;
    ctl.baseline = { sens, weight, bias, se: Math.max(TUNE.SE_MIN, 1 / Math.sqrt(weight)), nObs };
  }

  // 유효 정지 라운드 관측치를 누적하여 사후 영점 추정치(post)와 부호 반전 브래킷을 갱신한다
  const dBias = st.detailBias ?? st.bias;
  if (st.se <= TUNE.SE_OK * 1.15) {
    ctl.obs.push({ r, sens, logS: Math.log(sens), bias: st.bias, detailBias: dBias, clickBias: st.clickBias ?? 0, se: st.se, weight: st.weight });
    const dev = dBias - TUNE.B0;
    if (!ctl.bracket) ctl.bracket = { loSens: 0, loBias: -1, hiSens: 0, hiBias: 1 };
    if (dev < -0.005 && (!ctl.bracket.loSens || dev > ctl.bracket.loBias - TUNE.B0)) { ctl.bracket.loSens = sens; ctl.bracket.loBias = dBias; }
    if (dev > 0.005 && (!ctl.bracket.hiSens || dev < ctl.bracket.hiBias - TUNE.B0)) { ctl.bracket.hiSens = sens; ctl.bracket.hiBias = dBias; }
    const sgn = Math.abs(dev) > 0.009 ? Math.sign(dev) : 0;
    if (sgn && ctl.lastSign && sgn !== ctl.lastSign) ctl.reversals++;
    if (sgn) ctl.lastSign = sgn;
  }
  const post = estimatePosterior(sens, r, ctl);
  ctl.zeroSens = post.zeroSens;
  ctl.slope = post.slope;

  // 워밍업(1라운드): 크게 벗어났을 때만 보정을 시작하고, 아니면 2라운드부터 본다
  if (r === 0 && Math.abs(st.bias - TUNE.B0) < TUNE.WARM_MIN) {
    ctl.warm = inBand(st.bias) ? 0 : Math.sign(st.bias - TUNE.B0);
    if (firstHitsSteady(st) && st.se <= TUNE.SE_OK && st.bias + 2 * st.se < TUNE.UNDER_EDGE) ctl.underVotes = 1;
    note = ctl.warm ? 'warm' : 'ok';
  } else {
    const a = dBias - TUNE.B0, rawA = st.bias - TUNE.B0, measured = biasSide(st);
    const reliable = !st.split && st.se <= TUNE.SE_OK;
    const clickShort = st.clicks >= 4 && st.clickUnder >= st.clickOver + 2;
    const steadyClicks = !clickShort && firstHitsSteady(st);
    const baseline = ctl.baseline?.sens === sens ? ctl.baseline : null;
    const fastUnder = st.bias + st.se < TUNE.UNDER_FAST
      && (!steadyClicks || (baseline && baseline.bias + baseline.se < TUNE.UNDER_FAST));
    const needsProbe = !ctl.cross && !ctl.proven && steadyClicks && !fastUnder;
    const probeReady = r + 2 < TUNE.GAIN.length && baseline && baseline.bias + 1.3 * baseline.se < TUNE.UNDER_EDGE;
    ctl.underVotes = reliable && (st.bias + st.se < TUNE.UNDER_EDGE || (measured < 0 && clickShort)) ? ctl.underVotes + 1 : 0;
    const underReady = !st.split && (ctl.proven || ctl.cross || fastUnder || ctl.underVotes >= 2);
    const side = measured || (r === 1 && st.bias > TUNE.HI && ctl.warm > 0 ? 1 : 0);
    const holdNote = () => st.split || st.se > TUNE.SE_PASS ? 'loose' : inBand(st.bias) ? 'ok' : st.bias < TUNE.LO ? 'edge' : 'wait';

    if (ctl.check) {
      const back = (Math.log(1 + st.bias) - Math.log(1 + ctl.habitBias)) * -Math.sign(ctl.habitMove);
      const tol = Math.min(1.3 * Math.hypot(st.se, ctl.habitSe), 0.45 * Math.abs(ctl.habitMove));
      if (back - tol >= TUNE.HABIT_RESP * Math.abs(ctl.habitMove)) { ctl.habit = 0; ctl.proven = 1; }
      ctl.check = 0;
    }
    if (ctl.seek) {
      const sat = Math.abs(ctl.refBias) > TUNE.SAT, big = Math.abs(ctl.cum) >= TUNE.HABIT_MOVE;
      const moved = (Math.log(1 + st.bias) - Math.log(1 + ctl.refBias)) * Math.sign(ctl.cum), noise = 1.3 * Math.hypot(st.se, ctl.refSe);
      if ((big || Math.abs(ctl.cum) >= 0.028) && (ctl.refBias < TUNE.UNDER_FAST || st.weight >= 3.2) && moved - 0.9 * noise >= TUNE.HABIT_RESP * Math.abs(ctl.cum)) ctl.proven = 1;
      const borderProbe = ctl.seek < 0 && ctl.refBias >= TUNE.UNDER_FAST;
      const lastTune = r >= TUNE.GAIN.length - 1;
      const stuck = !ctl.proven && !sat && (borderProbe
        ? (Math.abs(ctl.cum) >= 0.035 && moved + 0.35 * noise < TUNE.HABIT_RESP * Math.abs(ctl.cum)) || (lastTune && !ctl.cross && Math.abs(ctl.cum) >= 0.015 && st.bias < TUNE.LO && moved < TUNE.HABIT_RESP * Math.abs(ctl.cum))
        : big && moved + noise < TUNE.HABIT_RESP * Math.abs(ctl.cum));
      if (sat) { ctl.refBias = st.bias; ctl.refSe = st.se; ctl.cum = 0; }
      if (st.se <= TUNE.SE_OK || (lastTune && borderProbe)) ctl.stuck = stuck ? ctl.stuck + 1 : 0;
      if (inBand(st.bias) || Math.sign(rawA) !== ctl.seek) ctl.seek = 0;
      else if (ctl.stuck >= (borderProbe ? 1 : 2)) {
        ctl.habit = ctl.seek; ctl.habitMove = ctl.cum; ctl.habitBias = st.bias; ctl.habitSe = st.se; ctl.check = 1;
        undo = -ctl.cum; ctl.seek = 0; ctl.cum = 0; ctl.stuck = 0; note = 'habit';
      }
      else if (ctl.seek > 0 || underReady || (ctl.proven && measured < 0 && !st.split)) { adj = a; note = a > 0 ? 'over' : 'under'; }
      else note = holdNote();
    }
    if (!ctl.seek && note !== 'habit') {
      if (side && side === ctl.habit) note = 'habit';
      else if (side > 0 || (side < 0 && underReady && (!needsProbe || probeReady))) {
        ctl.seek = side; ctl.refBias = st.bias; ctl.refSe = st.se; ctl.cum = 0; ctl.stuck = 0;
        adj = a; note = side > 0 ? 'over' : 'under'; startProbe = side < 0 && needsProbe && !ctl.proven;
      }
      else {
        // ★ 6.5 초미세 영점 수렴:
        // 정상 범위(LO~HI) 안이더라도, 이미 감도 반응성이 확인된 상태(proven/cross)이거나 지나침 보정이 진행 중이거나
        // 누적 사후 오차(postBias)가 지나침(+방향) 또는 첫 클릭 미달을 동반한 못 미침으로 치우쳐 있으면,
        // 0.1% ~ 3.2% 단위의 연속 미세 조정(Fine Micro-Refinement)을 수행한다.
        const blendedErr = 0.50 * (dBias - TUNE.B0) + 0.50 * (post.postBias - TUNE.B0);
        const activeTune = (ctl.proven || ctl.cross || (ctl.moved && blendedErr > 0)) && !ctl.habit;
        const postOver = ctl.obs.length >= 2 && (post.postBias - 1.15 * post.postSe > TUNE.B0 + 0.005) && dBias > TUNE.B0 + 0.002;
        const postUnder = ctl.obs.length >= 2 && !steadyClicks && (post.postBias + 1.15 * post.postSe < TUNE.B0 - 0.012) && dBias < TUNE.B0 - 0.008;
        if (reliable && (activeTune || postOver || postUnder) && Math.abs(blendedErr) > 0.0035) {
          const blockUnderHabit = blendedErr < 0 && !ctl.proven && !ctl.cross;
          if (!blockUnderHabit) {
            adj = blendedErr;
            isFine = true;
            note = blendedErr > 0 ? 'over' : 'under';
          } else note = holdNote();
        } else note = holdNote();
      }
    }
  }

  // 자료 신뢰도(trust) — 6라운드(미세 조정)처럼 거리가 짧은 표적 라운드에서도 가중치 분모를 정규화한다
  const refW = Math.min(5.2, Math.max(2.6, 0.42 * st.usable));
  const trust = Math.min(1, st.weight / refW) * Math.min(1, (TUNE.SE_OK / Math.max(st.se, 1e-6)) ** 2);

  let delta = 0;
  if (undo) {
    delta = undo;
  } else if (adj) {
    const absA = Math.abs(adj);
    const bigExcursion = Math.abs(ctl.totalMove || 0) >= 0.14 || absA >= 0.20;
    const revDamp = 1 / (1 + 0.35 * (ctl.reversals || 0));
    if (isFine) {
      const zeroStep = Math.log(post.zeroSens / sens);
      const baseFG = bigExcursion ? 0.62 : clamp(0.50 - 0.03 * r, 0.25, 0.50);
      const fineGain = baseFG * revDamp * trust;
      const capF = bigExcursion ? 0.048 : clamp(0.034 - 0.003 * r, 0.014, 0.034);
      const rawFine = 0.52 * (-Math.log1p(adj) * fineGain) + 0.48 * clamp(zeroStep * 0.52 * revDamp * trust, -capF, capF);
      delta = clamp(rawFine, -capF, capF);
    } else if (startProbe) {
      const trust0 = Math.min(1, st.weight / 6) * Math.min(1, (TUNE.SE_OK / Math.max(st.se, 1e-6)) ** 2);
      delta = clamp(-Math.log(1 + (st.bias - TUNE.B0)) * TUNE.GAIN[r] * trust0, -TUNE.CAP[r], TUNE.CAP[r]);
    } else if (bigExcursion) {
      const g = (ctl.proven ? Math.max(TUNE.GAIN[r], TUNE.PROVEN_GAIN) : TUNE.GAIN[r]) * revDamp;
      delta = clamp(-Math.log1p(adj) * g * trust, -TUNE.CAP[r], TUNE.CAP[r]);
    } else {
      const softScale = absA >= 0.13 ? (0.68 + 0.32 * ((absA - 0.13) / 0.07)) : (0.46 + 0.22 * (absA / 0.13));
      const baseGain = (ctl.proven ? Math.max(TUNE.GAIN[r], 0.72) : TUNE.GAIN[r]) * softScale * revDamp;
      let rawDelta = -Math.log1p(adj) * baseGain * trust;
      if (post.hasBracket) {
        const zStep = Math.log(post.zeroSens / sens) * 0.65 * trust;
        rawDelta = 0.5 * rawDelta + 0.5 * zStep;
      }
      const stepCap = Math.min(TUNE.CAP[r], clamp(0.020 + 0.68 * absA, 0.016, 0.105));
      delta = clamp(rawDelta, -stepCap, stepCap);
    }
  }

  const next = clamp(sens * Math.exp(delta), lo, hi), d = Math.log(next / sens);
  if (Math.abs(d) >= 0.0008 && !undo && !startProbe) ctl.moved = 1;
  if (!undo) ctl.totalMove = (ctl.totalMove || 0) + d; else ctl.totalMove = 0;
  if (isFine && Math.abs(d) >= 0.0005) ctl.fineCount = (ctl.fineCount || 0) + 1;
  if (ctl.seek) ctl.cum += d;
  if (startProbe && d > 0) {
    const baseline = ctl.baseline;
    ctl.probe = { sens, bias: baseline.bias, se: baseline.se, support: 0 };
    ctl.seek = 0; ctl.cum = 0; ctl.underVotes = 0; note = 'probe';
  }
  if (note === 'edge') ctl.edges++;
  return { sens: next, delta: d, adj, note, fine: isFine };
}

const crossFar = (fin, cs) => Math.abs(Math.log(cs / fin)) >= TUNE.CROSS_MIN - 1e-9;
const steadyRun = (start, fin) => Math.abs(Math.log(fin / start)) < TUNE.CROSS_MIN;
function crossStart(game, dpi, start, fin, preferred = -1) {
  const L = Math.log(fin / start), [lo, hi] = sensLimits(game, dpi), at = m => clamp(fin * Math.exp(m), lo, hi);
  if (!steadyRun(start, fin)) return at(clamp(L, -0.22, 0.22));
  const m = (preferred > 0 ? 1 : -1) * Math.log(1.10), a = at(m), b = at(-m);
  return crossFar(fin, a) || !crossFar(fin, b) ? a : b;
}

function confirmNote(st, ctl = newCtl()) {
  if (fewData(st)) return 'few';
  if (lowHit(st)) return 'miss';
  if (slowFrames(st)) return 'fps';
  if (st.directionConflict) return 'direction';
  if (st.split) return 'loose';
  if (ctl.check) {
    const back = (Math.log(1 + st.bias) - Math.log(1 + ctl.habitBias)) * -Math.sign(ctl.habitMove);
    const tol = Math.min(1.3 * Math.hypot(st.se, ctl.habitSe), 0.45 * Math.abs(ctl.habitMove));
    if (back - tol >= TUNE.HABIT_RESP * Math.abs(ctl.habitMove)) { ctl.habit = 0; ctl.proven = 1; }
    ctl.check = 0;
  }
  const side = biasSide(st);
  if (side && side !== ctl.habit) {
    if (side < 0 && !ctl.proven && st.bias + st.se >= TUNE.UNDER_EDGE) {
      if (st.se > TUNE.SE_PASS) return 'loose';
      if (firstHitsSteady(st) && st.clickUnder === 0) return 'accurate';
      return 'edge';
    }
    return side > 0 ? 'over' : 'under';
  }
  if (side) return st.se > TUNE.SE_PASS ? 'loose' : 'habit';
  return st.se > TUNE.SE_PASS ? 'loose' : 'ok';
}

// ═════════════════════════ 5. 라운드 및 세부 세팅 ═════════════════════════
const DEFAULT_CFG = {
  size: 1, dist: 1, count: 1, style: 'auto', speed: 1, tune: 1,
  chShape: 'crossDot', chColor: '#35ffb0', tColor: 'auto',
};
function normCfg(c = {}) {
  return {
    size: clamp(+c.size || 1, 0.5, 2),
    dist: clamp(+c.dist || 1, 0.5, 2),
    count: clamp(+c.count || 1, 0.5, 2),
    style: ['auto', 'tactical', 'mobile', 'micro', 'flick'].includes(c.style) ? c.style : 'auto',
    speed: clamp(+c.speed || 1, 0.5, 2),
    tune: c.tune === 0 || c.tune === '0' ? 0 : clamp(+c.tune || 1, 0.25, 2),
    chShape: ['crossDot', 'cross', 'dot', 'circle'].includes(c.chShape) ? c.chShape : 'crossDot',
    chColor: /^#[0-9a-fA-F]{6}$/.test(c.chColor) ? c.chColor : '#35ffb0',
    tColor: c.tColor && c.tColor !== 'auto' && /^#[0-9a-fA-F]{6}$/.test(c.tColor) ? c.tColor : 'auto',
  };
}
function isDefaultCfg(c) {
  return c.size === 1 && c.dist === 1 && c.count === 1 && c.style === 'auto' && c.speed === 1 && c.tune === 1
    && c.chShape === 'crossDot' && c.chColor === '#35ffb0' && c.tColor === 'auto';
}
function makeCrosshairUrl(shape = 'crossDot', color = '#35ffb0') {
  const c = encodeURIComponent(color);
  let body = '';
  if (shape === 'dot') {
    body = `<circle cx='13' cy='13' r='3.6' fill='%23000' fill-opacity='.9'/><circle cx='13' cy='13' r='2.1' fill='${c}'/>`;
  } else if (shape === 'cross') {
    body = `<path d='M13 2.5v21M2.5 13h21' stroke='%23000' stroke-opacity='.9' stroke-width='4.2'/><path d='M13 3.5v19M3.5 13h19' stroke='${c}' stroke-width='2'/>`;
  } else if (shape === 'circle') {
    body = `<circle cx='13' cy='13' r='7.5' fill='none' stroke='%23000' stroke-opacity='.9' stroke-width='3.8'/><circle cx='13' cy='13' r='7.5' fill='none' stroke='${c}' stroke-width='1.8'/><circle cx='13' cy='13' r='2.2' fill='%23000' fill-opacity='.9'/><circle cx='13' cy='13' r='1.2' fill='${c}'/>`;
  } else {
    body = `<path d='M13 2v7M13 17v7M2 13h7M17 13h7' stroke='%23000' stroke-opacity='.9' stroke-width='4.4'/><path d='M13 3.2v4.6M13 18.2v4.6M3.2 13h4.6M18.2 13h4.6' stroke='${c}' stroke-width='2'/><circle cx='13' cy='13' r='2.3' fill='%23000' fill-opacity='.9'/><circle cx='13' cy='13' r='1.15' fill='${c}'/>`;
  }
  return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 26 26'%3E${body}%3C/svg%3E")`;
}
// rad: 표적 반지름(도), dist: 조준점에서 표적까지 거리(도), move: 좌우로 움직이는 속도(도/초)
function roundsFor(style, cfg = DEFAULT_CFG) {
  const c = normCfg(cfg);
  const effStyle = c.style === 'tactical' || c.style === 'mobile' ? c.style : style;
  const T = effStyle === 'tactical';
  const sz = c.size * (c.style === 'micro' ? 0.88 : 1);
  const ds = c.dist * (c.style === 'micro' ? 0.82 : c.style === 'flick' ? 1.18 : 1);
  const sp = c.speed, cn = c.count;
  const scSpec = s => ({
    ...s,
    rad: clamp(+(s.rad * sz).toFixed(3), 0.28, 4.2),
    dist: [clamp(+(s.dist[0] * ds).toFixed(2), 1.8, 44), clamp(+(s.dist[1] * ds).toFixed(2), 3.5, 52)],
    ...(s.move ? { move: [+(s.move[0] * sp).toFixed(2), +(s.move[1] * sp).toFixed(2)] } : {}),
  });
  const wide = scSpec({ rad: T ? 1.3 : 1.5, dist: [22, 46], dir: 'horiz' });
  const prec = scSpec({ rad: T ? 0.75 : 0.85, dist: [7, 20], dir: 'any' });
  const mid = scSpec(T ? { rad: 1.0, dist: [10, 30], dir: 'line' } : { rad: 1.4, dist: [12, 32], dir: 'diag' });
  const mov = scSpec({ rad: T ? 1.3 : 1.6, dist: [10, 28], dir: 'horiz', move: T ? [8, 16] : [14, 26] });
  const micro = scSpec({ rad: T ? 0.5 : 0.6, dist: [2.5, 8], dir: 'any' });
  const warm = scSpec({ rad: T ? 2.0 : 2.2, dist: [12, 30], dir: T ? 'horiz' : 'any' });
  const scN = n => cn === 1 ? n : Math.max(6, Math.round(n * cn));
  const tmo = base => sp === 1 ? base : Math.round(base / sp);
  return [
    { name: '워밍업', desc: '큰 표적입니다. 편하게 맞혀 보세요.', n: scN(10), ...warm, timeout: tmo(4000) },
    { name: '넓은 플릭', desc: '좌우로 멀리 떨어진 표적입니다.', n: scN(12), ...wide, timeout: tmo(3000) },
    { name: '정밀 플릭', desc: '작은 표적을 정확하게 맞히세요.', n: scN(12), ...prec, timeout: tmo(3000) },
    T ? { name: '머리 높이 플릭', desc: '같은 높이에 나오는 표적을 좌우로 빠르게.', n: scN(12), ...mid, timeout: tmo(3000) }
      : { name: '상하·대각 플릭', desc: '위아래로도 크게 움직입니다.', n: scN(12), ...mid, timeout: tmo(3000) },
    { name: '움직이는 표적', desc: '좌우로 움직이는 표적입니다.', n: scN(10), ...mov, timeout: tmo(3000) },
    { name: '미세 조정', desc: '가까이 붙어 나오는 아주 작은 표적입니다.', n: scN(14), ...micro, timeout: tmo(3000) },
    { name: '종합', desc: '크기와 거리가 섞여 나옵니다.', n: scN(14), mix: [wide, prec, mid, micro, mid, prec], timeout: tmo(3000) },
    { name: '최종 확인', desc: '찾은 감도를 확인만 합니다. 이 라운드 뒤에는 감도가 바뀌지 않습니다.', n: scN(14), mix: [wide, prec, mid, micro, mov, prec], timeout: tmo(3000) },
  ];
}
const boundsFor = (style, cfg = DEFAULT_CFG) => {
  const eff = cfg && (cfg.style === 'tactical' || cfg.style === 'mobile') ? cfg.style : style;
  return eff === 'tactical' ? { y0: -46, y1: 46, p0: -3, p1: 7 } : { y0: -46, y1: 46, p0: -4, p1: 20 };
};

// ═════════════════════════ 6. 3D 화면 ═════════════════════════
const EYE = 1.6, TARGET_R = 14;
const canvas = $('view');
let renderer, scene, camera, GEO, arena = null, maxAniso = 1;
const targets = [], parts = [];

// 화질 단계. 화면이 느리면 한 단계씩 낮춘다 (pr: 픽셀 배율 상한, shadow: 그림자 해상도, 0이면 끔)
const QL = [{ name: '높음', pr: 2, shadow: 2048 }, { name: '보통', pr: 1.25, shadow: 1024 }, { name: '낮음', pr: 1, shadow: 0 }, { name: '가장 낮음', pr: 0.75, shadow: 0 }];
const Q = { mode: 'auto', lv: 0, want: 0, hz: 60, gpu: '', soft: false, lost: false, hold: 0, acc: 0, n: 0, strikes: 0, base: null, frozen: false, probe: { skip: 3, v: [], tries: 0 }, lastTs: 0, lastDraw: 0 };
const shadowDirty = () => { if (renderer) renderer.shadowMap.needsUpdate = true; };
const ZOOM_OK = !!(window.CSS && CSS.supports && CSS.supports('zoom', '1'));

// 그래픽 장치 이름 (그래픽 가속이 꺼져 CPU로 그리는 PC인지 알아보려고)
function probeGpu() {
  try {
    const c = document.createElement('canvas'), gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return '';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
    return name;
  } catch (e) { return ''; }
}

function initEngine() {
  const CM = THREE.ColorManagement;
  if (CM) { if ('legacyMode' in CM) CM.legacyMode = false; else CM.enabled = true; }
  Q.gpu = probeGpu(); Q.soft = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(Q.gpu);
  Q.mode = ['auto', 'high', 'low'].includes(saved.qual) ? saved.qual : 'auto';
  Q.lv = Q.want = Q.mode === 'high' ? 0 : Q.mode === 'low' ? 2 : Q.soft ? QL.length - 1 : clamp((saved.qlv | 0) - 1, 0, QL.length - 1);
  renderer = new THREE.WebGLRenderer({ canvas, antialias: !Q.soft, powerPreference: 'high-performance' });
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;   // 그림자는 표적이나 연습장이 바뀔 때만 다시 그린다
  maxAniso = renderer.capabilities.getMaxAnisotropy();
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(70, 1, 0.05, 1200);
  camera.rotation.order = 'YXZ';
  camera.position.set(0, EYE, 0);
  GEO = {
    box: new THREE.BoxGeometry(1, 1, 1),
    cyl: new THREE.CylinderGeometry(1, 1, 1, 18),
    taper: new THREE.CylinderGeometry(0.7, 1, 1, 7),
    cone: new THREE.ConeGeometry(1, 1, 8),
    sph: new THREE.SphereGeometry(1, 12, 8),
    sphHi: new THREE.SphereGeometry(1, 32, 20),
    plane: new THREE.PlaneGeometry(1, 1),
  };
  for (let i = 0; i < 3; i++) {
    const g = new THREE.Group();
    const core = new THREE.Mesh(GEO.sphHi, new THREE.MeshStandardMaterial({ roughness: 0.35 }));
    const rim = new THREE.Mesh(GEO.sphHi, new THREE.MeshBasicMaterial({ color: 0x05070a, side: THREE.BackSide }));
    rim.scale.setScalar(1.1); core.castShadow = true;
    g.add(rim, core); g.visible = false; scene.add(g);
    targets.push({ g, core, r: 1, born: 0 });
  }
  for (let i = 0; i < 40; i++) {
    const m = new THREE.Mesh(GEO.box, new THREE.MeshBasicMaterial({ transparent: true }));
    m.visible = false; scene.add(m);
    parts.push({ m, v: new THREE.Vector3(), life: 0, max: 1 });
  }
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); Q.lost = true; pauseRun('그래픽 장치 연결이 잠시 끊겼습니다. 화면이 돌아오면 계속할 수 있습니다.'); });
  canvas.addEventListener('webglcontextrestored', () => { Q.lost = false; Q.hold = performance.now() + 1500; shadowDirty(); });
  window.addEventListener('resize', resize);
  watchDpr();
  document.body.classList.toggle('lowfx', Q.lv >= 2);
  resize();
}

// 화면 배율(윈도우 배율, 브라우저 확대)이 바뀌거나 배율이 다른 모니터로 창을 옮기면 다시 맞춘다
function watchDpr() {
  if (!window.matchMedia) return;
  const mq = matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`), on = () => { resize(); watchDpr(); };
  if (mq.addEventListener) mq.addEventListener('change', on, { once: true });
}

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  if (!(w > 0 && h > 0)) return;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, QL[Q.lv].pr));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  // 화면이 아주 작거나 아주 클 때 조준점·진행 표시·안내 카드 크기를 맞춘다 (세로 640~1200 px 사이는 그대로)
  let ui = h < 640 ? h / 640 : h > 1200 ? Math.min(2, h / 1200) : 1;
  ui = Math.min(ui, w / 860);   // 좁은 창에서는 진행 표시가 가로로 다 들어가게 줄인다
  if (ui > 1) ui = Math.max(1, Math.min(ui, w / 1100));
  ui = ZOOM_OK ? clamp(ui, 0.5, 2) : 1;
  const st = document.documentElement.style;
  st.setProperty('--ui', ui.toFixed(3));
  st.setProperty('--vw', (w / ui).toFixed(1) + 'px');   // 크기를 맞춘 요소 안에서 본 화면 너비
  st.setProperty('--hudw', (Math.min(w, h * 16 / 9) / ui).toFixed(1) + 'px');   // 아주 넓은 화면에서는 진행 표시를 가운데 16:9 안에 둔다
  Q.hold = performance.now() + 700;
  shadowDirty(); updateEnv();
}

function setQuality(lv) {
  Q.lv = Q.want = clamp(lv, 0, QL.length - 1);
  const q = QL[Q.lv], sun = arena && arena.sun;
  document.body.classList.toggle('lowfx', Q.lv >= 2);
  if (sun) {
    if (q.shadow && sun.shadow.mapSize.x !== q.shadow) { sun.shadow.mapSize.set(q.shadow, q.shadow); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
    sun.castShadow = q.shadow > 0;
  }
  resize();
  if (Q.mode === 'auto' && !G.sim) { saved.qlv = Q.lv; store.save(saved); }
}
function setFov(game, fov) { camera.fov = clamp(vfovOf(game, fov), 20, 140); camera.updateProjectionMatrix(); }

function setTargetColor(hex) {
  for (const t of targets) { t.core.material.color.set(hex); t.core.material.emissive.set(hex); t.core.material.emissiveIntensity = 0.55; }
}
function placeTarget(i, yaw, pitch, radDeg, now, pop) {
  const t = targets[i], d = dirOf(yaw, pitch);
  t.g.position.set(d.x * TARGET_R, EYE + d.y * TARGET_R, d.z * TARGET_R);
  t.r = TARGET_R * Math.sin(radDeg * RAD);
  if (pop) { t.born = now; t.pop = true; }
  t.g.visible = true; shadowDirty();
}
function hideTargets() { for (const t of targets) t.g.visible = false; shadowDirty(); }
function burst(pos, hex, r) {
  let n = 0;
  for (const p of parts) {
    if (p.life > 0) continue;
    p.m.position.copy(pos);
    p.v.set(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).normalize().multiplyScalar(2.5 + Math.random() * 5);
    p.life = p.max = 300 + Math.random() * 220;
    p.m.material.color.set(hex); p.m.material.opacity = 1;
    p.m.scale.setScalar(r * (0.18 + Math.random() * 0.22));
    p.m.rotation.set(Math.random() * 3, Math.random() * 3, 0);
    p.m.visible = true;
    if (++n >= 12) break;
  }
}
function updateFx(now, dt) {
  for (const t of targets) if (t.g.visible) {
    const k = clamp((now - t.born) / 80, 0, 1);
    t.g.scale.setScalar(t.r * (0.55 + 0.45 * k));
    if (t.pop && k >= 1) { t.pop = false; shadowDirty(); }   // 다 커진 뒤 그림자를 한 번 더 맞춘다
  }
  for (const p of parts) {
    if (p.life <= 0) continue;
    p.life -= dt;
    if (p.life <= 0) { p.m.visible = false; continue; }
    p.m.position.addScaledVector(p.v, dt / 1000);
    p.v.y -= 9 * dt / 1000;
    p.m.material.opacity = p.life / p.max;
    p.m.rotation.x += dt * 0.008; p.m.rotation.y += dt * 0.006;
  }
}

// ── 연습장 만들기 ──
function buildArena(id) {
  if (arena && arena.id === id) return;
  if (arena) { scene.remove(arena.group); for (const d of arena.disp) d.dispose(); if (arena.sun) arena.sun.shadow.dispose(); }
  const group = new THREE.Group(), disp = [], rnd = mulberry32(hashStr(id) || 1);
  const a = {
    rnd,
    mat(color, o = {}) {
      const m = new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.9, metalness: o.metal ?? 0, map: o.map || null, flatShading: !!o.flat });
      disp.push(m); return m;
    },
    glow(color, o = {}) { const m = new THREE.MeshBasicMaterial({ color, fog: o.fog !== false }); disp.push(m); return m; },
    tex(size, draw, rx = 1, ry = 1) {
      const c = document.createElement('canvas'); c.width = c.height = size;
      draw(c.getContext('2d'), size, mulberry32(hashStr(id + size + rx)));
      const t = new THREE.CanvasTexture(c);
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.encoding = THREE.sRGBEncoding; t.anisotropy = maxAniso;
      disp.push(t); return t;
    },
    add(geo, m, x, y, z, sx, sy, sz, o = {}) {
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.set(x, y, z); mesh.scale.set(sx, sy, sz);
      if (o.ry) mesh.rotation.y = o.ry;
      if (o.rx) mesh.rotation.x = o.rx;
      if (o.rz) mesh.rotation.z = o.rz;
      mesh.castShadow = o.cast !== false; mesh.receiveShadow = o.recv !== false;
      group.add(mesh); return mesh;
    },
    box(w, h, d, m, x, y, z, o) { return a.add(GEO.box, m, x, y + h / 2, z, w, h, d, o); },
    cyl(r, h, m, x, y, z, o) { return a.add(GEO.cyl, m, x, y + h / 2, z, r, h, r, o); },
    taper(r, h, m, x, y, z, o) { return a.add(GEO.taper, m, x, y + h / 2, z, r, h, r, o); },
    cone(r, h, m, x, y, z, o) { return a.add(GEO.cone, m, x, y + h / 2, z, r, h, r, o); },
    ball(m, x, y, z, sx, sy, sz, o) { return a.add(GEO.sph, m, x, y, z, sx, sy, sz, o); },
    floor(w, d, m, z = 0) {
      const mesh = new THREE.Mesh(GEO.plane, m);
      mesh.rotation.x = -Math.PI / 2; mesh.scale.set(w, d, 1); mesh.position.set(0, 0, z); mesh.receiveShadow = true;
      group.add(mesh); return mesh;
    },
    sky(top, hor, bot) {
      const geo = new THREE.SphereGeometry(900, 24, 16), pos = geo.attributes.position, col = new Float32Array(pos.count * 3);
      const cT = new THREE.Color(top), cH = new THREE.Color(hor), cB = new THREE.Color(bot), c = new THREE.Color();
      for (let i = 0; i < pos.count; i++) {
        const h = pos.getY(i) / 900;
        if (h >= 0) c.copy(cH).lerp(cT, Math.pow(h, 0.6)); else c.copy(cH).lerp(cB, Math.min(1, Math.pow(-h, 0.35) * 1.2));
        col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const m = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false });
      const mesh = new THREE.Mesh(geo, m); mesh.renderOrder = -1; group.add(mesh); disp.push(geo, m);
    },
    fog(color, near, far) { scene.fog = new THREE.Fog(color, near, far); },
    lights(skyC, groundC, hi, dirC, di, pos) {
      group.add(new THREE.HemisphereLight(skyC, groundC, hi));
      const d = new THREE.DirectionalLight(dirC, di);
      d.position.set(pos[0], pos[1], pos[2]); d.target.position.set(0, 0, -14);
      const sz = QL[Q.lv].shadow; d.castShadow = sz > 0; d.shadow.mapSize.set(sz || 1024, sz || 1024); a.sun = d;
      const c = d.shadow.camera; c.left = -46; c.right = 46; c.top = 46; c.bottom = -46; c.near = 1; c.far = 140;
      d.shadow.bias = -0.0004; d.shadow.normalBias = 0.04;
      group.add(d, d.target);
    },
    // 표적이 나오는 앞쪽 공간을 가리지 않는 자리인가
    clear(x, z, margin = 0) {
      if (z > 1) return Math.hypot(x, z) > 3 + margin;
      const dist = Math.hypot(x, z), yaw = Math.abs(Math.atan2(x, -z)) / RAD;
      return dist > 18.5 + margin || yaw > 62 + margin * 1.5;
    },
    speckle(g, s, r, base, dots, n = 900) {
      g.fillStyle = base; g.fillRect(0, 0, s, s);
      for (let i = 0; i < n; i++) { g.fillStyle = dots[Math.floor(r() * dots.length)]; const k = 1 + r() * 3; g.fillRect(r() * s, r() * s, k, k); }
    },
  };
  THEMES[id](a);
  scene.add(group);
  arena = { id, group, disp, sun: a.sun || null };
  shadowDirty(); Q.hold = performance.now() + 900;
  try { renderer.compile(scene, camera); } catch (e) { /* 미리 준비하지 못해도 처음 그릴 때 준비된다 */ }
}

const THEMES = {
  // 실내 사격 레인
  lanes(a) {
    a.sky(0x0b1418, 0x0f1b21, 0x0b1418); a.fog(0x0e191e, 36, 100);
    a.lights(0xd6f3ff, 0x13222b, 0.8, 0xffffff, 0.5, [8, 30, 12]);
    const ft = a.tex(256, (g, s, r) => { a.speckle(g, s, r, '#1d2c33', ['rgba(255,255,255,.04)', 'rgba(0,0,0,.08)'], 500); g.strokeStyle = 'rgba(255,255,255,.08)'; g.lineWidth = 3; g.strokeRect(0, 0, s, s); }, 11, 12.5);
    a.floor(44, 50, a.mat(0xffffff, { map: ft, rough: 0.75 }), -15);
    const wall = a.mat(0x24373f), panel = a.mat(0x2e4650), dark = a.mat(0x141f25), teal = a.glow(0x35e0c8), warm = a.glow(0xfff1cf);
    const shell = { cast: false };
    a.box(0.6, 9, 50, wall, -22.3, 0, -15, shell); a.box(0.6, 9, 50, wall, 22.3, 0, -15, shell);
    a.box(45, 9, 0.6, wall, 0, 0, -40.3, shell); a.box(45, 9, 0.6, wall, 0, 0, 10.3, shell);
    a.box(45, 0.4, 50.6, a.glow(0x16252c), 0, 9, -15, shell);
    for (let i = -5; i <= 5; i++) a.box(3.4, 6.4, 0.25, i % 2 ? panel : dark, i * 3.9, 0.9, -39.9, shell);
    a.box(44, 0.12, 0.3, teal, 0, 7.6, -39.85, shell); a.box(44, 0.12, 0.3, teal, 0, 0.55, -39.85, shell);
    for (let i = -6; i <= 5; i++) a.box(0.08, 0.02, 36, teal, i * 3.9 + 1.95, 0.005, -21, { cast: false, recv: false });
    for (let i = -4; i <= 4; i++) a.box(0.5, 0.08, 30, warm, i * 4.8, 8.86, -18, { cast: false, recv: false });
    for (let z = -36; z <= 6; z += 6) { a.box(0.8, 9, 0.8, panel, -21.8, 0, z, shell); a.box(0.8, 9, 0.8, panel, 21.8, 0, z, shell); }
    for (const z of [-10, -20, -30]) { a.box(0.1, 0.5, 3, teal, -21.9, 3, z, shell); a.box(0.1, 0.5, 3, teal, 21.9, 3, z, shell); }
    a.box(30, 0.85, 0.5, panel, 0, 0, -2.0); a.box(30, 0.05, 0.7, dark, 0, 0.85, -2.0, { cast: false }); a.box(30, 0.03, 0.05, teal, 0, 0.9, -2.32, { cast: false, recv: false });
    for (const x of [-13.5, -9, -4.5, 4.5, 9, 13.5]) a.box(0.12, 2.3, 2.6, dark, x, 0, -1.0);
  },

  // 창고 훈련장
  warehouse(a) {
    const r = a.rnd;
    a.sky(0x1b1611, 0x2a221a, 0x1b1611); a.fog(0x2b241c, 42, 125);
    a.lights(0xffedd0, 0x33291f, 0.9, 0xffdfae, 0.8, [14, 32, 8]);
    const ft = a.tex(256, (g, s, rr) => { a.speckle(g, s, rr, '#77726a', ['rgba(255,255,255,.05)', 'rgba(0,0,0,.07)'], 1400); g.strokeStyle = 'rgba(0,0,0,.22)'; g.lineWidth = 2; g.strokeRect(0, 0, s, s); }, 26, 31);
    a.floor(52, 62, a.mat(0xffffff, { map: ft, rough: 0.85 }), -18);
    const wt = a.tex(128, (g, s) => { g.fillStyle = '#8c8475'; g.fillRect(0, 0, s, s); for (let x = 0; x < s; x += 16) { g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(x, 0, 5, s); g.fillStyle = 'rgba(255,255,255,.07)'; g.fillRect(x + 8, 0, 3, s); } }, 14, 1);
    const wall = a.mat(0xffffff, { map: wt }), steel = a.mat(0x4a4f55, { metal: 0.3, rough: 0.6 }), warm = a.glow(0xfff0cc);
    const shell = { cast: false };
    a.box(0.6, 12, 62, wall, -26.3, 0, -18, shell); a.box(0.6, 12, 62, wall, 26.3, 0, -18, shell);
    a.box(53, 12, 0.6, wall, 0, 0, -49.3, shell); a.box(53, 12, 0.6, wall, 0, 0, 13.3, shell);
    a.box(53, 0.4, 62.6, a.glow(0x2e2821), 0, 12, -18, shell);
    for (let z = -44; z <= 8; z += 8) { a.box(52, 0.5, 0.3, steel, 0, 11.1, z, shell); a.box(10, 0.06, 1.6, warm, -12, 11.9, z + 4, { cast: false, recv: false }); a.box(10, 0.06, 1.6, warm, 12, 11.9, z + 4, { cast: false, recv: false }); }
    const ct = a.tex(128, (g, s) => { g.fillStyle = '#a9773f'; g.fillRect(0, 0, s, s); g.strokeStyle = '#7b5327'; g.lineWidth = 12; g.strokeRect(6, 6, s - 12, s - 12); g.lineWidth = 9; g.beginPath(); g.moveTo(10, 10); g.lineTo(s - 10, s - 10); g.stroke(); g.strokeStyle = 'rgba(0,0,0,.12)'; g.lineWidth = 1; for (let y = 22; y < s; y += 20) { g.beginPath(); g.moveTo(12, y); g.lineTo(s - 12, y); g.stroke(); } });
    const crate = a.mat(0xffffff, { map: ct }), crate2 = a.mat(0xd9c6a3, { map: ct });
    for (let i = 0; i < 90; i++) {
      const x = r() * 48 - 24, z = -r() * 58 + 10, s = 1.1 + r() * 0.9;
      if (!a.clear(x, z, 2)) continue;
      const n = 1 + Math.floor(r() * 3);
      for (let k = 0; k < n; k++) a.box(s, s, s, r() < 0.5 ? crate : crate2, x + (r() - 0.5) * 0.2, k * s, z, { ry: (r() - 0.5) * 0.5 });
    }
    const barrels = [a.mat(0x2f6f8f, { metal: 0.2, rough: 0.6 }), a.mat(0x8f3b2f, { metal: 0.2, rough: 0.6 }), a.mat(0x59646e, { metal: 0.2, rough: 0.6 })];
    for (let i = 0; i < 26; i++) { const x = r() * 46 - 23, z = -r() * 56 + 9; if (a.clear(x, z, 1.5)) a.cyl(0.32, 0.95, barrels[i % 3], x, 0, z); }
    const rack = a.mat(0xd9772b, { metal: 0.3, rough: 0.6 }), board = a.mat(0x6d5a44);
    for (const sx of [-1, 1]) for (let z = -44; z <= 6; z += 10) {
      for (const dz of [0, 4]) a.box(0.15, 6, 0.15, rack, sx * 24.6, 0, z + dz, shell);
      for (const y of [1.6, 3.4, 5.2]) a.box(1.6, 0.1, 4.2, board, sx * 24.6, y, z + 2, shell);
    }
    a.box(18, 0.02, 0.22, a.mat(0xf2c230), 0, 0.005, -1.3, { cast: false });
    const pal = a.mat(0x9a7446);
    for (const p of [[-5, -6], [4, -9], [-2, -12], [7, -5], [-8, -10]]) a.box(1.2, 0.14, 1.0, pal, p[0], 0, p[1], { ry: p[0] * 0.2 });
  },

  // 협곡 야외 사격장
  canyon(a) {
    const r = a.rnd;
    a.sky(0x3f7fd0, 0xffd3a0, 0xd9b27c); a.fog(0xf4cc9c, 75, 300);
    a.lights(0xfff3dc, 0xb98b59, 0.95, 0xffe1ad, 1.0, [-22, 28, 10]);
    const gt = a.tex(256, (g, s, rr) => a.speckle(g, s, rr, '#d6ae78', ['rgba(255,240,210,.18)', 'rgba(120,80,40,.12)'], 2200), 70, 70);
    a.floor(700, 700, a.mat(0xffffff, { map: gt, rough: 1 }), 0);
    const rocks = [0xb8683c, 0xa85a33, 0x94502e, 0xc97a4a].map(c => a.mat(c, { flat: true, rough: 1 }));
    for (let i = 0; i < 60; i++) {
      const ang = r() * Math.PI * 2, dist = 24 + r() * 70, x = Math.sin(ang) * dist, z = -Math.cos(ang) * dist;
      const rad = 2 + r() * 4.2, h = 5 + r() * 18;
      if (!a.clear(x, z, rad + 2)) continue;
      const m = rocks[Math.floor(r() * 4)], ry = r() * 3;
      a.taper(rad, h * 0.62, m, x, 0, z, { ry });
      a.taper(rad * 0.68, h * 0.38, rocks[Math.floor(r() * 4)], x + (r() - 0.5), h * 0.62, z + (r() - 0.5), { ry: ry + 0.4 });
    }
    const mesa = a.mat(0xb3704a, { flat: true, rough: 1 });
    for (let i = 0; i < 11; i++) { const ang = i / 11 * Math.PI * 2 + r() * 0.3, d = 150 + r() * 80; a.taper(28 + r() * 30, 22 + r() * 30, mesa, Math.sin(ang) * d, 0, -Math.cos(ang) * d, { ry: r() * 3, cast: false }); }
    const stone = a.mat(0xc4996a, { flat: true, rough: 1 });
    for (let i = 0; i < 22; i++) { const ang = r() * Math.PI * 2, d = 4 + r() * 13, s = 0.3 + r() * 0.5; a.ball(stone, Math.sin(ang) * d, 0.04, -Math.cos(ang) * d, s, 0.2, s * (0.7 + r() * 0.6)); }
    const wood = a.mat(0x8a6238);
    a.box(7, 0.1, 5, wood, 0, -0.02, 0.6); a.box(7, 1.0, 0.12, wood, 0, 0, 3.2);
    for (const x of [-3.4, 3.4]) a.box(0.14, 1.1, 0.14, wood, x, 0, 3.2);
    const pole = a.mat(0xe8e2d6), flagA = a.mat(0xd9482f), flagB = a.mat(0xf2ead8);
    for (let deg = -60; deg <= 60; deg += 15) {
      const x = Math.sin(deg * RAD) * 21, z = -Math.cos(deg * RAD) * 21;
      a.cyl(0.05, 3.2, pole, x, 0, z); a.box(0.9, 0.5, 0.03, (deg / 15) % 2 ? flagA : flagB, x + 0.48, 2.6, z);
    }
    const cactus = a.mat(0x4f8f4a, { flat: true });
    for (let i = 0; i < 16; i++) { const ang = r() * Math.PI * 2, d = 20 + r() * 30, x = Math.sin(ang) * d, z = -Math.cos(ang) * d; if (!a.clear(x, z, 1)) continue; const h = 1.6 + r() * 1.6; a.cyl(0.22, h, cactus, x, 0, z); a.cyl(0.13, h * 0.4, cactus, x + 0.45, h * 0.45, z); }
  },

  // 도심 훈련 광장
  plaza(a) {
    a.sky(0x2f86e6, 0xd6ecff, 0xe9eef4); a.fog(0xdcedfb, 85, 300);
    a.lights(0xffffff, 0xb7c4d6, 0.78, 0xfff4dc, 0.62, [18, 34, 14]);
    const tt = a.tex(256, (g, s) => { const h = s / 2; g.fillStyle = '#f2f4f6'; g.fillRect(0, 0, s, s); g.fillStyle = '#cfd8e0'; g.fillRect(0, 0, h, h); g.fillRect(h, h, h, h); g.strokeStyle = 'rgba(120,135,150,.35)'; g.lineWidth = 2; g.strokeRect(0, 0, h, h); g.strokeRect(h, h, h, h); g.strokeRect(0, 0, s, s); }, 35, 35);
    a.floor(700, 700, a.mat(0xdfe5ea, { rough: 1 }), 0).position.y = -0.02;
    a.floor(140, 140, a.mat(0xd3dae1, { map: tt, rough: 0.7 }), -10);
    const white = a.mat(0xf4f6f8, { rough: 0.6 }), coral = a.mat(0xff6f59, { rough: 0.6 }), teal = a.mat(0x18b7a6, { rough: 0.6 }), gray = a.mat(0xcfd6dd), leaf = a.mat(0x4fb36a, { flat: true }), trunk = a.mat(0x80603f);
    for (let i = 0; i < 18; i++) {
      const ang = i / 18 * Math.PI * 2 + Math.PI / 18, x = Math.sin(ang) * 34, z = -Math.cos(ang) * 34 - 4, ry = -ang;
      a.box(12.4, 6, 1.2, white, x, 0, z, { ry }); a.box(12.5, 0.55, 1.35, i % 2 ? coral : teal, x, 6, z, { ry }); a.box(12.5, 0.6, 1.35, gray, x, 0, z, { ry });
      a.box(1.4, 4.2, 0.12, i % 2 ? teal : coral, Math.sin(ang) * 33.3, 1.2, -Math.cos(ang) * 33.3 - 4, { ry });
    }
    for (let deg = -50; deg <= 50; deg += 25) {
      const ang = deg * RAD, cx = Math.sin(ang) * 25, cz = -Math.cos(ang) * 25, tx = Math.cos(ang), tz = Math.sin(ang);
      for (const s of [-1, 1]) { a.cyl(0.7, 7.5, white, cx + tx * 3.4 * s, 0, cz + tz * 3.4 * s); a.cyl(0.78, 0.5, coral, cx + tx * 3.4 * s, 0, cz + tz * 3.4 * s); }
      a.box(8.6, 0.9, 1.6, white, cx, 7.5, cz, { ry: -ang }); a.box(8.8, 0.25, 1.75, teal, cx, 8.4, cz, { ry: -ang });
    }
    for (const p of [[-20, -3], [20, -3], [-22, 8], [22, 8], [-10, 14], [10, 14]]) {
      a.cyl(1.0, 9, white, p[0], 0, p[1]); a.cyl(1.08, 0.7, coral, p[0], 3.2, p[1]); a.cyl(1.08, 0.7, teal, p[0], 4.3, p[1]);
    }
    for (const p of [[-26, -8], [26, -8], [-27, 2], [27, 2], [-16, 16], [16, 16], [0, 18]]) {
      a.box(3, 0.8, 3, gray, p[0], 0, p[1]); a.cyl(0.2, 1.6, trunk, p[0], 0.8, p[1]); a.ball(leaf, p[0], 3.4, p[1], 1.5, 1.4, 1.5);
    }
    a.cyl(3.1, 0.02, teal, 0, 0, 0, { cast: false }); a.cyl(2.95, 0.025, a.mat(0xc3ccd5, { rough: 0.8 }), 0, 0, 0, { cast: false });
  },

  // 초원 섬 훈련장
  island(a) {
    const r = a.rnd;
    a.sky(0x2d8be8, 0xc7e9ff, 0x7cc46a); a.fog(0xcfeaff, 95, 330);
    a.lights(0xffffff, 0x6fbf5a, 0.74, 0xfff2c2, 0.74, [20, 30, 12]);
    const gt = a.tex(256, (g, s, rr) => a.speckle(g, s, rr, '#5cbc4a', ['rgba(190,240,120,.2)', 'rgba(30,110,40,.16)'], 2400), 90, 90);
    a.floor(800, 800, a.mat(0xffffff, { map: gt, rough: 1 }), 0);
    const hillA = a.mat(0x4fae45, { rough: 1 }), hillB = a.mat(0x58b84d, { rough: 1 });
    for (let i = 0; i < 12; i++) { const ang = i / 12 * Math.PI * 2 + r() * 0.4, d = 110 + r() * 90, s = 34 + r() * 34; a.ball(i % 2 ? hillA : hillB, Math.sin(ang) * d, -4, -Math.cos(ang) * d, s, s * 0.36, s, { cast: false }); }
    const trunk = a.mat(0x7a5230), g1 = a.mat(0x2f9a4a, { flat: true }), g2 = a.mat(0x3fb35a, { flat: true });
    for (let i = 0; i < 80; i++) {
      const ang = r() * Math.PI * 2, d = 21 + r() * 75, x = Math.sin(ang) * d, z = -Math.cos(ang) * d;
      if (!a.clear(x, z, 3)) continue;
      const h = 1.5 + r() * 1.2, k = 0.8 + r() * 0.7;
      a.cyl(0.28 * k, h, trunk, x, 0, z); a.cone(1.7 * k, 2.6 * k, g1, x, h - 0.2, z); a.cone(1.25 * k, 2.1 * k, g2, x, h + 1.3 * k, z);
    }
    const pt = a.tex(128, (g, s) => { g.fillStyle = '#b98a52'; g.fillRect(0, 0, s, s); for (let x = 0; x < s; x += 32) { g.fillStyle = 'rgba(70,40,10,.3)'; g.fillRect(x, 0, 3, s); } g.fillStyle = 'rgba(70,40,10,.22)'; g.fillRect(0, s / 2 - 2, s, 4); });
    const plank = a.mat(0xffffff, { map: pt }), wood = a.mat(0x8f6a3c);
    for (let x = -12; x <= 12; x += 4) { a.box(0.18, 1.0, 0.18, wood, x, 0, 3.4); if (x < 12) { a.box(4, 0.12, 0.08, wood, x + 2, 0.75, 3.4); a.box(4, 0.12, 0.08, wood, x + 2, 0.4, 3.4); } }
    for (const p of [[-13, -21, 0], [-9, -21, 0], [-15, -19, 1.57], [9, -24, 0], [13, -24, 0]]) a.box(4, 3.4, 0.25, plank, p[0], 0, p[1], { ry: p[2] });
    const hay = a.mat(0xe2c15a, { rough: 1 });
    for (const p of [[9.6, 0, -21.4], [11.4, 0, -21.4], [13.2, 0, -21.4], [10.5, 1.3, -21.4], [12.3, 1.3, -21.4], [-11, 0, -19.4], [-9.2, 0, -19.4]]) a.add(GEO.cyl, hay, p[0], p[1] + 0.7, p[2], 0.7, 1.5, 0.7, { rz: Math.PI / 2 });
    for (const dx of [-1.6, 1.6]) for (const dz of [-1.6, 1.6]) a.box(0.28, 6, 0.28, wood, -24 + dx, 0, -20 + dz);
    a.box(4.2, 0.25, 4.2, plank, -24, 6, -20); a.box(4.2, 1.0, 0.12, plank, -24, 6.25, -22.05); a.cone(3.6, 2.2, a.mat(0xc9503c, { flat: true }), -24, 8.6, -20, { ry: 0.39 });
    const cloud = a.glow(0xffffff, { fog: false });
    for (let i = 0; i < 16; i++) { const ang = r() * Math.PI * 2, d = 120 + r() * 220; a.ball(cloud, Math.sin(ang) * d, 55 + r() * 40, -Math.cos(ang) * d, 16 + r() * 14, 4 + r() * 3, 9 + r() * 6, { cast: false, recv: false }); }
    const rock = a.mat(0x8d949b, { flat: true });
    for (let i = 0; i < 14; i++) { const ang = r() * Math.PI * 2, d = 5 + r() * 12, s = 0.3 + r() * 0.4; a.ball(rock, Math.sin(ang) * d, 0.03, -Math.cos(ang) * d, s, 0.2, s); }
  },

  // 컨테이너 야적장
  depot(a) {
    const r = a.rnd;
    a.sky(0x76828f, 0xc9d0d7, 0x8d949b); a.fog(0xc3cad1, 60, 230);
    a.lights(0xe6edf3, 0x4d5258, 0.95, 0xffffff, 0.6, [-16, 34, 14]);
    const gt = a.tex(256, (g, s, rr) => a.speckle(g, s, rr, '#3f4248', ['rgba(255,255,255,.06)', 'rgba(0,0,0,.14)'], 2600), 60, 60);
    a.floor(500, 500, a.mat(0xffffff, { map: gt, rough: 0.95 }), 0);
    const yellow = a.mat(0xe8b923);
    for (const x of [-16, -8, 8, 16]) a.box(0.2, 0.02, 70, yellow, x, 0.004, -25, { cast: false });
    const rib = a.tex(128, (g, s) => { g.fillStyle = '#ffffff'; g.fillRect(0, 0, s, s); for (let x = 0; x < s; x += 8) { g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(x, 0, 3, s); } g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, 0, s, 5); g.fillRect(0, s - 5, s, 5); });
    const cm = [0x8a3a2a, 0x2f5373, 0x55653d, 0xc08a2c, 0x7d8790].map(c => a.mat(c, { map: rib, rough: 0.7, metal: 0.2 }));
    const pick = () => cm[Math.floor(r() * cm.length)];
    for (let x = -33; x <= 33; x += 6.4) { const n = 1 + Math.floor(r() * 3); for (let k = 0; k < n; k++) a.box(6.1, 2.6, 2.44, pick(), x + (r() - 0.5) * 0.3, k * 2.6, -26 - (r() < 0.3 ? 0.4 : 0)); }
    for (let x = -36; x <= 36; x += 6.4) { const n = 2 + Math.floor(r() * 3); for (let k = 0; k < n; k++) a.box(6.1, 2.6, 2.44, pick(), x, k * 2.6, -34); }
    for (const sx of [-1, 1]) for (const z of [-16, -9.4, -2.8, 3.8, 10.4]) { const n = 1 + Math.floor(r() * 3); for (let k = 0; k < n; k++) a.box(2.44, 2.6, 6.1, pick(), sx * 22, k * 2.6, z); }
    for (let x = -14; x <= 14; x += 6.4) a.box(6.1, 2.6, 2.44, pick(), x, 0, 12);
    const conc = a.mat(0xa9adb1);
    for (const x of [-10.5, -3.5, 3.5, 10.5]) { a.box(2.6, 0.5, 0.6, conc, x, 0, -20.5); a.box(2.6, 0.4, 0.3, conc, x, 0.5, -20.5); }
    const dark = a.mat(0x2b2e33), lamp = a.glow(0xfffbe8);
    for (const p of [[-28, -40], [28, -40], [-28, 14], [28, 14]]) { a.cyl(0.14, 15, dark, p[0], 0, p[1]); a.box(2, 0.5, 0.35, lamp, p[0], 15, p[1], { cast: false }); }
    const crane = a.mat(0xc7882e);
    for (const x of [-20, 20]) a.box(1.4, 32, 1.4, crane, x, 0, -78, { cast: false });
    a.box(52, 1.8, 1.8, crane, 0, 32, -78, { cast: false }); a.box(3, 2.4, 3, dark, 6, 29.6, -78, { cast: false });
    const cone = a.mat(0xff6a1a);
    for (let i = 0; i < 12; i++) { const x = (r() - 0.5) * 34, z = -19.5 - r() * 4; a.cone(0.18, 0.5, cone, x, 0, z); }
  },

  // 실내 진입 훈련장
  killhouse(a) {
    const r = a.rnd;
    a.sky(0x14110e, 0x1d1915, 0x14110e); a.fog(0x1e1a15, 34, 95);
    a.lights(0xfff0d6, 0x2f271e, 0.85, 0xffe7c2, 0.5, [10, 30, 10]);
    const ft = a.tex(256, (g, s, rr) => { a.speckle(g, s, rr, '#5f5b54', ['rgba(255,255,255,.05)', 'rgba(0,0,0,.09)'], 1500); g.strokeStyle = 'rgba(0,0,0,.2)'; g.lineWidth = 2; g.strokeRect(0, 0, s, s); }, 11.5, 13);
    a.floor(46, 52, a.mat(0xffffff, { map: ft, rough: 0.9 }), -15);
    const bt = a.tex(128, (g, s) => { g.fillStyle = '#7a756c'; g.fillRect(0, 0, s, s); g.strokeStyle = 'rgba(0,0,0,.28)'; g.lineWidth = 2; for (let y = 0; y < s; y += 32) { g.strokeRect(0, y, s, 32); const o = (y / 32) % 2 ? 32 : 0; g.beginPath(); g.moveTo(o + 32, y); g.lineTo(o + 32, y + 32); g.stroke(); } }, 13, 4);
    const wall = a.mat(0xffffff, { map: bt }), dark = a.mat(0x1d1a16), beam = a.mat(0x2e2a25), lamp = a.glow(0xffe3ad);
    const shell = { cast: false };
    a.box(0.6, 7.5, 52, wall, -23.3, 0, -15, shell); a.box(0.6, 7.5, 52, wall, 23.3, 0, -15, shell);
    a.box(47, 7.5, 0.6, wall, 0, 0, -41.3, shell); a.box(47, 7.5, 0.6, wall, 0, 0, 11.3, shell);
    a.box(47, 0.4, 52.6, a.glow(0x24201b), 0, 7.5, -15, shell);
    for (let z = -38; z <= 8; z += 6) { a.box(46, 0.4, 0.3, beam, 0, 7.0, z, shell); for (const x of [-15, -5, 5, 15]) { a.box(0.04, 0.6, 0.04, beam, x, 6.4, z, shell); a.box(1.2, 0.08, 0.3, lamp, x, 6.32, z, { cast: false, recv: false }); } }
    const pw = a.tex(128, (g, s, rr) => { g.fillStyle = '#c59b61'; g.fillRect(0, 0, s, s); g.strokeStyle = 'rgba(110,70,25,.25)'; g.lineWidth = 1; for (let i = 0; i < 26; i++) { const y = rr() * s; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(s * 0.3, y + rr() * 8 - 4, s * 0.6, y + rr() * 8 - 4, s, y + rr() * 6 - 3); g.stroke(); } g.strokeStyle = 'rgba(80,50,20,.5)'; g.lineWidth = 3; g.strokeRect(0, 0, s, s); });
    const ply = a.mat(0xffffff, { map: pw }), stud = a.mat(0x9a7647);
    const solid = (x, z, w, ry = 0) => a.box(w, 3.0, 0.12, ply, x, 0, z, { ry });
    const windowWall = (x, z, w) => { a.box(w, 1.0, 0.12, ply, x, 0, z); a.box(w, 0.7, 0.12, ply, x, 2.3, z); a.box(0.7, 1.3, 0.12, ply, x - w / 2 + 0.35, 1.0, z); a.box(0.7, 1.3, 0.12, ply, x + w / 2 - 0.35, 1.0, z); };
    const doorWall = (x, z, w) => { a.box(w, 0.8, 0.12, ply, x, 2.2, z); a.box((w - 1.2) / 2, 2.2, 0.12, ply, x - w / 2 + (w - 1.2) / 4, 0, z); a.box((w - 1.2) / 2, 2.2, 0.12, ply, x + w / 2 - (w - 1.2) / 4, 0, z); };
    const kinds = [windowWall, solid, doorWall, windowWall, solid, windowWall, doorWall, solid, windowWall];
    kinds.forEach((fn, i) => { const x = (i - 4) * 4.4; fn(x, -20, 4.2); a.box(0.14, 3.2, 0.14, stud, x - 2.2, 0, -20); });
    a.box(0.14, 3.2, 0.14, stud, 19.8, 0, -20);
    for (const x of [-17.6, -8.8, 0, 8.8, 17.6]) solid(x, -24.5, 9, Math.PI / 2);
    [solid, doorWall, windowWall, solid, doorWall, solid, windowWall, doorWall, solid].forEach((fn, i) => fn((i - 4) * 4.4, -29, 4.2));
    const tapeT = a.tex(64, (g, s) => { g.fillStyle = '#f2c230'; g.fillRect(0, 0, s, s); g.fillStyle = '#17150f'; g.beginPath(); g.moveTo(0, s); g.lineTo(s / 2, 0); g.lineTo(s, 0); g.lineTo(s / 2, s); g.fill(); }, 40, 1);
    a.box(16, 0.02, 0.35, a.mat(0xffffff, { map: tapeT }), 0, 0.005, -1.3, { cast: false });
    const tire = a.mat(0x1b1b1b, { rough: 1 }), barrel = a.mat(0x3d5a73, { metal: 0.2, rough: 0.6 }), bag = a.mat(0x8f8466, { flat: true, rough: 1 });
    for (const p of [[-15, -3], [15, -4], [-18, 4], [17, 5]]) for (let k = 0; k < 4; k++) a.cyl(0.45, 0.24, tire, p[0] + (r() - 0.5) * 0.1, k * 0.25, p[1]);
    for (const p of [[-20, -8], [-21, -6.6], [20, -10], [21, -2], [-12, 7], [12, 8]]) a.cyl(0.32, 0.95, barrel, p[0], 0, p[1]);
    for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) for (let j = 0; j < 5 - k; j++) a.ball(bag, sx * (18.5 + j * 0.8 + k * 0.4), 0.17 + k * 0.3, -14, 0.42, 0.17, 0.3);
  },

  // 기본 격자 훈련장
  grid(a) {
    a.sky(0x0b0d12, 0x12151c, 0x0b0d12); a.fog(0x0f1218, 50, 170);
    a.lights(0xdfe6ff, 0x1a1d26, 0.95, 0xffffff, 0.45, [10, 30, 12]);
    const draw = (g, s) => { g.fillStyle = '#161a23'; g.fillRect(0, 0, s, s); g.strokeStyle = '#3a4456'; g.lineWidth = 3; g.strokeRect(0, 0, s, s); g.strokeStyle = 'rgba(58,68,86,.45)'; g.lineWidth = 1; g.beginPath(); g.moveTo(s / 2, 0); g.lineTo(s / 2, s); g.moveTo(0, s / 2); g.lineTo(s, s / 2); g.stroke(); };
    a.floor(200, 200, a.mat(0xffffff, { map: a.tex(256, draw, 50, 50), rough: 0.8 }), 0);
    const wm = a.mat(0xffffff, { map: a.tex(256, draw, 16, 4), rough: 0.8 }), shell = { cast: false };
    a.box(0.6, 16, 64, wm, -30.3, 0, -16, shell); a.box(0.6, 16, 64, wm, 30.3, 0, -16, shell);
    a.box(61, 16, 0.6, wm, 0, 0, -48.3, shell); a.box(61, 16, 0.6, wm, 0, 0, 16.3, shell);
    const pil = a.mat(0x1f2531), line = a.glow(0x8aa0ff);
    for (const p of [[-17, -24], [17, -24], [-25, -8], [25, -8], [-9, -38], [9, -38], [-25, -40], [25, -40]]) {
      a.box(1.4, 13, 1.4, pil, p[0], 0, p[1]); a.box(1.5, 0.08, 1.5, line, p[0], 4, p[1], { cast: false }); a.box(1.5, 0.08, 1.5, line, p[0], 8, p[1], { cast: false });
    }
    for (const z of [-20, -34]) a.box(60, 0.02, 0.07, line, 0, 0.005, z, { cast: false, recv: false });
  },
};

// ═════════════════════════ 7. 소리 ═════════════════════════
let actx = null;
function tone(f0, f1, dur, type, vol) {
  if (!G.soundOn || G.sim) return;
  try {
    if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
    const t = actx.currentTime, o = actx.createOscillator(), g = actx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(actx.destination); o.start(t); o.stop(t + dur + 0.02);
  } catch (e) { /* 소리가 안 나도 진행에는 지장 없음 */ }
}
const sfx = {
  hit: () => tone(900, 1500, 0.07, 'triangle', 0.16),
  miss: () => tone(190, 140, 0.05, 'square', 0.04),
  timeout: () => tone(300, 170, 0.14, 'sine', 0.07),
  round: () => { tone(660, 660, 0.12, 'sine', 0.1); setTimeout(() => tone(990, 990, 0.18, 'sine', 0.1), 110); },
};

// ═════════════════════════ 8. 진행 ═════════════════════════
const G = { phase: 'menu', prev: null, phaseT: 0, sim: false, locked: false, rawInput: null, last: 0, soundOn: true, gameId: 'valorant',
  inScale: 1, fsT: -1e9, unlockT: -1e9, wantT: -1e9, relock: 0, quiet: false, skipMove: false, resumeTimer: 0 };
// 마우스의 원래 값(윈도우 포인터 속도·가속을 거치지 않은 값)은 크롬 계열 브라우저에서만 확실히 받는다
const CHROMIUM = /Chrom(e|ium)\//.test(navigator.userAgent);
const RESUME_DELAY = 700;  // 일시정지에서 돌아온 뒤 표적이 다시 나오기까지
// 원래 값을 못 받는 브라우저에서, DPI 확인으로 구한 보정 배율
const inK = () => G.rawInput === false ? G.inScale : 1;
let S = null;   // 진행 중인 측정

// ── 측정 기록 ──
// 사람이 직접 한 측정을 나중에 페이지 밖에서 그대로 다시 돌려 볼 수 있게, 측정하는 동안 일어난 일을 순서대로 적어 둔다.
// 브라우저 저장소(IndexedDB·보조 localStorage)에 최근 측정 기록을 자동 보관해, 창을 닫아도 사라지지 않고 언제든 파일로 받을 수 있다. 이 PC 밖으로 저절로 나가지 않는다.
// q: 한 줄로 이어 적은 숫자들. [0, 시각] 화면 한 장 · [1, 시각, dx, dy] 페이지가 받은 마우스 값 · [2, 시각] 클릭
//    · [3, 시각, dx, dy] 화면 한 장 안에 묶여 들어온 마우스 값의 낱개(측정에는 안 쓰고 기록만 한다)
//    시각은 1/100 ms 단위 정수이고, 바로 앞에 적은 시각과의 차이만 적는다.
const APP_REV = '6.7';
const REC = { ver: 6, rev: APP_REV, firstBasis: 'targets', runs: [], cal: [], keep: 8, subMax: 700000, unsaved: 0 };
// 확인값(cal)은 저장소마다 다를 수 있어 합집합으로 합친다. 같은 DPI라도 확인한 시각(at)이 다르면 서로 다른 사건이다.
function recMergeCal(...lists) {
  const seen = new Map();
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const c of list) {
      if (!c || typeof c !== 'object') continue;
      const k = JSON.stringify(c);
      if (!seen.has(k)) seen.set(k, c);
    }
  }
  return [...seen.values()].sort((a, b) => (Date.parse(a.at) || 0) - (Date.parse(b.at) || 0)).slice(-12);
}
function trimQ(q, max = 180000) {
  if (!q || q.length <= max) return q;
  let i = 0;
  while (i < q.length) {
    const step = (q[i] === 0 || q[i] === 2) ? 2 : 4;
    if (i + step > max) break;
    i += step;
  }
  return q.slice(0, i);
}
// 저장소마다 갱신 시점이 다르다. 같은 판은 완료 여부와 진행도, 원본 궤적 길이 순으로 고른다.
function restoreRecRuns(current, backup, database, active, currentSaved = 0) {
  const copies = new Map();
  function add(runs, saved, source) {
    if (!Array.isArray(runs)) return;
    for (const run of runs) {
      if (!run || !Array.isArray(run.rounds) || (!run.rounds.length && source !== 0)) continue;
      const key = run.at || run, group = copies.get(key) || [];
      const done = run.rounds.filter(r => r?.st && r?.upd).length;
      group.push({ run, saved: Number.isFinite(saved) ? saved : 0, source,
        progress: [Number(!!run.end), done, run.rounds.length, Array.isArray(run.q) ? run.q.length : 0] });
      copies.set(key, group);
    }
  }
  add(current, currentSaved, 0);
  add(backup?.runs, backup?.saved, 1);
  add(database?.runs, database?.saved, 2);
  const latest = (a, b) => b.saved - a.saved || b.source - a.source;
  const richer = (a, b) => {
    for (let i = 0; i < a.progress.length; i++) if (a.progress[i] !== b.progress[i]) return b.progress[i] - a.progress[i];
    return latest(a, b);
  };
  const restored = [...copies.values()].map(group => {
    if (group.some(c => c.run === active)) return active; // 진행 중인 판은 같은 객체에 계속 기록한다.
    const run = group.sort(richer)[0].run;
    if (!run.end) return run;
    // 더 긴 원본 궤적을 읽되, 결과 화면에서 나중에 남긴 느낌은 잃지 않는다.
    // 느낌은 사용자가 마지막으로 고르거나 해제한 시각(feelAt)이 가장 늦은 사본을 따른다. 시각이 없던 옛 사본은 비어 있지 않은 값을 쓴다.
    const done = group.filter(c => c.run.end);
    const stamped = done.filter(c => c.run.feelAt).sort((a, b) => b.run.feelAt - a.run.feelAt || latest(a, b))[0];
    const legacy = done.filter(c => c.run.feel).sort(latest)[0];
    const pick = stamped ? stamped.run : legacy?.run;
    if (!pick || pick === run) return run;
    return (pick.feel || '') !== (run.feel || '') || (pick.feelAt || 0) !== (run.feelAt || 0) ? { ...run, feel: pick.feel || '', ...(pick.feelAt ? { feelAt: pick.feelAt } : {}) } : run;
  });
  return restored.sort((a, b) => Number(a === active) - Number(b === active)
    || (Date.parse(a.at) || 0) - (Date.parse(b.at) || 0)).slice(-REC.keep);
}
const recStore = {
  dbP: null, readEpoch: 0, loading: null, finish: null,
  suspect: false,  // 저장소를 못 열었거나 읽기가 확정 실패한 적이 있다. 기록을 비워도 풀리지 않고, 정상으로 끝까지 읽힌 뒤에야 풀린다
  state: 'done',   // 'pending' 읽는 중 · 'done' 읽기 성공(또는 읽을 것 없음) · 'failed' 저장소 거부/읽기 오류가 확정됨
  genWake: [],
  gen: 0,          // 기록을 비울 때마다 올라간다. 이전 세대에서 예약한 쓰기·내려받기는 버린다
  queued: null,
  myDel: '',       // 이 창이 아는 '마지막 삭제'의 고유 값. 저장하는 모든 사본에 함께 적고, 다른 창이 비우면 localStorage 값과 달라져 알아차린다
  known: new Set(),// 저장소에서 읽었거나 이미 써 둔 항목 키. 이 밖의 것이 이 창에서 새로 생긴 항목이다
  recKeys() { return [...REC.runs.map(r => 'r' + (r && r.at)), ...REC.cal.map(c => 'c' + JSON.stringify(c))]; },
  markKnown() { this.known = new Set(this.recKeys()); },
  checkStale() {
    if (G.sim) return false;
    const T = this.delMark();
    if (T === this.myDel) return false;
    this.reconcile(T);
    return true;
  },
  // 다른 창이 기록을 비웠다: 이 창이 비우기 전에 갖고 있던 항목은 모두 지워진 세대의 것이다(새 입력은 기록하는 순간 삭제 표식을 확인해 새 세대로 들어온다).
  // 지금 측정 중인 판만 남기고, 대기 중이던 내려받기·쓰기는 취소하며, 새 세대 저장 내용을 다시 읽어 합친다.
  reconcile(T) {
    const live = S && S.rec && !S.rec.end ? S.rec : null;   // 이미 끝난 판(결과 화면)은 지워진 세대의 것이다
    REC.runs = live ? REC.runs.filter(r => r === live) : [];
    REC.cal = []; REC.unsaved = 0;
    this.myDel = T; this.queued = null;
    this.bump();
    this.load();
    if (live && REC.runs.length) { if (this.state === 'pending') this.queued = { gen: this.gen, full: true }; else this.write(true); }
    syncMenuRec();
  },
  sameGen(d) { return !!d && (d.del || '') === this.myDel; },
  // 같은 세대의 저장 사본과 합친다. 같은 판은 완료 여부·진행도·원본 궤적 길이로 더 진행된 쪽을 남기고, 느낌은 마지막으로 바꾼 쪽을 따른다.
  mergeSnap(mine, cur) {
    const runs = restoreRecRuns(mine.runs, null, cur, null, Number.isFinite(mine.saved) ? mine.saved : Date.now());
    return { ...mine, runs, cal: recMergeCal(cur.cal, mine.cal) };
  },
  // 저장하려는 사본이 지금 세대의 것인지 확인한다(기다리는 사이 다른 창이 비웠을 수 있다)
  current(d) { return (d.del || '') === this.delMark(); },
  // 내려받기 직전: 같은 삭제 세대의 접근 가능한 최신 사본(보조 사본·IndexedDB)을 이 창의 기록과 합친다
  async refresh() {
    const gen = this.gen;
    const ok = d => !!d && gen === this.gen && (d.del || '') === this.delMark();
    const take = d => { if (!ok(d)) return; REC.runs = restoreRecRuns(REC.runs, null, d, S?.rec); REC.cal = recMergeCal(REC.cal, d.cal); };
    const takeBak = () => { let b = null; try { b = JSON.parse(localStorage.getItem('aimfit.rec.bak')); } catch (e) {} take(b); };
    takeBak();
    if (this.state === 'failed' || this.suspect) { syncMenuRec(); return; }
    // 시간 제한 없이 성공·거부·요청 오류·트랜잭션 중단 또는 기록 비우기(세대 변경)가 확정될 때까지 기다린다
    let wake; const cancelled = new Promise(res => { wake = res; });
    this.genWake.push(wake);
    try {
      const row = await Promise.race([
        this.open().then(db => !db ? null : new Promise(res => {
          try {
            const tx = db.transaction('state', 'readonly');
            const req = tx.objectStore('state').get('rec');
            req.onsuccess = () => res(req.result || null);
            req.onerror = () => res(null); tx.onabort = () => res(null);
          } catch (e) { res(null); }
        })), cancelled]);
      if (gen !== this.gen) return;
      take(row);
      takeBak();   // 읽는 동안 보조 사본에 들어온 최신 확인값까지 합친다(읽기가 중단된 경우 포함)
      syncMenuRec();
    } finally { this.genWake = this.genWake.filter(f => f !== wake); }
  },
  bump() { this.gen++; const w = this.genWake; this.genWake = []; w.forEach(f => f()); },
  // 비운 뒤에 남은 낡은 원본만 지운다. 지우는 시점에 저장돼 있는 사본이 새 세대이면 건드리지 않는다
  dropStale(db) {
    try {
      const st = db.transaction('state', 'readwrite').objectStore('state');
      const g = st.get('rec');
      g.onsuccess = () => { const cur = g.result, m = this.delMark(); if (cur && m && cur.del !== m) st.delete('rec'); };
    } catch (e) {}
  },
  open() {
    if (this.dbP) return this.dbP;
    if (typeof indexedDB === 'undefined') return Promise.resolve(null);
    return this.dbP = new Promise(res => {
      try {
        const req = indexedDB.open('aimfit.rec.v1', 1);
        req.onupgradeneeded = () => { const db = req.result; if (!db.objectStoreNames.contains('state')) db.createObjectStore('state'); };
        req.onsuccess = () => res(req.result);
        req.onerror = () => res(null);
      } catch (e) { res(null); }
    });
  },
  save(full = false) {
    if (G.sim && !G.simRec) return;
    this.checkStale();
    // 읽기가 끝나기 전에는 저장소를 덮어쓰지 않는다. 시간이 지나도 읽기가 확정되기 전에는 계속 기다리고,
    // 끝난 뒤 합쳐진 최신 상태로 한 번만 쓴다.
    if (this.state === 'pending') {
      this.queued = { gen: this.gen, full: full || !!(this.queued && this.queued.full) };
    } else this.write(full);
    syncMenuRec();
  },
  writeBak(data) {
    if (!this.current(data)) return;   // 이미 비워진 세대의 사본이다
    try {
      let mine = data;
      try {
        const cur = JSON.parse(localStorage.getItem('aimfit.rec.bak'));
        if (cur && (cur.del || '') === (data.del || '')) mine = this.mergeSnap(data, cur);
      } catch (e) {}
      const slim = { saved: mine.saved, del: mine.del, cal: mine.cal, runs: mine.runs.map(r => ({ ...r, q: trimQ(r.q, 180000) })) };
      localStorage.setItem('aimfit.rec.bak', JSON.stringify(slim));
    } catch (e) {}
  },
  snapshot() {
    const d = { runs: REC.runs.slice(-REC.keep), cal: REC.cal.slice(-12), saved: Date.now() };
    if (this.myDel) d.del = this.myDel;
    return d;
  },
  write(full) {
    if (G.sim && !G.simRec) return;
    if (this.checkStale()) return;
    const data = this.snapshot();
    this.markKnown();
    const failed = this.state === 'failed' || this.suspect;
    // IndexedDB를 못 쓰는 상태면 보조 사본이 유일한 보관처다. 기록을 비운 뒤에도 마찬가지다.
    if (full || failed) this.writeBak(data);
    // 읽기 오류가 확정된 저장소는 안에 읽지 못한 값이 있을 수 있어 덮어쓰지 않는다
    if (failed && this.dbP) return;
    this.open().then(db => {
      if (!db) {
        // 열기 실패가 뒤늦게 확정됐다: 그사이 쌓인 최신 상태를 보조 사본에 남긴다
        this.suspect = true;
        if (REC.runs.length || REC.cal.length) this.writeBak(this.snapshot());
        return;
      }
      try {
        // 같은 세대의 다른 창이 먼저 보관한 항목은 읽기와 쓰기를 한 트랜잭션에서 합쳐 지키고, 다른 세대의 낡은 원본은 덮어쓴다
        const st = db.transaction('state', 'readwrite').objectStore('state');
        const g = st.get('rec');
        g.onsuccess = () => {
          if (!this.current(data)) return;   // 기다리는 사이 다른 창이 비웠다: 지워진 세대의 쓰기는 버린다
          const cur = g.result;
          st.put(cur && (cur.del || '') === (data.del || '') ? this.mergeSnap(data, cur) : data, 'rec');
        };
      } catch (e) {}
    });
  },
  flush() {
    const q = this.queued; this.queued = null;
    if (q && q.gen === this.gen) this.write(q.full);
  },
  load() {
    const epoch = ++this.readEpoch;
    if (this.finish) this.finish();            // 이전 읽기를 기다리던 쪽을 풀어 준다
    let bak = null;
    try { bak = JSON.parse(localStorage.getItem('aimfit.rec.bak')); } catch (e) {}
    const del = this.delMark();
    this.myDel = del;
    const fresh = d => !!d && (!del || d.del === del);   // 마지막 삭제 이후에 만든 사본만 되살린다(시계와 무관)
    if (bak && !fresh(bak)) bak = null;
    this.state = 'pending';
    let finish; const p = new Promise(res => { finish = res; });
    this.loading = p; this.finish = finish;
    const end = ok => {
      if (!ok) this.suspect = true;           // 기록을 비워 이 읽기가 낡은 것이 되어도 실패 사실은 남긴다
      if (epoch === this.readEpoch) {
        if (ok) this.suspect = false;
        this.state = ok ? 'done' : 'failed';
        if (this.loading === p) { this.loading = null; this.finish = null; }
        this.markKnown();
        finish(); this.flush();
      } else finish();
    };
    const apply = db => {
      if (epoch !== this.readEpoch || G.sim) return;
      REC.runs = restoreRecRuns(REC.runs, bak, db, S?.rec);
      // 보조 사본이 비어 있지 않아도 IndexedDB의 더 최근 확인값을 건너뛰지 않는다.
      REC.cal = recMergeCal(REC.cal, bak?.cal, db?.cal);
      syncMenuRec();
    };
    if (bak) apply(null);
    if (G.sim) { end(true); return p; }
    this.open().then(db => {
      if (epoch !== this.readEpoch) { finish(); return; }   // 낡은 읽기는 아무것도 지우거나 바꾸지 않는다
      if (!db) { end(false); return; }                  // IndexedDB 거부: 읽을 수 있는 보조 사본으로 계속한다
      try {
        const tx = db.transaction('state', 'readonly');
        const req = tx.objectStore('state').get('rec');
        let settled = false;
        req.onsuccess = () => {
          if (settled) return; settled = true;
          const r = req.result;
          if (epoch !== this.readEpoch) { finish(); return; }
          if (r && fresh(r)) apply(r);
          else if (r) this.dropStale(db);  // 비우기 전의 낡은 원본은 접근이 돌아온 지금 지운다(지우는 시점에 다시 확인)
          end(true);
        };
        const bad = () => { if (settled) return; settled = true; end(false); };
        req.onerror = bad; tx.onabort = bad;
      } catch (e) { end(false); }
    }, () => end(false));
    return p;
  },
  delMark() { try { return localStorage.getItem('aimfit.rec.del') || ''; } catch (e) { return this.myDel; } },
  clear() {
    this.myDel = Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    try { localStorage.setItem('aimfit.rec.del', this.myDel); } catch (e) {}
    this.known = new Set();
    this.bump(); this.readEpoch++; this.queued = null;
    this.state = 'done';
    this.loading = null;
    if (this.finish) { const f = this.finish; this.finish = null; f(); }
    REC.runs = []; REC.cal = []; REC.unsaved = 0;
    this.open().then(db => { if (db) this.dropStale(db); });
    try { localStorage.removeItem('aimfit.rec.bak'); } catch (e) {}
    syncMenuRec();
  }
};
window.addEventListener('storage', e => { if (e.key === 'aimfit.rec.del') recStore.checkStale(); });
function syncMenuRec() {
  if (!el.menuRec) return;
  const n = REC.runs.filter(r => r && (r.end || (r.rounds && r.rounds.length))).length;
  el.menuRec.hidden = n === 0;
  if (n > 0 && el.btnMenuRecSave) el.btnMenuRecSave.textContent = `지난 측정 기록 저장 · ${n}번`;
}
// 기록한 것과 측정에 쓴 것이 한 치도 다르지 않게, 측정에 쓰는 시각을 처음부터 1/100 ms 단위로 맞춘다
const q2 = t => Math.round(t * 100) / 100;
function recQ(code, t, a, b) {
  const r = S.rec, T = Math.round(t * 100);
  if (!isFinite(T)) return;
  if (code === 0 || code === 2) r.q.push(code, T - r.qt); else r.q.push(code, T - r.qt, a, b);
  r.qt = T;
}
function recEnv() {
  return { ua: navigator.userAgent, lang: navigator.language, dpr: window.devicePixelRatio || 1, screen: [screen.width, screen.height], win: [window.innerWidth, window.innerHeight], full: !!fsEl(),
    hz: Q.hz, qlv: Q.lv, qmode: Q.mode, gpu: Q.gpu, soft: Q.soft, raw: G.rawInput, inScale: G.inScale, chromium: CHROMIUM, cores: navigator.hardwareConcurrency || 0 };
}
function recStart() {
  if (G.sim && !G.simRec) return null;
  recStore.checkStale();
  const r = { rev: REC.rev, firstBasis: REC.firstBasis, game: S.game.id, yaw: S.game.yaw, dpi: S.dpi, fov: S.fov, start: S.startSens, cross: S.cross ? { ...S.cross } : null,
    at: new Date().toISOString(), sim: G.sim, bounds: S.bounds, env: recEnv(), q: [], qt: 0, subN: 0, subCut: 0, rounds: [], end: null, feel: '' };
  REC.runs.push(r); if (REC.runs.length > REC.keep) REC.runs.shift();
  return r;
}
function recRound() {
  if (S.rec) S.rec.rounds.push({ r: S.round, name: S.R.spec.name, sens: S.sens, k: S.k, ik: inK(), raw: G.rawInput, poll: S.poll, jams: S.jams,
    full: !!fsEl(), win: [window.innerWidth, window.innerHeight], hz: Q.hz, qlv: Q.lv, trials: [], st: null, upd: null, ctl: null });
}
// 표적이 나온 순간의 상태. 이것과 q의 q0~q1 구간만 있으면 그 표적 하나를 똑같이 다시 돌릴 수 있다
function recSpawn(tr) {
  if (!S.rec) return;
  tr.rq = { q0: S.rec.q.length, t0: tr.t0, last: G.last, y: tr.yaw0, p: tr.pitch0, ty: tr.ty, tp: tr.tp, rad: tr.rad, mv: tr.move ? [tr.move.w, tr.move.flip] : 0, fl: [],
    tmo: tr.tmo, poll: S.poll, mT: S.mT, ik: inK(), cl: [] };
}
// drop: 일시정지로 버린 표적 (판단에는 안 들어간다)
function recClose(tr, now, hit, drop) {
  const r = S.rec, q = tr.rq;
  if (!r || !q || !r.rounds.length) return;
  const m = tr.primary;
  Object.assign(q, { q1: r.q.length, hit: hit ? 1 : 0, time: Math.round((now - tr.t0) * 100) / 100, shots: tr.shots, st: tr.st, pr: m ? [m.D, m.err, m.p, m.lat] : null, how: tr.how, prT: tr.prT, endT: tr.endT,
    tMove: tr.tMove, c1: tr.click ? [tr.click.d, tr.click.err] : null, c1Lat: tr.click?.lat ?? null, jam: tr.jam ? 1 : 0, oy: tr.yaw0, op: tr.pitch0, D0: tr.D0, ey: tr.ty, pollEnd: S.poll });
  if (drop) q.drop = 1;
  r.rounds[r.rounds.length - 1].trials.push(q);
}
function recRoundEnd(st, upd) {
  const r = S.rec;
  if (r && r.rounds.length) {
    Object.assign(r.rounds[r.rounds.length - 1], { st, upd: { next: upd.sens, delta: upd.delta, adj: upd.adj, note: upd.note }, ctl: { ...S.ctl }, pollEnd: S.poll, jamsEnd: S.jams });
    recStore.save();
  }
}
// 브라우저는 화면 한 장 사이에 들어온 마우스 값을 하나로 합쳐서 넘긴다. 합치기 전의 낱개 값이 있으면 그것도 적어 둔다
// (측정에는 쓰지 않는다. 화면 한 장 단위로 잰 것이 실제 손 움직임과 얼마나 다른지 나중에 견줘 보려는 것)
function recSub(e) {
  const r = S.rec;
  if (r.subN >= REC.subMax) { r.subCut = 1; return; }
  let list = null;
  try { if (e.getCoalescedEvents) list = e.getCoalescedEvents(); } catch (err) { /* 못 받아도 측정에는 지장 없음 */ }
  if (!list || !list.length) list = [e];
  const n = performance.now();
  for (const c of list) {
    const t = c.timeStamp, dx = c.movementX, dy = c.movementY;
    if (!(dx || dy) || !isFinite(dx) || !isFinite(dy)) continue;
    recQ(3, t > 0 && Math.abs(t - n) < 250 ? t : n, dx, dy); r.subN++;
  }
}
function recFinish(o) {
  if (!S.rec) return;
  S.rec.end = { ...o, poll: S.poll, jams: S.jams, small: S.small, fps: S.fps.n > 30 ? +(S.fps.n * 1000 / S.fps.sum).toFixed(1) : 0 };
  if (!G.sim) REC.unsaved++;
  recStore.save(true);
}
// 결과 화면에서 고르는 느낌 (판정에는 쓰지 않고 기록에만 남는다)
const FEEL = [['low', '느리다(낮다)'], ['ok', '맞는 것 같다'], ['high', '빠르다(높다)'], ['unsure', '잘 모르겠다']];
const recExport = () => ({ app: '감도 찾기 3D', ver: REC.ver, rev: REC.rev, fmt: 1, saved: new Date().toISOString(), tune: TUNE, cal: REC.cal, runs: REC.runs });
// 파일로 내려받게 한다 (다운로드 폴더). 누른 사람의 PC에만 생기고, 어디로도 보내지 않는다
function recSave() {
  const d = new Date(), z = n => String(n).padStart(2, '0');
  const name = `감도찾기_기록_${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}_${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}.json`;
  const url = URL.createObjectURL(new Blob([JSON.stringify(recExport())], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.style.display = 'none'; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  REC.unsaved = 0;
  return name;
}

// 지난 기록을 아직 읽는 중이면 읽기가 성공하거나 오류로 확정될 때까지 기다렸다가 내려받는다. 덜 읽은 JSON이 내려가지 않게 한다.
// 시간이 오래 걸리면 안내만 바꾸고 계속 기다린다. 기다리는 동안 기록을 비우면 내려받기를 취소한다.
let recSaveBusy = false;
async function recSaveWhenReady(msgEl, failText) {
  if (recSaveBusy) return;
  recSaveBusy = true;
  recStore.checkStale();
  const gen = recStore.gen;
  let slow = 0;
  try {
    if (recStore.loading) {
      if (msgEl) msgEl.textContent = '지난 기록을 불러오는 중입니다…';
      slow = setTimeout(() => { if (msgEl && recStore.loading) msgEl.textContent = '저장소 응답이 느립니다. 읽기가 끝나면 저장합니다…'; }, 4000);
      while (recStore.loading && recStore.gen === gen) await recStore.loading;
    }
    if (recStore.gen !== gen) { if (msgEl) msgEl.textContent = '기록을 비워서 저장을 취소했습니다.'; return; }
    if (msgEl) msgEl.textContent = '최신 기록을 확인하는 중입니다…';
    clearTimeout(slow);
    slow = setTimeout(() => { if (msgEl && recSaveBusy) msgEl.textContent = '저장소 응답이 느립니다. 읽기가 끝나면 저장합니다…'; }, 4000);
    await recStore.refresh();
    if (recStore.checkStale() || recStore.gen !== gen) { if (msgEl) msgEl.textContent = '기록을 비워서 저장을 취소했습니다.'; return; }
    if (!REC.runs.some(r => r && (r.end || (r.rounds && r.rounds.length))) && !REC.cal.length) { if (msgEl) msgEl.textContent = '저장할 기록이 없습니다.'; return; }
    const name = recSave();
    if (msgEl) msgEl.textContent = `저장했습니다 · ${name}`;
  } catch (e) { if (msgEl) msgEl.textContent = failText; }
  finally { clearTimeout(slow); recSaveBusy = false; }
}

const el = {};
for (const id of ['crosshair', 'hud', 'hudSens', 'hudCm', 'hudRound', 'hudPips', 'hudCount', 'hudAcc', 'hudHint', 'card', 'menu', 'games', 'inDpi', 'inSens', 'inFov', 'fovFixed', 'rowFov', 'rowYaw', 'inYaw', 'lblSens', 'derived', 'menuError', 'btnStart', 'btnTrack', 'optSound', 'optFull', 'rowFull', 'optQual', 'envInfo', 'menuRec', 'btnMenuRecSave', 'btnMenuRecClear', 'menuRecMsg', 'btnCalib', 'calib', 'calibMsg', 'calibOut', 'btnCalibGo', 'btnCalibUse', 'btnCalibFix', 'btnCalibClose', 'previewTag', 'pause', 'pauseMsg', 'btnResume', 'btnFull', 'btnQuit', 'result', 'resultSheet', 'cfgBadge', 'btnCfgReset', 'cfgSize', 'cfgDist', 'cfgCount', 'cfgStyle', 'cfgSpeed', 'cfgTune', 'cfgChShape', 'cfgChColor', 'cfgTColor', 'chMini', 'cfgSummary']) el[id] = $(id);

const store = {
  load() { try { return JSON.parse(localStorage.getItem('aimfit.v1')) || {}; } catch (e) { return {}; } },
  save(d) { if (G.sim) return; try { localStorage.setItem('aimfit.v1', JSON.stringify(d)); } catch (e) { /* 저장이 막혀 있어도 그냥 진행 */ } },
};
let saved = store.load();
const gameById = id => GAMES.find(g => g.id === id) || GAMES[0];
const targetColorOf = (game, cfg = DEFAULT_CFG) => cfg && cfg.tColor && cfg.tColor !== 'auto' ? cfg.tColor : game.color;

function readCfg() {
  if (!el.cfgSize) return { ...DEFAULT_CFG };
  return normCfg({
    size: el.cfgSize.value, dist: el.cfgDist.value, count: el.cfgCount.value,
    style: el.cfgStyle.value, speed: el.cfgSpeed.value, tune: el.cfgTune.value,
    chShape: el.cfgChShape.value, chColor: el.cfgChColor.value, tColor: el.cfgTColor.value,
  });
}
function applyCfgToDom(cfg) {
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
function syncCfgUI(saveIt = false) {
  const c = readCfg(), g = gameById(G.gameId || 'valorant');
  const chUrl = makeCrosshairUrl(c.chShape, c.chColor);
  document.documentElement.style.setProperty('--ch-bg', chUrl);
  if (el.chMini) el.chMini.style.backgroundImage = chUrl;
  setTargetColor(targetColorOf(g, c));
  const rds = roundsFor(g.style, c), totN = rds.reduce((a, r) => a + r.n, 0);
  const def = isDefaultCfg(c);
  if (el.cfgBadge) el.cfgBadge.textContent = def ? '표준 기본값' : '맞춤 설정됨';
  const tuneTxt = c.tune === 0 ? '감도 고정(에임 측정)' : c.tune === 1 ? '초정밀 다단계 미세 보정' : `미세 보정 ${Math.round(c.tune * 100)}%`;
  const styleMap = { auto: '게임 기본 배치', tactical: '수평 헤드라인', mobile: '입체·대각 기동', micro: '미세·근접 집중', flick: '넓은 플릭 집중' };
  if (el.cfgSummary) el.cfgSummary.innerHTML = `총 8라운드(과녁 <b>${totN}개</b>) · 크기 <b>${Math.round(c.size * 100)}%</b> · 거리 <b>${Math.round(c.dist * 100)}%</b> · ${styleMap[c.style] || '기본'} · <b>${tuneTxt}</b>`;
  if (G.phase === 'menu') {
    const now = performance.now();
    [[-13, 3, 1.5 * c.size], [7, 6, 1.0 * c.size], [21, 2, 1.8 * c.size]].forEach((p, i) => placeTarget(i, p[0], p[1], clamp(p[2], 0.35, 3.5), now, false));
  }
  if (saveIt && !G.sim) { saved.cfg = c; store.save(saved); }
  return c;
}

function setPhase(p, now) { G.phase = p; G.phaseT = now; }

// ── 처음 화면 ──
function buildMenu() {
  el.games.innerHTML = GAMES.map(g => `<button type="button" class="game" data-id="${g.id}" style="--c:${g.color}" aria-pressed="false"><i></i><b>${g.name}</b><small>${g.arenaName}</small></button>`).join('');
  el.games.addEventListener('click', e => { const b = e.target.closest('.game'); if (b) selectGame(b.dataset.id); });
  for (const i of [el.inDpi, el.inSens, el.inFov, el.inYaw]) i.addEventListener('input', onInput);
  el.btnStart.addEventListener('click', () => startRun());
  el.btnTrack.addEventListener('click', () => startTrack());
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
  if (el.btnMenuRecSave) el.btnMenuRecSave.addEventListener('click', () => {
    recSaveWhenReady(el.menuRecMsg, '저장하지 못했습니다.');
  });
  if (el.btnMenuRecClear) el.btnMenuRecClear.addEventListener('click', () => { recStore.clear(); if (el.menuRecMsg) el.menuRecMsg.textContent = ''; });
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
}

function selectGame(id) {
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
  el.previewTag.innerHTML = `미리 보기 · <b>${g.arenaName}</b>`;
  buildArena(g.arena);
  const c = G.sim ? DEFAULT_CFG : readCfg();
  setTargetColor(targetColorOf(g, c));
  if (!G.sim) syncCfgUI(false);
  onInput();
  if (G.phase === 'menu') showPreviewTargets();
}

function readInputs() {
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

function onInput() {
  const v = readInputs();
  el.menuError.hidden = !v.err; el.menuError.textContent = v.err;
  el.btnStart.disabled = el.btnTrack.disabled = !!v.err;
  if (v.err) { el.derived.textContent = ''; return; }
  el.derived.innerHTML = `지금 설정이면 한 바퀴(360°) 도는 데 마우스를 <b>${cm360(v.game, v.sens, v.dpi).toFixed(1)} cm</b> 움직입니다.`;
  setFov(v.game, v.fov);
}

function showPreviewTargets() {
  const now = performance.now();
  [[-13, 3, 1.5], [7, 6, 1.0], [21, 2, 1.8]].forEach((p, i) => placeTarget(i, p[0], p[1], p[2], now, true));
}

function toMenu() {
  if (document.pointerLockElement) document.exitPointerLock();
  clearTimeout(G.resumeTimer);
  S = null; setPhase('menu', performance.now());
  el.menu.hidden = false; el.result.hidden = true; el.pause.hidden = true; el.hud.hidden = true; el.card.hidden = true; el.crosshair.hidden = true; el.hudHint.hidden = true;
  syncMenuRec();
  selectGame(G.gameId);
}

// ── 측정 시작 ──
// opt.cross = { fin, start, ok, note }: 앞선 측정의 결과와 시작 감도, 그 측정이 8라운드에서 판단이 내려졌는지 (교차 확인으로 다시 시작할 때)
function startRun(now = performance.now(), opt = {}) {
  const v = readInputs();
  if (v.err) {   // 결과 화면의 단추로 들어왔는데 시작할 수 없는 값이면, 아무 일도 안 일어나는 대신 처음 화면에서 까닭을 보여 준다
    if (G.phase !== 'menu') { const keep = el.inSens.value; toMenu(); el.inSens.value = keep; onInput(); }
    return;
  }
  const cfg = G.sim ? normCfg(opt.cfg || DEFAULT_CFG) : readCfg();
  if (!G.sim) {
    saved.gameId = v.game.id; saved.dpi = v.dpi; saved.cfg = cfg; saved.games = saved.games || {};
    const old = saved.games[v.game.id] || {};
    saved.games[v.game.id] = { ...old, sens: opt.cross ? old.sens ?? v.sens : v.sens, fov: v.fov, yaw: v.game.yaw };
    store.save(saved);
  }
  S = {
    game: v.game, dpi: v.dpi, fov: v.fov, cfg, startSens: v.sens, sens: v.sens, k: degPerCount(v.game, v.sens),
    round: 0, rounds: roundsFor(v.game.style, cfg), bounds: boundsFor(v.game.style, cfg), hist: [], R: null, yaw: 0, pitch: 2,
    ctl: newCtl(opt.cross ? 1 : 0), cross: opt.cross || null,
    mT: 0, poll: 8, fps: { n: 0, sum: 0 }, jams: 0, small: false, rec: null,
  };
  S.rec = recStart();
  if (S.rec) S.rec.cfg = cfg;
  buildArena(v.game.arena); setTargetColor(targetColorOf(v.game, cfg)); setFov(v.game, v.fov); hideTargets();
  el.menu.hidden = true; el.result.hidden = true; el.pause.hidden = true;
  el.hud.hidden = false; el.crosshair.hidden = false; el.hudHint.hidden = false;
  el.hudPips.innerHTML = S.rounds.map(() => '<li></li>').join('');
  setPhase('ready', now);
  updateHud(); showCard();
  requestLock();
}

function setSens(v) { S.sens = v; S.k = degPerCount(S.game, v); }

// 라운드 시작을 기다리는 동안(안내 카드가 떠 있을 때) 시선이 머물 수 있는 범위: 연습 구역에 여유 WAIT_PAD 도를 더한 곳
const WAIT_PAD = 4;
const waitBox = () => { const b = S.bounds; return { y0: b.y0 - WAIT_PAD, y1: b.y1 + WAIT_PAD, p0: b.p0 - WAIT_PAD, p1: b.p1 + WAIT_PAD }; };
// 기다리는 동안 시선이 그 범위 밖에 있으면 안쪽으로 부드럽게 되돌린다 (시작할 수 있게 되는 0.45초 안에 거의 다 돌아온다)
function settleView(dt) {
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

function spawnTarget(now) {
  if (S.comparison) {
    const R = S.R, target = R.spec.targets[R.trials.length];
    S.yaw = 0; S.pitch = 12;
    R.trial = newTrial(now, 0, 12, target.yaw, target.pitch, target.rad, null, R.spec.timeout);
    placeTarget(0, target.yaw, target.pitch, target.rad, now, true);
    return;
  }
  const R = S.R, sp = R.spec.mix ? R.spec.mix[Math.floor(Math.random() * R.spec.mix.length)] : R.spec, b = S.bounds;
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

/*<TRACK*/
// 표적 하나를 재는 부분. 저장한 측정 기록을 페이지 밖에서 똑같이 다시 돌려 볼 때도 이 부분을 그대로 가져다 쓴다(check/gen-core.mjs).
// 그래서 화면·소리와 섞지 않고, 진행 중인 측정 S에서는 yaw·pitch·mT·poll·k·bounds·jams만 읽고 쓴다.
const JAM_MS = 100;        // 화면 한 장이 이보다 오래 걸리면 그 표적은 감도 판단에서 뺀다
function newTrial(now, cy, cp, ty, tp, rad, move, tmo) {
  return {
    t0: now, yaw0: cy, pitch0: cp, c0: Math.cos(cp * RAD), ty, tp, rad, D0: angDist(cy, cp, ty, tp), move,
    st: 0, vs: 0, peak: 0, vmin: 0, tMove: 0, lx: 0, ly: 0, lt: now, still: true, mt: -1e9, big: false,
    back: 0, turnM: null, turnT: 0, minT: 0, buf: [], primary: null, click: null, shots: 0, tmo,
    how: '', prT: 0, endT: 0, jam: false, fN: 0, fSum: 0,   // how: 첫 움직임이 끝난 것을 어떻게 알았는지 (stop 멈춤 · back 되돌아감 · re 다시 빨라짐 · hit 가는 길에 맞힘)
  };
}
// 조준점과 표적을 이번 움직임의 출발점 기준 평면 좌표(도)로 옮긴다
const planeOf = (tr, yaw, pitch) => [wrap180(yaw - tr.yaw0) * tr.c0, pitch - tr.pitch0];
// 조준점이 표적(움직이는 표적은 그 순간의 자리)을 얼마나 지나쳤는지(+) 못 미쳤는지(-)
function measure(tr, x, y) {
  const [gx, gy] = planeOf(tr, tr.ty, tr.tp), D = Math.hypot(gx, gy) || 1e-6, ux = gx / D, uy = gy / D, along = x * ux + y * uy;
  return { D, err: along - D, p: along / D, ux, uy, lat: Math.abs(y * ux - x * uy) };
}
// 표적을 향한 첫 움직임이 어디에서 끝났는지 찾는다.
// 끝난 것으로 보는 경우: 멈췄다 / 표적 반대쪽으로 되돌아가기 시작했다 / 덜 멈춘 채 다시 빨라졌다(고치는 움직임이 겹침)
// 속도는 화면 한 장마다가 아니라 마우스 값이 온 때를 기준으로 잰다. 마우스가 값을 보내는 간격이 화면 한 장보다 길면
// (폴링레이트가 낮은 마우스 + 주사율이 높은 모니터) 값이 안 온 장이 사이사이 끼는데, 그것을 "멈췄다"로 읽지 않기 위해서다.
function trackTrial(tr, frameNow, dt) {
  if (tr.st === 2 || dt <= 0) return;
  const [x, y] = planeOf(tr, S.yaw, S.pitch);
  const sx = x - tr.lx, sy = y - tr.ly, dist = Math.hypot(sx, sy);
  let h;
  if (dist > 0) {
    const te = S.mT > tr.lt && Math.abs(S.mT - frameNow) < 60 ? S.mT : frameNow;   // 이 값이 온 때
    h = te - tr.lt;
    if (!(h > 0)) return;   // 때가 겹친 값은 다음 값과 합쳐서 본다
    // 이 마우스가 값을 보내는 간격: 넉넉히 움직이는 중에 잇달아 온 두 값 사이의 시간으로 익히되, 낮은 화면 주사율(30~60FPS)이 폴링 간격으로 오인되지 않게 16ms로 상한을 둔다
    const big = dist >= 4 * S.k * inK(), gap = te - tr.mt;
    if (big && tr.big && gap <= 20) S.poll = Math.min(16, gap > S.poll ? gap : S.poll + (gap - S.poll) * 0.1);
    tr.mt = te; tr.big = big; tr.lt = te; tr.still = false;
  } else {
    if (!tr.still && frameNow - tr.lt < Math.min(45, 1.6 * S.poll + 1)) return;   // 다음 값이 올 때가 아직 안 됐다
    h = frameNow - tr.lt;
    if (!(h > 0)) return;
    tr.lt = frameNow; tr.still = true;
  }
  const now = tr.lt, v = dist / (h / 1000);
  tr.lx = x; tr.ly = y;
  const tau = v < tr.vs ? 15 : 22;
  tr.vs += (v - tr.vs) * (1 - Math.exp(-h / tau));
  const von = Math.max(8, 0.5 * tr.D0);
  if (tr.st === 0) {
    if (tr.vs > von) { tr.st = 1; tr.peak = tr.vmin = tr.vs; tr.tMove = now; tr.back = 0; tr.turnM = null; tr.minT = 0; tr.buf = []; }
    else if (tr.vs < 0.3 * von) {   // 쉬는 동안에는 출발점이 조준점을 따라간다 (앞 표적을 쏜 직후 손이 밀린 만큼을 뺀다)
      tr.yaw0 = S.yaw; tr.pitch0 = S.pitch; tr.c0 = Math.cos(S.pitch * RAD); tr.lx = tr.ly = 0;
    }
    return;
  }
  const m = measure(tr, x, y), da = sx * m.ux + sy * m.uy;
  if (da >= 0) { tr.back = 0; tr.turnM = m; tr.turnT = now; } else tr.back -= da;
  tr.buf.push({ t: now, m }); if (tr.buf.length > 24) tr.buf.shift();
  if (tr.vs > tr.peak) { tr.peak = tr.vmin = tr.vs; tr.minT = 0; }
  else if (tr.vs < tr.vmin) { tr.vmin = tr.vs; tr.minT = now; }
  const ready = now - tr.tMove >= 40;
  let end = null, how = '', endT = now;
  // 표적 바로 앞(반지름 1.25배 안)에서 느려져도 같은 방향으로 계속 접근 중이면 멈춤으로 보지 않는다. 실제 정지·되돌림·표적 밖 감속 정지는 그대로 분리한다.
  const near = q => !tr.move && q.p >= TUNE.GLIDE_P && q.p < 1 && q.err >= -1.25 * tr.rad && q.lat <= tr.rad;
  const quietMs = Math.max(TUNE.GLIDE_GAP, Math.min(45, 2.2 * S.poll + 5));
  const approaching = da > 0 && v >= 0.12 * tr.peak && m.p <= 1 + tr.rad / m.D && m.lat <= tr.rad && now - tr.mt < quietMs;
  if (tr.turnM && tr.back > Math.max(0.12, 0.015 * m.D)) { end = tr.turnM; how = 'back'; endT = tr.turnT; }
  else if (ready && tr.minT && tr.vmin < TUNE.RE_DIP * tr.peak && tr.vs > tr.vmin + TUNE.RE_RISE * tr.peak && tr.vs > TUNE.RE_RATIO * tr.vmin) {
    // 매끄럽게 만든 속도는 실제보다 늦게 따라오므로, 가장 느렸던 때보다 조금 앞선 자리를 첫 움직임의 끝으로 본다
    end = tr.buf[0].m; how = 're'; endT = tr.buf[0].t;
    for (const b of tr.buf) { if (b.t <= tr.minT - TUNE.LAG) { end = b.m; endT = b.t; } else break; }
    // 표적 반지름 안까지 이미 들어온 뒤의 미세 흔들림만 무시하고, 표적 밖에서 일어난 2차 교정 재가속은 그대로 첫 움직임 끝으로 분리한다
    if (!tr.move && Math.abs(end.err) <= 0.6 * tr.rad && end.lat <= tr.rad && approaching && m.p >= end.p) { end = null; tr.vmin = tr.vs; tr.minT = 0; }
  }
  else if (ready && tr.vs < 0.25 * tr.peak && (!near(m) || !approaching)) { end = m; how = 'stop'; }
  // 거리의 40%도 못 간 움직임은 보통 앞 표적을 쏜 뒤 손이 밀린 것이라 버린다. 다만 표적이 나온 뒤 반응할 만큼 지나서 출발해
  // 표적 쪽으로 곧게 간 것은 감도가 많이 낮아 덜 간 첫 움직임이다. 버리면 뒤따르는 고치는 움직임이 "정확한 첫 움직임"으로 잘못 재진다.
  if (end) {
    const short = end.p >= TUNE.SHORT_P && tr.tMove - tr.t0 >= TUNE.REACT_MS && end.lat <= TUNE.SHORT_LAT * end.p * end.D;
    if (end.p >= 0.4 || short) { tr.primary = end; tr.st = 2; tr.how = how; tr.prT = now; tr.endT = endT; } else tr.st = 0;
  }
}
// 화면 한 장만큼 표적 하나를 진행한다. flip(tr, now): 움직이는 표적이 방향을 바꿀 때가 됐을 때 부른다. 돌려주는 값: 제한 시간이 지났는가
function stepTrial(tr, now, rawDt, dt, flip) {
  if (dt > 0 && dt < 1000) { tr.fN++; tr.fSum += dt; }
  // 손이 움직이는 도중에 화면이 크게 끊긴 표적은 눈에 보인 것과 손이 어긋났으므로 감도 판단에서 뺀다 (맞히는 것은 그대로 된다).
  // 아직 손이 출발하기 전에 끊긴 것은 첫 움직임에 영향이 없으므로 그대로 쓴다.
  if (rawDt > JAM_MS && tr.st !== 2) {
    const [jx, jy] = planeOf(tr, S.yaw, S.pitch);
    if (tr.st === 1 || Math.hypot(jx - tr.lx, jy - tr.ly) > Math.max(0.5, 0.03 * tr.D0)) { tr.st = 2; tr.primary = null; tr.jam = true; S.jams++; }
  }
  if (tr.move) {
    const m = tr.move;
    tr.ty += m.w * dt / 1000;
    if (tr.ty > S.bounds.y1 + 4) m.w = -Math.abs(m.w); else if (tr.ty < S.bounds.y0 - 4) m.w = Math.abs(m.w);
    else if (now > m.flip) flip(tr, now);
  }
  trackTrial(tr, now, dt);
  return now - tr.t0 > tr.tmo;
}
// 클릭 한 번: 그 순간 조준점이 표적 중심에서 떨어진 거리(도)와 맞았는지
function shotAt(tr) {
  tr.shots++;
  const d = angDist(S.yaw, S.pitch, tr.ty, tr.tp), [x, y] = planeOf(tr, S.yaw, S.pitch), m = measure(tr, x, y);
  if (!tr.click) tr.click = { d, err: m.err, lat: m.lat };   // 첫 클릭 순간 조준점이 표적 중심에서 떨어진 거리(도), 진행 방향(+ 지나침) 및 옆 오차
  const hit = d <= tr.rad;
  if (hit && tr.st !== 2 && m.p >= 0.4) { tr.primary = m; tr.how = 'hit'; }
  return { d, hit, err: m.err, lat: m.lat };
}
// 끝난 표적 하나에서 라운드 판단에 쓰는 것
const trialOut = (tr, now, hit) => ({ hit, time: now - tr.t0, D0: tr.D0, rad: tr.rad, primary: tr.primary, click: tr.click, shots: tr.shots, moving: !!tr.move, fN: tr.fN, fSum: tr.fSum });
/*TRACK>*/

// 움직이는 표적이 방향을 바꿀 때 (기록을 다시 돌릴 때는 여기서 정해진 값을 그대로 읽어 쓴다)
function flipMove(tr, now) {
  const m = tr.move;
  if (Math.random() < 0.6) m.w = -m.w;
  m.flip = now + 500 + Math.random() * 900;
  if (tr.rq) tr.rq.fl.push(m.w, m.flip);
}

function closeTrial(now, hit) {
  const R = S.R, tr = R.trial, out = trialOut(tr, now, hit);
  const [gx, gy] = planeOf(tr, tr.ty, tr.tp);
  out.direction = benchmark.sector(gx, gy);
  out.jam = tr.jam;
  out.react = tr.tMove > tr.t0 ? +(tr.tMove - tr.t0).toFixed(1) : 0;
  out.flick = tr.endT > tr.tMove ? +(tr.endT - tr.tMove).toFixed(1) : 0;
  out.corr = tr.endT > tr.t0 && now >= tr.endT ? +(now - tr.endT).toFixed(1) : 0;
  out.peak = tr.peak ? +tr.peak.toFixed(1) : 0;
  out.how = tr.how || '';
  R.trials.push(out);
  recClose(tr, now, hit);
  R.trial = null;
  if (R.trials.length >= R.spec.n) endRound(now);
  else if (!G.sim && Q.want !== Q.lv) {   // 화질은 표적과 표적 사이에만 바꾸고, 바꾼 직후의 끊김이 지나간 뒤 다음 표적을 낸다
    setQuality(Q.want); hideTargets(); R.spawnAt = now + 300; updateHud();
  } else { spawnTarget(now); updateHud(); }
}

function fire(now = performance.now()) {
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
    sfx.hit(); flashHit();
    closeTrial(now, true);
  } else sfx.miss();
}

function roundAimStats(trials, st) {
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

function endRound(now) {
  if (S.comparison) { endComparisonBlock(now); return; }
  const R = S.R, st = analyzeRound(R.trials), aim = roundAimStats(R.trials, st), last = S.round >= S.rounds.length - 1;
  const tuneMul = S.cfg ? S.cfg.tune : 1;
  // 8라운드는 찾은 감도를 확인만 하며, 8라운드가 끝난 뒤에는 감도를 바꾸거나 되돌리지 않는다 (되돌림은 1~7라운드에서만 일어나고 다음 라운드에서 검증한다)
  let upd;
  if (last || tuneMul === 0) {
    upd = { sens: S.sens, delta: 0, adj: 0, note: confirmNote(st, S.ctl) };
  } else {
    upd = tuneStep(S.sens, st, S.round, S.game, S.dpi, S.ctl);
    if (tuneMul !== 1 && upd.delta && upd.note !== 'habit' && upd.note !== 'restore') {
      const [lo, hi] = sensLimits(S.game, S.dpi);
      const next = clamp(S.sens * Math.exp(upd.delta * tuneMul), lo, hi), d = Math.log(next / S.sens);
      if (S.ctl.seek) S.ctl.cum += d - upd.delta;
      upd = { ...upd, sens: next, delta: d };
    }
  }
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

function comparisonCard() {
  el.card.innerHTML = `<p class="eyebrow">감도 비교 · ${S.round + 1} / 4</p>
    <h3>8방향 표적을 맞혀 주세요</h3>
    <p class="stat">매번 조준점은 가운데에서 시작합니다. 평소 속도로 정확하게 맞히세요. 사용한 감도는 네 구간이 끝나면 공개됩니다.</p>
    <p class="go">마우스 왼쪽 단추를 누르면 시작합니다</p>`;
  el.card.hidden = false;
}

function startComparison(values, labels) {
  const parent = S, page = document.createDocumentFragment();
  page.append(...el.resultSheet.childNodes);
  const halfV = camera.fov / 2, halfH = Math.atan(Math.tan(halfV * RAD) * camera.aspect) / RAD;
  const distance = Math.min(12 * parent.cfg.dist, halfH * 0.65, halfV * 0.65);
  const rounds = benchmark.comparisonPlan(values, distance, parent.cfg.size, Math.round(3000 / parent.cfg.speed));
  S = { ...parent, rec: null, cross: null, hist: [], R: null, round: 0, rounds, yaw: 0, pitch: 12,
    jams: 0, fps: { n: 0, sum: 0 }, comparison: { parent, page, values, labels, blocks: [], badFrames: false } };
  setSens(rounds[0].sens);
  hideTargets();
  el.result.hidden = true; el.pause.hidden = true;
  el.hud.hidden = el.crosshair.hidden = el.hudHint.hidden = false;
  el.hudPips.innerHTML = rounds.map(() => '<li></li>').join('');
  setPhase('ready', performance.now());
  updateHud(); comparisonCard(); requestLock();
}

function endComparisonBlock(now) {
  const c = S.comparison, R = S.R;
  c.blocks.push(benchmark.scoreBlock(R.spec, R.trials));
  if (R.trials.some(t => t.jam) || slowFrames(analyzeRound(R.trials))) c.badFrames = true;
  hideTargets(); S.R = null;
  if (S.round < S.rounds.length - 1) {
    S.round++;
    setSens(S.rounds[S.round].sens); setPhase('between', now);
    sfx.round(); updateHud(); comparisonCard();
    return;
  }
  setPhase('result', now);
  if (document.pointerLockElement) document.exitPointerLock();
  el.hud.hidden = el.crosshair.hidden = el.hudHint.hidden = el.card.hidden = true;
  const winner = c.badFrames ? '화면 지연 · 비교 보류' : benchmark.compareBlocks(c.blocks);
  const title = typeof winner === 'number' ? `두 번 모두 앞선 감도 ${fmtSens(S.game, c.values[winner])}` : winner;
  const rows = c.blocks.map((b, i) => `<tr><td>${i + 1}</td><td>${c.labels[b.slot]} · ${fmtSens(S.game, c.values[b.slot])}</td><td>${b.first} / ${b.n}</td><td>${b.hits} / ${b.n}</td><td>${Math.round(b.ms)} ms</td></tr>`).join('');
  el.resultSheet.innerHTML = `<div class="res-head"><div><p class="eyebrow">${S.game.name} · ${S.dpi} DPI · 같은 과제 감도 비교</p><h2>${title}</h2></div></div>
    <p>첫 두 구간과 마지막 두 구간은 감도 순서를 바꿔 비교했습니다. 각 쌍에서 두 감도는 같은 표적을 서로 다른 순서로 만났습니다.</p>
    <div class="tbl"><table><thead><tr><th>구간</th><th>감도</th><th>첫 클릭 명중</th><th>최종 명중</th><th>평균 소요 시간</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="fine">시간에는 놓친 표적의 제한 시간도 포함합니다. 두 번 모두 첫 클릭을 더 많이 맞히거나 평균 시간이 5% 이상 짧고, 다른 지표도 같거나 좋아야 우세로 표시합니다. 한 구간에서 절반 미만을 맞히면 판단을 보류합니다. 이 비교는 이번 정지 표적 과제에만 적용됩니다.</p>
    <div class="actions"><button id="btnComparisonBack" class="primary" type="button">8라운드 결과로 돌아가기</button></div>`;
  $('btnComparisonBack').addEventListener('click', () => {
    S = c.parent;
    el.resultSheet.replaceChildren(c.page);
    $('btnCompare')?.focus();
  });
  el.result.hidden = false; el.result.scrollTop = 0;
}

// ═════════════ 트래킹 연습 ═════════════
// 감도 측정(8라운드)과는 따로 도는 연습입니다. 같은 화면·마우스 고정·일시정지를 쓰되 감도를 바꾸지 않고,
// 좌우로 계속 움직이는 표적을 조준점으로 얼마나 오래, 얼마나 가깝게 따라가는지만 잽니다.
const { TRK_DRILLS, trkRad, trkPos, trkNew, trkAdvance, trkSummary, trkOverall, trkAdvice } = createTrackingModel({ clamp, wrap180, angDist, RAD });
function trkHud(c, i) {
  const left = Math.max(0, Math.ceil((c.dur - c.t) / 1000));
  el.hudRound.textContent = `트래킹 ${i + 1} / ${TRK_DRILLS.length} · ${TRK_DRILLS[i].name}`;
  el.hudCount.textContent = `${left}초`;
  el.hudAcc.textContent = c.tot ? `표적 위 ${Math.round(c.on / c.tot * 100)}%` : '';
}
function startTrack(opt = {}) {
  let base;
  if (opt.keep && S) base = { game: S.game, dpi: S.dpi, fov: S.fov, cfg: S.cfg, sens: opt.sens ?? S.sens };
  else {
    const v = readInputs();
    if (v.err) { if (G.phase !== 'menu') { const keep = el.inSens.value; toMenu(); el.inSens.value = keep; onInput(); } return; }
    base = { game: v.game, dpi: v.dpi, fov: v.fov, cfg: G.sim ? normCfg(DEFAULT_CFG) : readCfg(), sens: v.sens };
  }
  const now = performance.now();
  S = {
    game: base.game, dpi: base.dpi, fov: base.fov, cfg: base.cfg, startSens: base.sens, sens: base.sens, k: degPerCount(base.game, base.sens),
    round: 0, rounds: TRK_DRILLS.map(d => ({ name: d.name, desc: d.desc, n: 1 })), bounds: boundsFor(base.game.style, base.cfg), hist: [], R: null, yaw: 0, pitch: 3,
    ctl: newCtl(0), cross: null, mT: 0, poll: 8, fps: { n: 0, sum: 0 }, jams: 0, small: false, rec: null,
    trk: { i: 0, res: [], cur: null, rad: trkRad(base.cfg) },
  };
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
function trkFire(now) {
  if (G.phase === 'ready' || G.phase === 'between') { if (now - G.phaseT > 450) trkBegin(now); }
}
function trkStep(now, dt) {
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
  if (!G.sim && complete) { saved.track[g.id] = hist.concat({ at: Date.now(), ...settings, on: o.on, off: o.off, lag: o.lag, gain: o.gain }).slice(-12); store.save(saved); }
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
      <button type="button" class="ghost" id="btnTrkBack">처음으로</button>
    </div>`;
  $('btnTrkAgain').addEventListener('click', () => startTrack({ keep: true }));
  $('btnTrkBack').addEventListener('click', () => toMenu());
  el.result.hidden = false; el.result.scrollTop = 0;
}

// ── 한 프레임 ──
function tick(now) {
  now = q2(now);
  const rawDt = now - G.last, dt = clamp(rawDt, 0, 100); G.last = now;
  if (S && (G.phase === 'ready' || G.phase === 'between')) settleView(dt);
  let yaw, pitch;
  if (G.phase === 'menu' || G.phase === 'result') { yaw = Math.sin(now / 7000) * 14; pitch = 3 + Math.sin(now / 9000) * 1.5; }
  else { yaw = S.yaw; pitch = S.pitch; }
  if (G.phase === 'playing') {
    if (rawDt > 0 && rawDt < 1000) { S.fps.n++; S.fps.sum += rawDt; }
    if (S.trk) { trkStep(now, dt); }
    else {
      const tr = S.R.trial;
      if (S.rec) recQ(0, now);
      if (!tr) { if (now >= S.R.spawnAt) { spawnTarget(now); updateHud(); } }   // 일시정지나 화질 변경 뒤에는 잠깐 기다렸다가 표적을 낸다
      else {
        const over = stepTrial(tr, now, rawDt, dt, flipMove);
        if (tr.move) placeTarget(0, tr.ty, tr.tp, tr.rad, now, false);
        if (over) { sfx.timeout(); closeTrial(now, false); }
      }
    }
  }
  if (!G.sim) { camera.rotation.set(pitch * RAD, -yaw * RAD, 0); updateFx(now, dt); }
}
function frame(ts) {
  requestAnimationFrame(frame);
  if (G.sim) return;
  const raw = ts - Q.lastTs; Q.lastTs = ts;
  if (Q.probe && probeHz(raw)) return;
  tick(ts);
  if (Q.want !== Q.lv && G.phase !== 'playing') setQuality(Q.want);
  if (Q.lost) return;
  if (G.phase === 'result' && ts - Q.lastDraw < 30) return;   // 결과 화면 뒤의 배경은 천천히 그린다
  Q.lastDraw = ts;
  renderer.render(scene, camera);
  watchFps(ts, raw);
}

// 모니터 주사율 재기: 페이지를 연 직후 화면 24장 동안(0.1~0.4초) 그리기를 쉬면서 브라우저가 화면을 부르는 간격을 잰다
const HZ_LIST = [50, 60, 72, 75, 90, 100, 120, 144, 165, 180, 200, 240, 280, 300, 360, 480, 540];
function probeHz(raw) {
  const p = Q.probe;
  if (p.skip > 0) { p.skip--; return false; }
  if (raw > 0 && raw < 200) p.v.push(raw);
  if (p.v.length < 24 && !S && ++p.tries < 90) return true;
  if (p.v.length >= 8) {
    const v = p.v.slice().sort((a, b) => a - b), hz = 1000 / v[v.length >> 1];
    Q.hz = HZ_LIST.find(c => Math.abs(hz / c - 1) < 0.04) || clamp(Math.round(hz), 20, 600);
  }
  Q.probe = null; Q.hold = performance.now() + 600; updateEnv();
  return false;
}

// 측정하는 동안 화면이 모니터 주사율(120Hz를 넘으면 120 기준)의 85%보다 느린 상태가 2초 이어지면 화질을 한 단계 낮춘다
function watchFps(ts, raw) {
  if (G.phase !== 'playing') { Q.acc = Q.n = 0; return; }
  const last = Q.lv >= QL.length - 1;   // 이미 가장 낮은 단계: 더 낮추지는 않고, 낮춘 보람이 있었는지만 본다
  if (Q.mode !== 'auto' || Q.frozen || Q.want !== Q.lv || (last && !Q.base)) return;
  if (ts < Q.hold || raw > 250) { Q.acc = Q.n = 0; return; }
  Q.acc += raw; Q.n++;
  if (Q.acc < 1000) return;
  const fps = Q.n * 1000 / Q.acc; Q.acc = Q.n = 0;
  if (fps >= Math.min(Q.hz, 120) * 0.85) { Q.strikes = 0; Q.base = null; return; }
  if (++Q.strikes < 2) return;
  Q.strikes = 0;
  // 두 단계를 낮춰도 그대로면 화질 탓이 아니다(브라우저 절전, 다른 프로그램 등). 원래 단계로 돌리고 더 낮추지 않는다
  if (Q.base && Q.lv - Q.base.lv >= 2 && fps < Q.base.fps * 1.08) { Q.want = Q.base.lv; Q.frozen = true; return; }
  if (last) { Q.base = null; return; }
  if (!Q.base) Q.base = { lv: Q.lv, fps };
  Q.want = Q.lv + 1;
}

// ── 마우스 ──
function addMouse(dx, dy, tEv) {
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
const evTime = e => { const t = e.timeStamp, n = performance.now(); return t > 0 && Math.abs(t - n) < 250 ? t : n; };

// ── 전체 화면 ──
const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement || null;
function fsOk() {
  const d = document.documentElement;
  return !!(d.requestFullscreen || d.webkitRequestFullscreen) && document.fullscreenEnabled !== false && document.webkitFullscreenEnabled !== false;
}
function enterFull() {
  if (fsEl() || !fsOk()) return;
  const d = document.documentElement;
  G.fsT = performance.now();
  try {
    const p = d.requestFullscreen ? d.requestFullscreen({ navigationUI: 'hide' }) : d.webkitRequestFullscreen();
    if (p && p.catch) p.catch(() => {});
  } catch (e) { /* 전체 화면이 안 돼도 진행에는 지장 없음 */ }
}
function exitFull() {
  if (!fsEl()) return;
  try { const p = document.exitFullscreen ? document.exitFullscreen() : document.webkitExitFullscreen(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* 그대로 둔다 */ }
}
function syncFullBtn() { el.btnFull.hidden = !fsOk(); el.btnFull.textContent = fsEl() ? '전체 화면 끄기' : '전체 화면 켜기'; }
const running = () => !!S && (G.phase === 'ready' || G.phase === 'playing' || G.phase === 'between');
function onFullChange() {
  const on = !!fsEl(), now = performance.now();
  if (on) G.fsT = now;
  syncFullBtn(); resize();
  // 전체 화면으로 바뀌는 사이에 마우스 고정이 거절되거나 풀리는 브라우저가 있다. 방금 사용자가 청한 것이면 한 번만 다시 청한다
  if (on && S && !CAL.on && now - G.wantT < 3000) setTimeout(() => {
    if (S && !G.locked && !G.relock && fsEl() && (running() || G.phase === 'paused')) { G.relock = 1; requestLock(false, true); }
  }, 250);
}

// ── 마우스 고정 ──
// quiet: 사용자가 누른 것이 아니라 페이지가 스스로 다시 청하는 것 (안 되면 조용히 일시정지로 둔다)
async function requestLock(full = true, quiet = false) {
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
function lockFailed(noApi) {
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

// ── 일시정지 ──
// 마우스 고정이 풀렸을 때, 다른 창으로 갔을 때, 그래픽 장치가 끊겼을 때 부른다
function pauseRun(msg) {
  if (G.sim || !running()) return;
  G.prev = G.phase; setPhase('paused', performance.now());
  el.pauseMsg.textContent = msg || (S.trk ? '계속하면 멈춘 구간부터 다시 따라갑니다.' : '계속하면 새 표적부터 다시 나옵니다.');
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
function envParts() {
  const dpr = window.devicePixelRatio || 1, a = [`화면 ${Math.round(window.innerWidth * dpr)}×${Math.round(window.innerHeight * dpr)}`];
  if (Math.abs(dpr - 1) > 0.01) a.push(`배율 ${Math.round(dpr * 100)}%`);
  a.push(Q.probe ? '주사율 재는 중' : `주사율 약 ${Q.hz}Hz`);
  a.push(`화질 ${QL[Q.lv].name}${Q.mode === 'auto' ? '(자동)' : ''}`);
  if (Q.soft) a.push('그래픽 가속 꺼짐');
  if (G.rawInput != null) a.push(G.rawInput ? '마우스 원래 값 사용' : '마우스 값이 윈도우 설정을 거침' + (G.inScale !== 1 ? ` (보정 ×${G.inScale.toFixed(2)})` : ''));
  return a;
}
function updateEnv() { if (el.envInfo) el.envInfo.textContent = '이 PC · ' + envParts().join(' · '); }

// ── DPI 확인: 자를 대고 10 cm 움직여, 마우스가 실제로 보내는 값을 잰다 ──
const CAL = { on: false, st: 'idle', x: 0, y: 0, val: 0, fix: 0 };
const CAL_TEXT = '마우스 옆에 자를 두세요. [재기 시작]을 누른 다음, 왼쪽 단추를 누른 채로 마우스를 오른쪽으로 정확히 10 cm 옮기고 단추를 떼면 됩니다.';
function calibIdle(msg) { CAL.st = 'idle'; el.calibMsg.textContent = msg; el.btnCalibGo.hidden = false; }
function openCalib() { CAL.on = true; CAL.fix = 0; el.calibOut.hidden = true; el.btnCalibUse.hidden = true; el.btnCalibGo.textContent = '재기 시작'; calibIdle(CAL_TEXT); syncCalibFix(); el.calib.hidden = false; }
// 원래 값을 못 받는 브라우저에서 잰 값이 입력한 DPI와 다르면 그 차이만큼 보정하는 단추를, 보정이 걸려 있으면 지우는 단추를 보여 준다
function syncCalibFix() {
  const b = el.btnCalibFix;
  if (CAL.fix) { b.hidden = false; b.textContent = `DPI는 맞음 · 이 브라우저 차이 보정하기 (×${CAL.fix.toFixed(2)})`; }
  else if (G.inScale !== 1) { b.hidden = false; b.textContent = `입력 보정 지우기 (지금 ×${G.inScale.toFixed(2)})`; }
  else b.hidden = true;
}
function calibFix() {
  G.inScale = CAL.fix || 1; CAL.fix = 0;
  saved.inScale = G.inScale; store.save(saved);
  el.calibMsg.textContent = G.inScale === 1 ? '입력 보정을 지웠습니다.' : `이 브라우저로 들어오는 마우스 값에 ${G.inScale.toFixed(2)}를 곱해서 측정합니다. 다시 재면 입력한 DPI와 맞게 나옵니다.`;
  el.btnCalibUse.hidden = true; el.calibOut.hidden = true;
  syncCalibFix(); updateEnv();
}
function closeCalib() { CAL.on = false; CAL.st = 'idle'; el.calib.hidden = true; if (document.pointerLockElement) document.exitPointerLock(); }
function calibDown() { if (CAL.st === 'armed') { CAL.st = 'drag'; CAL.x = CAL.y = 0; el.calibMsg.textContent = '재는 중입니다. 10 cm 자리에서 단추를 떼세요.'; } }
function calibUp() { if (CAL.st === 'drag') calibDone(Math.hypot(CAL.x, CAL.y)); }
function calibDone(counts) {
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
  el.calibOut.innerHTML = `잰 값 <b>약 ${CAL.val} DPI</b>${cur > 0 ? ` · 입력한 ${cur} DPI와 ${fmtPct(diff, 0)} 차이` : ''}<br><small>DPI 칸은 한 바퀴 거리(cm)를 계산하고, 그 거리가 ${TUNE.CM_MIN}~${TUNE.CM_MAX} cm 안인지 보는 데 쓰입니다. 그 안에서는 DPI를 잘못 넣어도 추천 감도 숫자가 달라지지 않지만, 한계에 걸리면 시작이 막히거나 감도가 그 한계에서 멈춥니다.</small>`;
  el.calibOut.hidden = false; el.btnCalibGo.hidden = false; el.btnCalibUse.hidden = !far;
  syncCalibFix();
}
function updateHint() {
  el.hudHint.textContent = G.rawInput !== false ? 'Esc 일시정지'
    : CHROMIUM ? 'Esc 일시정지 · 윈도우 마우스 설정의 "포인터 정확도 향상"을 끄면 더 정확합니다'
    : 'Esc 일시정지 · 이 브라우저는 마우스 값이 윈도우 설정을 거쳐 들어옵니다. 크롬이나 엣지에서 하면 더 정확합니다';
}

function onLockChange() {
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

// ── 화면 글자 ──
function updateHud() {
  const g = S.game, sp = S.rounds[S.round];
  el.hudSens.textContent = fmtExact(g, S.sens) + (g.unit || '');
  el.hudCm.textContent = `${cm360(g, S.sens, S.dpi).toFixed(1)} cm / 360°`;
  if (S.comparison) { el.hudSens.textContent = '비공개'; el.hudCm.textContent = ''; }
  el.hudRound.textContent = `라운드 ${S.round + 1} / ${S.rounds.length} · ${sp.name}`;
  [...el.hudPips.children].forEach((li, i) => { li.className = i < S.round ? 'done' : i === S.round ? 'now' : ''; });
  if (S.trk) {
    trkHud(S.trk.cur || { dur: TRK_DRILLS[S.trk.i].dur, t: 0, tot: 0 }, S.trk.i);
    return;
  }
  const R = S.R;
  el.hudCount.textContent = R ? `${R.trials.length} / ${sp.n}` : `0 / ${sp.n}`;
  el.hudAcc.textContent = R && R.trials.length ? `명중 ${R.hits}` : '';
}
let hitTimer = 0;
function flashHit() {
  if (G.sim) return;
  el.crosshair.classList.remove('hit'); void el.crosshair.offsetWidth; el.crosshair.classList.add('hit');
  clearTimeout(hitTimer); hitTimer = setTimeout(() => el.crosshair.classList.remove('hit'), 200);
}

const NOTE_WORD = { ok: '정상 범위', accurate: '첫 클릭 안정', edge: '못 미침 · 감도 유지', wait: '조금 벗어남 · 불확실', loose: '들쭉날쭉 · 불확실', warm: '워밍업 · 감도 유지', habit: '손버릇으로 봄', over: '감도 높음', under: '감도 낮음', few: '자료 부족', miss: '명중 부족', fps: '화면 느림 · 보류',
  direction: '방향별 쏠림 · 보류', probe: '감도 올려 시험', probeWait: '같은 감도로 관찰', probeKept: '개선이 이어짐', restore: '시험 전 감도로 복귀' };
const noteWord = h => h.fine ? (h.delta > 0 ? '미세 영점 상향' : '미세 영점 하향') : NOTE_WORD[h.note];
const BAND_TEXT = `${Math.round(-TUNE.LO * 100)}% 못 미침 ~ ${Math.round(TUNE.HI * 100)}% 지나침`;
const biasWord = b => Math.abs(b) < 0.005 ? '정확' : `${b > 0 ? '지나침' : '못 미침'} ${(Math.abs(b) * 100).toFixed(Math.abs(b) < 0.0995 ? 1 : 0)}%`;
function biasText(h) {
  if (h.note === 'direction') return '같은 감도에서 어떤 방향은 반복해서 지나치고 다른 방향은 못 미쳤습니다. 이번 라운드에서는 감도를 유지합니다.';
  if (h.note === 'miss') return '맞힌 표적이 절반 미만이라 이 라운드에서는 감도 조정을 보류합니다.';
  if (h.movingOnly && Math.abs(h.delta) >= 0.0005) return `움직이는 표적의 초탄 추적 탄착 편향과 앞선 라운드 누적 영점을 결합해 감도를 ${(Math.abs(Math.expm1(h.delta)) * 100).toFixed(2)}% 미세 ${h.delta > 0 ? '높입니다' : '낮춥니다'}.`;
  if (h.note === 'few') return h.movingOnly ? '움직이는 표적은 초기 탐색 구간에서는 감도 판단에 쓰지 않고 그대로 둡니다.' : '첫 움직임을 잴 수 있는 표적이 모자라 감도를 그대로 둡니다.';
  const m = (Math.abs(h.bias) < 0.005 ? (h.split || h.note === 'loose' ? '첫 움직임이 끝난 곳을 평균 내면 표적과 거의 같습니다.' : '첫 움직임이 표적에 거의 정확히 멈췄습니다.')
    : `첫 움직임이 표적까지 거리의 평균 ${(Math.abs(h.bias) * 100).toFixed(1)}%만큼 ${h.bias > 0 ? '지나쳐서' : '못 미쳐서'} 끝났습니다.`)
    + (h.split ? ' 다만 표적마다 끝난 곳이 두 갈래로 크게 갈려 있어, 어느 쪽도 빼지 않고 평균을 냈습니다.' : '');
  const act = h.note === 'ok' ? '정상 범위라 감도를 그대로 둡니다.'
    : h.note === 'fps' ? `이 라운드는 평균 ${h.fps} FPS여서 첫 움직임을 구분하기 어렵습니다. 감도를 그대로 둡니다.`
    : h.note === 'probe' ? '첫 클릭은 잘 맞지만 첫 움직임이 짧은 라운드가 반복됐습니다. 감도를 한 번 올려 보고 같은 값으로 계속 확인합니다.'
    : h.note === 'probeWait' ? '시험 감도를 유지한 채 첫 움직임의 오차가 계속 줄어드는지 봅니다.'
    : h.note === 'probeKept' ? '7라운드를 포함한 두 라운드 이상에서 오차가 줄었습니다. 이 감도로 마지막 라운드를 진행합니다.'
    : h.note === 'restore' ? '지속적인 개선을 확인하기 어려워 시험 전 감도로 돌아갑니다. 마지막 라운드는 그 값으로 진행합니다.'
    : h.note === 'edge' ? '못 미침만으로는 낮은 감도와 평소 조준 습관을 구분하기 어려워 그대로 둡니다.'
    : h.note === 'wait' ? '정상 범위를 조금 벗어났지만 한 라운드로는 확실하지 않아 그대로 둡니다.'
    : h.note === 'loose' ? (h.split ? '못 미친 표적과 지나친 표적이 두 갈래로 크게 갈려 이 라운드만으로는 정상 범위 안인지 밖인지 가릴 수 없습니다. 감도를 그대로 둡니다.' : `표적마다 차이가 커서(오차 ±${(h.se * 100).toFixed(1)}%) 이 라운드만으로는 정상 범위 안인지 밖인지 가릴 수 없습니다. 감도를 그대로 둡니다.`)
    : h.note === 'warm' ? `정상 범위를 벗어났지만 워밍업은 손이 덜 풀려 있을 수 있어, 크게(${Math.round(TUNE.WARM_MIN * 100)}% 넘게) 벗어났을 때만 감도를 고칩니다. 이번에는 그대로 두고 다음 라운드부터 봅니다.`
    : h.note === 'habit' ? (Math.abs(h.delta) > 0.0005 ? '감도를 바꿔도 이 쏠림이 따라오지 않았습니다. 손버릇으로 보고 감도를 바꾸기 전으로 되돌립니다.' : '손버릇으로 본 쏠림이라 감도를 그대로 둡니다.')
    : Math.abs(h.delta) < 0.0005 ? '감도가 넣을 수 있는 한계라 그대로 둡니다.'
    : h.fine ? `정상 범위에 들어왔으며 누적 탄착·첫 움직임 영점에 맞춰 감도를 ${(Math.abs(Math.expm1(h.delta)) * 100).toFixed(2)}% 미세 ${h.delta < 0 ? '낮춥니다' : '높입니다'}.`
    : h.delta < 0 ? `감도를 ${(Math.abs(Math.expm1(h.delta)) * 100).toFixed(2)}% 낮춥니다.` : `감도를 ${(Math.abs(Math.expm1(h.delta)) * 100).toFixed(2)}% 높입니다.`;
  return m + ' ' + act;
}
// 첫 클릭 순간 조준점이 표적에서 얼마나 떨어져 있었는지
function clickText(h) {
  if (!h.n) return '';
  if (!h.clicks) return `첫 클릭 명중 0 / ${h.n}(클릭 없음 ${h.n})`;
  const miss = h.clicks - h.firstHits, side = Math.max(0, miss - h.clickOver - h.clickUnder);
  return `첫 클릭 명중 ${h.firstHits} / ${h.n}${h.clicks < h.n ? `(클릭 없음 ${h.n - h.clicks})` : ''} · 클릭 순간 조준점은 표적 중심에서 평균 반지름의 ${Math.round(h.clickOff * 100)}%` + (miss ? ` · 빗나간 ${miss}번 중 지나침 ${h.clickOver}, 못 미침 ${h.clickUnder}${side ? `, 옆 ${side}` : ''}` : '');
}
function showCard() {
  const g = S.game, sp = S.rounds[S.round], last = S.hist[S.hist.length - 1];
  let html = '';
  if (last) {
    const pos = 50 + clamp(last.bias / 0.25, -1, 1) * 50, chg = (last.next / last.sens - 1) * 100;
    const z0 = 50 + TUNE.LO / 0.25 * 50, zw = (TUNE.HI - TUNE.LO) / 0.25 * 50, ct = clickText(last);
    html += `<p class="eyebrow">라운드 ${last.round + 1} 끝 · ${last.name}</p>
      <p class="stat">명중 ${last.hits} / ${last.n}${last.hits ? ` · 평균 ${(last.avgTime / 1000).toFixed(2)}초` : ''}</p>
      ${ct ? `<p class="stat">${ct}</p>` : ''}
      <div class="meter"><div class="track"><span class="zone" style="left:${z0.toFixed(1)}%;width:${zw.toFixed(1)}%"></span>${last.note === 'few' ? '' : `<span class="dot" style="left:${pos.toFixed(1)}%"></span>`}</div><div class="ends"><span>못 미침</span><span>정확</span><span>지나침</span></div><p class="legend">색칠한 구간이 정상 범위입니다 (${BAND_TEXT})</p></div>
      <p>${biasText(last)}</p>
      <p class="change"><s>${fmtExact(g, last.sens)}</s> → ${fmtExact(g, last.next)}${g.unit || ''} <small>(${Math.abs(chg) < 0.02 ? '그대로' : fmtPct(chg, 2)})</small></p>
      <div class="next"><p class="eyebrow">다음 · 라운드 ${S.round + 1} / ${S.rounds.length}</p><h3>${sp.name}</h3><p class="stat">${sp.desc}</p></div>`;
  } else {
    html += `<p class="eyebrow">${g.name} · ${g.arenaName}</p><h3>라운드 1 / ${S.rounds.length} · ${sp.name}</h3>
      <p class="stat">${sp.desc}</p><p class="stat">표적 ${sp.n}개가 하나씩 나옵니다. 시작 감도 ${fmtSens(g, S.sens)}</p>`;
  }
  html += '<p class="go">마우스 왼쪽 단추를 누르면 시작합니다</p>';
  el.card.innerHTML = html; el.card.hidden = false;
}

// ── 결과 화면 ──
// 숫자 뒤에 붙는 조사를 마지막 숫자를 읽는 소리에 맞춰 고른다 (6 → 6으로, 2 → 2로)
function josa(v, kind) {
  const c = String(v).replace(/%$/, '').slice(-1), pct = /%$/.test(String(v)), bat = !pct && '013678'.includes(c), ro = !pct && '036'.includes(c);
  return v + (kind === 'ro' ? (ro ? '으로' : '로') : kind === 'eul' ? (bat ? '을' : '를') : kind === 'wa' ? (bat ? '과' : '와') : kind === 'ga' ? (bat ? '이' : '가') : (bat ? '이고' : '고'));
}
const jo = (v, kind) => josa(v, kind).slice(String(v).length);   // 조사만
function recommendation(game, dpi, fin, note, X, runStart) {
  const okB = judged(note), okA = !X || X.ok !== false, passA = !!X && okA && passed(X.note), passB = passed(note);
  const bStart = X ? (X.cs ?? runStart ?? fin) : (runStart ?? fin);
  const c0 = X ? Math.log(bStart / X.fin) : 0, c1 = X ? Math.log(fin / X.fin) : 0;
  const returning = Math.abs(c0) >= TUNE.CROSS_MIN && c0 * c1 >= 0 && Math.abs(c1) <= 0.5 * Math.abs(c0) && Math.abs(c1) <= 0.075;
  const unchanged = (a, b) => Math.abs(Math.log(b / a)) < 0.01;
  const met = passA && passB && closeSens(fin, X.fin);
  // 두 번 모두 통과했더라도 두 종료값이 5% 넘게 벌어지면, 첫 값 유지 규칙보다 후보 범위를 우선한다.
  const apart = passA && passB && !met;
  const anchor = passA && unchanged(X.start, X.fin) && (!passB || met);
  let pick = 'single';
  if (X) {
    if (apart) pick = 'range';
    else if (anchor || (passA && !passB) || !okB) pick = 'first';
    else if (!okA || (passB && !passA)) pick = 'second';
    else if (met) pick = 'middle';
    else pick = 'second';
  }
  const mid = X ? Math.sqrt(fin * X.fin) : fin;
  const range = apart ? [Math.min(X.fin, fin), Math.max(X.fin, fin)] : null;
  const setRange = range ? [roundToStep(game, range[0]), roundToStep(game, range[1])] : null;
  const confirmed = X ? (pick === 'first' ? passA : pick === 'second' ? passB : pick === 'middle' ? passA && passB : false) : passB;
  const candidate = pick === 'first' ? X.fin : pick === 'middle' || apart ? mid : fin;
  const rec = confirmed ? candidate : null, set = confirmed ? roundToStep(game, rec) : null;
  const [sLo, sHi] = sensLimits(game, dpi);
  // 게임에 입력할 숫자만 반올림한다. 다음 측정은 화면에 표시한 자릿수와 관계없이 정밀값에서 시작한다.
  return { rec, set, again: clamp(candidate, sLo, sHi), range, setRange, mid, apart, met, confirmed, sLo, sHi, okA, okB, passA, passB, anchor, returning, pick };
}
const preciseText = (game, v) => Number(v.toPrecision(7)) + (game.unit || '');
function showResult() {
  const g = S.game, dpi = S.dpi, fin = S.sens, H = S.hist, X = S.cross, conf = H[H.length - 1], runStart = S.startSens;
  const { rec, set, again, range, setRange, apart, met: crossMet, confirmed, sLo, sHi, okA, okB, passA, passB, anchor, pick } = recommendation(g, dpi, fin, conf.note, X, runStart), start = X ? X.start : runStart;
  const refRec = rec ?? again, refSet = set ?? refRec;
  const chg = (refSet / start - 1) * 100, cm = cm360(g, refSet, dpi), rerunExact = Math.abs(again / refSet - 1) > 1e-7;
  const stepOff = Math.abs(refSet / refRec - 1), stepped = !apart && stepOff > 0.004;
  const noData = !X && H.every(h => !h.aimed && !h.movUsable && !h.clicks);
  const sure = confirmed;
  const moving = H.slice(-3, -1).some(h => Math.abs(h.delta) >= TUNE.STABLE);
  const verdict = conf.note === 'direction' ? '방향별 쏠림 · 보류' : conf.note === 'ok' ? '통과' : conf.note === 'accurate' ? '첫 클릭 안정 · 통과' : conf.note === 'habit' ? '손버릇으로 봄' : conf.note === 'few' ? '자료 부족' : conf.note === 'miss' || conf.note === 'loose' || conf.note === 'edge' || conf.note === 'fps' ? '판단 보류' : '더 맞춰야 함';
  const fpsAvg = S.fps.n > 30 ? S.fps.n * 1000 / S.fps.sum : (conf.fps || 0);
  const endText = apart ? rangeEndFormatter(g, range[0], range[1]) : v => fmtExact(g, v);
  const rangeText = apart ? range.map(endText).join(' ~ ') : '';
  const heroText = apart ? rangeText + (g.unit || '') : sure ? fmtSens(g, refSet) : fmtExact(g, refRec) + (g.unit || '');
  const changeLine = noData ? `첫 움직임을 잴 수 있는 표적이 하나도 없어, 시작 감도 <b>${fmtSens(g, start)}</b>${jo(fmtSens(g, start), 'eul')} 그대로 적었습니다. 추천 값이 아닙니다.`
    : X && !okA && !okB ? '두 측정 모두 8라운드에서 판단을 내리지 못했습니다. 처음 측정이 끝난 값을 그대로 적은 것이고, 확인된 값이 아닙니다.'
    : apart ? `8라운드를 각각 통과한 두 감도는 <b>${rangeText}</b>입니다. 가운데 값은 아래 단추로 직접 확인할 수 있습니다.`
    : Math.abs(chg) < 0.08 ? (sure ? `시작 감도 <b>${fmtSens(g, start)}</b>${jo(fmtSens(g, start), 'eul')} 그대로 써도 됩니다.` : `시작 감도 <b>${fmtSens(g, start)}</b>${jo(fmtSens(g, start), 'wa')} 같은 값입니다. 아래 확인 결과를 함께 보세요.`)
    : `시작 감도 <b>${fmtSens(g, start)}</b>보다 <b>${Math.abs(chg).toFixed(2)}% ${chg > 0 ? '높은' : '낮은'}</b> 정밀 보정 값입니다.` + (sure && g.uiDec != null && g.uiDec < g.dec ? ` <small style="display:block;margin-top:3px;color:var(--muted)">콘솔·설정 파일·직접 입력 시 <b>${fmtSens(g, refSet)}</b>, 게임 내 기본 슬라이더(${g.uiStep}${g.unit || ''} 단위) 반올림 시 <b>${refRec.toFixed(g.uiDec)}${g.unit || ''}</b></small>` : '');
  const confHead = X ? '교차 측정의 8라운드 확인' : '8라운드 확인';
  const confLine = conf.note === 'few' ? '8라운드에서 첫 움직임을 잴 수 있는 표적이 모자라 확인하지 못했습니다. [이 감도로 한 번 더]를 해 주세요.'
    : conf.note === 'direction' ? '8라운드에서 방향에 따라 지나침과 못 미침이 반복됐습니다. 전체 감도 추천을 보류합니다. 아래 방향별 기록에서 최종 확인 라운드를 선택해 보세요.'
    : conf.note === 'miss' ? `${confHead} · 첫 움직임 평균 <b>${biasWord(conf.bias)}</b>. 거리는 이렇게 재졌지만 표적 ${conf.n}개 가운데 <b>${conf.hits}개</b>만 맞혔습니다. 표적을 절반도 맞히지 못했으므로 통과로 보지 않고 판단을 보류합니다. [이 감도로 한 번 더]를 해 주세요.`
    : conf.note === 'fps' ? `${confHead} · 측정하는 동안 화면이 1초에 평균 <b>${Math.round(conf.fps || fpsAvg || 30)}장</b>으로 느리게 그려져 첫 움직임과 미세 보정을 정확히 구분하기 어렵습니다. 추천을 보류하니 다른 프로그램을 닫거나 화질을 [낮음]으로 바꾸고 다시 해 주세요.`
    : conf.note === 'loose' ? `${confHead} · 첫 움직임 평균 <b>${biasWord(conf.bias)}</b>. ${conf.split ? '못 미친 표적과 지나친 표적이 두 갈래로 크게 갈려' : `표적마다 차이가 커서(측정 오차 ±${(conf.se * 100).toFixed(1)}%)`} 정상 범위(${BAND_TEXT}) 안인지 밖인지 가릴 수 없어 판단을 보류합니다. [이 감도로 한 번 더]를 해 주세요.`
    : conf.note === 'edge' ? `${confHead} · 첫 움직임 평균 <b>${biasWord(conf.bias)}</b>. 이 정도의 못 미침은 낮은 감도와 조준 습관을 구분하기 어려워 감도를 더 올리지 않았습니다. 확인은 보류합니다.`
    : conf.note === 'ok' ? `${confHead} · 첫 움직임 평균 <b>${biasWord(conf.bias)}</b>. ` + (inBand(conf.bias) ? `정상 범위(${BAND_TEXT}) 안입니다.`
      : `정상 범위(${BAND_TEXT})를 조금 벗어났지만 이 라운드의 측정 오차(±${(conf.se * 100).toFixed(1)}%) 안이라 통과로 봅니다.`)
    : conf.note === 'accurate' ? `${confHead} · 첫 움직임 평균 <b>${biasWord(conf.bias)}</b>. 표적 ${conf.n}개 중 ${conf.firstHits}개를 첫 클릭에 맞혔고, 앞쪽에 못 미쳐 빗나간 첫 클릭은 없었습니다.${apart ? '' : ' 이 감도를 유지해도 됩니다.'}`
    : conf.note === 'habit' ? `${confHead} · 첫 움직임 평균 <b>${biasWord(conf.bias)}</b>. 감도를 ${(Math.abs(Math.expm1(S.ctl.habitMove)) * 100).toFixed(0)}% 바꿔도 쏠림이 지속되어, 감도를 되돌린 뒤 이번 라운드에서 확인했습니다.`
    : `${confHead} · 첫 움직임 평균 <b>${biasWord(conf.bias)}</b>. 정상 범위(${BAND_TEXT})를 벗어나 있어 아직 덜 맞춰졌습니다. [이 감도로 한 번 더]를 해 주세요.`;
  // 이 방법으로는 가릴 수 없는 범위: 정상 범위의 폭 절반 + 8라운드 측정 오차
  const half = TUNE.RANGE + (conf.usable ? conf.se : 0.03), rLo = refRec * Math.exp(-half), rHi = refRec * Math.exp(half);
  const rounded = apart
    ? `<p class="fine">두 끝값을 ${g.name} 설정 단위로 반올림하면 <b>${fmtSens(g, setRange[0])} ~ ${fmtSens(g, setRange[1])}</b>입니다. [가운데 감도로 확인하기]의 시작값은 <b>${preciseText(g, again)}</b>입니다.</p>`
    : sure && rerunExact
    ? `<p class="fine">게임에 넣을 값은 ${g.name}의 설정 단위(${g.step})에 맞춘 <b>${fmtSens(g, refSet)}</b>입니다. [이 감도로 한 번 더]는 반올림 전 값 <b>${preciseText(g, again)}</b>에서 시작합니다.</p>` : '';
  const exactTip = sure && g.id === 'r6' && stepped
    ? `<p class="fine">정확히 ${refRec.toFixed(2)}에 맞추려면: 게임 감도는 ${josa(refSet, 'ro')} 두고, 게임을 끈 상태에서 문서 › My Games › Rainbow Six - Siege › (계정 폴더) › GameSettings.ini 의 <b>MouseSensitivityMultiplierUnit</b> 값을 <b>${(0.02 * refRec / refSet).toFixed(6)}</b>${josa((0.02 * refRec / refSet).toFixed(6), 'ro').slice(8)} 바꾸세요. (기본값 0.02)</p>` : '';
  let crossHtml = '', met = crossMet, crossWord = '';
  if (X) {
    const gap = ((Math.max(fin, X.fin) / Math.min(fin, X.fin) - 1) * 100).toFixed(1);
    const gapText = apart && gap === '5.0' ? '5% 초과' : `${gap}%`;
    const pair = `처음 측정 ${endText(X.fin)} · 교차 측정 ${endText(fin)}`;
    if (anchor) {
      crossWord = passB ? '처음 통과한 감도 유지' : '처음 감도 유지 · 교차 미확인';
      const reason = passB ? '다른 감도에서 시작해도 두 종료값이 5% 이내로 모였습니다.' : '이번 교차 측정은 통과를 확인하지 못했습니다.';
      crossHtml = `<div class="cross ${met ? 'met' : 'none'}"><b>교차 확인 · ${crossWord}</b>
      <p>${pair} (차이 ${gapText}). ${reason} 처음 통과한 감도 ${josa(preciseText(g, refRec), 'eul')} 그대로 유지합니다.</p></div>`;
    } else if (passA && passB) {
      crossWord = met ? '두 결과가 만남' : '두 결과가 벌어짐 · 후보 범위';
      crossHtml = `<div class="cross ${met ? 'met' : 'apart'}"><b>교차 확인 · ${met ? '두 결과가 만났습니다' : '두 결과가 벌어져 있습니다'}</b>
      <p>${pair} (차이 ${gapText}). ${met ? `가운데 값 ${josa(fmtExact(g, refRec), 'eul')} 추천합니다.` : `각각 통과한 종료값 사이의 차이가 5%를 넘어 후보 범위로 표시합니다.`}</p></div>`;
    } else {
      // 두 측정 모두 통과하지 않으면 가까운 값이 나와도 교차 확인 성공으로 보지 않는다.
      crossWord = '두 값의 일치 확인 안 됨';
      const why = passA || passB ? `${passA ? '처음' : '이번'} 측정만 통과해 그때 감도 ${josa(preciseText(g, refRec), 'eul')} 추천합니다.`
        : `두 측정에서 통과한 값이 없습니다. 표시된 ${preciseText(g, refRec)}은 확인된 값이 아닙니다.`;
      crossHtml = `<div class="cross none"><b>교차 확인 · ${crossWord}</b><p>${pair}. ${why}</p></div>`;
    }
  }
  const rows = H.map(h => {
    const d = (h.next / h.sens - 1) * 100;
    const judge = h.movingOnly ? (Math.abs(d) >= 0.02 ? '이동 추적 미세 보정' : '판단에 안 씀') : !h.confirm ? noteWord(h) : h.note === 'ok' ? '확인 통과' : h.note === 'accurate' ? '첫 클릭 안정 · 통과' : h.note === 'habit' ? '손버릇으로 봄' : h.note === 'few' ? '자료 부족'
      : h.note === 'direction' ? '방향별 쏠림 · 보류' : h.note === 'miss' ? '명중 부족 · 보류' : h.note === 'fps' ? '화면 느림 · 보류' : h.note === 'loose' ? '들쭉날쭉 · 보류' : h.note === 'edge' ? '못 미침 · 보류' : '범위 벗어남';
    const chgCell = h.confirm ? '확인만' : Math.abs(d) < 0.02 ? '그대로' : fmtPct(d, 2) + (h.note === 'habit' || h.note === 'restore' ? ' (되돌림)' : '');
    const bCell = h.movingOnly ? (h.movUsable ? `이동 ${biasWord(h.movBias)}` : '-') : (h.note === 'few' ? '-' : biasWord(h.bias));
    return `<tr><td>${h.round + 1}. ${h.name}</td><td>${fmtExact(g, h.sens)}</td><td>${h.hits} / ${h.n}</td><td>${h.n ? `${h.firstHits} / ${h.n}` : '-'}</td><td>${h.clicks ? Math.round(h.clickOff * 100) + '%' : '-'}</td><td>${bCell}</td><td>${judge}</td><td>${chgCell}</td></tr>`;
  }).join('');
  const k = degPerCount(g, refSet);
  const conv = GAMES.filter(o => !o.custom && o.id !== g.id).map(o => {
    const ex = k / o.yaw, r = roundToStep(o, ex);
    return `<div><span>${o.name}</span><b>${fmtSens(o, r)}${Math.abs(r / ex - 1) > 0.01 ? ` <small>정확히 ${ex.toFixed(o.dec + 2)}</small>` : ''}</b></div>`;
  }).join('');
  // 같은 게임·같은 DPI로 지금까지 잰 값 (전체 기록은 모두 보여 주고, 추천 평균은 8라운드를 통과한 판으로만 계산한다)
  const my = (saved.games || {})[g.id] || {};
  const aimSummary = summarizeAimRun(H);
  const comparisonValues = (apart ? setRange : [roundToStep(g, start), refSet]);
  const canCompare = (sure || apart) && comparisonValues[0] !== comparisonValues[1];
  const comparisonLabels = apart ? ['낮은 후보', '높은 후보'] : ['시작 설정', '추천 후보'];
  const cfg = S.cfg;
  const conditions = JSON.stringify([S.fov, cfg.size, cfg.dist, cfg.count, cfg.style, cfg.speed, cfg.tune, G.rawInput, inK()]);
  const runs = [...(my.runs || []), {
    rev: REC.rev, firstBasis: REC.firstBasis,
    sens: fin, dpi, yaw: g.yaw, at: Date.now(), note: conf.note, cross: !!X, conditions,
    aimScore: aimSummary.lateScore, totalScore: aimSummary.totalScore,
    firstRate: aimSummary.totalFirstRate, firstHits: aimSummary.totFirstHits, n: aimSummary.totN, avgTime: aimSummary.totalTime,
    clickOff: aimSummary.totalOff, tp: aimSummary.totalTp,
  }].slice(-8);
  const same = runs.filter(r => r && Number.isFinite(r.sens) && r.sens > 0 && r.dpi === dpi && Math.abs(r.yaw / g.yaw - 1) < 1e-6);
  const comparable = same.filter(r => r.conditions === conditions);
  const passSame = comparable.filter(r => passed(r.note));
  const menuSens = sure ? again : passA ? X.fin : (my.sens ?? runStart);
  let runsHtml = '';
  if (same.length) {
    let avgLine = '';
    if (passSame.length >= 2) {
      const vals = passSame.map(r => r.sens), lo = Math.min(...vals), hi = Math.max(...vals);
      if (closeSens(lo, hi)) {
        const gm = Math.exp(vals.reduce((sum, v) => sum + Math.log(v), 0) / vals.length);
        avgLine = `8라운드를 통과한 ${vals.length}번의 평균은 <b>${fmtExact(g, gm)}</b>입니다. 가장 낮은 값과 높은 값의 차이는 ${((hi / lo - 1) * 100).toFixed(1)}%입니다.`;
      } else {
        const formatEnd = rangeEndFormatter(g, lo, hi);
        avgLine = `8라운드를 통과한 ${vals.length}번의 종료값은 <b>${formatEnd(lo)} ~ ${formatEnd(hi)}</b>입니다. 차이가 5%를 넘어 후보 범위로 표시합니다.`;
      }
    } else if (passSame.length === 1) {
      avgLine = `8라운드를 통과한 측정은 <b>${fmtExact(g, passSame[0].sens)}</b>에서 1번입니다.`;
    } else {
      avgLine = '8라운드 통과가 확인된 기록은 아직 없습니다.';
    }
    runsHtml = `<h3 class="sec">지금까지 잰 값 · ${same.length}번 (${g.name}, ${dpi} DPI)</h3>
      <div class="runs">${same.map((r, i) => `<span${i === same.length - 1 ? ' class="now"' : ''}>${fmtExact(g, r.sens)}${!r.note ? ' (판정 기록 없음)' : passed(r.note) ? '' : judged(r.note) ? ' (미통과)' : ' (판단 보류)'}</span>`).join('')}<button type="button" class="ghost sm" id="btnClearRuns">기록 지우기</button></div>
      <p class="fine">과제·시야각·입력 조건이 같은 기록 ${comparable.length}개 기준입니다. ${avgLine}</p>`;
  }
  const preferred = my.crossDir === -1 ? 1 : -1;
  const cs = X ? 0 : crossStart(g, dpi, runStart, fin, preferred), canCross = !X && okB && crossFar(fin, cs);
  // 8라운드를 통과했으면 교차 확인을 먼저 권하고, 아직 덜 맞춰졌거나 판단을 못 내렸으면 같은 감도로 한 번 더 하는 것을 먼저 권한다
  const crossFirst = canCross && sure;
  const crossBtn = canCross ? `<button type="button" class="${crossFirst ? 'primary' : 'ghost'}" id="btnCross">교차 확인 · 감도 ${fmtExact(g, cs)}에서 다시 시작</button>` : '';
  const againLabel = apart ? `가운데 감도로 확인하기 · ${preciseText(g, again)}에서` : `이 감도로 한 번 더${rerunExact ? ` · ${preciseText(g, again)}에서` : ''}`;
  const againBtn = `<button type="button" class="${crossFirst ? 'ghost' : 'primary'}" id="btnAgain">${againLabel}</button>`;
  const crossNote = X ? '' : canCross ? '<p class="fine">교차 확인은 다른 감도에서 시작해 비슷한 값으로 돌아오는지 봅니다. 감도가 거의 안 바뀐 경우에는 시작 방향을 번갈아 바꿉니다. 3~4분 걸립니다.</p>'
    : !okB ? '<p class="fine">교차 확인은 8라운드에서 판단이 내려진 측정에서만 할 수 있습니다. 먼저 [이 감도로 한 번 더]를 해 주세요.</p>'
    : `<p class="fine">감도 ${josa(fmtExact(g, fin), 'ga')} 이 DPI에서 이 페이지가 잴 수 있는 범위(${fmtExact(g, sLo)} ~ ${fmtExact(g, sHi)})의 끝에 가까워, 충분히 다른 감도에서 시작할 수 없어 교차 확인을 할 수 없습니다.</p>`;
  // 판단이 내려지지 않았거나 교차 확인이 벌어진 값에는 "추천 감도"라는 말을 붙이지 않는다
  const headWord = noData ? '측정하지 못했습니다' : apart ? '교차 확인 후보 범위' : !sure ? '측정이 끝난 감도 · 확인 안 됨' : '추천 감도';
  // 측정 환경과, 결과를 믿기 어렵게 만드는 사정
  const warn = [];
  if (fpsAvg && fpsAvg < 50) warn.push(`측정하는 동안 화면이 1초에 평균 ${Math.round(fpsAvg)}장으로 느리게 그려졌습니다. 화면이 느리면 조준이 평소와 달라집니다. 다른 프로그램을 닫거나 처음 화면에서 화질을 [낮음]으로 바꾸고 다시 해 보세요.`);
  const allN = S.hist.reduce((a, h) => a + h.n, 0), hitN = S.hist.reduce((a, h) => a + h.hits, 0);
  if (allN && hitN < TUNE.HIT_MIN * allN) warn.push(`표적 ${allN}개 가운데 ${hitN}개만 맞혔습니다. 감도는 첫 움직임의 거리로만 고치기 때문에, 표적을 절반도 못 맞힌 이번 결과는 믿기 어렵습니다.`);
  if (sure && stepOff > 0.04) warn.push(`${g.name}에서 넣을 수 있는 단위(${g.step}) 때문에 추천 감도(${fmtSens(g, refSet)}, 한 바퀴 ${cm.toFixed(1)} cm)가 측정된 값(${fmtExact(g, refRec)}, 한 바퀴 ${cm360(g, refRec, dpi).toFixed(1)} cm)과 ${(stepOff * 100).toFixed(0)}% 다릅니다. 손에 느껴질 만한 차이입니다. ${g.id === 'r6' ? '아래에 적은 방법으로 정확한 값을 맞추거나, ' : ''}마우스 DPI를 낮추면 같은 손 움직임에 감도 숫자가 커져서 단위에 더 가깝게 맞출 수 있습니다.`);
  if (S.jams && S.jams >= 0.25 * allN) warn.push(`표적 ${allN}개 가운데 ${S.jams}개에서 조준하는 도중에 화면이 순간적으로 멈춰, 그 표적들은 감도 판단에서 뺐습니다. 남은 표적이 적어 이번 결과는 믿기 어렵습니다. 다른 프로그램을 닫거나 처음 화면에서 화질을 [낮음]으로 바꾸고 다시 해 보세요.`);
  else if (S.jams) warn.push(`조준하는 도중에 화면이 순간적으로 멈춘 표적 ${S.jams}개는 감도 판단에서 뺐습니다.`);
  if (G.rawInput === false) warn.push(`이 브라우저는 마우스 값을 윈도우 포인터 속도·가속 설정을 거쳐 받았습니다${G.inScale !== 1 ? `(입력 보정 ×${G.inScale.toFixed(2)} 적용)` : ''}. 그 설정이 기본값이 아니면 실제 게임과 다르게 느껴졌을 수 있습니다. 크롬이나 엣지에서 다시 하거나, 처음 화면의 [DPI 확인하기]로 차이를 확인해 주세요.`);
  if (S.small) warn.push('모니터 화면보다 꽤 작은 창에서 쟀습니다. 게임할 때와 보이는 크기가 달라 결과가 조금 다를 수 있으니, 전체 화면으로 한 번 더 해 보는 것을 권합니다.');
  const env = envParts();
  if (fpsAvg) env.splice(Math.abs((window.devicePixelRatio || 1) - 1) > 0.01 ? 3 : 2, 0, `측정 중 1초에 평균 ${Math.round(fpsAvg)}장`);
  if (fpsAvg && S.poll >= 6 && 1000 / S.poll < 0.75 * fpsAvg) env.push(`마우스 값은 1초에 약 ${Math.round(200 / S.poll) * 5}번 들어옴(화면보다 느려, 값이 들어온 때에 맞춰 쟀습니다)`);
  const envHtml = (warn.length ? `<ul class="warn">${warn.map(w => `<li>${w}</li>`).join('')}</ul>` : '') + `<p class="fine">측정 환경 · ${env.join(' · ')}</p>`;
  // 측정 기록: 이번 측정을 마무리해 적고, 파일로 저장하는 단추를 둔다
  const run = S.rec;
  recFinish({ sens: fin, rec, set, confirmed, again, range, note: conf.note, cross: X ? { okA, okB, passA, passB, anchor, pick, apart } : null });
  const recN = REC.runs.filter(r => r.end).length;
  const recHtml = !run ? '' : `<div class="recbox">
      <b>측정 기록 (자동 보관됨)</b>
      <p>방금까지 한 측정 ${recN}번의 마우스 움직임과 판정이 이 브라우저 안에 자동 보관되어 있습니다. [기록 파일 저장]을 누르면 다운로드 폴더에 파일 하나로 저장되며, 그냥 창을 닫아도 다음번에 처음 화면에서 언제든 내려받을 수 있습니다. 이 PC 밖으로는 보내지 않습니다.</p>
      <div class="feel" role="group" aria-label="마지막 라운드의 감도가 손에 어땠는지"><span>마지막 라운드의 감도가 손에는 어땠나요? (선택)</span>${FEEL.map(f => `<button type="button" class="ghost sm" data-v="${f[0]}" aria-pressed="false">${f[1]}</button>`).join('')}</div>
      <div class="recrow"><button type="button" class="ghost" id="btnRecSave">기록 파일 저장 · 측정 ${recN}번</button><span id="recMsg" role="status"></span></div>
    </div>`;
  const kpiCm = apart ? `${cm360(g, range[1], dpi).toFixed(1)} ~ ${cm360(g, range[0], dpi).toFixed(1)} cm` : `${cm.toFixed(1)} cm`;
  const kpiEdpi = apart ? `${(dpi * range[0]).toFixed(1)} ~ ${(dpi * range[1]).toFixed(1)}` : `${(dpi * refSet).toFixed(1)}`;
  const kpiChg = apart ? `${fmtPct((range[0] / start - 1) * 100, 1)} ~ ${fmtPct((range[1] / start - 1) * 100, 1)}` : (Math.abs(chg) < 0.08 ? '같음' : fmtPct(chg, 2));
  el.resultSheet.innerHTML = `
    <div class="res-head">
      <div>
        <p class="eyebrow">${g.name} · ${dpi} DPI · ${g.arenaName}</p>
        <h2>${headWord}</h2>
        <div class="hero"><span class="num">${heroText}</span><button type="button" class="ghost sm" id="btnCopy">복사</button></div>
        <p class="sub">${changeLine}</p>
      </div>
      <div class="kpis">
        <div><small>한 바퀴(360°) 거리</small><b>${kpiCm}</b></div>
        <div><small>DPI × 감도</small><b>${kpiEdpi}</b></div>
        <div><small>시작 감도 대비</small><b>${kpiChg}</b></div>
        ${X ? `<div><small>교차 확인</small><b>${crossWord}</b></div>` : `<div><small>8라운드 확인</small><b>${verdict}</b></div>`}
      </div>
    </div>
    <p class="confirm">${confLine}</p>
    ${canCompare ? '<button class="primary" type="button" id="btnCompare">두 감도를 같은 과제로 비교 · 32개 표적</button>' : ''}
    ${crossHtml}
    ${sure ? `<p class="fine">이 측정으로 가릴 수 없는 범위는 <b>${fmtExact(g, rLo)} ~ ${fmtExact(g, rHi)}</b>(±${(half * 100).toFixed(0)}%)입니다. 이 안에서는 어느 값이 더 낫다고 말할 수 없으니, 써 보고 편한 쪽으로 옮겨도 됩니다.</p>` : ''}
    ${moving ?'<p class="fine">6~7라운드에도 감도가 3.5% 넘게 바뀌었습니다. 결과가 아직 안정되지 않았다면 한 번 더 확인해 보세요.</p>' : ''}
    ${rounded}${exactTip}
    ${envHtml}
    ${(sure && passB || apart) ? buildPrecisionTunePanel(g, H, S.ctl, fin, refRec, refSet, rangeText) : ''}
    <h3 class="sec">8방향 첫 조준 기록</h3>
    <label>측정 구간 <select id="directionRound"><option value="">전체 라운드</option>${H.map(h => `<option value="${h.round}">${h.round + 1}. ${h.name} · 감도 ${fmtExact(g, h.sens)}</option>`).join('')}</select></label>
    <div id="directionTable" class="tbl"></div>
    <p class="fine">정지 표적만 집계합니다. 첫 조준 오차는 표적 거리 대비 지나침(+)·못 미침(−)의 중앙값입니다. 유효 움직임 3개부터 표시합니다. 전체 기록에는 서로 다른 감도와 크기의 표적이 섞일 수 있습니다.</p>
    <div id="aimDash"></div>
    <div class="viz" id="viz"></div>
    <h3 class="sec">라운드별 기록</h3>
    <div class="tbl"><table><thead><tr><th>라운드</th><th>쓴 감도</th><th>명중</th><th>첫 클릭 명중</th><th>클릭 순간 거리</th><th>첫 움직임</th><th>판정</th><th>감도 변화</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="fine">클릭 순간 거리는 첫 클릭이 표적 중심에서 얼마나 떨어졌는지를 반지름에 견준 값입니다. 100% 이하면 명중입니다. 감도 조절에는 첫 움직임이 표적에 닿은 거리와 첫 클릭이 앞뒤로 빗나간 방향을 함께 씁니다.</p>
    ${runsHtml}
    ${sure && !g.custom ? `<h3 class="sec">다른 게임에서 한 바퀴 거리(${cm.toFixed(1)} cm)를 똑같이 맞추려면 · ${dpi} DPI 기준</h3><div class="conv">${conv}</div>` : ''}
    <div class="actions">
      ${crossFirst ? crossBtn + againBtn : againBtn + crossBtn}
      <button type="button" class="ghost" id="btnTrackFromResult">트래킹 연습 · 감도 ${fmtExact(g, again)}</button>
      <button type="button" class="ghost" id="btnBack">게임 다시 고르기</button>
    </div>
    ${crossNote}
    ${recHtml}`;
  if (run) {
    $('btnRecSave').addEventListener('click', () => {
      recSaveWhenReady($('recMsg'), '저장하지 못했습니다. 브라우저의 다운로드 설정을 확인해 주세요.');
    });
    const feels = [...el.resultSheet.querySelectorAll('.feel button')];
    for (const b of feels) b.addEventListener('click', () => {
      recStore.checkStale();
      run.feel = run.feel === b.dataset.v ? '' : b.dataset.v; run.feelAt = Date.now();
      for (const o of feels) o.setAttribute('aria-pressed', String(o.dataset.v === run.feel));
      if (REC.runs.includes(run)) recStore.save(true);   // 비워진 판의 느낌은 다시 보관하지 않는다
    });
  }
  const tipBase = okB ? '7라운드까지 맞추고 8라운드에서 확인한 값' : '7라운드까지 맞춘 값 · 8라운드에서는 판단을 내리지 못함';
  const chartSens = apart ? fin : refSet, chartLabel = sure ? '추천' : '종료';
  const directionRound = $('directionRound');
  const drawDirections = () => {
    const trials = directionRound.value === '' ? aimSummary.allTrials : H[Number(directionRound.value)].trials;
    const rows = benchmark.directionProfile(trials).map(d => `<tr><td>${d.name}</td><td>${d.targets}</td><td>${d.targets ? d.firstHits + ' / ' + d.targets : '—'}</td><td>${d.n}</td><td>${d.median == null ? '자료 부족' : fmtPct(d.median * 100, 1)}</td></tr>`).join('');
    $('directionTable').innerHTML = `<table><thead><tr><th>표적 방향</th><th>표적 수</th><th>첫 클릭 명중</th><th>유효 움직임</th><th>첫 조준 오차</th></tr></thead><tbody>${rows}</tbody></table>`;
  };
  directionRound.addEventListener('change', drawDirections);
  drawDirections();
  if (canCompare) $('btnCompare').addEventListener('click', () => startComparison(comparisonValues, comparisonLabels));
  if (aimSummary.totClicks) renderAimDashboard($('aimDash'), g, H, comparable, aimSummary);
  drawChart($('viz'), g, H, chartSens, noData ? '잴 수 있는 첫 움직임이 없어 시작 감도를 그대로 적은 것'
    : apart ? `교차 측정의 8라운드 확인값 ${endText(fin)} (처음 측정 ${endText(X.fin)}과 벌어져 후보 범위로 표시)`
    : X && pick !== 'middle' ? `${pick === 'first' ? '처음' : '교차'} 측정의 종료값${stepped ? ' · 설정 단위에 맞춤' : ''}`
    : X ? `처음 측정 ${josa(fmtExact(g, X.fin), 'wa')} 이번 측정 ${fmtExact(g, fin)}의 가운데 값${stepped ? '을 설정 단위에 맞춘 값' : ''} · 두 결과가 5% 안으로 만나 추천`
    : stepped ? `${okB ? '8라운드에서 확인한 값' : '7라운드까지 맞춘 값'} ${fmtExact(g, fin)}에서 설정 단위에 맞춘 값${okB ? '' : ' · 8라운드에서는 판단을 내리지 못함'}` : tipBase, chartLabel);
  $('btnCopy').addEventListener('click', e => {
    const txt = apart ? rangeText : sure ? refSet.toFixed(g.dec) : fmtExact(g, refRec);
    const done = () => { e.target.textContent = '복사됨'; setTimeout(() => { e.target.textContent = '복사'; }, 1400); };
    const manual = () => { e.target.textContent = '숫자를 직접 복사해 주세요'; };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(txt).then(done, manual); else manual();
  });
  if (canCross) $('btnCross').addEventListener('click', () => {
    if (!G.sim && steadyRun(runStart, fin)) {
      saved.games = saved.games || {};
      saved.games[g.id] = { ...saved.games[g.id], crossDir: Math.sign(cs - fin) };
    }
    el.inSens.value = cs; onInput(); startRun(performance.now(), { cross: { fin, start: runStart, cs, ok: true, note: conf.note } });
  });
  $('btnAgain').addEventListener('click', () => { el.inSens.value = again; onInput(); startRun(); });
  $('btnBack').addEventListener('click', () => { toMenu(); el.inSens.value = menuSens; onInput(); });
  $('btnTrackFromResult').addEventListener('click', () => startTrack({ keep: true, sens: again }));
  const clr = $('btnClearRuns');
  if (clr) clr.addEventListener('click', () => {
    if (saved.games && saved.games[g.id]) { saved.games[g.id].runs = []; store.save(saved); }
    const box = clr.parentNode;
    if (box.nextElementSibling && box.nextElementSibling.classList.contains('fine')) box.nextElementSibling.remove();
    box.innerHTML = '<span>기록을 지웠습니다</span>';
  });
  if (!G.sim || G.simKeep) {
    saved.games = saved.games || {};
    const next = { ...my, sens: menuSens, runs };
    if (sure) next.last = { sens: refSet, cm: +cm.toFixed(1), at: Date.now() };
    saved.games[g.id] = next;
    store.save(saved);
  }
  el.result.hidden = false; el.result.scrollTop = 0;
}

// ── 정밀 감도 산출 내역 (다중 사격 신호 → 영점 감도 역산 분석) ──
function buildPrecisionTunePanel(g, H, ctl, fin, refRec, refSet, rangeText) {
  const validH = H.filter(h => !h.movingOnly && h.usable >= 4);
  const lateH = validH.slice(-3);
  const avg = (arr, fn, def = 0) => arr.length ? arr.reduce((a, x) => a + fn(x), 0) / arr.length : def;
  const lateBias = avg(lateH, h => h.bias ?? TUNE.B0, TUNE.B0);
  const lateClickBias = avg(H.slice(-3), h => h.clickBias ?? 0, 0);
  const lateClickCenter = avg(H.slice(-3), h => h.clickCenter ?? 0, 0);
  const lateDetail = avg(lateH, h => h.detailBias ?? h.bias ?? TUNE.B0, TUNE.B0);
  const post = estimatePosterior(fin, H.length - 1, ctl || newCtl());
  // 8라운드 확인 라운드까지 포함한 전체 사후 이론 영점 감도
  const conf = H[H.length - 1];
  let theoZero = post.zeroSens || fin;
  if (conf && !conf.movingOnly && conf.usable >= 4 && conf.se <= TUNE.SE_OK * 1.2) {
    const cDev = (conf.detailBias ?? conf.bias) - TUNE.B0;
    const z8 = fin * Math.exp(clamp(-cDev / Math.max(0.5, post.slope || 0.82), -0.06, 0.06));
    theoZero = Math.sqrt(theoZero * z8);
  }
  const activeRounds = H.filter(h => !h.confirm && Math.abs(h.delta || 0) >= 0.0002);
  const fineRounds = activeRounds.filter(h => h.fine || Math.abs(Math.expm1(h.delta)) < 0.035);
  const maxStepPct = activeRounds.length ? Math.max(...activeRounds.map(h => Math.abs(Math.expm1(h.delta)) * 100)) : 0;
  const minStepPct = activeRounds.length ? Math.min(...activeRounds.map(h => Math.abs(Math.expm1(h.delta)) * 100)) : 0;
  const devFromB0 = (lateBias - TUNE.B0) * 100;
  const stepsHtml = H.map(h => {
    const pct = (h.next / h.sens - 1) * 100;
    const tag = h.confirm ? `8R 확인 ${fmtExact(g, h.sens)}`
      : Math.abs(pct) < 0.02 ? `${h.round + 1}R 유지(${fmtExact(g, h.sens)})`
      : `${h.round + 1}R ${fmtExact(g, h.sens)}→${fmtExact(g, h.next)} <small>(${fmtPct(pct, 2)})</small>`;
    return `<span class="prec-step${h.fine ? ' fine' : ''}">${tag}</span>`;
  }).join('');
  return `
    <div class="prec-wrap">
      <div class="prec-head">
        <h3>정밀 감도 산출 내역 (다중 과녁 사격 신호 → 영점 역산)</h3>
        <span class="prec-badge">조절 라운드 ${activeRounds.length}회 (미세 조율 ${fineRounds.length}회) · 단위 ${g.step}${g.unit || ''}</span>
      </div>
      <div class="prec-cards">
        <div class="prec-card">
          <small>1. 1차 플릭 탄도 영점 (목표 −2.50%)</small>
          <b>${biasWord(lateBias)} (${(lateBias * 100).toFixed(2)}%)</b>
          <span>영점 대비 잔여 편차 <b>${fmtPct(devFromB0, 2)}p</b></span>
        </div>
        <div class="prec-card">
          <small>2. 초탄 과녁 중심 탄착 편향</small>
          <b>${Math.abs(lateClickBias) < 0.0005 ? '정중앙 (0.00%)' : fmtPct(lateClickBias * 100, 2)}</b>
          <span>반지름 대비 앞뒤 치우침 <b>${fmtPct(lateClickCenter * 100, 1)}</b></span>
        </div>
        <div class="prec-card">
          <small>3. 다중 신호 합성 오차 · 수렴 폭</small>
          <b>${fmtPct((lateDetail - TUNE.B0) * 100, 2)}p</b>
          <span>${activeRounds.length ? `보정 폭 ${minStepPct.toFixed(2)}% ~ ${maxStepPct.toFixed(2)}%` : '시작 감도 영점 일치 (보정 0%)'}</span>
        </div>
        <div class="prec-card">
          <small>${rangeText ? '4. 이번 측정의 회귀 역산 이론 영점' : '4. 회귀 역산 이론 영점 vs 확정값'}</small>
          <b>${theoZero.toFixed(Math.max(3, g.dec))}${g.unit || ''}</b>
          ${rangeText ? `<span>두 8R 통과값 <b>${rangeText}${g.unit || ''}</b> · 단일 확정값 없음</span>` : `<span>8R 검증 <b>${fmtSens(g, refSet)}</b>${g.uiDec != null && g.uiDec < g.dec ? ` (슬라이더 ${refRec.toFixed(g.uiDec)})` : ''}</span>`}
        </div>
      </div>
      <div class="prec-steps">
        <span>단계별 미세 수렴 경로:</span>${stepsHtml}
      </div>
    </div>`;
}

// ── 에임 상승 & 과녁 사격 분석 대시보드 ──
function firstClickTotals(rounds) {
  let hits = 0, targets = 0;
  for (const round of rounds) {
    hits += round.firstHits || 0;
    targets += round.n || 0;
  }
  return { hits, targets, rate: targets ? +(hits / targets * 100).toFixed(1) : 0 };
}

function summarizeAimRun(H) {
  const avg = (arr, fn, def = 0) => {
    const v = arr.map(fn).filter(x => Number.isFinite(x));
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : def;
  };
  const early = H.slice(0, Math.min(3, Math.ceil(H.length / 2)));
  const late = H.slice(-Math.min(3, Math.ceil(H.length / 2)));
  const { hits: totFirstHits, targets: totN, rate: totalFirstRate } = firstClickTotals(H);
  const totHits = H.reduce((a, h) => a + (h.hits || 0), 0);
  const totClicks = H.reduce((a, h) => a + (h.clicks || 0), 0);

  const earlyScore = Math.round(avg(early, h => h.aimScore ?? 50, 50));
  const lateScore = Math.round(avg(late, h => h.aimScore ?? 50, 50));
  const totalScore = Math.round(avg(H, h => h.aimScore ?? 50, 50));

  const earlyFirstRate = firstClickTotals(early).rate;
  const lateFirstRate = firstClickTotals(late).rate;

  const earlyTime = Math.round(avg(early.filter(h => h.avgTime > 0), h => h.avgTime, 0));
  const lateTime = Math.round(avg(late.filter(h => h.avgTime > 0), h => h.avgTime, 0));
  const totalTime = Math.round(avg(H.filter(h => h.avgTime > 0), h => h.avgTime, 0));

  const earlyOff = +avg(early.filter(h => h.clicks > 0), h => h.clickOff * 100, 100).toFixed(1);
  const lateOff = +avg(late.filter(h => h.clicks > 0), h => h.clickOff * 100, 100).toFixed(1);
  const totalOff = +avg(H.filter(h => h.clicks > 0), h => h.clickOff * 100, 100).toFixed(1);

  const earlyTp = +avg(early.filter(h => h.tp > 0), h => h.tp, 0).toFixed(2);
  const lateTp = +avg(late.filter(h => h.tp > 0), h => h.tp, 0).toFixed(2);
  const totalTp = +avg(H.filter(h => h.tp > 0), h => h.tp, 0).toFixed(2);

  // 과녁 전체 수집 (거리·유형별 & 탄착군 분석용)
  const allTrials = [];
  for (const h of H) {
    for (const t of (h.trials || [])) allTrials.push({ ...t, round: h.round, rName: h.name, sens: h.sens });
  }
  return {
    totN, totHits, totClicks, totFirstHits,
    earlyScore, lateScore, totalScore, dScore: lateScore - earlyScore,
    earlyFirstRate, lateFirstRate, totalFirstRate, dFirstRate: +(lateFirstRate - earlyFirstRate).toFixed(1),
    earlyTime, lateTime, totalTime, dTime: lateTime - earlyTime,
    earlyOff, lateOff, totalOff, dOff: +(lateOff - earlyOff).toFixed(1),
    earlyTp, lateTp, totalTp, dTp: +(lateTp - earlyTp).toFixed(2),
    allTrials,
  };
}

function buildHitMapPanel(H, sum) {
  const pts = [];
  let eSum = 0, eN = 0, eBull = 0, eHit = 0, lSum = 0, lN = 0, lBull = 0, lHit = 0;
  for (let idx = 0; idx < sum.allTrials.length; idx++) {
    const t = sum.allTrials[idx], c = t.click;
    if (!c || !(t.rad > 0)) continue;
    const rad = t.rad, rRatio = c.d / rad;
    const ey = -(c.err / rad); // 위쪽 = 지나침(+), 아래쪽 = 못 미침(-)
    const sign = (idx % 2 === 0 ? 1 : -1);
    const ex = c.sLat != null ? (c.sLat / rad) : ((c.lat ?? Math.sqrt(Math.max(0, c.d * c.d - c.err * c.err))) / rad) * sign;
    const mag = Math.hypot(ex, ey), cap = 1.44;
    const px = mag > cap ? ex * (cap / mag) : ex, py = mag > cap ? ey * (cap / mag) : ey;
    const isLate = t.round >= Math.floor(H.length / 2);
    pts.push({ px, py, rRatio, errPct: Math.round((c.err / (t.D0 || 10)) * 100), isLate, round: t.round + 1, name: t.rName, hit: c.d <= rad });
    if (isLate) { lN++; lSum += rRatio; if (rRatio <= 0.5) lBull++; if (rRatio <= 1) lHit++; }
    else { eN++; eSum += rRatio; if (rRatio <= 0.5) eBull++; if (rRatio <= 1) eHit++; }
  }
  const eMean = eN ? eSum / eN : 0, lMean = lN ? lSum / lN : 0;
  const S = 240, C = 120, R1 = 76; // 1.0R = 76px, 1.45R = 110px
  const rEarlyPx = clamp(eMean * R1, 8, 108).toFixed(1), rLatePx = clamp(lMean * R1, 8, 108).toFixed(1);
  const dotsSvg = pts.map(p => {
    const cx = (C + p.px * R1).toFixed(1), cy = (C + p.py * R1).toFixed(1);
    const col = p.isLate ? (p.hit ? '#35ffb0' : '#ffb020') : (p.hit ? '#338ced' : '#ff6b6b');
    const op = p.isLate ? '0.92' : '0.58';
    const r = p.isLate ? '3.5' : '2.8';
    return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${col}" fill-opacity="${op}" stroke="#0b0e13" stroke-width="0.8"><title>${p.round}R (${p.name}) · 중심 오차 ${Math.round(p.rRatio * 100)}%</title></circle>`;
  }).join('');
  const impPct = eN && lN && eMean > 0.05 ? Math.round((1 - lMean / eMean) * 100) : 0;
  const eBullPct = eN ? Math.round(eBull / eN * 100) : 0, lBullPct = lN ? Math.round(lBull / lN * 100) : 0;
  return `
    <h4>과녁 탄착군 분포도 (첫 클릭 위치)</h4>
    <p class="cap">과녁 중심 기준 첫 클릭 탄착점입니다. (위=지나침, 아래=못 미침, 좌우=옆 오차)</p>
    <svg viewBox="0 0 ${S} ${S}" style="max-width:235px;margin:4px auto;display:block" role="img" aria-label="과녁 첫 클릭 탄착군 분포도">
      <circle cx="${C}" cy="${C}" r="${(R1 * 1.42).toFixed(1)}" fill="rgba(255,255,255,.02)" stroke="rgba(255,255,255,.12)" stroke-dasharray="3 3"/>
      <circle cx="${C}" cy="${C}" r="${R1}" fill="rgba(53,255,176,.05)" stroke="rgba(255,255,255,.28)" stroke-width="1.3"/>
      <circle cx="${C}" cy="${C}" r="${(R1 * 0.5).toFixed(1)}" fill="rgba(255,176,32,.07)" stroke="rgba(255,176,32,.35)" stroke-dasharray="2 2"/>
      <line x1="${C}" y1="12" x2="${C}" y2="${S - 12}" stroke="rgba(255,255,255,.12)" stroke-width="1"/>
      <line x1="12" y1="${C}" x2="${S - 12}" y2="${C}" stroke="rgba(255,255,255,.12)" stroke-width="1"/>
      ${eN ? `<circle cx="${C}" cy="${C}" r="${rEarlyPx}" fill="none" stroke="#338ced" stroke-width="1.4" stroke-dasharray="4 3" opacity="0.8"/>` : ''}
      ${lN ? `<circle cx="${C}" cy="${C}" r="${rLatePx}" fill="none" stroke="#35ffb0" stroke-width="1.8" opacity="0.9"/>` : ''}
      ${dotsSvg}
      <text x="${C}" y="22" text-anchor="middle" font-size="10.5" fill="var(--text-secondary)">지나침 (+)</text>
      <text x="${C}" y="${S - 14}" text-anchor="middle" font-size="10.5" fill="var(--text-secondary)">못 미침 (−)</text>
      <text x="${(C + R1 * 0.72 + 4).toFixed(1)}" y="${(C - R1 * 0.72 - 4).toFixed(1)}" text-anchor="start" font-size="9.5" fill="rgba(255,255,255,.55)">명중선(100%)</text>
    </svg>
    <div class="dash-legend" style="justify-content:center">
      <span><i style="background:#338ced"></i>초반(1~4R) 평균 ${eN ? Math.round(eMean * 100) + '%' : '자료 없음'}</span>
      <span><i style="background:#35ffb0"></i>후반(5~8R) 평균 ${lN ? Math.round(lMean * 100) + '%' : '자료 없음'}</span>
    </div>
    <p class="fine" style="margin-top:8px;text-align:center">
      정중앙(반지름 50% 안) 명중: 초반 <b>${eBullPct}%</b> → 후반 <b>${lBullPct}%</b>
      ${impPct > 0 ? ` · 탄착군 반경 <b>${impPct}% 더 조밀해짐</b>` : ''}
    </p>`;
}

function buildDistancePanel(H, sum) {
  const buckets = [
    { id: 'micro', name: '근거리 · 미세 과녁 (<10°)', test: t => !t.moving && t.D0 < 10, color: '#35ffb0', list: [] },
    { id: 'mid', name: '중거리 · 표준 플릭 (10°~24°)', test: t => !t.moving && t.D0 >= 10 && t.D0 < 24, color: '#338ced', list: [] },
    { id: 'wide', name: '원거리 · 넓은 플릭 (≥24°)', test: t => !t.moving && t.D0 >= 24, color: '#ffb020', list: [] },
    { id: 'move', name: '움직이는 과녁 (트래킹·리드)', test: t => !!t.moving, color: '#ff5a9d', list: [] },
  ];
  for (const t of sum.allTrials) {
    const b = buckets.find(k => k.test(t));
    if (b) b.list.push(t);
  }
  const rowsHtml = buckets.map(b => {
    const n = b.list.length;
    if (!n) return `<div class="dist-row"><div class="dist-top"><b>${b.name}</b><span>표적 없음</span></div><div class="dist-bar"><i style="width:0%;background:${b.color}"></i></div></div>`;
    const cList = b.list.filter(t => t.click);
    const fHits = cList.filter(t => t.click.d <= t.rad).length;
    const fRate = Math.round(fHits / n * 100);
    const hitList = b.list.filter(t => t.hit && t.time > 0);
    const avgMs = hitList.length ? Math.round(hitList.reduce((a, t) => a + t.time, 0) / hitList.length) : 0;
    const prList = b.list.filter(t => t.primary && t.primary.D > 1);
    const meanBias = prList.length ? prList.reduce((a, t) => a + t.primary.err / t.primary.D, 0) / prList.length : 0;
    const bTxt = b.id === 'move' || !prList.length ? '' : ` · 첫 움직임 ${biasWord(meanBias)}`;
    return `<div class="dist-row">
      <div class="dist-top"><b>${b.name}</b><span>첫 클릭 명중 <b>${fRate}%</b> (${fHits}/${n}) · ${avgMs ? (avgMs / 1000).toFixed(2) + '초' : '-'}${bTxt}</span></div>
      <div class="dist-bar"><i style="width:${clamp(fRate, 0, 100)}%;background:${b.color}"></i></div>
    </div>`;
  }).join('');

  // 맞춤 에임 상승 진단 코멘트
  const lines = [];
  if (sum.dScore >= 3 || sum.dFirstRate >= 4) {
    const fcPart = sum.dFirstRate >= 1
      ? `첫 클릭 명중률도 <b>${sum.earlyFirstRate}% → ${sum.lateFirstRate}%</b>로 함께 상승했습니다.`
      : `첫 클릭 명중률 <b>${sum.lateFirstRate}%</b>를 안정적으로 유지했습니다.`;
    lines.push(`초반(1~3R) 대비 후반(6~8R)에 에임 종합 점수가 <b>${sum.earlyScore}점 → ${sum.lateScore}점(${fmtPct(sum.dScore, 0).replace('%', '점')})</b>으로 올랐고, ${fcPart}`);
  } else if (sum.lateScore >= 78) {
    lines.push(`1라운드부터 8라운드까지 첫 클릭 명중률 <b>${sum.totalFirstRate}%</b>, 에임 점수 <b>${sum.lateScore}점</b>으로 흔들림 없이 일관된 정밀도를 유지했습니다.`);
  } else {
    lines.push(`후반(6~8R) 기준 에임 점수는 <b>${sum.lateScore}점</b>, 첫 클릭 명중률은 <b>${sum.lateFirstRate}%</b>입니다.`);
  }
  if (sum.dTime <= -25 && sum.earlyTime > 0) {
    if (sum.lateTime > 0) lines.push(`명중한 표적의 평균 소요 시간은 ${sum.earlyTime}ms에서 ${sum.lateTime}ms로 줄었습니다.`);
  }
  const activeBuckets = buckets.filter(b => b.list.length >= 3).map(b => {
    const cList = b.list.filter(t => t.click);
    const fRate = b.list.length ? cList.filter(t => t.click.d <= t.rad).length / b.list.length : 0;
    return { name: b.name.split(' (')[0], fRate: Math.round(fRate * 100) };
  }).sort((a, b) => b.fRate - a.fRate);
  if (activeBuckets.length >= 2) {
    const best = activeBuckets[0], weak = activeBuckets[activeBuckets.length - 1];
    if (best.fRate - weak.fRate >= 12) {
      lines.push(`<b>${best.name}(초탄 ${best.fRate}%)</b>에서 가장 강하며, <b>${weak.name}(초탄 ${weak.fRate}%)</b>은 세부 세팅에서 해당 훈련 스타일을 골라 집중 연습하면 더 빠르게 보완됩니다.`);
    }
  }
  return `
    <h4>거리 · 과녁 유형별 에임 성적표</h4>
    <p class="cap">과녁 각도 거리와 움직임에 따른 첫 클릭 명중률 및 평균 제압 시간입니다.</p>
    <div class="dist-rows">${rowsHtml}</div>
    <div class="dash-coach"><b>이번 측정 요약</b><br>${lines.join(' ')} 초반과 후반은 과제와 난이도가 다릅니다. 두 감도의 성능은 같은 과제에서 비교하세요.</div>`;
}

function renderAimDashboard(box, g, H, sameRuns, sum) {
  if (!box) return;
  const badgeScore = sum.dScore > 0 ? `<span class="delta up">▲ +${sum.dScore}점</span>` : sum.dScore < -2 ? `<span class="delta down">▼ ${sum.dScore}점</span>` : `<span class="delta flat">유지 (${sum.dScore >= 0 ? '+' : ''}${sum.dScore}점)</span>`;
  const badgeFirst = sum.dFirstRate > 0.5 ? `<span class="delta up">▲ +${sum.dFirstRate}%p</span>` : sum.dFirstRate < -1.5 ? `<span class="delta down">▼ ${sum.dFirstRate}%p</span>` : `<span class="delta flat">유지</span>`;
  const badgeTime = sum.dTime <= -15 ? `<span class="delta up">▲ ${Math.abs(sum.dTime)}ms 단축</span>` : sum.dTime >= 25 ? `<span class="delta down">+${sum.dTime}ms</span>` : `<span class="delta flat">유지</span>`;
  const badgeOff = sum.dOff <= -1.5 ? `<span class="delta up">▲ ${Math.abs(sum.dOff).toFixed(0)}%p 정밀화</span>` : sum.dOff >= 3 ? `<span class="delta down">+${sum.dOff.toFixed(0)}%p</span>` : `<span class="delta flat">유지</span>`;

  box.innerHTML = `
    <div class="dash-wrap">
      <div class="dash-head">
        <h3>라운드별 속도와 정확도</h3>
        <span class="dash-grade">후반 과제 점수 ${sum.lateScore} / 100</span>
      </div>
      <div class="dash-cards">
        <div class="dash-card">
          <small>종합 에임 점수 (초반→후반)</small>
          <div class="val"><b>${sum.lateScore}점</b>${badgeScore}</div>
          <div class="sub-cmp">초반(1~3R) ${sum.earlyScore}점 → 후반(6~8R) ${sum.lateScore}점</div>
        </div>
        <div class="dash-card">
          <small>첫 클릭 명중률 (초탄 정확도)</small>
          <div class="val"><b>${sum.lateFirstRate}%</b>${badgeFirst}</div>
          <div class="sub-cmp">초반 ${sum.earlyFirstRate}% → 후반 ${sum.lateFirstRate}% (전체 ${sum.totFirstHits}/${sum.totN})</div>
        </div>
        <div class="dash-card">
          <small>과녁 제압 시간 (명중 속도)</small>
          <div class="val"><b>${sum.lateTime ? (sum.lateTime / 1000).toFixed(2) + '초' : '-'}</b>${badgeTime}</div>
          <div class="sub-cmp">초반 ${sum.earlyTime}ms → 후반 ${sum.lateTime}ms (평균 ${sum.totalTime}ms)</div>
        </div>
        <div class="dash-card">
          <small>탄착 중심 오차 (낮을수록 정중앙)</small>
          <div class="val"><b>${Math.round(sum.lateOff)}%</b>${badgeOff}</div>
          <div class="sub-cmp">초반 반지름의 ${Math.round(sum.earlyOff)}% → 후반 ${Math.round(sum.lateOff)}%</div>
        </div>
      </div>
      <div class="dash-tabs" role="tablist" aria-label="에임 상승 그래프 선택">
        <button type="button" class="dash-tab" data-tab="score" role="tab" aria-selected="true">1. 에임 점수 · 초탄 명중률 상승</button>
        <button type="button" class="dash-tab" data-tab="speed" role="tab" aria-selected="false">2. 사격 속도 · 반응 시간 단축</button>
        <button type="button" class="dash-tab" data-tab="precision" role="tab" aria-selected="false">3. 과녁 중심 정밀도 · 첫 움직임 수렴</button>
        <button type="button" class="dash-tab" data-tab="history" role="tab" aria-selected="false">4. 구간별 · 회차별 누적 성장 (${sameRuns.length}판)</button>
      </div>
      <div class="dash-viz" id="aimChartBox"></div>
      <div class="dash-grid">
        <div class="dash-panel">${buildHitMapPanel(H, sum)}</div>
        <div class="dash-panel">${buildDistancePanel(H, sum)}</div>
      </div>
    </div>`;

  const chartBox = box.querySelector('#aimChartBox');
  const tabs = [...box.querySelectorAll('.dash-tab')];
  for (const btn of tabs) {
    btn.addEventListener('click', () => {
      for (const t of tabs) t.setAttribute('aria-selected', String(t === btn));
      drawAimTabChart(chartBox, btn.dataset.tab, g, H, sameRuns, sum);
    });
  }
  drawAimTabChart(chartBox, 'score', g, H, sameRuns, sum);
}

function drawAimTabChart(box, tab, g, H, sameRuns, sum) {
  if (!box) return;
  const W = 760, HT = 240, L = 52, Rm = 48, T = 28, B = 34;
  let title = '', cap = '', yUnit = '', lo = 0, hi = 100, stepY = 25;
  let pts = [], series = [], band = null;

  if (tab === 'score') {
    title = '라운드별 에임 종합 점수 & 첫 클릭 명중률 상승 곡선';
    cap = '라운드가 진행되며 감도가 맞춰질수록 에임 점수(초록 실선)와 첫 클릭 명중률(파란 선)이 어떻게 오르는지 보여 줍니다.';
    yUnit = ''; lo = 0; hi = 100; stepY = 25;
    pts = H.map(h => ({
      label: `${h.round + 1}R`,
      s1: h.aimScore ?? 50,
      s2: h.firstRate ?? (h.n ? +(h.firstHits / h.n * 100).toFixed(1) : 0),
      tip: `<b>라운드 ${h.round + 1} · ${h.name}</b><span>에임 종합 점수: ${h.aimScore ?? 50}점 (처리량 ${h.tp ? h.tp.toFixed(2) : 0} bits/s)</span><span>첫 클릭 명중률: ${h.firstRate ?? 0}% (${h.firstHits}/${h.n})</span><span>쓴 감도: ${fmtExact(g, h.sens)} · 평균 ${(h.avgTime / 1000).toFixed(2)}초</span>`,
    }));
    series = [
      { key: 's1', name: '에임 종합 점수 (0~100점)', color: '#35ffb0', fill: 'rgba(53,255,176,.10)', trend: true },
      { key: 's2', name: '첫 클릭 명중률 (%)', color: '#338ced' },
    ];
  } else if (tab === 'speed') {
    title = '라운드별 과녁 제압 시간 · 출발 반응 · 1차 플릭 시간 (ms)';
    cap = '과녁 등장 후 명중까지 걸린 총 시간(주황색)과 1차 플릭 도착(하늘색), 첫 출발 반응 시간(초록색)입니다. 낮을수록 빠릅니다.';
    const maxT = Math.max(600, ...H.map(h => h.avgTime || 0));
    stepY = maxT > 1200 ? 400 : maxT > 800 ? 250 : 200;
    lo = 0; hi = Math.ceil((maxT * 1.12) / stepY) * stepY; yUnit = 'ms';
    pts = H.map(h => {
      const react = h.avgReact || 190, flick = h.avgFlick || 160, tot = Math.round(h.avgTime || (react + flick + 90));
      const p1End = Math.min(tot, react + flick);
      return {
        label: `${h.round + 1}R`,
        s1: tot, s2: p1End, s3: Math.min(p1End, react),
        tip: `<b>라운드 ${h.round + 1} · ${h.name}</b><span>총 제압 시간: ${tot} ms</span><span>출발 반응: ${react} ms · 1차 플릭: ${flick} ms</span><span>2차 미세 보정·클릭: ${Math.max(0, tot - p1End)} ms</span>`,
      };
    });
    series = [
      { key: 's1', name: '총 과녁 제압 시간 (ms)', color: '#ffb020', fill: 'rgba(255,176,32,.08)', trend: true },
      { key: 's2', name: '출발 + 1차 플릭 완료 (ms)', color: '#2ee6d6' },
      { key: 's3', name: '첫 출발 반응 시간 (ms)', color: '#35ffb0' },
    ];
  } else if (tab === 'precision') {
    title = '라운드별 과녁 중심 탄착 오차 & 첫 움직임 오차 수렴 (%)';
    cap = '첫 클릭이 과녁 중심에서 떨어진 비율(초록, 100% 이하 명중·낮을수록 정중앙)과 첫 움직임 거리 오차(분홍, 0~7% 정상 범위)입니다.';
    const maxP = Math.max(90, ...H.map(h => Math.max((h.clickOff || 0) * 100, Math.abs(h.bias || 0) * 100)));
    stepY = maxP > 120 ? 40 : 25;
    lo = 0; hi = Math.ceil((maxP * 1.1) / stepY) * stepY; yUnit = '%';
    band = { y0: 0, y1: 7, label: '첫 움직임 정상 감속 범위 (0~7%)' };
    pts = H.map(h => {
      const cOff = Math.round((h.clickOff || 0) * 100);
      const bAbs = +(Math.abs(h.bias || 0) * 100).toFixed(1);
      return {
        label: `${h.round + 1}R`,
        s1: cOff, s2: bAbs,
        tip: `<b>라운드 ${h.round + 1} · ${h.name}</b><span>첫 클릭 중심 거리: 반지름의 ${cOff}% (100% 이하 명중)</span><span>첫 움직임: ${h.note === 'few' ? '이동 과녁(제외)' : biasWord(h.bias)}</span><span>판정: ${noteWord(h) || h.note}</span>`,
      };
    });
    series = [
      { key: 's1', name: '첫 클릭 과녁 중심 거리 (반지름 대비 %)', color: '#35ffb0', fill: 'rgba(53,255,176,.08)', trend: true },
      { key: 's2', name: '첫 움직임 거리 오차 크기 (|쏠림| %)', color: '#ff5a9d' },
    ];
  } else {
    if (sameRuns.length >= 2) {
      title = `회차별 누적 에임 성장 추이 (${sameRuns.length}판 연속 기록)`;
      cap = '같은 게임과 DPI로 측정한 에임 점수(초록)와 첫 클릭 명중률(파랑)입니다.';
      yUnit = ''; lo = 0; hi = 100; stepY = 25;
      pts = sameRuns.map((r, idx) => {
        const sc = r.aimScore ?? r.totalScore;
        const fr = r.firstRate;
        const firstBasis = r.firstBasis ?? 'clicks';
        const basisLabel = firstBasis === 'targets' ? '전체 표적 기준' : firstBasis === 'clicks' ? '클릭한 표적 기준' : '집계 기준 미상';
        const counts = firstBasis === 'targets' && Number.isFinite(r.firstHits) && Number.isFinite(r.n) ? ` · ${r.firstHits}/${r.n}` : '';
        const scoreLabel = r.aimScore != null ? '후반 에임 점수' : '에임 점수';
        return {
          label: `${idx + 1}판`,
          s1: sc, s2: fr, firstBasis,
          tip: `<b>${idx + 1}번째 측정 (${r.cross ? '교차 확인' : '기본 측정'})</b><span>종료 감도: ${fmtExact(g, r.sens)} (${passed(r.note) ? '통과' : '미통과/보류'})</span><span>${scoreLabel}: ${Number.isFinite(sc) ? sc + '점' : '기록 없음'}</span><span>첫 클릭 명중률: ${Number.isFinite(fr) ? fr + '% (' + basisLabel + ')' + counts : '기록 없음'}</span>${r.avgTime ? `<span>평균 제압 시간: ${r.avgTime} ms</span>` : ''}`,
        };
      });
      if (pts.some((p, i) => i > 0 && p.firstBasis !== pts[i - 1].firstBasis)) {
        cap += ' 6.6판부터 첫 클릭 명중률에 클릭하지 않은 표적도 포함합니다. 명중률과 이를 반영한 에임 점수는 집계 기준이 같은 회차끼리만 선으로 잇습니다.';
      }
      series = [
        { key: 's1', name: '회차별 에임 점수 (0~100점)', color: '#35ffb0', fill: 'rgba(53,255,176,.10)', trend: true },
        { key: 's2', name: '회차별 첫 클릭 명중률 (%)', color: '#338ced' },
      ];
    } else {
      title = '구간별 에임 성장 단계 (1~2R 초반 → 3~4R 중반 → 5~6R 심화 → 7~8R 완성)';
      cap = '이번 판을 4단계 구간으로 나누어 에임 점수(초록)와 초탄 명중률(파랑), 정중앙 밀집도(노랑)의 상승 폭을 비교합니다.';
      yUnit = ''; lo = 0; hi = 100; stepY = 25;
      const stages = [
        { label: '1~2R 초기 적응', list: H.slice(0, 2) },
        { label: '3~4R 플릭 보정', list: H.slice(2, 4) },
        { label: '5~6R 이동·미세', list: H.slice(4, 6) },
        { label: '7~8R 최종 완성', list: H.slice(6, 8) },
      ].filter(s => s.list.length > 0);
      pts = stages.map(s => {
        const sc = Math.round(s.list.reduce((a, h) => a + (h.aimScore ?? 50), 0) / s.list.length);
        const first = firstClickTotals(s.list);
        const prec = Math.round(clamp(100 - (s.list.reduce((a, h) => a + (h.clickOff || 0.7), 0) / s.list.length) * 55, 10, 100));
        return {
          label: s.label,
          s1: sc, s2: first.rate, s3: prec,
          tip: `<b>${s.label} 구간 평균</b><span>에임 종합 점수: ${sc}점</span><span>첫 클릭 명중률: ${first.rate}% (${first.hits}/${first.targets})</span><span>탄착 중심 정밀도 지수: ${prec}점</span>`,
        };
      });
      series = [
        { key: 's1', name: '구간 에임 종합 점수', color: '#35ffb0', fill: 'rgba(53,255,176,.10)', trend: true },
        { key: 's2', name: '첫 클릭 명중률 (%)', color: '#338ced' },
        { key: 's3', name: '탄착 중심 정밀도 지수', color: '#ffb020' },
      ];
    }
  }

  const n = Math.max(2, pts.length);
  const X = i => L + (W - L - Rm) * (pts.length === 1 ? 0.5 : i / (n - 1));
  const Y = v => T + (HT - T - B) * (1 - clamp((v - lo) / Math.max(1e-6, hi - lo), 0, 1));
  const nTick = Math.round((hi - lo) / stepY);
  let grid = '';
  for (let i = 0; i <= nTick; i++) {
    const v = lo + stepY * i, y = Y(v).toFixed(1);
    grid += `<line x1="${L}" x2="${W - Rm}" y1="${y}" y2="${y}" stroke="var(--grid)" stroke-width="1"/><text x="${L - 8}" y="${y}" dy="4" text-anchor="end" font-size="11.5" fill="var(--text-secondary)">${v}${yUnit}</text>`;
  }
  const bandSvg = band ? `<rect x="${L}" y="${Y(band.y1).toFixed(1)}" width="${W - L - Rm}" height="${Math.max(2, Y(band.y0) - Y(band.y1)).toFixed(1)}" fill="rgba(53,255,176,.09)"/>` : '';
  const xl = pts.map((p, i) => `<text x="${X(i).toFixed(1)}" y="${HT - 10}" text-anchor="middle" font-size="12" fill="var(--text-secondary)">${p.label}</text>`).join('');

  let pathsSvg = '';
  for (const s of series) {
    // 명중률은 에임 점수에도 들어가므로, 두 지표의 선·채움·추세선을 같은 기준 안에서만 그린다.
    const segments = [];
    let segment = null;
    for (const [i, p] of pts.entries()) {
      if (!Number.isFinite(p[s.key])) { segment = null; continue; }
      if (!segment || p.firstBasis !== pts[i - 1].firstBasis) {
        segment = [];
        segments.push(segment);
      }
      segment.push(i);
    }
    for (const indices of segments) {
      const count = indices.length;
      const xStart = X(indices[0]).toFixed(1), xEnd = X(indices[count - 1]).toFixed(1);
      const d = indices.map((i, j) => `${j ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(pts[i][s.key]).toFixed(1)}`).join(' ');
      if (count >= 2) {
        if (s.fill) pathsSvg += `<path d="${d} L${xEnd} ${HT - B} L${xStart} ${HT - B} Z" fill="${s.fill}"/>`;
        pathsSvg += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2.3" stroke-linejoin="round" stroke-linecap="round"/>`;
      }
      if (s.trend && count >= 3) {
        const mid = (count - 1) / 2;
        let sum = 0, covariance = 0, variance = 0;
        for (const [j, i] of indices.entries()) {
          const x = j - mid, y = pts[i][s.key];
          sum += y; covariance += x * y; variance += x * x;
        }
        const mean = sum / count, slope = covariance / variance;
        pathsSvg += `<line x1="${xStart}" y1="${Y(mean - slope * mid).toFixed(1)}" x2="${xEnd}" y2="${Y(mean + slope * mid).toFixed(1)}" stroke="${s.color}" stroke-width="1.3" stroke-dasharray="5 4" opacity="0.6"/>`;
      }
      pathsSvg += indices.map(i => `<circle cx="${X(i).toFixed(1)}" cy="${Y(pts[i][s.key]).toFixed(1)}" r="4.2" fill="${s.color}" stroke="var(--surface-1)" stroke-width="1.8"/>`).join('');
    }
  }
  const s0 = series[0];
  const valLabels = pts.map((p, i) => {
    if (!Number.isFinite(p[s0.key])) return '';
    if (pts.length > 5 && i !== 0 && i !== pts.length - 1 && i !== Math.floor(pts.length / 2)) return '';
    const yv = Y(p[s0.key]), up = yv > T + 20;
    return `<text x="${X(i).toFixed(1)}" y="${(yv + (up ? -10 : 19)).toFixed(1)}" text-anchor="middle" font-size="11.5" font-weight="700" fill="${s0.color}">${p[s0.key]}${yUnit}</text>`;
  }).join('');
  const stepW = (W - L - Rm) / Math.max(1, pts.length - 1);
  const hits = pts.map((p, i) => `<rect data-i="${i}" x="${(X(i) - stepW / 2).toFixed(1)}" y="${T - 10}" width="${stepW.toFixed(1)}" height="${HT - T - B + 20}" fill="transparent"/>`).join('');
  const legendHtml = series.map(s => `<span><i style="background:${s.color}"></i>${s.name}${s.trend ? ' (점선은 추세선)' : ''}</span>`).join('')
    + (band ? `<span><i style="background:rgba(53,255,176,.35);border-radius:2px"></i>${band.label}</span>` : '');

  box.innerHTML = `
    <h4>${title}</h4>
    <p class="cap">${cap}</p>
    <svg viewBox="0 0 ${W} ${HT}" role="img" aria-label="${title}">
      ${bandSvg}${grid}${xl}
      <line id="aimVizX" x1="0" x2="0" y1="${T - 6}" y2="${HT - B}" stroke="rgba(255,255,255,.28)" stroke-width="1" visibility="hidden"/>
      ${pathsSvg}${valLabels}${hits}
    </svg>
    <div class="dash-legend">${legendHtml}</div>
    <div class="tip" hidden></div>`;

  const tip = box.querySelector('.tip'), vx = box.querySelector('#aimVizX'), svg = box.querySelector('svg');
  svg.addEventListener('mousemove', e => {
    const i = e.target.dataset && e.target.dataset.i; if (i == null) return;
    const p = pts[+i], r = svg.getBoundingClientRect(), br = box.getBoundingClientRect(), sx = r.width / W;
    vx.setAttribute('x1', X(+i)); vx.setAttribute('x2', X(+i)); vx.setAttribute('visibility', 'visible');
    tip.innerHTML = p.tip;
    tip.hidden = false;
    const left = r.left - br.left + X(+i) * sx, flip = left > br.width - 210;
    tip.style.left = (flip ? left - tip.offsetWidth - 12 : left + 12) + 'px';
    const anchor = series.map(s => p[s.key]).find(Number.isFinite) ?? (lo + hi) / 2;
    tip.style.top = (r.top - br.top + Y(anchor) * sx - 18) + 'px';
  });
  svg.addEventListener('mouseleave', () => { tip.hidden = true; vx.setAttribute('visibility', 'hidden'); });
}

// 라운드별 감도 선 그래프 (한 가지 값만 그리므로 범례 없이 제목이 이름을 대신한다)
function drawChart(box, g, H, finalSens, finalTip, finalLabel = '추천') {
  const finalText = finalLabel === '추천' ? fmtSens(g, finalSens) : fmtExact(g, finalSens) + (g.unit || '');
  const W = 760, HT = 250, L = 56, Rm = 64, T = 30, B = 34;
  const pts = H.map(h => ({ label: `${h.round + 1}`, v: h.sens, h }));
  pts.push({ label: finalLabel, v: finalSens, final: true });
  const vals = pts.map(p => p.v), lo0 = Math.min(...vals), hi0 = Math.max(...vals);
  const pad = Math.max((hi0 - lo0) * 0.22, hi0 * 0.03);
  const raw = (hi0 - lo0 + 2 * pad) / 4, mag = Math.pow(10, Math.floor(Math.log10(raw))), fr = raw / mag;
  const stepY = (fr < 1.5 ? 1 : fr < 3.5 ? 2 : fr < 7.5 ? 5 : 10) * mag;
  const lo = Math.floor((lo0 - pad) / stepY + 1e-9) * stepY, hi = Math.ceil((hi0 + pad) / stepY - 1e-9) * stepY;
  const nTick = Math.round((hi - lo) / stepY), tickDec = Math.max(0, -Math.floor(Math.log10(stepY) + 1e-9));
  const X = i => L + (W - L - Rm) * i / (pts.length - 1), Y = v => T + (HT - T - B) * (1 - (v - lo) / (hi - lo));
  let grid = '';
  for (let i = 0; i <= nTick; i++) {
    const v = lo + stepY * i, y = Y(v).toFixed(1);
    grid += `<line x1="${L}" x2="${W - Rm}" y1="${y}" y2="${y}" stroke="var(--grid)" stroke-width="1"/><text x="${L - 10}" y="${y}" dy="4" text-anchor="end" font-size="12" fill="var(--text-secondary)">${v.toFixed(tickDec)}</text>`;
  }
  const xl = pts.map((p, i) => `<text x="${X(i).toFixed(1)}" y="${HT - 10}" text-anchor="middle" font-size="12" fill="var(--text-secondary)">${p.final ? finalLabel : p.label}</text>`).join('');
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(p.v).toFixed(1)}`).join(' ');
  const dots = pts.map((p, i) => `<circle cx="${X(i).toFixed(1)}" cy="${Y(p.v).toFixed(1)}" r="${p.final ? 6.5 : 4.5}" fill="var(--series-1)" stroke="var(--surface-1)" stroke-width="2"/>`).join('');
  const lab = (i, text, anchor) => { const up = Y(pts[i].v) > T + 22; return `<text x="${X(i).toFixed(1)}" y="${(Y(pts[i].v) + (up ? -13 : 22)).toFixed(1)}" text-anchor="${anchor}" font-size="13" font-weight="700" fill="var(--text-primary)">${text}</text>`; };
  const hits = pts.map((p, i) => `<rect data-i="${i}" x="${(X(i) - (W - L - Rm) / (pts.length - 1) / 2).toFixed(1)}" y="${T - 10}" width="${((W - L - Rm) / (pts.length - 1)).toFixed(1)}" height="${HT - T - B + 20}" fill="transparent"/>`).join('');
  box.innerHTML = `<h3>라운드별 감도 변화</h3><p class="cap">가로는 라운드, 세로는 그 라운드에 쓴 ${g.name} 감도입니다.</p>
    <svg viewBox="0 0 ${W} ${HT}" role="img" aria-label="라운드별 감도 변화 선 그래프. 자세한 값은 아래 표에 있습니다.">
      ${grid}${xl}
      <line id="vizX" x1="0" x2="0" y1="${T - 6}" y2="${HT - B}" stroke="rgba(255,255,255,.28)" stroke-width="1" visibility="hidden"/>
      <path d="${path}" fill="none" stroke="var(--series-1)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
      ${dots}${lab(0, '시작 ' + fmtExact(g, pts[0].v), 'start')}${lab(pts.length - 1, finalLabel + ' ' + finalText, 'middle')}${hits}
    </svg><div class="tip" hidden></div>`;
  const tip = box.querySelector('.tip'), vx = box.querySelector('#vizX'), svg = box.querySelector('svg');
  svg.addEventListener('mousemove', e => {
    const i = e.target.dataset && e.target.dataset.i; if (i == null) return;
    const p = pts[+i], r = svg.getBoundingClientRect(), br = box.getBoundingClientRect(), sx = r.width / W;
    vx.setAttribute('x1', X(+i)); vx.setAttribute('x2', X(+i)); vx.setAttribute('visibility', 'visible');
    tip.innerHTML = p.final ? `<b>${finalLabel} 감도 ${finalText}</b><span>${finalTip}</span>`
      : `<b>라운드 ${p.label} · ${p.h.name}</b><span>쓴 감도 ${fmtExact(g, p.v)}</span><span>명중 ${p.h.hits} / ${p.h.n}</span><span>${p.h.note === 'few' ? '첫 움직임 자료 부족' : '첫 움직임 ' + biasWord(p.h.bias)}</span><span>${p.h.confirm ? '확인만 함' : noteWord(p.h)}</span>`;
    tip.hidden = false;
    const left = r.left - br.left + X(+i) * sx, flip = left > br.width - 190;
    tip.style.left = (flip ? left - tip.offsetWidth - 12 : left + 12) + 'px';
    tip.style.top = (r.top - br.top + Y(p.v) * sx - 20) + 'px';
  });
  svg.addEventListener('mouseleave', () => { tip.hidden = true; vx.setAttribute('visibility', 'hidden'); });
}

// ═════════════════════════ 9. 자동 점검용 가상 사용자 ═════════════════════════
// 손에 익은 감도(ideal)가 정해진 가상 사용자가 다른 감도(start)에서 시작했을 때 어디로 가는지 본다.
// natural: 첫 움직임이 원래 못 미치는 정도(손버릇), noise: 표적마다 흔들리는 정도
// carry: 새 감도에 계속 적응해 가는 사용자(adaptMax 1이면 어떤 감도든 끝까지 적응), 없으면 라운드마다 절반까지만 적응
// overlap: 첫 움직임이 끝나기 몇 ms 전에 고치는 움직임이 겹쳐 시작되는지, clickFirst: 첫 움직임 끝에 바로 쏘는 비율
// wild: 엉뚱하게 움직이는 표적의 비율, drift: 앞 표적을 쏜 직후 손이 밀리는 각도, frame: 화면 한 장의 시간(ms)
function simulate(o = {}) {
  const base = gameById(o.game || 'valorant'), ideal = o.ideal || base.sens, start0 = o.start || ideal * 1.6;
  const rnd = mulberry32(o.seed || 7), gauss = () => { let u = 0; for (let i = 0; i < 6; i++) u += rnd(); return (u - 3) / Math.SQRT1_2; };
  const FR = o.frame || 4, natural = o.natural ?? -0.03, noise = o.noise ?? 0.05, aMax = o.adaptMax ?? (o.carry ? 1 : 0.5), aRate = o.adaptRate ?? 0.05;
  const mj = u => u <= 0 ? 0 : u >= 1 ? 1 : u * u * u * (10 - 15 * u + 6 * u * u);
  const realRandom = Math.random; Math.random = rnd;
  // rec: 사람이 할 때처럼 측정 기록을 남긴다 · idle: 마우스를 전혀 안 움직인다 · side: 첫 움직임이 거리는 맞지만 옆으로 표적 반지름의 몇 배 빗나간다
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
    startRun(t, { ...(cross ? { cross } : {}), ...(o.cfg ? { cfg: o.cfg } : {}) });
    if (G.phase !== 'ready') throw new Error('시작하지 못했습니다: ' + el.menuError.textContent);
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
    const result = G.phase === 'result' ? recommendation(S.game, S.dpi, S.sens, S.hist.at(-1).note, S.cross, S.startSens) : null;
    return {
      result,
      phase: G.phase, game: base.id, start: +(+start).toFixed(4), ideal, final: +S.sens.toFixed(4), ratio: +(S.sens / ideal).toFixed(3), vsStart: +(S.sens / start).toFixed(3),
      ctl: { ...S.ctl }, track: { n: trk.n, miss: trk.miss, mean: +(trk.sum / m).toFixed(4), abs: +(trk.abs / m).toFixed(4) }, poll: +S.poll.toFixed(2), jams: S.jams,
      rounds: S.hist.map(h => ({ sens: +h.sens.toFixed(4), hits: `${h.hits}/${h.n}`, usable: h.usable, w: +h.weight.toFixed(1), bias: +h.bias.toFixed(3), se: +h.se.toFixed(3), note: h.note, delta: +h.delta.toFixed(3), first: `${h.firstHits}/${h.n}`, off: +h.clickOff.toFixed(2) })),
    };
  };
  try {
    const A = once(start0);
    if (!o.cross || G.phase !== 'result') return A;
    // 화면에서는 판단이 내려진 측정에서만 교차 확인 단추가 나오지만, 점검할 때는 그렇지 않은 경우도 억지로 이어 본다
    const finA = S.sens, noteA = S.hist[S.hist.length - 1].note, csA = crossStart(S.game, S.dpi, start0, finA, o.crossDir);
    const B = once(csA, { fin: finA, start: start0, cs: csA, ok: judged(noteA), note: noteA });
    return { A, B, crossStart: +csA.toFixed(4), crossFar: crossFar(finA, csA), gap:+Math.abs(Math.log(B.final / A.final)).toFixed(3), recommendation: B.result?.rec ?? null, mid: +Math.sqrt(A.final * B.final).toFixed(4), midRatio: +(Math.sqrt(A.final * B.final) / ideal).toFixed(3) };
  } finally {
    Math.random = realRandom; G.sim = false; G.simKeep = false; G.simRec = false; G.last = performance.now();
    [G.rawInput, G.inScale, camera.aspect] = keepEnv; camera.updateProjectionMatrix();
  }
}

// ═════════════════════════ 10. 시작 ═════════════════════════
function boot() {
  if (!window.THREE) { document.body.innerHTML = '<p style="padding:40px">3D 화면을 불러오지 못했습니다. 파일을 다시 받아 열어 주세요.</p>'; return; }
  try { initEngine(); } catch (e) {
    $('menu').querySelector('.lead').textContent = '이 브라우저에서 3D 화면(WebGL)을 켤 수 없습니다. 크롬이나 엣지의 하드웨어 가속 설정을 확인해 주세요.';
    el.btnStart.disabled = el.btnTrack.disabled = true; return;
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
  window.__aimfit = {
    simulate, state: () => ({ phase: G.phase, prev: G.prev, locked: G.locked, rawInput: G.rawInput, inScale: G.inScale, arena: arena && arena.id, meshes: arena ? arena.group.children.length : 0, S,
      q: { mode: Q.mode, lv: Q.lv, want: Q.want, hz: Q.hz, gpu: Q.gpu, soft: Q.soft, lost: Q.lost, frozen: Q.frozen, pr: renderer.getPixelRatio(), shadow: !!(arena && arena.sun && arena.sun.castShadow) },
      ui: getComputedStyle(document.documentElement).getPropertyValue('--ui'), full: !!fsEl() }),
    games: GAMES, selectGame, toMenu, TUNE, tuneStep, newCtl, analyzeRound, robustBias, confirmNote, recommendation, crossStart, crossFar, judged, passed, lowHit, sensLimits, calib: { open: openCalib, done: calibDone, close: closeCalib },
    G, Q, QL, setQuality, resize, pauseRun, addMouse, fire, tick, env: envParts, REC, recStore, recExport, recSave, recSub,
    startTrack, trkAdvance, trkPos, trkNew, trkSummary, trkOverall, trkAdvice, TRK_DRILLS, DEFAULT_CFG, readCfg, applyCfgToDom, syncCfgUI, summarizeAimRun,
  };
}
boot();
})();
