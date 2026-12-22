/* MES Grade Calculator -- pure maths + share encoding (no DOM). Runs in the browser (global `GC`) and in node:
 *   const GC = require('./tool_apps_src/gradecalculator/lib.js');   tests: node tool_apps_src/gradecalculator-tests.js
 *
 * A course = { name, target, mode: "known" | "items", cur, fw, rows: [{ n (name), s (score), o (out of), w (weight %) }] }.
 *   known: the person types their current grade and the final exam's weight.
 *   items: the current grade is the weighted average of the graded rows; the remaining weight = 100 - the weights of the graded rows
 *          (a row with a weight but no score yet is "still to come": it stays inside the remaining weight).
 * Needed average on the remaining work = (target - sum(w*g)/100) / (remaining/100) * 100.
 */
(function (root) {
	"use strict";

	/* ---------- numbers ---------- */
	// "82.5", "82,5", " 82.5 % " -> 82.5 ; anything else -> null
	function num(v) {
		if (v == null) return null;
		var t = String(v).trim().replace(/%/g, "").replace(/\s+/g, "");
		if (t === "") return null;
		if (/^-?\d+,\d{1,2}$/.test(t)) t = t.replace(",", ".");          // decimal comma
		else t = t.replace(/,/g, "");                                       // thousands commas
		if (!/^-?(\d+\.?\d*|\.\d+)$/.test(t)) return null;
		var n = parseFloat(t);
		return isFinite(n) ? n : null;
	}
	function r(n, d) { var k = Math.pow(10, d == null ? 6 : d); return Math.round(n * k) / k; }
	// fixed decimals; trim = drop a trailing ".00" / ".0"
	function fix(n, d, trim) {
		if (n == null || !isFinite(n)) return "";
		var s = (Math.round(n * Math.pow(10, d)) / Math.pow(10, d)).toFixed(d);
		if (Object.is(parseFloat(s), -0)) s = (0).toFixed(d);
		return trim ? s.replace(/\.?0+$/, "") : s;
	}

	/* ---------- one assignment ---------- */
	// grade % of a row: score / out-of * 100 ; null if either is missing or out-of is not positive
	function gradeOf(row) {
		var s = num(row.s), o = num(row.o);
		if (s == null || o == null || o <= 0) return null;
		return s / o * 100;
	}

	/* ---------- one course ---------- */
	function blankRow() { return { n: "", s: "", o: "", w: "" }; }
	function blankCourse(name) {
		var rows = []; for (var i = 0; i < 5; i++) rows.push(blankRow());
		return { name: name || "My course", target: "80", mode: "known", cur: "", fw: "", rows: rows };
	}

	// -> { status, current, graded, pending, usedW, remaining, base, min, max, target, needed, warn[] }
	// status: "incomplete" (something missing), "ok" (0 <= needed <= 100), "secure" (needed <= 0), "impossible" (needed > 100),
	//         "nofinal" (nothing left to earn: remaining weight is 0), "over" (the weights add up to more than 100)
	function compute(c) {
		var out = { status: "incomplete", current: null, usedW: null, remaining: null, base: null, min: null, max: null, needed: null,
			target: num(c.target), graded: 0, pending: 0, warn: [] };
		if (c.mode === "items") {
			var sumW = 0, sumWG = 0, pendW = 0, anyW = false;
			(c.rows || []).forEach(function (row) {
				var w = num(row.w), g = gradeOf(row);
				if (w != null && w < 0) { out.warn.push("A weight is negative."); return; }
				if (g != null && w != null && w > 0) { sumW += w; sumWG += w * g; out.graded++; anyW = true; }
				else if (g != null && (w == null || w === 0)) { out.warn.push("A graded row has no weight, so it is not counted."); }
				else if (g == null && w != null && w > 0) { pendW += w; out.pending++; }
			});
			out.usedW = r(sumW);
			out.remaining = r(100 - sumW);
			out.current = anyW ? sumWG / sumW : null;
			out.base = sumWG / 100;               // points already banked towards the course grade
			if (!anyW) return out;
		} else {
			var cur = num(c.cur), fw = num(c.fw);
			if (cur == null || fw == null) return out;
			if (fw < 0 || fw > 100) { out.warn.push("The final exam's weight must be between 0 and 100."); return out; }
			out.current = cur; out.remaining = fw; out.usedW = r(100 - fw); out.base = cur * (100 - fw) / 100;
		}
		out.min = out.base;
		out.max = out.base + Math.max(0, out.remaining);
		if (out.remaining < -1e-9) { out.status = "over"; return out; }
		if (out.target == null) return out;
		if (out.remaining <= 1e-9) { out.status = "nofinal"; return out; }
		out.needed = (out.target - out.base) / out.remaining * 100;
		out.status = out.needed <= 1e-9 ? "secure" : out.needed > 100 + 1e-9 ? "impossible" : "ok";
		return out;
	}

	// what-if: the course grade if the remaining work averages `score` %
	function courseGrade(res, score) { return res.base + Math.max(0, res.remaining) * score / 100; }
	// needed average on the remaining work for any target
	function neededFor(res, target) { return (target - res.base) / res.remaining * 100; }

	/* ---------- letter grades (common US 4.0 scale, just a label) ---------- */
	var LETTERS = [[97, "A+"], [93, "A"], [90, "A-"], [87, "B+"], [83, "B"], [80, "B-"], [77, "C+"], [73, "C"], [70, "C-"], [67, "D+"], [63, "D"], [60, "D-"], [0, "F"]];
	function letter(g) { if (g == null) return ""; for (var i = 0; i < LETTERS.length; i++) if (g >= LETTERS[i][0] - 1e-9) return LETTERS[i][1]; return "F"; }

	/* ---------- spreading the weights ---------- */
	// the rows' weights become equal and add up to 100 - finalWeight
	function evenWeights(c, finalWeight) {
		var rows = c.rows.filter(function (x) { return num(x.s) != null || num(x.o) != null || (x.n || "").trim() || num(x.w) != null; });
		if (!rows.length) return 0;
		var each = (100 - finalWeight) / rows.length;
		rows.forEach(function (x) { x.w = fix(each, 2, true); });
		return rows.length;
	}

	/* ---------- sharing: the whole workspace as one URL-safe string ---------- */
	function b64e(str) {
		var b = typeof Buffer !== "undefined" ? Buffer.from(str, "utf8").toString("base64") : btoa(unescape(encodeURIComponent(str)));
		return b.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
	}
	function b64d(s) {
		s = String(s).replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "=";
		return typeof Buffer !== "undefined" ? Buffer.from(s, "base64").toString("utf8") : decodeURIComponent(escape(atob(s)));
	}
	function cleanRows(rows) {   // drop trailing empty rows, keep order
		var o = (rows || []).map(function (x) { return [x.n || "", x.s || "", x.o || "", x.w || ""]; });
		while (o.length && !o[o.length - 1].join("")) o.pop();
		return o;
	}
	// workspace {courses:[...], cur:index} -> "v1~..." ; arrays keep it short
	function encode(courses, cur) {
		var arr = courses.map(function (c) { return [c.name || "", c.target || "", c.mode === "items" ? 1 : 0, c.cur || "", c.fw || "", cleanRows(c.rows)]; });
		return "1" + b64e(JSON.stringify([cur || 0, arr]));
	}
	function decode(s) {
		try {
			s = String(s || "");
			if (s.charAt(0) !== "1") return null;
			var j = JSON.parse(b64d(s.slice(1)));
			if (!Array.isArray(j) || !Array.isArray(j[1])) return null;
			var courses = j[1].slice(0, 40).map(function (a) {
				var rows = (Array.isArray(a[5]) ? a[5] : []).slice(0, 200).map(function (x) { return { n: String(x[0] || "").slice(0, 60), s: String(x[1] || "").slice(0, 12), o: String(x[2] || "").slice(0, 12), w: String(x[3] || "").slice(0, 12) }; });
				while (rows.length < 5) rows.push(blankRow());
				return { name: String(a[0] || "Course").slice(0, 60), target: String(a[1] || "").slice(0, 8), mode: a[2] ? "items" : "known", cur: String(a[3] || "").slice(0, 10), fw: String(a[4] || "").slice(0, 10), rows: rows };
			});
			var cur = +j[0]; if (!(cur >= 0 && cur < courses.length)) cur = 0;
			return courses.length ? { courses: courses, cur: cur } : null;
		} catch (e) { return null; }
	}

	/* ---------- the 2013-2025 /gradecalculator/s/<id> links ---------- */
	// stored {desired, current, weight} (current grade known) or {desired, ass: [[score, outOf, weight], ...]} (rows of .saved-input values)
	function fromOldShare(d) {
		if (typeof d === "string") { try { d = JSON.parse(d); } catch (e) { return null; } }
		if (!d || typeof d !== "object") return null;
		var c = blankCourse("Shared course");
		if (d.desired != null && isFinite(d.desired)) c.target = String(d.desired);
		if (Array.isArray(d.ass)) {
			c.mode = "items";
			var rows = d.ass.filter(Array.isArray).map(function (a) { return { n: "", s: a[0] == null ? "" : String(a[0]), o: a[1] == null ? "" : String(a[1]), w: a[2] == null ? "" : String(a[2]) }; });
			if (!rows.length) return null;
			while (rows.length < 5) rows.push(blankRow());
			c.rows = rows;
			return c;
		}
		if (d.current == null || d.weight == null || !isFinite(d.current) || !isFinite(d.weight)) return null;
		c.cur = String(d.current); c.fw = String(d.weight);
		return c;
	}

	var GC = { num: num, fix: fix, r: r, gradeOf: gradeOf, blankRow: blankRow, blankCourse: blankCourse, compute: compute, courseGrade: courseGrade, neededFor: neededFor,
		letter: letter, LETTERS: LETTERS, evenWeights: evenWeights, encode: encode, decode: decode, fromOldShare: fromOldShare };
	if (typeof module !== "undefined" && module.exports) module.exports = GC; else root.GC = GC;
})(typeof window !== "undefined" ? window : globalThis);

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

	/* ---------- saved courses (the page keeps {courses, cur} in localStorage; ?c= links carry them to another device) ---------- */
	var FIELDS = ["cur", "w", "t", "acur", "aw", "as", "afw", "at", "q1", "q2", "ex", "w1", "w2", "w3", "ht"];
	function blank(name) { var c = { name: name == null ? "My course" : String(name), m: "need" }; FIELDS.forEach(function (f) { c[f] = ""; }); c.w1 = "40"; c.w2 = "40"; c.w3 = "20"; return c; }
	function clean(c) {
		var o = blank(c && c.name != null ? String(c.name).slice(0, 60) : "My course");
		if (c) { FIELDS.forEach(function (f) { if (c[f] != null) o[f] = String(c[f]).slice(0, 12); }); if (c.m === "after" || c.m === "hs") o.m = c.m; if (c.id) o.id = String(c.id).slice(0, 20); }
		return o;
	}
	function isBlank(c) { var b = blank(); return FIELDS.every(function (f) { return String(c[f] || "") === b[f]; }); }
	function b64(str) { return (typeof btoa !== "undefined" ? btoa(unescape(encodeURIComponent(str))) : Buffer.from(str, "utf8").toString("base64")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
	function unb64(s) { s = String(s).replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "="; return typeof atob !== "undefined" ? decodeURIComponent(escape(atob(s))) : Buffer.from(s, "base64").toString("utf8"); }
	// courses -> short text for ?c= : [version, current index, [name, mode, ...FIELDS (blank trailing ones left out)]...]
	function encodeCourses(list, cur) {
		var out = [1, cur || 0];
		list.forEach(function (c) { var a = [c.name || "", c.m === "after" ? 1 : c.m === "hs" ? 2 : 0].concat(FIELDS.map(function (f) { return c[f] || ""; })); while (a.length > 2 && a[a.length - 1] === "") a.pop(); out.push(a); });
		return b64(JSON.stringify(out));
	}
	function decodeCourses(s) {
		try {
			var a = JSON.parse(unb64(s)); if (!Array.isArray(a) || a[0] !== 1) return null;
			var list = a.slice(2, 42).map(function (x) {
				if (!Array.isArray(x)) throw 0;
				var c = { name: x[0], m: ["need", "after", "hs"][x[1]] || "need" }; FIELDS.forEach(function (f, i) { c[f] = x[i + 2] == null ? "" : x[i + 2]; });
				var o = clean(c); FIELDS.forEach(function (f, i) { if (x[i + 2] == null) o[f] = ""; }); return o;
			});
			return list.length ? { courses: list, cur: Math.max(0, Math.min(list.length - 1, +a[1] || 0)) } : null;
		} catch (e) { return null; }
	}

	var MT = { FIELDS: FIELDS, blank: blank, clean: clean, isBlank: isBlank, encodeCourses: encodeCourses, decodeCourses: decodeCourses, need: need, after: after, hs: hs, gradeWith: gradeWith, SPLITS: SPLITS, fromQuery: fromQuery, toQuery: toQuery, num: num, fix: fix, letter: GC.letter };
	if (typeof module !== "undefined" && module.exports) module.exports = MT; else root.MT = MT;
})(typeof window !== "undefined" ? window : globalThis);

