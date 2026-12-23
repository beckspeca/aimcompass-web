// 판정을 쉬운 말로 풀고, 다음에 할 일을 하나만 고른다. 화면을 건드리지 않는 순수 계산이다

import { phaseRules } from './phases.js';

const DAY = 86400000;

// 8라운드와 블라인드 비교의 결과 한 줄. 수치로 된 근거는 결과 화면의 '판정 근거'에 따로 적는다
export function verdictText({ status, evidence: e, candidate, winner, value, reason, band: [low, high] }) {
  if (status === '변경 권장') return `감도를 가리고 비교했을 때 ${value}에서 두 번 모두 더 잘 맞혔습니다.`;
  if (status === '데이터 부족') return '이번 측정만으로는 판단하기 어렵습니다. 그때까지 지금 감도를 그대로 쓰세요.';
  if (candidate != null && e.sign) {
    if (winner === 0) return '감도를 가리고 비교했을 때 지금 감도에서 더 잘 맞혔습니다. 그대로 쓰세요.';
    if (winner != null) return '감도를 가리고 비교했지만 차이가 뚜렷하지 않았습니다. 지금 감도를 그대로 쓰세요.';
    return e.sign > 0 ? '첫 조준이 표적을 자주 지나칩니다. 감도가 높은 편일 수 있어, 낮춘 감도와 비교해 볼 차례입니다.' : '첫 조준이 표적에 자주 못 미칩니다. 감도가 낮은 편일 수 있어, 높인 감도와 비교해 볼 차례입니다.';
  }
  if (e.conflict) return '방향이나 라운드에 따라 지나치기도 하고 못 미치기도 합니다. 감도 하나로 고칠 수 있는 문제가 아니니 지금 감도를 그대로 쓰세요.';
  if (!Number.isFinite(e.mean) || /감도 고정|비교할 다른 값|cm 구간|추가 8라운드/.test(reason)) return reason;   // 후보를 만들지 않은 까닭이 따로 있다
  const side = e.mean > high ? '지나치는' : e.mean < low ? '못 미치는' : '';
  return side ? `첫 조준이 ${side} 편이지만 감도를 바꿀 만큼 고르게 되풀이되지는 않았습니다. 지금 감도를 그대로 쓰세요.` : '첫 조준이 표적 가까이에서 멈춥니다. 지금 감도를 그대로 쓰세요.';
}

// 비교 안내가 따로 없을 때의 다음 할 일. act: 'again' 다시 재기, 'ladder' 위아래 감도 비교, 'practice' 자유 연습, null 단추 없음
export function resultNext({ status, evidence: e, value, slow, canLadder }) {
  if (status === '변경 권장') return { title: `게임 감도 바꾸기 · ${value}`, body: '바꾼 뒤 며칠 써서 손에 익힌 다음, 새 감도에서 위아래 감도 비교로 한 번 더 확인하세요.', act: null };
  if (status === '데이터 부족') return { title: '조건을 맞춰 다시 재기', act: 'again',
    body: slow ? '측정 중 화면이 느렸습니다. 다른 프로그램을 닫고 화질을 낮음으로 바꾼 뒤 다시 재 보세요.'
      : e.totalHits < 0.7 * e.totalTargets ? `멈춰 있는 표적 ${e.totalTargets}개 중 ${e.totalHits}개를 맞혔습니다. 속도를 조금 늦춰 10개 중 7개 이상 맞히면 판단할 수 있습니다.`
      : '표적을 보자마자 한 번에 조준해서 쏘고, 마지막 라운드까지 같은 자세로 재 보세요.' };
  if (e.conflict) return { title: '어긋난 방향 연습하기', body: '아래 방향별 기록에서 크게 벗어난 방향을 확인한 뒤, 자유 연습으로 다듬어 보세요.', act: 'practice' };
  if (canLadder) return { title: '더 빠른 감도가 있는지 확인하기 (선택)', body: '지금 감도에 손이 익으면 쏠림은 사라집니다. 위아래 10% 감도를 가리고 비교하면 더 빨리 맞히는 감도가 있는지 볼 수 있습니다. 다른 날에 나눠 3번 이상 모읍니다.', act: 'ladder' };
  return null;
}

