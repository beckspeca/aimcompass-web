// 8라운드 결과 화면
import { GAMES } from './games.js';
import { clamp, $ } from './util.js';
import { degPerCount, cm360, roundToStep, fmtSens, fmtPct } from './sens.js';
import { TUNE, benchmark, ladder, sensLimits, rangeText } from './analysis.js';
import { effStyleOf } from './rounds.js';
import { G, inK, S, el, store, saved } from './state.js';
import { REC, recStore, recFinish, FEEL, recSaveWhenReady } from './record.js';
import { onInput, toMenu } from './menu.js';
import { startRun } from './run.js';
import { startComparison } from './comparison.js';
import { startTrack } from './tracking-run.js';
import { envParts } from './input.js';
import { noteWord, biasWord, biasMeter } from './hud.js';
import { summarizeAimRun, renderAimDashboard, renderRadar, radarValues } from './dashboard.js';
import { ladderValuesFor, wideValuesFor } from './ladder-run.js';
import { directionNote, effectText, resultNext, verdictText } from './advice.js';
import { startPractice } from './practice.js';
import { bindShare } from './share.js';
import { KEEP } from './backup.js';
import { DIR_NAMES, directionCounts, practiceEffect, repeatedDirections, weakOnce } from './directions.js';

export function updateDecision(session) {
  const start = session.cross?.start ?? session.startSens;
  const d = benchmark.decide(session.evidence, start, session.candidate, session.blind?.winner);
  session.decision = d;
  const confirmed = d.status === '변경 권장';
  const summary = { status: d.status, reason: d.reason, rec: confirmed ? d.value : null, set: d.value, confirmed,
    candidate: session.candidate, evidence: session.evidence, blind: session.blind ?? null };
  if (session.rec) {
    if (!session.rec.end) recFinish({ ...summary, sens: session.sens, again: d.value, note: session.hist.at(-1).note });
    else { Object.assign(session.rec.end, summary, { again: d.value }); recStore.save(true); }
  }
  if (!session.synthetic && session.historyEntry) {
    const my = (saved.games ||= {})[session.game.id] ||= {};
    // 그사이 다른 창의 저장 내용을 받아 왔으면 같은 측정의 새 사본을 고친다
    const entry = my.runs?.find(r => r.at === session.historyEntry.at) ?? session.historyEntry;
    Object.assign(entry, { status: d.status, chosen: d.value, confirmed });
    my.sens = d.value;
    if (confirmed) my.last = { sens: d.value, cm: +cm360(session.game, d.value, session.dpi).toFixed(1), at: Date.now() };
    store.save(saved);
  }
  return d;
}

// 후보가 블라인드 비교에서 확인되지 않았을 때의 다음 단계. 10% 안쪽의 후보로는 크게 어긋난 감도의 시간 차이가 거의 나지 않으므로
// 쏠림을 되돌린 두 감도를 지금 감도와 가리고 비교하고, 위아래 비교와 같은 기준으로 여러 번 모아 판정한다.
const wideFor = s => s.cross || s.candidate == null || !Number.isFinite(s.evidence?.mean) ? null : wideValuesFor({ game: s.game, sens: s.startSens, dpi: s.dpi }, s.evidence.mean);
export function wideOffer(s) {
  if (!wideFor(s)) return '';
  return `<div class="nextstep"><div><b>다음 단계: 더 넓은 폭으로 비교하기</b>
      <p>쏠림은 분명했지만 후보가 지금 감도와 가까워 시간 차이가 뚜렷하지 않았습니다. 쏠림을 되돌린 두 감도까지 가리고 비교해 보세요. 다른 날에 나눠 3번 이상 모으면 판정합니다.</p></div>
      <button class="primary" type="button" data-wide>넓은 감도 비교</button></div>`;
}
export function bindWide(s) {
  el.resultSheet.querySelector('[data-wide]')?.addEventListener('click', () => {
    const values = wideFor(s);
    toMenu(); el.inSens.value = s.startSens; onInput();
    startRun(performance.now(), { ladder: true, values });
  });
}

