/* MES Time Calculator maths (global TC; node: require('./tool_apps_src/time-calculator/lib.js')). Pure: durations are whole or
 * fractional seconds, times of day are seconds after midnight, dates are "YYYY-MM-DD" read as plain calendar days (no time zone,
 * so a daylight-saving change is not counted: said on the page).
 */
(function (root) {
	"use strict";
	var TC = {};
	function pad(n) { return (n < 10 ? "0" : "") + n; }
	function num(s) {
		if (typeof s === "number") return s;
		var t = String(s == null ? "" : s).trim().replace(/\s/g, "");
		if (!t) return NaN;
		if (/^-?\d+,\d+$/.test(t)) t = t.replace(",", ".");
		t = t.replace(/,/g, "");
		return /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t) ? parseFloat(t) : NaN;
	}
	TC.num = num;

	var UNIT = { d: 86400, day: 86400, days: 86400, w: 604800, wk: 604800, week: 604800, weeks: 604800,
		h: 3600, hr: 3600, hrs: 3600, hour: 3600, hours: 3600,
		m: 60, min: 60, mins: 60, minute: 60, minutes: 60,
		s: 1, sec: 1, secs: 1, second: 1, seconds: 1, ms: 0.001 };
	/* "1:30" (h:mm), "1:30:15", "1h 30m", "1h30", "90 min", "1.5 h", "2 hours and 15 minutes", "-0:45", "45s"; a bare number is read in
	 * bareUnit ("h" by default, "m" or "s" allowed). Returns seconds, or null when the text is not a duration. */
	TC.parseDuration = function (text, bareUnit) {
		var t = String(text == null ? "" : text).trim().toLowerCase();
		if (!t) return null;
		var sign = 1;
		if (/^[-−]/.test(t)) { sign = -1; t = t.replace(/^[-−]\s*/, ""); } else if (/^\+/.test(t)) t = t.slice(1).trim();
		var m = /^(\d+):([0-5]?\d)(?::([0-5]?\d(?:\.\d+)?))?$/.exec(t);
		if (m) return sign * (+m[1] * 3600 + +m[2] * 60 + (m[3] ? +m[3] : 0));
		m = /^(\d+)h(\d{1,2})$/.exec(t.replace(/\s/g, ""));  // "1h30"
		if (m && +m[2] < 60) return sign * (+m[1] * 3600 + +m[2] * 60);
		var bare = /\s/.test(t) ? NaN : num(t);
		if (!isNaN(bare)) return sign * bare * (UNIT[bareUnit || "h"] || 3600);
		var s = t.replace(/,/g, " ").replace(/\band\b/g, " ").replace(/(\d)\s+(?=[a-z])/g, "$1"), total = 0, any = false, re = /(\d+(?:\.\d+)?|\.\d+)([a-z]+)/g, x, rest = s;
		while ((x = re.exec(s))) {
			var u = UNIT[x[2]]; if (u == null) return null;
			total += parseFloat(x[1]) * u; any = true; rest = rest.replace(x[0], "");
		}
		if (!any || rest.trim()) return null;
		return sign * total;
	};
	// "18:30" / "6:30 pm" / "noon" -> seconds after midnight, or null
	TC.parseClock = function (text) {
		var t = String(text == null ? "" : text).trim().toLowerCase().replace(/\s+/g, " ");
		if (!t) return null;
		if (/^(noon|midday)$/.test(t)) return 43200;
		if (t === "midnight") return 0;
		var m = /^(\d{1,2})(?:[:.h]?(\d{2}))?(?:[:.](\d{2}))?\s*(a|p|am|pm|a\.m\.|p\.m\.)?$/.exec(t);
		if (!m) { var c = /^(\d{3,4})\s*(a|p|am|pm)?$/.exec(t); if (c) { var q = c[1].length === 3 ? "0" + c[1] : c[1]; m = [t, q.slice(0, 2), q.slice(2), null, c[2]]; } }
		if (!m) return null;
		var h = +m[1], mi = m[2] ? +m[2] : 0, se = m[3] ? +m[3] : 0, ap = m[4] ? m[4].charAt(0) : "";
		if (mi > 59 || se > 59) return null;
		if (ap) { if (h < 1 || h > 12) return null; h = h % 12 + (ap === "p" ? 12 : 0); } else if (h > 23) return null;
		return h * 3600 + mi * 60 + se;
	};
	// "2026-10-23" -> day number (days since 1970-01-01), or null
	TC.dayNum = function (s) {
		var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || "").trim()); if (!m) return null;
		var ms = Date.UTC(+m[1], +m[2] - 1, +m[3]), d = new Date(ms);
		if (d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return null;
		return Math.round(ms / 86400000);
	};
	TC.dayStr = function (n) { var d = new Date(n * 86400000); return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate()); };

	/* time between start and end (seconds of the day). With dates, the real span; without, an end before the start means the next day.
	 * breakSec is taken off. Returns {sec, gross, overnight, days, error}. */
	TC.between = function (start, end, opt) {
		opt = opt || {};
		var r = { sec: 0, gross: 0, overnight: false, days: 0, error: "" };
		if (start == null || end == null) { r.error = "need"; return r; }
		var sd = opt.startDate != null ? opt.startDate : null, ed = opt.endDate != null ? opt.endDate : null;
		var g;
		if (sd != null || ed != null) {
			if (sd == null) sd = ed; if (ed == null) ed = sd;
			g = (ed - sd) * 86400 + end - start;
			r.days = ed - sd;
			if (g < 0) { r.error = "before"; return r; }
		} else {
			g = end - start;
			if (g < 0) { g += 86400; r.overnight = true; }
			if (g === 0 && opt.fullDay) g = 86400;
		}
		r.gross = g;
		var b = Math.max(0, opt.breakSec || 0);
		if (b > g) { r.error = "break"; return r; }
		r.sec = g - b;
		return r;
	};
	// time of day + delta -> {clock (seconds of day), days (day offset, may be negative)}
	TC.addClock = function (clock, delta) {
		var t = clock + delta, days = Math.floor(t / 86400);
		return { clock: t - days * 86400, days: days };
	};

	/* formatting */
	// seconds -> "4:06:15" (withSec) or "4:06" (rounded to the minute); negative keeps a minus sign
	TC.hms = function (sec, withSec) {
		if (sec == null || isNaN(sec)) return "";
		var neg = sec < 0, a = Math.abs(sec);
		a = withSec ? Math.round(a) : Math.round(a / 60) * 60;
		var h = Math.floor(a / 3600), m = Math.floor(a % 3600 / 60), s = a % 60;
		return (neg && a ? "-" : "") + h + ":" + pad(m) + (withSec ? ":" + pad(s) : "");
	};
	// seconds -> "2 h 15 min" (words), seconds shown only when there are some
	TC.words = function (sec) {
		if (sec == null || isNaN(sec)) return "";
		var neg = sec < 0, a = Math.round(Math.abs(sec)), d = Math.floor(a / 86400), h = Math.floor(a % 86400 / 3600), m = Math.floor(a % 3600 / 60), s = a % 60, p = [];
		if (d) p.push(d + (d === 1 ? " day" : " days"));
		if (h) p.push(h + " h"); if (m) p.push(m + " min"); if (s) p.push(s + " s");
		return (neg && a ? "minus " : "") + (p.length ? p.join(" ") : "0 min");
	};
	// round half away from zero to dp decimals
	TC.round = function (x, dp) { var f = Math.pow(10, dp || 0), v = Math.round(Math.abs(x) * f + 1e-9) / f; return x < 0 ? -v : v; };
	TC.decimalHours = function (sec, dp) { return TC.round(sec / 3600, dp == null ? 2 : dp); };
	TC.fixed = function (x, dp) {
		var v = TC.round(x, dp).toFixed(dp);
		var parts = v.split("."); parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",");
		return parts.join(".");
	};
	// trims trailing zeros: 7.50 -> "7.5"
	TC.trim = function (x, dp) { return String(TC.round(x, dp == null ? 4 : dp)); };
	// seconds of the day -> "18:05" or "6:05 PM" (+ seconds)
	TC.clock = function (sec, h24, withSec) {
		var a = Math.round(sec) % 86400; if (a < 0) a += 86400;
		var h = Math.floor(a / 3600), m = Math.floor(a % 3600 / 60), s = a % 60, ss = withSec ? ":" + pad(s) : "";
		return h24 ? pad(h) + ":" + pad(m) + ss : (h % 12 || 12) + ":" + pad(m) + ss + (h < 12 ? " AM" : " PM");
	};
	TC.hhmm = function (sec) { var a = Math.round(sec) % 86400; if (a < 0) a += 86400; return pad(Math.floor(a / 3600)) + ":" + pad(Math.floor(a % 3600 / 60)); };
	// round seconds to the nearest step (minutes); 0 = no rounding
	TC.roundTo = function (sec, stepMin) { if (!stepMin) return sec; var q = stepMin * 60; return Math.round(sec / q) * q; };

	/* convert: one value in any unit -> all forms */
	TC.convert = function (sec) {
		return { hms: TC.hms(sec, true), hm: TC.hms(sec, false), hours: sec / 3600, minutes: sec / 60, seconds: sec, days: sec / 86400, words: TC.words(sec) };
	};

	/* timesheet: rows [{in, out, brk (seconds), date?}] (in / out seconds of the day, null = empty row).
	 * opt: {dayOT: hours (0 = off), weekOT: hours (0 = off), rate, otMult (1.5), round: minutes}. Daily overtime first, then weekly
	 * overtime from the remaining regular hours over the weekly limit (counted in row order). */
	TC.timesheet = function (rows, opt) {
		opt = opt || {};
		var dayLim = opt.dayOT > 0 ? opt.dayOT * 3600 : 0, weekLim = opt.weekOT > 0 ? opt.weekOT * 3600 : 0, mult = opt.otMult > 0 ? opt.otMult : 1.5;
		var out = { rows: [], total: 0, regular: 0, ot: 0, brk: 0, days: 0, errors: 0, pay: null, regPay: null, otPay: null };
		var regRun = 0;
		rows.forEach(function (r) {
			var o = { worked: 0, regular: 0, ot: 0, overnight: false, error: "", empty: false };
			if (r.in == null && r.out == null) { o.empty = true; out.rows.push(o); return; }
			if (r.in == null || r.out == null) { o.error = "need"; out.errors++; out.rows.push(o); return; }
			var b = TC.between(r.in, r.out, { breakSec: r.brk || 0 });
			if (b.error) { o.error = b.error; out.errors++; out.rows.push(o); return; }
			var w = TC.roundTo(b.sec, opt.round || 0);
			o.worked = w; o.overnight = b.overnight;
			var reg = w, ot = 0;
			if (dayLim && reg > dayLim) { ot = reg - dayLim; reg = dayLim; }
			if (weekLim) {
				if (regRun >= weekLim) { ot += reg; reg = 0; }
				else if (regRun + reg > weekLim) { var x = regRun + reg - weekLim; ot += x; reg -= x; }
			}
			regRun += reg;
			o.regular = reg; o.ot = ot;
			out.total += w; out.regular += reg; out.ot += ot; out.brk += r.brk || 0; out.days++;
			out.rows.push(o);
		});
		if (opt.rate > 0) {
			out.regPay = TC.round(out.regular / 3600 * opt.rate, 2);
			out.otPay = TC.round(out.ot / 3600 * opt.rate * mult, 2);
			out.pay = TC.round(out.regPay + out.otPay, 2);
		}
		return out;
	};

	/* ---------- "Type it in words" (no AI service): TC.ask(text, {mode, pref, now, h24}) ----------
	 * Understands "3:34 - 1:23", "subtract 40:22 from 50:22", "add 1:15 to 2:50", "1h 20m + 45m", "2:30:15 + 0:45:50",
	 * "how long from 9:15 am to 5:40 pm", "time between 8:30 and 17:05", "3:45 x 4", "90 minutes in hours", "1:30 pm + 2 hours 15 min".
	 * A two-part a:bb duration is h:mm or m:ss: opt.mode forces one ("hm" | "ms"); otherwise m:ss when a part before the colon is 24+ or a
	 * three-part time sits beside it, else opt.pref (the visitor's last choice), else h:mm. res.colon = there was such a token (show the switch).
	 * Returns {ok, kind: between|clock|dur|list|convert, fill: {tab, ...}, answer, sub, read: [notes], mode, colon} or {ok:false, error}. */
	var CONV_U = { hours: "h", hour: "h", hrs: "h", hr: "h", h: "h", "decimal hours": "h", decimal: "h", minutes: "m", minute: "m", mins: "m", min: "m", m: "m",
		seconds: "s", second: "s", secs: "s", sec: "s", s: "s", days: "d", day: "d", weeks: "w", week: "w", "h:mm": "hm", "hh:mm": "hm", "hours and minutes": "hm",
		"h:mm:ss": "hms", "hh:mm:ss": "hms", "hours minutes and seconds": "hms", "m:ss": "ms", "mm:ss": "ms", "minutes and seconds": "ms" };
	var CONV_RE = Object.keys(CONV_U).sort(function (a, b) { return b.length - a.length; }).map(function (k) { return k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }).join("|");
	var UNIT_RANK = { s: 1, m: 2, h: 3 };
	function isClockText(s) { return /\b(am|pm|a\.m\.|p\.m\.|noon|midday|midnight|now)\b|\d\s*[ap]m?$|\d[ap]\b/.test(s); }
	function clockOf(s, now) { s = s.trim(); if (s === "now") return now; return TC.parseClock(s.replace(/\./g, "").replace(/\s+/g, " ")); }
	// smallest unit a duration term is written in (for reading a bare number), or "" for a bare number
	function termUnit(s, mode) {
		if (/^\d+:\d{1,2}:\d{1,2}/.test(s)) return "s";
		if (/^\d+:\d{1,2}$/.test(s)) return mode === "ms" ? "s" : "m";
		var u = "", re = /(\d)\s*([a-z]+)/g, x;
		while ((x = re.exec(s))) { var v = UNIT[x[2]]; var k = v >= 3600 ? "h" : v >= 60 ? "m" : "s"; if (!u || UNIT_RANK[k] < UNIT_RANK[u]) u = k; }
		return u;
	}
	function termDur(s, mode, bare) {
		s = s.trim(); var sign = 1;
		if (/^[-−]/.test(s)) { sign = -1; s = s.replace(/^[-−]\s*/, ""); }
		var m = /^(\d+):(\d{1,2})$/.exec(s);
		if (m) { if (+m[2] > 59) return null; return sign * (mode === "ms" ? +m[1] * 60 + +m[2] : +m[1] * 3600 + +m[2] * 60); }
		m = /^(\d+):(\d{1,2}):(\d{1,2}(?:\.\d+)?)$/.exec(s);
		if (m) { if (+m[2] > 59 || +m[3] >= 60) return null; return sign * (+m[1] * 3600 + +m[2] * 60 + +m[3]); }
		var n = num(s); if (!isNaN(n)) return sign * n * (UNIT[bare] || 3600);
		var d = TC.parseDuration(s, "h"); return d == null ? null : sign * d;
	}
	var UNAME = { h: "hours", m: "minutes", s: "seconds" };
	// a duration as the answer: m:ss mode -> "10:00" (minutes:seconds) below an hour, else h:mm(:ss)
	TC.askDur = function (sec, mode) {
		var neg = sec < 0, a = Math.round(Math.abs(sec)), str;
		if (mode === "ms" && a < 3600) str = Math.floor(a / 60) + ":" + pad(a % 60);
		else str = TC.hms(a, a % 60 !== 0);
		return (neg && a ? "-" : "") + str;
	};
	function full(sec) { return TC.hms(sec, true); }
	function trimN(x) { var p = String(TC.round(x, 4)).split("."); p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ","); return p.join("."); }
	TC.ask = function (text, opt) {
		opt = opt || {};
		var raw = String(text == null ? "" : text), t = raw.toLowerCase().replace(/[−–—]/g, "-").replace(/[×✕]/g, "x").replace(/÷/g, "/").replace(/\s+/g, " ").trim();
		t = t.replace(/^(?:what(?:'s| is)|how much is|calculate|compute|work out|find|please)\s+/, "").replace(/\s*(?:\?|=|\.)+$/, "").trim();
		if (!t) return { ok: false, error: "" };
		var now = opt.now != null ? opt.now : (function () { var d = new Date(); return d.getHours() * 3600 + d.getMinutes() * 60; })();
		var read = [], hint = /\b(m:ss|mm:ss|minutes?\s*:\s*seconds?|timestamps?)\b/.test(t) ? "ms" : /\b(h:mm|hh:mm|hours?\s*:\s*minutes?)\b/.test(t) ? "hm" : "";
		function pickMode(tokens) {
			var c2 = tokens.filter(function (s) { return /^-?\d+:\d{1,2}$/.test(s.trim()); });
			var colon = c2.length > 0, mode;
			if (opt.mode === "ms" || opt.mode === "hm") mode = opt.mode;
			else if (hint) mode = hint;
			else if (tokens.some(function (s) { return /^-?\d+:\d{1,2}:\d/.test(s.trim()); }) || c2.some(function (s) { return +/\d+/.exec(s)[0] >= 24; })) mode = "ms";
			else mode = opt.pref === "ms" ? "ms" : "hm";
			return { mode: mode, colon: colon };
		}
		function result(o, pm) { o.ok = true; o.read = read; o.mode = pm.mode; o.colon = pm.colon; return o; }
		function clockStr(c) { return TC.clock(c, !!opt.h24, c % 60 !== 0); }
		function hhmm(c) { return TC.hhmm(c) + (c % 60 ? ":" + pad(c % 60) : ""); }
		function between(a, b, brkTxt) {
			var s = clockOf(a, now), e = clockOf(b, now);
			if (s == null || e == null) return null;
			// "9 to 5": no am / pm anywhere and the end would wrap: read the end as PM
			if (!/[ap]\.?m?\b|noon|midnight|now/.test(a + " " + b) && e < s && e < 13 * 3600 && e + 43200 > s && e + 43200 < 86400) { e += 43200; read.push(b.trim() + " read as " + TC.clock(e, false) + " (" + TC.clock(e, true) + ")"); }
			var brk = 0;
			if (brkTxt) { brk = TC.parseDuration(brkTxt, "m"); if (brk == null) return null; }
			var r = TC.between(s, e, { breakSec: brk });
			if (r.error) return { ok: false, error: "The break is longer than the time between them." };
			return result({ kind: "between", fill: { tab: "between", s: hhmm(s), e: hhmm(e), brk: brkTxt ? brkTxt.trim() : "" }, sec: r.sec,
				answer: TC.hms(r.sec, r.sec % 60 !== 0), sub: TC.words(r.sec) + " · " + TC.fixed(r.sec / 3600, 2) + " decimal hours" + (r.overnight ? " · ends the next day" : "") + (brk ? " · after a " + TC.words(brk) + " break" : ""),
				label: "From " + clockStr(s) + " to " + clockStr(e) }, { mode: "hm", colon: false });
		}
		// unpaid break: "..., with a 30 min break" / "minus 1 hour lunch"
		var brkTxt = "", bm = /[,;]?\s+(?:with|minus|less|and|-)\s+(?:an?\s+)?(.+?)\s+(?:unpaid\s+)?(?:break|lunch)$/.exec(t);
		if (bm && /^(?:.*\b)?(?:from|between)\b|\bto\b|\buntil\b/.test(t.slice(0, bm.index))) { brkTxt = bm[1]; t = t.slice(0, bm.index).trim(); }
		// convert: "90 minutes in hours", "convert 7.75 h to h:mm", "how many minutes in 2.5 hours"
		var cv = new RegExp("^(?:convert\\s+)?(.+?)\\s+(?:in|to|into|as)\\s+(?:decimal\\s+)?(" + CONV_RE + ")$").exec(t), src = "", tu = "";
		if (cv) { src = cv[1]; tu = CONV_U[cv[2]]; var cvWord = cv[2]; }
		else { cv = new RegExp("^how many (" + CONV_RE + ")\\s+(?:are |is )?(?:in|is|are|make)\\s+(.+)$").exec(t); if (cv) { src = cv[2]; tu = CONV_U[cv[1]]; cvWord = cv[1]; } }
		if (cv && !isClockText(src)) {
			var pmC = pickMode([src]), v = termDur(src, pmC.mode, "h");
			if (v != null) {
				var ans = tu === "h" ? trimN(v / 3600) + " hours" : tu === "m" ? trimN(v / 60) + " minutes" : tu === "s" ? trimN(v) + " seconds" : tu === "d" ? trimN(v / 86400) + " days" : tu === "w" ? trimN(v / 604800) + " weeks" :
					tu === "hm" ? TC.hms(v, false) : tu === "ms" ? TC.askDur(v, "ms") : full(v);
				var cvText = /^\d+:\d/.test(src.trim()) ? full(v) : src.trim();
				if (/^\d+(\.\d+)?$/.test(src.trim())) { cvText = src.trim() + " h"; read.push(src.trim() + " read as hours"); }
				return result({ kind: "convert", fill: { tab: "convert", cv: cvText, cvu: "h" }, sec: v, answer: ans, sub: TC.words(v) + " = " + full(v), label: src.trim() + " in " + cvWord }, pmC);
			}
		}
		t = t.replace(/\s*\((?:m:ss|mm:ss|h:mm|hh:mm|minutes:seconds|hours:minutes)\)$/, "").trim() || t;
		var clockFirst = false, m;
		// word forms -> an expression
		if ((m = /^(?:subtract|take|take away|minus|remove|deduct)\s+(.+?)\s+(?:away\s+)?(?:from|off(?: of)?)\s+(.+)$/.exec(t))) t = m[2] + " - " + m[1];
		else if ((m = /^(?:add|plus)\s+(.+?)\s+(?:to|onto)\s+(.+)$/.exec(t))) t = m[2] + " + " + m[1];
		else if ((m = /^(?:add|sum(?: of)?|total(?: of)?)\s+(.+?)\s+and\s+(.+)$/.exec(t))) t = m[1] + " + " + m[2];
		else if ((m = /^(?:multiply\s+)?(.+?)\s+(?:times|multiplied by)\s+(.+)$/.exec(t))) t = m[1] + " * " + m[2];
		else if ((m = /^(?:divide\s+)?(.+?)\s+(?:divided by|split into|over)\s+(.+)$/.exec(t))) t = m[1] + " / " + m[2];
		else if ((m = /^(.+?)\s+(after|before|later than|earlier than)\s+(.+)$/.exec(t)) && TC.parseDuration(m[1], "h") != null) { t = m[3] + (/after|later/.test(m[2]) ? " + " : " - ") + m[1]; clockFirst = true; }
		else if ((m = /^in\s+(.+)$/.exec(t)) && TC.parseDuration(m[1], "h") != null) t = "now + " + m[1];
		else if ((m = /^(.+?)\s+from now$/.exec(t))) t = "now + " + m[1];
		else if ((m = /^(.+?)\s+ago$/.exec(t))) t = "now - " + m[1];
		// between two times
		var diff = /^(?:the\s+)?difference\s+between\s+(.+?)\s+and\s+(.+)$/.exec(t);
		if (diff) {
			var bothClock = isClockText(diff[1]) || isClockText(diff[2]);
			if (!bothClock) { t = diff[1] + " - " + diff[2]; var abs = true; }
			else { var bd = between(diff[1], diff[2], brkTxt); if (bd) return bd; }
		}
		m = /^(?:.*?\b)?(?:from|between)\s+(.+?)\s+(?:to|and|until|till|through|-)\s+(.+)$/.exec(t) || /^(.+?)\s+(?:to|until|till)\s+(.+)$/.exec(t);
		if (m && !abs) {
			var pmB = pickMode([m[1], m[2]]);
			if (isClockText(m[1] + " " + m[2]) || pmB.mode === "hm" || /\b(from|between)\b/.test(t)) {
				var bt = between(m[1], m[2], brkTxt); if (bt) return bt;
			}
		}
		// an expression
		var e = t.replace(/\bplus\b/g, "+").replace(/\b(?:minus|less)\b/g, "-").replace(/\b(?:times|multiplied by)\b/g, "*").replace(/\b(?:divided by|over)\b/g, "/")
			.replace(/\s+x\s+/g, " * ").replace(/(\d)\s*x\s*(\d)/g, "$1 * $2");
		e = e.replace(/\s*([+*/])\s*/g, " $1 ").replace(/([^\s+*/-])\s*-\s*/g, "$1 - ").trim();
		var parts = e.split(/ ([+*/-]) /), terms = [], ops = [];
		for (var i = 0; i < parts.length; i++) { if (i % 2) ops.push(parts[i]); else terms.push(parts[i].trim()); }
		if (terms.some(function (x) { return !x; })) return { ok: false, error: "Something is missing around + − × ÷." };
		if (terms.length < 2) return { ok: false, error: "Try something like 3:34 - 1:23, 1h 20m + 45m, 9:15 am to 5:40 pm or 90 minutes in hours." };
		var isClk = terms.map(function (x, k) { return isClockText(x) || (k === 0 && clockFirst); });
		var nClk = isClk.filter(Boolean).length;
		// two times of day: a range ("9am - 5pm")
		if (nClk === 2 && terms.length === 2 && ops[0] === "-") { var rg = between(terms[0], terms[1], brkTxt); if (rg) return rg; }
		var durTerms = terms.filter(function (x, k) { return !isClk[k] && !(k > 0 && (ops[k - 1] === "*" || ops[k - 1] === "/") && !isNaN(num(x))); });
		var pm = pickMode(durTerms);
		// unit of a bare number: hours next to a time of day, else the smallest unit written in the other terms
		var small = "";
		durTerms.forEach(function (x) { var u = termUnit(x, pm.mode); if (u && (!small || UNIT_RANK[u] < UNIT_RANK[small])) small = u; });
		var bare = nClk ? "h" : small || (pm.mode === "ms" ? "m" : "h");
		durTerms.forEach(function (x) { if (/^-?\d+(\.\d+)?$/.test(x)) read.push(x + " read as " + UNAME[bare]); });
		if (nClk) {
			if (nClk > 1 || !isClk[0] || ops.some(function (o) { return o === "*" || o === "/"; })) return { ok: false, error: "Use one time of day plus or minus durations, e.g. 1:30 pm + 2 h 15 min." };
			var c0 = clockOf(terms[0], now);
			if (c0 == null) return { ok: false, error: "Could not read the time " + terms[0] + "." };
			var tot = 0;
			for (var j = 1; j < terms.length; j++) { var dv = termDur(terms[j], pm.mode, bare); if (dv == null) return { ok: false, error: "Could not read " + terms[j] + "." }; tot += ops[j - 1] === "-" ? -dv : dv; }
			if (terms[0].trim() === "now") read.push("now = " + clockStr(c0));
			var ac = TC.addClock(c0, tot), dayTxt = ac.days === 0 ? "the same day" : ac.days === 1 ? "the next day" : ac.days === -1 ? "the day before" : ac.days > 0 ? ac.days + " days later" : -ac.days + " days earlier";
			return result({ kind: "clock", fill: { tab: "add", t: hhmm(c0), op: tot < 0 ? "-" : "+", d: full(Math.abs(tot)) }, sec: ac.clock, answer: clockStr(ac.clock), sub: dayTxt + " · 24-hour " + TC.clock(ac.clock, true, ac.clock % 60 !== 0),
				label: clockStr(c0) + (tot < 0 ? " − " : " + ") + TC.words(Math.abs(tot)) }, pm);
		}
		var vals = [];
		for (var k = 0; k < terms.length; k++) {
			var numOk = k > 0 && (ops[k - 1] === "*" || ops[k - 1] === "/") && !isNaN(num(terms[k]));
			var vv = numOk ? num(terms[k]) : termDur(terms[k], pm.mode, bare);
			if (vv == null || isNaN(vv)) return { ok: false, error: "Could not read " + terms[k] + "." };
			vals.push({ v: vv, n: numOk });
		}
		var mul = ops.some(function (o) { return o === "*" || o === "/"; });
		if (mul) {
			if (terms.length !== 2) return { ok: false, error: "Use one × or ÷ at a time, e.g. 3:45 x 4." };
			var a = vals[0].v, b = vals[1], o = ops[0];
			if (o === "*" && !b.n) return { ok: false, error: "Multiply a duration by a plain number, e.g. 3:45 x 4." };
			if (o === "/" && b.v === 0) return { ok: false, error: "Cannot divide by zero." };
			if (o === "/" && !b.n) { var fits = a / b.v; return result({ kind: "dur", fill: { tab: "add", d1: full(a), op: "/", d2: full(b.v) }, sec: null, answer: trimN(fits) + " times", sub: TC.words(a) + " ÷ " + TC.words(b.v), label: "How many times it fits" }, pm); }
			var r2 = o === "*" ? a * b.v : a / b.v;
			return result({ kind: "dur", fill: { tab: "add", d1: full(a), op: o, d2: String(b.v) }, sec: r2, answer: TC.askDur(r2, pm.mode), sub: TC.words(r2) + " · " + TC.fixed(r2 / 3600, 2) + " decimal hours", label: TC.askDur(a, pm.mode) + (o === "*" ? " × " : " ÷ ") + trimN(b.v) }, pm);
		}
		var sum = vals[0].v;
		for (var q = 1; q < vals.length; q++) sum += ops[q - 1] === "-" ? -vals[q].v : vals[q].v;
		if (abs) sum = Math.abs(sum);
		var fill = vals.length === 2 ? { tab: "add", d1: full(vals[0].v), op: abs && vals[0].v < vals[1].v ? "-" : ops[0], d2: full(vals[1].v) } :
			{ tab: "add", list: vals.map(function (x, z) { return (z && ops[z - 1] === "-" ? "-" : "") + full(x.v); }).join("\n") };
		if (abs && vals[0].v < vals[1].v) { fill.d1 = full(vals[1].v); fill.d2 = full(vals[0].v); }
		return result({ kind: vals.length === 2 ? "dur" : "list", fill: fill, sec: sum, answer: TC.askDur(sum, pm.mode), sub: TC.words(sum) + " · " + TC.fixed(sum / 3600, 4).replace(/\.?0+$/, "") + " h · " + trimN(sum / 60) + " min",
			label: terms.map(function (x, z) { return (z ? (ops[z - 1] === "-" ? " − " : " + ") : "") + TC.askDur(vals[z].v, pm.mode); }).join("") }, pm);
	};

	if (typeof module !== "undefined" && module.exports) module.exports = TC; else root.TC = TC;
})(typeof window !== "undefined" ? window : globalThis);
