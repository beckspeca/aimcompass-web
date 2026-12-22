'use strict';
// index.html이 불러오는 파일의 주소에 내용 해시(SHA-256 앞 10자)를 ?v= 로 붙인다. 고친 파일만 브라우저가 다시 받는다.
// 모듈끼리의 import 에는 ?v= 를 적을 수 없으므로, 모든 모듈의 주소를 import map 으로 바꿔 준다.
// `node scripts/stamp.cjs` 는 고쳐 쓰고, `--check` 는 어긋난 항목이 있으면 실패한다.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const root = path.join(__dirname, '..'), file = path.join(root, 'index.html');
const html = fs.readFileSync(file, 'utf8');
const versioned = ref => `${ref}?v=${crypto.createHash('sha256').update(fs.readFileSync(path.join(root, ref))).digest('hex').slice(0, 10)}`;
const list = dir => fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap(e => e.isDirectory() ? list(`${dir}/${e.name}`) : e.name.endsWith('.js') ? [`${dir}/${e.name}`] : []);

const modules = list('js').sort();
const imports = Object.fromEntries(modules.map(m => ['./' + m, './' + versioned(m)]));
const block = `<script type="importmap">\n${JSON.stringify({ imports }, null, 1)}\n</script>\n${modules.map(m => `<link rel="modulepreload" href="${versioned(m)}">`).join('\n')}\n`;
const next = html
  .replace(/(<!-- modules[^>]*-->\n)[\s\S]*?(<!-- \/modules -->)/, (all, head, tail) => head + block + tail)
  .replace(/((?:href|src)=")([^"?]+)\?v=[0-9a-f]+(")/g, (all, head, ref, tail) => head + versioned(ref) + tail);

if (next === html) process.exit(0);
const old = new Set(html.split('\n')), stale = next.split('\n').filter(l => !old.has(l)).map(l => (l.match(/(?:href|src)="([^"?]+)\?v=/) || [])[1]).filter(Boolean);
const names = [...new Set(stale)].join(', ') || 'import map';
if (process.argv.includes('--check')) { console.error(`?v= 값이 파일 내용과 다릅니다: ${names}\n\`npm run stamp\` 을 실행하세요.`); process.exit(1); }
fs.writeFileSync(file, next); console.log('갱신: ' + names);
