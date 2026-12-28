/* MES Shared DNA Calculator -- pure helpers (no DOM). Browser global `SD`; tests: node tool_apps_src/shared-dna-calculator-tests.js
 * A relationship = {a, b, n}: a steps up from you to the closest shared ancestors, b steps down to the other person, n = 1 (one shared ancestor:
 * half relatives) or 2 (a couple); direct line = {a: k, b: 0} or {a: 0, b: k}, n = 1. Specials: {sp: "twin" | "dc1" | "dc2" | "tq" | "tw1" | "none"}.
 * Average share = n x (1/2)^(a+b). Ranges come from our own simulation (gen.js -> data.js): 20,000 family trees per relationship, chromosome by
 * chromosome with random crossovers, counting shared pieces of 7 cM or more like the testing companies do. */
(function (root) {
	"use strict";
	// share of the genetic map per chromosome 1-22 (sex-averaged, rounded), scaled to 3,525 cM = the mean of the female 4,460 and male 2,590 cM maps (Kong et al. 2002)
	var RAW = [286, 269, 223, 215, 204, 192, 187, 168, 166, 181, 158, 175, 126, 120, 142, 134, 129, 118, 108, 108, 63, 74], TOTAL = 3525, SUM = RAW.reduce(function (s, x) { return s + x; }, 0);
	var CHR = RAW.map(function (x) { return x * TOTAL / SUM; }), FEM = 4460 / 3525, MIN = 7;
	// crossovers of one chromosome in one meiosis, with interference (they keep their distance): places on the four-strand bundle, on average one per 50 cM,
	// with gaps of the "chi-square" kind (shape 4, close to the 4.3 usually fitted to people); each ends up in this egg or sperm cell with chance 1/2
	function cross(len, rate, R) { var x = [], step = 12.5 / rate, at = -200, i; for (;;) { for (i = 0; i < 4; i++) at -= Math.log(1 - R()) * step; if (at >= len) return x; if (at > 0 && R() < .5) x.push(at); } }
	var uid = 1;
	function founder() { var a = uid++, b = uid++; return CHR.map(function (l) { return [[[l, a]], [[l, b]]]; }); }   // person = per chromosome two strands of [end, id] pieces
	function cut(strand, from, to, out) { var s = 0, i, e; for (i = 0; i < strand.length; i++) { e = strand[i][0]; if (e > from && s < to) { var end = Math.min(e, to), l = out[out.length - 1]; if (l && l[1] === strand[i][1]) l[0] = end; else out.push([end, strand[i][1]]); } s = e; } }
	function gamete(p, R, rate) { return p.map(function (ch, c) { var len = CHR[c], x = cross(len, rate, R), i, side = R() < .5 ? 0 : 1, prev = 0, out = []; x.push(len); for (i = 0; i < x.length; i++) { cut(ch[side], prev, x[i], out); prev = x[i]; side = 1 - side; } return out; }); }
	function child(p, q, R) { var g = gamete(p, R, FEM), h = gamete(q, R, 2 - FEM); return g.map(function (s, i) { return [s, h[i]]; }); }
	function line(p, k, R) { for (var i = 0; i < k; i++) p = R() < .5 ? child(p, founder(), R) : child(founder(), p, R); return p; }   // k generations down from p; the parent in the line is a mother or a father at random
	function kid(p, q, R) { return R() < .5 ? child(p, q, R) : child(q, p, R); }
	// two people with this relationship, freshly "born"
	function pair(r, R) {
		var A = founder(), B = founder(), C, D, y, o, m;
		if (r.sp === "twin") return [A, A]; if (r.sp === "none") return [A, B];
		if (r.sp === "dc1" || r.sp === "dc2") { C = founder(); D = founder(); if (r.sp === "dc1") return [kid(child(A, B, R), child(C, D, R), R), kid(child(A, B, R), child(C, D, R), R)];
			y = kid(kid(child(A, B, R), founder(), R), kid(child(C, D, R), founder(), R), R); o = kid(kid(child(A, B, R), founder(), R), kid(child(C, D, R), founder(), R), R); return [y, o]; }
		if (r.sp === "tq") { m = founder(); return [child(m, child(A, B, R), R), child(m, child(A, B, R), R)]; }
		if (r.sp === "tw1") return [kid(A, founder(), R), kid(A, founder(), R)];
		if (!r.b) return [line(A, r.a, R), A]; if (!r.a) return [A, line(A, r.b, R)];
		y = r.n === 2 ? child(A, B, R) : kid(A, B, R); o = r.n === 2 ? child(A, B, R) : kid(A, founder(), R); return [line(y, r.a - 1, R), line(o, r.b - 1, R)];
	}
	// shared pieces per chromosome: [[from, to, 1 | 2 (both strands)]...], with every piece counted
	function compare(p, q) {
		return p.map(function (ch, c) {
			var L = [ch[0], ch[1], q[c][0], q[c][1]], i = [0, 0, 0, 0], at = 0, out = [], end, k, v, a, b, x, y, last;
			while (at < CHR[c] - 1e-9) { end = Infinity; for (k = 0; k < 4; k++) end = Math.min(end, L[k][i[k]][0]); a = L[0][i[0]][1]; b = L[1][i[1]][1]; x = L[2][i[2]][1]; y = L[3][i[3]][1]; v = Math.max((a === x) + (b === y), (a === y) + (b === x));
				last = out[out.length - 1]; if (v) { if (last && last[2] === v && Math.abs(last[1] - at) < 1e-9) last[1] = end; else out.push([at, end, v]); } for (k = 0; k < 4; k++) while (i[k] < L[k].length && L[k][i[k]][0] <= end + 1e-9) i[k]++; at = end; }
			return out;
		});
	}
	// {cm: total of pieces >= 7 cM (what a test reports), n: how many, pct: the true share in %, longest}
	function measure(segs) {
		var o = { cm: 0, n: 0, pct: 0, longest: 0 }, half = 0, full = 0;
		segs.forEach(function (ch) { var run = null; function close() { if (run && run[1] - run[0] >= MIN) { o.cm += run[1] - run[0]; o.n++; o.longest = Math.max(o.longest, run[1] - run[0]); } }
			ch.forEach(function (s) { if (s[2] === 2) full += s[1] - s[0]; else half += s[1] - s[0]; if (run && Math.abs(run[1] - s[0]) < 1e-9) run[1] = s[1]; else { close(); run = [s[0], s[1]]; } }); close(); });
		o.pct = (half / 2 + full) / TOTAL * 100; return o;
	}
	function simulate(r, R) { var p = pair(r, R || Math.random), s = compare(p[0], p[1]); return { segs: s, m: measure(s) }; }

	/* ---------- the arithmetic ---------- */
	var SP = { twin: { r: 1, name: "Identical twin", who: "Your identical twin", how: "Identical twins grow from one egg cell, so they start with the same DNA: 100%." },
		dc1: { r: .25, name: "Double first cousin", who: "Two siblings had children with two siblings", how: "You are first cousins on both sides. One side gives 12.5%, the other side 12.5% more: 12.5% + 12.5% = 25%, as much as half siblings share." },
		dc2: { r: .0625, name: "Double second cousin", who: "Second cousins through two different couples of great-grandparents", how: "You are second cousins twice over: 3.125% + 3.125% = 6.25%, as much as a first cousin once removed." },
		tq: { r: .375, name: "Three-quarter sibling", who: "Same mother, and your fathers are brothers (or the other way round)", how: "You are half siblings through one parent (25%) and first cousins through the other (12.5%): 25% + 12.5% = 37.5%." },
		tw1: { r: .25, name: "Cousin whose parent is your parent's identical twin", who: "A first cousin on paper, a half sibling by DNA", how: "Your parent and their twin have the same DNA, so for your genes it is as if you had one parent in common: 25%, twice the usual 12.5% of first cousins." },
		none: { r: 0, name: "Step or in-law relative", who: "Husband, wife, stepbrother, sister-in-law, adopted child", how: "Family by marriage or adoption, with no shared ancestor in the tree: 0%. (Everybody shares very distant ancestors, but a test does not show that.)" } };
	function share(r) { return r.sp ? SP[r.sp].r : (r.a && r.b ? r.n : 1) * Math.pow(.5, r.a + r.b); }
	function greats(k) { return k <= 0 ? "" : k === 1 ? "great-" : k === 2 ? "great-great-" : k + "× great-"; }
	var ORD = ["", "First", "Second", "Third", "Fourth", "Fifth", "Sixth", "Seventh"], TIMES = ["", "once", "twice", "three times", "four times", "five times", "six times"];
	function up(k) { return k === 1 ? "parent" : greats(k - 2) + "grandparent"; } function down(k) { return k === 1 ? "child" : greats(k - 2) + "grandchild"; }
	function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
	function name(r) {
		if (r.sp) return SP[r.sp].name; var a = r.a, b = r.b, h = r.n === 1; if (!a && !b) return "You"; if (!b) return cap(up(a)); if (!a) return cap(down(b)); if (a === 1 && b === 1) return h ? "Half sibling" : "Full sibling";
		if (b === 1) return cap((h ? "half " : "") + greats(a - 2) + "aunt or uncle"); if (a === 1) return cap((h ? "half " : "") + greats(b - 2) + "niece or nephew");
		var d = Math.min(a, b) - 1, m = Math.abs(a - b), s = ORD[d] + " cousin" + (m ? " " + TIMES[m] + " removed" : ""); return h ? "Half " + s.toLowerCase() : s;
	}
	function short(r) { if (r.sp) return SP[r.sp].name; var a = r.a, b = r.b, d = Math.min(a, b) - 1, m = Math.abs(a - b), h = r.n === 1 ? "½ " : ""; if (a > 1 && b > 1) return h + d + "C" + (m ? m + "R" : ""); return name(r); }
	// in family words: "your parent's first cousin", "your first cousin's grandchild"
	function words(r) {
		if (r.sp) return SP[r.sp].who; var a = r.a, b = r.b, h = r.n === 1 ? "half " : ""; if (!a || !b) return a || b ? "Your " + (b ? down(b) : up(a)) : "That's you"; if (a === 1 && b === 1) return h ? "Your brother or sister with one parent in common" : "Your brother or sister with the same two parents";
		if (b === 1) return "A " + (h || "") + "brother or sister of your " + up(a - 1); if (a === 1) return "A " + down(b - 1) + " of your " + h + "brother or sister"; var m = Math.min(a, b) - 1, c = h + ORD[m].toLowerCase() + " cousin";
		return a === b ? "You have the same " + (r.n === 1 ? up(a) : up(a) + "s") + (r.n === 1 ? ", one of the couple only" : "") : a > b ? "The " + c + " of your " + up(a - b) : "The " + down(b - a) + " of your " + c;
	}
	function pct(x) { var p = x * 100; return p === 0 ? "0%" : (p >= 1 ? String(Math.round(p * 1000) / 1000) : p >= .001 ? String(+p.toPrecision(3)) : p.toExponential(1)) + "%"; }
	function sup(n) { return String(n).replace(/\d/g, function (c) { return "⁰¹²³⁴⁵⁶⁷⁸⁹"[c]; }); }
	function how(r) {
		if (r.sp) return SP[r.sp].how; var a = r.a, b = r.b, s = a + b; if (!s) return ""; var f = "1/" + Math.pow(2, s).toLocaleString("en-US");
		if (!a || !b) return "Each step down a family line passes on half of the DNA. " + (s === 1 ? "Between you is one step: 1/2 = 50%. This one is exact, because a child gets a full half from each parent." : "Between you are " + s + " steps: (1/2)" + sup(s) + " = " + f + " = " + pct(share(r)) + " on average.");
		var one = "From you up to " + (r.n === 2 ? "the shared " + up(a) + "s" : "the one shared " + up(a)) + ": " + a + (a === 1 ? " step. " : " steps. ") + "Down to " + (b === a ? "the other person" : "the other person") + ": " + b + (b === 1 ? " step" : " steps") + ". Every step halves the DNA: (1/2)" + sup(s) + " = " + f + ". ";
		return one + (r.n === 2 ? "There are two shared ancestors, so take it twice: 2 × " + f + " = " + pct(share(r)) + "." : "There is only one shared ancestor, so it stays at " + pct(share(r)) + ".");
	}
	function key(r) { if (r.sp) return r.sp; if (!r.a || !r.b) return "d" + (r.a + r.b); return Math.min(r.a, r.b) + "-" + Math.max(r.a, r.b) + "-" + r.n; }

	/* ---------- ranges and the way back ---------- */
	// data.js: DATA[key] = [mean cM, 0.5%, 25%, 50%, 75%, 99.5% points, share of pairs with nothing found in 1/10,000, histogram of the rest over sqrt(cM) in steps of 1 (first bin, counts...)]
	function data() { return root.SD_DATA || (typeof require !== "undefined" ? require("./data.js") : {}); }
	function stats(r) { var d = data()[key(r)]; return d ? { mean: d[0], lo: d[1], q1: d[2], med: d[3], q3: d[4], hi: d[5], none: d[6] / 1e4, h0: d[7], h: d.slice(8) } : null; }
	// how likely this relationship gives `cm` (density over sqrt(cM), a little smoothed)
	function like(k, cm) {
		var d = data()[k], x = Math.sqrt(cm); if (!d) return 0; if (cm < MIN) return d[6] / 1e4; if (k === "d1" || k === "twin") { var z = (cm - 3500) / 90; return Math.exp(-z * z / 2) / (90 * 2.507) * 2 * x; }
		var h = d.slice(8), h0 = d[7], s = 0, w = 0, i, g, t = 0; for (i = 0; i < h.length; i++) t += h[i]; if (!t) return 0; for (i = 0; i < h.length; i++) { g = Math.exp(-Math.pow((h0 + i + .5 - x) / .9, 2) / 2); s += h[i] * g; w += g; } return s / t / (.9 * 2.507) * (1 - d[6] / 1e4);
	}
	// which relationships fit: groups with the same DNA pattern, equal chances before the test. gen: "" | "same" | "older" | "younger"
	var ALL = (function () { var o = [], a, b, k; for (k = 1; k <= 5; k++) { o.push({ a: k, b: 0, n: 1 }); if (k < 5) o.push({ a: 0, b: k, n: 1 }); } for (a = 1; a <= 6; a++) for (b = 1; b <= 6; b++) if (Math.abs(a - b) <= 4) { o.push({ a: a, b: b, n: 2 }); o.push({ a: a, b: b, n: 1 }); } ["twin", "tq", "dc1", "dc2"].forEach(function (s) { o.push({ sp: s }); }); return o; })();
	function guess(cm, gen) {
		var by = {}, tot = 0; ALL.forEach(function (r) { var g = r.sp ? 0 : r.a - r.b; if (gen === "same" && g || gen === "older" && g <= 0 || gen === "younger" && g >= 0) return; var k = key(r); (by[k] = by[k] || { k: k, rels: [], p: 0 }).rels.push(r); });
		if (by.d1) delete by.twin;   // the same cM total: a twin is told apart by the number of full matches, which the page says
		var list = Object.keys(by).map(function (k) { by[k].p = like(k, cm); tot += by[k].p; return by[k]; }); if (!tot) return []; list.forEach(function (x) { x.p /= tot; }); return list.filter(function (x) { return x.p >= .005; }).sort(function (x, y) { return y.p - x.p || (x.k < y.k ? -1 : 1); });
	}
	// average and range (lowest - highest reported) of the most asked relationships in the Shared cM Project 4.0 (Blaine Bettinger, March 2020), for comparison
	var SEEN = { "d1": [3485, 2376, 3720], "1-1-2": [2613, 1613, 3488], "1-1-1": [1759, 1160, 2436], "d2": [1754, 984, 2462], "1-2-2": [1741, 1201, 2282], "d3": [887, 485, 1486], "2-2-2": [866, 396, 1397], "2-3-2": [433, 102, 980], "2-2-1": [449, 156, 979], "3-3-2": [229, 41, 592], "3-4-2": [122, 14, 353], "4-4-2": [73, 0, 234] };
	function parse(s) {   // "a.b.n" or a special <-> relationship, for links
		if (SP[s]) return { sp: s }; var m = /^([0-7])\.([0-7])\.([12])$/.exec(s || ""); return m && +m[1] <= 6 && (+m[1] || +m[2]) ? { a: +m[1], b: +m[2], n: +m[1] && +m[2] ? +m[3] : 1 } : null; }
	function id(r) { return r.sp || r.a + "." + r.b + "." + r.n; }
	var api = { CHR: CHR, TOTAL: TOTAL, MIN: MIN, SP: SP, ALL: ALL, SEEN: SEEN, share: share, name: name, short: short, words: words, how: how, pct: pct, up: up, down: down, key: key, stats: stats, like: like, guess: guess, simulate: simulate, compare: compare, measure: measure, pair: pair, parse: parse, id: id };
	if (typeof module !== "undefined" && module.exports) module.exports = api; else root.SD = api;
})(typeof window !== "undefined" ? window : globalThis);
