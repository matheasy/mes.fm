/* MES Market Cap: pure parsing, ranking, layout and formatting (no DOM, no network). Used by the page (window.MESMcap) AND by the
   aggregator mes.fm/api/market-cap.js, which requires a byte-identical copy at mes.fm/api/_market-cap-lib.js (the tests check: after
   editing this file run `cp tool_apps_src/market-cap/lib.js mes.fm/api/_market-cap-lib.js`). Tests: node tool_apps_src/market-cap-tests.js.
   Company values are the market's own (price x shares from Yahoo's listing data); gold and silver are ESTIMATES (price x an estimate of
   all the metal ever mined); the race over time is approximate (see build_market_cap_race.py). Informational only, not advice. */
(function (root) {
	'use strict';
	var M = {};

	function num(x) { if (x === null || x === undefined || x === '') return null; var n = +x; return isFinite(n) ? n : null; }
	M.num = num;

	// ---------- categories ----------
	M.CATS = [
		{ id: 'company', name: 'Companies', color: '#2f6fd0' },
		{ id: 'crypto', name: 'Crypto', color: '#e8871e' },
		{ id: 'metal', name: 'Precious metals', color: '#c9a227' }
	];
	M.catColor = function (c) { for (var i = 0; i < M.CATS.length; i++) if (M.CATS[i].id === c) return M.CATS[i].color; return '#888'; };

	// ---------- precious metals (estimates) ----------
	// Troy ounces in a metric tonne. Gold: about 216,265 t mined in all history by the end of 2024 (World Gold Council) plus about
	// 3,300 t a year of mine supply since. Silver: estimates of the silver still above ground vary widely (~1.6 to 1.8 million t);
	// we use 1.75 million t at the end of 2025 and about 25,000 t a year. Both are rough and the page says so.
	M.OZ_PER_T = 32150.7466;
	M.METALS = {
		gold: { name: 'Gold', sym: 'GC=F', t0: 216265, y0: 2024.999, perYear: 3300, note: 'All gold ever mined, about 216,265 tonnes at the end of 2024 (World Gold Council), plus about 3,300 t a year since.' },
		silver: { name: 'Silver', sym: 'SI=F', t0: 1750000, y0: 2025.999, perYear: 25000, note: 'Silver still above ground: estimates range from about 1.6 to 1.8 million tonnes; this page uses 1.75 million t (rough).' }
	};
	M.yearFrac = function (ms) { var d = new Date(ms), y = d.getUTCFullYear(), a = Date.UTC(y, 0, 1), b = Date.UTC(y + 1, 0, 1); return y + (ms - a) / (b - a); };
	M.metalTonnes = function (key, ms) { var m = M.METALS[key]; return m.t0 + (M.yearFrac(ms) - m.y0) * m.perYear; };
	M.metalValue = function (key, pricePerOz, ms) { var p = num(pricePerOz); return p === null ? null : p * M.metalTonnes(key, ms) * M.OZ_PER_T; };

	// ---------- Yahoo chart (price of one symbol) ----------
	M.parseChart = function (j) {
		var r = j && j.chart && j.chart.result && j.chart.result[0];
		if (!r || !r.meta) throw new Error('no chart in the answer');
		var m = r.meta, p = num(m.regularMarketPrice), prev = num(m.chartPreviousClose != null ? m.chartPreviousClose : m.previousClose);
		if (p === null) throw new Error('no price');
		return { price: p, prev: prev, ch: prev ? (p / prev - 1) * 100 : null, cur: m.currency || 'USD', t: num(m.regularMarketTime) };
	};

	// ---------- Yahoo "largest market cap" screener (US listings, incl. foreign companies' ADRs and OTC lines) ----------
	var STOP = /\b(inc|incorporated|corp|corporation|co|company|ltd|limited|plc|ag|sa|se|nv|n\.v|holding|holdings|group|class [a-c]|new|the|adr|ads|spa|pbc|lp|bhd|tbk|reit)\b/g;
	M.nameKey = function (s) {
		var k = String(s || '').toLowerCase().replace(/\(the\)/g, ' ').replace(/[^a-z0-9 ]+/g, ' ').replace(STOP, ' ').replace(/\s+/g, ' ').trim();
		var w = k.split(' ');
		return w.slice(0, Math.min(2, w.length)).join(' ');
	};
	M.cleanName = function (s) {
		return String(s || '').replace(/\s*-\s*New York Re.*$/i, '').replace(/\s+Class [A-C]\b.*$/i, '').replace(/\s+(Common|Ordinary) (Stock|Shares)$/i, '').replace(/,\s*PBC$/i, '').replace(/\s+\(The\)$/, '').replace(/,?\s+(Inc\.?|Incorporated|Corporation|Corp\.?|Co\.?,? Ltd\.?|Ltd\.?|Limited|PLC|plc|N\.V\.|S\.A\.|AG|SE|PBC)$/i, '').replace(/\s+/g, ' ').trim();
	};
	var OTC = { PNK: 1, OQX: 1, OQB: 1, OBB: 1 };
	M.parseScreener = function (j) {
		var r = j && j.finance && j.finance.result && j.finance.result[0];
		if (!r || !Array.isArray(r.quotes)) throw new Error('no screener quotes');
		var best = {};
		r.quotes.forEach(function (q) {
			var mc = num(q.marketCap); if (mc === null || mc <= 0 || (q.quoteType && q.quoteType !== 'EQUITY')) return;
			var name = q.longName || q.shortName || q.symbol, key = M.nameKey(name);
			if (!key) return;
			var otc = !!OTC[q.exchange], row = { id: q.symbol, n: M.cleanName(name), c: 'company', mc: mc, p: num(q.regularMarketPrice), ch: num(q.regularMarketChangePercent),
				sym: q.symbol, ex: q.fullExchangeName || q.exchange || '', otc: otc, sh: num(q.sharesOutstanding) };
			var b = best[key];
			// one row per company: the biggest value wins; a non-OTC line is preferred for the symbol shown
			if (!b) best[key] = row;
			else {
				var keep = row.mc > b.mc * 1.02 ? row : b, sym = !b.otc ? b : !row.otc ? row : keep;
				keep.id = sym.id; keep.sym = sym.sym; keep.ex = sym.ex; keep.otc = sym.otc; if (keep !== sym) { keep.p = sym.p; keep.ch = sym.ch; }
				best[key] = keep;
			}
		});
		return Object.keys(best).map(function (k) { return best[k]; }).sort(function (a, b) { return b.mc - a.mc; });
	};

	// ---------- CoinGecko /coins/markets ----------
	var WRAP = /^(wrapped|staked|bridged|binance-peg|liquid staked|coinbase wrapped|lido staked)\b/i;
	M.parseCoins = function (arr) {
		if (!Array.isArray(arr)) throw new Error('no coin list');
		return arr.filter(function (c) { return num(c.market_cap) > 0 && !WRAP.test(c.name || '') && !/^(w|st|cb|r|we|ws)(eth|btc)$/i.test(c.symbol || '') && !/^(steth|wsteth|weeth|wbtc|cbbtc|reth|meth|rseth|ezeth|wbeth|jitosol|bnsol|msol)$/i.test(c.symbol || ''); })
			.map(function (c) {
				return { id: 'c:' + c.id, n: c.name, c: 'crypto', mc: num(c.market_cap), p: num(c.current_price), ch: num(c.price_change_percentage_24h),
					sym: String(c.symbol || '').toUpperCase(), stable: /stable|usd|eur/i.test((c.symbol || '') + ' ' + (c.name || '')) && Math.abs((num(c.current_price) || 0) - 1) < 0.05, sup: num(c.circulating_supply) };
			});
	};

	// ---------- the whole list ----------
	M.build = function (src, ms) {
		var out = [];
		(src.stocks || []).forEach(function (r) { out.push(r); });
		if (src.aramco && !out.some(function (r) { return /aramco/i.test(r.n); })) {
			var a = src.aramco, usd = a.price / M.ARAMCO.sarPerUsd;
			out.push({ id: '2222.SR', n: 'Saudi Aramco', c: 'company', mc: usd * M.ARAMCO.shares, p: usd, ch: a.ch, sym: '2222.SR', ex: 'Saudi Exchange (Tadawul)', otc: false, sh: M.ARAMCO.shares });
		}
		(src.coins || []).forEach(function (r) { out.push(r); });
		Object.keys(M.METALS).forEach(function (k) {
			var q = src.metals && src.metals[k]; if (!q) return;
			out.push({ id: k, n: M.METALS[k].name, c: 'metal', mc: M.metalValue(k, q.price, ms || Date.now()), p: q.price, ch: q.ch, sym: M.METALS[k].sym, est: true, t: Math.round(M.metalTonnes(k, ms || Date.now())) });
		});
		out = out.filter(function (r) { return r.mc > 0; }).sort(function (a, b) { return b.mc - a.mc; });
		out.forEach(function (r, i) { r.rank = i + 1; });
		return out;
	};
	// Saudi Aramco: 242 billion shares (200 bn at listing, two 1-for-10 bonus issues in 2022 and 2023); riyal pegged at 3.75 per dollar.
	M.ARAMCO = { sym: '2222.SR', shares: 242e9, sarPerUsd: 3.75 };

	M.filter = function (rows, o) {
		o = o || {};
		var q = String(o.q || '').toLowerCase().trim();
		return rows.filter(function (r) {
			if (o.cat && o.cat !== 'all' && r.c !== o.cat) return false;
			if (o.noStable && r.stable) return false;
			if (q && (r.n + ' ' + (r.sym || '')).toLowerCase().indexOf(q) < 0) return false;
			return true;
		});
	};
	M.total = function (rows) { return rows.reduce(function (s, r) { return s + (r.mc || 0); }, 0); };

	// ---------- formatting ----------
	M.big = function (v, dg) {
		if (v === null || v === undefined || !isFinite(v)) return '-';
		var a = Math.abs(v), s = v < 0 ? '-' : '', d = dg == null ? 2 : dg;
		if (a >= 1e12) return s + '$' + (a / 1e12).toFixed(a >= 1e14 ? 0 : d) + 'T';
		if (a >= 1e9) return s + '$' + (a / 1e9).toFixed(a >= 1e11 ? 0 : 1) + 'B';
		if (a >= 1e6) return s + '$' + (a / 1e6).toFixed(1) + 'M';
		return s + '$' + Math.round(a).toLocaleString('en-US');
	};
	M.price = function (v) {
		if (v === null || v === undefined || !isFinite(v)) return '-';
		var a = Math.abs(v), d = a >= 1000 ? 0 : a >= 1 ? 2 : a >= 0.01 ? 4 : 6;
		return '$' + v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
	};
	M.pct = function (v) { return v === null || v === undefined || !isFinite(v) ? '-' : (v > 0 ? '+' : '') + v.toFixed(2) + '%'; };

	// ---------- treemap (squarified, Bruls et al.) ----------
	// items: [{v, ...}] sorted big to small; returns [{x, y, w, h, i}] inside the w x h box
	M.squarify = function (vals, W, H) {
		var out = [], tot = vals.reduce(function (s, v) { return s + v; }, 0);
		if (!tot || W <= 0 || H <= 0) return out;
		var scale = W * H / tot, areas = vals.map(function (v) { return v * scale; });
		var x = 0, y = 0, w = W, h = H, i = 0;
		function worst(row, side) {
			var s = 0, mx = 0, mn = Infinity; row.forEach(function (a) { s += a; if (a > mx) mx = a; if (a < mn) mn = a; });
			var s2 = s * s, sd = side * side; return Math.max(sd * mx / s2, s2 / (sd * mn));
		}
		while (i < areas.length) {
			var side = Math.min(w, h), row = [areas[i]], j = i + 1;
			while (j < areas.length && worst(row.concat(areas[j]), side) <= worst(row, side)) { row.push(areas[j]); j++; }
			var s = row.reduce(function (a, b) { return a + b; }, 0);
			if (w >= h) { var cw = s / h, cy = y; row.forEach(function (a, k) { var ch = a / cw; out.push({ x: x, y: cy, w: cw, h: ch, i: i + k }); cy += ch; }); x += cw; w -= cw; }
			else { var rh = s / w, cx = x; row.forEach(function (a, k) { var rw = a / rh; out.push({ x: cx, y: y, w: rw, h: rh, i: i + k }); cx += rw; }); y += rh; h -= rh; }
			i = j;
		}
		return out;
	};

	// ---------- race over time ----------
	// race = {years: [{y, d: [[id, billions]]}], items}. t = fractional year (e.g. 2017.5). Returns the top n at that moment with
	// values interpolated between year ends (geometric, so a doubling looks steady), ranked by that value.
	M.raceAt = function (race, t, n, cats) {
		var ys = race.years, k = 0;
		if (!ys || !ys.length) return [];
		if (t <= ys[0].y) t = ys[0].y;
		if (t >= ys[ys.length - 1].y) t = ys[ys.length - 1].y;
		while (k < ys.length - 2 && ys[k + 1].y <= t) k++;
		var a = ys[k], b = ys[Math.min(k + 1, ys.length - 1)], f = b.y === a.y ? 0 : (t - a.y) / (b.y - a.y);
		var ok = function (id) { var it = race.items[id]; return it && (!cats || cats.indexOf(it.c) >= 0); };
		function map(fr) { var o = {}; fr.d.forEach(function (r) { if (ok(r[0])) o[r[0]] = r[1]; }); return o; }
		var A = map(a), B = map(b), ids = {}, rows = [];
		Object.keys(A).forEach(function (id) { ids[id] = 1; }); Object.keys(B).forEach(function (id) { ids[id] = 1; });
		Object.keys(ids).forEach(function (id) {
			var va = A[id], vb = B[id], v;
			if (va != null && vb != null) v = va > 0 && vb > 0 ? Math.exp(Math.log(va) + (Math.log(vb) - Math.log(va)) * f) : va + (vb - va) * f;
			else if (va != null) v = va * (1 - f);   // leaves the data: fades out
			else v = vb * f;                          // joins: grows in
			rows.push({ id: id, v: v });
		});
		rows.sort(function (x, y) { return y.v - x.v; });
		rows.forEach(function (r, i) { r.r = i; r.pos = i; });   // the page glides each bar to its new row (see app.js)
		return rows.slice(0, n);
	};
	M.raceSpan = function (race) { var ys = race.years || []; return ys.length ? [ys[0].y, ys[ys.length - 1].y] : [0, 0]; };

	// ---------- glossary (the "?" buttons) ----------
	M.GLOSSARY = {
		mcap: ['Market capitalization', 'The value the market puts on all of something at today\'s price. For a company: share price x number of shares. For a cryptocurrency: price x coins in circulation. It is not the money that went in, and not what could be paid out if everyone sold at once.'],
		metal: ['Market value of gold and silver', 'Price per ounce x an estimate of all the metal that exists above ground (jewellery, bars, coins, industry, central banks). Nobody counted it: the World Gold Council\'s gold figure is the best known; silver estimates are much rougher. Treat these two rows as estimates.'],
		otc: ['US over-the-counter (OTC) line', 'Some foreign companies are shown through a US over-the-counter or depositary listing, because the free data source used here covers US listings. The value is the whole company converted to US dollars.'],
		race: ['How the race over time is worked out', 'Each company: its year-end share price x the diluted share count in its yearly report to the US SEC. Bitcoin: price x the supply its block schedule gives. Ether: price x rounded public supply figures. Gold and silver: price x estimated above-ground stock. Between year ends the bars move smoothly; only the year-end values are data. Companies that do not report to the SEC (Samsung, TSMC, Tencent, ...) are missing before they appear in the live list, and Saudi Aramco starts at its listing in December 2019.'],
		stable: ['Stablecoins', 'Tokens meant to stay at $1 (or another currency). Their "market cap" is mostly the dollars or bonds held behind them, so some people leave them out when comparing crypto.'],
		share: ['Share of the total', 'This row\'s value as a percentage of everything currently shown in the list (after your filters).']
	};

	if (typeof module !== 'undefined' && module.exports) module.exports = M;
	else root.MESMcap = M;
})(typeof window !== 'undefined' ? window : this);

