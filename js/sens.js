// 감도와 회전 거리 계산
import { RAD, clamp } from './util.js';

export const degPerCount = (game, sens) => game.yaw * sens;
export const cm360 = (game, sens, dpi) => 360 / (game.yaw * sens * dpi) * 2.54;

export function vfovOf(game, fov) {
  if (game.fovType === 'v') return fov;
  const k = game.fovType === 'h43' ? 3 / 4 : 9 / 16;
  return 2 * Math.atan(Math.tan(fov * RAD / 2) * k) / RAD;
}
export const roundToStep = (game, v) => clamp(+(Math.round(v / game.step) * game.step).toFixed(game.dec), game.min, game.max);
export const fmtSens = (game, v) => v.toFixed(game.dec) + (game.unit || '');
export const fmtExact = (game, v) => v.toFixed(Math.max(3, game.dec));
export const fmtPct = (v, d = 0) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(d) + '%';
