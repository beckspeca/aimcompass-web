'use strict';

// Positive yaw points right, positive pitch points up.
function createAimBenchmark(lowBias, highBias) {
  const directions = ['오른쪽', '오른쪽 위', '위', '왼쪽 위', '왼쪽', '왼쪽 아래', '아래', '오른쪽 아래'];
  const sector = (x, y) => (Math.round(Math.atan2(y, x) * 4 / Math.PI) + 8) % 8;

  function directionProfile(trials) {
    const groups = directions.map(name => ({ name, targets: 0, firstHits: 0, errors: [] }));
    for (const trial of trials) {
      if (trial.moving || trial.jam) continue;
      const m = trial.primary;
      const index = trial.direction ?? (m && Number.isFinite(m.ux) && Number.isFinite(m.uy) ? sector(m.ux, m.uy) : null);
      if (index == null || !groups[index]) continue;
      const g = groups[index];
      g.targets++;
      if (trial.click && trial.click.d <= trial.rad) g.firstHits++;
      if (m && m.D >= Math.max(2, 2.5 * trial.rad) && Number.isFinite(m.err)) g.errors.push(m.err / m.D);
    }
    return groups.map(({ name, targets, firstHits, errors }) => {
      const n = errors.length;
      errors.sort((a, b) => a - b);
      const median = n >= 3 ? (errors[Math.floor((n - 1) / 2)] + errors[Math.floor(n / 2)]) / 2 : null;
      // Require three independent movements, and at least 75% beyond a margin.
      const votes = Math.max(3, Math.ceil(n * 0.75));
      const sign = errors.filter(e => e > highBias + 0.02).length >= votes ? 1
        : errors.filter(e => e < lowBias - 0.02).length >= votes ? -1 : 0;
      return { name, targets, firstHits, n, median, sign };
    });
  }

  // Each pair uses the same eight target geometries for both settings. The
  // second pair swaps near/far assignments and reverses the setting order.
  function comparisonPlan(values, distance, size, timeout, random = Math.random) {
    const first = random() < 0.5 ? 0 : 1;
    return [first, 1 - first, 1 - first, first].map((slot, block) => {
      const targets = directions.map((_, i) => {
        const wide = (i + Math.floor(block / 2)) % 2 === 0;
        const angle = i * Math.PI / 4, d = distance * (wide ? 1 : 0.55);
        return { yaw: d * Math.cos(angle) / Math.cos(12 * Math.PI / 180), pitch: 12 + d * Math.sin(angle), rad: (wide ? 1.25 : 0.75) * size };
      });
      for (let i = targets.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [targets[i], targets[j]] = [targets[j], targets[i]];
      }
      return { slot, sens: values[slot], name: '감도 비교', n: targets.length, targets, timeout };
    });
  }

  function scoreBlock(spec, trials) {
    const n = trials.length, hits = trials.filter(t => t.hit).length;
    const first = trials.filter(t => t.click && t.click.d <= t.rad).length;
    const ms = n ? trials.reduce((total, t) => total + (t.hit ? Math.min(t.time, spec.timeout) : spec.timeout), 0) / n : 0;
    return { slot: spec.slot, n, hits, first, ms };
  }

  function compareBlocks(blocks) {
    if (blocks.length !== 4 || blocks.some(b => b.n !== 8 || b.hits < 4)) return '자료 부족';
    function winner(a, b) {
      // Both metrics must be at least as good. A difference of one first hit
      // or 5% of completion time is the minimum practical difference per pair.
      const leads = (x, y) => x.first >= y.first && x.ms <= y.ms
        && (x.first > y.first || x.ms <= y.ms * 0.95);
      return leads(a, b) ? a.slot : leads(b, a) ? b.slot : null;
    }
    const first = winner(blocks[0], blocks[1]), second = winner(blocks[2], blocks[3]);
    return first != null && first === second ? first : '우열 보류';
  }
  return { sector, directionProfile, comparisonPlan, scoreBlock, compareBlocks };
}
