// 측정 기록의 보관, 병합, 내려받기
import { TUNE } from './analysis.js';
import { Q } from './engine.js';
import { G, CHROMIUM, inK, S, APP_REV, el } from './state.js';
import { fsEl } from './input.js';

// 사람이 직접 한 측정을 나중에 페이지 밖에서 그대로 다시 돌려 볼 수 있게, 측정하는 동안 일어난 일을 순서대로 적어 둔다.
// 브라우저 저장소(IndexedDB·보조 localStorage)에 최근 측정 기록을 자동 보관해, 창을 닫아도 사라지지 않고 언제든 파일로 받을 수 있다. 이 PC 밖으로 저절로 나가지 않는다.
// q: 한 줄로 이어 적은 숫자들. [0, 시각] 화면 한 장 · [1, 시각, dx, dy] 페이지가 받은 마우스 값 · [2, 시각] 클릭
//    · [3, 시각, dx, dy] 화면 한 장 안에 묶여 들어온 마우스 값의 낱개(측정에는 안 쓰고 기록만 한다)
//    시각은 1/100 ms 단위 정수이고, 바로 앞에 적은 시각과의 차이만 적는다.
export const REC = { ver: 6, rev: APP_REV, firstBasis: 'targets', runs: [], cal: [], keep: 8, subMax: 700000, unsaved: 0 };

// 확인값(cal)은 저장소마다 다를 수 있어 합집합으로 합친다. 같은 DPI라도 확인한 시각(at)이 다르면 서로 다른 사건이다.
function recMergeCal(...lists) {
  const seen = new Map();
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const c of list) {
      if (!c || typeof c !== 'object') continue;
      const k = JSON.stringify(c);
      if (!seen.has(k)) seen.set(k, c);
    }
  }
  return [...seen.values()].sort((a, b) => (Date.parse(a.at) || 0) - (Date.parse(b.at) || 0)).slice(-12);
}

function trimQ(q, max = 180000) {
  if (!q || q.length <= max) return q;
  let i = 0;
  while (i < q.length) {
    const step = (q[i] === 0 || q[i] === 2) ? 2 : 4;
    if (i + step > max) break;
    i += step;
  }
  return q.slice(0, i);
}

