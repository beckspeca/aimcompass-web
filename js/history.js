// 기록 추이: 브라우저에 보관한 지난 측정과 연습을 게임별로 모아 본다
import { $ } from './util.js';
import { ladder } from './analysis.js';
import { fmtSens } from './sens.js';
import { GAMES, gameById } from './games.js';
import { setPhase } from './engine.js';
import { G, el, saved, store, APP_REV } from './state.js';
import { applyCfgToDom, syncCfgUI, toMenu } from './menu.js';
import { chanceText, ladderGroups, steadiness } from './ladder-run.js';
import { makeBackup, mergeBackup, readBackup } from './backup.js';
import { saveFile } from './record.js';
import { plotLines } from './dashboard.js';
import { DRILLS } from './practice.js';
import { DIR_NAMES, practiceEffect, repeatedDirections } from './directions.js';
import { directionNote, effectText } from './advice.js';

const day = at => at ? new Date(at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) : '-';
const BLUE = '#338ced', GREEN = '#1baf7a', ORANGE = '#c98500';
const secs = ms => Number.isFinite(ms) && ms > 0 ? (ms / 1000).toFixed(2) + '초' : '-';
const table = (heads, rows) => `<div class="tbl"><table><thead><tr>${heads.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
// 마지막 기록과 조건이 같은 것만 한 선으로 잇는다. 조건이 다르면 오르내림이 실력의 변화가 아니다
const sameAsLast = (list, keys) => list.filter(h => keys.every(k => h[k] === list[list.length - 1][k]));

export function historyData(id) {
  const ok = x => Array.isArray(x) ? x.filter(h => h && typeof h === 'object') : [];
  return { runs: ok(saved.games?.[id]?.runs).filter(r => r.sens > 0), track: ok(saved.track?.[id]).filter(h => typeof h.on === 'number'), practice: ok(saved.practice?.[id]).filter(h => DRILLS.some(d => d.id === h.drill)),
    ladder: ladderGroups(saved.games?.[id]?.ladder), noise: ok(saved.games?.[id]?.noise) };
}
const countOf = id => { const h = historyData(id); return h.runs.length + h.track.length + h.practice.length + h.noise.length + h.ladder.reduce((n, s) => n + s.entries.length, 0); };

const SHOWN = { collect: '모으는 중', more: '더 모으는 중', keep: '유지', change: '변경 권장' };
// 결론이 나지 않은 묶음은 몇 번 모았는지만 적는다. 어느 쪽이 앞서는지는 마지막까지 가린다
function ladderBlock(g, groups, steady) {
  const { minSessions, maxSessions } = ladder.rules;
  const rows = groups.slice(0, 8).map(s => {
    const n = s.entries.length, state = s.closed ?? (n < minSessions ? 'collect' : 'more');
    return [day(s.at), s.wide ? '넓게' : '±10%', `${fmtSens(g, s.sens)} · ${s.dpi} DPI`, s.closed ? `${n}번` : `${n} / ${n < minSessions ? minSessions : maxSessions}번`, state === 'change' ? `${SHOWN.change} · ${fmtSens(g, s.chosen)}` : SHOWN[state]];
  });
  return `<h3 class="sec">위아래 감도 비교와 내 손의 흔들림</h3>${rows.length ? table(['마지막 측정', '폭', '지금 감도', '모은 횟수', '판정'], rows) : ''}
    ${steady ? `<p id="histSteady">표적 하나를 맞히는 시간은 같은 감도에서도 약 <b>${Math.round(steady.each * 100)}%</b>씩 흩어졌습니다 (같은 표적 ${steady.pairs}쌍 기준). 다른 감도가 정말 더 빠를 때 위아래 감도 비교가 찾아낼 확률은 다음과 같습니다.</p>
    ${table(['실제 차이', `${minSessions}번 모았을 때`, `${maxSessions}번까지 모았을 때`], steady.chances.map(c => [`${Math.round(c.gain * 100)}% 빠름`, chanceText(c.first), chanceText(c.last)]))}
    <p class="fine">내 기록의 흔들림으로 판정을 400번 돌려 본 추정입니다. 확률이 낮으면 유지로 끝나도 차이가 없다는 뜻은 아닙니다.</p>`
    : '<p class="fine">위아래 감도 비교 한 번 또는 측정 편차 확인 두 번을 마치면, 내 손이 얼마나 흔들리는지와 비교가 차이를 찾아낼 확률을 알려 드립니다.</p>'}`;
}

// 조건이 같은 최근 판을 합친 방향별 첫 클릭 명중. 한 번도 나오지 않은 방향은 빈칸으로 둔다
function directionBlock(runs, practice) {
  const got = repeatedDirections(runs), effect = practiceEffect(runs, practice);
  if (!got.runs) return '';
  const gap = d => d.gap == null || d.n < 8 ? '자료 부족' : `${d.gap > 0 ? '+' : ''}${Math.round(d.gap * 100) || 0}%p`;
  return `<h3 class="sec">방향별 첫 클릭 명중 · 최근 ${got.runs}판</h3><p id="histDirNote">${directionNote(got, null)}</p>${effect ? `<p>${effectText(effect)}</p>` : ''}
    ${table(['표적 방향', '표적 수', '첫 클릭 명중', '다른 방향과 차이'], got.stats.map(d => [d.name, d.n, d.n < 3 ? '—' : Math.round(d.rate * 100) + '%', gap(d)]))}
    <p class="fine">차이는 크기와 거리가 비슷한 표적끼리 견준 값입니다.</p>`;
}

export function showHistory(id = G.gameId, exact = false, msg = '') {
  if (!exact && !countOf(id)) id = GAMES.find(g => countOf(g.id))?.id ?? id;
  const g = gameById(id), { runs, track, practice, ladder: series, noise } = historyData(id), sens = h => `${fmtSens(g, h.sens)} · ${h.dpi} DPI`;
  setPhase('result', performance.now());
  el.menu.hidden = true;
  const blocks = [];
  if (runs.length) blocks.push(`<h3 class="sec">감도 측정 · ${runs.length}번</h3><div class="dash-viz" id="histRuns"></div>
    ${table(['날짜', '감도', '판정', '에임 점수', '첫 클릭 명중', '명중 시간'], runs.slice(-10).reverse().map(r => [day(r.at), sens({ ...r, sens: r.chosen ?? r.sens }), r.status ?? '-', r.totalScore ?? '-', Number.isFinite(r.firstRate) ? r.firstRate + '%' : '-', secs(r.avgTime)]))}`);
  if (runs.length) blocks.push(directionBlock(runs, practice));
  if (series.length || noise.length) blocks.push(ladderBlock(g, series, steadiness(id)));
  if (track.length) blocks.push(`<h3 class="sec">트래킹 연습 · ${track.length}번</h3><div class="dash-viz" id="histTrack"></div>`);
  if (practice.length) blocks.push(`<div class="sec-row"><h3 class="sec">자유 연습 · ${practice.length}번</h3><label class="pick">과제 <select id="histDrill">${DRILLS.filter(d => practice.some(h => h.drill === d.id)).map(d => `<option value="${d.id}">${d.name}</option>`).join('')}</select></label></div>
    <div class="hist-pair"><div class="dash-viz" id="histFirst"></div><div class="dash-viz" id="histTime"></div></div>`);
  el.resultSheet.innerHTML = `<div class="sec-row"><h2 id="histTitle">기록 추이</h2><label class="pick">게임 <select id="histGame">${GAMES.map(x => `<option value="${x.id}"${x.id === id ? ' selected' : ''}>${x.name}${countOf(x.id) ? ` (${countOf(x.id)})` : ''}</option>`).join('')}</select></label></div>
    ${blocks.join('') || `<p class="sub">아직 ${g.name} 기록이 없습니다. 측정이나 연습을 마치면 여기에 쌓입니다.</p>`}
    ${blocks.length ? '<p class="fine">그래프는 마지막 기록과 감도, DPI, 과녁 설정이 같은 기록만 잇습니다. 기록은 이 브라우저에만 보관하며, 오래된 것부터 지워집니다.</p>' : ''}
    <div class="recbox"><b>기록 백업</b>
      <p>모든 게임의 측정, 비교, 연습 기록과 감도 설정을 파일 하나로 저장합니다. 다른 PC나 브라우저에서 불러오면 그곳의 기록에 더해지고, 이미 있는 기록과 설정은 바뀌지 않습니다. 파일은 이 PC에만 저장합니다.</p>
      <div class="recrow"><button type="button" class="ghost sm" id="btnBackupSave">백업 파일 저장</button><button type="button" class="ghost sm" id="btnBackupLoad">백업 파일 불러오기</button>
      <input type="file" id="backupFile" accept=".json,application/json" hidden><span id="backupMsg" role="status">${msg}</span></div></div>
    <div class="actions"><button type="button" class="primary" id="btnHistBack">처음으로</button></div>`;
  $('histGame').addEventListener('change', e => { G.gameId = e.target.value; showHistoryFor(e.target.value); });
  $('btnBackupSave').disabled = !GAMES.some(x => countOf(x.id));
  $('btnBackupSave').addEventListener('click', () => { $('backupMsg').textContent = `저장했습니다 · ${saveFile('백업', makeBackup(saved, APP_REV))}`; });
  $('btnBackupLoad').addEventListener('click', () => $('backupFile').click());
  $('backupFile').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) loadBackup(f, id); });
  $('btnHistBack').addEventListener('click', () => { toMenu(); $('btnHistory').focus(); });

  if (runs.length) {
    const same = sameAsLast(runs, ['sens', 'dpi', 'yaw', 'conditions', 'firstBasis']);
    plotLines($('histRuns'), { title: `에임 점수와 첫 클릭 명중률 · 감도 ${sens(same[0])}`, cap: `조건이 같은 ${same.length}번입니다.`, yUnit: '', lo: 0, hi: 100, stepY: 25,
      pts: same.map((r, i) => ({ label: `${i + 1}`, s1: r.totalScore, s2: r.firstRate, tip: `<b>${day(r.at)}</b><span>에임 점수 ${r.totalScore ?? '-'}</span><span>첫 클릭 명중 ${r.firstRate ?? '-'}%</span><span>명중 시간 ${secs(r.avgTime)}</span>` })),
      series: [{ key: 's1', name: '에임 점수', color: GREEN }, { key: 's2', name: '첫 클릭 명중률 (%)', color: BLUE }] });
  }
  if (track.length) {
    const same = sameAsLast(track, ['sens', 'dpi', 'yaw', 'fov', 'rad', 'inputScale', 'raw']);
    plotLines($('histTrack'), { title: `표적 위에 머문 시간 · 감도 ${sens(same[0])}`, cap: `조건이 같은 ${same.length}번입니다. 높을수록 표적을 오래 따라갔습니다.`, yUnit: '%', lo: 0, hi: 100, stepY: 25,
      pts: same.map((h, i) => ({ label: `${i + 1}`, s1: h.on, tip: `<b>${day(h.at)}</b><span>표적 위 ${h.on}%</span><span>중심 거리 반지름의 ${h.off}%</span>` })), series: [{ key: 's1', name: '표적 위 시간', color: GREEN }] });
  }
  if (practice.length) {
    const draw = () => {
      const same = sameAsLast(practice.filter(h => h.drill === $('histDrill').value), ['sens', 'dpi', 'yaw', 'cfg', 'dir', 'adapt']);
      const tip = h => `<b>${day(h.at)}</b><span>${h.adapt ? `표적 크기 ${h.size}%` : `첫 클릭 명중 ${h.first}%`} · 표적 ${h.n}개</span><span>명중 시간 ${secs(h.ms)}</span>`, cap = `${same[0].dir == null ? '' : DIR_NAMES[same[0].dir] + ' 표적 · '}감도 ${sens(same[0])} · 조건이 같은 ${same.length}번`;
      if (same[0].adapt) plotLines($('histFirst'), { title: '열에 일곱쯤 맞히는 표적 크기', cap: `${cap}. 작을수록 좋습니다.`, yUnit: '%', lo: 0, hi: Math.ceil(Math.max(120, ...same.map(h => h.size || 0)) / 40) * 40, stepY: 40, pts: same.map((h, i) => ({ label: `${i + 1}`, s1: h.size, tip: tip(h) })), series: [{ key: 's1', name: '표적 크기', color: BLUE }] });
      else plotLines($('histFirst'), { title: '첫 클릭 명중률', cap, yUnit: '%', lo: 0, hi: 100, stepY: 25, pts: same.map((h, i) => ({ label: `${i + 1}`, s1: h.first, tip: tip(h) })), series: [{ key: 's1', name: '첫 클릭 명중률', color: BLUE }] });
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

async function loadBackup(file, id) {
  const say = t => { if ($('backupMsg')) $('backupMsg').textContent = t; };
  const first = saved.gameId == null;
  let got;
  try {
    if (file.size > 5e6) throw new Error('파일이 너무 큽니다. 이 화면에서 저장한 백업 파일을 골라 주세요.');
    got = mergeBackup(saved, readBackup(await file.text()));
  } catch (e) { say(e.message || '파일을 읽지 못했습니다.'); return; }
  store.save(saved);
  // 처음 쓰는 브라우저라면 백업의 설정으로 채워졌을 수 있다. 처음 화면의 입력 칸도 맞춘다
  if (saved.dpi) el.inDpi.value = saved.dpi;
  if (first && saved.gameId) G.gameId = id = saved.gameId;
  if (saved.cfg) { applyCfgToDom(saved.cfg); syncCfgUI(false); }
  const kept = JSON.stringify(store.load()) === JSON.stringify(saved);
  const text = `${got.added ? `기록 ${got.added}개를 더했습니다.` : '새로 더할 기록이 없습니다.'}${got.kept ? ` 이미 있거나 보관 개수를 넘는 ${got.kept}개는 건너뛰었습니다.` : ''}${kept ? '' : ' 다만 브라우저가 저장을 막아 이 창을 닫으면 사라집니다.'}`;
  if ($('backupMsg')) showHistory(id, false, text);   // 읽는 사이 다른 화면으로 갔으면 그대로 둔다
  $('btnBackupLoad')?.focus();
}
