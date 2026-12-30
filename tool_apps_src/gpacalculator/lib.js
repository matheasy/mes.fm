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