// 저장소마다 갱신 시점이 다르다. 같은 판은 완료 여부와 진행도, 원본 궤적 길이 순으로 고른다.
function restoreRecRuns(current, backup, database, active, currentSaved = 0) {
  const copies = new Map();
  function add(runs, saved, source) {
    if (!Array.isArray(runs)) return;
    for (const run of runs) {
      if (!run || !Array.isArray(run.rounds) || (!run.rounds.length && source !== 0)) continue;
      const key = run.at || run, group = copies.get(key) || [];
      const done = run.rounds.filter(r => r?.st && r?.upd).length;
      group.push({ run, saved: Number.isFinite(saved) ? saved : 0, source,
        progress: [Number(!!run.end), Number(!!run.end?.blind), done, run.rounds.length, Array.isArray(run.q) ? run.q.length : 0] });
      copies.set(key, group);
    }
  }
  add(current, currentSaved, 0);
  add(backup?.runs, backup?.saved, 1);
  add(database?.runs, database?.saved, 2);
  const latest = (a, b) => b.saved - a.saved || b.source - a.source;
  const richer = (a, b) => {
    for (let i = 0; i < a.progress.length; i++) if (a.progress[i] !== b.progress[i]) return b.progress[i] - a.progress[i];
    return latest(a, b);
  };
  const restored = [...copies.values()].map(group => {
    if (group.some(c => c.run === active)) return active; // 진행 중인 판은 같은 객체에 계속 기록한다.
    const run = group.sort(richer)[0].run;
    if (!run.end) return run;
    // 더 긴 원본 궤적을 읽되, 결과 화면에서 나중에 남긴 느낌은 잃지 않는다.
    // 느낌은 사용자가 마지막으로 고르거나 해제한 시각(feelAt)이 가장 늦은 사본을 따른다. 시각이 없던 옛 사본은 비어 있지 않은 값을 쓴다.
    const done = group.filter(c => c.run.end);
    const stamped = done.filter(c => c.run.feelAt).sort((a, b) => b.run.feelAt - a.run.feelAt || latest(a, b))[0];
    const legacy = done.filter(c => c.run.feel).sort(latest)[0];
    const pick = stamped ? stamped.run : legacy?.run;
    if (!pick || pick === run) return run;
    return (pick.feel || '') !== (run.feel || '') || (pick.feelAt || 0) !== (run.feelAt || 0) ? { ...run, feel: pick.feel || '', ...(pick.feelAt ? { feelAt: pick.feelAt } : {}) } : run;
  });
  return restored.sort((a, b) => Number(a === active) - Number(b === active)
    || (Date.parse(a.at) || 0) - (Date.parse(b.at) || 0)).slice(-REC.keep);
}
export const recStore = {
  dbP: null, readEpoch: 0, loading: null, finish: null,
  suspect: false,  // 저장소를 못 열었거나 읽기가 확정 실패한 적이 있다. 기록을 비워도 풀리지 않고, 정상으로 끝까지 읽힌 뒤에야 풀린다
  state: 'done',   // 'pending' 읽는 중 · 'done' 읽기 성공(또는 읽을 것 없음) · 'failed' 저장소 거부/읽기 오류가 확정됨
  genWake: [],
  gen: 0,          // 기록을 비울 때마다 올라간다. 이전 세대에서 예약한 쓰기·내려받기는 버린다
  queued: null,
  myDel: '',       // 이 창이 아는 '마지막 삭제'의 고유 값. 저장하는 모든 사본에 함께 적고, 다른 창이 비우면 localStorage 값과 달라져 알아차린다
  known: new Set(),// 저장소에서 읽었거나 이미 써 둔 항목 키. 이 밖의 것이 이 창에서 새로 생긴 항목이다
  recKeys() { return [...REC.runs.map(r => 'r' + (r && r.at)), ...REC.cal.map(c => 'c' + JSON.stringify(c))]; },
  markKnown() { this.known = new Set(this.recKeys()); },
  checkStale() {
    if (G.sim) return false;
    const T = this.delMark();
    if (T === this.myDel) return false;
    this.reconcile(T);
    return true;
  },
  // 다른 창이 기록을 비웠다: 이 창이 비우기 전에 갖고 있던 항목은 모두 지워진 세대의 것이다(새 입력은 기록하는 순간 삭제 표식을 확인해 새 세대로 들어온다).
  // 지금 측정 중인 판만 남기고, 대기 중이던 내려받기·쓰기는 취소하며, 새 세대 저장 내용을 다시 읽어 합친다.
  reconcile(T) {
    const live = S && S.rec && !S.rec.end ? S.rec : null;   // 이미 끝난 판(결과 화면)은 지워진 세대의 것이다
    REC.runs = live ? REC.runs.filter(r => r === live) : [];
    REC.cal = []; REC.unsaved = 0;
    this.myDel = T; this.queued = null;
    this.bump();
    this.load();
    if (live && REC.runs.length) { if (this.state === 'pending') this.queued = { gen: this.gen, full: true }; else this.write(true); }
    syncMenuRec();
  },
  sameGen(d) { return !!d && (d.del || '') === this.myDel; },
  // 같은 세대의 저장 사본과 합친다. 같은 판은 완료 여부·진행도·원본 궤적 길이로 더 진행된 쪽을 남기고, 느낌은 마지막으로 바꾼 쪽을 따른다.
  mergeSnap(mine, cur) {
    const runs = restoreRecRuns(mine.runs, null, cur, null, Number.isFinite(mine.saved) ? mine.saved : Date.now());
    return { ...mine, runs, cal: recMergeCal(cur.cal, mine.cal) };
  },
  // 저장하려는 사본이 지금 세대의 것인지 확인한다(기다리는 사이 다른 창이 비웠을 수 있다)
  current(d) { return (d.del || '') === this.delMark(); },
  // 내려받기 직전: 같은 삭제 세대의 접근 가능한 최신 사본(보조 사본·IndexedDB)을 이 창의 기록과 합친다
  async refresh() {
    const gen = this.gen;
    const ok = d => !!d && gen === this.gen && (d.del || '') === this.delMark();
    const take = d => { if (!ok(d)) return; REC.runs = restoreRecRuns(REC.runs, null, d, S?.rec ?? S?.comparison?.parent.rec); REC.cal = recMergeCal(REC.cal, d.cal); };
    const takeBak = () => { let b = null; try { b = JSON.parse(localStorage.getItem('aimfit.rec.bak')); } catch (e) {} take(b); };
    takeBak();
    if (this.state === 'failed' || this.suspect) { syncMenuRec(); return; }
    // 시간 제한 없이 성공·거부·요청 오류·트랜잭션 중단 또는 기록 비우기(세대 변경)가 확정될 때까지 기다린다
    let wake; const cancelled = new Promise(res => { wake = res; });
    this.genWake.push(wake);
    try {
      const row = await Promise.race([
        this.open().then(db => !db ? null : new Promise(res => {
          try {
            const tx = db.transaction('state', 'readonly');
            const req = tx.objectStore('state').get('rec');
            req.onsuccess = () => res(req.result || null);
            req.onerror = () => res(null); tx.onabort = () => res(null);
          } catch (e) { res(null); }
        })), cancelled]);
      if (gen !== this.gen) return;
      take(row);
      takeBak();   // 읽는 동안 보조 사본에 들어온 최신 확인값까지 합친다(읽기가 중단된 경우 포함)
      syncMenuRec();
    } finally { this.genWake = this.genWake.filter(f => f !== wake); }
  },
  bump() { this.gen++; const w = this.genWake; this.genWake = []; w.forEach(f => f()); },
  // 비운 뒤에 남은 낡은 원본만 지운다. 지우는 시점에 저장돼 있는 사본이 새 세대이면 건드리지 않는다
  dropStale(db) {
    try {
      const st = db.transaction('state', 'readwrite').objectStore('state');
      const g = st.get('rec');
      g.onsuccess = () => { const cur = g.result, m = this.delMark(); if (cur && m && cur.del !== m) st.delete('rec'); };
    } catch (e) {}
  },
  open() {
    if (this.dbP) return this.dbP;
    if (typeof indexedDB === 'undefined') return Promise.resolve(null);
    return this.dbP = new Promise(res => {
      try {
        const req = indexedDB.open('aimfit.rec.v1', 1);
        req.onupgradeneeded = () => { const db = req.result; if (!db.objectStoreNames.contains('state')) db.createObjectStore('state'); };
        req.onsuccess = () => res(req.result);
        req.onerror = () => res(null);
      } catch (e) { res(null); }
    });
  },
  save(full = false) {
    if (G.sim && !G.simRec) return;
    this.checkStale();
    // 읽기가 끝나기 전에는 저장소를 덮어쓰지 않는다. 시간이 지나도 읽기가 확정되기 전에는 계속 기다리고,
    // 끝난 뒤 합쳐진 최신 상태로 한 번만 쓴다.
    if (this.state === 'pending') {
      this.queued = { gen: this.gen, full: full || !!(this.queued && this.queued.full) };
    } else this.write(full);
    syncMenuRec();
  },
  writeBak(data) {
    if (!this.current(data)) return;   // 이미 비워진 세대의 사본이다
    try {
      let mine = data;
      try {
        const cur = JSON.parse(localStorage.getItem('aimfit.rec.bak'));
        if (cur && (cur.del || '') === (data.del || '')) mine = this.mergeSnap(data, cur);
      } catch (e) {}
      const slim = { saved: mine.saved, del: mine.del, cal: mine.cal, runs: mine.runs.map(r => ({ ...r, q: trimQ(r.q, 180000) })) };
      localStorage.setItem('aimfit.rec.bak', JSON.stringify(slim));
    } catch (e) {}
  },
  snapshot() {
    const d = { runs: REC.runs.slice(-REC.keep), cal: REC.cal.slice(-12), saved: Date.now() };
    if (this.myDel) d.del = this.myDel;
    return d;
  },
  write(full) {
    if (G.sim && !G.simRec) return;
    if (this.checkStale()) return;
    const data = this.snapshot();
    this.markKnown();
    const failed = this.state === 'failed' || this.suspect;
    // IndexedDB를 못 쓰는 상태면 보조 사본이 유일한 보관처다. 기록을 비운 뒤에도 마찬가지다.
    if (full || failed) this.writeBak(data);
    // 읽기 오류가 확정된 저장소는 안에 읽지 못한 값이 있을 수 있어 덮어쓰지 않는다
    if (failed && this.dbP) return;
    this.open().then(db => {
      if (!db) {
        // 열기 실패가 뒤늦게 확정됐다: 그사이 쌓인 최신 상태를 보조 사본에 남긴다
        this.suspect = true;
        if (REC.runs.length || REC.cal.length) this.writeBak(this.snapshot());
        return;
      }
      try {
        // 같은 세대의 다른 창이 먼저 보관한 항목은 읽기와 쓰기를 한 트랜잭션에서 합쳐 지키고, 다른 세대의 낡은 원본은 덮어쓴다
        const st = db.transaction('state', 'readwrite').objectStore('state');
        const g = st.get('rec');
        g.onsuccess = () => {
          if (!this.current(data)) return;   // 기다리는 사이 다른 창이 비웠다: 지워진 세대의 쓰기는 버린다
          const cur = g.result;
          st.put(cur && (cur.del || '') === (data.del || '') ? this.mergeSnap(data, cur) : data, 'rec');
        };
      } catch (e) {}
    });
  },
  flush() {
    const q = this.queued; this.queued = null;
    if (q && q.gen === this.gen) this.write(q.full);
  },
  load() {
    const epoch = ++this.readEpoch;
    if (this.finish) this.finish();            // 이전 읽기를 기다리던 쪽을 풀어 준다
    let bak = null;
    try { bak = JSON.parse(localStorage.getItem('aimfit.rec.bak')); } catch (e) {}
    const del = this.delMark();
    this.myDel = del;
    const fresh = d => !!d && (!del || d.del === del);   // 마지막 삭제 이후에 만든 사본만 되살린다(시계와 무관)
    if (bak && !fresh(bak)) bak = null;
    this.state = 'pending';
    let finish; const p = new Promise(res => { finish = res; });
    this.loading = p; this.finish = finish;
    const end = ok => {
      if (!ok) this.suspect = true;           // 기록을 비워 이 읽기가 낡은 것이 되어도 실패 사실은 남긴다
      if (epoch === this.readEpoch) {
        if (ok) this.suspect = false;
        this.state = ok ? 'done' : 'failed';
        if (this.loading === p) { this.loading = null; this.finish = null; }
        this.markKnown();
        finish(); this.flush();
      } else finish();
    };
    const apply = db => {
      if (epoch !== this.readEpoch || G.sim) return;
      REC.runs = restoreRecRuns(REC.runs, bak, db, S?.rec ?? S?.comparison?.parent.rec);
      // 보조 사본이 비어 있지 않아도 IndexedDB의 더 최근 확인값을 건너뛰지 않는다.
      REC.cal = recMergeCal(REC.cal, bak?.cal, db?.cal);
      syncMenuRec();
    };
    if (bak) apply(null);
    if (G.sim) { end(true); return p; }
    this.open().then(db => {
      if (epoch !== this.readEpoch) { finish(); return; }   // 낡은 읽기는 아무것도 지우거나 바꾸지 않는다
      if (!db) { end(false); return; }                  // IndexedDB 거부: 읽을 수 있는 보조 사본으로 계속한다
      try {
        const tx = db.transaction('state', 'readonly');
        const req = tx.objectStore('state').get('rec');
        let settled = false;
        req.onsuccess = () => {
          if (settled) return; settled = true;
          const r = req.result;
          if (epoch !== this.readEpoch) { finish(); return; }
          if (r && fresh(r)) apply(r);
          else if (r) this.dropStale(db);  // 비우기 전의 낡은 원본은 접근이 돌아온 지금 지운다(지우는 시점에 다시 확인)
          end(true);
        };
        const bad = () => { if (settled) return; settled = true; end(false); };
        req.onerror = bad; tx.onabort = bad;
      } catch (e) { end(false); }
    }, () => end(false));
    return p;
  },
  delMark() { try { return localStorage.getItem('aimfit.rec.del') || ''; } catch (e) { return this.myDel; } },
  clear() {
    this.myDel = Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    try { localStorage.setItem('aimfit.rec.del', this.myDel); } catch (e) {}
    this.known = new Set();
    this.bump(); this.readEpoch++; this.queued = null;
    this.state = 'done';
    this.loading = null;
    if (this.finish) { const f = this.finish; this.finish = null; f(); }
    REC.runs = []; REC.cal = []; REC.unsaved = 0;
    this.open().then(db => { if (db) this.dropStale(db); });
    try { localStorage.removeItem('aimfit.rec.bak'); } catch (e) {}
    syncMenuRec();
  }
};
window.addEventListener('storage', e => { if (e.key === 'aimfit.rec.del') recStore.checkStale(); });

