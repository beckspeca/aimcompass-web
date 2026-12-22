// 3D 화면, 화질, 표적과 효과
import { RAD, clamp, $, dirOf } from './util.js';
import { vfovOf } from './sens.js';
import { G, store, saved } from './state.js';
import { pauseRun, updateEnv } from './input.js';

const EYE = 1.6, TARGET_R = 14;
export const canvas = $('view');
export let renderer, scene, camera, GEO, arena = null, maxAniso = 1;
export const setArena = v => { arena = v; };
export const targets = [], parts = [], ring = { m: null, life: 0, max: 200, r: 1 };

// 화질 단계. 화면이 느리면 한 단계씩 낮춘다 (pr: 픽셀 배율 상한, shadow: 그림자 해상도, 0이면 끔)
export const QL = [{ name: '높음', pr: 2, shadow: 2048 }, { name: '보통', pr: 1.25, shadow: 1024 }, { name: '낮음', pr: 1, shadow: 0 }, { name: '가장 낮음', pr: 0.75, shadow: 0 }];
export const Q = { mode: 'auto', lv: 0, want: 0, hz: 60, gpu: '', soft: false, lost: false, hold: 0, acc: 0, n: 0, strikes: 0, base: null, frozen: false, probe: { skip: 3, v: [], tries: 0 }, lastTs: 0, lastDraw: 0 };
export const shadowDirty = () => { if (renderer) renderer.shadowMap.needsUpdate = true; };
const ZOOM_OK = !!(window.CSS && CSS.supports && CSS.supports('zoom', '1'));

// 그래픽 장치 이름 (그래픽 가속이 꺼져 CPU로 그리는 PC인지 알아보려고)
function probeGpu() {
  try {
    const c = document.createElement('canvas'), gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return '';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
    return name;
  } catch (e) { return ''; }
}

export function initEngine() {
  const CM = THREE.ColorManagement;
  if (CM) { if ('legacyMode' in CM) CM.legacyMode = false; else CM.enabled = true; }
  Q.gpu = probeGpu(); Q.soft = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(Q.gpu);
  Q.mode = ['auto', 'high', 'low'].includes(saved.qual) ? saved.qual : 'auto';
  Q.lv = Q.want = Q.mode === 'high' ? 0 : Q.mode === 'low' ? 2 : Q.soft ? QL.length - 1 : clamp((saved.qlv | 0) - 1, 0, QL.length - 1);
  renderer = new THREE.WebGLRenderer({ canvas, antialias: !Q.soft, powerPreference: 'high-performance' });
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;   // 그림자는 표적이나 연습장이 바뀔 때만 다시 그린다
  maxAniso = renderer.capabilities.getMaxAnisotropy();
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(70, 1, 0.05, 1200);
  camera.rotation.order = 'YXZ';
  camera.position.set(0, EYE, 0);
  GEO = {
    box: new THREE.BoxGeometry(1, 1, 1),
    cyl: new THREE.CylinderGeometry(1, 1, 1, 18),
    taper: new THREE.CylinderGeometry(0.7, 1, 1, 7),
    cone: new THREE.ConeGeometry(1, 1, 8),
    sph: new THREE.SphereGeometry(1, 12, 8),
    sphHi: new THREE.SphereGeometry(1, 32, 20),
    plane: new THREE.PlaneGeometry(1, 1),
  };
  for (let i = 0; i < 3; i++) {
    const g = new THREE.Group();
    const core = new THREE.Mesh(GEO.sphHi, new THREE.MeshStandardMaterial({ roughness: 0.35 }));
    const rim = new THREE.Mesh(GEO.sphHi, new THREE.MeshBasicMaterial({ color: 0x05070a, side: THREE.BackSide }));
    rim.scale.setScalar(1.1); core.castShadow = true;
    g.add(rim, core); g.visible = false; scene.add(g);
    targets.push({ g, core, r: 1, born: 0 });
  }
  ring.m = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 40), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
  ring.m.visible = false; scene.add(ring.m);
  for (let i = 0; i < 40; i++) {
    const m = new THREE.Mesh(GEO.box, new THREE.MeshBasicMaterial({ transparent: true }));
    m.visible = false; scene.add(m);
    parts.push({ m, v: new THREE.Vector3(), life: 0, max: 1 });
  }
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); Q.lost = true; pauseRun('그래픽 장치 연결이 잠시 끊겼습니다. 화면이 돌아오면 계속할 수 있습니다.'); });
  canvas.addEventListener('webglcontextrestored', () => { Q.lost = false; Q.hold = performance.now() + 1500; shadowDirty(); });
  window.addEventListener('resize', resize);
  watchDpr();
  document.body.classList.toggle('lowfx', Q.lv >= 2);
  resize();
}

