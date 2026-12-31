// Data for mes.fm/sp500 (MES S&P 500 Tracker). Information only, never advice.
//
// GET /api/sp500             -> { v, generated, list: {ok, src}, day, time, weeks, index, rows }   every company with price, changes, risk, weekly closes (10 min cache)
// GET /api/sp500?part=fund   -> { v, generated, idx: {y3, y5, y10}, wd, f: { SYM: {wi, mc, pe, fpe, eps, pb, dy, av, ed, ee, y3, y5, y10} } }   slow numbers (6 h cache)
// GET /api/sp500?h=AAPL,MSFT&r=d  -> { v, generated, r, t: [dates], s: { SYM: [closes], "^GSPC": [...] } }   up to 8 companies of the index (d = 2 years by day, 15 min cache; w = 11 years by week, max = all by month, 6 h cache)
//
// Sources, all keyless and already used by the other finance pages: Yahoo Finance (unofficial: "spark" = prices of 20 symbols a call, "largest_market_cap" screener =
// market cap, P/E, dividend ... of US shares above $10 billion) and, for who is in the index, English Wikipedia's "List of S&P 500 companies" (CC BY-SA 4.0).
// Weights (wi, in %; wd = their date) = State Street's daily holdings file of the SPDR S&P 500 ETF (SPY), a fund that holds the index. When it does not answer, the
// weights of the snapshot are used with the snapshot's own date.
// When Wikipedia does not answer, the list of the committed snapshot (mes.fm/sp500/data/sample.json) is used and the answer says so.
// Parsing and maths: _sp500-lib.js, a byte-identical copy of tool_apps_src/sp500/lib.js. Checked 2026-12-26.
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const L = require('./_sp500-lib.js');

const UA = 'mes.fm-sp500/1.0 (+https://mes.fm/sp500)';
const SPARK = 'https://query1.finance.yahoo.com/v7/finance/spark?';
const SCREEN = 'https://query2.finance.yahoo.com/v1/finance/screener/predefined/saved?scrIds=largest_market_cap&count=250&start=';
const SPY = 'https://www.ssga.com/us/en/intermediary/library-content/products/fund-data/etfs/us/holdings-daily-us-en-spy.xlsx';
const WIKI = 'https://en.wikipedia.org/w/api.php?action=parse&page=List_of_S%26P_500_companies&prop=wikitext&format=json&section=1';

async function json(url, ms) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms || 9000);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { 'user-agent': UA, accept: 'application/json' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } catch (e) { throw new Error(e.name === 'AbortError' ? 'timed out' : String(e.message || e).slice(0, 120)); } finally { clearTimeout(t); }
}
// a few calls at a time, each tried twice; a group that fails twice leaves its companies without a price (shown as missing)
async function pool(items, n, fn) {
  const out = []; let k = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (k < items.length) { const i = k++; try { out[i] = await fn(items[i]); } catch (e) { try { out[i] = await fn(items[i]); } catch (e2) { out[i] = null; } } } }));
  return out;
}
async function sparks(syms, range, interval) {
  const G = []; for (let i = 0; i < syms.length; i += 20) G.push(syms.slice(i, i + 20));
  const got = await pool(G, 6, async (g) => L.parseSpark(await json(`${SPARK}range=${range}&interval=${interval}&symbols=${g.map(encodeURIComponent).join(',')}`)));
  return Object.assign({}, ...got.filter(Boolean));
}

let saved = null;   // the committed snapshot, read once
function snapshot() { if (!saved) { try { saved = require('../sp500/data/sample.json'); } catch (e) { saved = { main: { rows: [] } }; } } return saved; }
let mem = null;     // {at, list} between calls of a warm function
async function members() {
  if (mem && Date.now() - mem.at < 6 * 3600e3) return mem.v;
  let v;
  try {
    const list = L.parseList((await json(WIKI, 8000)).parse.wikitext['*']);
    if (list.length < 480 || list.length > 520) throw new Error('unexpected table');
    v = { ok: true, list };
  } catch (e) { return { ok: false, list: snapshot().main.rows.map((r) => ({ s: r.s, n: r.n, sec: r.sec, sub: r.sub, hq: r.hq, add: r.add, cik: r.cik, f: r.f })) }; }
  mem = { at: Date.now(), v }; return v;
}