const dayGap = (a, b) => Math.round((new Date(b).setHours(0, 0, 0, 0) - new Date(a).setHours(0, 0, 0, 0)) / DAY);

// 처음 화면의 한 줄. series: 모으다 만 비교, change: 지금 감도로 바꾸라고 한 시각(그 뒤로 비교한 적이 없을 때만). 할 말이 없으면 null
export function menuNext({ name, series, change, now, minSessions, maxSessions }) {
  if (series.length) {
    const n = series.length, gap = dayGap(series[n - 1].at, now);
    if (gap <= 0) return { text: `${name}를 ${n}번 모았습니다. 오늘은 여기까지 하고 다른 날에 이어서 재세요.`, act: null };
    return { text: n < minSessions ? `${name}를 ${n}번 모았습니다. ${minSessions - n}번 더 재면 판정합니다.` : `${name}를 ${n}번 모았습니다. 최대 ${maxSessions}번 안에 결론이 납니다.`, act: 'ladder' };
  }
  if (change) {
    const gap = dayGap(change, now);
    return gap < 3 ? { text: '새 감도로 바꾸는 중입니다. 3일쯤 써서 손에 익힌 뒤 위아래 감도 비교로 확인하세요.', act: null }
      : { text: `새 감도를 권한 지 ${gap}일이 지났습니다. 위아래 감도 비교로 확인해 볼 때입니다.`, act: 'ladder' };
  }
  return null;
}
// 이 감도로 바꾸라고 한 마지막 시각. 그 뒤로 이 감도에서 비교를 했으면 0
export function changedAt({ runs = [], ladder = [] }, sens, dpi) {
  const at = list => list.reduce((m, e) => Math.max(m, e.at || 0), 0), mine = l => (Array.isArray(l) ? l : []).filter(e => e && e.dpi === dpi);
  const said = Math.max(at(mine(runs).filter(r => r.confirmed && r.chosen === sens && r.sens !== sens)), at(mine(ladder).filter(e => e.closed === 'change' && e.chosen === sens)));
  return said && at(mine(ladder).filter(e => e.sens === sens)) < said ? said : 0;
}

// 방향별 정확도 옆의 한 문장. repeated: 조건이 같은 최근 판의 합, once: 이번 판에서만 본 약한 방향
export function directionNote({ runs, weak, stats }, once) {
  const low = d => `비슷한 표적을 다른 방향에서 쏠 때보다 첫 클릭 명중률이 약 ${Math.round(-d.gap * 100)}%p 낮습니다`;
  if (weak) return `${weak.name} 방향이 되풀이해서 약합니다. 최근 ${runs}판의 ${weak.name} 표적 ${weak.n}개에서 ${low(weak)}.`;
  if (once) {
    const all = stats[once.dir];
    return `이번 판은 ${once.name}에서 ${low(once)}. ` + (runs < 3 ? '한 판으로는 우연일 수 있어, 같은 조건으로 세 판을 재면 되풀이되는지 알려 드립니다.' : `최근 ${runs}판을 합치면 ${all.gap < 0 ? `차이가 ${Math.round(-all.gap * 100)}%p라` : '낮지 않아'} 아직 되풀이되는 약점으로 보지 않습니다.`);
  }
  return runs < 3 ? `뚜렷하게 약한 방향은 없습니다. 같은 조건으로 세 판을 재면 작은 차이까지 합쳐서 봅니다 (지금 ${runs}판).` : `최근 ${runs}판을 합쳐도 뚜렷하게 약한 방향은 없습니다.`;
}

