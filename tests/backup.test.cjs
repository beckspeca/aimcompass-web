'use strict';
const { test } = require('node:test'), assert = require('node:assert/strict');
const { KEEP, makeBackup, readBackup, mergeBackup } = require('../js/backup.js');

const key = { dpi: 800, yaw: 0.07 };
const run = at => ({ at, sens: 0.4, ...key, rev: '6.15', firstBasis: 'targets', conditions: '[103,1,"auto"]', status: '유지', chosen: 0.4, aimScore: 70, firstRate: 80, cross: false, bias: 0.01, dirs: Array.from({ length: 8 }, () => [9, 6, 6.2, 1.1, 5]) });
const arm = { n: 22, sum: 0.1, sq: 0.9, first: 1, diff: 5 };
const lad = (at, extra) => ({ at, sens: 0.4, ...key, conditions: '[103]', values: [0.4, 0.36, null], arms: { 1: arm }, ...extra });
const shot = at => ({ at, sens: 0.4, ...key, drill: 'prec', cfg: '[]', sec: 60, n: 40, first: 70, ms: 650 });
const full = () => ({ gameId: 'cs2', dpi: 1600, cfg: { size: 1.3 }, inScale: 2, qual: 'low',
  games: { valorant: { sens: 0.35, fov: 103, yaw: 0.07, runs: [run(1), run(2)], ladder: [lad(3), lad(4, { closed: 'keep', chosen: 0.4 })], noise: [{ at: 5, sens: 0.4, ...key, conditions: '[103]', arm }] } },
  track: { valorant: [{ at: 6, sens: 0.4, ...key, fov: 103, rad: 1, inputScale: 1, raw: true, on: 60, off: 40, lag: 0, gain: 1 }] }, practice: { valorant: [{ ...shot(7), drill: 'dir', dir: 3 }] } });
const pass = d => readBackup(JSON.stringify(makeBackup(d, '6.15')));

test('빈 브라우저에서 되살리면 기록과 설정이 그대로 돌아오고, 이 PC에만 맞는 값은 옮기지 않는다', () => {
  const src = full(), saved = {}, got = mergeBackup(saved, pass(src));
  assert.deepEqual(got, { added: 7, kept: 0 });
  assert.deepEqual(saved.games, src.games); assert.deepEqual(saved.track, src.track); assert.deepEqual(saved.practice, src.practice);
  assert.equal(saved.gameId, 'cs2'); assert.equal(saved.dpi, 1600); assert.equal(saved.cfg.size, 1.3);
  assert.equal(saved.inScale, undefined); assert.equal(saved.qual, undefined);
  assert.deepEqual(mergeBackup(saved, pass(src)), { added: 0, kept: 7 });
});

test('이미 쓰던 브라우저에서는 설정을 지키고 기록만 시간 순서로 더하며, 보관 개수를 넘으면 오래된 것부터 뺀다', () => {
  const mine = { dpi: 400, games: { valorant: { sens: 0.5, runs: [{ ...run(1.5), status: '변경 권장' }, { ...run(2), aimScore: 99 }] } } };
  assert.deepEqual(mergeBackup(mine, pass(full())), { added: 6, kept: 1 });
  assert.equal(mine.dpi, 400); assert.equal(mine.games.valorant.sens, 0.5);
  assert.deepEqual(mine.games.valorant.runs.map(r => r.at), [1, 1.5, 2]);
  assert.equal(mine.games.valorant.runs[2].aimScore, 99);
  const many = { practice: { valorant: Array.from({ length: KEEP.practice }, (_, i) => shot(100 + i)) } };
  assert.equal(mergeBackup(many, pass({ practice: { valorant: [shot(1), shot(500)] } })).added, 1);
  assert.equal(many.practice.valorant.length, KEEP.practice);
  assert.equal(many.practice.valorant.at(-1).at, 500);
});

test('손댄 파일의 태그, 틀린 형, 모르는 게임은 들어오지 않는다', () => {
  const bad = { games: { valorant: { sens: '<b>', runs: [{ ...run(1), status: '<img src=x onerror=alert(1)>', aimScore: '<i>', conditions: 'a<b', extra: 1, dirs: [['<b>']] }, { ...run(2), sens: '0.4' }, null, 3],
    ladder: [lad(3, { values: [0.4, '<b>', null] }), lad(4, { arms: {} }), lad(5, { values: [0.9, 0.36, null] })], noise: [{ at: 1, sens: 1, ...key, conditions: 'x' }] }, hack: { runs: [run(9)] } },
    practice: { valorant: [{ ...shot(1), drill: '<b>' }] }, dpi: 5 };
  const saved = {}, text = JSON.stringify({ app: 'AimCompass', kind: 'backup', fmt: 1, data: bad }).replace('"dpi":5', '"dpi":5,"__proto__":{"polluted":1}');
  assert.deepEqual(mergeBackup(saved, readBackup(text)), { added: 1, kept: 0 });
  assert.doesNotMatch(JSON.stringify(saved), /[<>]|extra|hack/);
  assert.equal(saved.dpi, undefined); assert.equal({}.polluted, undefined);
});

test('다른 파일이면 까닭을 알린다', () => {
  assert.throws(() => readBackup('no'), /백업 파일이 아닙니다/);
  assert.throws(() => readBackup('null'), /백업 파일이 아닙니다/);
  assert.throws(() => readBackup('{"app":"AimCompass","fmt":1,"runs":[]}'), /마우스 움직임/);
  assert.throws(() => readBackup('{"app":"AimCompass","kind":"backup","fmt":9}'), /더 새로운 판/);
});
