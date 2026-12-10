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
