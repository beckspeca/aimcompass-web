// 블라인드 비교와 같은 감도 비교
import { RAD, $ } from './util.js';
import { fmtSens } from './sens.js';
import { TUNE, benchmark, ladder, analyzeRound } from './analysis.js';
import { camera, hideTargets, setPhase } from './engine.js';
import { sfx } from './sound.js';
import { S, setS, APP_REV, el } from './state.js';
import { recRoundEnd, recFinish, recSaveWhenReady } from './record.js';
import { toMenu } from './menu.js';
import { setSens } from './run.js';
import { showLadderResult, saveControl, steadinessLine } from './ladder-run.js';
import { requestLock } from './input.js';
import { updateHud } from './hud.js';
import { plainVerdict, updateDecision, renderDecision, wideOffer, bindWide } from './result.js';

function comparisonCard() {
  const total = S.rounds.length;
  el.card.innerHTML = `<p class="eyebrow">${S.comparison.wide ? '넓은 감도 비교' : S.comparison.ladder ? '위아래 감도 비교' : '감도 비교'} · ${S.round + 1} / ${total}</p>
    <h3>8방향 표적 ${S.rounds[S.round].n}개를 맞혀 주세요</h3>
    <p class="stat">매번 조준점은 가운데에서 시작합니다. 평소 속도로 정확하게 맞히세요. 사용한 감도는 ${total === 4 ? '네' : '여섯'} 구간이 모두 끝나면 공개됩니다.</p>
    <p class="go">마우스 왼쪽 단추를 누르면 시작합니다</p>`;
  el.card.hidden = false;
}

export function startComparison(values, { control = false, ladder: isLadder = false, wide = false } = {}) {
  const parent = S, page = document.createDocumentFragment(), standalone = control || isLadder;
  if (!standalone) page.append(...el.resultSheet.childNodes);
  const labels = wide ? ['지금 감도', '가까운 후보', '먼 후보'] : isLadder ? ['지금 감도', '낮은 감도', '높은 감도'] : control ? ['설정 A', '설정 B'] : ['시작 감도', '비교 후보'];
  const halfV = camera.fov / 2, halfH = Math.atan(Math.tan(halfV * RAD) * camera.aspect) / RAD;
  const distance = Math.min(12 * parent.cfg.dist, halfH * 0.65, halfV * 0.65);
  const rounds = (isLadder ? ladder.plan : benchmark.comparisonPlan)(values, distance, parent.cfg.size, Math.round(3000 / parent.cfg.speed));
  setS({ ...parent, rec: standalone ? parent.rec : null, cross: null, hist: [], R: null, round: 0, rounds, yaw: 0, pitch: 12,
    jams: 0, fps: { n: 0, sum: 0 }, comparison: { parent, page, values, labels, control, ladder: isLadder, wide, blocks: [], badFrames: false } });
  setSens(rounds[0].sens);
  hideTargets();
  el.menu.hidden = el.result.hidden = el.pause.hidden = true;
  el.hud.hidden = el.crosshair.hidden = el.hudHint.hidden = false;
  el.hudPips.innerHTML = rounds.map(() => '<li></li>').join('');
  setPhase('ready', performance.now());
  updateHud(); comparisonCard(); requestLock();
}

