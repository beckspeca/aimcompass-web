// Positive yaw points right, positive pitch points up.
export function createAimBenchmark(lowBias, highBias) {
  const directions = ['오른쪽', '오른쪽 위', '위', '왼쪽 위', '왼쪽', '왼쪽 아래', '아래', '오른쪽 아래'];
  const blindRules = Object.freeze({ targets: 11, minHits: 9, winsPerPair: 7, totalWins: 15 });
  // 판정에 쓰는 허용 범위. 화면 문구와 라운드 메모도 이 값을 쓴다.
  const band = Object.freeze([lowBias - 0.02, highBias + 0.02]);
  // 후보 변경 폭 상한. 평균 오차가 largeError 이상이면 wide, 그 밖에는 normal.
  const candidateCap = Object.freeze({ normal: 0.05, wide: 0.10, largeError: 0.20 });
  const capFor = mean => Math.abs(mean) >= candidateCap.largeError - 1e-9 ? candidateCap.wide : candidateCap.normal;
  // Boudaoud·Spjut·Kim(2022): 완료 시간과 처리량이 고르게 좋았던 회전 거리 구간(cm/360°).
  const studyRange = Object.freeze({ min: 20, max: 80 });
  const outsideBy = cm => cm < studyRange.min ? studyRange.min / cm : cm > studyRange.max ? cm / studyRange.max : 1;
  // 후보가 이 구간을 벗어나거나, 이미 밖에 있는 설정을 더 멀어지게 하면 false.
  const withinStudyRange = (startCm, candidateCm) => outsideBy(candidateCm) === 1 || outsideBy(candidateCm) < outsideBy(startCm) - 1e-9;
  const rangeNote = cm => cm < studyRange.min ? 'fast' : cm > studyRange.max ? 'slow' : 'inside';
  const sector = (x, y) => (Math.round(Math.atan2(y, x) * 4 / Math.PI) + 8) % 8;

  function directionProfile(trials) {
    const groups = directions.map(name => ({ name, targets: 0, hits: 0, firstHits: 0, errors: [] }));
    for (const trial of trials) {
      if (trial.moving || trial.jam) continue;
      const m = trial.primary;
      const index = trial.direction ?? (m && Number.isFinite(m.ux) && Number.isFinite(m.uy) ? sector(m.ux, m.uy) : null);
      if (index == null || !groups[index]) continue;
      const g = groups[index];
      g.targets++;
      if (trial.hit) g.hits++;
      if (trial.click && trial.click.d <= trial.rad) g.firstHits++;
      if (m && m.D >= Math.max(2, 2.5 * trial.rad) && Number.isFinite(m.err)) g.errors.push(m.err / m.D);
    }
    return groups.map(({ name, targets, hits, firstHits, errors }) => {
      const n = errors.length;
      errors.sort((a, b) => a - b);
      const median = n >= 3 ? (errors[Math.floor((n - 1) / 2)] + errors[Math.floor(n / 2)]) / 2 : null;
      // Require three independent movements, and at least 75% beyond a margin.
      const votes = Math.max(3, Math.ceil(n * 0.75));
      const sign = errors.filter(e => e > highBias + 0.02).length >= votes ? 1
        : errors.filter(e => e < lowBias - 0.02).length >= votes ? -1 : 0;
      // 첫 조준 정확도: 표적까지 거리에서 첫 움직임의 오차를 뺀 비율의 평균. 표적 자리에 멈추면 1
      const accuracy = n >= 3 ? errors.reduce((s, e) => s + 1 - Math.min(1, Math.abs(e)), 0) / n : null;
      return { name, targets, hits, firstHits, n, median, sign, accuracy };
    });
  }


  // Score the completed baseline once. Within a round, repeated targets are
  // correlated, so the interval uses round means as its observations.
  // horizontal: 좌우 표적이 대부분인 배치(전술 게임). 위아래와 대각선은 표본이 3개 안팎이라 한 번만 어긋나도 방향 표를 잃는다.
  // 그래서 8방향 중 4방향을 채우는 대신, 표본이 많은 왼쪽 절반과 오른쪽 절반이 각각 같은 쏠림인지 보고 8방향은 2방향만 요구한다.
  // 두 절반이 모두 필요하므로 한쪽으로 갈 때만 지나치는 손버릇은 후보가 되지 않는다.
  function assessBaseline(rounds, { horizontal = false } = {}) {
    const byRound = [];
    let totalTargets = 0, totalHits = 0;
    for (const r of rounds) {
      if (r.round === 0) continue;
      const stationary = r.trials.filter(t => !t.moving);
      const clean = stationary.filter(t => !t.jam);
      const hits = clean.filter(t => t.hit).length;
      totalTargets += stationary.length;
      totalHits += hits;
      if (!(r.fps >= 45) || hits < 7 || hits < 0.7 * stationary.length || clean.length <= 0.75 * stationary.length) continue;
      const valid = clean.filter(t => t.primary && t.primary.D >= Math.max(2, 2.5 * t.rad)
        && Number.isFinite(t.primary.err) && Number.isInteger(t.direction) && t.direction >= 0 && t.direction < 8);
      if (valid.length < 7) continue;
      const errors = valid.map(t => Math.max(-0.45, Math.min(0.45, t.primary.err / t.primary.D)));
      byRound.push({ round: r.round, hits, mean: errors.reduce((a, b) => a + b, 0) / errors.length,
        samples: valid.map((t, i) => ({ dir: t.direction, error: errors[i] })) });
    }
    const n = byRound.length, hits = byRound.reduce((s, r) => s + r.hits, 0);
    const groups = directions.map(() => []);
    for (const [r, entry] of byRound.entries()) {
      for (const s of entry.samples) groups[s.dir].push({ r, error: s.error });
    }
    const covered = groups.filter(g => g.length >= 3 && new Set(g.map(s => s.r)).size >= 2);
    const evidence = { rounds: n, hits, directions: covered.length, supporting: 0, halves: 0, totalTargets, totalHits, conflict: false, interval: null, sign: 0 };
    const result = (status, reason, sign = 0) => ({ ...evidence, status, reason, sign });
    if (n < 2 || hits < 20 || covered.length < 4) return result('데이터 부족',
      `유효 라운드 ${n}회, 정지 표적 적중 ${hits}개, 반복 측정한 방향 ${covered.length}개입니다. 최소 2라운드, 20개 적중, 4방향이 필요합니다.`);
    if (totalHits < 0.7 * totalTargets) return result('데이터 부족', `워밍업 이후 정지 표적 ${totalTargets}개 중 ${totalHits}개를 맞혔습니다. 전체 적중률 70%가 필요합니다.`);
    if (!byRound.some(r => r.round === 7)) return result('데이터 부족', '마지막 라운드에서 적중 수, 유효 움직임 또는 화면 품질 기준을 채우지 못했습니다.');
    const mean = byRound.reduce((sum, r) => sum + r.mean, 0) / n;
    const se = Math.sqrt(byRound.reduce((sum, r) => sum + (r.mean - mean) ** 2, 0) / (n * (n - 1)));
    // Two-sided 95% Student t critical values, df 1..6 (seven post-warmup rounds at most).
    const critical = [0, 12.706, 4.303, 3.182, 2.776, 2.571, 2.447][n - 1];
    const half = critical * Math.max(se, 0.012 / Math.sqrt(n));
    evidence.interval = [mean - half, mean + half];
    evidence.mean = mean;
    const [lower, upper] = band;
    const side = x => x > upper ? 1 : x < lower ? -1 : 0;
    const sign = side(mean);
    const countSide = (g, sideWanted) => g.filter(s => side(s.error) === sideWanted);
    const agrees = (g, sideWanted) => {
      const votes = countSide(g, sideWanted);
      return votes.length >= Math.max(3, Math.ceil(0.75 * g.length)) && new Set(votes.map(v => v.r)).size >= 2;
    };
    evidence.supporting = sign ? covered.filter(g => agrees(g, sign)).length : 0;
    // 절반은 표본이 많으므로 표 75% 대신 평균의 한쪽 95% 하한이 허용 범위를 벗어나는지로 본다. 과반의 표도 같은 쪽이어야 한다.
    const halfAgrees = (g, sideWanted) => {
      if (g.length < 8 || new Set(g.map(s => s.r)).size < 2) return false;
      const m = g.reduce((sum, s) => sum + s.error, 0) / g.length;
      const e = Math.sqrt(g.reduce((sum, s) => sum + (s.error - m) ** 2, 0) / (g.length * (g.length - 1)));
      return side(m - sideWanted * 1.75 * e) === sideWanted && countSide(g, sideWanted).length > g.length / 2;
    };
    const halves = [[7, 0, 1], [3, 4, 5]].map(dirs => dirs.flatMap(i => groups[i]));
    evidence.halves = sign ? halves.filter(g => halfAgrees(g, sign)).length : 0;
    const enoughDirections = horizontal ? evidence.halves === 2 && evidence.supporting >= 2 : evidence.supporting >= 4;
    const strong = wanted => byRound.some(r => side(r.mean) === wanted) || groups.some(g =>
      countSide(g, wanted).length >= Math.max(3, Math.ceil(0.75 * g.length)));
    evidence.conflict = strong(1) && strong(-1);
    if (evidence.conflict) return result('유지', '반대쪽으로 쏠린 라운드나 표적 방향이 있어 전체 감도를 유지합니다.');
    if (!sign || side(mean - half) !== sign || side(mean + half) !== sign)
      return result('유지', '라운드 평균 오차의 95% 추정 구간이 허용 범위(−9%~+4%)와 겹칩니다.');
    if (!enoughDirections || byRound.filter(r => side(r.mean) === sign).length < 2)
      return result('유지', horizontal
        ? `같은 쪽으로 반복해서 치우친 방향이 ${evidence.supporting}개, 좌우 절반 중 ${evidence.halves}곳입니다. 왼쪽과 오른쪽 모두, 그리고 2방향 이상과 2라운드에서 일치해야 합니다.`
        : `같은 쪽으로 반복해서 치우친 방향이 ${evidence.supporting}개입니다. 4방향과 2라운드에서 일치해야 합니다.`);
    return result('유지', '여러 방향에서 같은 쏠림이 반복됐습니다. 변경 여부는 블라인드 비교에서 확인합니다.', sign);
  }

  function candidateValue(start, evidence, strength, step, decimals, limits) {
    if (!strength || !evidence.sign) return null;
    const cap = capFor(evidence.mean);
    const delta = Math.min(cap, Math.abs(evidence.mean) * 0.5 * strength);
    const lo = Math.ceil(Math.max(start * (1 - cap), limits[0]) / step - 1e-10);
    const hi = Math.floor(Math.min(start * (1 + cap), limits[1]) / step + 1e-10);
    if (lo > hi) return null;
    const ticks = Math.round(start * (1 - evidence.sign * delta) / step);
    const value = +(Math.max(lo, Math.min(hi, ticks)) * step).toFixed(decimals);
    return (start - value) * evidence.sign > step * 1e-8 ? value : null;
  }

  function decide(evidence, start, candidate, comparison) {
    const hold = { status: evidence.status, value: start, reason: evidence.reason };
    if (candidate == null || !evidence.sign) return hold;
    if (comparison == null) return { ...hold, reason: '비교 후보가 생겼습니다. 블라인드 비교에서 두 번 앞서기까지 시작 감도를 유지하세요.' };
    if (comparison === 1) return { status: '변경 권장', value: candidate, reason: '순서를 뒤집은 두 비교에서 후보가 모두 앞섰습니다.' };
    if (comparison === 0) return { ...hold, reason: '순서를 뒤집은 두 비교에서 시작 감도가 모두 앞섰습니다.' };
    if (comparison === '자료 부족' || comparison === '화면 지연') return { status: '데이터 부족', value: start,
      reason: comparison === '화면 지연' ? '블라인드 비교 중 화면 지연이 발생했습니다.' : `각 구간에서 ${blindRules.targets}개 중 ${blindRules.minHits}개 이상 맞히고 같은 표적 ${blindRules.targets * 2}쌍을 모두 기록해야 합니다.` };
    return { ...hold, reason: '두 번의 구간 성적과 표적별 우세 기준을 함께 충족하지 못했습니다. 시작 감도를 유지하세요.' };
  }

  // Each setting sees all eight directions twice, plus six distinct extras.
  // Extras use the other distance and radius in that direction.
  function buildTargets(rep, rotation, distance, size, random) {
    const extra = [0, 3, 6].map(offset => (rotation + 4 * rep + offset) % 8);
    const order = [...directions.keys(), ...extra];
    const targets = order.map((direction, id) => {
      const wide = ((direction + rep) % 2 === 0) !== (id >= 8);
      const angle = direction * Math.PI / 4, d = distance * (wide ? 1 : 0.55);
      return { id, direction, yaw: d * Math.cos(angle) / Math.cos(12 * Math.PI / 180), pitch: 12 + d * Math.sin(angle), rad: (wide ? 1.25 : 0.75) * size };
    });
    for (let i = targets.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [targets[i], targets[j]] = [targets[j], targets[i]];
    }
    return targets;
  }

  function comparisonPlan(values, distance, size, timeout, random = Math.random) {
    const first = random() < 0.5 ? 0 : 1;
    const rotation = Math.floor(random() * 8);
    return [first, 1 - first, 1 - first, first].map((slot, block) => {
      const targets = buildTargets(Math.floor(block / 2), rotation, distance, size, random);
      return { slot, sens: values[slot], name: '감도 비교', n: targets.length, targets, timeout };
    });
  }

  function scoreBlock(spec, trials) {
    const n = trials.length, hits = trials.filter(t => t.hit).length;
    const first = trials.filter(t => t.click && t.click.d <= t.rad).length;
    const ms = n ? trials.reduce((total, t) => total + (t.hit ? Math.min(t.time, spec.timeout) : spec.timeout), 0) / n : 0;
    const targets = trials.map(t => ({
      id: t.targetId, direction: t.direction, yaw: t.yaw, pitch: t.pitch, rad: t.rad, hit: !!t.hit,
      first: !!(t.click && t.click.d <= t.rad), ms: t.hit ? Math.min(t.time, spec.timeout) : spec.timeout
    }));
    return { slot: spec.slot, n, hits, first, ms, targets };
  }

  function compareBlocks(blocks) {
    if (blocks.length !== 4 || blocks.some(b => b.n !== blindRules.targets || b.hits < blindRules.minHits)) return '자료 부족';
    function winner(a, b) {
      // Both metrics must be at least as good. A difference of one first hit
      // or 5% of completion time is the minimum practical difference per pair.
      const leads = (x, y) => x.hits >= y.hits && x.first >= y.first && x.ms <= y.ms
        && (x.first > y.first || x.ms <= y.ms * 0.95);
      return leads(a, b) ? a.slot : leads(b, a) ? b.slot : null;
    }
    const first = winner(blocks[0], blocks[1]), second = winner(blocks[2], blocks[3]);
    return first != null && first === second ? first : '우열 보류';
  }
  // Match by planned direction within each repetition, including physical geometry.
  // An accuracy/time tradeoff or a time-only difference below 2% earns no vote.
  function comparePaired(blocks, badFrames = false) {
    const legacy = badFrames ? '화면 지연' : compareBlocks(blocks);
    const result = { legacy, winner: '자료 부족', pairs: [] };
    if (badFrames) return { ...result, winner: legacy };
    if (legacy === '자료 부족') return result;
    const slot = blocks.map(b => b.slot);
    if (![0, 1].includes(slot[0]) || slot[1] !== 1 - slot[0] || slot[2] !== slot[1] || slot[3] !== slot[0]) return result;
    const valid = t => Number.isInteger(t.id) && t.id >= 0 && t.id < blindRules.targets &&
      [t.yaw, t.pitch, t.rad, t.ms].every(Number.isFinite) && t.rad > 0 && t.ms > 0 &&
      typeof t.first === 'boolean' && typeof t.hit === 'boolean' && (!t.first || t.hit);
    const leads = (a, b) => a.hit >= b.hit && a.first >= b.first && a.ms <= b.ms &&
      (a.hit > b.hit || a.first > b.first || a.ms <= 0.98 * b.ms);
    const pairs = [];
    for (const offset of [0, 2]) {
      const ordered = blocks.slice(offset, offset + 2).sort((a, b) => a.slot - b.slot);
      const maps = [];
      for (const b of ordered) {
        if (b.targets?.length !== blindRules.targets || !b.targets.every(valid)) return result;
        const map = new Map(b.targets.map(t => [t.id, t]));
        if (map.size !== blindRules.targets) return result;
        maps.push(map);
      }
      const wins = [0, 0];
      for (let id = 0; id < blindRules.targets; id++) {
        const a = maps[0].get(id), b = maps[1].get(id);
        if (a.yaw !== b.yaw || a.pitch !== b.pitch || a.rad !== b.rad) return result;
        if (leads(a, b)) wins[0]++;
        else if (leads(b, a)) wins[1]++;
      }
      pairs.push({ wins });
    }
    const repeated = Number.isInteger(legacy) && pairs.every(p => p.wins[legacy] >= blindRules.winsPerPair)
      && pairs[0].wins[legacy] + pairs[1].wins[legacy] >= blindRules.totalWins;
    return { legacy, pairs, winner: repeated ? legacy : '우열 보류' };
  }
  return { blindRules, studyRange, withinStudyRange, rangeNote, band, candidateCap, capFor, sector, directionProfile, assessBaseline, candidateValue, decide, buildTargets, comparisonPlan, scoreBlock, compareBlocks, comparePaired };
}
