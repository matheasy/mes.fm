// node tool_apps_src/market-cap-tests.js : MES Market Cap lib + aggregator (recorded fixtures, mocked fetch)
const assert = require('assert'), fs = require('fs'), path = require('path');
const L = require('./market-cap/lib.js');
const FX = (f) => JSON.parse(fs.readFileSync(path.join(__dirname, 'market-cap', 'fixtures', f), 'utf8'));
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

// lib copy must match
ok(fs.readFileSync(path.join(__dirname, 'market-cap', 'lib.js'), 'utf8') === fs.readFileSync(path.join(__dirname, '..', 'mes.fm', 'api', '_market-cap-lib.js'), 'utf8'), 'mes.fm/api/_market-cap-lib.js must be a byte-identical copy of tool_apps_src/market-cap/lib.js');

// names
ok(L.cleanName('Anthropic, PBC Class A Common Stock') === 'Anthropic', 'clean class + PBC');
ok(L.cleanName('Apple Inc.') === 'Apple', 'clean Inc.');
ok(L.nameKey('Alphabet Inc.') === L.nameKey('Alphabet Inc. Class C'), 'Alphabet classes share a key');
ok(L.nameKey('Berkshire Hathaway Inc.') === L.nameKey('Berkshire Hathaway Inc. New'), 'Berkshire A / B share a key');

// screener: one row per company, sorted, non-OTC symbol preferred
const st = L.parseScreener(FX('stocks.json'));
ok(st.length > 30, 'screener rows');
for (let i = 1; i < st.length; i++) ok(st[i - 1].mc >= st[i].mc, 'sorted');
const keys = st.map((r) => L.nameKey(r.n)); ok(new Set(keys).size === keys.length, 'no duplicate companies');
ok(st.filter((r) => /alphabet/i.test(r.n)).length === 1, 'one Alphabet');
ok(st.filter((r) => /berkshire/i.test(r.n)).length === 1, 'one Berkshire');
const asml = st.find((r) => /asml/i.test(r.n)); if (asml) ok(!asml.otc, 'ASML shows its exchange line, not the OTC one');

// chart + coins
const ar = L.parseChart(FX('aramco.json')); ok(ar.price > 5 && ar.price < 100 && ar.cur === 'SAR', 'aramco price in SAR');
const coins = L.parseCoins(FX('coins.json'));
ok(coins[0].id === 'c:bitcoin', 'bitcoin first');
ok(!coins.some((c) => /wrapped|staked/i.test(c.n) || /^(steth|wbtc|wsteth|weeth)$/i.test(c.sym)), 'wrapped / staked copies dropped');
ok(coins.some((c) => c.stable), 'stablecoins flagged');
assert.throws(() => L.parseChart({}), /no chart/);

// metals
const t2025 = Date.UTC(2025, 11, 31, 23, 59);
ok(Math.abs(L.metalTonnes('gold', Date.UTC(2025, 0, 1)) - 216265) < 5, 'gold tonnes at the start of 2025');
ok(L.metalTonnes('gold', t2025) > 219000 && L.metalTonnes('gold', t2025) < 220000, 'gold grows ~3,300 t a year');
ok(Math.abs(L.metalValue('gold', 1, Date.UTC(2025, 0, 1)) - 216265 * 32150.7466) < 5e5, 'gold value = tonnes x oz x price');
ok(L.metalValue('gold', null, t2025) === null, 'no price, no value');

// build
const g = L.parseChart(FX('gold.json')), s = L.parseChart(FX('silver.json'));
const rows = L.build({ stocks: st, aramco: ar, coins, metals: { gold: g, silver: s } }, Date.UTC(2026, 11, 9));
ok(rows[0].rank === 1 && rows.every((r, i) => r.rank === i + 1), 'ranks');
ok(rows.some((r) => r.n === 'Saudi Aramco' && r.mc > 5e11), 'Aramco added');
ok(rows.find((r) => r.id === 'gold').est, 'gold flagged estimate');
ok(L.filter(rows, { cat: 'crypto' }).every((r) => r.c === 'crypto'), 'filter cat');
ok(L.filter(rows, { q: 'bitcoin' }).length >= 1, 'search');
ok(L.filter(rows, { cat: 'crypto', noStable: true }).every((r) => !r.stable), 'hide stablecoins');