export function endComparisonBlock(now) {
  const c = S.comparison, R = S.R;
  c.blocks.push(benchmark.scoreBlock(R.spec, R.trials));
  const stats = analyzeRound(R.trials);
  if (R.trials.some(t => t.jam) || !(stats.fps >= TUNE.FPS_MIN)) c.badFrames = true;
  if (S.rec) recRoundEnd(stats, { sens: S.sens, delta: 0, adj: 0, note: c.ladder ? 'ladder' : 'same-sensitivity' });
  hideTargets(); S.R = null;
  if (S.round < S.rounds.length - 1) {
    S.round++;
    setSens(S.rounds[S.round].sens); setPhase('between', now);
    sfx.round(); updateHud(); comparisonCard();
    return;
  }
  setPhase('result', now);
  if (document.pointerLockElement) document.exitPointerLock();
  el.hud.hidden = el.crosshair.hidden = el.hudHint.hidden = el.card.hidden = true;
  if (c.ladder) { showLadderResult(c); return; }
  const blind = { ...benchmark.comparePaired(c.blocks, c.badFrames), blocks: c.blocks, values: c.values, mode: c.control ? 'AA' : 'AB', rev: APP_REV };
  let title, reason;
  if (c.control) {
    title = '같은 감도의 측정 편차';
    reason = `A와 B는 모두 ${fmtSens(S.game, c.values[0])}입니다. 두 설정 사이의 기록 차이는 같은 감도로 반복할 때 생긴 편차입니다.`;
    if (blind.pairs.length) {
      const bySlot = [0, 1].map(slot => c.blocks.filter(b => b.slot === slot));
      const first = bySlot.map(group => group[0].first + group[1].first);
      const ms = bySlot.map(group => (group[0].ms + group[1].ms) / 2);
      reason += ` 이번 측정에서 첫 클릭 명중 수는 ${2 * benchmark.blindRules.targets}개 중 ${Math.abs(first[0] - first[1])}개, 표적당 평균 시간은 ${Math.round(Math.abs(ms[0] - ms[1]))} ms 차이 났습니다.`;
    }
    saveControl(c);
    recFinish({ blind, rec: null, set: c.values[0], confirmed: false });
  } else {
    c.parent.blind = blind;
    const verdict = updateDecision(c.parent);
    title = `${verdict.status} · ${fmtSens(S.game, verdict.value)}`;
    reason = plainVerdict(c.parent);
  }
  const wide = !c.control && c.parent.blind.winner === '우열 보류' ? wideOffer(c.parent) : '';
  const label = w => Number.isInteger(w) ? c.labels[w] + ' 우세' : w;
  const pairedText = blind.pairs.map((p, i) => `${i + 1}차 · ${c.labels[0]} ${p.wins[0]}개, ${c.labels[1]} ${p.wins[1]}개, 우열 보류 ${benchmark.blindRules.targets - p.wins[0] - p.wins[1]}개`).join('<br>');
  const rows = c.blocks.map((b, i) => `<tr><td>${i + 1}</td><td>${c.labels[b.slot]} · ${fmtSens(S.game, c.values[b.slot])}</td><td>${b.first} / ${b.n}</td><td>${b.hits} / ${b.n}</td><td>${Math.round(b.ms)} ms</td></tr>`).join('');
  el.resultSheet.innerHTML = `<div class="res-head"><div><p class="eyebrow">${S.game.name} · ${S.dpi} DPI · 같은 과제 감도 비교</p><h2>${title}</h2></div></div>
    <p>${reason}</p>${wide}<h3 class="sec">같은 표적 ${2 * benchmark.blindRules.targets}쌍 비교</h3>
    <p>${pairedText ? pairedText + '<br>' : ''}구간 성적만 본 결과 · ${label(blind.legacy)}<br>표적별 우세를 포함한 판정 · ${label(blind.winner)}</p>
    <div class="tbl"><table><thead><tr><th>구간</th><th>감도</th><th>첫 클릭 명중</th><th>최종 명중</th><th>평균 소요 시간</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="fine">놓친 표적은 제한 시간을 사용합니다. 같은 표적에서 첫 클릭·최종 명중이 같고 시간이 2% 이상 짧거나, 시간이 늘지 않고 명중이 좋아지면 우세 1개로 셉니다. 다른 명중 지표도 같거나 좋아야 합니다. 기존 두 구간 쌍의 우세 조건에 더해 각각 ${benchmark.blindRules.winsPerPair}개 이상, 합계 ${benchmark.blindRules.totalWins}개 이상 앞서야 합니다. 각 구간에서 ${benchmark.blindRules.targets}개 중 ${benchmark.blindRules.minHits}개 이상 맞혀야 합니다.</p>
    ${c.control ? `<p class="fine" id="controlNoise">${steadinessLine(S.game.id)}</p>` : ''}
    <div class="actions"><button id="btnComparisonBack" class="primary" type="button">${c.control ? '처음으로' : '8라운드 결과로 돌아가기'}</button>
    ${(c.control ? S.rec : c.parent.rec) ? '<button id="btnComparisonSave" class="ghost" type="button">표적별 기록 저장</button><span role="status" id="comparisonSaveMsg"></span>' : ''}</div>`;
  $('btnComparisonSave')?.addEventListener('click', () => recSaveWhenReady($('comparisonSaveMsg'), '기록을 저장하지 못했습니다.'));
  bindWide(c.parent);
  $('btnComparisonBack').addEventListener('click', () => {
    if (c.control) { toMenu(); $('btnControl').focus(); return; }
    setS(c.parent);
    el.resultSheet.replaceChildren(c.page);
    renderDecision();
    $('btnCopy').focus();
  });
  el.result.hidden = false; el.result.scrollTop = 0;
}
