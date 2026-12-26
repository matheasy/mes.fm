/* MESRand: pure logic for the MES Random Number Generator / Dice Roller (tool_apps_src/random).
   Runs in the browser and in node (tests: node tool_apps_src/random-tests.js).
   Every random draw goes through an rng object {u32(): 0..2^32-1}; the default one uses crypto.getRandomValues,
   seeded(str) gives a reproducible one (sfc32), tests can inject their own. Integers are drawn by rejection sampling, so there is no modulo bias. */
(function (root) {
	"use strict";
	var TWO32 = 4294967296;

	/* ---------- random sources ---------- */
	function cryptoRng() {
		var c = (typeof crypto !== "undefined" && crypto.getRandomValues) ? crypto : (typeof require === "function" ? require("crypto").webcrypto : null);
		var buf = new Uint32Array(256), pos = 256;
		return { kind: "crypto", u32: function () { if (pos >= 256) { c.getRandomValues(buf); pos = 0; } return buf[pos++]; } };
	}
	function hashSeed(str) { /* xmur3 */
		var h = 1779033703 ^ str.length;
		for (var i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
		return function () { h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return (h ^= h >>> 16) >>> 0; };
	}
	function seeded(str) { /* sfc32 */
		var s = hashSeed(String(str)), a = s(), b = s(), c = s(), d = s();
		var r = { kind: "seeded", seed: String(str), u32: function () {
			var t = (a + b | 0) + d | 0; d = d + 1 | 0; a = b ^ (b >>> 9); b = c + (c << 3) | 0; c = (c << 21) | (c >>> 11); c = c + t | 0; return t >>> 0; } };
		for (var i = 0; i < 12; i++) r.u32();
		return r;
	}
	/* unbiased integer in [0, n) for 1 <= n <= 2^53 */
	function below(rng, n) {
		if (!(n >= 1) || n > 9007199254740992 || Math.floor(n) !== n) throw new Error("bad range");
		if (n === 1) return 0;
		if (n <= TWO32) {
			var lim = TWO32 - (TWO32 % n), x;
			do { x = rng.u32(); } while (x >= lim);
			return x % n;
		}
		var SPACE = 9007199254740992, lim2 = SPACE - (SPACE % n), y;
		do { y = (rng.u32() & 0x1fffff) * TWO32 + rng.u32(); } while (y >= lim2);
		return y % n;
	}
	function intIn(rng, lo, hi) { return lo + below(rng, hi - lo + 1); }
	function unit(rng) { return ((rng.u32() >>> 5) * 67108864 + (rng.u32() >>> 6)) / 9007199254740992; } /* [0,1), 53 bits */
	function shuffle(rng, arr) { var a = arr.slice(); for (var i = a.length - 1; i > 0; i--) { var j = below(rng, i + 1), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }

	/* ---------- numbers ---------- */
	function parseNum(s) { if (s == null) return NaN; s = String(s).trim().replace(/\s+/g, "").replace(/,(?=\d{3}\b)/g, "").replace(",", "."); if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s)) return NaN; return parseFloat(s); }
	function parseList(text) { /* "3, 7 10-12" -> numbers, ranges expanded (max 100,000) */
		var out = [], bad = [];
		String(text || "").split(/[\s,;]+/).forEach(function (t) {
			if (!t) return;
			var m = /^(-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)$/.exec(t);
			if (m) { var a = +m[1], b = +m[2]; if (a > b) { var x = a; a = b; b = x; } if (b - a <= 100000 && a === Math.floor(a) && b === Math.floor(b)) { for (var i = a; i <= b; i++) out.push(i); return; } }
			var v = parseNum(t); if (isNaN(v)) bad.push(t); else out.push(v);
		});
		return { values: out, bad: bad };
	}
	/* opts: {min, max, count, places, unique, sort: ""|"asc"|"desc", exclude: [numbers]} -> {values, error} */
	function numbers(rng, o) {
		var places = Math.max(0, Math.min(10, o.places | 0)), k = Math.pow(10, places);
		var lo = Math.round(o.min * k), hi = Math.round(o.max * k), count = o.count == null ? 1 : o.count;
		if (!isFinite(lo) || !isFinite(hi)) return { error: "Type a lowest and a highest number." };
		if (lo > hi) { var t = lo; lo = hi; hi = t; }
		if (hi - lo + 1 > 9007199254740992 || Math.abs(lo) > 9007199254740991 || Math.abs(hi) > 9007199254740991) return { error: "That range is too large (keep it under about 9 quadrillion steps)." };
		if (!(count >= 1) || count !== Math.floor(count)) return { error: "How many must be a whole number, 1 or more." };
		if (count > 10000) return { error: "At most 10,000 numbers at a time." };
		var ex = new Set();
		(o.exclude || []).forEach(function (v) { var s = Math.round(v * k); if (s >= lo && s <= hi) ex.add(s); });
		var size = hi - lo + 1, avail = size - ex.size;
		if (avail <= 0) return { error: "Every number in that range is excluded." };
		if (o.unique && count > avail) return { error: "You asked for " + count + " different numbers but only " + avail + " are possible in that range" + (ex.size ? " (after the exclusions)" : "") + "." };
		var vals = [];
		if (size <= 200000 && (ex.size * 4 > size || (o.unique && count * 2 > avail))) {
			var pool = []; for (var i = lo; i <= hi; i++) if (!ex.has(i)) pool.push(i);
			if (o.unique) { for (var j = 0; j < count; j++) { var r = j + below(rng, pool.length - j), tmp = pool[j]; pool[j] = pool[r]; pool[r] = tmp; vals.push(pool[j]); } }
			else for (var q = 0; q < count; q++) vals.push(pool[below(rng, pool.length)]);
		} else {
			var seen = new Set(), guard = 0;
			while (vals.length < count) {
				if (++guard > count * 1000 + 100000) return { error: "Could not find enough numbers; try a wider range." };
				var v = lo + below(rng, size);
				if (ex.has(v)) continue;
				if (o.unique) { if (seen.has(v)) continue; seen.add(v); }
				vals.push(v);
			}
		}
		if (o.sort === "asc") vals.sort(function (a, b) { return a - b; });
		else if (o.sort === "desc") vals.sort(function (a, b) { return b - a; });
		return { values: vals.map(function (v) { return places ? v / k : v; }), places: places, possible: avail };
	}
	function fmtNum(v, places) { return places ? v.toFixed(places) : String(v); }
	var LOTTERY = [
		{ id: "649", name: "6/49", note: "6 numbers from 1 to 49 (Lotto 6/49, UK Lotto style 6/59 is close)", parts: [{ label: "Numbers", n: 6, max: 49 }] },
		{ id: "pb", name: "Powerball style", note: "5 from 1-69 plus 1 from 1-26", parts: [{ label: "Numbers", n: 5, max: 69 }, { label: "Power ball", n: 1, max: 26 }] },
		{ id: "mm", name: "Mega Millions style", note: "5 from 1-70 plus 1 from 1-24", parts: [{ label: "Numbers", n: 5, max: 70 }, { label: "Mega ball", n: 1, max: 24 }] },
		{ id: "em", name: "EuroMillions style", note: "5 from 1-50 plus 2 stars from 1-12", parts: [{ label: "Numbers", n: 5, max: 50 }, { label: "Lucky stars", n: 2, max: 12 }] },
		{ id: "lm", name: "Lotto Max style", note: "7 numbers from 1 to 50", parts: [{ label: "Numbers", n: 7, max: 50 }] }
	];
	function lottery(rng, id) {
		var p = LOTTERY.filter(function (x) { return x.id === id; })[0]; if (!p) return null;
		return { preset: p, parts: p.parts.map(function (part) { return { label: part.label, max: part.max, values: numbers(rng, { min: 1, max: part.max, count: part.n, unique: true, sort: "asc" }).values }; }) };
	}
	function comb(n, k) { if (k < 0 || k > n) return 0; k = Math.min(k, n - k); var r = 1; for (var i = 1; i <= k; i++) r = r * (n - k + i) / i; return Math.round(r); }
	function lotteryOdds(id) { var p = LOTTERY.filter(function (x) { return x.id === id; })[0]; return p.parts.reduce(function (a, part) { return a * comb(part.max, part.n); }, 1); }

	/* ---------- dice notation ---------- */
	var MAX_DICE = 1000, MAX_SIDES = 100000;
	/* "2d6+3", "4d6kh3", "4d6 drop lowest", "d20 adv", "3d6!", "d%", "4dF", "2d20kl1-1", "d6+d8" */
	function parseDice(input) {
		var s = String(input || "").toLowerCase().trim();
		if (!s) return { error: "Type some dice, for example 2d6+3." };
		s = s.replace(/[×x]\s*(?=\d)/g, "*");
		s = s.replace(/\bwith\b/g, " ").replace(/\b(advantage)\b/g, "adv").replace(/\b(disadvantage)\b/g, "dis");
		s = s.replace(/drop\s+(the\s+)?lowest(\s+(\d+))?/g, function (m, a, b, n) { return "dl" + (n || 1); })
			.replace(/drop\s+(the\s+)?highest(\s+(\d+))?/g, function (m, a, b, n) { return "dh" + (n || 1); })
			.replace(/keep\s+(the\s+)?highest(\s+(\d+))?/g, function (m, a, b, n) { return "kh" + (n || 1); })
			.replace(/keep\s+(the\s+)?lowest(\s+(\d+))?/g, function (m, a, b, n) { return "kl" + (n || 1); });
		if (/\d\s+\d/.test(s)) return { error: "Put + or - between parts (for example 2d6 + 3)." };
		s = s.replace(/\s+/g, "");
		if (!s) return { error: "Type some dice, for example 2d6+3." };
		var terms = [], i = 0, sign = 1, first = true, totalDice = 0;
		while (i < s.length) {
			var c = s[i];
			if (c === "+" || c === "-") { if (!first && (s[i - 1] === "+" || s[i - 1] === "-")) return { error: "Two signs in a row near \"" + s.slice(i - 1, i + 3) + "\"." }; sign = c === "-" ? -1 : 1; i++; if (i >= s.length) return { error: "Nothing after the last " + c + "." }; continue; }
			if (!first && terms.length && s[i - 1] !== "+" && s[i - 1] !== "-") return { error: "Put + or - between parts (near \"" + s.slice(i, i + 4) + "\")." };
			var m = /^(\d*)d(%|f|\d+)/.exec(s.slice(i));
			if (m) {
				var n = m[1] === "" ? 1 : parseInt(m[1], 10), sides, fudge = false;
				if (m[2] === "%") sides = 100; else if (m[2] === "f") { sides = 3; fudge = true; } else sides = parseInt(m[2], 10);
				if (n < 1) return { error: "Roll at least 1 die." };
				if (!fudge && sides < 2) return { error: "A die needs at least 2 sides." };
				if (n > MAX_DICE) return { error: "At most " + MAX_DICE + " dice." };
				if (sides > MAX_SIDES) return { error: "At most " + MAX_SIDES + " sides." };
				i += m[0].length;
				var t = { type: "dice", n: n, sides: sides, fudge: fudge, sign: sign, keep: null, explode: false, label: "" };
				var rest = s.slice(i), mm;
				for (;;) {
					rest = s.slice(i);
					if ((mm = /^(kh|kl|dh|dl|k)(\d*)/.exec(rest))) {
						var cnt = mm[2] === "" ? 1 : parseInt(mm[2], 10);
						if (t.keep) return { error: "Use only one keep or drop per dice group." };
						var kind = mm[1] === "k" ? "kh" : mm[1];
						var keepN = kind === "kh" || kind === "kl" ? cnt : n - cnt, high = kind === "kh" || kind === "dl";
						if (cnt < 1 || keepN < 1 || keepN > n) return { error: "Can't " + (kind[0] === "k" ? "keep " : "drop ") + cnt + " of " + n + " dice." };
						t.keep = { n: keepN, high: high };
						i += mm[0].length; continue;
					}
					if (rest[0] === "!") { if (t.fudge) return { error: "Fudge dice can't explode." }; t.explode = true; i++; continue; }
					if ((mm = /^(adv|dis)/.exec(rest))) {
						if (t.keep) return { error: "Use only one keep or drop per dice group." };
						if (n !== 1) return { error: "Advantage / disadvantage works on one die, like d20 adv." };
						t.n = 2; t.keep = { n: 1, high: mm[1] === "adv" }; t.label = mm[1] === "adv" ? "advantage" : "disadvantage"; i += 3; continue;
					}
					break;
				}
				if (t.keep && t.keep.n === t.n) t.keep = null;
				totalDice += t.n;
				if (totalDice > MAX_DICE) return { error: "At most " + MAX_DICE + " dice in total." };
				terms.push(t);
			} else {
				var k = /^\d+(\.\d+)?/.exec(s.slice(i));
				if (!k) return { error: "I don't understand \"" + s.slice(i, i + 6) + "\". Try something like 2d6+3, 4d6kh3, d20 adv, 3d6!, d% or 4dF." };
				var v = parseFloat(k[0]);
				if (v > 1e9) return { error: "That number is too large." };
				terms.push({ type: "const", v: v * sign });
				i += k[0].length;
			}
			first = false; sign = 1;
		}
		if (!terms.some(function (x) { return x.type === "dice"; })) return { error: "There are no dice in that. Add something like d6." };
		return { terms: terms, text: describe(terms) };
	}
	function termText(t) {
		if (t.type === "const") return String(Math.abs(t.v));
		var base = (t.label ? "1" : t.n) + "d" + (t.fudge ? "F" : t.sides);
		if (t.label) return "d" + t.sides + " with " + t.label;
		if (t.keep) base += (t.keep.high ? "kh" : "kl") + t.keep.n;
		if (t.explode) base += "!";
		return base;
	}
	function describe(terms) {
		return terms.map(function (t, i) { var neg = t.type === "const" ? t.v < 0 : t.sign < 0; return (i ? (neg ? " - " : " + ") : (neg ? "-" : "")) + termText(t); }).join("");
	}
	function faceValue(t, r) { return t.fudge ? r - 2 : r; }
	/* roll -> {total, groups:[{term, dice:[{v, kept, chain:[...]}], sum}]} */
	function rollDice(rng, parsed) {
		var total = 0, groups = [];
		parsed.terms.forEach(function (t) {
			if (t.type === "const") { total += t.v; groups.push({ term: t, sum: t.v }); return; }
			var dice = [];
			for (var i = 0; i < t.n; i++) {
				var r = intIn(rng, 1, t.sides), chain = [r], v = faceValue(t, r), guard = 0;
				if (t.explode) while (r === t.sides && guard++ < 100) { r = intIn(rng, 1, t.sides); chain.push(r); v += r; }
				dice.push({ v: v, chain: chain, kept: true, i: i });
			}
			if (t.keep) {
				var order = dice.slice().sort(function (a, b) { return t.keep.high ? b.v - a.v || a.i - b.i : a.v - b.v || a.i - b.i; });
				order.forEach(function (d, j) { d.kept = j < t.keep.n; });
			}
			var sum = dice.reduce(function (a, d) { return a + (d.kept ? d.v : 0); }, 0) * t.sign;
			total += sum; groups.push({ term: t, dice: dice, sum: sum });
		});
		return { total: Math.round(total * 1e9) / 1e9, groups: groups };
	}

	/* ---------- exact distributions ---------- */
	/* a distribution is {lo, p: Float64Array} meaning P(total = lo + i) = p[i] */
	function conv(a, b) {
		var p = new Float64Array(a.p.length + b.p.length - 1);
		for (var i = 0; i < a.p.length; i++) { var ai = a.p[i]; if (!ai) continue; for (var j = 0; j < b.p.length; j++) p[i + j] += ai * b.p[j]; }
		return { lo: a.lo + b.lo, p: p };
	}
	function trim(d) { var s = 0, e = d.p.length - 1; while (s < e && d.p[s] < 1e-300) s++; while (e > s && d.p[e] < 1e-300) e--; return { lo: d.lo + s, p: d.p.slice(s, e + 1) }; }
	function powDist(d, n) { var r = { lo: 0, p: new Float64Array([1]) }, b = d; while (n > 0) { if (n & 1) r = trim(conv(r, b)); n >>= 1; if (n) b = trim(conv(b, b)); } return r; }
	function dieDist(t) {
		var S = t.sides;
		if (!t.explode) { var p = new Float64Array(S); for (var i = 0; i < S; i++) p[i] = 1 / S; return { lo: t.fudge ? -1 : 1, p: p, exact: true }; }
		/* exploding die: value = k*S + r, r in 1..S-1, prob (1/S)^(k+1); truncated once the tail < 1e-12 */
		var depth = Math.max(1, Math.ceil(12 / Math.log10(S))), q = new Float64Array(depth * S);
		for (var k = 0; k < depth; k++) for (var r = 1; r < S; r++) q[k * S + r - 1] = Math.pow(1 / S, k + 1);
		return { lo: 1, p: q, exact: true, truncated: true };
	}
	var LNF = [0]; function lnFact(n) { for (var i = LNF.length; i <= n; i++) LNF[i] = LNF[i - 1] + Math.log(i); return LNF[n]; }
	function keepDist(t) { /* exact by walking every multiset of face counts */
		var S = t.sides, N = t.n, K = t.keep.n, high = t.keep.high, off = t.fudge ? -1 : 1;
		var lo = K * off, p = new Float64Array(K * (S - 1) + 1), counts = new Array(S), base = lnFact(N) - N * Math.log(S);
		function rec(face, left, lnDen) {
			if (face === S - 1) { counts[face] = left; finish(lnDen + lnFact(left)); return; }
			for (var c = 0; c <= left; c++) { counts[face] = c; rec(face + 1, left - c, lnDen + lnFact(c)); }
		}
		function finish(lnDen) {
			var need = K, sum = 0;
			if (high) { for (var f = S - 1; f >= 0 && need; f--) { var take = Math.min(need, counts[f]); sum += take * f; need -= take; } }
			else { for (var g = 0; g < S && need; g++) { var tk = Math.min(need, counts[g]); sum += tk * g; need -= tk; } }
			p[sum] += Math.exp(base - lnDen);
		}
		rec(0, N, 0);
		return { lo: lo, p: p };
	}
	function multisets(N, S) { return comb(N + S - 1, N); }
	/* distribution(parsed, opts) -> {lo, p, exact, method, note} ; opts.rng for Monte Carlo, opts.samples */
	function distribution(parsed, opts) {
		opts = opts || {};
		var total = { lo: 0, p: new Float64Array([1]) }, exact = true, notes = [], mc = false, cst = 0;
		var nonInt = parsed.terms.some(function (t) { return t.type === "const" && t.v !== Math.floor(t.v); });
		for (var i = 0; i < parsed.terms.length; i++) {
			var t = parsed.terms[i], d;
			if (t.type === "const") { cst += t.v; continue; }
			if (t.keep && t.explode) { mc = true; break; }
			if (t.keep) {
				if (multisets(t.n, t.sides) > 400000) { mc = true; break; }
				d = keepDist(t);
			} else {
				var one = dieDist(t);
				if (one.truncated) notes.push("Exploding dice can in theory roll forever; chances below one in a trillion are left out.");
				if (one.p.length * t.n > 400000) { mc = true; break; }
				d = powDist(one, t.n);
			}
			if (t.sign < 0) { var r = new Float64Array(d.p.length); for (var j = 0; j < d.p.length; j++) r[j] = d.p[d.p.length - 1 - j]; d = { lo: -(d.lo + d.p.length - 1), p: r }; }
			total = trim(conv(total, d));
			if (total.p.length > 400000) { mc = true; break; }
		}
		if (mc || nonInt) return monteCarlo(parsed, opts);
		total.lo += cst;
		return { lo: total.lo, p: total.p, exact: true, method: "exact", note: notes.join(" ") };
	}
	function monteCarlo(parsed, opts) {
		var dice = parsed.terms.reduce(function (a, t) { return a + (t.n || 0); }, 0);
		var rng = opts.rng || cryptoRng(), n = opts.samples || Math.max(20000, Math.min(200000, Math.round(3e6 / Math.max(1, dice)))), map = new Map(), lo = Infinity, hi = -Infinity;
		for (var i = 0; i < n; i++) { var v = rollDice(rng, parsed).total; map.set(v, (map.get(v) || 0) + 1); if (v < lo) lo = v; if (v > hi) hi = v; }
		var note = "Too many combinations to count exactly, so these chances come from " + n.toLocaleString("en") + " simulated rolls (good to about \u00b1" + (100 / Math.sqrt(n)).toFixed(1) + " percentage points).";
		var integer = true; map.forEach(function (c, v) { if (v !== Math.floor(v)) integer = false; });
		if (!integer || hi - lo > 200000) { /* keep a sparse form */
			var keys = Array.from(map.keys()).sort(function (a, b) { return a - b; });
			return { sparse: keys.map(function (k) { return [k, map.get(k) / n]; }), exact: false, method: "simulated", samples: n, note: note };
		}
		var p = new Float64Array(hi - lo + 1); map.forEach(function (c, v) { p[v - lo] = c / n; });
		return { lo: lo, p: p, exact: false, method: "simulated", samples: n, note: note };
	}
	function pairs(d) { if (d.sparse) return d.sparse; var out = []; for (var i = 0; i < d.p.length; i++) if (d.p[i] > 0) out.push([d.lo + i, d.p[i]]); return out; }
	function summary(d) {
		var ps = pairs(d), m = 0, m2 = 0, tot = 0;
		ps.forEach(function (x) { m += x[0] * x[1]; m2 += x[0] * x[0] * x[1]; tot += x[1]; });
		return { mean: m / tot, sd: Math.sqrt(Math.max(0, m2 / tot - (m / tot) * (m / tot))), min: ps[0][0], max: ps[ps.length - 1][0], total: tot };
	}
	function probAt(d, x, how) { /* how: "eq" | "ge" | "le" */
		var s = 0; pairs(d).forEach(function (pv) { if (how === "eq" ? pv[0] === x : how === "ge" ? pv[0] >= x - 1e-9 : pv[0] <= x + 1e-9) s += pv[1]; });
		return Math.min(1, s);
	}

	/* ---------- statistics ---------- */
	function lgamma(x) { /* Lanczos */
		var g = 7, c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
		if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
		x -= 1; var a = c[0], t = x + g + 0.5; for (var i = 1; i < 9; i++) a += c[i] / (x + i);
		return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
	}
	function gammaQ(a, x) { /* regularized upper incomplete gamma */
		if (x <= 0) return 1;
		if (x < a + 1) { var sum = 1 / a, del = sum, ap = a; for (var n = 0; n < 1000; n++) { ap++; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-15) break; } return Math.max(0, 1 - sum * Math.exp(-x + a * Math.log(x) - lgamma(a))); }
		var b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
		for (var i = 1; i < 1000; i++) { var an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300; c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; var del2 = d * c; h *= del2; if (Math.abs(del2 - 1) < 1e-15) break; }
		return Math.min(1, Math.exp(-x + a * Math.log(x) - lgamma(a)) * h);
	}
	/* chi-square goodness of fit: observed counts vs expected probabilities (default: all equal) */
	function chiSquare(obs, probs) {
		var k = obs.length, n = obs.reduce(function (a, b) { return a + b; }, 0);
		if (k < 2 || n === 0) return null;
		probs = probs || obs.map(function () { return 1 / k; });
		var chi = 0, minExp = Infinity;
		for (var i = 0; i < k; i++) { var e = n * probs[i]; minExp = Math.min(minExp, e); chi += (obs[i] - e) * (obs[i] - e) / e; }
		var df = k - 1;
		return { chi2: chi, df: df, p: gammaQ(df / 2, chi / 2), n: n, minExpected: minExp, enough: minExp >= 5 };
	}
	function verdict(r) {
		if (!r) return "";
		if (!r.enough) return "Not enough rolls yet: each side should be expected at least 5 times (about " + Math.ceil(5 * r.df + 5) + " rolls) before the test means much.";
		if (r.p < 0.001) return "Very unlikely to be fair: a fair one would give results this uneven less than 1 time in 1,000.";
		if (r.p < 0.01) return "Probably not fair: a fair one would look this uneven only about " + (r.p * 100).toFixed(1) + "% of the time.";
		if (r.p < 0.05) return "Slightly suspicious: a fair one looks this uneven about " + (r.p * 100).toFixed(1) + "% of the time. Roll more to be sure.";
		return "Looks fair: results this uneven happen " + (r.p * 100).toFixed(0) + "% of the time even with a perfectly fair one.";
	}

	/* ---------- coins, cards, lists ---------- */
	function flips(rng, n) { var out = new Array(n); for (var i = 0; i < n; i++) out[i] = below(rng, 2); return out; }
	function streaks(arr) { var best = [0, 0], cur = 0, last = -1; arr.forEach(function (v) { cur = v === last ? cur + 1 : 1; last = v; if (cur > best[v]) best[v] = cur; }); return { heads: best[1], tails: best[0], current: cur, last: last }; }
	var SUITS = [{ s: "S", sym: "♠", name: "spades", hot: false }, { s: "H", sym: "♥", name: "hearts", hot: true }, { s: "D", sym: "♦", name: "diamonds", hot: true }, { s: "C", sym: "♣", name: "clubs", hot: false }];
	var RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
	var RANK_NAMES = { A: "Ace", J: "Jack", Q: "Queen", K: "King" };
	function deck(jokers) {
		var d = [];
		SUITS.forEach(function (su) { RANKS.forEach(function (r) { d.push(r + su.s); }); });
		if (jokers) { d.push("JK1"); d.push("JK2"); }
		return d;
	}
	function cardInfo(code) {
		if (code.indexOf("JK") === 0) return { joker: true, name: "Joker", hot: code === "JK1" };
		var su = SUITS.filter(function (x) { return x.s === code.slice(-1); })[0], r = code.slice(0, -1);
		return { rank: r, suit: su.s, sym: su.sym, hot: su.hot, name: (RANK_NAMES[r] || r) + " of " + su.name };
	}
	function deal(cards, players, each) { /* round-robin from the top */
		var hands = []; for (var p = 0; p < players; p++) hands.push([]);
		var i = 0; for (var c = 0; c < each; c++) for (var q = 0; q < players; q++) hands[q].push(cards[i++]);
		return { hands: hands, rest: cards.slice(i) };
	}
	function parseNames(text) { return String(text || "").split(/\r?\n|,|;|\t/).map(function (s) { return s.trim(); }).filter(Boolean); }
	function pickN(rng, items, n) { return shuffle(rng, items).slice(0, n); }
	function teams(rng, items, k, bySize) { /* k = number of teams, or size of each team when bySize */
		var sh = shuffle(rng, items), t = bySize ? Math.max(1, Math.ceil(items.length / Math.max(1, k))) : Math.max(1, Math.min(k, items.length)), out = [];
		for (var i = 0; i < t; i++) out.push([]);
		sh.forEach(function (x, i) { out[i % t].push(x); });
		return out;
	}

	var API = { cryptoRng: cryptoRng, seeded: seeded, below: below, intIn: intIn, unit: unit, shuffle: shuffle,
		parseNum: parseNum, parseList: parseList, numbers: numbers, fmtNum: fmtNum, LOTTERY: LOTTERY, lottery: lottery, lotteryOdds: lotteryOdds, comb: comb,
		parseDice: parseDice, describe: describe, rollDice: rollDice, distribution: distribution, pairs: pairs, summary: summary, probAt: probAt,
		lgamma: lgamma, gammaQ: gammaQ, chiSquare: chiSquare, verdict: verdict,
		flips: flips, streaks: streaks, SUITS: SUITS, RANKS: RANKS, deck: deck, cardInfo: cardInfo, deal: deal, parseNames: parseNames, pickN: pickN, teams: teams };
	root.MESRand = API;
	if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : globalThis);

