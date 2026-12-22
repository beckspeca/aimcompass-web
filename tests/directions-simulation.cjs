'use strict';
// 약한 방향 찾기의 오경보율과 검출률. 실행: node tests/directions-simulation.cjs
// 실제 라운드 구성대로 표적을 내고, 첫 클릭 명중 확률은 거리 ÷ 크기에만 달려 있게 한 가상 사용자다. drop 만큼 한 방향의 확률을 낮춘다
const { roundsFor, boundsFor } = require('../js/rounds.js');
const { DIR_NAMES, directionCounts, repeatedDirections, weakOnce } = require('../js/directions.js');

let seed = 20261222;
const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const lerp = (a, b) => a + (b - a) * rnd(), side = () => rnd() < 0.5 ? 0 : Math.PI, RAD = Math.PI / 180;
const HALF = { x: 44, y: 24 };   // 화면 안에 나오는 거리(도)

function run(style, skill, weak, drop) {
  const b = boundsFor(style), trials = [];
  for (const r of roundsFor(style)) for (let i = 0, cy = 0, cp = 2; i < r.n; i++) {
    const sp = r.mix ? r.mix[Math.floor(rnd() * r.mix.length)] : r;
    let ty, tp, ok = false;
    for (let j = 0; j < 50 && !ok; j++) {
      const a = sp.dir === 'horiz' ? side() + (rnd() - 0.5) * 0.5 : sp.dir === 'line' ? side() + (rnd() - 0.5) * 0.14 : sp.dir === 'diag' ? Math.PI / 4 * (1 + 2 * Math.floor(rnd() * 4)) + (rnd() - 0.5) * 0.7 : rnd() * Math.PI * 2;
      const D = Math.min(lerp(...sp.dist), HALF.x / Math.max(1e-6, Math.abs(Math.cos(a))), HALF.y / Math.max(1e-6, Math.abs(Math.sin(a))));
      ty = cy + D * Math.cos(a) / Math.cos(cp * RAD); tp = cp + D * Math.sin(a);
      ok = ty >= b.y0 && ty <= b.y1 && tp >= b.p0 && tp <= b.p1;
    }
    if (!ok) { ty = lerp(b.y0, b.y1); tp = lerp(b.p0, b.p1); }
    const D0 = Math.hypot(ty - cy, tp - cp), direction = (Math.round(Math.atan2(tp - cp, ty - cy) * 4 / Math.PI) + 8) % 8;
    const p = 1 / (1 + (D0 / sp.rad / skill) ** 1.6) - (direction === weak ? drop : 0);
    trials.push({ moving: !!sp.move, direction, rad: sp.rad, D0, click: { d: rnd() < p ? 0 : 99 } });
    cy = ty; cp = tp;
  }
  return trials;
}
// 6.18의 방식: 방향별 명중률을 전체 명중률과 그대로 견준다
function rawRule(trials) {
  const g = DIR_NAMES.map(() => [0, 0]); let n = 0, h = 0;
  for (const t of trials) if (!t.moving) { const hit = t.click.d === 0 ? 1 : 0; g[t.direction][0]++; g[t.direction][1] += hit; n++; h += hit; }
  return g.some(([a, k]) => a >= 5 && h / n - k / a >= 0.15);
}
const pct = v => (v * 100).toFixed(1) + '%', N = 1000;
for (const style of ['tactical', 'other']) for (const skill of [14, 30]) {
  for (const [weak, drop] of [[-1, 0], [0, 0.15], [0, 0.25], [1, 0.25], [2, 0.25]]) {
    let raw = 0, once = 0, three = 0, eight = 0, ever = 0;
    const found = w => !!w && (weak < 0 || w.dir === weak);
    for (let i = 0; i < N; i++) {
      const runs = []; let any = false;
      for (let j = 0; j < 8; j++) {
        const trials = run(style, skill, weak, drop), dirs = directionCounts(trials);
        runs.push({ dirs });
        if (!j) { raw += rawRule(trials); once += found(weakOnce(dirs)); }
        const hit = found(repeatedDirections(runs).weak);
        any ||= hit; if (j === 2) three += hit; if (j === 7) eight += hit;
      }
      ever += any;
    }
    console.log(`${style === 'tactical' ? '좌우 배치' : '넓은 배치'} · 실력 ${skill} · ${weak < 0 ? '약한 방향 없음' : `${DIR_NAMES[weak]} −${drop * 100}%p`}: ${weak < 0 ? `6.18 방식 ${pct(raw / N)} · ` : ''}한 판 ${pct(once / N)} · 세 판 ${pct(three / N)} · 여덟 판 ${pct(eight / N)} · 여덟 판까지 한 번이라도 ${pct(ever / N)}`);
  }
}
