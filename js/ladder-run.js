// 위아래 감도 비교의 진행과 결과
import { $, hashStr, mulberry32 } from './util.js';
import { cm360, fmtSens, fmtPct } from './sens.js';
import { benchmark, ladder, sensLimits } from './analysis.js';
import { G, S, APP_REV, el, store, saved, CHROMIUM } from './state.js';
import { recFinish } from './record.js';
import { onInput, toMenu } from './menu.js';
import { startRun } from './run.js';
import { KEEP } from './backup.js';

// 지금 감도와 그 10% 아래·위를 가리고 번갈아 쓴다. 같은 조건으로 잰 기록을 모아 세 번째부터 판정한다.
export function ladderValuesFor({ game, sens, dpi }) {
  const [lo, hi] = sensLimits(game, dpi), cm = x => cm360(game, x, dpi);
  return ladder.values(sens, game.step, game.dec, x => x >= lo && x <= hi && benchmark.withinStudyRange(cm(sens), cm(x)));
}
// 8라운드의 쏠림(mean)을 되돌린 두 감도. 비교할 값이 없으면 null
export function wideValuesFor({ game, sens, dpi }, mean) {
  const [lo, hi] = sensLimits(game, dpi), cm = x => cm360(game, x, dpi), [a, b] = benchmark.band;
  const list = ladder.wideValues(sens, mean - (a + b) / 2, game.step, game.dec, x => x >= lo && x <= hi && benchmark.withinStudyRange(cm(sens), cm(x)));
  return list.some((v, i) => i && v != null) ? list : null;
}
// 처음 화면에서는 마우스 고정 전이라 원래 값을 받는지 아직 모른다. 그때는 이 브라우저에서 예상되는 값으로 본다
export function ladderConditions(fov, cfg) {
  const raw = G.rawInput ?? CHROMIUM;
  return JSON.stringify([fov, cfg.size, cfg.dist, cfg.speed, raw, raw ? 1 : G.inScale]);
}

// 넓은 비교는 비교한 값까지 같아야 한 묶음이다
const wideConditions = (base, values) => JSON.stringify([...JSON.parse(base), 'wide', ...values]);

// 같은 감도와 조건으로 잰, 아직 결론이 나지 않은 묶음
export function ladderSeries(list, key) {
  const same = (Array.isArray(list) ? list : []).filter(e => e && e.arms && ['sens', 'dpi', 'yaw', 'conditions'].every(k => e[k] === key[k]));
  return same.slice(same.findLastIndex(e => e.closed) + 1);
}

// 처음 화면의 비교 단추가 할 일: 모으다 만 넓은 비교가 있으면 그것을 잇고, 없으면 위아래 10%를 비교한다
export function ladderChoice(v, cfg) {
  const list = saved.games?.[v.game.id]?.ladder, base = ladderConditions(v.fov, cfg), key = { sens: v.sens, dpi: v.dpi, yaw: v.game.yaw };
  const last = (Array.isArray(list) ? list : []).findLast(e => e?.wide && Array.isArray(e.values) && Object.keys(key).every(k => e[k] === key[k]) && e.conditions === wideConditions(base, e.values));
  const open = last ? ladderSeries(list, { ...key, conditions: last.conditions }) : [];
  if (open.length) return { values: last.values, wide: true, series: open };
  return { values: ladderValuesFor(v), wide: false, series: ladderSeries(list, { ...key, conditions: base }) };
}

// 보관한 비교를 묶음으로 나눈다. 같은 감도와 조건이면 한 묶음이고, 결론이 나면 다음 기록부터 새 묶음이다. 최근 것부터
export function ladderGroups(list) {
  const open = new Map(), groups = [];
  for (const e of (Array.isArray(list) ? list : []).filter(e => e && e.arms && Array.isArray(e.values))) {
    const key = JSON.stringify([e.sens, e.dpi, e.yaw, e.conditions]);
    if (!open.has(key)) { const g = { key, sens: e.sens, dpi: e.dpi, wide: !!e.wide, entries: [] }; open.set(key, g); groups.push(g); }
    const g = open.get(key);
    g.entries.push(e); g.at = e.at;
    if (e.closed) { g.closed = e.closed; g.chosen = e.chosen ?? e.values[ladder.combine(g.entries).winner]; open.delete(key); }
  }
  return groups.sort((a, b) => b.at - a.at);
}

