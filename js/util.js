// 작은 도구
export const RAD = Math.PI / 180;
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const wrap180 = d => ((d + 180) % 360 + 360) % 360 - 180;
export const $ = id => document.getElementById(id);

export function mulberry32(a) {
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

export function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

// 두 방향(도) 사이의 각도
export function angDist(y1, p1, y2, p2) {
  const c = Math.sin(p1 * RAD) * Math.sin(p2 * RAD) + Math.cos(p1 * RAD) * Math.cos(p2 * RAD) * Math.cos((y1 - y2) * RAD);
  return Math.acos(clamp(c, -1, 1)) / RAD;
}
export const dirOf = (yaw, pitch) => ({ x: Math.sin(yaw * RAD) * Math.cos(pitch * RAD), y: Math.sin(pitch * RAD), z: -Math.cos(yaw * RAD) * Math.cos(pitch * RAD) });

// 기록한 것과 측정에 쓴 것이 한 치도 다르지 않게, 측정에 쓰는 시각을 처음부터 1/100 ms 단위로 맞춘다
export const q2 = t => Math.round(t * 100) / 100;
