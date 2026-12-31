// node tool_apps_src/sp500-tests.js   (no network: a cut of the Wikipedia table, made-up prices, and the committed snapshot)
const fs = require('fs'), path = require('path'), L = require('./sp500/lib.js'); let n = 0, bad = 0;
const ok = (c, m) => { n++; if (!c) { bad++; console.log('FAIL', m); } }, eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + ': ' + JSON.stringify(a) + ' != ' + JSON.stringify(b));
ok(fs.readFileSync(__dirname + '/sp500/lib.js', 'utf8') === fs.readFileSync(__dirname + '/../mes.fm/api/_sp500-lib.js', 'utf8'), 'lib copy is identical');
// members
const W = '{| class="wikitable"\n! Symbol\n|-\n|{{NyseSymbol|MMM}}\n|[[3M]]||Industrials||Industrial Conglomerates||[[Saint Paul, Minnesota]]||1957-03-04||0000066740||1902\n|-\n|{{NyseSymbol|BRK.B}}\n|[[Berkshire Hathaway|Berkshire]]<ref>x</ref>\n|Financials\n|Multi-Sector\n|[[Omaha]]\n|2010-02-16\n|1067983\n|1839\n|-\n|{{NasdaqSymbol|NEW}}\n|New &amp; Co||Energy||Oil||Texas||||0000000001||2020\n|}';
const M = L.parseList(W); eq(M.map((r) => r.s), ['MMM', 'BRK-B', 'NEW'], 'symbols'); eq(M[1], { s: 'BRK-B', n: 'Berkshire', sec: 'Financials', sub: 'Multi-Sector', hq: 'Omaha', add: '2010-02-16', cik: '0001067983', f: '1839' }, 'row on several lines'); eq([M[2].n, M[2].add], ['New & Co', ''], 'a missing date stays missing');
// dates
eq(L.shift('2026-03-31', 1), '2026-02-28', 'month end'); eq(L.shift('2024-02-29', 12), '2023-02-28', 'leap day'); eq(L.starts('2026-12-24').ytd, '2025-12-31', 'ytd start');
// made-up prices: weekdays, index up 0.1% a day, share twice the daily log change
const days = []; for (let t = Date.UTC(2025, 0, 1); t <= Date.UTC(2026, 11, 24); t += 864e5) { const w = new Date(t).getUTCDay(); if (w && w < 6) days.push(new Date(t).toISOString().slice(0, 10)); }
const wob = days.map((d, i) => 0.001 + 0.004 * Math.sin(i)), I = { d: days, c: [] }, X = { d: days, c: [] }; let a = 100, b = 50; wob.forEach((v) => { a *= Math.exp(v); b *= Math.exp(2 * v); I.c.push(a); X.c.push(b); });
const day = days[days.length - 1], mx = L.metrics(X, I, day), mi = L.metrics(I, I, day);
eq([mx.be, mi.be], [2, 1], 'beta'); ok(Math.abs(mx.vo - 2 * mi.vo) < 0.11, 'volatility doubles'); eq(mx.m1, L.r((b / X.c[days.indexOf('2026-11-24')] - 1) * 100), '1 month'); eq(mx.ytd, L.r((b / X.c[days.indexOf('2025-12-31')] - 1) * 100), 'this year');
const Y = { d: days.slice(-40), c: X.c.slice(-40) }, my = L.metrics(Y, I, day); eq([my.m3, my.y1, my.ytd, my.m50, my.m200, my.vo, my.be, my.dd], Array(8).fill(null), 'a young share has no long numbers'); ok(my.m1 !== null, 'but has a month');
const F = { d: days, c: days.map((_, i) => i === days.length - 20 ? 50 : 100) }; eq(L.metrics(F, I, day).dd, -50, 'worst fall');
eq(L.at(['2026-01-02', '2026-01-05'], [1, 2], '2026-01-04'), 1, 'last close before'); eq(L.at(['2026-01-02'], [1], '2026-03-04'), null, 'a stale price is not used'); eq(L.at(['2026-01-02'], [1], '2026-01-01'), null, 'before the first day');
const wk = L.weeks(days, 53); eq([wk.length, wk[52], new Date(wk[51]).getUTCDay()], [53, day, 5], 'weeks end on Fridays, the last on the last day');
// spark answers
const sp = L.parseSpark({ spark: { result: [{ symbol: 'A', response: [{ meta: { gmtoffset: -18000 }, timestamp: [1767364200, 1767623400, 1767709800], indicators: { quote: [{ close: [10, null, 12] }] } }] }, { symbol: 'B', response: [{}] }] } }); eq(sp.A.c, [10, 12], 'days without a close are left out'); ok(!sp.B, 'no answer = no share');
const fu = L.parseFund({ finance: { result: [{ quotes: [{ symbol: 'A', marketCap: 5, trailingPE: -3, dividendYield: 0, priceToBook: 0.0003 }] }] } }).A; eq([fu.mc, fu.pe, fu.dy, fu.pb, fu.ed], [5, null, 0, null, null], 'loss = no P/E, no dividend = 0, unknown = null');
eq(L.closeDates({ d: ['2026-12-14', '2026-12-21', '2026-12-24'], c: [1, 2, 3] }, '1wk', '2026-12-24'), { d: ['2026-12-18', '2026-12-24'], c: [1, 3] }, 'weekly closes get the Friday'); eq(L.closeDates({ d: ['2026-10-01', '2026-11-01', '2026-12-01'], c: [1, 2, 3] }, '1mo', '2026-12-24').d, ['2026-10-31', '2026-11-30', '2026-12-24'], 'monthly closes get the month end');
const B = L.build([{ s: 'X', n: 'x' }, { s: 'GONE', n: 'g' }], { '^GSPC': Object.assign({ meta: { regularMarketPrice: a } }, I), X: Object.assign({ meta: {} }, X) }); eq([B.day, B.rows[1].p, B.rows[1].d1 === undefined, B.rows[0].d1], [day, null, true, null], 'no answer = missing, not zero');
const al = L.align({ A: { d: ['1', '2'], c: [5, 6] }, B: { d: ['2', '3'], c: [7, 8] } }); eq(al, { t: ['1', '2', '3'], s: { A: [5, 6, null], B: [null, 7, 8] } }, 'one time axis');
// against the index
eq(L.val({ d1: 3 }, 'd1', true, { d1: 1 }), 2, 'difference'); eq(L.val({ d1: 3 }, 'd1', true, {}), null, 'no index number = no difference'); eq(L.val({ p: 90, hi: 100 }, 'oh'), -10, 'from high'); eq(L.val({ mc: 5 }, 'mc', true, { mc: 1 }), 5, 'only changes are compared');
eq(L.against([10, 20], [100, 100]).map((v) => L.r(v)), [0, 100], 'against'); eq(L.grow([null, 10, 15]), [null, 0, 50], 'grow starts at the first price');
eq(L.sortRows([{ v: 1 }, { v: null }, { v: 3 }], 'v', -1, (o, k) => o[k]).map((o) => o.v), [3, 1, null], 'missing last'); eq(L.sortRows([{ v: 1 }, { v: null }, { v: 3 }], 'v', 1, (o, k) => o[k]).map((o) => o.v), [1, 3, null], 'missing last both ways');
const g = L.group([{ d1: 2 }, { d1: -1 }, { d1: null }], 'd1', { d1: 1 }); eq([g.n, g.have, g.avg, g.up, g.down, g.beat], [3, 2, 0.5, 1, 1, 1], 'group'); eq(L.capAvg([{ d1: 100, mc: 200 }, { d1: 0, mc: 100 }], 'd1'), 50, 'weighted by the value at the start');
const sq = L.squarify([5, 3, 2], 100, 50); ok(Math.abs(sq.reduce((s, r) => s + r.w * r.h, 0) - 5000) < 1e-6, 'squarify fills the box');
// weights: a made-up cut of the holdings file, big enough to pass its own checks
{ const N = 480, st = ['As of 29-Dec-2026', 'Ticker', 'Weight', 'BRK.B', 'US &amp; X', '-'], rw = []; for (let i = 0; i < N; i++) st.push('A' + String.fromCharCode(65 + i / 26 / 26 % 26 | 0, 65 + i / 26 % 26 | 0, 65 + i % 26));
  const c = (k, r, v, s) => `<c r="${k}${r}"${s ? ' t="s"' : ' t="n"'} s="1"><v>${v}</v></c>`; rw.push(`<row r="3">${c('B', 3, 0, 1)}</row><row r="5">${c('B', 5, 1, 1)}${c('E', 5, 2, 1)}</row><row r="6">${c('B', 6, 3, 1)}${c('E', 6, 2.5)}</row><row r="7">${c('B', 7, 5, 1)}${c('E', 7, 0.27)}</row>`); for (let i = 0; i < N; i++) rw.push(`<row r="${8 + i}">${c('B', 8 + i, 6 + i, 1)}${c('E', 8 + i, 0.2)}</row>`);
  const xs = st.map((s) => `<si><t>${s}</t></si>`).join(''), h = L.parseHoldings(xs, rw.join('')); ok(h && h.day === '2026-12-29' && h.w['BRK-B'] === 2.5 && h.w.AAAA === 0.2 && Object.keys(h.w).length === N + 1, 'holdings file read, cash left out'); eq([L.parseHoldings(xs, rw.slice(0, 50).join('')), L.parseHoldings('', '<html>')], [null, null], 'a cut or changed file is refused'); }
