// 기록 추이: 브라우저에 보관한 지난 측정과 연습을 게임별로 모아 본다
import { $ } from './util.js';
import { fmtSens } from './sens.js';
import { GAMES, gameById } from './games.js';
import { setPhase } from './engine.js';
import { G, el, saved } from './state.js';
import { toMenu } from './menu.js';
import { plotLines } from './dashboard.js';
import { DRILLS } from './practice.js';

const day = at => at ? new Date(at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) : '-';
const BLUE = '#338ced', GREEN = '#1baf7a', ORANGE = '#c98500';
const secs = ms => Number.isFinite(ms) && ms > 0 ? (ms / 1000).toFixed(2) + '초' : '-';
const table = (heads, rows) => `<div class="tbl"><table><thead><tr>${heads.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
// 마지막 기록과 조건이 같은 것만 한 선으로 잇는다. 조건이 다르면 오르내림이 실력의 변화가 아니다
const sameAsLast = (list, keys) => list.filter(h => keys.every(k => h[k] === list[list.length - 1][k]));

export function historyData(id) {
  const ok = x => Array.isArray(x) ? x.filter(h => h && typeof h === 'object') : [];
  return { runs: ok(saved.games?.[id]?.runs).filter(r => r.sens > 0), track: ok(saved.track?.[id]).filter(h => typeof h.on === 'number'), practice: ok(saved.practice?.[id]) };
}
const countOf = id => { const h = historyData(id); return h.runs.length + h.track.length + h.practice.length; };

export function showHistory(id = G.gameId, exact = false) {
  if (!exact && !countOf(id)) id = GAMES.find(g => countOf(g.id))?.id ?? id;
  const g = gameById(id), { runs, track, practice } = historyData(id), sens = h => `${fmtSens(g, h.sens)} · ${h.dpi} DPI`;
  setPhase('result', performance.now());
  el.menu.hidden = true;
  const blocks = [];
  if (runs.length) blocks.push(`<h3 class="sec">감도 측정 · ${runs.length}번</h3><div class="dash-viz" id="histRuns"></div>
    ${table(['날짜', '감도', '판정', '에임 점수', '첫 클릭 명중', '명중 시간'], runs.slice(-10).reverse().map(r => [day(r.at), sens({ ...r, sens: r.chosen ?? r.sens }), r.status ?? '-', r.aimScore ?? '-', Number.isFinite(r.firstRate) ? r.firstRate + '%' : '-', secs(r.avgTime)]))}`);
  if (track.length) blocks.push(`<h3 class="sec">트래킹 연습 · ${track.length}번</h3><div class="dash-viz" id="histTrack"></div>`);
  if (practice.length) blocks.push(`<div class="sec-row"><h3 class="sec">자유 연습 · ${practice.length}번</h3><label class="pick">과제 <select id="histDrill">${DRILLS.filter(d => practice.some(h => h.drill === d.id)).map(d => `<option value="${d.id}">${d.name}</option>`).join('')}</select></label></div>
    <div class="hist-pair"><div class="dash-viz" id="histFirst"></div><div class="dash-viz" id="histTime"></div></div>`);
  el.resultSheet.innerHTML = `<div class="sec-row"><h2 id="histTitle">기록 추이</h2><label class="pick">게임 <select id="histGame">${GAMES.map(x => `<option value="${x.id}"${x.id === id ? ' selected' : ''}>${x.name}${countOf(x.id) ? ` (${countOf(x.id)})` : ''}</option>`).join('')}</select></label></div>
    ${blocks.join('') || `<p class="sub">아직 ${g.name} 기록이 없습니다. 측정이나 연습을 마치면 여기에 쌓입니다.</p>`}
    ${blocks.length ? '<p class="fine">그래프는 마지막 기록과 감도, DPI, 과녁 설정이 같은 기록만 잇습니다. 기록은 이 브라우저에만 보관하며, 오래된 것부터 지워집니다.</p>' : ''}
    <div class="actions"><button type="button" class="primary" id="btnHistBack">처음으로</button></div>`;
  $('histGame').addEventListener('change', e => { G.gameId = e.target.value; showHistoryFor(e.target.value); });
  $('btnHistBack').addEventListener('click', () => { toMenu(); $('btnHistory').focus(); });

  if (runs.length) {
    const same = sameAsLast(runs, ['sens', 'dpi', 'yaw', 'conditions', 'firstBasis']);
    plotLines($('histRuns'), { title: `에임 점수와 첫 클릭 명중률 · 감도 ${sens(same[0])}`, cap: `조건이 같은 ${same.length}번입니다.`, yUnit: '', lo: 0, hi: 100, stepY: 25,
      pts: same.map((r, i) => ({ label: `${i + 1}`, s1: r.aimScore ?? r.totalScore, s2: r.firstRate, tip: `<b>${day(r.at)}</b><span>에임 점수 ${r.aimScore ?? r.totalScore ?? '-'}</span><span>첫 클릭 명중 ${r.firstRate ?? '-'}%</span><span>명중 시간 ${secs(r.avgTime)}</span>` })),
      series: [{ key: 's1', name: '에임 점수', color: GREEN }, { key: 's2', name: '첫 클릭 명중률 (%)', color: BLUE }] });
  }
  if (track.length) {
    const same = sameAsLast(track, ['sens', 'dpi', 'yaw', 'fov', 'rad', 'inputScale', 'raw']);
    plotLines($('histTrack'), { title: `표적 위에 머문 시간 · 감도 ${sens(same[0])}`, cap: `조건이 같은 ${same.length}번입니다. 높을수록 표적을 오래 따라갔습니다.`, yUnit: '%', lo: 0, hi: 100, stepY: 25,
      pts: same.map((h, i) => ({ label: `${i + 1}`, s1: h.on, tip: `<b>${day(h.at)}</b><span>표적 위 ${h.on}%</span><span>중심 거리 반지름의 ${h.off}%</span>` })), series: [{ key: 's1', name: '표적 위 시간', color: GREEN }] });
  }
  if (practice.length) {
    const draw = () => {
      const same = sameAsLast(practice.filter(h => h.drill === $('histDrill').value), ['sens', 'dpi', 'yaw', 'cfg']);
      const tip = h => `<b>${day(h.at)}</b><span>첫 클릭 명중 ${h.first}% · 표적 ${h.n}개</span><span>명중 시간 ${secs(h.ms)}</span>`, cap = `감도 ${sens(same[0])} · 조건이 같은 ${same.length}번`;
      plotLines($('histFirst'), { title: '첫 클릭 명중률', cap, yUnit: '%', lo: 0, hi: 100, stepY: 25, pts: same.map((h, i) => ({ label: `${i + 1}`, s1: h.first, tip: tip(h) })), series: [{ key: 's1', name: '첫 클릭 명중률', color: BLUE }] });
      const top = Math.max(500, ...same.map(h => h.ms || 0)), stepY = top > 1600 ? 1000 : top > 800 ? 500 : 250;
      plotLines($('histTime'), { title: '평균 명중 시간', cap: '낮을수록 빠릅니다.', yUnit: 'ms', lo: 0, hi: Math.ceil(top * 1.1 / stepY) * stepY, stepY, pts: same.map((h, i) => ({ label: `${i + 1}`, s1: h.ms || null, tip: tip(h) })), series: [{ key: 's1', name: '평균 명중 시간', color: ORANGE }] });
    };
    $('histDrill').value = practice[practice.length - 1].drill;
    $('histDrill').addEventListener('change', draw);
    draw();
  }
  el.result.hidden = false; el.result.scrollTop = 0;
}
// 고른 게임에 기록이 없어도 다른 게임으로 넘기지 않고 비어 있다고 알린다
function showHistoryFor(id) { showHistory(id, true); $('histGame').focus(); }
