/* MESMusic: the pure part shared by mes.fm/chords, /metronome and /tuner. Notes, frequencies, tunings, and made instrument tones (plain arrays, no browser needed).
   MIDI numbers: 60 = middle C (C4), 69 = A4. */
(function (g) {
	"use strict";
	var M = {};
	M.SHARP = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
	M.FLAT = ["C", "D♭", "D", "E♭", "E", "F", "G♭", "G", "A♭", "A", "B♭", "B"];
	M.mod = function (a, n) { return ((a % n) + n) % n; };
	M.freq = function (midi, a4) { return (a4 || 440) * Math.pow(2, (midi - 69) / 12); };
	M.midi = function (f, a4) { return 69 + 12 * Math.log(f / (a4 || 440)) / Math.LN2; };
	M.cents = function (f, ref) { return 1200 * Math.log(f / ref) / Math.LN2; };
	M.name = function (midi, flats, oct) { midi = Math.round(midi); return (flats ? M.FLAT : M.SHARP)[M.mod(midi, 12)] + (oct ? Math.floor(midi / 12) - 1 : ""); };
	/* nearest note of a frequency: {midi, cents, f (exact pitch of that note)} */
	M.nearest = function (f, a4) { var m = M.midi(f, a4), n = Math.round(m); return { midi: n, cents: (m - n) * 100, f: M.freq(n, a4) }; };
	/* "Eb2", "F#", "b♭3" -> {pc, oct | null, midi | null}; null when it is no note */
	M.parse = function (s) {
		var m = /^\s*([A-Ga-g])\s*([#♯b♭x𝄪]*)\s*(-?\d)?\s*$/.exec(String(s || "")); if (!m) return null;
		var a = 0; m[2].split("").forEach(function (c) { a += c === "#" || c === "♯" ? 1 : c === "x" ? 2 : c === "b" || c === "♭" ? -1 : 0; });
		var pc = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1].toUpperCase()] + a, oct = m[3] == null ? null : +m[3];
		return { pc: M.mod(pc, 12), oct: oct, midi: oct == null ? null : (oct + 1) * 12 + pc };
	};
	/* "E A D G B E" or "E2 A2 D3 G3 B3 E4" -> midi list. Without octaves each string is the next one up from the one before; the first sits at or above `low`. */
	M.parseTuning = function (s, low) {
		var out = [], ok = true; low = low == null ? 36 : low;
		String(s || "").trim().split(/[\s,;-]+/).forEach(function (t) {
			var p = M.parse(t); if (!p) { ok = false; return; }
			if (p.midi != null) out.push(p.midi); else { var from = out.length ? out[out.length - 1] : low; out.push(from + M.mod(p.pc - from, 12)); }
		});
		return ok && out.length >= 1 && out.length <= 12 && out.every(function (m) { return m >= 12 && m <= 108; }) ? out : null;
	};
	/* strings from the lowest-sounding side (the thumb side of a right-handed player). ids go into links: never rename one */
	M.TUNINGS = [
		{ id: "gtr", inst: "guitar", group: "Guitar", name: "Standard", t: "E2 A2 D3 G3 B3 E4" },
		{ id: "gtr-dropd", inst: "guitar", group: "Guitar", name: "Drop D", t: "D2 A2 D3 G3 B3 E4" },
		{ id: "gtr-half", inst: "guitar", group: "Guitar", name: "Half step down", t: "Eb2 Ab2 Db3 Gb3 Bb3 Eb4", fl: 1 },
		{ id: "gtr-whole", inst: "guitar", group: "Guitar", name: "Whole step down", t: "D2 G2 C3 F3 A3 D4" },
		{ id: "gtr-dropc", inst: "guitar", group: "Guitar", name: "Drop C", t: "C2 G2 C3 F3 A3 D4" },
		{ id: "gtr-dadgad", inst: "guitar", group: "Guitar", name: "DADGAD", t: "D2 A2 D3 G3 A3 D4" },
		{ id: "gtr-openg", inst: "guitar", group: "Guitar", name: "Open G", t: "D2 G2 D3 G3 B3 D4" },
		{ id: "gtr-opend", inst: "guitar", group: "Guitar", name: "Open D", t: "D2 A2 D3 F#3 A3 D4" },
		{ id: "gtr-opene", inst: "guitar", group: "Guitar", name: "Open E", t: "E2 B2 E3 G#3 B3 E4" },
		{ id: "gtr-openc", inst: "guitar", group: "Guitar", name: "Open C", t: "C2 G2 C3 G3 C4 E4" },
		{ id: "gtr-7", inst: "guitar", group: "Guitar", name: "7 strings", t: "B1 E2 A2 D3 G3 B3 E4" },
		{ id: "gtr-bari", inst: "guitar", group: "Guitar", name: "Baritone (B)", t: "B1 E2 A2 D3 F#3 B3" },
		{ id: "bass", inst: "bass", group: "Bass", name: "4 strings", t: "E1 A1 D2 G2" },
		{ id: "bass-5", inst: "bass", group: "Bass", name: "5 strings", t: "B0 E1 A1 D2 G2" },
		{ id: "bass-6", inst: "bass", group: "Bass", name: "6 strings", t: "B0 E1 A1 D2 G2 C3" },
		{ id: "bass-dropd", inst: "bass", group: "Bass", name: "Drop D", t: "D1 A1 D2 G2" },
		{ id: "uke", inst: "ukulele", group: "Ukulele", name: "Standard (high G)", t: "G4 C4 E4 A4" },
		{ id: "uke-low", inst: "ukulele", group: "Ukulele", name: "Low G", t: "G3 C4 E4 A4" },
		{ id: "uke-d", inst: "ukulele", group: "Ukulele", name: "D tuning", t: "A4 D4 F#4 B4" },
		{ id: "uke-bari", inst: "ukulele", group: "Ukulele", name: "Baritone", t: "D3 G3 B3 E4" },
		{ id: "violin", inst: "violin", group: "Violin family", name: "Violin", t: "G3 D4 A4 E5" },
		{ id: "viola", inst: "violin", group: "Violin family", name: "Viola", t: "C3 G3 D4 A4" },
		{ id: "cello", inst: "violin", group: "Violin family", name: "Cello", t: "C2 G2 D3 A3" },
		{ id: "dbass", inst: "violin", group: "Violin family", name: "Double bass", t: "E1 A1 D2 G2" },
		{ id: "mandolin", inst: "mandolin", group: "More", name: "Mandolin", t: "G3 D4 A4 E5" },
		{ id: "banjo", inst: "banjo", group: "More", name: "Banjo, 5 strings (open G)", t: "G4 D3 G3 B3 D4" },
		{ id: "banjo-4", inst: "banjo", group: "More", name: "Tenor banjo", t: "C3 G3 D4 A4" },
		{ id: "bouzouki", inst: "mandolin", group: "More", name: "Irish bouzouki", t: "G2 D3 A3 D4" },
		{ id: "cavaquinho", inst: "ukulele", group: "More", name: "Cavaquinho", t: "D4 G4 B4 D5" },
		{ id: "charango", inst: "ukulele", group: "More", name: "Charango", t: "G4 C5 E5 A4 E5" },
		{ id: "balalaika", inst: "mandolin", group: "More", name: "Balalaika (prima)", t: "E4 E4 A4" },
		{ id: "oud", inst: "guitar", group: "More", name: "Oud (Arabic)", t: "C2 F2 A2 D3 G3 C4" }
	];
	M.TUNINGS.forEach(function (x) { x.midi = x.t.split(" ").map(function (n) { return M.parse(n).midi; }); });
	M.tuning = function (id) { for (var i = 0; i < M.TUNINGS.length; i++) if (M.TUNINGS[i].id === id) return M.TUNINGS[i]; return null; };

	/* ---------- made instrument tones ----------
	   Each returns a Float32Array with peak 0.9 or less. The page keeps them as audio buffers. */
	function rnd(seed) { var s = seed >>> 0 || 1; return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
	function finish(a, sr, peak, fade) {
		var m = 0, i, n = a.length; for (i = 0; i < n; i++) if (Math.abs(a[i]) > m) m = Math.abs(a[i]);
		var k = m ? peak / m : 0, fo = Math.min(n, Math.round(sr * (fade || 0.03))), fi = Math.min(n, 24);
		for (i = 0; i < n; i++) a[i] *= k * (i < fi ? i / fi : 1) * (i > n - fo ? (n - i) / fo : 1); return a;
	}
	/* struck string: harmonics that fade faster the higher they are, a touch of string stiffness left out so that the pitch is exact */
	M.piano = function (f, sr, dur) {
		var n = Math.round(sr * dur), a = new Float32Array(n), H = Math.min(14, Math.floor(sr * 0.42 / f)), low = Math.min(1, f / 260), h, i;
		for (h = 1; h <= H; h++) {
			var amp = Math.pow(h, -1.25 - 0.55 * low) * (h % 7 === 0 ? 0.35 : 1) * (h === 1 ? 0.75 + 0.25 * low : 1), d = (0.55 + f / 700) * (1 + 0.42 * (h - 1)), w = 2 * Math.PI * f * h / sr, c = 2 * Math.cos(w), s0 = -Math.sin(w), s1 = 0, dec = Math.exp(-d / sr), e = amp, e2 = amp * 0.55, dec2 = Math.exp(-d * 4 / sr);
			for (i = 0; i < n; i++) { a[i] += s1 * (e * 0.65 + e2); var s = c * s1 - s0; s0 = s1; s1 = s; e *= dec; e2 *= dec2; }
		}
		var at = Math.round(sr * 0.004); for (i = 0; i < at && i < n; i++) a[i] *= i / at;
		return finish(a, sr, 0.85, 0.08);
	};
	/* plucked string (Karplus-Strong): a noise burst going round a delay line of exactly one period, with a fractional-delay allpass so that it is in tune */
	M.pluck = function (f, sr, dur, bright) {
		var n = Math.round(sr * dur), a = new Float32Array(n), P = sr / f, B = bright == null ? 0.5 : bright;
		/* two-point average weighted (1-s, s): its delay at f is d */
		var s = 0.5 * (1 - B * 0.6), w = 2 * Math.PI * f / sr, d = Math.atan2(s * Math.sin(w), 1 - s + s * Math.cos(w)) / w, N = Math.floor(P - d - 0.1), fr = P - d - N;
		var C = Math.sin((1 - fr) * w / 2) / Math.sin((1 + fr) * w / 2), buf = new Float32Array(N), r = rnd(7), i, x1 = 0, y1 = 0, prev = 0, lp = 0, pos = Math.max(1, Math.round(N * 0.19)), raw = [];
		for (i = 0; i < N; i++) { lp += (r() * 2 - 1 - lp) * (0.35 + 0.5 * B); raw.push(lp); } var mean = raw.reduce(function (p, q) { return p + q; }, 0) / N;
		for (i = 0; i < N; i++) buf[i] = raw[i] - mean - 0.7 * (raw[(i - pos + N) % N] - mean);   // plucked at 1/5 of its length
		var loss = Math.pow(0.001, P / sr / Math.max(0.5, Math.min(5.5, 4.6 * Math.pow(110 / f, 0.45)))), k = 0;
		for (i = 0; i < n; i++) { var x = buf[k]; a[i] = x; var y = loss * ((1 - s) * x + s * prev); prev = x; var o = C * y + x1 - C * y1; x1 = y; y1 = o; buf[k] = o; if (++k === N) k = 0; }
		return finish(a, sr, 0.8, 0.08);
	};
	/* soft organ-like tone that can hold as long as the buffer; whole number of cycles is not needed because it fades */
	M.organ = function (f, sr, dur) {
		var n = Math.round(sr * dur), a = new Float32Array(n), A = [1, 0.42, 0.24, 0.12, 0.05, 0.05], h, i;
		for (h = 1; h <= 6; h++) { if (f * h > sr * 0.42) break; var w = 2 * Math.PI * f * h / sr; for (i = 0; i < n; i++) a[i] += A[h - 1] * Math.sin(w * i); }
		var at = sr * 0.03, re = sr * 0.18; for (i = 0; i < n; i++) a[i] *= Math.min(1, i / at, (n - i) / re);
		return finish(a, sr, 0.55, 0.02);
	};
	/* loudness evening-out: low notes a little louder, very high ones softer */
	M.level = function (midi) { return Math.max(0.5, Math.min(1.25, 1 + (60 - midi) * 0.012)); };
	g.MESMusic = M; if (typeof module !== "undefined" && module.exports) module.exports = M;
})(typeof window !== "undefined" ? window : globalThis);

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

/* MESKitM: page helpers shared by mes.fm/chords, /metronome and /tuner (needs MESMusic from music-kit/lib.js for tones). */
(function () {
	"use strict";
	var K = {}, $ = K.$ = function (id) { return document.getElementById(id); };
	K.esc = function (s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); };
	K.clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
	K.reduced = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
	K.dark = function () { return document.body.classList.contains("dark-mode"); };
	K.onTheme = function (f) { new MutationObserver(f).observe(document.body, { attributes: true, attributeFilter: ["class"] }); };
	/* a page colour for canvas drawing: K.col(root, "--mu-ink") */
	K.col = function (el, v) { return getComputedStyle(el).getPropertyValue(v).trim(); };
	K.typing = function (e) { var t = e.target; return !!(t && (t.isContentEditable || /^(TEXTAREA|SELECT)$/.test(t.tagName) || (t.tagName === "INPUT" && !/^(checkbox|radio|range|button)$/.test(t.type)))); };

	/* saved state; ?key=value in the address wins over the saved state */
	K.store = function (key, def, linkKeys) {
		var S = JSON.parse(JSON.stringify(def)), t = 0;
		function put(k, v) { var d = def[k]; if (d === undefined) return; if (typeof d === "number") { v = +v; if (!isFinite(v)) return; } else if (typeof d === "boolean") v = v === true || v === "1" || v === "true"; else if (typeof d === "string") v = String(v).slice(0, 400); else if (Array.isArray(d) !== Array.isArray(v)) return; S[k] = v; }
		try { var o = JSON.parse(localStorage.getItem(key)); if (o) for (var k in def) if (o[k] !== undefined && o[k] !== null) put(k, o[k]); } catch (e) { /* no storage */ }
		var q = new URLSearchParams(location.search), linked = false; linkKeys.forEach(function (k) { if (q.has(k)) linked = true; }); if (linked) linkKeys.forEach(function (k) { if (q.has(k)) put(k, q.get(k)); else S[k] = JSON.parse(JSON.stringify(def[k])); });
		return { S: S, linked: linked, save: function () { clearTimeout(t); t = setTimeout(function () { try { localStorage.setItem(key, JSON.stringify(S)); } catch (e) { /* no storage */ } }, 150); },
			link: function () { var p = new URLSearchParams(); linkKeys.forEach(function (k) { if (String(S[k]) !== String(def[k])) p.set(k, typeof S[k] === "boolean" ? (S[k] ? "1" : "0") : S[k]); }); var s = p.toString(); return location.origin + location.pathname + (s ? "?" + s : ""); } };
	};
	var tt = 0, toast = null;
	K.toast = function (msg) {
		if (!toast) { toast = document.createElement("div"); toast.className = "tu-toast"; toast.setAttribute("role", "status"); }
		var host = document.fullscreenElement || document.querySelector(".mu-app.mes-pfill") || document.querySelector(".tu"); if (toast.parentNode !== host) host.appendChild(toast);
		toast.textContent = msg; void toast.offsetWidth; toast.classList.add("tu-toast--show"); clearTimeout(tt); tt = setTimeout(function () { toast.classList.remove("tu-toast--show"); }, 2400);
	};
	K.copy = function (txt, msg) {
		function ok() { K.toast(msg || "Copied"); }
		function old() { var a = document.createElement("textarea"); a.value = txt; (document.fullscreenElement || document.body).appendChild(a); a.select(); var r = false; try { r = document.execCommand("copy"); } catch (e) { /* refused */ } a.remove(); if (r) ok(); else K.toast("Could not copy"); }
		if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(ok, old); else old();
	};
	/* row of buttons for one choice: list = [[value, label, title]] */
	K.choice = function (host, list, get, set) {
		var bs = list.map(function (x) { var b = document.createElement("button"); b.type = "button"; b.textContent = x[1]; if (x[2]) b.title = x[2]; b.addEventListener("click", function () { set(x[0]); paint(); }); host.appendChild(b); return b; });
		function paint() { var v = get(); list.forEach(function (x, i) { bs[i].setAttribute("aria-pressed", x[0] === v ? "true" : "false"); }); } paint(); return { paint: paint, el: bs };
	};
	/* Fill window / Full screen on the tool, two columns when there is room */
	K.panel = function (app, bar, stage, onChange) {
		function add() { if (window.MESPanel && !app.__mesPanel) MESPanel.add(app, { bar: bar, stage: stage, step: false, onChange: function () { setTimeout(onChange, 40); } }); }
		if (window.MESPanel) add(); else window.addEventListener("load", add);
		function wide() { app.classList.toggle("mu-wide", app.parentNode.clientWidth >= 860); }
		wide(); if (window.ResizeObserver) new ResizeObserver(wide).observe(app.parentNode); window.addEventListener("resize", function () { wide(); onChange(); });
	};
	/* help text that can be hidden and stays hidden */
	K.help = function (btn, box, key) {
		function off() { try { return localStorage.getItem(key) === "1"; } catch (e) { return false; } }
		function paint(h) { box.hidden = h; btn.setAttribute("aria-expanded", h ? "false" : "true"); btn.textContent = h ? "? Help" : "Hide help"; }
		btn.addEventListener("click", function () { var h = !box.hidden; paint(h); try { localStorage.setItem(key, h ? "1" : "0"); } catch (e) { /* no storage */ } }); paint(off());
	};

	/* ---------- sound: everything runs through one gentle volume and a limiter ---------- */
	var VK = "mes-music:vol", ac = null, out = null, bufs = {}, live = [];
	K.vol = 0.6; try { var v0 = parseFloat(localStorage.getItem(VK)); if (v0 >= 0 && v0 <= 1) K.vol = v0; } catch (e) { /* no storage */ }
	K.ac = function () { return ac; };
	K.audio = function () {
		if (!ac) {
			var C = window.AudioContext || window.webkitAudioContext; if (!C) { K.toast("This browser has no sound for web pages"); return null; }
			try { ac = new C({ latencyHint: "interactive" }); } catch (e) { try { ac = new C(); } catch (e2) { K.toast("The sound could not start"); return null; } }
			out = ac.createGain(); out.gain.value = K.vol * K.vol; var lim = ac.createDynamicsCompressor(); lim.threshold.value = -10; lim.knee.value = 8; lim.ratio.value = 12; lim.attack.value = 0.002; lim.release.value = 0.15; out.connect(lim); lim.connect(ac.destination);
			try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch (e) { /* older Safari */ }   // iPhone: also with the silent switch on
		}
		if (ac.state !== "running") { var p = ac.resume(); if (p && p.catch) p.catch(function () {}); }
		return ac;
	};
	K.out = function () { return out; };
	K.volume = function (inp) { inp.min = 0; inp.max = 100; inp.value = Math.round(K.vol * 100); inp.addEventListener("input", function () { K.vol = inp.value / 100; if (out) out.gain.setTargetAtTime(K.vol * K.vol, ac.currentTime, 0.02); try { localStorage.setItem(VK, String(K.vol)); } catch (e) { /* no storage */ } }); };
	K.buffer = function (data) { var b = ac.createBuffer(1, data.length, ac.sampleRate); b.copyToChannel(data, 0); return b; };
	function tone(inst, midi, long) {
		var k = inst + midi + (long ? "l" : ""); if (bufs[k]) return bufs[k]; var f = MESMusic.freq(midi), sr = ac.sampleRate;
		return (bufs[k] = K.buffer(inst === "pluck" ? MESMusic.pluck(f, sr, midi < 52 ? 4 : 3) : inst === "organ" ? MESMusic.organ(f, sr, long ? 3 : 1.1) : MESMusic.piano(f, sr, midi < 52 ? 3.6 : 2.6)));
	}
	/* K.play(midi, {inst, at: seconds from now, dur, gain}) */
	K.play = function (midi, o) {
		if (!K.audio() || midi < 12 || midi > 119) return null; o = o || {}; var t = ac.currentTime + 0.02 + (o.at || 0), s = ac.createBufferSource(), g = ac.createGain(), L = (o.gain == null ? 0.42 : o.gain) * MESMusic.level(midi);
		s.buffer = tone(o.inst || "piano", midi, (o.dur || 0) > 1); g.gain.setValueAtTime(L, t); if (o.dur) { g.gain.setValueAtTime(L, t + o.dur); g.gain.setTargetAtTime(0, t + o.dur, 0.09); }
		s.connect(g); g.connect(out); s.start(t); if (o.dur) s.stop(t + o.dur + 0.7);   /* stop() before start() throws */ var me = { s: s, g: g, midi: midi, t: t }; live.push(me); s.onended = function () { var i = live.indexOf(me); if (i >= 0) live.splice(i, 1); try { g.disconnect(); } catch (e) { /* gone */ } }; return me;
	};
	K.hush = function (list) { if (!ac) return; var t = ac.currentTime; (list || live).slice().forEach(function (x) { try { x.g.gain.cancelScheduledValues(t); x.g.gain.setTargetAtTime(0, t, 0.03); x.s.stop(t + 0.2); } catch (e) { /* ended */ } }); };

	/* keep the screen awake while something runs */
	var lock = null, want = false;
	function ask() { if (!want || lock || document.hidden || !navigator.wakeLock) return; navigator.wakeLock.request("screen").then(function (l) { if (!want) { l.release(); return; } lock = l; l.addEventListener("release", function () { lock = null; }); }).catch(function () {}); }
	K.awake = function (on) { want = on; if (on) ask(); else if (lock) { lock.release().catch(function () {}); lock = null; } };
	document.addEventListener("visibilitychange", ask);
	window.MESKitM = K;
})();