export function syncMenuRec() {
  if (!el.menuRec) return;
  const n = REC.runs.filter(r => r && (r.end || (r.rounds && r.rounds.length))).length;
  el.menuRec.hidden = n === 0;
  if (n > 0 && el.btnMenuRecSave) el.btnMenuRecSave.textContent = `지난 측정 기록 저장 · ${n}번`;
}

export function recQ(code, t, a, b) {
  const r = S.rec, T = Math.round(t * 100);
  if (!isFinite(T)) return;
  if (code === 0 || code === 2) r.q.push(code, T - r.qt); else r.q.push(code, T - r.qt, a, b);
  r.qt = T;
}

function recEnv() {
  return { ua: navigator.userAgent, lang: navigator.language, dpr: window.devicePixelRatio || 1, screen: [screen.width, screen.height], win: [window.innerWidth, window.innerHeight], full: !!fsEl(),
    hz: Q.hz, qlv: Q.lv, qmode: Q.mode, gpu: Q.gpu, soft: Q.soft, raw: G.rawInput, inScale: G.inScale, chromium: CHROMIUM, cores: navigator.hardwareConcurrency || 0 };
}

export function recStart() {
  if (G.sim && !G.simRec) return null;
  recStore.checkStale();
  const r = { rev: REC.rev, firstBasis: REC.firstBasis, game: S.game.id, yaw: S.game.yaw, dpi: S.dpi, fov: S.fov, start: S.startSens, cross: S.cross ? { ...S.cross } : null,
    at: new Date().toISOString(), sim: G.sim, bounds: S.bounds, env: recEnv(), q: [], qt: 0, subN: 0, subCut: 0, rounds: [], end: null, feel: '' };
  REC.runs.push(r); if (REC.runs.length > REC.keep) REC.runs.shift();
  return r;
}