/* MES Market Cap UI. Live data = /api/market-cap (one aggregator, edge-cached ~10 min); parsing / maths = MESMcap (lib.js).
   ?mock=1 and local previews (no /api there) read the committed snapshot mes.fm/market-cap/data/sample.json; a source that fails live
   falls back to the snapshot too and the page says so. The race uses mes.fm/market-cap/data/race.json (build_market_cap_race.py).
   Settings in localStorage mes-market-cap:v1. Informational only, not advice. */
(function () {
	'use strict';
	var L = window.MESMcap, $ = function (id) { return document.getElementById(id); }, root = $('mk');
	if (!L || !root) return;
	var KEY = 'mes-market-cap:v1', KEYS = ['cat', 'mode', 'n', 'ns', 'sort', 'dir', 'mapcol', 'rn', 'rs', 'rcats2'];
	var st = { cat: 'all', mode: 'list', n: 100, ns: false, sort: 'mc', dir: -1, mapcol: 'ch', rn: 12, rs: 1, rcats: ['company', 'crypto'] };
	try { var sv = JSON.parse(localStorage.getItem(KEY) || '{}'); KEYS.forEach(function (k) { if (sv[k] != null) st[k === 'rcats2' ? 'rcats' : k] = sv[k]; }); } catch (e) {}
	var qs = new URLSearchParams(location.search), MOCK = qs.get('mock') === '1' || /^(127\.0\.0\.1|localhost)$/.test(location.hostname);
	if (/^(all|company|crypto|metal)$/.test(qs.get('cat') || '')) st.cat = qs.get('cat');
	if (/^(list|map|bars)$/.test(qs.get('view') || '')) st.mode = qs.get('view');
	function save() { try { var o = {}; KEYS.forEach(function (k) { o[k] = st[k === 'rcats2' ? 'rcats' : k]; }); localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) {} }
	function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
	var data = null, sample = null, stale = {}, rows = [], q = '';
	function dlong(s) { var d = new Date(s); return isNaN(d) ? '' : d.toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); }

	// ---------- colours ----------
	var SECTOR = { Tech: '#2f6fd0', Chips: '#6a4fd6', Finance: '#0f7a6c', Health: '#c0367a', Energy: '#7a5a2a', Retail: '#d0582f', Consumer: '#b4442f', Industry: '#5f6b7a', Telecom: '#3a8fb7', Media: '#a43fa0', Cars: '#d23c3c', Crypto: '#e8871e', Metal: '#c9a227' };
	function colOf(r) { return r.c === 'metal' ? (r.id === 'silver' || r.id === 'SILVER' ? '#8f9aa6' : '#c9a227') : L.catColor(r.c); }
	function chCol(ch) {
		if (ch == null) return '#7b8494';
		var k = Math.min(1, Math.abs(ch) / 3), g = [20, 128, 74], r = [194, 45, 58], n = [96, 104, 118], c = ch >= 0 ? g : r;
		return 'rgb(' + c.map(function (v, i) { return Math.round(n[i] + (v - n[i]) * (0.25 + 0.75 * k)); }).join(',') + ')';
	}
	function initials(n) { var w = String(n).replace(/[^A-Za-z0-9 ]/g, ' ').trim().split(/\s+/); return (w[0] ? w[0][0] : '?') + (w[1] ? w[1][0] : (w[0] && w[0][1]) || ''); }

	// ---------- glossary popover + tooltip ----------
	var pop = $('mk-pop'), popFor = null, tip = $('mk-tip');
	function closePop() { pop.hidden = true; popFor = null; }
	root.addEventListener('click', function (e) {
		var b = e.target.closest('.mk-q');
		if (b) {
			e.preventDefault(); e.stopPropagation();
			if (popFor === b) return closePop();
			var g = L.GLOSSARY[b.getAttribute('data-g')]; if (!g) return;
			popFor = b; pop.querySelector('.mk-pop__t').textContent = g[0]; pop.querySelector('.mk-pop__p').textContent = g[1]; pop.hidden = false;
			var r = b.getBoundingClientRect(), w = Math.min(340, window.innerWidth - 24);
			pop.style.width = w + 'px'; pop.style.left = Math.min(Math.max(12, r.left + r.width / 2 - w / 2), window.innerWidth - w - 12) + 'px';
			var h = pop.offsetHeight, top = r.bottom + 8; if (top + h > window.innerHeight - 8 && r.top - h - 8 > 8) top = r.top - h - 8;
			pop.style.top = Math.max(8, top) + 'px';
			return;
		}
		if (!pop.hidden && !e.target.closest('.mk-pop')) closePop();
	});
	pop.querySelector('.mk-pop__x').onclick = closePop;
	window.addEventListener('scroll', function () { if (!pop.hidden) closePop(); tip.hidden = true; }, { passive: true });
	function showTip(html, e) { tip.innerHTML = html; tip.hidden = false; var w = tip.offsetWidth, h = tip.offsetHeight, x = e.clientX + 14, y = e.clientY + 14; if (x + w > innerWidth - 8) x = e.clientX - w - 14; if (y + h > innerHeight - 8) y = e.clientY - h - 14; tip.style.left = Math.max(4, x) + 'px'; tip.style.top = Math.max(4, y) + 'px'; }
	function rowTip(r) {
		return '<b>' + esc(r.rank + '. ' + r.n) + '</b><br>' + esc(L.big(r.mc)) + (r.est ? ' (estimate)' : '') + '<br>Price ' + esc(L.price(r.p)) + (r.c === 'metal' ? ' an ounce' : '') + ' &middot; today ' + esc(L.pct(r.ch)) +
			(r.c === 'metal' && r.t ? '<br>' + esc(Math.round(r.t).toLocaleString('en-US')) + ' tonnes (estimate)' : '') + (r.sym ? '<br>' + esc(r.sym) + (r.ex ? ' &middot; ' + esc(r.ex) : '') : '');
	}

	// ---------- controls ----------
	function segSync() {
		[].forEach.call($('mk-cats').children, function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-cat') === st.cat); });
		[].forEach.call($('mk-mode').children, function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-v') === st.mode); b.classList.toggle('is-on', b.getAttribute('data-v') === st.mode); });
		[].forEach.call($('mk-mapcol').children, function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-v') === st.mapcol); b.classList.toggle('is-on', b.getAttribute('data-v') === st.mapcol); });
		[].forEach.call($('mk-rcats').children, function (b) { b.setAttribute('aria-pressed', st.rcats.indexOf(b.getAttribute('data-c')) >= 0); });
		['list', 'map', 'bars'].forEach(function (m) { $('mk-p-' + m).hidden = m !== st.mode; });
		$('mk-n').value = String(st.n); $('mk-nostable').checked = !!st.ns; $('mk-rn').value = String(st.rn); $('mk-rs').value = String(st.rs);
	}
	$('mk-cats').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; st.cat = b.getAttribute('data-cat'); save(); segSync(); draw(); });
	$('mk-mode').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; st.mode = b.getAttribute('data-v'); save(); segSync(); draw(); });
	$('mk-mapcol').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; st.mapcol = b.getAttribute('data-v'); save(); segSync(); draw(); });
	$('mk-n').addEventListener('change', function () { st.n = +this.value; save(); draw(); });
	$('mk-nostable').addEventListener('change', function () { st.ns = this.checked; save(); draw(); });
	var qt = null; $('mk-q').addEventListener('input', function () { var v = this.value; clearTimeout(qt); qt = setTimeout(function () { q = v; draw(); }, 120); });
	$('mk-table').querySelector('thead').addEventListener('click', function (e) {
		if (e.target.closest('.mk-q')) return;
		var th = e.target.closest('th'); if (!th) return; var k = th.getAttribute('data-k');
		if (st.sort === k) st.dir = -st.dir; else { st.sort = k; st.dir = k === 'n' || k === 'rank' ? 1 : -1; }
		save(); draw();
	});

	// ---------- the list / treemap / bars ----------
	function shown() {
		var f = L.filter(rows, { cat: st.cat, q: q, noStable: st.ns });
		return f.slice(0, st.n);
	}
	function drawTiles() {
		var co = rows.filter(function (r) { return r.c === 'company'; }), cr = rows.filter(function (r) { return r.c === 'crypto'; }), g = rows.filter(function (r) { return r.id === 'gold'; })[0], b = rows.filter(function (r) { return r.id === 'c:bitcoin'; })[0];
		var t = [];
		if (rows[0]) t.push(['Biggest of all', rows[0].n, L.big(rows[0].mc) + (rows[0].est ? ' (estimate)' : '')]);
		if (co[0]) t.push(['Biggest company', co[0].n, L.big(co[0].mc)]);
		if (b) t.push(['Bitcoin', L.big(b.mc), 'Number ' + b.rank + ' of everything here']);
		if (g) t.push(['Gold (estimate)', L.big(g.mc), Math.round(g.t / 1000) + ',000 t at ' + L.price(g.p) + '/oz']);
		if (co.length) t.push(['Top 100 companies together', L.big(L.total(co.slice(0, 100))), 'All crypto shown: ' + L.big(L.total(cr))]);
		$('mk-tiles').innerHTML = t.map(function (x) { return '<div class="mk-tile"><span>' + esc(x[0]) + '</span><b>' + esc(x[1]) + '</b><span>' + esc(x[2]) + '</span></div>'; }).join('');
	}
	function drawList(list) {
		var tot = L.total(list), max = list.length ? Math.max.apply(null, list.map(function (r) { return r.mc; })) : 1, s = list.slice();
		s.sort(function (a, b) {
			var k = st.sort, va = k === 'share' ? a.mc : a[k], vb = k === 'share' ? b.mc : b[k];
			if (k === 'n') return st.dir * String(va).localeCompare(String(vb));
			va = va == null ? -Infinity : va; vb = vb == null ? -Infinity : vb; return st.dir * (va - vb);
		});
		[].forEach.call($('mk-table').querySelectorAll('th'), function (th) { if (th.getAttribute('data-k') === st.sort) th.setAttribute('aria-sort', st.dir > 0 ? 'ascending' : 'descending'); else th.removeAttribute('aria-sort'); });
		$('mk-table').querySelector('tbody').innerHTML = s.map(function (r) {
			var sub = r.c === 'company' ? esc(r.sym || '') + (r.otc ? ' &middot; US OTC line <button type="button" class="mk-q" data-g="otc" aria-label="What is a US OTC line?">?</button>' : '') : r.c === 'crypto' ? esc(r.sym) + (r.stable ? ' &middot; stablecoin' : '') : 'per troy ounce';
			return '<tr data-id="' + esc(r.id) + '"><td class="num">' + r.rank + '</td><td><span class="mk-nm"><span class="mk-dot" style="background:' + colOf(r) + '">' + esc(initials(r.n)) + '</span><span>' + esc(r.n) + (r.est ? '<span class="mk-est">estimate</span>' : '') + '<small>' + sub + '</small></span></span></td>' +
				'<td class="num"><b>' + esc(L.big(r.mc)) + '</b></td><td class="num">' + esc(L.price(r.p)) + '</td><td class="num ' + (r.ch > 0 ? 'up' : r.ch < 0 ? 'dn' : '') + '">' + esc(L.pct(r.ch)) + '</td>' +
				'<td class="mk-shc"><span class="mk-shb"><i style="width:' + (r.mc / max * 100).toFixed(1) + '%"></i>' + (tot ? (r.mc / tot * 100).toFixed(r.mc / tot < 0.01 ? 2 : 1) + '%' : '') + '</span></td></tr>';
		}).join('') || '<tr><td colspan="6" class="tu-note">Nothing matches.</td></tr>';
	}
	function drawMap(list) {
		var box = $('mk-map'), W = box.clientWidth, H = box.clientHeight; if (!W || !H) return;
		var l = list.slice(0, 150), cells = L.squarify(l.map(function (r) { return r.mc; }), W, H);
		box.innerHTML = cells.map(function (c) {
			var r = l[c.i], bg = st.mapcol === 'ch' ? chCol(r.ch) : colOf(r), area = c.w * c.h, fs = Math.max(0.6, Math.min(2.2, Math.sqrt(area) / 90));
			var lab = c.w > 34 && c.h > 18 ? '<b>' + esc(c.w > 90 ? r.n : (r.sym && r.c !== 'metal' && /^[A-Z]{1,6}(-[A-Z])?$/.test(r.sym) ? r.sym : r.n.split(' ')[0])) + '</b>' + (c.h > 40 && c.w > 54 ? '<span>' + esc(L.big(r.mc)) + (st.mapcol === 'ch' && r.ch != null ? ' &middot; ' + esc(L.pct(r.ch)) : '') + '</span>' : '') : '';
			return '<div class="mk-cell" data-i="' + c.i + '" style="left:' + c.x.toFixed(1) + 'px;top:' + c.y.toFixed(1) + 'px;width:' + c.w.toFixed(1) + 'px;height:' + c.h.toFixed(1) + 'px;background:' + bg + ';--fs:' + fs.toFixed(2) + 'em">' + lab + '</div>';
		}).join('');
		box._list = l;
	}
	$('mk-map').addEventListener('mousemove', function (e) { var c = e.target.closest('.mk-cell'); if (!c) { tip.hidden = true; return; } showTip(rowTip(this._list[+c.getAttribute('data-i')]), e); });
	$('mk-map').addEventListener('mouseleave', function () { tip.hidden = true; });
	function drawBars(list) {
		var l = list.slice(0, 60), max = l.length ? l[0].mc : 1;
		l.forEach(function (r) { if (r.mc > max) max = r.mc; });
		$('mk-bars').innerHTML = l.map(function (r) { return '<div class="mk-brow"><span title="' + esc(r.n) + '">' + r.rank + '. ' + esc(r.n) + '</span><em><i style="width:' + Math.max(0.3, r.mc / max * 82).toFixed(2) + '%;background:' + colOf(r) + '"></i>' + esc(L.big(r.mc)) + (r.est ? ' est.' : '') + '</em></div>'; }).join('') + (list.length > 60 ? '<p class="tu-note">The 60 biggest of the ' + list.length + ' shown.</p>' : '');
	}
	function draw() {
		if (!rows.length) return;
		var list = shown(), all = L.filter(rows, { cat: st.cat, q: q, noStable: st.ns });
		$('mk-count').textContent = list.length + ' of ' + all.length + ' shown, together ' + L.big(L.total(list));
		if (st.mode === 'list') drawList(list); else if (st.mode === 'map') drawMap(list); else drawBars(list);
	}
	var rz = null; window.addEventListener('resize', function () { clearTimeout(rz); rz = setTimeout(function () { if (st.mode === 'map') draw(); raceSize(); raceDraw(); }, 150); });

	// ---------- data ----------
	function getSample() { return sample ? Promise.resolve(sample) : fetch('/market-cap/data/sample.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (j) { sample = j; return j; }); }
	function src(n) { return data && data.sources[n] && data.sources[n].ok ? data.sources[n].data : null; }
	function status(msg, err) { var s = $('mk-status'); s.hidden = !msg; s.textContent = msg || ''; s.classList.toggle('err', !!err); }
	function apply() {
		rows = L.build({ stocks: src('stocks'), aramco: src('aramco'), coins: src('coins'), metals: src('metals') }, Date.now());
		var bad = Object.keys(stale);
		status(bad.length ? 'Live data did not answer for ' + bad.join(', ') + '; showing the saved copy from ' + dlong(sample && sample.generated) + ' for those rows.' : '', false);
		$('mk-updated').textContent = (MOCK ? 'Sample data saved ' : 'Data fetched ') + dlong(data.generated) + (MOCK ? ' (preview)' : '') + '.';
		var NAMES = { stocks: 'Yahoo Finance: largest US-listed companies', aramco: 'Yahoo Finance: Saudi Aramco (2222.SR)', coins: 'CoinGecko: top coins', metals: 'Yahoo Finance: gold and silver futures' };
		$('mk-srcs').innerHTML = Object.keys(NAMES).map(function (k) { var s = data.sources[k]; return '<li><span class="' + (s && s.ok && !stale[k] ? 'ok' : 'no') + '">' + (s && s.ok && !stale[k] ? '&#x2713;' : '&#x2717;') + '</span> ' + esc(NAMES[k]) + (stale[k] ? ' (saved copy)' : '') + '</li>'; }).join('') +
			'<li>Gold: ' + esc(L.METALS.gold.note) + '</li><li>Silver: ' + esc(L.METALS.silver.note) + '</li><li>Race over time: year-end prices from Yahoo Finance, share counts from SEC filings (EDGAR XBRL), built ' + esc(race ? race.built : '') + '.</li>';
		drawTiles(); draw();
	}
	function load() {
		status('Loading the latest numbers\u2026');
		var p = MOCK ? getSample() : fetch('/api/market-cap', { cache: 'no-cache' }).then(function (r) { if (!r.ok && r.status !== 502) throw new Error('HTTP ' + r.status); return r.json(); });
		p.then(function (j) {
			data = j; stale = {};
			var bad = Object.keys(j.sources || {}).filter(function (k) { return !j.sources[k].ok; });
			if (!bad.length || MOCK) return apply();
			return getSample().then(function (s) { bad.forEach(function (k) { if (s.sources[k] && s.sources[k].ok) { data.sources[k] = s.sources[k]; stale[k] = 1; } }); apply(); });
		}).catch(function () {
			return getSample().then(function (s) { data = JSON.parse(JSON.stringify(s)); stale = {}; Object.keys(data.sources).forEach(function (k) { stale[k] = 1; }); apply(); status('Could not reach the live data; showing the saved copy from ' + dlong(s.generated) + '.', true); });
		});
	}
	$('mk-refresh').addEventListener('click', load);

	// ---------- race over time ----------
	var race = null, rt = 0, playing = false, last = 0, cv = $('mk-rc'), ctx = cv.getContext('2d'), span = [2010, 2010], dpr = 1, filled = false;
	var shownV = {}, ypos = {}, glide = false;   // smoothed axis max; displayed row of each bar
	function raceSize() {
		var stage = $('mk-rstage'), w = stage.clientWidth, h = filled ? Math.max(260, stage.clientHeight) : st.rn * 30 + 56;
		dpr = Math.min(2, window.devicePixelRatio || 1); cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); cv.style.height = h + 'px';
	}
	function css(v) { return getComputedStyle(root).getPropertyValue(v).trim(); }
	function itemCol(id) { var it = race.items[id]; if (!it) return '#888'; if (it.c === 'metal') return id === 'SILVER' ? '#8f9aa6' : '#c9a227'; if (it.c === 'crypto') return id === 'ETH' ? '#6a7bd6' : '#e8871e'; return SECTOR[it.s] || '#2f6fd0'; }
	function raceDraw() {
		if (!race) return;
		var W = cv.width / dpr, H = cv.height / dpr, t = span[0] + rt * (span[1] - span[0]), n = st.rn;
		var list = L.raceAt(race, t, n + 1, st.rcats);
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
		var fg = css('--mk-fg') || '#1d2433', mut = css('--mk-mut') || '#5b6474', grid = css('--mk-grid') || '#e3e8ee';
		var top = 30, rowH = (H - top - 12) / n, bh = rowH * 0.74, labW = Math.min(170, W * 0.3), x0 = labW + 8, x1 = W - 92;
		var mx = list.length ? list[0].v : 1;
		if (!shownV.m) shownV.m = mx; shownV.m += (mx - shownV.m) * 0.25; mx = Math.max(shownV.m, mx * 0.9);
		// axis
		var step = Math.pow(10, Math.floor(Math.log10(mx / 4))), m = mx / step; step *= m > 20 ? 5 : m > 8 ? 2 : 1;
		ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
		for (var g = 0; g <= mx; g += step) {
			var gx = x0 + (x1 - x0) * g / mx; ctx.strokeStyle = grid; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(gx, top - 4); ctx.lineTo(gx, H - 8); ctx.stroke();
			ctx.fillStyle = mut; ctx.fillText(L.big(g * 1e9, 1), gx, 8);
		}
		// year watermark
		ctx.textAlign = 'right'; ctx.textBaseline = 'bottom'; ctx.font = '800 ' + Math.round(Math.min(96, H * 0.22)) + 'px system-ui, sans-serif'; ctx.fillStyle = grid; ctx.globalAlpha = 0.9;
		ctx.fillText(String(Math.floor(t + 1e-6)) + (Math.floor(t) === race.partial ? '*' : ''), W - 14, H - 12); ctx.globalAlpha = 1;
		var k = glide ? 0.18 : 1, seen = {};
		list.forEach(function (r) { seen[r.id] = 1; var p = ypos[r.id]; ypos[r.id] = p == null ? (glide ? n : r.r) : p + (r.r - p) * k; r.r = ypos[r.id]; });
		Object.keys(ypos).forEach(function (id) { if (!seen[id]) delete ypos[id]; });
		list.forEach(function (r) {
			if (r.r > n) return;
			var y = top + r.r * rowH + (rowH - bh) / 2, w = Math.max(2, (x1 - x0) * r.v / mx), it = race.items[r.id] || { n: r.id };
			ctx.globalAlpha = r.r > n - 1 ? Math.max(0, n - r.r) : 1;
			ctx.fillStyle = itemCol(r.id); ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x0, y, w, bh, 4); else ctx.rect(x0, y, w, bh); ctx.fill();
			ctx.font = '600 ' + Math.round(Math.min(14, bh * 0.55)) + 'px system-ui, sans-serif'; ctx.textBaseline = 'middle'; ctx.textAlign = 'right'; ctx.fillStyle = fg;
			var nm = it.n; while (ctx.measureText(nm).width > labW - 4 && nm.length > 4) nm = nm.slice(0, -2);
			if (nm !== it.n) nm = nm.replace(/\s+$/, '') + '\u2026';
			ctx.fillText(nm, labW, y + bh / 2);
			ctx.textAlign = 'left'; ctx.font = Math.round(Math.min(13, bh * 0.5)) + 'px system-ui, sans-serif'; ctx.fillStyle = fg;
			ctx.fillText(L.big(r.v * 1e9) + (it.c === 'metal' ? ' est.' : ''), x0 + w + 6, y + bh / 2);
			ctx.globalAlpha = 1;
		});
		$('mk-ry').textContent = Math.floor(t + 1e-6) + (Math.floor(t) === race.partial ? ' (so far)' : '');
		if (!playing) $('mk-rt').value = Math.round(rt * 1000);
	}
	function tick(now) {
		if (!playing) return;
		var dt = Math.min(0.1, (now - last) / 1000); last = now;
		rt += dt * 0.55 * st.rs / Math.max(1, span[1] - span[0]);
		if (rt >= 1) { rt = 1; setPlay(false); }
		$('mk-rt').value = Math.round(rt * 1000);
		glide = true; raceDraw(); glide = false;
		if (playing) requestAnimationFrame(tick);
	}
	function setPlay(on) {
		playing = on; $('mk-play').innerHTML = on ? '&#x275A;&#x275A; Pause' : '&#x25B6; Play'; $('mk-play').setAttribute('aria-label', on ? 'Pause' : 'Play');
		if (on) { if (rt >= 1) rt = 0; last = performance.now(); requestAnimationFrame(tick); } else raceDraw();
	}
	$('mk-play').addEventListener('click', function () { setPlay(!playing); });
	$('mk-rt').addEventListener('input', function () { setPlay(false); rt = this.value / 1000; raceDraw(); });
	$('mk-rn').addEventListener('change', function () { st.rn = +this.value; save(); raceSize(); raceDraw(); });
	$('mk-rs').addEventListener('change', function () { st.rs = +this.value; save(); });
	$('mk-rcats').addEventListener('click', function (e) {
		var b = e.target.closest('button'); if (!b) return; var c = b.getAttribute('data-c'), i = st.rcats.indexOf(c);
		if (i >= 0) { if (st.rcats.length > 1) st.rcats.splice(i, 1); } else st.rcats.push(c);
		shownV = {}; save(); segSync(); raceDraw();
	});
	$('mk-race').addEventListener('keydown', function (e) { if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return; if (e.key === ' ') { e.preventDefault(); setPlay(!playing); } });
	fetch('/market-cap/data/race.json').then(function (r) { return r.json(); }).then(function (j) {
		race = j; span = L.raceSpan(j); rt = 1; $('mk-rspan').textContent = span[0] + ' to ' + span[1] + (j.partial === span[1] ? ' (so far)' : '');
		raceSize(); raceDraw(); if (data) apply();
		if (qs.get('race') === 'play') setPlay(true);
	}).catch(function () { $('mk-rstage').innerHTML = '<p class="tu-note" style="padding:1em">Could not load the race data.</p>'; });

	// ---------- Fill window / Full screen ----------
	function panels() {
		if (!window.MESPanel) return;
		MESPanel.add($('mk-view'), { bar: $('mk-view').querySelector('.mk-bar'), onChange: function () { setTimeout(draw, 60); } });
		MESPanel.add($('mk-race'), { bar: $('mk-race').querySelector('.mk-chead'), onChange: function (on) { filled = !!(on === undefined ? $('mk-race').classList.contains('mes-pfill') : on) && $('mk-race').classList.contains('mes-pfill'); setTimeout(function () { raceSize(); raceDraw(); }, 60); } });
	}
	if (window.MESPanel) panels(); else window.addEventListener('load', panels);
	new MutationObserver(function () { raceDraw(); }).observe(document.body, { attributes: true, attributeFilter: ['class'] });

	segSync(); load();
	window.MESMcapDebug = { rows: function () { return rows; }, race: function () { return race; }, seek: function (f) { rt = f; raceDraw(); }, draw: draw };
})();
