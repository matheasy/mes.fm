/* Makes tool_apps_src/dyeburst/levels.js: node tool_apps_src/dyeburst/make-levels.js [--apply]
   100 levels = pattern + colours + extras (table below), every row filled from wall to wall (a gap in the pattern becomes background bubbles); a beam search plays each one with its own fixed bubble order and no coins.
   sol = that solution; shots / 3-star and 2-star limits come from its length. After a rule change in lib.js run it again. */
const fs = require('fs'), path = require('path');
const D = require('./lib.js');
const { COLS, N } = D;

/* patterns: (row, x from -1..1 across the row, y 0..1 down, helpers) -> colour index 0.. or -1 for a gap */
const P = {
  bands: (r, x, y, o) => Math.floor(r / o.t) % o.nc,
  columns: (r, x, y, o) => Math.floor((x + 1) * 0.5 * o.k * 0.999) % o.nc,
  mirror: (r, x, y, o) => (Math.floor(Math.abs(x) * 3.99) + Math.floor(r / 3)) % o.nc,
  slant: (r, x, y, o) => Math.floor(((x + 1) * 5 + r * 0.9) / 2.2) % o.nc,
  vee: (r, x, y, o) => Math.abs(x) * 0.9 + y > 1.25 ? -1 : Math.floor((Math.abs(x) * 5 + r) / 2.1) % o.nc,
  triangle: (r, x, y, o) => Math.abs(x) > 1.05 - y * 0.95 ? -1 : Math.floor(r / 2) % o.nc,
  diamond: (r, x, y, o) => { const d = Math.abs(x) + Math.abs(y - 0.35) * 1.3; return d > 1.1 ? -1 : Math.floor(d * 4.2) % o.nc; },
  rings: (r, x, y, o) => Math.floor(Math.sqrt(x * x * 25 + (y - 0.45) * (y - 0.45) * o.rows * o.rows * 0.8) / 1.75) % o.nc,
  hourglass: (r, x, y, o) => Math.abs(x) > 0.28 + Math.abs(y - 0.5) * 1.5 ? -1 : (Math.floor(r / 2) + (x > 0 ? 1 : 0)) % o.nc,
  arch: (r, x, y, o) => (y > 0.35 && Math.abs(x) < 0.42) ? -1 : Math.floor((Math.abs(x) * 4 + (y > 0.35 ? r : 0)) / 1.7) % o.nc,
  zigzag: (r, x, y, o) => Math.floor((r + Math.abs(((x + 1) * 2.5) % 2 - 1) * 2.4) / 2) % o.nc,
  pillars: (r, x, y, o) => r > 1 && Math.floor((x + 1) * 5) % 3 === 2 ? -1 : (Math.floor((x + 1) * 1.75) + Math.floor(r / 3)) % o.nc,
  heart: (r, x, y, o) => { const Y = 1.15 - y * 2.2, X = x * 1.25, h = Math.pow(X * X + Y * Y - 1, 3) - X * X * Y * Y * Y; return h > 0.05 && r > 0 ? -1 : r === 0 ? (o.nc - 1) : (Math.abs(x) < 0.4 && y > 0.25 && y < 0.65 ? 1 : 0); },
  cross: (r, x, y, o) => Math.abs(Math.abs(x) - Math.abs(y * 2 - 1)) < 0.34 || r === 0 ? (Math.floor(r / 2) + (x * (y - 0.5) > 0 ? 1 : 0)) % o.nc : -1,
  waves: (r, x, y, o) => Math.floor((r + 1.5 * Math.sin(x * 5) + 2) / 2) % o.nc,
  cells: (r, x, y, o) => { let b = 0, bd = 9; o.pts.forEach((p, i) => { const d = Math.hypot((p[0] - Math.abs(x)) * 5, (p[1] - y) * o.rows * 0.87); if (d < bd) { bd = d; b = i; } }); return b % o.nc; },
  islands: (r, x, y, o) => r > 1 && Math.abs(Math.sin((x + 1) * 4.7)) < 0.42 ? -1 : (Math.floor((x + 1) * 1.99) * 2 + Math.floor(r / 2)) % o.nc,
  smile: (r, x, y, o) => { const d = Math.hypot(x, (y - 0.5) * 1.9); if (r === 0) return 2; if (d > 1.02) return -1; if (Math.hypot(Math.abs(x) - 0.38, (y - 0.32) * 1.8) < 0.2) return 1; if (y > 0.6 && d > 0.45 && d < 0.8) return 1; return 0; },
};
/* [pattern, colours, rows, extras: k columns, t band height, ice / purse / stone chances in %, press = the ceiling comes down every N shots] */
const T = [
  ['bands', 3, 4, { t: 2 }], ['columns', 3, 4, { k: 5 }], ['triangle', 3, 6], ['mirror', 3, 5], ['vee', 3, 6, { purse: 6 }], ['diamond', 3, 7], ['slant', 3, 5, { purse: 5 }], ['heart', 3, 8], ['columns', 4, 6, { k: 6 }], ['arch', 4, 7, { purse: 5 }],
  ['bands', 4, 6, { t: 1, purse: 5 }], ['rings', 4, 7], ['hourglass', 4, 8], ['zigzag', 4, 6, { ice: 8 }], ['mirror', 4, 7, { ice: 10 }], ['smile', 4, 9], ['pillars', 4, 7, { purse: 6 }], ['slant', 4, 7, { ice: 10 }], ['vee', 4, 8, { stone: 6 }], ['cells', 4, 7, { stone: 5 }],
  ['waves', 4, 7, { press: 12 }], ['cross', 4, 8, { purse: 5 }], ['columns', 5, 7, { k: 7, ice: 8 }], ['triangle', 5, 9, { stone: 7 }], ['cells', 5, 7], ['islands', 5, 8, { purse: 6 }], ['rings', 5, 8, { press: 12 }], ['bands', 5, 8, { t: 2, ice: 14 }], ['diamond', 5, 9, { stone: 6, ice: 6 }], ['heart', 5, 9, { ice: 12 }],
  ['zigzag', 5, 8, { press: 11 }], ['hourglass', 5, 9, { stone: 8 }], ['cells', 5, 8, { ice: 10, purse: 4 }], ['arch', 5, 9, { press: 12 }], ['slant', 5, 8, { stone: 8 }], ['pillars', 5, 9, { ice: 12 }], ['cross', 5, 9, { press: 13, purse: 5 }], ['mirror', 5, 8, { ice: 10, stone: 5 }], ['smile', 5, 9, { ice: 14 }], ['waves', 5, 8, { ice: 8, press: 12 }],
  ['cells', 6, 8, { purse: 5 }], ['columns', 6, 8, { k: 6, stone: 6 }], ['vee', 6, 9, { ice: 12 }], ['islands', 6, 9, { stone: 6 }], ['bands', 6, 8, { t: 1, press: 11 }], ['rings', 6, 9, { ice: 12 }], ['triangle', 6, 9, { press: 11, purse: 5 }], ['diamond', 6, 9, { ice: 14, stone: 5 }], ['zigzag', 6, 9, { stone: 8 }], ['cells', 6, 9, { press: 13 }],
  ['hourglass', 6, 9, { ice: 14, press: 12 }], ['slant', 6, 9, { ice: 12, stone: 5 }], ['pillars', 6, 9, { press: 12, purse: 5 }], ['waves', 6, 9, { ice: 14, stone: 5 }], ['mirror', 7, 9, { purse: 5 }], ['cross', 6, 9, { ice: 14, stone: 6 }], ['cells', 7, 9, { ice: 10 }], ['islands', 7, 9, { ice: 10, press: 13 }], ['rings', 7, 9, { stone: 6, ice: 8 }], ['cells', 7, 9, { ice: 12, stone: 5, press: 14, purse: 4 }],
];
/* levels 61-100: every pattern again, six and seven colours, everything mixed */
Object.keys(P).concat(Object.keys(P), Object.keys(P)).slice(0, 40).forEach((pat, i) => T.push([pat, i % 3 ? 7 : 6, 9, [{ ice: 12, stone: 5 }, { press: 13, purse: 5 }, { ice: 14, purse: 4 }, { stone: 8, purse: 4 }, { ice: 10, stone: 4, press: 14, purse: 4 }][i % 5]]));
/* deeper boards than the pattern table says: +1 row for the first ten levels, +2 after that (a sinking ceiling needs room) */
T.forEach((t, i) => { const ex = t[3] || {}; t[2] = Math.min(ex.press ? 9 : 11, t[2] + (i < 10 ? 1 : 2)); });
function rng(seed) { let s = D.hash(seed) | 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/* noise = the chance in % that a bubble takes another of the level's colours: more noise = more shots needed */
function build(i, noise, variant) {
  const [pat, nc, rows, ex = {}] = T[i], R = rng('level-' + (i + 1) + '-' + (variant || 0)), b = new Int8Array(N);
  const o = Object.assign({ nc, rows, k: 5, t: 2 }, ex);
  o.pts = Array.from({ length: 9 }, () => [R() * 1.1, R()]);
  const pal = nc < 6 ? [1, 2, 3, 4, 5] : [1, 2, 3, 4, 5, 6, 7];             // turquoise and pink only join when six colours are needed
  for (let k = pal.length - 1; k > 0; k--) { const j = Math.floor(R() * (k + 1)); [pal[k], pal[j]] = [pal[j], pal[k]]; }
  for (let r = 0; r < rows; r++) for (let c = 0; c < D.width(0, r); c++) {
    const x = (D.cx(0, r, c) - 11) / 10, y = rows > 1 ? r / (rows - 1) : 0, p = P[pat](r, x, y, o), v = p < 0 ? Math.floor(r / 2) + Math.floor((c + r % 2) / 2) + 1 : p;
    let k = pal[v % nc];
    if (R() * 100 < noise) k = pal[Math.floor(R() * nc)];
    if (r > 0) { const z = R() * 100; if (z < (ex.ice || 0)) k += D.ICE; else if (z < (ex.ice || 0) + (ex.stone || 0)) k = D.STONE; else if (z < (ex.ice || 0) + (ex.stone || 0) + (ex.purse || 0)) k = D.PURSE; }
    b[r * COLS + c] = k;
  }
  D.loose({ b, off: 0 }).forEach((x) => { b[x] = 0; });
  return { map: D.writeMap(b), nc, press: ex.press || 0, name: pat };
}
function solve(L, id, width, maxShots) {
  const opt = { level: Object.assign({ shots: 999 }, L), coins: 0 };
  let beam = [{ g: D.create('l', 'level-' + id, opt), list: [] }];
  for (let d = 0; d < maxShots; d++) {
    const next = [], seen = new Set();
    for (const s of beam) for (const m of D.moves(s.g, 20).slice(0, 14)) {
      if (m.val < -9e3) continue;
      const key = m.g.b.join('') + '|' + m.g.load + m.g.next;
      if (seen.has(key)) continue; seen.add(key);
      const e = { g: m.g, list: s.list.concat(m.codes), val: m.val };
      if (m.g.over === 'win') return { sol: e.list, n: m.g.n };
      next.push(e);
    }
    if (!next.length) return null;
    beam = next.sort((a, b) => b.val - a.val).slice(0, width);
  }
  return null;
}
function make(i) {
  /* the target: 9 shots for level 1 up to about 39 for level 100 */
  const want = Math.round(9 + i * 0.3);
  let L, s, bestOff = 99;
  for (let v = 0; v < 12; v++) {
    const l2 = build(i, 12 + v * 5, v), s2 = solve(l2, i + 1, 24, 70);
    if (!s2) continue;
    const off = Math.abs(s2.n - want) + (s2.n < want ? 1 : 0);
    if (off < bestOff) { bestOff = off; L = l2; s = s2; }
    if (off <= 1) break;
  }
  if (!s) return { i, err: 1 };
  const spare = 2 - 0.5 * i / 99;                                      // plenty of bubbles at first, tighter later
  const shots = Math.ceil(s.n * spare) + 5;
  return { i, want, n: s.n, L: { map: L.map, nc: L.nc, press: L.press, shots, s3: s.n + 2 + Math.round((shots - s.n) * 0.2), s2: s.n + Math.round((shots - s.n) * 0.65), sol: D.encode(s.sol) } };
}
const W = require('worker_threads');
if (!W.isMainThread) W.parentPort.on('message', (i) => W.parentPort.postMessage(make(i)));
else if (require.main === module) (async () => {
  /* one level per worker at a time: a minute or two on 8 cores */
  const res = [], todo = T.map((_, i) => i).reverse();
  await Promise.all(Array.from({ length: Math.max(2, Math.min(8, require('os').cpus().length - 2)) }, () => new Promise((done) => {
    const w = new W.Worker(__filename), go = () => { if (todo.length) w.postMessage(todo.shift()); else { w.terminate(); done(); } };
    w.on('message', (r) => { res[r.i] = r; go(); }); go();
  })));
  const out = [];
  res.forEach((r) => {
    if (r.err) { console.log('level', r.i + 1, T[r.i][0], 'NO SOLUTION'); process.exitCode = 1; return; }
    out.push(r.L); console.log('level', r.i + 1, T[r.i][0], 'target', r.want, 'solved in', r.n, 'shots allowed', r.L.shots);
  });
  if (process.argv.includes('--apply') && out.length === T.length) {
    fs.writeFileSync(path.join(__dirname, 'levels.js'), '/* Written by make-levels.js: do not edit by hand. map (see readMap in lib.js), nc colours, press = the ceiling comes down every N shots (0 = never),\n   shots allowed, s3 / s2 = most shots for 3 / 2 stars, sol = a solution without coins. */\n(function () {\n\tvar L = [\n' +
      out.map((l) => '\t\t' + JSON.stringify(l)).join(',\n') + '\n\t];\n\tif (typeof module !== "undefined" && module.exports) module.exports = L; else window.MESDyeLevels = L;\n})();\n');
    console.log('written levels.js');
  }
})();
module.exports = { build, solve, T };
