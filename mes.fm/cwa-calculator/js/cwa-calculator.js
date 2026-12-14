/* MES CWA / WAM Calculator -- pure maths + share encoding (no DOM). Browser global `CW`; node: require('./tool_apps_src/cwa-calculator/lib.js')
 * CWA (credit weighted average) = sum(mark x credits) / sum(credits), marks 0-100. rows: [{ n (name), m (mark), c (credits) }]
 * tests: node tool_apps_src/cwa-tests.js */
(function (root) {
	"use strict";
	function num(v) {
		if (v == null) return null;
		var t = String(v).trim().replace(/%/g, "").replace(/\s+/g, "");
		if (t === "") return null;
		if (/^-?\d+,\d{1,3}$/.test(t) && !/^-?\d{1,3},\d{3}$/.test(t)) t = t.replace(",", "."); else t = t.replace(/,/g, "");
		if (!/^-?(\d+\.?\d*|\.\d+)$/.test(t)) return null;
		var n = parseFloat(t); return isFinite(n) ? n : null;
	}
	function fix(n, d, trim) {
		if (n == null || !isFinite(n)) return "";
		var s = (Math.round(n * Math.pow(10, d)) / Math.pow(10, d)).toFixed(d);
		if (Object.is(parseFloat(s), -0)) s = (0).toFixed(d);
		return trim ? s.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "") : s;
	}
	// Grade bands. Each: [lowest mark, short label, long label, colour]. Ordered from the top band down; the last band starts at 0.
	var SCHEMES = {
		au: { name: "Australia (HD, D, CR, P, F)", note: "The usual Australian bands (UNSW, Sydney, Monash, ANU, UTS, Macquarie and most others). A few universities draw the lines slightly differently: check your handbook.",
			bands: [[85, "HD", "High Distinction", "#2f7d32"], [75, "D", "Distinction", "#3d6e1f"], [65, "CR", "Credit", "#2a62a3"], [50, "P", "Pass", "#946200"], [0, "F", "Fail", "#b3261e"]] },
		h: { name: "Australia honours letters (H1 to N)", note: "Letters used by the University of Melbourne and a few others (often called WAM there).",
			bands: [[80, "H1", "First Class Honours", "#2f7d32"], [75, "H2A", "Second Class Honours (A)", "#3d6e1f"], [70, "H2B", "Second Class Honours (B)", "#2a62a3"], [65, "H3", "Third Class Honours", "#5b4bb7"], [50, "P", "Pass", "#946200"], [0, "N", "Fail", "#b3261e"]] },
		uk: { name: "UK degree classes (First, 2:1, 2:2, Third)", note: "The common UK classification of an overall weighted mark. Universities also use year weightings and borderline rules.",
			bands: [[70, "1st", "First Class", "#2f7d32"], [60, "2:1", "Upper Second (2:1)", "#2a62a3"], [50, "2:2", "Lower Second (2:2)", "#5b4bb7"], [40, "3rd", "Third Class", "#946200"], [0, "F", "Fail", "#b3261e"]] },
		gh: { name: "Ghana (First Class, Second Upper...)", note: "Classes used with the CWA at KNUST and other Ghanaian universities.",
			bands: [[70, "1st", "First Class", "#2f7d32"], [60, "2U", "Second Class Upper", "#2a62a3"], [50, "2L", "Second Class Lower", "#5b4bb7"], [40, "P", "Pass", "#946200"], [0, "F", "Fail", "#b3261e"]] }
	};
	var SCHEME_IDS = ["au", "h", "uk", "gh"];
	function scheme(id) { return SCHEMES[id] || SCHEMES.au; }
	function band(mark, id) {
		if (mark == null || !isFinite(mark)) return null;
		var b = scheme(id).bands;
		for (var i = 0; i < b.length; i++) if (mark >= b[i][0]) return { i: i, min: b[i][0], max: i ? b[i - 1][0] : 100, s: b[i][1], l: b[i][2], col: b[i][3] };
		return { i: b.length - 1, min: 0, max: b[b.length - 2] ? b[b.length - 2][0] : 100, s: b[b.length - 1][1], l: b[b.length - 1][2], col: b[b.length - 1][3] };
	}
	function blankRow() { return { n: "", m: "", c: "" }; }
	// prior = { cwa, credits } from earlier semesters (optional)
	// -> { used, skipped, out (marks outside 0-100), sumC, sumMC, cwa (this list), all (with prior), allC, simple, rows: [{i, m, c, share, lift}], warn }
	function compute(rows, prior) {
		var o = { used: 0, skipped: 0, outside: 0, sumC: 0, sumMC: 0, sumM: 0, cwa: null, all: null, allC: 0, simple: null, rows: [], warn: "" };
		rows.forEach(function (x, i) {
			var m = num(x.m), c = num(x.c);
			if (m == null && c == null) return;
			if (m == null || c == null) { o.skipped++; return; }
			if (c < 0) { o.warn = "A credit value is negative, so that course is not counted."; o.skipped++; return; }
			if (m < 0 || m > 100) o.outside++;
			o.used++; o.sumC += c; o.sumMC += m * c; o.sumM += m; o.rows.push({ i: i, m: m, c: c });
		});
		var pc = prior ? num(prior.credits) : null, pw = prior ? num(prior.cwa) : null, hasPrior = pc != null && pc > 0 && pw != null;
		var totC = o.sumC + (hasPrior ? pc : 0), totMC = o.sumMC + (hasPrior ? pw * pc : 0);
		if (o.used) {
			o.simple = o.sumM / o.used;
			if (o.sumC > 0) o.cwa = o.sumMC / o.sumC; else o.warn = o.warn || "All the credit values are zero, so there is nothing to average.";
		}
		if (totC > 0) { o.all = totMC / totC; o.allC = totC; }
		o.prior = hasPrior ? { cwa: pw, credits: pc } : null;
		if (o.all != null) o.rows.forEach(function (r) {
			r.share = r.c / totC * 100;
			var restC = totC - r.c; r.lift = restC > 0 ? o.all - (totMC - r.m * r.c) / restC : null;   // the CWA with this course minus the CWA without it
		});
		return o;
	}
	// mark needed in the next `rem` credits to bring a CWA of `cur` over `curC` credits up to `target`
	function need(cur, curC, target, rem) {
		cur = +cur || 0; curC = +curC || 0; target = +target; rem = +rem;
		if (!(rem > 0) || !isFinite(target)) return null;
		return (target * (curC + rem) - cur * curC) / rem;
	}
	// the highest and lowest CWA still reachable after `rem` more credits
	function range(cur, curC, rem) { cur = +cur || 0; curC = +curC || 0; rem = +rem || 0; var t = curC + rem; if (!(t > 0)) return null; return { lo: cur * curC / t, hi: (cur * curC + 100 * rem) / t }; }
	// needed mark for the bottom of every band of the scheme
	function needTable(cur, curC, rem, id) {
		return scheme(id).bands.filter(function (b) { return b[0] > 0; }).map(function (b) {
			var n = need(cur, curC, b[0], rem);
			return { min: b[0], s: b[1], l: b[2], col: b[3], need: n, st: n == null ? "" : n <= 0 ? "secure" : n > 100 ? "impossible" : "ok" };
		});
	}
	// "Math 85 6" / "85, 6" / tab-separated lines -> rows
	function parse(text) {
		var out = [];
		String(text || "").split(/\r?\n/).forEach(function (line) {
			line = line.trim(); if (!line) return;
			var parts = line.split(/\t|;|,(?=\s|\d)|\s{2,}/).map(function (s) { return s.trim(); }).filter(Boolean);
			if (parts.length < 2) parts = line.split(/\s+/);
			var nums = [], name = [];
			parts.forEach(function (p) { if (num(p) != null && nums.length < 2) nums.push(p); else name.push(p); });
			if (nums.length < 2) return;
			out.push({ n: name.join(" ").slice(0, 60), m: nums[0], c: nums[1] });
		});
		return out.slice(0, 300);
	}
	function b64e(str) { var b = typeof Buffer !== "undefined" ? Buffer.from(str, "utf8").toString("base64") : btoa(unescape(encodeURIComponent(str))); return b.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
	function b64d(s) { s = String(s).replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "="; return typeof Buffer !== "undefined" ? Buffer.from(s, "base64").toString("utf8") : decodeURIComponent(escape(atob(s))); }
	var S = function (v, n) { return String(v == null ? "" : v).slice(0, n); };
	// state: { title, scheme, pw (prior CWA), pc (prior credits), rows, target, rem }
	function encode(st) {
		var r = (st.rows || []).map(function (x) { return [x.n || "", x.m || "", x.c || ""]; });
		while (r.length && !r[r.length - 1].join("")) r.pop();
		return "1" + b64e(JSON.stringify([st.title || "", st.scheme || "au", st.pw || "", st.pc || "", r, st.target || "", st.rem || ""]));
	}
	function decode(s) {
		try {
			s = String(s || ""); if (s.charAt(0) !== "1") return null;
			var j = JSON.parse(b64d(s.slice(1))); if (!Array.isArray(j) || !Array.isArray(j[4])) return null;
			var rows = j[4].slice(0, 300).map(function (a) { return { n: S(a[0], 60), m: S(a[1], 10), c: S(a[2], 10) }; });
			while (rows.length < 5) rows.push(blankRow());
			return { title: S(j[0], 60), scheme: SCHEMES[j[1]] ? j[1] : "au", pw: S(j[2], 10), pc: S(j[3], 10), rows: rows, target: S(j[5], 10), rem: S(j[6], 10) };
		} catch (e) { return null; }
	}
	// ?m=85,72&c=6,6 links
	function fromLists(m, c) {
		var a = String(m || "").split(/[,;|\s]+/).filter(Boolean), b = String(c || "").split(/[,;|\s]+/).filter(Boolean), n = Math.max(a.length, b.length), rows = [];
		for (var i = 0; i < Math.min(n, 300); i++) rows.push({ n: "", m: a[i] || "", c: b[i] || "" });
		while (rows.length < 5) rows.push(blankRow());
		return rows;
	}
	var CW = { num: num, fix: fix, SCHEMES: SCHEMES, SCHEME_IDS: SCHEME_IDS, scheme: scheme, band: band, blankRow: blankRow, compute: compute, need: need, range: range, needTable: needTable, parse: parse, encode: encode, decode: decode, fromLists: fromLists };
	if (typeof module !== "undefined" && module.exports) module.exports = CW; else root.CW = CW;
})(typeof window !== "undefined" ? window : globalThis);

