// 위아래 감도 비교: 지금 감도와 그 10% 아래·위를 가리고 번갈아 쓴 기록을 여러 번 모아 판정한다.
// 첫 움직임의 쏠림은 손이 감도에 적응하면 사라지므로, 여기서는 쏠림이 아니라 같은 표적을 맞히는 데 걸린 시간을 본다.
export function createSensitivityLadder({ buildTargets, blindRules }) {
  const rules = Object.freeze({ step: 0.10, minSessions: 3, maxSessions: 8, minGain: 0.03, critical: 2.5, firstLoss: 0.06, clamp: 0.7, maxExcess: 0.35 });

  // [지금, 아래, 위]. 게임이 받지 못하거나 잴 수 없는 값은 allowed 가 걸러 null 로 남긴다.
  function values(start, step, decimals, allowed) {
    const at = ratio => {
      const v = +(Math.round(start * ratio / step) * step).toFixed(decimals);
      return Math.abs(v / start - 1) >= rules.step / 2 && Math.abs(v / start - 1) <= rules.step * 1.5 && allowed(v) ? v : null;
    };
    return [start, at(1 - rules.step), at(1 + rules.step)];
  }

  // 8라운드에서 크게 치우친 경우의 [지금, 가까운 쪽, 먼 쪽]. excess 는 첫 움직임이 허용 범위의 가운데에서 벗어난 비율이다.
  // 손이 이미 일부 적응했으면 보이는 쏠림이 실제 어긋남보다 작다. 그래서 쏠림을 그대로 되돌린 값과 두 번 되돌린 값을 함께 본다.
  function wideValues(start, excess, step, decimals, allowed) {
    const e = Math.max(-rules.maxExcess, Math.min(rules.maxExcess, excess));
    const at = ratio => { const v = +(Math.round(start * ratio / step) * step).toFixed(decimals); return Math.abs(v / start - 1) >= rules.step / 2 && allowed(v) ? v : null; };
    const near = at(1 / (1 + e)), far = at(1 / (1 + e) ** 2);
    return [start, near, far === near ? null : far];
  }

  // 무작위 순서로 한 번씩 쓴 뒤 그 순서를 뒤집어 한 번 더 쓴다. 뒤로 갈수록 빨라지거나 지치는 영향이 서로 지워진다.
  function plan(list, distance, size, timeout, random = Math.random) {
    const order = [0, 1, 2].filter(slot => list[slot] != null);
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    const rotation = Math.floor(random() * 8);
    return [...order, ...order.slice().reverse()].map((slot, block) => {
      const targets = buildTargets(Math.floor(block / order.length), rotation, distance, size, random);
      return { slot, sens: list[slot], name: '위아래 감도 비교', n: targets.length, targets, timeout };
    });
  }

  // 같은 표적의 두 기록을 { n, sum, sq, first, diff } 에 더한다. 값은 소요 시간의 로그 비율, diff 는 첫 클릭 결과가 서로 달랐던 표적 수이다.
  // 표적이 서로 다르거나 시간이 없으면 false
  function addPairs(arm, block, base) {
    const byId = new Map(base.targets.map(t => [t.id, t]));
    for (const t of block.targets) {
      const o = byId.get(t.id);
      if (!o || o.yaw !== t.yaw || o.pitch !== t.pitch || o.rad !== t.rad || !(t.ms > 0) || !(o.ms > 0)) return false;
      const d = Math.max(-rules.clamp, Math.min(rules.clamp, Math.log(t.ms / o.ms))), f = t.first - o.first;
      arm.n++; arm.sum += d; arm.sq += d * d; arm.first += f; arm.diff += f * f;
    }
    return true;
  }
  const emptyArm = () => ({ n: 0, sum: 0, sq: 0, first: 0, diff: 0 });
  const enough = b => b.n === blindRules.targets && b.hits >= blindRules.minHits;

  // 한 번의 측정을 감도마다 addPairs 의 합으로 줄인다. 기준은 지금 감도이다.
  function summarize(blocks, badFrames = false) {
    if (badFrames) return { status: '화면 지연', arms: {} };
    const slots = [...new Set(blocks.map(b => b.slot))], half = slots.length;
    if (!slots.includes(0) || half < 2 || blocks.length !== 2 * half
      || !blocks.every(enough)) return { status: '자료 부족', arms: {} };
    const arms = {};
    for (const slot of slots) if (slot !== 0) arms[slot] = emptyArm();
    for (const rep of [blocks.slice(0, half), blocks.slice(half)]) {
      const base = rep.find(b => b.slot === 0);
      if (!base) return { status: '자료 부족', arms: {} };
      for (const b of rep) if (b !== base && !addPairs(arms[b.slot], b, base)) return { status: '자료 부족', arms: {} };
    }
    return { status: 'ok', arms };
  }

  // 같은 감도끼리 비교한 네 구간(측정 편차 확인)을 한 줄로 줄인다. 쓸 수 없는 기록이면 null
  function control(blocks, badFrames = false) {
    if (badFrames || blocks.length !== 4 || !blocks.every(enough)) return null;
    const arm = emptyArm();
    for (const pair of [blocks.slice(0, 2), blocks.slice(2)]) {
      const a = pair.find(b => b.slot === 0), b = pair.find(x => x.slot === 1);
      if (!a || !b || !addPairs(arm, b, a)) return null;
    }
    return arm;
  }

  // 지금까지의 기록에서 이 사람의 흔들림을 구한다. 어느 감도가 빠른지는 쓰지도 돌려주지도 않으므로 가린 비교를 깨지 않는다.
  // controls: 같은 감도 비교의 기록(참 차이가 0), groups: 같은 조건·같은 쪽 감도끼리 묶은 위아래 비교의 기록
  // sd: 같은 표적 두 번의 로그 시간 비율이 흩어진 정도, drift: 측정마다 통째로 달라지는 정도
  function spread(controls, groups) {
    const usable = a => a && a.n > 1 && Number.isFinite(a.sum) && Number.isFinite(a.sq);
    const zero = controls.filter(usable), sets = groups.map(g => g.filter(usable)).filter(g => g.length), rows = [...zero, ...sets.flat()];
    const pairs = rows.reduce((s, a) => s + a.n, 0);
    if (pairs < 40) return null;   // 표준편차의 오차가 11%를 넘는 적은 기록으로는 말하지 않는다
    const variance = rows.reduce((s, a) => s + Math.max(0, a.sq - a.sum * a.sum / a.n), 0) / (pairs - rows.length);
    let between = zero.reduce((s, a) => s + (a.sum / a.n) ** 2, 0), df = zero.length;
    for (const g of sets) {
      const m = g.map(a => a.sum / a.n), mean = m.reduce((a, b) => a + b, 0) / m.length;
      between += m.reduce((s, x) => s + (x - mean) ** 2, 0); df += m.length - 1;
    }
    // 측정 횟수가 적으면 측정 사이의 차이를 거의 알 수 없다. 3%를 네 번 본 것으로 치고 시작해 기록이 쌓일수록 실제 값에 가까워진다
    const prior = 4, own = between - df * variance * rows.length / pairs;
    const known = rows.filter(a => Number.isFinite(a.diff)), kn = known.reduce((s, a) => s + a.n, 0);
    return { pairs, sd: Math.sqrt(variance), drift: Math.sqrt(Math.max(0, prior * 0.03 ** 2 + own) / (prior + df)),
      miss: kn >= 40 ? known.reduce((s, a) => s + a.diff, 0) / kn : 0.32 };
  }

  // 이 흔들림을 가진 사람이 위쪽 감도에서 gain 만큼 빠를 때, 3회부터 8회까지 매번 판정해 k회째까지 찾아낼 확률. 실제 판정(combine)을 그대로 돌린다
  function power({ sd, drift, miss }, gain, random, runs = 400) {
    const gauss = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
    const cut = d => Math.max(-rules.clamp, Math.min(rules.clamp, d));
    // sd 는 큰 값을 잘라 낸(clamp) 뒤의 값이다. 자르기 전의 흔들림을 되찾아 써야, 흔들림이 큰 사람에게서 이점도 함께 깎이는 것이 반영된다
    const z = Array.from({ length: 2000 }, gauss), cutSd = s => Math.sqrt(z.reduce((t, x) => t + cut(s * x) ** 2, 0) / z.length);
    let raw = sd, top = sd * 3;
    for (let i = 0; i < 20; i++) { const mid = (raw + top) / 2; if (cutSd(mid) < sd) raw = mid; else top = mid; }
    const n = 2 * blindRules.targets, hit = Array(rules.maxSessions + 1).fill(0);
    const arm = shift => {
      const mean = shift + drift * gauss(), a = { n, sum: 0, sq: 0, first: Math.round(gauss() * Math.sqrt(miss * n)) };
      for (let i = 0; i < n; i++) { const d = cut(mean + raw * gauss()); a.sum += d; a.sq += d * d; }
      return a;
    };
    for (let r = 0; r < runs; r++) for (let k = 1, list = []; k <= rules.maxSessions; k++) {
      list.push({ arms: { 1: arm(0), 2: arm(Math.log(1 - gain)) } });
      const got = combine(list);
      if (got.state === 'change' && got.winner === 2) for (let j = k; j <= rules.maxSessions; j++) hit[j]++;
      if (got.state === 'change' || got.state === 'keep') break;
    }
    return hit.map(h => h / runs);
  }

  // 여러 번의 측정을 합친다. 표준오차는 표적 단위와 측정 단위로 각각 구해 큰 쪽을 쓴다.
  // 3회째부터 매번 다시 판정하므로 기준(critical)은 한 번만 볼 때의 1.96 보다 높다. 값은 tests/ladder-simulation.cjs 로 정했다.
  function combine(sessions) {
    const used = sessions.slice(-rules.maxSessions);
    const arm = slot => {
      const rows = used.map(s => s.arms[slot]).filter(a => a && a.n > 1);
      if (!rows.length) return null;
      const means = rows.map(a => a.sum / a.n), k = rows.length, mean = means.reduce((a, b) => a + b, 0) / k;
      const within = Math.sqrt(rows.reduce((s, a, i) => s + Math.max(0, a.sq / a.n - means[i] ** 2) / (a.n - 1), 0)) / k;
      const between = k > 1 ? Math.sqrt(means.reduce((s, m) => s + (m - mean) ** 2, 0) / (k * (k - 1))) : 0;
      const se = Math.max(within, between, 1e-6), targets = rows.reduce((s, a) => s + a.n, 0), first = rows.reduce((s, a) => s + a.first, 0);
      const wins = k >= rules.minSessions && mean <= Math.log(1 - rules.minGain) && mean / se <= -rules.critical && first >= -rules.firstLoss * targets;
      return { sessions: k, targets, gain: 1 - Math.exp(mean), low: 1 - Math.exp(mean + 1.96 * se), high: 1 - Math.exp(mean - 1.96 * se), first, wins };
    };
    const arms = [null, arm(1), arm(2)], winners = [1, 2].filter(i => arms[i]?.wins).sort((a, b) => arms[b].gain - arms[a].gain);
    const n = used.length;
    const state = winners.length ? 'change' : n < rules.minSessions ? 'collect'
      : n >= rules.maxSessions || arms.every(a => !a || a.high < rules.minGain) ? 'keep' : 'more';
    return { sessions: n, arms, winner: winners[0] ?? 0, state };
  }

  // 같은 감도로 잰 8라운드 판정의 평균 오차를 모아, 한 번으로는 허용 범위에 묻히는 작은 쏠림이 되풀이되는지 본다.
  // 감도를 바꾸라는 근거로는 쓰지 않고, 위아래 비교를 해 볼 만한지 알리는 데만 쓴다.
  function tendency(means, [low, high]) {
    const n = means.length;
    if (n < 3) return { n, sign: 0, mean: null };
    const mean = means.reduce((a, b) => a + b, 0) / n;
    const se = Math.max(Math.sqrt(means.reduce((s, m) => s + (m - mean) ** 2, 0) / (n * (n - 1))), 0.012 / Math.sqrt(n));
    const t = [2.920, 2.353, 2.132, 2.015, 1.943, 1.895][Math.min(n, 8) - 3];   // 한쪽 95%, 자유도 2~7
    return { n, mean, sign: mean - t * se > high ? 1 : mean + t * se < low ? -1 : 0 };
  }

  return { rules, values, wideValues, plan, summarize, control, spread, power, combine, tendency };
}