export function recRound() {
  if (S.rec) S.rec.rounds.push({ r: S.round, name: S.R.spec.name, sens: S.sens, k: S.k, ik: inK(), raw: G.rawInput, poll: S.poll, jams: S.jams,
    full: !!fsEl(), win: [window.innerWidth, window.innerHeight], hz: Q.hz, qlv: Q.lv, trials: [], st: null, upd: null, ctl: null });
}

// 표적이 나온 순간의 상태. 이것과 q의 q0~q1 구간만 있으면 그 표적 하나를 똑같이 다시 돌릴 수 있다
export function recSpawn(tr) {
  if (!S.rec) return;
  tr.rq = { q0: S.rec.q.length, t0: tr.t0, last: G.last, y: tr.yaw0, p: tr.pitch0, ty: tr.ty, tp: tr.tp, rad: tr.rad, mv: tr.move ? [tr.move.w, tr.move.flip] : 0, fl: [],
    tmo: tr.tmo, poll: S.poll, mT: S.mT, ik: inK(), cl: [] };
}

// drop: 일시정지로 버린 표적 (판단에는 안 들어간다)
export function recClose(tr, now, hit, drop) {
  const r = S.rec, q = tr.rq;
  if (!r || !q || !r.rounds.length) return;
  const m = tr.primary;
  Object.assign(q, { q1: r.q.length, hit: hit ? 1 : 0, time: Math.round((now - tr.t0) * 100) / 100, shots: tr.shots, st: tr.st, pr: m ? [m.D, m.err, m.p, m.lat] : null, how: tr.how, prT: tr.prT, endT: tr.endT,
    tMove: tr.tMove, c1: tr.click ? [tr.click.d, tr.click.err] : null, c1Lat: tr.click?.lat ?? null, jam: tr.jam ? 1 : 0, oy: tr.yaw0, op: tr.pitch0, D0: tr.D0, ey: tr.ty, pollEnd: S.poll });
  if (drop) q.drop = 1;
  r.rounds[r.rounds.length - 1].trials.push(q);
}