// 한 판 안에서 초반(1~4라운드)과 후반(5~8라운드)이 달랐는지. c: trend.js 의 withinRun
export function changeText(c) {
  if (!c) return '초반과 후반을 견줄 만큼 비슷한 표적이 모이지 않았습니다.';
  const about = `크기와 거리가 비슷한 표적끼리 초반(1~4라운드) ${c.early}개와 후반(5~8라운드) ${c.late}개를 견줬습니다.`, parts = [];
  if (c.firstSign) parts.push(`후반의 첫 클릭 명중률이 약 ${Math.round(Math.abs(c.first) * 100)}%p ${c.firstSign > 0 ? '높았습니다' : '낮았습니다'}.`);
  if (c.timeSign) parts.push(`후반에 맞히는 시간이 약 ${Math.round(Math.abs(c.time) * 100)}% ${c.timeSign < 0 ? '짧았습니다' : '길었습니다'}.`);
  if (!parts.length) return `${about} 뚜렷한 차이는 없습니다.`;
  const better = c.firstSign >= 0 && c.timeSign <= 0, worse = c.firstSign <= 0 && c.timeSign >= 0;
  return `${about} ${parts.join(' ')} ${better ? '손이 풀리는 데 시간이 걸렸을 수 있으니, 재기 전에 자유 연습으로 몸을 풀어 보세요.' : worse ? '뒤로 갈수록 지쳤을 수 있으니, 쉬었다가 다시 재 보세요.' : '빨라진 만큼 정확도가 떨어졌거나 그 반대입니다. 실력의 변화로 보기는 어렵습니다.'}`;
}

// 시간을 나눠 본 뒤의 한마디와 이어 할 연습. p: phases.js 의 phaseTimes
export function phaseAdvice(p) {
  const out = Math.round(p.outside * 100), fix = p.extra == null ? null : Math.max(0, p.outside * p.extra / p.finish), sec = ms => (ms / 1000).toFixed(2) + '초';
  const cost = p.extra > 0 ? ` 밖에서 끝난 표적은 비슷한 다른 표적보다 마무리가 약 ${sec(p.extra)} 길었습니다.` : '';
  if (fix == null ? p.outside >= phaseRules.share : fix >= phaseRules.share) return { text: `첫 이동의 ${out}%가 표적 밖에서 끝났습니다.${cost} 마무리 시간은 주로 이 표적들을 고쳐 조준하는 데 쓰였으니, 첫 이동을 표적에 더 가깝게 멈추는 연습이 먼저입니다.`, drill: 'prec', label: '정밀 플릭 연습' };
  return { text: `첫 이동의 ${100 - out}%가 표적 안에서 끝났습니다.${cost} 마무리 시간은 주로 표적 위에서 확인하고 쏘는 데 쓰였으니, 멈춘 뒤 바로 쏘는 연습이 먼저입니다.`, drill: 'micro', label: '미세 조정 연습' };
}

// 방향 집중 연습 전후로 그 방향이 달라졌는지. e: directions.js 의 practiceEffect
export function effectText(e) {
  const pp = v => `${v > 0 ? '+' : ''}${Math.round(v * 100) || 0}%p`, did = `${e.name} 집중 연습을 ${e.times}번 했습니다.`;
  if (!e.ready) return e.before.runs < 3 ? `${did} 연습 전에 같은 조건으로 잰 측정이 ${e.before.runs}판뿐이라 전후를 견주기 어렵습니다.`
    : `${did} 연습을 시작한 뒤 같은 조건으로 세 판을 재면 전후를 견줘 드립니다 (지금 ${e.after.runs}판).`;
  const move = `다른 방향과의 차이가 연습 전 ${pp(e.before.gap)}에서 연습 뒤 ${pp(e.after.gap)}로 바뀌었습니다`;
  return `${did} ${move}. ${e.sign > 0 ? '우연으로 보기 어려운 만큼 나아졌습니다. 다만 연습 덕분인지까지는 알 수 없습니다. 약한 방향은 연습 전 판도 합쳐서 찾으므로 한동안 그대로 나올 수 있습니다.' : e.sign < 0 ? '우연으로 보기 어려운 만큼 낮아졌습니다.' : '이 정도는 우연히도 나올 수 있는 변화입니다.'}`;
}
