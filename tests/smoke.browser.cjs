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