// 이 게임에서 모은 기록으로 구한 내 손의 흔들림과, 그만큼 흔들릴 때 위아래 비교가 차이를 찾아낼 확률. 기록이 모자라면 null.
// 확률은 '차이가 있다면'을 가정한 값이라, 모으는 도중에 보여 줘도 어느 감도가 앞서는지는 드러나지 않는다.
export function steadiness(id) {
  const my = saved.games?.[id] || {}, arms = new Map();
  for (const e of my.ladder || []) for (const slot of [1, 2]) if (e?.arms?.[slot]) {
    const key = JSON.stringify([e.sens, e.dpi, e.yaw, e.conditions, slot]);
    arms.set(key, [...(arms.get(key) || []), e.arms[slot]]);
  }
  const s = ladder.spread((my.noise || []).map(e => e?.arm).filter(Boolean), [...arms.values()]);
  if (!s) return null;
  const random = mulberry32(hashStr(id)), { minSessions, maxSessions } = ladder.rules;
  return { ...s, each: s.sd / Math.SQRT2, chances: [0.05, 0.08, 0.12].map(gain => { const p = ladder.power(s, gain, random); return { gain, first: p[minSessions], last: p[maxSessions] }; }) };
}
// 400번의 가상 실행으로 구한 값이라 5% 단위로만 적는다
export const chanceText = p => p >= 0.975 ? '95% 이상' : p < 0.05 ? '5% 미만' : `약 ${Math.round(p * 20) * 5}%`;
export function steadinessLine(id) {
  const s = steadiness(id);
  if (!s) return '';
  const last = s.chances[1].last, max = ladder.rules.maxSessions;
  return `지금까지의 기록에서 표적 하나를 맞히는 시간은 같은 감도에서도 약 ${Math.round(s.each * 100)}%씩 흩어졌습니다. 다른 감도가 정말 8% 빠르다면 ${max}번까지 모았을 때 찾아낼 확률은 ${chanceText(last)}입니다.`;
}

// 여러 날 모으는 기록을 브라우저가 공간이 모자랄 때 먼저 지우지 않게 부탁한다. 크롬 계열은 묻지 않고 정하므로 거기서만 부른다
const keepStorage = () => { if (CHROMIUM) navigator.storage?.persist?.().catch(() => {}); };

// 같은 감도 비교를 마칠 때마다 흔들림의 근거로 남긴다
export function saveControl(c) {
  const arm = ladder.control(c.blocks, c.badFrames);
  if (!arm || S.synthetic) return false;
  const mine = (saved.games ||= {})[S.game.id] ||= {};
  mine.noise = [...(mine.noise || []), { at: Date.now(), sens: c.values[0], dpi: S.dpi, yaw: S.game.yaw, conditions: ladderConditions(S.fov, S.cfg), arm }].slice(-KEEP.noise);
  store.save(saved); keepStorage();
  return true;
}

