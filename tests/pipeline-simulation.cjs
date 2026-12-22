'use strict';
// 가상 사용자로 8라운드 판정 전체를 반복해, 시작 감도가 손에 익은 감도와 어긋난 정도별로 후보가 생기는 비율을 센다.
// 실행: node tests/pipeline-simulation.cjs [조건] [반복 수] [비율,비율]   (조건: default, noisy, carry, overlap, lean, cs2, r6, apex)
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright');

const root = path.join(__dirname, '..');
const variants = {
  default: {},                        // 표적마다 5% 흔들림, 새 감도에 절반까지 적응
  noisy: { noise: 0.10, wild: 0.1 },  // 10% 흔들림, 표적 10개 중 1개는 크게 빗나감
  carry: { carry: true },             // 어떤 감도든 끝까지 적응한 손
  overlap: { overlap: 30, clickFirst: 0.3 },
  lean: { lean: 0.25 },               // 오른쪽 표적에서만 25% 지나치는 손버릇
  cs2: { game: 'cs2' }, r6: { game: 'r6' }, apex: { game: 'apex' },
};
const name = process.argv[2] || 'default', runs = +process.argv[3] || 200, V = variants[name];
if (!V) { console.error('조건: ' + Object.keys(variants).join(', ')); process.exit(1); }
const ratios = process.argv[4] ? process.argv[4].split(',').map(Number) : [0.7, 0.8, 0.9, 0.95, 1, 1.05, 1.1, 1.2, 1.4, 1.6];
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

(async () => {
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(req.url.split('?')[0]), file = path.join(root, rel.endsWith('/') ? rel + 'index.html' : rel);
    fs.readFile(file, (err, data) => { res.writeHead(err ? 404 : 200, { 'content-type': types[path.extname(file)] || 'text/plain' }); res.end(err ? '' : data); });
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(`http://127.0.0.1:${server.address().port}/?debug`);
  await page.waitForSelector('#games button');
  for (const ratio of ratios) {
    const row = await page.evaluate(({ ratio, runs, V }) => {
      const game = window.__aimcompass.games.find(g => g.id === (V.game || 'valorant'));
      let candidates = 0, right = 0, sum = 0, n = 0;
      for (let s = 1; s <= runs; s++) {
        const out = window.__aimcompass.simulate({ ...V, ideal: game.sens, start: +(game.sens * ratio).toFixed(game.dec), seed: 1000 * s + 7 });
        if (!out.result) continue;
        if (Number.isFinite(out.result.evidence.mean)) { sum += out.result.evidence.mean; n++; }
        if (out.result.candidate != null) { candidates++; if (Math.sign(out.start - out.result.candidate) === Math.sign(ratio - 1)) right++; }
      }
      return { ratio, runs, candidates, rightDirection: right, meanError: n ? +(sum / n).toFixed(3) : null };
    }, { ratio, runs, V });
    console.log(JSON.stringify({ variant: name, ...row }));
  }
  await browser.close(); server.close();
})();
