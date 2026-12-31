/* MESSP: the pure part of mes.fm/sp500 (S&P 500 tracker). Used by the page and, as the byte-identical copy mes.fm/api/_sp500-lib.js, by the server function.
   Tests: node tool_apps_src/sp500-tests.js. A missing number is null everywhere and is shown as a dash, never as 0 and never guessed. */
(function (root, factory) { if (typeof module === "object" && module.exports) module.exports = factory(); else root.MESSP = factory(); }(typeof self !== "undefined" ? self : this, function () {
	"use strict";
	var DAY = 86400000, IDX = "^GSPC";
	function ok(v) { return typeof v === "number" && isFinite(v); }
	function r(v, d) { if (!ok(v)) return null; var m = Math.pow(10, d == null ? 2 : d); return Math.round(v * m) / m; }
	function sig(v, n) { return ok(v) ? +v.toPrecision(n || 5) : null; }

	/* ---------- who is in the index: the table of the English Wikipedia article (CC BY-SA 4.0) ---------- */
	function plain(s) { return String(s).replace(/<ref[^>]*\/>|<ref[\s\S]*?<\/ref>|<!--[\s\S]*?-->/g, "").replace(/\{\{[^{}]*\}\}/g, "").replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1").replace(/'{2,}|<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim(); }
	function parseList(wikitext) {
		var out = [], seen = {}; String(wikitext).split(/\n\|-[^\n]*/).forEach(function (row) {
			var m = row.match(/\{\{\s*[A-Za-z]+Symbol\s*\|\s*([A-Z][A-Z0-9.\-]{0,6})/); if (!m) return;
			var c = row.trim().replace(/^\|+/, "").split(/\n\s*\|{1,2}|\|\|/); if (c.length < 8) return;
			var s = m[1].replace(/\./g, "-"), d = (c[5].match(/\d{4}-\d{2}-\d{2}/) || [])[0] || "", cik = (c[6].match(/\d{4,10}/) || [""])[0]; if (seen[s]) return; seen[s] = 1;
			out.push({ s: s, n: plain(c[1]), sec: plain(c[2]), sub: plain(c[3]), hq: plain(c[4]), add: d, cik: cik ? ("0000000000" + cik).slice(-10) : "", f: plain(c[7]) });
		}); return out;
	}

	/* ---------- weights: State Street's daily holdings file of its SPY fund, which holds the index ---------- */
	/* sst, sheet = the two XML texts of the .xlsx. Gives {day, w: {SYM: % of the fund}} or null when the file does not look like it did */
	function parseHoldings(sst, sheet) {
		var S = (String(sst).match(/<si>[\s\S]*?<\/si>/g) || []).map(function (x) { return x.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").trim(); }), day = null, col = null, w = {}, n = 0;
		(String(sheet).match(/<row [\s\S]*?<\/row>/g) || []).forEach(function (row) {
			var c = {}; (row.match(/<c [^>]*>[\s\S]*?<\/c>/g) || []).forEach(function (x) { var k = x.match(/ r="([A-Z]+)\d+"/), v = x.match(/<v>([^<]*)<\/v>/); if (k && v) c[k[1]] = / t="s"/.test(x) ? S[+v[1]] : v[1]; });
			if (!day) Object.keys(c).forEach(function (k) { var m = String(c[k]).match(/^As of (\d{1,2})-([A-Z][a-z]{2})-(\d{4})$/), i = m ? "JanFebMarAprMayJunJulAugSepOctNovDec".indexOf(m[2]) / 3 : -1; if (i >= 0) day = m[3] + "-" + ("0" + (i + 1)).slice(-2) + "-" + ("0" + m[1]).slice(-2); });
			if (!col) { var a = {}; Object.keys(c).forEach(function (k) { a[c[k]] = k; }); if (a.Ticker && a.Weight) col = a; return; }
			var s = String(c[col.Ticker] || "").replace(".", "-"), v = parseFloat(c[col.Weight]); if (/^[A-Z][A-Z-]{0,6}$/.test(s) && v > 0 && v < 50) { w[s] = r(v, 4); n++; }
		});
		var tot = Object.keys(w).reduce(function (t, k) { return t + w[k]; }, 0); return day && n > 450 && tot > 95 && tot < 103 ? { day: day, w: w } : null;
	}
	/* one line per company: share classes of the same company (same SEC number) become one line that keeps the numbers of the class with the most weight and adds the weights up */
	function merge(rows) {
		var G = {}, out = []; rows.forEach(function (o) { var k = o.cik || o.s; if (G[k]) G[k].push(o); else { G[k] = [o]; out.push(G[k]); } });
		return out.map(function (g) {
			if (g.length < 2) return g[0]; g = g.slice().sort(function (a, b) { return (b.wi || 0) - (a.wi || 0); });
			var o = Object.assign({}, g[0]), add = function (k) { return g.every(function (x) { return ok(x[k]); }) ? g.reduce(function (t, x) { return t + x[k]; }, 0) : null; };
			o.n = o.n.replace(/\s*\(Class [A-Z]\)\s*$/, ""); o.wi = r(add("wi"), 4); o.wt = add("wt"); o.all = g.map(function (x) { return x.s; }); return o;
		});
	}

	/* ---------- Yahoo's answers ---------- */
	function dateOf(t, off) { return new Date((t + (off || 0)) * 1000).toISOString().slice(0, 10); }
	/* spark: {SYM: {meta, d: [dates], c: [closes]}} ; days without a close are left out */
	function parseSpark(j) {
		var o = {}; ((((j || {}).spark || {}).result) || []).forEach(function (x) {
			var p = (x.response || [])[0]; if (!p || !p.timestamp) return; var q = ((p.indicators || {}).quote || [{}])[0].close || [], off = (p.meta || {}).gmtoffset || 0, d = [], c = [];
			p.timestamp.forEach(function (t, i) { if (!ok(q[i]) || q[i] <= 0) return; var k = dateOf(t, off); if (d[d.length - 1] === k) { c[c.length - 1] = q[i]; return; } d.push(k); c.push(q[i]); }); if (c.length) o[x.symbol] = { meta: p.meta || {}, d: d, c: c };
		}); return o;
	}
	function parseFund(j) {
		var o = {}; ((((((j || {}).finance || {}).result) || [])[0] || {}).quotes || []).forEach(function (q) {
			var pos = function (v) { return ok(v) && v > 0 ? v : null; };
			o[q.symbol] = { mc: pos(q.marketCap), pe: r(pos(q.trailingPE)), fpe: r(pos(q.forwardPE)), eps: r(q.epsTrailingTwelveMonths), pb: q.priceToBook >= 0.01 ? r(q.priceToBook) : null, dy: ok(q.dividendYield) ? r(q.dividendYield) : null, av: pos(q.averageDailyVolume3Month), ed: ok(q.earningsTimestampStart) ? dateOf(q.earningsTimestampStart, -18000) : null, ee: q.isEarningsDateEstimate ? 1 : 0 };
		}); return o;
	}

	/* ---------- returns and risk ---------- */
	function shift(iso, months, days) { var p = iso.split("-").map(Number), y = p[0], m = p[1] - 1 - (months || 0), last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(), t = Date.UTC(y, m, Math.min(p[2], last)) - (days || 0) * DAY; return new Date(t).toISOString().slice(0, 10); }
	/* last close on or before a day; null when the shares did not trade yet (a week of slack: holidays) */
	function at(d, c, day) { var lo = 0, hi = d.length - 1; if (hi < 0 || d[0] > day) return null; while (lo < hi) { var m = (lo + hi + 1) >> 1; if (d[m] <= day) lo = m; else hi = m - 1; } return Date.parse(day) - Date.parse(d[lo]) > 10 * DAY ? null : c[lo]; }
	function starts(day) { return { w1: shift(day, 0, 7), m1: shift(day, 1), m3: shift(day, 3), m6: shift(day, 6), ytd: (+day.slice(0, 4) - 1) + "-12-31", y1: shift(day, 12), y3: shift(day, 36), y5: shift(day, 60), y10: shift(day, 120) }; }
	function chg(now, then) { return ok(now) && ok(then) && then > 0 ? r((now / then - 1) * 100) : null; }
	function mean(a) { return a.length ? a.reduce(function (s, v) { return s + v; }, 0) / a.length : null; }
	/* x = {d, c} daily, idx = the same for the index -> numbers for one row. day = the last trading day of the index */
	function metrics(x, idx, day) {
		var c = x.c, d = x.d, p = c[c.length - 1], S = starts(day), o = { p: sig(p, 7) }, y = c.slice(-252), L = c.length;
		["w1", "m1", "m3", "m6", "ytd", "y1"].forEach(function (k) { o[k] = chg(p, at(d, c, S[k])); });
		o.m50 = L >= 50 ? chg(p, mean(c.slice(-50))) : null; o.m200 = L >= 200 ? chg(p, mean(c.slice(-200))) : null;
		var pk = 0, dd = 0; y.forEach(function (v) { if (v > pk) pk = v; dd = Math.min(dd, v / pk - 1); }); o.dd = L >= 60 ? r(dd * 100) : null;
		var by = {}; for (var i = 1; i < idx.c.length; i++) by[idx.d[i]] = [idx.d[i - 1], Math.log(idx.c[i] / idx.c[i - 1])]; var a = [], b = [];
		for (i = Math.max(1, L - 252); i < L; i++) { var q = by[d[i]]; if (q && q[0] === d[i - 1]) { a.push(Math.log(c[i] / c[i - 1])); b.push(q[1]); } }
		o.vo = o.be = null; if (a.length >= 100) { var ma = mean(a), mb = mean(b), va = 0, vb = 0, cv = 0; a.forEach(function (v, i) { va += (v - ma) * (v - ma); vb += (b[i] - mb) * (b[i] - mb); cv += (v - ma) * (b[i] - mb); }); o.vo = r(Math.sqrt(va / (a.length - 1) * 252) * 100, 1); o.be = vb ? r(cv / vb) : null; }
		return o;
	}
	/* weekly and monthly bars carry the date of their FIRST day but the close of their LAST: give them that day's date (never later than the last trading day) */
	function closeDates(x, kind, day) { if (kind === "1d") return x; var o = { meta: x.meta, d: [], c: [] }; x.d.forEach(function (k, i) { var e = kind === "1wk" ? shift(k, 0, (new Date(k + "T00:00:00Z").getUTCDay() + 6) % 7 - 4) : shift(k.slice(0, 8) + "01", -1, 1); if (e > day) e = day; if (o.d[o.d.length - 1] === e) o.c[o.c.length - 1] = x.c[i]; else { o.d.push(e); o.c.push(x.c[i]); } }); return o; }
	/* 3, 5 and 10 years from weekly bars */
	function longs(x, p, day) { var S = starts(day), w = closeDates(x, "1wk", day), o = {}; ["y3", "y5", "y10"].forEach(function (k) { o[k] = chg(p, at(w.d, w.c, S[k])); }); return o; }
	/* the last trading day of each of the last n weeks of the index, and the closes on those days */
	function weeks(d, n) { var o = [], last = ""; for (var i = d.length - 1; i >= 0 && o.length < n; i--) { var t = Date.parse(d[i]), k = Math.floor((t / DAY + 3) / 7); if (k !== last) { o.unshift(d[i]); last = k; } } return o; }
	function onDays(x, days) { return days.map(function (k) { return x.d[0] > k ? null : sig(at(x.d, x.c, k), 5); }); }

	/* everything the page's first call needs. list = parseList(), S = parseSpark() of all groups together */
	function build(list, S) {
		var I = S[IDX]; if (!I) throw new Error("no index prices"); var day = I.d[I.d.length - 1], W = weeks(I.d, 53);
		var one = function (x) { var m = x.meta, o = metrics(x, I, day), lp = ok(m.regularMarketPrice) ? m.regularMarketPrice : o.p; o.p = sig(lp, 7); o.d1 = ok(m.regularMarketChangePercent) ? r(m.regularMarketChangePercent) : null; o.hi = sig(m.fiftyTwoWeekHigh, 7); o.lo = sig(m.fiftyTwoWeekLow, 7); o.v = ok(m.regularMarketVolume) ? m.regularMarketVolume : null; o.w = onDays(x, W); var ld = x.d[x.d.length - 1]; if (ld !== day) o.as = ld; return o; };
		return { day: day, time: I.meta.regularMarketTime || null, weeks: W, index: one(I), rows: list.map(function (c) { var x = S[c.s]; return Object.assign({}, c, x ? one(x) : { p: null }); }) };
	}
	/* history of a few shares on one time axis: {t: [dates], s: {SYM: [closes or null]}} */
	function align(S) { var all = {}; Object.keys(S).forEach(function (k) { S[k].d.forEach(function (d) { all[d] = 1; }); }); var t = Object.keys(all).sort(), o = { t: t, s: {} }; Object.keys(S).forEach(function (k) { var m = {}; S[k].d.forEach(function (d, i) { m[d] = sig(S[k].c[i], 6); }); o.s[k] = t.map(function (d) { return m[d] == null ? null : m[d]; }); }); return o; }
	/* what the history call offers: d = two years by day, w = eleven years by week, max = everything by month */
	var RANGES = { d: ["2y", "1d"], w: ["11y", "1wk"], max: ["max", "1mo"] };
	/* the chart's periods and which history they are cut from; cut() starts at the same close the table's column starts at, so both show the same change */
	var CHART = [["m1", "1M", "d"], ["m3", "3M", "d"], ["m6", "6M", "d"], ["ytd", "YTD", "d"], ["y1", "1Y", "d"], ["y3", "3Y", "w"], ["y5", "5Y", "w"], ["y10", "10Y", "w"], ["max", "All", "max"]];
	function cut(h, k) { if (k === "max" || !h.t.length) return h; var a = starts(h.t[h.t.length - 1])[k], i = 0; while (i < h.t.length - 1 && h.t[i + 1] <= a) i++; var o = { t: h.t.slice(i), s: {} }; Object.keys(h.s).forEach(function (n) { o.s[n] = h.s[n].slice(i); }); return o; }
	var SYM = /^[A-Z][A-Z0-9]{0,4}(-[A-Z])?$/;

	/* ---------- what the page shows ---------- */
	var PER = [["d1", "1 day"], ["w1", "1 week"], ["m1", "1 month"], ["m3", "3 months"], ["m6", "6 months"], ["ytd", "This year"], ["y1", "1 year"], ["y3", "3 years"], ["y5", "5 years"], ["y10", "10 years"]], RET = {}; PER.forEach(function (p) { RET[p[0]] = 1; });
	/* key: [short heading, kind, full name, explanation]. kind: t text, n price, p percent, c change in %, b big money, i whole number, x ratio, d date */
	var COLS = {
		p: ["Price", "n", "Price", "The last price in US dollars."], d1: ["1D", "c", "1 day"], w1: ["1W", "c", "1 week"], m1: ["1M", "c", "1 month"], m3: ["3M", "c", "3 months"], m6: ["6M", "c", "6 months"], ytd: ["YTD", "c", "This year (since the last close of last year)"], y1: ["1Y", "c", "1 year"], y3: ["3Y", "c", "3 years"], y5: ["5Y", "c", "5 years"], y10: ["10Y", "c", "10 years"],
		sp: ["52 weeks", "s", "Price over the last 52 weeks, with the S&P 500 as the thin line"],
		wi: ["Weight", "w", "Weight in the index", "How much of the index this company is. If you put $100 into an S&P 500 fund, a weight of 5% means $5 goes into this company. Taken from the holdings of the SPY fund."],
		mc: ["Market cap", "b", "Market cap", "Price times number of shares. For companies with two share classes (Alphabet, Fox, News Corp) Yahoo gives nearly the same total for both."], pe: ["P/E", "x", "Price / earnings", "Price divided by the profit per share of the last 12 months. Empty when there was a loss."], fpe: ["Fwd P/E", "x", "Forward price / earnings", "The same with the profit analysts expect: a guess about the future."], eps: ["EPS", "n", "Earnings per share", "Profit per share over the last 12 months."], pb: ["P/B", "x", "Price / book value"], dy: ["Div. yield", "p", "Dividend yield", "Yearly dividend divided by the price."], ed: ["Next report", "d", "Next earnings report", "A star means the date is an estimate."],
		oh: ["From high", "c", "Below the 52-week high"], hi: ["52w high", "n", "Highest price of 52 weeks"], lo: ["52w low", "n", "Lowest price of 52 weeks"], m50: ["vs 50d", "c", "Compared with its 50-day average"], m200: ["vs 200d", "c", "Compared with its 200-day average"],
		vo: ["Volatility", "p", "Volatility", "How much the price jumps: yearly standard deviation of the daily changes of the last year."], be: ["Beta", "x", "Beta", "How strongly it moved with the S&P 500 in the last year: 1 = the same, 2 = twice as much."], dd: ["Worst fall", "c", "Worst fall in a year", "The biggest fall from a high to a later low in the last year, closing prices."],
		v: ["Volume", "i", "Shares traded on the last day"], av: ["Avg volume", "i", "Average daily volume, 3 months"],
		sec: ["Sector", "t", "Sector"], sub: ["Industry", "t", "Industry"], hq: ["Headquarters", "t", "Headquarters"], add: ["Added", "d", "Added to the index"], f: ["Founded", "t", "Founded"], cik: ["SEC", "l", "Company filings at the US SEC"]
	};
	var SETS = [["over", "Overview", ["wi", "p", "d1", "ytd", "y1", "mc", "pe", "dy", "sp"]], ["perf", "Performance", ["p", "d1", "w1", "m1", "m3", "m6", "ytd", "y1", "y3", "y5", "y10"]], ["val", "Value", ["p", "wi", "mc", "pe", "fpe", "eps", "pb", "dy", "ed"]], ["risk", "Risk and trend", ["p", "oh", "hi", "lo", "m50", "m200", "vo", "be", "dd", "v", "av"]], ["info", "Company", ["sec", "sub", "hq", "add", "f", "cik"]]];
	/* the number of a column; rel = changes minus the index's change (percentage points) */
	function val(o, k, rel, idx) { var v = k === "oh" ? (ok(o.p) && ok(o.hi) ? r((o.p / o.hi - 1) * 100) : null) : o[k]; if (v == null || v === "") return null; if (rel && RET[k] && idx) return ok(idx[k]) ? r(v - idx[k]) : null; return v; }
	function sortRows(rows, k, dir, get) { return rows.map(function (o, i) { return [get(o, k), i, o]; }).sort(function (a, b) { var x = a[0], y = b[0]; if (x == null || y == null) return (x == null) - (y == null) || a[1] - b[1]; return (typeof x === "string" ? x.localeCompare(y) : x - y) * dir || a[1] - b[1]; }).map(function (x) { return x[2]; }); }
	/* a group of companies against the index: plain average, how many did better, how many rose */
	function group(rows, k, idx) { var v = rows.map(function (o) { return o[k]; }).filter(ok), i = idx[k]; return { n: rows.length, have: v.length, avg: r(mean(v)), idx: i, up: v.filter(function (x) { return x > 0; }).length, down: v.filter(function (x) { return x < 0; }).length, beat: ok(i) ? v.filter(function (x) { return x > i; }).length : null }; }
	/* change of a sector weighted by what each company was worth at the START of the period (value now / (1 + change)). wt = market cap shared out over the share classes, so Alphabet counts once */
	function capAvg(rows, k) { var a = 0, b = 0; rows.forEach(function (o) { var m = ok(o.wt) ? o.wt : o.mc; if (!ok(o[k]) || !ok(m) || o[k] <= -100) return; var w = m / (1 + o[k] / 100); a += w * o[k]; b += w; }); return b ? r(a / b) : null; }
	function norm(s) { return String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); }
	function find(o, q) { var h = norm(o.s + " " + o.s.replace("-", ".") + " " + o.n + " " + o.sec + " " + o.sub + " " + o.hq); return norm(q).split(/\s+/).filter(Boolean).every(function (w) { return h.indexOf(w) >= 0; }); }
	/* values from any first point on: % since the start, or against the index */
	function grow(c) { var b = null; return c.map(function (v) { if (v == null) return null; if (b == null) b = v; return (v / b - 1) * 100; }); }
	function against(c, i) { var b = null; return c.map(function (v, k) { if (v == null || i[k] == null) return null; var q = v / i[k]; if (b == null) b = q; return (q / b - 1) * 100; }); }

	function squarify(vals, W, H) {
		var out = [], tot = vals.reduce(function (s, v) { return s + v; }, 0); if (!tot || W <= 0 || H <= 0) return out;
		var ar = vals.map(function (v) { return v * W * H / tot; }), x = 0, y = 0, w = W, h = H, i = 0;
		function worst(row, side) { var s = 0, mx = 0, mn = Infinity; row.forEach(function (a) { s += a; if (a > mx) mx = a; if (a < mn) mn = a; }); return Math.max(side * side * mx / (s * s), s * s / (side * side * mn)); }
		while (i < ar.length) {
			var side = Math.min(w, h), row = [ar[i]], j = i + 1; while (j < ar.length && worst(row.concat(ar[j]), side) <= worst(row, side)) row.push(ar[j++]);
			var s = row.reduce(function (a, b) { return a + b; }, 0);
			if (w >= h) { var cw = s / h, cy = y; row.forEach(function (a, k) { out.push({ x: x, y: cy, w: cw, h: a / cw, i: i + k }); cy += a / cw; }); x += cw; w -= cw; } else { var rh = s / w, cx = x; row.forEach(function (a, k) { out.push({ x: cx, y: y, w: a / rh, h: rh, i: i + k }); cx += a / rh; }); y += rh; h -= rh; }
			i = j;
		} return out;
	}

	/* ---------- lists: [{id, n, s: [symbols]}], the first one is always the favourites ---------- */
	function syms(a) { var seen = {}; return (Array.isArray(a) ? a : []).map(function (s) { return String(s).trim().toUpperCase().replace(".", "-"); }).filter(function (s) { return SYM.test(s) && !seen[s] && (seen[s] = 1); }).slice(0, 600); }
	function nm(s) { return String(s == null ? "" : s).replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 40) || "My list"; }
	function cleanLists(L) { var ids = {}, o = (Array.isArray(L) ? L : []).filter(function (l) { return l && typeof l === "object"; }).slice(0, 50).map(function (l, i) { var id = l.id === "fav" ? "fav" : /^[a-z0-9]{1,12}$/.test(l.id) ? l.id : "l" + i; while (ids[id]) { if (id === "fav") return null; id = id.slice(0, 9) + i; } ids[id] = 1; return { id: id, n: id === "fav" ? "Favourites" : nm(l.n), s: syms(l.s) }; }).filter(Boolean), f = o.filter(function (l) { return l.id === "fav"; })[0] || { id: "fav", n: "Favourites", s: [] }; return [f].concat(o.filter(function (l) { return l.id !== "fav"; })); }
	/* bring lists in: the same name = the companies are added, else a new list */
	function mergeLists(A, B) { var o = cleanLists(A).map(function (l) { return { id: l.id, n: l.n, s: l.s.slice() }; }); cleanLists(B).forEach(function (l, i) { if (!l.s.length) return; var t = o.filter(function (x) { return l.id === "fav" ? x.id === "fav" : x.id !== "fav" && norm(x.n) === norm(l.n); })[0]; if (t) t.s = syms(t.s.concat(l.s)); else o.push({ id: "m" + Date.now().toString(36).slice(-6) + i, n: l.n, s: l.s }); }); return cleanLists(o); }
	/* a shared list lives after the # of the address, so it never reaches a server */
	function encList(l) { return "#list=" + encodeURIComponent(l.n).replace(/~/g, "%7E") + "~" + l.s.join("."); }
	function decList(h) { var m = String(h).match(/^#list=([^~]*)~([A-Za-z0-9.\-]*)$/); if (!m) return null; var n; try { n = decodeURIComponent(m[1]); } catch (e) { return null; } var s = syms(m[2].split(".")); return s.length ? { n: nm(n), s: s } : null; }
	/* typed or pasted symbols: "AAPL, msft BRK.B" */
	function typed(t) { return syms(String(t).split(/[\s,;|]+/)); }
	function csv(head, rows) { var q = function (v) { if (v == null) return ""; if (typeof v === "number") return String(v); v = String(v); if (/^[=+@\-\t]/.test(v)) v = "'" + v; return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }; return [head].concat(rows).map(function (r) { return r.map(q).join(","); }).join("\r\n"); }

	return { IDX: IDX, ok: ok, r: r, parseList: parseList, parseSpark: parseSpark, parseFund: parseFund, parseHoldings: parseHoldings, merge: merge, shift: shift, at: at, starts: starts, chg: chg, metrics: metrics, longs: longs, closeDates: closeDates, cut: cut, CHART: CHART, weeks: weeks, build: build, align: align, RANGES: RANGES, SYM: SYM, PER: PER, RET: RET, COLS: COLS, SETS: SETS, val: val, sortRows: sortRows, group: group, capAvg: capAvg, find: find, norm: norm, grow: grow, against: against, squarify: squarify, syms: syms, cleanLists: cleanLists, mergeLists: mergeLists, encList: encList, decList: decList, typed: typed, csv: csv };
}));
