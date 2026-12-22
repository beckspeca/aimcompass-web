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
    assert.equal(await page.evaluate(() => typeof window.__aimfit), 'undefined');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true);
    // 시작 단추는 스크롤하지 않아도 보여야 한다
    assert.equal(await page.evaluate(() => document.getElementById('btnStart').getBoundingClientRect().bottom <= innerHeight), true);
    assert.deepEqual(problems, []);
    await page.close();
  }
});

test('처음 화면의 치우친 미리 보기가 측정 화면에는 남지 않는다', async () => {
  const { page, problems } = await open('?debug');
  const shifted = () => page.evaluate(() => window.__aimfit.viewShifted());
  assert.equal(await shifted(), true);
  await page.evaluate(() => window.__aimfit.startTrack());
  assert.equal(await shifted(), false);
  await page.evaluate(() => window.__aimfit.resize());
  assert.equal(await shifted(), false);
  await page.evaluate(() => window.__aimfit.toMenu());
  assert.equal(await shifted(), true);
  assert.deepEqual(problems, []);
  await page.close();
});

test('가상 사용자의 8라운드가 결과 화면까지 이어지고 화면 문구가 판정 기준과 같다', async () => {
  const { page, problems } = await open('?debug');
  const run = o => page.evaluate(o => {
    const out = window.__aimfit.simulate(o);
    return { phase: window.__aimfit.state().phase, start: out.start, status: document.getElementById('decisionStatus').textContent,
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
