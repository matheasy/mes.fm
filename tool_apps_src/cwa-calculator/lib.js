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
