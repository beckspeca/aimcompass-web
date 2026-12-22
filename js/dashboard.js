// 결과의 그래프와 에임 요약
import { clamp } from './util.js';
import { fmtSens, fmtExact, fmtPct } from './sens.js';
import { benchmark } from './analysis.js';
import { noteWord, BAND_TEXT, biasWord } from './hud.js';

function firstClickTotals(rounds) {
  let hits = 0, targets = 0;
  for (const round of rounds) {
    hits += round.firstHits || 0;
    targets += round.n || 0;
  }
  return { hits, targets, rate: targets ? +(hits / targets * 100).toFixed(1) : 0 };
}

export function summarizeAimRun(H) {
  const avg = (arr, fn, def = 0) => {
    const v = arr.map(fn).filter(x => Number.isFinite(x));
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : def;
  };
  const early = H.slice(0, Math.min(3, Math.ceil(H.length / 2)));
  const late = H.slice(-Math.min(3, Math.ceil(H.length / 2)));
  const { hits: totFirstHits, targets: totN, rate: totalFirstRate } = firstClickTotals(H);
  const totHits = H.reduce((a, h) => a + (h.hits || 0), 0);
  const totClicks = H.reduce((a, h) => a + (h.clicks || 0), 0);

  const earlyScore = Math.round(avg(early, h => h.aimScore ?? 50, 50));
  const lateScore = Math.round(avg(late, h => h.aimScore ?? 50, 50));
  const totalScore = Math.round(avg(H, h => h.aimScore ?? 50, 50));

  const earlyFirstRate = firstClickTotals(early).rate;
  const lateFirstRate = firstClickTotals(late).rate;

  const earlyTime = Math.round(avg(early.filter(h => h.avgTime > 0), h => h.avgTime, 0));
  const lateTime = Math.round(avg(late.filter(h => h.avgTime > 0), h => h.avgTime, 0));
  const totalTime = Math.round(avg(H.filter(h => h.avgTime > 0), h => h.avgTime, 0));

  const earlyOff = +avg(early.filter(h => h.clicks > 0), h => h.clickOff * 100, 100).toFixed(1);
  const lateOff = +avg(late.filter(h => h.clicks > 0), h => h.clickOff * 100, 100).toFixed(1);
  const totalOff = +avg(H.filter(h => h.clicks > 0), h => h.clickOff * 100, 100).toFixed(1);

  const earlyTp = +avg(early.filter(h => h.tp > 0), h => h.tp, 0).toFixed(2);
  const lateTp = +avg(late.filter(h => h.tp > 0), h => h.tp, 0).toFixed(2);
  const totalTp = +avg(H.filter(h => h.tp > 0), h => h.tp, 0).toFixed(2);

  // 과녁 전체 수집 (거리·유형별 & 탄착군 분석용)
  const allTrials = [];
  for (const h of H) {
    for (const t of (h.trials || [])) allTrials.push({ ...t, round: h.round, rName: h.name, sens: h.sens });
  }
  return {
    totN, totHits, totClicks, totFirstHits,
    earlyScore, lateScore, totalScore, dScore: lateScore - earlyScore,
    earlyFirstRate, lateFirstRate, totalFirstRate, dFirstRate: +(lateFirstRate - earlyFirstRate).toFixed(1),
    earlyTime, lateTime, totalTime, dTime: lateTime - earlyTime,
    earlyOff, lateOff, totalOff, dOff: +(lateOff - earlyOff).toFixed(1),
    earlyTp, lateTp, totalTp, dTp: +(lateTp - earlyTp).toFixed(2),
    allTrials,
  };
}