export function recRoundEnd(st, upd) {
  const r = S.rec;
  if (r && r.rounds.length) {
    Object.assign(r.rounds[r.rounds.length - 1], { st, upd: { next: upd.sens, delta: upd.delta, adj: upd.adj, note: upd.note }, pollEnd: S.poll, jamsEnd: S.jams });
    recStore.save();
  }
}

// 브라우저는 화면 한 장 사이에 들어온 마우스 값을 하나로 합쳐서 넘긴다. 합치기 전의 낱개 값이 있으면 그것도 적어 둔다
// (측정에는 쓰지 않는다. 화면 한 장 단위로 잰 것이 실제 손 움직임과 얼마나 다른지 나중에 견줘 보려는 것)
export function recSub(e) {
  const r = S.rec;
  if (r.subN >= REC.subMax) { r.subCut = 1; return; }
  let list = null;
  try { if (e.getCoalescedEvents) list = e.getCoalescedEvents(); } catch (err) { /* 못 받아도 측정에는 지장 없음 */ }
  if (!list || !list.length) list = [e];
  const n = performance.now();
  for (const c of list) {
    const t = c.timeStamp, dx = c.movementX, dy = c.movementY;
    if (!(dx || dy) || !isFinite(dx) || !isFinite(dy)) continue;
    recQ(3, t > 0 && Math.abs(t - n) < 250 ? t : n, dx, dy); r.subN++;
  }
}

