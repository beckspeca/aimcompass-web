// 표적 하나를 맞히는 시간을 반응, 첫 이동, 마무리로 나눈다. 화면을 건드리지 않는 순수 계산이다
// 반응: 표적이 나온 뒤 움직이기까지 · 첫 이동: 첫 움직임이 끝나기까지 · 마무리: 고쳐 조준해 맞히기까지

export const phaseRules = Object.freeze({ min: 20, minEach: 6, share: 0.5 });

export function phaseTimes(trials) {
  const rows = [];
  for (const t of trials) {
    const m = t.primary;
    if (t.moving || t.jam || !t.hit || !m || !(t.react > 0) || !(t.time > t.react) || !(t.rad > 0 && t.D0 > 0)) continue;
    // 가는 길에 쏘아 맞힌 표적은 마무리가 따로 없다
    const flick = t.how === 'hit' ? t.time - t.react : t.flick, finish = t.time - t.react - flick;
    if (!(flick > 0) || finish < -1) continue;
    rows.push({ react: t.react, flick, finish: Math.max(0, finish), out: Math.hypot(m.err, m.lat ?? 0) > t.rad, key: Math.round(Math.log2(t.D0 / t.rad) * 2) });
  }
  const n = rows.length;
  if (n < phaseRules.min) return null;
  const mean = (list, k) => list.reduce((s, r) => s + r[k], 0) / list.length;
  const inside = rows.filter(r => !r.out), outside = rows.filter(r => r.out);
  // 첫 이동이 표적 밖에서 끝났을 때 더 든 시간. 어려운 표적일수록 밖에서 끝나기 쉬우므로 비슷한 표적끼리만 견준다
  let d = 0, w = 0;
  for (const key of new Set(rows.map(r => r.key))) {
    const a = inside.filter(r => r.key === key), b = outside.filter(r => r.key === key);
    if (!a.length || !b.length) continue;
    const k = a.length * b.length / (a.length + b.length);
    d += k * (mean(b, 'finish') - mean(a, 'finish')); w += k;
  }
  const extra = inside.length >= phaseRules.minEach && outside.length >= phaseRules.minEach && w >= 3 ? d / w : null;
  return { n, react: mean(rows, 'react'), flick: mean(rows, 'flick'), finish: mean(rows, 'finish'), outside: outside.length / n, extra };
}
