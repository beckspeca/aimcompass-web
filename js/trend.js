// 실력의 변화를 읽는 두 가지 비교. 라운드마다 과제가 다르므로 초반과 후반의 값을 그대로 견주지 않는다. 화면을 건드리지 않는 순수 계산이다

export const trendRules = Object.freeze({ z: 2.6, minEach: 8, minRuns: 3, maxRuns: 10 });

// 한 판 안의 변화: 거리 ÷ 크기가 비슷한 표적끼리만 앞 절반 라운드와 뒤 절반 라운드를 견준다
export function withinRun(trials, rounds = 8) {
  const groups = new Map(), n = [0, 0];
  for (const t of trials) {
    if (t.jam || !(t.rad > 0 && t.D0 > 0)) continue;
    const key = `${t.moving ? 1 : 0}|${Math.round(Math.log2(t.D0 / t.rad) * 2)}`, late = t.round >= rounds / 2 ? 1 : 0;
    if (!groups.has(key)) groups.set(key, [{ n: 0, hits: 0, log: [] }, { n: 0, hits: 0, log: [] }]);
    const g = groups.get(key)[late];
    g.n++; if (t.click && t.click.d <= t.rad) g.hits++;
    if (t.hit && t.time > 0) g.log.push(Math.log(t.time));
  }
  let d = 0, v = 0, w = 0, td = 0, tw = 0, sq = 0, df = 0, tv = 0;
  const mean = l => l.reduce((a, b) => a + b, 0) / l.length;
  for (const [a, b] of groups.values()) {
    if (a.n && b.n) {
      const N = a.n + b.n, hits = a.hits + b.hits;
      n[0] += a.n; n[1] += b.n;
      d += b.hits - b.n * hits / N; w += a.n * b.n / N; v += a.n * b.n * hits * (N - hits) / (N * N * (N - 1));
    }
    if (a.log.length && b.log.length) {
      const ma = mean(a.log), mb = mean(b.log), k = a.log.length * b.log.length / (a.log.length + b.log.length);
      td += k * (mb - ma); tw += k; tv += k;
      sq += a.log.reduce((s, x) => s + (x - ma) ** 2, 0) + b.log.reduce((s, x) => s + (x - mb) ** 2, 0); df += a.log.length + b.log.length - 2;
    }
  }
  if (Math.min(...n) < trendRules.minEach || df < 10) return null;
  const firstZ = v > 0 ? d / Math.sqrt(v) : 0, timeZ = sq > 0 ? td / Math.sqrt(sq / df * tv) : 0, sign = z => Math.abs(z) >= trendRules.z ? Math.sign(z) : 0;
  return { early: n[0], late: n[1], first: d / w, firstSign: sign(firstZ), time: Math.exp(td / tw) - 1, timeSign: sign(timeZ), firstZ, timeZ };
}

const T95 = [12.71, 4.30, 3.18, 2.78, 2.57, 2.45, 2.36, 2.31, 2.26];
// 판과 판 사이: 조건이 같은 지난 판들로 이번 값이 평소 나오던 범위(95% 예측 구간)에 드는지 본다
export function usualRange(past, now) {
  const list = past.filter(Number.isFinite).slice(-trendRules.maxRuns), n = list.length;
  if (!n) return { n, mean: null, range: null, side: 0 };
  const mean = list.reduce((a, b) => a + b, 0) / n;
  if (n < trendRules.minRuns || !Number.isFinite(now)) return { n, mean, range: null, side: 0 };
  const half = T95[n - 2] * Math.sqrt(list.reduce((s, x) => s + (x - mean) ** 2, 0) / (n - 1) * (1 + 1 / n));
  return { n, mean, range: [mean - half, mean + half], side: now > mean + half ? 1 : now < mean - half ? -1 : 0 };
}
