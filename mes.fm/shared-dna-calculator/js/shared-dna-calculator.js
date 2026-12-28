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

/* written by gen.js (20,000 simulated families per relationship); layout: see stats() in lib.js */
(function (r) { var D = {"d1":[3525,3525,3525,3525,3525,3525,0,59,20000],"d2":[1756.9,1186,1608,1756,1904,2335,0,30,3,7,21,41,101,228,433,746,1254,1945,2471,3025,2957,2651,1909,1169,616,272,108,31,10,2],"d3":[872.3,443,749,867,990,1375,0,15,1,1,16,10,17,52,126,219,409,705,1150,1533,2115,2524,2642,2470,2088,1624,1077,635,340,143,73,18,11,1],"d4":[433,149,344,426,513,801,0,6,1,2,1,7,16,56,121,187,374,673,1049,1461,2026,2358,2542,2621,2245,1666,1141,701,402,220,81,33,13,2,1],"d5":[211.6,34,151,204,264,473,2,2,5,13,30,61,106,235,433,752,1127,1660,2236,2528,2663,2537,2046,1500,1033,543,277,132,58,16,4,1],"d6":[104.8,0,62,98,140,289,117,2,102,318,490,848,1318,1938,2317,2716,2692,2411,1901,1300,778,376,164,63,26,7,2],"d7":[51.4,0,22,45,73,186,912,2,488,1395,1888,2412,2802,2819,2388,1797,1047,635,305,135,49,13,2,1],"1-1-2":[2624.6,2227,2530,2628,2725,2966,0,44,1,12,61,270,960,2514,4730,5442,4040,1646,305,19],"1-1-1":[1743.1,1289,1623,1743,1862,2206,0,31,1,1,11,39,62,236,563,1134,2126,3045,3742,3570,2778,1577,717,305,78,12,3],"1-2-2":[1731.9,1307,1622,1732,1844,2162,0,33,5,15,60,184,562,1199,2159,3390,3938,3691,2710,1373,515,163,34,1,1],"1-2-1":[860.2,482,750,855,965,1289,0,17,1,5,14,24,63,151,363,696,1140,1723,2334,2767,2860,2686,2084,1500,857,458,182,54,26,11,1],"1-3-2":[855.2,485,747,851,958,1288,0,17,3,6,7,32,48,153,350,734,1160,1795,2344,2869,2981,2645,2020,1418,787,403,158,61,20,4,2],"1-3-1":[425.7,164,345,420,500,756,0,8,3,6,14,21,74,184,327,606,1008,1592,2193,2643,2728,2674,2256,1653,1031,534,287,105,35,16,10],"1-4-2":[420.2,167,342,414,493,739,0,9,1,9,30,69,184,342,641,1101,1634,2209,2744,2855,2690,2136,1571,959,493,216,71,35,6,3,1],"1-4-1":[209,40,150,203,259,457,2,2,2,5,17,53,75,177,414,705,1174,1830,2282,2636,2835,2578,2000,1461,858,512,234,99,31,15,2,0,1],"1-5-2":[205.5,42,149,199,255,443,1,2,3,8,18,37,90,181,423,772,1187,1827,2317,2807,2880,2526,2011,1415,788,426,175,72,28,6,1],"1-5-1":[102.3,0,62,96,135,282,87,2,93,285,478,868,1388,1963,2485,2866,2836,2446,1801,1154,649,298,141,55,17,2,1,1],"1-6-2":[100.2,0,61,94,133,269,79,2,101,272,502,850,1437,2106,2607,2912,2715,2483,1726,1116,594,266,100,41,9,5],"1-6-1":[50,0,22,44,71,175,806,2,527,1430,2001,2514,2972,2905,2360,1734,1047,531,234,86,40,7],"1-7-2":[48.9,0,22,43,69,171,757,2,544,1493,2127,2695,2952,2871,2388,1625,979,498,204,82,22,3,3],"1-7-1":[24.4,0,0,19,37,113,2614,2,994,2787,2902,2918,2206,1483,866,404,158,38,12,3,1],"2-2-2":[847.4,506,752,844,940,1221,0,18,1,3,17,33,116,231,583,1092,1918,2636,3197,3261,2836,1968,1202,587,225,70,17,6,1],"2-2-1":[424.1,158,343,417,499,760,0,6,1,1,2,3,19,42,78,191,346,608,1126,1571,2181,2658,2767,2559,2146,1627,1047,574,268,127,36,17,5],"2-3-2":[416.3,176,342,410,485,725,0,9,3,10,21,50,138,301,654,1097,1667,2364,2942,2962,2721,2083,1463,837,427,164,64,24,7,1],"2-3-1":[209,42,151,202,260,458,0,2,3,7,17,37,88,191,420,717,1129,1772,2275,2736,2771,2546,2132,1487,856,454,206,106,29,13,4,2,1],"2-4-2":[204.9,46,151,199,253,431,0,2,2,6,6,27,83,178,350,695,1183,1800,2429,2918,2955,2591,2079,1392,734,344,149,59,14,2,3],"2-4-1":[102,0,63,96,135,274,86,2,86,257,448,884,1375,1968,2562,2862,2834,2440,1830,1151,642,319,117,46,5,1,1],"2-5-2":[99.7,0,62,94,131,264,65,2,94,240,437,868,1422,2069,2700,3005,2879,2418,1793,1048,534,237,91,26,7,2],"2-5-1":[50,0,22,44,71,176,778,2,532,1484,2051,2518,2880,2927,2405,1694,1032,561,225,98,29,4,1,2],"2-6-2":[48.5,0,23,43,68,164,699,2,527,1482,2067,2747,3107,2962,2432,1670,920,451,163,57,13,3],"2-6-1":[24.4,0,0,19,37,114,2625,2,997,2752,2948,2863,2190,1500,870,407,156,50,16,1],"2-7-2":[23.5,0,0,18,36,107,2543,2,1147,2896,3052,2837,2285,1427,780,329,118,35,8],"2-7-1":[11.6,0,0,0,19,78,5079,2,1148,2883,2332,1713,1044,452,190,61,17,3],"3-3-2":[203.6,48,150,198,251,423,0,2,1,3,14,21,67,163,371,725,1208,1865,2509,2900,2906,2631,2003,1326,741,332,156,44,10,2,1],"3-3-1":[101.9,0,63,96,134,275,98,2,92,267,449,816,1387,1984,2632,2862,2830,2401,1804,1116,674,306,129,42,8,4,0,1],"3-4-2":[99.8,0,62,94,131,261,66,2,77,206,458,830,1451,2138,2693,3024,2858,2385,1754,1065,576,230,102,16,4,1],"3-4-1":[50,0,23,44,71,175,775,2,532,1509,1964,2574,3001,2846,2319,1741,1030,593,217,88,25,10,2],"3-5-2":[48.3,0,23,43,68,163,740,2,523,1453,2118,2761,3065,2947,2392,1619,917,457,192,52,21,2,1],"3-5-1":[24.5,0,0,19,37,115,2625,2,1086,2713,2932,2735,2233,1525,886,414,156,55,11,3,1],"3-6-2":[23.5,0,0,18,36,110,2547,2,1160,2882,3032,2924,2236,1432,739,338,118,37,6,2],"3-6-1":[11.8,0,0,7,19,77,4996,2,1164,2837,2477,1733,1042,480,204,56,13,1,1],"3-7-2":[11.7,0,0,7,19,76,4876,2,1275,3012,2507,1740,1033,458,167,49,7,1],"3-7-1":[5.7,0,0,0,9,56,7010,2,951,2160,1509,843,339,130,30,14,3],"4-4-2":[48.7,0,23,43,68,167,688,2,552,1493,2167,2697,3060,2922,2382,1609,995,475,180,72,15,4],"4-4-1":[24.4,0,0,19,37,115,2598,2,1035,2739,2944,2793,2342,1517,816,388,153,55,18,3,1],"4-5-2":[24,0,0,19,36,112,2505,2,1174,2824,3019,2869,2336,1490,746,336,135,47,13,1],"4-5-1":[11.8,0,0,7,19,77,4993,2,1162,2922,2398,1752,1027,516,166,55,11,3,2],"4-6-2":[11.4,0,0,7,19,73,4938,2,1262,3051,2444,1781,970,413,148,46,7,3],"4-6-1":[5.7,0,0,0,9,55,6975,2,974,2151,1550,832,370,140,29,3,0,1],"4-7-2":[5.5,0,0,0,9,52,6974,2,1039,2255,1520,763,353,90,25,7,1],"4-7-1":[2.7,0,0,0,0,40,8391,2,615,1320,777,350,125,24,7],"5-5-2":[11.3,0,0,7,18,73,4944,2,1269,3104,2482,1719,930,410,139,48,7,2,1],"5-5-1":[6,0,0,0,10,56,6915,2,924,2208,1585,879,389,131,44,10,1],"5-6-2":[5.6,0,0,0,9,52,6956,2,1079,2232,1501,791,349,102,28,4,1,1],"5-6-1":[2.8,0,0,0,0,41,8343,2,615,1372,811,340,141,30,6],"5-7-2":[2.7,0,0,0,0,37,8296,2,704,1431,824,336,83,24,7],"5-7-1":[1.4,0,0,0,0,31,9104,2,376,814,387,166,41,8,1],"6-6-2":[2.7,0,0,0,0,38,8304,2,681,1481,795,305,110,19,2],"6-6-1":[1.3,0,0,0,0,30,9148,2,342,760,404,153,36,7,1,1],"6-7-2":[1.3,0,0,0,0,29,9130,2,375,823,383,130,26,4],"6-7-1":[0.6,0,0,0,0,25,9570,2,193,409,170,78,10,1],"twin":[3525,3525,3525,3525,3525,3525,0,59,20000],"dc1":[1495.7,1097,1391,1494,1602,1900,0,29,1,7,14,60,200,547,1201,2072,3429,3846,3557,2634,1554,633,188,50,6,1],"dc2":[395.3,165,325,390,460,680,0,8,1,3,9,25,80,188,384,788,1382,2065,2799,3113,2961,2445,1785,1083,530,249,75,29,6],"tq":[2173.3,1789,2073,2175,2276,2549,0,38,1,1,17,44,254,853,2073,3815,4747,4332,2595,995,240,32,1],"tw1":[1743.8,1286,1627,1743,1859,2202,0,31,1,1,5,26,87,221,494,1144,2101,3033,3827,3673,2718,1636,702,243,72,11,5]};
if (typeof module !== "undefined" && module.exports) module.exports = D; else r.SD_DATA = D; })(typeof window !== "undefined" ? window : globalThis);

