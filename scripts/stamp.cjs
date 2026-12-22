'use strict';
// index.html이 불러오는 파일의 ?v= 값을 내용 해시(SHA-256 앞 10자)로 맞춘다.
// `node scripts/stamp.cjs` 는 고쳐 쓰고, `--check` 는 어긋난 항목이 있으면 실패한다.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const root = path.join(__dirname, '..'), file = path.join(root, 'index.html');
const html = fs.readFileSync(file, 'utf8');
const stale = [];
const next = html.replace(/((?:href|src)=")([^"?]+)\?v=([0-9a-f]+)(")/g, (all, head, ref, old, tail) => {
  const hash = crypto.createHash('sha256').update(fs.readFileSync(path.join(root, ref))).digest('hex').slice(0, 10);
  if (hash !== old) stale.push(ref);
  return `${head}${ref}?v=${hash}${tail}`;
});
if (process.argv.includes('--check')) {
  if (stale.length) { console.error('?v= 값이 파일 내용과 다릅니다: ' + stale.join(', ') + '\n`npm run stamp` 을 실행하세요.'); process.exit(1); }
} else if (stale.length) { fs.writeFileSync(file, next); console.log('갱신: ' + stale.join(', ')); }
