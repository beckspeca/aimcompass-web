// 위아래 감도 비교의 진행과 결과
import { $ } from './util.js';
import { cm360, fmtSens, fmtPct } from './sens.js';
import { benchmark, ladder, sensLimits } from './analysis.js';
import { G, S, APP_REV, el, store, saved, CHROMIUM } from './state.js';
import { recFinish } from './record.js';
import { onInput, toMenu } from './menu.js';
import { startRun } from './run.js';

// 지금 감도와 그 10% 아래·위를 가리고 번갈아 쓴다. 같은 조건으로 잰 기록을 모아 세 번째부터 판정한다.
export function ladderValuesFor({ game, sens, dpi }) {
  const [lo, hi] = sensLimits(game, dpi), cm = x => cm360(game, x, dpi);
  return ladder.values(sens, game.step, game.dec, x => x >= lo && x <= hi && benchmark.withinStudyRange(cm(sens), cm(x)));
}
// 처음 화면에서는 마우스 고정 전이라 원래 값을 받는지 아직 모른다. 그때는 이 브라우저에서 예상되는 값으로 본다
export function ladderConditions(fov, cfg) {
  const raw = G.rawInput ?? CHROMIUM;
  return JSON.stringify([fov, cfg.size, cfg.dist, cfg.speed, raw, raw ? 1 : G.inScale]);
}

// 같은 감도와 조건으로 잰, 아직 결론이 나지 않은 묶음
export function ladderSeries(list, key) {
  const same = (Array.isArray(list) ? list : []).filter(e => e && e.arms && ['sens', 'dpi', 'yaw', 'conditions'].every(k => e[k] === key[k]));
  return same.slice(same.findLastIndex(e => e.closed) + 1);
}

export function showLadderResult(c) {
  const g = S.game, dpi = S.dpi, base = c.values[0], fmt = v => fmtSens(g, v);
  const one = ladder.summarize(c.blocks, c.badFrames);
  const key = { sens: base, dpi, yaw: g.yaw, conditions: ladderConditions(S.fov, S.cfg) };
  const mine = (saved.games ||= {})[g.id] ||= {};
  const before = ladderSeries(mine.ladder, key), entry = { at: Date.now(), ...key, values: c.values, arms: one.arms };
  const series = one.status === 'ok' ? [...before, entry] : before;
  const sum = ladder.combine(series), { minSessions, maxSessions } = ladder.rules;
  const closed = one.status === 'ok' && (sum.state === 'change' || sum.state === 'keep');
  const value = sum.state === 'change' && one.status === 'ok' ? c.values[sum.winner] : base;
  if (closed) entry.closed = sum.state;
  if (!S.synthetic && one.status === 'ok') {
    mine.ladder = [...(mine.ladder || []), entry].slice(-24);
    mine.sens = value; store.save(saved);
  }
  recFinish({ blind: { mode: 'ABC', status: one.status, blocks: c.blocks, values: c.values, sum, rev: APP_REV }, rec: value === base ? null : value, set: value, confirmed: value !== base });
  let status, reason;
  if (one.status !== 'ok') {
    status = '데이터 부족';
    reason = one.status === '화면 지연' ? '측정 중 화면이 끊겨 이번 기록은 모으지 않습니다.' : `각 구간에서 ${benchmark.blindRules.targets}개 중 ${benchmark.blindRules.minHits}개 이상 맞혀야 합니다. 이번 기록은 모으지 않습니다.`;
  } else if (sum.state === 'change') {
    status = '변경 권장';
    reason = `${sum.sessions}번 모은 결과 ${c.labels[sum.winner]}(${fmt(value)})에서 같은 표적을 평균 ${(sum.arms[sum.winner].gain * 100).toFixed(1)}% 빨리 맞혔습니다. 바꾼 뒤 며칠 써 보고 새 감도에서 다시 비교하세요.`;
  } else if (sum.state === 'keep') {
    status = '유지';
    reason = `${sum.sessions}번 모은 결과 위아래 어느 쪽도 지금 감도보다 뚜렷하게 빠르지 않습니다.`;
  } else {
    status = '유지'; const left = Math.max(1, minSessions - sum.sessions);
    reason = sum.state === 'collect' ? `지금까지 ${sum.sessions}번 모았습니다. ${left}번 더 재면 판정합니다. 하루에 몰아서 하기보다 다른 날에 나눠서 재세요.`
      : `${sum.sessions}번 모았지만 아직 차이가 뚜렷하지 않습니다. 최대 ${maxSessions}번까지 더 모으면 결론이 납니다.`;
  }
  S.ladderResult = { status, value, state: sum.state, sessions: sum.sessions, session: one.status };
  // 모으는 중에는 평균 차이를 미리 보여 주지 않는다. 어느 쪽이 앞서는지 알면 다음 측정이 가려지지 않는다.
  const gain = i => closed && sum.arms[i] ? `${fmtPct(sum.arms[i].gain * 100, 1)} (${fmtPct(sum.arms[i].low * 100, 1)} ~ ${fmtPct(sum.arms[i].high * 100, 1)})` : null;
  const rows = [1, 0, 2].filter(i => c.values[i] != null).map(i => `<tr><td>${c.labels[i]}</td><td>${fmt(c.values[i])}</td><td>${cm360(g, c.values[i], dpi).toFixed(1)} cm</td><td>${i === 0 ? '기준' : gain(i) ?? '결론이 나면 공개'}</td></tr>`).join('');
  el.resultSheet.innerHTML = `<div class="res-head"><div><p class="eyebrow">${g.name} · ${dpi} DPI · 위아래 감도 비교</p>
      <h2 id="ladderStatus" class="verdict" data-s="${status === '변경 권장' ? 'change' : status === '유지' ? 'keep' : 'lack'}">${status}</h2><div class="hero"><span class="num">${fmt(value)}</span></div><p class="sub">${reason}</p></div>
      <div class="kpis"><div><small>모은 측정</small><b>${sum.sessions} / ${closed ? sum.sessions : sum.sessions < minSessions ? minSessions : maxSessions}번</b></div>
      <div><small>한 바퀴(360°) 거리</small><b>${cm360(g, value, dpi).toFixed(1)} cm</b></div></div></div>
    <h3 class="sec">비교한 감도</h3>
    <div class="tbl"><table><thead><tr><th>설정</th><th>감도</th><th>한 바퀴 거리</th><th>단축한 시간 (95% 구간)</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="fine">첫 조준의 쏠림은 손이 감도에 적응하면 사라집니다. 그래서 이 비교는 같은 표적 ${2 * benchmark.blindRules.targets}개를 각 감도로 맞히는 데 걸린 시간을 봅니다. 손에 익은 지금 감도가 유리한 비교이므로, 다른 감도가 앞서면 바꿔 볼 근거가 됩니다.
    ${c.values.includes(null) ? '한쪽 감도는 잴 수 있는 범위나 연구에서 성과가 고르게 좋았던 구간을 벗어나 뺐습니다.' : ''}</p>
    <div class="actions"><button id="btnLadderAgain" class="${closed ? 'ghost' : 'primary'}" type="button">한 번 더 비교</button><button id="btnLadderBack" class="${closed ? 'primary' : 'ghost'}" type="button">처음으로</button></div>`;
  $('btnLadderAgain').addEventListener('click', () => { el.inSens.value = value; onInput(); startRun(performance.now(), { ladder: true }); });
  $('btnLadderBack').addEventListener('click', () => { toMenu(); el.inSens.value = value; onInput(); });
  el.result.hidden = false; el.result.scrollTop = 0;
}