export const plainVerdict = s => verdictText({ ...s.decision, value: fmtSens(s.game, s.decision.value), evidence: s.evidence, candidate: s.candidate, winner: s.blind?.winner, band: benchmark.band });

// 비교를 권하는 안내가 없을 때에도 다음에 할 일을 하나 보여 준다
function renderNext(d) {
  const box = $('nextPlain'), busy = !$('nextStep').hidden || $('nextWide').innerHTML || ($('nextLadder') && d.status === '유지');
  if ($('nextLadder')) $('nextLadder').hidden = d.status !== '유지';
  const here = { game: S.game, sens: d.value, dpi: S.dpi };
  const n = busy ? null : resultNext({ status: d.status, evidence: S.evidence, value: fmtSens(S.game, d.value), slow: S.jams > 0 || S.hist.some(h => h.note === 'fps'), canLadder: ladderValuesFor(here).some((v, i) => i && v != null) });
  const go = { again: ['다시 재기', () => $('btnAgain').click()], ladder: ['위아래 감도 비교', () => { el.inSens.value = d.value; onInput(); startRun(performance.now(), { ladder: true }); }],
    practice: ['자유 연습', () => { el.inSens.value = d.value; onInput(); startPractice({ ...(S.weakDir == null ? { drill: 'mix' } : { drill: 'dir', dir: S.weakDir, adapt: true }), len: 60 }); }] }[n?.act];
  box.innerHTML = !n ? '' : `<div class="nextstep"><div><b>다음에 할 일: ${n.title}</b><p>${n.body}</p></div>${go ? `<button class="primary" type="button">${go[0]}</button>` : ''}</div>`;
  if (go) box.querySelector('button').addEventListener('click', go[1]);
}

export function renderDecision() {
  const g = S.game, start = S.cross?.start ?? S.startSens, d = S.decision;
  $('decisionStatus').textContent = d.status;
  $('decisionStatus').dataset.s = d.status === '변경 권장' ? 'change' : d.status === '유지' ? 'keep' : 'lack';
  $('decisionValue').textContent = fmtSens(g, d.value);
  $('decisionReason').textContent = plainVerdict(S);
  $('decisionWhy').textContent = d.reason;
  $('decisionCm').textContent = cm360(g, d.value, S.dpi).toFixed(1) + ' cm';
  $('decisionEdpi').textContent = (S.dpi * d.value).toFixed(1);
  $('decisionChange').textContent = fmtPct((d.value / start - 1) * 100, 1);
  const retry = S.blind?.winner === '자료 부족' || S.blind?.winner === '화면 지연';   // 비교 자체가 성립하지 않았으면 다시 할 수 있다
  $('btnCompare').hidden = $('btnCross').hidden = S.candidate == null || (!!S.blind && !retry);
  if (S.cross) $('btnCross').hidden = true;
  $('nextStep').hidden = $('btnCompare').hidden;
  if (S.blind?.winner === '우열 보류' && !$('nextWide').innerHTML) { $('nextWide').innerHTML = wideOffer(S); bindWide(S); }
  $('btnTrackFromResult').textContent = '트래킹 연습 · 감도 ' + fmtSens(g, d.value);
  const slider = $('decisionSlider');
  if (slider) slider.textContent = g.uiDec != null && g.uiDec < g.dec
    ? '정밀 입력 ' + fmtSens(g, d.value) + ' · 기본 슬라이더 표시 ' + d.value.toFixed(g.uiDec) + (g.unit || '') : '';
  const conv = $('decisionConversions');
  if (conv) conv.innerHTML = GAMES.filter(o => !o.custom && o.id !== g.id).map(o => {
    const exact = degPerCount(g, d.value) / o.yaw, converted = roundToStep(o, exact);
    return `<div><span>${o.name}</span><b>${fmtSens(o, converted)}</b></div>`;
  }).join('');
  const last = $('currentHistory');
  if (last) last.textContent = fmtSens(g, d.value) + ' · ' + d.status;
  renderNext(d);
}

