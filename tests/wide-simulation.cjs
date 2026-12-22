'use strict';
// 감도가 크게 어긋난 가상 사용자가 8라운드에서 후보를 얻은 뒤, 44개 블라인드 비교와 넓은 감도 비교(최대 8회)가 각각 변경을 권하는 비율을 센다.
// 실행: node tests/wide-simulation.cjs [반복 수]
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright');
const root = path.join(__dirname, '..'), runs = +process.argv[2] || 40;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const variants = { default: {}, noisy: { noise: 0.1, wild: 0.1 } };

(async () => {
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(req.url.split('?')[0]), file = path.join(root, rel.endsWith('/') ? rel + 'index.html' : rel);
    fs.readFile(file, (err, data) => { res.writeHead(err ? 404 : 200, { 'content-type': types[path.extname(file)] || 'text/plain' }); res.end(err ? '' : data); });
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  await Promise.all(Object.entries(variants).map(async ([variant, V]) => {
    for (const ratio of [0.7, 0.8, 1.2, 1.4, 1.6]) {
      const page = await browser.newPage();
      await page.goto(`http://127.0.0.1:${server.address().port}/?debug`);
      await page.waitForSelector('#games button');
      const row = await page.evaluate(({ V, ratio, runs }) => {
        const D = window.__aimcompass, game = D.games.find(g => g.id === 'valorant'), ideal = game.sens, start = +(ideal * ratio).toFixed(3), off = v => Math.abs(Math.log(v / ideal));
        let candidates = 0, blind = 0, wide = 0, worse = 0, after = 0, sessions = 0;
        for (let i = 1; i <= runs; i++) {
          const out = D.simulate({ ...V, start, ideal, seed: 1000 * i + 7, compare: true });
          if (!out.blind) continue;
          candidates++;
          if (out.result.status === '변경 권장') blind++;
          const values = D.wideValuesFor({ game, sens: start, dpi: 800 }, out.result.evidence.mean);
          if (!values) continue;
          for (let k = 0; k < 8; k++) {
            const got = D.simulate({ ...V, ladder: true, values, start, ideal, seed: 7700 * i + k, keep: true });
            if (got.result.state === 'collect' || got.result.state === 'more') continue;
            sessions += got.result.sessions;
            if (got.result.state === 'change') { wide++; after += got.result.value / ideal; if (off(got.result.value) >= off(start)) worse++; }
            break;
          }
        }
        return { ratio, runs, candidates, blindChange: blind, wideChange: wide, fartherThanStart: worse, meanRatioAfter: wide ? +(after / wide).toFixed(2) : null, meanSessions: +(sessions / candidates).toFixed(1) };
      }, { V, ratio, runs });
      console.log(JSON.stringify({ variant, ...row }));
      await page.close();
    }
  }));
  await browser.close(); server.close();
})();