// format
ok(L.big(5.12e12) === '$5.12T', 'T'); ok(L.big(9.84e11) === '$984B', 'B'); ok(L.big(1.5e9) === '$1.5B', 'B small'); ok(L.big(null) === '-', 'null');
ok(L.pct(1.234) === '+1.23%' && L.pct(-2) === '-2.00%', 'pct');

// treemap: areas proportional, inside the box, no overlap of total area
const vals = [50, 30, 10, 5, 3, 2], cells = L.squarify(vals, 400, 300);
ok(cells.length === vals.length, 'all cells');
const area = cells.reduce((a, c) => a + c.w * c.h, 0); ok(Math.abs(area - 120000) < 1, 'area adds up');
cells.forEach((c) => { ok(c.x >= -1e-6 && c.y >= -1e-6 && c.x + c.w <= 400 + 1e-6 && c.y + c.h <= 300 + 1e-6, 'inside'); ok(Math.abs(c.w * c.h / 120000 - vals[c.i] / 100) < 1e-9, 'proportional'); });

// race
const race = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'mes.fm', 'market-cap', 'data', 'race.json'), 'utf8'));
const sp = L.raceSpan(race); ok(sp[0] <= 2010 && sp[1] >= 2025, 'race span');
const y20 = race.years.find((y) => y.y === 2020), a20 = y20.d.find((r) => r[0] === 'AAPL')[1];
ok(a20 > 1500 && a20 < 2700, 'Apple end-2020 about $2.1T (was ' + a20 + ')');
const at = L.raceAt(race, 2020, 10); ok(at.length === 10 && Math.abs(at.find((r) => r.id === 'AAPL').v - a20) < 1e-6, 'raceAt at a year end = data');
const mid = L.raceAt(race, 2020.5, 50, ['company']); ok(mid.every((r) => race.items[r.id].c === 'company'), 'race category filter');
const ap = mid.find((r) => r.id === 'AAPL'), a21 = race.years.find((y) => y.y === 2021).d.find((r) => r[0] === 'AAPL')[1];
ok(ap.v > Math.min(a20, a21) && ap.v < Math.max(a20, a21), 'interpolated between year ends');
race.years.forEach((y) => y.d.forEach((r) => ok(r[1] > 0 && race.items[r[0]], 'race value ok ' + r[0])));

// aggregator with mocked fetch
(async () => {
  const api = require('../mes.fm/api/market-cap.js');
  const map = { screener: 'stocks.json', '2222.SR': 'aramco.json', coingecko: 'coins.json', 'GC%3DF': 'gold.json', 'SI%3DF': 'silver.json' };
  global.fetch = async (u) => { const k = Object.keys(map).find((x) => u.includes(x)); return { ok: !!k, status: k ? 200 : 404, json: async () => FX(map[k]) }; };
  let out = await api.collect();
  ok(Object.values(out.sources).every((x) => x.ok), 'all sources ok');
  global.fetch = async (u) => { if (u.includes('coingecko')) return { ok: false, status: 429, json: async () => ({}) }; const k = Object.keys(map).find((x) => u.includes(x)); return { ok: true, status: 200, json: async () => FX(map[k]) }; };
  out = await api.collect();
  ok(!out.sources.coins.ok && out.sources.stocks.ok, 'one failing source only blanks itself');
  let code = 0, body = null; const res = { setHeader() {}, status(c) { code = c; return this; }, json(b) { body = b; } };
  global.fetch = async () => { throw new Error('down'); };
  await api({}, res); ok(code === 502 && body.sources, 'everything down -> 502');
  console.log('market-cap tests: ' + n + ' passed');
})().catch((e) => { console.error(e); process.exit(1); });
