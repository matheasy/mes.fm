/* MES BMI Calculator -- pure maths + share encoding (no DOM). Browser global `BM`; node: require('./tool_apps_src/bmicalculator/lib.js'); tests: node tool_apps_src/bmi-tests.js
 * Everything is stored in kilograms and centimetres; pounds / feet / inches are conversions of those. */
(function (root) {
	"use strict";
	var LB = 0.45359237, IN = 2.54;
	function num(v) {
		if (v == null) return null;
		var t = String(v).trim().replace(/\s+/g, "");
		if (t === "") return null;
		if (/^\d+,\d{1,2}$/.test(t)) t = t.replace(",", "."); else t = t.replace(/,/g, "");
		if (!/^(\d+\.?\d*|\.\d+)$/.test(t)) return null;
		var n = parseFloat(t); return isFinite(n) ? n : null;
	}
	// typed numbers on a decimal-comma page (es, de, vi ...): "68,5" = 68.5 and "1.234,5" = 1234.5, while a plain "68.5" still works
	function numLoc(v, comma) {
		if (v == null) return null;
		var t = String(v).trim().replace(/[\u0660-\u0669]/g, function (c) { return c.charCodeAt(0) - 0x660; }).replace(/[\u06f0-\u06f9]/g, function (c) { return c.charCodeAt(0) - 0x6f0; }).replace(/\u066b/g, ".").replace(/\u066c/g, "");   // Arabic-Indic digits, Arabic decimal / thousands marks
		if (!comma) return num(t);
		t = t.replace(/[\s\u00a0\u202f']+/g, "");
		if (t.indexOf(",") >= 0) t = t.replace(/\./g, "").replace(",", ".");
		return num(t);
	}
	function fix(n, d) { if (n == null || !isFinite(n)) return ""; return (Math.round(n * Math.pow(10, d)) / Math.pow(10, d)).toFixed(d); }
	function trim(n, d) { return fix(n, d).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, ""); }

	/* ---------- conversions ---------- */
	function lbToKg(lb) { return lb * LB; } function kgToLb(kg) { return kg / LB; }
	function ftInToCm(ft, inch) { return ((ft || 0) * 12 + (inch || 0)) * IN; }
	function cmToFtIn(cm) { var t = cm / IN, ft = Math.floor(t / 12 + 1e-9), inch = t - ft * 12; if (inch > 11.995) { ft++; inch = 0; } return { ft: ft, inch: inch }; }

	/* ---------- BMI ---------- */
	function bmi(kg, cm) { if (!(kg > 0) || !(cm > 0)) return null; var m = cm / 100; return kg / (m * m); }
	function weightAt(b, cm) { var m = cm / 100; return b * m * m; }   // kg that gives BMI b at that height

	// WHO adult cut-offs, or the WHO Asia-Pacific cut-offs ("asia": 23 and 27.5)
	var SCALES = {
		who: { name: "WHO standard", cuts: [[16, "Severe thinness", "under"], [17, "Moderate thinness", "under"], [18.5, "Mild thinness", "under"], [25, "Normal weight", "normal"], [30, "Overweight", "over"], [35, "Obese (class I)", "obese"], [40, "Obese (class II)", "obese"], [Infinity, "Obese (class III)", "obese"]], lo: 18.5, hi: 25 },
		asia: { name: "Asian (WHO Asia-Pacific)", cuts: [[16, "Severe thinness", "under"], [17, "Moderate thinness", "under"], [18.5, "Mild thinness", "under"], [23, "Normal weight", "normal"], [27.5, "Overweight", "over"], [Infinity, "Obese", "obese"]], lo: 18.5, hi: 23 },
		// Consensus statement for Asian Indians (Misra et al., JAPI 2009), used by Indian doctors: underweight < 18, normal 18-22.9, overweight 23-24.9, obese from 25
		india: { name: "India (2009 consensus guideline)", cuts: [[18, "Underweight", "under"], [23, "Normal weight", "normal"], [25, "Overweight", "over"], [Infinity, "Obese", "obese"]], lo: 18, hi: 23 }
	};
	// the BMI is rounded to 1 decimal first (as the old calculator did): 24.95 -> 25.0 counts as overweight
	function category(b, scale) {
		var S = SCALES[scale] || SCALES.who, r = Math.round(b * 10) / 10;
		for (var i = 0; i < S.cuts.length; i++) if (r < S.cuts[i][0] - 1e-9) return { name: S.cuts[i][1], group: S.cuts[i][2], index: i };
		var L = S.cuts[S.cuts.length - 1]; return { name: L[1], group: L[2], index: S.cuts.length - 1 };
	}
	// healthy weight range for a height: BMI 18.5 up to the highest BMI still shown as normal (24.9 WHO / 22.9 Asian)
	function healthyRange(cm, scale) {
		var S = SCALES[scale] || SCALES.who, top = Math.round((S.hi - 0.1) * 10) / 10;
		return { lo: weightAt(S.lo, cm), hi: weightAt(top, cm), loBmi: S.lo, hiBmi: top };
	}
	// how much to gain / lose (kg, positive numbers) to reach the healthy range; both ends given
	function toNormal(kg, cm, scale) {
		var R = healthyRange(cm, scale);
		if (kg < R.lo) return { dir: "gain", min: R.lo - kg, max: R.hi - kg };
		if (kg > R.hi) return { dir: "lose", min: kg - R.hi, max: kg - R.lo };
		return { dir: "none", min: 0, max: 0 };
	}
	function prime(b, scale) { var S = SCALES[scale] || SCALES.who; return b / (S.hi); }   // BMI Prime = BMI / upper normal limit
	function ponderal(kg, cm) { var m = cm / 100; return kg / (m * m * m); }

	/* ---------- history entries ---------- */
	// entry = { d: "YYYY-MM-DD", kg, cm, n (note) }
	function sortEntries(list) { return list.slice().sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : 0; }); }
	function cleanEntry(e) {
		var kg = num(e && e.kg), cm = num(e && e.cm), d = String((e && e.d) || "");
		if (!(kg > 0 && kg < 700) || !(cm > 30 && cm < 280) || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return null;
		return { d: d, kg: Math.round(kg * 100) / 100, cm: Math.round(cm * 10) / 10, n: String((e && e.n) || "").slice(0, 60) };
	}

	/* ---------- tracker (track.js): trend, goal, CSV in and out (2026-12-29) ---------- */
	var DAY = 864e5;
	function dayNo(d) { return Math.round(Date.parse(d + "T00:00:00Z") / DAY); }
	function isoDay(n) { return new Date(n * DAY).toISOString().slice(0, 10); }
	// straight line through the entries of the last `days` days (default 60): kg per week, or null with too little to go on (3 entries over 10 days)
	function trend(list, days) {
		var L = sortEntries(list || []); if (!L.length) return null;
		var end = dayNo(L[L.length - 1].d); L = L.filter(function (e) { return dayNo(e.d) >= end - (days || 60); });
		if (L.length < 3 || end - dayNo(L[0].d) < 10) return null;
		var n = L.length, sx = 0, sy = 0, sxx = 0, sxy = 0;
		L.forEach(function (e) { var x = dayNo(e.d) - end; sx += x; sy += e.kg; sxx += x * x; sxy += x * e.kg; });
		var b = (n * sxy - sx * sy) / (n * sxx - sx * sx), a = (sy - b * sx) / n;
		return { perWeek: b * 7, now: a, n: n, from: L[0].d };
	}
	// the day the goal weight is reached if the trend goes on; null = not going there, or more than two years away
	function eta(list, goalKg) {
		var t = trend(list), L = sortEntries(list || []); if (!t || !(goalKg > 0)) return null;
		var last = L[L.length - 1], diff = goalKg - last.kg; if (Math.abs(diff) < 0.05) return last.d;
		if (diff * t.perWeek <= 0) return null;
		var days = Math.ceil(diff / t.perWeek * 7); return days > 730 ? null : isoDay(dayNo(last.d) + Math.max(1, days));
	}
	// average of the entries of the 7 days up to and including each entry: evens out day-to-day water weight
	function smooth(list) {
		var L = sortEntries(list || []);
		return L.map(function (e) { var d = dayNo(e.d), s = 0, n = 0; L.forEach(function (o) { var x = d - dayNo(o.d); if (x >= 0 && x < 7) { s += o.kg; n++; } }); return { d: e.d, kg: s / n }; });
	}
	function mergeEntries(a, b) {      // same day + same note = the same measurement; b wins
		var m = {}, out = []; (a || []).concat(b || []).forEach(function (e) { e = cleanEntry(e); if (e) m[e.d + "|" + e.n] = e; });
		Object.keys(m).forEach(function (k) { out.push(m[k]); }); return sortEntries(out);
	}
	function csvCell(t) { t = String(t == null ? "" : t); if (/^[=+\-@]/.test(t)) t = "'" + t; return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; }
	function toCsv(list) {
		return ["Date,Weight (kg),Weight (lb),Height (cm),BMI,Note"].concat(sortEntries(list).map(function (e) { return [e.d, trim(e.kg, 2), trim(kgToLb(e.kg), 1), trim(e.cm, 1), fix(bmi(e.kg, e.cm), 1), csvCell(e.n)].join(","); })).join("\r\n") + "\r\n";
	}
	function csvRows(text) {
		text = String(text || "").replace(/^\ufeff/, "").replace(/\r\n?/g, "\n"); var head = text.split("\n")[0], sep = head.indexOf("\t") >= 0 ? "\t" : (head.split(";").length > head.split(",").length ? ";" : ",");
		var rows = [], row = [], cur = "", q = false;
		for (var i = 0; i <= text.length; i++) {
			var c = i < text.length ? text.charAt(i) : "\n";
			if (q) { if (c === '"') { if (text.charAt(i + 1) === '"') { cur += '"'; i++; } else q = false; } else if (i < text.length) cur += c; }
			else if (c === '"') q = true;
			else if (c === sep) { row.push(cur.trim()); cur = ""; }
			else if (c === "\n") { row.push(cur.trim()); cur = ""; if (row.some(Boolean)) rows.push(row); row = []; }
			else cur += c;
		}
		return { rows: rows, sep: sep };
	}
	var MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
	function ymd(y, m, d) { y = +y; m = +m; d = +d; if (y < 100) y += 2000; var t = new Date(Date.UTC(y, m - 1, d)); return y > 1900 && y < 2200 && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : ""; }
	function anyDate(s, dayFirst) {
		s = String(s || "").trim(); var m;
		if ((m = /^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/.exec(s))) return ymd(m[1], m[2], m[3]);
		if ((m = /^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4}|\d{2})\b/.exec(s))) return dayFirst ? ymd(m[3], m[2], m[1]) : ymd(m[3], m[1], m[2]);
		if ((m = /^(?:[a-z]{3,9},?\s+)?([a-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})/i.exec(s)) && MON[m[1].toLowerCase()]) return ymd(m[3], MON[m[1].toLowerCase()], m[2]);
		if ((m = /^(\d{1,2})\.?[\s-]+([a-z]{3})[a-z]*\.?,?[\s-]+(\d{4})/i.exec(s)) && MON[m[2].toLowerCase()]) return ymd(m[3], MON[m[2].toLowerCase()], m[1]);
		return "";
	}
	// a table from this page, a scale's app or a spreadsheet. o = { unit: "kg" | "lb" (when the file does not say), cm: height for rows without one }
	function parseCsv(text, o) {
		o = o || {}; var R = csvRows(text), rows = R.rows, res = { entries: [], skipped: 0, unit: "", dayFirst: false }; if (!rows.length) return res;
		var h = rows[0].map(function (x) { return x.toLowerCase(); }), find = function (re, no) { for (var i = 0; i < h.length; i++) if (re.test(h[i]) && !(no && no.test(h[i]))) return i; return -1; };
		var iD = find(/date|time|day|datum|fecha/), body = rows.slice(1), notW = /goal|target|change|fat|lean|muscle|bone|water/;
		if (iD < 0) { if (anyDate(rows[0][0])) { iD = 0; body = rows; h = rows[0].map(function () { return ""; }); } else return res; }
		var iW = find(/weight.*kg|^kg$|weight.*kilo/, notW), unit = "kg";
		if (iW < 0) { iW = find(/weight.*(lb|pound)|^lbs?$/, notW); unit = "lb"; }
		if (iW < 0) { iW = find(/weight|peso|gewicht|poids/, notW); unit = ""; }
		if (iW < 0 && h.join("") === "") { iW = 1; unit = ""; }
		if (iW < 0) return res;
		var iH = find(/height/), hIn = iH >= 0 && /\(in|inch/.test(h[iH]), iN = find(/note|comment|remark/), iU = find(/^units?$/);
		body.forEach(function (r) { var m = /^(\d{1,2})[-\/.](\d{1,2})[-\/.]\d{2,4}/.exec(r[iD] || ""); if (m && +m[1] > 12) res.dayFirst = true; });
		if (!res.dayFirst && o.dayFirst && !body.some(function (r) { var m = /^(\d{1,2})[-\/.](\d{1,2})[-\/.]\d{2,4}/.exec(r[iD] || ""); return m && +m[2] > 12; })) res.dayFirst = true;
		body.forEach(function (r) {
			var raw = String(r[iW] || ""), v = numLoc(raw.replace(/\s*(kgs?|lbs?|pounds?)\.?$/i, ""), R.sep === ";"), u = /lb|pound/i.test(raw) ? "lb" : /kg/i.test(raw) ? "kg" : (iU >= 0 && /lb|pound/i.test(r[iU]) ? "lb" : iU >= 0 && /kg/i.test(r[iU]) ? "kg" : unit || o.unit || "kg");
			res.unit = u; var ht = iH >= 0 ? num(String(r[iH] || "").replace(/[^\d.,]/g, "")) : null; if (ht && hIn) ht *= IN; if (ht && ht < 3) ht *= 100;
			var e = cleanEntry({ d: anyDate(r[iD], res.dayFirst), kg: v == null ? null : u === "lb" ? lbToKg(v) : v, cm: ht || o.cm, n: iN >= 0 ? String(r[iN] || "").replace(/^'(?=[=+\-@])/, "") : "" });
			if (e) res.entries.push(e); else res.skipped++;
		});
		res.entries = mergeEntries([], res.entries); return res;
	}

	/* ---------- sharing ---------- */
	function b64e(str) { var b = typeof Buffer !== "undefined" ? Buffer.from(str, "utf8").toString("base64") : btoa(unescape(encodeURIComponent(str))); return b.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
	function b64d(s) { s = String(s).replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "="; return typeof Buffer !== "undefined" ? Buffer.from(s, "base64").toString("utf8") : decodeURIComponent(escape(atob(s))); }
	function encode(st) { return "1" + b64e(JSON.stringify([st.kg || "", st.cm || "", st.scale === "asia" ? 1 : st.scale === "india" ? 2 : 0, sortEntries(st.history || []).map(function (e) { return [e.d, e.kg, e.cm, e.n || ""]; })])); }
	function decode(s) {
		try {
			s = String(s || ""); if (s.charAt(0) !== "1") return null;
			var j = JSON.parse(b64d(s.slice(1))); if (!Array.isArray(j)) return null;
			var h = (Array.isArray(j[3]) ? j[3] : []).slice(0, 400).map(function (a) { return cleanEntry({ d: a[0], kg: a[1], cm: a[2], n: a[3] }); }).filter(Boolean);
			return { kg: String(j[0] || "").slice(0, 8), cm: String(j[1] || "").slice(0, 8), scale: j[2] === 2 ? "india" : j[2] ? "asia" : "who", history: h };
		} catch (e) { return null; }
	}
	// the 2013-2025 /bmicalculator/s/<id> links: { weight (kg), height (cm) }
	function fromOldShare(d) {
		if (typeof d === "string") { try { d = JSON.parse(d); } catch (e) { return null; } }
		if (!d || !(d.weight > 0) || !(d.height > 0)) return null;
		return { kg: String(Math.round(d.weight * 100) / 100), cm: String(Math.round(d.height * 10) / 10) };
	}

	/* ---------- weight-for-height chart (the classic "BMI chart"): returns an SVG string ----------
	 * o = { kg, cm, scale, imperial, w, h, labels: { weight, height, under, normal, over, obese }, fmt(n, d) }
	 * x = height, y = weight; the four coloured regions are bounded by the curves weight = BMI x height^2 at the scale's group edges. */
	function groupEdges(scale) {
		var S = SCALES[scale] || SCALES.who, out = [], g = S.cuts[0][2];
		S.cuts.forEach(function (c, i) { if (i && c[2] !== S.cuts[i - 1][2]) out.push([S.cuts[i - 1][0], S.cuts[i - 1][2]]); });
		out.push([Infinity, S.cuts[S.cuts.length - 1][2]]);
		return out;      // [[upper BMI, group], ...] e.g. WHO: [[18.5,"under"],[25,"normal"],[30,"over"],[Inf,"obese"]]
	}
	function chartRange(kg, cm) {
		var r = { h0: 145, h1: 200, w0: 35, w1: 130 };
		if (cm > 0) { r.h0 = Math.min(r.h0, Math.floor((cm - 8) / 5) * 5); r.h1 = Math.max(r.h1, Math.ceil((cm + 8) / 5) * 5); }
		if (kg > 0) { r.w0 = Math.min(r.w0, Math.floor((kg - 10) / 5) * 5); r.w1 = Math.max(r.w1, Math.ceil((kg + 12) / 5) * 5); }
		r.h0 = Math.max(50, r.h0); r.w0 = Math.max(2, r.w0); r.h1 = Math.min(260, r.h1); r.w1 = Math.min(400, r.w1);
		return r;
	}
	function chartSvg(o) {
		o = o || {}; var L = o.labels || {}, fmt = o.fmt || function (n, d) { return n.toFixed(d || 0); };
		var W = o.w || 640, H = o.h || 400, ml = 56, mr = 14, mt = 12, mb = 46, pw = W - ml - mr, ph = H - mt - mb;
		var kg = +o.kg || 0, cm = +o.cm || 0, R = o.range || chartRange(kg, cm), imp = !!o.imperial;
		var X = function (h) { return ml + (h - R.h0) / (R.h1 - R.h0) * pw; }, Y = function (w) { return mt + ph - (w - R.w0) / (R.w1 - R.w0) * ph; };
		var r1 = function (v) { return Math.round(v * 10) / 10; };
		var s = '<svg class="bm-chart" viewBox="0 0 ' + W + " " + H + '" xmlns="http://www.w3.org/2000/svg" role="img"' + (o.aria ? ' aria-label="' + o.aria + '"' : "") + '><defs><clipPath id="bmc-clip"><rect x="' + ml + '" y="' + mt + '" width="' + pw + '" height="' + ph + '"/></clipPath></defs><g clip-path="url(#bmc-clip)">';
		var edges = groupEdges(o.scale), lo = 0, N = 40;
		edges.forEach(function (e) {
			var hi = e[0], pts = [], i, h;
			for (i = 0; i <= N; i++) { h = R.h0 + (R.h1 - R.h0) * i / N; pts.push(r1(X(h)) + "," + r1(Y(lo ? lo * h * h / 1e4 : R.w0 - 50))); }
			for (i = N; i >= 0; i--) { h = R.h0 + (R.h1 - R.h0) * i / N; pts.push(r1(X(h)) + "," + r1(Y(hi === Infinity ? R.w1 + 50 : hi * h * h / 1e4))); }
			s += '<polygon class="bm-reg bm-reg--' + e[1] + '" points="' + pts.join(" ") + '"/>';
			lo = hi;
		});
		// BMI curves every 5 (thin) for reading off values
		for (var b = 15; b <= 60; b += 5) {
			var hA = R.h0, hB = R.h1, p = [], j;
			for (j = 0; j <= N; j++) { var hh = hA + (hB - hA) * j / N; p.push(r1(X(hh)) + "," + r1(Y(b * hh * hh / 1e4))); }
			s += '<polyline class="bm-iso" points="' + p.join(" ") + '"/>';
			var wEnd = b * R.h1 * R.h1 / 1e4;
			if (wEnd < R.w1 - 2 && wEnd > R.w0 + 2) s += '<text class="bm-isot" x="' + (ml + pw - 4) + '" y="' + r1(Y(wEnd) - 3) + '" text-anchor="end">' + b + "</text>";
			else { var hTop = Math.sqrt(R.w1 * 1e4 / b); if (hTop > R.h0 + 3 && hTop < R.h1) s += '<text class="bm-isot" x="' + r1(X(hTop) + 3) + '" y="' + (mt + 11) + '">' + b + "</text>"; }
		}
		s += "</g>";
		// region names at the left edge, half way between their curves
		var lo2 = 0;
		edges.forEach(function (e) {
			var hx = R.h0 + (R.h1 - R.h0) * 0.12, a = lo2 ? lo2 * hx * hx / 1e4 : R.w0, c = e[0] === Infinity ? R.w1 : e[0] * hx * hx / 1e4;
			a = Math.max(a, R.w0); c = Math.min(c, R.w1);
			if (L[e[1]] && c - a > (R.w1 - R.w0) * 0.07) s += '<text class="bm-regt" x="' + r1(X(hx)) + '" y="' + r1(Y((a + c) / 2) + 4) + '">' + L[e[1]] + "</text>";
			lo2 = e[0];
		});
		// axes
		s += '<rect class="bm-frame" x="' + ml + '" y="' + mt + '" width="' + pw + '" height="' + ph + '" fill="none"/>';
		var t, v;
		if (imp) {
			var i0 = Math.ceil(R.h0 / 2.54 / 4) * 4;
			for (t = i0; t * 2.54 <= R.h1; t += 4) s += '<text class="bm-ct" x="' + r1(X(t * 2.54)) + '" y="' + (mt + ph + 16) + '" text-anchor="middle">' + Math.floor(t / 12) + "\u2032" + (t % 12) + "\u2033</text>";
			var l0 = Math.ceil(R.w0 / 0.45359237 / 20) * 20, stepL = R.w1 - R.w0 > 200 ? 40 : 20;
			for (t = l0; t * 0.45359237 <= R.w1; t += stepL) { v = t * 0.45359237; s += '<line class="bm-gl" x1="' + ml + '" x2="' + (ml + pw) + '" y1="' + r1(Y(v)) + '" y2="' + r1(Y(v)) + '"/><text class="bm-ct" x="' + (ml - 5) + '" y="' + r1(Y(v) + 4) + '" text-anchor="end">' + t + "</text>"; }
		} else {
			for (t = Math.ceil(R.h0 / 10) * 10; t <= R.h1; t += 10) s += '<text class="bm-ct" x="' + r1(X(t)) + '" y="' + (mt + ph + 16) + '" text-anchor="middle">' + t + "</text>";
			var stepK = R.w1 - R.w0 > 150 ? 20 : 10;
			for (t = Math.ceil(R.w0 / stepK) * stepK; t <= R.w1; t += stepK) s += '<line class="bm-gl" x1="' + ml + '" x2="' + (ml + pw) + '" y1="' + r1(Y(t)) + '" y2="' + r1(Y(t)) + '"/><text class="bm-ct" x="' + (ml - 5) + '" y="' + r1(Y(t) + 4) + '" text-anchor="end">' + t + "</text>";
		}
		s += '<text class="bm-ct bm-axt" x="' + (ml + pw / 2) + '" y="' + (H - 6) + '" text-anchor="middle">' + (L.height || "Height") + (imp ? " (ft, in)" : " (cm)") + "</text>";
		s += '<text class="bm-ct bm-axt" transform="translate(13 ' + (mt + ph / 2) + ') rotate(-90)" text-anchor="middle">' + (L.weight || "Weight") + (imp ? " (lb)" : " (kg)") + "</text>";
		// you
		if (kg > 0 && cm > 0) {
			var px = r1(X(cm)), py = r1(Y(kg)), bv = bmi(kg, cm);
			s += '<line class="bm-you-l" x1="' + px + '" x2="' + px + '" y1="' + py + '" y2="' + (mt + ph) + '"/><line class="bm-you-l" x1="' + ml + '" x2="' + px + '" y1="' + py + '" y2="' + py + '"/>';
			s += '<circle class="bm-you" cx="' + px + '" cy="' + py + '" r="7"/>';
			var right = px < ml + pw - 120;
			s += '<text class="bm-yout" x="' + (right ? px + 11 : px - 11) + '" y="' + (py - 9) + '" text-anchor="' + (right ? "start" : "end") + '">' + (L.you ? L.you + " " : "") + fmt(bv, 1) + "</text>";
		}
		return s + "</svg>";
	}
	function chartPoint(o, sx, sy) {      // inverse of chartSvg's mapping (viewBox units) -> { cm, kg } or null outside the plot
		var W = o.w || 640, H = o.h || 400, ml = 56, mr = 14, mt = 12, mb = 46, pw = W - ml - mr, ph = H - mt - mb, R = o.range || chartRange(+o.kg || 0, +o.cm || 0);
		if (sx < ml || sx > ml + pw || sy < mt || sy > mt + ph) return null;
		return { cm: R.h0 + (sx - ml) / pw * (R.h1 - R.h0), kg: R.w0 + (mt + ph - sy) / ph * (R.w1 - R.w0) };
	}

	var BM = { trend: trend, eta: eta, smooth: smooth, mergeEntries: mergeEntries, toCsv: toCsv, parseCsv: parseCsv, anyDate: anyDate, dayNo: dayNo, isoDay: isoDay, chartSvg: chartSvg, chartPoint: chartPoint, chartRange: chartRange, groupEdges: groupEdges, num: num, numLoc: numLoc, fix: fix, trim: trim, lbToKg: lbToKg, kgToLb: kgToLb, ftInToCm: ftInToCm, cmToFtIn: cmToFtIn, bmi: bmi, weightAt: weightAt, SCALES: SCALES, category: category, healthyRange: healthyRange, toNormal: toNormal,
		prime: prime, ponderal: ponderal, sortEntries: sortEntries, cleanEntry: cleanEntry, encode: encode, decode: decode, fromOldShare: fromOldShare };
	if (typeof module !== "undefined" && module.exports) module.exports = BM; else root.BM = BM;
})(typeof window !== "undefined" ? window : globalThis);

/* MES BMI Calculator -- every UI string, one entry per language (English = the source). Browser global `BM_I18N`; node: require('./tool_apps_src/bmicalculator/i18n.js').
 * build_tool_apps.py reads this table (through node) to fill the {{t:key}} placeholders of content.html and the page meta (title, description, og:locale, hreflang),
 * and app.js picks the page's language from <div id="bm" data-lang="..">. Placeholders inside strings: {n} {u} {s} {lo} {hi} {cat} {catl} (= lower-case first letter) {min} {max} {d} {b} {w}.
 * Numbers written inside strings (1.00, 34.9 ...) use the language's own decimal mark. Strings used in HTML attributes must not contain a double quote.
 * Adding a language: copy an entry, translate every key (node tool_apps_src/bmi-tests.js checks that none is missing), add an APPS entry in build_tool_apps.py (BMI_LANGS) and seo/<code>.html. */
(function (root) {
	"use strict";
	var CATS_EN = ["Severe thinness", "Moderate thinness", "Mild thinness", "Normal weight", "Overweight", "Obese (class I)", "Obese (class II)", "Obese (class III)", "Obese", "Underweight"];
	function cats(list) { var o = {}; CATS_EN.forEach(function (k, i) { o[k] = list[i]; }); return o; }
	var I18N = {
		en: {
			code: "en", name: "English", path: "/bmicalculator", locale: "en-US", dec: ".", langLabel: "Language", defScale: "who", defUnits: "b", dir: "ltr",
			meta: { title: "BMI Calculator", tag: "Body mass index, healthy weight range and progress.", h1: "BMI Calculator", docTitle: "BMI Calculator | Math Easy Solutions", ogLocale: "en_US",
				desc: "Free BMI calculator: enter your weight and height in kg/cm or lb/ft/in to get your body mass index, your category, your healthy weight range and how much to gain or lose. WHO or Asian cut-offs, a gauge, and saved measurements with a BMI-over-time chart." },
			mixUnits: "<b>Mix units freely:</b> type weight in kg or lb and height in cm or ft + in, in any combination &mdash; the other fields fill in as you type.",
			weight: "Weight", height: "Height", phKg: "e.g. 65.8", phCm: "e.g. 182.9", phLb: "e.g. 145.1", phFt: "e.g. 6", phIn: "e.g. 0",
			hideOptions: "Hide options", options: "Options",
			showResultsIn: "Show results in", both: "Both", metric: "Metric", us: "US",
			bmiScale: "BMI scale", scaleWho: "WHO standard (overweight from 25)", scaleAsia: "Asian (overweight from 23)", scaleIndia: "India (2009 guideline: overweight from 23, obese from 25)", scaleHint: "",
			stepNote: "Every field stays in step with its twin. Adults 20 and over only; see the notes below.",
			emptyPrompt: "Enter your weight and height to see your BMI &mdash; or try an example: ",
			copyLink: "Copy link to this result", saveMeasurement: "Save this measurement", print: "Print", whereScale: "Where you are on the scale",
			myMeasurements: "My measurements", date: "Date", noteOpt: "Note (optional)", notePh: "e.g. after holiday", save: "Save", cancel: "Cancel",
			chartAria: "Chart of your saved BMI over time", copyCsv: "Copy as a spreadsheet table", copyLinkAll: "Copy link with my history",
			storeBlocked: "Your browser is blocking storage, so your measurements will be lost when you close this tab. Copy a link to keep them.",
			saved: { one: "{n} measurement saved in this browser.", other: "{n} measurements saved in this browser." },
			copyFailed: "Copy failed", copiedBtn: "Copied ✓",
			sumResults: "Results in {u} · {s}", unitsUS: "US units", unitsMetric: "metric", unitsBoth: "both units", scaleShortWho: "WHO scale", scaleShortIndia: "India scale", scaleShortAsia: "Asian scale",
			examples: [["6 ft, 145 lb", "65.77", "182.88"], ["170 cm, 85 kg", "85", "170"], ["5 ft 4 in, 120 lb", "54.43", "162.56"]],
			yourBmi: "Your BMI", healthyWeight: "Healthy weight for your height", bmiRange: "BMI {lo} to {hi}", bmiPrime: "BMI Prime", primeSub: "your BMI &divide; {hi} (1.00 or less is in range)",
			ponderal: "Ponderal Index", ponderalSub: "kg per m&sup3; (an alternative that suits very tall or short people)",
			verdictNormal: "You have a <b>normal body weight</b>. Great job! Your healthy range at this height is {lo} to {hi}.",
			verdictGain: "You are <b>{catl}</b>. Gaining about <b>{min}</b> would bring you to the bottom of the healthy range for your height, which is {lo} to {hi}.",
			verdictLose: "You are <b>{catl}</b>. Losing about <b>{min}</b> would bring you to the top of the healthy range for your height, which is {lo} to {hi}.",
			verdictSmall: "BMI is a screening guide, not a diagnosis. It does not account for muscle, build, age or ethnicity.",
			verdictMuscle: "<b>Muscular or broad-built?</b> BMI can read high. Your waist is a better check: under half your height is a good sign (<a href='/waist-to-hip-ratio-calculator'>waist calculator</a>, <a href='/body-fat-calculator'>body fat calculator</a>).",
			verdictKids: "Under 20? Use the <a href='/bmi-calculator-kids'>BMI calculator for kids and teens</a>: children are judged by BMI-for-age percentiles.",
			enterFirst: "Enter your weight and height first", pickDate: "Pick a date", savedOn: "Saved {d}",
			thDate: "Date", thWeight: "Weight", thBmi: "BMI", thCategory: "Category", thNote: "Note", deleteAria: "Delete the entry of {d}",
			chartMore: "Save another measurement to see your BMI over time.", entryDeleted: "Entry deleted.", undo: "Undo", chartTry: "Try other numbers on the chart", chartTryHint: "Drag or tap anywhere on the chart.", chartUse: "Use these numbers", chartBack: "Back to my numbers",
			csvHeader: "Date\tWeight (kg)\tHeight (cm)\tBMI\tNote", csvCopied: "Copied: paste it into a spreadsheet",
			linkCopied: "Link copied", linkCopiedAll: "Link copied: it holds your whole history",
			loadingOld: "Loading the calculation from your shared link…", oldFailed: "That old shared link could not be loaded (it may have expired). Enter your weight and height above.",
			sharedLoaded: "Shared result loaded", openedShared: "Opened a shared result. It is saved in this browser now.", linkUnreadable: "That link could not be read.",
			refCategory: "Category", refWho: "WHO standard", refIndia: "India: 2009 consensus guideline for Asian Indians", refAsian: "Asian", refAndOver: "{n} and over",
			refClasses: "WHO obesity classes: class I 30 – 34.9, class II 35 – 39.9, class III 40 and over.",
			dotTitle: "{d}: BMI {b}, {w}",
			cats: cats(CATS_EN)
		},
		es: {
			code: "es", name: "Español", path: "/calculadora-imc", locale: "es-ES", dec: ",", langLabel: "Idioma", defScale: "who", defUnits: "m", dir: "ltr",
			meta: { title: "Calculadora IMC", tag: "Índice de masa corporal, peso saludable y tu evolución.", h1: "Calculadora de IMC (índice de masa corporal)", docTitle: "Calculadora IMC: calcula tu índice de masa corporal | MES", ogLocale: "es_ES",
				desc: "Calculadora de IMC gratis: escribe tu peso en kg y tu altura en cm y obtén tu índice de masa corporal, tu categoría según la OMS, tu peso saludable y cuántos kilos te sobran o te faltan." },
			mixUnits: "<b>Mezcla unidades libremente:</b> escribe tu peso en kilos o libras y tu altura en centímetros o en pies y pulgadas; los demás campos se rellenan solos mientras escribes.",
			weight: "Peso", height: "Altura", phKg: "p. ej. 68,5", phCm: "p. ej. 170", phLb: "p. ej. 151", phFt: "p. ej. 5", phIn: "p. ej. 7",
			hideOptions: "Ocultar opciones", options: "Opciones",
			showResultsIn: "Mostrar resultados en", both: "Ambos", metric: "Métrico", us: "EE. UU.",
			bmiScale: "Escala de IMC", scaleWho: "OMS estándar (sobrepeso desde 25)", scaleAsia: "Asiática (sobrepeso desde 23)", scaleIndia: "", scaleHint: "",
			stepNote: "Cada campo se actualiza junto con su equivalente. Solo para adultos de 20 años o más; lee las notas de abajo.",
			emptyPrompt: "Escribe tu peso y tu altura para ver tu IMC, o prueba un ejemplo: ",
			copyLink: "Copiar enlace a este resultado", saveMeasurement: "Guardar esta medición", print: "Imprimir", whereScale: "Dónde estás en la escala",
			myMeasurements: "Mis mediciones", date: "Fecha", noteOpt: "Nota (opcional)", notePh: "p. ej. después de vacaciones", save: "Guardar", cancel: "Cancelar",
			chartAria: "Gráfico de tu IMC guardado a lo largo del tiempo", copyCsv: "Copiar como tabla de hoja de cálculo", copyLinkAll: "Copiar enlace con mi historial",
			storeBlocked: "Tu navegador bloquea el almacenamiento, así que tus mediciones se perderán al cerrar esta pestaña. Copia un enlace para conservarlas.",
			saved: { one: "{n} medición guardada en este navegador.", other: "{n} mediciones guardadas en este navegador." },
			copyFailed: "No se pudo copiar", copiedBtn: "Copiado ✓",
			sumResults: "Resultados en {u} · {s}", unitsUS: "unidades de EE. UU.", unitsMetric: "sistema métrico", unitsBoth: "ambos sistemas", scaleShortWho: "escala de la OMS", scaleShortIndia: "", scaleShortAsia: "escala asiática",
			examples: [["170 cm, 65 kg", "65", "170"], ["160 cm, 72 kg", "72", "160"], ["182 cm, 95 kg", "95", "182"]],
			yourBmi: "Tu IMC", healthyWeight: "Peso saludable para tu altura", bmiRange: "IMC de {lo} a {hi}", bmiPrime: "IMC Prime", primeSub: "tu IMC &divide; {hi} (1,00 o menos está en el rango normal)",
			ponderal: "Índice ponderal", ponderalSub: "kg por m&sup3; (una alternativa para personas muy altas o muy bajas)",
			verdictNormal: "Tienes un <b>peso normal</b>. ¡Muy bien! Tu rango saludable para esta altura va de {lo} a {hi}.",
			verdictGain: "Tu resultado: <b>{catl}</b>. Ganando unos <b>{min}</b> llegarías al límite inferior del rango saludable para tu altura ({lo} a {hi}).",
			verdictLose: "Tu resultado: <b>{catl}</b>. Perdiendo unos <b>{min}</b> llegarías al límite superior del rango saludable para tu altura ({lo} a {hi}).",
			verdictSmall: "El IMC es una herramienta de cribado, no un diagnóstico. No tiene en cuenta la masa muscular, la complexión, la edad ni el origen étnico.",
			verdictMuscle: "<b>¿Musculoso o de complexión ancha?</b> El IMC puede salir alto. Tu cintura es una mejor guía: menos de la mitad de tu altura es buena señal (<a href='/waist-to-hip-ratio-calculator'>calculadora de cintura</a>, <a href='/body-fat-calculator'>grasa corporal</a>, en inglés).",
			verdictKids: "¿Menos de 20 años? Usa la <a href='/bmi-calculator-kids'>calculadora de IMC para niños y adolescentes</a> (en inglés): en niños el IMC se compara por edad con percentiles.",
			enterFirst: "Primero escribe tu peso y tu altura", pickDate: "Elige una fecha", savedOn: "Guardado: {d}",
			thDate: "Fecha", thWeight: "Peso", thBmi: "IMC", thCategory: "Categoría", thNote: "Nota", deleteAria: "Borrar la medición del {d}",
			chartMore: "Guarda otra medición para ver la evolución de tu IMC.", entryDeleted: "Medición borrada.", undo: "Deshacer", chartTry: "Probar otros valores en la gráfica", chartTryHint: "Arrastra o toca la gráfica.", chartUse: "Usar estos valores", chartBack: "Volver a mis datos",
			csvHeader: "Fecha\tPeso (kg)\tAltura (cm)\tIMC\tNota", csvCopied: "Copiado: pégalo en una hoja de cálculo",
			linkCopied: "Enlace copiado", linkCopiedAll: "Enlace copiado: incluye todo tu historial",
			loadingOld: "Cargando el cálculo de tu enlace…", oldFailed: "No se pudo cargar ese enlace antiguo (puede haber caducado). Escribe tu peso y tu altura arriba.",
			sharedLoaded: "Resultado compartido cargado", openedShared: "Has abierto un resultado compartido. Ya está guardado en este navegador.", linkUnreadable: "No se pudo leer ese enlace.",
			refCategory: "Categoría", refWho: "OMS estándar", refIndia: "", refAsian: "Asiática", refAndOver: "{n} o más",
			refClasses: "Clases de obesidad de la OMS: clase I 30 – 34,9, clase II 35 – 39,9, clase III 40 o más.",
			dotTitle: "{d}: IMC {b}, {w}",
			cats: cats(["Delgadez severa", "Delgadez moderada", "Delgadez leve", "Peso normal", "Sobrepeso", "Obesidad (clase I)", "Obesidad (clase II)", "Obesidad (clase III)", "Obesidad", "Bajo peso"])
		},
		"pt-BR": {
			code: "pt-BR", name: "Português (Brasil)", path: "/calculadora-imc-pt", locale: "pt-BR", dec: ",", langLabel: "Idioma", defScale: "who", defUnits: "m", dir: "ltr",
			meta: { title: "Calculadora de IMC", tag: "Índice de massa corporal, peso ideal e sua evolução.", h1: "Calculadora de IMC (índice de massa corporal)", docTitle: "Calculadora de IMC: calcule seu índice de massa corporal | MES", ogLocale: "pt_BR",
				desc: "Calculadora de IMC grátis: informe seu peso em kg e sua altura em cm e veja seu índice de massa corporal, sua classificação pela OMS, sua faixa de peso ideal e quantos quilos ganhar ou perder." },
			mixUnits: "<b>Misture as unidades à vontade:</b> digite o peso em quilos ou libras e a altura em centímetros ou em pés e polegadas; os outros campos são preenchidos enquanto você digita.",
			weight: "Peso", height: "Altura", phKg: "ex.: 68,5", phCm: "ex.: 170", phLb: "ex.: 151", phFt: "ex.: 5", phIn: "ex.: 7",
			hideOptions: "Ocultar opções", options: "Opções",
			showResultsIn: "Mostrar resultados em", both: "Ambos", metric: "Métrico", us: "EUA",
			bmiScale: "Escala do IMC", scaleWho: "Padrão da OMS (sobrepeso a partir de 25)", scaleAsia: "Asiática (sobrepeso a partir de 23)", scaleIndia: "", scaleHint: "",
			stepNote: "Cada campo acompanha o seu equivalente. Somente para adultos a partir de 20 anos; veja as observações abaixo.",
			emptyPrompt: "Informe seu peso e sua altura para ver seu IMC, ou experimente um exemplo: ",
			copyLink: "Copiar link deste resultado", saveMeasurement: "Salvar esta medição", print: "Imprimir", whereScale: "Onde você está na escala",
			myMeasurements: "Minhas medições", date: "Data", noteOpt: "Observação (opcional)", notePh: "ex.: depois das férias", save: "Salvar", cancel: "Cancelar",
			chartAria: "Gráfico do seu IMC salvo ao longo do tempo", copyCsv: "Copiar como tabela de planilha", copyLinkAll: "Copiar link com meu histórico",
			storeBlocked: "Seu navegador está bloqueando o armazenamento, então suas medições serão perdidas ao fechar esta aba. Copie um link para guardá-las.",
			saved: { one: "{n} medição salva neste navegador.", other: "{n} medições salvas neste navegador." },
			copyFailed: "Não foi possível copiar", copiedBtn: "Copiado ✓",
			sumResults: "Resultados em {u} · {s}", unitsUS: "unidades dos EUA", unitsMetric: "sistema métrico", unitsBoth: "os dois sistemas", scaleShortWho: "escala da OMS", scaleShortIndia: "", scaleShortAsia: "escala asiática",
			examples: [["170 cm, 65 kg", "65", "170"], ["160 cm, 72 kg", "72", "160"], ["180 cm, 95 kg", "95", "180"]],
			yourBmi: "Seu IMC", healthyWeight: "Peso saudável para sua altura", bmiRange: "IMC de {lo} a {hi}", bmiPrime: "IMC Prime", primeSub: "seu IMC &divide; {hi} (1,00 ou menos está na faixa normal)",
			ponderal: "Índice ponderal", ponderalSub: "kg por m&sup3; (uma alternativa para pessoas muito altas ou muito baixas)",
			verdictNormal: "Você está com o <b>peso normal</b>. Parabéns! Sua faixa saudável para esta altura vai de {lo} a {hi}.",
			verdictGain: "Sua classificação: <b>{catl}</b>. Ganhando cerca de <b>{min}</b> você chegaria ao limite inferior da faixa saudável para a sua altura ({lo} a {hi}).",
			verdictLose: "Sua classificação: <b>{catl}</b>. Perdendo cerca de <b>{min}</b> você chegaria ao limite superior da faixa saudável para a sua altura ({lo} a {hi}).",
			verdictSmall: "O IMC é uma ferramenta de triagem, não um diagnóstico. Ele não considera massa muscular, estrutura corporal, idade nem etnia.",
			verdictMuscle: "<b>Musculoso ou de ombros largos?</b> O IMC pode dar alto. A cintura é um teste melhor: menos da metade da sua altura é um bom sinal (<a href='/waist-to-hip-ratio-calculator'>calculadora de cintura</a>, <a href='/body-fat-calculator'>gordura corporal</a>, em inglês).",
			verdictKids: "Menos de 20 anos? Use a <a href='/bmi-calculator-kids'>calculadora de IMC para crianças e adolescentes</a> (em inglês): em crianças o IMC é comparado por idade, em percentis.",
			enterFirst: "Informe primeiro seu peso e sua altura", pickDate: "Escolha uma data", savedOn: "Salvo: {d}",
			thDate: "Data", thWeight: "Peso", thBmi: "IMC", thCategory: "Classificação", thNote: "Observação", deleteAria: "Excluir a medição de {d}",
			chartMore: "Salve outra medição para ver a evolução do seu IMC.", entryDeleted: "Medição excluída.", undo: "Desfazer", chartTry: "Testar outros valores no gráfico", chartTryHint: "Arraste ou toque no gráfico.", chartUse: "Usar estes valores", chartBack: "Voltar aos meus dados",
			csvHeader: "Data\tPeso (kg)\tAltura (cm)\tIMC\tObservação", csvCopied: "Copiado: cole em uma planilha",
			linkCopied: "Link copiado", linkCopiedAll: "Link copiado: ele contém todo o seu histórico",
			loadingOld: "Carregando o cálculo do link compartilhado…", oldFailed: "Não foi possível carregar esse link antigo (talvez tenha expirado). Informe seu peso e sua altura acima.",
			sharedLoaded: "Resultado compartilhado carregado", openedShared: "Você abriu um resultado compartilhado. Ele já está salvo neste navegador.", linkUnreadable: "Não foi possível ler esse link.",
			refCategory: "Classificação", refWho: "Padrão da OMS", refIndia: "", refAsian: "Asiática", refAndOver: "{n} ou mais",
			refClasses: "Graus de obesidade da OMS: grau I 30 – 34,9, grau II 35 – 39,9, grau III 40 ou mais.",
			dotTitle: "{d}: IMC {b}, {w}",
			cats: cats(["Magreza grave", "Magreza moderada", "Magreza leve", "Peso normal", "Sobrepeso", "Obesidade grau I", "Obesidade grau II", "Obesidade grau III", "Obesidade", "Abaixo do peso"])
		},
		id: {
			code: "id", name: "Bahasa Indonesia", path: "/kalkulator-bmi", locale: "id-ID", dec: ",", langLabel: "Bahasa", defScale: "who", defUnits: "m", dir: "ltr",
			meta: { title: "Kalkulator BMI", tag: "Indeks massa tubuh (IMT), berat badan ideal dan perkembangannya.", h1: "Kalkulator BMI (Indeks Massa Tubuh / IMT)", docTitle: "Kalkulator BMI: Hitung IMT (Indeks Massa Tubuh) | MES", ogLocale: "id_ID",
				desc: "Kalkulator BMI gratis: masukkan berat badan (kg) dan tinggi badan (cm) untuk menghitung IMT Anda, kategorinya menurut WHO atau standar Asia, berat badan ideal, dan berapa kg yang perlu naik atau turun." },
			mixUnits: "<b>Bebas pilih satuan:</b> tulis berat badan dalam kilogram atau pon dan tinggi badan dalam sentimeter atau kaki dan inci; kolom lainnya terisi otomatis saat Anda mengetik.",
			weight: "Berat badan", height: "Tinggi badan", phKg: "mis. 60,5", phCm: "mis. 165", phLb: "mis. 133", phFt: "mis. 5", phIn: "mis. 5",
			hideOptions: "Sembunyikan opsi", options: "Opsi",
			showResultsIn: "Tampilkan hasil dalam", both: "Keduanya", metric: "Metrik", us: "AS",
			bmiScale: "Skala BMI", scaleWho: "Standar WHO (berlebih mulai 25)", scaleAsia: "Asia (berlebih mulai 23)", scaleIndia: "",
			scaleHint: "Pada orang Asia, risiko kesehatan sudah naik pada IMT yang lebih rendah, jadi banyak dokter di Indonesia memakai skala Asia (WHO Asia-Pasifik). Pilih skala di atas.",
			stepNote: "Setiap kolom selalu sama dengan pasangannya. Hanya untuk orang dewasa usia 20 tahun ke atas; lihat catatan di bawah.",
			emptyPrompt: "Masukkan berat dan tinggi badan Anda untuk melihat BMI, atau coba contoh: ",
			copyLink: "Salin tautan hasil ini", saveMeasurement: "Simpan pengukuran ini", print: "Cetak", whereScale: "Posisi Anda pada skala",
			myMeasurements: "Pengukuran saya", date: "Tanggal", noteOpt: "Catatan (opsional)", notePh: "mis. setelah liburan", save: "Simpan", cancel: "Batal",
			chartAria: "Grafik BMI tersimpan Anda dari waktu ke waktu", copyCsv: "Salin sebagai tabel spreadsheet", copyLinkAll: "Salin tautan beserta riwayat saya",
			storeBlocked: "Browser Anda memblokir penyimpanan, jadi pengukuran Anda akan hilang saat tab ini ditutup. Salin tautan untuk menyimpannya.",
			saved: { other: "{n} pengukuran tersimpan di browser ini." },
			copyFailed: "Gagal menyalin", copiedBtn: "Tersalin ✓",
			sumResults: "Hasil dalam {u} · {s}", unitsUS: "satuan AS", unitsMetric: "satuan metrik", unitsBoth: "kedua satuan", scaleShortWho: "skala WHO", scaleShortIndia: "", scaleShortAsia: "skala Asia",
			examples: [["160 cm, 55 kg", "55", "160"], ["160 cm, 60 kg", "60", "160"], ["170 cm, 80 kg", "80", "170"]],
			yourBmi: "BMI Anda", healthyWeight: "Berat badan sehat untuk tinggi Anda", bmiRange: "BMI {lo} sampai {hi}", bmiPrime: "BMI Prime", primeSub: "BMI Anda &divide; {hi} (1,00 atau kurang berarti normal)",
			ponderal: "Indeks Ponderal", ponderalSub: "kg per m&sup3; (alternatif untuk orang yang sangat tinggi atau sangat pendek)",
			verdictNormal: "Berat badan Anda <b>normal</b>. Bagus! Rentang berat badan sehat untuk tinggi ini adalah {lo} sampai {hi}.",
			verdictGain: "Kategori Anda: <b>{catl}</b>. Menaikkan sekitar <b>{min}</b> akan membawa Anda ke batas bawah rentang sehat untuk tinggi Anda ({lo} sampai {hi}).",
			verdictLose: "Kategori Anda: <b>{catl}</b>. Menurunkan sekitar <b>{min}</b> akan membawa Anda ke batas atas rentang sehat untuk tinggi Anda ({lo} sampai {hi}).",
			verdictSmall: "BMI adalah alat skrining, bukan diagnosis. BMI tidak memperhitungkan otot, bentuk tubuh, usia, atau etnis.",
			verdictMuscle: "<b>Berotot atau bertubuh besar?</b> BMI bisa terbaca tinggi. Lingkar pinggang lebih tepat: kurang dari setengah tinggi badan adalah tanda baik (<a href='/waist-to-hip-ratio-calculator'>kalkulator pinggang</a>, <a href='/body-fat-calculator'>lemak tubuh</a>, bahasa Inggris).",
			verdictKids: "Di bawah 20 tahun? Gunakan <a href='/bmi-calculator-kids'>kalkulator BMI anak dan remaja</a> (bahasa Inggris): BMI anak dinilai dengan persentil menurut usia.",
			enterFirst: "Masukkan berat dan tinggi badan dulu", pickDate: "Pilih tanggal", savedOn: "Tersimpan: {d}",
			thDate: "Tanggal", thWeight: "Berat", thBmi: "BMI", thCategory: "Kategori", thNote: "Catatan", deleteAria: "Hapus pengukuran tanggal {d}",
			chartMore: "Simpan satu pengukuran lagi untuk melihat perkembangan BMI Anda.", entryDeleted: "Pengukuran dihapus.", undo: "Urungkan", chartTry: "Coba angka lain di grafik", chartTryHint: "Geser atau ketuk grafik.", chartUse: "Pakai angka ini", chartBack: "Kembali ke angka saya",
			csvHeader: "Tanggal\tBerat (kg)\tTinggi (cm)\tBMI\tCatatan", csvCopied: "Tersalin: tempel di spreadsheet",
			linkCopied: "Tautan tersalin", linkCopiedAll: "Tautan tersalin: berisi seluruh riwayat Anda",
			loadingOld: "Memuat perhitungan dari tautan Anda…", oldFailed: "Tautan lama itu tidak bisa dimuat (mungkin sudah kedaluwarsa). Masukkan berat dan tinggi badan di atas.",
			sharedLoaded: "Hasil yang dibagikan sudah dimuat", openedShared: "Anda membuka hasil yang dibagikan. Sekarang hasil ini tersimpan di browser ini.", linkUnreadable: "Tautan itu tidak bisa dibaca.",
			refCategory: "Kategori", refWho: "Standar WHO", refIndia: "", refAsian: "Asia", refAndOver: "{n} ke atas",
			refClasses: "Kelas obesitas WHO: kelas I 30 – 34,9, kelas II 35 – 39,9, kelas III 40 ke atas.",
			dotTitle: "{d}: BMI {b}, {w}",
			cats: cats(["Kurus berat", "Kurus sedang", "Kurus ringan", "Berat badan normal", "Berat badan berlebih", "Obesitas kelas I", "Obesitas kelas II", "Obesitas kelas III", "Obesitas", "Berat badan kurang"])
		},
		fr: {
			code: "fr", name: "Français", path: "/calcul-imc", locale: "fr-FR", dec: ",", langLabel: "Langue", defScale: "who", defUnits: "m", dir: "ltr",
			meta: { title: "Calcul IMC", tag: "Indice de masse corporelle, poids de forme et suivi.", h1: "Calcul de l’IMC (indice de masse corporelle)", docTitle: "Calcul IMC : calculer son indice de masse corporelle | MES", ogLocale: "fr_FR",
				desc: "Calculez votre IMC gratuitement : entrez votre poids en kg et votre taille en cm pour connaître votre indice de masse corporelle, votre catégorie selon l’OMS, votre poids santé et combien de kilos prendre ou perdre." },
			mixUnits: "<b>Mélangez les unités comme vous voulez :</b> saisissez le poids en kilos ou en livres et la taille en centimètres ou en pieds et pouces ; les autres champs se remplissent pendant la saisie.",
			weight: "Poids", height: "Taille", phKg: "ex. 68,5", phCm: "ex. 170", phLb: "ex. 151", phFt: "ex. 5", phIn: "ex. 7",
			hideOptions: "Masquer les options", options: "Options",
			showResultsIn: "Afficher les résultats en", both: "Les deux", metric: "Métrique", us: "US",
			bmiScale: "Échelle d’IMC", scaleWho: "Standard OMS (surpoids dès 25)", scaleAsia: "Asiatique (surpoids dès 23)", scaleIndia: "", scaleHint: "",
			stepNote: "Chaque champ reste synchronisé avec son équivalent. Adultes de 20 ans et plus uniquement ; voir les remarques plus bas.",
			emptyPrompt: "Entrez votre poids et votre taille pour voir votre IMC, ou essayez un exemple : ",
			copyLink: "Copier le lien de ce résultat", saveMeasurement: "Enregistrer cette mesure", print: "Imprimer", whereScale: "Votre position sur l’échelle",
			myMeasurements: "Mes mesures", date: "Date", noteOpt: "Note (facultatif)", notePh: "ex. après les vacances", save: "Enregistrer", cancel: "Annuler",
			chartAria: "Graphique de votre IMC enregistré au fil du temps", copyCsv: "Copier comme tableau pour tableur", copyLinkAll: "Copier le lien avec mon historique",
			storeBlocked: "Votre navigateur bloque le stockage : vos mesures seront perdues à la fermeture de cet onglet. Copiez un lien pour les garder.",
			saved: { one: "{n} mesure enregistrée dans ce navigateur.", other: "{n} mesures enregistrées dans ce navigateur." },
			copyFailed: "Échec de la copie", copiedBtn: "Copié ✓",
			sumResults: "Résultats en {u} · {s}", unitsUS: "unités US", unitsMetric: "système métrique", unitsBoth: "deux systèmes", scaleShortWho: "échelle OMS", scaleShortIndia: "", scaleShortAsia: "échelle asiatique",
			examples: [["170 cm, 65 kg", "65", "170"], ["160 cm, 72 kg", "72", "160"], ["180 cm, 92 kg", "92", "180"]],
			yourBmi: "Votre IMC", healthyWeight: "Poids santé pour votre taille", bmiRange: "IMC de {lo} à {hi}", bmiPrime: "IMC Prime", primeSub: "votre IMC &divide; {hi} (1,00 ou moins = dans la norme)",
			ponderal: "Indice pondéral", ponderalSub: "kg par m&sup3; (une alternative adaptée aux personnes très grandes ou très petites)",
			verdictNormal: "Votre <b>poids est normal</b>. Bravo ! Votre fourchette de poids santé pour cette taille va de {lo} à {hi}.",
			verdictGain: "Votre catégorie : <b>{catl}</b>. Prendre environ <b>{min}</b> vous amènerait au bas de la fourchette santé pour votre taille ({lo} à {hi}).",
			verdictLose: "Votre catégorie : <b>{catl}</b>. Perdre environ <b>{min}</b> vous amènerait au haut de la fourchette santé pour votre taille ({lo} à {hi}).",
			verdictSmall: "L’IMC est un outil de dépistage, pas un diagnostic. Il ne tient compte ni de la masse musculaire, ni de la morphologie, ni de l’âge, ni de l’origine.",
			verdictMuscle: "<b>Musclé ou de forte carrure ?</b> L’IMC peut être trop élevé. Votre tour de taille est un meilleur repère : moins de la moitié de votre taille est bon signe (<a href='/waist-to-hip-ratio-calculator'>calculateur de tour de taille</a>, <a href='/body-fat-calculator'>masse grasse</a>, en anglais).",
			verdictKids: "Moins de 20 ans ? Utilisez le <a href='/bmi-calculator-kids'>calculateur d’IMC pour enfants et ados</a> (en anglais) : chez l’enfant, l’IMC se lit en percentiles selon l’âge.",
			enterFirst: "Entrez d’abord votre poids et votre taille", pickDate: "Choisissez une date", savedOn: "Enregistré : {d}",
			thDate: "Date", thWeight: "Poids", thBmi: "IMC", thCategory: "Catégorie", thNote: "Note", deleteAria: "Supprimer la mesure du {d}",
			chartMore: "Enregistrez une autre mesure pour voir l’évolution de votre IMC.", entryDeleted: "Mesure supprimée.", undo: "Annuler", chartTry: "Essayer d’autres valeurs sur le graphique", chartTryHint: "Faites glisser ou touchez le graphique.", chartUse: "Utiliser ces valeurs", chartBack: "Revenir à mes valeurs",
			csvHeader: "Date\tPoids (kg)\tTaille (cm)\tIMC\tNote", csvCopied: "Copié : collez-le dans un tableur",
			linkCopied: "Lien copié", linkCopiedAll: "Lien copié : il contient tout votre historique",
			loadingOld: "Chargement du calcul depuis votre lien…", oldFailed: "Ce lien ancien n’a pas pu être chargé (il a peut-être expiré). Entrez votre poids et votre taille ci-dessus.",
			sharedLoaded: "Résultat partagé chargé", openedShared: "Vous avez ouvert un résultat partagé. Il est maintenant enregistré dans ce navigateur.", linkUnreadable: "Ce lien n’a pas pu être lu.",
			refCategory: "Catégorie", refWho: "Standard OMS", refIndia: "", refAsian: "Asiatique", refAndOver: "{n} et plus",
			refClasses: "Classes d’obésité de l’OMS : classe I 30 – 34,9, classe II 35 – 39,9, classe III 40 et plus.",
			dotTitle: "{d} : IMC {b}, {w}",
			cats: cats(["Maigreur sévère", "Maigreur modérée", "Maigreur légère", "Poids normal", "Surpoids", "Obésité (classe I)", "Obésité (classe II)", "Obésité (classe III)", "Obésité", "Insuffisance pondérale"])
		},
		de: {
			code: "de", name: "Deutsch", path: "/bmi-rechner", locale: "de-DE", dec: ",", langLabel: "Sprache", defScale: "who", defUnits: "m", dir: "ltr",
			meta: { title: "BMI-Rechner", tag: "Body-Mass-Index, Normalgewicht und Verlauf.", h1: "BMI-Rechner: Body-Mass-Index berechnen", docTitle: "BMI-Rechner: Body-Mass-Index berechnen | MES", ogLocale: "de_DE",
				desc: "Kostenloser BMI-Rechner: Gewicht in kg und Größe in cm eingeben und Body-Mass-Index, WHO-Kategorie, Normalgewicht für Ihre Größe und die nötige Zu- oder Abnahme sehen." },
			mixUnits: "<b>Einheiten frei kombinieren:</b> Gewicht in Kilogramm oder Pfund und Größe in Zentimetern oder Fuß und Zoll eingeben; die übrigen Felder füllen sich beim Tippen von selbst.",
			weight: "Gewicht", height: "Größe", phKg: "z. B. 68,5", phCm: "z. B. 170", phLb: "z. B. 151", phFt: "z. B. 5", phIn: "z. B. 7",
			hideOptions: "Optionen ausblenden", options: "Optionen",
			showResultsIn: "Ergebnisse anzeigen in", both: "Beides", metric: "Metrisch", us: "US",
			bmiScale: "BMI-Skala", scaleWho: "WHO-Standard (Übergewicht ab 25)", scaleAsia: "Asiatisch (Übergewicht ab 23)", scaleIndia: "", scaleHint: "",
			stepNote: "Jedes Feld bleibt mit seinem Gegenstück synchron. Nur für Erwachsene ab 20 Jahren; siehe die Hinweise unten.",
			emptyPrompt: "Geben Sie Gewicht und Größe ein, um Ihren BMI zu sehen, oder probieren Sie ein Beispiel: ",
			copyLink: "Link zu diesem Ergebnis kopieren", saveMeasurement: "Diese Messung speichern", print: "Drucken", whereScale: "Ihre Position auf der Skala",
			myMeasurements: "Meine Messungen", date: "Datum", noteOpt: "Notiz (optional)", notePh: "z. B. nach dem Urlaub", save: "Speichern", cancel: "Abbrechen",
			chartAria: "Diagramm Ihres gespeicherten BMI im Zeitverlauf", copyCsv: "Als Tabelle kopieren", copyLinkAll: "Link mit meinem Verlauf kopieren",
			storeBlocked: "Ihr Browser blockiert den Speicher, daher gehen Ihre Messungen beim Schließen dieses Tabs verloren. Kopieren Sie einen Link, um sie zu behalten.",
			saved: { one: "{n} Messung in diesem Browser gespeichert.", other: "{n} Messungen in diesem Browser gespeichert." },
			copyFailed: "Kopieren fehlgeschlagen", copiedBtn: "Kopiert ✓",
			sumResults: "Ergebnisse in {u} · {s}", unitsUS: "US-Einheiten", unitsMetric: "metrischen Einheiten", unitsBoth: "beiden Systemen", scaleShortWho: "WHO-Skala", scaleShortIndia: "", scaleShortAsia: "asiatische Skala",
			examples: [["170 cm, 65 kg", "65", "170"], ["165 cm, 78 kg", "78", "165"], ["185 cm, 98 kg", "98", "185"]],
			yourBmi: "Ihr BMI", healthyWeight: "Normalgewicht für Ihre Größe", bmiRange: "BMI {lo} bis {hi}", bmiPrime: "BMI Prime", primeSub: "Ihr BMI &divide; {hi} (1,00 oder weniger liegt im Normbereich)",
			ponderal: "Ponderal-Index", ponderalSub: "kg pro m&sup3; (eine Alternative für sehr große oder sehr kleine Menschen)",
			verdictNormal: "Sie haben <b>Normalgewicht</b>. Sehr gut! Ihr gesunder Bereich bei dieser Größe liegt bei {lo} bis {hi}.",
			verdictGain: "Ihre Kategorie: <b>{cat}</b>. Mit etwa <b>{min}</b> mehr erreichen Sie die untere Grenze des gesunden Bereichs für Ihre Größe ({lo} bis {hi}).",
			verdictLose: "Ihre Kategorie: <b>{cat}</b>. Mit etwa <b>{min}</b> weniger erreichen Sie die obere Grenze des gesunden Bereichs für Ihre Größe ({lo} bis {hi}).",
			verdictSmall: "Der BMI ist ein grober Richtwert, keine Diagnose. Muskelmasse, Körperbau, Alter und Herkunft berücksichtigt er nicht.",
			verdictMuscle: "<b>Muskulös oder kräftig gebaut?</b> Dann fällt der BMI oft zu hoch aus. Der Taillenumfang sagt mehr: weniger als die halbe Körpergröße ist ein gutes Zeichen (<a href='/waist-to-hip-ratio-calculator'>Taillen-Rechner</a>, <a href='/body-fat-calculator'>Körperfett-Rechner</a>, auf Englisch).",
			verdictKids: "Unter 20? Nutzen Sie den <a href='/bmi-calculator-kids'>BMI-Rechner für Kinder und Jugendliche</a> (auf Englisch): Bei Kindern wird der BMI mit Altersperzentilen bewertet.",
			enterFirst: "Geben Sie zuerst Gewicht und Größe ein", pickDate: "Wählen Sie ein Datum", savedOn: "Gespeichert: {d}",
			thDate: "Datum", thWeight: "Gewicht", thBmi: "BMI", thCategory: "Kategorie", thNote: "Notiz", deleteAria: "Messung vom {d} löschen",
			chartMore: "Speichern Sie eine weitere Messung, um Ihren BMI-Verlauf zu sehen.", entryDeleted: "Messung gelöscht.", undo: "Rückgängig", chartTry: "Andere Werte im Diagramm ausprobieren", chartTryHint: "Ziehen oder tippen Sie ins Diagramm.", chartUse: "Diese Werte übernehmen", chartBack: "Zurück zu meinen Werten",
			csvHeader: "Datum\tGewicht (kg)\tGröße (cm)\tBMI\tNotiz", csvCopied: "Kopiert: in eine Tabelle einfügen",
			linkCopied: "Link kopiert", linkCopiedAll: "Link kopiert: Er enthält Ihren gesamten Verlauf",
			loadingOld: "Die Berechnung aus Ihrem Link wird geladen…", oldFailed: "Dieser alte Link konnte nicht geladen werden (vielleicht ist er abgelaufen). Geben Sie oben Gewicht und Größe ein.",
			sharedLoaded: "Geteiltes Ergebnis geladen", openedShared: "Sie haben ein geteiltes Ergebnis geöffnet. Es ist jetzt in diesem Browser gespeichert.", linkUnreadable: "Dieser Link konnte nicht gelesen werden.",
			refCategory: "Kategorie", refWho: "WHO-Standard", refIndia: "", refAsian: "Asiatisch", refAndOver: "ab {n}",
			refClasses: "Adipositas-Grade der WHO: Grad I 30 – 34,9, Grad II 35 – 39,9, Grad III ab 40.",
			dotTitle: "{d}: BMI {b}, {w}",
			cats: cats(["Starkes Untergewicht", "Mäßiges Untergewicht", "Leichtes Untergewicht", "Normalgewicht", "Übergewicht", "Adipositas Grad I", "Adipositas Grad II", "Adipositas Grad III", "Adipositas", "Untergewicht"])
		},
		it: {
			code: "it", name: "Italiano", path: "/calcolo-bmi", locale: "it-IT", dec: ",", langLabel: "Lingua", defScale: "who", defUnits: "m", dir: "ltr",
			meta: { title: "Calcolo BMI", tag: "Indice di massa corporea, peso forma e andamento.", h1: "Calcolo BMI (IMC, indice di massa corporea)", docTitle: "Calcolo BMI: calcola il tuo indice di massa corporea (IMC) | MES", ogLocale: "it_IT",
				desc: "Calcola il BMI gratis: inserisci peso in kg e altezza in cm per conoscere il tuo indice di massa corporea (IMC), la categoria OMS, il tuo peso forma e quanti chili prendere o perdere." },
			mixUnits: "<b>Combina le unità come vuoi:</b> inserisci il peso in chili o libbre e l’altezza in centimetri o in piedi e pollici; gli altri campi si compilano mentre scrivi.",
			weight: "Peso", height: "Altezza", phKg: "es. 68,5", phCm: "es. 170", phLb: "es. 151", phFt: "es. 5", phIn: "es. 7",
			hideOptions: "Nascondi opzioni", options: "Opzioni",
			showResultsIn: "Mostra i risultati in", both: "Entrambi", metric: "Metrico", us: "USA",
			bmiScale: "Scala del BMI", scaleWho: "Standard OMS (sovrappeso da 25)", scaleAsia: "Asiatica (sovrappeso da 23)", scaleIndia: "", scaleHint: "",
			stepNote: "Ogni campo resta allineato al suo corrispondente. Solo per adulti dai 20 anni in su; vedi le note più in basso.",
			emptyPrompt: "Inserisci peso e altezza per vedere il tuo BMI, oppure prova un esempio: ",
			copyLink: "Copia il link a questo risultato", saveMeasurement: "Salva questa misurazione", print: "Stampa", whereScale: "Dove ti trovi sulla scala",
			myMeasurements: "Le mie misurazioni", date: "Data", noteOpt: "Nota (facoltativa)", notePh: "es. dopo le vacanze", save: "Salva", cancel: "Annulla",
			chartAria: "Grafico del tuo BMI salvato nel tempo", copyCsv: "Copia come tabella per foglio di calcolo", copyLinkAll: "Copia il link con il mio storico",
			storeBlocked: "Il browser sta bloccando la memoria locale, quindi le misurazioni andranno perse alla chiusura di questa scheda. Copia un link per conservarle.",
			saved: { one: "{n} misurazione salvata in questo browser.", other: "{n} misurazioni salvate in questo browser." },
			copyFailed: "Copia non riuscita", copiedBtn: "Copiato ✓",
			sumResults: "Risultati in {u} · {s}", unitsUS: "unità USA", unitsMetric: "sistema metrico", unitsBoth: "entrambi i sistemi", scaleShortWho: "scala OMS", scaleShortIndia: "", scaleShortAsia: "scala asiatica",
			examples: [["170 cm, 65 kg", "65", "170"], ["160 cm, 72 kg", "72", "160"], ["180 cm, 92 kg", "92", "180"]],
			yourBmi: "Il tuo BMI", healthyWeight: "Peso forma per la tua altezza", bmiRange: "BMI da {lo} a {hi}", bmiPrime: "BMI Prime", primeSub: "il tuo BMI &divide; {hi} (1,00 o meno è nella norma)",
			ponderal: "Indice ponderale", ponderalSub: "kg per m&sup3; (un’alternativa adatta a persone molto alte o molto basse)",
			verdictNormal: "Hai un <b>peso normale</b>. Ottimo! Il tuo intervallo di peso sano per questa altezza va da {lo} a {hi}.",
			verdictGain: "La tua categoria: <b>{catl}</b>. Prendendo circa <b>{min}</b> arriveresti al limite inferiore dell’intervallo sano per la tua altezza (da {lo} a {hi}).",
			verdictLose: "La tua categoria: <b>{catl}</b>. Perdendo circa <b>{min}</b> arriveresti al limite superiore dell’intervallo sano per la tua altezza (da {lo} a {hi}).",
			verdictSmall: "Il BMI è uno strumento di screening, non una diagnosi. Non tiene conto di muscoli, corporatura, età né etnia.",
			verdictMuscle: "<b>Muscoloso o di corporatura robusta?</b> Il BMI può risultare alto. Il girovita è un controllo migliore: meno di metà della tua altezza è un buon segno (<a href='/waist-to-hip-ratio-calculator'>calcolatore del girovita</a>, <a href='/body-fat-calculator'>grasso corporeo</a>, in inglese).",
			verdictKids: "Meno di 20 anni? Usa il <a href='/bmi-calculator-kids'>calcolatore BMI per bambini e ragazzi</a> (in inglese): nei bambini il BMI si valuta con i percentili per età.",
			enterFirst: "Inserisci prima peso e altezza", pickDate: "Scegli una data", savedOn: "Salvato: {d}",
			thDate: "Data", thWeight: "Peso", thBmi: "BMI", thCategory: "Categoria", thNote: "Nota", deleteAria: "Elimina la misurazione del {d}",
			chartMore: "Salva un’altra misurazione per vedere l’andamento del tuo BMI.", entryDeleted: "Misurazione eliminata.", undo: "Annulla", chartTry: "Prova altri valori sul grafico", chartTryHint: "Trascina o tocca il grafico.", chartUse: "Usa questi valori", chartBack: "Torna ai miei valori",
			csvHeader: "Data\tPeso (kg)\tAltezza (cm)\tBMI\tNota", csvCopied: "Copiato: incollalo in un foglio di calcolo",
			linkCopied: "Link copiato", linkCopiedAll: "Link copiato: contiene tutto il tuo storico",
			loadingOld: "Caricamento del calcolo dal link condiviso…", oldFailed: "Non è stato possibile caricare quel vecchio link (forse è scaduto). Inserisci peso e altezza qui sopra.",
			sharedLoaded: "Risultato condiviso caricato", openedShared: "Hai aperto un risultato condiviso. Ora è salvato in questo browser.", linkUnreadable: "Non è stato possibile leggere quel link.",
			refCategory: "Categoria", refWho: "Standard OMS", refIndia: "", refAsian: "Asiatica", refAndOver: "{n} e oltre",
			refClasses: "Classi di obesità dell’OMS: classe I 30 – 34,9, classe II 35 – 39,9, classe III 40 e oltre.",
			dotTitle: "{d}: BMI {b}, {w}",
			cats: cats(["Magrezza grave", "Magrezza moderata", "Magrezza lieve", "Normopeso", "Sovrappeso", "Obesità di classe I", "Obesità di classe II", "Obesità di classe III", "Obesità", "Sottopeso"])
		},
		tr: {
			code: "tr", name: "Türkçe", path: "/vucut-kitle-indeksi", locale: "tr-TR", dec: ",", langLabel: "Dil", defScale: "who", defUnits: "m", dir: "ltr",
			meta: { title: "VKİ Hesaplama", tag: "Vücut kitle indeksi, ideal kilo aralığı ve gelişim takibi.", h1: "Vücut Kitle İndeksi (VKİ) Hesaplama", docTitle: "Vücut Kitle İndeksi Hesaplama (VKİ / BMI) | MES", ogLocale: "tr_TR",
				desc: "Ücretsiz vücut kitle indeksi hesaplama: kilonuzu (kg) ve boyunuzu (cm) girin; VKİ değerinizi, Dünya Sağlık Örgütü sınıfınızı, ideal kilo aralığınızı ve kaç kilo almanız ya da vermeniz gerektiğini görün." },
			mixUnits: "<b>Birimleri dilediğiniz gibi karıştırın:</b> kilonuzu kilogram ya da libre, boyunuzu santimetre ya da fit ve inç olarak yazın; siz yazdıkça diğer alanlar kendiliğinden dolar.",
			weight: "Kilo", height: "Boy", phKg: "örn. 68,5", phCm: "örn. 170", phLb: "örn. 151", phFt: "örn. 5", phIn: "örn. 7",
			hideOptions: "Seçenekleri gizle", options: "Seçenekler",
			showResultsIn: "Sonuç birimi", both: "İkisi de", metric: "Metrik", us: "ABD",
			bmiScale: "VKİ ölçeği", scaleWho: "DÜÖ standardı (25’ten itibaren fazla kilolu)", scaleAsia: "Asya (23’ten itibaren fazla kilolu)", scaleIndia: "", scaleHint: "",
			stepNote: "Her alan karşılığıyla eşzamanlı kalır. Yalnızca 20 yaş ve üstü yetişkinler içindir; aşağıdaki notlara bakın.",
			emptyPrompt: "VKİ değerinizi görmek için kilonuzu ve boyunuzu girin ya da bir örnek deneyin: ",
			copyLink: "Bu sonucun bağlantısını kopyala", saveMeasurement: "Bu ölçümü kaydet", print: "Yazdır", whereScale: "Ölçekteki yeriniz",
			myMeasurements: "Ölçümlerim", date: "Tarih", noteOpt: "Not (isteğe bağlı)", notePh: "örn. tatilden sonra", save: "Kaydet", cancel: "İptal",
			chartAria: "Kaydedilmiş VKİ değerlerinizin zaman içindeki grafiği", copyCsv: "Tablo olarak kopyala", copyLinkAll: "Geçmişimle birlikte bağlantıyı kopyala",
			storeBlocked: "Tarayıcınız depolamayı engelliyor, bu yüzden bu sekmeyi kapattığınızda ölçümleriniz kaybolacak. Saklamak için bir bağlantı kopyalayın.",
			saved: { one: "Bu tarayıcıda {n} ölçüm kayıtlı.", other: "Bu tarayıcıda {n} ölçüm kayıtlı." },
			copyFailed: "Kopyalanamadı", copiedBtn: "Kopyalandı ✓",
			sumResults: "Sonuçlar: {u} · {s}", unitsUS: "ABD birimleri", unitsMetric: "metrik birimler", unitsBoth: "iki birim de", scaleShortWho: "DÜÖ ölçeği", scaleShortIndia: "", scaleShortAsia: "Asya ölçeği",
			examples: [["170 cm, 65 kg", "65", "170"], ["160 cm, 72 kg", "72", "160"], ["180 cm, 95 kg", "95", "180"]],
			yourBmi: "VKİ değeriniz", healthyWeight: "Boyunuza göre sağlıklı kilo", bmiRange: "VKİ {lo} ile {hi} arası", bmiPrime: "BMI Prime", primeSub: "VKİ &divide; {hi} (1,00 veya altı normal aralıktadır)",
			ponderal: "Ponderal İndeks", ponderalSub: "m&sup3; başına kg (çok uzun veya çok kısa kişiler için bir alternatif)",
			verdictNormal: "Kilonuz <b>normal</b>. Tebrikler! Bu boy için sağlıklı aralığınız {lo} ile {hi} arasıdır.",
			verdictGain: "Sınıfınız: <b>{cat}</b>. Yaklaşık <b>{min}</b> almanız sizi boyunuza göre sağlıklı aralığın alt sınırına getirir ({lo} – {hi}).",
			verdictLose: "Sınıfınız: <b>{cat}</b>. Yaklaşık <b>{min}</b> vermeniz sizi boyunuza göre sağlıklı aralığın üst sınırına getirir ({lo} – {hi}).",
			verdictSmall: "VKİ bir tarama aracıdır, tanı değildir. Kas kütlesini, vücut yapısını, yaşı ve etnik kökeni hesaba katmaz.",
			verdictMuscle: "<b>Kaslı ya da iri yapılı mısınız?</b> VKİ yüksek çıkabilir. Bel çevresi daha iyi bir ölçüdür: boyunuzun yarısından az olması iyi bir işarettir (<a href='/waist-to-hip-ratio-calculator'>bel hesaplayıcı</a>, <a href='/body-fat-calculator'>vücut yağı hesaplayıcı</a>, İngilizce).",
			verdictKids: "20 yaşından küçük müsünüz? <a href='/bmi-calculator-kids'>Çocuk ve gençler için VKİ hesaplayıcıyı</a> kullanın (İngilizce): çocuklarda VKİ yaşa göre persentillerle değerlendirilir.",
			enterFirst: "Önce kilonuzu ve boyunuzu girin", pickDate: "Bir tarih seçin", savedOn: "Kaydedildi: {d}",
			thDate: "Tarih", thWeight: "Kilo", thBmi: "VKİ", thCategory: "Sınıf", thNote: "Not", deleteAria: "{d} tarihli ölçümü sil",
			chartMore: "VKİ değişiminizi görmek için bir ölçüm daha kaydedin.", entryDeleted: "Ölçüm silindi.", undo: "Geri al", chartTry: "Grafikte başka değerler deneyin", chartTryHint: "Grafiği sürükleyin veya dokunun.", chartUse: "Bu değerleri kullan", chartBack: "Kendi değerlerime dön",
			csvHeader: "Tarih\tKilo (kg)\tBoy (cm)\tVKİ\tNot", csvCopied: "Kopyalandı: bir tabloya yapıştırın",
			linkCopied: "Bağlantı kopyalandı", linkCopiedAll: "Bağlantı kopyalandı: tüm geçmişinizi içerir",
			loadingOld: "Paylaşılan bağlantıdaki hesap yükleniyor…", oldFailed: "Bu eski bağlantı yüklenemedi (süresi dolmuş olabilir). Kilonuzu ve boyunuzu yukarıya girin.",
			sharedLoaded: "Paylaşılan sonuç yüklendi", openedShared: "Paylaşılan bir sonucu açtınız. Artık bu tarayıcıda kayıtlı.", linkUnreadable: "Bu bağlantı okunamadı.",
			refCategory: "Sınıf", refWho: "DÜÖ standardı", refIndia: "", refAsian: "Asya", refAndOver: "{n} ve üzeri",
			refClasses: "DÜÖ obezite sınıfları: 1. derece 30 – 34,9, 2. derece 35 – 39,9, 3. derece 40 ve üzeri.",
			dotTitle: "{d}: VKİ {b}, {w}",
			cats: cats(["İleri derecede zayıf", "Orta derecede zayıf", "Hafif zayıf", "Normal kilolu", "Fazla kilolu", "1. derece obez", "2. derece obez", "3. derece obez (morbid obez)", "Obez", "Zayıf"])
		},
		vi: {
			code: "vi", name: "Tiếng Việt", path: "/tinh-chi-so-bmi", locale: "vi-VN", dec: ",", langLabel: "Ngôn ngữ", defScale: "asia", defUnits: "m", dir: "ltr",
			meta: { title: "Tính chỉ số BMI", tag: "Chỉ số khối cơ thể, cân nặng lý tưởng và theo dõi.", h1: "Tính chỉ số BMI (chỉ số khối cơ thể)", docTitle: "Tính chỉ số BMI online: chuẩn châu Á và WHO | MES", ogLocale: "vi_VN",
				desc: "Tính chỉ số BMI miễn phí: nhập cân nặng (kg) và chiều cao (cm) để biết chỉ số khối cơ thể, phân loại theo chuẩn châu Á hoặc WHO, cân nặng lý tưởng và số kg cần tăng hoặc giảm." },
			mixUnits: "<b>Dùng đơn vị nào cũng được:</b> nhập cân nặng theo kg hoặc pound, chiều cao theo cm hoặc feet và inch; các ô còn lại tự điền khi bạn gõ.",
			weight: "Cân nặng", height: "Chiều cao", phKg: "vd. 55,5", phCm: "vd. 160", phLb: "vd. 122", phFt: "vd. 5", phIn: "vd. 3",
			hideOptions: "Ẩn tùy chọn", options: "Tùy chọn",
			showResultsIn: "Hiển thị kết quả theo", both: "Cả hai", metric: "Hệ mét", us: "Hệ Mỹ",
			bmiScale: "Thang BMI", scaleWho: "Chuẩn WHO (thừa cân từ 25)", scaleAsia: "Chuẩn châu Á (thừa cân từ 23)", scaleIndia: "",
			scaleHint: "Người châu Á có nguy cơ sức khỏe cao hơn ở cùng mức BMI, nên chuẩn châu Á của WHO (thừa cân từ 23, béo phì từ 27,5) được dùng mặc định ở đây. Bạn có thể chuyển sang chuẩn WHO ở trên.",
			stepNote: "Mỗi ô luôn khớp với ô tương ứng. Chỉ dành cho người trưởng thành từ 20 tuổi; xem lưu ý bên dưới.",
			emptyPrompt: "Nhập cân nặng và chiều cao để xem chỉ số BMI, hoặc thử một ví dụ: ",
			copyLink: "Sao chép liên kết kết quả này", saveMeasurement: "Lưu lần đo này", print: "In", whereScale: "Vị trí của bạn trên thang",
			myMeasurements: "Các lần đo của tôi", date: "Ngày", noteOpt: "Ghi chú (không bắt buộc)", notePh: "vd. sau kỳ nghỉ", save: "Lưu", cancel: "Hủy",
			chartAria: "Biểu đồ BMI đã lưu của bạn theo thời gian", copyCsv: "Sao chép dạng bảng tính", copyLinkAll: "Sao chép liên kết kèm lịch sử",
			storeBlocked: "Trình duyệt đang chặn bộ nhớ, nên các lần đo sẽ mất khi bạn đóng thẻ này. Hãy sao chép liên kết để giữ lại.",
			saved: { other: "Đã lưu {n} lần đo trong trình duyệt này." },
			copyFailed: "Không sao chép được", copiedBtn: "Đã sao chép ✓",
			sumResults: "Kết quả theo {u} · {s}", unitsUS: "đơn vị Mỹ", unitsMetric: "hệ mét", unitsBoth: "cả hai hệ", scaleShortWho: "chuẩn WHO", scaleShortIndia: "", scaleShortAsia: "chuẩn châu Á",
			examples: [["160 cm, 50 kg", "50", "160"], ["160 cm, 60 kg", "60", "160"], ["170 cm, 80 kg", "80", "170"]],
			yourBmi: "BMI của bạn", healthyWeight: "Cân nặng khỏe mạnh theo chiều cao", bmiRange: "BMI từ {lo} đến {hi}", bmiPrime: "BMI Prime", primeSub: "BMI của bạn &divide; {hi} (từ 1,00 trở xuống là bình thường)",
			ponderal: "Chỉ số Ponderal", ponderalSub: "kg trên m&sup3; (phù hợp hơn với người rất cao hoặc rất thấp)",
			verdictNormal: "Bạn có <b>cân nặng bình thường</b>. Tuyệt vời! Khoảng cân nặng khỏe mạnh ở chiều cao này là từ {lo} đến {hi}.",
			verdictGain: "Phân loại của bạn: <b>{catl}</b>. Tăng khoảng <b>{min}</b> sẽ đưa bạn đến mức thấp nhất của khoảng cân nặng khỏe mạnh theo chiều cao ({lo} đến {hi}).",
			verdictLose: "Phân loại của bạn: <b>{catl}</b>. Giảm khoảng <b>{min}</b> sẽ đưa bạn đến mức cao nhất của khoảng cân nặng khỏe mạnh theo chiều cao ({lo} đến {hi}).",
			verdictSmall: "BMI là công cụ sàng lọc, không phải chẩn đoán. Chỉ số này không tính đến cơ bắp, vóc dáng, tuổi hay chủng tộc.",
			verdictMuscle: "<b>Nhiều cơ bắp hoặc khung xương to?</b> BMI có thể bị cao. Vòng eo là thước đo tốt hơn: dưới một nửa chiều cao là dấu hiệu tốt (<a href='/waist-to-hip-ratio-calculator'>máy tính vòng eo</a>, <a href='/body-fat-calculator'>mỡ cơ thể</a>, tiếng Anh).",
			verdictKids: "Dưới 20 tuổi? Hãy dùng <a href='/bmi-calculator-kids'>máy tính BMI cho trẻ em và thiếu niên</a> (tiếng Anh): BMI của trẻ được đánh giá theo bách phân vị theo tuổi.",
			enterFirst: "Hãy nhập cân nặng và chiều cao trước", pickDate: "Chọn một ngày", savedOn: "Đã lưu {d}",
			thDate: "Ngày", thWeight: "Cân nặng", thBmi: "BMI", thCategory: "Phân loại", thNote: "Ghi chú", deleteAria: "Xóa lần đo ngày {d}",
			chartMore: "Lưu thêm một lần đo để xem BMI thay đổi theo thời gian.", entryDeleted: "Đã xóa lần đo.", undo: "Hoàn tác", chartTry: "Thử số khác trên biểu đồ", chartTryHint: "Kéo hoặc chạm vào biểu đồ.", chartUse: "Dùng các số này", chartBack: "Quay lại số của tôi",
			csvHeader: "Ngày\tCân nặng (kg)\tChiều cao (cm)\tBMI\tGhi chú", csvCopied: "Đã sao chép: dán vào bảng tính",
			linkCopied: "Đã sao chép liên kết", linkCopiedAll: "Đã sao chép liên kết: chứa toàn bộ lịch sử của bạn",
			loadingOld: "Đang tải phép tính từ liên kết…", oldFailed: "Không tải được liên kết cũ đó (có thể đã hết hạn). Hãy nhập cân nặng và chiều cao ở trên.",
			sharedLoaded: "Đã tải kết quả được chia sẻ", openedShared: "Bạn vừa mở một kết quả được chia sẻ. Kết quả đã được lưu trong trình duyệt này.", linkUnreadable: "Không đọc được liên kết đó.",
			refCategory: "Phân loại", refWho: "Chuẩn WHO", refIndia: "", refAsian: "Chuẩn châu Á", refAndOver: "từ {n} trở lên",
			refClasses: "Các mức béo phì theo WHO: độ I 30 – 34,9, độ II 35 – 39,9, độ III từ 40 trở lên.",
			dotTitle: "{d}: BMI {b}, {w}",
			cats: cats(["Gầy độ III", "Gầy độ II", "Gầy độ I", "Bình thường", "Thừa cân", "Béo phì độ I", "Béo phì độ II", "Béo phì độ III", "Béo phì", "Thiếu cân"])
		},
		pl: {
			code: "pl", name: "Polski", path: "/kalkulator-bmi-pl", locale: "pl-PL", dec: ",", langLabel: "Język", defScale: "who", defUnits: "m", dir: "ltr",
			meta: { title: "Kalkulator BMI", tag: "Wskaźnik masy ciała, prawidłowa waga i postępy.", h1: "Kalkulator BMI: oblicz wskaźnik masy ciała", docTitle: "Kalkulator BMI: oblicz wskaźnik masy ciała | MES", ogLocale: "pl_PL",
				desc: "Darmowy kalkulator BMI: podaj wagę w kg i wzrost w cm, aby poznać swój wskaźnik masy ciała, kategorię według WHO, prawidłową wagę dla swojego wzrostu i ile kilogramów przytyć lub schudnąć." },
			mixUnits: "<b>Dowolnie łącz jednostki:</b> wpisz wagę w kilogramach lub funtach, a wzrost w centymetrach albo w stopach i calach; pozostałe pola wypełniają się same podczas pisania.",
			weight: "Waga", height: "Wzrost", phKg: "np. 68,5", phCm: "np. 170", phLb: "np. 151", phFt: "np. 5", phIn: "np. 7",
			hideOptions: "Ukryj opcje", options: "Opcje",
			showResultsIn: "Pokaż wyniki w", both: "Obu", metric: "Metryczne", us: "USA",
			bmiScale: "Skala BMI", scaleWho: "Standard WHO (nadwaga od 25)", scaleAsia: "Azjatycka (nadwaga od 23)", scaleIndia: "", scaleHint: "",
			stepNote: "Każde pole jest zsynchronizowane ze swoim odpowiednikiem. Tylko dla dorosłych od 20. roku życia; zobacz uwagi poniżej.",
			emptyPrompt: "Wpisz wagę i wzrost, aby zobaczyć swoje BMI, albo wypróbuj przykład: ",
			copyLink: "Skopiuj link do tego wyniku", saveMeasurement: "Zapisz ten pomiar", print: "Drukuj", whereScale: "Twoje miejsce na skali",
			myMeasurements: "Moje pomiary", date: "Data", noteOpt: "Notatka (opcjonalnie)", notePh: "np. po urlopie", save: "Zapisz", cancel: "Anuluj",
			chartAria: "Wykres zapisanych wartości BMI w czasie", copyCsv: "Skopiuj jako tabelę do arkusza", copyLinkAll: "Skopiuj link z moją historią",
			storeBlocked: "Przeglądarka blokuje pamięć, więc pomiary znikną po zamknięciu tej karty. Skopiuj link, aby je zachować.",
			saved: { one: "{n} pomiar zapisany w tej przeglądarce.", few: "{n} pomiary zapisane w tej przeglądarce.", many: "{n} pomiarów zapisanych w tej przeglądarce.", other: "{n} pomiarów zapisanych w tej przeglądarce." },
			copyFailed: "Nie udało się skopiować", copiedBtn: "Skopiowano ✓",
			sumResults: "Wyniki w {u} · {s}", unitsUS: "jednostkach USA", unitsMetric: "jednostkach metrycznych", unitsBoth: "obu systemach", scaleShortWho: "skala WHO", scaleShortIndia: "", scaleShortAsia: "skala azjatycka",
			examples: [["170 cm, 65 kg", "65", "170"], ["165 cm, 78 kg", "78", "165"], ["182 cm, 98 kg", "98", "182"]],
			yourBmi: "Twoje BMI", healthyWeight: "Prawidłowa waga dla Twojego wzrostu", bmiRange: "BMI od {lo} do {hi}", bmiPrime: "BMI Prime", primeSub: "Twoje BMI &divide; {hi} (1,00 lub mniej to norma)",
			ponderal: "Wskaźnik ponderalny", ponderalSub: "kg na m&sup3; (alternatywa dla osób bardzo wysokich lub bardzo niskich)",
			verdictNormal: "Masz <b>prawidłową masę ciała</b>. Świetnie! Zdrowy zakres wagi przy tym wzroście to od {lo} do {hi}.",
			verdictGain: "Twoja kategoria: <b>{catl}</b>. Przybierając około <b>{min}</b>, osiągniesz dolną granicę zdrowego zakresu dla Twojego wzrostu ({lo} do {hi}).",
			verdictLose: "Twoja kategoria: <b>{catl}</b>. Tracąc około <b>{min}</b>, osiągniesz górną granicę zdrowego zakresu dla Twojego wzrostu ({lo} do {hi}).",
			verdictSmall: "BMI to narzędzie przesiewowe, a nie diagnoza. Nie uwzględnia mięśni, budowy ciała, wieku ani pochodzenia etnicznego.",
			verdictMuscle: "<b>Umięśniona lub masywna budowa?</b> BMI może wyjść za wysoko. Lepszą miarą jest obwód talii: mniej niż połowa wzrostu to dobry znak (<a href='/waist-to-hip-ratio-calculator'>kalkulator talii</a>, <a href='/body-fat-calculator'>tkanka tłuszczowa</a>, po angielsku).",
			verdictKids: "Poniżej 20 lat? Użyj <a href='/bmi-calculator-kids'>kalkulatora BMI dla dzieci i nastolatków</a> (po angielsku): u dzieci BMI ocenia się centylami dla wieku.",
			enterFirst: "Najpierw wpisz wagę i wzrost", pickDate: "Wybierz datę", savedOn: "Zapisano: {d}",
			thDate: "Data", thWeight: "Waga", thBmi: "BMI", thCategory: "Kategoria", thNote: "Notatka", deleteAria: "Usuń pomiar z dnia {d}",
			chartMore: "Zapisz kolejny pomiar, aby zobaczyć, jak zmienia się Twoje BMI.", entryDeleted: "Pomiar usunięty.", undo: "Cofnij", chartTry: "Sprawdź inne wartości na wykresie", chartTryHint: "Przeciągnij lub dotknij wykresu.", chartUse: "Użyj tych wartości", chartBack: "Wróć do moich danych",
			csvHeader: "Data\tWaga (kg)\tWzrost (cm)\tBMI\tNotatka", csvCopied: "Skopiowano: wklej do arkusza",
			linkCopied: "Link skopiowany", linkCopiedAll: "Link skopiowany: zawiera całą Twoją historię",
			loadingOld: "Wczytywanie obliczeń z udostępnionego linku…", oldFailed: "Nie udało się wczytać tego starego linku (mógł wygasnąć). Wpisz wagę i wzrost powyżej.",
			sharedLoaded: "Wczytano udostępniony wynik", openedShared: "Otwarto udostępniony wynik. Jest już zapisany w tej przeglądarce.", linkUnreadable: "Nie udało się odczytać tego linku.",
			refCategory: "Kategoria", refWho: "Standard WHO", refIndia: "", refAsian: "Azjatycka", refAndOver: "{n} i więcej",
			refClasses: "Stopnie otyłości według WHO: I stopień 30 – 34,9, II stopień 35 – 39,9, III stopień 40 i więcej.",
			dotTitle: "{d}: BMI {b}, {w}",
			cats: cats(["Wygłodzenie", "Wychudzenie", "Niedowaga", "Waga prawidłowa", "Nadwaga", "Otyłość I stopnia", "Otyłość II stopnia", "Otyłość III stopnia", "Otyłość", "Niedowaga"])
		},
		ar: {
			code: "ar", name: "العربية", path: "/hasibat-kutlat-al-jism", locale: "ar-u-nu-latn", dec: ".", langLabel: "اللغة", defScale: "who", defUnits: "m", dir: "rtl",
			meta: { title: "حاسبة كتلة الجسم", tag: "مؤشر كتلة الجسم والوزن الصحي ومتابعة التقدم.", h1: "حاسبة مؤشر كتلة الجسم (BMI)", docTitle: "حاسبة مؤشر كتلة الجسم BMI: احسب وزنك المثالي | MES", ogLocale: "ar_AR",
				desc: "حاسبة مؤشر كتلة الجسم مجانًا: أدخل وزنك بالكيلوغرام وطولك بالسنتيمتر لتعرف مؤشر كتلة جسمك وتصنيفك حسب منظمة الصحة العالمية ووزنك الصحي وكم كيلوغرامًا تحتاج أن تزيد أو تنقص." },
			mixUnits: "<b>استخدم الوحدات التي تناسبك:</b> أدخل الوزن بالكيلوغرام أو الرطل والطول بالسنتيمتر أو بالقدم والبوصة، وتمتلئ الحقول الأخرى تلقائيًا أثناء الكتابة.",
			weight: "الوزن", height: "الطول", phKg: "مثال: 70.5", phCm: "مثال: 170", phLb: "مثال: 155", phFt: "مثال: 5", phIn: "مثال: 7",
			hideOptions: "إخفاء الخيارات", options: "الخيارات",
			showResultsIn: "عرض النتائج بـ", both: "كلاهما", metric: "متري", us: "أمريكي",
			bmiScale: "مقياس المؤشر", scaleWho: "معيار منظمة الصحة العالمية (زيادة الوزن من 25)", scaleAsia: "المقياس الآسيوي (زيادة الوزن من 23)", scaleIndia: "", scaleHint: "",
			stepNote: "كل حقل يتغيّر مع نظيره. للبالغين من عمر 20 عامًا فأكثر فقط؛ راجع الملاحظات أدناه.",
			emptyPrompt: "أدخل وزنك وطولك لترى مؤشر كتلة جسمك، أو جرّب مثالًا: ",
			copyLink: "نسخ رابط هذه النتيجة", saveMeasurement: "حفظ هذا القياس", print: "طباعة", whereScale: "موقعك على المقياس",
			myMeasurements: "قياساتي", date: "التاريخ", noteOpt: "ملاحظة (اختياري)", notePh: "مثال: بعد العطلة", save: "حفظ", cancel: "إلغاء",
			chartAria: "رسم بياني لمؤشر كتلة جسمك المحفوظ عبر الزمن", copyCsv: "نسخ كجدول بيانات", copyLinkAll: "نسخ الرابط مع سجلّي",
			storeBlocked: "متصفحك يمنع التخزين، لذلك ستضيع قياساتك عند إغلاق علامة التبويب هذه. انسخ رابطًا للاحتفاظ بها.",
			saved: { zero: "لا توجد قياسات محفوظة في هذا المتصفح.", one: "قياس واحد محفوظ في هذا المتصفح.", two: "قياسان محفوظان في هذا المتصفح.", few: "{n} قياسات محفوظة في هذا المتصفح.", many: "{n} قياسًا محفوظًا في هذا المتصفح.", other: "{n} قياس محفوظ في هذا المتصفح." },
			copyFailed: "تعذّر النسخ", copiedBtn: "تم النسخ ✓",
			sumResults: "النتائج بـ{u} · {s}", unitsUS: "الوحدات الأمريكية", unitsMetric: "النظام المتري", unitsBoth: "النظامين", scaleShortWho: "مقياس منظمة الصحة العالمية", scaleShortIndia: "", scaleShortAsia: "المقياس الآسيوي",
			examples: [["170 cm, 65 kg", "65", "170"], ["160 cm, 75 kg", "75", "160"], ["180 cm, 100 kg", "100", "180"]],
			yourBmi: "مؤشر كتلة جسمك", healthyWeight: "الوزن الصحي لطولك", bmiRange: "المؤشر من {lo} إلى {hi}", bmiPrime: "BMI Prime", primeSub: "مؤشرك &divide; {hi}؛ القيمة 1.00 أو أقل ضمن المعدل الطبيعي",
			ponderal: "مؤشر بوندرال", ponderalSub: "kg لكل m&sup3; (بديل يناسب الأشخاص الطوال جدًا أو القصار جدًا)",
			verdictNormal: "وزنك <b>طبيعي</b>. أحسنت! نطاق الوزن الصحي لهذا الطول من {lo} إلى {hi}.",
			verdictGain: "تصنيفك: <b>{cat}</b>. زيادة نحو <b>{min}</b> توصلك إلى الحد الأدنى للنطاق الصحي لطولك ({lo} إلى {hi}).",
			verdictLose: "تصنيفك: <b>{cat}</b>. إنقاص نحو <b>{min}</b> يوصلك إلى الحد الأعلى للنطاق الصحي لطولك ({lo} إلى {hi}).",
			verdictSmall: "مؤشر كتلة الجسم أداة فحص أولي وليس تشخيصًا، ولا يأخذ في الحسبان العضلات أو بنية الجسم أو العمر أو الأصل العرقي.",
			verdictMuscle: "<b>هل جسمك عضلي أو عريض البنية؟</b> قد يظهر مؤشر كتلة الجسم مرتفعًا. محيط الخصر مقياس أفضل: أقل من نصف طولك علامة جيدة (<a href='/waist-to-hip-ratio-calculator'>حاسبة الخصر</a>، <a href='/body-fat-calculator'>حاسبة دهون الجسم</a>، بالإنجليزية).",
			verdictKids: "عمرك أقل من 20 عامًا؟ استخدم <a href='/bmi-calculator-kids'>حاسبة مؤشر كتلة الجسم للأطفال والمراهقين</a> (بالإنجليزية): يُقيَّم مؤشر الأطفال بالمئينات حسب العمر.",
			enterFirst: "أدخل وزنك وطولك أولًا", pickDate: "اختر تاريخًا", savedOn: "تم الحفظ: {d}",
			thDate: "التاريخ", thWeight: "الوزن", thBmi: "المؤشر", thCategory: "التصنيف", thNote: "ملاحظة", deleteAria: "حذف قياس {d}",
			chartMore: "احفظ قياسًا آخر لترى تغيّر مؤشرك مع الوقت.", entryDeleted: "تم حذف القياس.", undo: "تراجع", chartTry: "جرّب قيمًا أخرى على الرسم", chartTryHint: "اسحب أو انقر على الرسم.", chartUse: "استخدم هذه القيم", chartBack: "العودة إلى قيمي",
			csvHeader: "التاريخ\tالوزن (kg)\tالطول (cm)\tالمؤشر\tملاحظة", csvCopied: "تم النسخ: الصقه في جدول بيانات",
			linkCopied: "تم نسخ الرابط", linkCopiedAll: "تم نسخ الرابط: يحتوي على سجلّك كاملًا",
			loadingOld: "جارٍ تحميل الحساب من الرابط…", oldFailed: "تعذّر تحميل ذلك الرابط القديم (ربما انتهت صلاحيته). أدخل وزنك وطولك في الأعلى.",
			sharedLoaded: "تم تحميل النتيجة المشتركة", openedShared: "فتحت نتيجة مشتركة، وهي محفوظة الآن في هذا المتصفح.", linkUnreadable: "تعذّرت قراءة ذلك الرابط.",
			refCategory: "التصنيف", refWho: "معيار منظمة الصحة العالمية", refIndia: "", refAsian: "آسيوي", refAndOver: "{n} فأكثر",
			refClasses: "درجات السمنة حسب منظمة الصحة العالمية: الدرجة الأولى 30 – 34.9، الثانية 35 – 39.9، الثالثة 40 فأكثر.",
			dotTitle: "{d}: المؤشر {b}، {w}",
			cats: cats(["نحافة شديدة", "نحافة متوسطة", "نحافة خفيفة", "وزن طبيعي", "زيادة في الوزن", "سمنة من الدرجة الأولى", "سمنة من الدرجة الثانية", "سمنة من الدرجة الثالثة", "سمنة", "نقص الوزن"])
		},
		hi: {
			code: "hi", name: "हिन्दी", path: "/bmi-calculator-hindi", locale: "hi-IN", dec: ".", langLabel: "भाषा", defScale: "india", defUnits: "m", dir: "ltr",
			meta: { title: "बीएमआई कैलकुलेटर", tag: "बॉडी मास इंडेक्स, सही वज़न और आपकी प्रगति।", h1: "बीएमआई कैलकुलेटर (बॉडी मास इंडेक्स)", docTitle: "BMI कैलकुलेटर हिंदी में: अपना बॉडी मास इंडेक्स जानें | MES", ogLocale: "hi_IN",
				desc: "मुफ़्त बीएमआई कैलकुलेटर: अपना वज़न और लंबाई डालें और जानें अपना बॉडी मास इंडेक्स, एशियाई या WHO मानक के अनुसार श्रेणी, आपकी लंबाई के लिए सही वज़न और कितना वज़न घटाना या बढ़ाना है।" },
			mixUnits: "<b>वज़न किलो या पाउंड में और लंबाई सेंटीमीटर या फ़ुट-इंच में लिखें,</b> जो भी आसान हो: लिखते ही बाकी खाने अपने-आप भर जाते हैं।",
			weight: "वज़न", height: "लंबाई", phKg: "जैसे 65.5", phCm: "जैसे 165", phLb: "जैसे 144", phFt: "जैसे 5", phIn: "जैसे 5",
			hideOptions: "विकल्प छिपाएँ", options: "विकल्प",
			showResultsIn: "नतीजे दिखाएँ", both: "दोनों", metric: "मीट्रिक", us: "अमेरिकी",
			bmiScale: "बीएमआई मानक", scaleWho: "WHO मानक (25 से ज़्यादा वज़न)", scaleAsia: "एशियाई मानक (23 से ज़्यादा वज़न)", scaleIndia: "भारतीय दिशानिर्देश 2009 (23 से ज़्यादा वज़न, 25 से मोटापा)",
			scaleHint: "भारत में डॉक्टर 2009 का भारतीय दिशानिर्देश इस्तेमाल करते हैं: 18 से 22.9 सामान्य, 23 से 24.9 ज़्यादा वज़न और 25 से मोटापा। इसलिए यहाँ यही मानक पहले से चुना गया है; ऊपर WHO या एशियाई मानक भी चुन सकते हैं।",
			stepNote: "हर खाना अपने जोड़ीदार खाने के साथ बदलता है। केवल 20 साल या उससे ज़्यादा उम्र के वयस्कों के लिए; नीचे की बातें ज़रूर पढ़ें।",
			emptyPrompt: "अपना बीएमआई देखने के लिए वज़न और लंबाई डालें, या कोई उदाहरण आज़माएँ: ",
			copyLink: "इस नतीजे का लिंक कॉपी करें", saveMeasurement: "यह माप सेव करें", print: "प्रिंट करें", whereScale: "पैमाने पर आप कहाँ हैं",
			myMeasurements: "मेरे माप", date: "तारीख़", noteOpt: "नोट (वैकल्पिक)", notePh: "जैसे छुट्टियों के बाद", save: "सेव करें", cancel: "रद्द करें",
			chartAria: "समय के साथ आपके सेव किए गए बीएमआई का चार्ट", copyCsv: "स्प्रेडशीट टेबल के रूप में कॉपी करें", copyLinkAll: "मेरे इतिहास के साथ लिंक कॉपी करें",
			storeBlocked: "आपका ब्राउज़र स्टोरेज रोक रहा है, इसलिए यह टैब बंद करते ही आपके माप मिट जाएँगे। उन्हें रखने के लिए लिंक कॉपी कर लें।",
			saved: { one: "इस ब्राउज़र में {n} माप सेव है।", other: "इस ब्राउज़र में {n} माप सेव हैं।" },
			copyFailed: "कॉपी नहीं हो सका", copiedBtn: "कॉपी हो गया ✓",
			sumResults: "नतीजे {u} में · {s}", unitsUS: "अमेरिकी इकाइयों", unitsMetric: "मीट्रिक इकाइयों", unitsBoth: "दोनों इकाइयों", scaleShortWho: "WHO मानक", scaleShortIndia: "भारतीय मानक", scaleShortAsia: "एशियाई मानक",
			examples: [["5 फ़ुट 6 इंच, 70 kg", "70", "167.64"], ["160 cm, 55 kg", "55", "160"], ["5 फ़ुट 2 इंच, 68 kg", "68", "157.48"]],
			yourBmi: "आपका बीएमआई", healthyWeight: "आपकी लंबाई के लिए सही वज़न", bmiRange: "बीएमआई {lo} से {hi}", bmiPrime: "BMI Prime", primeSub: "आपका बीएमआई &divide; {hi} (1.00 या कम सामान्य है)",
			ponderal: "पॉन्डरल इंडेक्स", ponderalSub: "kg प्रति m&sup3; (बहुत लंबे या बहुत छोटे क़द वालों के लिए एक विकल्प)",
			verdictNormal: "आपका वज़न <b>सामान्य</b> है। बहुत बढ़िया! इस लंबाई के लिए सही वज़न {lo} से {hi} तक है।",
			verdictGain: "आपकी श्रेणी: <b>{cat}</b>। लगभग <b>{min}</b> वज़न बढ़ाने से आप अपनी लंबाई की स्वस्थ सीमा के निचले छोर ({lo} से {hi}) तक पहुँच जाएँगे।",
			verdictLose: "आपकी श्रेणी: <b>{cat}</b>। लगभग <b>{min}</b> वज़न घटाने से आप अपनी लंबाई की स्वस्थ सीमा के ऊपरी छोर ({lo} से {hi}) तक पहुँच जाएँगे।",
			verdictSmall: "बीएमआई शुरुआती जाँच का एक पैमाना है, बीमारी का निदान नहीं। यह मांसपेशियों, शरीर की बनावट, उम्र या नस्ल को नहीं देखता।",
			verdictMuscle: "<b>मांसपेशियाँ ज़्यादा या शरीर भारी बनावट का?</b> बीएमआई ज़्यादा दिख सकता है। कमर का नाप बेहतर जाँच है: लंबाई के आधे से कम होना अच्छा संकेत है (<a href='/waist-to-hip-ratio-calculator'>कमर कैलकुलेटर</a>, <a href='/body-fat-calculator'>बॉडी फ़ैट कैलकुलेटर</a>, अंग्रेज़ी में)।",
			verdictKids: "20 साल से कम? <a href='/bmi-calculator-kids'>बच्चों और किशोरों का बीएमआई कैलकुलेटर</a> इस्तेमाल करें (अंग्रेज़ी में): बच्चों का बीएमआई उम्र के हिसाब से पर्सेंटाइल से देखा जाता है।",
			enterFirst: "पहले अपना वज़न और लंबाई डालें", pickDate: "कोई तारीख़ चुनें", savedOn: "सेव हुआ: {d}",
			thDate: "तारीख़", thWeight: "वज़न", thBmi: "बीएमआई", thCategory: "श्रेणी", thNote: "नोट", deleteAria: "{d} का माप हटाएँ",
			chartMore: "समय के साथ अपना बीएमआई देखने के लिए एक और माप सेव करें।", entryDeleted: "माप हटा दिया गया।", undo: "वापस लाएँ", chartTry: "चार्ट पर दूसरे मान आज़माएँ", chartTryHint: "चार्ट पर खींचें या टैप करें।", chartUse: "ये मान इस्तेमाल करें", chartBack: "मेरे मानों पर वापस जाएँ",
			csvHeader: "तारीख़\tवज़न (kg)\tलंबाई (cm)\tबीएमआई\tनोट", csvCopied: "कॉपी हो गया: इसे स्प्रेडशीट में पेस्ट करें",
			linkCopied: "लिंक कॉपी हो गया", linkCopiedAll: "लिंक कॉपी हो गया: इसमें आपका पूरा इतिहास है",
			loadingOld: "शेयर किए गए लिंक से हिसाब लोड हो रहा है…", oldFailed: "वह पुराना लिंक लोड नहीं हो सका (शायद उसकी अवधि ख़त्म हो गई)। ऊपर अपना वज़न और लंबाई डालें।",
			sharedLoaded: "शेयर किया गया नतीजा लोड हो गया", openedShared: "आपने शेयर किया गया एक नतीजा खोला है। अब यह इस ब्राउज़र में सेव है।", linkUnreadable: "वह लिंक पढ़ा नहीं जा सका।",
			refCategory: "श्रेणी", refWho: "WHO मानक", refIndia: "भारतीय दिशानिर्देश (2009)", refAsian: "एशियाई", refAndOver: "{n} या उससे ज़्यादा",
			refClasses: "WHO के अनुसार मोटापे की श्रेणियाँ: श्रेणी I 30 – 34.9, श्रेणी II 35 – 39.9, श्रेणी III 40 या उससे ज़्यादा।",
			dotTitle: "{d}: बीएमआई {b}, {w}",
			cats: cats(["गंभीर दुबलापन", "मध्यम दुबलापन", "हल्का दुबलापन", "सामान्य वज़न", "ज़्यादा वज़न", "मोटापा (श्रेणी I)", "मोटापा (श्रेणी II)", "मोटापा (श्रेणी III)", "मोटापा", "कम वज़न"])
		}
	};
	var out = { langs: Object.keys(I18N), table: I18N, CATS_EN: CATS_EN };
	if (typeof module !== "undefined" && module.exports) module.exports = out; else root.BM_I18N = out;
})(typeof window !== "undefined" ? window : globalThis);

/* MES BMI Tracker (2026-12-29): the weight / BMI diary under the BMI Calculator (English page) and the whole of mes.fm/bmi-tracker.
 * BMTrack.mount(host, api) draws it. api = { st: {kg, cm, units, scale, history, goal, hw}, save(), page: "calc" | "tracker" }.
 * The page keeps st in localStorage "mes-bmicalculator:v1" (shared with every language page). Pure parts (trend, CSV ...) are in lib.js.
 * Nothing leaves the device by itself. Copies elsewhere: CSV file, the site's cloud-files.js (OneDrive / Dropbox / Google Drive / a synced
 * folder) and hive-store.js (encrypted); these two load only when the person opens "Keep a copy", or when a cloud link was made before. */
(function () {
	"use strict";
	var CKEY = "mes-bmi-tracker:cloud", VKEY = "mes-bmi-tracker:view";
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function p2(n) { return (n < 10 ? "0" : "") + n; }
	function today() { var d = new Date(); return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()); }
	function nice(d, short) { var x = new Date(d + "T12:00:00"); return isNaN(x) ? d : x.toLocaleDateString("en", short ? { month: "short", day: "numeric" } : { month: "short", day: "numeric", year: "numeric" }); }
	var GN = { under: "Underweight", normal: "Healthy", over: "Overweight", obese: "Obese" };
	var BANDS = { who: [18.5, 25, 30], asia: [18.5, 23, 27.5], india: [18, 23, 25] };

	function mount(host, api) {
		var st = api.st, V = { m: "b", r: "a", lb: null }, calMonth = null, editing = null, sel = null, busyOn = false, listeners = [];
		try { V = Object.assign(V, JSON.parse(localStorage.getItem(VKEY) || "{}") || {}); } catch (e) { /* ignore */ }
		function saveV() { try { localStorage.setItem(VKEY, JSON.stringify(V)); } catch (e) { /* ignore */ } }
		// the unit used for typing here: the calculator's choice, else pounds in the US / UK / Liberia / Myanmar style locales
		function lb() { return V.lb == null ? (st.units === "i" || (st.units !== "m" && /-(US|LR|MM|GB)$/i.test(navigator.language || ""))) : !!V.lb; }
		function w(kg, d) { return lb() ? BM.trim(BM.kgToLb(kg), 1) + " lb" : BM.trim(kg, d || 1) + " kg"; }
		function wnum(kg) { return BM.trim(lb() ? BM.kgToLb(kg) : kg, 1); }
		function hgt(cm) { var f = BM.cmToFtIn(cm); return lb() ? f.ft + " ft " + BM.trim(f.inch, 1) + " in" : BM.trim(cm, 1) + " cm"; }
		function list() { return BM.sortEntries(st.history); }
		function last() { var L = list(); return L[L.length - 1] || null; }
		function cat(b) { return BM.category(b, st.scale); }
		var q = function (s) { return host.querySelector(s); };

		host.classList.add("bt");
		host.innerHTML =
			'<div class="tu-card bt-add"><form class="bt-form" autocomplete="off">' +
			'<div class="bt-f"><label for="bt-date">Date</label><input id="bt-date" class="tu-input" type="date"></div>' +
			'<div class="bt-f"><label for="bt-w">Weight</label><div class="bt-wrow"><input id="bt-w" class="tu-input" type="text" inputmode="decimal" placeholder=""><span class="tu-seg bt-u" role="group" aria-label="Weight unit"><button type="button" data-lb="0">kg</button><button type="button" data-lb="1">lb</button></span></div></div>' +
			'<div class="bt-f bt-hbox"><label for="bt-cm">Height</label><div class="bt-wrow"><input id="bt-cm" class="tu-input" type="text" inputmode="decimal" aria-label="Height in cm" placeholder="cm"><input id="bt-ft" class="tu-input" type="text" inputmode="numeric" aria-label="Height, feet" placeholder="ft"><input id="bt-in" class="tu-input" type="text" inputmode="decimal" aria-label="Height, inches" placeholder="in"></div></div>' +
			'<div class="bt-f bt-nbox"><label for="bt-note">Note (optional)</label><input id="bt-note" class="tu-input" type="text" maxlength="60" placeholder="e.g. after holiday"></div>' +
			'<div class="bt-f bt-go"><button type="submit" class="tu-btn tu-btn--primary" id="bt-save">Add</button><button type="button" class="tu-btn tu-btn--ghost" id="bt-cancel" hidden>Cancel</button></div></form>' +
			'<p class="tu-note bt-live" id="bt-live" aria-live="polite"></p></div>' +
			'<div class="bt-body" id="bt-body"></div>' +
			'<div class="tu-card bt-keep"><div class="tu-label">Your diary, your copy</div><p class="tu-note bt-priv">🔒 Your weight stays in this browser. mes.fm never sees it. It goes somewhere else only if you save it there yourself. Clearing your browser data deletes it, so keep a copy.</p>' +
			'<div class="bm-btns"><button type="button" class="tu-btn tu-btn--ghost" data-k="csv">⬇ Save as CSV (Excel)</button><button type="button" class="tu-btn tu-btn--ghost" data-k="copy">Copy table</button><button type="button" class="tu-btn tu-btn--ghost" data-k="open">Open a CSV…</button>' + (api.link ? '<button type="button" class="tu-btn tu-btn--ghost" data-k="link" title="Anyone with the link can read your entries">Copy link with all entries</button>' : '') + '<button type="button" class="tu-btn tu-btn--ghost" data-k="more" aria-expanded="false" hidden>☁ OneDrive, Dropbox, Drive, Hive…</button></div>' +
			'<input type="file" id="bt-file" accept=".csv,.tsv,.txt,text/csv" hidden>' +
			'<div class="bt-more" id="bt-more" hidden></div></div>';

		var say = null;
		function toast(m, undo) {
			if (!say) { say = document.createElement("div"); say.className = "tu-toast bt-toast"; say.setAttribute("role", "status"); }
			var into = document.fullscreenElement || document.querySelector(".mes-pfill") || document.body; if (say.parentNode !== into) into.appendChild(say);
			say.textContent = m; if (undo) { var b = document.createElement("button"); b.type = "button"; b.textContent = "Undo"; b.onclick = function () { say.classList.remove("tu-toast--show"); undo(); }; say.appendChild(b); }
			say.classList.add("tu-toast--show"); clearTimeout(toast.t); toast.t = setTimeout(function () { say.classList.remove("tu-toast--show"); }, undo ? 7000 : 2600);
		}
		function changed() { q(".bt-priv").classList.toggle("bt-warn", api.save() === false); if (q(".bt-priv").classList.contains("bt-warn")) toast("This browser does not allow saving. Save a CSV before you leave."); render(); listeners.forEach(function (f) { f(); }); }
		function setHistory(h, msg) { var snap = st.history.slice(); st.history = BM.sortEntries(h); changed(); if (msg) toast(msg, function () { st.history = snap; changed(); }); }

		/* ---------- add / change an entry ---------- */
		function readForm() {
			var v = BM.num(q("#bt-w").value), kg = v > 0 ? (lb() ? BM.lbToKg(v) : v) : null, cm = lb() ? BM.ftInToCm(BM.num(q("#bt-ft").value), BM.num(q("#bt-in").value)) : BM.num(q("#bt-cm").value);
			return { kg: kg, cm: cm > 0 ? cm : null, d: q("#bt-date").value, n: q("#bt-note").value };
		}
		function units() {
			var L = lb(); [].forEach.call(host.querySelectorAll(".bt-u button"), function (b) { b.setAttribute("aria-pressed", String((b.dataset.lb === "1") === L)); });
			q("#bt-cm").hidden = L; q("#bt-ft").hidden = q("#bt-in").hidden = !L; q("#bt-w").placeholder = L ? "e.g. 165" : "e.g. 75";
		}
		function putHeight(cm) { cm = BM.num(cm); q("#bt-cm").value = cm > 0 ? BM.trim(cm, 1) : ""; var f = cm > 0 ? BM.cmToFtIn(cm) : null; q("#bt-ft").value = f ? f.ft : ""; q("#bt-in").value = f ? BM.trim(f.inch, 1) : ""; }
		function resetForm(keepDate) {
			editing = null; q("#bt-save").textContent = "Add"; q("#bt-cancel").hidden = true; if (!keepDate) q("#bt-date").value = today(); q("#bt-date").max = today(); q("#bt-w").value = ""; q("#bt-note").value = "";
			var e = last(); putHeight((e && e.cm) || st.cm); live();
		}
		function live() {
			var f = readForm(), b = BM.bmi(f.kg, f.cm), e = last(), t = "";
			if (b != null) { var g = cat(b); t = 'BMI <b>' + BM.fix(b, 1) + '</b> · <span class="bt-tag bt-tag--' + g.group + '">' + esc(g.name) + "</span>"; if (e && !editing && f.kg) { var df = f.kg - e.kg; if (Math.abs(df) >= 0.05) t += " · " + w(Math.abs(df)) + (df > 0 ? " more" : " less") + " than on " + nice(e.d, 1); } }
			else t = f.cm ? "Type today's weight and press Add." : "Type your weight and your height once. After that only the weight.";
			q("#bt-live").innerHTML = t;
		}
		function startEdit(e) {
			editing = e; q("#bt-date").value = e.d; q("#bt-w").value = wnum(e.kg); putHeight(e.cm); q("#bt-note").value = e.n || ""; q("#bt-save").textContent = "Save change"; q("#bt-cancel").hidden = false; live();
			q(".bt-add").scrollIntoView({ behavior: "smooth", block: "nearest" }); q("#bt-w").focus({ preventScroll: true });
		}
		q(".bt-form").addEventListener("submit", function (ev) {
			ev.preventDefault(); var f = readForm();
			if (!f.kg) { toast("Type your weight first."); q("#bt-w").focus(); return; }
			if (!f.cm) { toast("Type your height once."); q(lb() ? "#bt-ft" : "#bt-cm").focus(); return; }
			var e = BM.cleanEntry(f); if (!e) { toast(f.d ? "Check the weight and the height." : "Pick a date."); return; }
			var old = editing, same = st.history.filter(function (x) { return x !== old && x.d === e.d && x.n === e.n; })[0];
			var h = st.history.filter(function (x) { return x !== old && x !== same; }).concat([e]);
			st.cm = String(e.cm); if (!st.kg || !old) { var L = BM.sortEntries(h); st.kg = String(L[L.length - 1].kg); }
			sel = e.d; calMonth = e.d.slice(0, 7);
			setHistory(h, (old ? "Changed: " : same ? "Replaced " + nice(e.d, 1) + ": " : "Saved: ") + w(e.kg) + ", BMI " + BM.fix(BM.bmi(e.kg, e.cm), 1)); resetForm();
			if (api.onEntry) api.onEntry(e);
		});
		q("#bt-cancel").onclick = function () { resetForm(); };
		["#bt-w", "#bt-cm", "#bt-ft", "#bt-in"].forEach(function (i) { q(i).addEventListener("input", live); });
		q(".bt-u").addEventListener("click", function (ev) { var b = ev.target.closest("button"); if (!b) return; var f = readForm(); V.lb = b.dataset.lb === "1"; saveV(); units(); if (f.kg) q("#bt-w").value = wnum(f.kg); if (f.cm) putHeight(f.cm); live(); render(); });

		/* ---------- everything below the form ---------- */
		function tile(l, v, s, cls) { return '<div class="tu-stat' + (cls ? " " + cls : "") + '"><div class="tu-stat__label">' + l + '</div><div class="tu-stat__value">' + v + '</div><div class="tu-stat__sub">' + (s || "&nbsp;") + "</div></div>"; }
		function sign(kg) { return Math.abs(kg) < 0.05 ? "0" : (kg > 0 ? "+" : "−") + w(Math.abs(kg)); }
		function render() {
			var L = list(), box = q("#bt-body");
			q('[data-k="csv"]').disabled = q('[data-k="copy"]').disabled = !L.length; if (q('[data-k="link"]')) q('[data-k="link"]').disabled = !L.length;
			if (!L.length) {
				box.innerHTML = '<div class="tu-card tu-card--tint bt-start"><b>Start with today\'s weight.</b> From the second entry on you see your line over time here, in the BMI colours, with a calendar and your goal. <button type="button" class="tu-chip" data-demo>See an example</button></div>'; return;
			}
			var a = L[0], z = L[L.length - 1], bz = BM.bmi(z.kg, z.cm), c = cat(bz), t = BM.trend(L), G = goalKg(z.cm), h = "";
			h += '<div class="tu-stats bt-stats">' + tile("Latest BMI", BM.fix(bz, 1), '<span class="bt-tag bt-tag--' + c.group + '">' + esc(c.name) + "</span> · " + nice(z.d), "tu-stat--hero") + tile("Weight", w(z.kg), L.length > 1 ? sign(z.kg - L[L.length - 2].kg) + " since the entry before" : hgt(z.cm)) +
				(L.length > 1 ? tile("Since the start", sign(z.kg - a.kg), "BMI " + BM.fix(BM.bmi(a.kg, a.cm), 1) + " → " + BM.fix(bz, 1) + ", from " + nice(a.d)) : "") +
				(t ? tile("Trend", Math.abs(t.perWeek) < 0.03 ? "steady" : (t.perWeek > 0 ? "+" : "−") + BM.trim(Math.abs(lb() ? BM.kgToLb(t.perWeek) : t.perWeek), 2) + (lb() ? " lb" : " kg"), Math.abs(t.perWeek) < 0.03 ? "over the last weeks" : "a week, over the last weeks") : "") + "</div>";
			h += '<div class="tu-card bt-chartcard"><div class="bt-bar"><span class="tu-seg" role="group" aria-label="Show"><button type="button" data-m="b" aria-pressed="' + (V.m === "b") + '">BMI</button><button type="button" data-m="w" aria-pressed="' + (V.m === "w") + '">Weight</button></span>' +
				'<span class="tu-seg" role="group" aria-label="Time">' + [["1", "1 month"], ["3", "3 months"], ["12", "1 year"], ["a", "All"]].map(function (r) { return '<button type="button" data-r="' + r[0] + '" aria-pressed="' + (V.r === r[0]) + '">' + r[1] + "</button>"; }).join("") + "</span></div>" +
				'<div class="bt-read" id="bt-read" aria-live="polite"></div><div class="bt-chart" id="bt-chart"></div></div>';
			h += '<div class="bt-two"><div class="tu-card bt-goal" id="bt-goal"></div><div class="tu-card bt-cal" id="bt-cal"></div></div>';
			h += '<div class="tu-card bt-listcard"><details' + (V.lo === 0 ? "" : " open") + ' id="bt-det"><summary>All entries (' + L.length + ')</summary><div class="tu-table-wrap bt-tw"><table class="tu-table" id="bt-table"><thead><tr><th>Date</th><th>Weight</th><th>Change</th><th>BMI</th><th>Category</th><th>Note</th><th></th></tr></thead><tbody>' +
				L.map(function (e, i) { var b = BM.bmi(e.kg, e.cm), g = cat(b); return '<tr data-i="' + st.history.indexOf(e) + '"' + (e.d === sel ? ' class="is-sel"' : "") + "><td>" + nice(e.d) + "</td><td>" + w(e.kg) + "</td><td>" + (i ? sign(e.kg - L[i - 1].kg) : "") + "</td><td>" + BM.fix(b, 1) + '</td><td><span class="bt-tag bt-tag--' + g.group + '">' + esc(g.name) + "</span></td><td>" + esc(e.n) + '</td><td class="bt-acts"><button type="button" data-a="edit" title="Change this entry" aria-label="Change the entry of ' + nice(e.d) + '">✎</button><button type="button" data-a="del" title="Delete this entry" aria-label="Delete the entry of ' + nice(e.d) + '">✕</button></td></tr>'; }).reverse().join("") + "</tbody></table></div></details></div>";
			box.innerHTML = h; goal(); chart(); cal();
			q("#bt-det").addEventListener("toggle", function () { V.lo = this.open ? 1 : 0; saveV(); });
		}
		q("#bt-body").addEventListener("click", function (ev) {
			var b = ev.target.closest("button"), t = ev.target;
			if (b && b.hasAttribute("data-demo")) { demo(); return; }
			if (b && b.dataset.m) { V.m = b.dataset.m; saveV(); render(); return; }
			if (b && b.dataset.r) { V.r = b.dataset.r; saveV(); render(); return; }
			if (b && b.dataset.mv) { var y = +calMonth.slice(0, 4), m = +calMonth.slice(5) - 1 + +b.dataset.mv, d = new Date(y, m, 1); calMonth = d.getFullYear() + "-" + p2(d.getMonth() + 1); cal(); return; }
			if (b && b.dataset.d) { pickDay(b.dataset.d); return; }
			if (b && b.dataset.a) { var e = st.history[+b.closest("tr").dataset.i]; if (!e) return; if (b.dataset.a === "edit") startEdit(e); else { if (editing === e) resetForm(); setHistory(st.history.filter(function (x) { return x !== e; }), "Deleted " + nice(e.d) + "."); } return; }
			if (b && b.dataset.g) { if (b.dataset.g === "clear") { st.goal = null; changed(); } else { var z = last(); st.goal = { bmi: +b.dataset.g }; if (z) changed(); } }
		});
		function pickDay(d) {
			sel = d; var e = list().filter(function (x) { return x.d === d; }).pop();
			if (e) { chart(); cal(); readout(e); [].forEach.call(host.querySelectorAll("#bt-table tr[data-i]"), function (r) { r.classList.toggle("is-sel", st.history[+r.dataset.i].d === d); }); }
			else if (d <= today()) { resetForm(true); q("#bt-date").value = d; cal(); live(); q("#bt-w").focus(); }
		}

		/* ---------- goal: a BMI (so it follows a change of height), set as a weight or with the slider ---------- */
		function goalKg(cm) { return st.goal && st.goal.bmi > 0 ? BM.weightAt(st.goal.bmi, cm) : null; }
		function goal() {
			var z = last(), g = q("#bt-goal"), R = BM.healthyRange(z.cm, st.scale), G = goalKg(z.cm), L = list();
			var h = '<div class="tu-label">Goal</div>', b0 = G ? st.goal.bmi : BM.bmi(z.kg, z.cm), cut = BANDS[st.scale] || BANDS.who, P = function (b) { return Math.max(0, Math.min(100, (b - 16) / 24 * 100)).toFixed(1) + "%"; };
			h += '<p class="bt-gl">' + (G ? "<b>" + w(G) + "</b> · BMI " + BM.fix(st.goal.bmi, 1) : "Move the slider, or type a weight.") + "</p>" +
				'<input type="range" class="bt-gs" min="16" max="40" step="0.1" value="' + Math.max(16, Math.min(40, b0)).toFixed(1) + '" aria-label="Goal BMI" style="background:linear-gradient(90deg,#f0c75e ' + P(cut[0]) + ",#5cb87a " + P(cut[0]) + ",#5cb87a " + P(cut[1]) + ",#ee9a4d " + P(cut[1]) + ",#ee9a4d " + P(cut[2]) + ",#e0605a " + P(cut[2]) + ')">' +
				'<div class="bt-grow"><label>Goal weight <input class="tu-input bt-gw" type="text" inputmode="decimal" value="' + (G ? wnum(G) : "") + '" placeholder="' + wnum((R.lo + R.hi) / 2) + '"> ' + (lb() ? "lb" : "kg") + "</label>" + (G ? '<button type="button" class="tu-chip" data-g="clear">Remove goal</button>' : "") + "</div>";
			h += '<div id="bt-gout">' + goalText(z, G, L, R) + '</div><p class="tu-note">Healthy for ' + hgt(z.cm) + ": " + w(R.lo) + " to " + w(R.hi) + ".</p>";
			g.innerHTML = h;
			var s = g.querySelector(".bt-gs"), wi = g.querySelector(".bt-gw");
			s.addEventListener("input", function () { st.goal = { bmi: +s.value }; var k = goalKg(z.cm); g.querySelector(".bt-gl").innerHTML = "<b>" + w(k) + "</b> · BMI " + BM.fix(st.goal.bmi, 1); wi.value = wnum(k); g.querySelector("#bt-gout").innerHTML = goalText(z, k, L, R); chart(); });
			s.addEventListener("change", changed);
			wi.addEventListener("change", function () { var v = BM.num(wi.value); if (!(v > 0)) st.goal = null; else { var b = BM.bmi(lb() ? BM.lbToKg(v) : v, z.cm); if (b < 10 || b > 80) { toast("That goal does not fit your height."); goal(); return; } st.goal = { bmi: Math.round(b * 100) / 100 }; } changed(); });
		}
		function goalText(z, G, L, R) {
			if (!G) return "";
			var left = G - z.kg, a = L[0], h = "", full = G - a.kg, done = Math.abs(full) < 0.05 ? 1 : Math.max(0, Math.min(1, (z.kg - a.kg) / full));
			if (L.length > 1 && Math.abs(full) >= 0.05) h += '<div class="bt-prog" role="img" aria-label="' + Math.round(done * 100) + ' percent of the way"><i style="width:' + (done * 100).toFixed(1) + '%"></i></div>';
			h += "<p>" + (Math.abs(left) < 0.25 || done >= 1 ? "🎉 You are at your goal." : "<b>" + w(Math.abs(left)) + "</b> to " + (left < 0 ? "lose" : "gain") + (L.length > 1 && done > 0 ? " · " + Math.round(done * 100) + "% of the way" : "") + ".");
			var e = done < 1 && Math.abs(left) >= 0.25 ? BM.eta(L, G) : null; if (e) h += " At the pace of the last weeks: around <b>" + nice(e) + "</b>.";
			h += "</p>"; var b = BM.bmi(G, z.cm);
			if (b < BM.SCALES[st.scale].cuts.filter(function (c) { return c[2] === "under"; }).pop()[0]) h += '<p class="bt-warn">⚠ This goal is under the healthy range. Please talk to a doctor before you aim for it.</p>';
			return h;
		}

		/* ---------- chart: entries as dots, a line through the 7-day averages, category colours behind, goal as a dashed line ---------- */
		var C = null;
		function chart() {
			var box = q("#bt-chart"); if (!box) return; var all = list(), end = BM.dayNo(all[all.length - 1].d), L = V.r === "a" ? all : all.filter(function (e) { return BM.dayNo(e.d) >= end - +V.r * 30.5; });
			var bm = V.m === "b", W = Math.max(300, Math.min(1000, box.clientWidth || 640)), H = W < 480 ? 250 : 290, l = 42, r = 12, t = 12, b = 26, cm = all[all.length - 1].cm;
			var val = function (kg, h) { return bm ? BM.bmi(kg, h || cm) : lb() ? BM.kgToLb(kg) : kg; }, back = function (B) { return bm ? B : val(BM.weightAt(B, cm)); };
			var vs = L.map(function (e) { return val(e.kg, e.cm); }), G = st.goal && st.goal.bmi ? back(st.goal.bmi) : null, lo = Math.min.apply(null, vs), hi = Math.max.apply(null, vs); if (G != null) { lo = Math.min(lo, G); hi = Math.max(hi, G); }
			var pad = Math.max((hi - lo) * 0.12, back(1) * 0.6); lo -= pad; hi += pad;
			var x0 = BM.dayNo(L[0].d), x1 = BM.dayNo(L[L.length - 1].d); if (x1 === x0) { x0 -= 3; x1 += 3; }
			var X = function (n) { return l + (n - x0) / (x1 - x0) * (W - l - r); }, Y = function (v) { return t + (hi - v) / (hi - lo) * (H - t - b); }, f1 = function (v) { return v.toFixed(1); };
			var cuts = (BANDS[st.scale] || BANDS.who).map(back), ed = [-1e9].concat(cuts, [1e9]), g = ["under", "normal", "over", "obese"], s = "";
			for (var i = 0; i < 4; i++) { var y0 = Math.max(lo, ed[i]), y1 = Math.min(hi, ed[i + 1]); if (y1 > y0) { s += '<rect class="bm-cb bm-cb--' + g[i] + '" x="' + l + '" y="' + f1(Y(y1)) + '" width="' + (W - l - r) + '" height="' + f1(Y(y0) - Y(y1)) + '"/>'; if (Y(y0) - Y(y1) > 20) s += '<text class="bt-bl" x="' + (W - r - 6) + '" y="' + f1(Y(y1) + 14) + '" text-anchor="end">' + GN[g[i]] + "</text>"; } }
			var span = hi - lo, stp = [0.5, 1, 2, 5, 10, 20, 50].filter(function (x) { return span / x <= 6; })[0] || 100;
			for (var k = Math.ceil(lo / stp) * stp; k <= hi; k += stp) s += '<line class="bm-gl" x1="' + l + '" x2="' + (W - r) + '" y1="' + f1(Y(k)) + '" y2="' + f1(Y(k)) + '"/><text class="bm-ct" x="' + (l - 6) + '" y="' + f1(Y(k) + 4) + '" text-anchor="end">' + BM.trim(k, 1) + "</text>";
			if (G != null) s += '<line class="bt-goalline" x1="' + l + '" x2="' + (W - r) + '" y1="' + f1(Y(G)) + '" y2="' + f1(Y(G)) + '"/><text class="bt-goalt" x="' + (l + 6) + '" y="' + f1(Y(G) - 5) + '">Goal ' + (bm ? BM.fix(G, 1) : BM.trim(G, 1)) + "</text>";
			if (L.length > 4) { var sm = BM.smooth(all).filter(function (e, i) { return L.indexOf(all[i]) >= 0; }); s += '<polyline class="bm-line" points="' + sm.map(function (e, i) { return f1(X(BM.dayNo(e.d))) + "," + f1(Y(val(e.kg, L[i].cm))); }).join(" ") + '"/>'; }
			else if (L.length > 1) s += '<polyline class="bm-line" points="' + L.map(function (e, i) { return f1(X(BM.dayNo(e.d))) + "," + f1(Y(vs[i])); }).join(" ") + '"/>';
			L.forEach(function (e, i) { s += '<circle class="bm-dot' + (e.d === sel ? " is-sel" : "") + '" cx="' + f1(X(BM.dayNo(e.d))) + '" cy="' + f1(Y(vs[i])) + '" r="' + (e.d === sel ? 7 : L.length > 60 ? 3 : 4.5) + '"/>'; });
			s += '<text class="bm-ct" x="' + l + '" y="' + (H - 7) + '">' + nice(BM.isoDay(x0)) + '</text><text class="bm-ct" x="' + (W - r) + '" y="' + (H - 7) + '" text-anchor="end">' + nice(BM.isoDay(x1)) + "</text>";
			box.innerHTML = '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + (bm ? "BMI" : "Weight") + " from " + nice(L[0].d) + " to " + nice(L[L.length - 1].d) + ", " + L.length + ' entries">' + s + "</svg>";
			C = { L: L, X: X, W: W }; readout(L.filter(function (e) { return e.d === sel; }).pop() || L[L.length - 1]);
		}
		function readout(e) { var o = q("#bt-read"); if (!o || !e) return; var b = BM.bmi(e.kg, e.cm), g = cat(b); o.innerHTML = "<b>" + nice(e.d) + "</b> · " + w(e.kg) + " · BMI <b>" + BM.fix(b, 1) + '</b> <span class="bt-tag bt-tag--' + g.group + '">' + esc(g.name) + "</span>" + (e.n ? " · " + esc(e.n) : ""); }
		function near(ev) { var svg = q("#bt-chart svg"); if (!svg || !C) return null; var r = svg.getBoundingClientRect(), x = (ev.clientX - r.left) / r.width * C.W, best = null, bd = 1e9; C.L.forEach(function (e) { var d = Math.abs(C.X(BM.dayNo(e.d)) - x); if (d < bd) { bd = d; best = e; } }); return best; }
		q("#bt-body").addEventListener("pointermove", function (ev) { if (!ev.target.closest || !ev.target.closest("#bt-chart")) return; var e = near(ev); if (e) readout(e); });
		q("#bt-body").addEventListener("click", function (ev) { if (ev.target.closest("#bt-chart")) { var e = near(ev); if (e) { calMonth = e.d.slice(0, 7); pickDay(e.d); } } });

		/* ---------- calendar: every entry in its category colour; an empty day starts an entry for that day ---------- */
		function cal() {
			var box = q("#bt-cal"); if (!box) return; if (!calMonth) calMonth = last().d.slice(0, 7);
			var y = +calMonth.slice(0, 4), m = +calMonth.slice(5) - 1, n = new Date(y, m + 1, 0).getDate(), first = new Date(y, m, 1).getDay(), by = {}, now = today(), wk = 0;
			try { var lc = new Intl.Locale(navigator.language), wi = lc.getWeekInfo ? lc.getWeekInfo() : lc.weekInfo; wk = wi && wi.firstDay ? wi.firstDay % 7 : 0; } catch (e) { wk = 0; }
			list().forEach(function (e) { by[e.d] = e; });
			var h = '<div class="bt-calhead"><button type="button" class="tu-chip" data-mv="-1" aria-label="Month before">‹</button><b>' + new Date(y, m, 1).toLocaleDateString("en", { month: "long", year: "numeric" }) + '</b><button type="button" class="tu-chip" data-mv="1" aria-label="Next month"' + (calMonth >= now.slice(0, 7) ? " disabled" : "") + '>›</button></div><div class="bt-days">';
			for (var i = 0; i < 7; i++) h += "<span>" + ["S", "M", "T", "W", "T", "F", "S"][(i + wk) % 7] + "</span>";
			for (i = 0; i < (first - wk + 7) % 7; i++) h += "<i></i>";
			for (var d = 1; d <= n; d++) { var iso = calMonth + "-" + p2(d), e = by[iso], g = e ? cat(BM.bmi(e.kg, e.cm)).group : ""; h += '<button type="button" data-d="' + iso + '" class="' + (e ? "bt-has bt-has--" + g : "") + (iso === now ? " is-now" : "") + (iso === sel ? " is-sel" : "") + '"' + (iso > now ? " disabled" : "") + ' aria-label="' + nice(iso) + (e ? ", BMI " + BM.fix(BM.bmi(e.kg, e.cm), 1) : ", no entry: add one") + '"><b>' + d + "</b>" + (e ? "<small>" + (V.m === "w" ? BM.trim(lb() ? BM.kgToLb(e.kg) : e.kg, 0) : BM.fix(BM.bmi(e.kg, e.cm), 1)) + "</small>" : "") + "</button>"; }
			box.innerHTML = h + "</div>";
		}

		/* ---------- an example (never saved) ---------- */
		function demo() {
			var L = [], n = BM.dayNo(today()), kg = 84; for (var i = 98; i >= 0; i -= 3) { kg = 84 - (98 - i) * 0.055 + Math.sin(i * 1.7) * 0.55; L.push({ d: BM.isoDay(n - i), kg: Math.round(kg * 10) / 10, cm: 175, n: i === 98 ? "start" : "" }); }
			var real = { h: st.history, g: st.goal }; st.history = L; st.goal = { bmi: 24 }; calMonth = null; sel = null; render();
			var bar = document.createElement("div"); bar.className = "tu-card tu-card--tint bt-demo"; bar.innerHTML = '<b>This is an example.</b> Nothing is saved. <button type="button" class="tu-btn tu-btn--primary">Start my own</button>';
			var end = function () { st.history = real.h; st.goal = real.g; calMonth = null; sel = null; demoOff = null; render(); };
			q("#bt-body").insertBefore(bar, q("#bt-body").firstChild); bar.querySelector("button").onclick = function () { end(); q("#bt-w").focus(); };
			demoOff = end;
		}
		var demoOff = null;      // any real action first puts the real (empty) diary back
		host.addEventListener("submit", function () { if (demoOff) demoOff(); }, true);
		host.addEventListener("click", function (ev) { if (!demoOff) return; var b = ev.target.closest("button, .bt-keep, #bt-goal"); if (b && !b.closest(".bt-demo") && !b.closest(".bt-form") && !b.dataset.m && !b.dataset.r && !b.dataset.mv && !b.dataset.d) { ev.stopPropagation(); ev.preventDefault(); toast("That was the example. Add your first weight above."); demoOff(); } }, true);
		["input", "change"].forEach(function (n) { host.addEventListener(n, function (ev) { if (demoOff && ev.target.closest("#bt-goal")) { ev.stopPropagation(); demoOff(); } }, true); });

		/* ---------- copies: CSV ---------- */
		function readText(t, name) {
			var R = BM.parseCsv(t, { unit: lb() ? "lb" : "kg", cm: BM.num(st.cm) || (last() || {}).cm, dayFirst: !/-(US|CA|PH)$/i.test(navigator.language || "-US") });
			if (!R.entries.length) { toast(!BM.num(st.cm) && !last() && !/height/i.test(t.split("\n")[0]) ? "Type your height above first: the file has none." : "No dates and weights found in " + (name || "that file") + ". It needs a Date and a Weight column."); return 0; }
			var before = st.history.length, m = BM.mergeEntries(st.history, R.entries); if (!BM.num(st.cm)) st.cm = String(m[m.length - 1].cm); if (!BM.num(st.kg)) st.kg = String(m[m.length - 1].kg); calMonth = null;
			setHistory(m, (m.length - before) + (m.length - before === 1 ? " new entry" : " new entries") + " added" + (R.skipped ? ", " + R.skipped + " lines skipped" : "") + "."); resetForm(); return R.entries.length;
		}
		function down(name, text) {
			var b = new Blob(["\ufeff" + text], { type: "text/csv;charset=utf-8" });
			if (window.MESAppSave) return window.MESAppSave(b, name);
			var a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
		}
		function copy(t) { if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(t).then(function () { toast("Table copied. Paste it into Excel or Google Sheets."); }, function () { toast("Copy failed."); }); toast("Copy failed."); }
		if (window.Capacitor && !window.MESAppSave) q('[data-k="csv"]').hidden = true;      // an app without a save plugin: copy instead
		var web = !window.Capacitor && location.protocol !== "file:" && !window.MESDeskBridge; q('[data-k="more"]').hidden = !web;
		q(".bt-keep").addEventListener("click", function (ev) {
			var b = ev.target.closest("[data-k]"); if (!b) return; var k = b.dataset.k;
			if (k === "csv") down("bmi-tracker-" + today() + ".csv", BM.toCsv(st.history));
			else if (k === "copy") copy(BM.toCsv(st.history).replace(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/g, "\t"));
			else if (k === "link") api.link(b);
			else if (k === "open") q("#bt-file").click();
			else if (k === "more") { var m = q("#bt-more"), on = m.hidden; m.hidden = !on; b.setAttribute("aria-expanded", String(on)); if (on) more(); }
		});
		q("#bt-file").addEventListener("change", function () { var f = this.files[0], me = this; if (!f) return; f.text().then(function (t) { readText(t, f.name); me.value = ""; }); });
		host.addEventListener("dragover", function (e) { if (e.dataTransfer && [].indexOf.call(e.dataTransfer.types, "Files") >= 0) e.preventDefault(); });
		host.addEventListener("drop", function (e) { var f = e.dataTransfer && e.dataTransfer.files[0]; if (!f) return; e.preventDefault(); if (demoOff) demoOff(); f.text().then(function (t) { readText(t, f.name); }); });

		/* ---------- copies: cloud file and Hive (the site's shared code, loaded on demand) ---------- */
		function load(src) { return new Promise(function (ok, no) { if (document.querySelector('script[data-bt="' + src + '"]')) return ok(); var s = document.createElement("script"); s.src = src; s.setAttribute("data-bt", src); s.onload = function () { ok(); }; s.onerror = function () { s.remove(); no(new Error("Could not load. Check your connection and try again.")); }; document.head.appendChild(s); }); }
		var moreP = null, cloud = null, cdoc = { name: "" }, csig = null;
		function sig() { return JSON.stringify(st.history); }
		function more() {
			var m = q("#bt-more"); if (moreP) return moreP;
			m.innerHTML = '<div class="bt-cloud"><div class="tu-label">☁ A file in your own cloud</div><p class="tu-note">Keeps one CSV file up to date in your OneDrive, Dropbox or Google Drive, or in any folder of this computer (also iCloud Drive). It opens in Excel. Anyone who can open that account or folder can read it.</p><div class="bm-btns" id="bt-cloudrow"></div></div>' +
				'<div class="bt-hive"><div class="tu-label">⛓ Encrypted on the Hive blockchain</div><p class="tu-note">For people with a <a href="https://hive.io" target="_blank" rel="noopener">Hive</a> account. The diary is locked in this browser before it is sent. Choose the passphrase lock to be safe from quantum computers too. A save can never be deleted, and others can see that you saved something, not what.</p><div id="bt-hv"></div></div>';
			moreP = load("/main_js/cloud-files.js?v=7").then(cloudInit).catch(function (e) { q("#bt-cloudrow").textContent = e.message; moreP = null; })
				.then(function () { return load("/main_js/hive.js?v=2"); }).then(function () { return load("/main_js/hive-store.js?v=5"); }).then(hiveInit).catch(function (e) { q("#bt-hv").textContent = e.message; moreP = null; });
			return moreP;
		}
		function cloudKeep() { var l = cdoc.__mcl; try { if (!l) localStorage.removeItem(CKEY); else localStorage.setItem(CKEY, JSON.stringify({ p: l.p, ref: l.p === "file" ? null : l.ref, hid: l.hid || null, name: l.name, ver: l.ver, dir: l.dir })); } catch (e) { /* ignore */ } }
		function cloudInit() {
			if (cloud || !window.MESCloud) return;
			cloud = window.MESCloud.attach({
				app: "bmi-tracker", folder: "MES Apps/BMI Tracker", what: "BMI file", title: "BMI Tracker", defExt: "csv", btnClass: "tu-btn tu-btn--primary", mount: q("#bt-cloudrow"), replaces: true, toast: function (t) { toast(t); },
				exts: [".csv"], accept: [{ description: "BMI Tracker table", accept: { "text/csv": [".csv"] } }],
				doc: function () { return cdoc; }, name: function (d) { return d.name || "BMI Tracker.csv"; }, writeName: function (n) { return /\.csv$/i.test(n || "") ? n : "BMI Tracker.csv"; },
				bytes: function () { cdoc.try = sig(); return Promise.resolve(new TextEncoder().encode("\ufeff" + BM.toCsv(st.history))); },
				open: function (u8, name) { cdoc = { name: name }; csig = null; var t = new TextDecoder().decode(u8); setTimeout(function () { readText(t, name); cloudKeep(); cloud.changed(cdoc); }, 0); return cdoc; },
				dirty: function () { return csig !== sig(); }, markDirty: function () { csig = null; }, saved: function (d, name) { d.name = name; csig = d.try; cloudKeep(); }
			});
			listeners.push(function () { cloud.changed(cdoc); });
			var k = null; try { k = JSON.parse(localStorage.getItem(CKEY) || "null"); } catch (e) { /* ignore */ }
			function put(ref) { cdoc = { name: k.name, __mcl: { p: k.p, ref: ref, name: k.name, ver: k.ver, at: Date.now(), hid: k.hid || undefined, dir: k.dir } }; csig = null; if (cloud.refresh) cloud.refresh(); }
			if (k && k.p !== "file") put(k.ref);
			else if (k && k.hid && window.indexedDB) { var r = indexedDB.open("mes-cloud"); r.onsuccess = function () { try { var g = r.result.transaction("h").objectStore("h").get(k.hid); g.onsuccess = function () { if (g.result) { g.result.__mclId = k.hid; put(g.result); } }; } catch (e) { /* ignore */ } }; }
		}
		// back from the Dropbox / Microsoft sign-in (?code=&state=): cloud-files.js finishes it, so load it now even when nothing was linked before
		function returning() { var s = new URLSearchParams(location.search).get("state"), i = s && JSON.parse(localStorage.getItem("mes-cloud:here:" + s) || "null"); return !!(i && i.app === "bmi-tracker"); }
		try { if (web && (localStorage.getItem(CKEY) || returning())) { q("#bt-more").hidden = false; q('[data-k="more"]').setAttribute("aria-expanded", "true"); setTimeout(more, 0); } } catch (e) { /* ignore */ }
		function hiveInit() {
			var box = q("#bt-hv"), HV = window.MESHive, HS = window.MESHiveStore, A = "bmi-tracker", N = "diary", saves = null; if (!HV || !HS) { box.textContent = "The Hive scripts did not load."; return; }
			function msg(t, bad) { var m = q("#bt-hvmsg"); if (m) { m.textContent = t || ""; m.className = "tu-note" + (bad ? " bt-warn" : ""); } }
			function err(e) { return e && e.code === "cancel" ? "Cancelled." : (e && e.message) || "Something went wrong."; }
			function paint() {
				var u = HV.user();
				if (!u) { box.innerHTML = '<form class="bt-wrow" id="bt-hvlogin"><input class="tu-input" name="u" placeholder="Hive username" aria-label="Hive username" autocapitalize="none" spellcheck="false" maxlength="17"><button class="tu-btn tu-btn--ghost">Log in with Keychain</button></form><p class="tu-note" id="bt-hvmsg" aria-live="polite"></p><div id="bt-hvhelp"></div>'; return; }
				box.innerHTML = '<p class="tu-note">Logged in as <b>@' + esc(u.name) + '</b> <button type="button" class="tu-chip" data-hv="out">Log out</button></p><label class="bt-enc"><input type="checkbox" checked disabled> <span>Encrypted (always on here: this is health data)</span></label><div class="bm-btns"><button type="button" class="tu-btn tu-btn--primary" data-hv="save">Save encrypted to Hive</button><button type="button" class="tu-btn tu-btn--ghost" data-hv="list">Load from Hive</button></div><p class="tu-note" id="bt-hvmsg" aria-live="polite"></p><ul class="bt-hvl" id="bt-hvl"></ul>';
				if (HS.encModeUI) HS.encModeUI(box.querySelector(".bt-enc input"), function () { });
			}
			function run(p) { if (busyOn) return; busyOn = true; p().catch(function (e) { msg(err(e), true); }).then(function () { busyOn = false; }); }
			paint(); HV.onChange(paint);
			box.addEventListener("submit", function (ev) { ev.preventDefault(); var n = ev.target.u.value.trim(); if (!n) return; msg("Confirm the login in Hive Keychain…"); HV.login(n).then(paint, function (e) { msg(err(e), true); if (e.code === "nokeychain") q("#bt-hvhelp").innerHTML = HV.helpHtml(); }); });
			box.addEventListener("click", function (ev) {
				var b = ev.target.closest("[data-hv]"); if (!b) return; var k = b.dataset.hv;
				if (k === "out") { HV.logout(); paint(); }
				else if (k === "save") { if (!st.history.length) { msg("There is nothing to save yet.", true); return; } if (!HS.canEncrypt()) { msg("The Keychain phone app can't use the memo key. Choose the passphrase lock above, then save.", true); return; } run(function () { return HS.save(A, N, { app: "mes-bmi-tracker", saved: new Date().toISOString(), goal: st.goal || null, history: st.history }, { encrypt: true, onProgress: msg }).then(function () { msg("Saved, encrypted: " + st.history.length + " entries."); }); }); }
				else if (k === "list") run(function () { msg("Looking for your saves…"); return HS.list(HV.user().name, { app: A, name: N }).then(function (s) { saves = s.filter(function (x) { return x.complete; }).slice(0, 10); msg(saves.length ? "Pick one:" : "No saves found on this account yet."); q("#bt-hvl").innerHTML = saves.map(function (x, i) { return '<li><button type="button" class="tu-chip" data-hv="get" data-i="' + i + '">' + esc(new Date(/Z$/.test(x.time) ? x.time : x.time + "Z").toLocaleString("en", { dateStyle: "medium", timeStyle: "short" })) + "</button> " + esc(HS.lockLabel(x)) + "</li>"; }).join(""); }); });
				else if (k === "get") run(function () { return HS.load(saves[+b.dataset.i]).then(function (d) { if (!d || !Array.isArray(d.history)) throw new Error("That save is not a BMI diary."); var m = BM.mergeEntries(st.history, d.history), n = m.length - st.history.length; if (!st.goal && d.goal && d.goal.bmi > 0) st.goal = { bmi: +d.goal.bmi }; if (m.length && !BM.num(st.cm)) st.cm = String(m[m.length - 1].cm); calMonth = null; setHistory(m, n + (n === 1 ? " entry" : " entries") + " added from Hive."); resetForm(); msg("Loaded."); }); });
			});
		}

		if (window.ResizeObserver) { var rw = 0; new ResizeObserver(function () { var c = q("#bt-chart"); if (c && c.clientWidth && Math.abs(c.clientWidth - rw) > 8) { rw = c.clientWidth; chart(); } }).observe(host); }
		units(); resetForm(); render();
		return {
			render: function () { if (!demoOff) { units(); render(); if (!editing && !q("#bt-w").value) { putHeight((last() || {}).cm || st.cm); live(); } } },
			prefill: function (kg, cm) { if (demoOff) demoOff(); resetForm(); q("#bt-w").value = wnum(kg); putHeight(cm); live(); host.scrollIntoView({ behavior: "smooth", block: "start" }); q("#bt-save").focus({ preventScroll: true }); },
			readText: readText, demo: demo, list: list, more: more
		};
	}
	window.BMTrack = { mount: mount };
})();

/* MES BMI Calculator 2.0 -- mes.fm/bmicalculator (UI; maths + share encoding in lib.js, global BM).
 * Weight / height are kept in kg / cm; localStorage "mes-bmicalculator:v1" = { kg, cm, units, scale, history }.
 * Strings: i18n.js (global BM_I18N), one entry per language; translated pages (data-lang != "en") also keep { units, scale, options } in "mes-bmicalculator:v1:<lang>".
 * Links: ?kg=&cm= (or ?lb=&ft=&in=) for one result, ?s=<encoded> with the history; old /bmicalculator/s/<id> links resolve via /api/share?calc=bmi.
 */
(function () {
	"use strict";
	var $ = function (id) { return document.getElementById(id); };
	var root = $("bm");
	if (!root || !window.BM) return;
	var KEY = "mes-bmicalculator:v1", memOnly = false;
	/* ---------- language (i18n.js, global BM_I18N): the page's <div id="bm" data-lang=".."> picks the strings, number format and defaults ---------- */
	var I = window.BM_I18N, LANG = root.getAttribute("data-lang") || "en", EN = I.table.en, T = I.table[LANG] || EN, LOC = T.locale, EN_PAGE = LANG === "en";
	var PKEY = KEY + ":" + LANG;      // translated pages keep their own units / scale / options choice; the measurements (KEY) are shared with every language
	var HAS_INDIA = !!t("scaleIndia");     // the India (2009 guideline) scale is offered on the English and Hindi pages only
	function okScale(s) { return s === "asia" || (s === "india" && HAS_INDIA) ? s : s === "who" ? "who" : null; }
	var PATH = T.path, RTL = T.dir === "rtl", COMMA = T.dec === ",", PL = window.Intl && Intl.PluralRules ? new Intl.PluralRules(LOC) : null;
	function t(k, v) { var s = T[k] != null ? T[k] : EN[k]; return v ? String(s).replace(/\{(\w+)\}/g, function (m, x) { return v[x] != null ? v[x] : m; }) : s; }
	function plural(k, n) { var o = T[k] || EN[k], f = PL ? PL.select(n) : (n === 1 ? "one" : "other"); return (o[f] || o.other).replace("{n}", n); }
	function nf(n, lo, hi) { return new Intl.NumberFormat(LOC, { minimumFractionDigits: lo, maximumFractionDigits: hi, useGrouping: false }).format(n); }
	function fx(n, d) { return EN_PAGE ? BM.fix(n, d) : (n == null || !isFinite(n) ? "" : nf(Math.round(n * Math.pow(10, d)) / Math.pow(10, d), d, d)); }   // fixed decimals
	function tr(n, d) { return EN_PAGE ? BM.trim(n, d) : (n == null || !isFinite(n) ? "" : nf(Math.round(n * Math.pow(10, d)) / Math.pow(10, d), 0, d)); }   // up to d decimals
	function pn(v) { return EN_PAGE ? BM.num(v) : BM.numLoc(v, COMMA); }      // typed numbers: "68,5" and "68.5" both work on a decimal-comma page
	function dt(d) { if (EN_PAGE) return d; var x = new Date(d + "T00:00:00"); return isNaN(x) ? d : x.toLocaleDateString(LOC); }
	function catName(c) { return (T.cats && T.cats[c]) || c; }
	function lowerFirst(s) { return s.charAt(0).toLocaleLowerCase(LOC) + s.slice(1); }
	var EXAMPLES = (T.examples || EN.examples).map(function (x) { return [x[0], { kg: x[1], cm: x[2] }]; });
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	var st = { kg: "", cm: "", units: T.defUnits || "b", scale: T.defScale || "who", oh: false, history: [], goal: null };
	var track = null;      // English page: the BMI tracker (track.js) takes the place of the simple list below; other languages keep the list, the entries are shared
	function load() {
		if (!EN_PAGE) return loadShared();
		try { var s = JSON.parse(localStorage.getItem(KEY) || "null"); if (s) { st.kg = String(s.kg || ""); st.cm = String(s.cm || ""); st.units = s.ru === "m" || s.ru === "i" ? s.ru : "b"; st.scale = okScale(s.scale) || "who"; st.oh = s.oh === true; st.goal = s.goal && s.goal.bmi > 0 ? { bmi: +s.goal.bmi } : null; st.history = (Array.isArray(s.history) ? s.history : []).map(BM.cleanEntry).filter(Boolean); } } catch (e) { memOnly = true; }
	}
	// translated pages: weight, height and the measurements live in the English page's object (so every language shares them); units / scale / options in PKEY
	function loadShared() {
		try {
			var s = JSON.parse(localStorage.getItem(KEY) || "null"); if (s) { st.kg = String(s.kg || ""); st.cm = String(s.cm || ""); st.history = (Array.isArray(s.history) ? s.history : []).map(BM.cleanEntry).filter(Boolean); }
			var p = JSON.parse(localStorage.getItem(PKEY) || "null"); if (p) { st.units = p.ru === "b" || p.ru === "i" || p.ru === "m" ? p.ru : st.units; st.scale = okScale(p.scale) || st.scale; st.oh = p.oh === true; }
		} catch (e) { memOnly = true; }
	}
	function save() {
		try {
			if (EN_PAGE) localStorage.setItem(KEY, JSON.stringify(Object.assign({ ru: st.units }, st)));
			else {
				var s = {}; try { s = JSON.parse(localStorage.getItem(KEY) || "null") || {}; } catch (x) { s = {}; }
				s.kg = st.kg; s.cm = st.cm; s.history = st.history; localStorage.setItem(KEY, JSON.stringify(s));
				localStorage.setItem(PKEY, JSON.stringify({ ru: st.units, scale: st.scale, oh: st.oh }));
			}
			memOnly = false;
		} catch (e) { memOnly = true; }
		if (!track) $("bm-store-note").textContent = memOnly ? t("storeBlocked") : plural("saved", st.history.length);
	}
	function toast(msg) {
		var t = $("bm-toast"); if (!t) { t = document.createElement("div"); t.id = "bm-toast"; t.className = "tu-toast"; document.body.appendChild(t); }
		t.textContent = msg; t.classList.add("tu-toast--show"); clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove("tu-toast--show"); }, 1700);
	}
	function flash(btn) {
		if (!btn) return; if (btn._o == null) btn._o = btn.textContent; btn.textContent = t("copiedBtn"); btn.classList.add("bm-copied");
		clearTimeout(btn._t); btn._t = setTimeout(function () { btn.textContent = btn._o; btn._o = null; btn.classList.remove("bm-copied"); }, 1600);
	}
	function copy(text, msg, btn) {
		function fb() { var ta = document.createElement("textarea"); ta.value = text; ta.style.cssText = "position:fixed;left:-9999px;top:0"; document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); toast(msg); flash(btn); } catch (e) { toast(t("copyFailed")); } document.body.removeChild(ta); }
		if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext) navigator.clipboard.writeText(text).then(function () { toast(msg); flash(btn); }, fb); else fb();
	}
	function notice(h) { var n = $("bm-notice"); n.innerHTML = h || ""; n.hidden = !h; }

	/* ---------- inputs: kg / cm are the truth, the other unit system mirrors them ---------- */
	function fillOthers(except) {
		var kg = BM.num(st.kg), cm = BM.num(st.cm);
		if (except !== "m") { $("bm-kg").value = kg > 0 ? tr(kg, 2) : ""; $("bm-cm").value = cm > 0 ? tr(cm, 1) : ""; }
		if (except !== "i") {
			$("bm-lb").value = kg > 0 ? tr(BM.kgToLb(kg), 1) : "";
			if (cm > 0) { var f = BM.cmToFtIn(cm); $("bm-ft").value = String(f.ft); $("bm-in").value = tr(f.inch, 1); } else { $("bm-ft").value = ""; $("bm-in").value = ""; }
		}
	}
	function fromMetric() { var kg = pn($("bm-kg").value), cm = pn($("bm-cm").value); st.kg = kg > 0 ? String(kg) : ""; st.cm = cm > 0 ? String(cm) : ""; fillOthers("m"); }
	function fromImperial() {
		var lb = pn($("bm-lb").value), ft = pn($("bm-ft").value), inch = pn($("bm-in").value);
		st.kg = lb > 0 ? String(Math.round(BM.lbToKg(lb) * 1000) / 1000) : "";
		st.cm = (ft > 0 || inch > 0) && (ft || 0) * 12 + (inch || 0) > 0 ? String(Math.round(BM.ftInToCm(ft, inch) * 100) / 100) : "";
		fillOthers("i");
	}
	["bm-kg", "bm-cm"].forEach(function (id) { $(id).addEventListener("input", function () { fromMetric(); save(); update(); }); });
	["bm-lb", "bm-ft", "bm-in"].forEach(function (id) { $(id).addEventListener("input", function () { fromImperial(); save(); update(); }); });
	$("bm-units").addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; st.units = b.dataset.u; save(); showUnits(); showOpts(); update(); });
	$("bm-scale").addEventListener("change", function () { st.scale = this.value; save(); showOpts(); update(); });
	function showOpts() {
		var h = st.oh, sum = $("bm-optsum");
		$("bm-opts").hidden = h; sum.hidden = !h;
		sum.textContent = t("sumResults", { u: t(st.units === "i" ? "unitsUS" : st.units === "m" ? "unitsMetric" : "unitsBoth"), s: t(st.scale === "asia" ? "scaleShortAsia" : st.scale === "india" ? "scaleShortIndia" : "scaleShortWho") });
		$("bm-opttoggle").textContent = h ? t("options") : t("hideOptions"); $("bm-opttoggle").setAttribute("aria-expanded", String(!h));
	}
	$("bm-opttoggle").addEventListener("click", function () { st.oh = !st.oh; save(); showOpts(); });
	function showUnits() {
		[].forEach.call($("bm-units").children, function (b) { b.setAttribute("aria-pressed", String(b.dataset.u === st.units)); });
	}

	$("bm-examples").innerHTML = EXAMPLES.map(function (x, i) { return '<button type="button" class="tu-chip" data-i="' + i + '">' + esc(x[0]) + "</button>"; }).join("");
	$("bm-examples").addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; var x = EXAMPLES[+b.dataset.i][1]; st.kg = x.kg; st.cm = x.cm; fillOthers(); save(); update(); });

	/* ---------- result ---------- */
	function wt(kg) { var lb = tr(BM.kgToLb(kg), 1) + " lb", k = tr(kg, 1) + " kg", w = st.units === "i" ? lb : st.units === "m" ? k : lb + " (" + k + ")"; return RTL ? "\u2066" + w + "\u2069" : w; }   // RTL pages: isolate "53.5 kg" so the bidi algorithm keeps number and unit together
	function stat(l, v, s, c) { return '<div class="tu-stat' + (c ? " " + c : "") + '"><div class="tu-stat__label">' + l + '</div><div class="tu-stat__value">' + v + '</div><div class="tu-stat__sub">' + s + "</div></div>"; }
	var cur = null;
	var GAUGE = { min: 14, max: 42 };
	var BANDS = { who: [18.5, 25, 30], asia: [18.5, 23, 27.5], india: [18, 23, 25] };      // where under / normal / over / obese start, per scale
	function bandColors(scale) { var c = BANDS[scale] || BANDS.who; return [[c[0], "under"], [c[1], "normal"], [c[2], "over"], [GAUGE.max, "obese"]]; }
	function update() {
		var kg = BM.num(st.kg), cm = BM.num(st.cm), b = BM.bmi(kg, cm);
		cur = b == null ? null : { kg: kg, cm: cm, bmi: b };
		$("bm-empty").hidden = b != null; $("bm-out").hidden = b == null;
		renderHistory();
		if (b == null) return;
		var S = st.scale, cat = BM.category(b, S), R = BM.healthyRange(cm, S), N = BM.toNormal(kg, cm, S), r1 = Math.round(b * 10) / 10;
		var cls = cat.group === "normal" ? "tu-stat--hero" : "";
		var cn = catName(cat.name);
		$("bm-hero").innerHTML = stat(t("yourBmi"), fx(b, 1), esc(cn), cls || "tu-stat--hero") +
			stat(t("healthyWeight"), wt(R.lo) + " &ndash; " + wt(R.hi), t("bmiRange", { lo: tr(R.loBmi, 1), hi: tr(R.hiBmi, 1) })) +
			stat(t("bmiPrime"), fx(BM.prime(b, S), 2), t("primeSub", { hi: tr(BM.SCALES[S].hi, 1) })) +
			stat(t("ponderal"), fx(BM.ponderal(kg, cm), 1), t("ponderalSub"));
		var v, vv = { cat: esc(cn), catl: esc(lowerFirst(cn)), min: wt(N.min), max: wt(N.max), lo: wt(R.lo), hi: wt(R.hi) };
		v = t(N.dir === "none" ? "verdictNormal" : N.dir === "gain" ? "verdictGain" : "verdictLose", vv);
		$("bm-verdict").innerHTML = v + (N.dir === "lose" ? '<p class="bm-muscle">' + t("verdictMuscle") + "</p>" : "") + '<small class="bm-small">' + t("verdictSmall") + " " + t("verdictKids") + "</small>";
		$("bm-verdict").className = "tu-card bm-verdict is-" + cat.group;
		// gauge
		var bands = bandColors(S), prev = GAUGE.min, h = '<div class="bm-bar">';
		bands.forEach(function (x) { h += '<span class="bm-band bm-band--' + x[1] + '" style="width:' + ((x[0] - prev) / (GAUGE.max - GAUGE.min) * 100) + '%"></span>'; prev = x[0]; });
		var pos = Math.max(0, Math.min(100, (b - GAUGE.min) / (GAUGE.max - GAUGE.min) * 100));
		h += '</div><div class="bm-pin" style="left:' + pos + '%"><span>' + fx(b, 1) + '</span></div><div class="bm-ticks">';
		bands.slice(0, -1).forEach(function (x) { h += '<span style="left:' + ((x[0] - GAUGE.min) / (GAUGE.max - GAUGE.min) * 100) + '%">' + tr(x[0], 1) + "</span>"; });
		$("bm-gauge").innerHTML = h + "</div>";
		var cats = BM.SCALES[S].cuts, lo = 0, items = "";
		cats.forEach(function (c, i) { var from = i === 0 ? null : cats[i - 1][0], to = c[0]; items += '<li class="bm-cat bm-cat--' + c[2] + (i === cat.index ? " is-on" : "") + '"><span>' + esc(catName(c[1])) + "</span><span>" + (from == null ? "&lt; " + tr(to, 1) : to === Infinity ? "&ge; " + tr(from, 1) : tr(from, 1) + " &ndash; " + tr(Math.round((to - 0.1) * 10) / 10, 1)) + "</span></li>"; });
		$("bm-cats").innerHTML = items;
		drawChart();
	}
	// weight-for-height chart: the classic BMI chart with your own point on it (BM.chartSvg in lib.js)
	function chartLabels() { return { weight: t("weight"), height: t("height"), you: t("yourBmi"), under: esc(catName("Underweight")), normal: esc(catName("Normal weight")), over: esc(catName("Overweight")), obese: esc(catName("Obese")) }; }
	// "Try other numbers": drag / tap the chart to move the point (the axes stay put), read height, weight and BMI; Use these numbers or Back to my numbers
	var exp = null;
	function ht(cm) { var f = BM.cmToFtIn(cm), a = tr(cm, 0) + " cm", b = f.ft + "\u2032 " + Math.round(f.inch) + "\u2033", h = st.units === "i" ? b : st.units === "m" ? a : a + " (" + b + ")"; return RTL ? "\u2066" + h + "\u2069" : h; }
	function drawChart() {
		var box = $("bm-wchart"); if (!box || !cur) return;
		var narrow = box.clientWidth && box.clientWidth < 480, o = { kg: exp ? exp.kg : cur.kg, cm: exp ? exp.cm : cur.cm, scale: st.scale, imperial: st.units === "i", w: 640, h: narrow ? 520 : 400, labels: chartLabels(), fmt: fx };
		if (exp) o.range = exp.R;
		var bar = '<div class="bm-chartbar"><button type="button" class="tu-chip bm-try" aria-pressed="' + !!exp + '">&#9995; ' + t("chartTry") + "</button>";
		if (exp) {
			var b = BM.bmi(exp.kg, exp.cm), c = BM.category(b, st.scale), moved = Math.abs(exp.kg - cur.kg) > 0.05 || Math.abs(exp.cm - cur.cm) > 0.05;
			bar += '<span class="bm-chartread" aria-live="polite"><b>' + t("height") + ":</b> " + ht(exp.cm) + " &middot; <b>" + t("weight") + ":</b> " + wt(exp.kg) + " &middot; <b>BMI " + fx(b, 1) + "</b> " + esc(catName(c.name)) + "</span>";
			if (moved) bar += '<button type="button" class="tu-chip bm-use">' + t("chartUse") + '</button><button type="button" class="tu-chip bm-back">&#8634; ' + t("chartBack") + "</button>";
			else bar += '<span class="bm-charthint">' + t("chartTryHint") + "</span>";
		}
		box.innerHTML = bar + "</div>" + BM.chartSvg(o).replace('<svg class="bm-chart"', '<svg class="bm-chart' + (exp ? " is-live" : "") + '"') +
			(EN_PAGE ? '<p class="bm-chartlink">&#128200; <a href="/bmicalculator/bmi-chart?kg=' + BM.trim(cur.kg, 2) + "&cm=" + BM.trim(cur.cm, 1) + '">Open the full BMI chart with your point on it &rarr;</a></p>' : "");
		box._o = o;
	}
	(function () {
		var box = $("bm-wchart"); if (!box) return; var drag = false;
		function at(e) {
			var svg = box.querySelector("svg"); if (!svg || !box._o) return;
			var r = svg.getBoundingClientRect(), vb = svg.viewBox.baseVal, sx = (e.clientX - r.left) / r.width * vb.width, sy = (e.clientY - r.top) / r.height * vb.height;
			var p = BM.chartPoint(box._o, sx, sy); if (!p) return;
			exp.cm = Math.round(p.cm * 2) / 2; exp.kg = Math.round(p.kg * 2) / 2; drawChart();
		}
		box.addEventListener("click", function (e) {
			if (e.target.closest(".bm-try")) { exp = exp ? null : { kg: cur.kg, cm: cur.cm, R: BM.chartRange(cur.kg, cur.cm) }; drawChart(); return; }
			if (e.target.closest(".bm-back")) { exp.kg = cur.kg; exp.cm = cur.cm; drawChart(); return; }
			if (e.target.closest(".bm-use")) { st.kg = String(exp.kg); st.cm = String(exp.cm); var k = exp; fillOthers(); save(); update(); exp = { kg: k.kg, cm: k.cm, R: k.R }; drawChart(); return; }
		});
		box.addEventListener("pointerdown", function (e) { if (!exp || !e.target.closest("svg")) return; drag = true; try { box.setPointerCapture(e.pointerId); } catch (x) {} at(e); e.preventDefault(); });
		box.addEventListener("pointermove", function (e) { if (drag) at(e); });
		function end() { drag = false; } box.addEventListener("pointerup", end); box.addEventListener("pointercancel", end);
	})();
	if (window.ResizeObserver && $("bm-wchart")) { var chW = 0; new ResizeObserver(function () { var w = $("bm-wchart").clientWidth; if ((w < 480) !== (chW < 480)) { chW = w; drawChart(); } chW = w; }).observe($("bm-wchart")); }

	/* ---------- history ---------- */
	function today() { var d = new Date(), p = function (n) { return (n < 10 ? "0" : "") + n; }; return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()); }
	$("bm-save").onclick = function () { if (track) { track.prefill(cur.kg, cur.cm); return; } $("bm-hist-card").hidden = false; $("bm-addrow").hidden = false; $("bm-date").value = today(); $("bm-note").value = ""; $("bm-hist-card").scrollIntoView({ behavior: "smooth", block: "center" }); $("bm-note").focus(); };
	$("bm-addcancel").onclick = function () { $("bm-addrow").hidden = true; renderHistory(); };
	$("bm-add").onclick = function () {
		if (!cur) { toast(t("enterFirst")); return; }
		var e = BM.cleanEntry({ d: $("bm-date").value, kg: cur.kg, cm: cur.cm, n: $("bm-note").value });
		if (!e) { toast(t("pickDate")); return; }
		st.history = st.history.filter(function (x) { return !(x.d === e.d && x.n === e.n); }); st.history.push(e); st.history = BM.sortEntries(st.history);
		$("bm-addrow").hidden = true; save(); renderHistory(); toast(t("savedOn", { d: dt(e.d) }));
	};
	function renderHistory() {
		if (track) { track.render(); return; }
		var card = $("bm-hist-card"), list = BM.sortEntries(st.history);
		card.hidden = !list.length && $("bm-addrow").hidden; if (card.hidden) return;
		var rows = list.slice().reverse().map(function (e, i) {
			var b = BM.bmi(e.kg, e.cm), c = BM.category(b, st.scale);
			return '<tr><td>' + esc(dt(e.d)) + "</td><td>" + wt(e.kg) + "</td><td>" + fx(b, 1) + "</td><td>" + esc(catName(c.name)) + "</td><td>" + esc(e.n) + '</td><td><button type="button" class="bm-del" data-d="' + esc(e.d) + '" data-n="' + esc(e.n) + '" aria-label="' + esc(t("deleteAria", { d: dt(e.d) })) + '">✕</button></td></tr>';
		}).join("");
		$("bm-table").innerHTML = list.length ? "<thead><tr><th>" + t("thDate") + "</th><th>" + t("thWeight") + "</th><th>" + t("thBmi") + "</th><th>" + t("thCategory") + "</th><th>" + t("thNote") + "</th><th></th></tr></thead><tbody>" + rows + "</tbody>" : "";
		$("bm-chart").innerHTML = list.length > 1 ? chart(list) : (list.length ? '<p class="tu-note">' + t("chartMore") + "</p>" : "");
		$("bm-csv").disabled = $("bm-link-all").disabled = !list.length;
	}
	$("bm-table").addEventListener("click", function (e) {
		var b = e.target.closest(".bm-del"); if (!b) return;
		var snap = st.history.slice(); st.history = st.history.filter(function (x) { return !(x.d === b.dataset.d && (x.n || "") === b.dataset.n); }); save(); renderHistory();
		notice(t("entryDeleted") + ' <button type="button" class="tu-chip" id="bm-undo">' + t("undo") + "</button>"); $("bm-undo").onclick = function () { st.history = snap; save(); renderHistory(); notice(""); };
	});
	function chart(list) {
		var W = 640, H = 240, L = 40, R = 14, T = 12, B = 30, bm = list.map(function (e) { return BM.bmi(e.kg, e.cm); });
		var lo = Math.min(15, Math.floor(Math.min.apply(null, bm)) - 1), hi = Math.max(32, Math.ceil(Math.max.apply(null, bm)) + 1);
		var t0 = Date.parse(list[0].d), t1 = Date.parse(list[list.length - 1].d) || t0 + 1; if (t1 === t0) t1 = t0 + 864e5;
		var X = function (d) { return L + (Date.parse(d) - t0) / (t1 - t0) * (W - L - R); }, Y = function (v) { return T + (hi - v) / (hi - lo) * (H - T - B); };
		var cuts = BANDS[st.scale] || BANDS.who, cls = ["under", "normal", "over", "obese"], edges = [lo].concat(cuts.filter(function (c) { return c > lo && c < hi; }), [hi]), s = "";
		var allCuts = [lo].concat(cuts, [hi]);
		for (var i = 0; i < 4; i++) { var a = Math.max(lo, allCuts[i]), z = Math.min(hi, allCuts[i + 1]); if (z > a) s += '<rect class="bm-cb bm-cb--' + cls[i] + '" x="' + L + '" y="' + Y(z) + '" width="' + (W - L - R) + '" height="' + (Y(a) - Y(z)) + '"/>'; }
		for (var g = Math.ceil(lo / 5) * 5; g <= hi; g += 5) s += '<text class="bm-ct" x="' + (L - 6) + '" y="' + (Y(g) + 4) + '" text-anchor="end">' + g + '</text><line class="bm-gl" x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(g) + '" y2="' + Y(g) + '"/>';
		var pts = list.map(function (e, i) { return X(e.d) + "," + Y(bm[i]); });
		s += '<polyline class="bm-line" points="' + pts.join(" ") + '"/>';
		list.forEach(function (e, i) { s += '<circle class="bm-dot" cx="' + X(e.d) + '" cy="' + Y(bm[i]) + '" r="4"><title>' + esc(t("dotTitle", { d: dt(e.d), b: fx(bm[i], 1), w: wt(e.kg) })) + '</title></circle>'; });
		s += '<text class="bm-ct" x="' + L + '" y="' + (H - 8) + '">' + esc(dt(list[0].d)) + '</text><text class="bm-ct" x="' + (W - R) + '" y="' + (H - 8) + '" text-anchor="end">' + esc(dt(list[list.length - 1].d)) + "</text>";
		return '<svg viewBox="0 0 ' + W + " " + H + '" preserveAspectRatio="xMidYMid meet" role="presentation">' + s + "</svg>";
	}
	$("bm-csv").onclick = function () { var l = [t("csvHeader")]; BM.sortEntries(st.history).forEach(function (e) { l.push([e.d, tr(e.kg, 2), tr(e.cm, 1), fx(BM.bmi(e.kg, e.cm), 1), e.n].join("\t")); }); copy(l.join("\n"), t("csvCopied")); };

	/* ---------- links ---------- */
	function shareUrl(withHistory) { return location.origin + PATH + "?" + (withHistory ? "s=" + BM.encode(st) : "kg=" + encodeURIComponent(BM.trim(BM.num(st.kg), 2)) + "&cm=" + encodeURIComponent(BM.trim(BM.num(st.cm), 1)) + (st.scale !== "who" ? "&scale=" + st.scale : "")); }
	// "Share your result" in the Comments box (main_js/mes-comments.js) asks the page for its share link
	window.MESShareLink = function () { return BM.num(st.kg) > 0 && BM.num(st.cm) > 0 ? { url: shareUrl(false), text: "My BMI:" } : null; };
	$("bm-link").onclick = function () { copy(shareUrl(false), t("linkCopied"), this); };
	$("bm-link-top").onclick = function () { copy(shareUrl(false), t("linkCopied"), this); };
	$("bm-link-all").onclick = function () { copy(shareUrl(true), t("linkCopiedAll"), this); };
	document.querySelector("#bm .bm-print").onclick = function () { window.print(); };

	function loadOld(id) {
		notice(t("loadingOld"));
		var f = window.fetch ? window.fetch("/api/share?calc=bmi&id=" + encodeURIComponent(id)).then(function (r) { if (!r.ok) throw new Error("http " + r.status); return r.json(); }) : Promise.reject(new Error("no fetch"));
		return f.then(function (d) { var o = BM.fromOldShare(d); if (!o) throw new Error("bad"); st.kg = o.kg; st.cm = o.cm; fillOthers(); save(); update(); notice(""); history.replaceState(null, "", "/bmicalculator"); toast(t("sharedLoaded")); })
			.catch(function () { notice(t("oldFailed")); });
	}

	/* ---------- init ---------- */
	load();
	var q = new URLSearchParams(location.search), m = location.pathname.match(/^\/bmicalculator\/s\/([A-Za-z0-9]+)\/?$/);
	if (q.get("s")) { var d = BM.decode(q.get("s")); if (d) { st.kg = d.kg; st.cm = d.cm; st.scale = okScale(d.scale) || "who"; var have = {}; st.history.forEach(function (e) { have[e.d + "|" + e.n + "|" + e.kg] = 1; }); d.history.forEach(function (e) { if (!have[e.d + "|" + e.n + "|" + e.kg]) st.history.push(e); }); st.history = BM.sortEntries(st.history); notice(t("openedShared")); } else notice(t("linkUnreadable")); history.replaceState(null, "", location.pathname); }
	else if (q.get("kg") || q.get("cm") || q.get("lb") || q.get("ft") || q.get("in")) {
		if (q.get("kg") || q.get("cm")) { st.kg = String(BM.num(q.get("kg")) || ""); st.cm = String(BM.num(q.get("cm")) || ""); }
		else { var lb = BM.num(q.get("lb")), ft = BM.num(q.get("ft")), inch = BM.num(q.get("in")); st.kg = lb > 0 ? String(Math.round(BM.lbToKg(lb) * 1000) / 1000) : ""; st.cm = ((ft || 0) * 12 + (inch || 0)) > 0 ? String(Math.round(BM.ftInToCm(ft, inch) * 100) / 100) : ""; }
		if (okScale(q.get("scale"))) st.scale = okScale(q.get("scale")); history.replaceState(null, "", location.pathname);
	}
	$("bm-scale").value = st.scale; showUnits(); showOpts(); fillOthers(); save(); update();
	if (EN_PAGE && window.BMTrack) (function () {
		var card = $("bm-hist-card"), host = document.createElement("div"); card.hidden = false; card.querySelector("h2").textContent = "BMI tracker"; card.querySelector(".tu-card").hidden = true; host.id = "bm-track"; card.appendChild(host);
		track = window.BMTrack.mount(host, { st: st, page: "calc", save: function () { save(); return !memOnly; }, onEntry: function () { fillOthers(); save(); update(); }, link: function (b) { copy(shareUrl(true), t("linkCopiedAll"), b); } });
	})();
	if (m && !q.get("s")) loadOld(m[1]);
	/* ---------- ask in words: "I'm 5 foot 10 and 180 pounds" / "mido 1,75 m y peso 70 kilos" (every language page; main_js/mes-ask.js is loaded here, never in the app) ---------- */
	if (!window.Capacitor) (function () {
		var lang = root.getAttribute("data-lang") || "en";
		function go() {
			if (!window.MESAsk || !MESAsk.bmi || !MESAsk.box || !MESAsk.text) return;
			var X = MESAsk.text("bmi", lang);
			MESAsk.box({
				before: $("bm-setup"), id: "bm-ask", lang: lang, label: X.label, attrs: { "data-dash": "top" },
				placeholder: X.ph, examples: X.ex, hint: X.hint,
				parse: function (t) { return MESAsk.bmi(t, lang); },
				preview: function (r) {   // no words: units and numbers in this page's own number style
					var b = [];
					if (r.cm != null) { if (r.imperial) { var ti = r.cm / 2.54, ft = Math.floor(ti / 12 + 1e-9); b.push("&#8597; <b>" + ft + " ft " + tr(ti - ft * 12, 1) + " in</b>"); } else b.push("&#8597; <b>" + tr(r.cm, 1) + " cm</b>"); }
					if (r.kg != null) b.push("&#9878; <b>" + (r.imperial ? tr(r.kg / 0.45359237, 1) + " lb" : tr(r.kg, 1) + " kg") + "</b>");
					return b.join(" &middot; ");
				},
				fill: function (r) {
					if (r.kg != null) st.kg = String(r.kg); if (r.cm != null) st.cm = String(r.cm);
					fillOthers(); save(); update();
					var v = ($("bm-hero").querySelector(".tu-stat__value") || {}).textContent || "";
					return r.kg == null ? X.noW : r.cm == null ? X.noH : "&#10003; " + X.done.replace("{v}", esc(v));
				}
			});
		}
		if (window.MESAsk && MESAsk.text) go(); else { var sc = document.createElement("script"); sc.src = "/main_js/mes-ask.js?v=6"; sc.onload = go; document.head.appendChild(sc); }
	})();
	// the reference table
	(function () { var ref = $("bm-ref"); if (!ref) return;
		var rg = function (a, b) { return tr(a, 1) + " &ndash; " + tr(b, 1); }, ov = function (n) { return t("refAndOver", { n: tr(n, 1) }); };
		var h = "<thead><tr><th>" + t("refCategory") + "</th><th>" + t("refWho") + "</th><th>" + t("refAsian") + "</th></tr></thead><tbody>"; [["Severe thinness", "&lt; 16", "&lt; 16"], ["Moderate thinness", rg(16, 16.9), rg(16, 16.9)], ["Mild thinness", rg(17, 18.4), rg(17, 18.4)], ["Normal weight", rg(18.5, 24.9), rg(18.5, 22.9)], ["Overweight", rg(25, 29.9), rg(23, 27.4)], ["Obese", ov(30), ov(27.5)]].forEach(function (r) { h += "<tr><td>" + esc(catName(r[0])) + "</td><td>" + r[1] + "</td><td>" + r[2] + "</td></tr>"; }); ref.innerHTML = h + "</tbody>"; var nt = document.createElement("p"); nt.className = "tu-note"; nt.textContent = t("refClasses"); ref.parentNode.insertAdjacentElement("afterend", nt);
		if (HAS_INDIA) {      // the India guideline has its own bands (one underweight band, obese from 25), so it gets its own small table
			var w = document.createElement("div"), ih = "<caption>" + t("refIndia") + "</caption><thead><tr><th>" + t("refCategory") + "</th><th>BMI</th></tr></thead><tbody>";
			[["Underweight", "&lt; " + tr(18, 1)], ["Normal weight", rg(18, 22.9)], ["Overweight", rg(23, 24.9)], ["Obese", ov(25)]].forEach(function (r) { ih += "<tr><td>" + esc(catName(r[0])) + "</td><td>" + r[1] + "</td></tr>"; });
			w.className = "tu-table-wrap"; w.innerHTML = '<table class="tu-table bm-ref-india" id="bm-ref-india">' + ih + "</tbody></table>"; nt.insertAdjacentElement("afterend", w);
		}
	})();
	window.addEventListener("storage", function (e) { if ((e.key !== KEY && e.key !== PKEY) || (document.activeElement && root.contains(document.activeElement) && /INPUT|SELECT/.test(document.activeElement.tagName))) return; try { var s = JSON.parse(e.newValue); if (s) { load(); $("bm-scale").value = st.scale; showUnits(); showOpts(); fillOthers(); update(); } } catch (x) {} });
})();