/* MES CWA / WAM Calculator -- mes.fm/cwa-calculator (UI; maths + share encoding in lib.js, global CW).
 * localStorage "mes-cwa:v1"; ?s=<encoded list> carries the list to another device; ?m=85,72&c=6,6 simple links. */
(function () {
	"use strict";
	var $ = function (id) { return document.getElementById(id); };
	var root = $("cw");
	if (!root || !window.CW) return;
	var KEY = "mes-cwa:v1";
	var EXAMPLES = [
		["First year", { title: "Year 1", scheme: "au", rows: [["Calculus", "85", "6"], ["Physics", "72", "6"], ["Chemistry", "68", "6"], ["Programming", "91", "6"], ["Engineering design", "64", "12"]] }],
		["With a CWA so far", { title: "Semester 3", scheme: "au", pw: "71.4", pc: "48", rows: [["Statistics", "78", "6"], ["Economics", "70", "6"], ["Thesis", "", "12"]], target: "75" }],
		["UK modules", { title: "Year 2", scheme: "uk", rows: [["Module A", "68", "20"], ["Module B", "72", "20"], ["Module C", "59", "20"], ["Project", "74", "40"]] }]
	];
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	var st = { title: "", scheme: "au", dec: 2, pw: "", pc: "", rows: [], target: "", rem: "" }, memOnly = false;
	function pad() { while (st.rows.length < 5) st.rows.push(CW.blankRow()); }
	function cleanRows(a) { return (a || []).slice(0, 300).map(function (x) { return { n: String(x.n || ""), m: String(x.m || ""), c: String(x.c || "") }; }); }
	function load() {
		try {
			var s = JSON.parse(localStorage.getItem(KEY) || "null");
			if (s && Array.isArray(s.rows)) { ["title", "pw", "pc", "target", "rem"].forEach(function (k) { st[k] = String(s[k] || ""); }); st.scheme = CW.SCHEMES[s.scheme] ? s.scheme : "au"; st.dec = +s.dec >= 0 && +s.dec <= 3 ? +s.dec : 2; st.rows = cleanRows(s.rows); }
		} catch (e) { memOnly = true; }
		pad();
	}
	function save() {
		try { localStorage.setItem(KEY, JSON.stringify(st)); memOnly = false; } catch (e) { memOnly = true; }
		$("cw-store-note").textContent = memOnly ? "Your browser is blocking storage, so this list will be lost when you close the tab. Copy a link to keep it." : "Saved in this browser.";
	}
	function toast(msg) {
		var t = $("cw-toast"); if (!t) { t = document.createElement("div"); t.id = "cw-toast"; t.className = "tu-toast"; document.body.appendChild(t); }
		t.textContent = msg; t.classList.add("tu-toast--show"); clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove("tu-toast--show"); }, 1700);
	}
	function copy(text, msg) {
		function fb() { var ta = document.createElement("textarea"); ta.value = text; ta.style.cssText = "position:fixed;left:-9999px;top:0"; document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); toast(msg); } catch (e) { toast("Copy failed"); } document.body.removeChild(ta); }
		if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext) navigator.clipboard.writeText(text).then(function () { toast(msg); }, fb); else fb();
	}
	function notice(h) { var n = $("cw-notice"); n.innerHTML = h || ""; n.hidden = !h; }
	var F = function (n) { return CW.fix(n, st.dec); }, F1 = function (n) { return CW.fix(n, 1, true); };
	function prior() { return { cwa: st.pw, credits: st.pc }; }

	/* ---------- rows ---------- */
	function rowHtml(x, i, R) {
		var m = CW.num(x.m), b = m != null && CW.num(x.c) != null ? CW.band(m, st.scheme) : null, todo = m == null && CW.num(x.c) > 0;
		return '<div class="cw-row" data-i="' + i + '"><span class="cw-n">' + (i + 1) + '</span>' +
			'<div class="cw-f cw-f-n"><label>Course</label><input class="tu-input" data-k="n" type="text" maxlength="60" autocomplete="off" placeholder="optional" value="' + esc(x.n) + '"></div>' +
			'<div class="cw-f"><label>Mark</label><input class="tu-input" data-k="m" type="text" inputmode="decimal" autocomplete="off" placeholder="0-100" value="' + esc(x.m) + '"></div>' +
			'<div class="cw-f"><label>Credits</label><input class="tu-input" data-k="c" type="text" inputmode="decimal" autocomplete="off" placeholder="e.g. 6" value="' + esc(x.c) + '"></div>' +
			'<span class="cw-badge" ' + (b ? 'style="background:' + b.col + '" title="' + esc(b.l) + '">' + esc(b.s) : todo ? 'data-todo="1" title="Still to come: counted in the planner">to come' : '>') + '</span>' +
			'<button type="button" class="tu-btn tu-btn--ghost cw-del" title="Remove this course" aria-label="Remove course ' + (i + 1) + '">✕</button></div>';
	}
	function renderRows() { $("cw-rows").innerHTML = st.rows.map(rowHtml).join(""); }
	function badges() { [].forEach.call($("cw-rows").children, function (el) { var i = +el.dataset.i, tmp = document.createElement("div"); tmp.innerHTML = rowHtml(st.rows[i], i); el.replaceChild(tmp.firstChild.querySelector(".cw-badge"), el.querySelector(".cw-badge")); }); }
	$("cw-rows").addEventListener("input", function (e) { var r = e.target.closest(".cw-row"); if (!r) return; st.rows[+r.dataset.i][e.target.dataset.k] = e.target.value; save(); badges(); update(); });
	$("cw-rows").addEventListener("click", function (e) {
		var b = e.target.closest(".cw-del"); if (!b) return; var i = +b.closest(".cw-row").dataset.i;
		if (st.rows.length > 1) st.rows.splice(i, 1); else st.rows[0] = CW.blankRow();
		save(); renderRows(); update();
	});
	$("cw-rows").addEventListener("keydown", function (e) {
		if (e.key !== "Enter" || !e.target.dataset.k) return;
		e.preventDefault(); var r = e.target.closest(".cw-row"), next = r.nextElementSibling;
		if (!next) { st.rows.push(CW.blankRow()); save(); renderRows(); next = $("cw-rows").lastElementChild; }
		var inp = next.querySelector('[data-k="' + e.target.dataset.k + '"]'); if (inp) inp.focus();
	});
	$("cw-add").onclick = function () { st.rows.push(CW.blankRow()); save(); renderRows(); update(); var l = $("cw-rows").querySelector(".cw-row:last-child input"); if (l) l.focus(); };
	$("cw-clear").onclick = function () {
		var snap = JSON.stringify(st); st.title = ""; st.pw = ""; st.pc = ""; st.target = ""; st.rem = ""; st.rows = []; pad(); save(); fill(); renderRows(); update();
		notice('Cleared. <button type="button" class="tu-chip" id="cw-undo">Undo</button>');
		$("cw-undo").onclick = function () { st = JSON.parse(snap); save(); fill(); renderRows(); update(); notice(""); };
	};
	$("cw-paste").onclick = function () { $("cw-pastebox").hidden = !$("cw-pastebox").hidden; if (!$("cw-pastebox").hidden) $("cw-pastetext").focus(); };
	$("cw-pastecancel").onclick = function () { $("cw-pastebox").hidden = true; };
	$("cw-pastego").onclick = function () {
		var rows = CW.parse($("cw-pastetext").value); if (!rows.length) { toast("No lines with a mark and credit points found"); return; }
		var keep = st.rows.filter(function (x) { return x.n || x.m || x.c; }); st.rows = keep.concat(rows); pad(); save(); renderRows(); update();
		$("cw-pastebox").hidden = true; $("cw-pastetext").value = ""; toast(rows.length + " course" + (rows.length > 1 ? "s" : "") + " added");
	};

	/* ---------- settings ---------- */
	$("cw-scheme").innerHTML = CW.SCHEME_IDS.map(function (id) { return '<option value="' + id + '">' + esc(CW.SCHEMES[id].name) + "</option>"; }).join("");
	function fill() {
		$("cw-title").value = st.title; $("cw-scheme").value = st.scheme; $("cw-dec").value = String(st.dec);
		$("cw-pw").value = st.pw; $("cw-pc").value = st.pc; $("cw-target").value = st.target; $("cw-rem").value = st.rem;
		if (st.pw || st.pc) $("cw-priorbox").open = true;
	}
	[["cw-title", "title"], ["cw-pw", "pw"], ["cw-pc", "pc"], ["cw-target", "target"], ["cw-rem", "rem"]].forEach(function (p) { $(p[0]).addEventListener("input", function () { st[p[1]] = this.value; save(); update(); }); });
	$("cw-scheme").onchange = function () { st.scheme = this.value; save(); renderRows(); update(); };
	$("cw-dec").onchange = function () { st.dec = +this.value; save(); update(); };
	$("cw-tchips").addEventListener("click", function (e) { var b = e.target.closest("[data-t]"); if (!b) return; st.target = b.dataset.t; $("cw-target").value = st.target; save(); update(); });

	/* ---------- charts ---------- */
	function meter(v) {
		var W = 640, x = function (m) { return 10 + m / 100 * (W - 20); }, b = CW.scheme(st.scheme).bands, s = '<svg viewBox="0 0 ' + W + ' 86" class="cw-svg" role="img" aria-label="' + esc("CWA " + F(v) + " on the grade bands") + '">';
		b.forEach(function (bd, i) { var lo = bd[0], hi = i ? b[i - 1][0] : 100; s += '<rect x="' + x(lo) + '" y="30" width="' + (x(hi) - x(lo)) + '" height="22" fill="' + bd[3] + '" opacity="0.85"/>';
			if (x(hi) - x(lo) > 26) s += '<text x="' + (x(lo) + x(hi)) / 2 + '" y="45" class="cw-bt">' + esc(bd[1]) + "</text>";
			if (lo > 0) s += '<text x="' + x(lo) + '" y="66" class="cw-ax">' + lo + "</text>"; });
		s += '<text x="' + x(0) + '" y="66" class="cw-ax">0</text><text x="' + x(100) + '" y="66" class="cw-ax">100</text>';
		var vx = x(Math.max(0, Math.min(100, v)));
		s += '<path d="M' + vx + ' 28 l-7 -10 h14 z" class="cw-pin"/><line x1="' + vx + '" y1="28" x2="' + vx + '" y2="54" class="cw-pinl"/><text x="' + Math.max(30, Math.min(W - 30, vx)) + '" y="13" class="cw-pt">' + F(v) + "</text>";
		return s + "</svg>";
	}
	function bars(R) {
		var rows = R.rows; if (!rows.length) return "";
		var W = 640, H = 220, L = 34, B = 30, T = 10, cw = W - L - 8, tot = R.sumC || 1, x = L, y = function (m) { return T + (1 - Math.max(0, Math.min(100, m)) / 100) * (H - T - B); };
		var s = '<svg viewBox="0 0 ' + W + " " + H + '" class="cw-svg" role="img" aria-label="Course marks; bar widths show credit points">';
		[0, 25, 50, 75, 100].forEach(function (g) { s += '<line x1="' + L + '" x2="' + (W - 8) + '" y1="' + y(g) + '" y2="' + y(g) + '" class="cw-grid"/><text x="' + (L - 5) + '" y="' + (y(g) + 4) + '" class="cw-ax" text-anchor="end">' + g + "</text>"; });
		rows.forEach(function (r) {
			var w = r.c / tot * cw, b = CW.band(r.m, st.scheme), nm = st.rows[r.i].n || ("Course " + (r.i + 1));
			s += '<rect x="' + (x + 1) + '" y="' + y(r.m) + '" width="' + Math.max(1, w - 2) + '" height="' + (H - B - y(r.m)) + '" fill="' + b.col + '" opacity="0.85"><title>' + esc(nm + ": " + F1(r.m) + " × " + F1(r.c) + " credits (" + b.l + ")") + "</title></rect>";
			if (w > 30) s += '<text x="' + (x + w / 2) + '" y="' + (y(r.m) - 4) + '" class="cw-ax" text-anchor="middle">' + F1(r.m) + '</text><text x="' + (x + w / 2) + '" y="' + (H - B + 14) + '" class="cw-ax" text-anchor="middle">' + esc(nm.length * 6 > w ? nm.slice(0, Math.max(1, Math.floor(w / 6) - 1)) + "…" : nm) + "</text>";
			x += w;
		});
		if (R.cwa != null) s += '<line x1="' + L + '" x2="' + (W - 8) + '" y1="' + y(R.cwa) + '" y2="' + y(R.cwa) + '" class="cw-avg"/><text x="' + (W - 10) + '" y="' + (y(R.cwa) - 4) + '" class="cw-avgt" text-anchor="end">' + (R.prior ? "These courses " : "CWA ") + F(R.cwa) + "</text>";
		return s + "</svg>";
	}
	function needCurve(cur, curC, target, rem) {
		var maxR = Math.max(24, Math.ceil(rem * 2 / 6) * 6), W = 640, H = 200, L = 36, B = 30, T = 12, pts = [], lo = 0, hi = 100;
		for (var r = 1; r <= maxR; r += Math.max(1, maxR / 120)) pts.push([r, CW.need(cur, curC, target, r)]);
		var x = function (r) { return L + (r / maxR) * (W - L - 10); }, y = function (m) { return T + (1 - (Math.max(lo, Math.min(hi, m)) - lo) / (hi - lo)) * (H - T - B); };
		var s = '<svg viewBox="0 0 ' + W + " " + H + '" class="cw-svg cw-need" role="img" aria-label="Mark needed for each number of remaining credit points">';
		[0, 25, 50, 75, 100].forEach(function (g) { s += '<line x1="' + L + '" x2="' + (W - 10) + '" y1="' + y(g) + '" y2="' + y(g) + '" class="cw-grid"/><text x="' + (L - 5) + '" y="' + (y(g) + 4) + '" class="cw-ax" text-anchor="end">' + g + "</text>"; });
		for (var t = 0; t <= maxR; t += maxR > 60 ? 24 : 12) s += '<text x="' + x(t) + '" y="' + (H - B + 16) + '" class="cw-ax" text-anchor="middle">' + t + "</text>";
		s += '<text x="' + (W - 10) + '" y="' + (H - 4) + '" class="cw-ax" text-anchor="end">credit points still to come →</text>';
		s += '<polyline fill="none" class="cw-nl" points="' + pts.map(function (p) { return x(p[0]).toFixed(1) + "," + y(p[1]).toFixed(1); }).join(" ") + '"/>';
		var n = CW.need(cur, curC, target, rem); if (n != null) s += '<circle cx="' + x(rem) + '" cy="' + y(n) + '" r="5" class="cw-pin"/>';
		return s + "</svg>";
	}
	function needSvgClick(e) {
		var svg = e.target.closest("svg.cw-need"); if (!svg) return; var R = compute(), pl = planned(R), cur = R.all, curC = R.allC;
		var rem = CW.num(st.rem) || pl, maxR = Math.max(24, Math.ceil(rem * 2 / 6) * 6), b = svg.getBoundingClientRect(), vx = (e.clientX - b.left) / b.width * 640;
		var r = Math.round(Math.max(1, Math.min(maxR, (vx - 36) / (640 - 46) * maxR))); st.rem = String(r); $("cw-rem").value = st.rem; save(); update();
	}
	$("cw-planout").addEventListener("click", needSvgClick);

	/* ---------- results ---------- */
	function compute() { return CW.compute(st.rows, prior()); }
	function planned() { return st.rows.reduce(function (a, x) { var c = CW.num(x.c); return a + (CW.num(x.m) == null && c > 0 ? c : 0); }, 0); }
	function stat(l, v, sub, c) { return '<div class="tu-stat' + (c ? " " + c : "") + '"><div class="tu-stat__label">' + l + '</div><div class="tu-stat__value">' + v + '</div><div class="tu-stat__sub">' + sub + "</div></div>"; }
	function update() {
		var R = compute(), has = R.all != null, b = has ? CW.band(R.all, st.scheme) : null;
		$("cw-out").hidden = !has; $("cw-empty").hidden = has;
		if (has) {
			var h = stat(R.prior ? "Overall CWA" : "CWA / WAM", F(R.all), esc(b.l), "tu-stat--hero");
			if (R.prior && R.cwa != null) h += stat("These courses only", F(R.cwa), F1(R.sumC) + " credit points");
			h += stat("Credit points", F1(R.allC), R.used + " course" + (R.used === 1 ? "" : "s") + (R.prior ? " + earlier semesters" : ""));
			if (R.simple != null && R.used > 1) h += stat("Plain average", F(R.simple), "every course the same");
			$("cw-hero").innerHTML = h;
			$("cw-meter").innerHTML = meter(R.all);
			var warn = (R.outside ? '<span class="cw-warn">' + R.outside + " mark" + (R.outside > 1 ? "s are" : " is") + " outside 0-100. </span>" : "") + (R.warn ? '<span class="cw-warn">' + esc(R.warn) + " </span>" : "");
			$("cw-schemenote").innerHTML = warn + esc(CW.scheme(st.scheme).note);
			$("cw-chart").innerHTML = bars(R);
			var lifts = R.rows.filter(function (r) { return r.lift != null; }).sort(function (a, c) { return c.lift - a.lift; });
			var nm = function (r) { return esc(st.rows[r.i].n || "Course " + (r.i + 1)); };
			$("cw-best").innerHTML = lifts.length > 1 ? "Biggest boost: <b>" + nm(lifts[0]) + "</b> (" + (lifts[0].lift >= 0 ? "+" : "") + CW.fix(lifts[0].lift, 2) + "). Pulls it down most: <b>" + nm(lifts[lifts.length - 1]) + "</b> (" + CW.fix(lifts[lifts.length - 1].lift, 2) + ")." : "";
			var t = "<thead><tr><th>Course</th><th>Mark</th><th>Credits</th><th>Mark × credits</th><th>Share</th><th>Effect on CWA</th></tr></thead><tbody>";
			if (R.prior) t += "<tr><td><i>Earlier semesters</i></td><td>" + F(R.prior.cwa) + "</td><td>" + F1(R.prior.credits) + "</td><td>" + F1(R.prior.cwa * R.prior.credits) + "</td><td>" + F1(R.prior.credits / R.allC * 100) + "%</td><td></td></tr>";
			R.rows.forEach(function (r) { t += "<tr><td>" + nm(r) + "</td><td>" + F1(r.m) + "</td><td>" + F1(r.c) + "</td><td>" + F1(r.m * r.c) + "</td><td>" + F1(r.share) + "%</td><td>" + (r.lift == null ? "" : (r.lift >= 0 ? "+" : "") + CW.fix(r.lift, 2)) + "</td></tr>"; });
			var sum = R.sumMC + (R.prior ? R.prior.cwa * R.prior.credits : 0);
			t += '<tr class="cw-total"><td>Total</td><td></td><td>' + F1(R.allC) + "</td><td>" + F1(sum) + "</td><td>100%</td><td></td></tr></tbody>";
			$("cw-table").innerHTML = t;
			$("cw-formula").innerHTML = "CWA = " + F1(sum) + " ÷ " + F1(R.allC) + " = <b>" + F(R.all) + "</b>";
		}
		plan(R);
	}
	function plan(R) {
		var pl = planned(), remT = CW.num(st.rem), rem = remT != null ? remT : pl, target = CW.num(st.target), cur = R.all, curC = R.allC;
		$("cw-rem").placeholder = pl ? String(pl) + " (courses still to come)" : "e.g. 24";
		$("cw-tchips").innerHTML = CW.scheme(st.scheme).bands.filter(function (b) { return b[0] > 0; }).map(function (b) { return '<button type="button" class="tu-chip" data-t="' + b[0] + '" aria-pressed="' + (target === b[0]) + '">' + esc(b[1]) + " " + b[0] + "</button>"; }).join("");
		var o = $("cw-planout");
		if (cur == null) { o.innerHTML = '<p class="tu-note">Enter some marks (or your CWA so far) first.</p>'; return; }
		if (!(rem > 0)) { o.innerHTML = '<p class="tu-note">Enter how many credit points you still have to take (or add courses with credits but no mark yet).</p>'; return; }
		var rg = CW.range(cur, curC, rem), h = '<p class="cw-range">With ' + F1(rem) + " more credit points your CWA can end up anywhere from <b>" + F(rg.lo) + "</b> (all zeros) to <b>" + F(rg.hi) + "</b> (all 100s).</p>";
		if (target != null) {
			var n = CW.need(cur, curC, target, rem);
			h += '<div class="cw-needbox' + (n > 100 ? " cw-bad" : n <= 0 ? " cw-good" : "") + '">' + (n > 100 ? "A CWA of " + F1(target) + " is out of reach with " + F1(rem) + " credit points: you would need an average of " + F(n) + "." :
				n <= 0 ? "You already have it: even zeros in the next " + F1(rem) + " credit points keep you at " + F1(target) + " or more." : "To reach a CWA of <b>" + F1(target) + "</b> you need an average mark of <b>" + F(n) + "</b> across the next " + F1(rem) + " credit points.") + "</div>";
			h += '<div class="tu-label" style="margin-top:0.8em;">Mark needed for each number of credit points left <small class="cw-sub">(click the chart to pick)</small></div>' + needCurve(cur, curC, target, rem);
		}
		var tbl = CW.needTable(cur, curC, rem, st.scheme);
		h += '<div class="tu-table-wrap"><table class="tu-table cw-ntable"><thead><tr><th>To finish with</th><th>Average mark needed</th></tr></thead><tbody>' + tbl.map(function (r) {
			return '<tr><td><span class="cw-badge" style="background:' + r.col + '">' + esc(r.s) + "</span> " + esc(r.l) + " (" + r.min + "+)</td><td>" + (r.st === "secure" ? "already safe" : r.st === "impossible" ? "not possible (" + F(r.need) + ")" : "<b>" + F(r.need) + "</b>") + "</td></tr>";
		}).join("") + "</tbody></table></div>";
		o.innerHTML = h;
	}

	/* ---------- sharing ---------- */
	function linkFor() { return location.origin + "/cwa-calculator?s=" + CW.encode(st); }
	// "Share your result" in the Comments box (main_js/mes-comments.js) asks the page for its share link
	window.MESShareLink = function () { return { url: linkFor(), text: "My CWA:" }; };
	$("cw-link").onclick = function () { copy(linkFor(), "Link copied: open it on any device"); };
	$("cw-copy").onclick = function () { var R = compute(); if (R.all == null) { toast("Nothing to copy yet"); return; } copy("CWA " + F(R.all) + " (" + CW.band(R.all, st.scheme).l + ") over " + F1(R.allC) + " credit points" + (st.title ? " - " + st.title : ""), "Result copied"); };
	$("cw-csv").onclick = function () {
		var R = compute(); if (!R.rows.length) { toast("Nothing to copy yet"); return; }
		copy(["Course\tMark\tCredits\tMark x credits"].concat(R.rows.map(function (r) { return (st.rows[r.i].n || "Course " + (r.i + 1)) + "\t" + r.m + "\t" + r.c + "\t" + r.m * r.c; }), ["CWA\t" + F(R.all) + "\t" + R.allC]).join("\n"), "Table copied: paste it into a spreadsheet");
	};
	root.querySelector(".cw-print").onclick = function () { window.print(); };
	$("cw-examples").innerHTML = EXAMPLES.map(function (e, i) { return '<button type="button" class="tu-chip" data-ex="' + i + '">' + esc(e[0]) + "</button>"; }).join("");
	$("cw-examples").addEventListener("click", function (e) {
		var b = e.target.closest("[data-ex]"); if (!b) return; var x = EXAMPLES[+b.dataset.ex][1];
		st = { title: x.title, scheme: x.scheme, dec: st.dec, pw: x.pw || "", pc: x.pc || "", target: x.target || "", rem: "", rows: x.rows.map(function (a) { return { n: a[0], m: a[1], c: a[2] }; }) };
		pad(); save(); fill(); renderRows(); update();
	});

	/* ---------- start ---------- */
	load();
	var q = new URLSearchParams(location.search), fromLink = null;
	if (q.get("s")) fromLink = CW.decode(q.get("s"));
	else if (q.get("m") || q.get("c")) fromLink = { title: "", scheme: CW.SCHEMES[q.get("scheme")] ? q.get("scheme") : st.scheme, pw: "", pc: "", rows: CW.fromLists(q.get("m"), q.get("c")), target: q.get("target") || "", rem: "" };
	if (fromLink) {
		var had = st.rows.some(function (x) { return x.m || x.c; }), snap = JSON.stringify(st);
		fromLink.dec = st.dec; st = fromLink; save();
		if (had) { notice('Opened the courses from the link. <button type="button" class="tu-chip" id="cw-back">Back to the list I had</button>'); setTimeout(function () { var b = $("cw-back"); if (b) b.onclick = function () { st = JSON.parse(snap); save(); fill(); renderRows(); update(); notice(""); }; }, 0); }
		try { history.replaceState(null, "", location.pathname); } catch (e) {}
	} else if (q.get("s")) notice("That link could not be read.");
	fill(); renderRows(); save(); update();
})();
