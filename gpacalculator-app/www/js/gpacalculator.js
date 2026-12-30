/* MES GPA Calculator -- pure maths + share encoding (no DOM). Browser global `GP`; node: require('./tool_apps_src/gpacalculator/lib.js'); tests: node tool_apps_src/gpa-tests.js
 * course = { n (name), g (grade: a letter like "A-" or a percentage like "92"), c (credits), l ("r" regular | "h" honors | "a" AP / IB) }
 * workspace = { scale: "4" | "433", weighted: bool, prior: { gpa, credits }, terms: [{ name, courses }], cur: term index, plan: { target, credits } }
 */
(function (root) {
	"use strict";
	var SCALES = {
		"4": { max: 4.0, name: "4.0",
			letters: [["A+", 4.0], ["A", 4.0], ["A-", 3.7], ["B+", 3.3], ["B", 3.0], ["B-", 2.7], ["C+", 2.3], ["C", 2.0], ["C-", 1.7], ["D+", 1.3], ["D", 1.0], ["D-", 0.7], ["F", 0]],
			pct: [[93, 4.0], [90, 3.7], [87, 3.3], [83, 3.0], [80, 2.7], [77, 2.3], [73, 2.0], [70, 1.7], [67, 1.3], [65, 1.0], [0, 0]] },
		// 4.2 scale: like 4.0 but A+ = 4.2 (97% and up); some US high schools and colleges
		"42": { max: 4.2, name: "4.2",
			letters: [["A+", 4.2], ["A", 4.0], ["A-", 3.7], ["B+", 3.3], ["B", 3.0], ["B-", 2.7], ["C+", 2.3], ["C", 2.0], ["C-", 1.7], ["D+", 1.3], ["D", 1.0], ["D-", 0.7], ["F", 0]],
			pct: [[97, 4.2], [93, 4.0], [90, 3.7], [87, 3.3], [83, 3.0], [80, 2.7], [77, 2.3], [73, 2.0], [70, 1.7], [67, 1.3], [65, 1.0], [0, 0]] },
		"433": { max: 4.33, name: "4.33",
			letters: [["A+", 4.33], ["A", 4.0], ["A-", 3.67], ["B+", 3.33], ["B", 3.0], ["B-", 2.67], ["C+", 2.33], ["C", 2.0], ["C-", 1.67], ["D+", 1.33], ["D", 1.0], ["D-", 0.67], ["F", 0]],
			pct: [[90, 4.33], [85, 4.0], [80, 3.67], [77, 3.33], [73, 3.0], [70, 2.67], [67, 2.33], [63, 2.0], [60, 1.67], [55, 1.33], [50, 1.0], [0, 0]] },
		// Nigeria NUC 5-point scale (A 70+, B 60-69, C 50-59, D 45-49, E 40-44, F below 40)
		"5": { max: 5.0, name: "5.0",
			letters: [["A", 5], ["B", 4], ["C", 3], ["D", 2], ["E", 1], ["F", 0]],
			pct: [[70, 5], [60, 4], [50, 3], [45, 2], [40, 1], [0, 0]] },
		// Bangladesh SSC / HSC (education boards): A+ 80-100 = 5, A 70-79 = 4, A- 60-69 = 3.5, B 50-59 = 3, C 40-49 = 2, D 33-39 = 1, F below 33
		"bd": { max: 5.0, name: "SSC / HSC",
			letters: [["A+", 5], ["A", 4], ["A-", 3.5], ["B", 3], ["C", 2], ["D", 1], ["F", 0]],
			pct: [[80, 5], [70, 4], [60, 3.5], [50, 3], [40, 2], [33, 1], [0, 0]] },
		// India UGC 10-point CGPA (O 90+, A+ 80-89, A 70-79, B+ 60-69, B 50-59, C 45-49, P 40-44, F below 40)
		"10": { max: 10, name: "10",
			letters: [["O", 10], ["A+", 9], ["A", 8], ["B+", 7], ["B", 6], ["C", 5], ["P", 4], ["F", 0]],
			pct: [[90, 10], [80, 9], [70, 8], [60, 7], [50, 6], [45, 5], [40, 4], [0, 0]] },
		// the person's own scale (setCustom): starts as a copy of the 4.0 scale
		"c": null
	};
	var KEYS = ["4", "42", "433", "5", "bd", "10", "c"];
	// scales with no Honors / AP bonus
	function noWeight(k) { return k === "5" || k === "10" || k === "bd"; }
	var BONUS = { r: 0, h: 0.5, a: 1.0 };

	function num(v) {
		if (v == null) return null;
		var t = String(v).trim().replace(/%/g, "").replace(/\s+/g, "");
		if (t === "") return null;
		if (/^-?\d+,\d{1,2}$/.test(t)) t = t.replace(",", "."); else t = t.replace(/,/g, "");
		if (!/^-?(\d+\.?\d*|\.\d+)$/.test(t)) return null;
		var n = parseFloat(t); return isFinite(n) ? n : null;
	}
	function fix(n, d) { if (n == null || !isFinite(n)) return ""; var s = (Math.round(n * Math.pow(10, d)) / Math.pow(10, d)).toFixed(d); return Object.is(parseFloat(s), -0) ? (0).toFixed(d) : s; }

	// grade text -> { pts, kind: "letter" | "pct", label } or null.  Percentages are rounded first (as the old calculator did).
	function sc(key) { return SCALES[key] || SCALES["4"]; }
	function parseGrade(text, scale) {
		var S = sc(scale), t = String(text == null ? "" : text).trim();
		if (!t) return null;
		var m = /^([A-Za-z]{1,2})\s*([+\-−]?)$/.exec(t);
		if (m) {
			var L = m[1].toUpperCase() + (m[2] === "−" ? "-" : m[2]);
			if (L === "F+" || L === "F-") L = "F";
			for (var i = 0; i < S.letters.length; i++) if (S.letters[i][0].toUpperCase() === L) return { pts: S.letters[i][1], kind: "letter", label: S.letters[i][0] };
			return null;
		}
		var p = num(t);
		if (p == null || p < 0 || p > 110) return null;
		p = Math.round(p);
		for (var j = 0; j < S.pct.length; j++) if (p >= S.pct[j][0]) return { pts: S.pct[j][1], kind: "pct", label: letterFor(S.pct[j][1], scale) };
		return { pts: 0, kind: "pct", label: letterFor(0, scale) };
	}
	// the highest letter whose points are not above `pts` (on the 4.0 scale A+ and A are both 4.0: call it A)
	function letterFor(pts, scale) {
		var S = sc(scale), Ls = S.letters;
		if (pts == null) return "";
		for (var i = 0; i < Ls.length; i++) {
			if (Ls[i + 1] && /\+$/.test(Ls[i][0]) && Ls[i][1] === Ls[i + 1][1]) continue;   // A+ = A on the 4.0 scale: call it A
			if (pts + 1e-9 >= Ls[i][1]) return Ls[i][0];
		}
		return Ls.length ? Ls[Ls.length - 1][0] : "F";
	}
	// custom scale: { letters: [[letter, points]], pct: [[min %, points]] } -> cleaned (letters unique, sorted high to low, a 0 % row added)
	function cleanCustom(d) {
		var o = { letters: [], pct: [] }, seen = {};
		((d && d.letters) || []).forEach(function (a) {
			var L = String((a && a[0]) || "").trim().slice(0, 3), p = num(a && a[1]);
			if (!L || p == null || p < 0 || p > 100 || seen[L.toUpperCase()]) return; seen[L.toUpperCase()] = 1; o.letters.push([L, p]);
		});
		((d && d.pct) || []).forEach(function (a) { var c = num(a && a[0]), p = num(a && a[1]); if (c == null || p == null || c < 0 || c > 110 || p < 0 || p > 100) return; o.pct.push([c, p]); });
		o.letters.sort(function (a, b) { return b[1] - a[1]; }); o.pct.sort(function (a, b) { return b[0] - a[0]; });
		if (!o.letters.length) o.letters = SCALES["4"].letters.slice();
		if (!o.pct.length) o.pct = SCALES["4"].pct.slice();
		if (o.pct[o.pct.length - 1][0] !== 0) o.pct.push([0, 0]);
		return o;
	}
	function setCustom(d) {
		var c = cleanCustom(d), max = 0;
		c.letters.forEach(function (l) { if (l[1] > max) max = l[1]; }); c.pct.forEach(function (l) { if (l[1] > max) max = l[1]; });
		SCALES.c = { max: max || 4, name: "custom", letters: c.letters, pct: c.pct, custom: true };
		return c;
	}
	setCustom(null);
	// percent bands of a scale, low to high: [{ from, to, pts, label }] (to = the next cut-off, 100 at the top)
	function bands(scale) {
		var P = sc(scale).pct, out = [];
		for (var i = P.length - 1; i >= 0; i--) out.push({ from: P[i][0], to: i ? P[i - 1][0] : 100, pts: P[i][1], label: letterFor(P[i][1], scale) });
		return out.filter(function (b) { return b.to > b.from || b.from >= 100; });
	}
	// roughly what a GPA means on its scale: { sys: "us" | "ng" | "bd" | "in" | "c", tier: 0 (best) .. } (the page turns it into words)
	// us (4.0 / 4.2 / 4.33, A = 4): 3.7+ A range, 3.3+ B+ / A-, 3.0+ B, 2.5+ B- / C+, 2.0+ C, below 2.0
	// ng (Nigeria NUC classes): 4.5+ First class, 3.5+ 2:1, 2.4+ 2:2, 1.5+ Third, 1.0+ Pass, below
	// bd (SSC / HSC): 5.00 GPA-5, 4.5+, 4.0+, 3.0+, 2.0+, 1.0+ (pass), below
	// in (10-point CGPA): 9+, 8+, 6.5+, 5.5+, 4+ (pass), below; c (custom): share of the maximum 0.9 / 0.75 / 0.5 / 0.25
	var MEAN = { us: [3.7, 3.3, 3.0, 2.5, 2.0], ng: [4.5, 3.5, 2.4, 1.5, 1.0], bd: [5 - 1e-9, 4.5, 4.0, 3.0, 2.0, 1.0], "in": [9, 8, 6.5, 5.5, 4] };
	function meaning(gpa, scale) {
		if (gpa == null || !isFinite(gpa)) return null;
		var sys = scale === "5" ? "ng" : scale === "bd" ? "bd" : scale === "10" ? "in" : scale === "c" ? "c" : "us", cuts = sys === "c" ? [0.9, 0.75, 0.5, 0.25].map(function (f) { return f * (sc("c").max || 4); }) : MEAN[sys];
		var g = Math.round(gpa * 100) / 100, i = 0;
		while (i < cuts.length && g < cuts[i] - 1e-9) i++;
		return { sys: sys, tier: i };
	}
	// 0 (worst) .. 1 (best) for colouring
	function frac(pts, scale) { var m = sc(scale).max || 4; return Math.max(0, Math.min(1, pts / m)); }
	// the courses of one term with their numbers, and how much each moves the GPA:
	// lift = GPA with this course - GPA without it (null when it is the only course)
	function rows(courses, scale, weighted) {
		var t = term(courses, scale, weighted), out = [];
		(courses || []).forEach(function (c, i) {
			var g = parseGrade((c.g || "").trim(), scale); if (!g) return;
			var cr = (c.c || "").trim() === "" ? 1 : num(c.c); if (cr == null || cr < 0) return;
			var pts = g.pts + (weighted && g.pts > 0 ? (BONUS[c.l] || 0) : 0), rest = t.credits - cr;
			out.push({ i: i, n: c.n || "", g: (c.g || "").trim(), kind: g.kind, label: g.label, pts: pts, cr: cr, qp: pts * cr,
				lift: t.gpa == null || rest <= 0 ? null : t.gpa - (t.qp - pts * cr) / rest });
		});
		return out;
	}
	// credits per letter, best letter first: [{ label, pts, credits, courses }]
	function byLetter(list, scale) {
		var m = {}, out = [];
		list.forEach(function (r) { var L = letterFor(r.pts, scale); if (!m[L]) { m[L] = { label: L, pts: 0, credits: 0, courses: 0 }; out.push(m[L]); } m[L].credits += r.cr; m[L].courses++; });
		sc(scale).letters.forEach(function (l) { if (m[l[0]]) m[l[0]].pts = l[1]; });
		return out.sort(function (a, b) { return b.pts - a.pts; });
	}
	// running cumulative GPA after each term (prior work first)
	function trend(ws) {
		var all = overall(ws), cr = 0, qp = 0, out = [];
		if (all.hasPrior) { cr = num(ws.prior.credits); qp = num(ws.prior.gpa) * cr; }
		all.terms.forEach(function (t, i) { cr += t.credits; qp += t.qp; out.push({ i: i, name: ws.terms[i].name, gpa: t.gpa, credits: t.credits, cum: cr > 0 ? qp / cr : null }); });
		return out;
	}
	// GPA needed next term for every credit load from 1 to `upTo`
	function needCurve(all, scale, target, upTo) {
		var T = num(target), out = []; if (T == null) return out;
		for (var n = 1; n <= upTo; n++) out.push([n, (T * (all.credits + n) - all.qp) / n]);
		return out;
	}

	// one term: courses -> { gpa, credits, qp, used, skipped }; blank credits count as 1
	function term(courses, scale, weighted) {
		var o = { gpa: null, credits: 0, qp: 0, used: 0, skipped: 0 };
		(courses || []).forEach(function (c) {
			var gTxt = (c.g || "").trim(), cTxt = (c.c || "").trim();
			if (!gTxt && !cTxt) return;
			var g = parseGrade(gTxt, scale), cr = cTxt === "" ? 1 : num(cTxt);
			if (!g || cr == null || cr < 0) { o.skipped++; return; }
			var pts = g.pts + (weighted && g.pts > 0 ? (BONUS[c.l] || 0) : 0);
			o.credits += cr; o.qp += pts * cr; o.used++;
		});
		if (o.credits > 0) o.gpa = o.qp / o.credits;
		return o;
	}
	// everything: prior work + every term
	function overall(ws) {
		var prior = { gpa: num(ws.prior && ws.prior.gpa), credits: num(ws.prior && ws.prior.credits) }, terms = ws.terms.map(function (t) { return term(t.courses, ws.scale, ws.weighted); });
		var credits = 0, qp = 0, hasPrior = prior.gpa != null && prior.credits != null && prior.credits > 0;
		if (hasPrior) { credits += prior.credits; qp += prior.gpa * prior.credits; }
		terms.forEach(function (t) { credits += t.credits; qp += t.qp; });
		return { terms: terms, credits: credits, qp: qp, gpa: credits > 0 ? qp / credits : null, hasPrior: hasPrior, skipped: terms.reduce(function (a, t) { return a + t.skipped; }, 0) };
	}
	// GPA needed over `credits` future credits to reach `target`
	function planNeeded(all, scale, target, credits) {
		var T = num(target), N = num(credits), S = sc(scale);
		if (T == null || N == null || N <= 0) return null;
		var need = (T * (all.credits + N) - all.qp) / N;
		return { need: need, status: need > S.max + 1e-9 ? "impossible" : need <= 1e-9 ? "secure" : "ok", max: S.max };
	}

	/* ---------- sharing ---------- */
	function b64e(str) { var b = typeof Buffer !== "undefined" ? Buffer.from(str, "utf8").toString("base64") : btoa(unescape(encodeURIComponent(str))); return b.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
	function b64d(s) { s = String(s).replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "="; return typeof Buffer !== "undefined" ? Buffer.from(s, "base64").toString("utf8") : decodeURIComponent(escape(atob(s))); }
	function blankCourse() { return { n: "", g: "", c: "", l: "r" }; }
	function blankTerm(name) { var cs = []; for (var i = 0; i < 5; i++) cs.push(blankCourse()); return { name: name || "Term 1", courses: cs }; }
	function blankWs() { return { scale: "4", weighted: false, prior: { gpa: "", credits: "" }, terms: [blankTerm("Term 1")], cur: 0, plan: { target: "", credits: "" }, custom: null }; }
	function trim(cs) { var o = cs.map(function (c) { return [c.n || "", c.g || "", c.c || "", c.l === "h" ? "h" : c.l === "a" ? "a" : ""]; }); while (o.length && !o[o.length - 1].slice(0, 3).join("")) o.pop(); return o; }
	function encode(ws, onlyCur) {
		var terms = onlyCur ? [ws.terms[ws.cur]] : ws.terms;
		return "1" + b64e(JSON.stringify([ws.scale, ws.weighted ? 1 : 0, [ws.prior.gpa || "", ws.prior.credits || ""], terms.map(function (t) { return [t.name || "", trim(t.courses)]; }), onlyCur ? 0 : ws.cur, [ws.plan.target || "", ws.plan.credits || ""]].concat(ws.scale === "c" && ws.custom ? [[ws.custom.letters, ws.custom.pct]] : [])));
	}
	function decode(s) {
		try {
			s = String(s || ""); if (s.charAt(0) !== "1") return null;
			var j = JSON.parse(b64d(s.slice(1))); if (!Array.isArray(j) || !Array.isArray(j[3])) return null;
			var ws = blankWs();
			ws.scale = KEYS.indexOf(j[0]) >= 0 ? j[0] : "4"; ws.weighted = !!j[1];
			if (Array.isArray(j[6])) ws.custom = cleanCustom({ letters: (j[6][0] || []).slice(0, 20), pct: (j[6][1] || []).slice(0, 20) });
			if (ws.scale === "c" && !ws.custom) ws.scale = "4";
			ws.prior = { gpa: String((j[2] || [])[0] || "").slice(0, 8), credits: String((j[2] || [])[1] || "").slice(0, 8) };
			ws.terms = j[3].slice(0, 30).map(function (t, i) {
				var cs = (Array.isArray(t[1]) ? t[1] : []).slice(0, 80).map(function (a) { return { n: String(a[0] || "").slice(0, 60), g: String(a[1] || "").slice(0, 10), c: String(a[2] || "").slice(0, 8), l: a[3] === "h" || a[3] === "a" ? a[3] : "r" }; });
				while (cs.length < 5) cs.push(blankCourse());
				return { name: String(t[0] || "Term " + (i + 1)).slice(0, 40), courses: cs };
			});
			if (!ws.terms.length) return null;
			ws.cur = +j[4] >= 0 && +j[4] < ws.terms.length ? +j[4] : 0;
			ws.plan = { target: String((j[5] || [])[0] || "").slice(0, 6), credits: String((j[5] || [])[1] || "").slice(0, 6) };
			return ws;
		} catch (e) { return null; }
	}
	// the 2013-2025 /gpacalculator/s/<id> links: { type: "percentage" | "letter", scale: "4" | "433", grades: [[percent | GPA points, credits], ...] }
	function fromOldShare(d) {
		if (typeof d === "string") { try { d = JSON.parse(d); } catch (e) { return null; } }
		if (!d || !Array.isArray(d.grades) || !d.grades.length) return null;
		var ws = blankWs(); ws.scale = d.scale === "433" ? "433" : "4";
		var S = SCALES[ws.scale], courses = d.grades.filter(Array.isArray).map(function (a) {
			var g = a[0] == null ? "" : String(a[0]);
			if (d.type === "letter") {   // old selects stored the points of the chosen letter
				var pts = parseFloat(g), found = "";
				if (isFinite(pts) && pts > 0) S.letters.some(function (L) { if (Math.abs(L[1] - pts) < 0.005 && !(L[0] === "A+" && pts === 4.0)) { found = L[0]; return true; } return false; });
				else if (g !== "" && isFinite(pts)) found = "F";
				g = found;
			}
			return { n: "", g: g, c: a[1] == null ? "" : String(a[1]), l: "r" };
		});
		if (!courses.length) return null;
		while (courses.length < 5) courses.push(blankCourse());
		ws.terms[0].courses = courses; return ws;
	}

	// quick box: "92 85 78", "92, 85, 78", "92x4 85x3 B+" -> { items: [{ t, g, c, pct }], bad: [text], gpa, credits, avg }. A comma and ONE digit is a decimal ("92,5"), otherwise it separates.
	function quick(text, scale) {
		var t = String(text == null ? "" : text).replace(/(\d),(\d)(?!\d)/g, "$1.$2").replace(/\s*%/g, "%").replace(/\s*[x\u00d7*]\s*(?=\d)/gi, "x"), out = { items: [], bad: [], gpa: null, credits: 0, avg: null }, sum = 0, ps = 0, allPct = true;
		t.split(/[\s,;|\/]+/).forEach(function (w) {
			if (!w) return; var m = /^(.+?)x(\d+(?:\.\d+)?)$/i.exec(w), gr = (m ? m[1] : w).replace(/%$/, ""), c = m ? parseFloat(m[2]) : 1, g = parseGrade(gr, scale);
			if (!g || !(c > 0)) { out.bad.push(w); return; }
			var p = num(gr); if (p == null) allPct = false; else ps += p * c;
			out.items.push({ t: gr, g: g, c: m ? m[2] : "", pct: p != null }); sum += g.pts * c; out.credits += c;
		});
		if (out.items.length) { out.gpa = sum / out.credits; if (allPct) out.avg = ps / out.credits; }
		return out;
	}
	var GP = { quick: quick, SCALES: SCALES, KEYS: KEYS, noWeight: noWeight, meaning: meaning, cleanCustom: cleanCustom, setCustom: setCustom, bands: bands, frac: frac, rows: rows, byLetter: byLetter, trend: trend, needCurve: needCurve, num: num, fix: fix, parseGrade: parseGrade, letterFor: letterFor, term: term, overall: overall, planNeeded: planNeeded, blankCourse: blankCourse, blankTerm: blankTerm, blankWs: blankWs, encode: encode, decode: decode, fromOldShare: fromOldShare };
	if (typeof module !== "undefined" && module.exports) module.exports = GP; else root.GP = GP;
})(typeof window !== "undefined" ? window : globalThis);

/* MES GPA Calculator 2.0 -- mes.fm/gpacalculator (UI; maths + share encoding in lib.js, global GP).
 * localStorage "mes-gpacalculator:v1"; ?s=<encoded workspace> carries it to another device; the old /gpacalculator/s/<id> links still resolve via /api/share?calc=gpa.
 * 2026-12-03: charts (GPA meter, credits by grade donut, per-course points + effect-on-GPA bars, percent-to-grade strip, term trend, what-GPA-do-I-need curve),
 * more scales (5.0 Nigeria, 10-point CGPA India, your own custom scale) and translated pages: every string goes through T(english);
 * language pages set window.GP_I18N = {code, s: {English: translation}} first (tool_apps_src/gpacalculator/i18n/<code>.json, keys from i18n/extract.js).
 */
(function () {
	"use strict";
	var $ = function (id) { return document.getElementById(id); };
	var root = $("gp");
	if (!root || !window.GP) return;
	var L = window.GP_I18N || null;
	function T(s, v) { var t = L && L.s && L.s[s]; if (typeof t !== "string" || !t) t = s; return v ? t.replace(/\{(\w+)\}/g, function (m, k) { return v[k] != null ? v[k] : m; }) : t; }
	var PAGE = location.pathname.replace(/\/+$/, "") || "/gpacalculator";
	var KEY = "mes-gpacalculator:v1";
	var EXAMPLES = [
		[T("Letters and credits"), { scale: "4", terms: [["Fall", [["Calculus", "A-", "4"], ["Physics", "B+", "4"], ["History", "B", "3"], ["English", "A", "3"]]]] }],
		[T("Percentages"), { scale: "4", terms: [["Semester", [["Math", "92", "3"], ["Biology", "85", "4"], ["Spanish", "78", "3"], ["Art", "96", "2"]]]] }],
		[T("Cumulative, two terms"), { scale: "4", prior: ["3.4", "45"], terms: [["Fall", [["Chem", "A-", "4"], ["Stats", "B", "3"], ["Writing", "A", "3"]]], ["Spring", [["Orgo", "B+", "4"], ["Econ", "A-", "3"]]]] }],
		[T("10-point CGPA"), { scale: "10", terms: [["Semester 1", [["Maths", "86", "4"], ["Physics", "74", "4"], ["Chemistry", "A+", "3"], ["English", "O", "2"]]]] }]
	];
	var SCALE_NAMES = { "4": "4.0", "42": "4.2", "433": "4.33", "bd": T("SSC / HSC"), "5": "5.0", "10": "10", "c": T("Custom") };
	function sname(k) { return k === "c" ? T("custom") : SCALE_NAMES[k]; }
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function f2(n) { return GP.fix(n, 2); }
	function fc(n) { return GP.fix(n, 2).replace(/\.?0+$/, ""); }
	var ws, memOnly = false;

	/* ---------- custom scale: editor rows [letter, points, from %] <-> {letters, pct} ---------- */
	function rowsFromScale(S) {
		var cut = {}; S.pct.forEach(function (p) { if (cut[p[1]] == null) cut[p[1]] = p[0]; });
		return S.letters.map(function (l, i) { var dup = S.letters[i + 1] && S.letters[i + 1][1] === l[1]; return [l[0], String(l[1]), dup || cut[l[1]] == null || cut[l[1]] === 0 && l[1] !== 0 ? "" : String(cut[l[1]])]; });
	}
	function customFromRows(rows) {
		var c = GP.cleanCustom({ letters: rows.map(function (r) { return [r[0], r[1]]; }), pct: rows.filter(function (r) { return String(r[2]).trim() !== ""; }).map(function (r) { return [r[2], r[1]]; }) });
		c.rows = rows; return c;
	}
	function applyCustom() { if (!ws.custom) ws.custom = customFromRows(rowsFromScale(GP.SCALES["4"])); GP.setCustom(ws.custom); }

	function normalise(w) {
		w.scale = GP.KEYS.indexOf(w.scale) >= 0 ? w.scale : "4"; w.weighted = !!w.weighted;
		w.prior = { gpa: String((w.prior || {}).gpa || ""), credits: String((w.prior || {}).credits || "") };
		w.plan = { target: String((w.plan || {}).target || ""), credits: String((w.plan || {}).credits || "") };
		if (w.custom && (Array.isArray(w.custom.rows) || Array.isArray(w.custom.letters))) {
			var rows = Array.isArray(w.custom.rows) ? w.custom.rows : rowsFromScale(GP.cleanCustom(w.custom));
			w.custom = customFromRows(rows.slice(0, 20).map(function (r) { return [String(r[0] || "").slice(0, 3), String(r[1] == null ? "" : r[1]).slice(0, 6), String(r[2] == null ? "" : r[2]).slice(0, 6)]; }));
		} else w.custom = null;
		if (!Array.isArray(w.terms) || !w.terms.length) w.terms = [GP.blankTerm(T("Term {n}", { n: 1 }))];
		w.terms.forEach(function (t) { t.name = String(t.name || T("Term")); if (!Array.isArray(t.courses)) t.courses = []; t.courses = t.courses.map(function (c) { return { n: String(c.n || ""), g: String(c.g || ""), c: String(c.c || ""), l: c.l === "h" || c.l === "a" ? c.l : "r" }; }); if (!t.courses.length) while (t.courses.length < 5) t.courses.push(GP.blankCourse()); });
		if (!(w.cur >= 0 && w.cur < w.terms.length)) w.cur = 0;
		ws = w; if (w.scale === "c" || w.custom) applyCustom();
		return w;
	}
	function blank() { var w = GP.blankWs(); w.terms = [GP.blankTerm(T("Term {n}", { n: 1 }))]; return w; }
	function load() { try { var s = JSON.parse(localStorage.getItem(KEY) || "null"); if (s && Array.isArray(s.terms)) return normalise(s); } catch (e) { memOnly = true; } return normalise(blank()); }
	function term() { return ws.terms[ws.cur]; }
	function save() {
		try { localStorage.setItem(KEY, JSON.stringify(ws)); memOnly = false; } catch (e) { memOnly = true; }
		$("gp-store-note").textContent = memOnly ? T("Storage is unavailable, so your courses will be lost when you close the app. Copy a link to keep them.") : T("Saved on this device.");
	}
	function toast(msg) {
		var t = $("gp-toast"); if (!t) { t = document.createElement("div"); t.id = "gp-toast"; t.className = "tu-toast"; document.body.appendChild(t); }
		t.textContent = msg; t.classList.add("tu-toast--show"); clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove("tu-toast--show"); }, 1700);
	}
	function copy(text, msg) {
		function fb() { var ta = document.createElement("textarea"); ta.value = text; ta.style.cssText = "position:fixed;left:-9999px;top:0"; document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); toast(msg); } catch (e) { toast(T("Copy failed")); } document.body.removeChild(ta); }
		if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext) navigator.clipboard.writeText(text).then(function () { toast(msg); }, fb); else fb();
	}
	function notice(h) { var n = $("gp-notice"); n.innerHTML = h || ""; n.hidden = !h; }
	function undoNote(msg, snap) { notice(esc(msg) + ' <button type="button" class="tu-chip" id="gp-undo">' + T("Undo") + "</button>"); $("gp-undo").onclick = function () { normalise(JSON.parse(snap)); save(); renderAll(); notice(""); }; }

	/* ---------- colours: 0 (fail) .. 1 (top grade) -> red .. amber .. green ---------- */
	var FAM = { O: [150, 30], A: [140, 34], B: [208, 42], C: [38, 40], D: [22, 44], E: [10, 44], P: [22, 44], F: [0, 46] };
	function col(fr) { var h = fr >= 0.86 ? 140 : fr >= 0.66 ? 208 : fr >= 0.45 ? 38 : fr > 0 ? 22 : 0; return "hsl(" + h + ",62%,40%)"; }
	// one colour per letter family (A green, B blue, C amber, D orange, F red); "+" a little darker, "-" a little lighter
	function colP(pts) {
		var L = GP.letterFor(pts, ws.scale), f = FAM[L.charAt(0)];
		if (!f || ws.scale === "c" && !/^[A-FOP][+-]?$/.test(L)) return col(GP.frac(pts, ws.scale));
		var l = f[1] + (/\+$/.test(L) ? -5 : /-$/.test(L) ? 7 : 0);
		return "hsl(" + f[0] + "," + (f[0] === 38 ? 80 : 62) + "%," + l + "%)";
	}

	/* ---------- options ---------- */
	function fillOpts() {
		[].forEach.call($("gp-scale").children, function (b) { b.setAttribute("aria-pressed", String(b.dataset.scale === ws.scale)); });
		$("gp-weighted").checked = ws.weighted; $("gp-pgpa").value = ws.prior.gpa; $("gp-pcr").value = ws.prior.credits; $("gp-ptarget").value = ws.plan.target; $("gp-pnext").value = ws.plan.credits;
		$("gp-priorbox").open = !!(ws.prior.gpa || ws.prior.credits);
		$("gp-letters").innerHTML = GP.SCALES[ws.scale].letters.map(function (l) { return '<option value="' + esc(l[0]) + '">'; }).join("");
		$("gp-tname").value = term().name;
		$("gp-scale-note").textContent = { "4": T("The usual US scale: A = 4.0, 93% and up."), "42": T("Like the 4.0 scale, but A+ = 4.2 (97% and up)."), "433": T("A+ = 4.33 (many Canadian and some US colleges)."), "bd": T("Bangladesh SSC / HSC: A+ = 5 (80% and up), A = 4, A- = 3.5, B = 3, C = 2, D = 1 (33%), F below 33%."), "5": T("Nigeria and some other countries: A = 5 (70% and up), E = 1."), "10": T("India (UGC CBCS 10-point CGPA): O = 10 (90% and up), A+ = 9, P = 4."), "c": T("Type your school's own letters, points and percentages below.") }[ws.scale];
		$("gp-custom").hidden = ws.scale !== "c"; if (ws.scale === "c") renderCustom();
		$("gp-wbox").hidden = GP.noWeight(ws.scale);
	}
	$("gp-scale").addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; ws.scale = b.dataset.scale; if (ws.scale === "c") applyCustom(); save(); fillOpts(); renderRows(); update(); });
	$("gp-weighted").addEventListener("change", function () { ws.weighted = this.checked; save(); renderRows(); update(); });
	[["gp-pgpa", "prior", "gpa"], ["gp-pcr", "prior", "credits"], ["gp-ptarget", "plan", "target"], ["gp-pnext", "plan", "credits"]].forEach(function (p) { $(p[0]).addEventListener("input", function () { ws[p[1]][p[2]] = this.value; save(); update(); }); });
	$("gp-tname").addEventListener("input", function () { term().name = this.value; var t = $("gp-terms").querySelector('.gp-tab[data-i="' + ws.cur + '"]'); if (t) t.textContent = this.value || T("Term"); save(); update(); });

	/* custom scale editor */
	function renderCustom() {
		var rows = ws.custom.rows;
		$("gp-crows").innerHTML = '<thead><tr><th>' + T("Letter") + "</th><th>" + T("Points") + "</th><th>" + T("From %") + '</th><th></th></tr></thead><tbody>' + rows.map(function (r, i) {
			return '<tr data-i="' + i + '"><td><input class="tu-input" data-c="0" maxlength="3" value="' + esc(r[0]) + '" aria-label="' + T("Letter") + '"></td><td><input class="tu-input" data-c="1" inputmode="decimal" maxlength="6" value="' + esc(r[1]) + '" aria-label="' + T("Points") + '"></td><td><input class="tu-input" data-c="2" inputmode="decimal" maxlength="6" placeholder="–" value="' + esc(r[2]) + '" aria-label="' + T("From %") + '"></td><td><button type="button" class="tu-btn tu-btn--ghost gp-cdel" title="' + T("Remove this row") + '" aria-label="' + T("Remove this row") + '">✕</button></td></tr>';
		}).join("") + "</tbody>";
	}
	function customChanged(redraw) { ws.custom = customFromRows(ws.custom.rows); GP.setCustom(ws.custom); save(); if (redraw) renderCustom(); $("gp-letters").innerHTML = GP.SCALES.c.letters.map(function (l) { return '<option value="' + esc(l[0]) + '">'; }).join(""); renderRows(); update(); }
	$("gp-crows").addEventListener("input", function (e) { var c = e.target.dataset.c, tr = e.target.closest("tr"); if (c == null || !tr) return; ws.custom.rows[+tr.dataset.i][+c] = e.target.value; customChanged(false); });
	$("gp-crows").addEventListener("click", function (e) { var b = e.target.closest(".gp-cdel"); if (!b) return; ws.custom.rows.splice(+b.closest("tr").dataset.i, 1); if (!ws.custom.rows.length) ws.custom.rows.push(["A", "4", "90"]); customChanged(true); });
	$("gp-cadd").onclick = function () { ws.custom.rows.push(["", "", ""]); customChanged(true); var ins = $("gp-crows").querySelectorAll("tbody tr:last-child input"); if (ins[0]) ins[0].focus(); };
	$("gp-cfrom").addEventListener("click", function (e) { var b = e.target.closest("[data-from]"); if (!b) return; ws.custom.rows = rowsFromScale(GP.SCALES[b.dataset.from]); customChanged(true); });

	/* ---------- terms ---------- */
	function renderTerms() {
		$("gp-terms").innerHTML = ws.terms.map(function (t, i) { return '<button type="button" role="tab" class="gp-tab" data-i="' + i + '" aria-selected="' + (i === ws.cur) + '">' + esc(t.name || T("Term")) + "</button>"; }).join("") +
			'<button type="button" class="gp-tab gp-tab--add" id="gp-addterm">' + T("+ Term") + "</button>" +
			(ws.terms.length > 1 ? '<button type="button" class="gp-tab gp-tab--del" id="gp-delterm" title="' + T("Delete this term") + '" aria-label="' + T("Delete this term") + '">🗑</button>' : "");
	}
	$("gp-terms").addEventListener("click", function (e) {
		if (e.target.closest("#gp-addterm")) { ws.terms.push(GP.blankTerm(T("Term {n}", { n: ws.terms.length + 1 }))); ws.cur = ws.terms.length - 1; save(); renderAll(); $("gp-tname").select(); return; }
		if (e.target.closest("#gp-delterm")) { var snap = JSON.stringify(ws); ws.terms.splice(ws.cur, 1); ws.cur = Math.min(ws.cur, ws.terms.length - 1); save(); renderAll(); undoNote(T("Term deleted."), snap); return; }
		var t = e.target.closest(".gp-tab"); if (t && t.dataset.i != null) { ws.cur = +t.dataset.i; save(); renderAll(); }
	});

	/* ---------- course rows ---------- */
	function ptsTxt(g) { return g ? T("{n} pts", { n: f2(g.pts) }) : ""; }
	function rowHtml(c, i) {
		var g = GP.parseGrade(c.g, ws.scale), bad = c.g.trim() && !g, W = ws.weighted && !GP.noWeight(ws.scale);
		return '<div class="gp-row rw-row" data-i="' + i + '"><span class="gp-n rw-num">' + (i + 1) + '</span>' +
			'<div class="gp-f rw-f rw-name gp-f-n"><label>' + T("Course") + '</label><input class="tu-input" data-k="n" type="text" maxlength="60" autocomplete="off" placeholder="' + T("optional") + '" value="' + esc(c.n) + '"></div>' +
			'<div class="gp-f rw-f gp-f-g"><label>' + T("Grade") + '</label><input class="tu-input' + (bad ? " gp-bad" : "") + '" data-k="g" type="text" list="gp-letters" autocomplete="off" autocapitalize="characters" placeholder="' + T("A- or 92") + '" value="' + esc(c.g) + '" aria-invalid="' + !!bad + '"></div>' +
			'<div class="gp-f rw-f gp-f-c"><label>' + T("Credits") + '</label><input class="tu-input" data-k="c" type="text" inputmode="decimal" autocomplete="off" placeholder="1" value="' + esc(c.c) + '"></div>' +
			(W ? '<div class="gp-f rw-f gp-f-l"><label>' + T("Level") + '</label><select class="tu-select" data-k="l"><option value="r"' + (c.l === "r" ? " selected" : "") + ">" + T("Regular") + '</option><option value="h"' + (c.l === "h" ? " selected" : "") + ">" + T("Honors") + '</option><option value="a"' + (c.l === "a" ? " selected" : "") + ">" + T("AP / IB") + "</option></select></div>" : "") +
			'<span class="gp-pts rw-pts" data-pts>' + ptsTxt(g) + '</span>' +
			'<button type="button" class="tu-btn tu-btn--ghost gp-del rw-del" title="' + T("Remove this course") + '" aria-label="' + T("Remove course {n}", { n: i + 1 }) + '">✕</button></div>';
	}

	/* ---------- row layout options: names on / off, table layout. One preference shared by the grade, GPA and weighted-average calculators ---------- */
	var RW = { names: true, table: false, KEY: "mes-rowprefs:v1" };
	try { var rwo = JSON.parse(localStorage.getItem(RW.KEY) || "{}"); if (rwo.names === false) RW.names = false; if (rwo.table === true) RW.table = true; } catch (e) {}
	function rwBar(box, redraw) {
		var bar = document.createElement("div"); bar.className = "rw-bar";
		bar.innerHTML = '<button type="button" class="tu-chip" data-rw="names" title="' + T("Show or hide the name field on every row (rows are then just numbered)") + '">' + T("Names") + '</button><button type="button" class="tu-chip" data-rw="table" title="' + T("Compact table layout for quick entry") + '">' + T("Table layout") + "</button>";
		box.parentNode.insertBefore(bar, box);
		bar.addEventListener("click", function (e) { var b = e.target.closest("[data-rw]"); if (!b) return; RW[b.dataset.rw] = !RW[b.dataset.rw]; try { localStorage.setItem(RW.KEY, JSON.stringify({ names: RW.names, table: RW.table })); } catch (x) {} redraw(); });
	}
	function rwDecorate(box) {
		box.dataset.names = RW.names ? "1" : "0"; box.dataset.table = RW.table ? "1" : "0";
		var bar = box.previousElementSibling; if (bar && bar.classList.contains("rw-bar")) [].forEach.call(bar.children, function (b) { b.setAttribute("aria-pressed", String(!!RW[b.dataset.rw])); });
		var first = box.querySelector(".rw-row"); if (!first) return;
		var f = [].slice.call(first.querySelectorAll(".rw-f")), nOther = f.filter(function (x) { return !x.classList.contains("rw-name"); }).length, pts = !!first.querySelector(".rw-pts");
		box.style.setProperty("--rw-cols", "1.7em " + (RW.names ? "minmax(0,1.6fr) " : "") + "repeat(" + nOther + ",minmax(0,1fr)) " + (pts ? "3.6em " : "") + "2.3em");
		if (RW.table) { var h = '<div class="rw-head"><span>#</span>'; f.forEach(function (x) { if (RW.names || !x.classList.contains("rw-name")) h += "<span>" + esc(x.querySelector("label").textContent) + "</span>"; }); box.insertAdjacentHTML("afterbegin", h + (pts ? "<span>" + T("Pts") + "</span>" : "") + "<span></span></div>"); }
	}
	function renderRows() { $("gp-rows").innerHTML = term().courses.map(rowHtml).join(""); rwDecorate($("gp-rows")); }
	rwBar($("gp-rows"), renderRows);
	$("gp-rows").addEventListener("input", function (e) {
		var row = e.target.closest(".gp-row"); if (!row) return; var c = term().courses[+row.dataset.i], k = e.target.dataset.k; c[k] = e.target.value;
		if (k === "g") { var g = GP.parseGrade(c.g, ws.scale), bad = c.g.trim() && !g; e.target.classList.toggle("gp-bad", !!bad); e.target.setAttribute("aria-invalid", String(!!bad)); row.querySelector("[data-pts]").textContent = ptsTxt(g); }
		save(); update();
	});
	$("gp-rows").addEventListener("change", function (e) { if (e.target.dataset.k === "l") { var row = e.target.closest(".gp-row"); term().courses[+row.dataset.i].l = e.target.value; save(); update(); } });
	$("gp-rows").addEventListener("click", function (e) {
		var b = e.target.closest(".gp-del"); if (!b) return; var i = +b.closest(".gp-row").dataset.i, cs = term().courses;
		if (cs.length > 1) cs.splice(i, 1); else cs[0] = GP.blankCourse();
		save(); renderRows(); update();
	});
	$("gp-rows").addEventListener("keydown", function (e) {
		if (e.key !== "Enter" || !e.target.dataset.k) return; e.preventDefault();
		var r = e.target.closest(".gp-row"), next = r.nextElementSibling;
		if (!next) { term().courses.push(GP.blankCourse()); save(); renderRows(); next = $("gp-rows").lastElementChild; }
		var inp = next.querySelector('[data-k="' + e.target.dataset.k + '"]'); if (inp) inp.focus();
	});
	$("gp-add").onclick = function () { term().courses.push(GP.blankCourse()); save(); renderRows(); update(); var l = $("gp-rows").querySelector(".gp-row:last-child input"); if (l) l.focus(); };
	$("gp-clear").onclick = function () { var snap = JSON.stringify(ws); ws.terms[ws.cur] = GP.blankTerm(term().name); save(); renderRows(); update(); undoNote(T("Term cleared."), snap); };

	$("gp-examples").innerHTML = EXAMPLES.map(function (x, i) { return '<button type="button" class="tu-chip" data-i="' + i + '">' + esc(x[0]) + "</button>"; }).join("");
	$("gp-examples").addEventListener("click", function (e) {
		var b = e.target.closest("button"); if (!b) return; var ex = EXAMPLES[+b.dataset.i][1], w = blank();
		w.scale = ex.scale; if (ex.prior) w.prior = { gpa: ex.prior[0], credits: ex.prior[1] }; w.custom = ws.custom;
		w.terms = ex.terms.map(function (t) { return { name: t[0], courses: t[1].map(function (c) { return { n: c[0], g: c[1], c: c[2], l: "r" }; }) }; });
		normalise(w); save(); renderAll();
	});

	/* ---------- charts ---------- */
	// GPA meter: the scale as coloured letter bands with the GPA marked
	function meter(gpa, cum) {
		var S = GP.SCALES[ws.scale], max = S.max, W = 600, X0 = 14, X1 = W - 14, y = 30, h = 22, x = function (v) { return X0 + (X1 - X0) * Math.max(0, Math.min(1, v / max)); }, segs = [], seen = {};
		S.letters.forEach(function (l, i) { if (seen[l[1]]) return; seen[l[1]] = 1; var hi = max; for (var j = i - 1; j >= 0; j--) if (S.letters[j][1] > l[1]) { hi = S.letters[j][1]; break; } segs.push([l[1], hi, l[0], i ? hi : max]); });
		var s = '<svg viewBox="0 0 ' + W + ' 96" class="gp-svg" role="img" aria-label="' + esc(T("Your GPA on the {s} scale", { s: sname(ws.scale) })) + '">';
		segs.forEach(function (g) { var a = x(g[0]), b = x(g[1]); if (b - a < 0.5) b = a + 3; s += '<rect x="' + a + '" y="' + y + '" width="' + (b - a) + '" height="' + h + '" fill="' + colP(g[0]) + '" opacity="0.85"><title>' + esc(g[2]) + " = " + f2(g[0]) + "</title></rect>"; if (b - a > 24) s += '<text x="' + (a + b) / 2 + '" y="' + (y + 15.5) + '" class="gp-mlab">' + esc(g[2]) + "</text>"; });
		for (var t = 0; t <= Math.floor(max + 1e-9); t += max > 5 ? 2 : 1) s += '<text x="' + x(t) + '" y="' + (y + h + 15) + '" class="gp-axis">' + t + "</text>";
		function mark(v, lab, up) { var xx = x(v); return up ? '<path d="M' + (xx - 7) + "," + (y - 12) + " L" + (xx + 7) + "," + (y - 12) + " L" + xx + "," + (y - 1) + 'Z" class="gp-mk"/><text x="' + xx + '" y="' + (y - 16) + '" class="gp-mklab" text-anchor="' + (xx < 70 ? "start" : xx > W - 70 ? "end" : "middle") + '">' + esc(lab) + "</text>"
			: '<path d="M' + (xx - 7) + "," + (y + h + 30) + " L" + (xx + 7) + "," + (y + h + 30) + " L" + xx + "," + (y + h + 19) + 'Z" class="gp-mk2"/><text x="' + xx + '" y="' + (y + h + 42) + '" class="gp-mklab" text-anchor="' + (xx < 70 ? "start" : xx > W - 70 ? "end" : "middle") + '">' + esc(lab) + "</text>"; }
		if (gpa != null) s += mark(gpa, (cum != null ? T("This term") + " " : "") + f2(gpa), true);
		if (cum != null) s += mark(cum, T("Cumulative") + " " + f2(cum), false);
		return s + "</svg>";
	}
	// credits by grade donut + legend
	function donut(groups, gpa) {
		var tot = groups.reduce(function (a, g) { return a + g.credits; }, 0); if (!(tot > 0)) return "";
		var R = 62, C = 2 * Math.PI * R, off = 0, s = '<svg viewBox="0 0 180 180" class="gp-donut" role="img" aria-label="' + esc(T("Credits by grade")) + '"><circle cx="90" cy="90" r="' + R + '" class="gp-dtrack"/>';
		groups.forEach(function (g) { var len = C * g.credits / tot; s += '<circle cx="90" cy="90" r="' + R + '" fill="none" stroke="' + colP(g.pts) + '" stroke-width="28" stroke-dasharray="' + Math.max(0, len - (groups.length > 1 ? 1.5 : 0)) + " " + C + '" stroke-dashoffset="' + (-off) + '" transform="rotate(-90 90 90)" data-l="' + esc(g.label) + '" class="gp-dseg' + (hl && hl !== g.label ? " gp-dim" : "") + '"><title>' + esc(g.label) + ": " + fc(g.credits) + " " + T("credits") + "</title></circle>"; off += len; });
		s += '<text x="90" y="92" class="gp-dbig">' + f2(gpa) + '</text><text x="90" y="113" class="gp-dsm">' + T("GPA") + "</text></svg>";
		var leg = '<ul class="gp-leg">' + groups.map(function (g) { var p = g.credits / tot * 100; return '<li data-l="' + esc(g.label) + '" tabindex="0" role="button" aria-pressed="' + (hl === g.label) + '" class="' + (hl && hl !== g.label ? "gp-dim" : "") + '" title="' + esc(T("Show these courses in the table")) + '"><span class="gp-sw" style="background:' + colP(g.pts) + '"></span><b>' + esc(g.label) + '</b><span class="gp-legbar"><i style="width:' + p.toFixed(1) + "%;background:" + colP(g.pts) + '"></i></span><span>' + T("{c} cr ({p}%)", { c: fc(g.credits), p: Math.round(p) }) + "</span></li>"; }).join("") + "</ul>";
		return s + leg;
	}
	// percent ruler: the scale's percentage bands with the courses typed as percentages marked
	function ruler(list) {
		var B = GP.bands(ws.scale), lo = B.length > 1 ? Math.max(0, Math.floor((B[1].from - 10) / 5) * 5) : 0, W = 380, X0 = 8, X1 = W - 8, x = function (p) { return X0 + (X1 - X0) * (Math.max(lo, Math.min(100, p)) - lo) / (100 - lo); }, y = 26, h = 26, lastLab = -99;
		rul = { lo: lo, X0: X0, X1: X1, W: W };
		var s = '<svg viewBox="0 0 ' + W + ' 92" class="gp-svg gp-rsvg" tabindex="0" role="slider" aria-valuemin="' + lo + '" aria-valuemax="100" aria-valuenow="' + (convPct() == null ? lo : convPct()) + '" aria-label="' + esc(T("Percentage to grade on the {s} scale", { s: sname(ws.scale) })) + '">';
		B.forEach(function (b) { var a = x(b.from), e = x(b.to); s += '<rect x="' + a + '" y="' + y + '" width="' + Math.max(0, e - a) + '" height="' + h + '" fill="' + colP(b.pts) + '" opacity="0.85"><title>' + esc(b.label) + ": " + b.from + "–" + (b.to >= 100 ? 100 : b.to - 1) + "% = " + f2(b.pts) + "</title></rect>"; if (e - a > 14) s += '<text x="' + (a + e) / 2 + '" y="' + (y + 17) + '" class="gp-mlab">' + esc(b.label) + "</text>"; if (b.from > lo && a - lastLab > 15 && X1 - a > 18) { s += '<text x="' + a + '" y="' + (y + h + 14) + '" class="gp-axis">' + b.from + "</text>"; lastLab = a; } });
		s += '<text x="' + X0 + '" y="' + (y + h + 14) + '" class="gp-axis gp-l">' + (lo ? "&lt;" + lo : "0") + '%</text><text x="' + X1 + '" y="' + (y + h + 14) + '" class="gp-axis gp-r">100</text>';
		list.filter(function (r) { return r.kind === "pct"; }).forEach(function (r, k) { var p = Math.round(GP.num(r.g)), xx = x(p); s += '<g class="gp-dot"><line x1="' + xx + '" x2="' + xx + '" y1="' + (y - 4) + '" y2="' + (y + h + 2) + '"/><circle cx="' + xx + '" cy="' + (y - 9 - (k % 2) * 0) + '" r="5"/><title>' + esc((r.n || T("Course {n}", { n: r.i + 1 })) + ": " + p + "% = " + r.label) + "</title></g>"; });
		var cp = convPct();
		if (cp != null) { var cx = x(cp); s += '<g class="gp-cmk"><line x1="' + cx + '" x2="' + cx + '" y1="' + (y - 2) + '" y2="' + (y + h + 2) + '"/><path d="M' + (cx - 7) + "," + (y - 14) + " L" + (cx + 7) + "," + (y - 14) + " L" + cx + "," + (y - 3) + 'Z"/><text x="' + cx + '" y="' + (y - 17) + '" text-anchor="' + (cx < 40 ? "start" : cx > W - 40 ? "end" : "middle") + '">' + cp + "%</text></g>"; }
		return s + "</svg>";
	}
	// term GPA bars + running cumulative line
	function trendChart() {
		var tr = GP.trend(ws), S = GP.SCALES[ws.scale], max = S.max, W = 600, H = 220, L0 = 40, R0 = 12, T0 = 16, B0 = 44, n = tr.length; if (n < 2) return "";
		var bw = (W - L0 - R0) / n, y = function (v) { return T0 + (H - T0 - B0) * (1 - Math.max(0, Math.min(max, v)) / max); };
		var s = '<svg viewBox="0 0 ' + W + " " + H + '" class="gp-svg gp-trend" role="img" aria-label="' + esc(T("GPA by term")) + '">';
		for (var t = 0; t <= max + 1e-9; t += max > 5 ? 2 : 1) s += '<line x1="' + L0 + '" x2="' + (W - R0) + '" y1="' + y(t) + '" y2="' + y(t) + '" class="gp-grid"/><text x="' + (L0 - 6) + '" y="' + (y(t) + 4) + '" class="gp-axis gp-r">' + t + "</text>";
		var pts = [];
		// the term's number sits three quarters up its bar (half way when the cumulative line passes near it); above a short bar
		function labY(r) {
			var hh = y(0) - y(r.gpa); if (hh <= 24) return y(r.gpa) - 5;
			var ly = y(0) - 0.75 * hh + 5, cy = r.cum != null ? y(r.cum) : -99;
			if (Math.abs(ly - 5 - cy) < 16) ly = y(0) - 0.45 * hh + 5;
			return ly;
		}
		tr.forEach(function (r, i) {
			var cx = L0 + bw * (i + 0.5), w = Math.min(54, bw * 0.6);
			s += '<g class="gp-tbar' + (i === ws.cur ? " gp-tsel" : "") + '" data-i="' + i + '" tabindex="0" role="button" aria-label="' + esc(r.name + ": " + (r.gpa == null ? "–" : f2(r.gpa))) + '">';
			if (r.gpa != null) s += '<rect x="' + (cx - w / 2) + '" y="' + y(r.gpa) + '" width="' + w + '" height="' + (y(0) - y(r.gpa)) + '" rx="3" fill="' + colP(r.gpa) + '"/><text x="' + cx + '" y="' + labY(r) + '" class="gp-vlab' + (y(0) - y(r.gpa) > 24 ? " gp-vin" : "") + '">' + f2(r.gpa) + "</text>";
			s += '<rect x="' + (cx - bw / 2) + '" y="' + T0 + '" width="' + bw + '" height="' + (H - T0) + '" fill="transparent"/><text x="' + cx + '" y="' + (H - B0 + 16) + '" class="gp-axis">' + esc((r.name || "").slice(0, 14)) + "</text></g>";
			if (r.cum != null) pts.push([cx, y(r.cum), r.cum]);
		});
		if (pts.length) { s += '<polyline class="gp-cline" points="' + pts.map(function (p) { return p[0] + "," + p[1]; }).join(" ") + '"/>'; pts.forEach(function (p) { s += '<circle class="gp-cdot" cx="' + p[0] + '" cy="' + p[1] + '" r="4"><title>' + T("Cumulative") + " " + f2(p[2]) + "</title></circle>"; }); }
		s += '<g class="gp-tleg"><rect x="' + L0 + '" y="' + (H - 16) + '" width="12" height="10" rx="2" style="fill:' + colP(tr[tr.length - 1].cum != null ? tr[tr.length - 1].cum : max) + '"/><text x="' + (L0 + 17) + '" y="' + (H - 7) + '" class="gp-axis gp-l">' + T("Term GPA") + '</text><line x1="' + (L0 + 150) + '" x2="' + (L0 + 172) + '" y1="' + (H - 11) + '" y2="' + (H - 11) + '" class="gp-cline"/><text x="' + (L0 + 177) + '" y="' + (H - 7) + '" class="gp-axis gp-l">' + T("Cumulative GPA") + "</text></g>";
		return s + "</svg>";
	}
	// GPA needed next term for each credit load
	var need = { upTo: 30 };
	function needChart(all) {
		var T0g = GP.num(ws.plan.target), N = GP.num(ws.plan.credits); if (T0g == null) return "";
		var max = GP.SCALES[ws.scale].max, upTo = Math.max(30, Math.min(120, Math.ceil(((N || 0) * 2) / 10) * 10)); need.upTo = upTo;
		var cv = GP.needCurve(all, ws.scale, ws.plan.target, upTo), W = 600, H = 230, L0 = 42, R0 = 12, T1 = 14, B0 = 40, ymax = max * 1.4, ymin = 0;
		var x = function (n) { return L0 + (W - L0 - R0) * (n - 1) / (upTo - 1); }, y = function (v) { return T1 + (H - T1 - B0) * (1 - (Math.max(ymin, Math.min(ymax, v)) - ymin) / (ymax - ymin)); };
		need.x0 = L0; need.x1 = W - R0; need.W = W;
		var s = '<svg viewBox="0 0 ' + W + " " + H + '" class="gp-svg gp-need" role="img" aria-label="' + esc(T("GPA you need next term for each number of credits")) + '">';
		s += '<rect x="' + L0 + '" y="' + T1 + '" width="' + (W - L0 - R0) + '" height="' + (y(max) - T1) + '" class="gp-nobad"/><text x="' + (W - R0 - 6) + '" y="' + (T1 + 14) + '" class="gp-axis gp-r">' + T("Out of reach (above {m})", { m: f2(max) }) + "</text>";
		for (var t = 0; t <= ymax + 1e-9; t += max > 5 ? 2 : 1) s += '<line x1="' + L0 + '" x2="' + (W - R0) + '" y1="' + y(t) + '" y2="' + y(t) + '" class="gp-grid"/><text x="' + (L0 - 6) + '" y="' + (y(t) + 4) + '" class="gp-axis gp-r">' + t + "</text>";
		for (var c = 0; c <= upTo; c += upTo > 60 ? 20 : 10) if (c >= 1) s += '<text x="' + x(c) + '" y="' + (H - B0 + 16) + '" class="gp-axis">' + c + "</text>";
		s += '<text x="' + ((L0 + W - R0) / 2) + '" y="' + (H - 6) + '" class="gp-axis">' + T("Credits next term") + "</text>";
		s += '<polyline class="gp-nline" points="' + cv.map(function (p) { return x(p[0]) + "," + y(p[1]); }).join(" ") + '"/>';
		if (N != null && N >= 1 && N <= upTo) { var v = (T0g * (all.credits + N) - all.qp) / N; s += '<line x1="' + x(N) + '" x2="' + x(N) + '" y1="' + T1 + '" y2="' + y(0) + '" class="gp-nmk"/><circle cx="' + x(N) + '" cy="' + y(v) + '" r="6" class="gp-ndot"/><text x="' + x(N) + '" y="' + (y(v) - 10) + '" class="gp-vlab">' + f2(v) + "</text>"; }
		return s + "</svg>";
	}
	$("gp-needchart").addEventListener("click", function (e) {
		var svg = e.target.closest("svg"); if (!svg) return; var r = svg.getBoundingClientRect(), vx = (e.clientX - r.left) / r.width * need.W;
		var n = Math.round(1 + (vx - need.x0) / (need.x1 - need.x0) * (need.upTo - 1)); if (n < 1 || n > need.upTo) return;
		ws.plan.credits = String(n); $("gp-pnext").value = n; save(); update();
	});

	/* ---------- results ---------- */
	function stat(l, v, s, c) { return '<div class="tu-stat' + (c ? " " + c : "") + '"><div class="tu-stat__label">' + l + '</div><div class="tu-stat__value">' + v + '</div><div class="tu-stat__sub">' + s + "</div></div>"; }
	var last = null;
	// "Is my GPA good?": one line per tier of GP.meaning (rough guide; every school sets its own bar)
	var MEANING = {
		us: [T("Excellent: an A-range average, strong for most colleges and scholarships."), T("Very good: about a B+ / A- average, above what most state universities ask for."), T("Good: about a B average. Many state universities look for 3.0 or more."), T("Fair: about a B- / C+ average, below the 3.0 many colleges look for but above the usual 2.0 minimum."), T("Passing: about a C average. 2.0 is the usual minimum to stay in good standing."), T("Below a C average: under 2.0 most schools put students on academic probation.")],
		ng: [T("First class (4.50 and up on the NUC scale)."), T("Second class upper (3.50 to 4.49 on the NUC scale)."), T("Second class lower (2.40 to 3.49 on the NUC scale)."), T("Third class (1.50 to 2.39 on the NUC scale)."), T("Pass (1.00 to 1.49 on the NUC scale)."), T("Below a pass (under 1.00).")],
		bd: [T("GPA 5.00: the top result (A+ in every subject)."), T("Excellent: 4.50 and up, what many top colleges and universities look for."), T("Very good: mostly A grades."), T("Good: a B average or better."), T("Fair: about a C average."), T("A pass, as long as every subject is at least D (33%)."), T("Below a pass.")],
		"in": [T("Outstanding: the O / A+ range (9 and up)."), T("Excellent: first class with distinction at many universities (often 7.5 or 8 and up)."), T("First class at many universities (often 6.5 and up)."), T("Second class (roughly 5.5 to 6.5)."), T("A pass (4 and up)."), T("Below the pass mark of 4.")],
		c: [T("The top of your scale (90% of the maximum or more)."), T("Good: 75% to 90% of the maximum."), T("Fair: half to three quarters of the maximum."), T("Low: a quarter to half of the maximum."), T("Very low: under a quarter of the maximum.")]
	};
	$("gp-checkscale").addEventListener("click", function () {
		var tg = $("gp-opttoggle"); if (tg.getAttribute("aria-expanded") === "false") tg.click();
		var o = $("gp-opts"); o.scrollIntoView({ behavior: "smooth", block: "center" }); o.classList.remove("gp-flash"); void o.offsetWidth; o.classList.add("gp-flash");
		var b = $("gp-scale").querySelector('[aria-pressed="true"]'); if (b) setTimeout(function () { try { b.focus({ preventScroll: true }); } catch (e) {} }, 400);
	});
	function update() {
		var S = ws.scale, t = GP.term(term().courses, S, ws.weighted && !GP.noWeight(S)), all = GP.overall(ws.weighted && GP.noWeight(S) ? Object.assign({}, ws, { weighted: false }) : ws), multi = ws.terms.length > 1 || all.hasPrior; last = { t: t, all: all };
		var ok = t.gpa != null || all.gpa != null;
		$("gp-empty").hidden = ok; $("gp-out").hidden = !ok; if (!ok) return;
		var hero = [], scl = T("on the {s} scale", { s: sname(S) });
		if (multi && all.gpa != null) hero.push(stat(T("Cumulative GPA"), f2(all.gpa), T("about {l}", { l: GP.letterFor(all.gpa, S) }) + " &middot; " + T("{n} credits in total", { n: fc(all.credits) }), "tu-stat--hero"));
		if (t.gpa != null) hero.push(stat(multi ? T("{t} GPA", { t: esc(term().name || T("This term")) }) : T("Your GPA"), f2(t.gpa), T("about {l}", { l: GP.letterFor(t.gpa, S) }) + " " + scl, multi ? "" : "tu-stat--hero"));
		if (t.gpa != null) hero.push(stat(T("Credits this term"), fc(t.credits), (t.used === 1 ? T("1 course counted") : T("{n} courses counted", { n: t.used })) + (t.skipped ? ", " + T("{n} skipped (check the grade)", { n: t.skipped }) : "")));
		if (t.gpa != null) hero.push(stat(T("Quality points"), f2(t.qp), T("grade points &times; credits")));
		$("gp-hero").innerHTML = hero.join("");
		var mg = multi && all.gpa != null ? all.gpa : t.gpa, mn = GP.meaning(mg, S), mt = mn && MEANING[mn.sys] && MEANING[mn.sys][mn.tier];
		$("gp-meantxt").innerHTML = mt ? "<b>" + T("Is {g} good?", { g: f2(mg) }) + "</b> " + mt : ""; $("gp-mean").hidden = !mt;
		$("gp-meter").innerHTML = meter(t.gpa != null ? t.gpa : null, multi ? all.gpa : null);
		// per-course table + donut
		var list = GP.rows(term().courses, S, ws.weighted && !GP.noWeight(S)), max = GP.SCALES[S].max, maxLift = list.reduce(function (a, r) { return Math.max(a, Math.abs(r.lift || 0)); }, 0.0001);
		$("gp-courses-card").hidden = !list.length;
		if (list.length) {
			$("gp-table").innerHTML = "<thead><tr><th>" + T("Course") + "</th><th>" + T("Grade") + "</th><th>" + T("Points") + "</th><th>" + T("Credits") + "</th><th>" + T("Quality points") + '</th><th title="' + T("How much higher or lower your GPA is because of this course") + '">' + T("Effect on GPA") + "</th></tr></thead><tbody>" +
				list.map(function (r) {
					var lift = r.lift, w = lift == null ? 0 : Math.abs(lift) / maxLift * 50;
					var L = GP.letterFor(r.pts, S);
					return '<tr class="gp-crow' + (hl ? (hl === L ? " gp-hl" : " gp-dim") : "") + '" data-i="' + r.i + '" data-l="' + esc(L) + '" tabindex="0" title="' + esc(T("Click to change this course")) + '"><td>' + esc(r.n || T("Course {n}", { n: r.i + 1 })) + "</td><td>" + esc(r.g.toUpperCase()) + (r.kind === "pct" ? " <small>" + esc(r.label) + "</small>" : "") + '</td><td><div class="gp-cell"><span class="gp-num">' + f2(r.pts) + '</span><span class="gp-hbar"><i style="width:' + (Math.min(1, r.pts / max) * 100).toFixed(1) + "%;background:" + colP(r.pts) + '"></i></span></div></td><td>' + fc(r.cr) + "</td><td>" + f2(r.qp) + '</td><td><div class="gp-cell"><span class="gp-num ' + (lift > 0.0005 ? "gp-up" : lift < -0.0005 ? "gp-dn" : "") + '">' + (lift == null ? "–" : (lift > 0.0005 ? "+" : lift < -0.0005 ? "−" : "±") + f2(Math.abs(lift))) + '</span><span class="gp-dbar">' + (lift == null ? "" : '<i class="' + (lift >= 0 ? "gp-up" : "gp-dn") + '" style="' + (lift >= 0 ? "left:50%" : "right:50%") + ";width:" + w.toFixed(1) + '%"></i>') + "</span></div></td></tr>";
				}).join("") + '</tbody><tfoot><tr><td colspan="3">' + T("Total") + "</td><td>" + fc(t.credits) + "</td><td>" + f2(t.qp) + "</td><td>" + T("GPA") + " " + f2(t.gpa) + "</td></tr></tfoot>";
			var withLift = list.filter(function (r) { return r.lift != null; }).sort(function (a, b) { return b.lift - a.lift; }), hi = withLift[0], lo = withLift[withLift.length - 1], nm = function (r) { return "<b>" + esc(r.n || T("Course {n}", { n: r.i + 1 })) + "</b>"; }, msg = [];
			if (hi && hi.lift > 0.005) msg.push(T("Biggest boost: {c} ({v})", { c: nm(hi), v: "+" + f2(hi.lift) }));
			if (lo && lo.lift < -0.005) msg.push(T("Pulls your GPA down most: {c} ({v})", { c: nm(lo), v: "−" + f2(-lo.lift) }));
			$("gp-insight").innerHTML = msg.join(" &middot; "); $("gp-insight").hidden = !msg.length;
			var groups = GP.byLetter(list, S);
			if (hl && !groups.some(function (g) { return g.label === hl; })) hl = "";
			$("gp-donut").innerHTML = donut(groups, t.gpa); $("gp-donutcard").hidden = !(t.credits > 0);
			rulerList = list; $("gp-ruler").innerHTML = ruler(list);
			$("gp-rulernote").textContent = list.some(function (r) { return r.kind === "pct"; }) ? T("Dots = your courses typed as percentages.") : T("Type a grade as a percentage (like 92) and it shows up here as a dot.");
			$("gp-rulernote").textContent += " " + T("Click or drag along the bar to convert any percentage.");
		}
		// all terms
		var tc = $("gp-termsum-card"); tc.hidden = !multi;
		if (multi) {
			$("gp-termsum").innerHTML = "<thead><tr><th>" + T("Term") + "</th><th>" + T("GPA") + "</th><th>" + T("Credits") + "</th></tr></thead><tbody>" +
				(all.hasPrior ? "<tr><td>" + T("Before these terms") + "</td><td>" + f2(GP.num(ws.prior.gpa)) + "</td><td>" + fc(GP.num(ws.prior.credits)) + "</td></tr>" : "") +
				ws.terms.map(function (x, i) { var r = all.terms[i]; return '<tr class="gp-trow' + (i === ws.cur ? " gp-sel" : "") + '" data-i="' + i + '" tabindex="0"><td>' + esc(x.name || T("Term")) + "</td><td>" + (r.gpa == null ? "–" : f2(r.gpa)) + "</td><td>" + (r.credits ? fc(r.credits) : "–") + "</td></tr>"; }).join("") +
				'<tr class="gp-total"><td>' + T("Cumulative") + "</td><td>" + (all.gpa == null ? "–" : f2(all.gpa)) + "</td><td>" + fc(all.credits) + "</td></tr></tbody>";
			$("gp-trend").innerHTML = trendChart();
		}
		// planner
		var P = GP.planNeeded(all, S, ws.plan.target, ws.plan.credits), out = $("gp-plan-out");
		if (!P) out.innerHTML = T("Enter the cumulative GPA you want and how many credits you will take next.");
		else if (P.status === "ok") out.innerHTML = T("You need a GPA of {g} (about {l}) over your next {c} credits to reach a cumulative {t}.", { g: "<b>" + f2(P.need) + "</b>", l: GP.letterFor(P.need, S), c: fc(GP.num(ws.plan.credits)), t: "<b>" + f2(GP.num(ws.plan.target)) + "</b>" });
		else if (P.status === "secure") out.innerHTML = '<span class="tu-pos">' + T("Already there:") + "</span> " + T("even a 0.00 next term would leave you at or above {t}.", { t: f2(GP.num(ws.plan.target)) });
		else out.innerHTML = '<span class="tu-neg">' + T("Out of reach:") + "</span> " + T("you would need {g}, above the {m} maximum, over those credits. Try more credits or a lower goal.", { g: f2(P.need), m: f2(P.max) });
		var nc = needChart(all); $("gp-needchart").innerHTML = nc; $("gp-needwrap").hidden = !nc;
		refTable();
	}
	$("gp-termsum").addEventListener("click", function (e) { var r = e.target.closest(".gp-trow"); if (r) { ws.cur = +r.dataset.i; save(); renderAll(); } });
	$("gp-termsum").addEventListener("keydown", function (e) { if (e.key === "Enter") { var r = e.target.closest(".gp-trow"); if (r) r.click(); } });
	$("gp-trend").addEventListener("click", function (e) { var g = e.target.closest(".gp-tbar"); if (g) { ws.cur = +g.dataset.i; save(); renderAll(); } });
	$("gp-trend").addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { var g = e.target.closest(".gp-tbar"); if (g) { e.preventDefault(); ws.cur = +g.dataset.i; save(); renderAll(); } } });

	/* ---------- percent converter + reference table (follows the chosen scale) ---------- */
	function conv() {
		var v = $("gp-conv").value, g = GP.parseGrade(v, ws.scale), o = $("gp-convout");
		o.innerHTML = !v.trim() ? T("Type a percentage or a letter.") : !g ? '<span class="tu-neg">' + T("Not a grade on this scale.") + "</span>" : "<b>" + esc(g.label) + "</b> = <b>" + f2(g.pts) + "</b> " + T("on the {s} scale", { s: sname(ws.scale) });
	}
	$("gp-conv").addEventListener("input", function () { conv(); redrawRuler(); });
	/* 2026-12-13: interactive converter. ▲ ▼ (and the arrow keys) step a percentage by 1 (Shift 5) or a letter to the next one on the
	   scale; the percentage bar above has a marker for the converted grade: click or drag along the bar (or focus it and use the arrow
	   keys) to try any percentage. */
	var rul = null, rulerList = [], hl = "";
	function convPct() { var v = ($("gp-conv").value || "").trim(); if (!/^\d+(\.\d+)?%?$/.test(v)) return null; var n = Math.round(GP.num(v.replace("%", ""))); return n == null || isNaN(n) ? null : Math.max(0, Math.min(100, n)); }
	function redrawRuler() { if (rul && rulerList) $("gp-ruler").innerHTML = ruler(rulerList); }
	function setConv(v) { $("gp-conv").value = String(v); conv(); redrawRuler(); }
	function stepConv(d, big) {
		var v = ($("gp-conv").value || "").trim(), S = GP.SCALES[ws.scale], p = convPct();
		if (p != null || !v) { var lo = rul ? rul.lo : 0; p = p == null ? (d > 0 ? lo : 100) : p + d * (big ? 5 : 1); setConv(Math.max(0, Math.min(100, p))); return; }
		var L = S.letters.map(function (l) { return l[0]; }), i = L.map(function (x) { return x.toUpperCase(); }).indexOf(v.toUpperCase());
		if (i < 0) return; i = Math.max(0, Math.min(L.length - 1, i - d)); setConv(L[i]);
	}
	(function () {
		var box = $("gp-conv"), wrap = document.createElement("span"); wrap.className = "gp-convstep";
		wrap.innerHTML = '<button type="button" data-d="1" aria-label="' + esc(T("Higher")) + '">▲</button><button type="button" data-d="-1" aria-label="' + esc(T("Lower")) + '">▼</button>';
		box.parentNode.insertBefore(wrap, box.nextSibling); box.setAttribute("data-no-step", "");
		var tmr = 0, stop = function () { clearTimeout(tmr); tmr = 0; };
		wrap.addEventListener("pointerdown", function (e) { var b = e.target.closest("button"); if (!b) return; e.preventDefault(); var d = +b.dataset.d, big = e.shiftKey, n = 0; stepConv(d, big); (function rep() { tmr = setTimeout(function () { stepConv(d, big); n++; rep(); }, n ? 70 : 420); })(); });
		["pointerup", "pointerleave", "pointercancel"].forEach(function (t) { wrap.addEventListener(t, stop); });
		wrap.addEventListener("keydown", function (e) { var b = e.target.closest("button"); if (b && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); stepConv(+b.dataset.d, e.shiftKey); } });
		box.addEventListener("keydown", function (e) { if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); stepConv(e.key === "ArrowUp" ? 1 : -1, e.shiftKey); } });
		var R = $("gp-ruler"), drag = false;
		function at(e) { var svg = R.querySelector("svg"); if (!svg || !rul) return; var r = svg.getBoundingClientRect(), vx = (e.clientX - r.left) / r.width * rul.W; setConv(Math.round(Math.max(rul.lo, Math.min(100, rul.lo + (vx - rul.X0) / (rul.X1 - rul.X0) * (100 - rul.lo))))); }
		R.addEventListener("pointerdown", function (e) { if (!e.target.closest("svg") || e.button > 0) return; drag = true; try { R.setPointerCapture(e.pointerId); } catch (er) {} at(e); });
		R.addEventListener("pointermove", function (e) { if (drag) at(e); });
		R.addEventListener("pointerup", function () { drag = false; }); R.addEventListener("pointercancel", function () { drag = false; });
		R.addEventListener("keydown", function (e) {
			if (!e.target.closest("svg")) return; var p = convPct(), lo = rul ? rul.lo : 0;
			var k = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 5, PageDown: -5 }[e.key];
			if (k) { e.preventDefault(); setConv(Math.max(lo, Math.min(100, (p == null ? lo : p) + k * (e.shiftKey ? 5 : 1)))); var s2 = R.querySelector("svg"); if (s2) s2.focus(); }
			else if (e.key === "Home" || e.key === "End") { e.preventDefault(); setConv(e.key === "Home" ? lo : 100); var s3 = R.querySelector("svg"); if (s3) s3.focus(); }
		});
		// donut / legend: pick a grade to light up its courses in the table (click again to clear)
		function pick(e) { var el = e.target.closest("[data-l]"); if (!el) return; hl = hl === el.dataset.l ? "" : el.dataset.l; update(); var li = $("gp-donut").querySelector('li[data-l="' + (window.CSS && CSS.escape ? CSS.escape(el.dataset.l) : el.dataset.l) + '"]'); if (li && e.type === "keydown") li.focus(); }
		$("gp-donut").addEventListener("click", pick);
		$("gp-donut").addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(e); } });
		// courses table: click a row to jump to that course's grade box
		function goRow(tr) { var inp = $("gp-rows").querySelector('.gp-row[data-i="' + tr.dataset.i + '"] input[data-k="g"]'); if (!inp) return; inp.scrollIntoView({ behavior: "smooth", block: "center" }); setTimeout(function () { try { inp.focus({ preventScroll: true }); inp.select(); } catch (er) {} }, 350); }
		$("gp-table").addEventListener("click", function (e) { var tr = e.target.closest("tr.gp-crow"); if (tr) goRow(tr); });
		$("gp-table").addEventListener("keydown", function (e) { if (e.key === "Enter") { var tr = e.target.closest("tr.gp-crow"); if (tr) goRow(tr); } });
	})();
	function refTable() {
		var S = GP.SCALES[ws.scale], B = GP.bands(ws.scale), byLab = {};
		B.forEach(function (b) { byLab[b.label] = b; });
		$("gp-reftitle").textContent = T("The {s} scale", { s: sname(ws.scale) });
		$("gp-ref").innerHTML = "<thead><tr><th>" + T("Letter") + "</th><th>" + T("Percentage") + "</th><th>" + T("Grade points") + "</th></tr></thead><tbody>" + S.letters.map(function (l, i) {
			var b = byLab[l[0]], dup = S.letters[i + 1] && S.letters[i + 1][1] === l[1];
			var pr = dup ? "" : b ? (b.to >= 100 ? b.from + "–100" : b.from + "–" + (b.to - 1)) + "%" : "–";
			return '<tr><td><span class="gp-sw" style="background:' + colP(l[1]) + '"></span>' + esc(l[0]) + "</td><td>" + pr + '</td><td><div class="gp-cell"><span class="gp-num">' + f2(l[1]) + '</span><span class="gp-hbar"><i style="width:' + (Math.min(1, l[1] / S.max) * 100).toFixed(1) + "%;background:" + colP(l[1]) + '"></i></span></div></td></tr>';
		}).join("") + "</tbody>";
		conv();
	}

	/* ---------- save and share ---------- */
	/* "Share your result" in the comment box (mes-comments.js, 2026-12-13): the link to this term, or null while there is no GPA yet */
	window.MESShareLink = function () { var t = last && last.t; return t && t.gpa != null ? { url: "https://mes.fm" + PAGE + "?s=" + GP.encode(ws, true), text: T("My GPA: {g}", { g: t.gpa.toFixed(2) }) } : null; };
	function link(onlyCur, what) { var url = "https://mes.fm" + PAGE + "?s=" + GP.encode(ws, onlyCur); copy(url, T("Link copied: {w}", { w: what })); notice(url.length > 6000 ? T("That link is {n} characters long; a few chat apps cut long links.", { n: url.length.toLocaleString() }) : ""); }
	$("gp-link-all").onclick = function () { link(false, T("everything")); };
	$("gp-link-one").onclick = function () { link(true, T("this term")); };
	$("gp-copy").onclick = function () { var g = last && (last.all.gpa != null ? last.all.gpa : last.t.gpa); if (g != null) copy(f2(g), T("Copied {g}", { g: f2(g) })); };
	$("gp-import").onclick = function () {
		var t = prompt("Paste a GPA Calculator link (copied from the app or from mes.fm/gpacalculator):", "");
		if (!t) return;
		var mm = String(t).match(/[?&]s=([A-Za-z0-9_-]+)/), dec = mm && GP.decode(mm[1]);
		if (dec && confirm("Replace the terms on this device with the ones in that link?")) { ws = normalise(dec); renderAll(); toast("Opened the shared GPA sheet"); }
		else if (!dec) toast("That does not look like a GPA Calculator link");
	};

	function renderAll() { renderTerms(); fillOpts(); renderRows(); update(); save(); }
	function loadOld(id) {
		notice(T("Loading the calculation from your shared link…"));
		var f = window.fetch ? window.fetch("/api/share?calc=gpa&id=" + encodeURIComponent(id)).then(function (r) { if (!r.ok) throw new Error("http " + r.status); return r.json(); }) : Promise.reject(new Error("no fetch"));
		return f.then(function (d) { var w = GP.fromOldShare(d); if (!w) throw new Error("bad"); normalise(w); notice(""); renderAll(); history.replaceState(null, "", "/gpacalculator"); toast(T("Shared GPA loaded")); })
			.catch(function () { notice(T("That old shared link could not be loaded (it may have expired). Here is your calculator: enter your grades above.")); });
	}

	load();
	var q = new URLSearchParams(location.search), m = location.pathname.match(/^\/gpacalculator\/s\/([A-Za-z0-9]+)\/?$/);
	if (q.get("s")) { var d = GP.decode(q.get("s")); if (d) { normalise(d); notice(T("Opened a shared GPA sheet. It is saved on this device now.")); } else notice(T("That link could not be read.")); history.replaceState(null, "", location.pathname); }
	renderAll();
	/* ---------- quick box: percentages in, GPA out (2026-12-29: most visitors search "gpa calculator percentage"). Follows the chosen scale; its text is not saved. ---------- */
	function quickDraw() {
		var i = $("gp-qin"), o = $("gp-qout"), b = $("gp-qgpa"), r = GP.quick(i.value, ws.scale), h = "";
		b.hidden = !r.items.length; o.hidden = !r.items.length && !r.bad.length; $("gp-qhint").hidden = !!r.items.length;
		if (r.items.length) {
			b.innerHTML = "GPA <b>" + f2(r.gpa) + "</b><small>" + esc(T("on the {s} scale", { s: sname(ws.scale) })) + "</small>";
			h += '<div class="gp-qchips">' + r.items.map(function (x) { return '<span class="gp-qchip" style="border-color:' + colP(x.g.pts) + '">' + esc(x.t) + (x.pct ? "%" : "") + (x.c ? "&times;" + esc(x.c) : "") + " &rarr; <b>" + esc(x.g.label) + "</b> " + f2(x.g.pts) + "</span>"; }).join("") + "</div>";
			h += '<div class="gp-btns"><button type="button" class="tu-btn tu-btn--primary" id="gp-qput">' + T("Put these in the table") + "</button>" + (r.avg != null && r.items.length > 1 ? '<span class="gp-qavg">' + T("Average: {p}%", { p: fc(r.avg) }) + "</span>" : "") + "</div>";
		}
		if (r.bad.length) h += '<p class="tu-note">' + T("Not read: {t}", { t: esc(r.bad.slice(0, 5).join(", ")) }) + "</p>";
		o.innerHTML = h;
	}
	$("gp-qin").addEventListener("input", quickDraw);
	$("gp-qin").addEventListener("keydown", function (e) { if (e.key === "Enter" && $("gp-qput")) { e.preventDefault(); $("gp-qput").click(); } });
	$("gp-qout").addEventListener("click", function (e) {
		if (!e.target.closest("#gp-qput")) return; var r = GP.quick($("gp-qin").value, ws.scale), t = term(), snap = JSON.stringify(ws);
		t.courses = t.courses.filter(function (c) { return (c.g || "").trim() || (c.n || "").trim(); }).concat(r.items.map(function (x) { return { n: "", g: x.t, c: x.c, l: "r" }; }));
		$("gp-qin").value = ""; quickDraw(); save(); renderAll(); undoNote(T("Added to the table. Now you can add names and credits."), snap); $("gp-setup").scrollIntoView({ behavior: "smooth", block: "nearest" });
	});
	["gp-scale", "gp-crows", "gp-cfrom"].forEach(function (id) { $(id).addEventListener("click", function () { setTimeout(quickDraw, 0); }); $(id).addEventListener("input", function () { setTimeout(quickDraw, 0); }); });
	/* ---------- ask in words (every language page; main_js/mes-ask.js is loaded here, so the app never downloads it) ---------- */
	(function () {
		var lang = L && L.code || "en";
		function go() {
			if (!window.MESAsk || !MESAsk.gpa || !MESAsk.box || !MESAsk.text) return;
			var X = MESAsk.text("gpa", lang);
			MESAsk.box({
				before: $("gp-opts"), id: "gp-ask", lang: lang, label: X.label, attrs: { "data-dash": "top" },
				placeholder: X.ph, examples: X.ex, hint: X.hint,
				parse: function (t) { return MESAsk.gpa(t, lang); },
				preview: function (r) {   // the page's own (translated) field names, no new words
					if (r.conv) return "<b>" + esc(r.conv) + "</b> &rarr; GPA";
					var b = [];
					if (r.courses.length) b.push(r.courses.slice(0, 4).map(function (c) { return (c.n ? esc(c.n) + " " : "") + "<b>" + esc(c.g) + (/^\d/.test(c.g) ? "%" : "") + "</b>" + (c.c ? " (" + esc(c.c) + ")" : ""); }).join(", ") + (r.courses.length > 4 ? ", &hellip;" : ""));
					[[r.prior.gpa, "Current cumulative GPA"], [r.prior.credits, "Credits earned so far"], [r.plan.target, "Cumulative GPA I want"], [r.plan.credits, "Credits I will take next"]].forEach(function (x) { if (x[0] != null) b.push(esc(T(x[1])) + ": <b>" + fc(x[0]) + "</b>"); });
					return b.join(" &middot; ");
				},
				fill: function (r) {
					if (r.conv) {
						var cv = $("gp-conv"); cv.value = r.conv; cv.dispatchEvent(new Event("input", { bubbles: true }));
						var g = GP.parseGrade(r.conv, ws.scale);
						return g ? "&#10003; <b>" + esc(r.conv) + "</b> = <b>" + esc(g.label) + "</b> = <b>" + f2(g.pts) + "</b> (" + esc(sname(ws.scale)) + ")" : esc(T("Not a grade on this scale."));
					}
					var msg = [];
					if (r.courses.length) {
						var t = term(), kept = t.courses.filter(function (c) { return (c.g || "").trim() || (c.n || "").trim(); });
						t.courses = kept.concat(r.courses.map(function (c) { return { n: c.n, g: c.g, c: c.c, l: "r" }; }));
						var tg = GP.term(t.courses, ws.scale, ws.weighted);
						msg.push("&#10003; " + X.added.replace("{n}", r.courses.length).replace("{g}", tg.gpa != null ? f2(tg.gpa) : "&ndash;"));
					}
					if (r.prior.gpa != null) ws.prior.gpa = String(r.prior.gpa); if (r.prior.credits != null) ws.prior.credits = String(r.prior.credits);
					if (r.plan.target != null) ws.plan.target = String(r.plan.target); if (r.plan.credits != null) ws.plan.credits = String(r.plan.credits);
					save(); renderAll();
					if (r.prior.gpa != null || r.plan.target != null || r.plan.credits != null) {
						var po = ($("gp-plan-out").textContent || "").trim();
						if (po) msg.push("&#10003; " + esc(po));
						var miss = []; if (!ws.prior.gpa) miss.push(T("Current cumulative GPA")); if (!ws.prior.credits) miss.push(T("Credits earned so far")); if (!ws.plan.target) miss.push(T("Cumulative GPA I want")); if (!ws.plan.credits) miss.push(T("Credits I will take next"));
						if (miss.length) msg.push(X.still + " " + esc(miss.join(", ")) + ".");
					}
					return msg.join(" ");
				}
			});
		}
		if (window.MESAsk && MESAsk.text) go(); else { var sc = document.createElement("script"); sc.src = "js/mes-ask.js"; sc.onload = go; document.head.appendChild(sc); }
	})();
	
	window.addEventListener("storage", function (e) { if (e.key !== KEY || (document.activeElement && root.contains(document.activeElement) && /INPUT|SELECT/.test(document.activeElement.tagName))) return; try { var s = JSON.parse(e.newValue); if (s && Array.isArray(s.terms)) { normalise(s); renderAll(); } } catch (x) {} });
	// "Hide options": collapse the set-once settings to a one-line summary (own localStorage key, not part of the saved state)
	(function () {
		var OK = "mes-gpacalculator:optshide", hid = false, tg = $("gp-opttoggle"), sm = $("gp-optsum"), folds = root.querySelectorAll(".mes-optfold");
		try { hid = localStorage.getItem(OK) === "1"; } catch (e) {}
		function paint() {
			for (var i = 0; i < folds.length; i++) folds[i].hidden = hid;
			$("gp-custom").hidden = hid || ws.scale !== "c";
			sm.hidden = !hid; sm.textContent = T("{s} scale", { s: SCALE_NAMES[ws.scale] }) + " · " + ($("gp-weighted").checked && !$("gp-wbox").hidden ? T("weighted") : T("unweighted")); tg.textContent = hid ? T("Options") : T("Hide options"); tg.setAttribute("aria-expanded", String(!hid));
		}
		tg.addEventListener("click", function () { hid = !hid; try { localStorage.setItem(OK, hid ? "1" : "0"); } catch (e) {} paint(); });
		root.addEventListener("click", function () { setTimeout(paint, 0); }); root.addEventListener("change", function () { setTimeout(paint, 0); });
		paint();
	})();
})();