function buildHitMapPanel(H, sum) {
  const pts = [];
  let eSum = 0, eN = 0, eBull = 0, eHit = 0, lSum = 0, lN = 0, lBull = 0, lHit = 0;
  for (let idx = 0; idx < sum.allTrials.length; idx++) {
    const t = sum.allTrials[idx], c = t.click;
    if (!c || !(t.rad > 0)) continue;
    const rad = t.rad, rRatio = c.d / rad;
    const ey = -(c.err / rad); // 위쪽 = 지나침(+), 아래쪽 = 못 미침(-)
    const sign = (idx % 2 === 0 ? 1 : -1);
    const ex = c.sLat != null ? (c.sLat / rad) : ((c.lat ?? Math.sqrt(Math.max(0, c.d * c.d - c.err * c.err))) / rad) * sign;
    const mag = Math.hypot(ex, ey), cap = 1.44;
    const px = mag > cap ? ex * (cap / mag) : ex, py = mag > cap ? ey * (cap / mag) : ey;
    const isLate = t.round >= Math.floor(H.length / 2);
    pts.push({ px, py, rRatio, errPct: Math.round((c.err / (t.D0 || 10)) * 100), isLate, round: t.round + 1, name: t.rName, hit: c.d <= rad });
    if (isLate) { lN++; lSum += rRatio; if (rRatio <= 0.5) lBull++; if (rRatio <= 1) lHit++; }
    else { eN++; eSum += rRatio; if (rRatio <= 0.5) eBull++; if (rRatio <= 1) eHit++; }
  }
  const eMean = eN ? eSum / eN : 0, lMean = lN ? lSum / lN : 0;
  const S = 240, C = 120, R1 = 76; // 1.0R = 76px, 1.45R = 110px
  const rEarlyPx = clamp(eMean * R1, 8, 108).toFixed(1), rLatePx = clamp(lMean * R1, 8, 108).toFixed(1);
  const dotsSvg = pts.map(p => {
    const cx = (C + p.px * R1).toFixed(1), cy = (C + p.py * R1).toFixed(1);
    const col = p.isLate ? (p.hit ? '#1baf7a' : '#c98500') : (p.hit ? '#338ced' : '#ff6b6b');
    const op = p.isLate ? '0.92' : '0.58';
    const r = p.isLate ? '3.5' : '2.8';
    return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${col}" fill-opacity="${op}" stroke="#0b0e13" stroke-width="0.8"><title>${p.round}R (${p.name}) · 중심 오차 ${Math.round(p.rRatio * 100)}%</title></circle>`;
  }).join('');
  const impPct = eN && lN && eMean > 0.05 ? Math.round((1 - lMean / eMean) * 100) : 0;
  const eBullPct = eN ? Math.round(eBull / eN * 100) : 0, lBullPct = lN ? Math.round(lBull / lN * 100) : 0;
  return `
    <h4>과녁 탄착군 분포도 (첫 클릭 위치)</h4>
    <p class="cap">과녁 중심 기준 첫 클릭 탄착점입니다. (위=지나침, 아래=못 미침, 좌우=옆 오차)</p>
    <svg viewBox="0 0 ${S} ${S}" style="max-width:235px;margin:4px auto;display:block" role="img" aria-label="과녁 첫 클릭 탄착군 분포도">
      <circle cx="${C}" cy="${C}" r="${(R1 * 1.42).toFixed(1)}" fill="rgba(255,255,255,.02)" stroke="rgba(255,255,255,.12)" stroke-dasharray="3 3"/>
      <circle cx="${C}" cy="${C}" r="${R1}" fill="rgba(27,175,122,.05)" stroke="rgba(255,255,255,.28)" stroke-width="1.3"/>
      <circle cx="${C}" cy="${C}" r="${(R1 * 0.5).toFixed(1)}" fill="rgba(201,133,0,.07)" stroke="rgba(201,133,0,.35)" stroke-dasharray="2 2"/>
      <line x1="${C}" y1="12" x2="${C}" y2="${S - 12}" stroke="rgba(255,255,255,.12)" stroke-width="1"/>
      <line x1="12" y1="${C}" x2="${S - 12}" y2="${C}" stroke="rgba(255,255,255,.12)" stroke-width="1"/>
      ${eN ? `<circle cx="${C}" cy="${C}" r="${rEarlyPx}" fill="none" stroke="#338ced" stroke-width="1.4" stroke-dasharray="4 3" opacity="0.8"/>` : ''}
      ${lN ? `<circle cx="${C}" cy="${C}" r="${rLatePx}" fill="none" stroke="#1baf7a" stroke-width="1.8" opacity="0.9"/>` : ''}
      ${dotsSvg}
      <text x="${C}" y="22" text-anchor="middle" font-size="10.5" fill="var(--text-secondary)">지나침 (+)</text>
      <text x="${C}" y="${S - 14}" text-anchor="middle" font-size="10.5" fill="var(--text-secondary)">못 미침 (−)</text>
      <text x="${(C + R1 * 0.72 + 4).toFixed(1)}" y="${(C - R1 * 0.72 - 4).toFixed(1)}" text-anchor="start" font-size="9.5" fill="rgba(255,255,255,.55)">명중선(100%)</text>
    </svg>
    <div class="dash-legend" style="justify-content:center">
      <span><i style="background:#338ced"></i>초반(1~4R) 평균 ${eN ? Math.round(eMean * 100) + '%' : '자료 없음'}</span>
      <span><i style="background:#1baf7a"></i>후반(5~8R) 평균 ${lN ? Math.round(lMean * 100) + '%' : '자료 없음'}</span>
    </div>
    <p class="fine" style="margin-top:8px;text-align:center">
      정중앙(반지름 50% 안) 명중: 초반 <b>${eBullPct}%</b> → 후반 <b>${lBullPct}%</b>
      ${impPct > 0 ? ` · 탄착군 반경 <b>${impPct}% 더 조밀해짐</b>` : ''}
    </p>`;
}

