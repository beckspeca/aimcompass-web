// 기록 백업: 지난 측정·비교·연습의 요약과 설정을 파일 하나로 옮긴다. 이 PC에만 저장하고 어디로도 보내지 않는다
import { GAMES } from './games.js';
import { normCfg } from './rounds.js';
import { validCounts } from './directions.js';

export const KEEP = Object.freeze({ runs: 30, ladder: 24, noise: 24, track: 30, practice: 60 });
const FMT = 1;

// 파일의 내용은 화면에 그대로 그려질 수 있다. 아는 항목만 정해진 형으로 옮겨 담고 나머지는 버린다
const num = v => typeof v === 'number' && Number.isFinite(v), bool = v => typeof v === 'boolean', str = v => typeof v === 'string' && v.length <= 400 && !/[<>&]/.test(v);
const oneOf = (...list) => v => list.includes(v);
const base = { at: num, sens: num, dpi: num, yaw: num };
const FIELDS = {
  runs: { ...base, rev: str, firstBasis: str, note: str, conditions: str, status: oneOf('변경 권장', '유지', '데이터 부족'), cross: bool, confirmed: bool, chosen: num, aimScore: num, totalScore: num,
    firstRate: num, firstHits: num, n: num, avgTime: num, clickOff: num, tp: num, bias: num, react: num, flick: num, finish: num },
  ladder: { ...base, conditions: str, closed: oneOf('change', 'keep'), chosen: num, wide: bool },
  noise: { ...base, conditions: str },
  track: { ...base, fov: num, rad: num, inputScale: num, raw: bool, on: num, off: num, lag: num, gain: num },
  practice: { ...base, drill: str, cfg: str, sec: num, n: num, first: num, ms: num, dir: oneOf(0, 1, 2, 3, 4, 5, 6, 7), adapt: oneOf(1), size: num },
};
const NEED = { runs: [], ladder: ['conditions'], noise: ['conditions'], track: ['on', 'off'], practice: ['drill', 'cfg', 'n', 'first', 'ms'] };
const pick = (o, fields) => Object.fromEntries(Object.entries(fields).filter(([k, ok]) => ok(o[k])).map(([k]) => [k, o[k]]));
const obj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};

function cleanArm(a) {
  const got = pick(obj(a), { n: num, sum: num, sq: num, first: num, diff: num });
  return got.n > 1 && 'sum' in got && 'sq' in got && 'first' in got ? got : null;
}
function cleanEntry(kind, o) {
  const e = pick(obj(o), FIELDS[kind]);
  if (!(e.at > 0 && e.at < 8.64e15 && e.sens > 0 && e.dpi > 0 && e.yaw > 0) || NEED[kind].some(k => !(k in e))) return null;
  if (kind === 'runs' && validCounts(o.dirs)) e.dirs = o.dirs.map(d => [...d]);
  if (kind === 'noise') { e.arm = cleanArm(o.arm); return e.arm ? e : null; }
  if (kind === 'ladder') {
    if (!Array.isArray(o.values) || o.values.length !== 3 || o.values[0] !== e.sens || !o.values.every(v => v === null || num(v) && v > 0)) return null;
    e.values = [...o.values]; e.arms = {};
    for (const slot of [1, 2]) { const a = o.values[slot] === null ? null : cleanArm(obj(o.arms)[slot]); if (a) e.arms[slot] = a; }
    return Object.keys(e.arms).length ? e : null;
  }
  return e;
}
const cleanList = (kind, list) => (Array.isArray(list) ? list : []).slice(-500).map(o => cleanEntry(kind, o)).filter(Boolean);

export function cleanBackup(data) {
  const d = obj(data), out = { games: {}, track: {}, practice: {} };
  if (GAMES.some(g => g.id === d.gameId)) out.gameId = d.gameId;
  if (num(d.dpi) && d.dpi >= 100 && d.dpi <= 64000) out.dpi = d.dpi;
  if (d.cfg && typeof d.cfg === 'object') out.cfg = normCfg(d.cfg);
  for (const g of GAMES) {
    const my = obj(obj(d.games)[g.id]), set = {};
    if (num(my.sens) && my.sens >= g.min && my.sens <= g.max) {
      set.sens = my.sens;
      if (num(my.fov) && my.fov > 0) set.fov = my.fov;
      if (num(my.yaw) && my.yaw > 0) set.yaw = my.yaw;
    }
    for (const kind of ['runs', 'ladder', 'noise']) { const l = cleanList(kind, my[kind]); if (l.length) set[kind] = l; }
    if (Object.keys(set).length) out.games[g.id] = set;
    for (const kind of ['track', 'practice']) { const l = cleanList(kind, obj(d[kind])[g.id]); if (l.length) out[kind][g.id] = l; }
  }
  return out;
}

export function makeBackup(saved, rev, now = new Date()) {
  return { app: 'AimCompass', kind: 'backup', fmt: FMT, rev, saved: now.toISOString(), data: cleanBackup(saved) };
}

// 읽을 수 없는 파일이면 까닭을 담은 Error 를 던진다
export function readBackup(text) {
  let d;
  try { d = JSON.parse(text); } catch (e) { throw new Error('AimCompass 백업 파일이 아닙니다.'); }
  if (obj(d).app === 'AimCompass' && !d.kind && Array.isArray(d.runs)) throw new Error('마우스 움직임을 담은 측정 기록 파일입니다. 이 화면에서 저장한 백업 파일을 골라 주세요.');
  if (obj(d).app !== 'AimCompass' || d.kind !== 'backup') throw new Error('AimCompass 백업 파일이 아닙니다.');
  if (!(d.fmt <= FMT)) throw new Error('더 새로운 판에서 만든 백업입니다. 페이지를 새로고침한 뒤 다시 해 주세요.');
  return cleanBackup(d.data);
}

// 지금 기록에 백업을 더한다. 지금 쓰는 설정과 이미 있는 기록은 바꾸지 않고, 비어 있는 설정만 채운다. saved 를 그 자리에서 고친다
export function mergeBackup(saved, data) {
  let added = 0, kept = 0;
  const join = (mine, theirs, max) => {
    const key = e => `${e.at}|${e.sens}|${e.dpi}`, list = Array.isArray(mine) ? mine.filter(e => e && typeof e === 'object') : [], have = new Set(list.map(key));
    const fresh = theirs.filter(e => !have.has(key(e)) && have.add(key(e)));
    const all = [...list, ...fresh].sort((a, b) => (a.at || 0) - (b.at || 0)).slice(-max), left = new Set(all);
    const n = fresh.filter(e => left.has(e)).length;
    added += n; kept += theirs.length - n;
    return all;
  };
  if (saved.dpi == null && data.dpi != null) saved.dpi = data.dpi;
  if (saved.cfg == null && data.cfg) saved.cfg = data.cfg;
  if (saved.gameId == null && data.gameId) saved.gameId = data.gameId;
  for (const [id, theirs] of Object.entries(data.games)) {
    const my = (saved.games ||= {})[id] ||= {};
    if (my.sens == null) for (const k of ['sens', 'fov', 'yaw']) if (theirs[k] != null) my[k] = theirs[k];
    for (const kind of ['runs', 'ladder', 'noise']) if (theirs[kind]) my[kind] = join(my[kind], theirs[kind], KEEP[kind]);
  }
  for (const kind of ['track', 'practice']) for (const [id, theirs] of Object.entries(data[kind])) (saved[kind] ||= {})[id] = join(saved[kind][id], theirs, KEEP[kind]);
  return { added, kept };
}