export function showLadderResult(c) {
  const g = S.game, dpi = S.dpi, base = c.values[0], fmt = v => fmtSens(g, v);
  const one = ladder.summarize(c.blocks, c.badFrames);
  const key = { sens: base, dpi, yaw: g.yaw, conditions: c.wide ? wideConditions(ladderConditions(S.fov, S.cfg), c.values) : ladderConditions(S.fov, S.cfg), ...(c.wide ? { wide: true } : {}) };
  const mine = (saved.games ||= {})[g.id] ||= {};
  const before = ladderSeries(mine.ladder, key), entry = { at: Date.now(), ...key, values: c.values, arms: one.arms };
  const series = one.status === 'ok' ? [...before, entry] : before;
  const sum = ladder.combine(series), { minSessions, maxSessions } = ladder.rules;
  const closed = one.status === 'ok' && (sum.state === 'change' || sum.state === 'keep');
  const value = sum.state === 'change' && one.status === 'ok' ? c.values[sum.winner] : base;
  if (closed) { entry.closed = sum.state; entry.chosen = value; }
  if (!S.synthetic && one.status === 'ok') {
    mine.ladder = [...(mine.ladder || []), entry].slice(-KEEP.ladder);
    mine.sens = value; store.save(saved); keepStorage();
  }
  recFinish({ blind: { mode: 'ABC', status: one.status, blocks: c.blocks, values: c.values, sum, rev: APP_REV }, rec: value === base ? null : value, set: value, confirmed: value !== base });
  const note = t => t ? `<p class="fine" id="ladderNoise">${t}</p>` : '';
  let status, reason;
  if (one.status !== 'ok') {
    status = '데이터 부족';
    reason = one.status === '화면 지연' ? '측정 중 화면이 끊겨 이번 기록은 모으지 않습니다.' : `각 구간에서 ${benchmark.blindRules.targets}개 중 ${benchmark.blindRules.minHits}개 이상 맞혀야 합니다. 이번 기록은 모으지 않습니다.`;
  } else if (sum.state === 'change') {
    status = '변경 권장';
    reason = `${sum.sessions}번 모은 결과 ${c.labels[sum.winner]}(${fmt(value)})에서 같은 표적을 평균 ${(sum.arms[sum.winner].gain * 100).toFixed(1)}% 빨리 맞혔습니다. 바꾼 뒤 며칠 써 보고 새 감도에서 다시 비교하세요.`;
  } else if (sum.state === 'keep') {
    status = '유지';
    reason = `${sum.sessions}번 모은 결과 ${c.wide ? '두 후보' : '위아래'} 어느 쪽도 지금 감도보다 뚜렷하게 빠르지 않습니다.`;
  } else {
    status = '유지'; const left = Math.max(1, minSessions - sum.sessions);
    reason = sum.state === 'collect' ? `지금까지 ${sum.sessions}번 모았습니다. ${left}번 더 재면 판정합니다. 하루에 몰아서 하기보다 다른 날에 나눠서 재세요.`
      : `${sum.sessions}번 모았지만 아직 차이가 뚜렷하지 않습니다. 최대 ${maxSessions}번까지 더 모으면 결론이 납니다.`;
  }
  S.ladderResult = { status, value, state: sum.state, sessions: sum.sessions, session: one.status };
  // 모으는 중에는 평균 차이를 미리 보여 주지 않는다. 어느 쪽이 앞서는지 알면 다음 측정이 가려지지 않는다.
  const gain = i => closed && sum.arms[i] ? `${fmtPct(sum.arms[i].gain * 100, 1)} (${fmtPct(sum.arms[i].low * 100, 1)} ~ ${fmtPct(sum.arms[i].high * 100, 1)})` : null;
  const rows = (c.wide ? [0, 1, 2] : [1, 0, 2]).filter(i => c.values[i] != null).map(i => `<tr><td>${c.labels[i]}</td><td>${fmt(c.values[i])}</td><td>${cm360(g, c.values[i], dpi).toFixed(1)} cm</td><td>${i === 0 ? '기준' : gain(i) ?? '결론이 나면 공개'}</td></tr>`).join('');
  el.resultSheet.innerHTML = `<div class="res-head"><div><p class="eyebrow">${g.name} · ${dpi} DPI · ${c.wide ? '넓은 감도 비교' : '위아래 감도 비교'}</p>
      <h2 id="ladderStatus" class="verdict" data-s="${status === '변경 권장' ? 'change' : status === '유지' ? 'keep' : 'lack'}">${status}</h2><div class="hero"><span class="num">${fmt(value)}</span></div><p class="sub">${reason}</p></div>
      <div class="kpis"><div><small>모은 측정</small><b>${sum.sessions} / ${closed ? sum.sessions : sum.sessions < minSessions ? minSessions : maxSessions}번</b></div>
      <div><small>한 바퀴(360°) 거리</small><b>${cm360(g, value, dpi).toFixed(1)} cm</b></div></div></div>
    <h3 class="sec">비교한 감도</h3>
    <div class="tbl"><table><thead><tr><th>설정</th><th>감도</th><th>한 바퀴 거리</th><th>단축한 시간 (95% 구간)</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="fine">첫 조준의 쏠림은 손이 감도에 적응하면 사라집니다. 그래서 이 비교는 같은 표적 ${2 * benchmark.blindRules.targets}개를 각 감도로 맞히는 데 걸린 시간을 봅니다. 손에 익은 지금 감도가 유리한 비교이므로, 다른 감도가 앞서면 바꿔 볼 근거가 됩니다.
    ${c.values.includes(null) ? '한쪽 감도는 잴 수 있는 범위나 연구에서 성과가 고르게 좋았던 구간을 벗어나 뺐습니다.' : ''}</p>
    ${closed ? '' : note(steadinessLine(g.id))}
    <div class="actions"><button id="btnLadderAgain" class="${closed ? 'ghost' : 'primary'}" type="button">한 번 더 비교</button><button id="btnLadderBack" class="${closed ? 'primary' : 'ghost'}" type="button">처음으로</button></div>`;
  $('btnLadderAgain').addEventListener('click', () => { el.inSens.value = value; onInput(); startRun(performance.now(), { ladder: true, ...(c.wide && !closed ? { values: c.values } : {}) }); });
  $('btnLadderBack').addEventListener('click', () => { toMenu(); el.inSens.value = value; onInput(); });
  el.result.hidden = false; el.result.scrollTop = 0;
}