export function showResult() {
  const g = S.game, dpi = S.dpi, H = S.hist, cfg = S.cfg, X = S.cross;
  const observed = benchmark.assessBaseline(H, { horizontal: effStyleOf(g.style, cfg) === 'tactical' });
  S.evidence = X?.evidence ?? observed;
  S.candidate = X?.candidate ?? benchmark.candidateValue(S.startSens, S.evidence, cfg.tune, g.step, g.dec, sensLimits(g, dpi));
  if (X && (observed.status === '데이터 부족' || observed.conflict || observed.sign === -X.evidence.sign)) {
    S.evidence = { ...observed, sign: 0, reason: '후보 감도의 추가 8라운드에서 ' +
      (observed.status === '데이터 부족' ? '측정 표본이 부족했습니다.' : '조준 방향이 엇갈리거나 반대로 치우쳤습니다.') };
    S.candidate = null;
  } else if (!X && S.candidate != null && !benchmark.withinStudyRange(cm360(g, S.startSens, dpi), cm360(g, S.candidate, dpi))) {
    const { min, max } = benchmark.studyRange;
    S.evidence = { ...S.evidence, sign: 0, reason: `쏠림은 반복됐지만 후보(${fmtSens(g, S.candidate)})가 연구에서 성과가 고르게 좋았던 ${min}~${max} cm 구간에서 벗어나거나 더 멀어져 비교하지 않습니다.` };
    S.candidate = null;
  } else if (!X && S.candidate == null && S.evidence.sign) {
    S.evidence = { ...S.evidence, reason: cfg.tune === 0 ? '감도 고정 모드로 측정했습니다.' : `게임 설정 단위와 ${Math.round(benchmark.capFor(S.evidence.mean) * 100)}% 상한 안에 비교할 다른 값이 없습니다.` };
  }
  const start = X?.start ?? S.startSens;
  const my = (saved.games || {})[g.id] || {};
  const aimSummary = summarizeAimRun(H);
  const conditions = JSON.stringify([S.fov, cfg.size, cfg.dist, cfg.count, cfg.style, cfg.speed, cfg.tune, G.rawInput, inK(), S.rounds.map(r => r.n)]);
  const runs = [...(my.runs || []), {
    rev: REC.rev, firstBasis: REC.firstBasis,
    sens: S.sens, dpi, yaw: g.yaw, at: Date.now(), note: H.at(-1).note, cross: !!X, conditions,
    totalScore: aimSummary.totalScore,
    firstRate: aimSummary.totalFirstRate, firstHits: aimSummary.totFirstHits, n: aimSummary.totN, avgTime: aimSummary.totalTime,
    clickOff: aimSummary.totalOff, tp: aimSummary.totalTp,
    bias: !X && observed.interval ? +observed.mean.toFixed(4) : null,
    dirs: directionCounts(aimSummary.allTrials),
    ...(aimSummary.phases ? Object.fromEntries(['react', 'flick', 'finish'].map(k => [k, Math.round(aimSummary.phases[k])])) : {}),
  }].slice(-KEEP.runs);
  const same = runs.filter(r => r && Number.isFinite(r.sens) && r.sens > 0 && r.dpi === dpi && Math.abs(r.yaw / g.yaw - 1) < 1e-6);
  const comparable = same.filter(r => r.conditions === conditions);
  // 이번 판과 조건이 같은 최근 판을 합쳐 되풀이되는 약한 방향을 찾고, 없으면 이번 판만 본다
  const repeated = repeatedDirections(same), once = weakOnce(runs.at(-1).dirs);
  S.weakDir = (repeated.weak ?? once)?.dir ?? null;
  const effect = practiceEffect(same, saved.practice?.[g.id] || []);
  S.tendency = X ? { n: 0, sign: 0 } : ladder.tendency(comparable.filter(r => r.sens === S.startSens && Number.isFinite(r.bias)).map(r => r.bias).slice(-8), [TUNE.LO, TUNE.HI]);

  const runsHtml = `<h3 class="sec">최근 측정 · ${g.name}, ${dpi} DPI</h3>
    <div class="runs">${same.slice(-8,-1).map(r => `<span>${fmtSens(g, r.chosen ?? r.sens)} · ${['변경 권장','유지','데이터 부족'].includes(r.status) ? r.status : '이전 판 측정'}</span>`).join('')}
    <span class="now" id="currentHistory"></span><button class="ghost sm" id="btnClearRuns" type="button">기록 지우기</button></div>`;
  if (!S.synthetic) {
    saved.games = saved.games || {};
    saved.games[g.id] = { ...my, runs };
    S.historyEntry = runs.at(-1);
  }
  updateDecision(S);
  const run = S.rec;
  const recN = REC.runs.filter(r => r.end).length;
  const recHtml = !run ? '' : `<div class="recbox">
      <b>측정 기록 (자동 보관됨)</b>
      <p>방금까지 한 측정 ${recN}번의 마우스 움직임과 판정이 이 브라우저 안에 자동 보관되어 있습니다. [기록 파일 저장]을 누르면 다운로드 폴더에 파일 하나로 저장되며, 그냥 창을 닫아도 다음번에 처음 화면에서 언제든 내려받을 수 있습니다. 이 PC 밖으로는 보내지 않습니다.</p>
      <div class="feel" role="group" aria-label="마지막 라운드의 감도가 손에 어땠는지"><span>마지막 라운드의 감도가 손에는 어땠나요? (선택)</span>${FEEL.map(f => `<button type="button" class="ghost sm" data-v="${f[0]}" aria-pressed="false">${f[1]}</button>`).join('')}</div>
      <div class="recrow"><button type="button" class="ghost" id="btnRecSave">기록 파일 저장 · 측정 ${recN}번</button><span id="recMsg" role="status"></span></div>
    </div>`;

  const ev = S.evidence;
  const evidenceLine = `유효 라운드 ${ev.rounds}회 · 정지 표적 적중 ${ev.hits}개 · 두 라운드 이상 측정한 방향 ${ev.directions}/8` +
    (ev.interval ? ` · 평균 오차의 95% 추정 구간 ${ev.interval.map(v => fmtPct(v * 100, 1)).join(' ~ ')}` : '');
  const rows = H.map(h => `<tr><td>${h.round+1}. ${h.name}</td><td>${fmtSens(g, h.sens)}</td><td>${h.hits} / ${h.n}</td><td>${h.firstHits} / ${h.n}</td><td>${h.usable ? biasWord(h.bias) : '—'}</td><td>${noteWord(h)}</td></tr>`).join('');
  el.resultSheet.innerHTML = `
    <div class="res-head"><div><p class="eyebrow">${g.name} · ${dpi} DPI · ${X ? '후보 추가 측정' : '8라운드 측정'}</p>
      <h2 id="decisionStatus" class="verdict"></h2><div class="hero"><span class="num" id="decisionValue"></span><button type="button" class="ghost sm" id="btnCopy">복사</button></div>
      <p class="sub" id="decisionReason"></p><small id="decisionSlider"></small></div>
      <div class="kpis"><div><small>한 바퀴(360°) 거리</small><b id="decisionCm"></b></div>
      <div><small>DPI × 감도</small><b id="decisionEdpi"></b></div><div><small>시작 감도 대비</small><b id="decisionChange"></b></div></div></div>
    <div class="nextstep" id="nextStep"><div><b>다음 단계: 두 감도를 가리고 비교하기</b>
      <p>같은 표적 ${4 * benchmark.blindRules.targets}개로 시작 감도와 후보를 번갈아 써 봅니다. 후보가 두 번 모두 앞서면 변경을 권합니다.</p></div>
      <button class="primary" type="button" id="btnCompare">블라인드 비교 시작</button>
      <button class="ghost" type="button" id="btnCross">후보로 8라운드 더 재기</button></div>
    <div id="nextWide"></div><div id="nextPlain"></div>
    ${S.candidate == null && S.tendency.sign ? `<div class="nextstep" id="nextLadder"><div><b>작은 ${S.tendency.sign > 0 ? '지나침' : '못 미침'}이 ${S.tendency.n}번 되풀이됐습니다</b>
      <p>같은 감도로 잰 ${S.tendency.n}번의 평균은 ${fmtPct(S.tendency.mean * 100, 1)}입니다. 한 번으로는 판정하기 어려운 크기라, 위아래 감도를 가리고 비교해 ${S.tendency.sign > 0 ? '낮은' : '높은'} 감도가 더 빠른지 확인해 보세요.</p></div>
      <button class="primary" type="button" id="btnLadderFromResult">위아래 감도 비교</button></div>` : ''}
    <h3 class="sec">판정 근거</h3>
    ${biasMeter(ev.mean, ev.interval)}
    <p id="decisionWhy"></p>
    <p>${X ? '원래 시작 감도' : '시작 감도'} ${fmtSens(g,start)}${S.candidate == null ? '' : ' · 비교 후보 ' + fmtSens(g,S.candidate) + ' · 같은 쏠림 ' + ev.supporting + '방향'}</p>
    <p class="fine">${evidenceLine}</p>
    <p class="fine">${rangeText(cm360(g, start, dpi))}${S.candidate == null ? '' : ' 최근에 감도나 마우스를 바꿨다면 손이 적응하는 동안 쏠림이 크게 나옵니다. 며칠 쓴 설정에서 잰 결과일 때 후보를 비교하세요.'}</p>
    <p class="fine">${X ? '교차 확인 · 후보에서 측정한 유효 라운드 ' + observed.rounds + '회, 정지 표적 적중 ' + observed.hits + '개. ' : ''}${envParts().join(' · ')}${S.jams ? ' · 지연 표적 ' + S.jams + '개' : ''}${S.small ? ' · 작은 창에서 측정' : ''}</p>
    <div class="sec-row"><h3 class="sec">방향별 정확도</h3>
    <label class="pick">측정 구간 <select id="directionRound"><option value="">전체 라운드</option>${H.map(h => `<option value="${h.round}">${h.round+1}. ${h.name}</option>`).join('')}</select></label></div>
    <div class="radar"><div class="dash-viz" id="radarChart"></div><div><p id="radarNote">${directionNote(repeated, once)}</p>${effect ? `<p id="dirEffect">${effectText(effect)}</p>` : ''}${S.weakDir == null ? '' : `<button type="button" class="ghost" id="btnWeakDir">${DIR_NAMES[S.weakDir]} 집중 연습</button>`}<div class="tbl" id="radarTable"></div></div></div>
    <p class="fine">가운데에서 멀수록 정확합니다. 방향 이름 아래의 숫자는 첫 클릭 명중률입니다. 좌우에는 먼 표적이 많아 그래프에서 낮게 나오기 쉬우므로, 약한 방향은 크기와 거리가 비슷한 표적끼리 견줘 찾습니다. 첫 조준 정확도는 첫 움직임이 표적 자리에 얼마나 가깝게 멈췄는지이며, 움직이는 표적은 뺐습니다.</p>
    <div id="aimDash"></div>
    <details class="fold" id="foldDetail"><summary>방향별, 라운드별 기록</summary><div class="fold-body">
    <h3 class="sec">8방향 첫 조준</h3>
    <div class="compass"><div id="directionChart"></div><div id="directionTable" class="tbl"></div></div>
    <p class="fine">정지 표적의 첫 조준 오차 중앙값을 표시합니다. 양수는 지나침, 음수는 못 미침입니다. 방향별 중앙값은 유효 움직임 3개부터 표시합니다.</p>
    <h3 class="sec">라운드별 기록</h3><div class="tbl"><table><thead><tr><th>라운드</th><th>쓴 감도</th><th>명중</th><th>첫 클릭 명중</th><th>첫 움직임</th><th>관찰</th></tr></thead><tbody>${rows}</tbody></table></div>
    </div></details>
    ${runsHtml}
    ${g.custom ? '' : '<h3 class="sec">같은 회전 거리의 다른 게임 설정</h3><div class="conv" id="decisionConversions"></div>'}
    ${recHtml}
    <div class="actions"><button class="ghost" id="btnAgain" type="button">이 감도로 한 번 더</button><button class="ghost" id="btnTrackFromResult" type="button">트래킹 연습</button><button class="ghost" id="btnShare" type="button">결과 이미지 저장</button><button class="ghost" id="btnBack" type="button">처음 화면으로</button></div>`;
  if (run) {
    $('btnRecSave').addEventListener('click', () => {
      recSaveWhenReady($('recMsg'), '저장하지 못했습니다. 브라우저의 다운로드 설정을 확인해 주세요.');
    });
    const feels = [...el.resultSheet.querySelectorAll('.feel button')];
    for (const b of feels) b.addEventListener('click', () => {
      recStore.checkStale();
      run.feel = run.feel === b.dataset.v ? '' : b.dataset.v; run.feelAt = Date.now();
      for (const o of feels) o.setAttribute('aria-pressed', String(o.dataset.v === run.feel));
      if (REC.runs.includes(run)) recStore.save(true);   // 비워진 판의 느낌은 다시 보관하지 않는다
    });
  }
  const directionRound = $('directionRound');
  const drawDirections = () => {
    const trials = directionRound.value === '' ? aimSummary.allTrials : H[Number(directionRound.value)].trials;
    const profile = benchmark.directionProfile(trials);
    renderRadar($('radarChart'), profile);
    const cell = v => v == null ? '—' : v + '%';
    $('radarTable').innerHTML = `<table><thead><tr><th>표적 방향</th><th>표적 수</th><th>첫 클릭 명중</th><th>첫 조준 정확도</th><th>최종 명중</th></tr></thead><tbody>${profile.map(d => { const [hit, aim, click] = radarValues(d); return `<tr><td>${d.name}</td><td>${d.targets}</td><td>${cell(click)}</td><td>${cell(aim)}</td><td>${cell(hit)}</td></tr>`; }).join('')}</tbody></table>`;
    $('directionChart').innerHTML = directionCompass(profile);
    const rows = profile.map(d => `<tr><td>${d.name}</td><td>${d.targets}</td><td>${d.targets ? d.firstHits + ' / ' + d.targets : '—'}</td><td>${d.n}</td><td>${d.median == null ? '자료 부족' : fmtPct(d.median * 100, 1)}</td></tr>`).join('');
    $('directionTable').innerHTML = `<table><thead><tr><th>표적 방향</th><th>표적 수</th><th>첫 클릭 명중</th><th>유효 움직임</th><th>첫 조준 오차</th></tr></thead><tbody>${rows}</tbody></table>`;
  };
  directionRound.addEventListener('change', drawDirections);
  $('btnWeakDir')?.addEventListener('click', () => { const dir = S.weakDir; el.inSens.value = S.decision.value; onInput(); startPractice({ drill: 'dir', dir, len: 60, adapt: true }); });
  drawDirections();

  $('btnCompare').addEventListener('click', () => startComparison([start, S.candidate]));
  $('btnCross').addEventListener('click', () => {
    const cross = { start, candidate: S.candidate, evidence: S.evidence };
    el.inSens.value = S.candidate; onInput(); startRun(performance.now(), { cross });
  });
  if (aimSummary.totClicks) renderAimDashboard($('aimDash'), g, H, comparable, aimSummary, drill => { el.inSens.value = S.decision.value; onInput(); startPractice({ drill, len: 60 }); });
  renderDecision();
  $('btnCopy').addEventListener('click', async e => {
    const b = e.currentTarget;
    try { await navigator.clipboard.writeText(String(S.decision.value)); b.textContent = '복사됨'; }
    catch { b.textContent = '숫자를 직접 복사해 주세요'; }
  });
  $('btnAgain').addEventListener('click', () => { el.inSens.value = S.decision.value; onInput(); startRun(); });
  $('btnLadderFromResult')?.addEventListener('click', () => { el.inSens.value = S.decision.value; onInput(); startRun(performance.now(), { ladder: true }); });
  bindShare($('btnShare'), () => ({ eyebrow: `${g.name} · 8라운드 측정`, value: fmtSens(g, S.decision.value), caption: `감도 판정 · ${S.decision.status}`, accent: g.color,
    stats: [['한 바퀴 거리', cm360(g, S.decision.value, dpi).toFixed(1) + ' cm'], ['마우스', dpi + ' DPI'], ['첫 클릭 명중률', aimSummary.totalFirstRate + '%'], ['명중 시간', aimSummary.totalTime ? (aimSummary.totalTime / 1000).toFixed(2) + '초' : '-'], ['에임 점수', aimSummary.totalScore + '점']] }));
  $('btnBack').addEventListener('click', () => { const v = S.decision.value; toMenu(); el.inSens.value = v; onInput(); });
  $('btnTrackFromResult').addEventListener('click', () => startTrack({ keep: true, sens: S.decision.value }));
  const clr = $('btnClearRuns');
  if (clr) clr.addEventListener('click', () => {
    if (!S.synthetic && saved.games?.[g.id]) { saved.games[g.id].runs = []; store.save(saved); }
    const box = clr.parentNode;
    if (box.nextElementSibling && box.nextElementSibling.classList.contains('fine')) box.nextElementSibling.remove();
    box.innerHTML = '<span>기록을 지웠습니다</span>';
  });
  el.result.hidden = false; el.result.scrollTop = 0;
}

