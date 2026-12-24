/* MESMetro: the pure part of mes.fm/metronome. When each click falls, tap tempo, time signatures, made click sounds. No browser needed.
   Times are seconds. The click list is worked out from the bar it belongs to (bar start + part of the bar), so nothing drifts. */
(function (g) {
	"use strict";
	var T = {}; T.MIN = 20; T.MAX = 300;
	T.clamp = function (v, a, b) { v = +v; return v !== v ? a : Math.min(b, Math.max(a, v)); };
	T.bpm = function (v) { return Math.round(T.clamp(v, T.MIN, T.MAX) * 10) / 10; };
	T.NAMES = [[40, "Grave", "very slow"], [60, "Largo", "broad and slow"], [66, "Larghetto", "slow"], [76, "Adagio", "slow and calm"], [108, "Andante", "walking pace"], [120, "Moderato", "medium"], [156, "Allegro", "quick and bright"], [176, "Vivace", "lively"], [200, "Presto", "very fast"], [1e9, "Prestissimo", "as fast as you can"]];
	T.tempoName = function (b) { for (var i = 0; i < T.NAMES.length; i++) if (b < T.NAMES[i][0]) return { name: T.NAMES[i][1], say: T.NAMES[i][2] }; };

	/* tap tempo: times in ms. Taps after a pause start again; one bad tap does not spoil the rest (median, then the mean of the gaps near it). null = not enough yet */
	T.tap = function (times) {
		var a = [], i; for (i = times.length - 1; i > 0; i--) { var d = times[i] - times[i - 1]; if (d > 3200 || d <= 0) break; a.push(d); if (a.length >= 12) break; }
		if (!a.length) return null; var s = a.slice().sort(function (p, q) { return p - q; }), m = s[s.length >> 1], k = a.filter(function (d) { return Math.abs(d / m - 1) < 0.18; });
		return T.clamp(60000 / (k.reduce(function (p, q) { return p + q; }, 0) / k.length), T.MIN, T.MAX);
	};

	/* time signatures. big = counted in big beats of three small ones (6/8 = 2 beats) */
	T.SIGS = [
		{ id: "2-4", say: "march, polka" }, { id: "3-4", say: "waltz" }, { id: "4-4", say: "most songs" }, { id: "5-4", say: "3 + 2, Take Five" }, { id: "6-4", say: "slow, 3 + 3" }, { id: "7-4", say: "4 + 3" },
		{ id: "2-2", say: "cut time" }, { id: "3-2", say: "slow three" }, { id: "3-8", say: "quick three" }, { id: "5-8", say: "3 + 2" }, { id: "6-8", say: "jig, slow blues" }, { id: "7-8", say: "2 + 2 + 3" }, { id: "8-8", say: "3 + 3 + 2" },
		{ id: "9-8", say: "slip jig" }, { id: "10-8", say: "3 + 3 + 2 + 2" }, { id: "11-8", say: "2 + 2 + 3 + 2 + 2" }, { id: "12-8", say: "shuffle, slow blues" }, { id: "1-4", say: "no bars, just clicks" }];
	T.sig = function (id) { var m = /^(\d{1,2})-(2|4|8|16)$/.exec(id || ""); if (!m || +m[1] < 1 || +m[1] > 16) return null; return { n: +m[1], d: +m[2] }; };
	T.canBig = function (id) { var s = T.sig(id); return !!s && s.d >= 8 && s.n >= 6 && s.n % 3 === 0; };
	T.beats = function (id, big) { var s = T.sig(id); return big && T.canBig(id) ? s.n / 3 : s.n; };
	var GROUP = { "5-4": [3, 2], "6-4": [3, 3], "7-4": [4, 3], "5-8": [3, 2], "7-8": [2, 2, 3], "8-8": [3, 3, 2], "10-8": [3, 3, 2, 2], "11-8": [2, 2, 3, 2, 2] };
	/* accent of each beat: 3 strong, 2 medium, 1 normal, 0 silent */
	T.accents = function (id, big) {
		var n = T.beats(id, big), s = T.sig(id), a = [], i, at = 0; for (i = 0; i < n; i++) a.push(1);
		if (n === 1) return [1]; var grp = GROUP[id] || (!big && s.d >= 8 && s.n % 3 === 0 ? Array(s.n / 3).fill(3) : null);
		if (grp && !big) grp.forEach(function (q) { a[at] = 2; at += q; }); a[0] = 3; return a;
	};
	T.fitAccents = function (a, id, big) { var n = T.beats(id, big); return Array.isArray(a) && a.length === n && a.every(function (x) { return x === 0 || x === 1 || x === 2 || x === 3; }) ? a.slice() : T.accents(id, big); };

	/* what is heard inside one beat: fractions of the beat after the beat itself */
	T.SUBS = [{ id: "1", name: "Beat only", at: [] }, { id: "2", name: "2 per beat", at: [1 / 2], sw: 1, say: "eighth notes: 1 and 2 and" }, { id: "3", name: "3 per beat", at: [1 / 3, 2 / 3], say: "triplets: 1 trip let" }, { id: "4", name: "4 per beat", at: [1 / 4, 1 / 2, 3 / 4], sw: 1, say: "sixteenth notes: 1 e and a" },
		{ id: "5", name: "5 per beat", at: [0.2, 0.4, 0.6, 0.8] }, { id: "6", name: "6 per beat", at: [1 / 6, 1 / 3, 1 / 2, 2 / 3, 5 / 6] }, { id: "sh", name: "Shuffle", at: [2 / 3], say: "first and last of three" }, { id: "gal", name: "Gallop", at: [1 / 2, 3 / 4], say: "one long, two short" }, { id: "off", name: "Off-beat only", at: [1 / 2], only: 1, say: "only the and between the beats" }];
	T.sub = function (id) { return T.SUBS.filter(function (s) { return s.id === id; })[0] || T.SUBS[0]; };
	/* swing 50 (even) to 75: the second of each pair comes later. 4 per beat swings its small pairs */
	T.subTimes = function (id, swing) {
		var s = T.sub(id), w = T.clamp(swing || 50, 50, 75) / 100; if (!s.sw || w === 0.5) return s.at.slice();
		return s.id === "2" ? [w] : [w / 2, 0.5, 0.5 + w / 2];
	};

	/* speed trainer: tempo of a bar (0 = first after the count-in). tr = {from, to, step, every} */
	T.trainBpm = function (tr, bar) { var k = Math.floor(bar / Math.max(1, tr.every)), up = tr.to >= tr.from, v = tr.from + (up ? 1 : -1) * Math.abs(tr.step) * k; return T.bpm(up ? Math.min(v, tr.to) : Math.max(v, tr.to)); };
	T.trainBars = function (tr) { return Math.abs(tr.step) > 0 ? Math.ceil(Math.abs(tr.to - tr.from) / Math.abs(tr.step)) * Math.max(1, tr.every) : Infinity; };
	/* silent bars: play `play` bars, then `hush` silent ones */
	T.isHush = function (gap, bar) { return !!gap && gap.hush > 0 && gap.play > 0 && bar % (gap.play + gap.hush) >= gap.play; };

	/* one bar: list of {f (part of the bar), beat, kind: "beat" | "sub" | "poly", lv}. S = {accents, sub, swing, poly} */
	T.bar = function (S) {
		var n = S.accents.length, sb = T.sub(S.sub), at = T.subTimes(S.sub, S.swing), o = [], b, i;
		for (b = 0; b < n; b++) {
			o.push({ f: b / n, beat: b, kind: "beat", lv: sb.only ? 0 : S.accents[b] });
			at.forEach(function (x) { o.push({ f: (b + x) / n, beat: b, kind: "sub", lv: sb.only ? 1 : S.accents[b] ? 1 : 0 }); });
		}
		if (S.poly > 1) for (i = 0; i < S.poly; i++) o.push({ f: i / S.poly, beat: -1, i: i, kind: "poly", lv: 1 });
		var ord = { beat: 0, poly: 1, sub: 2 }; return o.sort(function (p, q) { return p.f - q.f || ord[p.kind] - ord[q.kind]; });
	};

	/* The player. make(t0, S) -> cursor; next(cur, S) gives clicks one after another: {t, bar, beat, kind, lv, hush, count, bpm, dur (length of a beat)}.
	   A tempo change takes effect from the click already given: the rest of the bar is laid out again from there. bar -1 = count-in. */
	T.make = function (t0, S) { return { bar: S.countIn ? -1 : 0, i: 0, t0: t0, f0: 0, bpm: null, key: "", list: null, last: t0, lastF: 0 }; };
	T.next = function (c, S) {
		var key = S.accents.join("") + "|" + S.sub + "|" + S.swing + "|" + S.poly, count = c.bar < 0;
		if (!c.list || (c.key !== key && c.i === 0)) { c.list = count ? T.bar({ accents: S.accents.map(function (x, i) { return i ? 1 : 3; }), sub: "1", swing: 50, poly: 0 }) : T.bar(S); c.key = key; c.n = S.accents.length; }
		else if (c.key !== key && !count) {   // changed in the middle of a bar: keep the place in the bar
			if (c.n !== S.accents.length) {   // another number of beats: count on from the same beat, or start the next bar on the next beat
				var pos = c.lastF * c.n, b0 = 60 / c.bpm; c.n = S.accents.length;
				if (pos > c.n - 1 + 1e-9 || Math.abs(pos - c.n + 1) < 1e-9 && T.bar(S).every(function (e) { return e.f <= pos / c.n + 1e-9; })) { c.t0 = c.last + (Math.floor(pos + 1e-9) + 1 - pos) * b0; c.f0 = c.lastF = 0; c.last = c.t0; c.i = 0; c.bar++; c.list = null; return T.next(c, S); }
				c.lastF = pos / c.n; c.f0 = c.lastF; c.t0 = c.last;
			}
			var nl = T.bar(S); c.list = nl; c.key = key; c.i = 0; while (c.i < nl.length && nl[c.i].f <= c.lastF + 1e-9) c.i++; if (c.i >= nl.length) return wrap(c, S);
		}
		var want = !count && S.train ? T.trainBpm(S.train, c.bar) : T.bpm(S.bpm);
		if (c.bpm == null) c.bpm = want; else if (want !== c.bpm) { c.t0 = c.last; c.f0 = c.lastF; c.bpm = want; }
		var e = c.list[c.i], beat = 60 / c.bpm, t = c.t0 + (e.f - c.f0) * S.accents.length * beat, ev = { t: t, bar: c.bar, beat: e.beat, kind: e.kind, i: e.i, f: e.f, lv: e.lv, hush: !count && T.isHush(S.gap, c.bar), count: count, bpm: c.bpm, dur: beat, beats: S.accents.length };
		c.last = t; c.lastF = e.f; if (++c.i >= c.list.length) end(c, S); return ev;
	};
	function end(c, S) { var n = S.accents.length, tEnd = c.t0 + (1 - c.f0) * n * 60 / c.bpm; c.t0 = tEnd; c.f0 = 0; c.last = tEnd; c.lastF = 0; c.i = 0; c.bar++; c.list = null; }
	function wrap(c, S) { end(c, S); return T.next(c, S); }

	/* ---------- click sounds ---------- */
	T.SOUNDS = [["wood", "Wood block"], ["click", "Click"], ["beep", "Beep"], ["bell", "Bell"], ["drum", "Drum kit"], ["soft", "Soft tick"]];
	/* part: "hi" strong, "mid" medium, "lo" normal, "sub" in between, "poly" second rhythm. Float32Array, peak under 0.9 */
	T.sound = function (kind, part, sr) {
		var P = { hi: [1, 0.86], mid: [0.84, 0.72], lo: [0.67, 0.6], sub: [0.56, 0.3], poly: [1.35, 0.5] }[part], k = P[0], n, a, i, x, s = 11, noise = function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 2147483648 - 1; };
		function mk(sec) { n = Math.round(sr * sec); a = new Float32Array(n); } function add(f, amp, dec, f2) { var ph = 0; for (i = 0; i < n; i++) { x = i / sr; ph += 2 * Math.PI * (f2 ? f2 + (f - f2) * Math.exp(-x * 40) : f) / sr; a[i] += amp * Math.sin(ph) * Math.exp(-x * dec); } } function nz(amp, dec, hp) { var p = 0, q = 0; for (i = 0; i < n; i++) { x = noise(); q = hp * (q + x - p); p = x; a[i] += amp * q * Math.exp(-i / sr * dec); } }
		if (kind === "click") { mk(0.03); add(2400 * k, 1, 220); add(4100 * k, 0.4, 320); nz(0.3, 700, 0.8); }
		else if (kind === "beep") { mk(0.075); add(1320 * k, 1, 14); for (i = 0; i < n; i++) a[i] *= Math.min(1, (n - i) / (sr * 0.02)); }
		else if (kind === "bell") { mk(0.5); [1, 2.76, 5.4].forEach(function (h, j) { add(1180 * k * h, [1, 0.5, 0.2][j], 9 + 9 * j); }); }
		else if (kind === "drum") { if (part === "hi") { mk(0.28); add(48, 1, 13, 150); nz(0.12, 300, 0.7); } else if (part === "mid") { mk(0.2); add(185, 0.6, 24); nz(0.8, 26, 0.6); } else if (part === "poly") { mk(0.09); add(900, 1, 55); add(1370, 0.5, 60); } else { mk(part === "lo" ? 0.07 : 0.04); nz(1, part === "lo" ? 60 : 110, 0.25); } }
		else if (kind === "soft") { mk(0.045); add(820 * k, 1, 120); add(1500 * k, 0.25, 200); }
		else { mk(0.09); add(1480 * k, 1, 62); add(2310 * k, 0.45, 95); nz(0.18, 500, 0.7); }
		var m = 0; for (i = 0; i < n; i++) { a[i] *= Math.min(1, i / (sr * 0.0006)) * Math.min(1, (n - 1 - i) / (sr * 0.004)); m = Math.max(m, Math.abs(a[i])); } for (i = 0; i < n; i++) a[i] *= P[1] / m; return a;
	};
	T.part = function (e) { return e.kind === "poly" ? "poly" : e.kind === "sub" ? "sub" : e.lv === 3 ? "hi" : e.lv === 2 ? "mid" : "lo"; };
	g.MESMetro = T; if (typeof module !== "undefined" && module.exports) module.exports = T;
})(typeof window !== "undefined" ? window : globalThis);