/* MES Shared DNA Calculator -- mes.fm/shared-dna-calculator (UI; genetics in lib.js, global SD). Notes: claude-notes/shared-dna-calculator.md
 * Links: ?r=2.2.2 (steps up . steps down . shared ancestors) or ?r=dc1 (a special case), ?cm=870 = the way back. Nothing is saved except the last choice. */
(function () {
	"use strict";
	var $ = function (id) { return document.getElementById(id); }, root = $("sd"); if (!root || !window.SD) return;
	var KEY = "mes-shared-dna:v1", S = { v: "tree", r: { a: 2, b: 2, n: 2 }, n: 2, cm: 870, u: "cm", g: "" }, NS = "http://www.w3.org/2000/svg", last = null;
	function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function toast(m) { var t = $("sd-toast"); t.textContent = m; t.classList.add("tu-toast--show"); clearTimeout(toast.t); toast.t = setTimeout(function () { t.classList.remove("tu-toast--show"); }, 2000); }
	function fmt(x) { return Math.round(x).toLocaleString("en-US"); }
	(function () { try { var o = JSON.parse(localStorage.getItem(KEY) || "{}"), r = SD.parse(o.r); if (r) S.r = r; if (o.cm > 0) S.cm = Math.min(7050, +o.cm); if (o.u === "pct") S.u = "pct"; } catch (e) {} var q = new URLSearchParams(location.search), r2 = SD.parse(q.get("r")); if (r2) { S.r = r2; } if (+q.get("cm") > 0) { S.cm = Math.min(7050, +q.get("cm")); S.v = "back"; } if (S.r.n && S.r.a && S.r.b) S.n = S.r.n; })();
	function save() { try { localStorage.setItem(KEY, JSON.stringify({ r: SD.id(S.r), cm: S.cm, u: S.u })); } catch (e) {} }

	/* ---------- the list ---------- */
	var OPT = []; (function () { var a, b, k; for (k = 1; k <= 4; k++) OPT.push(["Direct line", { a: k, b: 0, n: 1 }]); for (k = 1; k <= 4; k++) OPT.push(["Direct line", { a: 0, b: k, n: 1 }]);
		[2, 1].forEach(function (n) { [[1, 1], [2, 1], [3, 1], [4, 1], [1, 2], [1, 3], [1, 4]].forEach(function (p) { OPT.push([n === 2 ? "Brothers, sisters, aunts, uncles, nieces, nephews" : "Half relatives", { a: p[0], b: p[1], n: n }]); }); for (a = 2; a <= 5; a++) for (b = 2; b <= 5; b++) OPT.push([n === 2 ? "Cousins" : "Half cousins", { a: a, b: b, n: n }]); });
		Object.keys(SD.SP).forEach(function (s) { OPT.push(["Special cases", { sp: s }]); }); })();
	(function () { var g = {}, order = []; OPT.forEach(function (o) { if (!g[o[0]]) { g[o[0]] = []; order.push(o[0]); } g[o[0]].push(o[1]); });
		$("sd-sel").innerHTML = order.map(function (k) { return '<optgroup label="' + k + '">' + g[k].map(function (r) { return '<option value="' + SD.id(r) + '" data-search="' + esc(SD.words(r) + " " + SD.short(r)) + '">' + esc(SD.name(r) + (!r.sp && r.a > 1 && r.b > 1 && r.a !== r.b ? " (" + SD.words(r).replace(/^The /, "the ") + ")" : "")) + "</option>"; }).join("") + "</optgroup>"; }).join("") + '<option value="own" hidden>Your own steps</option>'; })();
	if (window.MESSelect) MESSelect.enhance($("sd-sel"), { placeholder: "e.g. cousin's child, 1C1R, great-aunt…", noun: "relationships" });
	$("sd-sel").onchange = function () { var r = SD.parse(this.value); if (r) pick(r); };
	$("sd-sp").innerHTML = Object.keys(SD.SP).map(function (s) { return '<button type="button" class="tu-chip" data-s="' + s + '">' + esc(SD.SP[s].name) + "</button>"; }).join("");
	$("sd-sp").onclick = function (e) { var b = e.target.closest("[data-s]"); if (b) pick({ sp: b.dataset.s }); };
	$("sd-half").onclick = function (e) { var b = e.target.closest("[data-n]"); if (!b) return; S.n = +b.dataset.n; if (S.r.a && S.r.b) pick({ a: S.r.a, b: S.r.b, n: S.n }); else render(); };
	$("sd-a").oninput = $("sd-b").oninput = function () { var a = +$("sd-a").value, b = +$("sd-b").value; if (!a && !b) { if (this.id === "sd-a") b = 1; else a = 1; } pick({ a: a, b: b, n: a && b ? S.n : 1 }); };
	function pick(r) { S.r = r; if (r.a && r.b) S.n = r.n; last = null; save(); render(); }

	/* ---------- the tree: column = where the shared ancestor is (0 = direct line), row = generation ---------- */
	var BW = 152, BH = 78, CX = [84, 270, 456, 642, 868], RY = function (g) { return 48 + (g + 4) * 104; }, NODES = [];   // the last column is a bit apart: its boxes hold the longest names
	(function () { var a, b; for (b = -4; b <= 2; b++) NODES.push({ a: b < 0 ? -b : 0, b: b > 0 ? b : 0, c: 0, g: b }); for (a = 1; a <= 4; a++) for (b = 1; b <= a + 2; b++) NODES.push({ a: a, b: b, c: a, g: b - a }); })();
	function at(a, b) { return !a || !b ? { x: CX[0], y: RY(b - a) } : { x: CX[a], y: RY(b - a) }; }
	function wrap(s) { s = s.replace("great-great-", "great-great- ").replace("-great-grand", "-great- grand"); var w = s.split(" "), l = [""]; w.forEach(function (x) { var c = l[l.length - 1]; if (c && (c + " " + x).length > 19) l.push(x); else l[l.length - 1] = c ? c + " " + x : x; }); return l.map(function (x) { return x.replace(/- (?=\w)/g, "-"); }); }
	function el(t, at2, p) { var e = document.createElementNS(NS, t); for (var k in at2) e.setAttribute(k, at2[k]); if (p) p.appendChild(e); return e; }
	function drawTree() {
		var s = $("sd-svg"), r = S.r, on = {}, lines = {}, i, h; while (s.firstChild) s.removeChild(s.firstChild);
		if (!r.sp) { h = !r.a || !r.b; on["0,0"] = 1; for (i = 1; i <= r.a; i++) { on[i + ",0"] = 1; lines["u" + i] = 1; } for (i = 1; i <= r.b; i++) { on[(h ? 0 : r.a) + "," + i] = 1; lines[(h ? 0 : r.a) + "d" + i] = 1; } }
		function path(d, k) { el("path", { d: d, class: "l" + (lines[k] ? " on" : "") }, s); }
		for (i = 1; i <= 4; i++) path("M" + CX[0] + " " + RY(-i) + "V" + RY(1 - i), "u" + i); for (i = 1; i <= 2; i++) path("M" + CX[0] + " " + RY(i - 1) + "V" + RY(i), "0d" + i);
		NODES.forEach(function (n) { if (!n.c) return; var p = at(n.a, n.b), q; if (n.b === 1) { q = at(n.a, 0); path("M" + q.x + " " + (q.y + BH / 2 + 13) + "H" + p.x + "V" + p.y, n.a + "d1"); if (lines[n.a + "d1"]) path("M" + q.x + " " + q.y + "V" + (q.y + BH / 2 + 13), n.a + "d1"); } else path("M" + p.x + " " + RY(n.g - 1) + "V" + p.y, n.a + "d" + n.b); });
		NODES.slice().forEach(function (n) {
			var me = !n.a && !n.b, rel = { a: n.a, b: n.b, n: n.a && n.b ? S.n : 1 }, p = at(n.a, n.b), sel = !r.sp && r.a === n.a && r.b === n.b, via = on[n.a + "," + n.b] && !sel && !me, nm = SD.name(rel), g = el("g", { class: "n" + (me ? " me" : sel ? " on" : via ? " via" : ""), tabindex: me ? -1 : 0, role: "button", "aria-label": nm + (me ? "" : ", " + SD.pct(SD.share(rel))) }, s), x0 = p.x - BW / 2, y0 = p.y - BH / 2, L = wrap(nm);
			el("rect", { class: "b", x: x0, y: y0, width: BW, height: BH, rx: 10 }, g); L = L.slice(0, 3);
			L.forEach(function (t, i) { var e = el("text", { x: p.x, y: me ? p.y + 6 : y0 + 17 + i * 14 + (L.length === 1 ? 8 : 0) }, g); e.textContent = t; if (me) e.setAttribute("class", "p"); });
			if (!me) { var sh = SD.share(rel), e = el("text", { class: "p", x: p.x, y: y0 + BH - 14 }, g); e.textContent = SD.pct(sh); el("rect", { class: "bar", x: x0 + 12, y: y0 + BH - 9, width: BW - 24, height: 4, rx: 2 }, g); el("rect", { class: "bar2", x: x0 + 12, y: y0 + BH - 9, width: Math.max(2, (BW - 24) * sh), height: 4, rx: 2 }, g); el("title", {}, g).textContent = SD.words(rel);
				var go = function () { pick(rel); }; g.addEventListener("click", go); g.addEventListener("keydown", function (ev) { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); go(); var f = s.querySelector(".n.on"); if (f) f.focus(); } }); }
		});
	}
	// on a phone the tree is wider than the screen: bring the chosen person into it
	function centre() { var b = $("sd-scroll"), g = $("sd-svg").querySelector(".n.on"); if (!g || b.scrollWidth <= b.clientWidth + 2) return; var r = g.getBoundingClientRect(), q = b.getBoundingClientRect(); if (r.left < q.left || r.right > q.right) b.scrollLeft += r.left + r.width / 2 - q.left - q.width / 2; }
	function answer() {
		var r = S.r, st = SD.stats(r), sh = SD.share(r), seen = SD.SEEN[SD.key(r)], h = "<h3>" + esc(SD.name(r)) + '</h3><p class="sd-w">' + esc(SD.words(r)) + '</p><p class="sd-big">' + (r.a === 1 && !r.b || r.b === 1 && !r.a || r.sp === "twin" || r.sp === "none" ? "" : "≈ ") + SD.pct(sh) + '</p><p class="sd-w">of your DNA, on average</p><dl>';
		if (r.sp === "none") h += "<dt>On a test</dt><dd>no match</dd>"; else if (st) { h += "<dt>On a test</dt><dd>" + (st.mean < 10 ? "about " + Math.max(1, Math.round(st.mean)) : "≈ " + fmt(st.mean)) + " cM</dd>"; if (st.hi > st.lo) h += "<dt>99 of 100 pairs</dt><dd>" + fmt(st.lo) + " to " + fmt(st.hi) + " cM</dd>"; if (st.none >= .001) h += "<dt>No match found</dt><dd>" + (st.none > .995 ? "nearly always" : (st.none * 100).toFixed(st.none < .1 ? 1 : 0) + "% of pairs") + "</dd>"; }
		if (seen) h += "<dt>Reported by users</dt><dd>" + fmt(seen[0]) + " cM (" + fmt(seen[1]) + " to " + fmt(seen[2]) + ')<br><a href="https://thegeneticgenealogist.com/2020/03/27/version-4-0-march-2020-update-to-the-shared-cm-project/" rel="noopener" target="_blank">Shared cM Project 4.0</a></dd>';
		$("sd-out").innerHTML = h + "</dl><p><b>How it is worked out.</b> " + esc(SD.how(r)) + "</p>";
	}

	/* ---------- one simulated pair ---------- */
	function deal() {
		if (!last) last = SD.simulate(S.r); var m = last.m, h = "", max = SD.CHR[0], w = 268, x, y; SD.CHR.forEach(function (len, i) { x = i < 11 ? 26 : 326; y = 6 + (i % 11) * 29; h += '<text x="' + (x - 6) + '" y="' + (y + 13) + '" text-anchor="end">' + (i + 1) + '</text><rect class="c" x="' + x + '" y="' + y + '" width="' + (len / max * w).toFixed(1) + '" height="17" rx="8"/>'; last.segs[i].forEach(function (s) { h += '<rect class="s' + s[2] + '" x="' + (x + s[0] / max * w).toFixed(1) + '" y="' + y + '" width="' + Math.max(1.5, (s[1] - s[0]) / max * w).toFixed(1) + '" height="17" rx="3"><title>' + Math.round(s[1] - s[0]) + " cM</title></rect>"; }); });
		$("sd-chr").innerHTML = h; $("sd-dt").textContent = "One made-up pair (" + SD.name(S.r).toLowerCase() + "). Coloured = the same DNA by descent. Press the button to see how much luck changes it.";
		$("sd-dn").innerHTML = "<b>This pair: " + (m.cm ? fmt(m.cm) + " cM in " + m.n + (m.n === 1 ? " piece" : " pieces") : "nothing a test would find") + "</b>, " + (m.pct ? SD.pct(+(m.pct / 100).toPrecision(3)) : "0%") + " of the DNA." + (last.segs.some(function (c) { return c.some(function (s) { return s[2] === 2; }); }) ? " Orange: the same on both strands." : "");
		hist(m.cm);
	}
	function hist(cm) {
		var st = SD.stats(S.r), s = $("sd-hist"), h = "", W = 400, B = 150, i, lo, hi, x, top = 0, D; if (!st || st.hi === st.lo || !st.h.length) { s.innerHTML = ""; s.style.display = "none"; return; } s.style.display = "";
		// counts per sqrt bin -> density per cM so that the picture has a plain cM axis
		D = st.h.map(function (c, i) { var a = st.h0 + i; return { a: a * a, b: (a + 1) * (a + 1), d: c / (2 * a + 1) }; }); lo = Math.max(0, st.lo - (st.hi - st.lo) * .1); hi = st.hi + (st.hi - st.lo) * .15; D.forEach(function (d) { if (d.b > lo && d.a < hi) top = Math.max(top, d.d); }); x = function (v) { return 10 + Math.max(0, Math.min(1, (v - lo) / (hi - lo))) * W; };
		D.forEach(function (d) { var a = x(d.a), b = x(d.b); if (b > a) h += '<rect x="' + a.toFixed(1) + '" y="' + (B - d.d / top * 115).toFixed(1) + '" width="' + Math.max(.8, b - a - .6).toFixed(1) + '" height="' + (d.d / top * 115).toFixed(1) + '"/>'; });
		h += '<path class="ax" d="M10 ' + B + 'H410"/>'; for (i = 0; i <= 4; i++) { var v = lo + (hi - lo) * i / 4; h += '<text x="' + (10 + W * i / 4) + '" y="166" text-anchor="' + (i === 0 ? "start" : i === 4 ? "end" : "middle") + '">' + fmt(v) + (i === 4 ? " cM" : "") + "</text>"; }
		h += '<path class="m" d="M' + x(cm).toFixed(1) + " 26V" + B + '"/><text class="m2" x="' + Math.max(36, Math.min(384, x(cm))).toFixed(1) + '" y="18" text-anchor="middle">this pair</text><text x="210" y="186" text-anchor="middle">how often each amount happens (20,000 simulated families)</text>'; s.innerHTML = h;
	}
	$("sd-again").onclick = function () { last = null; deal(); };

	/* ---------- the way back ---------- */
	var MAXCM = 3600; function toR(cm) { return Math.sqrt(Math.min(cm, MAXCM) / MAXCM) * 1000; } function frR(v) { return v * v / 1e6 * MAXCM; }
	function back(from) {
		var cm = S.cm, list = SD.guess(cm, S.g), h = ""; if (from !== "n") $("sd-cm").value = S.u === "pct" ? +(cm / SD.TOTAL * 50).toPrecision(4) : Math.round(cm); if (from !== "r") $("sd-cmr").value = toR(cm); $("sd-u").textContent = S.u === "pct" ? "%" : "cM"; seg("sd-unit", "u", S.u); seg("sd-gen", "g", S.g);
		if (cm < SD.MIN) h = "<p>Below 7 cM a match is often chance. It says nothing sure about a relationship.</p>"; else if (cm > 3850) h = "<p>More than a parent and child share on the usual count (about 3,400 to 3,720 cM). Some sites count places that match on both strands twice. Then full siblings can show more, and identical twins about 7,000 cM.</p>";
		else if (!list.length) h = "<p>No relationship of this age fits well. Try \"Any age\".</p>";
		else h = "<p><b>" + (S.u === "pct" ? +(cm / SD.TOTAL * 50).toPrecision(4) + "% (" + fmt(cm) + " cM)" : fmt(cm) + " cM") + "</b> fits these relationships. The percentage is how well each one fits against the others, if all were equally likely before the test.</p>" + list.map(function (x) { var st = SD.stats(x.rels[0]), rs = x.rels.slice(0, 6); return '<div class="sd-row"><b>' + (x.p > .995 ? ">99" : x.p < .01 ? "<1" : Math.round(x.p * 100)) + '%</b><div class="sd-names">' + rs.map(function (r) { return '<button type="button" data-r="' + SD.id(r) + '" title="' + esc(SD.words(r)) + '">' + esc(SD.name(r)) + "</button>"; }).join(", ") + (st && st.hi > st.lo ? "<small>usually " + fmt(st.lo) + " to " + fmt(st.hi) + " cM, average " + fmt(st.mean) + "</small>" : "") + '</div><div class="sd-rb"><i style="width:' + Math.max(1, x.p * 100).toFixed(1) + '%"></i></div></div>'; }).join("") + (cm > 3300 ? "<p class=\"tu-note\">Identical twins show the same number on many sites, or twice as much. The test's site then says \"identical twin\" or \"self\".</p>" : "") + '<p class="tu-note">Relationships in one line share the same amount of DNA, so the total cannot tell them apart. Families in which relatives had children together share more than the tables say.</p>';
		$("sd-list").innerHTML = h;
	}
	$("sd-cm").oninput = function () { var v = parseFloat(this.value.replace(/,(?=\d{3}\b)/g, "").replace(",", ".")); if (!(v >= 0)) return; S.cm = Math.min(7050, S.u === "pct" ? Math.min(100, v) / 50 * SD.TOTAL : v); save(); back("n"); };
	$("sd-cmr").oninput = function () { S.cm = Math.round(frR(+this.value)); save(); back("r"); };
	$("sd-unit").onclick = function (e) { var b = e.target.closest("[data-u]"); if (b) { S.u = b.dataset.u; save(); back(); } }; $("sd-gen").onclick = function (e) { var b = e.target.closest("[data-g]"); if (b) { S.g = b.dataset.g; back(); } };
	$("sd-ticks").innerHTML = [20, 100, 300, 870, 1750, 2600, 3500].map(function (v) { return '<span style="left:' + Math.max(2, Math.min(96, toR(v) / 10)) + '%">' + v.toLocaleString("en-US") + "</span>"; }).join("");
	$("sd-list").onclick = function (e) { var b = e.target.closest("[data-r]"); if (!b) return; S.v = "tree"; pick(SD.parse(b.dataset.r)); $("sd-tabs").scrollIntoView({ block: "start", behavior: "smooth" }); };

	/* ---------- all together ---------- */
	function seg(id, k, v) { [].forEach.call($(id).children, function (b) { b.setAttribute("aria-pressed", String(b.dataset[k] === String(v))); }); }
	$("sd-tabs").onclick = function (e) { var b = e.target.closest("[data-v]"); if (b) { S.v = b.dataset.v; render(); } };
	function render() {
		var r = S.r, t = S.v === "tree"; seg("sd-tabs", "v", S.v); $("sd-tree").hidden = $("sd-deal").hidden = !t; $("sd-back").hidden = t; if (!t) { back(); return; }
		seg("sd-half", "n", S.n); var v = SD.id(r), o = [].some.call($("sd-sel").options, function (x) { return x.value === v; }); $("sd-sel").value = o ? v : "own"; [].forEach.call($("sd-sp").children, function (b) { b.setAttribute("aria-pressed", String(b.dataset.s === r.sp)); });
		if (!r.sp) { $("sd-a").value = r.a; $("sd-b").value = r.b; } $("sd-av").textContent = r.sp ? "" : r.a + (r.a ? " (" + SD.up(r.a) + (r.n === 2 ? "s" : "") + ")" : ""); $("sd-bv").textContent = r.sp ? "" : r.b; drawTree(); centre(); answer(); deal();
	}
	function url() { return "https://mes.fm/shared-dna-calculator?" + (S.v === "tree" ? "r=" + SD.id(S.r) : "cm=" + Math.round(S.cm)); }
	function copy(t, m) { function fb() { var a = document.createElement("textarea"); a.value = t; a.style.cssText = "position:fixed;left:-9999px"; document.body.appendChild(a); a.select(); try { document.execCommand("copy"); toast(m); } catch (e) { toast("Copy did not work"); } a.remove(); } if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(t).then(function () { toast(m); }, fb); else fb(); }
	$("sd-link").onclick = function () { copy(url(), "Link copied"); };
	$("sd-copy").onclick = function () { var st = SD.stats(S.r); copy(S.v === "tree" ? SD.name(S.r) + ": " + SD.pct(SD.share(S.r)) + " shared DNA on average" + (st && st.hi > st.lo ? ", about " + fmt(st.mean) + " cM (99 of 100 pairs: " + fmt(st.lo) + " to " + fmt(st.hi) + " cM)" : "") + ". " + SD.how(S.r) + " " + url() : fmt(S.cm) + " cM fits: " + SD.guess(S.cm, S.g).slice(0, 3).map(function (x) { return SD.name(x.rels[0]) + " " + Math.round(x.p * 100) + "%"; }).join(", ") + ". " + url(), "Copied"); };
	if (window.MESPanel) { MESPanel.add($("sd-tree"), { bar: $("sd-th"), title: "Family tree" }); MESPanel.add($("sd-back"), { bar: $("sd-bh"), title: "From cM to the relationship" }); }
	render(); window.__sd = { S: S, pick: pick, render: render };
})();
