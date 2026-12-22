// 라운드 구성과 세부 설정
import { clamp } from './util.js';

export const DEFAULT_CFG = {
  size: 1, dist: 1, count: 1, style: 'auto', speed: 1, tune: 1,
  chShape: 'crossDot', chColor: '#35ffb0', tColor: 'auto',
};

export function normCfg(c = {}) {
  return {
    size: clamp(+c.size || 1, 0.5, 2),
    dist: clamp(+c.dist || 1, 0.5, 2),
    count: clamp(+c.count || 1, 0.5, 2),
    style: ['auto', 'tactical', 'mobile', 'micro', 'flick'].includes(c.style) ? c.style : 'auto',
    speed: clamp(+c.speed || 1, 0.5, 2),
    tune: c.tune === 0 || c.tune === '0' ? 0 : clamp(+c.tune || 1, 0.25, 2),
    chShape: ['crossDot', 'cross', 'dot', 'circle'].includes(c.chShape) ? c.chShape : 'crossDot',
    chColor: /^#[0-9a-fA-F]{6}$/.test(c.chColor) ? c.chColor : '#35ffb0',
    tColor: c.tColor && c.tColor !== 'auto' && /^#[0-9a-fA-F]{6}$/.test(c.tColor) ? c.tColor : 'auto',
  };
}

export function isDefaultCfg(c) {
  return c.size === 1 && c.dist === 1 && c.count === 1 && c.style === 'auto' && c.speed === 1 && c.tune === 1
    && c.chShape === 'crossDot' && c.chColor === '#35ffb0' && c.tColor === 'auto';
}

export function makeCrosshairUrl(shape = 'crossDot', color = '#35ffb0') {
  const c = encodeURIComponent(color);
  let body = '';
  if (shape === 'dot') {
    body = `<circle cx='13' cy='13' r='3.6' fill='%23000' fill-opacity='.9'/><circle cx='13' cy='13' r='2.1' fill='${c}'/>`;
  } else if (shape === 'cross') {
    body = `<path d='M13 2.5v21M2.5 13h21' stroke='%23000' stroke-opacity='.9' stroke-width='4.2'/><path d='M13 3.5v19M3.5 13h19' stroke='${c}' stroke-width='2'/>`;
  } else if (shape === 'circle') {
    body = `<circle cx='13' cy='13' r='7.5' fill='none' stroke='%23000' stroke-opacity='.9' stroke-width='3.8'/><circle cx='13' cy='13' r='7.5' fill='none' stroke='${c}' stroke-width='1.8'/><circle cx='13' cy='13' r='2.2' fill='%23000' fill-opacity='.9'/><circle cx='13' cy='13' r='1.2' fill='${c}'/>`;
  } else {
    body = `<path d='M13 2v7M13 17v7M2 13h7M17 13h7' stroke='%23000' stroke-opacity='.9' stroke-width='4.4'/><path d='M13 3.2v4.6M13 18.2v4.6M3.2 13h4.6M18.2 13h4.6' stroke='${c}' stroke-width='2'/><circle cx='13' cy='13' r='2.3' fill='%23000' fill-opacity='.9'/><circle cx='13' cy='13' r='1.15' fill='${c}'/>`;
  }
  return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 26 26'%3E${body}%3C/svg%3E")`;
}

// rad: 표적 반지름(도), dist: 조준점에서 표적까지 거리(도), move: 좌우로 움직이는 속도(도/초)
export function roundsFor(style, cfg = DEFAULT_CFG) {
  const c = normCfg(cfg);
  const effStyle = c.style === 'tactical' || c.style === 'mobile' ? c.style : style;
  const T = effStyle === 'tactical';
  const sz = c.size * (c.style === 'micro' ? 0.88 : 1);
  const ds = c.dist * (c.style === 'micro' ? 0.82 : c.style === 'flick' ? 1.18 : 1);
  const sp = c.speed, cn = c.count;
  const scSpec = s => ({
    ...s,
    rad: clamp(+(s.rad * sz).toFixed(3), 0.28, 4.2),
    dist: [clamp(+(s.dist[0] * ds).toFixed(2), 1.8, 44), clamp(+(s.dist[1] * ds).toFixed(2), 3.5, 52)],
    ...(s.move ? { move: [+(s.move[0] * sp).toFixed(2), +(s.move[1] * sp).toFixed(2)] } : {}),
  });
  const wide = scSpec({ rad: T ? 1.3 : 1.5, dist: [22, 46], dir: 'horiz' });
  const prec = scSpec({ rad: T ? 0.75 : 0.85, dist: [7, 20], dir: 'any' });
  const mid = scSpec(T ? { rad: 1.0, dist: [10, 30], dir: 'line' } : { rad: 1.4, dist: [12, 32], dir: 'diag' });
  const mov = scSpec({ rad: T ? 1.3 : 1.6, dist: [10, 28], dir: 'horiz', move: T ? [8, 16] : [14, 26] });
  const micro = scSpec({ rad: T ? 0.5 : 0.6, dist: [2.5, 8], dir: 'any' });
  const warm = scSpec({ rad: T ? 2.0 : 2.2, dist: [12, 30], dir: T ? 'horiz' : 'any' });
  const scN = n => Math.max(6, Math.round(n * cn)) + 3;
  const tmo = base => sp === 1 ? base : Math.round(base / sp);
  return [
    { name: '워밍업', desc: '큰 표적입니다. 편하게 맞혀 보세요.', n: scN(10), ...warm, timeout: tmo(4000) },
    { name: '넓은 플릭', desc: '좌우로 멀리 떨어진 표적입니다.', n: scN(12), ...wide, timeout: tmo(3000) },
    { name: '정밀 플릭', desc: '작은 표적을 정확하게 맞히세요.', n: scN(12), ...prec, timeout: tmo(3000) },
    T ? { name: '머리 높이 플릭', desc: '같은 높이에 나오는 표적을 좌우로 빠르게.', n: scN(12), ...mid, timeout: tmo(3000) }
      : { name: '상하·대각 플릭', desc: '위아래로도 크게 움직입니다.', n: scN(12), ...mid, timeout: tmo(3000) },
    { name: '움직이는 표적', desc: '좌우로 움직이는 표적입니다.', n: scN(10), ...mov, timeout: tmo(3000) },
    { name: '미세 조정', desc: '가까이 붙어 나오는 아주 작은 표적입니다.', n: scN(14), ...micro, timeout: tmo(3000) },
    { name: '종합', desc: '크기와 거리가 섞여 나옵니다.', n: scN(14), mix: [wide, prec, mid, micro, mid, prec], timeout: tmo(3000) },
    { name: '최종 확인', desc: '같은 감도로 마지막 표적을 맞히세요. 여덟 라운드가 끝나면 비교할 후보가 있는지 확인합니다.', n: scN(14), mix: [wide, prec, mid, micro, mov, prec], timeout: tmo(3000) },
  ];
}
export const effStyleOf = (style, cfg) => cfg && (cfg.style === 'tactical' || cfg.style === 'mobile') ? cfg.style : style;
export const boundsFor = (style, cfg = DEFAULT_CFG) => {
  return effStyleOf(style, cfg) === 'tactical' ? { y0: -46, y1: 46, p0: -3, p1: 7 } : { y0: -46, y1: 46, p0: -4, p1: 20 };
};
export const targetColorOf = (game, cfg = DEFAULT_CFG) => cfg && cfg.tColor && cfg.tColor !== 'auto' ? cfg.tColor : game.color;
