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

/* MES Grade Calculator: class boards (pure rules, shared by the page and mes.fm/api/grade-board.js).
   mes.fm/api/_grade-board-lib.js MUST stay a byte-identical copy of this file (cp after editing; tool_apps_src/grade-board-tests.js checks).
   A board = one class: its maker shares a code / link, classmates post their own line (a name or nickname, or a Hive account they prove
   with Keychain, the course grade they have now, their target, and what they need on the final). Everyone sees the class average,
   median and spread, and the list. Each line keeps a short running history of its course grade (the "running tally"). */
(function (root) {
	"use strict";
	var GB = {};
	GB.ID_RE = /^[a-z0-9]{6}$/;
	GB.ID_ABC = "abcdefghjkmnpqrstuvwxyz23456789";
	GB.HEX_RE = /^[a-f0-9]{32}$/;
	GB.MAX_ENTRIES = 150;      // lines on one board
	GB.HIST = 30;              // grade points kept per line
	GB.REASONS = ["spam", "hate", "sexual", "personal", "other"];
	GB.REPORT_HIDE = 3;        // networks that report a board before it is hidden

	// slurs only (same list as api/poll.js): names, board titles and notes with one are refused
	var BLOCK = /(^|[^a-z])(n+i+g+(?:e+r+|a+h?|u+h)s?|f+a+g+(?:o+t+)?s?|k+i+k+e+s?|s+p+i+c+k?s?|w+e+t+b+a+c+k+s?|t+r+a+n+n+(?:y|i+e)s?|r+e+t+a+r+d+s?|g+o+o+k+s?)(?=$|[^a-z])/;
	var LEET = { "1": "i", "!": "i", "|": "i", "3": "e", "0": "o", "@": "a", "4": "a", "$": "s", "5": "s", "7": "t" };
	GB.slurText = function (t) {
		var s = String(t || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[1!|30@4$57]/g, function (c) { return LEET[c]; });
		s = s.replace(/[._*~+-]/g, " ");
		return s.replace(/(?:^|\s)((?:[a-z] ){2,}[a-z])(?=\s|$)/g, function (m, run) { return m.replace(run, run.replace(/ /g, "")); });
	};
	GB.hasSlur = function () { for (var i = 0; i < arguments.length; i++) if (BLOCK.test(GB.slurText(arguments[i]))) return true; return false; };

	/** plain one-line text, <= max characters; "" stays "", anything else wrong -> null */
	GB.text = function (v, max) {
		if (v === undefined || v === null) return "";
		if (typeof v !== "string") return null;
		var s = v.replace(/[\u0000-\u001f\u007f​-‏‪-‮⁦-⁩]/g, " ").replace(/\s+/g, " ").trim();
		return s.length <= max ? s : null;
	};
	/** a percentage 0..150 (extra credit happens) rounded to 2 decimals, "" / null -> null, bad -> NaN */
	GB.pct = function (v, lo, hi) {
		if (v === "" || v === null || v === undefined) return null;
		var n = typeof v === "number" ? v : Number(String(v).replace(",", ".").replace(/%$/, "").trim());
		if (!isFinite(n) || n < (lo == null ? 0 : lo) || n > (hi == null ? 150 : hi)) return NaN;
		return Math.round(n * 100) / 100;
	};
	GB.validHive = function (a) { return typeof a === "string" && /^[a-z][a-z0-9-]{1,14}[a-z0-9]$/.test(a) && a.split(".").every(function (p) { return p.length >= 3; }); };
	/** the text a Hive user signs with Keychain (posting key) to show their account on one board */
	GB.hiveMessage = function (id, acct) { return "mes.fm grade board " + id + ": I am @" + acct; };

	/** new board fields -> {board} | {error} */
	GB.cleanBoard = function (b) {
		var n = GB.text(b.n, 60);
		if (!n) return { error: n === "" ? "Give the board a name (for example your course and section)." : "The name is too long (60 characters at most)." };
		var d = GB.text(b.d, 280);
		if (d === null) return { error: "The note is too long (280 characters at most)." };
		var names = b.names === undefined ? "show" : b.names;
		if (names !== "show" && names !== "hide") return { error: "bad names setting" };
		if (GB.hasSlur(n, d)) return { error: "Please keep it respectful: the board contains a word we do not allow." };
		return { board: { n: n, d: d, names: names } };
	};
	/** a line's fields -> {entry} | {error}; at least the course grade or the target */
	GB.cleanEntry = function (b) {
		var nm = GB.text(b.nm, 30);
		if (nm === null) return { error: "The name is too long (30 characters at most)." };
		if (GB.hasSlur(nm)) return { error: "Please choose another name." };
		var g = GB.pct(b.g), t = GB.pct(b.t), fw = GB.pct(b.fw, 0, 100), nd = GB.pct(b.nd, -9999, 9999);
		if ([g, t, fw, nd].some(function (x) { return x !== null && isNaN(x); })) return { error: "A number is out of range." };
		if (g === null && t === null) return { error: "Fill in your course grade or your target first." };
		return { entry: { nm: nm, g: g, t: t, fw: fw, nd: nd } };
	};
	/** merge a new post into an existing line, keeping a short grade history (one point per change, newest last) */
	GB.mergeEntry = function (old, e, now) {
		var hist = old && Array.isArray(old.hs) ? old.hs.slice() : [];
		if (e.g !== null) {
			var last = hist[hist.length - 1];
			if (!last || last[1] !== e.g) hist.push([now, e.g]); else last[0] = now;
			if (hist.length > GB.HIST) hist = hist.slice(hist.length - GB.HIST);
		}
		var out = { nm: e.nm, g: e.g, t: e.t, fw: e.fw, nd: e.nd, u: now, c: (old && old.c) || now, hs: hist };
		if (e.h) out.h = e.h;
		return out;
	};

	function median(a) { if (!a.length) return null; var s = a.slice().sort(function (x, y) { return x - y; }), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
	GB.median = median;
	/** class numbers from the lines: count, average / median / lowest / highest course grade, letter spread, how many are on track */
	GB.stats = function (entries) {
		var gs = [], ts = [], nds = [], onTrack = 0, withBoth = 0;
		var bands = [["A", 90], ["B", 80], ["C", 70], ["D", 60], ["F", 0]], spread = { A: 0, B: 0, C: 0, D: 0, F: 0 };
		(entries || []).forEach(function (e) {
			if (typeof e.g === "number") { gs.push(e.g); for (var i = 0; i < bands.length; i++) if (e.g >= bands[i][1] - 1e-9) { spread[bands[i][0]]++; break; } }
			if (typeof e.t === "number") ts.push(e.t);
			if (typeof e.nd === "number") { nds.push(e.nd); withBoth++; if (e.nd <= 100) onTrack++; }
		});
		var avg = function (a) { return a.length ? Math.round(a.reduce(function (x, y) { return x + y; }, 0) / a.length * 100) / 100 : null; };
		return { n: (entries || []).length, graded: gs.length, avg: avg(gs), median: median(gs), lo: gs.length ? Math.min.apply(null, gs) : null, hi: gs.length ? Math.max.apply(null, gs) : null,
			avgTarget: avg(ts), avgNeeded: avg(nds), withNeeded: withBoth, reachable: onTrack, spread: spread };
	};
	/** where a grade sits in the class: "3rd of 12" style rank (1 = highest) and the share of the class at or below it */
	GB.place = function (entries, g) {
		var gs = (entries || []).map(function (e) { return e.g; }).filter(function (x) { return typeof x === "number"; });
		if (typeof g !== "number" || !gs.length) return null;
		var above = gs.filter(function (x) { return x > g + 1e-9; }).length, atOrBelow = gs.filter(function (x) { return x <= g + 1e-9; }).length;
		return { rank: above + 1, of: gs.length, pctile: Math.round(atOrBelow / gs.length * 100) };
	};
	/** what others may see of a line (names hidden on a "hide names" board, except the reader's own line) */
	GB.publicEntry = function (id, e, names, mine) {
		var o = { e: id, g: e.g, t: e.t, fw: e.fw, nd: e.nd, u: e.u, hs: e.hs || [] };
		if (names === "show" || mine) { if (e.h) o.h = e.h; else o.nm = e.nm; }
		if (mine) o.mine = true;
		return o;
	};
	GB.ordinal = function (n) { var s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };

	if (typeof module !== "undefined" && module.exports) module.exports = GB; else root.MESGradeBoard = GB;
})(typeof window !== "undefined" ? window : globalThis);

/* Grade Calculator: class boards (UI). Rules in board-lib.js (MESGradeBoard), server mes.fm/api/grade-board.js.
   Runs before app.js (js_parts); it only touches its own #gb-* elements and reads the saved courses from localStorage
   ("mes-gradecalculator:v1") when someone posts, so the calculator itself needs no changes.
   This browser keeps: mes-gradeboard:v1 = {vid, nm, hive, boards:[{id, n, key?, e?}]}. 127.0.0.1 / ?mock=1 = in-browser stand-in server. */
(function () {
	"use strict";
	var GB = window.MESGradeBoard, GC = window.GC;
	var box = document.getElementById("gb");
	if (!GB || !box) return;
	var $ = function (id) { return document.getElementById(id); };
	var LS = "mes-gradeboard:v1", CALC = "mes-gradecalculator:v1", T0 = Date.now();
	var MOCK = /^(127\.0\.0\.1|localhost)$/.test(location.hostname) || /[?&]mock=1\b/.test(location.search);
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function load() { try { var s = JSON.parse(localStorage.getItem(LS) || "null"); if (s && s.vid) return s; } catch (e) {} return { vid: hex(16), nm: "", hive: "", boards: [] }; }
	function hex(n) { var a = new Uint8Array(n); (window.crypto || {}).getRandomValues ? crypto.getRandomValues(a) : a.forEach(function (x, i) { a[i] = Math.random() * 256; }); return Array.prototype.map.call(a, function (b) { return ("0" + b.toString(16)).slice(-2); }).join(""); }
	var st = load();
	function save() { try { localStorage.setItem(LS, JSON.stringify(st)); } catch (e) {} }
	save();
	function mineOf(id) { for (var i = 0; i < st.boards.length; i++) if (st.boards[i].id === id) return st.boards[i]; return null; }
	function remember(id, patch) { var m = mineOf(id); if (!m) { m = { id: id }; st.boards.unshift(m); st.boards = st.boards.slice(0, 20); } Object.assign(m, patch); save(); return m; }
	function pct(n) { return n == null ? "–" : (Math.round(n * 10) / 10) + "%"; }
	function toast(msg) {
		var t = document.querySelector(".tu-toast"); if (!t) { t = document.createElement("div"); t.className = "tu-toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
		t.textContent = msg; t.classList.add("tu-toast--show"); clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove("tu-toast--show"); }, 2200);
	}
	function link(id) { return location.origin + "/gradecalculator?board=" + id; }

	/* ---------- server (or the in-browser stand-in) ---------- */
	function api(method, body, q) {
		if (MOCK) return Promise.resolve(mock(method, body, q));
		var opt = method === "GET" ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
		return fetch("/api/grade-board" + (q ? "?" + q : ""), opt).then(function (r) {
			return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { var e = new Error(j.error || ("HTTP " + r.status)); e.status = r.status; e.resign = j.resign; throw e; } return j; });
		});
	}
	function mock(method, b, q) {
		var M = {}; try { M = JSON.parse(localStorage.getItem("mes-gradeboard:mock") || "{}"); } catch (e) {}
		function put() { localStorage.setItem("mes-gradeboard:mock", JSON.stringify(M)); }
		function fail(msg, status) { var e = new Error(msg); e.status = status || 400; throw e; }
		function view(id) {
			var bd = M[id], list = Object.keys(bd.e).map(function (k) { return GB.publicEntry(k, bd.e[k], bd.names, false); });
			list.sort(function (x, y) { return (y.g == null ? -1 : y.g) - (x.g == null ? -1 : x.g) || y.u - x.u; });
			return { board: { id: id, n: bd.n, d: bd.d, names: bd.names, c: bd.c, x: !!bd.x }, entries: list, stats: GB.stats(list), now: Date.now() };
		}
		if (method === "GET") { var gid = new URLSearchParams(q).get("id"); if (!M[gid]) fail("board not found", 404); return view(gid); }
		if (b.act === "new") { var c = GB.cleanBoard(b); if (c.error) fail(c.error); var id = ""; for (var i = 0; i < 6; i++) id += GB.ID_ABC[Math.floor(Math.random() * GB.ID_ABC.length)]; M[id] = Object.assign(c.board, { c: Date.now(), k: "k" + id, x: 0, e: {} }); put(); return { id: id, key: "k" + id }; }
		var bd = M[b.id]; if (!bd) fail("board not found", 404);
		var eid = (b.vid || "").slice(0, 16);
		if (b.act === "post") {
			if (bd.x) fail("The board's maker has closed it.", 409);
			var ce = GB.cleanEntry(b); if (ce.error) fail(ce.error);
			if (b.hive) ce.entry.h = b.hive.acct;
			bd.e[eid] = GB.mergeEntry(bd.e[eid] || null, ce.entry, Date.now()); put();
			return { ok: true, e: eid, line: GB.publicEntry(eid, bd.e[eid], "show", true) };
		}
		if (b.act === "leave") { delete bd.e[eid]; put(); return { ok: true }; }
		if (b.act === "report") return { ok: true, hidden: false };
		if (b.act === "manage") {
			if (b.key !== bd.k) fail("This browser does not have the board's maker key.", 403);
			if (b.do === "del") { delete M[b.id]; put(); return { ok: true, deleted: true }; }
			if (b.do === "kick") delete bd.e[b.e];
			if (b.do === "close" || b.do === "open") bd.x = b.do === "close" ? 1 : 0;
			if (b.do === "edit") { var cb = GB.cleanBoard({ n: b.n == null ? bd.n : b.n, d: b.d == null ? bd.d : b.d, names: b.names || bd.names }); if (cb.error) fail(cb.error); Object.assign(bd, cb.board); }
			put(); return Object.assign({ ok: true }, view(b.id));
		}
		fail("unknown action");
	}

	/* ---------- what the calculator has for the open course ---------- */
	function myCourse() {
		try {
			var w = JSON.parse(localStorage.getItem(CALC) || "null"); if (!w || !w.courses) return null;
			var c = w.courses.filter(function (x) { return x.id === w.cur; })[0] || w.courses[0]; if (!c) return null;
			var R = GC.compute(c);
			return { name: c.name, g: R.current, t: R.target, fw: R.remaining != null && R.remaining > 0 ? R.remaining : null, nd: R.needed, status: R.status };
		} catch (e) { return null; }
	}

	/* ---------- drawing ---------- */
	var cur = null;   // {id, view}
	function spark(hs) {
		if (!hs || hs.length < 2) return "";
		var w = 70, h = 18, lo = Math.min.apply(null, hs.map(function (p) { return p[1]; })), hi = Math.max.apply(null, hs.map(function (p) { return p[1]; }));
		if (hi - lo < 4) { lo -= 2; hi += 2; }
		var pts = hs.map(function (p, i) { return (i / (hs.length - 1) * (w - 4) + 2).toFixed(1) + "," + (h - 2 - (p[1] - lo) / (hi - lo) * (h - 4)).toFixed(1); }).join(" ");
		var up = hs[hs.length - 1][1] - hs[0][1];
		return '<svg class="gb-spark" viewBox="0 0 ' + w + " " + h + '" width="' + w + '" height="' + h + '" role="img" aria-label="Course grade over time: ' + hs.map(function (p) { return p[1]; }).join(", ") + '"><polyline points="' + pts + '" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>'
			+ '<span class="gb-trend ' + (up > 0 ? "gb-up" : up < 0 ? "gb-down" : "") + '">' + (up > 0 ? "+" : "") + (Math.round(up * 10) / 10) + "</span>";
	}
	function ago(ms) { var s = Math.max(0, (Date.now() - ms) / 1000); return s < 90 ? "just now" : s < 5400 ? Math.round(s / 60) + " min ago" : s < 129600 ? Math.round(s / 3600) + " h ago" : Math.round(s / 86400) + " days ago"; }
	function renderHome() {
		$("gb-open").hidden = true; $("gb-home").hidden = false;
		var list = $("gb-mine");
		list.innerHTML = st.boards.length ? '<span class="tu-label" style="display:block;margin:0.8em 0 0.3em;">My boards</span>' + st.boards.map(function (b) {
			return '<button type="button" class="tu-chip" data-gb-go="' + esc(b.id) + '">' + esc(b.n || b.id) + (b.key ? " ★" : "") + "</button>";
		}).join(" ") : "";
		var c = myCourse(); if (c && !$("gb-newname").value && c.name && c.name !== "My course") $("gb-newname").value = c.name;
	}
	function renderBoard() {
		var v = cur.view, b = v.board, m = mineOf(b.id) || {}, S = v.stats;
		$("gb-home").hidden = true; $("gb-open").hidden = false;
		$("gb-title").textContent = b.n;
		$("gb-note").textContent = b.d || ""; $("gb-note").hidden = !b.d;
		$("gb-code").textContent = b.id;
		$("gb-closed").hidden = !b.x;
		var tiles = [["People", S.n, S.graded < S.n ? S.graded + " with a course grade" : ""], ["Class average", pct(S.avg), S.median != null ? "median " + pct(S.median) : ""],
			["Range", S.lo == null ? "–" : pct(S.lo) + " – " + pct(S.hi), ""], ["Can still reach their target", S.withNeeded ? S.reachable + " of " + S.withNeeded : "–", S.avgNeeded != null ? "average needed on the final " + pct(S.avgNeeded) : ""]];
		var mine = v.entries.filter(function (e) { return e.e === m.e; })[0], place = mine && GB.place(v.entries, mine.g);
		if (place) tiles.push(["Your place", GB.ordinal(place.rank) + " of " + place.of, "at or above " + place.pctile + "% of the class"]);
		$("gb-stats").innerHTML = tiles.map(function (x, i) { return '<div class="tu-stat' + (i === 1 ? " tu-stat--hero" : "") + '"><div class="tu-stat__label">' + x[0] + '</div><div class="tu-stat__value">' + esc(x[1]) + '</div>' + (x[2] ? '<div class="tu-stat__sub">' + esc(x[2]) + "</div>" : "") + "</div>"; }).join("");
		var sp = S.spread, tot = S.graded || 1;
		$("gb-spread").innerHTML = S.graded ? ["A", "B", "C", "D", "F"].map(function (k) {
			return '<div class="gb-bar"><span class="gb-bk">' + k + '</span><span class="gb-bt"><span class="gb-bf gb-' + k + '" style="width:' + (sp[k] / tot * 100).toFixed(1) + '%"></span></span><span class="gb-bn">' + sp[k] + "</span></div>";
		}).join("") + '<p class="tu-note" style="margin:0.3em 0 0;">Letters by course grade now: 90+ A, 80+ B, 70+ C, 60+ D (the common US scale; yours may differ).</p>' : '<p class="tu-note">Nobody has posted a course grade yet. Be the first: fill in your course above and press Post.</p>';
		var key = !!m.key;
		$("gb-rows").innerHTML = '<thead><tr><th>Name</th><th>Course grade</th><th>Target</th><th>Needed on the final</th><th>Over time</th><th>Updated</th>' + (key ? "<th></th>" : "") + "</tr></thead><tbody>"
			+ v.entries.map(function (e) {
				var isMe = e.e === m.e;
				var nm = e.h ? '<a href="https://peakd.com/@' + esc(e.h) + '" target="_blank" rel="noopener">@' + esc(e.h) + '</a> <span class="gb-ok" title="Signed with Hive Keychain">✓</span>' : esc(e.nm || (isMe ? st.nm : "") || (b.names === "hide" ? "(names hidden)" : "Anonymous"));
				var nd = e.nd == null ? "–" : e.nd <= 0 ? "Secured" : e.nd > 100 ? "Out of reach (" + pct(e.nd) + ")" : pct(e.nd);
				return '<tr class="' + (isMe ? "gb-me" : "") + '"><td>' + nm + (isMe ? ' <span class="gb-you">you</span>' : "") + "</td><td><b>" + pct(e.g) + "</b> " + (e.g != null ? '<span class="gb-l">' + GC.letter(e.g) + "</span>" : "") + "</td><td>" + pct(e.t) + "</td><td>" + nd + "</td><td>" + spark(e.hs) + "</td><td>" + ago(e.u) + "</td>"
					+ (key ? '<td><button type="button" class="gb-x" data-gb-kick="' + esc(e.e) + '" title="Remove this line">×</button></td>' : "") + "</tr>";
			}).join("") + "</tbody>";
		$("gb-maker").hidden = !key;
		if (key) { $("gb-m-close").textContent = b.x ? "Open the board again" : "Close the board (no new posts)"; $("gb-m-names").textContent = b.names === "hide" ? "Show names" : "Hide names"; }
		$("gb-leave").hidden = !mine;
		$("gb-names-note").textContent = b.names === "hide" ? "On this board names are hidden from everyone (the board's maker too); only the numbers are shared." : "On this board everyone can see the names next to the numbers.";
		renderPost();
	}
	function renderPost() {
		var c = myCourse(), p = $("gb-preview");
		if (!c || (c.g == null && c.t == null)) { p.innerHTML = "Fill in your course in the calculator above first; your current course grade, target and the grade you need on the final are what gets posted."; $("gb-post").disabled = true; return; }
		$("gb-post").disabled = false;
		p.innerHTML = "From <b>" + esc(c.name) + "</b>: course grade now <b>" + pct(c.g) + "</b>, target <b>" + pct(c.t) + "</b>" + (c.nd != null ? ", needed on the final <b>" + pct(c.nd) + "</b>" : "") + ".";
	}
	function open(id, quiet) {
		$("gb-msg").textContent = quiet ? "" : "Loading the board…";
		return api("GET", null, "id=" + encodeURIComponent(id)).then(function (v) {
			cur = { id: id, view: v }; remember(id, { n: v.board.n }); $("gb-msg").textContent = ""; renderBoard();
		}).catch(function (e) {
			$("gb-msg").textContent = e.status === 404 ? "No board with the code " + id + " (it may have been deleted, or expired after 400 days without changes)." : e.status === 410 ? "This board was hidden after reports." : "Could not load the board: " + e.message;
			if (e.status === 404) { st.boards = st.boards.filter(function (b) { return b.id !== id; }); save(); renderHome(); }
		});
	}

	/* ---------- Hive (optional): sign GB.hiveMessage with Keychain's posting key ---------- */
	function hiveLib() {
		if (window.MESHive) return Promise.resolve(window.MESHive);
		return new Promise(function (res, rej) { var s = document.createElement("script"); s.src = "/main_js/hive.js?v=2"; s.onload = function () { res(window.MESHive); }; s.onerror = function () { rej(new Error("Could not load the Hive script.")); }; document.head.appendChild(s); });
	}
	function hiveSig(id, acct) {
		var k = "mes-gradeboard:sig:" + id + ":" + acct, c = null;
		try { c = localStorage.getItem(k); } catch (e) {}
		if (c) return Promise.resolve(c);
		if (MOCK) return Promise.resolve("0".repeat(130));
		return hiveLib().then(function (H) { return H.keychain(1500); }).then(function (kc) {
			if (!kc) throw new Error("Hive Keychain (the browser extension or the phone app) is needed to show your Hive account.");
			return new Promise(function (res, rej) {
				kc.requestSignBuffer(acct, GB.hiveMessage(id, acct), "Posting", function (r) {
					if (!r || !r.success || !r.result) return rej(new Error((r && r.message) || "Cancelled in Keychain."));
					try { localStorage.setItem(k, String(r.result)); } catch (e) {}
					res(String(r.result));
				}, null, "Show my Hive account on this class board");
			});
		});
	}

	/* ---------- actions ---------- */
	function err(e) { $("gb-msg").textContent = e.message || String(e); }
	box.addEventListener("click", function (ev) {
		var go = ev.target.closest("[data-gb-go]"); if (go) { open(go.dataset.gbGo); return; }
		var kick = ev.target.closest("[data-gb-kick]");
		if (kick && cur) { if (!confirm("Remove this line from the board?")) return; manage("kick", { e: kick.dataset.gbKick }); }
	});
	function manage(what, extra) {
		var m = mineOf(cur.id); if (!m || !m.key) return;
		return api("POST", Object.assign({ act: "manage", id: cur.id, key: m.key, do: what }, extra || {})).then(function (v) {
			if (what === "del") { st.boards = st.boards.filter(function (b) { return b.id !== cur.id; }); save(); cur = null; renderHome(); toast("Board deleted"); return; }
			cur.view = v; renderBoard();
		}).catch(err);
	}
	$("gb-make").onclick = function () {
		api("POST", { act: "new", n: $("gb-newname").value, names: $("gb-newhide").checked ? "hide" : "show", d: $("gb-newnote").value }).then(function (r) {
			remember(r.id, { key: r.key, n: $("gb-newname").value.trim() }); return open(r.id);
		}).then(function () { toast("Board made: copy the link and send it to your class"); }).catch(err);
	};
	function joinCode() {
		var v = $("gb-code-in").value.trim(), m = v.match(/board=([a-z0-9]{6})/i) || v.match(/^([a-z0-9]{6})$/i);
		if (!m) { $("gb-msg").textContent = "Type the 6-letter board code or paste the board's link."; return; }
		open(m[1].toLowerCase());
	}
	$("gb-join").onclick = joinCode;
	$("gb-code-in").addEventListener("keydown", function (e) { if (e.key === "Enter") joinCode(); });
	$("gb-back").onclick = function () { cur = null; renderHome(); };
	$("gb-refresh").onclick = function () { if (cur) open(cur.id, true).then(function () { toast("Up to date"); }); };
	$("gb-copy").onclick = function () {
		var t = link(cur.id);
		(navigator.clipboard && window.isSecureContext ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { toast("Board link copied"); }, function () { prompt("Copy the board's link:", t); });
	};
	$("gb-name").value = st.nm || "";
	$("gb-usehive").checked = !!st.hive; $("gb-hiveacct").value = st.hive || ""; $("gb-hiverow").hidden = !st.hive;
	$("gb-usehive").onchange = function () { $("gb-hiverow").hidden = !this.checked; if (!this.checked) { st.hive = ""; save(); } };
	$("gb-post").onclick = function () {
		var c = myCourse(); if (!c || !cur) return;
		st.nm = $("gb-name").value.trim(); save();
		var body = { act: "post", id: cur.id, vid: st.vid, nm: st.nm, g: c.g == null ? null : Math.round(c.g * 100) / 100, t: c.t, fw: c.fw, nd: c.nd == null ? null : Math.max(-9999, Math.min(9999, Math.round(c.nd * 100) / 100)), ms: Date.now() - T0, hp: $("gb-hp").value };
		var acct = $("gb-usehive").checked ? $("gb-hiveacct").value.trim().toLowerCase().replace(/^@/, "") : "";
		var go = function () { return api("POST", body); };
		var p;
		if (acct) {
			if (!GB.validHive(acct)) { $("gb-msg").textContent = "That is not a valid Hive username."; return; }
			st.hive = acct; save();
			$("gb-msg").textContent = "Confirm in Hive Keychain (a signature, nothing is posted to Hive)…";
			p = hiveSig(cur.id, acct).then(function (sig) { body.hive = { acct: acct, sig: sig }; return go(); }).catch(function (e) {
				if (e.resign) try { localStorage.removeItem("mes-gradeboard:sig:" + cur.id + ":" + acct); } catch (x) {}
				throw e;
			});
		} else p = go();
		p.then(function (r) { remember(cur.id, { e: r.e }); $("gb-msg").textContent = ""; toast("Posted to the board"); return open(cur.id, true); }).catch(err);
	};
	$("gb-leave").onclick = function () {
		if (!confirm("Remove your line from this board?")) return;
		api("POST", { act: "leave", id: cur.id, vid: st.vid }).then(function () { remember(cur.id, { e: "" }); return open(cur.id, true); }).catch(err);
	};
	$("gb-forget").onclick = function () { st.boards = st.boards.filter(function (b) { return b.id !== cur.id; }); save(); cur = null; renderHome(); };
	$("gb-report").onclick = function () {
		var r = prompt("Why are you reporting this board? Type one: spam, hate, sexual, personal (someone's private details), other", "other");
		if (!r) return; r = r.trim().toLowerCase(); if (GB.REASONS.indexOf(r) < 0) r = "other";
		api("POST", { act: "report", id: cur.id, vid: st.vid, r: r }).then(function () { toast("Thank you: reported"); }).catch(err);
	};
	$("gb-m-close").onclick = function () { manage(cur.view.board.x ? "open" : "close"); };
	$("gb-m-names").onclick = function () { manage("edit", { names: cur.view.board.names === "hide" ? "show" : "hide" }); };
	$("gb-m-rename").onclick = function () { var n = prompt("Board name:", cur.view.board.n); if (n != null) manage("edit", { n: n }); };
	$("gb-m-del").onclick = function () { if (confirm("Delete this board and every line on it for everyone? This cannot be undone.")) manage("del"); };
	// the calculator saves on every change: keep the preview in step
	window.addEventListener("input", function () { if (cur) setTimeout(renderPost, 0); });
	window.addEventListener("storage", function (e) { if (e.key === CALC && cur) renderPost(); });

	var q = new URLSearchParams(location.search), bid = (q.get("board") || "").toLowerCase();
	renderHome();
	if (GB.ID_RE.test(bid)) {
		q.delete("board"); history.replaceState(null, "", location.pathname + (q.toString() ? "?" + q : "") + location.hash);
		document.addEventListener("DOMContentLoaded", function () { box.scrollIntoView({ block: "start" }); });
		open(bid);
	}
})();

