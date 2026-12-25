/* The sums of the Progress page (pure, tested by test-typing.mjs). A result: {kind: "type" | "listen" | "speak", ts, wpm, acc, secs, name} */
(function (root) {
	"use strict";
	var DIFF = { beginner: "beginner", easy: "easy", medium: "medium", hard: "hard", expert: "expert" }, cap = function (s) { return String(s).charAt(0).toUpperCase() + String(s).slice(1); };
	function num(v) { return typeof v === "number" && isFinite(v); }
	/* the three tests keep their own lists; here they become one */
	function gather(type, listen, speak) {
		var out = [];
		(type || []).forEach(function (h) {
			var f = String(h.f || ""), more = [["capitals", 0], ["punctuation", 1], ["numbers", 2], ["stop on error", 3], ["no backspace", 4]].filter(function (x) { return f.charAt(x[1]) === "1" && !(h.diff === "expert" && x[1] < 3); }).map(function (x) { return x[0]; });
			var n = h.mode === "time" ? h.len + " seconds" : h.mode === "words" ? h.len + " words" : h.mode === "passage" ? cap(h.len) + " passage" : "Your text";
			if (h.mode === "time" || h.mode === "words") n += ", " + (DIFF[h.diff] || h.diff) + (more.length ? ", " + more.join(" + ") : "");
			if (f.charAt(5) === "1") n = "Weak-key practice";
			out.push({ kind: "type", ts: h.ts, wpm: h.wpm, acc: h.acc, secs: num(h.secs) ? h.secs : 0, name: n });
		});
		(listen || []).forEach(function (h) { var n = h.src === "passage" ? cap(h.len) + " passage" : h.src === "words" ? h.len + " random words" : "Your text"; n += " at " + h.pace + " WPM" + (h.wait ? ", wait for me" : "") + (h.caps ? ", captions" : "") + (h.strict ? ", strict" : ""); out.push({ kind: "listen", ts: h.ts, wpm: h.wpm, acc: h.acc, secs: num(h.secs) ? h.secs : 0, name: n }); });
		(speak || []).forEach(function (h) { out.push({ kind: "speak", ts: h.ts, wpm: h.wpm, acc: h.acc, secs: num(h.secs) ? h.secs : 0, name: cap(h.len) + " passage" + (h.strict ? ", strict" : "") }); });
		return out.filter(function (x) { return num(x.ts) && num(x.wpm) && num(x.acc); }).sort(function (a, b) { return a.ts - b.ts; });
	}
	function day(ts) { var d = new Date(ts); return d.getFullYear() * 372 + d.getMonth() * 31 + d.getDate(); }
	/* days in a row with at least one test, ending today or yesterday */
	function streak(list, now) {
		var days = {}, d = new Date(now), n = 0; list.forEach(function (x) { days[day(x.ts)] = 1; });
		if (!days[day(+d)]) d.setDate(d.getDate() - 1);
		while (days[day(+d)]) { n++; d.setDate(d.getDate() - 1); }
		return n;
	}
	function mean(a) { return a.length ? a.reduce(function (s, x) { return s + x; }, 0) / a.length : 0; }
	function sums(list, now) {
		var w = list.map(function (x) { return x.wpm; }), last = w.slice(-10), first = w.slice(0, 10);
		return { n: list.length, best: fair(list).reduce(function (m, x) { return Math.max(m, x.wpm); }, 0), last10: mean(last), acc10: mean(list.slice(-10).map(function (x) { return x.acc; })), gain: w.length >= 20 ? mean(last) - mean(first) : null, secs: list.reduce(function (s, x) { return s + x.secs; }, 0), streak: streak(list, now), today: list.filter(function (x) { return day(x.ts) === day(now); }).length };
	}
	/* the average of this result and up to n - 1 before it: the line through the points */
	function trend(values, n) { return values.map(function (v, i) { return mean(values.slice(Math.max(0, i - n + 1), i + 1)); }); }
	/* fast but mostly wrong is no record: 70 % and better counts, unless there is nothing else */
	function fair(list) { var g = list.filter(function (x) { return x.acc >= 70; }); return g.length ? g : list; }
	function bests(list) { var b = {}; fair(list).forEach(function (x) { var k = x.kind + "|" + x.name; if (!b[k] || x.wpm > b[k].wpm) b[k] = x; }); return Object.keys(b).map(function (k) { return b[k]; }).sort(function (a, c) { return c.wpm - a.wpm; }); }
	/* letters that go wrong most (at least 12 presses), from the Typing Test's own key counts {letter: {a: tries, m: wrong, ms, n}} */
	function weak(keys, n) {
		var l = {}; Object.keys(keys || {}).forEach(function (k) { var c = k.toLowerCase(), o = keys[k]; if (!/^[a-z]$/.test(c) || !o) return; l[c] = l[c] || { a: 0, m: 0 }; l[c].a += o.a || 0; l[c].m += o.m || 0; });
		return Object.keys(l).filter(function (c) { return l[c].a >= 12 && l[c].m > 1; }).map(function (c) { return { c: c, bad: 100 * l[c].m / l[c].a, n: l[c].a }; }).sort(function (a, b) { return b.bad - a.bad; }).slice(0, n);
	}
	function letters(keys) { var l = {}; Object.keys(keys || {}).forEach(function (k) { var c = k.toLowerCase(), o = keys[k]; if (!/^[a-z]$/.test(c) || !o) return; l[c] = l[c] || { a: 0, m: 0 }; l[c].a += o.a || 0; l[c].m += o.m || 0; }); return l; }
	/* a round step for the scale of the chart */
	function scale(lo, hi, want) { var r = Math.max(1, hi - lo) / want, s = [1, 2, 5, 10, 20, 25, 50, 100, 200].filter(function (x) { return x >= r; })[0] || 500, a = Math.max(0, Math.floor(lo / s) * s), b = Math.ceil(hi / s) * s; if (b === a) b = a + s; var t = []; for (var v = a; v <= b + 1e-9; v += s) t.push(v); return t; }
	function time(s) { s = Math.round(s); return s < 60 ? s + " s" : s < 3600 ? Math.round(s / 60) + " min" : Math.floor(s / 3600) + " h " + Math.round(s % 3600 / 60) + " min"; }
	function csv(list) { return ["date,test,kind,wpm,accuracy,seconds"].concat(list.map(function (x) { return [new Date(x.ts).toISOString(), x.kind, '"' + x.name.replace(/"/g, '""') + '"', x.wpm, x.acc, x.secs || ""].join(","); })).join("\n") + "\n"; }
	var TP = { gather: gather, streak: streak, sums: sums, trend: trend, bests: bests, weak: weak, letters: letters, scale: scale, time: time, csv: csv, day: day };
	if (typeof module !== "undefined" && module.exports) module.exports = TP; else root.TP = TP;
})(this);