/* MES Midterm Grade Calculator -- mes.fm/midterm-grade-calculator (UI; maths in lib.js = global MT, on top of the Grade Calculator's GC).
 * Courses are kept in localStorage "mes-midterm-grade-calculator:v1" as {courses: [...], cur} (the first version kept one flat object: read as one course).
 * Links: ?m=need&cur=82&w=25&t=85 (one calculation, see MT.toQuery) or ?c=<MT.encodeCourses> (all / one course). "Ask in words" = MESAsk.grade + MESAsk.box.
 */
(function () {
	"use strict";
	var $ = function (id) { return document.getElementById(id); };
	if (!$("mt") || !window.MT) return;
	var KEY = "mes-midterm-grade-calculator:v1";
	var FIELDS = MT.FIELDS;
	var TARGETS = [60, 70, 80, 85, 90, 93];
	var EXAMPLES = [
		["82% now, midterm 25%, want 85%", { m: "need", cur: "82", w: "25", t: "85" }],
		["Got 70% on a 25% midterm", { m: "after", acur: "82", aw: "25", as: "70", afw: "40", at: "80" }],
		["High school 40/40/20", { m: "hs", q1: "88", q2: "91", ex: "", w1: "40", w2: "40", w3: "20", ht: "90" }]
	];
	var ws = null, S = null, memOnly = false;   // ws = {courses, cur}; S = the open course (all the fields below read and write it)
	function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
	function withId(c) { c = MT.clean(c); c.id = c.id || uid(); return c; }

	function fx(n, d) { return MT.fix(n, d == null ? 1 : d, true) + "%"; }
	function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function save() {
		try { localStorage.setItem(KEY, JSON.stringify(ws)); memOnly = false; } catch (e) { memOnly = true; }
		var n = $("mt-store-note"); if (!n) return;
		n.textContent = memOnly ? "Your browser is blocking storage: copy a link to keep your courses." : ws.courses.length + (ws.courses.length === 1 ? " course" : " courses") + " saved on this device.";
	}
	function load() {
		var o = null; try { o = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { memOnly = true; }
		if (o && Array.isArray(o.courses) && o.courses.length) ws = { courses: o.courses.slice(0, 40).map(withId), cur: o.cur };
		else if (o && typeof o === "object") ws = { courses: [withId(o)] };     // the first version: one flat set of fields
		else ws = { courses: [withId(MT.blank())] };
		if (!find(ws.cur)) ws.cur = ws.courses[0].id;
		S = find(ws.cur);
	}
	function find(id) { for (var i = 0; i < ws.courses.length; i++) if (ws.courses[i].id === id) return ws.courses[i]; return null; }
	function toast(msg) {
		var t = $("mt-toast"); if (!t) { t = document.createElement("div"); t.id = "mt-toast"; t.className = "tu-toast"; document.body.appendChild(t); }
		t.textContent = msg; t.classList.add("tu-toast--show"); clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove("tu-toast--show"); }, 1700);
	}
	function undoToast(msg, snap) {
		toast(msg); var t = $("mt-toast");
		t.innerHTML = esc(msg) + ' <button type="button" class="mt-undo">Undo</button>';
		t.querySelector(".mt-undo").onclick = function () { try { var o = JSON.parse(snap); ws = { courses: o.courses.map(withId), cur: o.cur }; S = find(ws.cur) || ws.courses[0]; } catch (e) {} save(); renderAll(); t.classList.remove("tu-toast--show"); };
		clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove("tu-toast--show"); }, 6000);
	}

	/* ---------- courses (tabs like the Grade Calculator's) ---------- */
	function renderCourses() {
		$("mt-courses").innerHTML = ws.courses.map(function (c) {
			return '<button type="button" role="tab" class="mt-tab" data-id="' + c.id + '" aria-selected="' + (c === S) + '">' + esc(c.name || "Untitled") + "</button>";
		}).join("") + '<button type="button" class="mt-tab mt-tab--add" id="mt-addcourse">+ Course</button>' +
			'<details class="mt-menu" id="mt-menu"><summary class="tu-btn tu-btn--ghost" aria-label="More for this course">&#8943;</summary><div class="mt-menu-box">' +
			'<button type="button" data-act="dup">&#10697; Duplicate this course</button>' +
			'<button type="button" data-act="clear">&#8634; Clear this course</button>' +
			'<button type="button" data-act="del" class="mt-danger">&#128465; Delete this course</button></div></details>';
	}
	function open(c) { S = c; ws.cur = c.id; save(); renderAll(); }
	function clearCourse() {
		var snap = JSON.stringify(ws), f = MT.blank(S.name); f.id = S.id; f.m = S.m;
		ws.courses[ws.courses.indexOf(S)] = f; S = f; save(); renderAll(); undoToast("Cleared", snap);
	}
	$("mt-courses").addEventListener("click", function (e) {
		if (e.target.closest("#mt-addcourse")) { var c = withId(MT.blank("Course " + (ws.courses.length + 1))); ws.courses.push(c); open(c); $("mt-name").select(); return; }
		var t = e.target.closest(".mt-tab"); if (t && t.dataset.id) { open(find(t.dataset.id)); return; }
		var b = e.target.closest("button[data-act]"); if (!b) return;
		$("mt-menu").open = false;
		if (b.dataset.act === "dup") { var d = withId(JSON.parse(JSON.stringify(S))); d.id = uid(); d.name = (S.name || "Course") + " (copy)"; ws.courses.splice(ws.courses.indexOf(S) + 1, 0, d); open(d); toast("Duplicated"); }
		else if (b.dataset.act === "clear") clearCourse();
		else if (b.dataset.act === "del") {
			var snap = JSON.stringify(ws), i = ws.courses.indexOf(S); ws.courses.splice(i, 1);
			if (!ws.courses.length) ws.courses.push(withId(MT.blank()));
			S = ws.courses[Math.min(i, ws.courses.length - 1)]; ws.cur = S.id; save(); renderAll(); undoToast("Course deleted", snap);
		}
	});
	document.addEventListener("click", function (e) { var m = $("mt-menu"); if (m && m.open && !m.contains(e.target)) m.open = false; });
	$("mt-name").addEventListener("input", function () { S.name = this.value; var t = $("mt-courses").querySelector('.mt-tab[data-id="' + S.id + '"]'); if (t) t.textContent = this.value || "Untitled"; save(); });
	$("mt-clear").addEventListener("click", clearCourse);
	// add courses that came by link (exact copies are skipped; a still-blank single starting course is replaced)
	function addCourses(list, curIdx) {
		var sig = function (c) { return MT.encodeCourses([c], 0); }, have = {};
		ws.courses.forEach(function (c) { have[sig(c)] = c; });
		var fresh = list.filter(function (c) { return !have[sig(c)]; }).map(withId);
		if (ws.courses.length === 1 && MT.isBlank(ws.courses[0]) && fresh.length) ws.courses = [];
		fresh.forEach(function (c) { ws.courses.push(c); });
		S = fresh.length ? fresh[Math.min(curIdx, fresh.length - 1)] : have[sig(list[Math.min(curIdx, list.length - 1)])] || S;
		ws.cur = S.id;
		toast(fresh.length ? "Opened " + fresh.length + (fresh.length === 1 ? " course" : " courses") : "Those courses were already here");
	}
	function stat(label, value, sub, cls) { return '<div class="tu-stat' + (cls ? " " + cls : "") + '"><div class="tu-stat__label">' + label + '</div><div class="tu-stat__value">' + value + '</div><div class="tu-stat__sub">' + sub + "</div></div>"; }
	function letterOf(g) { var l = MT.letter(g); return l ? " (" + l + ")" : ""; }

	/* ---------- fields ---------- */
	function fill() { FIELDS.forEach(function (f) { var el = $("mt-" + f); if (el && el.value !== S[f]) el.value = S[f]; }); $("mt-name").value = S.name; }
	function renderAll() { renderCourses(); setMode(S.m); $("mt-more").open = !!(S.afw || S.at); fill(); render(); save(); }
	FIELDS.forEach(function (f) { var el = $("mt-" + f); if (el) el.addEventListener("input", function () { S[f] = el.value; save(); render(); }); });
	function setMode(m) {
		S.m = m;
		Array.prototype.forEach.call(document.querySelectorAll("#mt-mode button"), function (b) { b.setAttribute("aria-pressed", String(b.dataset.m === m)); });
		["need", "after", "hs"].forEach(function (k) { $("mt-p-" + k).hidden = k !== m; });
	}
	$("mt-mode").addEventListener("click", function (e) { var b = e.target.closest("button[data-m]"); if (!b) return; setMode(b.dataset.m); save(); render(); });
	Array.prototype.forEach.call(document.querySelectorAll(".mt-tchips"), function (box) {
		var f = box.dataset.for.replace("mt-", "");
		box.innerHTML = TARGETS.map(function (t) { return '<button type="button" class="tu-chip" data-t="' + t + '">' + t + "%<small>" + letterOf(t).replace(/[()]/g, "") + "</small></button>"; }).join("");
		box.addEventListener("click", function (e) { var b = e.target.closest("[data-t]"); if (!b) return; S[f] = b.dataset.t; fill(); save(); render(); });
	});
	$("mt-splits").innerHTML = MT.SPLITS.map(function (s, i) { return '<button type="button" class="tu-chip" data-i="' + i + '">' + s.join(" / ") + "</button>"; }).join("");
	$("mt-splits").addEventListener("click", function (e) { var b = e.target.closest("[data-i]"); if (!b) return; var s = MT.SPLITS[+b.dataset.i]; S.w1 = String(s[0]); S.w2 = String(s[1]); S.w3 = String(s[2]); fill(); save(); render(); });
	$("mt-examples").innerHTML = EXAMPLES.map(function (x, i) { return '<button type="button" class="tu-chip" data-i="' + i + '">' + esc(x[0]) + "</button>"; }).join("");
	$("mt-examples").addEventListener("click", function (e) {
		var b = e.target.closest("[data-i]"); if (!b) return; var x = EXAMPLES[+b.dataset.i][1];
		Object.keys(x).forEach(function (k) { if (k !== "m") S[k] = x[k]; }); setMode(x.m); if (x.m === "after") $("mt-more").open = true; fill(); save(); render();
	});

	/* ---------- output ---------- */
	function meter(min, max, marks) {
		var h = '<div class="mt-range" style="left:' + Math.max(0, Math.min(100, min)) + "%;width:" + Math.max(0, Math.min(100, max) - Math.max(0, min)) + '%"></div>';
		// two labels close together (e.g. now 84% / want 85%) would print on top of each other: put the lower one's label
		// to the left of its line and the higher one's to the right
		var vis = marks.filter(function (m) { return m[0] != null && isFinite(m[0]); }).map(function (m) { return { m: m, x: Math.max(0, Math.min(100, m[0])), c: "" }; });
		vis.sort(function (a, b) { return a.x - b.x; });
		for (var i = 1; i < vis.length; i++) if (vis[i].x - vis[i - 1].x < 24) { vis[i - 1].c = vis[i - 1].c || " mt-lab-l"; vis[i].c = " mt-lab-r"; }
		marks.forEach(function (m) { if (m[0] == null || !isFinite(m[0])) return; var lab = vis.filter(function (v) { return v.m === m; })[0].c; h += '<div class="mt-mark' + lab + (m[2] ? " " + m[2] : "") + '"' + (m[3] ? ' data-input="' + m[3] + '" aria-label="' + esc(m[1]) + '"' : "") + ' style="left:' + Math.max(0, Math.min(100, m[0])) + '%"><span>' + esc(m[1]) + "</span></div>"; });
		$("mt-meter").innerHTML = h;
		$("mt-meter-hint").hidden = !marks.some(function (m) { return m[3]; });
		if (window.MESMeterDrag) MESMeterDrag.attach($("mt-meter"), { track: "self" });
	}
	function table(rowsFn, sel) {
		var h = "<thead><tr><th>Target</th><th>Midterm score needed</th></tr></thead><tbody>";
		for (var t = 100; t >= 50; t -= 5) {
			var n = rowsFn(t), cls = n <= 0 ? "mt-safe" : n > 100 ? "mt-no" : "";
			var txt = n <= 0 ? "Already secured" : n > 100 ? "Out of reach (" + fx(n) + ")" : fx(n) + "<small>" + MT.letter(n) + "</small>";
			h += '<tr' + (Math.abs(t - sel) < 1e-9 ? ' class="mt-sel"' : "") + "><td>" + t + "%<small>" + MT.letter(t) + '</small></td><td class="' + cls + '">' + txt + "</td></tr>";
		}
		$("mt-table").innerHTML = h + "</tbody>";
	}
	function verdict(cls, html) { var v = $("mt-verdict"); v.className = "tu-card mt-verdict " + cls; v.innerHTML = html; }
	function show(on) { $("mt-out").hidden = !on; $("mt-empty").hidden = on; }

	var wiFn = null, wiLine = null, wiGoal = null;   // wiLine = {a, b}: the grade a what-if score s gives is a + b * s
	function render() {
		var q = {}, linkOk = false, fin = null;
		if (S.m === "need") {
			var r = MT.need({ cur: S.cur, w: S.w, target: S.t });
			if (r.status === "incomplete" || r.status === "bad") { show(false); return; }
			show(true);
			var tgt = r.target, has = tgt != null;
			$("mt-hero").innerHTML = (has ? stat("Needed on the midterm", r.status === "secure" ? "0%" : fx(r.needed), r.status === "impossible" ? "out of reach" : MT.letter(Math.max(0, r.needed)) || "&nbsp;", "tu-stat--hero") : "") +
				stat("Lowest possible grade", fx(r.min), "if you score 0%") + stat("Highest possible grade", fx(r.max), "if you score 100%");
			if (!has) verdict("", "Type the grade you want to see the midterm score you need.");
			else if (r.status === "secure") verdict("is-good", "You already have <b>" + fx(tgt) + "</b> secured: even 0% on the midterm leaves you at " + fx(r.min) + ".");
			else if (r.status === "impossible") verdict("is-bad", "A " + fx(tgt) + " is out of reach with the midterm alone: you would need " + fx(r.needed) + ". The most you can finish with is " + fx(r.max) + ".");
			else verdict("is-ok", "You need <b>" + fx(r.needed) + "</b> on the midterm to finish with " + fx(tgt) + letterOf(tgt) + ". Every point on it is worth " + MT.fix(r.w / 100, 2, true) + " points of your grade.");
			meter(r.min, r.max, [[r.cur, "now " + fx(r.cur), "", "mt-cur"], has ? [tgt, "want " + fx(tgt), "mt-mark--tgt", "mt-t"] : [null]]);
			$("mt-meter-label").textContent = "Where your grade can end up after the midterm";
			wiLine = { a: r.base, b: r.w / 100 };
			wiGoal = has ? tgt : null;
			wiFn = function (s) { return "on the midterm gives a grade of " + gradeTxt(MT.gradeWith(r.cur, r.w, s)); };
			$("mt-table-card").hidden = false; $("mt-table-h").textContent = "Midterm score you need for each target";
			table(function (t) { return (t - r.base) / r.w * 100; }, tgt);
			q = { cur: S.cur, w: S.w, t: S.t }; linkOk = true;
			fin = "/gradecalculator?target=" + encodeURIComponent(S.t || "80") + "&current=" + encodeURIComponent(S.cur) + "&weight=" + encodeURIComponent(S.w);
		} else if (S.m === "after") {
			var a = MT.after({ cur: S.acur, w: S.aw, score: S.as, fw: S.afw, target: S.at });
			if (a.status !== "ok") { show(false); return; }
			show(true);
			var g = MT.num(S.acur), w = MT.num(S.aw);
			var h = stat("Grade after the midterm", fx(a.grade, 2), MT.letter(a.grade) || "&nbsp;", "tu-stat--hero") +
				stat("Change", (a.change >= 0 ? "+" : "") + MT.fix(a.change, 2, true), "points");
			if (a.finalNeeded != null) h += stat("Needed on the final", a.finalStatus === "secure" ? "0%" : fx(a.finalNeeded), a.finalStatus === "impossible" ? "out of reach" : "for " + fx(MT.num(S.at)));
			$("mt-hero").innerHTML = h;
			var msg = "Your grade goes from " + fx(g) + " to <b>" + fx(a.grade, 2) + letterOf(a.grade) + "</b>.";
			if (a.finalStatus === "ok") msg += " To finish the course with " + fx(MT.num(S.at)) + " you need <b>" + fx(a.finalNeeded) + "</b> on the final.";
			else if (a.finalStatus === "secure") msg += " You have " + fx(MT.num(S.at)) + " secured even with 0% on the final.";
			else if (a.finalStatus === "impossible") msg += " " + fx(MT.num(S.at)) + " is out of reach: it would take " + fx(a.finalNeeded) + " on the final.";
			verdict(a.change >= 0 ? "is-good" : "is-ok", msg);
			meter(MT.gradeWith(g, w, 0), MT.gradeWith(g, w, 100), [[g, "before " + fx(g), "", "mt-acur"], [a.grade, "after " + fx(a.grade), "mt-mark--tgt"]]);
			$("mt-meter-label").textContent = "Your grade for any midterm score (shaded) and where you landed";
			wiLine = { a: g * (100 - w) / 100, b: w / 100 };
			wiGoal = null;
			wiFn = function (s) { return "on the midterm instead gives a grade of " + gradeTxt(MT.gradeWith(g, w, s)); };
			$("mt-table-card").hidden = true;
			q = { cur: S.acur, w: S.aw, s: S.as, fw: S.afw, t: S.at }; linkOk = true;
			fin = "/gradecalculator?target=" + encodeURIComponent(S.at || "80") + "&current=" + encodeURIComponent(MT.fix(a.grade, 2, true)) + "&weight=" + encodeURIComponent(S.afw || "40");
		} else {
			var parts = [{ g: S.q1, w: S.w1 }, { g: S.q2, w: S.w2 }, { g: S.ex, w: S.w3 }];
			var hr = MT.hs(parts, S.ht);
			if (hr.status === "incomplete" || hr.status === "bad") { show(false); return; }
			show(true);
			var known = 0, kw = 0; parts.slice(0, 2).forEach(function (p) { var gg = MT.num(p.g), ww = MT.num(p.w); if (gg != null && ww != null) { known += gg * ww; kw += ww; } });
			var w3 = MT.num(S.w3) || 0, ws = hr.wsum;
			var lo = (known) / ws, hi = (known + 100 * w3) / ws;
			if (hr.status === "done") {
				$("mt-hero").innerHTML = stat("Semester grade", fx(hr.grade, 2), MT.letter(hr.grade) || "&nbsp;", "tu-stat--hero") + stat("Weights add up to", MT.fix(ws, 2, true) + "%", ws === 100 ? "&nbsp;" : "scaled to 100");
				verdict("is-ok", "Your semester grade is <b>" + fx(hr.grade, 2) + letterOf(hr.grade) + "</b>." + (Math.abs(ws - 100) > 1e-9 ? " (Your weights add up to " + MT.fix(ws, 2, true) + "%, so they were scaled to 100.)" : ""));
				meter(lo, hi, [[hr.grade, fx(hr.grade), "mt-mark--tgt"]]);
			} else {
				var t = hr.target;
				$("mt-hero").innerHTML = stat("Needed on the midterm exam", hr.status === "secure" ? "0%" : fx(hr.needed), hr.status === "impossible" ? "out of reach" : MT.letter(Math.max(0, hr.needed)) || "&nbsp;", "tu-stat--hero") +
					stat("Semester grade range", fx(lo) + " &ndash; " + fx(hi), "0% to 100% on the exam");
				if (hr.status === "secure") verdict("is-good", "You already have " + fx(t) + " for the semester: even 0% on the exam gives " + fx(lo) + ".");
				else if (hr.status === "impossible") verdict("is-bad", fx(t) + " is out of reach this semester: it would take " + fx(hr.needed) + " on the exam. The most you can get is " + fx(hi) + ".");
				else verdict("is-ok", "You need <b>" + fx(hr.needed) + "</b> on the midterm exam for a " + fx(t) + letterOf(t) + " semester grade.");
				meter(lo, hi, [[t, "want " + fx(t), "mt-mark--tgt", "mt-ht"]]);
			}
			$("mt-meter-label").textContent = "Semester grades you can still reach";
			wiLine = w3 > 0 ? { a: known / ws, b: w3 / ws } : null;
			wiGoal = hr.status === "done" ? null : hr.target;
			wiFn = function (s) { return "on the midterm exam gives a semester grade of " + gradeTxt((known + s * w3) / ws); };
			$("mt-table-card").hidden = !(w3 > 0); $("mt-table-h").textContent = "Exam score you need for each semester grade";
			if (w3 > 0) table(function (tt) { return (tt * ws - known) / w3; }, hr.target);
			q = { q1: S.q1, q2: S.q2, ex: S.ex, w1: S.w1, w2: S.w2, w3: S.w3, t: S.ht }; linkOk = true;
		}
		$("mt-wi-card").hidden = !wiFn; wi();
		$("mt-link").hidden = !linkOk; $("mt-link").dataset.q = MT.toQuery(S.m, q);
		window.MESShareLink = linkOk ? function () { return { url: "https://mes.fm/midterm-grade-calculator" + MT.toQuery(S.m, q), text: "My midterm calculation:" }; } : function () { return null; };
		$("mt-final").hidden = !fin; if (fin) $("mt-final").href = fin;
	}
	function wi() {
		if (!wiFn) return;
		var s = MT.num($("mt-wn").value);
		if (s == null) { $("mt-wi-out").innerHTML = "Type a score, or move the slider, to see your grade."; s = +$("mt-wi").value; }
		else $("mt-wi-out").innerHTML = "Scoring <b>" + MT.fix(s, 2, true) + "%</b> " + (s > 100 ? "(extra credit) " : "") + wiFn(s) + ".";
		var box = $("mt-meter"), m = box.querySelector(".md-wi");   // the what-if score as a dashed line on the meter (drag it = move the slider)
		box.classList.toggle("md-hasw", !!wiLine);
		if (wiLine) $("mt-meter-hint").hidden = false;
		if (!wiLine) { if (m) m.remove(); return; }
		if (!m) { m = document.createElement("div"); m.className = "mt-mark md-wi"; m.setAttribute("data-input", "mt-wi"); m.setAttribute("aria-label", "What if score"); m.innerHTML = "<span></span>"; box.appendChild(m); }
		var g = wiLine.a + wiLine.b * s;
		m.setAttribute("data-scale", wiLine.a + "," + wiLine.b);
		m.style.left = Math.max(0, Math.min(100, g)) + "%";
		m.firstChild.innerHTML = "if " + s + "% &rarr; " + MT.fix(g, 1, true) + "%";
	}
	// same what-if box as the Grade Calculator: a number box and a slider kept in step (the meter's dashed line moves the slider)
	function gradeTxt(v) {
		var t = "<b>" + fx(v, 2) + "</b> (" + (MT.letter(v) || "F") + ")";
		if (wiGoal != null) t += v + 1e-9 >= wiGoal ? ' <span class="tu-pos">&#10003; goal reached</span>' : ' <span class="tu-neg">&#10007; short of ' + fx(wiGoal) + "</span>";
		return t;
	}
	$("mt-wi").addEventListener("input", function () { $("mt-wn").value = this.value; wi(); });
	$("mt-wn").addEventListener("input", function () { var n = MT.num(this.value); if (n != null) $("mt-wi").value = Math.max(0, Math.min(100, n)); wi(); });
	$("mt-link-all").addEventListener("click", function () {
		var url = "https://mes.fm/midterm-grade-calculator" + "?c=" + MT.encodeCourses(ws.courses, ws.courses.indexOf(S)), what = ws.courses.length === 1 ? "your course" : "all " + ws.courses.length + " courses";
		if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(url).then(function () { toast("Link copied: " + what); }, function () { prompt("Copy this link:", url); });
		else prompt("Copy this link:", url);
	});
	$("mt-link").addEventListener("click", function () {
		var url = "https://mes.fm/midterm-grade-calculator" + this.dataset.q;
		if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(url).then(function () { toast("Link copied"); }, function () { prompt("Copy this link:", url); });
		else prompt("Copy this link:", url);
	});

	/* ---------- ask in words (main_js/mes-ask.js: MESAsk.grade reads the question, MESAsk.box draws the box + microphone) ---------- */
	if (window.MESAsk && MESAsk.grade && MESAsk.box) MESAsk.box({
		before: $("mt-courses"), id: "mt-ask", label: "Ask in words", attrs: { "data-dash": "top" },
		placeholder: "e.g. my midterm is 40% of the course and I have 72, what do I need to pass?",
		examples: ["My midterm is forty percent of the course and I have 72. What do I need on it to pass?", "I have an 84, the midterm is worth 25%, I want an A", "I got 65 on a 30% midterm and had 80 before"],
		hint: "Say your grade now, how much the midterm counts and the grade you want (&ldquo;to pass&rdquo; = 50%).",
		parse: MESAsk.grade,
		preview: function (r) { return r.said; },
		fill: function (r) {
			var g = function (v) { return v == null ? null : MT.fix(v, 2, true); };
			if (r.exam === "final" && r.score == null) {
				var u = "/gradecalculator?target=" + encodeURIComponent(g(r.target) || "") + "&current=" + encodeURIComponent(g(r.cur) || "") + "&weight=" + encodeURIComponent(g(r.w) || "");
				return 'That sounds like the <b>final</b>: <a href="' + u + '">open it in the Final Grade Calculator</a>.';
			}
			var miss = [], msg;
			if (r.score != null) {
				var mw = r.weights.midterm != null ? r.weights.midterm : r.weights.exam != null ? r.weights.exam : r.exam === "final" ? null : r.w;
				if (r.cur != null) S.acur = g(r.cur); if (mw != null) S.aw = g(mw); S.as = g(r.score);
				if (r.weights.final != null) S.afw = g(r.weights.final); if (r.target != null) S.at = g(r.target);
				setMode("after"); $("mt-more").open = !!(S.afw || S.at);
				if (!S.acur) miss.push("your grade before the midterm"); if (!S.aw) miss.push("how much the midterm counts");
				var a = MT.after({ cur: S.acur, w: S.aw, score: S.as, fw: S.afw, target: S.at });
				msg = a.status === "ok" ? "&#10003; Your grade becomes <b>" + fx(a.grade, 2) + "</b>." : "";
			} else {
				if (r.cur != null) S.cur = g(r.cur); if (r.w != null) S.w = g(r.w); if (r.target != null) S.t = g(r.target);
				setMode("need");
				if (!S.cur) miss.push("your grade now"); if (!S.w) miss.push("how much the midterm counts"); if (!S.t) miss.push("the grade you want");
				var n = MT.need({ cur: S.cur, w: S.w, target: S.t });
				msg = n.status === "ok" ? "&#10003; You need <b>" + fx(n.needed) + "</b> on the midterm" + (r.tlabel ? " for " + r.tlabel : "") + "."
					: n.status === "secure" ? "&#10003; You already have it: even 0% on the midterm is enough."
					: n.status === "impossible" ? "That is out of reach: it would take " + fx(n.needed) + " on the midterm." : "";
			}
			fill(); save(); render();
			var first = miss.length && $(S.m === "after" ? (!S.acur ? "mt-acur" : "mt-aw") : (!S.cur ? "mt-cur" : !S.w ? "mt-w" : "mt-t"));
			if (first) setTimeout(function () { first.focus(); }, 0);
			return (msg ? msg + " " : "Filled in. ") + (miss.length ? "Still to fill in: " + miss.join(", ") + "." : "Details below.");
		}
	});

	/* ---------- start ---------- */
	load();
	var q = MT.fromQuery(location.search);
	if (q) {
		var p = q.p;
		if (q.m === "need") { S.cur = p.cur || ""; S.w = p.w || ""; S.t = p.t || ""; }
		else if (q.m === "after") { S.acur = p.cur || ""; S.aw = p.w || ""; S.as = p.s || ""; S.afw = p.fw || ""; S.at = p.t || ""; if (p.fw) $("mt-more").open = true; }
		else { ["q1", "q2", "ex", "w1", "w2", "w3"].forEach(function (k) { if (p[k] != null) S[k] = p[k]; }); S.ht = p.t || ""; }
		S.m = q.m; save();
		try { history.replaceState(null, "", location.pathname); } catch (e) {}
	}
	var cq = new URLSearchParams(location.search).get("c");
	if (cq) {
		var dec = MT.decodeCourses(cq);
		if (dec) addCourses(dec.courses, dec.cur); else toast("That link could not be read");
		try { history.replaceState(null, "", location.pathname); } catch (e) {}
	}
	renderAll();
	window.addEventListener("storage", function (e) {
		if (e.key !== KEY || (document.activeElement && $("mt").contains(document.activeElement) && /INPUT|TEXTAREA/.test(document.activeElement.tagName))) return;
		load(); renderAll();
	});
})();