/* MES Grade Calculator 2.0 -- mes.fm/gradecalculator (UI; maths + share encoding are in lib.js, global GC).
 * Courses live in localStorage "mes-gradecalculator:v1". A link ?s=<encoded courses> carries them to another device; the old
 * /gradecalculator/s/<id> links still resolve through /api/share?calc=gc. Simple links also work: ?target=80&current=78&weight=40.
 */
(function () {
	"use strict";
	var $ = function (id) { return document.getElementById(id); };
	var root = $("gc");
	if (!root || !window.GC) return;
	var KEY = "mes-gradecalculator:v1";
	var TARGETS = [50, 60, 70, 80, 90, 95];
	var EXAMPLES = [
		["78% now, final worth 40%", { name: "Calculus 101", target: "80", mode: "known", cur: "78", fw: "40" }],
		["Mid-term, quiz, lab, essay", { name: "Biology", target: "85", mode: "items", rows: [["Quiz 1", "17", "20", "10"], ["Lab report", "42", "50", "15"], ["Midterm", "68", "80", "25"], ["Essay", "", "", "10"]] }]
	];

	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
	function pct(n, d) { return GC.fix(n, d == null ? 2 : d) + "%"; }

	/* ---------- state ---------- */
	var ws, memOnly = false;
	function newCourse(name) { var c = GC.blankCourse(name); c.id = uid(); return c; }
	function normaliseCourse(c) {
		c.id = c.id || uid(); c.name = String(c.name == null ? "Course" : c.name); c.target = String(c.target == null ? "" : c.target);
		c.mode = c.mode === "items" ? "items" : "known"; c.cur = String(c.cur || ""); c.fw = String(c.fw || "");
		if (!Array.isArray(c.rows)) c.rows = [];
		c.rows = c.rows.map(function (x) { return { n: String(x.n || ""), s: String(x.s || ""), o: String(x.o || ""), w: String(x.w || "") }; });
		if (!c.rows.length) while (c.rows.length < 5) c.rows.push(GC.blankRow());
		return c;
	}
	function load() {
		try {
			var s = JSON.parse(localStorage.getItem(KEY) || "null");
			if (s && Array.isArray(s.courses) && s.courses.length) { s.courses = s.courses.map(normaliseCourse); if (!find(s, s.cur)) s.cur = s.courses[0].id; return s; }
		} catch (e) { memOnly = true; }
		var c = newCourse("My course");
		return { courses: [c], cur: c.id };
	}
	function find(w, id) { for (var i = 0; i < w.courses.length; i++) if (w.courses[i].id === id) return w.courses[i]; return null; }
	function course() { return find(ws, ws.cur); }
	function save() {
		try { localStorage.setItem(KEY, JSON.stringify(ws)); memOnly = false; } catch (e) { memOnly = true; }
		var n = $("gc-store-note");
		n.textContent = memOnly ? "Your browser is blocking storage, so your courses will be lost when you close this tab. Copy a link or download a backup to keep them."
			: ws.courses.length + (ws.courses.length === 1 ? " course" : " courses") + " saved in this browser.";
		n.classList.toggle("gc-warn", memOnly);
	}
	function isBlank(c) { return !c.cur && !c.fw && c.name === "My course" && c.rows.every(function (x) { return !x.n && !x.s && !x.o && !x.w; }); }

	/* ---------- toast / copy / notice ---------- */
	function toast(msg) {
		var t = $("gc-toast");
		if (!t) { t = document.createElement("div"); t.id = "gc-toast"; t.className = "tu-toast"; document.body.appendChild(t); }
		t.textContent = msg; t.classList.add("tu-toast--show");
		clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove("tu-toast--show"); }, 1700);
	}
	function copy(text, msg) {
		function fallback() {
			var ta = document.createElement("textarea"); ta.value = text; ta.style.cssText = "position:fixed;left:-9999px;top:0";
			document.body.appendChild(ta); ta.select();
			try { document.execCommand("copy"); toast(msg); } catch (e) { toast("Copy failed"); }
			document.body.removeChild(ta);
		}
		if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext) navigator.clipboard.writeText(text).then(function () { toast(msg); }, fallback); else fallback();
	}
	function notice(html) { var n = $("gc-notice"); n.innerHTML = html || ""; n.hidden = !html; }

	/* ---------- course tabs ---------- */
	function renderCourses() {
		$("gc-courses").innerHTML = ws.courses.map(function (c) {
			return '<button type="button" role="tab" class="gc-tab" data-id="' + c.id + '" aria-selected="' + (c.id === ws.cur) + '">' + esc(c.name || "Untitled") + "</button>";
		}).join("") + '<button type="button" class="gc-tab gc-tab--add" id="gc-addcourse">+ Course</button>' +
			'<details class="gc-menu" id="gc-menu"><summary class="tu-btn tu-btn--ghost">⋯</summary><div class="gc-menu-box">' +
			'<button type="button" data-act="dup">⧉ Duplicate this course</button>' +
			'<button type="button" data-act="reset">↺ Clear this course</button>' +
			'<button type="button" data-act="del" class="gc-danger">🗑 Delete this course</button></div></details>';
	}
	$("gc-courses").addEventListener("click", function (e) {
		if (e.target.closest("#gc-addcourse")) {
			var c = newCourse(ws.courses.length ? "Course " + (ws.courses.length + 1) : "My course"); ws.courses.push(c); ws.cur = c.id; save(); renderAll(); $("gc-name").select(); return;
		}
		var t = e.target.closest(".gc-tab"); if (t && t.dataset.id) { ws.cur = t.dataset.id; save(); renderAll(); return; }
		var b = e.target.closest("button[data-act]"); if (!b) return;
		var a = b.dataset.act, c = course(), menu = $("gc-menu"); if (menu) menu.open = false;
		if (a === "dup") { var d = JSON.parse(JSON.stringify(c)); d.id = uid(); d.name = c.name + " (copy)"; ws.courses.splice(ws.courses.indexOf(c) + 1, 0, d); ws.cur = d.id; save(); renderAll(); toast("Duplicated"); }
		else if (a === "reset") { var snap = JSON.stringify(ws); var f = GC.blankCourse(c.name); f.id = c.id; ws.courses[ws.courses.indexOf(c)] = f; save(); renderAll(); undoToast("Course cleared", snap); }
		else if (a === "del") {
			var snap2 = JSON.stringify(ws), i = ws.courses.indexOf(c);
			ws.courses.splice(i, 1);
			if (!ws.courses.length) ws.courses.push(newCourse("My course"));
			ws.cur = ws.courses[Math.min(i, ws.courses.length - 1)].id; save(); renderAll(); undoToast("Course deleted", snap2);
		}
	});
	document.addEventListener("click", function (e) { var m = $("gc-menu"); if (m && m.open && !m.contains(e.target)) m.open = false; });
	function undoToast(msg, snap) {
		var t = $("gc-toast");
		if (!t) { toast(msg); t = $("gc-toast"); }
		t.innerHTML = esc(msg) + ' <button type="button" class="gc-undo">Undo</button>'; t.classList.add("tu-toast--show");
		t.querySelector(".gc-undo").onclick = function () { try { ws = JSON.parse(snap); ws.courses = ws.courses.map(normaliseCourse); } catch (e) {} save(); renderAll(); t.classList.remove("tu-toast--show"); };
		clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove("tu-toast--show"); }, 6000);
	}

	/* ---------- setup (fields) ---------- */
	function fillSetup() {
		var c = course();
		$("gc-name").value = c.name; $("gc-target").value = c.target; $("gc-cur").value = c.cur; $("gc-fw").value = c.fw;
		[].forEach.call($("gc-mode").children, function (b) { b.setAttribute("aria-pressed", String(b.dataset.mode === c.mode)); });
		$("gc-known").hidden = c.mode !== "known"; $("gc-items").hidden = c.mode !== "items";
		syncTargets();
	}
	function syncTargets() {
		var t = GC.num(course().target);
		$("gc-targets").innerHTML = TARGETS.map(function (n) { return '<button type="button" class="tu-chip" data-t="' + n + '" aria-pressed="' + (t === n) + '">' + n + "% <small>" + GC.letter(n) + "</small></button>"; }).join("");
	}
	$("gc-targets").addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; course().target = b.dataset.t; $("gc-target").value = b.dataset.t; syncTargets(); save(); update(); });
	$("gc-name").addEventListener("input", function () { course().name = this.value; var t = $("gc-courses").querySelector('.gc-tab[data-id="' + ws.cur + '"]'); if (t) t.textContent = this.value || "Untitled"; save(); update(); });
	[["gc-target", "target"], ["gc-cur", "cur"], ["gc-fw", "fw"]].forEach(function (p) {
		$(p[0]).addEventListener("input", function () { course()[p[1]] = this.value; if (p[1] === "target") syncTargets(); save(); update(); });
	});
	$("gc-mode").addEventListener("click", function (e) {
		var b = e.target.closest("button"); if (!b) return;
		var c = course(); if (c.mode === b.dataset.mode) return;
		c.mode = b.dataset.mode; save(); fillSetup(); if (c.mode === "items") renderRows(); update();
		if (c.mode === "items" && window.matchMedia("(max-width: 700px)").matches) { $("gc-items").scrollIntoView({ behavior: "smooth", block: "start" }); }   // the table appears below the switch: bring it into view on a phone
	});

	/* ---------- assignment rows ---------- */
	function rowHtml(x, i) {
		var g = GC.gradeOf(x);
		return '<div class="gc-row rw-row" data-i="' + i + '"><span class="gc-n rw-num">' + (i + 1) + '.</span>' +
			'<div class="gc-f rw-f rw-name gc-f-n"><label>Name</label><input class="tu-input" data-k="n" type="text" maxlength="60" autocomplete="off" placeholder="' + (i === 0 ? "e.g. Midterm" : "Assignment " + (i + 1)) + '" value="' + esc(x.n) + '"></div>' +
			'<div class="gc-f rw-f gc-f-s"><label>Score</label><input class="tu-input" data-k="s" type="text" inputmode="decimal" autocomplete="off" value="' + esc(x.s) + '"></div>' +
			'<div class="gc-f rw-f gc-f-o"><label>Out of</label><input class="tu-input" data-k="o" type="text" inputmode="decimal" autocomplete="off" value="' + esc(x.o) + '"></div>' +
			'<div class="gc-f rw-f gc-f-g"><label>Grade %</label><input class="tu-input" data-k="g" type="text" inputmode="decimal" autocomplete="off" value="' + (g == null ? "" : GC.fix(g, 1, true)) + '"></div>' +
			'<div class="gc-f rw-f gc-f-w"><label>Weight %</label><input class="tu-input" data-k="w" type="text" inputmode="decimal" autocomplete="off" value="' + esc(x.w) + '"></div>' +
			'<button type="button" class="tu-btn tu-btn--ghost gc-del rw-del" title="Remove this row" aria-label="Remove this row">✕</button></div>';
	}
	
	/* ---------- row layout options: names on / off, table layout. One preference shared by the grade, GPA and weighted-average calculators ---------- */
	var RW = { names: true, table: false, KEY: "mes-rowprefs:v1" };
	try { var rwo = JSON.parse(localStorage.getItem(RW.KEY) || "{}"); if (rwo.names === false) RW.names = false; if (rwo.table === true) RW.table = true; } catch (e) {}
	function rwBar(box, redraw) {
		var bar = document.createElement("div"); bar.className = "rw-bar";
		bar.innerHTML = '<button type="button" class="tu-chip" data-rw="names" title="Show or hide the name field on every row (rows are then just numbered)">Names</button><button type="button" class="tu-chip" data-rw="table" title="Compact table layout for quick entry">Table layout</button>';
		box.parentNode.insertBefore(bar, box);
		bar.addEventListener("click", function (e) { var b = e.target.closest("[data-rw]"); if (!b) return; RW[b.dataset.rw] = !RW[b.dataset.rw]; try { localStorage.setItem(RW.KEY, JSON.stringify({ names: RW.names, table: RW.table })); } catch (x) {} redraw(); });
	}
	function rwDecorate(box) {
		box.dataset.names = RW.names ? "1" : "0"; box.dataset.table = RW.table ? "1" : "0";
		var bar = box.previousElementSibling; if (bar && bar.classList.contains("rw-bar")) [].forEach.call(bar.children, function (b) { b.setAttribute("aria-pressed", String(!!RW[b.dataset.rw])); });
		var first = box.querySelector(".rw-row"); if (!first) return;
		var f = [].slice.call(first.querySelectorAll(".rw-f")), nOther = f.filter(function (x) { return !x.classList.contains("rw-name"); }).length, pts = !!first.querySelector(".rw-pts");
		box.style.setProperty("--rw-cols", "1.7em " + (RW.names ? "minmax(0,1.6fr) " : "") + "repeat(" + nOther + ",minmax(0,1fr)) " + (pts ? "3.6em " : "") + "2.3em");
		if (RW.table) { var h = '<div class="rw-head"><span>#</span>'; f.forEach(function (x) { if (RW.names || !x.classList.contains("rw-name")) h += "<span>" + esc(x.querySelector("label").textContent) + "</span>"; }); box.insertAdjacentHTML("afterbegin", h + (pts ? "<span>Pts</span>" : "") + "<span></span></div>"); }
	}
	function renderRows() { $("gc-rows").innerHTML = course().rows.map(rowHtml).join(""); rwDecorate($("gc-rows")); }
	rwBar($("gc-rows"), renderRows);
	$("gc-rows").addEventListener("input", function (e) {
		var row = e.target.closest(".gc-row"); if (!row) return;
		var c = course(), x = c.rows[+row.dataset.i], k = e.target.dataset.k, v = e.target.value;
		if (k === "g") {   // typing the grade directly: keep score / out-of consistent (out of 100 when it was empty)
			var g = GC.num(v);
			if (g == null) { x.s = ""; if (!GC.num(x.o)) x.o = ""; }
			else { var o = GC.num(x.o); if (!(o > 0)) { o = 100; x.o = "100"; } x.s = GC.fix(o * g / 100, 2, true); }
			row.querySelector('[data-k="s"]').value = x.s; row.querySelector('[data-k="o"]').value = x.o;
		} else {
			x[k] = v;
			var g2 = GC.gradeOf(x); row.querySelector('[data-k="g"]').value = g2 == null ? "" : GC.fix(g2, 1, true);
		}
		save(); update();
	});
	$("gc-rows").addEventListener("click", function (e) {
		var b = e.target.closest(".gc-del"); if (!b) return;
		var c = course(), i = +b.closest(".gc-row").dataset.i;
		if (c.rows.length > 1) c.rows.splice(i, 1); else c.rows[0] = GC.blankRow();
		save(); renderRows(); update();
	});
	$("gc-add").onclick = function () {
		var c = course(); c.rows.push(GC.blankRow()); save(); renderRows(); update();
		var last = $("gc-rows").querySelector(".gc-row:last-child input"); if (last) last.focus();
	};
	$("gc-even").onclick = function () {
		var v = prompt("What does the final exam count for (%)? Every row will get the same weight, adding up to the rest.", "40");
		if (v == null) return; var fw = GC.num(v);
		if (fw == null || fw < 0 || fw >= 100) { toast("Enter a number from 0 to 99"); return; }
		var n = GC.evenWeights(course(), fw); if (!n) { toast("Fill in some rows first"); return; }
		save(); renderRows(); update(); toast("Gave " + n + " rows an equal weight");
	};
	$("gc-clearrows").onclick = function () {
		var c = course(); c.rows.forEach(function (x) { x.s = ""; x.o = ""; });
		save(); renderRows(); update(); toast("Scores cleared (names and weights kept)");
	};

	/* ---------- results ---------- */
	function stat(label, value, sub, cls) { return '<div class="tu-stat' + (cls ? " " + cls : "") + '"><div class="tu-stat__label">' + label + '</div><div class="tu-stat__value">' + value + '</div><div class="tu-stat__sub">' + sub + "</div></div>"; }
	function update() {
		var c = course(), R = GC.compute(c), items = c.mode === "items";
		// the items summary line
		if (items) {
			var parts = [];
			if (R.usedW != null) parts.push("Graded so far: <b>" + GC.fix(R.usedW, 2, true) + "%</b> of the course");
			if (R.remaining != null) parts.push((R.pending ? "still to come: " : "final exam: ") + "<b>" + GC.fix(R.remaining, 2, true) + "%</b>");
			if (R.current != null) parts.push("current grade <b>" + pct(R.current) + "</b>");
			$("gc-summary").innerHTML = parts.join(" &middot; ") + (R.warn.length ? '<br><span class="gc-warn">' + esc(R.warn[0]) + "</span>" : "");
			$("gc-summary").classList.toggle("is-over", R.status === "over");
		}
		var show = R.status !== "incomplete" && R.min != null;
		$("gc-empty").hidden = show; $("gc-out").hidden = !show;
		var ov = $("gc-overview-card"); ov.hidden = ws.courses.length < 2; if (!ov.hidden) renderOverview();
		if (!show) return;
		var what = R.pending && items ? "everything still to come" : "the final exam", whatS = R.pending && items ? "what is still to come" : "the final";
		var heroV, heroSub, cls = "tu-stat--hero", v = "";
		if (R.status === "ok") { heroV = pct(R.needed); heroSub = "needed on " + whatS + " to finish with " + pct(R.target, 2).replace(/\.00%$/, "%") + " (" + GC.letter(R.target) + ")"; }
		else if (R.status === "secure") { heroV = "Already safe"; heroSub = "you can score 0% on " + whatS + " and still reach " + pct(R.target, 2).replace(/\.00%$/, "%"); }
		else if (R.status === "impossible") { heroV = '<span class="tu-neg">' + pct(R.needed) + "</span>"; heroSub = "needed: more than 100%, so " + pct(R.target, 2).replace(/\.00%$/, "%") + " is out of reach"; }
		else if (R.status === "nofinal") { heroV = pct(R.current); heroSub = "nothing is left to earn: this is your course grade"; }
		else { heroV = "–"; heroSub = "the weights add up to more than 100%"; }
		$("gc-hero").innerHTML = stat("Needed on " + (R.pending && items ? "what is left" : "the final"), heroV, heroSub, cls) +
			stat("Current grade", R.current == null ? "–" : pct(R.current), R.current == null ? "" : GC.letter(R.current) + " on the common US scale") +
			stat("Still to earn", R.remaining == null ? "–" : GC.fix(Math.max(0, R.remaining), 2, true) + "%", "of the course grade is on the line") +
			stat("Course grade range", pct(R.min, 1).replace(/\.0%/, "%") + " to " + pct(R.max, 1).replace(/\.0%/, "%"), "from 0% to 100% on " + whatS);
		// verdict sentence
		var T = R.target == null ? "" : pct(R.target, 2).replace(/\.00%$/, "%"), vd = "";
		if (R.status === "ok") vd = "You need <b>" + pct(R.needed) + "</b> on " + what + " to finish with <b>" + T + "</b> in the course." + (R.needed > 90 ? " That is a stretch, so check what a slightly lower target would need in the table below." : R.needed < 50 ? " That is a comfortable margin." : "");
		else if (R.status === "secure") vd = "Good news: even <b>0%</b> on " + what + " still gives you at least <b>" + T + "</b>. Your lowest possible course grade is <b>" + pct(R.min) + "</b>.";
		else if (R.status === "impossible") vd = "You would need <b>" + pct(R.needed) + "</b> on " + what + " to finish with " + T + ", which is more than 100%, so that target is out of reach. The most you can finish with is <b>" + pct(R.max) + "</b>.";
		else if (R.status === "nofinal") vd = "The weights you entered cover the whole course, so there is nothing left to earn. Your course grade is <b>" + pct(R.current) + "</b>.";
		else if (R.status === "over") vd = '<span class="gc-warn">The weights add up to ' + GC.fix(R.usedW, 2, true) + "%, which is more than 100%. Lower some weights so there is room for the final exam.</span>";
		else vd = "Enter the grade you want in the course to see what you need.";
		$("gc-verdict").innerHTML = vd;
		$("gc-verdict").className = "tu-card gc-verdict" + (R.status === "ok" ? " is-ok" : R.status === "secure" ? " is-good" : R.status === "impossible" || R.status === "over" ? " is-bad" : "");
		var canTarget = R.status !== "over" && R.remaining > 0;
		$("gc-meter-card").hidden = !canTarget; $("gc-whatif").hidden = !canTarget;
		$("gc-table-card").hidden = !canTarget; var h2 = $("gc-table-card").previousElementSibling; if (h2) h2.hidden = !canTarget;
		if (canTarget) { renderMeter(R); renderWhatIf(R); renderTable(R); }
	}
	function renderMeter(R) {
		var lo = Math.max(0, Math.min(100, R.min)), hi = Math.max(0, Math.min(100, R.max)), T = R.target;
		var h = '<div class="gc-track md-hasw"><div class="gc-range" style="left:' + lo + "%;width:" + Math.max(0.5, hi - lo) + '%"></div>';
		var known = course().mode === "known";   // "now" can only be dragged when it was typed (not worked out from the assignments)
		if (R.current != null) h += '<div class="gc-mark gc-mark--cur"' + (known ? ' data-input="gc-cur" aria-label="Current grade"' : "") + ' style="left:' + Math.max(0, Math.min(100, R.current)) + '%"><span>now</span></div>';
		if (T != null) h += '<div class="gc-mark gc-mark--tgt" data-input="gc-target" aria-label="Grade I want" style="left:' + Math.max(0, Math.min(100, T)) + '%"><span>goal</span></div>';
		var ws = GC.num($("gc-wi").value);   // the what-if score as the course grade it gives (drag it = move the slider)
		if (ws != null && R.remaining > 0) { var wg = GC.courseGrade(R, Math.max(0, ws)); /* over 100% (extra credit) keeps moving, like the sentence below */ h += '<div class="gc-mark md-wi" data-input="gc-wi" data-scale="' + R.base + "," + (R.remaining / 100) + '" aria-label="What if score" style="left:' + Math.max(0, Math.min(100, wg)) + '%"><span>if ' + GC.fix(ws, 1, true) + "% &rarr; " + GC.fix(wg, 1, true) + "%</span></div>"; }
		h += '</div><div class="gc-scale"><span>0%</span><span>50%</span><span>100%</span></div>';
		$("gc-meter").innerHTML = h;
		if (window.MESMeterDrag) MESMeterDrag.attach($("gc-meter"), { track: ".gc-track" });
		$("gc-meter-note").textContent = "The shaded part is every course grade you can still reach: " + pct(R.min, 1).replace(/\.0%/, "%") + " if you score 0% on what is left, " + pct(R.max, 1).replace(/\.0%/, "%") + " if you score 100%.";
	}
	function renderWhatIf(R) {
		var el = $("gc-wi"), s = GC.num(el.value);
		if (s == null) { $("gc-wi-out").innerHTML = "Type a score, or move the slider, to see your final course grade."; return; }
		var g = GC.courseGrade(R, s);
		$("gc-wi-out").innerHTML = "Scoring <b>" + GC.fix(s, 2, true) + "%</b>" + (s > 100 ? " (extra credit)" : "") + " on " + (course().mode === "items" && R.pending ? "what is left" : "the final") + " gives a course grade of <b>" + pct(g) + "</b> (" + GC.letter(g) + ")" + (R.target != null ? (g + 1e-9 >= R.target ? ' <span class="tu-pos">&#10003; goal reached</span>' : ' <span class="tu-neg">&#10007; short of ' + pct(R.target, 2).replace(/\.00%$/, "%") + "</span>") : "") + ".";
	}
	$("gc-wi").addEventListener("input", function () { var n = GC.num(this.value); if (n != null) $("gc-wi-r").value = Math.max(0, Math.min(100, n)); update(); });
	$("gc-wi-r").addEventListener("input", function () { $("gc-wi").value = this.value; update(); });
	function letterFam(t) { var l = GC.letter(t).charAt(0); return "ABCD".indexOf(l) >= 0 ? l : "F"; }
	function renderTable(R) {
		var targets = [], t;
		for (t = 40; t <= 100; t += 5) targets.push(t);
		if (R.target != null && R.target >= 0 && R.target <= 100 && targets.indexOf(R.target) < 0) { targets.push(R.target); targets.sort(function (a, b) { return a - b; }); }
		var what = course().mode === "items" && R.pending ? "what is left" : "the final";
		var rows = targets.map(function (t) {
			var need = GC.neededFor(R, t), cell, cls = "", lvl, lab, w;
			if (need <= 1e-9) { cell = "already safe"; cls = "gc-safe"; lvl = "safe"; lab = "&#10003; secured"; w = 100; }
			else if (need > 100 + 1e-9) { cell = "out of reach"; cls = "gc-no"; lvl = "no"; lab = "&#10007; needs " + GC.fix(need, 0) + "%"; w = 100; }
			else { cell = pct(need); w = need; lvl = need < 50 ? "easy" : need < 70 ? "ok" : need < 85 ? "hard" : "vhard"; lab = {easy: "easy", ok: "doable", hard: "hard", vhard: "very hard"}[lvl]; }
			return '<tr class="gc-trow gc-l-' + lvl + (R.target === t ? " gc-sel" : "") + '" data-t="' + t + '" tabindex="0" title="Set my goal to ' + GC.fix(t, 2, true) + '%">'
				+ '<td class="gc-tg"><span class="gc-lt gc-lt-' + letterFam(t) + '">' + GC.letter(t) + "</span> " + GC.fix(t, 2, true) + "%</td>"
				+ '<td class="gc-nd"><div class="gc-nb"><span class="gc-nbar"><i style="width:' + Math.max(0, Math.min(100, w)).toFixed(1) + '%"></i></span><b class="' + cls + '">' + cell + "</b></div></td>"
				+ '<td class="gc-lv"><span class="gc-pill">' + lab + "</span></td></tr>";
		}).join("");
		var foot = R.min != null && R.max != null ? '<tfoot><tr><td colspan="3">With 0% on ' + what + ": <b>" + pct(R.min, 1).replace(/\.0%/, "%") + "</b> (" + GC.letter(R.min) + ") &middot; with 100%: <b>" + pct(R.max, 1).replace(/\.0%/, "%") + "</b> (" + GC.letter(R.max) + ")</td></tr></tfoot>" : "";
		$("gc-table").innerHTML = "<thead><tr><th>Grade I want in the course</th><th>Needed on " + what + "</th><th>How hard</th></tr></thead><tbody>" + rows + "</tbody>" + foot;
	}
	function pickRow(e) {
		var r = e.target.closest(".gc-trow"); if (!r || (e.type === "keydown" && e.key !== "Enter" && e.key !== " ")) return;
		if (e.type === "keydown") e.preventDefault();
		course().target = r.dataset.t; $("gc-target").value = r.dataset.t; syncTargets(); save(); update();
	}
	$("gc-table").addEventListener("click", pickRow);
	$("gc-table").addEventListener("keydown", pickRow);
	function renderOverview() {
		var tot = 0, n = 0;
		var rows = ws.courses.map(function (c) {
			var R = GC.compute(c), need = "", cls = "";
			if (R.status === "ok") need = pct(R.needed); else if (R.status === "secure") { need = "already safe"; cls = "gc-safe"; } else if (R.status === "impossible") { need = "out of reach"; cls = "gc-no"; } else if (R.status === "nofinal") need = "nothing left"; else need = "–";
			if (R.current != null) { tot += R.current; n++; }
			return '<tr class="gc-orow' + (c.id === ws.cur ? " gc-sel" : "") + '" data-id="' + c.id + '" tabindex="0"><td>' + esc(c.name || "Untitled") + "</td><td>" + (R.current == null ? "–" : pct(R.current)) + "</td><td>" + (R.target == null ? "–" : GC.fix(R.target, 2, true) + "%") + '</td><td class="' + cls + '">' + need + "</td></tr>";
		}).join("");
		$("gc-overview").innerHTML = "<thead><tr><th>Course</th><th>Current</th><th>Goal</th><th>Needed on the final</th></tr></thead><tbody>" + rows + "</tbody>";
		$("gc-overview-note").innerHTML = (n ? "Average of your current grades: <b>" + pct(tot / n) + "</b>. " : "") + 'Click a row to open that course. For credit-weighted averages use the <a href="/gpacalculator">GPA Calculator</a>.';
	}
	$("gc-overview").addEventListener("click", function (e) { var r = e.target.closest(".gc-orow"); if (r) { ws.cur = r.dataset.id; save(); renderAll(); window.scrollTo({ top: root.getBoundingClientRect().top + window.scrollY - 60, behavior: "smooth" }); } });
	$("gc-overview").addEventListener("keydown", function (e) { if (e.key === "Enter") { var r = e.target.closest(".gc-orow"); if (r) r.click(); } });

	/* ---------- examples ---------- */
	$("gc-examples").innerHTML = EXAMPLES.map(function (x, i) { return '<button type="button" class="tu-chip" data-i="' + i + '">' + esc(x[0]) + "</button>"; }).join("");
	$("gc-examples").addEventListener("click", function (e) {
		var b = e.target.closest("button"); if (!b) return;
		var ex = EXAMPLES[+b.dataset.i][1], c = course();
		c.name = ex.name; c.target = ex.target; c.mode = ex.mode; c.cur = ex.cur || ""; c.fw = ex.fw || "";
		c.rows = (ex.rows || []).map(function (r) { return { n: r[0], s: r[1], o: r[2], w: r[3] }; }); while (c.rows.length < 5) c.rows.push(GC.blankRow());
		save(); renderAll();
	});

	/* ---------- save and share ---------- */
	function linkFor(courses, cur) { return location.origin + "/gradecalculator?s=" + GC.encode(courses, cur); }
	// "Share your result" in the Comments box (main_js/mes-comments.js) asks the page for its share link
	window.MESShareLink = function () { var c = course(); return c ? { url: linkFor([c], 0), text: "My grades" + (c.name ? " (" + c.name + ")" : "") + ":" } : null; };
	function copyLink(courses, cur, what) {
		var url = linkFor(courses, cur);
		copy(url, "Link copied: " + what);
		if (url.length > 6000) notice("That link is " + url.length.toLocaleString() + " characters long. Most browsers and apps handle it, but a few chat apps cut long links, so use <b>Download a backup</b> if the other device does not show everything.");
		else notice("");
	}
	$("gc-link-all").onclick = function () { copyLink(ws.courses, ws.courses.indexOf(course()), "all " + ws.courses.length + (ws.courses.length === 1 ? " course" : " courses")); };
	$("gc-link-one").onclick = function () { copyLink([course()], 0, "this course"); };
	$("gc-backup").onclick = function () {
		var a = document.createElement("a"), d = new Date(), p = function (n) { return (n < 10 ? "0" : "") + n; };
		var url = URL.createObjectURL(new Blob([JSON.stringify({ app: "mes-gradecalculator", v: 1, courses: ws.courses, cur: ws.cur }, null, 1)], { type: "application/json" }));
		a.href = url; a.download = "grade-calculator-backup-" + d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + ".json";
		document.body.appendChild(a); a.click(); setTimeout(function () { a.remove(); URL.revokeObjectURL(url); }, 500);
	};
	$("gc-restore").onclick = function () { $("gc-file").click(); };
	$("gc-file").onchange = function () {
		var f = this.files && this.files[0]; this.value = ""; if (!f) return;
		var rd = new FileReader();
		rd.onload = function () {
			try {
				var j = JSON.parse(rd.result); if (!j || !Array.isArray(j.courses) || !j.courses.length) throw 0;
				var list = j.courses.slice(0, 40).map(function (c) { c.id = uid(); return normaliseCourse(c); });
				addCourses(list, 0, "Restored");
			} catch (e) { toast("That does not look like a Grade Calculator backup"); }
		};
		rd.readAsText(f);
	};
	document.querySelector("#gc .gc-print").onclick = function () { window.print(); };

	// add courses that arrived by link / backup (skip exact duplicates); a still-blank starting course is replaced
	function sig(c) { return GC.encode([c], 0); }
	function addCourses(list, curIdx, verb) {
		var have = {}; ws.courses.forEach(function (c) { have[sig(c)] = c; });
		var fresh = list.filter(function (c) { return !have[sig(c)]; });
		if (ws.courses.length === 1 && isBlank(ws.courses[0]) && fresh.length) ws.courses = [];
		fresh.forEach(function (c) { ws.courses.push(c); });
		var target = fresh.length ? fresh[Math.min(curIdx, fresh.length - 1)] : have[sig(list[Math.min(curIdx, list.length - 1)])];
		if (target) ws.cur = target.id;
		save(); renderAll();
		toast(fresh.length ? verb + " " + fresh.length + (fresh.length === 1 ? " course" : " courses") : "Those courses were already here");
	}

	/* ---------- old /gradecalculator/s/<id> links and simple query links ---------- */
	function loadOld(id) {
		notice("Loading the calculation from your shared link…");
		var f = window.fetch ? window.fetch("/api/share?calc=gc&id=" + encodeURIComponent(id)).then(function (r) { if (!r.ok) throw new Error("http " + r.status); return r.json(); }) : Promise.reject(new Error("no fetch"));
		return f.then(function (d) {
			var c = GC.fromOldShare(d); if (!c) throw new Error("bad data");
			c.id = uid(); normaliseCourse(c); notice(""); addCourses([c], 0, "Opened");
			history.replaceState(null, "", "/gradecalculator");
		}).catch(function () {
			notice("That old shared link could not be loaded (it may have expired). Here is your calculator &mdash; enter your grades above.");
		});
	}

	/* ---------- render everything ---------- */
	function renderAll() { renderCourses(); fillSetup(); if (course().mode === "items") renderRows(); update(); save(); }

	/* ---------- ask in words (main_js/mes-ask.js: MESAsk.grade reads the question, MESAsk.box draws the box + microphone) ---------- */
	function askBox() {
		if (!window.MESAsk || !MESAsk.grade || !MESAsk.box) return;
		MESAsk.box({
			before: $("gc-courses"), id: "gc-ask", label: "Ask in words", attrs: { "data-dash": "top" },
			placeholder: "e.g. I have a 78 and the final is worth 40%, what do I need for a B?",
			examples: ["I have a 78 and the final is worth 40%. What do I need for a B?", "What do I need on my final to pass if it's 30% and I'm at 62?", "If I get 70 on a 25% final and I have 85, what's my grade?"],
			hint: "Say your grade now, how much the final counts and the grade you want (&ldquo;to pass&rdquo; = 50%).",
			parse: MESAsk.grade,
			preview: function (r) { return r.said; },
			fill: function (r) {
				var g = function (v) { return v == null ? "" : GC.fix(v, 2, true); };
				if (r.exam === "midterm") {
					var u = r.score != null ? "/midterm-grade-calculator?m=after&cur=" + g(r.cur) + "&w=" + g(r.w) + "&s=" + g(r.score) : "/midterm-grade-calculator?m=need&cur=" + g(r.cur) + "&w=" + g(r.w) + "&t=" + g(r.target);
					return 'That sounds like a <b>midterm</b>: <a href="' + u + '">open it in the Midterm Grade Calculator</a>.';
				}
				var c = course(), fw = r.weights.final != null ? r.weights.final : r.w;
				c.mode = "known"; if (r.cur != null) c.cur = g(r.cur); if (fw != null) c.fw = g(fw); if (r.target != null) c.target = g(r.target);
				save(); fillSetup();
				var miss = []; if (!c.cur) miss.push("your grade now"); if (!c.fw) miss.push("how much the final counts"); if (!c.target && r.score == null) miss.push("the grade you want");
				var msg = "";
				if (r.score != null) {
					$("gc-wi").value = g(r.score); $("gc-wi-r").value = Math.max(0, Math.min(100, r.score));
					var cn = GC.num(c.cur), fn = GC.num(c.fw);
					if (cn != null && fn != null) msg = "&#10003; With " + g(r.score) + "% on the final your course grade is <b>" + pct(cn * (100 - fn) / 100 + r.score * fn / 100) + "</b>.";
				}
				update();
				if (!msg) {
					var R = GC.compute({ mode: "known", cur: c.cur, fw: c.fw, target: c.target });
					msg = R.status === "ok" ? "&#10003; You need <b>" + pct(R.needed) + "</b> on the final" + (r.tlabel ? " for " + r.tlabel : "") + "."
						: R.status === "secure" ? "&#10003; You already have it: even 0% on the final is enough."
						: R.status === "impossible" ? "That is out of reach: it would take " + pct(R.needed) + " on the final." : "";
				}
				var first = miss.length && $(!c.cur ? "gc-cur" : !c.fw ? "gc-fw" : "gc-target");
				if (first) setTimeout(function () { first.focus(); }, 0);
				return (msg ? msg + " " : "Filled in. ") + (miss.length ? "Still to fill in: " + miss.join(", ") + "." : "Details below.");
			}
		});
	}

	/* ---------- init ---------- */
	ws = load();
	askBox();
	var q = new URLSearchParams(location.search), m = location.pathname.match(/^\/gradecalculator\/s\/([A-Za-z0-9]+)\/?$/);
	renderAll();
	if (q.get("s")) {
		var dec = GC.decode(q.get("s"));
		if (dec) { addCourses(dec.courses.map(function (c) { c.id = uid(); return c; }), dec.cur, "Opened"); history.replaceState(null, "", location.pathname); }
		else notice("That link could not be read. Ask for a fresh one, or type your grades above.");
	} else if (q.get("target") != null || q.get("current") != null || q.get("weight") != null) {
		var c0 = newCourse("Shared course"); c0.target = q.get("target") || "80"; c0.cur = q.get("current") || ""; c0.fw = q.get("weight") || "";
		addCourses([c0], 0, "Opened"); history.replaceState(null, "", location.pathname);
	} else if (m) loadOld(m[1]);
	window.addEventListener("storage", function (e) {
		if (e.key !== KEY || (document.activeElement && root.contains(document.activeElement) && /INPUT|TEXTAREA/.test(document.activeElement.tagName))) return;
		try { var s = JSON.parse(e.newValue); if (s && Array.isArray(s.courses) && s.courses.length) { s.courses = s.courses.map(normaliseCourse); ws = s; if (!find(ws, ws.cur)) ws.cur = ws.courses[0].id; renderAll(); } } catch (x) {}
	});
	var wi = $("gc-wi"); if (!wi.value) wi.value = "75";
	update();
})();