function buildDistancePanel(H, sum) {
  const buckets = [
    { id: 'micro', name: '근거리 · 미세 과녁 (<10°)', test: t => !t.moving && t.D0 < 10, color: '#1baf7a', list: [] },
    { id: 'mid', name: '중거리 · 표준 플릭 (10°~24°)', test: t => !t.moving && t.D0 >= 10 && t.D0 < 24, color: '#338ced', list: [] },
    { id: 'wide', name: '원거리 · 넓은 플릭 (≥24°)', test: t => !t.moving && t.D0 >= 24, color: '#c98500', list: [] },
    { id: 'move', name: '움직이는 과녁 (트래킹·리드)', test: t => !!t.moving, color: '#ff5a9d', list: [] },
  ];
  for (const t of sum.allTrials) {
    const b = buckets.find(k => k.test(t));
    if (b) b.list.push(t);
  }
  const rowsHtml = buckets.map(b => {
    const n = b.list.length;
    if (!n) return `<div class="dist-row"><div class="dist-top"><b>${b.name}</b><span>표적 없음</span></div><div class="dist-bar"><i style="width:0%;background:${b.color}"></i></div></div>`;
    const cList = b.list.filter(t => t.click);
    const fHits = cList.filter(t => t.click.d <= t.rad).length;
    const fRate = Math.round(fHits / n * 100);
    const hitList = b.list.filter(t => t.hit && t.time > 0);
    const avgMs = hitList.length ? Math.round(hitList.reduce((a, t) => a + t.time, 0) / hitList.length) : 0;
    const prList = b.list.filter(t => t.primary && t.primary.D > 1);
    const meanBias = prList.length ? prList.reduce((a, t) => a + t.primary.err / t.primary.D, 0) / prList.length : 0;
    const bTxt = b.id === 'move' || !prList.length ? '' : ` · 첫 움직임 ${biasWord(meanBias)}`;
    return `<div class="dist-row">
      <div class="dist-top"><b>${b.name}</b><span>첫 클릭 명중 <b>${fRate}%</b> (${fHits}/${n}) · ${avgMs ? (avgMs / 1000).toFixed(2) + '초' : '-'}${bTxt}</span></div>
      <div class="dist-bar"><i style="width:${clamp(fRate, 0, 100)}%;background:${b.color}"></i></div>
    </div>`;
  }).join('');

  // 맞춤 에임 상승 진단 코멘트
  const lines = [];
  if (sum.dScore >= 3 || sum.dFirstRate >= 4) {
    const fcPart = sum.dFirstRate >= 1
      ? `첫 클릭 명중률도 <b>${sum.earlyFirstRate}% → ${sum.lateFirstRate}%</b>로 함께 상승했습니다.`
      : `첫 클릭 명중률 <b>${sum.lateFirstRate}%</b>를 안정적으로 유지했습니다.`;
    lines.push(`초반(1~3R) 대비 후반(6~8R)에 에임 종합 점수가 <b>${sum.earlyScore}점 → ${sum.lateScore}점(${fmtPct(sum.dScore, 0).replace('%', '점')})</b>으로 올랐고, ${fcPart}`);
  } else if (sum.lateScore >= 78) {
    lines.push(`1라운드부터 8라운드까지 첫 클릭 명중률 <b>${sum.totalFirstRate}%</b>, 에임 점수 <b>${sum.lateScore}점</b>으로 흔들림 없이 일관된 정밀도를 유지했습니다.`);
  } else {
    lines.push(`후반(6~8R) 기준 에임 점수는 <b>${sum.lateScore}점</b>, 첫 클릭 명중률은 <b>${sum.lateFirstRate}%</b>입니다.`);
  }
  if (sum.dTime <= -25 && sum.earlyTime > 0) {
    if (sum.lateTime > 0) lines.push(`명중한 표적의 평균 소요 시간은 ${sum.earlyTime}ms에서 ${sum.lateTime}ms로 줄었습니다.`);
  }
  const activeBuckets = buckets.filter(b => b.list.length >= 3).map(b => {
    const cList = b.list.filter(t => t.click);
    const fRate = b.list.length ? cList.filter(t => t.click.d <= t.rad).length / b.list.length : 0;
    return { name: b.name.split(' (')[0], fRate: Math.round(fRate * 100) };
  }).sort((a, b) => b.fRate - a.fRate);
  if (activeBuckets.length >= 2) {
    const best = activeBuckets[0], weak = activeBuckets[activeBuckets.length - 1];
    if (best.fRate - weak.fRate >= 12) {
      lines.push(`<b>${best.name}(초탄 ${best.fRate}%)</b>에서 가장 강하며, <b>${weak.name}(초탄 ${weak.fRate}%)</b>은 세부 세팅에서 해당 훈련 스타일을 골라 집중 연습하면 더 빠르게 보완됩니다.`);
    }
  }
  return `
    <h4>거리 · 과녁 유형별 에임 성적표</h4>
    <p class="cap">과녁 각도 거리와 움직임에 따른 첫 클릭 명중률 및 평균 제압 시간입니다.</p>
    <div class="dist-rows">${rowsHtml}</div>
    <div class="dash-coach"><b>이번 측정 요약</b><br>${lines.join(' ')} 초반과 후반은 과제와 난이도가 다릅니다. 두 감도의 성능은 같은 과제에서 비교하세요.</div>`;
}

