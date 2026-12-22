'use strict';
const { test } = require('node:test'), assert = require('node:assert/strict');
const { verdictText, resultNext, menuNext, changedAt } = require('../js/advice.js');
const band = [-0.09, 0.04], say = o => verdictText({ status: '유지', candidate: null, value: '0.380', reason: '수치 근거', band, ...o, evidence: { sign: 0, conflict: false, mean: 0, ...o.evidence } });

test('판정마다 쉬운 말로 알리고, 수치로 된 까닭은 그대로 옮기지 않는다', () => {
  assert.match(say({}), /표적 가까이에서 멈춥니다/);
  assert.match(say({ evidence: { mean: 0.07 } }), /지나치는 편이지만/);
  assert.match(say({ evidence: { mean: -0.12 } }), /못 미치는 편이지만/);
  assert.match(say({ evidence: { mean: 0.07, conflict: true } }), /감도 하나로 고칠 수 있는 문제가 아니니/);
  assert.match(say({ candidate: 0.38, evidence: { mean: 0.2, sign: 1 } }), /낮춘 감도와 비교/);
  assert.match(say({ candidate: 0.42, evidence: { mean: -0.2, sign: -1 } }), /높인 감도와 비교/);
  assert.match(say({ candidate: 0.38, winner: 0, evidence: { mean: 0.2, sign: 1 } }), /지금 감도에서 더 잘/);
  assert.match(say({ candidate: 0.38, winner: '우열 보류', evidence: { mean: 0.2, sign: 1 } }), /차이가 뚜렷하지 않았습니다/);
  assert.match(say({ status: '변경 권장', candidate: 0.38, winner: 1, evidence: { mean: 0.2, sign: 1 } }), /0\.380에서/);
  assert.match(say({ status: '데이터 부족' }), /판단하기 어렵습니다/);
  assert.equal(say({ reason: '감도 고정 모드로 측정했습니다.', evidence: { mean: 0.2 } }), '감도 고정 모드로 측정했습니다.');
});

test('다음에 할 일은 판정과 부족했던 까닭에 맞게 하나만 고른다', () => {
  const next = o => resultNext({ status: '유지', value: '0.4', slow: false, canLadder: true, ...o, evidence: { totalHits: 90, totalTargets: 94, ...o.evidence } });
  assert.equal(next({}).act, 'ladder');
  assert.equal(next({ canLadder: false }), null);
  assert.equal(next({ evidence: { conflict: true } }).act, 'practice');
  assert.equal(next({ status: '변경 권장' }).act, null);
  assert.match(next({ status: '데이터 부족', slow: true }).body, /화면이 느렸습니다/);
  assert.match(next({ status: '데이터 부족', evidence: { totalHits: 40 } }).body, /94개 중 40개/);
});

test('처음 화면은 날짜를 보고 이어서 잴 때와 쉴 때를 알린다', () => {
  const at = (d, h = 12) => new Date(2026, 0, d, h).getTime(), rules = { minSessions: 3, maxSessions: 8, name: '위아래 감도 비교' };
  const menu = o => menuNext({ series: [], change: 0, now: at(10), ...rules, ...o });
  assert.equal(menu({}), null);
  assert.equal(menu({ series: [{ at: at(10, 9) }] }).act, null);
  assert.equal(menu({ series: [{ at: at(9, 23) }], now: at(10, 1) }).act, 'ladder');   // 자정을 넘기면 다른 날이다
  assert.match(menu({ series: [{ at: at(8) }, { at: at(9) }] }).text, /1번 더 재면/);
  assert.match(menu({ series: [6, 7, 8, 9].map(d => ({ at: at(d) })) }).text, /최대 8번/);
  assert.equal(menu({ change: at(9) }).act, null);
  assert.equal(menu({ change: at(5) }).act, 'ladder');
});

test('권한 감도를 지금 쓰고 있고 그 뒤로 비교하지 않았을 때만 바꾼 시각을 돌려준다', () => {
  const runs = [{ at: 5, sens: 0.4, dpi: 800, chosen: 0.38, confirmed: true }], closed = { at: 7, sens: 0.4, dpi: 800, closed: 'change', chosen: 0.36 };
  assert.equal(changedAt({ runs }, 0.38, 800), 5);
  assert.equal(changedAt({ runs }, 0.4, 800), 0);
  assert.equal(changedAt({ runs }, 0.38, 1600), 0);
  assert.equal(changedAt({ ladder: [closed] }, 0.36, 800), 7);
  assert.equal(changedAt({ ladder: [closed, { at: 9, sens: 0.36, dpi: 800 }] }, 0.36, 800), 0);
  assert.equal(changedAt({}, 0.4, 800), 0);
});
