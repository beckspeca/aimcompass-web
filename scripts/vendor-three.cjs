'use strict';
// js/ 의 코드가 쓰는 THREE.* 만 골라 js/vendor/three.min.js 하나로 묶는다. three.js 버전을 올리거나 새 클래스를 쓰면 다시 실행한다.
// 실행: npm run vendor (package.json 에 고정한 three 와 esbuild 를 쓴다)
const fs = require('node:fs'), path = require('node:path');
const esbuild = require('esbuild');
const root = path.join(__dirname, '..'), js = path.join(root, 'js');
const code = fs.readdirSync(js).filter(f => f.endsWith('.js')).map(f => fs.readFileSync(path.join(js, f), 'utf8')).join('\n');
const names = [...new Set([...code.matchAll(/\bTHREE\.(\w+)/g)].map(m => m[1]))].sort();
const { version } = JSON.parse(fs.readFileSync(path.join(root, 'node_modules/three/package.json'), 'utf8'));
esbuild.buildSync({
  stdin: { contents: `export { ${names.join(', ')} } from 'three';`, resolveDir: root },
  bundle: true, minify: true, format: 'esm', target: 'es2022', legalComments: 'none', outfile: path.join(js, 'vendor/three.min.js'),
  banner: { js: `/** @license three.js r${version.split('.')[1]} (three@${version}) · Copyright 2010-2026 three.js authors · SPDX-License-Identifier: MIT */` },
});
console.log(`three@${version}: ${names.length}개 항목, ${(fs.statSync(path.join(js, 'vendor/three.min.js')).size / 1024).toFixed(0)} KB`);
