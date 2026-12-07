/* MES Midterm Grade Calculator -- pure maths (no DOM). Uses the Grade Calculator's lib (global GC; served first via lib_from).
 *   node: const MT = require('./tool_apps_src/midterm-grade-calculator/lib.js');   tests: node tool_apps_src/midterm-grade-calculator-tests.js
 *
 * Three questions:
 *   need  : grade so far G, the midterm counts M % of the grade, target T  -> midterm score needed = (T - G(100-M)/100) / M * 100
 *   after : G, M, midterm score S -> grade after the midterm = G(100-M)/100 + S*M/100 ; optional final exam F % and target -> score needed on the final
 *   hs    : high-school semester = Q1*w1 + Q2*w2 + midterm*w3 (weights in %, need not add to 100: they are normalised);
 *           midterm left blank -> the midterm score needed for the target.
 */
(function (root) {
	"use strict";
	var GC = root.GC || (typeof require !== "undefined" ? require("../gradecalculator/lib.js") : null);
	var num = GC.num, fix = GC.fix;

	// -> { status, needed, base, min, max, cur, w, target }  status: incomplete | bad | ok | secure | impossible
	function need(o) {
		var g = num(o.cur), w = num(o.w), t = num(o.target);
		var r = { status: "incomplete", needed: null, base: null, min: null, max: null, cur: g, w: w, target: t };
		if (g == null || w == null) return r;
		if (w <= 0 || w > 100 || g < 0) { r.status = "bad"; return r; }
		r.base = g * (100 - w) / 100; r.min = r.base; r.max = r.base + w;
		if (t == null) return r;
		r.needed = (t - r.base) / w * 100;
		r.status = r.needed <= 1e-9 ? "secure" : r.needed > 100 + 1e-9 ? "impossible" : "ok";
		return r;
	}
	// grade if the midterm (worth w %) comes back at `score`
	function gradeWith(g, w, score) { return g * (100 - w) / 100 + score * w / 100; }

	// -> { status, grade, change, finalNeeded, finalStatus }
	function after(o) {
		var g = num(o.cur), w = num(o.w), s = num(o.score);
		var r = { status: "incomplete", grade: null, change: null, finalNeeded: null, finalStatus: "incomplete" };
		if (g == null || w == null || s == null) return r;
		if (w <= 0 || w > 100 || g < 0 || s < 0) { r.status = "bad"; return r; }
		r.status = "ok"; r.grade = gradeWith(g, w, s); r.change = r.grade - g;
		var f = num(o.fw), t = num(o.target);
		if (f != null && t != null) {
			if (f <= 0 || f > 100) r.finalStatus = "bad";
			else {
				var c = GC.compute({ mode: "known", cur: String(r.grade), fw: String(f), target: String(t) });
				r.finalNeeded = c.needed; r.finalStatus = c.status;
			}
		}
		return r;
	}

	// high-school semester. parts = [{g, w}, ...] (the last one is the midterm exam). -> { status, grade, needed, wsum }
	function hs(parts, target) {
		var r = { status: "incomplete", grade: null, needed: null, wsum: 0, target: num(target), missing: -1 };
		var known = 0, kw = 0, wsum = 0, missing = [];
		for (var i = 0; i < parts.length; i++) {
			var g = num(parts[i].g), w = num(parts[i].w);
			if (w == null || w < 0) { if (w != null) { r.status = "bad"; return r; } continue; }
			wsum += w;
			if (g == null) missing.push(i); else { known += g * w; kw += w; }
		}
		r.wsum = wsum;
		if (wsum <= 0) return r;
		if (!missing.length) { r.status = "done"; r.grade = known / wsum; return r; }
		if (missing.length > 1 || r.target == null) return r;
		var mw = num(parts[missing[0]].w);
		if (!(mw > 0)) return r;
		r.missing = missing[0];
		r.needed = (r.target * wsum - known) / mw;
		r.grade = null;
		r.status = r.needed <= 1e-9 ? "secure" : r.needed > 100 + 1e-9 ? "impossible" : "ok";
		return r;
	}

	// common semester splits (Q1, Q2, midterm exam)
	var SPLITS = [[40, 40, 20], [45, 45, 10], [42.5, 42.5, 15], [37.5, 37.5, 25], [35, 35, 30]];

	// ?m=need&cur=78&w=25&t=80 / ?m=after&cur=&w=&s=&fw=&t= / ?m=hs&q1=&q2=&ex=&w1=&w2=&w3=&t=
	function fromQuery(q) {
		var p = {}; String(q || "").replace(/^\?/, "").split("&").forEach(function (kv) {
			if (!kv) return; var i = kv.indexOf("="); var k = decodeURIComponent(i < 0 ? kv : kv.slice(0, i)), v = i < 0 ? "" : decodeURIComponent(kv.slice(i + 1).replace(/\+/g, " "));
			if (/^[a-z0-9]{1,4}$/.test(k)) p[k] = v.slice(0, 12);
		});
		if (!p.m && !p.cur && !p.q1) return null;
		var m = p.m === "after" || p.m === "hs" ? p.m : "need";
		return { m: m, p: p };
	}
	function toQuery(m, o) {
		var keys = { need: ["cur", "w", "t"], after: ["cur", "w", "s", "fw", "t"], hs: ["q1", "q2", "ex", "w1", "w2", "w3", "t"] }[m];
		return "?m=" + m + keys.filter(function (k) { return o[k] != null && String(o[k]) !== ""; }).map(function (k) { return "&" + k + "=" + encodeURIComponent(o[k]); }).join("");
	}

	var MT = { need: need, after: after, hs: hs, gradeWith: gradeWith, SPLITS: SPLITS, fromQuery: fromQuery, toQuery: toQuery, num: num, fix: fix, letter: GC.letter };
	if (typeof module !== "undefined" && module.exports) module.exports = MT; else root.MT = MT;
})(typeof window !== "undefined" ? window : globalThis);