export function renderAimDashboard(box, g, H, sameRuns, sum) {
  if (!box) return;
  const badgeScore = sum.dScore > 0 ? `<span class="delta up">▲ +${sum.dScore}점</span>` : sum.dScore < -2 ? `<span class="delta down">▼ ${sum.dScore}점</span>` : `<span class="delta flat">유지 (${sum.dScore >= 0 ? '+' : ''}${sum.dScore}점)</span>`;
  const badgeFirst = sum.dFirstRate > 0.5 ? `<span class="delta up">▲ +${sum.dFirstRate}%p</span>` : sum.dFirstRate < -1.5 ? `<span class="delta down">▼ ${sum.dFirstRate}%p</span>` : `<span class="delta flat">유지</span>`;
  const badgeTime = sum.dTime <= -15 ? `<span class="delta up">▲ ${Math.abs(sum.dTime)}ms 단축</span>` : sum.dTime >= 25 ? `<span class="delta down">+${sum.dTime}ms</span>` : `<span class="delta flat">유지</span>`;
  const badgeOff = sum.dOff <= -1.5 ? `<span class="delta up">▲ ${Math.abs(sum.dOff).toFixed(0)}%p 정밀화</span>` : sum.dOff >= 3 ? `<span class="delta down">+${sum.dOff.toFixed(0)}%p</span>` : `<span class="delta flat">유지</span>`;

  box.innerHTML = `
    <div class="dash-wrap">
      <div class="dash-head">
        <h3>라운드별 속도와 정확도</h3>
        <span class="dash-grade">후반 과제 점수 ${sum.lateScore} / 100</span>
      </div>
      <div class="dash-cards">
        <div class="dash-card">
          <small>에임 점수 (후반)</small>
          <div class="val"><b>${sum.lateScore}점</b>${badgeScore}</div>
          <div class="sub-cmp">초반(1~3R) ${sum.earlyScore}점 → 후반(6~8R) ${sum.lateScore}점</div>
        </div>
        <div class="dash-card">
          <small>첫 클릭 명중률</small>
          <div class="val"><b>${sum.lateFirstRate}%</b>${badgeFirst}</div>
          <div class="sub-cmp">초반 ${sum.earlyFirstRate}% → 후반 ${sum.lateFirstRate}% (전체 ${sum.totFirstHits}/${sum.totN})</div>
        </div>
        <div class="dash-card">
          <small>명중까지 걸린 시간</small>
          <div class="val"><b>${sum.lateTime ? (sum.lateTime / 1000).toFixed(2) + '초' : '-'}</b>${badgeTime}</div>
          <div class="sub-cmp">초반 ${sum.earlyTime}ms → 후반 ${sum.lateTime}ms (평균 ${sum.totalTime}ms)</div>
        </div>
        <div class="dash-card">
          <small>중심 오차 (낮을수록 좋음)</small>
          <div class="val"><b>${Math.round(sum.lateOff)}%</b>${badgeOff}</div>
          <div class="sub-cmp">초반 반지름의 ${Math.round(sum.earlyOff)}% → 후반 ${Math.round(sum.lateOff)}%</div>
        </div>
      </div>
      <div class="dash-tabs" role="tablist" aria-label="그래프 선택">
        <button type="button" class="dash-tab" data-tab="score" role="tab" aria-selected="true">점수와 명중률</button>
        <button type="button" class="dash-tab" data-tab="speed" role="tab" aria-selected="false">속도와 반응</button>
        <button type="button" class="dash-tab" data-tab="precision" role="tab" aria-selected="false">중심 정밀도</button>
        <button type="button" class="dash-tab" data-tab="history" role="tab" aria-selected="false">기록 추이 (${sameRuns.length}판)</button>
      </div>
      <div class="dash-viz" id="aimChartBox"></div>
      <div class="dash-grid">
        <div class="dash-panel">${buildHitMapPanel(H, sum)}</div>
        <div class="dash-panel">${buildDistancePanel(H, sum)}</div>
      </div>
    </div>`;

  const chartBox = box.querySelector('#aimChartBox');
  const tabs = [...box.querySelectorAll('.dash-tab')];
  for (const btn of tabs) {
    btn.addEventListener('click', () => {
      for (const t of tabs) t.setAttribute('aria-selected', String(t === btn));
      drawAimTabChart(chartBox, btn.dataset.tab, g, H, sameRuns, sum);
    });
  }
  drawAimTabChart(chartBox, 'score', g, H, sameRuns, sum);
}