/* MESRG: the engine of MES Random Generators (tool_apps_src/random-generators). Pure logic, no page code; runs in the browser and in node
   (tests: node tool_apps_src/random-generators-tests.js). The random numbers come from MESRand (tool_apps_src/random/lib.js, shared with
   the Random Number Generator and Dice Roller): unbiased picks, seeded so that a link shows the same result again.
   A generator = {id, icon, name, group, about, opts: [option], ex: [[label, options]], use: [ideas], n: [default, max], make(r, o, i, ctx) -> item}
   An item     = {t: main text, s: small text, e: picture, k: kind of card, ...}; run() asks make() again while a text is already used.
   A result is described by its steps [{s: seed, k: [places kept from before]}], so "lock these and draw again" also fits in a link. */
(function (root) {
	"use strict";
	var isNode = typeof module !== "undefined" && module.exports;
	var R = root.MESRand || (isNode ? require("../random/lib.js") : null);
	function D() { return root.MESRGData || (isNode ? require("./data.js") : null); }
	function pick(r, a) { return a[R.below(r, a.length)]; }
	function chance(r, p) { return R.unit(r) < p; }
	function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
	function pad(n, w) { n = String(n); while (n.length < (w || 2)) n = "0" + n; return n; }
	function int(v, d, lo, hi) { v = Math.round(Number(v)); if (!isFinite(v)) v = d; return Math.max(lo, Math.min(hi, v)); }
	function fold(s) { return String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); }
	function lines(t) { return String(t || "").split(/\n|,|;/).map(function (x) { return x.trim(); }).filter(Boolean); }
	function an(s) { return (/^[aeiou]/i.test(s) && !/^(uni|use|eu|one)/i.test(s) ? "an " : "a ") + s; }

	/* one-character pictures get the "show as a colour picture" mark, else ☀ ✂ ❄ come out as plain black signs */
	function emo(e) { return Array.from(e).length === 1 ? e + "\ufe0f" : e; }

	/* ---------- words ---------- */
	var picCache = null;
	function pics() {
		if (!picCache) picCache = D().pic.map(function (x) { var m = /^([^a-z]+)([a-z]+)$/i.exec(x); return { e: emo(m[1]), w: m[2] }; });
		return picCache;
	}
	var wordCache = {};
	function wordPool(type) {
		if (wordCache[type]) return wordCache[type];
		var d = D(), out = [];
		function add(a, k) { a.forEach(function (w) { out.push({ w: w, k: k }); }); }
		if (type === "pic") pics().forEach(function (p) { out.push({ w: p.w, k: "noun", e: p.e }); });
		if (type === "noun" || type === "any") { pics().forEach(function (p) { out.push({ w: p.w, k: "noun", e: p.e }); }); var have = {}; out.forEach(function (o) { have[o.w] = 1; }); add(d.noun.filter(function (w) { return !have[w]; }), "noun"); }
		if (type === "verb" || type === "any") add(d.verb, "verb");
		if (type === "adj" || type === "any") add(d.adj, "adjective");
		if (type === "adv" || type === "any") add(d.adv, "adverb");
		return (wordCache[type] = out);
	}
	function words(o) {
		var lo = o.min === "" || o.min == null ? 1 : int(o.min, 1, 1, 20), hi = o.max === "" || o.max == null ? 20 : int(o.max, 20, 1, 20), a = String(o.start || "").toLowerCase().trim(), z = String(o.end || "").toLowerCase().trim();
		if (lo > hi) { var t = lo; lo = hi; hi = t; }
		return wordPool(o.type || "any").filter(function (x) { return x.w.length >= lo && x.w.length <= hi && (!a || x.w.indexOf(a) === 0) && (!z || x.w.slice(-z.length) === z); });
	}
	function syllables(w) { /* a fair guess, for the made-up words and the username lengths */
		var m = w.toLowerCase().replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "").match(/[aeiouy]{1,2}/g); return m ? m.length : 1;
	}
	var ON = "b bl br c ch cl cr d dr f fl fr g gl gr h j k l m n p pl pr qu r s sh sk sl sm sn sp st str t th tr v w z".split(" "), NU = "a e i o u ai ee oo ou".split(" "), CO = "b ck d ff g l ll m n nd ng nk nt p r rk rt s sh sk st t x zz".split(" ");
	function nonsense(r, syl) { var s = ""; for (var i = 0; i < syl; i++) s += (i && chance(r, 0.25) ? "" : pick(r, ON)) + pick(r, NU) + (i === syl - 1 || chance(r, 0.35) ? pick(r, CO) : ""); return s.replace(/(.)\1\1+/g, "$1$1"); }

	/* ---------- colours ---------- */
	function hsl2rgb(h, s, l) { s /= 100; l /= 100; var a = s * Math.min(l, 1 - l); function f(n) { var k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); } return [f(0), f(8), f(4)]; }
	function hex(rgb) { return "#" + rgb.map(function (v) { return pad(v.toString(16)); }).join(""); }
	function rgb2hsl(c) { var r = c[0] / 255, g = c[1] / 255, b = c[2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn, h = 0, s = d ? d / (1 - Math.abs(2 * l - 1)) : 0; if (d) h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return [Math.round(h * 60) % 360, Math.round(s * 100), Math.round(l * 100)]; }
	function lum(c) { var a = c.map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]; }
	function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
	function inkOn(c) { return contrast(c, [255, 255, 255]) >= contrast(c, [17, 17, 17]) ? "#ffffff" : "#111111"; }
	function colourName(h, s, l) {
		if (l > 95) return "white"; if (l < 7) return "black"; if (s < 9) return (l > 70 ? "light " : l < 35 ? "dark " : "") + "grey";
		var N = [[12, "red"], [38, "orange"], [50, "amber"], [66, "yellow"], [90, "lime"], [150, "green"], [175, "teal"], [198, "cyan"], [222, "sky blue"], [252, "blue"], [280, "violet"], [310, "purple"], [340, "pink"], [361, "red"]], n = "red";
		for (var i = 0; i < N.length; i++) if (h < N[i][0]) { n = N[i][1]; break; }
		if (n === "orange" && l < 40) n = "brown";
		return (l > 78 ? "pale " : l < 28 ? "deep " : s < 35 ? "muted " : s > 85 && l > 40 && l < 65 ? "bright " : "") + n;
	}
	function colourItem(rgb) { var h = rgb2hsl(rgb), x = hex(rgb).toUpperCase(); return { hex: x, rgb: rgb, hsl: h, name: colourName(h[0], h[1], h[2]), ink: inkOn(rgb) }; }
	var MOODS = { any: null, pastel: [[35, 75], [78, 90]], bright: [[75, 100], [45, 60]], dark: [[25, 80], [12, 30]], muted: [[10, 35], [35, 65]] };
	function rndColour(r, mood, hue) {
		if (!MOODS[mood] && hue == null) return [R.below(r, 256), R.below(r, 256), R.below(r, 256)];
		var m = MOODS[mood] || [[40, 90], [30, 75]]; return hsl2rgb(hue == null ? R.below(r, 360) : (hue + 360) % 360, R.intIn(r, m[0][0], m[0][1]), R.intIn(r, m[1][0], m[1][1]));
	}
	var SCHEMES = { analogous: [0, 25, 50, 75, 100], complementary: [0, 8, 180, 188, 172], triadic: [0, 120, 240, 0, 120], split: [0, 150, 210, 0, 180], mono: [0, 0, 0, 0, 0] };

	/* ---------- pictures (SVG text) ---------- */
	function f1(n) { return Math.round(n * 10) / 10; }
	function pal5(r) { var h = R.below(r, 360), sc = pick(r, ["analogous", "complementary", "triadic", "split"]), off = SCHEMES[sc]; return off.map(function (d, i) { return hex(hsl2rgb((h + d) % 360, R.intIn(r, 45, 85), [28, 45, 60, 74, 90][i])); }); }
	var ART = {
		bauhaus: function (r, p) { var s = ""; for (var y = 0; y < 5; y++) for (var x = 0; x < 5; x++) { var X = x * 80, Y = y * 80, c = R.shuffle(r, p), k = R.below(r, 6), q = R.below(r, 4) * 90; s += '<rect x="' + X + '" y="' + Y + '" width="81" height="81" fill="' + c[0] + '"/><g transform="rotate(' + q + " " + (X + 40) + " " + (Y + 40) + ')">' + (k === 0 ? '<circle cx="' + (X + 40) + '" cy="' + (Y + 40) + '" r="30" fill="' + c[1] + '"/>' : k === 1 ? '<path d="M' + X + " " + Y + "h80a80 80 0 0 1-80 80z" + '" fill="' + c[1] + '"/>' : k === 2 ? '<path d="M' + X + " " + Y + "h80l-80 80z" + '" fill="' + c[1] + '"/>' : k === 3 ? '<path d="M' + X + " " + (Y + 40) + "a40 40 0 0 1 80 0z" + '" fill="' + c[1] + '"/><path d="M' + X + " " + (Y + 80) + "a40 40 0 0 1 80 0z" + '" fill="' + c[2] + '"/>' : k === 4 ? '<rect x="' + X + '" y="' + Y + '" width="40" height="80" fill="' + c[1] + '"/><circle cx="' + (X + 40) + '" cy="' + (Y + 40) + '" r="16" fill="' + c[2] + '"/>' : '<circle cx="' + (X + 40) + '" cy="' + (Y + 40) + '" r="34" fill="' + c[1] + '"/><circle cx="' + (X + 40) + '" cy="' + (Y + 40) + '" r="16" fill="' + c[2] + '"/>') + "</g>"; } return s; },
		tiles: function (r, p) { var s = '<rect width="400" height="400" fill="' + p[4] + '"/>', c = p[0]; for (var y = 0; y < 8; y++) for (var x = 0; x < 8; x++) { var X = x * 50, Y = y * 50, a = R.below(r, 2); s += '<path d="' + (a ? "M" + (X + 25) + " " + Y + "A25 25 0 0 1 " + X + " " + (Y + 25) + "M" + (X + 50) + " " + (Y + 25) + "A25 25 0 0 0 " + (X + 25) + " " + (Y + 50) : "M" + (X + 25) + " " + Y + "A25 25 0 0 0 " + (X + 50) + " " + (Y + 25) + "M" + X + " " + (Y + 25) + "A25 25 0 0 1 " + (X + 25) + " " + (Y + 50)) + '" fill="none" stroke="' + c + '" stroke-width="13"/>'; } return s; },
		waves: function (r, p) { var s = '<rect width="400" height="400" fill="' + p[4] + '"/><circle cx="' + R.intIn(r, 80, 320) + '" cy="' + R.intIn(r, 60, 130) + '" r="' + R.intIn(r, 28, 55) + '" fill="' + p[2] + '"/>'; for (var i = 0; i < 5; i++) { var base = 150 + i * 50, a = R.intIn(r, 14, 38), ph = R.unit(r) * 6.28, q = 0.6 + R.unit(r) * 1.3, d = "M0 400"; for (var x = 0; x <= 400; x += 20) d += "L" + x + " " + f1(base + a * Math.sin(ph + x / 400 * 6.28 * q)); s += '<path d="' + d + 'L400 400z" fill="' + p[(3 - i + 5) % 4] + '" opacity="0.88"/>'; } return s; },
		bubbles: function (r, p) { var s = '<rect width="400" height="400" fill="' + p[4] + '"/>', got = [], g = 0; while (got.length < 45 && g++ < 900) { var c = [R.intIn(r, 10, 390), R.intIn(r, 10, 390), R.intIn(r, 6, got.length < 8 ? 62 : 26)]; if (got.every(function (b) { return Math.hypot(b[0] - c[0], b[1] - c[1]) > b[2] + c[2] + 3; })) { got.push(c); s += '<circle cx="' + c[0] + '" cy="' + c[1] + '" r="' + c[2] + '" fill="' + p[R.below(r, 4)] + '"/>'; } } return s; },
		rays: function (r, p) { var n = R.intIn(r, 5, 12) * 4, cx = R.intIn(r, 120, 280), cy = R.intIn(r, 120, 280), s = '<rect width="400" height="400" fill="' + p[4] + '"/>'; for (var i = 0; i < n; i++) { var a = i / n * 6.2832, b = (i + 1) / n * 6.2832; s += '<path d="M' + cx + " " + cy + "L" + f1(cx + 600 * Math.cos(a)) + " " + f1(cy + 600 * Math.sin(a)) + "L" + f1(cx + 600 * Math.cos(b)) + " " + f1(cy + 600 * Math.sin(b)) + 'z" fill="' + p[i % 4] + '"/>'; } for (var k = 4; k > 0; k--) s += '<circle cx="' + cx + '" cy="' + cy + '" r="' + k * 24 + '" fill="' + p[k % 5] + '"/>'; return s; },
		sprite: function (r, p) { var s = '<rect width="400" height="400" fill="' + p[4] + '"/>'; for (var y = 0; y < 8; y++) for (var x = 0; x < 4; x++) if (chance(r, 0.52)) { var c = p[R.below(r, 3)]; s += '<rect x="' + (40 + x * 40) + '" y="' + (40 + y * 40) + '" width="40.5" height="40.5" fill="' + c + '"/><rect x="' + (320 - x * 40) + '" y="' + (40 + y * 40) + '" width="40.5" height="40.5" fill="' + c + '"/>'; } return s; }
	};
	function monster(r) {
		var h = R.below(r, 360), body = hex(hsl2rgb(h, 65, 58)), dark = hex(hsl2rgb(h, 60, 38)), light = hex(hsl2rgb((h + 30) % 360, 80, 80)), bg = hex(hsl2rgb((h + 180) % 360, 55, 90)), s = '<rect width="400" height="400" fill="' + bg + '"/>', i;
		var top = R.below(r, 4), eyes = pick(r, [1, 2, 2, 3, 4]), rx = R.intIn(r, 95, 135), ry = R.intIn(r, 95, 130), cy = 225;
		[-1, 1].forEach(function (d) { s += '<path d="M' + (200 + d * (rx - 12)) + " " + cy + "q" + d * 55 + " " + R.intIn(r, -70, 40) + " " + d * 45 + " " + R.intIn(r, -50, 60) + '" stroke="' + dark + '" stroke-width="18" stroke-linecap="round" fill="none"/>'; });
		[-1, 1].forEach(function (d) { s += '<ellipse cx="' + (200 + d * 45) + '" cy="' + (cy + ry + 6) + '" rx="30" ry="16" fill="' + dark + '"/>'; });
		if (top === 0) [-1, 1].forEach(function (d) { s += '<path d="M' + (200 + d * 60) + " " + (cy - ry + 25) + "l" + d * 28 + " -70 l" + d * 12 + ' 85z" fill="' + light + '"/>'; });
		if (top === 1) [-1, 0, 1].forEach(function (d) { s += '<path d="M' + (200 + d * 40) + " " + (cy - ry + 12) + "q" + d * 10 + " -45 " + d * 25 + ' -55" stroke="' + dark + '" stroke-width="7" fill="none"/><circle cx="' + (200 + d * 65) + '" cy="' + (cy - ry - 45) + '" r="12" fill="' + light + '"/>'; });
		if (top === 2) for (i = -3; i <= 3; i++) s += '<path d="M' + (188 + i * 24) + " " + (cy - ry + 26 + Math.abs(i) * 5) + 'l12 -44 l12 44z" fill="' + dark + '"/>';
		if (top === 3) [-1, 1].forEach(function (d) { s += '<circle cx="' + (200 + d * rx * 0.75) + '" cy="' + (cy - ry * 0.75) + '" r="32" fill="' + body + '" stroke="' + dark + '" stroke-width="6"/>'; });
		s += '<ellipse cx="200" cy="' + cy + '" rx="' + rx + '" ry="' + ry + '" fill="' + body + '"/><ellipse cx="200" cy="' + (cy + 45) + '" rx="' + (rx * 0.6) + '" ry="' + (ry * 0.5) + '" fill="' + light + '" opacity="0.55"/>';
		for (i = 0; i < 6; i++) s += '<circle cx="' + (200 + R.intIn(r, -70, 70)) + '" cy="' + (cy + R.intIn(r, 5, 80)) + '" r="' + R.intIn(r, 3, 9) + '" fill="' + dark + '" opacity="0.35"/>';
		var er = eyes === 1 ? 40 : eyes === 2 ? 28 : 20, look = R.intIn(r, -7, 7), ly = R.intIn(r, -5, 7);
		for (i = 0; i < eyes; i++) { var ex = 200 + (i - (eyes - 1) / 2) * (er * 2 + 8), ey = cy - 40 - (eyes > 2 && i % 2 ? 14 : 0); s += '<circle cx="' + ex + '" cy="' + ey + '" r="' + er + '" fill="#fff" stroke="' + dark + '" stroke-width="4"/><circle cx="' + (ex + look) + '" cy="' + (ey + ly) + '" r="' + f1(er * 0.45) + '" fill="#1b1b1b"/><circle cx="' + (ex + look + 4) + '" cy="' + (ey + ly - 4) + '" r="' + f1(er * 0.15) + '" fill="#fff"/>'; }
		var m = R.below(r, 4), my = cy + 30;
		s += m === 0 ? '<path d="M150 ' + my + "q50 55 100 0z" + '" fill="' + dark + '"/><path d="M170 ' + my + 'l9 16 l9 -16zM212 ' + my + 'l9 16 l9 -16z" fill="#fff"/>' : m === 1 ? '<ellipse cx="200" cy="' + (my + 14) + '" rx="22" ry="18" fill="' + dark + '"/>' : m === 2 ? '<path d="M155 ' + (my + 6) + 'q45 34 90 0" stroke="' + dark + '" stroke-width="8" fill="none" stroke-linecap="round"/>' : '<rect x="150" y="' + my + '" width="100" height="28" rx="12" fill="' + dark + '"/><path d="M160 ' + my + "h14v13h-14zM184 " + my + "h14v13h-14zM208 " + my + "h14v13h-14zM230 " + my + 'h12v13h-12z" fill="#fff"/>';
		return s;
	}
	function svg(inner) { return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">' + inner + "</svg>"; }

	/* ---------- the world ---------- */
	var worldCache = null;
	function world() { if (!worldCache) worldCache = D().world.map(function (x) { var p = x.split(","); return { c: p[0], n: p[1], cap: p[2], k: p[3] }; }); return worldCache; }
	function flag(cc) { return String.fromCodePoint.apply(null, cc.split("").map(function (c) { return 127397 + c.charCodeAt(0); })); }
	function inRing(x, y, ring) { var c = false; for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) { var a = ring[i], b = ring[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; }
	/* geo = [{n: name, p: [[outer ring, hole, ...], ...]}] (app.js reads it from /maps/data/countries-110m.json) */
	function whereIs(geo, lon, lat) { if (lat < -84) return "Antarctica"; /* the shape is cut off near 84.7 S */ for (var i = 0; i < geo.length; i++) for (var j = 0; j < geo[i].p.length; j++) { var g = geo[i].p[j]; for (var s = -360; s <= 360; s += 360) if (inRing(lon + s, lat, g[0]) && !g.slice(1).some(function (h) { return inRing(lon + s, lat, h); })) return geo[i].n; } return ""; }
	/* TopoJSON -> geo. A shape that crosses the date line (Russia, Fiji) is unrolled past 180 degrees so its outline stays in one piece; the edge along the pole (Antarctica) is a real edge */
	function readGeo(t) {
		var sc = t.transform.scale, tr = t.transform.translate, arcs = t.arcs.map(function (a) { var x = 0, y = 0; return a.map(function (p) { x += p[0]; y += p[1]; return [x * sc[0] + tr[0], y * sc[1] + tr[1]]; }); });
		function ring(ids) { var o = [], off = 0; ids.forEach(function (i, k) { var a = i < 0 ? arcs[~i].slice().reverse() : arcs[i]; o = o.concat(k ? a.slice(1) : a); }); return o.map(function (p, i) { if (i) { var q = o[i - 1], d = p[0] - q[0]; if (Math.abs(d) > 180 && !(p[1] < -84 && q[1] < -84)) off += d > 0 ? -360 : 360; } return [p[0] + off, p[1]]; }); }
		return t.objects.countries.geometries.filter(function (x) { return x.arcs; }).map(function (x) { return { n: x.properties.name, p: (x.type === "Polygon" ? [x.arcs] : x.arcs).map(function (p) { return p.map(ring); }) }; });
	}
	function latlon(la, lo) { return Math.abs(la).toFixed(3) + "° " + (la < 0 ? "S" : "N") + ", " + Math.abs(lo).toFixed(3) + "° " + (lo < 0 ? "W" : "E"); }

	/* ---------- dates ---------- */
	function dayNo(s) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || "")); if (!m) return null; var t = Date.UTC(+m[1], +m[2] - 1, +m[3]) / 864e5, d = new Date(t * 864e5); return d.getUTCMonth() + 1 === +m[2] ? t : null; }
	var DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], MON = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
	function iso(n) { return new Date(n * 864e5).toISOString().slice(0, 10); }

	/* ---------- teams ---------- */
	/* people = [{n: name, w: skill}], k teams; even head counts (they differ by one at most). balance: strongest first, snake order with a random
	   start among equals, then swaps between teams while a swap brings the totals closer */
	function teams(r, people, k, balance) {
		k = Math.max(1, Math.min(k, people.length)); var T = [], i; for (i = 0; i < k; i++) T.push([]);
		var a = R.shuffle(r, people);
		if (!balance) { a.forEach(function (p, j) { T[j % k].push(p); }); return R.shuffle(r, T); }
		a.sort(function (x, y) { return y.w - x.w; });
		a.forEach(function (p, j) { var q = j % (2 * k); T[q < k ? q : 2 * k - 1 - q].push(p); });
		function sum(t) { return t.reduce(function (s, p) { return s + p.w; }, 0); }
		function bad() { var m = T.map(function (t) { return sum(t) / t.length; }), avg = m.reduce(function (s, v) { return s + v; }, 0) / k; return m.reduce(function (s, v) { return s + (v - avg) * (v - avg); }, 0); }
		var cur = bad(), moved = true, guard = 0;
		while (moved && guard++ < 60) { moved = false; for (var x = 0; x < k; x++) for (var y = x + 1; y < k; y++) for (var p = 0; p < T[x].length; p++) for (var q2 = 0; q2 < T[y].length; q2++) { var t = T[x][p]; T[x][p] = T[y][q2]; T[y][q2] = t; var b = bad(); if (b < cur - 1e-9) { cur = b; moved = true; } else { t = T[x][p]; T[x][p] = T[y][q2]; T[y][q2] = t; } } }
		return R.shuffle(r, T);
	}
	/* "Ann 4" / "Ann*4" / "Ann (4)" = name with a skill number */
	function parsePeople(text) { return lines(text).slice(0, 500).map(function (x) { var m = /^(.*?)[\s*:(]+(\d+(?:\.\d+)?)\)?$/.exec(x); return m && m[1].trim() ? { n: m[1].trim(), w: +m[2] } : { n: x, w: 1 }; }); }
	/* gift exchange: a random one-way ring, so nobody draws themselves and no two people simply swap (3 or more people). apart = pairs that must not draw each other */
	function gifts(r, names, apart) {
		if (names.length < 2) return null; var no = {}; (apart || []).forEach(function (p) { no[p[0] + "\n" + p[1]] = no[p[1] + "\n" + p[0]] = 1; });
		for (var t = 0; t < 4000; t++) { var a = R.shuffle(r, names), ok = true; for (var i = 0; i < a.length && ok; i++) if (no[a[i] + "\n" + a[(i + 1) % a.length]]) ok = false; if (ok) return a.map(function (n, j) { return [n, a[(j + 1) % a.length]]; }); }
		return null;
	}
	/* wheel: entries "Pizza" or "Pizza x3" (three slices' worth); returns the winner and where inside its slice the pointer stops */
	function parseWheel(text) { return lines(text).slice(0, 200).map(function (x) { var m = /^(.*\S)\s*[x×*]\s*(\d{1,3})$/i.exec(x); return m && +m[2] > 0 ? { n: m[1], w: +m[2] } : { n: x, w: 1 }; }); }
	function spin(r, items) { var tot = items.reduce(function (s, x) { return s + x.w; }, 0), v = R.below(r, tot), at = 0; for (var i = 0; i < items.length; i++) { if (v < at + items[i].w) return { i: i, frac: (at + items[i].w * (0.08 + 0.84 * R.unit(r))) / tot, share: items[i].w / tot }; at += items[i].w; } }

	/* ---------- generators ---------- */
	var S = function (k, label, choices, d, note) { return { k: k, label: label, type: "sel", c: choices, d: d, note: note }; }, T = function (k, label, d, ph, max) { return { k: k, label: label, type: "text", d: d, ph: ph || "", max: max || 40 }; }, N = function (k, label, d, lo, hi) { return { k: k, label: label, type: "num", d: d, lo: lo, hi: hi }; }, A = function (k, label, d, ph) { return { k: k, label: label, type: "area", d: d, ph: ph, priv: true }; }, B = function (k, label, d) { return { k: k, label: label, type: "check", d: !!d }; };
	function regionChoices() { var o = [["mix", "🌍 All together"]], n = D().names; Object.keys(n).forEach(function (k) { o.push([k, n[k][0]]); }); return o; }
	var PEOPLE = "Ann\nBen\nChloe\nDev\nElla\nFinn\nGrace\nHugo";
	var G = [
		/* words */
		{ id: "words", icon: "📖", name: "Random words", group: "Words", about: "Nouns, verbs, adjectives and adverbs, by length or first letter.", n: [6, 50],
			opts: [S("type", "Kind", [["any", "Any kind"], ["noun", "Nouns"], ["pic", "Things with a picture"], ["verb", "Verbs"], ["adj", "Adjectives"], ["adv", "Adverbs"]], "any"), T("start", "Starts with", "", "s", 6), T("end", "Ends with", "", "er", 6), N("min", "Shortest", "", 1, 20), N("max", "Longest", "", 1, 20)],
			ex: [["5 things to draw", { type: "pic", n: 5 }], ["3 adjectives for a poem", { type: "adj", n: 3 }], ["10 verbs for class", { type: "verb", n: 10 }], ["Words starting with S", { start: "s", n: 8 }], ["Short words, 3 or 4 letters", { min: 3, max: 4, n: 10 }], ["Long words, 9 letters or more", { min: 9, n: 6 }]],
			use: ["Write one sentence that uses every word on the screen.", "Pictionary: draw the first word, no letters allowed.", "Learning English? Say what each word means, then press it to check the dictionary."],
			size: function (o) { return words(o).length; }, make: function (r, o) { var p = words(o); if (!p.length) return null; var x = pick(r, p); return { k: "word", t: x.w, s: x.k, e: x.e, href: "/define/" + encodeURIComponent(x.w) }; } },
		{ id: "sentences", icon: "✍️", name: "Random sentences", group: "Words", about: "Complete, slightly silly sentences.", n: [4, 30],
			opts: [S("len", "Length", [["mix", "Mixed"], ["short", "Short"], ["long", "Long"]], "mix")], ex: [["3 short ones", { len: "short", n: 3 }], ["Typing practice", { len: "long", n: 6 }], ["One story starter", { len: "long", n: 1 }]], use: ["Use one as the first line of a story.", "Translate them into the language you are learning.", "Read them aloud with a serious face: whoever laughs loses."],
			make: function (r, o) { var d = D(), long = o.len === "long" || (o.len !== "short" && chance(r, 0.5)), who = pick(r, d.who), s; var ob = pics()[R.below(r, pics().length)].w, adj = pick(r, d.adj);
				var unc = /^(corn|ice|money|music|rice|water|art|bacon|bread|broccoli|butter|cheese|coffee|garlic|honey|juice|milk|pasta|popcorn|salt|soap|sushi|tea|thread|tissue|wine|yarn|yoga|garbage|fishing|surfing|tennis|chess|football|soccer|basketball|volleyball|snow|rain|wind|fog|fire|library|jeans|glasses|scissors|lips|headphones|fireworks|dice)$/;
				var obj = unc.test(ob) ? "the " + adj + " " + ob : chance(r, 0.4) ? "the " + adj + " " + ob : an(adj + " " + ob);
				s = chance(r, 0.65) ? who + (chance(r, 0.3) ? " " + pick(r, ["quietly", "suddenly", "carefully", "proudly", "secretly", "happily"]) : "") + " " + pick(r, d.vtd) + " " + obj : who + " " + pick(r, d.vid);
				if (long) s += " " + pick(r, d.where) + (chance(r, 0.6) ? " " + pick(r, d.why) : ""); return { k: "line", t: cap(s) + "." }; } },
		{ id: "letters", icon: "🔤", name: "Random letters", group: "Words", about: "Letters for word games, with a round of categories.", n: [1, 100],
			opts: [S("set", "Letters", [["all", "A to Z"], ["easy", "Without Q, X, Y and Z"], ["vow", "Vowels"], ["con", "Consonants"], ["scr", "As common as in English"], ["grk", "Greek letters"]], "easy"), B("low", "Small letters")], ex: [["Name-a-thing round", { set: "easy", n: 1 }], ["7 tiles for a word", { set: "scr", n: 7 }], ["Greek letter", { set: "grk", n: 1 }]], use: ["Name a country, an animal, a food and a job that start with the letter: fastest wins.", "Draw 7 tiles and make the longest word you can."], dup: true,
			make: function (r, o) { var a = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split(""), s = o.set, m; if (s === "easy") a = a.filter(function (c) { return "QXYZ".indexOf(c) < 0; }); if (s === "vow") a = "AEIOU".split(""); if (s === "con") a = a.filter(function (c) { return "AEIOU".indexOf(c) < 0; }); if (s === "grk") a = "ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩ".split(""); if (s === "scr") a = "EEEEEEEEEEEEAAAAAAAAAIIIIIIIIIOOOOOOOONNNNNNRRRRRRTTTTTTLLLLSSSSUUUUDDDDGGGBBCCMMPPFFHHVVWWYYKJXQZ".split(""); m = pick(r, a); if (s === "grk") return { k: "big", t: o.low ? m.toLowerCase() : m, s: "Alpha Beta Gamma Delta Epsilon Zeta Eta Theta Iota Kappa Lambda Mu Nu Xi Omicron Pi Rho Sigma Tau Upsilon Phi Chi Psi Omega".split(" ")["ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩ".indexOf(m)] }; return { k: "big", t: o.low ? m.toLowerCase() : m }; } },
		{ id: "madeup", icon: "🪄", name: "Made-up words", group: "Words", about: "Words that do not exist, yet. With a meaning to defend.", n: [6, 50], opts: [S("syl", "Syllables", [["0", "Mixed"], ["1", "1"], ["2", "2"], ["3", "3"]], "0"), B("def", "Invent a meaning", true)], ex: [["Planet names", { syl: "3", def: false, n: 5 }], ["New dictionary entries", { syl: "2", def: true, n: 4 }]], use: ["Bluffing game: everybody writes a meaning, then vote for the best one.", "Name a planet, a spell, a product or a cat."],
			make: function (r, o) { var d = D(), s = +o.syl || R.intIn(r, 1, 3), w = nonsense(r, s), k = R.below(r, 3); return { k: "word", t: w, s: !o.def ? "" : k === 0 ? "noun: " + an(pick(r, d.adj) + " feeling you get " + pick(r, d.where)) : k === 1 ? "verb: to " + pick(r, d.verb) + " like " + pick(r, d.who) : "adjective: more " + pick(r, d.adj) + " than " + pick(r, d.adj) }; } },
		/* names */
		{ id: "names", icon: "🧑", name: "People names", group: "Names", about: "First names and surnames from 12 languages and regions.", n: [6, 100],
			opts: [S("reg", "From", regionChoices, "mix"), S("sex", "First names", [["any", "Girls and boys"], ["f", "Girls"], ["m", "Boys"]], "any"), S("form", "Show", [["full", "First name + surname"], ["first", "First name only"], ["last", "Surname only"]], "full")],
			ex: [["Characters for a novel", { reg: "mix", form: "full", n: 6 }], ["Girl names", { sex: "f", form: "first", n: 8 }], ["Boy names", { sex: "m", form: "first", n: 8 }], ["Japanese names", { reg: "ja", n: 5 }], ["Italian surnames", { reg: "it", form: "last", n: 8 }]], use: ["Name the people in your story, game or test data.", "Read the list aloud to find a name that fits.", "In China, Japan, Korea and Hungary the surname usually comes first; this list puts the first name first."],
			make: function (r, o) { var n = D().names, keys = Object.keys(n), k = o.reg && n[o.reg] ? o.reg : pick(r, keys), g = o.sex === "f" ? 0 : o.sex === "m" ? 1 : R.below(r, 2), f = pick(r, n[k][1 + g]), s = pick(r, n[k][3]); return { k: "name", t: o.form === "first" ? f : o.form === "last" ? s : f + " " + s, s: n[k][0] + (o.form === "last" ? "" : g ? ", boy" : ", girl"), hue: (f.length * 47 + f.charCodeAt(0) * 13 + s.charCodeAt(0) * 29) % 360, ini: o.form === "first" ? f[0] : o.form === "last" ? s[0] : f[0] + s[0] }; } },
		{ id: "fantasy", icon: "🧝", name: "Fantasy names", group: "Names", about: "Elves, heroes and villains, with or without a title.", n: [6, 60], opts: [B("title", "Add a title", true), S("len", "Length", [["0", "Mixed"], ["2", "Short"], ["3", "Long"]], "0")], ex: [["Party of 4 heroes", { title: true, n: 4 }], ["Short names", { title: false, len: "2", n: 8 }]], use: ["Tabletop games: name the whole tavern in one press.", "Lock the ones you like and draw the rest again."],
			make: function (r, o) { var d = D(), s = pick(r, d.fanA) + (o.len === "3" || (o.len !== "2" && chance(r, 0.45)) ? pick(r, d.fanB) : "") + pick(r, d.fanC); s = s.replace(/([a-z])\1\1+/g, "$1$1"); return { k: "name", t: s + (o.title ? " " + pick(r, d.fanT) : ""), hue: R.below(r, 360), ini: s[0] }; } },
		{ id: "groupnames", icon: "🏷️", name: "Team, band, business and pet names", group: "Names", about: "Names for a team, a quiz night, a band, a shop, a user name or a pet.", n: [6, 50],
			opts: [S("kind", "Name for", [["team", "🏆 A team"], ["band", "🎸 A band"], ["biz", "💼 A business"], ["user", "👤 A user name"], ["pet", "🐾 A pet"]], "team")], ex: [["Quiz team", { kind: "team", n: 5 }], ["Garage band", { kind: "band", n: 5 }], ["Start-up", { kind: "biz", n: 6 }], ["User name", { kind: "user", n: 6 }], ["Puppy", { kind: "pet", n: 8 }]], use: ["Vote: everybody locks one name, then draw again.", "Before you use a business name, check that nobody else owns it."],
			make: function (r, o) { var d = D(), k = o.kind, t, s = ""; if (k === "band") t = chance(r, 0.35) ? cap(pick(r, d.noun)) + " " + pick(r, d.bandB) : (chance(r, 0.5) ? "The " : "") + pick(r, d.bandA) + " " + pick(r, d.bandB); else if (k === "biz") { var a = pick(r, d.bizA), b = pick(r, d.bizB); t = chance(r, 0.4) ? a + b.toLowerCase() : a + " " + b; } else if (k === "user") t = cap(pick(r, d.adj)) + cap(pick(r, pics()).w) + (chance(r, 0.7) ? R.intIn(r, 2, 999) : ""); else if (k === "pet") t = pick(r, d.petN); else t = pick(r, d.teamA) + " " + pick(r, d.teamB); return { k: "word", t: t, s: s }; } },
		/* people */
		{ id: "teams", icon: "👥", name: "Team maker", group: "Groups", about: "Fair teams from a list, balanced by skill if you like.", special: "teams", n: [1, 1],
			opts: [A("list", "People, one per line (add a skill number: Ann 4)", PEOPLE, PEOPLE), S("by", "Split into", [["n", "This many teams"], ["s", "This many people per team"]], "n"), N("num", "Number", 2, 1, 100), B("bal", "Balance by skill number"), B("cap", "Pick a captain")],
			ex: [["2 teams", { by: "n", num: 2 }], ["Groups of 3", { by: "s", num: 3 }], ["Pairs", { by: "s", num: 2 }], ["4 teams with captains", { by: "n", num: 4, cap: true }], ["Balanced by skill", { list: "Ann 5\nBen 3\nChloe 4\nDev 2\nElla 5\nFinn 1\nGrace 3\nHugo 4", num: 2, bal: true }]], use: ["Classroom groups without the arguing.", "Give strong players a 5 and beginners a 1, then tick Balance."],
			one: function (r, o) { var p = parsePeople(o.list), d = D(); if (p.length < 2) return { err: "Type at least two names." }; var k = o.by === "s" ? Math.max(1, Math.ceil(p.length / int(o.num, 2, 1, 100))) : int(o.num, 2, 1, 100); var note = ""; if (k > p.length) { k = p.length; note = "There are only " + p.length + " people, so that is " + p.length + " teams of one."; } var tt = teams(r, p, k, !!o.bal), A2 = R.shuffle(r, d.teamA), B2 = R.shuffle(r, d.teamB); return { note: note, teams: tt.map(function (t, i) { return { name: k <= 30 ? A2[i] + " " + B2[i] : "Team " + (i + 1), hue: Math.round(i * 360 / k + 20) % 360, p: t.map(function (x) { return x.n; }), sum: t.reduce(function (s, x) { return s + x.w; }, 0), cap: o.cap ? R.below(r, t.length) : -1 }; }), skill: !!o.bal }; } },
		{ id: "wheel", icon: "🎡", name: "Spin the wheel", group: "Groups", about: "A wheel with your own choices. Give a choice a bigger slice with x2.", special: "wheel", n: [1, 1],
			opts: [A("list", "Choices, one per line (Pizza x3 = a slice three times as big)", "Pizza\nTacos\nSushi\nSalad\nBurgers\nLeftovers", "Pizza\nTacos"), B("rm", "Take the winner off the wheel")], ex: [["Dinner", { list: "Pizza\nTacos\nSushi\nSalad\nBurgers\nLeftovers" }], ["Yes or no", { list: "Yes\nNo\nYes\nNo\nYes\nNo" }], ["Who starts?", { list: PEOPLE }], ["Chores", { list: "Dishes\nVacuum\nTrash\nLaundry\nDay off", rm: true }], ["Raffle with extra tickets", { list: "Ann x3\nBen\nChloe x2\nDev\nElla" }]], use: ["Put it on the big screen with Fill window.", "The winner is drawn first, fairly; the wheel then turns to it."],
			one: function (r, o) { var a = parseWheel(o.list); if (a.length < 2) return { err: "Type at least two choices." }; var s = spin(r, a); return { items: a, i: s.i, frac: s.frac, share: s.share }; } },
		{ id: "gifts", icon: "🎁", name: "Gift exchange (Secret Santa)", group: "Groups", about: "Who gives to whom. Nobody draws themselves, partners can be kept apart.", special: "gifts", n: [1, 1],
			opts: [A("list", "People, one per line", PEOPLE, PEOPLE), A("apart", "Must not draw each other (optional, one pair per line: Ann + Ben)", "", "Ann + Ben")], ex: [["8 friends", { list: PEOPLE, apart: "" }], ["With a couple kept apart", { list: PEOPLE, apart: "Ann + Ben" }]], use: ["Press a card to see one name, press again to hide it, then pass the phone on.", "Everybody is in one big ring, so the unwrapping can go round the table."],
			one: function (r, o) { var a = lines(o.list), seen = {}, dup = a.filter(function (x) { var y = seen[x]; seen[x] = 1; return y; }); if (a.length < 3) return { err: "Type at least three names." }; if (dup.length) return { err: "Two people are called " + dup[0] + ": add an initial so they can be told apart." }; var ap = String(o.apart || "").split("\n").map(function (x) { return x.split("+").map(function (y) { return y.trim(); }); }).filter(function (p) { return p.length === 2 && p[0] && p[1]; }), miss = [].concat.apply([], ap).filter(function (x) { return a.indexOf(x) < 0; }); if (miss.length) return { err: "“" + miss[0] + "” is not in the list of people: spell it the same way." }; var g = gifts(r, a, ap); return g ? { pairs: g } : { err: "No draw keeps all of those people apart. Remove a pair and try again." }; } },
		{ id: "yesno", icon: "🎱", name: "Yes or no", group: "Groups", about: "A quick answer when you cannot decide.", n: [1, 1], opts: [T("q", "Your question (optional)", "", "Should I order pizza?", 120), S("mode", "Answers", [["yn", "Only yes or no"], ["ball", "With a maybe"]], "ball")], ex: [["Straight answer", { mode: "yn" }], ["Mysterious answer", { mode: "ball" }]], use: ["If the answer disappoints you, you already knew what you wanted."],
			make: function (r, o) { var b = D().ball, k = o.mode === "yn" ? pick(r, ["yes", "no"]) : pick(r, ["yes", "yes", "no", "no", "maybe"]); return { k: "ball", t: o.mode === "yn" ? cap(k) : pick(r, b[k]), tone: k }; } },
		/* ideas */
		{ id: "questions", icon: "💬", name: "Conversation questions", group: "Ideas", about: "Ice breakers, would you rather, truth or dare. All family-friendly.", n: [1, 20], opts: [S("kind", "Kind", [["ice", "Ice breakers"], ["wyr", "Would you rather"], ["truth", "Truth"], ["dare", "Dare"], ["td", "Truth or dare"]], "ice")], ex: [["Ice breaker for a meeting", { kind: "ice", n: 1 }], ["Would you rather", { kind: "wyr", n: 1 }], ["Truth or dare", { kind: "td", n: 1 }], ["10 questions for a date", { kind: "ice", n: 10 }]], use: ["One question, one minute each, no phones.", "Whoever asked has to answer too."],
			size: function (o) { var d = D(); return o.kind === "wyr" ? 200 : o.kind === "truth" ? d.truth.length : o.kind === "dare" ? d.dare.length : o.kind === "td" ? d.truth.length + d.dare.length : d.ice.length; },
			make: function (r, o) { var d = D(), k = o.kind; if (k === "td") k = pick(r, ["truth", "dare"]); if (k === "wyr") { var i = R.below(r, d.wyr.length / 2) * 2, a = d.wyr[i], b = d.wyr[i + 1]; if (chance(r, 0.5)) { var t = a; a = b; b = t; } return { k: "wyr", t: "Would you rather " + a + " or " + b + "?", a: a, b: b, key: "w" + i }; } return { k: "quote", t: pick(r, d[k]), s: k === "truth" ? "Truth" : k === "dare" ? "Dare" : "" }; } },
		{ id: "story", icon: "📚", name: "Writing prompts", group: "Ideas", about: "A hero, a place, a problem and a rule that makes it harder.", n: [1, 10], opts: [B("twist", "Add a rule", true), N("must", "Words that must appear", 3, 0, 10)], ex: [["Classic prompt", { twist: false, must: 0, n: 1 }], ["The full challenge", { twist: true, must: 5, n: 1 }], ["Choose from 3", { twist: true, must: 3, n: 3 }]], use: ["Set the timer to ten minutes and do not stop writing.", "Lock nothing and accept the first one: that is the exercise."], timer: 600,
			make: function (r, o) { var d = D(), w = R.shuffle(r, wordPool("noun")).slice(0, int(o.must, 3, 0, 10)).map(function (x) { return x.w; }), c = pick(r, d.stChar), p = pick(r, d.stPlace), q = pick(r, d.stProb), t = o.twist ? pick(r, d.stTwist) : ""; return { k: "story", t: cap(c) + ", in " + p + ", " + q + "." + (t ? " Rule: " + t : "") + (w.length ? " Must include: " + w.join(", ") + "." : ""), parts: [["🧑", "Who", cap(c)], ["📍", "Where", cap(p)], ["⚡", "What happens", cap(q)]].concat(t ? [["🎭", "Rule", t]] : [], w.length ? [["📝", "Must appear", w.join(", ")]] : []) }; } },
		{ id: "drawing", icon: "🖍️", name: "Drawing ideas", group: "Ideas", about: "Who, doing what, in which style.", n: [3, 20], opts: [B("style", "Add a challenge", true)], ex: [["Warm-up", { style: false, n: 3 }], ["One hard challenge", { style: true, n: 1 }]], use: ["One minute per drawing, then guess each other's.", "Draw it straight away in MES Draw (mes.fm/draw)."], timer: 60,
			make: function (r, o) { var d = D(), w = pick(r, d.drWho), a = pick(r, d.drAct); return { k: "quote", t: cap(w) + " " + a, s: o.style ? pick(r, d.drStyle) : "" }; } },
		{ id: "charades", icon: "🎭", name: "Charades and Pictionary", group: "Ideas", about: "Words to act or draw, from easy to hard, with a timer.", n: [1, 10], opts: [S("lvl", "Level", [["easy", "Easy (children)"], ["medium", "Medium"], ["hard", "Hard"]], "easy")], ex: [["Children", { lvl: "easy", n: 1 }], ["Family evening", { lvl: "medium", n: 1 }], ["Impossible", { lvl: "hard", n: 1 }]], use: ["No sounds, no letters, one minute per word.", "Fill window makes the word readable across the room."], timer: 60,
			size: function (o) { return D().char[o.lvl || "easy"].length; }, make: function (r, o) { return { k: "quote", t: cap(pick(r, D().char[o.lvl] || D().char.easy)) }; } },
		{ id: "todo", icon: "🧭", name: "Things to do when bored", group: "Ideas", about: "Small adventures, indoors, outdoors or with friends.", n: [3, 10], opts: [S("where", "Where", [["any", "Anywhere"], ["Indoors", "Indoors"], ["Outdoors", "Outdoors"], ["With friends", "With friends"]], "any")], ex: [["Rainy day", { where: "Indoors", n: 3 }], ["Free afternoon", { where: "Outdoors", n: 3 }], ["Friends are here", { where: "With friends", n: 3 }]], use: ["Do the first one you do not hate within five minutes."],
			size: function (o) { var t = D().todo; return t[o.where] ? t[o.where].length : 45; }, make: function (r, o) { var t = D().todo, k = t[o.where] ? o.where : pick(r, Object.keys(t)); return { k: "quote", t: pick(r, t[k]), s: k }; } },
		{ id: "food", icon: "🍽️", name: "What should I eat?", group: "Ideas", about: "Quick meals, dinners, dishes from around the world and sweets.", n: [3, 12], opts: [S("kind", "Kind", [["any", "Anything"], ["Quick", "Quick"], ["Dinner", "Dinner"], ["World", "Around the world"], ["Sweet", "Sweet"]], "any")], ex: [["Dinner tonight", { kind: "Dinner", n: 1 }], ["A week of dinners", { kind: "Dinner", n: 7 }], ["Something new", { kind: "World", n: 3 }], ["Dessert", { kind: "Sweet", n: 1 }]], use: ["Cook one country a week.", "Three choices, one veto each, eat what is left."],
			size: function (o) { var t = D().food; return t[o.kind] ? t[o.kind].length : 40; }, make: function (r, o) { var t = D().food, k = t[o.kind] ? o.kind : pick(r, Object.keys(t)), x = pick(r, t[k]), i = x.indexOf(" "); return { k: "pic", e: emo(x.slice(0, i)), t: x.slice(i + 1), s: k === "World" ? "Around the world" : k }; } },
		/* pictures */
		{ id: "colors", icon: "🎨", name: "Random colors", group: "Pictures", about: "Single colors with hex, RGB and HSL codes.", n: [5, 60], opts: [S("mood", "Mood", [["any", "Any of 16.7 million"], ["pastel", "Pastel"], ["bright", "Bright"], ["muted", "Muted"], ["dark", "Dark"]], "any")], ex: [["One color of the day", { mood: "any", n: 1 }], ["Pastels", { mood: "pastel", n: 6 }], ["Dark backgrounds", { mood: "dark", n: 6 }]], use: ["Press a color to copy its code.", "Paint something using only the first three."],
			make: function (r, o) { var c = colourItem(rndColour(r, o.mood)); c.k = "color"; c.t = c.hex; c.s = c.name; return c; } },
		{ id: "palettes", icon: "🌈", name: "Color palettes", group: "Pictures", about: "Five colors that go together, for a page, a room or a painting.", n: [4, 20], opts: [S("sch", "Rule", [["any", "Any rule"], ["analogous", "Neighbours"], ["complementary", "Opposites"], ["triadic", "Three-way"], ["split", "Split opposites"], ["mono", "One color"]], "any"), S("mood", "Mood", [["any", "Any"], ["pastel", "Pastel"], ["bright", "Bright"], ["muted", "Muted"], ["dark", "Dark"]], "any")], ex: [["Calm website", { sch: "analogous", mood: "muted", n: 3 }], ["Loud poster", { sch: "complementary", mood: "bright", n: 3 }], ["One color, five shades", { sch: "mono", mood: "any", n: 3 }]], use: ["Use the lightest for the background and the darkest for text.", "Lock a palette you like and keep drawing."],
			make: function (r, o) { var sc = SCHEMES[o.sch] ? o.sch : pick(r, Object.keys(SCHEMES)), h = R.below(r, 360), m = MOODS[o.mood], cols = SCHEMES[sc].map(function (d, i) { var l = m ? m[1][0] + (m[1][1] - m[1][0]) * i / 4 : 22 + i * 17, s = m ? R.intIn(r, m[0][0], m[0][1]) : R.intIn(r, 40, 85); return colourItem(hsl2rgb((h + d) % 360, s, l)); }); return { k: "pal", t: cols.map(function (c) { return c.hex; }).join(" "), s: { analogous: "Neighbours", complementary: "Opposites", triadic: "Three-way", split: "Split opposites", mono: "One color" }[sc], cols: cols }; } },
		{ id: "art", icon: "🖼️", name: "Random art", group: "Pictures", about: "A new picture every time, free to use, to save as a file.", n: [4, 12], opts: [S("style", "Style", [["any", "Any style"], ["bauhaus", "Shapes"], ["tiles", "Winding tiles"], ["waves", "Hills and sun"], ["bubbles", "Bubbles"], ["rays", "Rays"], ["sprite", "Space invader"]], "any")], ex: [["Wall of 9", { style: "any", n: 9 }], ["Pixel creature", { style: "sprite", n: 4 }], ["Landscape", { style: "waves", n: 1 }]], use: ["Use one as an avatar, a phone background or a book cover.", "Made by this page from scratch: do what you like with them."],
			make: function (r, o) { var k = ART[o.style] ? o.style : pick(r, Object.keys(ART)), p = pal5(r); return { k: "art", t: "Random art (" + k + ")", s: { bauhaus: "Shapes", tiles: "Winding tiles", waves: "Hills and sun", bubbles: "Bubbles", rays: "Rays", sprite: "Space invader" }[k], svg: svg(ART[k](r, p)), key: R.below(r, 4294967296) }; } },
		{ id: "monsters", icon: "👾", name: "Random monsters", group: "Pictures", about: "Friendly monsters, each with a name and a favourite food.", n: [3, 12], opts: [], ex: [["One monster", { n: 1 }], ["A class photo", { n: 12 }]], use: ["Tell its story: where does it live, what is it afraid of?", "Draw it a friend."],
			make: function (r) { var s = svg(monster(r)), n = cap(nonsense(r, 2)), f = pick(r, pics()).w; return { k: "art", t: n, s: "likes " + f, svg: s }; } },
		{ id: "emoji", icon: "😀", name: "Random emoji", group: "Pictures", about: "Pick a mood, or build a story from five pictures.", n: [5, 60], opts: [S("cat", "Kind", [["any", "All kinds"], ["Faces", "Faces"], ["Animals", "Animals"], ["Food", "Food"], ["Activities", "Activities"], ["Travel", "Travel and weather"], ["Objects", "Objects"]], "any")], ex: [["Story dice", { cat: "any", n: 5 }], ["Mood of the day", { cat: "Faces", n: 1 }], ["Guess the film", { cat: "any", n: 3 }]], use: ["Tell a story that uses all of them in order."],
			make: function (r, o) { var e = D().emoji, k = e[o.cat] ? o.cat : pick(r, Object.keys(e)); return { k: "big", t: emo(pick(r, Array.from(e[k]))) }; } },
		/* world */
		{ id: "countries", icon: "🌍", name: "Random countries", group: "World and time", about: "Flag, capital and continent of the 195 UN members and observers.", n: [4, 30], opts: [S("cont", "Continent", [["any", "The whole world"], ["AF", "Africa"], ["AS", "Asia"], ["EU", "Europe"], ["NA", "North America"], ["SA", "South America"], ["OC", "Oceania"]], "any"), B("hide", "Hide the capital (quiz)")], ex: [["Next holiday", { cont: "any", n: 1 }], ["Capital quiz", { cont: "any", hide: true, n: 6 }], ["Europe", { cont: "EU", n: 5 }]], use: ["Cook a dish from the country you draw.", "Quiz: hide the capitals and press a card to check."],
			size: function (o) { return world().filter(function (c) { return !D().cont[o.cont] || c.k === o.cont; }).length; }, make: function (r, o) { var c = pick(r, world().filter(function (x) { return !D().cont[o.cont] || x.k === o.cont; })); return { k: "pic", e: flag(c.c), t: c.n, s: "Capital: " + c.cap, s2: D().cont[c.k], quiz: !!o.hide }; } },
		{ id: "places", icon: "📍", name: "Random place on Earth", group: "World and time", about: "A fair point on the globe, shown on a map.", n: [1, 20], geo: true, opts: [B("land", "On land only", true)], ex: [["Drop a pin on land", { land: true, n: 1 }], ["Anywhere, sea included", { land: false, n: 5 }]], use: ["Look it up in the satellite view: who lives there?", "Without the tick, about 7 of 10 pins land in the sea, just as on the real globe."],
			make: function (r, o, i, ctx) { var g = ctx && ctx.geo, la, lo, c = "", t = 0; do { la = Math.asin(2 * R.unit(r) - 1) * 180 / Math.PI; lo = R.unit(r) * 360 - 180; c = g ? whereIs(g, lo, la) : ""; } while (o.land && g && !c && t++ < 400); la = Math.round(la * 1000) / 1000; lo = Math.round(lo * 1000) / 1000; return { k: "place", t: latlon(la, lo), s: c || (g ? "Sea" : ""), lat: la, lon: lo }; } },
		{ id: "animals", icon: "🦊", name: "Random animals", group: "World and time", about: "An animal and one thing worth knowing about it.", n: [3, 12], opts: [], ex: [["Animal of the day", { n: 1 }], ["Six for a drawing class", { n: 6 }]], use: ["Act it out without a sound.", "Make up a mix of the first two."], size: function () { return D().animals.length; },
			make: function (r) { var p = pick(r, D().animals).split(","); return { k: "pic", e: emo(p[0]), t: p[1], s: p.slice(2).join(",") }; } },
		{ id: "dates", icon: "📅", name: "Random dates", group: "World and time", about: "Days between two dates, weekdays only if you like.", n: [5, 100], opts: [{ k: "from", label: "From", type: "date", d: "2026-01-01" }, { k: "to", label: "To", type: "date", d: "2026-12-31" }, S("days", "Days", [["all", "Every day"], ["wk", "Monday to Friday"], ["we", "Saturday and Sunday"]], "all"), B("sort", "In order")], ex: [["A day in the 1990s", { from: "1990-01-01", to: "1999-12-31", days: "all", n: 1 }], ["Weekends", { days: "we", n: 4 }], ["A day in the last 200 years", { from: "1826-01-01", to: "2026-12-31", days: "all", n: 1 }]], use: ["Look up what happened on the day you draw.", "Spot checks: pick the days nobody can predict."],
			check: function (o) { var a = dayNo(o.from), b = dayNo(o.to); return a == null || b == null ? "Choose two dates." : ""; },
			size: function (o) { var a = dayNo(o.from), b = dayNo(o.to); if (a == null || b == null) return 0; if (a > b) { var t = a; a = b; b = t; } if (o.days !== "wk" && o.days !== "we") return b - a + 1; var c = 0; if (b - a > 800) return 500; for (var i = a; i <= b; i++) { var w = new Date(i * 864e5).getUTCDay(), we = w === 0 || w === 6; if (we === (o.days === "we")) c++; } return c; },
			make: function (r, o) { var a = dayNo(o.from), b = dayNo(o.to), d, w, t = 0; if (a > b) { d = a; a = b; b = d; } do { d = R.intIn(r, a, b); w = new Date(d * 864e5).getUTCDay(); } while (t++ < 500 && ((o.days === "wk" && (w === 0 || w === 6)) || (o.days === "we" && w > 0 && w < 6))); if ((o.days === "wk" && (w === 0 || w === 6)) || (o.days === "we" && w > 0 && w < 6)) return null; var x = new Date(d * 864e5); return { k: "date", t: DAYS[w] + ", " + x.getUTCDate() + " " + MON[x.getUTCMonth()] + " " + x.getUTCFullYear(), s: iso(d), dd: x.getUTCDate(), mm: MON[x.getUTCMonth()].slice(0, 3), yy: x.getUTCFullYear(), wd: DAYS[w], sort: d }; } },
		{ id: "times", icon: "⏰", name: "Random times", group: "World and time", about: "Times of day between two hours, on a clock face.", n: [4, 60], opts: [{ k: "from", label: "From", type: "time", d: "09:00" }, { k: "to", label: "To", type: "time", d: "17:00" }, S("step", "Every", [["1", "1 minute"], ["5", "5 minutes"], ["15", "15 minutes"], ["30", "30 minutes"]], "5"), B("sort", "In order")], ex: [["Learn the clock", { from: "00:00", to: "12:00", step: "5", n: 4 }], ["Breaks in a working day", { from: "09:00", to: "17:00", step: "15", sort: true, n: 3 }]], use: ["Children: read the clock, then check the digits.", "Set surprise reminders during the day."],
			size: function (o) { var x = tm(o); return x.n; }, make: function (r, o) { var x = tm(o), v = (x.a + R.below(r, x.n) * x.st) % 1440, h = Math.floor(v / 60), m = v % 60; return { k: "clock", t: pad(h) + ":" + pad(m), s: (h % 12 || 12) + ":" + pad(m) + (h < 12 ? " a.m." : " p.m."), h: h, m: m, sort: (v - x.a + 1440) % 1440 }; } },
		/* data */
		{ id: "codes", icon: "🔑", name: "Random codes and IDs", group: "Data", about: "Letters and digits of any length, UUIDs, PINs. Made on your device, never put in a link.", secret: true, n: [5, 200], opts: [S("kind", "Kind", [["alnum", "Letters and digits"], ["clear", "Easy to read (no 0 O 1 l I)"], ["hex", "Hexadecimal"], ["pin", "Digits only"], ["sym", "With symbols"], ["uuid", "UUID (version 4)"], ["bin", "Binary"]], "clear"), N("len", "Length", 10, 1, 128)], ex: [["Voucher codes", { kind: "clear", len: 8, n: 10 }], ["PIN", { kind: "pin", len: 6, n: 1 }], ["UUIDs", { kind: "uuid", n: 5 }], ["Long key", { kind: "sym", len: 32, n: 1 }]], use: ["For a password you have to remember, a passphrase is better: mes.fm/password-check makes them."],
			make: function (r, o) { var k = o.kind, s = "", i, n = int(o.len, 10, 1, 128); if (k === "uuid") { var h = ""; for (i = 0; i < 32; i++) h += R.below(r, 16).toString(16); h = h.slice(0, 12) + "4" + h.slice(13, 16) + "89ab"[parseInt(h[16], 16) & 3] + h.slice(17); return { k: "code", t: [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join("-"), bits: 122 }; } var C = { alnum: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789", clear: "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", hex: "0123456789abcdef", pin: "0123456789", sym: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!#$%&*+-=?@_~", bin: "01" }[k] || "0123456789"; for (i = 0; i < n; i++) s += pick(r, C.split("")); return { k: "code", t: s, bits: Math.round(n * Math.log2(C.length)) }; } },
		{ id: "testdata", icon: "🗃️", name: "Test people (CSV)", group: "Data", about: "Invented people for trying out a spreadsheet, an app or a form.", special: "table", n: [10, 500], opts: [S("reg", "Names from", regionChoices, "en")], ex: [["20 rows", { n: 20, reg: "en" }], ["100 rows, all regions", { n: 100, reg: "mix" }]], use: ["The e-mail addresses end in example.com and the phone numbers use 555-01xx: both are reserved, so nobody gets your test mail.", "Save as CSV and open it in Excel."],
			make: function (r, o, i) { var n = D().names, k = n[o.reg] ? o.reg : pick(r, Object.keys(n)), g = R.below(r, 2), f = pick(r, n[k][1 + g]), s = pick(r, n[k][3]), y = R.intIn(r, 1950, 2007), dn = R.intIn(r, dayNo(y + "-01-01"), dayNo(y + "-12-31")), em = (fold(f) + "." + fold(s)).replace(/[^a-z.]/g, "") + R.intIn(r, 1, 99) + "@example.com"; return { k: "row", t: f + " " + s, cells: [i + 1, f, s, em, "555-01" + pad(R.below(r, 100)), iso(dn), R.intIn(r, 1, 299) + " " + pick(r, D().streets) + " Street", pick(r, D().cities)], key: i }; }, head: ["Id", "First name", "Surname", "E-mail", "Phone", "Born", "Street", "City"] }
	];
	function tm(o) { function p(s, d) { var m = /^(\d{1,2}):(\d{2})$/.exec(String(s || "")); return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : d; } var a = p(o.from, 540), b = p(o.to, 1020), st = int(o.step, 5, 1, 60), sp = (b - a + 1440) % 1440; return { a: a, st: st, n: Math.floor(sp / st) + 1 }; }
	/* the tools that already have their own page: shown as tiles too, so the whole suite is in one place */
	var LINKS = [["🔢", "Random numbers", "/random-number-generator", "Any range, no repeats, lottery picks", "Numbers and games"], ["🎲", "Dice roller", "/dice-roller", "d4 to d100, 2d6+3, with the odds", "Numbers and games"], ["🪙", "Coin flip", "/random-number-generator?tab=coin", "1 coin or 1,000", "Numbers and games"], ["🃏", "Playing cards", "/random-number-generator?tab=cards", "Shuffle, draw, deal hands", "Numbers and games"], ["📋", "Pick from a list", "/random-number-generator?tab=list", "Draw winners, shuffle", "Numbers and games"], ["🔐", "Passphrases", "/password-check", "Strong and easy to remember", "Numbers and games"], ["🧑‍🎤", "Avatars", "/avatar", "Design a face", "Numbers and games"]];
	function gen(id) { for (var i = 0; i < G.length; i++) if (G[i].id === id) return G[i]; return null; }
	function choices(op) { return typeof op.c === "function" ? op.c() : op.c; }
	function defaults(g) { var o = { n: g.n[0] }; g.opts.forEach(function (x) { o[x.k] = x.d; }); return o; }
	/* clean options: unknown values fall back to the default */
	function clean(g, o) {
		var d = defaults(g), out = { n: int(o && o.n, d.n, 1, g.n[1]) };
		g.opts.forEach(function (x) { var v = o ? o[x.k] : undefined; if (v === undefined || v === null) v = x.d; if (x.type === "sel" && !choices(x).some(function (c) { return c[0] === String(v); })) v = x.d; if (x.type === "check") v = v === true || v === 1 || v === "1"; if (x.type === "num" && v !== "") v = int(v, x.d === "" ? x.lo : x.d, x.lo, x.hi); if (x.type === "text") v = String(v).slice(0, x.max); if (x.type === "area") v = String(v).slice(0, 20000); out[x.k] = v; });
		return out;
	}
	function newSeed(rng) { var a = "abcdefghijkmnpqrstuvwxyz23456789", s = ""; rng = rng || R.cryptoRng(); for (var i = 0; i < 12; i++) s += a[R.below(rng, 32)]; return s; }
	function keyOf(it) { return it.key != null ? "#" + it.key : it.t; }
	/* one drawing of g with one seed; keep = {place: item} stays. -> {items, short: true when the list is too small} or {one: ...} or {err} */
	function draw(g, o, rng, keep, ctx) {
		if (g.one) { var x = g.one(rng, o, ctx); return x.err ? { err: x.err } : { one: x }; }
		var bad = g.check && g.check(o); if (bad) return { err: bad };
		var size = g.size ? g.size(o) : 1e9; if (!size) return { err: "Nothing fits those options. Loosen them a little." };
		var n = g.dup ? o.n : Math.min(o.n, size), used = {}, out = [], i, it, t; keep = keep || {};
		Object.keys(keep).forEach(function (k) { if (+k < n) used[keyOf(keep[k])] = 1; });
		for (i = 0; i < n; i++) {
			if (keep[i]) { out.push(keep[i]); continue; }
			t = 0; do { it = g.make(rng, o, i, ctx); } while (it && !g.dup && used[keyOf(it)] && t++ < 3000);
			if (!it) return { err: "Nothing fits those options. Loosen them a little." };
			if (!g.dup && used[keyOf(it)]) break;
			used[keyOf(it)] = 1; out.push(it);
		}
		if (o.sort && !Object.keys(keep).length) out.sort(function (a, b) { return a.sort - b.sort; });
		return { items: out, short: out.length < o.n };
	}
	/* replay steps [{s, k}] -> the final result (what a link holds) */
	function run(id, opts, steps, ctx) {
		var g = gen(id); if (!g) return { err: "Unknown generator." };
		var o = clean(g, opts), prev = null, res = null;
		(steps || []).slice(0, 40).forEach(function (st) { var keep = {}; if (prev) (st.k || []).forEach(function (i) { if (prev[i]) keep[i] = prev[i]; }); res = draw(g, o, R.seeded(id + "|" + st.s), keep, ctx); prev = res.items || null; });
		return res || { err: "No draw yet." };
	}
	/* link text: options that differ from the defaults, then steps "seed.0.3~seed2"; the private lists stay out unless withList */
	function encode(id, opts, steps, withList) {
		var g = gen(id), o = clean(g, opts), d = defaults(g), p = ["g=" + id]; if (o.n !== d.n) p.push("n=" + o.n);
		g.opts.forEach(function (x) { if (o[x.k] === d[x.k] || x.priv || (x.k === "q")) return; p.push("o_" + x.k + "=" + encodeURIComponent(o[x.k] === true ? 1 : o[x.k] === false ? 0 : o[x.k])); });
		if (steps && steps.length && !g.secret) p.push("s=" + steps.map(function (s) { return [s.s].concat(s.k || []).join("."); }).join("~"));
		var h = ""; if (withList) { var pr = {}; g.opts.forEach(function (x) { if (x.priv && o[x.k] !== d[x.k]) pr[x.k] = o[x.k]; }); if (Object.keys(pr).length) h = "#l=" + encodeURIComponent(JSON.stringify(pr)); }
		return "?" + p.join("&") + h;
	}
	function decode(search, hash) {
		var q = new URLSearchParams(search || ""), g = gen(q.get("g") || ""); if (!g) return null;
		var o = {}; if (q.get("n")) o.n = q.get("n"); q.forEach(function (v, k) { if (/^o_/.test(k)) { var x = g.opts.filter(function (y) { return y.k === k.slice(2); })[0]; if (x && !x.priv) o[k.slice(2)] = v; } });
		var m = /[#&]l=([^&]+)/.exec(hash || ""); if (m) try { var pr = JSON.parse(decodeURIComponent(m[1])); g.opts.forEach(function (x) { if (x.priv && typeof pr[x.k] === "string") o[x.k] = pr[x.k]; }); } catch (e) { /* a broken link: use the page's own list */ }
		var steps = (q.get("s") || "").split("~").filter(function (s) { return /^[a-z0-9]{4,20}(\.\d{1,3})*$/.test(s); }).slice(0, 40).map(function (s) { var p = s.split("."); return { s: p[0], k: p.slice(1).map(Number) }; });
		return { id: g.id, o: clean(g, o), steps: g.secret ? [] : steps };
	}
	function csv(rows) { return rows.map(function (r) { return r.map(function (c) { c = String(c == null ? "" : c); return /[",\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join(","); }).join("\r\n") + "\r\n"; }
	function textOf(id, res, o) {
		var g = gen(id), x = res && res.one; if (!res || res.err) return "";
		if (x && x.teams) return x.teams.map(function (t) { return t.name + ": " + t.p.map(function (n, i) { return i === t.cap ? n + " (captain)" : n; }).join(", "); }).join("\n");
		if (x && x.pairs) return x.pairs.map(function (p) { return p[0] + " gives to " + p[1]; }).join("\n");
		if (x && x.items) return x.items[x.i].n;
		if (g.special === "table") return csv([g.head].concat(res.items.map(function (i) { return i.cells; })));
		return res.items.map(function (i) { return i.k === "pic" ? i.e + " " + i.t : i.k === "word" && i.s && g.id === "madeup" ? i.t + " (" + i.s + ")" : i.k === "quote" && i.s && g.id === "drawing" ? i.t + ", " + i.s : i.t; }).join("\n");
	}
	var API = { G: G, LINKS: LINKS, gen: gen, defaults: defaults, clean: clean, choices: choices, run: run, draw: draw, encode: encode, decode: decode, newSeed: newSeed, textOf: textOf, csv: csv, teams: teams, gifts: gifts, spin: spin, parsePeople: parsePeople, parseWheel: parseWheel, words: words, wordPool: wordPool, pics: pics, nonsense: nonsense, syllables: syllables, contrast: contrast, inkOn: inkOn, hsl2rgb: hsl2rgb, rgb2hsl: rgb2hsl, hex: hex, colourItem: colourItem, whereIs: whereIs, readGeo: readGeo, world: world, flag: flag, dayNo: dayNo, tm: tm };
	root.MESRG = API;
	if (isNode) module.exports = API;
})(typeof window !== "undefined" ? window : globalThis);

/* MES Random Generators: the word lists (all written for this page). Lists are strings split on spaces or "|" to keep the file small. */
(function (root) {
	"use strict";
	function w(s) { return s.trim().split(/\s+/); }
	function l(s) { return s.trim().split(/\s*\|\s*/); }
	var D = {};

	/* ---------- words ---------- */
	/* things with a picture: emoji word */
	D.pic = w("🍎apple 🐜ant 🎨art 👶baby 🎒backpack 🥓bacon 🎈balloon 🍌banana 🏦bank 🏀basketball 🦇bat 🛁bath 🔋battery 🏖beach 🐻bear 🛏bed 🐝bee 🔔bell 🚲bicycle 🐦bird 🎂birthday ⛵boat 🦴bone 📖book 🥾boot 🍾bottle 🏹bow 🥣bowl 🎁gift 🧠brain 🍞bread 🌉bridge 💼briefcase 🥦broccoli 🧹broom 🐛bug 🚌bus 🦋butterfly 🧈butter 🌵cactus 🍰cake 📷camera 🏕camp 🕯candle 🍬candy 🚗car 🥕carrot 🏰castle 🐱cat ⛓chain 🪑chair 🧀cheese 🍒cherry ♟chess 🍫chocolate 🎄tree ⛪church 🎬cinema 🎪circus 🤡clown ☁cloud 🧥coat ☕coffee 🪙coin 🧭compass 💻computer 🍪cookie 🌽corn 🛋couch 🐄cow 🦀crab 🐊crocodile 👑crown 💃dance 🦌deer 💎diamond 🎲dice 🐶dog 🐬dolphin 🍩doughnut 🚪door 🐉dragon 👗dress 🥁drum 🦆duck 🦅eagle 👂ear 🌍earth 🥚egg 🐘elephant ✉envelope 👁eye 🏭factory 🪶feather 🎡fair 🔥fire 🚒firetruck 🎆fireworks 🐟fish 🎣fishing 🏴flag 🔦flashlight 🌸flower 🪰fly 🌫fog 🦶foot 🏈football 🌲forest ⛲fountain 🦊fox 🖼frame 🐸frog 🍇grape 🗑garbage 🧄garlic 💍ring 👻ghost 🦒giraffe 👓glasses 🌐globe 🧤glove 🐐goat 🏆trophy 🦍gorilla 🎸guitar 🔨hammer 🐹hamster ✋hand 🎩hat 🎧headphones ❤heart 🦔hedgehog 🚁helicopter 🦛hippo 🍯honey 🐎horse 🏥hospital 🌭hotdog 🏨hotel ⏳hourglass 🏠house 🧊ice 🏝island 👖jeans 🕹joystick 🧃juice 🦘kangaroo 🔑key ⌨keyboard 🪁kite 🥝kiwi 🔪knife 🐨koala 🪜ladder 💡lamp 🍃leaf 🍋lemon 🐆leopard 📚library 🦁lion 👄lips 🦎lizard 🔒lock 🍭lollipop 🧲magnet 🗺map 🎭mask 🏅medal 🍈melon 🎤microphone 🔬microscope 🥛milk 🪞mirror 💰money 🐒monkey 🌕moon 🦟mosquito 🏍motorcycle ⛰mountain 🐭mouse 🍄mushroom 🎵music 💅nail 🏞park 🗞newspaper 👃nose 📓notebook 🥜nut 🌊ocean 🐙octopus 🫒olive 🧅onion 🍊orange 🦦otter 🦉owl 🐂ox 📦package 🎨paint 🌴palm 🥞pancake 🐼panda 🪂parachute 🦜parrot 🍝pasta 🐾paw 🍑peach 🦚peacock 🍐pear 🖊pen ✏pencil 🐧penguin 🌶pepper 🎹piano 🐷pig 💊pill 📌pin 🍍pineapple 🍕pizza ✈airplane 🪐planet 🌱plant 🍽plate 🍿popcorn 🥔potato 🎃pumpkin 👛purse 🧩puzzle 🐰rabbit 🦝raccoon 📻radio 🌧rain 🌈rainbow 🐀rat 🍚rice 🤖robot 🚀rocket 🌹rose 🧂salt 🥪sandwich 🎷saxophone 🧣scarf 🏫school ✂scissors 🦂scorpion 🦭seal 🦈shark 🐑sheep 🐚shell 🚢ship 👕shirt 👞shoe 🛒cart 🚿shower 🦐shrimp 🛹skateboard 🎿ski 💀skeleton 🦨skunk 🛷sled 🐌snail 🐍snake ❄snow ⛄snowman 🧼soap ⚽soccer 🧦sock 🥄spoon 🕷spider 🐿squirrel ⭐star 🗽statue 🍓strawberry 🚇subway ☀sun 🌻sunflower 🌅sunrise 🏄surfing 🍣sushi 🦢swan ⚔sword 💉syringe 🌮taco 🚕taxi 🍵tea 🧸teddy 📞telephone 🔭telescope 📺television 🎾tennis ⛺tent 🧵thread 🎟ticket 🐅tiger 🧻tissue 🚽toilet 🍅tomato 🦷tooth 🌪tornado 🔧wrench 🚜tractor 🚦signal 🚂train 🧰toolbox 🎺trumpet 🌷tulip 🦃turkey 🐢turtle ☂umbrella 🦄unicorn 🎻violin 🌋volcano 🏐volleyball 🧇waffle ⌚watch 💧water 🍉watermelon 🐋whale 🛞wheel 💨wind 🪟window 🍷wine 🐺wolf 🧶yarn 🧘yoga 🦓zebra");
	/* nouns without a picture */
	D.noun = w("actor adventure advice afternoon agency agreement airport alarm album alley alphabet anchor angle answer apartment argument army arrival article atlas attic audience author autumn avenue award balcony ballet band banner bargain barrel basement basket battle beam beauty belief bench benefit beginning blanket blizzard board bonus border breakfast breath breeze brick brother brush bubble budget builder bundle button cabin cable calendar canal canvas captain carpet category cave ceiling century ceremony champion chance chapter charm chest childhood choice choir citizen city classroom climate clinic closet coach coast collar colony comedy comfort community contest conversation corner costume cottage cousin crane creature crowd culture curiosity curtain custom daughter dawn deadline debate decision delay desert desk dessert detail detective dialogue dictionary dinner direction discovery distance ditch document dome dream driveway drawer dust echo editor effort election elevator empire energy engine engineer error escape evening event evidence exam example exercise exhibit exit experiment expert explorer fabric fairness fame family farm fashion festival fever field fiddle film finger finish flame flavor flood floor folder forecast fork formula fortune fragment freedom freezer friend friendship furniture future galaxy gallery garage garden gate gear generation giant glacier goal gossip gravity grocery guard guest guide habit hallway harbor harvest headline health hedge helmet hero highway hill history hobby holiday honesty hook horizon host humor hunger idea illusion imagination impulse income industry injury insect instrument invention invitation iron item jacket jar jewel job joke journal journey judge jungle jury justice kettle kingdom kitchen knee knight knot knowledge label laboratory lake language laughter laundry law lawyer leader league lecture legend lesson letter lever limit liquid list logic luck luggage lunch machine magazine magic maker manager marble market marriage match material meadow meal measure mechanic melody member memory menu message metal method midnight mill mind mineral minute miracle mission mistake model moment monster month mood morning mother motion motor movement movie muscle museum mystery myth nation nature neck neighbor nephew nerve nest network niece night noise north novel nurse oath object office opinion orchard orchestra order origin outfit oven owner page pair palace panel paper parade parcel parent partner party passage passenger pattern pause peace pebble people performance perfume permission person phase photograph phrase picnic picture pillow pilot pioneer pipe pirate place plan plaster platform player pleasure plot pocket poem poet point policy pond pool porch portrait position possibility postcard pottery power practice president price prince princess principle prize problem process product professor profit program project promise proof property puddle pupil purpose quarter queen question quilt quiz race railway reason receipt recipe record reflection region relief reminder report request rescue reservoir resident restaurant result reward rhythm riddle river road roof room root rope routine rumor sailor salad sale sample sand satellite scale scene schedule science scientist score screen script sculpture season seat secret seed sense sentence series service shadow shape shelf shelter shield shock shop shore shoulder sign silence silver singer sister size sketch skill sleep slope smell smile smoke society soldier solution song sound soup south space spark speech speed spell spice spirit sport spring square stable stadium staff stage staircase stamp station steam steel step stomach stone store storm story stranger strategy stream street strength string student studio success sugar suitcase summer sunlight surface surprise survey swing switch symbol system table tailor talent target task taste teacher team temper temple tension theater theory thought throat throne thumb thunder tide timber time tongue topic torch tourist towel tower town toy trade tradition traffic trail treasure treat tribe trick trip trouble truth tunnel twin uncle uniform universe university vacation valley value van vase vault vegetable vehicle velvet verse victory video view village visitor voice volume vote voyage wagon waiter wall wallet warehouse warning wave wealth weather wedding week weekend weight west whisper whistle width wilderness winner winter wisdom wish witness wonder wood workshop world writer year yard zipper zone");
	D.verb = w("accept admire admit advise agree allow announce answer apologize applaud argue arrange arrive ask attach attack attempt bake balance bark bathe beg begin behave believe bend bite blink blow blush boil borrow bounce bow brag break breathe bring brush build bump burn bury buy calculate call camp care carry carve catch celebrate challenge change chase chat cheer chew choose chop clap clean climb close collect comb come compare complain complete confess connect consider continue cook copy correct cough count cover crash crawl create cross cry cut dance dare decide decorate deliver describe design dig discover discuss dive divide doubt drag draw dream dress drift drink drive drop earn eat encourage enjoy enter escape examine exercise explain explore fail fall feed feel fetch fight fill find finish fix float fly fold follow forget forgive freeze frown gallop gather gaze giggle give glow glue grab greet grin grow guard guess guide hang happen hatch hate heal hear help hide hike hit hold hop hope hover hug hum hunt hurry imagine improve include increase inform invent invite itch jog join joke juggle jump keep kick kneel knit knock know land laugh launch lead lean leap learn leave lend lift like listen live look lose love march mark measure meet melt mend mix move mumble need nod notice obey observe offer open order organize pack paddle paint park pass pause pay peel peek perform phone pick plant play plead point polish pour practice praise predict prepare pretend prevent promise protect pull push question race rake reach read realize receive recognize record recycle refuse relax remember remind repair repeat replace reply rescue rest return ride ring rinse rise roar roll row rub ruin run rush sail save scatter scold scrape scratch scream search sell send serve sew shake share shave shine shiver shout show shrink shrug sigh sing sink sit skate sketch skip sleep slice slide slip smash smell smile snap sneak sneeze sniff snore soak solve sort speak spell spill spin splash split squeeze stack stand stare start stay steer stir stop stretch study subtract succeed suggest surprise swallow swap sway sweat sweep swim swing taste teach tease tell test thank think throw tickle tie tiptoe toast touch trace trade train translate trap travel tremble trim trip trust try tug tumble turn twist type understand unfold unlock untie unwrap use vanish visit wait wake walk wander warn wash waste wave weave weigh whisper whistle win wink wipe wish wobble wonder work worry wrap wrestle write yawn yell");
	D.adj = w("able absent absurd active adorable agile alert amazing ancient angry anxious artistic awake awful awkward bald basic beautiful bewildered big bitter blank blunt bold bored bouncy brave breezy brief bright brilliant broad broken bubbly bumpy busy calm careful careless cautious charming cheap cheerful chilly chubby classic clean clear clever cloudy clumsy cold colorful comfortable common complex confident confused cool cozy crazy creamy crisp crooked crowded cruel crunchy curious curly damp dangerous daring dark dazzling dear deep delicate delicious dense different difficult dim dirty distant dizzy dramatic dry dull dusty eager early easy elastic elegant empty endless energetic enormous equal excellent excited exotic expensive fair faint faithful false famous fancy fast favorite fearless fierce final fine firm flat flexible fluffy foggy foolish fragile frantic free fresh friendly frosty frozen full funny fuzzy generous gentle giant gifted gigantic glad gleaming gloomy glorious golden good graceful grand grateful greasy greedy grumpy guilty hairy handsome handy happy hard harmless harsh healthy heavy helpful hidden high hilarious hollow honest hopeful horrible hot huge humble hungry icy ideal idle imaginary impatient important impossible incredible innocent invisible itchy jealous jolly joyful juicy jumpy kind large late lazy light little lively lonely long loose loud lovely loyal lucky lumpy mad magical magnificent massive mature mean mellow messy mighty mild modern modest moist muddy mysterious narrow nasty natural naughty neat nervous new nice noisy normal nosy numb odd old open ordinary outstanding pale patient peaceful perfect playful pleasant plain plump polite poor popular powerful precious pretty prickly proud pure puzzled quaint quick quiet quirky radiant rapid rare raw ready real reckless reliable restless rich ripe rough round rude rusty sad safe salty scary scruffy secret selfish sensible serious shaggy shallow sharp shiny short shy silent silky silly simple sincere skinny sleepy slender slim slippery slow small smart smooth sneaky soft solid sore sour sparkling special spicy spiky splendid spooky spotless square squeaky stale steady steep sticky stiff stormy strange strict strong stubborn sturdy stylish sudden sunny super sweet swift talented tall tame tasty tender tense terrible thick thin thirsty thoughtful tidy tight tiny tired tough tricky true ugly unique unlucky unusual upset useful vague vast velvety vivid warm wavy weak wealthy weary weird wet whimsical whole wicked wide wild wise witty wobbly wonderful wooden worried young yummy zany zesty");
	D.adv = w("absently almost angrily awkwardly badly boldly bravely briefly brightly calmly carefully cheerfully clearly cleverly clumsily daily eagerly early easily elegantly exactly faithfully finally fondly foolishly frequently gently gladly gracefully greedily happily hastily honestly hungrily innocently kindly lazily loudly madly merrily neatly nervously noisily often openly patiently perfectly playfully politely proudly quickly quietly rapidly rarely really recklessly sadly secretly seldom shyly silently slowly smoothly softly sometimes soon suddenly surprisingly sweetly swiftly tenderly tightly together truly unexpectedly warmly weakly wildly wisely yesterday");
	/* past tense, for sentences: with an object / without */
	D.vtd = w("admired borrowed built carried chased cleaned collected counted decorated discovered dropped fixed followed found hid ignored invented juggled kicked launched licked lifted lost measured painted photographed polished protected rescued sketched sold squeezed stole studied swallowed tickled traded unwrapped washed wrapped");
	D.vid = w("arrived cheered danced dreamed drifted floated giggled hesitated jumped laughed marched napped paused relaxed sang skated slept smiled sneezed stumbled trembled vanished waited waved whistled winked wobbled yawned");
	D.who = l("the teacher|my neighbor|a tired pilot|the old sailor|our librarian|a famous chef|the mayor|two twins|the baker|a polite robot|the detective|my grandmother|a lost tourist|the drummer|a sleepy giant|the goalkeeper|an astronaut|the mail carrier|a nervous wizard|the bus driver|a clever fox|the penguin|a young inventor|the orchestra|an owl|the dentist|a friendly ghost|the painter");
	D.where = l("in the attic|under the bridge|on the moon|at the train station|behind the bakery|in the middle of the night|beside the river|on the roof|at the zoo|inside a teapot|during the storm|at the end of the street|in a crowded elevator|on a tiny island|before breakfast|near the lighthouse|in the school gym|at the bottom of the sea|on the last day of summer|between two mountains");
	D.why = l("because nobody was looking|while everyone else slept|and nobody noticed|just to prove a point|for the third time that week|without saying a word|and then asked for a sandwich|while it rained|although it was closed|and the crowd went wild|before the music stopped|as if it were normal");

	/* ---------- names: region -> [girls, boys, surnames] ---------- */
	D.names = {
		en: ["English", w("Alice Amelia Audrey Ava Beatrice Charlotte Chloe Clara Daisy Eleanor Emily Emma Esther Evelyn Florence Grace Hannah Hazel Isla Ivy Jane Julia Lily Lucy Mabel Margaret Matilda Molly Nora Olivia Pearl Phoebe Rose Ruby Sophie Violet"), w("Adam Alfred Arthur Benjamin Charles Daniel Edward Elliot Ethan Felix Finn Frederick George Harry Henry Hugo Isaac Jack Jacob James Jasper Leo Liam Louis Lucas Miles Nathan Noah Oliver Oscar Owen Samuel Simon Theodore Thomas William"), w("Adams Bailey Baker Barnes Bennett Brooks Carter Chapman Clarke Collins Cooper Davies Edwards Ellis Fisher Foster Graham Gray Harris Hughes Hunter Jenkins Kelly Knight Lawson Marshall Mason Mills Morgan Palmer Parker Reed Shaw Spencer Turner Walker Watson Wells Wood Wright")],
		es: ["Spanish", w("Adriana Alba Alejandra Ana Camila Carmen Clara Daniela Elena Gabriela Isabel Jimena Laura Lucía Marina Marta Natalia Paula Sofía Valentina"), w("Adrián Alejandro Álvaro Andrés Carlos Diego Emilio Enrique Fernando Gonzalo Hugo Javier Joaquín Jorge Luis Manuel Mateo Miguel Pablo Rafael"), w("Álvarez Castillo Castro Díaz Fernández Flores García Gómez González Hernández Herrera Jiménez López Martínez Mendoza Morales Navarro Ortega Pérez Ramírez Reyes Rivera Rodríguez Romero Ruiz Sánchez Torres Vargas")],
		fr: ["French", w("Adèle Agathe Alice Amélie Camille Céline Chloé Claire Élise Emma Inès Jeanne Juliette Léa Louise Manon Margaux Mathilde Noémie Zoé"), w("Adrien Antoine Arthur Baptiste Clément Étienne Gabriel Hugo Jules Julien Laurent Léon Louis Lucas Mathieu Maxime Nicolas Paul Théo Victor"), w("Bernard Blanc Bonnet Chevalier David Dubois Dupont Durand Fontaine Fournier Garnier Girard Laurent Lambert Lefebvre Leroy Martin Mercier Michel Moreau Morel Petit Renard Rousseau Roux Simon")],
		de: ["German", w("Anna Clara Elke Emma Franziska Greta Hanna Heidi Ida Ingrid Johanna Julia Katharina Klara Lena Lina Marlene Mia Sabine Ursula"), w("Anton Benno Dieter Emil Erik Felix Finn Friedrich Hans Jonas Jürgen Karl Klaus Konrad Lukas Matthias Moritz Otto Paul Stefan"), w("Bauer Becker Braun Fischer Hartmann Hoffmann Keller Klein Koch Krause Krüger Lange Lehmann Meyer Müller Neumann Richter Schäfer Schmidt Schneider Schröder Schulz Vogel Wagner Weber Wolf Zimmermann")],
		it: ["Italian", w("Alessia Aurora Beatrice Bianca Caterina Chiara Elena Elisa Francesca Giada Ginevra Giorgia Giulia Lucia Martina Matilde Silvia Sofia Valeria Viola"), w("Alessandro Andrea Antonio Davide Enzo Federico Filippo Francesco Giacomo Giovanni Giuseppe Leonardo Lorenzo Luca Marco Matteo Nicola Pietro Riccardo Stefano"), w("Barbieri Bianchi Bruno Caruso Colombo Conti Costa DeLuca Esposito Ferrari Fontana Gallo Greco Lombardi Mancini Marino Moretti Ricci Rinaldi Rizzo Romano Rossi Russo Santoro Villa")],
		sl: ["Slavic", w("Agnieszka Alina Ana Anastasia Daria Ekaterina Halina Irina Ivana Jana Kateryna Katarzyna Lena Magdalena Marta Milena Nadia Olena Petra Svetlana"), w("Aleksandr Andriy Bogdan Boris Dmitri Dragan Filip Igor Ivan Jakub Jan Luka Marek Mikhail Milan Oleksandr Pavel Piotr Stefan Tomasz"), w("Bondarenko Dvořák Horvat Ivanov Jovanović Kovač Kovalenko Kowalski Kozlov Marković Melnyk Nikolić Novák Novak Nowak Petrov Popov Popović Shevchenko Smirnov Sokolov Svoboda Volkov Wójcik Zieliński")],
		"in": ["Indian", w("Aarti Aditi Ananya Anjali Deepa Diya Ishita Kavita Kavya Lakshmi Maya Meera Neha Nisha Pooja Priya Radha Riya Sunita Tara"), w("Aarav Aditya Amit Anil Arjun Ashok Dev Harish Karan Kiran Manoj Nikhil Rahul Raj Ravi Rohan Sanjay Suresh Vikram Vijay"), w("Agarwal Bhatt Chatterjee Chopra Das Desai Gupta Iyer Jain Joshi Kapoor Khanna Kumar Malhotra Mehta Mishra Nair Patel Rao Reddy Shah Sharma Singh Verma")],
		ja: ["Japanese", w("Aiko Akari Ayumi Emi Hana Haruka Hinata Kaori Keiko Mai Mei Midori Misaki Naoko Rin Sakura Sora Yui Yuki Yuna"), w("Akira Daichi Haruki Hayato Hiroshi Kaito Kazuki Kenji Makoto Naoki Ren Riku Ryo Satoshi Shota Sota Takashi Takumi Yamato Yuto"), w("Fujita Hasegawa Hayashi Inoue Ito Kato Kimura Kobayashi Matsumoto Mori Nakamura Ogawa Okada Saito Sasaki Sato Shimizu Suzuki Takahashi Tanaka Watanabe Yamada Yamamoto Yoshida")],
		zh: ["Chinese", w("Fang Hui Jing Juan Lan Li Lihua Ling Mei Meiling Na Ning Qing Ting Xia Xiaomei Xiu Yan Ying Yue"), w("Bo Chao Feng Gang Guang Hao Hong Jian Jun Lei Liang Long Ming Peng Qiang Tao Wei Xiang Yong Zhiyuan"), w("Chen Deng Feng Gao Guo He Hu Huang Li Liang Lin Liu Luo Ma Song Sun Tang Wang Wu Xie Xu Yang Zhang Zhao Zheng Zhou Zhu")],
		ko: ["Korean", w("Areum Bora Chaewon Dahye Eunji Haeun Hana Hyejin Jia Jieun Jimin Jiwoo Minji Nari Seoyeon Seoyun Soojin Sora Yejin Yuna"), w("Dohyun Donghyun Eunwoo Hajoon Hyunwoo Jaehyun Jihoon Jinwoo Joon Junho Kyung Minho Minjun Sangwoo Seojun Siwoo Sungmin Taeyang Woojin Youngho"), w("Ahn Bae Cho Choi Chung Han Hong Hwang Jang Jeon Jung Kang Kim Kwon Lee Lim Moon Oh Park Seo Shin Song Yang Yoon")],
		ar: ["Arabic", w("Aisha Amal Amina Dalia Farah Fatima Hana Huda Iman Khadija Layla Lina Mariam Nadia Noor Rania Salma Samira Yasmin Zahra"), w("Abdullah Adel Ahmad Ali Amir Bilal Faisal Hamza Hassan Ibrahim Karim Khalid Mahmoud Nabil Omar Rashid Salim Tariq Yusuf Zaid"), w("Abbas Ayad Aziz Darwish Farouk Habib Haddad Hakim Hamdan Hariri Hassan Ibrahim Khalil Khoury Mansour Mustafa Najjar Nasser Qasim Rahman Saleh Salem Shaheen Zaman")],
		af: ["African", w("Abeni Adaeze Akosua Ama Amahle Amina Ayodele Chiamaka Efua Folami Imani Lerato Makena Naledi Ngozi Nia Nomvula Thandiwe Wanjiru Zuri"), w("Adebayo Babajide Chidi Chinua Emeka Jabari Juma Kagiso Kamau Kofi Kwame Kwesi Mandla Obinna Oluwaseun Sipho Tendai Themba Tunde Zola"), w("Abara Achebe Adeyemi Afolabi Asante Banda Boateng Diallo Dlamini Eze Kamara Kariuki Khumalo Mbeki Mensah Moyo Mwangi Ndlovu Nkosi Okafor Okonkwo Osei Owusu Sesay Traoré")]
	};
	D.fanA = w("Al Ara Bel Bryn Cael Cor Dar Dra Ela Er Fae Fen Gal Gor Hal Ili Isen Kael Kor Lor Lua Mael Mor Nae Ny Or Per Quor Rae Rhi Sar Syl Tal Thal Tor Ul Vael Val Vor Wyn Xan Yr Zar Zeph");
	D.fanB = w("a ae and an ari ath dra eth i ia il in ir is ith o or ra ri u ul un");
	D.fanC = w("dor drin dril fin gar goth las lin lith lyn mir mond mus nor nyx rak ran rel ric rion ros ryn sar thas thor tris vin wen wyn zar");
	D.fanT = l("the Brave|the Quiet|of the Silver Lake|Stormwalker|the Unlucky|Oakenshade|the Twice-Lost|of Hollow Hill|Moonbinder|the Baker|Ironfoot|the Last|Starfinder|the Curious|Thornfield|of the Seven Bridges|the Wanderer|Emberhand|the Forgetful|Ravenmark");
	D.petN = w("Biscuit Pepper Waffles Mochi Bandit Pickles Maple Noodle Ziggy Peanut Olive Scout Pixel Nacho Luna Cookie Banjo Tofu Marble Gizmo Honey Rusty Sprout Bubbles Dumpling Cosmo Clover Pebbles Rocket Muffin Otis Velcro Sunny Whiskers Turbo Beans Poppy Domino Fig Captain Snickers Pudding Boots Ginger Jellybean Moose Kiwi Shadow Tango Willow Zuko Hazel Comet Taco Buttons Mango Smokey Juniper Oreo Teddy");
	D.teamA = w("Mighty Flying Golden Thunder Crimson Midnight Electric Wild Iron Silver Cosmic Roaring Secret Turbo Frozen Blazing Lucky Atomic Royal Rapid Phantom Neon Stormy Fearless Emerald Savage Happy Rocket Shadow Unstoppable");
	D.teamB = w("Badgers Comets Dragons Eagles Falcons Foxes Hawks Hornets Jaguars Knights Lions Llamas Mammoths Meteors Narwhals Ninjas Otters Owls Panthers Penguins Pirates Ravens Rhinos Sharks Spartans Tigers Titans Turtles Vikings Wizards Wolves Yaks");
	D.bandA = w("Velvet Broken Electric Paper Midnight Hollow Neon Static Lonely Plastic Golden Silent Crooked Violet Burning Concrete Northern Dizzy Secret Magnetic");
	D.bandB = w("Satellites Umbrellas Tigers Avenue Orchestra Machines Lanterns Ghosts Parade Kitchen Radio Teeth Mirrors Weather Engines Pilots Gardens Elevators Pigeons Thieves");
	D.bizA = w("Bright North Swift Clear Blue Green True Urban Prime Nova Cedar Stone River Peak Lumen Apex Harbor Summit Field Pixel Copper Maple Orbit Anchor");
	D.bizB = w("Works Labs Path Craft Point House Bridge Forge Leaf Line Studio Nest Wave Loop Hub Mark Supply Collective Gate Spring");

	/* ---------- ideas ---------- */
	D.ice = l("What is the best meal you have ever had?|Which small thing always makes your day better?|If you could learn one skill overnight, what would it be?|What is a song you never skip?|What did you want to be when you were eight?|Which place would you visit again tomorrow?|What is the strangest food you like?|What was your first job?|Which film could you watch once a month?|What is something you are good at that surprises people?|If you had a free Tuesday, what would you do?|Which book changed how you think?|What is the best advice you were ever given?|What is a rule in your family that others find odd?|Which season suits you best, and why?|What is the last thing that made you laugh out loud?|If your pet could talk, what would it complain about?|What is a hobby you gave up and miss?|Who taught you the most?|What is your most used emoji?|Which invention could you not live without?|What is one thing you would put in a time capsule?|What is your hidden talent?|If you opened a restaurant, what would it serve?|What smell takes you back to childhood?|What is the best gift you ever gave?|Which sport would you win a medal in if practice did not matter?|What is something you believed for far too long?|Mountains, sea, forest or city?|What do you do when nobody is watching?|What was the best day of last year?|Which word do you always spell wrong?|If you could have dinner with anyone from history, who?|What is the bravest thing you have done?|What would the title of your life story be?|What is the most useful thing in your bag right now?|What would you do with an extra hour every day?|Which chore do you secretly enjoy?|What are you looking forward to?|What is something nice someone said to you?");
	D.wyr = l("be able to fly|be invisible for an hour a day|always be ten minutes late|always be twenty minutes early|live by the sea|live in the mountains|speak every language|talk to animals|have no phone for a month|have no music for a month|only eat sweet food|only eat salty food|travel to the past|travel to the future|have a personal chef|have a personal driver|read minds|see one day ahead|be the funniest person in the room|be the smartest person in the room|live without hot showers|live without a bed|have a pet dragon the size of a cat|have a cat the size of a dragon|always have to sing|always have to whisper|explore deep space|explore the deep ocean|never use stairs again|never use elevators again|win a gold medal|win a Nobel Prize|work four long days|work six short days|have unlimited books|have unlimited films|it was always summer|it was always autumn|be famous|be rich and unknown|have three arms|have three legs|lose your keys every day|lose your wallet once a year|live in a tree house|live on a boat|know how every film ends|never see the end of a film|be a great cook|be a great dancer|only wear one color|wear a new silly hat every day|give a speech to a thousand people|spend a night in a haunted house|sleep in a tent for a year|never sleep in a tent again|have a rewind button|have a pause button");
	D.truth = l("What is the most embarrassing song you like?|What was your worst haircut?|What is a food you pretend to like?|Have you ever blamed something on a pet?|What is the longest you have gone without a shower?|What is the silliest thing you are afraid of?|Which app do you open first in the morning?|What was the last lie you told?|What is the worst gift you ever got?|Have you ever laughed at the wrong moment? When?|Who in this room would you call at 3 a.m.?|What is your strangest habit?|What do you still do that you did as a child?|What is the messiest place in your home?|Which chore do you avoid the most?");
	D.dare = l("Speak in rhymes for the next two turns.|Do your best impression of a famous person.|Balance a book on your head for a minute.|Sing the chorus of any song.|Draw a cat with your eyes closed.|Talk like a robot until your next turn.|Do ten star jumps.|Say the alphabet backwards from M.|Let the group choose your next profile picture (you may refuse).|Dance without music for thirty seconds.|Tell a joke with a completely serious face.|Walk across the room like a penguin.|Give everyone here a compliment.|Hold a plank for thirty seconds.|Act out your morning in one minute without words.");
	D.stChar = l("a retired superhero|a clockmaker who cannot tell the time|twin sisters who share one memory|a lighthouse keeper|a thief with a conscience|the last librarian on Earth|a child who can stop rain|a chef who has lost the sense of taste|a robot that wants a birthday|a mapmaker who gets lost|an apprentice wizard|a detective who is afraid of the dark|a train driver on the night shift|a ghost who does not know it|a gardener on Mars|a musician who hears colors");
	D.stPlace = l("a city built on bridges|an abandoned amusement park|a village where nobody sleeps|a train that never stops|a hotel with one extra floor|the bottom of a dried-up sea|an island that moves|a museum at midnight|a space station with one window|a forest that hums|a market open only during storms|a school for lost things|a library with no doors|a town with no shadows");
	D.stProb = l("receives a letter written tomorrow|finds a door that was not there yesterday|has one hour to return a stolen crown|must choose which memory to give up|is mistaken for someone famous|discovers that the map is alive|loses their name in a bet|hears a phone ringing inside a wall|has to win a race against their own shadow|is asked to guard an empty box|finds everyone else frozen in time|wakes up speaking an unknown language|must cook dinner for a dragon|learns that the moon is a door");
	D.stTwist = l("The villain is telling the story.|It ends exactly where it began.|Nobody can speak.|One character is lying the whole time.|It all happens in ten minutes.|The weather is a character.|The hero never appears.|Every chapter goes back in time.|The clue was in the first sentence.|It must end with a laugh.|The narrator is an animal.|There is no villain at all.");
	D.drAct = l("riding a bicycle|baking a cake|reading a newspaper|playing the violin|surfing|sneezing|carrying a mountain|having a picnic|lost in a maze|asleep on a cloud|juggling planets|waiting for a bus|fixing a rocket|walking on a tightrope|taking a selfie|fighting a pillow|drinking tea|climbing a ladder to the moon|on roller skates|at the dentist");
	D.drWho = l("a snail|an elephant|a robot|a wizard|a penguin|a dinosaur|a knight|an octopus|a grandmother|a cactus|a teapot|a dragon|an astronaut|a frog|a bear|a pirate|a goldfish|an owl|a snowman|a hedgehog|a unicorn|a slice of pizza");
	D.drStyle = l("using only triangles|without lifting the pencil|with your other hand|in one minute|as a cave painting|seen from above|as a postage stamp|using only three colors|as a comic with three panels|very, very small|as a stained-glass window|upside down|with only dots|as a movie poster");
	D.char = { easy: w("airplane apple baby ball banana bed bird boat book bus car cat chair clock cloud cow cup dog door drum ear egg elephant eye fish flower frog ghost guitar hat heart horse house ice key kite ladder lamp lion moon monkey nose pizza rabbit rain robot shoe sleep snake snow spider star sun table tiger tooth train tree umbrella whale window"), medium: l("birthday party|brushing teeth|bus stop|campfire|chewing gum|cooking|dentist|dog walker|driving test|falling asleep|flat tire|flying a kite|goalkeeper|haircut|hiccups|high heels|horse race|ice skating|juggler|jump rope|karate|knitting|lifeguard|lightning|lost keys|magic trick|mountain climbing|movie theater|opening a present|orchestra|painting a wall|parking ticket|photographer|piggy bank|playing chess|roller coaster|scuba diving|shadow puppet|sleepwalking|sneezing|snowball fight|sunburn|surfing|taking a selfie|tug of war|vacuum cleaner|washing the car|weightlifting|yoga|zipper"), hard: l("applause|bad Wi-Fi|black hole|butterfly effect|cold feet|comfort zone|coincidence|deadline|deja vu|echo|electricity|elevator pitch|evolution|fashion week|global warming|gravity|half price|homework excuse|inflation|jet lag|job interview|last minute|lost in translation|midnight snack|Monday morning|nostalgia|optical illusion|parallel universe|peer pressure|plot twist|proofreading|recycling|sarcasm|second chance|silence|sound barrier|spoiler alert|stage fright|time zone|traffic jam|vegetarian|white noise|writer's block|zero gravity") };
	D.todo = { "Indoors": l("Bake something you have never baked|Build a fort out of blankets|Learn a card trick|Write a letter by hand|Sort one drawer|Do a jigsaw puzzle|Learn ten words of a new language|Draw your own hand|Make paper airplanes and test them|Cook a dish from a country you have not visited|Read the first chapter of a book you own but never opened|Learn to juggle two balls|Record a one-minute podcast|Rearrange a shelf by color|Stretch for ten minutes"), "Outdoors": l("Walk a street you have never walked|Watch the sunset without your phone|Have a picnic|Identify five birds or plants|Fly a kite|Find the oldest building nearby|Stargaze for twenty minutes|Ride a bicycle somewhere new|Photograph one color all afternoon|Skip stones|Follow a random turn at each corner for ten minutes|Plant something|Pick up ten pieces of litter|Take a different way home|Sketch a tree"), "With friends": l("Hold a paper-airplane contest|Play charades|Swap playlists|Cook one dish together|Host a board-game evening|Take the same photo you took years ago|Teach each other one skill|Have a no-phone dinner|Tell the story of how you met|Make a time capsule|Try a food nobody has tried|Do a blind taste test|Write a story one sentence each|Go bowling|Plan a trip you may never take") };
	D.food = { "Quick": l("🥪 Grilled cheese|🍳 Omelette|🌯 Bean burrito|🍜 Noodle soup|🥗 Greek salad|🥑 Avocado toast|🍝 Spaghetti with garlic and oil|🍚 Egg fried rice|🥙 Falafel wrap|🍲 Tomato soup|🥞 Pancakes|🌮 Tacos"), "Dinner": l("🍛 Chickpea curry|🍝 Lasagne|🐟 Baked salmon|🍕 Homemade pizza|🥘 Paella|🍗 Roast chicken|🍲 Beef stew|🍔 Burgers|🫑 Stuffed peppers|🥟 Dumplings|🍣 Sushi|🌶 Chili|🥧 Shepherd's pie|🍜 Pad thai|🥩 Steak and fries"), "World": l("🇯🇵 Okonomiyaki|🇲🇽 Enchiladas|🇮🇳 Palak paneer|🇪🇹 Injera with lentils|🇬🇷 Moussaka|🇰🇷 Bibimbap|🇻🇳 Pho|🇱🇧 Mezze plate|🇵🇪 Ceviche|🇲🇦 Tagine|🇹🇭 Green curry|🇺🇦 Borscht|🇧🇷 Feijoada|🇭🇺 Goulash|🇨🇦 Poutine|🇳🇬 Jollof rice|🇹🇷 Menemen|🇵🇭 Adobo"), "Sweet": l("🍪 Chocolate chip cookies|🍰 Cheesecake|🍎 Apple crumble|🍨 Ice cream sundae|🍮 Crème caramel|🥧 Pumpkin pie|🍫 Brownies|🍓 Strawberries and cream|🧇 Waffles|🍩 Doughnuts|🍚 Rice pudding|🍌 Banana bread") };
	D.ball = { yes: l("Yes, definitely|It looks good|Go for it|Signs point to yes|Without a doubt|Yes, but take a friend|Absolutely"), maybe: l("Ask again after a snack|Hard to say|Maybe tomorrow|Flip a coin and notice what you hope for|Sleep on it|It depends on the weather"), no: l("Not today|Better not|I would not count on it|No, and you know why|Very doubtful|The answer is no|Save your energy") };

	D.emoji = { "Faces": "😀😄😂🤣😊😇🙂😉😍😘😋😜🤪🤓😎🥳😏😢😭😤😡🤯😳🥶😱🤔🤗🤫😴🤢🤠😈👻🤖👽", "Animals": "🐶🐱🐭🐹🐰🦊🐻🐼🐨🐯🦁🐮🐷🐸🐵🐔🐧🐦🦆🦅🦉🐺🐴🦄🐝🦋🐌🐞🐢🐍🐙🦀🐬🐳🦈🐘🦒🦘🦔", "Food": "🍎🍐🍊🍋🍌🍉🍇🍓🍒🍑🥭🍍🥝🍅🥑🥦🌽🥕🍞🧀🥚🍔🍟🍕🌭🌮🍜🍣🍩🍪🎂🍫🍿☕", "Activities": "⚽🏀🏈⚾🎾🏐🎱🏓🥊⛸🎿🏆🎯🎮🎲🧩🎨🎬🎤🎧🎹🥁🎸🎻🎺🚴🏊🧗", "Travel": "🚗🚕🚌🚀✈🚁⛵🚂🚲🏍🗽🗼🏰🎡🏖🏝🌋🏔🏕🌉🌍🌙☀⭐🌈⛄", "Objects": "⌚📱💻📷📺📻🔦💡📚✏🔑🔨🧲🔭🔬🧸🎁🎈🛒🪁🧭⏰☂🧦👓👑💎" };

	/* ---------- the world: code name capital continent (193 UN members + 2 observer states) ---------- */
	D.world = l("AF,Afghanistan,Kabul,AS|AL,Albania,Tirana,EU|DZ,Algeria,Algiers,AF|AD,Andorra,Andorra la Vella,EU|AO,Angola,Luanda,AF|AG,Antigua and Barbuda,St. John's,NA|AR,Argentina,Buenos Aires,SA|AM,Armenia,Yerevan,AS|AU,Australia,Canberra,OC|AT,Austria,Vienna,EU|AZ,Azerbaijan,Baku,AS|BS,Bahamas,Nassau,NA|BH,Bahrain,Manama,AS|BD,Bangladesh,Dhaka,AS|BB,Barbados,Bridgetown,NA|BY,Belarus,Minsk,EU|BE,Belgium,Brussels,EU|BZ,Belize,Belmopan,NA|BJ,Benin,Porto-Novo,AF|BT,Bhutan,Thimphu,AS|BO,Bolivia,Sucre,SA|BA,Bosnia and Herzegovina,Sarajevo,EU|BW,Botswana,Gaborone,AF|BR,Brazil,Brasília,SA|BN,Brunei,Bandar Seri Begawan,AS|BG,Bulgaria,Sofia,EU|BF,Burkina Faso,Ouagadougou,AF|BI,Burundi,Gitega,AF|CV,Cabo Verde,Praia,AF|KH,Cambodia,Phnom Penh,AS|CM,Cameroon,Yaoundé,AF|CA,Canada,Ottawa,NA|CF,Central African Republic,Bangui,AF|TD,Chad,N'Djamena,AF|CL,Chile,Santiago,SA|CN,China,Beijing,AS|CO,Colombia,Bogotá,SA|KM,Comoros,Moroni,AF|CG,Congo,Brazzaville,AF|CR,Costa Rica,San José,NA|CI,Côte d'Ivoire,Yamoussoukro,AF|HR,Croatia,Zagreb,EU|CU,Cuba,Havana,NA|CY,Cyprus,Nicosia,EU|CZ,Czechia,Prague,EU|CD,DR Congo,Kinshasa,AF|DK,Denmark,Copenhagen,EU|DJ,Djibouti,Djibouti,AF|DM,Dominica,Roseau,NA|DO,Dominican Republic,Santo Domingo,NA|EC,Ecuador,Quito,SA|EG,Egypt,Cairo,AF|SV,El Salvador,San Salvador,NA|GQ,Equatorial Guinea,Malabo (moving to Ciudad de la Paz),AF|ER,Eritrea,Asmara,AF|EE,Estonia,Tallinn,EU|SZ,Eswatini,Mbabane,AF|ET,Ethiopia,Addis Ababa,AF|FJ,Fiji,Suva,OC|FI,Finland,Helsinki,EU|FR,France,Paris,EU|GA,Gabon,Libreville,AF|GM,Gambia,Banjul,AF|GE,Georgia,Tbilisi,AS|DE,Germany,Berlin,EU|GH,Ghana,Accra,AF|GR,Greece,Athens,EU|GD,Grenada,St. George's,NA|GT,Guatemala,Guatemala City,NA|GN,Guinea,Conakry,AF|GW,Guinea-Bissau,Bissau,AF|GY,Guyana,Georgetown,SA|HT,Haiti,Port-au-Prince,NA|HN,Honduras,Tegucigalpa,NA|HU,Hungary,Budapest,EU|IS,Iceland,Reykjavik,EU|IN,India,New Delhi,AS|ID,Indonesia,Jakarta,AS|IR,Iran,Tehran,AS|IQ,Iraq,Baghdad,AS|IE,Ireland,Dublin,EU|IL,Israel,Jerusalem (status disputed),AS|IT,Italy,Rome,EU|JM,Jamaica,Kingston,NA|JP,Japan,Tokyo,AS|JO,Jordan,Amman,AS|KZ,Kazakhstan,Astana,AS|KE,Kenya,Nairobi,AF|KI,Kiribati,Tarawa,OC|KW,Kuwait,Kuwait City,AS|KG,Kyrgyzstan,Bishkek,AS|LA,Laos,Vientiane,AS|LV,Latvia,Riga,EU|LB,Lebanon,Beirut,AS|LS,Lesotho,Maseru,AF|LR,Liberia,Monrovia,AF|LY,Libya,Tripoli,AF|LI,Liechtenstein,Vaduz,EU|LT,Lithuania,Vilnius,EU|LU,Luxembourg,Luxembourg,EU|MG,Madagascar,Antananarivo,AF|MW,Malawi,Lilongwe,AF|MY,Malaysia,Kuala Lumpur,AS|MV,Maldives,Malé,AS|ML,Mali,Bamako,AF|MT,Malta,Valletta,EU|MH,Marshall Islands,Majuro,OC|MR,Mauritania,Nouakchott,AF|MU,Mauritius,Port Louis,AF|MX,Mexico,Mexico City,NA|FM,Micronesia,Palikir,OC|MD,Moldova,Chișinău,EU|MC,Monaco,Monaco,EU|MN,Mongolia,Ulaanbaatar,AS|ME,Montenegro,Podgorica,EU|MA,Morocco,Rabat,AF|MZ,Mozambique,Maputo,AF|MM,Myanmar,Naypyidaw,AS|NA,Namibia,Windhoek,AF|NR,Nauru,Yaren (no official capital),OC|NP,Nepal,Kathmandu,AS|NL,Netherlands,Amsterdam,EU|NZ,New Zealand,Wellington,OC|NI,Nicaragua,Managua,NA|NE,Niger,Niamey,AF|NG,Nigeria,Abuja,AF|KP,North Korea,Pyongyang,AS|MK,North Macedonia,Skopje,EU|NO,Norway,Oslo,EU|OM,Oman,Muscat,AS|PK,Pakistan,Islamabad,AS|PW,Palau,Ngerulmud,OC|PS,Palestine,Ramallah (administrative),AS|PA,Panama,Panama City,NA|PG,Papua New Guinea,Port Moresby,OC|PY,Paraguay,Asunción,SA|PE,Peru,Lima,SA|PH,Philippines,Manila,AS|PL,Poland,Warsaw,EU|PT,Portugal,Lisbon,EU|QA,Qatar,Doha,AS|RO,Romania,Bucharest,EU|RU,Russia,Moscow,EU|RW,Rwanda,Kigali,AF|KN,Saint Kitts and Nevis,Basseterre,NA|LC,Saint Lucia,Castries,NA|VC,Saint Vincent and the Grenadines,Kingstown,NA|WS,Samoa,Apia,OC|SM,San Marino,San Marino,EU|ST,São Tomé and Príncipe,São Tomé,AF|SA,Saudi Arabia,Riyadh,AS|SN,Senegal,Dakar,AF|RS,Serbia,Belgrade,EU|SC,Seychelles,Victoria,AF|SL,Sierra Leone,Freetown,AF|SG,Singapore,Singapore,AS|SK,Slovakia,Bratislava,EU|SI,Slovenia,Ljubljana,EU|SB,Solomon Islands,Honiara,OC|SO,Somalia,Mogadishu,AF|ZA,South Africa,Pretoria (one of three),AF|KR,South Korea,Seoul,AS|SS,South Sudan,Juba,AF|ES,Spain,Madrid,EU|LK,Sri Lanka,Sri Jayawardenepura Kotte,AS|SD,Sudan,Khartoum,AF|SR,Suriname,Paramaribo,SA|SE,Sweden,Stockholm,EU|CH,Switzerland,Bern,EU|SY,Syria,Damascus,AS|TJ,Tajikistan,Dushanbe,AS|TZ,Tanzania,Dodoma,AF|TH,Thailand,Bangkok,AS|TL,Timor-Leste,Dili,AS|TG,Togo,Lomé,AF|TO,Tonga,Nukuʻalofa,OC|TT,Trinidad and Tobago,Port of Spain,NA|TN,Tunisia,Tunis,AF|TR,Türkiye,Ankara,AS|TM,Turkmenistan,Ashgabat,AS|TV,Tuvalu,Funafuti,OC|UG,Uganda,Kampala,AF|UA,Ukraine,Kyiv,EU|AE,United Arab Emirates,Abu Dhabi,AS|GB,United Kingdom,London,EU|US,United States,Washington D.C.,NA|UY,Uruguay,Montevideo,SA|UZ,Uzbekistan,Tashkent,AS|VU,Vanuatu,Port Vila,OC|VA,Vatican City,Vatican City,EU|VE,Venezuela,Caracas,SA|VN,Vietnam,Hanoi,AS|YE,Yemen,Sanaa,AS|ZM,Zambia,Lusaka,AF|ZW,Zimbabwe,Harare,AF");
	D.cont = { AF: "Africa", AS: "Asia", EU: "Europe", NA: "North America", SA: "South America", OC: "Oceania" };
	D.animals = l("🐘,Elephant,It can hold several litres of water in its trunk.|🦒,Giraffe,It has seven neck bones: the same number as you.|🐙,Octopus,It has three hearts and blue blood.|🐧,Emperor penguin,It can dive deeper than 500 metres.|🦉,Barn owl,It can catch a mouse in the dark by sound alone.|🐢,Sea turtle,Its shell is part of its skeleton.|🦇,Bat,It is the only mammal that can truly fly.|🐨,Koala,It sleeps for most of the day.|🐝,Honey bee,It dances to tell the others where the flowers are.|🐬,Dolphin,It sleeps with one half of its brain at a time.|🦎,Chameleon,Its two eyes can look in different directions.|🐌,Snail,It moves on one single foot.|🦈,Shark,Its skeleton is made of cartilage and not bone.|🐻‍❄️,Polar bear,Under its white fur the skin is black.|🦘,Red kangaroo,It is the largest marsupial alive.|🐆,Cheetah,It is the fastest runner on land.|🦅,Peregrine falcon,It dives at more than 300 km/h.|🐋,Blue whale,It is the largest animal known to have ever lived.|🦋,Monarch butterfly,It migrates thousands of kilometres.|🐸,Wood frog,It can survive being partly frozen.|🦥,Sloth,Algae can grow in its fur.|🦔,Hedgehog,It rolls into a ball when it is afraid.|🐊,Crocodile,It has been around since the time of the dinosaurs.|🦩,Flamingo,Its pink comes from its food.|🦆,Mallard,Its feathers are waterproof.|🐿,Squirrel,It forgets some of its nuts and trees grow from them.|🐪,Dromedary,Its hump stores fat and not water.|🦓,Zebra,No two have the same stripes.|🐼,Giant panda,It spends most of its waking time eating bamboo.|🦦,Sea otter,It uses stones as tools.|🐺,Wolf,It lives in family groups.|🦜,Grey parrot,It can copy human words.|🐜,Ant,It can carry many times its own weight.|🕷,Garden spider,It builds a new web nearly every day.|🦭,Harbour seal,It can sleep under water.|🦏,Rhinoceros,Its horn is made of keratin like your nails.|🐅,Tiger,It is a strong swimmer.|🦢,Swan,Pairs often stay together for years.|🐍,Python,It smells with its tongue.|🦛,Hippopotamus,It is related to whales.|🦞,Lobster,It tastes with its legs.|🐓,Chicken,It is a living relative of Tyrannosaurus rex.|🐫,Bactrian camel,It has two humps.|🦡,Badger,It digs large underground homes called setts.|🐠,Clownfish,It lives safely among stinging sea anemones.|🦤,Dodo (extinct),It could not fly and lived only on Mauritius.");
	D.cities = w("Riverton Oakville Lakeside Springdale Maplewood Northfield Cedarburg Westport Fairview Hillcrest Brookdale Stonebridge");
	D.streets = w("Oak Maple Cedar Pine Elm Birch Willow Park River Lake Hill Main Church Mill Garden Sunset");
	root.MESRGData = D;
	if (typeof module !== "undefined" && module.exports) module.exports = D;
})(typeof window !== "undefined" ? window : globalThis);

/* MES Random Generators: the page. lib.js = MESRG (engine), data.js = word lists, ../random/lib.js = MESRand (random numbers). */
(function () {
	"use strict";
	var L = window.MESRG, R = window.MESRand, D = window.MESRGData, $ = function (i) { return document.getElementById("rg-" + i); };
	if (!$("main")) return;
	var KEY = "mes-random-generators:v1", SV = {}; try { SV = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { /* private window */ }
	SV.o = SV.o || {}; SV.fav = SV.fav || []; SV.hist = SV.hist || [];
	function save() { try { localStorage.setItem(KEY, JSON.stringify(SV)); } catch (e) { /* full or blocked: the page still works */ } }
	var g, o, steps = [], res = null, locks = {}, geo = null, geoP = null, rot = 0, spinT = 0, tick = 0, left = 0, calm = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
	function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	var tt; function toast(t) { var e = $("toast"), host = document.fullscreenElement || document.querySelector(".mes-pfill") || $("main").parentNode; if (e.parentNode !== host) host.appendChild(e); e.textContent = t; e.classList.add("tu-toast--show"); clearTimeout(tt); tt = setTimeout(function () { e.classList.remove("tu-toast--show"); }, 2200); }
	function copy(t, m) { function old() { var a = document.createElement("textarea"); a.value = t; a.style.cssText = "position:fixed;opacity:0"; document.body.appendChild(a); a.select(); try { document.execCommand("copy"); toast(m || "Copied"); } catch (e) { toast("Copying is blocked here"); } a.remove(); } if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(function () { toast(m || "Copied"); }, old); else old(); }
	function file(name, text, type) { var a = document.createElement("a"), u = URL.createObjectURL(text instanceof Blob ? text : new Blob([text], { type: type || "text/plain;charset=utf-8" })); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 4000); }

	/* ---------- the world map (Natural Earth shapes, public domain, shared with mes.fm/maps) ---------- */
	function loadGeo() {
		if (geoP) return geoP;
		geoP = fetch("/maps/data/countries-110m.json").then(function (r) { return r.json(); }).then(function (t) {
			geo = L.readGeo(t);
			return geo;
		}).catch(function () { geoP = null; return null; });
		return geoP;
	}
	var mapPath = "";
	function mapSvg(items) {
		if (!mapPath && geo) mapPath = geo.map(function (c) { return c.p.map(function (p) { return p.map(function (r) { var hi = Math.max.apply(null, r.map(function (q) { return q[0]; })), lo = Math.min.apply(null, r.map(function (q) { return q[0]; })); return [0].concat(hi > 180.01 ? [-360] : [], lo < -180.01 ? [360] : []).map(function (s) { return "M" + r.map(function (q) { return ((q[0] + s + 180) * 2).toFixed(1) + " " + ((90 - q[1]) * 2).toFixed(1); }).join("L") + "z"; }).join(""); }).join(""); }).join(""); }).join("") + "M0 349H720V360H0z";
		var gr = ""; for (var i = 1; i < 12; i++) gr += "M" + i * 60 + " 0V360"; for (i = 1; i < 6; i++) gr += "M0 " + i * 60 + "H720";
		return '<svg class="rg-map" viewBox="0 0 720 360" role="img" aria-label="World map with the chosen places"><rect class="sea" width="720" height="360"/><path class="land" d="' + mapPath + '"/><path class="grat" d="' + gr + '"/>' + items.map(function (p, i) { var x = (p.lon + 180) * 2, y = (90 - p.lat) * 2; return '<circle class="pin" cx="' + x + '" cy="' + y + '" r="6"/>' + (items.length > 1 ? '<text x="' + (x + 8) + '" y="' + (y + 4) + '">' + (i + 1) + "</text>" : ""); }).join("") + "</svg>";
	}

	/* ---------- drawing the results ---------- */
	function hueC(h, s, l) { var c = L.hsl2rgb(h, s, l); while (l > 12 && L.contrast(c, [255, 255, 255]) < 5) c = L.hsl2rgb(h, s, --l); return L.hex(c); }   // dark enough for white words on it
	function inner(it, i) {
		var t = '<span class="rg-t">' + esc(it.t) + "</span>", s = it.s ? '<span class="rg-s">' + esc(it.s) + "</span>" : "";
		if (it.k === "word") return (it.e ? '<span class="rg-e">' + it.e + "</span>" : "") + t + s;
		if (it.k === "pic") return '<span class="rg-e">' + it.e + "</span>" + t + (it.s2 ? '<span class="rg-s">' + esc(it.s2) + "</span>" : "") + (it.quiz ? '<span class="rg-s rg-hid" data-a="' + esc(it.s) + '">Press to see the capital</span>' : s);
		if (it.k === "name") return '<span class="rg-av" style="background:' + hueC(it.hue, 55, 36) + '">' + esc(it.ini) + "</span>" + t + s;
		if (it.k === "color") return t + '<span class="rg-s">' + esc(it.name) + "</span><span class=\"rg-s\">rgb " + it.rgb.join(", ") + "<br>hsl " + it.hsl[0] + ", " + it.hsl[1] + "%, " + it.hsl[2] + "%</span>";
		if (it.k === "art") return it.svg + (g.id === "monsters" ? t : "") + s;
		if (it.k === "story") return '<span class="rg-parts">' + it.parts.map(function (p) { return "<b>" + p[0] + " " + p[1] + "</b><span>" + esc(p[2]) + "</span>"; }).join("") + "</span>";
		if (it.k === "wyr") return '<span class="rg-s">Would you rather</span><span class="rg-wyr"><span>' + esc(it.a) + "</span><i>or</i><span>" + esc(it.b) + "</span></span>";
		if (it.k === "ball") return '<span class="rg-ball"><b>' + esc(it.t) + "</b></span>";
		if (it.k === "date") return '<span class="rg-date"><span>' + it.mm + " " + it.yy + "</span><b>" + it.dd + '</b></span><span class="rg-s">' + it.wd + "</span>";
		if (it.k === "clock") { var k = "", a, q; for (q = 0; q < 12; q++) k += '<line class="k" x1="50" y1="8" x2="50" y2="14" transform="rotate(' + q * 30 + ' 50 50)"/>'; a = it.m * 6; return '<svg class="rg-clock" viewBox="0 0 100 100" aria-hidden="true"><circle class="f" cx="50" cy="50" r="46"/>' + k + '<line class="h" x1="50" y1="50" x2="50" y2="27" transform="rotate(' + ((it.h % 12) * 30 + it.m / 2) + ' 50 50)"/><line class="m" x1="50" y1="50" x2="50" y2="14" transform="rotate(' + a + ' 50 50)"/></svg>' + t + s; }
		if (it.k === "place") return '<span class="rg-t">' + (res.items.length > 1 ? i + 1 + ". " : "") + esc(it.s || "Point") + '</span><span class="rg-s">' + esc(it.t) + "</span>";
		if (it.k === "code") return t + '<span class="rg-s">' + (it.bits >= 80 ? "very hard to guess" : it.bits >= 50 ? "hard to guess" : "fine for vouchers, not for passwords") + "</span>";
		return t + s;
	}
	function kindClass(it) { return { quote: "word", line: "line", big: "big", art: "art", pal: "pal", color: "color", story: "story", code: "code", name: "name" }[it.k] || it.k; }
	function isFav(t) { return SV.fav.some(function (f) { return f.t === t && f.g === g.id; }); }
	function favText(it) { return it.k === "pic" ? it.e + " " + it.t : it.t; }
	function paint(fresh) {
		var out = $("out"), h = "", x = res && res.one; clearTimeout(spinT);
		if (!res) { out.innerHTML = '<p class="rg-notel">Press Draw.</p>'; return; }
		if (res.err) { out.innerHTML = '<p class="rg-err">' + esc(res.err) + "</p>"; return; }
		if (x && x.items) return wheel(x, fresh);
		if (x && x.teams) { out.innerHTML = (x.note ? '<p class="rg-notel">' + esc(x.note) + "</p>" : "") + '<div class="rg-teams">' + x.teams.map(function (t, i) { return '<div class="rg-team rg-in" style="--h:' + hueC(t.hue, 60, 33) + ";animation-delay:" + i * 60 + 'ms"><h4>' + esc(t.name) + "<small>" + t.p.length + (t.p.length === 1 ? " person" : " people") + (x.skill ? ", skill " + Math.round(t.sum * 10) / 10 : "") + "</small></h4><ul>" + t.p.map(function (n, j) { return "<li>" + (j === t.cap ? "⭐ <b>" + esc(n) + "</b>" : esc(n)) + "</li>"; }).join("") + "</ul></div>"; }).join("") + "</div>"; return; }
		if (x && x.pairs) { out.innerHTML = '<div class="rg-gifts">' + x.pairs.slice().sort(function (a, b) { return a[0].localeCompare(b[0]); }).map(function (p, i) { return '<button type="button" class="rg-gift rg-in" aria-pressed="false" data-to="' + esc(p[1]) + '"><b>' + esc(p[0]) + "</b><span>🎁 press to see</span></button>"; }).join("") + "</div>"; return; }
		if (g.special === "table") { out.innerHTML = '<div class="rg-tblw" tabindex="0"><table class="tu-table"><thead><tr>' + g.head.map(function (c) { return "<th>" + c + "</th>"; }).join("") + "</tr></thead><tbody>" + res.items.map(function (r) { return "<tr>" + r.cells.map(function (c) { return "<td>" + esc(c) + "</td>"; }).join("") + "</tr>"; }).join("") + "</tbody></table></div>"; return; }
		var it0 = res.items[0], cls = it0.k === "line" || it0.k === "pal" || it0.k === "story" || it0.k === "wyr" ? " rg-grid--line" : it0.k === "art" ? " rg-grid--art" : it0.k === "big" ? " rg-grid--small" : "";
		if (o.q) h += '<p class="rg-q">' + esc(o.q) + "</p>";
		if (g.geo) h += mapSvg(res.items);
		if (res.short) h += '<p class="rg-notel">Only ' + res.items.length + " fit those options, so that is all of them.</p>";
		h += '<div class="rg-grid' + cls + '" data-n="' + res.items.length + '">' + res.items.map(function (it, i) {
			var lk = !!locks[i], st = it.k === "color" ? ' style="background:' + it.hex + ";border-color:" + it.hex + '"' : "", ink = it.k === "color" ? ' style="color:' + it.ink + '"' : "";
			var body = it.k === "pal" ? '<div class="rg-body"><span class="rg-pal">' + it.cols.map(function (c) { return '<button type="button" data-hex="' + c.hex + '" style="background:' + c.hex + ";color:" + c.ink + '" title="' + c.name + ": press to copy\">" + c.hex.slice(1) + "</button>"; }).join("") + '</span><span class="rg-s">' + esc(it.s) + "</span></div>"
				: '<button type="button" class="rg-body" data-i="' + i + '"' + ink + ' title="' + (it.quiz ? "Show the answer" : it.k === "art" ? "Save the picture" : it.href ? "Look it up in the dictionary" : it.k === "place" ? "Open the map" : "Copy") + '">' + inner(it, i) + "</button>";
			if (it.k === "color") body = body.replace(/class="rg-s"/g, 'class="rg-s" style="color:' + it.ink + '"').replace('class="rg-t"', 'class="rg-t" style="color:' + it.ink + '"');
			return '<div class="rg-it rg-it--' + kindClass(it) + (lk ? " is-lock" : "") + (fresh && !lk ? " rg-in" : "") + '"' + (st || (fresh ? ' style="animation-delay:' + Math.min(i, 14) * 35 + 'ms"' : "")) + ">" + body + '<div class="rg-ctl"' + "><button type=\"button\" data-lock=\"" + i + '" aria-pressed="' + lk + '"' + ink + ' title="' + (lk ? "Locked: it stays when you draw again" : "Lock: keep this one and draw the others again") + '" aria-label="Lock">' + (lk ? "🔒" : "🔓") + '</button><button type="button" data-fav="' + i + '" aria-pressed="' + isFav(favText(it)) + '"' + ink + ' title="Save to your list" aria-label="Save">' + (isFav(favText(it)) ? "★" : "☆") + "</button></div></div>";
		}).join("") + "</div>";
		out.innerHTML = h;
	}
	function wheel(x, fresh) {
		var tot = x.items.reduce(function (s, a) { return s + a.w; }, 0), at = 0, n = x.items.length, s = "";
		x.items.forEach(function (a, i) {
			var a0 = at / tot * Math.PI * 2, a1 = (at + a.w) / tot * Math.PI * 2, mid = (a0 + a1) / 2, big = a1 - a0 > Math.PI ? 1 : 0; at += a.w;
			var hue = Math.round(i * 360 / n * (n > 6 && n % 2 ? 1 : 1) + (i % 2) * 24 + 262) % 360, c = hueC(hue, 64, i % 2 ? 46 : 38), fs = Math.max(6, Math.min(21, (a1 - a0) * 95)), txt = a.n.length > 18 ? a.n.slice(0, 17) + "…" : a.n;
			s += '<path d="M200 200L' + (200 + 192 * Math.sin(a0)).toFixed(2) + " " + (200 - 192 * Math.cos(a0)).toFixed(2) + "A192 192 0 " + big + " 1 " + (200 + 192 * Math.sin(a1)).toFixed(2) + " " + (200 - 192 * Math.cos(a1)).toFixed(2) + 'z" fill="' + c + '" stroke="#ffffff" stroke-width="' + (n > 40 ? 0.5 : 1.5) + '"/>' + (n <= 90 ? '<text x="' + 184 + '" y="0" transform="translate(200 200) rotate(' + (mid * 180 / Math.PI - 90).toFixed(2) + ')" text-anchor="end" dominant-baseline="central" font-size="' + fs.toFixed(1) + '" font-weight="700" fill="#ffffff">' + esc(txt) + "</text>" : "");
		});
		var end = -x.frac * 360, prev = rot, out = $("out");
		out.innerHTML = '<div class="rg-wheelbox"><div class="rg-ptr"></div><svg class="rg-wheel" viewBox="0 0 400 400" role="img" aria-label="Wheel with ' + n + ' choices">' + s + '<circle cx="200" cy="200" r="22" fill="#ffffff" stroke="#1e2733" stroke-width="4"/></svg></div><p class="rg-win" id="rg-win" aria-live="assertive"></p>';
		var w = out.querySelector(".rg-wheel"), done = function () { var e = $("win"); if (e) e.innerHTML = "🎉 " + esc(x.items[x.i].n) + "<small>chance: " + (Math.round(x.share * 1000) / 10) + "%</small>"; };
		if (!fresh || calm || document.hidden) { rot = end; w.style.transition = "none"; w.style.transform = "rotate(" + end + "deg)"; done(); return; }
		rot = end; w.style.transition = "none"; w.style.transform = "rotate(" + (prev % 360) + "deg)"; w.getBoundingClientRect(); w.style.transition = "";
		var from = prev % 360, to = end; while (to < from + 1440) to += 360; w.style.transform = "rotate(" + to + "deg)"; rot = to; spinT = setTimeout(done, 4050);
	}

	/* ---------- options ---------- */
	function field(x) {
		var id = "rg-o-" + x.k, v = o[x.k];
		if (x.type === "sel") return '<div class="tu-field"><label for="' + id + '">' + esc(x.label) + '</label><select id="' + id + '" class="tu-select" data-k="' + x.k + '">' + L.choices(x).map(function (c) { return '<option value="' + esc(c[0]) + '"' + (c[0] === v ? " selected" : "") + ">" + esc(c[1]) + "</option>"; }).join("") + "</select></div>";
		if (x.type === "check") return '<label class="rg-check"><input type="checkbox" id="' + id + '" data-k="' + x.k + '"' + (v ? " checked" : "") + "> " + esc(x.label) + "</label>";
		if (x.type === "area") return '<div class="tu-field rg-farea"><label for="' + id + '">' + esc(x.label) + '</label><textarea id="' + id + '" class="tu-input" data-k="' + x.k + '" spellcheck="false" placeholder="' + esc(x.ph) + '">' + esc(v) + "</textarea></div>";
		if (x.type === "num") return '<div class="tu-field rg-fnum"><label for="' + id + '">' + esc(x.label) + '</label><input id="' + id + '" class="tu-input" data-k="' + x.k + '" type="text" inputmode="numeric" autocomplete="off" value="' + esc(v) + '"' + (x.d === "" ? ' placeholder="any"' : "") + "></div>";
		return '<div class="tu-field' + (x.max > 60 ? " rg-farea" : "") + '"><label for="' + id + '">' + esc(x.label) + '</label><input id="' + id + '" class="tu-input" data-k="' + x.k + '" type="' + (x.type === "text" ? "text" : x.type) + '" autocomplete="off" value="' + esc(v) + '"' + (x.ph ? ' placeholder="' + esc(x.ph) + '"' : "") + "></div>";
	}
	function paintOpts() { $("opts").innerHTML = g.opts.map(field).join(""); if (window.MESSelect) window.MESSelect.auto($("opts"), 10); $("n").value = o.n; $("less").disabled = o.n <= 1; $("more").disabled = o.n >= g.n[1]; marks(); }
	function marks() { [].forEach.call($("ex").children, function (b, i) { var e = L.clean(g, Object.assign({}, L.defaults(g), g.ex[i][1])); b.setAttribute("aria-pressed", String(JSON.stringify(e) === JSON.stringify(L.clean(g, o)))); }); }
	function hasList() { return g.opts.some(function (x) { return x.priv; }); }
	function open(id, opts, st, quiet) {
		g = L.gen(id) || L.gen("words"); stopTimer(); o = L.clean(g, opts || SV.o[g.id] || {}); locks = {}; rot = 0; SV.last = g.id;
		$("ico").textContent = g.icon; $("title").textContent = g.name; $("about").textContent = g.about; $("sel").value = g.id;
		$("nbox").hidden = g.n[1] === 1; $("draw").textContent = g.id === "wheel" ? "🎡 Spin" : g.id === "teams" ? "👥 Make teams" : g.id === "gifts" ? "🎁 Draw names" : g.id === "yesno" ? "🎱 Ask" : "🎲 Draw";
		$("ex").innerHTML = g.ex.map(function (e, i) { return '<button type="button" class="tu-chip" data-ex="' + i + '">' + esc(e[0]) + "</button>"; }).join("");
		$("use").innerHTML = g.use.map(function (u) { return "<li>" + esc(u).replace(/mes\.fm\/([a-z-]+)/g, '<a href="/$1">mes.fm/$1</a>') + "</li>"; }).join("");
		$("timer").hidden = !g.timer; timerText(); $("link").hidden = !!g.secret || hasList(); $("linkl").hidden = !hasList();
		paintOpts(); tilesMark();
		if (st && st.length) { steps = st; need(function () { res = L.run(g.id, o, steps, { geo: geo }); paint(true); }); } else draw(quiet ? "quiet" : "");
	}
	function need(fn) { if (g.geo && !geo) { $("out").innerHTML = '<p class="rg-notel">Loading the map…</p>'; loadGeo().then(function (x) { if (!x) toast("The map could not be loaded, so countries are not named."); fn(); }); } else fn(); }
	function hint() { $("hint").textContent = g.special ? (g.id === "wheel" ? "Or press the space bar." : "") : Object.keys(locks).length ? "🔒 " + Object.keys(locks).length + " locked: Draw changes only the others." : "Space bar = draw. 🔓 keeps one while the others change, ☆ saves it."; }
	function address() { if (!history.replaceState) return; try { history.replaceState(history.state, "", location.pathname + L.encode(g.id, o, hasList() ? [] : steps, false)); } catch (e) { /* file: pages */ } }
	function draw(how) {
		var keep = Object.keys(locks).map(Number);
		if (g.id === "wheel" && o.rm && how !== "quiet" && res && res.one && res.one.items && !how) { var gone = false; o.list = o.list.split("\n").filter(function (l) { if (!gone && L.parseWheel(l)[0] && L.parseWheel(l)[0].n === res.one.items[res.one.i].n) { gone = true; return false; } return true; }).join("\n"); var ta = $("o-list"); if (ta) ta.value = o.list; }
		var st = { s: L.newSeed(), k: keep };
		need(function () {
			if (g.secret) res = L.draw(g, o, R.cryptoRng(), keep.reduce(function (a, i) { a[i] = res.items[i]; return a; }, {}), {});
			else if (keep.length && steps.length && steps.length < 40) { steps = steps.concat([st]); res = L.run(g.id, o, steps, { geo: geo }); }
			else { if (keep.length) { locks = {}; toast("Too many locked draws in a row: starting fresh"); } steps = [{ s: st.s, k: [] }]; res = L.run(g.id, o, steps, { geo: geo }); }
			if (res.items) Object.keys(locks).forEach(function (i) { if (+i >= res.items.length) delete locks[i]; });
			SV.o[g.id] = o; if (how !== "quiet" && !res.err && !g.secret && g.id !== "gifts" && g.special !== "table") { SV.hist.unshift({ g: g.id, t: L.textOf(g.id, res, o).slice(0, 400) }); SV.hist = SV.hist.slice(0, 30); paintHist(); }
			save(); paint(how !== "quiet"); hint(); address(); marks();
		});
	}
	function setOpt(k, v) { var b = o.n; o[k] = v; o = L.clean(g, o); if (k !== "n") o.n = b; locks = {}; }

	/* ---------- tiles ---------- */
	function sample(x) {
		var r = L.run(x.id, { n: x.id === "emoji" || x.id === "colors" ? 5 : x.id === "art" || x.id === "monsters" ? 2 : x.id === "words" || x.id === "animals" || x.id === "countries" ? 3 : x.id === "letters" ? 4 : 1 }, [{ s: L.newSeed() }], {}), it = r.items;
		if (x.id === "teams") return "Ann, Chloe, Dev 🆚 Ben, Ella, Finn"; if (x.id === "wheel") return "🎉 " + esc(r.one.items[r.one.i].n); if (x.id === "gifts") return "Ann 🎁 → ?"; if (x.id === "testdata") return esc(it[0].cells.slice(1, 4).join(", ")); if (x.id === "places") return esc(it[0].t); if (!it) return "";
		if (it[0].k === "color") return it.map(function (c) { return '<i style="background:' + c.hex + '"></i>'; }).join(""); if (it[0].k === "pal") return it[0].cols.map(function (c) { return '<i style="background:' + c.hex + '"></i>'; }).join(""); if (it[0].k === "art") return it.map(function (a) { return a.svg; }).join("");
		return esc(it.map(function (a) { return a.k === "pic" || a.e ? a.e + " " + a.t : a.t; }).join(x.id === "emoji" || x.id === "letters" ? " " : ", ")).slice(0, 150);
	}
	function tiles() {
		var groups = [], by = {}; L.G.forEach(function (x) { if (!by[x.group]) { by[x.group] = ""; groups.push(x.group); } by[x.group] += '<a class="rg-tile" href="' + esc(L.encode(x.id, {}, [])) + '" data-g="' + x.id + '" data-f="' + esc((x.name + " " + x.about + " " + x.ex.map(function (e) { return e[0]; }).join(" ") + " " + x.opts.map(function (q) { return q.type === "sel" ? L.choices(q).map(function (c) { return c[1]; }).join(" ") : ""; }).join(" ")).toLowerCase()) + '"><span aria-hidden="true">' + x.icon + "</span><b>" + esc(x.name) + '</b><span class="rg-samp">' + sample(x) + "</span></a>"; });
		by["Numbers and games"] = L.LINKS.map(function (x) { return '<a class="rg-tile" href="' + x[2] + '" data-f="' + esc((x[1] + " " + x[3]).toLowerCase()) + '"><span aria-hidden="true">' + x[0] + "</span><b>" + esc(x[1]) + '</b><span class="rg-samp">' + esc(x[3]) + "</span></a>"; }).join(""); groups.push("Numbers and games");
		$("tiles").innerHTML = groups.map(function (n) { return '<div class="rg-grp"><h3 class="rg-gh">' + esc(n) + '</h3><div class="rg-tg">' + by[n] + "</div></div>"; }).join(""); find(); tilesMark();
	}
	function tilesMark() { [].forEach.call($("tiles").querySelectorAll("[data-g]"), function (a) { if (a.getAttribute("data-g") === g.id) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current"); }); }
	function find() { var q = $("find").value.trim().toLowerCase().split(/\s+/).filter(Boolean), any = false; [].forEach.call($("tiles").children, function (gp) { var s = false; [].forEach.call(gp.querySelectorAll(".rg-tile"), function (t) { var y = q.every(function (w) { return t.getAttribute("data-f").indexOf(w) >= 0; }); t.hidden = !y; if (y) s = any = true; }); gp.hidden = !s; }); $("none").hidden = any; }

	/* ---------- saved + history ---------- */
	function paintFav() { $("favs").innerHTML = SV.fav.length ? SV.fav.map(function (f, i) { return "<li><span>" + (L.gen(f.g) ? L.gen(f.g).icon + " " : "") + esc(f.t) + '</span><button type="button" data-fc="' + i + '">Copy</button><button type="button" data-fx="' + i + '" aria-label="Remove">✕</button></li>'; }).join("") : "<li><span>Nothing saved yet. Press ☆ on a result you like.</span></li>"; $("favcopy").hidden = $("favclear").hidden = !SV.fav.length; }
	function paintHist() { $("hist").innerHTML = SV.hist.length ? SV.hist.map(function (f, i) { return "<li><span>" + (L.gen(f.g) ? L.gen(f.g).icon + " " : "") + esc(f.t) + '</span><button type="button" data-hc="' + i + '">Copy</button></li>'; }).join("") : "<li><span>No draws yet.</span></li>"; }

	/* ---------- timer ---------- */
	function mmss(s) { return Math.floor(s / 60) + ":" + ("0" + s % 60).slice(-2); }
	function timerText() { $("timer").textContent = tick ? "⏱ " + mmss(left) + " · stop" : "⏱ Start " + (g.timer >= 120 ? g.timer / 60 + " minutes" : g.timer + " seconds"); }
	function stopTimer() { clearInterval(tick); tick = 0; }
	function beep() { try { var C = new (window.AudioContext || window.webkitAudioContext)(), q = C.createOscillator(), v = C.createGain(); q.frequency.value = 660; v.gain.setValueAtTime(0.2, C.currentTime); v.gain.exponentialRampToValueAtTime(0.001, C.currentTime + 0.9); q.connect(v); v.connect(C.destination); q.start(); q.stop(C.currentTime + 0.9); setTimeout(function () { C.close(); }, 1200); } catch (e) { /* no sound here */ } }

	/* ---------- wiring ---------- */
	$("sel").innerHTML = (function () { var h = "", last = ""; L.G.forEach(function (x) { if (x.group !== last) { h += (last ? "</optgroup>" : "") + '<optgroup label="' + x.group + '">'; last = x.group; } h += '<option value="' + x.id + '">' + x.icon + " " + esc(x.name) + "</option>"; }); return h + "</optgroup>"; })();
	if (window.MESSelect) window.MESSelect.enhance($("sel"), { placeholder: "Search generators…", noun: "generators" });
	$("sel").addEventListener("change", function () { open(this.value); });
	$("draw").addEventListener("click", function () { draw(); });
	function count(v) { var b = o.n; setOpt("n", v); if (o.n !== b || true) { paintOpts(); draw("n"); } }
	$("less").addEventListener("click", function () { count(o.n - 1); }); $("more").addEventListener("click", function () { count(o.n + 1); }); $("n").addEventListener("change", function () { count(this.value); });
	$("ex").addEventListener("click", function (e) { var b = e.target.closest("[data-ex]"); if (!b) return; o = L.clean(g, Object.assign({}, L.defaults(g), g.ex[+b.getAttribute("data-ex")][1])); locks = {}; paintOpts(); draw("ex"); });
	$("opts").addEventListener("change", function (e) { var k = e.target.getAttribute("data-k"); if (!k) return; setOpt(k, e.target.type === "checkbox" ? e.target.checked : e.target.value); if (e.target.type !== "checkbox") e.target.value = o[k]; if (g.id === "wheel" && k === "rm") { SV.o[g.id] = o; save(); marks(); return; } draw("opt"); });
	$("opts").addEventListener("input", function (e) { if (e.target.tagName === "TEXTAREA") { o[e.target.getAttribute("data-k")] = e.target.value; SV.o[g.id] = o; save(); } });
	function png(it, name) { var im = new Image(), c = document.createElement("canvas"); c.width = c.height = 1200; im.onload = function () { c.getContext("2d").drawImage(im, 0, 0, 1200, 1200); c.toBlob(function (b) { if (window.MESAppSave && window.MESAppSave.blob) window.MESAppSave.blob(b, name); else file(name, b); toast("Saved as a picture"); }, "image/png"); }; im.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(it.svg.replace("<svg ", '<svg width="1200" height="1200" ')); }
	$("out").addEventListener("click", function (e) {
		var b = e.target.closest("button"); if (!b) return; var i;
		if (b.hasAttribute("data-hex")) { copy(b.getAttribute("data-hex"), "Copied " + b.getAttribute("data-hex")); return; }
		if (b.classList.contains("rg-gift")) { var on = b.getAttribute("aria-pressed") !== "true"; [].forEach.call($("out").querySelectorAll(".rg-gift"), function (x) { x.setAttribute("aria-pressed", "false"); x.querySelector("span").textContent = "🎁 press to see"; }); if (on) { b.setAttribute("aria-pressed", "true"); b.querySelector("span").textContent = "gives to " + b.getAttribute("data-to") + " (press to hide)"; } return; }
		if (b.hasAttribute("data-lock")) { i = +b.getAttribute("data-lock"); if (locks[i]) delete locks[i]; else locks[i] = 1; paint(false); hint(); var nb = $("out").querySelector('[data-lock="' + i + '"]'); if (nb) nb.focus(); return; }
		if (b.hasAttribute("data-fav")) { i = +b.getAttribute("data-fav"); var t = favText(res.items[i]); if (isFav(t)) SV.fav = SV.fav.filter(function (f) { return f.t !== t || f.g !== g.id; }); else SV.fav.unshift({ g: g.id, t: t }); SV.fav = SV.fav.slice(0, 200); save(); paintFav(); paint(false); return; }
		if (b.hasAttribute("data-i")) {
			var it = res.items[+b.getAttribute("data-i")], hid = b.querySelector(".rg-hid");
			if (hid) { hid.textContent = hid.textContent === hid.getAttribute("data-a") ? "Press to see the capital" : hid.getAttribute("data-a"); return; }
			if (it.href) { window.open(it.href, "_blank", "noopener"); return; }
			if (it.k === "place") { window.open("https://www.openstreetmap.org/?mlat=" + it.lat + "&mlon=" + it.lon + "#map=6/" + it.lat + "/" + it.lon, "_blank", "noopener"); return; }
			if (it.k === "art") { png(it, "mes-" + g.id + ".png"); return; }
			copy(favText(it), "Copied");
		}
	});
	$("copy").addEventListener("click", function () { var t = L.textOf(g.id, res, o); if (t) copy(t, "Copied"); else toast("Nothing to copy yet"); });
	$("link").addEventListener("click", function () { copy("https://mes.fm/random-generators" + L.encode(g.id, o, steps, false), "Link copied: it opens this same result"); });
	$("linkl").addEventListener("click", function () { copy("https://mes.fm/random-generators" + L.encode(g.id, o, steps, true), "Link copied, with your list and this result in it"); });
	$("save").addEventListener("click", function () { var t = L.textOf(g.id, res, o), it = res && res.items && res.items[0]; if (!t) { toast("Nothing to save yet"); return; } if (it && it.k === "art") { if (res.items.length === 1) png(it, "mes-" + g.id + ".png"); else { var c = Math.ceil(Math.sqrt(res.items.length)), rws = Math.ceil(res.items.length / c); file("mes-" + g.id + ".svg", '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + c * 420 + " " + rws * 420 + '">' + res.items.map(function (a, i) { return a.svg.replace("<svg ", '<svg x="' + (i % c) * 420 + '" y="' + Math.floor(i / c) * 420 + '" width="400" height="400" '); }).join("") + "</svg>", "image/svg+xml"); toast("Saved as one picture"); } return; } var csv = g.special === "table"; file("mes-" + g.id + (csv ? ".csv" : ".txt"), (csv ? "\ufeff" : "") + t, csv ? "text/csv;charset=utf-8" : ""); toast("Saved"); });
	$("timer").addEventListener("click", function () { if (tick) { stopTimer(); timerText(); return; } left = g.timer; tick = setInterval(function () { left--; if (left <= 0) { stopTimer(); beep(); toast("Time is up!"); } timerText(); }, 1000); timerText(); });
	$("tiles").addEventListener("click", function (e) { var a = e.target.closest("[data-g]"); if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); open(a.getAttribute("data-g")); $("main").scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" }); });
	$("find").addEventListener("input", find); $("mix").addEventListener("click", tiles);
	$("favs").addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; if (b.hasAttribute("data-fc")) copy(SV.fav[+b.getAttribute("data-fc")].t); else { SV.fav.splice(+b.getAttribute("data-fx"), 1); save(); paintFav(); paint(false); } });
	$("hist").addEventListener("click", function (e) { var b = e.target.closest("[data-hc]"); if (b) copy(SV.hist[+b.getAttribute("data-hc")].t); });
	$("favcopy").addEventListener("click", function () { copy(SV.fav.map(function (f) { return f.t; }).join("\n")); });
	$("favclear").addEventListener("click", function () { if (this.textContent !== "Really clear?") { var b = this; b.textContent = "Really clear?"; setTimeout(function () { b.textContent = "Clear"; }, 3000); return; } SV.fav = []; save(); this.textContent = "Clear"; paintFav(); paint(false); });
	document.addEventListener("keydown", function (e) { if (e.key !== " " || e.ctrlKey || e.metaKey || e.altKey) return; var t = e.target; if (t && t.closest && t.closest("input, textarea, select, button, a, summary, [contenteditable], [role=listbox], [role=dialog]")) return; var r = $("main").getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) return; e.preventDefault(); draw(); });
	function panel() { if (window.MESPanel) window.MESPanel.add($("main"), { bar: $("bar"), stage: $("stage"), title: "Random Generators" }); }
	if (window.MESPanel) panel(); else window.addEventListener("load", panel);

	var q = L.decode(location.search, location.hash);
	open(q ? q.id : SV.last || "words", q ? Object.assign({}, SV.o[q.id] && !q.steps.length ? SV.o[q.id] : {}, q.o) : null, q && q.steps.length ? q.steps : null, true);
	hint(); tiles(); paintFav(); paintHist();
	window.__mesRG = { open: open, draw: draw, state: function () { return { g: g.id, o: o, res: res, steps: steps, locks: locks }; } };
})();
