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
