// 게임별 연습장 모형
import * as THREE from './vendor/three.min.js';
import { RAD, mulberry32, hashStr } from './util.js';
import { renderer, scene, camera, GEO, arena, setArena, maxAniso, QL, Q, shadowDirty } from './engine.js';

export function buildArena(id) {
  if (arena && arena.id === id) return;
  if (arena) { scene.remove(arena.group); for (const d of arena.disp) d.dispose(); if (arena.sun) arena.sun.shadow.dispose(); }
  const group = new THREE.Group(), disp = [], rnd = mulberry32(hashStr(id) || 1);
  const a = {
    rnd,
    mat(color, o = {}) {
      // 거친 면은 반사가 거의 없는 Lambert 로 그린다. 최신 표준 재질은 비스듬히 본 바닥을 예전보다 밝게 그려 어두운 연습장의 대비가 줄어든다
      const rough = o.rough ?? 0.9, metal = o.metal ?? 0, base = { color, map: o.map || null, flatShading: !!o.flat };
      const m = rough >= 0.6 && !metal ? new THREE.MeshLambertMaterial(base) : new THREE.MeshStandardMaterial({ ...base, roughness: rough, metalness: metal });
      disp.push(m); return m;
    },
    glow(color, o = {}) { const m = new THREE.MeshBasicMaterial({ color, fog: o.fog !== false }); disp.push(m); return m; },
    tex(size, draw, rx = 1, ry = 1) {
      const c = document.createElement('canvas'); c.width = c.height = size;
      draw(c.getContext('2d'), size, mulberry32(hashStr(id + size + rx)));
      const t = new THREE.CanvasTexture(c);
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso;
      disp.push(t); return t;
    },
    add(geo, m, x, y, z, sx, sy, sz, o = {}) {
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.set(x, y, z); mesh.scale.set(sx, sy, sz);
      if (o.ry) mesh.rotation.y = o.ry;
      if (o.rx) mesh.rotation.x = o.rx;
      if (o.rz) mesh.rotation.z = o.rz;
      mesh.castShadow = o.cast !== false; mesh.receiveShadow = o.recv !== false;
      group.add(mesh); return mesh;
    },
    box(w, h, d, m, x, y, z, o) { return a.add(GEO.box, m, x, y + h / 2, z, w, h, d, o); },
    cyl(r, h, m, x, y, z, o) { return a.add(GEO.cyl, m, x, y + h / 2, z, r, h, r, o); },
    taper(r, h, m, x, y, z, o) { return a.add(GEO.taper, m, x, y + h / 2, z, r, h, r, o); },
    cone(r, h, m, x, y, z, o) { return a.add(GEO.cone, m, x, y + h / 2, z, r, h, r, o); },
    ball(m, x, y, z, sx, sy, sz, o) { return a.add(GEO.sph, m, x, y, z, sx, sy, sz, o); },
    floor(w, d, m, z = 0) {
      const mesh = new THREE.Mesh(GEO.plane, m);
      mesh.rotation.x = -Math.PI / 2; mesh.scale.set(w, d, 1); mesh.position.set(0, 0, z); mesh.receiveShadow = true;
      group.add(mesh); return mesh;
    },
    sky(top, hor, bot) {
      const geo = new THREE.SphereGeometry(900, 24, 16), pos = geo.attributes.position, col = new Float32Array(pos.count * 3);
      const cT = new THREE.Color(top), cH = new THREE.Color(hor), cB = new THREE.Color(bot), c = new THREE.Color();
      for (let i = 0; i < pos.count; i++) {
        const h = pos.getY(i) / 900;
        if (h >= 0) c.copy(cH).lerp(cT, Math.pow(h, 0.6)); else c.copy(cH).lerp(cB, Math.min(1, Math.pow(-h, 0.35) * 1.2));
        col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const m = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false });
      const mesh = new THREE.Mesh(geo, m); mesh.renderOrder = -1; group.add(mesh); disp.push(geo, m);
    },
    fog(color, near, far) { scene.fog = new THREE.Fog(color, near, far); },
    // three.js r155부터 빛의 세기가 물리 단위라, 예전 화면과 같은 밝기가 되려면 π를 곱한다
    lights(skyC, groundC, hi, dirC, di, pos) {
      group.add(new THREE.HemisphereLight(skyC, groundC, hi * Math.PI));
      const d = new THREE.DirectionalLight(dirC, di * Math.PI);
      d.position.set(pos[0], pos[1], pos[2]); d.target.position.set(0, 0, -14);
      const sz = QL[Q.lv].shadow; d.castShadow = sz > 0; d.shadow.mapSize.set(sz || 1024, sz || 1024); a.sun = d;
      const c = d.shadow.camera; c.left = -46; c.right = 46; c.top = 46; c.bottom = -46; c.near = 1; c.far = 140;
      d.shadow.bias = -0.0004; d.shadow.normalBias = 0.04;
      group.add(d, d.target);
    },
    // 표적이 나오는 앞쪽 공간을 가리지 않는 자리인가
    clear(x, z, margin = 0) {
      if (z > 1) return Math.hypot(x, z) > 3 + margin;
      const dist = Math.hypot(x, z), yaw = Math.abs(Math.atan2(x, -z)) / RAD;
      return dist > 18.5 + margin || yaw > 62 + margin * 1.5;
    },
    speckle(g, s, r, base, dots, n = 900) {
      g.fillStyle = base; g.fillRect(0, 0, s, s);
      for (let i = 0; i < n; i++) { g.fillStyle = dots[Math.floor(r() * dots.length)]; const k = 1 + r() * 3; g.fillRect(r() * s, r() * s, k, k); }
    },
  };
  THEMES[id](a);
  scene.add(group);
  setArena({ id, group, disp, sun: a.sun || null });
  shadowDirty(); Q.hold = performance.now() + 900;
  try { renderer.compile(scene, camera); } catch (e) { /* 미리 준비하지 못해도 처음 그릴 때 준비된다 */ }
}
const THEMES = {
  // 실내 사격 레인
  lanes(a) {
    a.sky(0x0b1418, 0x0f1b21, 0x0b1418); a.fog(0x0e191e, 36, 100);
    a.lights(0xd6f3ff, 0x13222b, 0.8, 0xffffff, 0.5, [8, 30, 12]);
    const ft = a.tex(256, (g, s, r) => { a.speckle(g, s, r, '#1d2c33', ['rgba(255,255,255,.04)', 'rgba(0,0,0,.08)'], 500); g.strokeStyle = 'rgba(255,255,255,.08)'; g.lineWidth = 3; g.strokeRect(0, 0, s, s); }, 11, 12.5);
    a.floor(44, 50, a.mat(0xffffff, { map: ft, rough: 0.75 }), -15);
    const wall = a.mat(0x24373f), panel = a.mat(0x2e4650), dark = a.mat(0x141f25), teal = a.glow(0x35e0c8), warm = a.glow(0xfff1cf);
    const shell = { cast: false };
    a.box(0.6, 9, 50, wall, -22.3, 0, -15, shell); a.box(0.6, 9, 50, wall, 22.3, 0, -15, shell);
    a.box(45, 9, 0.6, wall, 0, 0, -40.3, shell); a.box(45, 9, 0.6, wall, 0, 0, 10.3, shell);
    a.box(45, 0.4, 50.6, a.glow(0x16252c), 0, 9, -15, shell);
    for (let i = -5; i <= 5; i++) a.box(3.4, 6.4, 0.25, i % 2 ? panel : dark, i * 3.9, 0.9, -39.9, shell);
    a.box(44, 0.12, 0.3, teal, 0, 7.6, -39.85, shell); a.box(44, 0.12, 0.3, teal, 0, 0.55, -39.85, shell);
    for (let i = -6; i <= 5; i++) a.box(0.08, 0.02, 36, teal, i * 3.9 + 1.95, 0.005, -21, { cast: false, recv: false });
    for (let i = -4; i <= 4; i++) a.box(0.5, 0.08, 30, warm, i * 4.8, 8.86, -18, { cast: false, recv: false });
    for (let z = -36; z <= 6; z += 6) { a.box(0.8, 9, 0.8, panel, -21.8, 0, z, shell); a.box(0.8, 9, 0.8, panel, 21.8, 0, z, shell); }
    for (const z of [-10, -20, -30]) { a.box(0.1, 0.5, 3, teal, -21.9, 3, z, shell); a.box(0.1, 0.5, 3, teal, 21.9, 3, z, shell); }
    a.box(30, 0.85, 0.5, panel, 0, 0, -2.0); a.box(30, 0.05, 0.7, dark, 0, 0.85, -2.0, { cast: false }); a.box(30, 0.03, 0.05, teal, 0, 0.9, -2.32, { cast: false, recv: false });
    for (const x of [-13.5, -9, -4.5, 4.5, 9, 13.5]) a.box(0.12, 2.3, 2.6, dark, x, 0, -1.0);
  },

  // 창고 훈련장
  warehouse(a) {
    const r = a.rnd;
    a.sky(0x1b1611, 0x2a221a, 0x1b1611); a.fog(0x2b241c, 42, 125);
    a.lights(0xffedd0, 0x33291f, 0.9, 0xffdfae, 0.8, [14, 32, 8]);
    const ft = a.tex(256, (g, s, rr) => { a.speckle(g, s, rr, '#77726a', ['rgba(255,255,255,.05)', 'rgba(0,0,0,.07)'], 1400); g.strokeStyle = 'rgba(0,0,0,.22)'; g.lineWidth = 2; g.strokeRect(0, 0, s, s); }, 26, 31);
    a.floor(52, 62, a.mat(0xffffff, { map: ft, rough: 0.85 }), -18);
    const wt = a.tex(128, (g, s) => { g.fillStyle = '#8c8475'; g.fillRect(0, 0, s, s); for (let x = 0; x < s; x += 16) { g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(x, 0, 5, s); g.fillStyle = 'rgba(255,255,255,.07)'; g.fillRect(x + 8, 0, 3, s); } }, 14, 1);
    const wall = a.mat(0xffffff, { map: wt }), steel = a.mat(0x4a4f55, { metal: 0.3, rough: 0.6 }), warm = a.glow(0xfff0cc);
    const shell = { cast: false };
    a.box(0.6, 12, 62, wall, -26.3, 0, -18, shell); a.box(0.6, 12, 62, wall, 26.3, 0, -18, shell);
    a.box(53, 12, 0.6, wall, 0, 0, -49.3, shell); a.box(53, 12, 0.6, wall, 0, 0, 13.3, shell);
    a.box(53, 0.4, 62.6, a.glow(0x2e2821), 0, 12, -18, shell);
    for (let z = -44; z <= 8; z += 8) { a.box(52, 0.5, 0.3, steel, 0, 11.1, z, shell); a.box(10, 0.06, 1.6, warm, -12, 11.9, z + 4, { cast: false, recv: false }); a.box(10, 0.06, 1.6, warm, 12, 11.9, z + 4, { cast: false, recv: false }); }
    const ct = a.tex(128, (g, s) => { g.fillStyle = '#a9773f'; g.fillRect(0, 0, s, s); g.strokeStyle = '#7b5327'; g.lineWidth = 12; g.strokeRect(6, 6, s - 12, s - 12); g.lineWidth = 9; g.beginPath(); g.moveTo(10, 10); g.lineTo(s - 10, s - 10); g.stroke(); g.strokeStyle = 'rgba(0,0,0,.12)'; g.lineWidth = 1; for (let y = 22; y < s; y += 20) { g.beginPath(); g.moveTo(12, y); g.lineTo(s - 12, y); g.stroke(); } });
    const crate = a.mat(0xffffff, { map: ct }), crate2 = a.mat(0xd9c6a3, { map: ct });
    for (let i = 0; i < 90; i++) {
      const x = r() * 48 - 24, z = -r() * 58 + 10, s = 1.1 + r() * 0.9;
      if (!a.clear(x, z, 2)) continue;
      const n = 1 + Math.floor(r() * 3);
      for (let k = 0; k < n; k++) a.box(s, s, s, r() < 0.5 ? crate : crate2, x + (r() - 0.5) * 0.2, k * s, z, { ry: (r() - 0.5) * 0.5 });
    }
    const barrels = [a.mat(0x2f6f8f, { metal: 0.2, rough: 0.6 }), a.mat(0x8f3b2f, { metal: 0.2, rough: 0.6 }), a.mat(0x59646e, { metal: 0.2, rough: 0.6 })];
    for (let i = 0; i < 26; i++) { const x = r() * 46 - 23, z = -r() * 56 + 9; if (a.clear(x, z, 1.5)) a.cyl(0.32, 0.95, barrels[i % 3], x, 0, z); }
    const rack = a.mat(0xd9772b, { metal: 0.3, rough: 0.6 }), board = a.mat(0x6d5a44);
    for (const sx of [-1, 1]) for (let z = -44; z <= 6; z += 10) {
      for (const dz of [0, 4]) a.box(0.15, 6, 0.15, rack, sx * 24.6, 0, z + dz, shell);
      for (const y of [1.6, 3.4, 5.2]) a.box(1.6, 0.1, 4.2, board, sx * 24.6, y, z + 2, shell);
    }
    a.box(18, 0.02, 0.22, a.mat(0xf2c230), 0, 0.005, -1.3, { cast: false });
    const pal = a.mat(0x9a7446);
    for (const p of [[-5, -6], [4, -9], [-2, -12], [7, -5], [-8, -10]]) a.box(1.2, 0.14, 1.0, pal, p[0], 0, p[1], { ry: p[0] * 0.2 });
  },

  // 협곡 야외 사격장
  canyon(a) {
    const r = a.rnd;
    a.sky(0x3f7fd0, 0xffd3a0, 0xd9b27c); a.fog(0xf4cc9c, 75, 300);
    a.lights(0xfff3dc, 0xb98b59, 0.95, 0xffe1ad, 1.0, [-22, 28, 10]);
    const gt = a.tex(256, (g, s, rr) => a.speckle(g, s, rr, '#d6ae78', ['rgba(255,240,210,.18)', 'rgba(120,80,40,.12)'], 2200), 70, 70);
    a.floor(700, 700, a.mat(0xffffff, { map: gt, rough: 1 }), 0);
    const rocks = [0xb8683c, 0xa85a33, 0x94502e, 0xc97a4a].map(c => a.mat(c, { flat: true, rough: 1 }));
    for (let i = 0; i < 60; i++) {
      const ang = r() * Math.PI * 2, dist = 24 + r() * 70, x = Math.sin(ang) * dist, z = -Math.cos(ang) * dist;
      const rad = 2 + r() * 4.2, h = 5 + r() * 18;
      if (!a.clear(x, z, rad + 2)) continue;
      const m = rocks[Math.floor(r() * 4)], ry = r() * 3;
      a.taper(rad, h * 0.62, m, x, 0, z, { ry });
      a.taper(rad * 0.68, h * 0.38, rocks[Math.floor(r() * 4)], x + (r() - 0.5), h * 0.62, z + (r() - 0.5), { ry: ry + 0.4 });
    }
    const mesa = a.mat(0xb3704a, { flat: true, rough: 1 });
    for (let i = 0; i < 11; i++) { const ang = i / 11 * Math.PI * 2 + r() * 0.3, d = 150 + r() * 80; a.taper(28 + r() * 30, 22 + r() * 30, mesa, Math.sin(ang) * d, 0, -Math.cos(ang) * d, { ry: r() * 3, cast: false }); }
    const stone = a.mat(0xc4996a, { flat: true, rough: 1 });
    for (let i = 0; i < 22; i++) { const ang = r() * Math.PI * 2, d = 4 + r() * 13, s = 0.3 + r() * 0.5; a.ball(stone, Math.sin(ang) * d, 0.04, -Math.cos(ang) * d, s, 0.2, s * (0.7 + r() * 0.6)); }
    const wood = a.mat(0x8a6238);
    a.box(7, 0.1, 5, wood, 0, -0.02, 0.6); a.box(7, 1.0, 0.12, wood, 0, 0, 3.2);
    for (const x of [-3.4, 3.4]) a.box(0.14, 1.1, 0.14, wood, x, 0, 3.2);
    const pole = a.mat(0xe8e2d6), flagA = a.mat(0xd9482f), flagB = a.mat(0xf2ead8);
    for (let deg = -60; deg <= 60; deg += 15) {
      const x = Math.sin(deg * RAD) * 21, z = -Math.cos(deg * RAD) * 21;
      a.cyl(0.05, 3.2, pole, x, 0, z); a.box(0.9, 0.5, 0.03, (deg / 15) % 2 ? flagA : flagB, x + 0.48, 2.6, z);
    }
    const cactus = a.mat(0x4f8f4a, { flat: true });
    for (let i = 0; i < 16; i++) { const ang = r() * Math.PI * 2, d = 20 + r() * 30, x = Math.sin(ang) * d, z = -Math.cos(ang) * d; if (!a.clear(x, z, 1)) continue; const h = 1.6 + r() * 1.6; a.cyl(0.22, h, cactus, x, 0, z); a.cyl(0.13, h * 0.4, cactus, x + 0.45, h * 0.45, z); }
  },

  // 도심 훈련 광장
  plaza(a) {
    a.sky(0x2f86e6, 0xd6ecff, 0xe9eef4); a.fog(0xdcedfb, 85, 300);
    a.lights(0xffffff, 0xb7c4d6, 0.78, 0xfff4dc, 0.62, [18, 34, 14]);
    const tt = a.tex(256, (g, s) => { const h = s / 2; g.fillStyle = '#f2f4f6'; g.fillRect(0, 0, s, s); g.fillStyle = '#cfd8e0'; g.fillRect(0, 0, h, h); g.fillRect(h, h, h, h); g.strokeStyle = 'rgba(120,135,150,.35)'; g.lineWidth = 2; g.strokeRect(0, 0, h, h); g.strokeRect(h, h, h, h); g.strokeRect(0, 0, s, s); }, 35, 35);
    a.floor(700, 700, a.mat(0xdfe5ea, { rough: 1 }), 0).position.y = -0.02;
    a.floor(140, 140, a.mat(0xd3dae1, { map: tt, rough: 0.7 }), -10);
    const white = a.mat(0xf4f6f8, { rough: 0.6 }), coral = a.mat(0xff6f59, { rough: 0.6 }), teal = a.mat(0x18b7a6, { rough: 0.6 }), gray = a.mat(0xcfd6dd), leaf = a.mat(0x4fb36a, { flat: true }), trunk = a.mat(0x80603f);
    for (let i = 0; i < 18; i++) {
      const ang = i / 18 * Math.PI * 2 + Math.PI / 18, x = Math.sin(ang) * 34, z = -Math.cos(ang) * 34 - 4, ry = -ang;
      a.box(12.4, 6, 1.2, white, x, 0, z, { ry }); a.box(12.5, 0.55, 1.35, i % 2 ? coral : teal, x, 6, z, { ry }); a.box(12.5, 0.6, 1.35, gray, x, 0, z, { ry });
      a.box(1.4, 4.2, 0.12, i % 2 ? teal : coral, Math.sin(ang) * 33.3, 1.2, -Math.cos(ang) * 33.3 - 4, { ry });
    }
    for (let deg = -50; deg <= 50; deg += 25) {
      const ang = deg * RAD, cx = Math.sin(ang) * 25, cz = -Math.cos(ang) * 25, tx = Math.cos(ang), tz = Math.sin(ang);
      for (const s of [-1, 1]) { a.cyl(0.7, 7.5, white, cx + tx * 3.4 * s, 0, cz + tz * 3.4 * s); a.cyl(0.78, 0.5, coral, cx + tx * 3.4 * s, 0, cz + tz * 3.4 * s); }
      a.box(8.6, 0.9, 1.6, white, cx, 7.5, cz, { ry: -ang }); a.box(8.8, 0.25, 1.75, teal, cx, 8.4, cz, { ry: -ang });
    }
    for (const p of [[-20, -3], [20, -3], [-22, 8], [22, 8], [-10, 14], [10, 14]]) {
      a.cyl(1.0, 9, white, p[0], 0, p[1]); a.cyl(1.08, 0.7, coral, p[0], 3.2, p[1]); a.cyl(1.08, 0.7, teal, p[0], 4.3, p[1]);
    }
    for (const p of [[-26, -8], [26, -8], [-27, 2], [27, 2], [-16, 16], [16, 16], [0, 18]]) {
      a.box(3, 0.8, 3, gray, p[0], 0, p[1]); a.cyl(0.2, 1.6, trunk, p[0], 0.8, p[1]); a.ball(leaf, p[0], 3.4, p[1], 1.5, 1.4, 1.5);
    }
    a.cyl(3.1, 0.02, teal, 0, 0, 0, { cast: false }); a.cyl(2.95, 0.025, a.mat(0xc3ccd5, { rough: 0.8 }), 0, 0, 0, { cast: false });
  },

  // 초원 섬 훈련장
  island(a) {
    const r = a.rnd;
    a.sky(0x2d8be8, 0xc7e9ff, 0x7cc46a); a.fog(0xcfeaff, 95, 330);
    a.lights(0xffffff, 0x6fbf5a, 0.74, 0xfff2c2, 0.74, [20, 30, 12]);
    const gt = a.tex(256, (g, s, rr) => a.speckle(g, s, rr, '#5cbc4a', ['rgba(190,240,120,.2)', 'rgba(30,110,40,.16)'], 2400), 90, 90);
    a.floor(800, 800, a.mat(0xffffff, { map: gt, rough: 1 }), 0);
    const hillA = a.mat(0x4fae45, { rough: 1 }), hillB = a.mat(0x58b84d, { rough: 1 });
    for (let i = 0; i < 12; i++) { const ang = i / 12 * Math.PI * 2 + r() * 0.4, d = 110 + r() * 90, s = 34 + r() * 34; a.ball(i % 2 ? hillA : hillB, Math.sin(ang) * d, -4, -Math.cos(ang) * d, s, s * 0.36, s, { cast: false }); }
    const trunk = a.mat(0x7a5230), g1 = a.mat(0x2f9a4a, { flat: true }), g2 = a.mat(0x3fb35a, { flat: true });
    for (let i = 0; i < 80; i++) {
      const ang = r() * Math.PI * 2, d = 21 + r() * 75, x = Math.sin(ang) * d, z = -Math.cos(ang) * d;
      if (!a.clear(x, z, 3)) continue;
      const h = 1.5 + r() * 1.2, k = 0.8 + r() * 0.7;
      a.cyl(0.28 * k, h, trunk, x, 0, z); a.cone(1.7 * k, 2.6 * k, g1, x, h - 0.2, z); a.cone(1.25 * k, 2.1 * k, g2, x, h + 1.3 * k, z);
    }
    const pt = a.tex(128, (g, s) => { g.fillStyle = '#b98a52'; g.fillRect(0, 0, s, s); for (let x = 0; x < s; x += 32) { g.fillStyle = 'rgba(70,40,10,.3)'; g.fillRect(x, 0, 3, s); } g.fillStyle = 'rgba(70,40,10,.22)'; g.fillRect(0, s / 2 - 2, s, 4); });
    const plank = a.mat(0xffffff, { map: pt }), wood = a.mat(0x8f6a3c);
    for (let x = -12; x <= 12; x += 4) { a.box(0.18, 1.0, 0.18, wood, x, 0, 3.4); if (x < 12) { a.box(4, 0.12, 0.08, wood, x + 2, 0.75, 3.4); a.box(4, 0.12, 0.08, wood, x + 2, 0.4, 3.4); } }
    for (const p of [[-13, -21, 0], [-9, -21, 0], [-15, -19, 1.57], [9, -24, 0], [13, -24, 0]]) a.box(4, 3.4, 0.25, plank, p[0], 0, p[1], { ry: p[2] });
    const hay = a.mat(0xe2c15a, { rough: 1 });
    for (const p of [[9.6, 0, -21.4], [11.4, 0, -21.4], [13.2, 0, -21.4], [10.5, 1.3, -21.4], [12.3, 1.3, -21.4], [-11, 0, -19.4], [-9.2, 0, -19.4]]) a.add(GEO.cyl, hay, p[0], p[1] + 0.7, p[2], 0.7, 1.5, 0.7, { rz: Math.PI / 2 });
    for (const dx of [-1.6, 1.6]) for (const dz of [-1.6, 1.6]) a.box(0.28, 6, 0.28, wood, -24 + dx, 0, -20 + dz);
    a.box(4.2, 0.25, 4.2, plank, -24, 6, -20); a.box(4.2, 1.0, 0.12, plank, -24, 6.25, -22.05); a.cone(3.6, 2.2, a.mat(0xc9503c, { flat: true }), -24, 8.6, -20, { ry: 0.39 });
    const cloud = a.glow(0xffffff, { fog: false });
    for (let i = 0; i < 16; i++) { const ang = r() * Math.PI * 2, d = 120 + r() * 220; a.ball(cloud, Math.sin(ang) * d, 55 + r() * 40, -Math.cos(ang) * d, 16 + r() * 14, 4 + r() * 3, 9 + r() * 6, { cast: false, recv: false }); }
    const rock = a.mat(0x8d949b, { flat: true });
    for (let i = 0; i < 14; i++) { const ang = r() * Math.PI * 2, d = 5 + r() * 12, s = 0.3 + r() * 0.4; a.ball(rock, Math.sin(ang) * d, 0.03, -Math.cos(ang) * d, s, 0.2, s); }
  },

  // 컨테이너 야적장
  depot(a) {
    const r = a.rnd;
    a.sky(0x76828f, 0xc9d0d7, 0x8d949b); a.fog(0xc3cad1, 60, 230);
    a.lights(0xe6edf3, 0x4d5258, 0.95, 0xffffff, 0.6, [-16, 34, 14]);
    const gt = a.tex(256, (g, s, rr) => a.speckle(g, s, rr, '#3f4248', ['rgba(255,255,255,.06)', 'rgba(0,0,0,.14)'], 2600), 60, 60);
    a.floor(500, 500, a.mat(0xffffff, { map: gt, rough: 0.95 }), 0);
    const yellow = a.mat(0xe8b923);
    for (const x of [-16, -8, 8, 16]) a.box(0.2, 0.02, 70, yellow, x, 0.004, -25, { cast: false });
    const rib = a.tex(128, (g, s) => { g.fillStyle = '#ffffff'; g.fillRect(0, 0, s, s); for (let x = 0; x < s; x += 8) { g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(x, 0, 3, s); } g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, 0, s, 5); g.fillRect(0, s - 5, s, 5); });
    const cm = [0x8a3a2a, 0x2f5373, 0x55653d, 0xc08a2c, 0x7d8790].map(c => a.mat(c, { map: rib, rough: 0.7, metal: 0.2 }));
    const pick = () => cm[Math.floor(r() * cm.length)];
    for (let x = -33; x <= 33; x += 6.4) { const n = 1 + Math.floor(r() * 3); for (let k = 0; k < n; k++) a.box(6.1, 2.6, 2.44, pick(), x + (r() - 0.5) * 0.3, k * 2.6, -26 - (r() < 0.3 ? 0.4 : 0)); }
    for (let x = -36; x <= 36; x += 6.4) { const n = 2 + Math.floor(r() * 3); for (let k = 0; k < n; k++) a.box(6.1, 2.6, 2.44, pick(), x, k * 2.6, -34); }
    for (const sx of [-1, 1]) for (const z of [-16, -9.4, -2.8, 3.8, 10.4]) { const n = 1 + Math.floor(r() * 3); for (let k = 0; k < n; k++) a.box(2.44, 2.6, 6.1, pick(), sx * 22, k * 2.6, z); }
    for (let x = -14; x <= 14; x += 6.4) a.box(6.1, 2.6, 2.44, pick(), x, 0, 12);
    const conc = a.mat(0xa9adb1);
    for (const x of [-10.5, -3.5, 3.5, 10.5]) { a.box(2.6, 0.5, 0.6, conc, x, 0, -20.5); a.box(2.6, 0.4, 0.3, conc, x, 0.5, -20.5); }
    const dark = a.mat(0x2b2e33), lamp = a.glow(0xfffbe8);
    for (const p of [[-28, -40], [28, -40], [-28, 14], [28, 14]]) { a.cyl(0.14, 15, dark, p[0], 0, p[1]); a.box(2, 0.5, 0.35, lamp, p[0], 15, p[1], { cast: false }); }
    const crane = a.mat(0xc7882e);
    for (const x of [-20, 20]) a.box(1.4, 32, 1.4, crane, x, 0, -78, { cast: false });
    a.box(52, 1.8, 1.8, crane, 0, 32, -78, { cast: false }); a.box(3, 2.4, 3, dark, 6, 29.6, -78, { cast: false });
    const cone = a.mat(0xff6a1a);
    for (let i = 0; i < 12; i++) { const x = (r() - 0.5) * 34, z = -19.5 - r() * 4; a.cone(0.18, 0.5, cone, x, 0, z); }
  },

  // 실내 진입 훈련장
  killhouse(a) {
    const r = a.rnd;
    a.sky(0x14110e, 0x1d1915, 0x14110e); a.fog(0x1e1a15, 34, 95);
    a.lights(0xfff0d6, 0x2f271e, 0.85, 0xffe7c2, 0.5, [10, 30, 10]);
    const ft = a.tex(256, (g, s, rr) => { a.speckle(g, s, rr, '#5f5b54', ['rgba(255,255,255,.05)', 'rgba(0,0,0,.09)'], 1500); g.strokeStyle = 'rgba(0,0,0,.2)'; g.lineWidth = 2; g.strokeRect(0, 0, s, s); }, 11.5, 13);
    a.floor(46, 52, a.mat(0xffffff, { map: ft, rough: 0.9 }), -15);
    const bt = a.tex(128, (g, s) => { g.fillStyle = '#7a756c'; g.fillRect(0, 0, s, s); g.strokeStyle = 'rgba(0,0,0,.28)'; g.lineWidth = 2; for (let y = 0; y < s; y += 32) { g.strokeRect(0, y, s, 32); const o = (y / 32) % 2 ? 32 : 0; g.beginPath(); g.moveTo(o + 32, y); g.lineTo(o + 32, y + 32); g.stroke(); } }, 13, 4);
    const wall = a.mat(0xffffff, { map: bt }), dark = a.mat(0x1d1a16), beam = a.mat(0x2e2a25), lamp = a.glow(0xffe3ad);
    const shell = { cast: false };
    a.box(0.6, 7.5, 52, wall, -23.3, 0, -15, shell); a.box(0.6, 7.5, 52, wall, 23.3, 0, -15, shell);
    a.box(47, 7.5, 0.6, wall, 0, 0, -41.3, shell); a.box(47, 7.5, 0.6, wall, 0, 0, 11.3, shell);
    a.box(47, 0.4, 52.6, a.glow(0x24201b), 0, 7.5, -15, shell);
    for (let z = -38; z <= 8; z += 6) { a.box(46, 0.4, 0.3, beam, 0, 7.0, z, shell); for (const x of [-15, -5, 5, 15]) { a.box(0.04, 0.6, 0.04, beam, x, 6.4, z, shell); a.box(1.2, 0.08, 0.3, lamp, x, 6.32, z, { cast: false, recv: false }); } }
    const pw = a.tex(128, (g, s, rr) => { g.fillStyle = '#c59b61'; g.fillRect(0, 0, s, s); g.strokeStyle = 'rgba(110,70,25,.25)'; g.lineWidth = 1; for (let i = 0; i < 26; i++) { const y = rr() * s; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(s * 0.3, y + rr() * 8 - 4, s * 0.6, y + rr() * 8 - 4, s, y + rr() * 6 - 3); g.stroke(); } g.strokeStyle = 'rgba(80,50,20,.5)'; g.lineWidth = 3; g.strokeRect(0, 0, s, s); });
    const ply = a.mat(0xffffff, { map: pw }), stud = a.mat(0x9a7647);
    const solid = (x, z, w, ry = 0) => a.box(w, 3.0, 0.12, ply, x, 0, z, { ry });
    const windowWall = (x, z, w) => { a.box(w, 1.0, 0.12, ply, x, 0, z); a.box(w, 0.7, 0.12, ply, x, 2.3, z); a.box(0.7, 1.3, 0.12, ply, x - w / 2 + 0.35, 1.0, z); a.box(0.7, 1.3, 0.12, ply, x + w / 2 - 0.35, 1.0, z); };
    const doorWall = (x, z, w) => { a.box(w, 0.8, 0.12, ply, x, 2.2, z); a.box((w - 1.2) / 2, 2.2, 0.12, ply, x - w / 2 + (w - 1.2) / 4, 0, z); a.box((w - 1.2) / 2, 2.2, 0.12, ply, x + w / 2 - (w - 1.2) / 4, 0, z); };
    const kinds = [windowWall, solid, doorWall, windowWall, solid, windowWall, doorWall, solid, windowWall];
    kinds.forEach((fn, i) => { const x = (i - 4) * 4.4; fn(x, -20, 4.2); a.box(0.14, 3.2, 0.14, stud, x - 2.2, 0, -20); });
    a.box(0.14, 3.2, 0.14, stud, 19.8, 0, -20);
    for (const x of [-17.6, -8.8, 0, 8.8, 17.6]) solid(x, -24.5, 9, Math.PI / 2);
    [solid, doorWall, windowWall, solid, doorWall, solid, windowWall, doorWall, solid].forEach((fn, i) => fn((i - 4) * 4.4, -29, 4.2));
    const tapeT = a.tex(64, (g, s) => { g.fillStyle = '#f2c230'; g.fillRect(0, 0, s, s); g.fillStyle = '#17150f'; g.beginPath(); g.moveTo(0, s); g.lineTo(s / 2, 0); g.lineTo(s, 0); g.lineTo(s / 2, s); g.fill(); }, 40, 1);
    a.box(16, 0.02, 0.35, a.mat(0xffffff, { map: tapeT }), 0, 0.005, -1.3, { cast: false });
    const tire = a.mat(0x1b1b1b, { rough: 1 }), barrel = a.mat(0x3d5a73, { metal: 0.2, rough: 0.6 }), bag = a.mat(0x8f8466, { flat: true, rough: 1 });
    for (const p of [[-15, -3], [15, -4], [-18, 4], [17, 5]]) for (let k = 0; k < 4; k++) a.cyl(0.45, 0.24, tire, p[0] + (r() - 0.5) * 0.1, k * 0.25, p[1]);
    for (const p of [[-20, -8], [-21, -6.6], [20, -10], [21, -2], [-12, 7], [12, 8]]) a.cyl(0.32, 0.95, barrel, p[0], 0, p[1]);
    for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) for (let j = 0; j < 5 - k; j++) a.ball(bag, sx * (18.5 + j * 0.8 + k * 0.4), 0.17 + k * 0.3, -14, 0.42, 0.17, 0.3);
  },

  // 기본 격자 훈련장
  grid(a) {
    a.sky(0x0b0d12, 0x12151c, 0x0b0d12); a.fog(0x0f1218, 50, 170);
    a.lights(0xdfe6ff, 0x1a1d26, 0.95, 0xffffff, 0.45, [10, 30, 12]);
    const draw = (g, s) => { g.fillStyle = '#161a23'; g.fillRect(0, 0, s, s); g.strokeStyle = '#3a4456'; g.lineWidth = 3; g.strokeRect(0, 0, s, s); g.strokeStyle = 'rgba(58,68,86,.45)'; g.lineWidth = 1; g.beginPath(); g.moveTo(s / 2, 0); g.lineTo(s / 2, s); g.moveTo(0, s / 2); g.lineTo(s, s / 2); g.stroke(); };
    a.floor(200, 200, a.mat(0xffffff, { map: a.tex(256, draw, 50, 50), rough: 0.8 }), 0);
    const wm = a.mat(0xffffff, { map: a.tex(256, draw, 16, 4), rough: 0.8 }), shell = { cast: false };
    a.box(0.6, 16, 64, wm, -30.3, 0, -16, shell); a.box(0.6, 16, 64, wm, 30.3, 0, -16, shell);
    a.box(61, 16, 0.6, wm, 0, 0, -48.3, shell); a.box(61, 16, 0.6, wm, 0, 0, 16.3, shell);
    const pil = a.mat(0x1f2531), line = a.glow(0x8aa0ff);
    for (const p of [[-17, -24], [17, -24], [-25, -8], [25, -8], [-9, -38], [9, -38], [-25, -40], [25, -40]]) {
      a.box(1.4, 13, 1.4, pil, p[0], 0, p[1]); a.box(1.5, 0.08, 1.5, line, p[0], 4, p[1], { cast: false }); a.box(1.5, 0.08, 1.5, line, p[0], 8, p[1], { cast: false });
    }
    for (const z of [-20, -34]) a.box(60, 0.02, 0.07, line, 0, 0.005, z, { cast: false, recv: false });
  },
};
