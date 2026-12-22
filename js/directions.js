// 약한 방향 찾기: 과녁의 크기와 거리가 비슷한 표적끼리만 견줘 방향에 따른 첫 클릭 명중 차이를 잰다. 화면을 건드리지 않는 순수 계산이다
// 좌우에는 멀리 있는 표적이 많이 나온다. 방향별 명중률을 그대로 견주면 과제가 어려운 것을 방향이 약한 것으로 잘못 읽는다

export const DIR_NAMES = ['오른쪽', '오른쪽 위', '위', '왼쪽 위', '왼쪽', '왼쪽 아래', '아래', '오른쪽 아래'];
export const dirRules = Object.freeze({
  once: { n: 8, z: -2.6, gap: -0.15 },                 // 이번 판에서 낮은 방향
  repeat: { runs: 3, maxRuns: 8, n: 20, z: -3, gap: -0.08 },   // 여러 판을 합쳐도 낮은 방향
});

// 방향마다 [표적 수, 첫 클릭 명중, 기댓값, 분산, 가중치]. 판끼리 더할 수 있는 합만 남긴다 (맨텔·핸첼 방법)
export function directionCounts(trials) {
  const groups = new Map(), out = DIR_NAMES.map(() => [0, 0, 0, 0, 0]);
  for (const t of trials) {
    if (t.moving || t.jam || !(t.direction >= 0 && t.direction < 8) || !(t.rad > 0 && t.D0 > 0)) continue;
    const key = Math.round(Math.log2(t.D0 / t.rad)), hit = t.click && t.click.d <= t.rad ? 1 : 0;
    if (!groups.has(key)) groups.set(key, { n: 0, hits: 0, by: DIR_NAMES.map(() => [0, 0]) });
    const g = groups.get(key);
    g.n++; g.hits += hit; g.by[t.direction][0]++; g.by[t.direction][1] += hit;
  }
  for (const { n: N, hits, by } of groups.values()) by.forEach(([n, h], i) => {
    if (!n) return;
    const o = out[i], rest = N - n;
    o[0] += n; o[1] += h; o[2] += n * hits / N;
    if (rest) { o[3] += n * rest * hits * (N - hits) / (N * N * (N - 1)); o[4] += n * rest / N; }
  });
  return out.map(o => o.map(v => +v.toFixed(4)));
}

export const validCounts = d => Array.isArray(d) && d.length === 8 && d.every(o => Array.isArray(o) && o.length === 5 && o.every(v => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1e5) && o[1] <= o[0]);

// 여러 판의 합. gap: 비슷한 표적을 다른 방향에서 쏠 때와의 첫 클릭 명중률 차이 (음수면 이 방향이 낮다)
export function directionStats(list) {
  return DIR_NAMES.map((name, dir) => {
    const [n, hits, e, v, w] = [0, 1, 2, 3, 4].map(k => list.reduce((s, d) => s + d[dir][k], 0));
    return { dir, name, n, hits, rate: n ? hits / n : null, gap: w > 0 ? (hits - e) / w : null, z: v > 0 ? (hits - e) / Math.sqrt(v) : 0 };
  });
}
const lowest = (stats, r) => stats.filter(d => d.n >= r.n && d.z <= r.z && d.gap <= r.gap).sort((a, b) => a.z - b.z)[0] ?? null;

export const weakOnce = counts => lowest(directionStats([counts]), dirRules.once);

// 마지막 판과 감도·DPI·과녁 설정이 같은 최근 판을 합친다
export function repeatedDirections(runs) {
  const last = runs.at(-1);
  const same = last ? runs.filter(r => validCounts(r.dirs) && ['sens', 'dpi', 'yaw', 'conditions'].every(k => r[k] === last[k])).slice(-dirRules.repeat.maxRuns) : [];
  const stats = directionStats(same.map(r => r.dirs));
  return { runs: same.length, stats, weak: same.length >= dirRules.repeat.runs ? lowest(stats, dirRules.repeat) : null };
}
