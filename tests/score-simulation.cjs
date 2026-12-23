'use strict';
// 실력이 일정한 가상 사용자의 에임 점수가 판마다 얼마나 흔들리는지, 마지막 세 라운드 평균(6.20까지)과 여덟 라운드 평균(6.21부터)으로 견준다.
// clickFirst: 첫 움직임이 끝나자마자 쏘는 비율. 0이면 늘 고쳐 조준한 뒤 쏘므로 첫 클릭이 거의 다 맞아 점수가 덜 흔들린다.
// 실행: node tests/score-simulation.cjs [조건마다 판 수]
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright');
const root = path.join(__dirname, '..'), runs = +process.argv[2] || 150;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
const sd = a => { const m = mean(a); return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / (a.length - 1)); };

(async () => {
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(req.url.split('?')[0]), file = path.join(root, rel.endsWith('/') ? rel + 'index.html' : rel);
    fs.readFile(file, (err, data) => { res.writeHead(err ? 404 : 200, { 'content-type': types[path.extname(file)] || 'text/plain' }); res.end(err ? '' : data); });
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const jobs = ['valorant', 'apex'].flatMap(game => [0.5, 0].flatMap(clickFirst => [0.07, 0.09].map(noise => ({ game, clickFirst, noise }))));
  const rows = await Promise.all(jobs.map(async job => {
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${server.address().port}/?debug`);
    await page.waitForSelector('#games button');
    const scores = await page.evaluate(({ game, clickFirst, noise, runs }) => {
      const D = window.__aimcompass, ideal = D.games.find(g => g.id === game).sens, avg = a => a.reduce((s, v) => s + v, 0) / a.length;
      return Array.from({ length: runs }, (_, i) => {
        D.simulate({ game, clickFirst, noise, start: ideal, ideal, seed: 1000 * (i + 1) + 7, keep: true });
        const s = D.state().S.hist.map(h => h.aimScore);
        return { rounds: s.length, last3: avg(s.slice(-3)), all8: avg(s) };
      });
    }, { ...job, runs });
    if (scores.some(s => s.rounds !== 8)) throw new Error('여덟 라운드를 마치지 못한 판이 있습니다');
    await page.close();
    return { ...job, last3: scores.map(s => s.last3), all8: scores.map(s => s.all8) };
  }));
  await browser.close(); server.close();
  for (const r of rows) console.log(JSON.stringify({ game: r.game, clickFirst: r.clickFirst, noise: r.noise, runs, sdLast3: +sd(r.last3).toFixed(2), sdAll8: +sd(r.all8).toFixed(2) }));
  // 흔들림 9%와 7%인 사용자의 점수 차이가 판마다의 흔들림의 몇 배인지
  for (const { game, clickFirst } of jobs.filter(j => j.noise === 0.07)) {
    const [good, bad] = [0.07, 0.09].map(noise => rows.find(r => r.game === game && r.clickFirst === clickFirst && r.noise === noise));
    const effect = k => (mean(good[k]) - mean(bad[k])) / Math.sqrt((sd(good[k]) ** 2 + sd(bad[k]) ** 2) / 2);
    console.log(JSON.stringify({ game, clickFirst, compare: '흔들림 9% → 7%', effectLast3: +effect('last3').toFixed(2), effectAll8: +effect('all8').toFixed(2) }));
  }
})();