function drawAimTabChart(box, tab, g, H, sameRuns, sum) {
  if (!box) return;
  let title = '', cap = '', yUnit = '', lo = 0, hi = 100, stepY = 25;
  let pts = [], series = [], band = null;

  if (tab === 'score') {
    title = '라운드별 에임 점수와 첫 클릭 명중률';
    cap = '8라운드 모두 같은 감도입니다. 라운드마다 과제가 달라 오르내림이 곧 실력이나 감도의 변화는 아닙니다.';
    yUnit = ''; lo = 0; hi = 100; stepY = 25;
    pts = H.map(h => ({
      label: `${h.round + 1}R`,
      s1: h.aimScore ?? 50,
      s2: h.firstRate ?? (h.n ? +(h.firstHits / h.n * 100).toFixed(1) : 0),
      tip: `<b>라운드 ${h.round + 1} · ${h.name}</b><span>에임 종합 점수: ${h.aimScore ?? 50}점 (처리량 ${h.tp ? h.tp.toFixed(2) : 0} bits/s)</span><span>첫 클릭 명중률: ${h.firstRate ?? 0}% (${h.firstHits}/${h.n})</span><span>쓴 감도: ${fmtExact(g, h.sens)} · 평균 ${(h.avgTime / 1000).toFixed(2)}초</span>`,
    }));
    series = [
      { key: 's1', name: '에임 종합 점수 (0~100점)', color: '#1baf7a', fill: 'rgba(27,175,122,.10)', trend: true },
      { key: 's2', name: '첫 클릭 명중률 (%)', color: '#338ced' },
    ];
  } else if (tab === 'speed') {
    title = '라운드별 명중 시간, 출발 반응, 1차 플릭 (ms)';
    cap = '과녁 등장 후 명중까지 걸린 총 시간(주황색)과 1차 플릭 도착(파란색), 첫 출발 반응 시간(초록색)입니다. 낮을수록 빠릅니다.';
    const maxT = Math.max(600, ...H.map(h => h.avgTime || 0));
    stepY = maxT > 1200 ? 400 : maxT > 800 ? 250 : 200;
    lo = 0; hi = Math.ceil((maxT * 1.12) / stepY) * stepY; yUnit = 'ms';
    pts = H.map(h => {
      const react = h.avgReact || 190, flick = h.avgFlick || 160, tot = Math.round(h.avgTime || (react + flick + 90));
      const p1End = Math.min(tot, react + flick);
      return {
        label: `${h.round + 1}R`,
        s1: tot, s2: p1End, s3: Math.min(p1End, react),
        tip: `<b>라운드 ${h.round + 1} · ${h.name}</b><span>총 제압 시간: ${tot} ms</span><span>출발 반응: ${react} ms · 1차 플릭: ${flick} ms</span><span>2차 미세 보정·클릭: ${Math.max(0, tot - p1End)} ms</span>`,
      };
    });
    series = [
      { key: 's1', name: '총 과녁 제압 시간 (ms)', color: '#c98500', fill: 'rgba(201,133,0,.08)', trend: true },
      { key: 's2', name: '출발 + 1차 플릭 완료 (ms)', color: '#338ced' },
      { key: 's3', name: '첫 출발 반응 시간 (ms)', color: '#1baf7a' },
    ];
  } else if (tab === 'precision') {
    title = '라운드별 첫 클릭 중심 오차와 첫 움직임 오차 (%)';
    cap = '첫 클릭이 과녁 중심에서 떨어진 비율(초록, 100% 이하 명중·낮을수록 정중앙)과 첫 움직임 거리 오차의 크기(분홍)입니다. 최종 판정의 허용 범위는 ' + BAND_TEXT + '입니다.';
    const maxP = Math.max(90, ...H.map(h => Math.max((h.clickOff || 0) * 100, Math.abs(h.bias || 0) * 100)));
    stepY = maxP > 120 ? 40 : 25;
    lo = 0; hi = Math.ceil((maxP * 1.1) / stepY) * stepY; yUnit = '%';
    band = { y0: 0, y1: Math.round(benchmark.band[1] * 100), label: `방향과 무관하게 허용되는 오차 크기 (0~${Math.round(benchmark.band[1] * 100)}%)` };
    pts = H.map(h => {
      const cOff = Math.round((h.clickOff || 0) * 100);
      const bAbs = +(Math.abs(h.bias || 0) * 100).toFixed(1);
      return {
        label: `${h.round + 1}R`,
        s1: cOff, s2: bAbs,
        tip: `<b>라운드 ${h.round + 1} · ${h.name}</b><span>첫 클릭 중심 거리: 반지름의 ${cOff}% (100% 이하 명중)</span><span>첫 움직임: ${h.movingOnly ? '이동 표적(제외)' : h.note === 'few' ? '자료 부족' : biasWord(h.bias)}</span><span>판정: ${noteWord(h) || h.note}</span>`,
      };
    });
    series = [
      { key: 's1', name: '첫 클릭 과녁 중심 거리 (반지름 대비 %)', color: '#1baf7a', fill: 'rgba(27,175,122,.08)', trend: true },
      { key: 's2', name: '첫 움직임 거리 오차 크기 (|쏠림| %)', color: '#ff5a9d' },
    ];
  } else {
    if (sameRuns.length >= 2) {
      title = `회차별 에임 점수와 첫 클릭 명중률 (${sameRuns.length}판)`;
      cap = '같은 게임과 DPI로 측정한 에임 점수(초록)와 첫 클릭 명중률(파랑)입니다.';
      yUnit = ''; lo = 0; hi = 100; stepY = 25;
      pts = sameRuns.map((r, idx) => {
        const sc = r.aimScore ?? r.totalScore;
        const fr = r.firstRate;
        const firstBasis = r.firstBasis ?? 'clicks';
        const basisLabel = firstBasis === 'targets' ? '전체 표적 기준' : firstBasis === 'clicks' ? '클릭한 표적 기준' : '집계 기준 미상';
        const counts = firstBasis === 'targets' && Number.isFinite(r.firstHits) && Number.isFinite(r.n) ? ` · ${r.firstHits}/${r.n}` : '';
        const scoreLabel = r.aimScore != null ? '후반 에임 점수' : '에임 점수';
        return {
          label: `${idx + 1}판`,
          s1: sc, s2: fr, firstBasis,
          tip: `<b>${idx + 1}번째 측정 (${r.cross ? '교차 확인' : '기본 측정'})</b><span>종료 감도: ${fmtExact(g, r.sens)} (${['유지', '데이터 부족', '변경 권장'].includes(r.status) ? r.status : '이전 판 측정'})</span><span>${scoreLabel}: ${Number.isFinite(sc) ? sc + '점' : '기록 없음'}</span><span>첫 클릭 명중률: ${Number.isFinite(fr) ? fr + '% (' + basisLabel + ')' + counts : '기록 없음'}</span>${r.avgTime ? `<span>평균 제압 시간: ${r.avgTime} ms</span>` : ''}`,
        };
      });
      if (pts.some((p, i) => i > 0 && p.firstBasis !== pts[i - 1].firstBasis)) {
        cap += ' 6.6판부터 첫 클릭 명중률에 클릭하지 않은 표적도 포함합니다. 명중률과 이를 반영한 에임 점수는 집계 기준이 같은 회차끼리만 선으로 잇습니다.';
      }
      series = [
        { key: 's1', name: '회차별 에임 점수 (0~100점)', color: '#1baf7a', fill: 'rgba(27,175,122,.10)', trend: true },
        { key: 's2', name: '회차별 첫 클릭 명중률 (%)', color: '#338ced' },
      ];
    } else {
      title = '이번 판의 구간별 기록';
      cap = '두 라운드씩 묶은 에임 점수(초록), 첫 클릭 명중률(파랑), 중심 정밀도(노랑)입니다. 두 판 이상 재면 회차별 추이로 바뀝니다.';
      yUnit = ''; lo = 0; hi = 100; stepY = 25;
      const stages = [
        { label: '1~2R', list: H.slice(0, 2) },
        { label: '3~4R', list: H.slice(2, 4) },
        { label: '5~6R', list: H.slice(4, 6) },
        { label: '7~8R', list: H.slice(6, 8) },
      ].filter(s => s.list.length > 0);
      pts = stages.map(s => {
        const sc = Math.round(s.list.reduce((a, h) => a + (h.aimScore ?? 50), 0) / s.list.length);
        const first = firstClickTotals(s.list);
        const prec = Math.round(clamp(100 - (s.list.reduce((a, h) => a + (h.clickOff || 0.7), 0) / s.list.length) * 55, 10, 100));
        return {
          label: s.label,
          s1: sc, s2: first.rate, s3: prec,
          tip: `<b>${s.label} 구간 평균</b><span>에임 종합 점수: ${sc}점</span><span>첫 클릭 명중률: ${first.rate}% (${first.hits}/${first.targets})</span><span>탄착 중심 정밀도 지수: ${prec}점</span>`,
        };
      });
      series = [
        { key: 's1', name: '구간 에임 종합 점수', color: '#1baf7a', fill: 'rgba(27,175,122,.10)', trend: true },
        { key: 's2', name: '첫 클릭 명중률 (%)', color: '#338ced' },
        { key: 's3', name: '탄착 중심 정밀도 지수', color: '#c98500' },
      ];
    }
  }

  plotLines(box, { title, cap, yUnit, lo, hi, stepY, pts, series, band });
}

