'use strict';

// 위아래 감도 비교: 지금 감도와 그 10% 아래·위를 가리고 번갈아 쓴 기록을 여러 번 모아 판정한다.
// 첫 움직임의 쏠림은 손이 감도에 적응하면 사라지므로, 여기서는 쏠림이 아니라 같은 표적을 맞히는 데 걸린 시간을 본다.
function createSensitivityLadder({ buildTargets, blindRules }) {
  const rules = Object.freeze({ step: 0.10, minSessions: 3, maxSessions: 8, minGain: 0.03, critical: 2.5, firstLoss: 0.06, clamp: 0.7 });

  // [지금, 아래, 위]. 게임이 받지 못하거나 잴 수 없는 값은 allowed 가 걸러 null 로 남긴다.
  function values(start, step, decimals, allowed) {
    const at = ratio => {
      const v = +(Math.round(start * ratio / step) * step).toFixed(decimals);
      return Math.abs(v / start - 1) >= rules.step / 2 && Math.abs(v / start - 1) <= rules.step * 1.5 && allowed(v) ? v : null;
    };
    return [start, at(1 - rules.step), at(1 + rules.step)];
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

  // 한 번의 측정을 감도마다 { n, sum, sq, first } 로 줄인다. 값은 같은 표적에서 지금 감도 대비 소요 시간의 로그 비율이다.
  function summarize(blocks, badFrames = false) {
    if (badFrames) return { status: '화면 지연', arms: {} };
    const slots = [...new Set(blocks.map(b => b.slot))], half = slots.length;
    if (!slots.includes(0) || half < 2 || blocks.length !== 2 * half
      || blocks.some(b => b.n !== blindRules.targets || b.hits < blindRules.minHits)) return { status: '자료 부족', arms: {} };
    const arms = {};
    for (const slot of slots) if (slot !== 0) arms[slot] = { n: 0, sum: 0, sq: 0, first: 0 };
    for (const rep of [blocks.slice(0, half), blocks.slice(half)]) {
      const base = rep.find(b => b.slot === 0);
      if (!base) return { status: '자료 부족', arms: {} };
      const byId = new Map(base.targets.map(t => [t.id, t]));
      for (const b of rep) {
        if (b === base) continue;
        const arm = arms[b.slot];
        for (const t of b.targets) {
          const o = byId.get(t.id);
          if (!o || o.yaw !== t.yaw || o.pitch !== t.pitch || o.rad !== t.rad || !(t.ms > 0) || !(o.ms > 0)) return { status: '자료 부족', arms: {} };
          const d = Math.max(-rules.clamp, Math.min(rules.clamp, Math.log(t.ms / o.ms)));
          arm.n++; arm.sum += d; arm.sq += d * d; arm.first += t.first - o.first;
        }
      }
    }
    return { status: 'ok', arms };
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

  return { rules, values, plan, summarize, combine, tendency };
}