// 방향마다 표적 자리(점선 원)를 기준으로 첫 조준이 어디서 멈췄는지 그린다. 표에 같은 값이 있어 그림은 보조로만 쓴다
function directionCompass(profile) {
  const W = 310, C = W / 2, R = 84, LIM = 0.4, [lo, hi] = benchmark.band;
  const ring = (r, extra) => `<circle cx="${C}" cy="${C}" r="${r.toFixed(1)}" fill="none" ${extra}/>`;
  const marks = profile.map((d, i) => {
    const a = i * Math.PI / 4, ux = Math.cos(a), uy = -Math.sin(a), at = r => `${(C + ux * r).toFixed(1)} ${(C + uy * r).toFixed(1)}`;
    const spoke = `<path d="M${at(12)} L${at(R)}" stroke="var(--grid)" stroke-width="1"/>`;
    const label = `<text x="${(C + ux * 137).toFixed(1)}" y="${(C + uy * 137 + 4).toFixed(1)}" text-anchor="middle" font-size="11" fill="var(--text-secondary)">${d.median == null ? '–' : fmtPct(d.median * 100, 0)}</text>`;
    if (d.median == null) return spoke + label;
    const end = R * (1 + clamp(d.median, -LIM, LIM)), color = d.median > hi ? 'var(--over)' : d.median < lo ? 'var(--under)' : 'var(--text-primary)';
    return `${spoke}<g><title>${d.name}: ${fmtPct(d.median * 100, 1)} (움직임 ${d.n}개)</title><path d="M${at(R)} L${at(end)}" stroke="${color}" stroke-width="4"/><circle cx="${(C + ux * end).toFixed(1)}" cy="${(C + uy * end).toFixed(1)}" r="5" fill="${color}" stroke="var(--surface-1)" stroke-width="2"/></g>${label}`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${W}" role="img" aria-label="8방향 첫 조준 오차. 자세한 값은 옆의 표에 있습니다.">
    ${ring(R * (1 + (lo + hi) / 2), `stroke="var(--band)" stroke-width="${(R * (hi - lo)).toFixed(1)}"`)}${ring(R, 'stroke="rgba(255,255,255,.45)" stroke-dasharray="2 4"')}
    <path d="M${C - 5} ${C}h10M${C} ${C - 5}v10" stroke="var(--text-secondary)" stroke-width="1.5"/>${marks}</svg>
    <div class="dash-legend"><span><i style="background:var(--over)"></i>지나침</span><span><i style="background:var(--under)"></i>못 미침</span><span><i style="background:var(--text-primary)"></i>허용 범위 안</span></div>`;
}