// 가로축이 순서(라운드·회차)인 선 그래프. pts: { label, tip, [series.key]: 값 }, band: 색칠할 세로 구간
export function plotLines(box, { title, cap, yUnit = '', lo, hi, stepY, pts, series, band = null }) {
  const W = 760, HT = 240, L = 52, Rm = 48, T = 28, B = 34;
  const n = Math.max(2, pts.length);
  const X = i => L + (W - L - Rm) * (pts.length === 1 ? 0.5 : i / (n - 1));
  const Y = v => T + (HT - T - B) * (1 - clamp((v - lo) / Math.max(1e-6, hi - lo), 0, 1));
  const nTick = Math.round((hi - lo) / stepY);
  let grid = '';
  for (let i = 0; i <= nTick; i++) {
    const v = lo + stepY * i, y = Y(v).toFixed(1);
    grid += `<line x1="${L}" x2="${W - Rm}" y1="${y}" y2="${y}" stroke="var(--grid)" stroke-width="1"/><text x="${L - 8}" y="${y}" dy="4" text-anchor="end" font-size="11.5" fill="var(--text-secondary)">${v}${yUnit}</text>`;
  }
  const bandSvg = band ? `<rect x="${L}" y="${Y(band.y1).toFixed(1)}" width="${W - L - Rm}" height="${Math.max(2, Y(band.y0) - Y(band.y1)).toFixed(1)}" fill="rgba(27,175,122,.09)"/>` : '';
  const every = Math.ceil(pts.length / 12);   // 회차가 많으면 이름을 건너뛰어 적는다
  const xl = pts.map((p, i) => i % every ? '' : `<text x="${X(i).toFixed(1)}" y="${HT - 10}" text-anchor="middle" font-size="12" fill="var(--text-secondary)">${p.label}</text>`).join('');

  let pathsSvg = '';
  for (const s of series) {
    // 명중률은 에임 점수에도 들어가므로, 두 지표의 선·채움·추세선을 같은 기준 안에서만 그린다.
    const segments = [];
    let segment = null;
    for (const [i, p] of pts.entries()) {
      if (!Number.isFinite(p[s.key])) { segment = null; continue; }
      if (!segment || p.firstBasis !== pts[i - 1].firstBasis) {
        segment = [];
        segments.push(segment);
      }
      segment.push(i);
    }
    for (const indices of segments) {
      const count = indices.length;
      const xStart = X(indices[0]).toFixed(1), xEnd = X(indices[count - 1]).toFixed(1);
      const d = indices.map((i, j) => `${j ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(pts[i][s.key]).toFixed(1)}`).join(' ');
      if (count >= 2) {
        if (s.fill) pathsSvg += `<path d="${d} L${xEnd} ${HT - B} L${xStart} ${HT - B} Z" fill="${s.fill}"/>`;
        pathsSvg += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2.3" stroke-linejoin="round" stroke-linecap="round"/>`;
      }
      if (s.trend && count >= 3) {
        const mid = (count - 1) / 2;
        let sum = 0, covariance = 0, variance = 0;
        for (const [j, i] of indices.entries()) {
          const x = j - mid, y = pts[i][s.key];
          sum += y; covariance += x * y; variance += x * x;
        }
        const mean = sum / count, slope = covariance / variance;
        pathsSvg += `<line x1="${xStart}" y1="${Y(mean - slope * mid).toFixed(1)}" x2="${xEnd}" y2="${Y(mean + slope * mid).toFixed(1)}" stroke="${s.color}" stroke-width="1.3" stroke-dasharray="5 4" opacity="0.6"/>`;
      }
      pathsSvg += indices.map(i => `<circle cx="${X(i).toFixed(1)}" cy="${Y(pts[i][s.key]).toFixed(1)}" r="4.2" fill="${s.color}" stroke="var(--surface-1)" stroke-width="1.8"/>`).join('');
    }
  }
  const s0 = series[0];
  const valLabels = pts.map((p, i) => {
    if (!Number.isFinite(p[s0.key])) return '';
    if (pts.length > 5 && i !== 0 && i !== pts.length - 1 && i !== Math.floor(pts.length / 2)) return '';
    const yv = Y(p[s0.key]), up = yv > T + 20;
    return `<text x="${X(i).toFixed(1)}" y="${(yv + (up ? -10 : 19)).toFixed(1)}" text-anchor="middle" font-size="12.5" font-weight="700" fill="var(--text-primary)">${p[s0.key]}${yUnit}</text>`;
  }).join('');
  const stepW = (W - L - Rm) / Math.max(1, pts.length - 1);
  const hits = pts.map((p, i) => `<rect data-i="${i}" x="${(X(i) - stepW / 2).toFixed(1)}" y="${T - 10}" width="${stepW.toFixed(1)}" height="${HT - T - B + 20}" fill="transparent"/>`).join('');
  const legendHtml = series.map(s => `<span><i style="background:${s.color}"></i>${s.name}${s.trend ? ' (점선은 추세선)' : ''}</span>`).join('')
    + (band ? `<span><i style="background:rgba(27,175,122,.35);border-radius:2px"></i>${band.label}</span>` : '');

  box.innerHTML = `
    <h4>${title}</h4>
    <p class="cap">${cap}</p>
    <svg viewBox="0 0 ${W} ${HT}" role="img" aria-label="${title}">
      ${bandSvg}${grid}${xl}
      <line class="vx" x1="0" x2="0" y1="${T - 6}" y2="${HT - B}" stroke="rgba(255,255,255,.28)" stroke-width="1" visibility="hidden"/>
      ${pathsSvg}${valLabels}${hits}
    </svg>
    <div class="dash-legend">${legendHtml}</div>
    <div class="tip" hidden></div>`;

  const tip = box.querySelector('.tip'), vx = box.querySelector('.vx'), svg = box.querySelector('svg');
  svg.addEventListener('mousemove', e => {
    const i = e.target.dataset && e.target.dataset.i; if (i == null) return;
    const p = pts[+i], r = svg.getBoundingClientRect(), br = box.getBoundingClientRect(), sx = r.width / W;
    vx.setAttribute('x1', X(+i)); vx.setAttribute('x2', X(+i)); vx.setAttribute('visibility', 'visible');
    tip.innerHTML = p.tip;
    tip.hidden = false;
    const left = r.left - br.left + X(+i) * sx, flip = left > br.width - 210;
    tip.style.left = (flip ? left - tip.offsetWidth - 12 : left + 12) + 'px';
    const anchor = series.map(s => p[s.key]).find(Number.isFinite) ?? (lo + hi) / 2;
    tip.style.top = (r.top - br.top + Y(anchor) * sx - 18) + 'px';
  });
  svg.addEventListener('mouseleave', () => { tip.hidden = true; vx.setAttribute('visibility', 'hidden'); });
}