// one file out of a .zip (an .xlsx is one), found through the list at its end
function unzip(buf, name) {
  let e = buf.length - 22; while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--; if (e < 0) throw new Error('not a zip');
  let p = buf.readUInt32LE(e + 16); const n = buf.readUInt16LE(e + 10);
  for (let i = 0; i < n; i++) {
    const nl = buf.readUInt16LE(p + 28), at = buf.readUInt32LE(p + 42);
    if (buf.toString('utf8', p + 46, p + 46 + nl) === name) { const s = at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28), b = buf.subarray(s, s + buf.readUInt32LE(p + 20)); return (buf.readUInt16LE(p + 10) ? zlib.inflateRawSync(b, { maxOutputLength: 2e7 }) : b).toString('utf8'); }
    p += 46 + nl + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
  }
  throw new Error('no ' + name);
}
async function weights() {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 9000);
  try {
    const r = await fetch(SPY, { signal: ctl.signal, headers: { 'user-agent': UA } }); if (!r.ok) throw new Error('HTTP ' + r.status);
    const b = Buffer.from(await r.arrayBuffer()), h = L.parseHoldings(unzip(b, 'xl/sharedStrings.xml'), unzip(b, 'xl/worksheets/sheet1.xml')); if (!h) throw new Error('unexpected file'); return h;
  } catch (e) {
    const f = snapshot().fund || {}, w = {}; for (const s of Object.keys(f.f || {})) if (f.f[s].wi) w[s] = f.f[s].wi; return { day: f.wd || null, w, saved: true };
  } finally { clearTimeout(t); }
}

async function main() {
  const m = await members(); if (!m.list.length) throw new Error('no list of companies');
  const S = await sparks([L.IDX].concat(m.list.map((c) => c.s)), '2y', '1d'), b = L.build(m.list, S);
  if (b.rows.filter((r) => r.p != null).length < 250) throw new Error('too few prices');
  return Object.assign({ v: 1, generated: new Date().toISOString(), list: { ok: m.ok } }, b);
}
async function fund() {
  const m = await members(), all = [L.IDX].concat(m.list.map((c) => c.s));
  const [H, pages, S] = await Promise.all([weights(), pool([0, 250, 500, 750, 1000, 1250, 1500, 1750, 2000, 2250], 5, async (s) => L.parseFund(await json(SCREEN + s))), sparks(all, '11y', '1wk')]);
  const F = Object.assign({}, ...pages.filter(Boolean)), f = {}, day = S[L.IDX] ? S[L.IDX].d.slice(-1)[0] : null; let idx = {};
  for (const s of all) { const x = S[s], o = Object.assign({}, F[s]); if (x && day) Object.assign(o, L.longs(x, x.c[x.c.length - 1], day)); if (s === L.IDX) idx = { y3: o.y3, y5: o.y5, y10: o.y10 }; else { if (H.w[s]) o.wi = H.w[s]; if (Object.keys(o).length) f[s] = o; } }
  if (Object.keys(f).length < 250) throw new Error('too few answers');
  return { v: 1, generated: new Date().toISOString(), idx, wd: H.day, f };
}
async function history(h, r) {
  const R = Object.prototype.hasOwnProperty.call(L.RANGES, r) ? L.RANGES[r] : null, want = [...new Set(String(h).split(','))].filter((s) => L.SYM.test(s));
  if (!R || !want.length || want.length > 8) return null;
  const m = await members(), known = new Set(m.list.map((c) => c.s)); if (!want.every((s) => known.has(s))) return null;
  const S = await sparks([L.IDX].concat(want), R[0], R[1]); if (!Object.keys(S).length) throw new Error('no prices');
  const day = S[L.IDX] ? S[L.IDX].d.slice(-1)[0] : new Date().toISOString().slice(0, 10); for (const s of Object.keys(S)) S[s] = L.closeDates(S[s], R[1], day);
  return Object.assign({ v: 1, generated: new Date().toISOString(), r }, L.align(S));
}

module.exports = async (req, res) => {
  const q = req.query || {};
  try {
    let out, age = 600;
    if (q.h !== undefined) { out = await history(q.h, String(q.r || 'd')); age = /^(w|max)$/.test(String(q.r)) ? 21600 : 900; if (!out) { res.setHeader('Cache-Control', 'public, s-maxage=3600'); res.status(400).json({ error: 'bad request' }); return; } }
    else if (q.part === 'fund') { out = await fund(); age = 21600; } else out = await main();
    res.setHeader('Cache-Control', `public, s-maxage=${age}, stale-while-revalidate=86400`);
    res.status(200).json(out);
  } catch (e) { res.setHeader('Cache-Control', 'no-store'); res.status(502).json({ error: 'the price source did not answer' }); }
};
module.exports._t = { main, fund, history, members, sparks, weights };

// node mes.fm/api/sp500.js --write -> refreshes mes.fm/sp500/data/sample.json (the page's fallback, dated on the page, and the local preview)
if (require.main === module && process.argv.includes('--write')) {
  Promise.all([main(), fund()]).then(([a, b]) => {
    const dir = path.join(__dirname, '..', 'sp500', 'data'); fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'sample.json'), JSON.stringify({ main: a, fund: b }));
    console.log('weights of', b.wd, '| no weight:', a.rows.filter((r) => !(b.f[r.s] || {}).wi).map((r) => r.s).join(' ') || 'none'); console.log('list', a.list.ok ? 'Wikipedia' : 'SNAPSHOT', a.rows.length, '| day', a.day, '| no price:', a.rows.filter((r) => r.p == null).map((r) => r.s).join(' ') || 'none', '| no market cap:', a.rows.filter((r) => !(b.f[r.s] || {}).mc).map((r) => r.s).join(' ') || 'none');
  }).catch((e) => { console.error('FAIL', e); process.exit(1); });
}
