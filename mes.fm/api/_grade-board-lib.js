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