/* MES Metronome (mes.fm/metronome). When clicks fall = MESMetro (lib.js), page helpers + sound = MESKitM (music-kit/kit.js).
   A worker wakes the scheduler, which hands clicks to the audio clock a little ahead of time; the picture reads the same clock. */
(function () {
	"use strict";
	var T = window.MESMetro, K = window.MESKitM, root = document.getElementById("mm"); if (!T || !K || !root) return;
	var $ = K.$, DEF = { b: 100, s: "4-4", g: false, a: "", d: "1", w: 50, p: 0, snd: "wood", view: "pend", cin: false, tr: false, t0: 80, t1: 120, t2: 5, t3: 4, gap: false, g0: 2, g1: 2, end: false, e0: 10, list: [] };
	var st = K.store("mes-metronome:v1", DEF, ["b", "s", "g", "a", "d", "w", "p", "snd"]), S = st.S;
	function fix() { S.b = T.bpm(S.b); if (!T.sig(S.s)) S.s = "4-4"; S.d = T.sub(S.d).id; S.w = Math.round(T.clamp(S.w, 50, 75)); S.p = Math.round(T.clamp(S.p, 0, 9)); if (S.p === 1) S.p = 0; if (!T.SOUNDS.some(function (x) { return x[0] === S.snd; })) S.snd = "wood"; if (["pend", "wheel", "flash"].indexOf(S.view) < 0) S.view = "pend"; S.list = S.list.filter(function (x) { return x && typeof x.n === "string" && x.q; }).slice(0, 500); }
	fix(); var acc = T.fitAccents(S.a.split("").map(Number), S.s, S.g);
	function live() { var o = { bpm: S.b, accents: acc, sub: S.d, swing: S.w, poly: S.p, countIn: S.cin }; if (S.tr) o.train = { from: T.bpm(S.t0), to: T.bpm(S.t1), step: T.clamp(S.t2, 1, 50), every: Math.round(T.clamp(S.t3, 1, 64)) }; if (S.gap) o.gap = { play: Math.round(T.clamp(S.g0, 1, 32)), hush: Math.round(T.clamp(S.g1, 1, 32)) }; return o; }

	/* ---------- player ---------- */
	var on = false, cur = null, seen = [], played = [], bufs = {}, bufKind = "", t0 = 0, waker = null, now = null, nextEv = null, seed = 0;
	function sounds() { var ac = K.ac(); if (bufKind === S.snd + ac.sampleRate) return; bufKind = S.snd + ac.sampleRate; ["hi", "mid", "lo", "sub", "poly"].forEach(function (p) { bufs[p] = K.buffer(T.sound(S.snd, p, ac.sampleRate)); }); }
	function wake(go) {
		if (!waker) { try { var w = new Worker(URL.createObjectURL(new Blob(["var t=0;onmessage=function(e){clearInterval(t);if(e.data)t=setInterval(function(){postMessage(0)},25)}"], { type: "text/javascript" }))); w.onmessage = tick; w.onerror = function () { waker = timer(); if (on) waker.postMessage(1); }; waker = w; } catch (e) { waker = timer(); } }
		waker.postMessage(go ? 1 : 0);
	}
	function timer() { var t = 0; return { postMessage: function (g) { clearInterval(t); if (g) t = setInterval(tick, 25); } }; }
	function tick() {
		if (!on) return; var ac = K.ac(), t = ac.currentTime, far = t + (document.hidden ? 1.6 : 0.12), L = live(), n = 0;
		if (ac.state !== "running") { ac.resume(); return; }
		while (n++ < 400) {
			if (!nextEv) nextEv = T.next(cur, L); if (nextEv.t > far) break;
			var e = nextEv; nextEv = null; seen.push(e); if (e.t < t - 0.03 || !e.lv || e.hush) continue;   // too late (the computer slept): skip it, keep the count
			var s = ac.createBufferSource(); s.buffer = bufs[T.part(e)]; s.connect(K.out()); s.start(Math.max(e.t, t)); played.push({ s: s, t: e.t });
		}
		while (played.length && played[0].t < t - 1) played.shift(); while (seen.length > 2 && seen[1].t < t - 0.4) seen.shift();
		if (S.end && t - t0 > S.e0 * 60) { stop(); say("Done: " + S.e0 + (S.e0 === 1 ? " minute" : " minutes") + " of practice."); }
	}
	function start() {
		var ac = K.audio(); if (!ac) return; sounds(); on = true; t0 = ac.currentTime + 0.12; cur = T.make(t0, live()); nextEv = null; seen = []; played = []; now = null; wake(true); tick(); K.awake(true); btn(); loop();
		if ("mediaSession" in navigator) { try { navigator.mediaSession.metadata = new MediaMetadata({ title: "Metronome", artist: "mes.fm" }); navigator.mediaSession.playbackState = "playing"; navigator.mediaSession.setActionHandler("pause", stop); navigator.mediaSession.setActionHandler("play", function () { if (!on) start(); }); } catch (e) { /* not here */ } }
	}
	function stop() { if (!on) return; var t = K.ac().currentTime; on = false; wake(false); played.forEach(function (p) { if (p.t > t) try { p.s.stop(); } catch (e) { /* ended */ } }); played = []; now = null; K.awake(false); btn(); paintBeat(-1); draw(); say(""); try { navigator.mediaSession.playbackState = "paused"; } catch (e) { /* not here */ } paintNum(); }
	function btn() { var b = $("mm-start"); b.textContent = on ? "■ Stop" : "▶ Start"; b.setAttribute("aria-pressed", on ? "true" : "false"); }
	/* a change of tempo or bar: the click already worked out but not yet handed over is worked out again */
	function retake() { if (!on) return; var c = snap; if (nextEv && c) { cur = JSON.parse(c); nextEv = null; } }
	var snap = null, rawNext = T.next; T.next = function (c, L) { snap = JSON.stringify(c); return rawNext(c, L); };
	/* one step per beat of real time, 2 clicks heard together do not matter */
	function where() {
		var ac = K.ac(); if (!on || !ac) return null; var t = ac.currentTime - (ac.outputLatency > 0 && ac.outputLatency < 0.5 ? ac.outputLatency : ac.baseLatency || 0), e = null, b = null, i;
		for (i = 0; i < seen.length; i++) if (seen[i].t <= t) { e = seen[i]; if (e.kind === "beat") b = e; } if (!e) return null;
		var f = e.f + (t - e.t) / (e.beats * e.dur); return { e: e, f: Math.min(f, 1), beat: Math.min(e.beats - 1, Math.floor(Math.min(f, 0.99999) * e.beats + 1e-6)), ph: (f * e.beats) % 1, bar: e.bar, hit: b && t - b.t < 0.09 ? b : null, hush: e.hush, count: e.count, bpm: e.bpm, since: b ? t - b.t : 9, n: e.beats, t: t };
	}

	/* ---------- picture ---------- */
	var cv = $("mm-c"), raf = 0, geo = {}, lastB = -2;
	function loop() { cancelAnimationFrame(raf); raf = requestAnimationFrame(function () { if (!on) return; now = where(); draw(); if (now) { paintBeat(now.beat); info(); } loop(); }); }
	function C(v) { return K.col(root, v); }
	function draw() {
		var w = cv.clientWidth, h = cv.clientHeight, d = Math.min(3, window.devicePixelRatio || 1); if (!w || !h) return; if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); }
		var c = cv.getContext("2d"), P = { ink: C("--mu-ink"), mut: C("--mu-mut"), line: C("--mu-line"), acc: C("--accent"), card: C("--mu-card"), on: C("--mu-on"), blue: C("--mu-third") }; c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, w, h);
		var glow = now && now.since < 0.13 && !now.hush ? 1 - now.since / 0.13 : 0, lv = now ? acc[now.beat] : 0; if (now && now.count) lv = 1;
		$("mm-flash").style.opacity = S.view === "flash" && glow && lv ? (K.reduced ? 0.18 : 0.12 + 0.18 * lv) * (K.reduced ? 1 : glow) : 0;
		if (S.view === "wheel") wheel(c, w, h, P, glow); else if (S.view === "flash") big(c, w, h, P); else pend(c, w, h, P, glow);
		if (now && (now.hush || now.count)) { c.font = "700 15px sans-serif"; c.textAlign = "center"; c.fillStyle = P.acc; c.fillText(now.count ? "Get ready" : "Silent bar: keep going", w / 2, 18); }
	}
	/* wind-up metronome: the weight sits higher for slow speeds and can be dragged */
	function pend(c, w, h, P, glow) {
		var px = w / 2, py = h - 16, L = Math.min(h - 34, w * 0.62), A = Math.min(0.5, Math.asin(Math.min(1, (w / 2 - 22) / L))), k = now ? (now.bar + 1) * now.n + now.beat : 0, a = now ? A * Math.cos(Math.PI * now.ph) * (k % 2 ? -1 : 1) : 0, b = now ? now.bpm : S.b, r = wr(b), x = function (q) { return px + Math.sin(a) * L * q; }, y = function (q) { return py - Math.cos(a) * L * q; };
		c.strokeStyle = P.line; c.lineWidth = 2; c.beginPath(); c.arc(px, py, L, -Math.PI / 2 - A, -Math.PI / 2 + A); c.stroke(); [-A, A].forEach(function (q, i) { var hit = glow && Math.sign(a) === Math.sign(q); c.beginPath(); c.arc(px + Math.sin(q) * L, py - Math.cos(q) * L, hit ? 9 : 5, 0, 7); c.fillStyle = hit ? P.acc : P.line; c.fill(); });
		if (!now) { c.fillStyle = P.mut; c.font = "12px sans-serif"; c.textAlign = "left"; [40, 60, 80, 100, 120, 160, 200, 300].forEach(function (q) { var yy = py - L * wr(q); c.fillRect(px + 9, yy, 7, 1); c.fillText(q, px + 20, yy + 4); }); }
		c.strokeStyle = P.ink; c.lineWidth = 4; c.lineCap = "round"; c.beginPath(); c.moveTo(px, py); c.lineTo(x(1), y(1)); c.stroke(); c.beginPath(); c.arc(px, py, 9, 0, 7); c.fillStyle = P.ink; c.fill();
		c.save(); c.translate(x(r), y(r)); c.rotate(a); c.beginPath(); c.moveTo(-19, -12); c.lineTo(19, -12); c.lineTo(12, 13); c.lineTo(-12, 13); c.closePath(); c.fillStyle = P.acc; c.fill(); c.restore(); geo = { px: px, py: py, L: L, wx: x(r), wy: y(r) };
	}
	function wr(b) { return 0.94 - 0.72 * Math.log(b / 20) / Math.log(15); } function wrInv(r) { return T.bpm(Math.round(20 * Math.pow(15, (0.94 - r) / 0.72))); }
	/* one bar as a circle: outer dots = beats (press them), inner shape = the second rhythm */
	function wheel(c, w, h, P, glow) {
		var cx = w / 2, cy = h / 2, R = Math.min(w, h) / 2 - 24, n = acc.length, i, an = function (f) { return f * 2 * Math.PI - Math.PI / 2; }, X = function (f, r) { return cx + Math.cos(an(f)) * r; }, Y = function (f, r) { return cy + Math.sin(an(f)) * r; }; geo = { cx: cx, cy: cy, R: R };
		c.strokeStyle = P.line; c.lineWidth = 2; c.beginPath(); c.arc(cx, cy, R, 0, 7); c.stroke();
		function poly(m, r, col) { if (m < 2) return; c.beginPath(); for (var j = 0; j < m; j++) c.lineTo(X(j / m, r), Y(j / m, r)); c.closePath(); c.strokeStyle = col; c.globalAlpha = 0.55; c.stroke(); c.globalAlpha = 1; } poly(n, R, P.acc); if (S.p > 1) poly(S.p, R * 0.66, P.blue);
		var at = T.subTimes(S.d, S.w); for (i = 0; i < n; i++) at.forEach(function (q) { c.beginPath(); c.arc(X((i + q) / n, R), Y((i + q) / n, R), 3.5, 0, 7); c.fillStyle = P.mut; c.fill(); });
		if (now) { c.strokeStyle = P.ink; c.lineWidth = 3; c.lineCap = "round"; c.beginPath(); c.moveTo(cx, cy); c.lineTo(X(now.f, R - 4), Y(now.f, R - 4)); c.stroke(); }
		for (i = 0; i < n; i++) { var r = [7, 9, 12, 16][acc[i]] + (glow && now.beat === i ? 5 : 0); c.beginPath(); c.arc(X(i / n, R), Y(i / n, R), r, 0, 7); c.fillStyle = acc[i] ? P.acc : P.card; c.fill(); c.lineWidth = 2; c.strokeStyle = acc[i] ? P.acc : P.mut; c.stroke(); if (n <= 12) { c.fillStyle = acc[i] ? P.on : P.mut; c.font = "700 " + (acc[i] > 1 ? 13 : 11) + "px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; if (r > 8) c.fillText(i + 1, X(i / n, R), Y(i / n, R) + 0.5); c.textBaseline = "alphabetic"; } }
		if (S.p > 1) for (i = 0; i < S.p; i++) { var hit = now && Math.abs(now.f - i / S.p) * n * now.e.dur < 0.1 && now.f >= i / S.p; c.beginPath(); c.arc(X(i / S.p, R * 0.66), Y(i / S.p, R * 0.66), hit ? 11 : 7, 0, 7); c.fillStyle = P.blue; c.fill(); }
	}
	function big(c, w, h, P) { var s = Math.min(h * 0.92, w * 0.5), k = now ? now.beat + 1 : S.b; c.fillStyle = now && now.beat === 0 ? P.acc : P.ink; c.font = "800 " + (now ? s : s * 0.5) + "px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(k, w / 2, h / 2 + s * 0.04); c.textBaseline = "alphabetic"; }
	var drag = false;
	cv.addEventListener("pointerdown", function (e) {
		var r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
		if (S.view === "wheel") { var best = -1, bd = 26; acc.forEach(function (_, i) { var a = i / acc.length * 2 * Math.PI - Math.PI / 2, d = Math.hypot(x - geo.cx - Math.cos(a) * geo.R, y - geo.cy - Math.sin(a) * geo.R); if (d < bd) { bd = d; best = i; } }); if (best >= 0) cycle(best); return; }
		if (S.view !== "pend" || Math.hypot(x - geo.wx, y - geo.wy) > 48) return; drag = true; cv.setPointerCapture(e.pointerId); e.preventDefault();
	});
	cv.addEventListener("pointermove", function (e) { var r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; if (drag) { setB(wrInv(K.clamp(Math.hypot(x - geo.px, y - geo.py) / geo.L, 0.22, 0.94))); return; } cv.style.cursor = S.view === "pend" && Math.hypot(x - geo.wx, y - geo.wy) < 30 ? "grab" : S.view === "wheel" ? "pointer" : ""; });
	["pointerup", "pointercancel"].forEach(function (n) { cv.addEventListener(n, function () { drag = false; }); });
	cv.addEventListener("touchstart", function (e) { var t = e.touches[0], r = cv.getBoundingClientRect(); if (S.view === "pend" && Math.hypot(t.clientX - r.left - geo.wx, t.clientY - r.top - geo.wy) < 48) e.preventDefault(); }, { passive: false });   // dragging the weight must not scroll the page

	/* ---------- beats and numbers ---------- */
	var LV = ["silent", "normal", "medium", "strong"];
	function beats() { $("mm-beats").innerHTML = acc.map(function (a, i) { return '<button type="button" class="mm-beat" data-i="' + i + '" data-lv="' + a + '" aria-label="Beat ' + (i + 1) + ": " + LV[a] + '" title="' + LV[a] + '"><i></i><span>' + (i + 1) + "</span></button>"; }).join(""); lastB = -2; }
	function cycle(i) { acc[i] = [3, 0, 1, 2][acc[i]]; S.a = acc.join(""); var b = $("mm-beats").children[i]; b.dataset.lv = acc[i]; b.title = LV[acc[i]]; b.setAttribute("aria-label", "Beat " + (i + 1) + ": " + LV[acc[i]]); changed(); }
	$("mm-beats").addEventListener("click", function (e) { var b = e.target.closest(".mm-beat"); if (b) cycle(+b.dataset.i); });
	function paintBeat(i) { if (i === lastB) return; lastB = i; [].forEach.call($("mm-beats").children, function (b, k) { b.classList.toggle("on", k === i); }); }
	function info() { if (S.tr && now.bpm !== shown) paintNum(now.bpm); var s = Math.max(0, Math.floor(now.t - t0)), m = "Bar " + Math.max(1, now.bar + 1) + " · " + Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); if (now.bar !== info.b || s !== info.s) { info.b = now.bar; info.s = s; if (!now.count) $("mm-say").textContent = m; } }
	$("mm-say").setAttribute("aria-live", "off"); function say(t) { $("mm-say").textContent = t; }
	var shown = 0; function paintNum(b) { if (b == null) b = S.b; shown = b; var i = $("mm-bpm"), n = T.tempoName(b); if (document.activeElement !== i) i.value = b; $("mm-sl").value = b; $("mm-name").textContent = n.name + ", " + n.say; }
	function setB(b, quiet) { S.b = T.bpm(b); if (S.tr && on) { S.tr = false; $("mm-tr").checked = false; K.toast("Getting faster is switched off: you set the speed"); } changed(quiet); }
	function changed() { if (!$("mm-tr").checked || !on) paintNum(); retake(); $("mm-swbox").hidden = !T.sub(S.d).sw; $("mm-swv").textContent = S.w === 50 ? "none, even" : S.w + "%" + (S.w === 67 ? ", shuffle" : ""); $("mm-swing").value = S.w; $("mm-bigw").hidden = !T.canBig(S.s); $("mm-big").checked = S.g; $("mm-sig").value = S.s; $("mm-poly").value = S.p;
		$("mm-polys").textContent = S.p ? S.p + " even clicks over the " + acc.length + (acc.length === 1 ? " beat" : " beats") + " of each bar. The Wheel shows both." : "Adds a second, evenly spread click, for example 3 against 2."; ["tr", "gap"].forEach(function (k) { $("mm-" + k).checked = S[k]; $("mm-" + k + "b").hidden = !S[k]; }); $("mm-cin").checked = S.cin; $("mm-end").checked = S.end; [vS, dS, sS].forEach(function (x) { x.paint(); }); if (!on) draw(); st.save(); }

	/* ---------- controls ---------- */
	$("mm-sig").innerHTML = T.SIGS.map(function (s) { return '<option value="' + s.id + '" data-search="' + s.say + '">' + s.id.replace("-", "/") + " · " + s.say + "</option>"; }).join(""); if (!T.SIGS.some(function (s) { return s.id === S.s; })) $("mm-sig").insertAdjacentHTML("beforeend", '<option value="' + S.s + '">' + S.s.replace("-", "/") + "</option>");
	$("mm-poly").innerHTML = '<option value="0">None</option>' + [2, 3, 4, 5, 6, 7, 8, 9].map(function (n) { return '<option value="' + n + '">' + n + " per bar</option>"; }).join("");
	var vS = K.choice($("mm-view"), [["pend", "Pendulum"], ["wheel", "Wheel"], ["flash", "Big number"]], function () { return S.view; }, function (v) { S.view = v; changed(); draw(); }), dS = K.choice($("mm-sub"), T.SUBS.map(function (s) { return [s.id, s.name, s.say]; }), function () { return S.d; }, function (v) { S.d = v; changed(); }), sS = K.choice($("mm-snd"), T.SOUNDS, function () { return S.snd; }, function (v) { S.snd = v; if (K.audio()) { sounds(); if (!on) { var s = K.ac().createBufferSource(); s.buffer = bufs.hi; s.connect(K.out()); s.start(); } } changed(); });
	function bar() { acc = T.accents(S.s, S.g); S.a = ""; beats(); if (on && cur.bar < 0) { stop(); start(); } changed(); }
	$("mm-sig").addEventListener("change", function () { S.s = this.value; S.g = T.canBig(S.s); if (S.g && S.d === "1") S.d = "3"; else if (!S.g && S.d === "3") S.d = "1"; bar(); }); $("mm-big").addEventListener("change", function () { S.g = this.checked; S.d = S.g ? "3" : "1"; bar(); });
	$("mm-swing").addEventListener("input", function () { S.w = +this.value; changed(); }); $("mm-sl").addEventListener("input", function () { setB(+this.value); }); $("mm-poly").addEventListener("change", function () { S.p = +this.value; if (S.p && S.view === "pend") S.view = "wheel"; changed(); });
	$("mm-bpm").addEventListener("input", function () { var v = parseFloat(this.value.replace(",", ".")); if (v >= T.MIN && v <= T.MAX) setB(v); }); $("mm-bpm").addEventListener("blur", function () { paintNum(); }); $("mm-bpm").addEventListener("focus", function () { this.select(); }); $("mm-bpm").addEventListener("keydown", function (e) { if (e.key === "Enter") this.blur(); });
	var hold = 0; [].forEach.call(root.querySelectorAll(".mm-step"), function (b) { var d = +b.dataset.d; b.addEventListener("click", function () { setB(S.b + d); }); b.addEventListener("pointerdown", function () { clearTimeout(hold); hold = setTimeout(function rep() { setB(S.b + d); hold = setTimeout(rep, 90); }, 450); }); ["pointerup", "pointerleave", "pointercancel"].forEach(function (n) { b.addEventListener(n, function () { clearTimeout(hold); }); }); });
	var taps = []; function tap(ts) { taps.push(ts || performance.now()); if (taps.length > 30) taps.shift(); var b = T.tap(taps); if (b) setB(Math.round(b)); $("mm-tap").classList.add("mm-hit"); say(b ? "" : "Keep tapping…"); }
	$("mm-tap").addEventListener("pointerdown", function (e) { e.preventDefault(); this.focus({ preventScroll: true }); tap(e.timeStamp); }); $("mm-tap").addEventListener("click", function (e) { if (e.detail === 0) tap(); });
	$("mm-start").addEventListener("click", function () { if (on) stop(); else start(); });
	$("mm-cin").addEventListener("change", function () { S.cin = this.checked; changed(); }); $("mm-end").addEventListener("change", function () { S.end = this.checked; changed(); }); $("mm-gap").addEventListener("change", function () { S.gap = this.checked; changed(); });
	$("mm-tr").addEventListener("change", function () { S.tr = this.checked; if (S.tr) { S.t0 = Math.round(S.b); if (S.t1 <= S.t0) S.t1 = Math.min(300, S.t0 + 40); nums(); } if (on) { stop(); start(); } changed(); });
	var NUM = { t0: [20, 300], t1: [20, 300], t2: [1, 50], t3: [1, 64], g0: [1, 32], g1: [1, 32], e0: [1, 180] }; function nums() { for (var k in NUM) $("mm-" + k).value = S[k]; } Object.keys(NUM).forEach(function (k) { var i = $("mm-" + k), g = function (e) { var v = parseFloat(i.value); if (isFinite(v)) { S[k] = K.clamp(Math.round(v), NUM[k][0], NUM[k][1]); changed(); } if (e.type === "change") i.value = S[k]; }; i.addEventListener("input", g); i.addEventListener("change", g); i.addEventListener("click", function (e) { e.preventDefault(); }); });
	/* saved tempos */
	function list() { var q = $("mm-find").value.trim().toLowerCase(); $("mm-find").hidden = S.list.length < 10; $("mm-list").innerHTML = S.list.map(function (x, i) { return q && x.n.toLowerCase().indexOf(q) < 0 ? "" : '<div class="mm-it"><button type="button" data-i="' + i + '">' + K.esc(x.n) + " · " + (+x.q.b || 0) + " · " + K.esc(String(x.q.s).replace("-", "/")) + '</button><button type="button" data-x="' + i + '" aria-label="Remove ' + K.esc(x.n) + '">✕</button></div>'; }).join(""); }
	$("mm-save").addEventListener("click", function () { var n = $("mm-sname").value.trim() || S.b + " beats per minute", q = {}; ["b", "s", "g", "d", "w", "p", "snd"].forEach(function (k) { q[k] = S[k]; }); q.a = acc.join(""); S.list = S.list.filter(function (x) { return x.n !== n; }); S.list.unshift({ n: n, q: q }); $("mm-sname").value = ""; list(); st.save(); K.toast("Saved on this device"); }); $("mm-sname").addEventListener("keydown", function (e) { if (e.key === "Enter") $("mm-save").click(); }); $("mm-find").addEventListener("input", list);
	$("mm-list").addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; if (b.dataset.x) { S.list.splice(+b.dataset.x, 1); list(); st.save(); return; } var q = S.list[+b.dataset.i].q; for (var k in q) if (k in DEF) S[k] = q[k]; load(); });
	function load() { fix(); acc = T.fitAccents(String(S.a).split("").map(Number), S.s, S.g); if (on) { S.tr = false; sounds(); } beats(); changed(); }
	$("mm-link").addEventListener("click", function () { K.copy(st.link(), "Link copied: it opens this beat"); }); $("mm-reset").addEventListener("click", function () { for (var k in DEF) if (k !== "list" && k !== "view") S[k] = DEF[k]; nums(); load(); });
	$("mm-names").innerHTML = T.NAMES.map(function (n, i) { var a = i ? T.NAMES[i - 1][0] : 20, b = i === T.NAMES.length - 1 ? 300 : n[0], m = [30, 50, 63, 72, 92, 112, 138, 168, 184, 220][i]; return "<tr><td>" + n[1] + "</td><td><button type='button' data-b='" + m + "'>" + a + " to " + b + "</button></td><td>" + n[2] + "</td></tr>"; }).join(""); $("mm-names").addEventListener("click", function (e) { var b = e.target.closest("[data-b]"); if (b) { setB(+b.dataset.b); $("mm-app").scrollIntoView({ block: "start", behavior: K.reduced ? "auto" : "smooth" }); } });
	document.addEventListener("keydown", function (e) {
		if (e.ctrlKey || e.metaKey || e.altKey || K.typing(e) || document.querySelector("#mes-search:not([hidden]) input:focus")) return; var t = e.target, k = e.key;
		if (k === " " && !e.repeat) { if (t.closest && t.closest("button, a, summary, input") && t.id !== "mm-start" && t.id !== "mm-tap") return; e.preventDefault(); if (on) stop(); else start(); }
		else if (k === "t" || k === "T") { if (!e.repeat) tap(e.timeStamp); } else if ((k === "ArrowUp" || k === "ArrowDown") && (!t.closest || !t.closest("select, [role=listbox], input[type=range]"))) { e.preventDefault(); setB(S.b + (k === "ArrowUp" ? 1 : -1) * (e.shiftKey ? 10 : 1)); }
	});
	document.addEventListener("keyup", function (e) { if (e.key === " " && (e.target.id === "mm-start" || e.target.id === "mm-tap")) e.preventDefault(); });
	document.addEventListener("visibilitychange", function () { if (on) tick(); }); window.addEventListener("pagehide", function () { stop(); });

	K.volume($("mm-vol")); K.help($("mm-helpb"), $("mm-help"), "mes-metronome:help"); nums(); beats(); list(); changed(); K.panel($("mm-app"), $("mm-bar"), $("mm-stage"), draw); K.onTheme(draw); if (window.ResizeObserver) new ResizeObserver(draw).observe(cv); if (window.MESSelect) MESSelect.auto($("mm-app"), 10);
	window.MESMetroDebug = { S: S, start: start, stop: stop, tick: tick, where: where, seen: function () { return seen; }, frame: function (o) { now = o || where(); draw(); if (now) paintBeat(now.beat); }, on: function () { return on; } };
})();