// 화면 배율(윈도우 배율, 브라우저 확대)이 바뀌거나 배율이 다른 모니터로 창을 옮기면 다시 맞춘다
function watchDpr() {
  if (!window.matchMedia) return;
  const mq = matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`), on = () => { resize(); watchDpr(); };
  if (mq.addEventListener) mq.addEventListener('change', on, { once: true });
}

export function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  if (!(w > 0 && h > 0)) return;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, QL[Q.lv].pr));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  // 화면이 아주 작거나 아주 클 때 조준점·진행 표시·안내 카드 크기를 맞춘다 (세로 640~1200 px 사이는 그대로)
  let ui = h < 640 ? h / 640 : h > 1200 ? Math.min(2, h / 1200) : 1;
  ui = Math.min(ui, w / 860);   // 좁은 창에서는 진행 표시가 가로로 다 들어가게 줄인다
  if (ui > 1) ui = Math.max(1, Math.min(ui, w / 1100));
  ui = ZOOM_OK ? clamp(ui, 0.5, 2) : 1;
  const st = document.documentElement.style;
  st.setProperty('--ui', ui.toFixed(3));
  st.setProperty('--vw', (w / ui).toFixed(1) + 'px');   // 크기를 맞춘 요소 안에서 본 화면 너비
  st.setProperty('--hudw', (Math.min(w, h * 16 / 9) / ui).toFixed(1) + 'px');   // 아주 넓은 화면에서는 진행 표시를 가운데 16:9 안에 둔다
  Q.hold = performance.now() + 700;
  syncView(); shadowDirty(); updateEnv();
}

// 처음 화면에서는 왼쪽 설정 판에 가리지 않는 자리의 가운데로 연습장을 옮겨 그린다. 측정할 때는 항상 화면 전체를 그대로 쓴다.
const PANEL_W = 500, STAGE_MIN = 1000;   // css/style.css 의 .panel 너비, .stage 를 보이는 최소 너비와 같다

function syncView() {
  if (!camera) return;
  const w = window.innerWidth, h = window.innerHeight;
  if (G.phase === 'menu' && w >= STAGE_MIN && h > 0) camera.setViewOffset(w, h, -PANEL_W / 2, 0, w, h);
  else if (camera.view && camera.view.enabled) camera.clearViewOffset();
}

export function setQuality(lv) {
  Q.lv = Q.want = clamp(lv, 0, QL.length - 1);
  const q = QL[Q.lv], sun = arena && arena.sun;
  document.body.classList.toggle('lowfx', Q.lv >= 2);
  if (sun) {
    if (q.shadow && sun.shadow.mapSize.x !== q.shadow) { sun.shadow.mapSize.set(q.shadow, q.shadow); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
    sun.castShadow = q.shadow > 0;
  }
  resize();
  if (Q.mode === 'auto' && !G.sim) { saved.qlv = Q.lv; store.save(saved); }
}

export function setFov(game, fov) { camera.fov = clamp(vfovOf(game, fov), 20, 140); camera.updateProjectionMatrix(); }

export function setTargetColor(hex) {
  for (const t of targets) { t.core.material.color.set(hex); t.core.material.emissive.set(hex); t.core.material.emissiveIntensity = 0.55; }
}

export function placeTarget(i, yaw, pitch, radDeg, now, pop) {
  const t = targets[i], d = dirOf(yaw, pitch);
  t.g.position.set(d.x * TARGET_R, EYE + d.y * TARGET_R, d.z * TARGET_R);
  t.r = TARGET_R * Math.sin(radDeg * RAD);
  if (pop) { t.born = now; t.pop = true; }
  t.g.visible = true; shadowDirty();
}

export function hideTargets() { for (const t of targets) t.g.visible = false; shadowDirty(); }
const calmFx = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

export function burst(pos, hex, r) {
  if (calmFx.matches) return;
  ring.m.position.copy(pos); ring.m.quaternion.copy(camera.quaternion); ring.m.material.color.set(hex);
  ring.r = r; ring.life = ring.max; ring.m.visible = true;
  let n = 0;
  for (const p of parts) {
    if (p.life > 0) continue;
    p.m.position.copy(pos);
    p.v.set(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).normalize().multiplyScalar(2.5 + Math.random() * 5);
    p.life = p.max = 300 + Math.random() * 220;
    p.m.material.color.set(hex); p.m.material.opacity = 1;
    p.m.scale.setScalar(r * (0.18 + Math.random() * 0.22));
    p.m.rotation.set(Math.random() * 3, Math.random() * 3, 0);
    p.m.visible = true;
    if (++n >= 12) break;
  }
}

export function updateFx(now, dt) {
  for (const t of targets) if (t.g.visible) {
    const k = clamp((now - t.born) / 80, 0, 1);
    t.g.scale.setScalar(t.r * (0.55 + 0.45 * k));
    if (t.pop && k >= 1) { t.pop = false; shadowDirty(); }   // 다 커진 뒤 그림자를 한 번 더 맞춘다
  }
  if (ring.life > 0) {
    ring.life -= dt;
    const k = 1 - Math.max(0, ring.life) / ring.max;
    ring.m.visible = ring.life > 0; ring.m.scale.setScalar(ring.r * (1 + 0.9 * k)); ring.m.material.opacity = 0.8 * (1 - k);
  }
  for (const p of parts) {
    if (p.life <= 0) continue;
    p.life -= dt;
    if (p.life <= 0) { p.m.visible = false; continue; }
    p.m.position.addScaledVector(p.v, dt / 1000);
    p.v.y -= 9 * dt / 1000;
    p.m.material.opacity = p.life / p.max;
    p.m.rotation.x += dt * 0.008; p.m.rotation.y += dt * 0.006;
  }
}

export function setPhase(p, now) { G.phase = p; G.phaseT = now; syncView(); }