// 방향별 정확도 방사형 그래프. 표적이 3개보다 적은 방향은 우연에 크게 흔들리므로 꼭짓점을 찍지 않고 남은 방향끼리 잇는다
export const RADAR_MIN = 3;
const RADAR = [
  { name: '최종 명중', color: '#338ced', of: d => d.hits / d.targets },
  { name: '첫 조준 정확도', color: '#c98500', of: d => d.accuracy },
  { name: '첫 클릭 명중', color: '#1baf7a', of: d => d.firstHits / d.targets },
];
export const radarValues = d => RADAR.map(s => { const v = d.targets >= RADAR_MIN ? s.of(d) : null; return Number.isFinite(v) ? Math.round(v * 100) : null; });

export function renderRadar(box, profile) {
  const W = 460, HT = 400, CX = W / 2, CY = HT / 2, R = 138, vals = profile.map(radarValues), first = RADAR.length - 1;
  const at = (i, v) => { const a = i * Math.PI / 4; return [(CX + Math.cos(a) * R * v / 100).toFixed(1), (CY - Math.sin(a) * R * v / 100).toFixed(1)]; };
  const ring = v => profile.map((d, i) => at(i, v).join(' ')).join(' L');
  const grid = [100, 75, 50, 25].map(v => `<path d="M${ring(v)}Z" fill="${v === 100 ? 'rgba(255,255,255,.035)' : 'none'}" stroke="var(--grid)" stroke-width="1"/>`).join('')
    + profile.map((d, i) => { const [x, y] = at(i, 100); return `<line x1="${CX}" y1="${CY}" x2="${x}" y2="${y}" stroke="var(--grid)" stroke-width="1"/>`; }).join('');
  const shapes = RADAR.map((s, k) => {
    const pts = vals.map((v, i) => v[k] == null ? null : at(i, v[k])).filter(Boolean);
    if (pts.length < 3) return '';
    return `<path data-series="${k}" d="M${pts.map(p => p.join(' ')).join(' L')}Z" fill="${s.color}" fill-opacity=".16" stroke="${s.color}" stroke-width="2" stroke-linejoin="round"/>${pts.map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="4" fill="${s.color}" stroke="var(--surface-1)" stroke-width="1.5"/>`).join('')}`;
  }).join('');
  // 눈금 숫자는 표적이 가장 드문 위쪽 축 옆에 둔다
  const ticks = [50, 100].map(v => `<text x="${CX + 5}" y="${CY - R * v / 100 + (v === 100 ? 13 : -4)}" font-size="11" fill="var(--text-secondary)">${v}</text>`).join('');
  const labels = profile.map((d, i) => {
    const a = i * Math.PI / 4, c = Math.cos(a), x = CX + c * (R + 14), y = CY - Math.sin(a) * (R + 24), side = Math.abs(c) < 0.1 ? 'middle' : c > 0 ? 'start' : 'end', v = vals[i][first];
    return `<text x="${x.toFixed(1)}" y="${(y - 2).toFixed(1)}" text-anchor="${side}" font-size="13" fill="var(--text-secondary)">${d.name}</text>
      <text x="${x.toFixed(1)}" y="${(y + 15).toFixed(1)}" text-anchor="${side}" font-size="${v == null ? 12 : 16}" font-weight="700" fill="${v == null ? 'var(--text-secondary)' : 'var(--text-primary)'}">${v == null ? '자료 부족' : v + '%'}</text>`;
  }).join('');
  const wedge = i => { const p = o => { const a = (i + o) * Math.PI / 4; return `${(CX + Math.cos(a) * (R + 50)).toFixed(1)} ${(CY - Math.sin(a) * (R + 50)).toFixed(1)}`; }; return `<path data-i="${i}" d="M${CX} ${CY} L${p(-0.5)} L${p(0.5)}Z" fill="transparent"/>`; };
  box.innerHTML = `<svg viewBox="0 0 ${W} ${HT}" role="img" aria-label="방향별 정확도 방사형 그래프. 같은 값이 표에 있습니다.">${grid}${shapes}${ticks}${labels}${profile.map((d, i) => wedge(i)).join('')}</svg>
    <div class="dash-legend">${[...RADAR].reverse().map(s => `<span><i style="background:${s.color}"></i>${s.name}</span>`).join('')}</div><div class="tip" hidden></div>`;
  const tip = box.querySelector('.tip'), svg = box.querySelector('svg');
  svg.addEventListener('mousemove', e => {
    const i = e.target.dataset?.i; if (i == null) { tip.hidden = true; return; }
    const d = profile[+i], v = vals[+i], r = box.getBoundingClientRect();
    tip.innerHTML = `<b>${d.name} · 표적 ${d.targets}개</b>` + (d.targets < RADAR_MIN ? `<span>${RADAR_MIN}개부터 표시합니다</span>` : [...RADAR].map((s, k) => `<span>${s.name} ${v[k] == null ? '자료 부족' : v[k] + '%'}</span>`).reverse().join(''));
    tip.hidden = false;
    const x = e.clientX - r.left;
    tip.style.left = (x > r.width - tip.offsetWidth - 16 ? x - tip.offsetWidth - 12 : x + 14) + 'px';
    tip.style.top = (e.clientY - r.top - 12) + 'px';
  });
  svg.addEventListener('mouseleave', () => { tip.hidden = true; });
}

// 전체보다 눈에 띄게 낮은 방향 하나. 표적이 5개보다 적거나 차이가 15%p 미만이면 말하지 않는다
export function weakDirection(profile) {
  const n = profile.reduce((s, d) => s + d.targets, 0), all = n ? profile.reduce((s, d) => s + d.firstHits, 0) / n : 0;
  const low = profile.filter(d => d.targets >= 5).sort((a, b) => a.firstHits / a.targets - b.firstHits / b.targets)[0];
  return low && all - low.firstHits / low.targets >= 0.15 ? { ...low, all } : null;
}