export function recFinish(o) {
  if (!S.rec) return;
  S.rec.end = { ...o, poll: S.poll, jams: S.jams, small: S.small, fps: S.fps.n > 30 ? +(S.fps.n * 1000 / S.fps.sum).toFixed(1) : 0 };
  if (!G.sim) REC.unsaved++;
  recStore.save(true);
}

// 결과 화면에서 고르는 느낌 (판정에는 쓰지 않고 기록에만 남는다)
export const FEEL = [['low', '느리다(낮다)'], ['ok', '맞는 것 같다'], ['high', '빠르다(높다)'], ['unsure', '잘 모르겠다']];
export const recExport = () => ({ app: 'AimCompass', ver: REC.ver, rev: REC.rev, fmt: 1, saved: new Date().toISOString(), tune: TUNE, cal: REC.cal, runs: REC.runs });

// 파일로 내려받게 한다 (다운로드 폴더). 누른 사람의 PC에만 생기고, 어디로도 보내지 않는다
export function saveFile(kind, data) {
  const d = new Date(), z = n => String(n).padStart(2, '0');
  const name = `AimCompass_${kind}_${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}_${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}.json`;
  const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.style.display = 'none'; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return name;
}
export function recSave() {
  const name = saveFile('기록', recExport());
  REC.unsaved = 0;
  return name;
}

// 지난 기록을 아직 읽는 중이면 읽기가 성공하거나 오류로 확정될 때까지 기다렸다가 내려받는다. 덜 읽은 JSON이 내려가지 않게 한다.
// 시간이 오래 걸리면 안내만 바꾸고 계속 기다린다. 기다리는 동안 기록을 비우면 내려받기를 취소한다.
let recSaveBusy = false;

export async function recSaveWhenReady(msgEl, failText) {
  if (recSaveBusy) return;
  recSaveBusy = true;
  recStore.checkStale();
  const gen = recStore.gen;
  let slow = 0;
  try {
    if (recStore.loading) {
      if (msgEl) msgEl.textContent = '지난 기록을 불러오는 중입니다…';
      slow = setTimeout(() => { if (msgEl && recStore.loading) msgEl.textContent = '저장소 응답이 느립니다. 읽기가 끝나면 저장합니다…'; }, 4000);
      while (recStore.loading && recStore.gen === gen) await recStore.loading;
    }
    if (recStore.gen !== gen) { if (msgEl) msgEl.textContent = '기록을 비워서 저장을 취소했습니다.'; return; }
    if (msgEl) msgEl.textContent = '최신 기록을 확인하는 중입니다…';
    clearTimeout(slow);
    slow = setTimeout(() => { if (msgEl && recSaveBusy) msgEl.textContent = '저장소 응답이 느립니다. 읽기가 끝나면 저장합니다…'; }, 4000);
    await recStore.refresh();
    if (recStore.checkStale() || recStore.gen !== gen) { if (msgEl) msgEl.textContent = '기록을 비워서 저장을 취소했습니다.'; return; }
    if (!REC.runs.some(r => r && (r.end || (r.rounds && r.rounds.length))) && !REC.cal.length) { if (msgEl) msgEl.textContent = '저장할 기록이 없습니다.'; return; }
    const name = recSave();
    if (msgEl) msgEl.textContent = `저장했습니다 · ${name}`;
  } catch (e) { if (msgEl) msgEl.textContent = failText; }
  finally { clearTimeout(slow); recSaveBusy = false; }
}
