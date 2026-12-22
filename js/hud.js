// 측정 중 화면 글자와 안내 카드
import { clamp } from './util.js';
import { cm360, fmtSens, fmtExact } from './sens.js';
import { benchmark } from './analysis.js';
import { G, S, el } from './state.js';
import { TRK_DRILLS, trkHud } from './tracking-run.js';
import { practiceHud } from './practice.js';

export function updateHud() {
  const g = S.game, sp = S.rounds[S.round];
  el.hudSens.textContent = fmtExact(g, S.sens) + (g.unit || '');
  el.hudCm.textContent = `${cm360(g, S.sens, S.dpi).toFixed(1)} cm / 360°`;
  if (S.comparison) { el.hudSens.textContent = '비공개'; el.hudCm.textContent = ''; }
  el.hudCountLabel.textContent = S.trk || (S.practice && S.practice.len) ? '남은 시간' : S.practice ? '연습 시간' : '표적';
  if (S.practice) { practiceHud(); return; }
  el.hudRound.textContent = `라운드 ${S.round + 1} / ${S.rounds.length} · ${sp.name}`;
  [...el.hudPips.children].forEach((li, i) => { li.className = i < S.round ? 'done' : i === S.round ? 'now' : ''; });
  if (S.trk) {
    trkHud(S.trk.cur || { dur: TRK_DRILLS[S.trk.i].dur, t: 0, tot: 0 }, S.trk.i);
    return;
  }
  const R = S.R;
  const done = R ? R.trials.length : 0, prev = R && R.trials[done - 1];
  el.hudCount.textContent = `${done} / ${sp.n}`;
  setPipFill(done / sp.n);
  // 블라인드 비교에서는 기록이 다음 구간의 조준에 영향을 주지 않게 시간을 보여 주지 않는다
  el.hudAcc.textContent = !prev ? '' : `명중 ${R.hits}` + (S.comparison ? '' : prev.hit ? ` · ${(prev.time / 1000).toFixed(2)}초` : ' · 놓침');
}

// 지금 라운드 칸을 진행한 만큼 채운다
export function setPipFill(k) { const li = el.hudPips.children[S.round]; if (li) li.style.setProperty('--fill', clamp(k, 0, 1).toFixed(3)); }
let hitTimer = 0;

export function flashShot(kind) {
  if (G.sim) return;
  const c = el.crosshair.classList;
  c.remove('hit', 'miss'); void el.crosshair.offsetWidth; c.add(kind);
  clearTimeout(hitTimer); hitTimer = setTimeout(() => c.remove('hit', 'miss'), 200);
}
const NOTE_WORD = { ok: '정상 범위', over: '지나침', under: '못 미침', few: '움직임 부족', fps: '화면 지연', direction: '쏠림 엇갈림', moving: '이동 과제' };
export const noteWord = h => NOTE_WORD[h.note] || h.note;
export const BAND_TEXT = `${Math.round(-benchmark.band[0] * 100)}% 못 미침 ~ ${Math.round(benchmark.band[1] * 100)}% 지나침`;
export const biasWord = b => Math.abs(b) < 0.005 ? '정확' : `${b > 0 ? '지나침' : '못 미침'} ${(Math.abs(b) * 100).toFixed(1)}%`;

function biasText(h) {
  if (h.movingOnly) return '움직이는 표적은 연습 기록에만 포함합니다.';
  return `첫 움직임 · ${noteWord(h)}. 같은 감도로 남은 라운드를 측정합니다.`;
}

// 첫 클릭 순간 조준점이 표적에서 얼마나 떨어져 있었는지
function clickText(h) {
  if (!h.n) return '';
  if (!h.clicks) return `첫 클릭 명중 0 / ${h.n}(클릭 없음 ${h.n})`;
  const miss = h.clicks - h.firstHits, side = Math.max(0, miss - h.clickOver - h.clickUnder);
  return `첫 클릭 명중 ${h.firstHits} / ${h.n}${h.clicks < h.n ? `(클릭 없음 ${h.n - h.clicks})` : ''} · 클릭 순간 조준점은 표적 중심에서 평균 반지름의 ${Math.round(h.clickOff * 100)}%` + (miss ? ` · 빗나간 ${miss}번 중 지나침 ${h.clickOver}, 못 미침 ${h.clickUnder}${side ? `, 옆 ${side}` : ''}` : '');
}

export function showCard() {
  const g = S.game, sp = S.rounds[S.round], last = S.hist[S.hist.length - 1];
  const next = `<h3>${sp.name}</h3><p class="stat">${sp.desc}</p>`;
  let html = '';
  if (last) {
    const ct = clickText(last).split(' · ').slice(1).join(' · ');   // 첫 클릭 명중 수는 위의 칸에 이미 있다
    html += `<p class="eyebrow">라운드 ${last.round + 1} 끝 · ${last.name}</p>
      <div class="tiles"><div><b>${last.hits}<i>/${last.n}</i></b><small>명중</small></div><div><b>${last.firstHits}<i>/${last.n}</i></b><small>첫 클릭 명중</small></div><div><b>${last.hits ? (last.avgTime / 1000).toFixed(2) : '-'}<i>초</i></b><small>평균 시간</small></div></div>
      ${last.movingOnly ? '' : biasMeter(last.note === 'few' ? null : last.bias)}
      <p class="say">${biasText(last)}</p>
      ${ct ? `<p class="stat">${ct}</p>` : ''}
      <div class="next"><p class="eyebrow">다음 · 라운드 ${S.round + 1} / ${S.rounds.length} · 표적 ${sp.n}개</p>${next}</div>`;
  } else {
    html += `<p class="eyebrow">${g.name} · ${g.arenaName}</p>${next}
      <div class="tiles"><div><b>${S.round + 1}<i>/${S.rounds.length}</i></b><small>라운드</small></div><div><b>${sp.n}</b><small>표적</small></div><div><b>${fmtSens(g, S.sens)}</b><small>시작 감도</small></div></div>`;
  }
  html += '<p class="go">마우스 왼쪽 단추를 누르면 시작합니다</p>';
  el.card.innerHTML = html; el.card.hidden = false;
}

// 첫 움직임 쏠림 눈금. 가운데가 정확이고, 색칠한 구간이 최종 판정의 허용 범위다. interval 은 결과의 95% 추정 구간
export function biasMeter(bias, interval = null) {
  const R = 0.4, at = v => 50 + clamp(v / R, -1, 1) * 50, [b0, b1] = benchmark.band;
  const span = (cls, lo, hi) => `<span class="${cls}" style="left:${at(lo).toFixed(1)}%;width:${(at(hi) - at(lo)).toFixed(1)}%"></span>`;
  return `<div class="meter"><div class="track">${span('zone', b0, b1)}${interval ? span('ci', interval[0], interval[1]) : ''}${Number.isFinite(bias) ? `<span class="dot" style="left:${at(bias).toFixed(1)}%"></span>` : ''}</div>
    <div class="ends"><span>못 미침</span><span>정확</span><span>지나침</span></div><p class="legend">색칠한 구간이 최종 판정의 허용 범위입니다 (${BAND_TEXT})</p></div>`;
}
