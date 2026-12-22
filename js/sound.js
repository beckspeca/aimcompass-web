// 효과음
import { G } from './state.js';

let actx = null;

function tone(f0, f1, dur, type, vol) {
  if (!G.soundOn || G.sim) return;
  try {
    if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
    const t = actx.currentTime, o = actx.createOscillator(), g = actx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(actx.destination); o.start(t); o.stop(t + dur + 0.02);
  } catch (e) { /* 소리가 안 나도 진행에는 지장 없음 */ }
}
export const sfx = {
  hit: () => tone(900, 1500, 0.07, 'triangle', 0.16),
  miss: () => tone(190, 140, 0.05, 'square', 0.04),
  timeout: () => tone(300, 170, 0.14, 'sine', 0.07),
  round: () => { tone(660, 660, 0.12, 'sine', 0.1); setTimeout(() => tone(990, 990, 0.18, 'sine', 0.1), 110); },
};