// one line per company
const mr = L.merge([{ s: 'GOOGL', n: 'Alphabet Inc. (Class A)', cik: '1', wi: 2.6, wt: 50, d1: 1 }, { s: 'X', n: 'X', cik: '2', wi: 1 }, { s: 'GOOG', n: 'Alphabet Inc. (Class C)', cik: '1', wi: 2.1, wt: 50, d1: 2 }]); eq([mr.length, mr[0].n, mr[0].s, mr[0].all, mr[0].wi, mr[0].wt, mr[0].d1], [2, 'Alphabet Inc.', 'GOOGL', ['GOOGL', 'GOOG'], 4.7, 100, 1], 'share classes on one line'); eq(L.merge([{ s: 'A', n: 'A', cik: '1', wi: 1 }, { s: 'B', n: 'A', cik: '1' }])[0].wi, null, 'half a weight is not a weight');
eq(L.capAvg([{ d1: 0, mc: 200, wt: 100 }, { d1: 0, mc: 200, wt: 100 }, { d1: 100, mc: 400, wt: 400 }], 'd1'), 50, 'two share classes count once');
// lists
eq(L.typed('aapl, BRK.B  msft;AAPL <x>'), ['AAPL', 'BRK-B', 'MSFT'], 'typed'); const li = L.cleanLists([{ id: 'a1', n: '<b>Hi</b>', s: ['ko', 'bad!!'] }]); eq([li[0].id, li[1].n, li[1].s], ['fav', 'bHi/b', ['KO']], 'cleaned lists'); eq(L.cleanLists('x'), [{ id: 'fav', n: 'Favourites', s: [] }], 'rubbish in');
const enc = L.encList({ n: 'My ~ banks & co', s: ['BRK-B', 'JPM'] }); eq(L.decList(L.encList({ n: 'Bänke 50%', s: ['BRK-B', 'JPM'] })), { n: 'Bänke 50%', s: ['BRK-B', 'JPM'] }, 'link there and back'); eq(L.decList(enc), { n: 'My ~ banks & co', s: ['BRK-B', 'JPM'] }, 'a ~ in the name'); eq(L.decList('#list=%E0%A4%A~A'), null, 'broken link');
const mg = L.mergeLists([{ id: 'fav', s: ['A'] }, { id: 'q', n: 'Banks', s: ['JPM'] }], [{ id: 'fav', s: ['A', 'B'] }, { id: 'z', n: 'banks', s: ['BAC'] }, { id: 'y', n: 'Oil', s: ['XOM'] }]); eq(mg.map((l) => [l.n, l.s]), [['Favourites', ['A', 'B']], ['Banks', ['JPM', 'BAC']], ['Oil', ['XOM']]], 'merge');
eq(L.csv(['a'], [['=1+1'], [-5], ['x,"y']]), 'a\r\n\'=1+1\r\n-5\r\n"x,""y"', 'csv'); ok(L.find({ s: 'BRK-B', n: 'Berkshire Hathaway', sec: 'Financials', sub: 'x', hq: 'Omaha' }, 'brk.b omaha'), 'search');
// columns
L.SETS.forEach((s) => s[2].forEach((k) => ok(L.COLS[k], 'column ' + k)));
// the committed snapshot
const S = JSON.parse(fs.readFileSync(path.join(__dirname, '../mes.fm/sp500/data/sample.json'), 'utf8')), R = S.main.rows; ok(R.length > 480 && R.length < 520, 'about 500 lines'); ok(new Set(R.map((r) => r.s)).size === R.length, 'no symbol twice'); ok(new Set(R.map((r) => r.sec)).size === 11, '11 sectors'); ok(R.every((r) => L.SYM.test(r.s) && r.n && r.cik.length === 10), 'every line has a symbol, a name and a CIK');
ok(R.filter((r) => r.p > 0).length > 490, 'prices'); R.forEach((r) => { ok(!r.w || r.w.length === S.main.weeks.length, r.s + ' weeks'); if (r.p && r.hi) ok(r.p <= r.hi * 1.02 && r.p >= r.lo * 0.98, r.s + ' inside its 52 weeks'); });
{ const f = S.fund.f, w = R.map((r) => (f[r.s] || {}).wi).filter((v) => v > 0); ok(/^\d{4}-\d\d-\d\d$/.test(S.fund.wd) && w.length > R.length - 6 && Math.abs(w.reduce((a, b) => a + b, 0) - 100) < 2, 'dated weights that add up to about 100%'); }
console.log(bad ? bad + ' FAILED of ' + n : n + ' checks passed'); process.exit(bad ? 1 : 0);
