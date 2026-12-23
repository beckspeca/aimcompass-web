'use strict';
// 실제 브라우저에서 페이지를 열고, 내장 가상 사용자로 8라운드를 끝까지 돌려 결과 화면을 확인한다.
// 실행: npm run test:browser (Playwright와 Chromium 필요)
const test = require('node:test'), assert = require('node:assert/strict');
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright');

const root = path.join(__dirname, '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
let server, browser, base;

test.before(async () => {
  server = http.createServer((req, res) => {
    const rel = decodeURIComponent(req.url.split('?')[0]);
    const file = path.join(root, rel.endsWith('/') ? rel + 'index.html' : rel);
    if (!file.startsWith(root)) { res.writeHead(403); res.end(); return; }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'content-type': types[path.extname(file)] || 'text/plain' }); res.end(data);
    });
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${server.address().port}/`;
  browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
});
test.after(async () => { await browser?.close(); server?.close(); });

async function open(query = '', viewport = { width: 1440, height: 900 }) {
  const page = await browser.newPage({ viewport });
  const problems = [];
  page.on('pageerror', e => problems.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('response', r => { if (r.status() >= 400) problems.push(r.status() + ' ' + r.url()); });
  await page.goto(base + query);
  await page.waitForSelector('#games button');
  return { page, problems };
}

test('첫 화면이 오류 없이 열리고 내부 접근은 닫혀 있다', async () => {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const { page, problems } = await open('', viewport);
    assert.equal(await page.locator('#games button').count(), 8);
    assert.equal(await page.evaluate(() => typeof window.__aimcompass), 'undefined');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true);
    // 시작 단추는 스크롤하지 않아도 보여야 한다
    assert.equal(await page.evaluate(() => document.getElementById('btnStart').getBoundingClientRect().bottom <= innerHeight), true);
    assert.deepEqual(problems, []);
    await page.close();
  }
});

test('처음 화면의 치우친 미리 보기가 측정 화면에는 남지 않는다', async () => {
  const { page, problems } = await open('?debug');
  const shifted = () => page.evaluate(() => window.__aimcompass.viewShifted());
  assert.equal(await shifted(), true);
  await page.evaluate(() => window.__aimcompass.startTrack());
  assert.equal(await shifted(), false);
  await page.evaluate(() => window.__aimcompass.resize());
  assert.equal(await shifted(), false);
  await page.evaluate(() => window.__aimcompass.toMenu());
  assert.equal(await shifted(), true);
  assert.deepEqual(problems, []);
  await page.close();
});

test('가상 사용자의 8라운드가 결과 화면까지 이어지고 화면 문구가 판정 기준과 같다', async () => {
  const { page, problems } = await open('?debug');
  const run = o => page.evaluate(o => {
    const out = window.__aimcompass.simulate(o);
    return { phase: window.__aimcompass.state().phase, start: out.start, status: document.getElementById('decisionStatus').textContent,
      text: document.getElementById('resultSheet').innerText };
  }, o);

  const steady = await run({ start: 0.4, ideal: 0.4, seed: 3 });
  assert.equal(steady.phase, 'result');
  assert.equal(steady.status, '유지');
  assert.match(steady.text, /허용 범위\(−9%~\+4%\)/);
  assert.doesNotMatch(steady.text, /비교 후보/);

  // 감도가 손에 익은 값보다 60% 높으면 지나침이 커서 넓은 상한(10%)의 후보가 생긴다.
  const off = await run({ start: 0.64, ideal: 0.4, seed: 5 });
  assert.equal(off.status, '유지');
  assert.match(off.text, /시작 감도 0\.640 · 비교 후보 0\.576/);
  assert.deepEqual(problems, []);
  await page.close();
});

test('위아래 감도 비교를 세 번 모으면 더 잘 맞는 쪽을 권하고, 모으는 동안에는 결과를 가린다', async () => {
  const { page, problems } = await open('?debug');
  const meta = await page.evaluate(() => {
    window.__aimcompass.simulate({ ladder: true, start: 0.5, ideal: 0.5, seed: 1, keep: true });
    window.__aimcompass.toMenu();
    const box = document.getElementById('inSens'); box.value = 0.5; box.dispatchEvent(new Event('input'));
    return document.getElementById('ladderMeta').textContent;
  });
  assert.match(meta, /1번 모음/);
  const got = await page.evaluate(() => {
    const out = [];
    // 손에 익은 감도가 지금보다 조금 낮은 가상 사용자. 기록은 메모리에만 쌓인다(keep).
    for (let i = 0; i < 8; i++) {
      const r = window.__aimcompass.simulate({ ladder: true, start: 0.46, ideal: 0.4, seed: 11 + i, keep: true });
      out.push({ ...r.result, text: document.getElementById('resultSheet').innerText });
      if (['change', 'keep'].includes(r.result.state)) break;
    }
    return out;
  });
  assert.ok(got.length >= 3);
  assert.equal(got[0].state, 'collect');
  assert.equal(got[0].value, 0.46);
  assert.match(got[0].text, /결론이 나면 공개/);
  assert.equal(got.at(-1).state, 'change');
  assert.equal(got.at(-1).value, 0.414);
  assert.match(got.at(-1).text, /변경 권장/);
  assert.deepEqual(problems, []);
  await page.close();
});

test('한 번으로는 안 잡히는 작은 쏠림이 세 번 되풀이되면 위아래 비교를 권한다', async () => {
  const { page, problems } = await open('?debug');
  const got = await page.evaluate(() => [1, 2, 3].map(i => {
    const r = window.__aimcompass.simulate({ start: 0.36, ideal: 0.4, seed: 20 + i, keep: true });
    return { candidate: r.result.candidate, sign: r.result.tendency.sign, offered: !!document.getElementById('btnLadderFromResult') };
  }));
  assert.deepEqual(got.map(g => g.offered), [false, false, true]);
  assert.equal(got[2].sign, -1);
  assert.equal(got[2].candidate, null);
  assert.deepEqual(problems, []);
  await page.close();
});

test('자유 연습이 정한 시간에 끝나고, 결과를 그림으로 저장하고, 기록 추이에 쌓인다', async () => {
  const { page, problems } = await open('?debug');
  const text = await page.evaluate(() => {
    window.__aimcompass.simulate({ practice: { drill: 'prec', len: 60 }, seed: 4 });
    return document.getElementById('resultSheet').innerText;
  });
  assert.match(text, /정밀 플릭 · 첫 클릭 명중률/);
  assert.match(text, /연습한 시간\s*1:00/);
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#btnPracticeShare')]);
  assert.match(download.suggestedFilename(), /^AimCompass_\d{8}_\d{6}\.png$/);
  assert.ok(fs.statSync(await download.path()).size > 20000);

  // 저장된 기록을 넣고 다시 열면 추이 화면이 그 게임의 그래프를 그린다
  await page.evaluate(() => localStorage.setItem('aimfit.v1', JSON.stringify({ gameId: 'cs2', practice: { cs2: [60, 72].map((first, i) => ({
    at: 1e12 + i, drill: 'prec', sens: 1.25, dpi: 800, yaw: 0.022, cfg: 'x', sec: 60, n: 40, first, ms: 700 })) } })));
  await page.reload();
  await page.waitForSelector('#games button');
  await page.click('#btnHistory');
  assert.equal(await page.locator('#histFirst circle').count(), 2);
  await page.selectOption('#histGame', 'apex');
  assert.match(await page.locator('#resultSheet').innerText(), /아직 Apex Legends 기록이 없습니다/);
  await page.click('#btnHistBack');
  assert.equal(await page.locator('#menu').isVisible(), true);
  assert.deepEqual(problems, []);
  await page.close();
});

// 자동 브라우저에서는 실제 마우스 고정이 안 되므로 고정된 것처럼 꾸미고, 페이지가 듣는 진짜 이벤트로 쏜다
async function fakeLock(page) {
  await page.evaluate(() => {
    let locked = null;
    Object.defineProperty(document, 'pointerLockElement', { get: () => locked });
    const change = to => { locked = to; document.dispatchEvent(new Event('pointerlockchange')); };
    Element.prototype.requestPointerLock = async function () { change(this); };
    document.exitPointerLock = () => { if (locked) change(null); };
  });
}

test('자유 연습을 마우스 이벤트로 쏘다가 멈추면 그때까지의 결과를 보여 주고 기록에 남긴다', async () => {
  const { page, problems } = await open('?debug');
  await fakeLock(page);
  await page.uncheck('#optFull', { force: true }).catch(() => page.evaluate(() => { document.getElementById('optFull').checked = false; }));
  await page.click('#btnPractice');
  await page.selectOption('#practiceLen', '0');
  await page.click('#btnPracticeGo');
  await page.waitForTimeout(600);
  const click = () => page.evaluate(() => {
    const { S } = window.__aimcompass.state(), tr = S.R && S.R.trial;
    if (tr) { S.yaw = tr.ty; S.pitch = tr.tp; }
    document.dispatchEvent(new MouseEvent('mousedown', { button: 0 }));
    return S.R ? S.R.trials.length : -1;
  });
  await click();
  for (let i = 0; i < 100 && await click() < 12; i++) await page.waitForTimeout(20);
  assert.match(await page.locator('#hudRound').innerText(), /자유 연습 · 종합/);
  assert.match(await page.locator('#hudCountLabel').innerText(), /연습 시간/);
  await page.evaluate(() => document.exitPointerLock());
  await page.click('#btnPracticeEnd');
  assert.match(await page.locator('#resultSheet').innerText(), /맞힌 표적\s*12 \/ 12/);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('aimfit.v1')).practice.valorant.length), 1);
  assert.deepEqual(problems, []);
  await page.close();
});

test('위아래 비교의 진행과 내 흔들림을 기록 추이에서 보고, 백업 파일로 다른 브라우저에 옮긴다', async () => {
  const { page, problems } = await open('?debug');
  // 가상 사용자의 기록을 이 브라우저의 기록인 것처럼 저장한다(keep). 마지막 저장은 백업 화면을 열기 전에 직접 한다
  const text = await page.evaluate(() => {
    const D = window.__aimcompass;
    D.simulate({ control: true, start: 0.4, ideal: 0.4, seed: 31, noise: 0.1, keep: true });
    const first = document.getElementById('controlNoise').innerText;
    for (const seed of [32, 33]) D.simulate({ ladder: true, start: 0.4, ideal: 0.4, seed, noise: 0.1, keep: true });
    const collecting = document.getElementById('ladderNoise').innerText;
    D.toMenu(); D.showHistory();
    return { first, collecting, sheet: document.getElementById('resultSheet').innerText };
  });
  assert.equal(text.first, '');
  assert.match(text.collecting, /같은 감도에서도 약 \d+%씩 흩어졌습니다/);
  assert.match(text.sheet, /2 \/ 3번\s*모으는 중/);
  assert.match(text.sheet, /같은 표적 110쌍 기준/);
  assert.match(text.sheet, /8% 빠름/);
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#btnBackupSave')]);
  const file = await download.path();

  const other = await (await browser.newContext()).newPage();
  other.on('pageerror', e => problems.push('pageerror: ' + e.message));
  await other.goto(base);
  await other.click('#btnHistory');
  assert.equal(await other.locator('#btnBackupSave').isDisabled(), true);
  await other.setInputFiles('#backupFile', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
  await other.waitForFunction(() => /백업 파일이 아닙니다/.test(document.getElementById('backupMsg').textContent));
  await other.setInputFiles('#backupFile', file);
  await other.waitForFunction(() => /기록 3개를 더했습니다/.test(document.getElementById('backupMsg').textContent));
  assert.match(await other.locator('#resultSheet').innerText(), /2 \/ 3번\s*모으는 중/);
  await other.reload();
  await other.waitForSelector('#games button');
  assert.match(await other.locator('#ladderMeta').innerText(), /2번 모음/);
  assert.deepEqual(problems, []);
  await other.context().close(); await page.close();
});

test('후보가 블라인드 비교에서 확인되지 않으면 넓은 비교로 이어지고, 다른 날에도 처음 화면에서 이어서 모은다', async () => {
  const { page, problems } = await open('?debug');
  await fakeLock(page);
  await page.evaluate(() => { document.getElementById('optFull').checked = false; });
  const first = await page.evaluate(() => {
    const out = window.__aimcompass.simulate({ start: 0.6, ideal: 0.4, seed: 5, compare: true });
    return { winner: out.blind.winner, status: out.result.status, mean: out.result.evidence.mean, text: document.getElementById('resultSheet').innerText };
  });
  assert.equal(first.winner, '우열 보류');
  assert.equal(first.status, '유지');
  assert.match(first.text, /더 넓은 폭으로 비교하기/);
  // 8라운드 결과로 돌아가도 같은 안내가 있고, 누르면 쏠림을 되돌린 두 감도로 시작한다
  await page.click('#btnComparisonBack');
  await page.click('#nextWide [data-wide]');
  const plan = await page.evaluate(() => { const { S } = window.__aimcompass.state(); return { values: S.comparison.values, wide: S.comparison.wide, card: document.getElementById('card').innerText }; });
  assert.equal(plan.wide, true);
  assert.equal(plan.values[0], 0.6);
  assert.ok(plan.values[1] < 0.55 && plan.values[2] < plan.values[1], String(plan.values));
  assert.match(plan.card, /넓은 감도 비교 · 1 \/ 6/);
  assert.doesNotMatch(plan.card, /0\.[3-6]/);

  const after = await page.evaluate(values => {
    const D = window.__aimcompass, inputs = v => { const box = document.getElementById('inSens'); box.value = v; box.dispatchEvent(new Event('input')); };
    document.exitPointerLock(); D.toMenu();
    D.simulate({ ladder: true, values, start: 0.6, ideal: 0.4, seed: 1, keep: true });
    D.toMenu(); inputs(0.6);
    const menu = document.getElementById('btnLadder').innerText;
    const next = [2, 3].map(seed => { const r = D.simulate({ ladder: true, start: 0.6, ideal: 0.4, seed, keep: true }); return r.result; });   // 값을 넘기지 않아도 이어진다
    const text = document.getElementById('resultSheet').innerText;
    D.toMenu(); inputs(0.6);
    return { menu, next, text, closed: document.getElementById('btnLadder').innerText };
  }, plan.values);
  assert.match(after.menu, /넓은 감도 비교\s*1번 모음/);
  assert.equal(after.next[1].state, 'change');
  assert.ok(plan.values.includes(after.next[1].value) && after.next[1].value !== 0.6);
  assert.match(after.text, /변경 권장/);
  assert.match(after.closed, /위아래 감도 비교\s*±10%/);
  assert.deepEqual(problems, []);
  await page.close();
});

test('창을 두 개 열어 두고 번갈아 저장해도 서로의 기록을 지우지 않는다', async () => {
  const context = await browser.newContext(), a = await context.newPage(), b = await context.newPage();
  for (const p of [a, b]) { await p.goto(base + '?debug'); await p.waitForSelector('#games button'); }
  const shot = p => p.evaluate(() => { const D = window.__aimcompass; D.startPractice({ drill: 'prec', len: 60 }); });
  await a.evaluate(() => { const d = JSON.parse(localStorage.getItem('aimfit.v1') || '{}'); d.practice = { cs2: [{ at: 1, drill: 'prec', sens: 1, dpi: 800, yaw: 0.022, cfg: 'x', sec: 60, n: 20, first: 50, ms: 700 }] }; localStorage.setItem('aimfit.v1', JSON.stringify(d)); });
  await b.waitForTimeout(300);
  await shot(b);   // 연습을 시작하면 고른 과제를 저장한다
  const left = await b.evaluate(() => JSON.parse(localStorage.getItem('aimfit.v1')));
  assert.equal(left.practiceOpt.drill, 'prec');
  assert.equal(left.practice.cs2.length, 1);
  await context.close();
});

test('결과마다 쉬운 말의 판정과 다음에 할 일이 하나씩 나오고, 처음 화면은 이어서 잴 비교를 알린다', async () => {
  const { page, problems } = await open('?debug');
  const run = o => page.evaluate(o => {
    window.__aimcompass.simulate(o);
    const shown = [...document.querySelectorAll('#resultSheet .nextstep')].filter(e => e.offsetParent);
    return { reason: document.getElementById('decisionReason').textContent, next: shown.map(e => e.innerText), folded: !document.getElementById('foldDetail').open };
  }, o);
  const keep = await run({ start: 0.4, ideal: 0.4, seed: 3 });
  assert.match(keep.reason, /표적 가까이에서 멈춥니다/);
  assert.equal(keep.next.length, 1); assert.match(keep.next[0], /더 빠른 감도가 있는지/);
  assert.equal(keep.folded, true);
  await page.click('#foldDetail summary');
  assert.equal(await page.locator('#directionTable').isVisible(), true);
  const off = await run({ start: 0.6, ideal: 0.4, seed: 5 });
  assert.match(off.reason, /낮춘 감도와 비교/);
  assert.equal(off.next.length, 1); assert.match(off.next[0], /두 감도를 가리고 비교하기/);
  const idle = await run({ start: 0.4, ideal: 0.4, seed: 3, idle: true });
  assert.match(idle.reason, /판단하기 어렵습니다/);
  assert.equal(idle.next.length, 1); assert.match(idle.next[0], /개 중 0개를 맞혔습니다/);

  await page.evaluate(() => {
    const e = { at: Date.now() - 86400000, sens: 0.4, dpi: 800, yaw: 0.07, conditions: JSON.stringify([103, 1, 1, 1, true, 1]), values: [0.4, 0.36, 0.44], arms: { 1: { n: 22, sum: 0, sq: 1, first: 0, diff: 5 } } };
    localStorage.setItem('aimfit.v1', JSON.stringify({ gameId: 'valorant', dpi: 800, games: { valorant: { sens: 0.4, ladder: [e] } } }));
  });
  await page.reload();
  await page.waitForSelector('#games button');
  assert.match(await page.locator('#menuNext').innerText(), /1번 모았습니다\. 2번 더 재면 판정합니다\.\s*이어서 재기/);
  assert.deepEqual(problems, []);
  await page.close();
});

test('방향별 정확도 그래프가 표와 같은 값을 그리고, 표적이 적은 방향은 비워 둔다', async () => {
  const { page, problems } = await open('?debug');
  await page.evaluate(() => window.__aimcompass.simulate({ game: 'apex', start: 1.5, ideal: 1.5, seed: 4, noise: 0.12, clickFirst: 0.6 }));
  assert.equal(await page.locator('#radarChart').isVisible(), true);
  const read = () => page.evaluate(() => ({
    rows: [...document.querySelectorAll('#radarTable tbody tr')].map(r => [...r.children].map(c => c.textContent)),
    labels: [...document.querySelectorAll('#radarChart text[font-weight="700"]')].map(t => t.textContent),
    // 첫 클릭 명중 도형의 꼭짓점까지의 거리로 그린 값을 되짚는다
    drawn: (document.querySelector('#radarChart [data-series="2"]')?.getAttribute('d').match(/[\d.]+ [\d.]+/g) || []).map(p => { const [x, y] = p.split(' '); return Math.round(Math.hypot(x - 230, y - 200) / 1.38); }) }));
  const all = await read(), shown = all.rows.filter(r => r[2] !== '—');
  assert.equal(all.rows.length, 8);
  assert.ok(shown.some(r => r[2] !== '100%'), JSON.stringify(all.rows));
  assert.deepEqual(all.drawn.map(v => v + '%'), shown.map(r => r[2]));
  assert.deepEqual(all.labels, all.rows.map(r => r[2] === '—' ? '자료 부족' : r[2]));
  await page.selectOption('#directionRound', '1');
  const one = await read();
  assert.ok(one.rows.some(r => +r[1] < 3 && r[2] === '—'));
  await page.hover('#radarChart path[data-i="0"]');
  assert.match(await page.locator('#radarChart .tip').innerText(), /오른쪽 · 표적 \d+개/);
  assert.deepEqual(problems, []);
  await page.close();
});

test('되풀이되는 약한 방향을 찾아 그 방향의 집중 연습으로 잇고, 기록을 따로 남긴다', async () => {
  const { page, problems } = await open('?debug');
  const o = { game: 'apex', start: 1.5, ideal: 1.5, noise: 0.04, clickFirst: 0.9, lean: 0.3, keep: true };
  const first = await page.evaluate(o => { window.__aimcompass.simulate({ ...o, seed: 1 }); return document.getElementById('radarNote').textContent; }, o);
  assert.match(first, /같은 조건으로 세 판을 재면/);
  const last = await page.evaluate(o => { for (const seed of [2, 3]) window.__aimcompass.simulate({ ...o, seed }); return document.getElementById('radarNote').textContent; }, o);
  assert.match(last, /오른쪽.* 방향이 되풀이해서 약합니다\. 최근 3판/);
  const label = await page.locator('#btnWeakDir').innerText();
  await page.click('#btnWeakDir');
  const dir = await page.evaluate(() => window.__aimcompass.state().S.practice.dir);
  assert.ok([0, 1, 7].includes(dir)); assert.match(label, /오른쪽.* 집중 연습/);
  await page.evaluate(() => { document.exitPointerLock(); window.__aimcompass.toMenu(); });

  // 여덟 방향 모두에서, 배치가 좁은 게임이라도 고른 방향의 표적이 가장 자주 나온다
  for (const game of ['apex', 'valorant']) for (let d = 0; d < 8; d++) {
    const share = await page.evaluate(([game, d]) => { const D = window.__aimcompass; D.simulate({ game, start: 1, ideal: 1, seed: 5 + d, practice: { drill: 'dir', dir: d, len: 60 } });
      const box = document.getElementById('resultSheet').innerText.match(/맞힌 표적\s*(\d+) \/ (\d+)/); return { focus: +box[2], text: document.getElementById('resultSheet').innerText }; }, [game, d]);
    assert.match(share.text, /방향 집중/);
    assert.ok(share.focus >= 15, `${game} ${d}: ${share.focus}`);
  }

  // 처음 화면에서는 약한 방향을 미리 골라 둔다
  await page.evaluate(() => { window.__aimcompass.selectGame('apex'); window.__aimcompass.toMenu(); });
  await page.click('#btnPractice'); await page.selectOption('#practiceDrill', 'dir');
  assert.equal(await page.locator('#practiceDir').inputValue(), String(dir));
  await page.selectOption('#practiceDrill', 'prec');
  assert.equal(await page.locator('#practiceDir').isVisible(), false);
  await page.click('#btnPracticeClose');
  await page.click('#btnHistory');
  assert.match(await page.locator('#histDirNote').innerText(), /되풀이해서 약합니다/);
  assert.deepEqual(problems, []);
  await page.close();
});

test('실력이 일정하면 초반과 후반이 달라졌다고 하지 않고, 세 판부터 평소 범위와 견준다', async () => {
  const { page, problems } = await open('?debug');
  const o = { start: 0.4, ideal: 0.4, noise: 0.09, clickFirst: 0.7 };
  const flat = await page.evaluate(o => { let changed = 0; for (let seed = 1; seed <= 20; seed++) { window.__aimcompass.simulate({ ...o, seed }); changed += !/뚜렷한 차이는 없습니다/.test(document.getElementById('dashChange').textContent); } return changed; }, o);
  assert.ok(flat <= 1, String(flat));
  const cards = () => page.evaluate(() => [...document.querySelectorAll('.dash-card')].map(c => c.innerText));
  assert.ok((await cards()).every(t => /지난 판이 없습니다/.test(t)));
  const seen = await page.evaluate(o => { for (const seed of [1, 2, 3, 4]) window.__aimcompass.simulate({ ...o, seed, keep: true }); return document.querySelectorAll('.dash-card .delta').length; }, o);
  assert.equal(seen, 4);
  assert.ok((await cards()).every(t => /지난 3판 평균/.test(t)));
  // 갑자기 크게 흔들린 판은 평소보다 나쁘다고 알린다
  const bad = await page.evaluate(o => { window.__aimcompass.simulate({ ...o, noise: 0.3, clickFirst: 1, seed: 9, keep: true }); return document.querySelector('.dash-cards').innerText; }, o);
  assert.match(bad, /평소보다 나쁨/);
  assert.deepEqual(problems, []);
  await page.close();
});

test('맞히는 시간을 나눠 보여 주고 맞는 연습으로 이으며, 재지 못한 값은 지어내지 않는다', async () => {
  const { page, problems } = await open('?debug', { width: 390, height: 844 });
  const seen = await page.evaluate(() => {
    const D = window.__aimcompass;
    for (const seed of [1, 2, 3, 4]) D.simulate({ start: 0.4, ideal: 0.4, seed, noise: 0.12, keep: true });
    const p = D.summarizeAimRun(D.state().S.hist).phases;
    return { p, bar: document.querySelectorAll('.phase-bar i').length, text: document.getElementById('phasePanel').innerText, wide: document.documentElement.scrollWidth, chart: document.querySelector('#aimChartBox svg').getAttribute('viewBox') };
  });
  assert.equal(seen.bar, 3); assert.match(seen.text, /평소 0\.\d\d~0\.\d\d초/);
  assert.ok(seen.p.react > 150 && seen.p.react < 260, String(seen.p.react));
  assert.equal(seen.wide, 390); assert.match(seen.chart, /^0 0 400 /);
  const label = await page.locator('#btnPhase').innerText();
  await page.evaluate(() => document.getElementById('btnPhase').click());
  assert.equal(await page.evaluate(() => window.__aimcompass.state().S.practice.drill.name) + ' 연습', label);
  await page.evaluate(() => { document.exitPointerLock(); const D = window.__aimcompass; D.toMenu(); D.simulate({ start: 0.4, ideal: 0.4, seed: 1, idle: true }); });
  assert.doesNotMatch(await page.locator('#resultSheet').innerHTML(), /190 ms|NaN|undefined/);
  assert.deepEqual(problems, []);
  await page.close();
});

test('실력에 맞춰 크기가 바뀌는 연습을 하고, 전후 측정을 견준다', async () => {
  const { page, problems } = await open('?debug');
  const size = (noise, seed) => page.evaluate(([noise, seed]) => { window.__aimcompass.simulate({ start: 0.4, ideal: 0.4, noise, seed, clickFirst: 1, practice: { drill: 'dir', dir: 0, len: 180, adapt: true } }); return parseInt(document.querySelector('.hero .num').textContent, 10); }, [noise, seed]);
  const good = await size(0.05, 3), poor = await size(0.12, 3);
  assert.ok(good < poor * 0.8, `${good} ${poor}`);
  // 크기를 바꾸지 않는 연습은 예전 그대로다
  assert.equal(await page.evaluate(() => { const D = window.__aimcompass; D.simulate({ start: 0.4, ideal: 0.4, seed: 1, practice: { drill: 'prec', len: 60 } }); return D.state().S.practice.scales.length; }), 0);
  await page.evaluate(() => window.__aimcompass.toMenu());
  await page.click('#btnPractice'); await page.check('#practiceAdapt'); await page.click('#btnPracticeGo');
  assert.match(await page.locator('#card').innerText(), /놓치면 커집니다/);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('aimfit.v1')).practiceOpt.adapt), 1);
  await page.evaluate(() => { document.exitPointerLock(); window.__aimcompass.toMenu(); });

  const text = await page.evaluate(() => {
    const D = window.__aimcompass, o = { game: 'apex', start: 1.5, ideal: 1.5, noise: 0.04, clickFirst: 0.9, keep: true }, realNow = Date.now;
    let t = 1000; Date.now = () => (t += 1000);
    try {
      for (const seed of [1, 2, 3]) D.simulate({ ...o, seed, lean: 0.3 });
      const P = JSON.parse(JSON.stringify(D.state().S.weakDir));
      D.practiceLog('apex', { at: Date.now(), drill: 'dir', dir: P, adapt: 1, size: 90, sens: 1.5, dpi: 800, yaw: 0.022, cfg: 'x', sec: 60, n: 40, first: 70, ms: 600 });
      for (const seed of [4, 5, 6]) D.simulate({ ...o, seed });
    } finally { Date.now = realNow; }
    return document.getElementById('dirEffect').textContent;
  });
  assert.match(text, /집중 연습을 1번 했습니다.*우연으로 보기 어려운 만큼 나아졌습니다/);
  await page.evaluate(() => window.__aimcompass.showHistory('apex'));
  assert.match(await page.locator('#resultSheet').innerText(), /열에 일곱쯤 맞히는 표적 크기/);
  assert.deepEqual(problems, []);
  await page.close();
});
