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

/* MESChord: the pure part of mes.fm/chords. Spelling, chords, scales, naming, keys, guitar shapes that a hand can play, distances between chords. Needs MESMusic.
   A written note is {l: letter 0 to 6 = C D E F G A B, a: -2 ... 2}. A formula is a list like "1 b3 5 b7". */
(function (g) {
	"use strict";
	var X = {}, MM = g.MESMusic || (typeof require !== "undefined" ? require("../music-kit/lib.js") : null), mod = MM.mod;
	var LET = "CDEFGAB", PCS = [0, 2, 4, 5, 7, 9, 11], ACC = { "-2": "𝄫", "-1": "♭", 0: "", 1: "♯", 2: "𝄪" };
	X.note = function (s) { var m = /^([A-Ga-g])([#♯b♭]{0,2})$/.exec(String(s || "").trim()); if (!m) return null; var a = 0; m[2].split("").forEach(function (c) { a += c === "#" || c === "♯" ? 1 : -1; }); return { l: LET.indexOf(m[1].toUpperCase()), a: a }; };
	X.show = function (n) { return LET[n.l] + ACC[n.a]; }; X.id = function (n) { return LET[n.l] + (n.a > 0 ? "s".repeat(n.a) : "b".repeat(-n.a)); };   // Fs, Bb: for links
	X.fromId = function (s) { var m = /^([A-G])(s{0,2}|b{0,2})$/.exec(s || ""); return m ? { l: LET.indexOf(m[1]), a: m[2][0] === "s" ? m[2].length : -m[2].length } : null; };
	X.pc = function (n) { return mod(PCS[n.l] + n.a, 12); };
	X.ROOTS = ["C", "C#", "Db", "D", "D#", "Eb", "E", "F", "F#", "Gb", "G", "G#", "Ab", "A", "A#", "Bb", "B", "Cb"].map(X.note);
	/* "b3" -> {deg: 3, a: -1, st: 3} */
	X.iv = function (t) { var m = /^([b#]*)(\d+)$/.exec(t), a = 0; m[1].split("").forEach(function (c) { a += c === "#" ? 1 : -1; }); var d = +m[2]; return { deg: d, a: a, st: PCS[(d - 1) % 7] + 12 * Math.floor((d - 1) / 7) + a, t: t }; };
	X.up = function (root, t) { var v = X.iv(t), l = (root.l + v.deg - 1) % 7, want = mod(X.pc(root) + v.st, 12), a = mod(want - PCS[l] + 6, 12) - 6; return a > 2 || a < -2 ? simple(want, a < 0) : { l: l, a: a }; };
	function simple(pc, fl) { return X.note((fl ? MM.FLAT : MM.SHARP)[pc]); } X.simple = simple;
	X.pretty = function (t) { return t.replace(/b/g, "♭").replace(/#/g, "♯"); };
	X.ivName = function (t) { return ({ "1": "root", b2: "minor 2nd", "2": "major 2nd", "#2": "raised 2nd", b3: "minor 3rd", "3": "major 3rd", b4: "lowered 4th", "4": "4th", "#4": "raised 4th", b5: "lowered 5th", "5": "5th", "#5": "raised 5th", b6: "minor 6th", "6": "6th", bb7: "lowered 7th", b7: "minor 7th", "7": "major 7th", b9: "lowered 9th", "9": "9th", "#9": "raised 9th", "11": "11th", "#11": "raised 11th", b13: "lowered 13th", "13": "13th" })[t] || X.pretty(t); };

	/* ---------- chords: [id, symbol, name, formula, group, other ways to write it, in plain words]. ids go into links: never rename one ---------- */
	X.CHORDS = [
		["maj", "", "major", "1 3 5", "Basic", "maj M", "bright and settled"], ["min", "m", "minor", "1 b3 5", "Basic", "min -", "darker, sad or serious"], ["5", "5", "power chord", "1 5", "Basic", "", "strong and neutral, the sound of rock guitar"],
		["dim", "dim", "diminished", "1 b3 b5", "Basic", "° o", "tense, wants to move on"], ["aug", "aug", "augmented", "1 3 #5", "Basic", "+", "dreamy and unsettled"], ["sus4", "sus4", "suspended 4th", "1 4 5", "Basic", "sus", "waits to fall back to major"], ["sus2", "sus2", "suspended 2nd", "1 2 5", "Basic", "", "open and airy"],
		["7", "7", "dominant 7th", "1 3 5 b7", "Seventh", "dom7", "bluesy, pulls to the next chord"], ["maj7", "maj7", "major 7th", "1 3 5 7", "Seventh", "M7 Δ", "soft and jazzy"], ["m7", "m7", "minor 7th", "1 b3 5 b7", "Seventh", "min7 -7", "mellow"], ["mMaj7", "m(maj7)", "minor major 7th", "1 b3 5 7", "Seventh", "mM7", "mysterious, spy film"],
		["m7b5", "m7♭5", "half-diminished 7th", "1 b3 b5 b7", "Seventh", "ø ø7", "sad and searching"], ["dim7", "dim7", "diminished 7th", "1 b3 b5 bb7", "Seventh", "°7 o7", "very tense, silent-film suspense"], ["aug7", "aug7", "augmented 7th", "1 3 #5 b7", "Seventh", "7#5 +7", "sharp and restless"], ["augM7", "maj7♯5", "augmented major 7th", "1 3 #5 7", "Seventh", "+M7", "glassy"],
		["7sus4", "7sus4", "7th suspended 4th", "1 4 5 b7", "Seventh", "", "floating, funk and gospel"], ["7b5", "7♭5", "7th flat 5", "1 3 b5 b7", "Seventh", "", "spicy jazz"],
		["6", "6", "major 6th", "1 3 5 6", "Sixth and added", "M6", "sweet and old-fashioned"], ["m6", "m6", "minor 6th", "1 b3 5 6", "Sixth and added", "min6", "bittersweet"], ["69", "6/9", "6th with 9th", "1 3 5 6 9", "Sixth and added", "6add9", "warm ending chord"], ["add9", "add9", "major with added 9th", "1 3 5 9", "Sixth and added", "add2", "bright with a shimmer"], ["madd9", "m(add9)", "minor with added 9th", "1 b3 5 9", "Sixth and added", "", "tender"], ["add11", "add11", "major with added 11th", "1 3 5 11", "Sixth and added", "add4", "folk ring"],
		["9", "9", "dominant 9th", "1 3 5 b7 9", "Ninth and more", "", "funk"], ["maj9", "maj9", "major 9th", "1 3 5 7 9", "Ninth and more", "M9", "lush"], ["m9", "m9", "minor 9th", "1 b3 5 b7 9", "Ninth and more", "min9", "smooth soul"], ["7b9", "7♭9", "7th flat 9", "1 3 5 b7 b9", "Ninth and more", "", "dramatic pull"], ["7s9", "7♯9", "7th sharp 9", "1 3 5 b7 #9", "Ninth and more", "", "the Hendrix chord"], ["9sus4", "9sus4", "9th suspended 4th", "1 4 5 b7 9", "Ninth and more", "", "wide open"],
		["11", "11", "dominant 11th", "1 3 5 b7 9 11", "Ninth and more", "", "dense"], ["m11", "m11", "minor 11th", "1 b3 5 b7 9 11", "Ninth and more", "min11", "deep and calm"], ["maj7s11", "maj7♯11", "major 7th sharp 11", "1 3 5 7 #11", "Ninth and more", "", "film magic"], ["7s11", "7♯11", "7th sharp 11", "1 3 5 b7 #11", "Ninth and more", "", "cartoon and jazz"], ["13", "13", "dominant 13th", "1 3 5 b7 9 13", "Ninth and more", "", "rich big-band sound"], ["maj13", "maj13", "major 13th", "1 3 5 7 9 13", "Ninth and more", "", "very full"], ["m13", "m13", "minor 13th", "1 b3 5 b7 9 13", "Ninth and more", "", "very full and dark"], ["7b13", "7♭13", "7th flat 13", "1 3 5 b7 b13", "Ninth and more", "", "dark pull"]
	].map(function (c) { return { id: c[0], sym: c[1], name: c[2], f: c[3].split(" "), group: c[4], alt: c[5], say: c[6] }; });
	/* ---------- scales ---------- */
	X.SCALES = [
		["major", "Major", "1 2 3 4 5 6 7", "Common", "Ionian, do re mi", "happy, clear"], ["minor", "Natural minor", "1 2 b3 4 5 b6 b7", "Common", "Aeolian", "sad, serious"], ["majpent", "Major pentatonic", "1 2 3 5 6", "Common", "five notes", "open, folk and country. No wrong notes"], ["minpent", "Minor pentatonic", "1 b3 4 5 b7", "Common", "five notes", "the rock solo scale"], ["blues", "Blues", "1 b3 4 b5 5 b7", "Common", "minor blues", "gritty"], ["majblues", "Major blues", "1 2 b3 3 5 6", "Common", "", "sweet blues"],
		["harm", "Harmonic minor", "1 2 b3 4 5 b6 7", "Common", "", "minor with a strong pull home"], ["mel", "Melodic minor", "1 2 b3 4 5 6 7", "Common", "jazz minor", "minor that climbs smoothly"], ["chrom", "Chromatic", "1 b2 2 b3 3 4 #4 5 b6 6 b7 7", "Common", "all twelve notes", "every key"],
		["dorian", "Dorian", "1 2 b3 4 5 6 b7", "Modes", "", "minor but hopeful"], ["phrygian", "Phrygian", "1 b2 b3 4 5 b6 b7", "Modes", "", "Spanish, dark"], ["lydian", "Lydian", "1 2 3 #4 5 6 7", "Modes", "", "floating, wonder"], ["mixo", "Mixolydian", "1 2 3 4 5 6 b7", "Modes", "dominant", "major with a rock edge"], ["locrian", "Locrian", "1 b2 b3 4 b5 b6 b7", "Modes", "", "unstable"],
		["phrdom", "Phrygian dominant", "1 b2 3 4 5 b6 b7", "World and colour", "Spanish gypsy, Hijaz, Freygish", "Middle Eastern and flamenco"], ["dharm", "Double harmonic", "1 b2 3 4 5 b6 7", "World and colour", "Byzantine, Arabic", "ornate, surf rock Misirlou"], ["hungmin", "Hungarian minor", "1 2 b3 #4 5 b6 7", "World and colour", "gypsy minor", "dramatic"], ["hungmaj", "Hungarian major", "1 #2 3 #4 5 6 b7", "World and colour", "", "bright and strange"], ["ukrdor", "Ukrainian Dorian", "1 2 b3 #4 5 6 b7", "World and colour", "Romanian minor", "Eastern European"], ["neapmin", "Neapolitan minor", "1 b2 b3 4 5 b6 7", "World and colour", "", "tragic opera"], ["neapmaj", "Neapolitan major", "1 b2 b3 4 5 6 7", "World and colour", "", "shadowy"],
		["hira", "Hirajoshi", "1 2 b3 5 b6", "World and colour", "Japan, koto", "calm and sad"], ["insen", "In Sen", "1 b2 4 5 b7", "World and colour", "Japan", "still"], ["iwato", "Iwato", "1 b2 4 b5 b7", "World and colour", "Japan", "eerie"], ["egypt", "Egyptian", "1 2 4 5 b7", "World and colour", "suspended pentatonic", "neutral"], ["pelog", "Pelog style", "1 b2 b3 5 b6", "World and colour", "Bali, gamelan, close to it on a piano", "bell-like"],
		["lyddom", "Lydian dominant", "1 2 3 #4 5 6 b7", "Jazz", "overtone, acoustic", "bright and bluesy"], ["altered", "Altered", "1 b2 #2 3 b5 b6 b7", "Jazz", "super Locrian", "maximum tension"], ["bebdom", "Bebop dominant", "1 2 3 4 5 6 b7 7", "Jazz", "", "runs that land on the beat"], ["bebmaj", "Bebop major", "1 2 3 4 5 b6 6 7", "Jazz", "", "swinging"], ["whole", "Whole tone", "1 2 3 #4 #5 b7", "Jazz", "", "dream sequence"], ["dimhw", "Diminished, half-whole", "1 b2 #2 3 #4 5 6 b7", "Jazz", "octatonic", "tense and even"], ["dimwh", "Diminished, whole-half", "1 2 b3 4 b5 b6 6 7", "Jazz", "octatonic", "tense and even"], ["augsc", "Augmented", "1 #2 3 5 #5 7", "Jazz", "", "puzzling"]
	].map(function (s) { return { id: s[0], name: s[1], f: s[2].split(" "), group: s[3], alt: s[4], say: s[5] }; });
	var byC = {}, byS = {}; X.CHORDS.forEach(function (c) { byC[c.id] = c; c.st = c.f.map(function (t) { return X.iv(t).st; }); c.set = mask(0, c.st); }); X.SCALES.forEach(function (s) { byS[s.id] = s; s.st = s.f.map(function (t) { return X.iv(t).st; }); });
	X.chord = function (id) { return byC[id] || null; }; X.scale = function (id) { return byS[id] || null; };
	function mask(r, st) { var m = 0; st.forEach(function (x) { m |= 1 << mod(r + x, 12); }); return m; } X.mask = mask;
	X.spell = function (root, f) { return f.map(function (t) { return X.up(root, t); }); };
	X.bad = function (notes) { return notes.reduce(function (n, x) { return n + (Math.abs(x.a) > 1 ? 3 : 0) + Math.abs(x.a); }, 0); };
	/* the other name of the same key, when it is easier to write: D♯ major -> E♭ major. null = fine as it is */
	X.easier = function (root, f) { var me = X.bad(X.spell(root, f)), best = null, b = me; X.ROOTS.forEach(function (r) { if (X.pc(r) === X.pc(root) && r.l !== root.l) { var q = X.bad(X.spell(r, f)); if (q < b) { b = q; best = r; } } }); return best && (me - b >= 2) ? best : null; };
	X.root = function (pc, f) { var best = null, b = 1e9; X.ROOTS.forEach(function (r) { if (X.pc(r) !== pc) return; var q = X.bad(X.spell(r, f)) + (r.a < 0 ? 0.1 : 0) + (r.l === 0 && r.a < 0 ? 0.5 : 0); if (q < b) { b = q; best = r; } }); return best; };

	/* ---------- a chord laid out as sound: midi list from the root up, inversion 0, 1, 2 ... ---------- */
	X.voice = function (root, chord, base, inv) { var pc = X.pc(root), b = base + mod(pc - base, 12), a = chord.st.map(function (s) { return b + s; }).sort(function (p, q) { return p - q; }), i; for (i = 0; i < (inv || 0) % a.length; i++) { var x = a.shift(); while (x <= a[a.length - 1]) x += 12; a.push(x); } return a; };
	/* smooth voice leading: 3 to 5 notes near `prev`, bass root added below */
	X.lead = function (pcs, prev, mid) { var best = null, bc = 1e9, n = pcs.length, c = mid || 64; for (var lo = c - 12; lo <= c + 3; lo++) for (var i = 0; i < n; i++) { if (mod(lo, 12) !== pcs[i]) continue; var v = pcs.map(function (p) { return lo + mod(p - lo, 12); }).sort(function (p, q) { return p - q; }), cost = Math.abs(v.reduce(function (p, q) { return p + q; }, 0) / n - c) * 0.4; if (prev) v.forEach(function (x) { cost += Math.min.apply(null, prev.map(function (y) { return Math.abs(x - y); })); }); for (var k = 1; k < n; k++) if (v[k] - v[k - 1] === 1) cost += 1.5; if (cost < bc) { bc = cost; best = v; } } return best; };

	/* ---------- which chord is this? midis (or pitch classes with the lowest first) -> ranked names ----------
	   keyFlats: true / false / null (no key). Each: {root, chord, bass | null, inv, miss: "5" | null, text, score} */
	X.identify = function (midis, keyFlats) {
		var ms = midis.slice().sort(function (p, q) { return p - q; }), bass = mod(ms[0], 12), have = mask(0, ms), n = bits(have), out = []; if (n < 2) return out;
		for (var r = 0; r < 12; r++) if (have >> r & 1) X.CHORDS.forEach(function (c, ci) {
			var full = mask(r, c.st), miss = null; if (full !== have) { if (c.id === "5" || c.st.length < 4 && n < 3 || !(c.f.indexOf("5") >= 0) || (full & ~(1 << mod(r + 7, 12))) !== have) return; miss = "5"; }
			var inv = r === bass ? 0 : c.st.map(function (s) { return mod(r + s, 12); }).indexOf(bass), score = (miss ? 6 : 0) + (inv ? 3.2 : 0) + (c.st.length - 3) * 0.5 + ci * 0.06; if (inv && c.group === "Basic") score -= 1; if (inv && /^(6|m6|sus2|sus4|69|add11|7sus4)$/.test(c.id)) score += 2; if (c.id === "aug" || c.id === "dim7") score += inv ? 2 : -1;
			var fl = keyFlats, rt = fl == null ? X.root(r, c.f) : simple(r, fl); if (fl != null && X.bad(X.spell(rt, c.f)) > 5) rt = X.root(r, c.f); var bs = inv ? X.spell(rt, c.f)[inv] : null;
			var plain = inv > 0 && { add9: ['9', 'maj'], madd9: ['9', 'min'], add11: ['11', 'maj'] }[c.id]; if (plain && c.f[inv] === plain[0]) { c = byC[plain[1]]; inv = 0; score -= 1; }   // D under C E G is written C/D
			out.push({ root: rt, chord: c, bass: bs, inv: Math.max(0, inv), miss: miss, text: X.name(rt, c, bs), score: score });
		});
		return out.sort(function (p, q) { return p.score - q.score; });
	};
	/* the notes above a foreign bass: C over B♭ and so on, when nothing else fits */
	X.slash = function (midis, keyFlats) { var ms = midis.slice().sort(function (p, q) { return p - q; }), b = mod(ms[0], 12), rest = ms.filter(function (m) { return mod(m, 12) !== b; }); if (bits(mask(0, rest)) < 3) return null; var l = X.identify(rest, keyFlats).filter(function (x) { return !x.miss && x.chord.st.length <= 4; })[0]; if (!l) return null; var bn = simple(b, keyFlats == null ? l.root.a < 0 || X.pc(l.root) === 5 || X.bad(X.spell(l.root, l.chord.f)) && X.spell(l.root, l.chord.f).some(function (x) { return x.a < 0; }) : keyFlats); return { root: l.root, chord: l.chord, bass: bn, inv: 0, miss: null, text: X.name(l.root, l.chord, bn), score: 9 }; };
	X.name = function (root, chord, bass) { return X.show(root) + chord.sym + (bass ? "/" + X.show(bass) : ""); };
	X.INTERVALS = ["same note", "minor 2nd (half step)", "major 2nd (whole step)", "minor 3rd", "major 3rd", "perfect 4th", "tritone", "perfect 5th", "minor 6th", "major 6th", "minor 7th", "major 7th", "octave"];
	function bits(m) { var n = 0; while (m) { n += m & 1; m >>= 1; } return n; } X.bits = bits;
	/* scales that hold all these notes, with the given root or any; fewest extra notes first */
	X.scalesWith = function (pcs, root) { var have = mask(0, pcs), o = []; for (var r = 0; r < 12; r++) { if (root != null && r !== root) continue; X.SCALES.forEach(function (s, i) { if (s.id === "chrom") return; var m = mask(r, s.st); if ((have & ~m) === 0) o.push({ root: X.root(r, s.f), scale: s, extra: bits(m) - bits(have), i: i }); }); } return o.sort(function (p, q) { return p.i - q.i || p.extra - q.extra; }); };

	/* ---------- keys ---------- */
	var ROM = ["I", "II", "III", "IV", "V", "VI", "VII"], MAJ = PCS;
	/* chords built on each note of a 7-note scale by taking every second note. size 3 or 4 */
	X.degrees = function (root, scale, size) {
		if (scale.st.length !== 7) return []; var ns = X.spell(root, scale.f), minor = scale.st[2] === 3 && scale.st[1] === 2 && scale.st[3] === 5 && scale.st[4] === 7;
		return ns.map(function (r, i) {
			var st = []; for (var k = 0; k < size; k++) { var j = i + 2 * k; st.push(scale.st[j % 7] + 12 * Math.floor(j / 7) - scale.st[i]); } var ch = X.CHORDS.filter(function (c) { return c.st.length === size && c.st.every(function (x, q) { return x === st[q]; }); })[0];
			if (!ch) return null; return { i: i, root: r, chord: ch, roman: X.roman(scale.f[i], ch, minor && scale.f[i][0] === "b"), text: X.name(r, ch) };
		}).filter(Boolean);
	};
	X.roman = function (deg, ch, plain) { var v = X.iv(deg), low = ch.f.indexOf("b3") >= 0, s = ROM[(v.deg - 1) % 7]; if (low) s = s.toLowerCase(); var tail = { maj: "", min: "", dim: "°", aug: "+", "7": "7", maj7: "maj7", m7: "7", mMaj7: "maj7", m7b5: "ø7", dim7: "°7", augM7: "+maj7", aug7: "+7", "7b5": "7♭5" }[ch.id]; if (tail === undefined) tail = ch.sym.replace(/^m(?!aj)/, ""); return (plain ? "" : v.a < 0 ? "♭".repeat(-v.a) : "♯".repeat(v.a)) + s + tail; };
	/* every known chord whose notes are all in the scale: [{root, chord}] */
	X.fits = function (root, scale) { var m = mask(X.pc(root), scale.st), o = [], ns = X.spell(root, scale.f); ns.forEach(function (r) { X.CHORDS.forEach(function (c) { if ((mask(X.pc(r), c.st) & ~m) === 0) o.push({ root: r, chord: c, text: X.name(r, c) }); }); }); return o; };
	/* keys (major, natural minor, harmonic minor) that hold every one of the chords; [{root, chord}] in, best first */
	X.keysFor = function (list) {
		var o = []; if (!list.length) return o; for (var r = 0; r < 12; r++) ["major", "minor", "harm"].forEach(function (id, k) { var s = byS[id], m = mask(r, s.st), hit = 0, home = 0; list.forEach(function (c, i) { if ((mask(X.pc(c.root), c.chord.st) & ~m) === 0) hit++; if (X.pc(c.root) === r && (c.chord.f.indexOf("b3") >= 0) === (k > 0)) home += i === 0 || i === list.length - 1 ? 1 : 0.4; }); o.push({ root: X.root(r, s.f), scale: s, hit: hit, score: hit * 3 + home - k * 0.35 }); });
		return o.sort(function (p, q) { return q.score - p.score; }).filter(function (x, i, a) { return x.hit === a[0].hit; });
	};
	/* sharps (+) or flats (-) of a major key or its relative minor */
	X.signature = function (root, minor) { var n = X.spell(root, byS[minor ? "minor" : "major"].f); return n.reduce(function (p, q) { return p + q.a; }, 0); };
	X.FIFTHS = ["C", "G", "D", "A", "E", "B", "F#", "Db", "Ab", "Eb", "Bb", "F"].map(X.note); X.FMIN = ["A", "E", "B", "F#", "C#", "G#", "D#", "Bb", "F", "C", "G", "D"].map(X.note);

	/* progressions by degree. q = a chord id that replaces the one from the scale */
	X.PROGS = [
		{ id: "pop", m: 0, name: "Pop hit", d: "1 5 6 4", say: "hundreds of chart songs" }, { id: "fifties", m: 0, name: "Fifties", d: "1 6 4 5", say: "doo-wop" }, { id: "three", m: 0, name: "Three chords", d: "1 4 5 1", say: "folk, rock and country" }, { id: "sad", m: 0, name: "Pop, starting sad", d: "6 4 1 5", say: "the same four, another start" }, { id: "jazz", m: 0, name: "Jazz ending", d: "2:m7 5:7 1:maj7", say: "ii V I, in most jazz tunes" }, { id: "canon", m: 0, name: "Canon", d: "1 5 6 3 4 1 4 5", say: "Pachelbel and many ballads" }, { id: "blues12", m: 0, name: "12-bar blues", d: "1:7 1:7 1:7 1:7 4:7 4:7 1:7 1:7 5:7 4:7 1:7 5:7", say: "one chord per bar" }, { id: "royal", m: 0, name: "Royal road", d: "4:maj7 5:7 3:m7 6", say: "Japanese pop and anime" }, { id: "circle", m: 0, name: "Round the circle", d: "1:maj7 4:maj7 7:m7b5 3:m7 6:m7 2:m7 5:7 1:maj7", say: "each root a fifth down" }, { id: "rock", m: 0, name: "Rock", d: "1 b7:maj 4 1", say: "borrows ♭VII" },
		{ id: "epic", m: 1, name: "Epic", d: "1 6 3 7", say: "film music and rock" }, { id: "anda", m: 1, name: "Andalusian", d: "1 7 6 5:maj", say: "flamenco, step by step down" }, { id: "minpop", m: 1, name: "Minor pop", d: "1 4 7 3", say: "bittersweet" }, { id: "min25", m: 1, name: "Minor jazz ending", d: "2:m7b5 5:7 1:m7", say: "ii V i" }, { id: "minthree", m: 1, name: "Three minor chords", d: "1 4 5:maj 1", say: "tango and folk" }, { id: "minblues", m: 1, name: "Minor blues", d: "1:m7 1:m7 1:m7 1:m7 4:m7 4:m7 1:m7 1:m7 6:7 5:7 1:m7 5:7", say: "one chord per bar" }
	];
	X.prog = function (root, p) { var s = byS[p.m ? "minor" : "major"], dg = X.degrees(root, s, 3); return p.d.split(" ").map(function (t) { var q = t.split(":"), m = /^(b?)(\d)$/.exec(q[0]), i = +m[2] - 1, b = dg[i], c = q[1] ? byC[q[1]] : b.chord, r = m[1] ? X.up(root, "b" + m[2]) : b.root; return { root: r, chord: c, text: X.name(r, c), roman: X.roman(m[1] ? "b" + m[2] : s.f[i], c, !m[1] && s.f[i][0] === "b") }; }); };

	/* ---------- how far apart are two chords? The fingers' total way in half steps, taking the shortest way for each note ---------- */
	X.move = function (a, b) {   // a, b = pitch class lists. {cost, moves: [[from, to, steps]]}; extra notes double the nearest one
		var A = a, B = b, sw = false; if (A.length > B.length) { A = b; B = a; sw = true; } var best = null, n = B.length;
		(function rec(i, used, cost, mv) { if (best && cost >= best.cost) return; if (i === n) { if (used === (1 << A.length) - 1) best = { cost: cost, moves: mv.slice() }; return; } for (var k = 0; k < A.length; k++) { var d = mod(B[i] - A[k] + 6, 12) - 6; mv.push(sw ? [B[i], A[k], -d] : [A[k], B[i], d]); rec(i + 1, used | 1 << k, cost + Math.abs(d), mv); mv.pop(); } })(0, 0, 0, []); return best;
	};

	/* ---------- shapes on a fretted neck that a hand can play ----------
	   shapes(pcs, {need, bass, tuning, frets}) -> [{f: fret per string (-1 = not played), fing: finger per string (0 none, 1 to 4), barre: {fret, from, to} | null, base, score}]
	   pcs[0] = root; need = notes that must be there; bass = lowest note wanted or null */
	X.shapes = function (pcs, o) {
		var tun = o.tuning, S = tun.length, max = o.frets || 15, all = mask(0, pcs), need = o.need ? mask(0, o.need) : all, out = [], seen = {}, minS = Math.min(S, Math.max(bits(need), S > 4 ? 4 : 3)); if (bits(all) < 3) minS = 2;
		var low = tun.map(function (m, i) { return i; }).sort(function (p, q) { return tun[p] - tun[q]; }), reent = low[0] !== 0;
		for (var base = 1; base <= max - 2; base++) {
			var ch = tun.map(function (m) { var a = [-1]; if (all >> mod(m, 12) & 1) a.push(0); for (var f = base; f <= Math.min(max, base + (base < 5 ? 3 : 4)); f++) if (all >> mod(m + f, 12) & 1) a.push(f); return a; });
			(function rec(s, cur, played, have) {
				if (played + S - s < minS) return; if (s === S) { if ((have & need) === need) test(cur, base); return; }
				for (var i = 0; i < ch[s].length; i++) { var f = ch[s][i]; if (f >= 0) { var st0 = cur.findIndex(function (x) { return x >= 0; }), mu = 0; if (st0 >= 0) for (var q = st0; q < s; q++) if (cur[q] < 0) mu++; if (mu > 1) continue; } cur.push(f); rec(s + 1, cur, played + (f >= 0 ? 1 : 0), f >= 0 ? have | 1 << mod(tun[s] + f, 12) : have); cur.pop(); }
			})(0, [], 0, 0);
		}
		function test(f, base) {
			var k = f.join(); if (seen[k]) return; var fr = f.filter(function (x) { return x > 0; }), lo = fr.length ? Math.min.apply(null, fr) : 0; if (lo > base || (fr.length && lo !== base) || (!fr.length && base > 1)) return; seen[k] = 1;
			var snd = f.map(function (x, i) { return x < 0 ? null : tun[i] + x; }).filter(function (x) { return x != null; }), bs = mod(Math.min.apply(null, snd), 12); if (o.bass != null && bs !== o.bass) return;
			var fg = X.fingers(f); if (!fg) return; var first = f.findIndex(function (x) { return x >= 0; }), last = S - 1; while (f[last] < 0) last--; var inner = 0, gaps = 0, i; for (i = first; i <= last; i++) if (f[i] < 0) inner++; gaps = S - (last - first + 1);
			var open = f.filter(function (x) { return x === 0; }).length, hi = fr.length ? Math.max.apply(null, fr) : 0, miss = bits(all) - bits(mask(0, snd)), dup = 0; for (i = 1; i < S; i++) if (f[i] >= 0 && f[i - 1] >= 0 && tun[i] + f[i] === tun[i - 1] + f[i - 1]) dup++;
			var holes = f.filter(function (x, q) { return x === 0 && f.slice(0, q).some(function (y) { return y > 0; }) && f.slice(q).some(function (y) { return y > 0; }); }).length, two = bits(all) < 3;   // open strings between held ones
			/* small numbers are better: low on the neck, all strings, few fingers, no holes; open strings far from the hand sound odd */
			var sc = lo * 0.75 + (hi - lo) * 0.5 + inner * 4.5 + (two ? Math.abs(last - first - 2) * 2 : (S - 1 - last) * 3.6) + first * (two ? 1.6 : reent ? 3.5 : 1.4) + fg.n * 0.35 + (fg.barre ? 1.6 : 0) + fg.cost + miss * 2.5 + dup * 1.5 + (open && lo > 3 ? 3 : 0) + (lo > 1 && (holes > 1 || (holes && fr.length > 3)) ? 2 : 0) - (open ? 0.6 : 0) + (o.bass == null && bs !== pcs[0] ? 0.4 : 0);
			out.push({ f: f.slice(), fing: fg.fing, barre: fg.barre, base: lo, hi: hi, open: open, miss: miss, notes: snd, score: sc });
		}
		out.sort(function (p, q) { return p.score - q.score; });
		/* drop a shape that is another one with a string left out at the same place */
		o.pcs2 = bits(all) < 3; var keep = []; out.forEach(function (s) { if (o.pcs2 || !keep.some(function (k) { return k.f.every(function (x, i) { return x === s.f[i] || s.f[i] < 0; }); })) keep.push(s); }); return keep;
	};
	/* which finger goes where, or null when no hand can do it. Lower fret = lower finger; on one fret the finger nearer the thumb string comes first; finger 1 may lie flat */
	X.fingers = function (f) {
		var S = f.length, pos = []; f.forEach(function (x, i) { if (x > 0) pos.push([x, i]); }); pos.sort(function (p, q) { return p[0] - q[0] || p[1] - q[1]; }); if (!pos.length) return { fing: f.map(function () { return 0; }), barre: null, n: 0, cost: 0 };
		var lo = pos[0][0], best = null, same = pos.filter(function (p) { return p[0] === lo; }); function far(fr) { return fr < 5 ? 0 : fr < 9 ? 1 : 2; }
		function fit(rest, first, barre) {   // rest gets fingers from `first` on
			var k = rest.length, av = 5 - first; if (k > av) return; (function rec(i, fn, used) {
				if (i === k) { var c = 0, w = barre ? [[lo, 1]] : [], j; rest.forEach(function (p, q) { w.push([p[0], used[q], p[1]]); }); for (j = 1; j < w.length; j++) { var df = w[j][0] - w[j - 1][0], dn = w[j][1] - w[j - 1][1]; if (df > dn + (dn === 1 && w[j - 1][1] > 1 ? (far(lo) ? 1 : 0) : 1)) return; if (df < dn && df > 0) c += 0.15 * (dn - df); if (df > dn) c += 0.9 * (df - dn); if (df === 0 && w[j - 1][2] != null) { if (dn > 1) c += 0.3; if (Math.abs(w[j][2] - w[j - 1][2]) > 3) c += 1; } } var span = w[w.length - 1][0] - w[0][0]; if (span > 3 + (lo >= 5 ? 1 : 0) || (span > 3 && lo < 5)) return; if (span === 3) c += lo < 4 ? 1 : 0.5; if (span > 3) c += 2.2; if (rest.filter(function (p) { return p[0] === rest[0][0]; }).length > 3) return; if (used[0] === 2 && !barre) c += 0.2;
					if (!best || c + (barre ? 0.8 : 0) < best.cost) { var fg = f.map(function () { return 0; }); if (barre) same.forEach(function (p) { fg[p[1]] = 1; }); rest.forEach(function (p, q) { fg[p[1]] = used[q]; }); best = { fing: fg, barre: barre, n: k + (barre ? 1 : 0), cost: c + (barre ? 0.8 : 0) }; } return; }
				for (var x = fn; x <= 4 - (k - i - 1); x++) { used.push(x); rec(i + 1, x + 1, used); used.pop(); }
			})(0, first, []);
		}
		fit(pos, 1, null);
		/* flat first finger: from the lowest-numbered string it holds to the last one; everything under it must be at or above that fret */
		if (same.length >= 2) { var a = same[0][1], b = same[same.length - 1][1], ok = true; for (var i = a; i <= b; i++) if (f[i] < lo && f[i] !== -1) ok = false; for (i = b + 1; i < S; i++) if (f[i] === 0) ok = false;   /* the flat finger comes from the thin-string side, so nothing beyond it can ring open */ if (ok) fit(pos.filter(function (p) { return p[0] > lo; }), 2, { fret: lo, from: a, to: b }); } return best;
	};
	/* shapes for a chord: leaves out the 5th (and the 9th under 11 / 13) when a neck has too few strings; root in the bass unless another bass is asked for */
	X.chordShapes = function (root, chord, tuning, o) {
		o = o || {}; var r = X.pc(root), pcs = chord.st.map(function (s) { return mod(r + s, 12); }), need = pcs.slice(), S = tuning.length; if (chord.st.length > 3) { var i5 = chord.f.indexOf("5"); if (i5 >= 0) need.splice(i5, 1); } if (chord.st.length > 5) need = need.filter(function (p) { var t = chord.f[pcs.indexOf(p)]; return !(t === "9" && chord.f.length > 5) && !(t === "11" && chord.id === "13"); }); if (S < 5 && need.length > S) need = need.filter(function (p) { return p !== r; }).slice(-S);
		var reent = tuning[0] !== Math.min.apply(null, tuning) || S < 5; return X.shapes(pcs, { tuning: tuning, need: need, bass: o.bass != null ? o.bass : reent ? null : r, frets: o.frets || 15 });
	};
	g.MESChord = X; if (typeof module !== "undefined" && module.exports) module.exports = X;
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

/* MES Chords & Scales (mes.fm/chords). Theory = MESChord (lib.js), notes and tunings = MESMusic, page helpers + sound = MESKitM.
   One pair of instruments (piano, neck) serves four views: look, key, map, name. `shown` = what they light up. */
(function () {
	"use strict";
	var X = window.MESChord, M = window.MESMusic, K = window.MESKitM, root = document.getElementById("ch"); if (!X || !M || !K || !root) return;
	var $ = K.$, esc = K.esc, mod = M.mod, DEF = { v: "look", r: "C", t: "c", c: "maj", s: "major", i: 0, k: "C", km: "major", z: 3, n: "gtr", p: "", lh: false, pi: true, ne: true, lab: "n", fr: 15, inst: "piano", bpm: 90, loop: false, cm: "key", mk: false, mr: "C", mq: "maj" };
	var st = K.store("mes-chords:v1", DEF, ["v", "r", "t", "c", "s", "i", "k", "km", "z", "n", "p", "mr", "mq"]), S = st.S, SEVEN = X.SCALES.filter(function (s) { return s.st.length === 7; }), NECKS = M.TUNINGS.filter(function (t) { return t.id !== "banjo"; });
	function has(l, v) { return l.indexOf(v) >= 0; }
	function fix() {
		if (!has(["look", "key", "map", "name"], S.v)) S.v = "look"; ["r", "k", "mr"].forEach(function (k) { if (!X.fromId(S[k])) S[k] = "C"; }); if (S.t !== "s") S.t = "c"; if (!X.chord(S.c)) S.c = "maj"; if (!X.scale(S.s)) S.s = "major"; if (!SEVEN.some(function (s) { return s.id === S.km; })) S.km = "major"; if (S.z !== 4) S.z = 3; if (!NECKS.some(function (t) { return t.id === S.n; })) S.n = "gtr"; S.i = Math.max(0, Math.round(S.i)) % X.chord(S.c).f.length; if (!has([12, 15, 22], S.fr)) S.fr = 15; if (S.mq !== "min") S.mq = "maj"; S.bpm = K.clamp(S.bpm, 40, 200); if (!has(["piano", "pluck", "organ"], S.inst)) S.inst = "piano";
	} fix();
	function R(k) { return X.fromId(S[k]); } function key() { return X.scale(S.km); } function tun() { return M.tuning(S.n); }
	function un(s) { return s.split("_").map(function (t) { var a = t.split("."), r = X.fromId(a[0]), c = X.chord(a[1]); return r && c ? { root: r, chord: c } : null; }).filter(Boolean).slice(0, 64); } var tray = un(S.p); function pack() { S.p = tray.map(function (c) { return X.id(c.root) + "." + c.chord.id; }).join("_"); }
	function pcsOf(c) { var r = X.pc(c.root); return c.chord.st.map(function (s) { return mod(r + s, 12); }); }
	function txt(c) { return X.name(c.root, c.chord); }

	/* ---------- what the instruments show: {pcs: {pc: {n: written note, d: degree}}, midis: [exact keys] | null, strong: root pc} ---------- */
	var shown = null, shape = 0, moreSh = false, shapes = [], cur = null, sel = [], strFret = {}, held = {}, oct = 0;
	function cls(d) { var n = +String(d).replace(/\D/g, ""); return n === 1 ? 1 : n === 3 ? 3 : n === 5 ? 5 : 7; } function clsC(d, sus) { return sus && (d === "4" || d === "2") ? 3 : cls(d); }
	function show(rt, f, midis, name) { var ns = X.spell(rt, f), o = {}, sus = f.indexOf("3") < 0 && f.indexOf("b3") < 0 && f.length < 6; ns.forEach(function (n, i) { o[X.pc(n)] = { n: X.show(n), d: X.pretty(f[i]), k: clsC(f[i], sus) }; }); shown = { pcs: o, midis: midis, root: rt, f: f, name: name }; }
	function showChord(c, midis) { cur = c; show(c.root, c.chord.f, midis || X.voice(c.root, c.chord, 48, 0), txt(c)); shapeList(c); paintInst(); }

	/* ---------- sound ---------- */
	var timers = [], runId = 0;
	function later(f, s) { timers.push(setTimeout(f, Math.max(0, s * 1000))); } function quiet() { timers.forEach(clearTimeout); timers = []; K.hush(); lite([]); }
	function g(n) { return 0.62 / Math.sqrt(Math.max(1, n)); }
	function hit(ms, at, dur, inst) { inst = inst || S.inst; var gp = inst === "pluck" ? 0.028 : 0; ms.forEach(function (m, i) { K.play(m, { inst: inst, at: (at || 0) + i * gp, dur: dur, gain: g(ms.length) }); }); later(function () { lite(ms); }, at || 0); }
	function line(ms, step, dur) { quiet(); if (!K.audio()) return; ms.forEach(function (m, i) { K.play(m, { inst: S.inst, at: i * step, dur: dur || step * 1.4, gain: 0.42 }); later(function () { lite([m]); }, i * step); }); later(function () { lite([]); }, ms.length * step + 0.2); return ms.length * step; }
	var liteNow = []; function lite(ms) { liteNow = ms; [].forEach.call($("ch-piano").querySelectorAll("[data-m]"), function (e) { e.classList.toggle("dn", has(ms, +e.dataset.m)); }); }
	function curMidis() { if (S.v === "name") return sel.slice(); if (S.inst === "pluck" && shapes[shape] && cur) return shapes[shape].notes.slice(); return shown && shown.midis ? shown.midis.slice() : []; }
	function isScale() { return S.v === "look" && S.t === "s"; }
	function play1() { var m = curMidis(); if (!m.length || !K.audio()) return; if (isScale()) { line(m, 0.3); return; } quiet(); hit(m, 0, 2.4); later(function () { lite([]); }, 1.6); }
	function play2() { var m = curMidis(); if (!m.length) return; var t = line(m, 0.3, 1.6); if (!isScale() && t) { hit(m, t + 0.05, 2.2); later(function () { lite([]); }, t + 1.6); } }
	function play3() { var m = curMidis(); if (!m.length) return; line(m.concat(m.slice(0, -1).reverse()), 60 / S.bpm / 2); }
	/* a row of chords, each moving as little as possible from the one before */
	function sing(c, prev) { var p = pcsOf(c); if (p.length > 4) p = p.filter(function (_, i) { return c.chord.f[i] !== "5"; }).slice(0, 5); return X.lead(p, prev, 62); } function low(c) { return 36 + mod(X.pc(c.root) - 4, 12) + 4; }
	function run(list, onAt, onEnd) {
		quiet(); if (!list.length || !K.audio()) return false; var id = ++runId, prev = null, i = 0, bar = 60 / S.bpm * 2; (function next() { if (id !== runId) return; if (i >= list.length) { if (S.loop && onEnd !== 0) i = 0; else { lite([]); if (onEnd) onEnd(); return; } } var c = list[i], v = sing(c, prev); prev = v; hit([low(c)].concat(v), 0, bar * 0.95); onAt(i, c, v); i++; timers.push(setTimeout(next, bar * 1000)); })(); return true;
	}
	function stopRun() { runId++; quiet(); $("ch-run").textContent = "▶ Play all"; $("ch-run").setAttribute("aria-pressed", "false"); [].forEach.call(root.querySelectorAll(".on"), function (e) { e.classList.remove("on"); }); wander(false); }

	/* ---------- piano ---------- */
	var P0 = 48, P1 = 83, LETTERS = { KeyA: 60, KeyW: 61, KeyS: 62, KeyE: 63, KeyD: 64, KeyF: 65, KeyT: 66, KeyG: 67, KeyY: 68, KeyH: 69, KeyU: 70, KeyJ: 71, KeyK: 72, KeyO: 73, KeyL: 74, KeyP: 75, Semicolon: 76 }, capOf = {};
	function black(m) { return has([1, 3, 6, 8, 10], mod(m, 12)); }
	function dot(x, y, r, d, dim, small) { var t = S.lab === "n" ? d.n : d.d; return '<g class="nd' + (dim ? " dim" : "") + '"><circle class="d' + d.k + '" cx="' + x + '" cy="' + y + '" r="' + r + '"/><text class="dl" x="' + x + '" y="' + (y + r * 0.34) + '" text-anchor="middle" font-size="' + (t.length > 2 ? r * 0.75 : r * (small ? 0.95 : 1)) + '">' + t + "</text></g>"; }
	function piano() {
		var w = 0, W = 34, H = 132, a = "", b = "", d = "", keys = {}; capOf = {}; for (var c in LETTERS) capOf[LETTERS[c] + oct * 12] = c === "Semicolon" ? ";" : c.slice(3);
		for (var m = P0; m <= P1; m++) if (!black(m)) { keys[m] = w * W; a += '<rect class="wk" data-m="' + m + '" x="' + w * W + '" y="0" width="' + W + '" height="' + H + '" rx="3"/>'; w++; }
		for (m = P0; m <= P1; m++) if (black(m)) { keys[m] = keys[m - 1] + W - 10; b += '<rect class="bkk" data-m="' + m + '" x="' + keys[m] + '" y="0" width="20" height="82" rx="2"/>'; }
		for (m = P0; m <= P1; m++) { var bk = black(m), x = keys[m] + (bk ? 10 : W / 2), q = shown && shown.pcs[mod(m, 12)], full = shown && shown.midis ? has(shown.midis, m) : !!q; if (S.v === "name") { q = has(sel, m) ? selDot(m) : null; full = true; } if (q && (full || isScale())) d += dot(x, bk ? 66 : 108, bk ? 9.5 : 13, q, !full); else if (S.v === "name" && capOf[m]) d += '<text class="' + (bk ? "bkl" : "kl") + '" x="' + x + '" y="' + (bk ? 74 : 122) + '" text-anchor="middle">' + capOf[m] + "</text>"; else if (!bk && mod(m, 12) === 0) d += '<text class="kl" x="' + x + '" y="124" text-anchor="middle">C' + (m / 12 - 1) + "</text>"; }
		var s = $("ch-piano"); s.setAttribute("viewBox", "0 0 " + w * W + " " + H); s.style.minWidth = "560px"; s.innerHTML = a + b + d; lite(liteNow);
	}
	function selDot(m) { var id = found && found.root ? X.spell(found.root, found.chord.f) : null, pc = mod(m, 12), i = id ? id.findIndex(function (n) { return X.pc(n) === pc; }) : -1; return i >= 0 ? { n: X.show(id[i]), d: X.pretty(found.chord.f[i]), k: cls(found.chord.f[i]) } : { n: M.name(m, flatKey()), d: "?", k: 7 }; }
	function flatKey() { return X.signature(R("k"), key().st[2] === 3) < 0; }

	/* ---------- neck ---------- */
	function neck() {
		var t = tun(), n = t.midi.length, F = S.fr, FW = 48, OP = 40, SP = 25, top = 16, W = OP + F * FW + 10, H = top + (n - 1) * SP + 40, o = "", hits = "", d = "", i, f, x = function (v) { return S.lh ? W - v : v; }, y = function (s) { return top + (n - 1 - s) * SP; }, box = function (v, w) { return S.lh ? W - v - w : v; };
		o += '<rect class="nk" x="' + box(OP, F * FW) + '" y="' + (top - 12) + '" width="' + F * FW + '" height="' + ((n - 1) * SP + 24) + '" rx="3"/>'; [3, 5, 7, 9, 12, 15, 17, 19, 21].forEach(function (q) { if (q > F) return; var cx = x(OP + (q - 0.5) * FW), my = top + (n - 1) * SP / 2; if (q === 12) o += '<circle class="inl" cx="' + cx + '" cy="' + (my - SP) + '" r="5"/><circle class="inl" cx="' + cx + '" cy="' + (my + SP) + '" r="5"/>'; else o += '<circle class="inl" cx="' + cx + '" cy="' + my + '" r="5"/>'; o += '<text class="fn" x="' + cx + '" y="' + (H - 6) + '" text-anchor="middle">' + q + "</text>"; });
		for (f = 1; f <= F; f++) o += '<line class="fr" x1="' + x(OP + f * FW) + '" x2="' + x(OP + f * FW) + '" y1="' + (top - 12) + '" y2="' + (top + (n - 1) * SP + 12) + '"/>'; o += '<line class="nut" x1="' + x(OP) + '" x2="' + x(OP) + '" y1="' + (top - 12) + '" y2="' + (top + (n - 1) * SP + 12) + '"/>';
		var sh = S.v !== "name" && !isScale() && cur && shapes[shape] ? shapes[shape].f : null; for (i = 0; i < n; i++) { o += '<line class="st" stroke-width="' + (0.9 + (1 - i / n) * 2.2) + '" x1="' + x(OP) + '" x2="' + x(OP + F * FW) + '" y1="' + y(i) + '" y2="' + y(i) + '"/>'; for (f = 0; f <= F; f++) { var m = t.midi[i] + f, cx = x(f ? OP + (f - 0.5) * FW : OP / 2 - 2), q = null, dim = false; hits += '<rect class="hit" data-m="' + m + '" data-s="' + i + '" data-f="' + f + '" x="' + (cx - (f ? FW / 2 : 18)) + '" y="' + (y(i) - SP / 2) + '" width="' + (f ? FW : 36) + '" height="' + SP + '"/>'; if (S.v === "name") { if (strFret[i] === f) q = selDot(m); } else if (shown) { q = shown.pcs[mod(m, 12)]; dim = sh ? sh[i] !== f : false; } if (sh && sh[i] < 0 && !f) continue; if (q) d += dot(cx, y(i), 11.5, q, dim, true); else if (!f) d += '<text class="fn" x="' + cx + '" y="' + (y(i) + 4) + '" text-anchor="middle">' + M.name(m, !!t.fl) + "</text>"; } if (sh && sh[i] < 0) d += '<text class="fn" x="' + x(OP / 2 - 2) + '" y="' + (y(i) + 5) + '" text-anchor="middle" font-weight="700">✕</text>'; }
		var s = $("ch-neck"); s.setAttribute("viewBox", "0 0 " + W + " " + H); s.style.minWidth = Math.min(W, (root.clientWidth < 520 ? 44 : 34) * F) + "px"; s.innerHTML = o + hits + d;
	}
	function shapeList(c, bass) { shape = 0; shapes = []; if (!c || tun().group === "Violin family") return; shapes = X.chordShapes(c.root, c.chord, tun().midi, { bass: bass == null ? undefined : bass, frets: 15 }).slice(0, 30); }
	function shapeSvg(s) {
		var n = s.f.length, lo = s.hi <= 4 ? 1 : s.base, rows = 5, w = 92, sx = (w - 34) / (n - 1), x = function (i) { return 20 + (S.lh ? n - 1 - i : i) * sx; }, o = "", i; for (i = 0; i < n; i++) o += '<line class="sg" x1="' + x(i) + '" x2="' + x(i) + '" y1="18" y2="93"/>'; for (i = 0; i <= rows; i++) o += '<line class="' + (i === 0 && lo === 1 ? "sn" : "sg") + '" x1="20" x2="' + (w - 14) + '" y1="' + (18 + i * 15) + '" y2="' + (18 + i * 15) + '"/>'; if (lo > 1) o += '<text class="sx" x="1" y="30" font-size="11">' + lo + "</text>";
		if (s.barre) { var a = x(s.barre.from), b = x(s.barre.to), by = 18 + (s.barre.fret - lo + 0.5) * 15; o += '<rect class="sd" x="' + (Math.min(a, b) - 5.5) + '" y="' + (by - 5.5) + '" width="' + (Math.abs(a - b) + 11) + '" height="11" rx="5.5"/>'; }
		s.f.forEach(function (f, i) { if (f < 0) o += '<text class="sx" x="' + x(i) + '" y="13" font-size="11" text-anchor="middle">✕</text>'; else if (!f) o += '<circle class="so" cx="' + x(i) + '" cy="9" r="3.6"/>'; else { var y = 18 + (f - lo + 0.5) * 15; o += '<circle class="sd" cx="' + x(i) + '" cy="' + y + '" r="6"/><text class="sdt" x="' + x(i) + '" y="' + (y + 3.4) + '" font-size="9.5" text-anchor="middle">' + s.fing[i] + "</text>"; } }); return '<svg viewBox="0 0 ' + w + ' 96" aria-hidden="true">' + o + "</svg>";
	}
	function paintShapes() {
		var on = !!cur && !isScale() && S.v !== "name" && S.ne; $("ch-shapes").hidden = !on || (!shapes.length && tun().group === "Violin family"); if ($("ch-shapes").hidden) return; var l = moreSh ? shapes : shapes.slice(0, 6); $("ch-shl").textContent = shapes.length ? "Ways to hold " + (shown.name || "") + " (" + tun().group.toLowerCase() + ", easiest first). Numbers = fingers" : "No comfortable shape for this chord on these strings. Play a few of its notes from the neck above.";
		$("ch-shs").innerHTML = l.map(function (s, i) { var t = s.f.map(function (f) { return f < 0 ? "x" : f; }).join(s.hi > 9 ? " " : ""); return '<button type="button" class="ch-sh" data-i="' + i + '" aria-pressed="' + (i === shape) + '" aria-label="Shape ' + t + '" title="Play it and show it on the neck">' + shapeSvg(s) + t + "</button>"; }).join(""); $("ch-moresh").hidden = shapes.length <= 6; $("ch-moresh").textContent = moreSh ? "Fewer shapes" : "All " + shapes.length + " shapes";
	}
	function paintInst() { $("ch-pbox").hidden = !S.pi; $("ch-nbox").hidden = !S.ne; if (S.pi) piano(); if (S.ne) neck(); paintShapes(); }

	/* ---------- pressing the instruments ---------- */
	function press(m, inst) { K.play(m, { inst: inst, dur: 1.6, gain: 0.45 }); lite([m]); clearTimeout(press.t); press.t = setTimeout(function () { lite([]); }, 350); }
	var glide = null; $("ch-piano").addEventListener("pointerdown", function (e) { var k = e.target.closest("[data-m]"); if (!k) return; var m = +k.dataset.m; press(m, S.inst === "pluck" ? "piano" : S.inst); glide = m; if (S.v === "name") { strFret = {}; toggle(m); } }); $("ch-piano").addEventListener("pointermove", function (e) { if (glide == null || !e.buttons || e.pointerType === "touch" || S.v === "name") return; var k = document.elementFromPoint(e.clientX, e.clientY); k = k && k.closest && k.closest("#ch-piano [data-m]"); if (k && +k.dataset.m !== glide) { glide = +k.dataset.m; press(glide, S.inst === "pluck" ? "piano" : S.inst); } }); window.addEventListener("pointerup", function () { glide = null; });
	$("ch-neck").addEventListener("click", function (e) { var k = e.target.closest("[data-m]"); if (!k) return; var m = +k.dataset.m, s = k.dataset.s, f = +k.dataset.f; press(m, "pluck"); if (S.v !== "name") return; if (!Object.keys(strFret).length) sel = []; if (strFret[s] === f) delete strFret[s]; else strFret[s] = f; sel = Object.keys(strFret).map(function (i) { return tun().midi[i] + strFret[i]; }).sort(num); named(); });
	function num(a, b) { return a - b; } function toggle(m) { var i = sel.indexOf(m); if (i >= 0) sel.splice(i, 1); else sel.push(m); sel.sort(num); named(); }
	/* keys held down on a computer or MIDI keyboard: the first new key after a pause starts a new chord */
	function down(m, inst) { if (held[m]) return; if (S.v === "name") { if (!Object.keys(held).length) { sel = []; strFret = {}; } if (!has(sel, m)) sel.push(m); sel.sort(num); } held[m] = K.play(m, { inst: inst || (S.inst === "pluck" ? "piano" : S.inst), gain: 0.4 }) || true; lite(Object.keys(held).map(Number)); if (S.v === "name") named(); }
	function up(m) { var h = held[m]; if (!h) return; delete held[m]; if (h !== true) K.hush([h]); lite(Object.keys(held).map(Number)); }

	/* ---------- name my chord ---------- */
	var found = null;
	function named() {
		var l = X.identify(sel, null); if (!l.length && sel.length > 3) { var s = X.slash(sel, null); if (s) l = [s]; } if (l.length) { var inKey = X.mask(X.pc(R("k")), key().st), have = X.mask(0, sel); if ((have & ~inKey) === 0 && (S.k !== "C" || S.km !== "major")) { var l2 = X.identify(sel, flatKey()); if (l2.length) l = l2; } }
		found = l[0] || null; var u = sel.map(function (m) { return mod(m, 12); }).filter(function (p, i, a) { return a.indexOf(p) === i; }), h = "";
		if (!sel.length) h = "Press keys on the piano, or one spot on each string. The name appears here."; else if (u.length === 1) h = "<b>" + selDot(sel[0]).n + "</b>One note. Add more."; else if (u.length === 2 && (!found || found.chord.id !== "5")) h = "<b>" + M.name(sel[0], flatKey()) + " " + M.name(sel[sel.length - 1], flatKey()) + "</b>Two notes: " + X.INTERVALS[mod(sel[sel.length - 1] - sel[0], 12)] + ".";
		else if (!found) h = "<b>?</b>No common chord has exactly these notes: " + u.map(function (p) { return M.name(p, flatKey()); }).join(", ") + ". Take one away.";
		else { var sp = X.spell(found.root, found.chord.f); h = "<b>" + found.text + "</b>" + X.show(found.root) + " " + found.chord.name + ": " + sp.filter(function (n) { return has(u, X.pc(n)); }).map(X.show).join(", ") + (found.bass ? found.inv ? ". " + ["", "First", "Second", "Third", "Fourth", "Fifth"][found.inv] + " inversion: " + X.show(found.bass) + " is the lowest note" : ", with " + X.show(found.bass) + " in the bass" : "") + (found.miss ? ". The 5th is left out" : "") + "."; }
		$("ch-found").innerHTML = h; var seen = {}; $("ch-also").innerHTML = (l.length > 1 ? '<span class="mu-s" style="align-self:center;margin:0">Also: </span>' : "") + l.slice(1).filter(function (x) { if (seen[x.text] || x.text === found.text || x.score > found.score + 7) return false; return (seen[x.text] = 1); }).slice(0, 5).map(function (x) { return '<button type="button" data-c="' + X.id(x.root) + "." + x.chord.id + '">' + x.text + "</button>"; }).join("") + (found ? '<button type="button" data-c="' + X.id(found.root) + "." + found.chord.id + '">Look up ' + txt(found) + "</button>" : "");
		cur = found ? { root: found.root, chord: found.chord } : null; $("ch-p1").disabled = $("ch-p2").disabled = !sel.length; $("ch-add").disabled = !found; paintInst();
	}
	$("ch-also").addEventListener("click", function (e) { var b = e.target.closest("[data-c]"); if (b) { var c = un(b.dataset.c)[0]; look(c); } });
	function look(c) { S.v = "look"; S.t = "c"; S.r = X.id(c.root); S.c = c.chord.id; S.i = 0; all(); play1(); }
	$("ch-clear").addEventListener("click", function () { sel = []; strFret = {}; named(); });
	var midi = null; if (!navigator.requestMIDIAccess) $("ch-midi").hidden = true;
	$("ch-midi").addEventListener("click", function () { K.audio(); navigator.requestMIDIAccess().then(function (a) { midi = a; function wire() { var n = []; a.inputs.forEach(function (i) { n.push(i.name || "keyboard"); i.onmidimessage = msg; }); $("ch-midi").textContent = n.length ? "Connected: " + n.join(", ").slice(0, 40) : "Plug in a MIDI keyboard…"; } wire(); a.onstatechange = wire; }, function () { K.toast("The browser did not allow MIDI"); }); });
	function msg(e) { var d = e.data, c = d[0] & 0xf0; if (c === 0x90 && d[2] > 0) down(d[1]); else if (c === 0x80 || c === 0x90) up(d[1]); }

	/* ---------- look it up ---------- */
	function paintLook() {
		var rt = R("r"), h, f, ez;
		if (S.t === "s") { var s = X.scale(S.s); cur = null; shapes = []; f = s.f; var b = 48 + X.pc(rt), ms = s.st.map(function (q) { return b + q; }).concat(b + 12); show(rt, f, ms, X.show(rt) + " " + s.name); $("ch-title").innerHTML = X.show(rt) + " " + esc(s.name) + (/^(Major|Natural minor|Harmonic minor|Melodic minor|Major pent|Minor pent|Blues|Chromatic)/.test(s.name) ? " <small>scale</small>" : ""); $("ch-sub").textContent = (s.alt ? "Also called " + s.alt + ". " : "") + "Sounds " + s.say + "."; }
		else { var c = X.chord(S.c), ms2 = X.voice(rt, c, 48, S.i); f = c.f; cur = { root: rt, chord: c }; var bass = S.i ? X.spell(rt, f)[S.i] : null; show(rt, f, ms2, X.name(rt, c, bass)); shapeList(cur, bass ? X.pc(bass) : null); $("ch-title").innerHTML = X.name(rt, c, bass) + " <small>" + X.show(rt) + " " + c.name + "</small>"; $("ch-sub").textContent = c.say.charAt(0).toUpperCase() + c.say.slice(1) + "."; }
		ez = X.easier(rt, f); h = ez ? "Easier to read as <button type='button' class='ch-lk' data-ez='" + X.id(ez) + "'>" + X.show(ez) + "</button>. It is the same sound." : ""; $("ch-tip").innerHTML = h; $("ch-tip").hidden = !h; chips(); rel(); paintInst();
	}
	function chips() { var ns = X.spell(shown.root, shown.f); $("ch-notes").innerHTML = ns.map(function (n, i) { var p = shown.pcs[X.pc(n)]; return '<button type="button" class="ch-nt f' + p.k + '" data-i="' + i + '" title="' + esc(X.ivName(shown.f[i])) + '">' + X.show(n) + "<small>" + X.pretty(shown.f[i]) + "</small></button>"; }).join(""); $("ch-notes").hidden = false; }
	$("ch-notes").addEventListener("click", function (e) { var b = e.target.closest("[data-i]"); if (b) press(48 + X.pc(shown.root) + X.iv(shown.f[+b.dataset.i]).st, S.inst); }); $("ch-tip").addEventListener("click", function (e) { var b = e.target.closest("[data-ez]"); if (b) { S[S.v === "key" ? "k" : "r"] = b.dataset.ez; all(); } });
	/* scale -> chords in it; chord -> keys and scales around it */
	var relQ = ""; function rel() {
		var h = "", rt = R("r"); if (S.t === "s") { var fits = X.fits(rt, X.scale(S.s)); h = "<details" + (rel.o ? " open" : "") + "><summary>Chords that fit this scale (" + fits.length + ")</summary><div class='in'><input type='search' class='tu-input' id='ch-rq' placeholder='Search: 7, sus, Am…' aria-label='Search the chords' value='" + esc(relQ) + "'><div class='mu-chips' id='ch-rl' style='margin-top:0.5em;max-height:15em;overflow:auto'></div></div></details>"; $("ch-rel").innerHTML = h; rel.l = fits; relList(); }
		else { var p = pcsOf(cur), sc = X.scalesWith(p), ks = sc.filter(function (x) { return x.scale.id === "major" || x.scale.id === "minor"; }), solo = X.scalesWith(p, X.pc(rt)); h = "<details" + (rel.o ? " open" : "") + "><summary>Keys and scales this chord belongs to</summary><div class='in'>" + (ks.length ? "<span class='mu-s'>Keys that contain it (press to see all chords of the key)</span><div class='mu-chips'>" + ks.map(function (x) { return '<button type="button" data-k="' + X.id(x.root) + "." + x.scale.id + '">' + X.show(x.root) + (x.scale.id === "major" ? " major" : " minor") + "</button>"; }).join("") + "</div>" : "<p class='mu-s'>No major or minor key holds all its notes. It adds colour from outside.</p>") + (solo.length ? "<span class='mu-s'>Scales to improvise over it, from the same root</span><div class='mu-chips'>" + solo.slice(0, 14).map(function (x) { return '<button type="button" data-sc="' + x.scale.id + '">' + x.scale.name + "</button>"; }).join("") + "</div>" : "") + "</div></details>"; $("ch-rel").innerHTML = h; }
		var d = $("ch-rel").querySelector("details"); if (d) d.addEventListener("toggle", function () { rel.o = d.open; }); var q = $("ch-rq"); if (q) q.addEventListener("input", function () { relQ = q.value; relList(); });
	}
	function plain(s) { return s.toLowerCase().replace(/♯/g, "#").replace(/♭/g, "b"); } function relList() { var q = plain(relQ.trim()); $("ch-rl").innerHTML = rel.l.filter(function (x) { return !q || plain(x.text + " " + x.chord.name).indexOf(q) >= 0; }).map(function (x) { return '<button type="button" data-c="' + X.id(x.root) + "." + x.chord.id + '">' + x.text + "</button>"; }).join("") || "<span class='mu-s'>None.</span>"; }
	$("ch-rel").addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; if (b.dataset.c) look(un(b.dataset.c)[0]); else if (b.dataset.k) { var a = b.dataset.k.split("."); S.k = a[0]; S.km = a[1]; S.v = "key"; all(); } else if (b.dataset.sc) { S.t = "s"; S.s = b.dataset.sc; all(); play1(); } });

	/* ---------- key and circle ---------- */
	var picked = 0, turn = 0, degs = [];
	function wedge(i, r0, r1) { var a = (i - 0.5) * Math.PI / 6 - Math.PI / 2, b = a + Math.PI / 6, p = function (r, t) { return (Math.cos(t) * r).toFixed(1) + " " + (Math.sin(t) * r).toFixed(1); }; return "M" + p(r0, a) + "L" + p(r1, a) + "A" + r1 + " " + r1 + " 0 0 1 " + p(r1, b) + "L" + p(r0, b) + "A" + r0 + " " + r0 + " 0 0 0 " + p(r0, a) + "Z"; }
	function circle() {
		var s = $("ch-circle"), h = "", LT = X.FIFTHS.map(function (r) { return simpleUp(r); }), sg = ["", "1♯", "2♯", "3♯", "4♯", "5♯", "6♯ 6♭", "5♭", "4♭", "3♭", "2♭", "1♭"]; if (!s.firstChild) { for (var i = 0; i < 12; i++) { var a = i * Math.PI / 6 - Math.PI / 2, at = function (r) { return 'transform="translate(' + (Math.cos(a) * r).toFixed(1) + " " + (Math.sin(a) * r).toFixed(1) + ')"'; }; [[X.FIFTHS[i], "maj", 118, 178, 148, 21], [X.FMIN[i], "min", 72, 118, 95, 16], [LT[i], "dim", 38, 72, 56, 10.5]].forEach(function (q) { h += '<g class="cs" role="button" tabindex="0" data-c="' + X.id(q[0]) + "." + q[1] + '" aria-label="' + X.show(q[0]) + " " + X.chord(q[1]).name + '"><path class="fo" d="' + wedge(i, q[2], q[3]) + '"/><g ' + at(q[4]) + '><text text-anchor="middle" dy="0.35em" font-size="' + q[5] + '">' + X.show(q[0]) + (q[1] === "min" ? "m" : q[1] === "dim" ? "°" : "") + "</text></g></g>"; }); h += "<g " + at(191) + '><text class="csig" text-anchor="middle" dy="0.35em">' + (sg[i] || "0") + "</text></g>"; } s.innerHTML = '<g class="cg">' + h + "</g>"; }
		var pos = -1, lit = {}; X.degrees(R("k"), key(), 3).forEach(function (d, j) { lit[X.pc(d.root) + d.chord.id] = j ? 1 : 2; }); [].forEach.call(s.querySelectorAll(".cs"), function (e, n) { var c = un(e.dataset.c)[0], v = lit[X.pc(c.root) + c.chord.id]; e.classList.toggle("in", v === 1); e.classList.toggle("hm", v === 2); if (v === 2) pos = Math.floor(n / 3); }); if (pos < 0) pos = 0; var want = -pos * 30, cu = mod(turn, 360); turn += mod(want - cu + 180, 360) - 180; s.firstChild.style.transform = "rotate(" + turn + "deg)"; [].forEach.call(s.querySelectorAll("text"), function (t) { t.style.transform = "rotate(" + -turn + "deg)"; });
	}
	function simpleUp(r) { return X.up(r, "7"); }
	var JOB = { major: ["home", "away", "home", "away", "pull", "home", "pull"], minor: ["home", "away", "home", "away", "pull", "away", "pull"], harm: ["home", "away", "home", "away", "pull", "away", "pull"] };
	function paintKey() {
		var rt = R("k"), sc = key(); degs = X.degrees(rt, sc, S.z); var kn = X.show(rt) + " " + (sc.id === "minor" ? "minor" : sc.name.toLowerCase() === "major" ? "major" : sc.name); $("ch-kl").textContent = "Chords in " + kn; var jb = JOB[sc.id]; picked = Math.min(picked, degs.length - 1);
		$("ch-deg").innerHTML = degs.map(function (d, i) { return '<div class="ch-dg ' + (jb ? jb[d.i] : "") + '"><button type="button" class="a" data-i="' + i + '"><small>' + d.roman + "</small><b>" + d.text + "</b><small>" + X.spell(d.root, d.chord.f).map(X.show).join(" ") + '</small></button><button type="button" class="p" data-p="' + i + '" title="Add to My chords" aria-label="Add ' + d.text + ' to My chords">+</button></div>'; }).join("");
		$("ch-degs").innerHTML = jb ? "Orange edge = feels like home, blue = moves away, purple = pulls back home. Keys <kbd>1</kbd> to <kbd>7</kbd> play them." : "Keys <kbd>1</kbd> to <kbd>7</kbd> play them."; var ez = X.easier(rt, sc.f); $("ch-tip").innerHTML = ez ? "Easier to read as <button type='button' class='ch-lk' data-ez='" + X.id(ez) + "'>" + X.show(ez) + "</button>. It is the same sound." : ""; $("ch-tip").hidden = !ez; circle(); pickDeg(picked, true); progs();
	}
	function pickDeg(i, silent) { var d = degs[i]; if (!d) return; picked = i; var v = X.voice(d.root, d.chord, 48, 0); head(d, d.roman + " in " + $("ch-kl").textContent.slice(10)); showChord({ root: d.root, chord: d.chord }, v); [].forEach.call($("ch-deg").children, function (e, k) { e.classList.toggle("on", k === i); }); if (!silent) play1(); }
	function head(c, sub) { $("ch-title").innerHTML = txt(c) + " <small>" + X.show(c.root) + " " + c.chord.name + "</small>"; $("ch-sub").textContent = sub || ""; show(c.root, c.chord.f, null, txt(c)); chips(); }
	$("ch-deg").addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; if (b.dataset.p) add(degs[+b.dataset.p]); else pickDeg(+b.dataset.i); });
	function circ(e) { var b = e.target.closest(".cs"); if (!b) return; var c = un(b.dataset.c)[0]; if (S.cm === "key" && c.chord.id !== "dim") { S.k = X.id(c.root); S.km = c.chord.id === "min" ? "minor" : "major"; picked = 0; all(); play1(); return; } var i = degs.findIndex(function (d) { return X.pc(d.root) === X.pc(c.root) && d.chord.st.slice(0, 3).join() === c.chord.st.join(); }); if (i >= 0) pickDeg(i); else { head(c, "Not in this key: a guest from outside"); showChord(c); play1(); } }
	$("ch-circle").addEventListener("click", circ); $("ch-circle").addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); circ(e); } });
	function progs() { var m = key().st[2] === 3 ? 1 : 0, q = $("ch-pfind").value.trim().toLowerCase(), rt = R("k"); $("ch-pin").textContent = "in " + X.show(rt) + (m ? " minor" : " major"); $("ch-prs").innerHTML = X.PROGS.filter(function (p) { return q ? (p.name + " " + p.say).toLowerCase().indexOf(q) >= 0 : p.m === m; }).map(function (p) { var l = X.prog(rt, p), w = p.m === m ? "" : p.m ? " (minor)" : " (major)"; return '<button type="button" class="ch-pr" data-p="' + p.id + '"><b>▶ ' + p.name + w + "</b> " + l.map(function (x) { return x.roman; }).join(" ") + "<small>" + l.map(function (x) { return x.text; }).join(" ") + " · " + p.say + "</small></button>"; }).join("") || "<p class='mu-s'>Nothing found. Try blues, jazz or pop.</p>"; }
	$("ch-pfind").addEventListener("input", progs); $("ch-prs").addEventListener("click", function (e) { var b = e.target.closest("[data-p]"); if (!b) return; tray = X.prog(R("k"), X.PROGS.filter(function (p) { return p.id === b.dataset.p; })[0]).map(function (x) { return { root: x.root, chord: x.chord }; }); saveTray(); playTray(); });

	/* ---------- chord map: middle = the chord you hear, direction = circle of fifths, distance = half steps the fingers move ---------- */
	var RAD = [0, 78, 128, 176, 218, 254, 284], nodes = null, trail = [], lastV = null, wand = 0;
	function mapInit() {
		var s = $("ch-map"), h = ""; for (var i = 1; i <= 6; i++) h += '<circle class="rg" r="' + RAD[i] + '"/><text class="rgt" x="4" y="' + (-RAD[i] - 4) + '">' + i + (i === 1 ? " half step" : "") + "</text>"; h += '<g id="ch-lines"></g><polyline class="trl" id="ch-trl"/>'; X.FIFTHS.forEach(function (r, i) { [[r, "maj", i], [X.FMIN[i], "min", i + 0.5]].forEach(function (q) { h += '<g class="mn' + (q[1] === "maj" ? " ma" : "") + '" role="button" tabindex="0" data-c="' + X.id(q[0]) + "." + q[1] + '" data-a="' + q[2] + '"><circle class="fo" r="24"/><text text-anchor="middle" dy="0.35em">' + X.show(q[0]) + (q[1] === "min" ? "m" : "") + "</text></g>"; }); }); s.innerHTML = h; nodes = [].slice.call(s.querySelectorAll(".mn"));
	}
	function mc() { return { root: R("mr"), chord: X.chord(S.mq) }; }
	function paintMap() {
		if (!nodes) mapInit(); var c = mc(), p = pcsOf(c), inK = X.mask(X.pc(R("k")), key().st), pos = {}, ln = "", big = root.clientWidth < 520 ? 1.25 : 1, at = nodes.map(function (n) { var d = un(n.dataset.c)[0], me = X.pc(d.root) === X.pc(c.root) && d.chord === c.chord, mv = X.move(p, pcsOf(d)); return { d: d, me: me, mv: mv, a: +n.dataset.a * Math.PI / 6 - Math.PI / 2, r: me ? 0 : RAD[Math.min(6, mv.cost)], s: me ? 1.75 : (mv.cost < 3 ? 1.08 : 0.92) * big }; });
		/* circles that would cover each other move apart along their rings */
		for (var it = 0; it < 60; it++) for (var i = 0; i < at.length; i++) for (var j = i + 1; j < at.length; j++) { var u = at[i], v = at[j]; if (u.me || v.me) continue; var dx = Math.cos(u.a) * u.r - Math.cos(v.a) * v.r, dy = Math.sin(u.a) * u.r - Math.sin(v.a) * v.r, gap = 24 * (u.s + v.s) + 5 - Math.hypot(dx, dy); if (gap > 0) { var sg = Math.sin(u.a - v.a) >= 0 ? 1 : -1; u.a += sg * gap * 0.3 / u.r; v.a -= sg * gap * 0.3 / v.r; } }
		nodes.forEach(function (n, ni) { var q0 = at[ni], d = q0.d, me = q0.me, mv = q0.mv, a = q0.a, r = q0.r, x = Math.cos(a) * r, y = Math.sin(a) * r, off = S.mk && (X.mask(0, pcsOf(d)) & ~inK) !== 0, same = pcsOf(d).filter(function (q) { return has(p, q); }).length; n.style.transform = "translate(" + x.toFixed(1) + "px," + y.toFixed(1) + "px) scale(" + q0.s + ")"; n.classList.toggle("c", me); n.classList.toggle("lg", n.textContent.length > 2); n.classList.toggle("off", off && !me); n.setAttribute("aria-label", txt(d) + (me ? ", in the middle" : ", " + mv.cost + (mv.cost === 1 ? " half step away" : " half steps away"))); pos[n.dataset.c] = [x, y]; if (!me && same) ln += '<line class="ln" x1="0" y1="0" x2="' + x + '" y2="' + y + '" stroke-width="' + (same === 2 ? 3 : 1) + '" opacity="' + (off ? 0.1 : same === 2 ? 0.6 : 0.3) + '"/>'; if (me) n.parentNode.appendChild(n); });
		$("ch-lines").innerHTML = ln; $("ch-trl").setAttribute("points", trail.slice(-7).concat([X.id(c.root) + "." + c.chord.id]).map(function (t) { var u = un(t)[0], k = Object.keys(pos).filter(function (q) { var w = un(q)[0]; return X.pc(w.root) === X.pc(u.root) && w.chord === u.chord; })[0]; return pos[k].map(function (v) { return v.toFixed(0); }).join(","); }).join(" "));
		$("ch-mkn").textContent = X.show(R("k")) + " " + (S.km === "minor" ? "minor" : key().name.toLowerCase()); $("ch-mk").checked = S.mk; $("ch-back").disabled = !trail.length; $("ch-keep").disabled = !trail.length; head(c, "Shares notes with the chords it has a line to"); if (!lastV) lastV = X.lead(p, null, 62); showChord(c, lastV); mapSay();
	}
	function words(a, b) { var mv = X.move(pcsOf(a), pcsOf(b)), nb = X.spell(b.root, b.chord.f), na = X.spell(a.root, a.chord.f), nn = function (l, p) { var q = l.filter(function (n) { return X.pc(n) === p; })[0]; return q ? X.show(q) : M.name(p); }, stay = [], go = []; mv.moves.forEach(function (m) { if (!m[2]) stay.push(nn(nb, m[1])); else go.push(nn(na, m[0]) + (m[2] > 0 ? " up to " : " down to ") + nn(nb, m[1])); }); return "<b>" + txt(a) + " → " + txt(b) + ":</b> " + (go.join(", ") || "nothing moves") + (stay.length ? ". " + stay.join(" and ") + (stay.length > 1 ? " stay." : " stays.") : ". No note stays."); }
	function mapSay(b) { var c = mc(); $("ch-mapsay").innerHTML = b ? words(c, b) : trail.length ? words(un(trail[trail.length - 1])[0], c) : "Press any chord. It moves to the middle and the others line up around it. Near = smooth, far = surprising."; }
	function go(c, noTrail) { var o = mc(); if (X.pc(o.root) === X.pc(c.root) && o.chord === c.chord) { play1(); return; } if (!noTrail) { trail.push(X.id(o.root) + "." + o.chord.id); if (trail.length > 64) trail.shift(); } S.mr = X.id(c.root); S.mq = c.chord.id; lastV = X.lead(pcsOf(c), lastV, 62); st.save(); paintMap(); paintRoots(); if (K.audio()) { quiet(); hit([low(c)].concat(lastV), 0, 2.2); later(function () { lite([]); }, 1.5); } }
	$("ch-map").addEventListener("click", function (e) { var n = e.target.closest(".mn"); if (n) { if (wand) wander(false); go(un(n.dataset.c)[0]); } }); $("ch-map").addEventListener("keydown", function (e) { var n = e.target.closest(".mn"); if (n && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); e.stopPropagation(); go(un(n.dataset.c)[0]); } }); ["pointerover", "focusin"].forEach(function (t) { $("ch-map").addEventListener(t, function (e) { var n = e.target.closest(".mn"); if (n && !n.classList.contains("c") && e.pointerType !== "touch") mapSay(un(n.dataset.c)[0]); }); }); $("ch-map").addEventListener("pointerleave", function () { mapSay(); });
	function wander(on) { clearInterval(wand); wand = 0; $("ch-wander").setAttribute("aria-pressed", on ? "true" : "false"); $("ch-wander").textContent = on ? "■ Stop" : "Wander by itself"; if (!on) return; var stp = function () { var c = mc(), p = pcsOf(c), inK = X.mask(X.pc(R("k")), key().st), last = trail[trail.length - 1], o = [], tot = 0; nodes.forEach(function (n) { var d = un(n.dataset.c)[0], k = X.move(p, pcsOf(d)).cost; if (!k || n.dataset.c === last || (S.mk && (X.mask(0, pcsOf(d)) & ~inK))) return; var w = Math.pow(0.55, k); tot += w; o.push([d, w]); }); var r = Math.random() * tot; for (var i = 0; i < o.length; i++) { r -= o[i][1]; if (r <= 0) { go(o[i][0]); return; } } }; stp(); wand = setInterval(stp, Math.max(700, 60 / S.bpm * 2000)); }
	$("ch-wander").addEventListener("click", function () { if (!wand) runId++; wander(!wand); if (!wand) quiet(); }); $("ch-back").addEventListener("click", function () { var t = trail.pop(); if (t) go(un(t)[0], true); }); $("ch-keep").addEventListener("click", function () { tray = trail.map(function (t) { return un(t)[0]; }).concat([mc()]).slice(-32); saveTray(); K.toast("Your path is in My chords"); }); $("ch-mk").addEventListener("change", function () { S.mk = this.checked; st.save(); paintMap(); });

	/* ---------- my chords ---------- */
	function add(c) { if (!c) return; tray.push({ root: c.root, chord: c.chord }); saveTray(); K.toast(txt(c) + " added to My chords"); }
	function saveTray() { pack(); st.save(); if ($("ch-run").getAttribute("aria-pressed") === "true") stopRun(); paintTray(); }
	function paintTray() { $("ch-tray").innerHTML = tray.map(function (c, i) { return '<span class="ch-chip"><button type="button" data-i="' + i + '">' + txt(c) + '</button><button type="button" data-x="' + i + '" aria-label="Remove ' + txt(c) + '">✕</button></span>'; }).join("") || "<p class='mu-s'>Press + Add to collect chords here and play them as a song.</p>"; $("ch-run").disabled = !tray.length; var ks = tray.length > 1 ? X.keysFor(tray) : [], full = ks.length && ks[0].hit === tray.length; $("ch-fits").innerHTML = ks.length ? (full ? "These chords fit " : ks[0].hit + " of " + tray.length + " fit ") + ks.slice(0, 3).map(function (k) { return "<button type='button' class='ch-lk' data-k='" + X.id(k.root) + "." + k.scale.id + "'>" + X.show(k.root) + (k.scale.id === "major" ? " major" : k.scale.id === "minor" ? " minor" : " harmonic minor") + "</button>"; }).join(" or ") + "." : ""; }
	$("ch-fits").addEventListener("click", function (e) { var b = e.target.closest("[data-k]"); if (b) { var a = b.dataset.k.split("."); S.k = a[0]; S.km = a[1]; S.v = "key"; all(); } });
	$("ch-tray").addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; if (b.dataset.x) { tray.splice(+b.dataset.x, 1); saveTray(); return; } look(tray[+b.dataset.i]); });
	function playTray() { var ok = run(tray, function (i, c, v) { [].forEach.call($("ch-tray").children, function (e, k) { e.classList.toggle("on", k === i); }); if (S.v !== "map" && S.v !== "name") { head(c, "Playing My chords"); showChord(c, v); } else lite(v); }, stopRun); if (ok) { $("ch-run").textContent = "■ Stop"; $("ch-run").setAttribute("aria-pressed", "true"); } }
	$("ch-run").addEventListener("click", function () { if (this.getAttribute("aria-pressed") === "true") { stopRun(); all(); } else playTray(); }); $("ch-loop").addEventListener("change", function () { S.loop = this.checked; st.save(); }); $("ch-bpm").addEventListener("input", function () { S.bpm = +this.value; $("ch-bpmv").textContent = S.bpm + " beats per minute"; st.save(); });

	/* ---------- controls ---------- */
	function rk() { return S.v === "key" ? "k" : S.v === "map" ? "mr" : "r"; } function rf() { return S.v === "key" ? key().f : S.v === "map" ? X.chord(S.mq).f : S.t === "s" ? X.scale(S.s).f : X.chord(S.c).f; }
	function paintRoots() { var k = rk(), pc = X.pc(R(k)), f = rf(); $("ch-roots").innerHTML = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(function (p) { var on = p === pc, a = on ? R(k) : X.root(p, f), o = black(p) ? X.ROOTS.filter(function (r) { return X.pc(r) === p && r.l !== a.l; })[0] : null; return '<button type="button" class="' + (black(p) ? "bk" : "") + '" data-p="' + p + '" aria-pressed="' + on + '"' + (o ? ' title="Press again to write it as ' + X.show(o) + '"' : "") + ">" + X.show(a) + (o ? "<small>" + X.show(o) + "</small>" : "") + "</button>"; }).join(""); }
	$("ch-roots").addEventListener("click", function (e) { var b = e.target.closest("[data-p]"); if (!b) return; var p = +b.dataset.p, k = rk(), r = R(k); if (X.pc(r) === p) { var o = X.ROOTS.filter(function (q) { return X.pc(q) === p && q.l !== r.l && Math.abs(q.a) < 2 && black(p); })[0]; if (o) S[k] = X.id(o); } else S[k] = X.id(X.root(p, rf())); if (S.v === "map") { S[k] = X.id(r); go({ root: X.pc(r) === p ? r : X.root(p, rf()), chord: X.chord(S.mq) }); return; } picked = 0; all(); play1(); });
	function opts(l, sym) { var gr = "", h = ""; l.forEach(function (c) { if (c.group !== gr) { h += (gr ? "</optgroup>" : "") + '<optgroup label="' + c.group + '">'; gr = c.group; } h += '<option value="' + c.id + '" data-search="' + esc((c.alt || "") + " " + (c.say || "")) + '">' + c.name.charAt(0).toUpperCase() + c.name.slice(1) + (sym && c.sym ? " (" + c.sym + ")" : "") + "</option>"; }); return h + "</optgroup>"; }
	$("ch-c").innerHTML = opts(X.CHORDS, true); $("ch-s").innerHTML = opts(X.SCALES); $("ch-km").innerHTML = opts(SEVEN); $("ch-n").innerHTML = (function () { var gr = "", h = ""; NECKS.forEach(function (t) { if (t.group !== gr) { h += (gr ? "</optgroup>" : "") + '<optgroup label="' + t.group + '">'; gr = t.group; } h += '<option value="' + t.id + '" data-search="' + t.group + " " + t.t + '">' + (/^(Guitar|Bass|Ukulele)$/.test(t.group) ? t.group + ": " : "") + t.name + "</option>"; }); return h + "</optgroup>"; })();
	var QC = ["maj", "min", "7", "maj7", "m7", "sus4", "sus2", "dim", "aug", "add9", "9"], QS = ["major", "minor", "majpent", "minpent", "blues", "dorian", "mixo", "harm"];
	function quick() { var c = S.t === "c", l = c ? QC : QS, v = c ? S.c : S.s; $("ch-quick").innerHTML = l.map(function (id) { var o = c ? X.chord(id) : X.scale(id); return '<button type="button" data-q="' + id + '" aria-pressed="' + (id === v) + '">' + (c ? { maj: "major", min: "minor" }[id] || o.sym : o.name) + "</button>"; }).join(""); } $("ch-quick").addEventListener("click", function (e) { var b = e.target.closest("[data-q]"); if (b) { if (S.t === "c") { S.c = b.dataset.q; S.i = 0; } else S.s = b.dataset.q; all(); play1(); } });
	$("ch-c").addEventListener("change", function () { S.c = this.value; S.i = 0; all(); play1(); }); $("ch-s").addEventListener("change", function () { S.s = this.value; all(); play1(); }); $("ch-km").addEventListener("change", function () { S.km = this.value; picked = 0; all(); }); $("ch-n").addEventListener("change", function () { S.n = this.value; strFret = {}; all(); });
	function ck(id, k) { $(id).addEventListener("change", function () { S[k] = this.checked; all(); }); } ck("ch-lh", "lh"); ck("ch-pi", "pi"); ck("ch-ne", "ne");
	var ch = [K.choice($("ch-view"), [["look", "Look it up"], ["key", "Key and circle"], ["map", "Chord map"], ["name", "Name my chord"]], function () { return S.v; }, function (v) { stopRun(); S.v = v; all(); }), K.choice($("ch-kind"), [["c", "Chord"], ["s", "Scale"]], function () { return S.t; }, function (v) { S.t = v; all(); }), K.choice($("ch-size"), [[3, "3 notes"], [4, "4 notes (7ths)"]], function () { return S.z; }, function (v) { S.z = v; all(); }), K.choice($("ch-cmode"), [["key", "Press = choose the key"], ["play", "Press = hear the chord"]], function () { return S.cm; }, function (v) { S.cm = v; st.save(); }), K.choice($("ch-lab"), [["n", "Note names"], ["d", "Numbers"]], function () { return S.lab; }, function (v) { S.lab = v; all(); }), K.choice($("ch-fr"), [[12, "12 frets"], [15, "15"], [22, "22"]], function () { return S.fr; }, function (v) { S.fr = v; all(); }), K.choice($("ch-inst"), [["piano", "Piano"], ["pluck", "Guitar"], ["organ", "Organ"]], function () { return S.inst; }, function (v) { S.inst = v; st.save(); play1(); })];
	function inv() { var c = X.chord(S.c), on = S.v === "look" && S.t === "c" && c.f.length > 2; $("ch-invb").hidden = !on; if (!on) return; $("ch-inv").innerHTML = X.spell(R("r"), c.f).map(function (n, i) { return '<button type="button" data-i="' + i + '" aria-pressed="' + (i === S.i) + '">' + X.show(n) + "</button>"; }).join(""); } $("ch-inv").addEventListener("click", function (e) { var b = e.target.closest("[data-i]"); if (b) { S.i = +b.dataset.i; all(); play1(); } });
	$("ch-p1").addEventListener("click", play1); $("ch-p2").addEventListener("click", play2); $("ch-p3").addEventListener("click", play3); $("ch-add").addEventListener("click", function () { add(cur); }); $("ch-shs").addEventListener("click", function (e) { var b = e.target.closest("[data-i]"); if (!b) return; shape = +b.dataset.i; neck(); paintShapes(); quiet(); if (K.audio()) hit(shapes[shape].notes, 0, 2.6, "pluck"); }); $("ch-moresh").addEventListener("click", function () { moreSh = !moreSh; paintShapes(); });
	$("ch-link").addEventListener("click", function () { K.copy(st.link(), "Link copied: it opens what you see"); }); $("ch-reset").addEventListener("click", function () { stopRun(); for (var k in DEF) S[k] = DEF[k]; tray = []; trail = []; lastV = null; sel = []; strFret = {}; all(); });
	var HELP = { look: "Pick a <b>root note</b>, then a chord or scale. It lights up on the piano and the neck. Press any key or fret to hear it. Orange is the root, the note everything is built on.", key: "Pick a <b>key</b> above or on the circle. The lit patch shows its seven chords: they always sound good together. Press them to hear them, <b>+</b> collects them under My chords.", map: "The middle chord is the one you hear. <b>Near chords change little, far ones a lot.</b> A thick line means two shared notes. Wander around, listen, and keep the path you like.", name: "Press the notes you are playing: on the piano, on the neck, with the letter keys, or on a MIDI keyboard. The page tells you what the chord is called." };
	document.addEventListener("keydown", function (e) {
		if (e.ctrlKey || e.metaKey || e.altKey || K.typing(e)) return; var m = LETTERS[e.code], t = e.target; if (t.closest && t.closest(".ss, [role=listbox], summary, #mes-search")) return;
		if (m != null) { if (!e.repeat) down(m + oct * 12); e.preventDefault(); } else if ((e.code === "KeyZ" || e.code === "KeyX") && !e.repeat) { Object.keys(held).forEach(up); oct = K.clamp(oct + (e.code === "KeyX" ? 1 : -1), -1, 1); if (S.pi) piano(); } else if (/^[1-7]$/.test(e.key) && S.v === "key") pickDeg(+e.key - 1); else if (e.key === " " && !(t.closest && t.closest("button, a, input, [role=button]"))) { e.preventDefault(); play1(); }
	}); document.addEventListener("keyup", function (e) { var m = LETTERS[e.code]; if (m != null) up(m + oct * 12); }); window.addEventListener("blur", function () { Object.keys(held).forEach(up); }); document.addEventListener("visibilitychange", function () { if (document.hidden) { if (wand) wander(false); if ($("ch-run").getAttribute("aria-pressed") === "true") stopRun(); quiet(); } }); window.addEventListener("pagehide", quiet);

	function all() {
		fix(); ch.forEach(function (x) { x.paint(); }); var v = S.v; $("ch-pick").hidden = v === "name"; $("ch-cw").hidden = !(v === "look" && S.t === "c"); $("ch-sw").hidden = !(v === "look" && S.t === "s"); $("ch-kw").hidden = v !== "key"; $("ch-kind").hidden = v !== "look"; $("ch-quick").hidden = v !== "look"; $("ch-keyv").hidden = v !== "key"; $("ch-mapv").hidden = v !== "map"; $("ch-namev").hidden = v !== "name"; root.querySelector(".ch-now").hidden = v === "name"; $("ch-notes").hidden = v === "name"; $("ch-rel").hidden = v !== "look"; if (v !== "look" && v !== "key") $("ch-tip").hidden = true;
		$("ch-c").value = S.c; $("ch-s").value = S.s; $("ch-km").value = S.km; $("ch-n").value = S.n; $("ch-lh").checked = S.lh; $("ch-pi").checked = S.pi; $("ch-ne").checked = S.ne; $("ch-loop").checked = S.loop; $("ch-bpm").value = S.bpm; $("ch-bpmv").textContent = S.bpm + " beats per minute"; $("ch-help").innerHTML = HELP[v]; $("ch-p1").disabled = $("ch-p2").disabled = false; $("ch-p3").hidden = v === "name"; $("ch-add").disabled = false; $("ch-add").hidden = isScale();
		if (v !== "name") paintRoots(); quick(); inv(); paintTray(); progs(); if (v === "look") paintLook(); else if (v === "key") paintKey(); else if (v === "map") paintMap(); else { shown = null; named(); } st.save();
	}
	K.volume($("ch-vol")); K.help($("ch-helpb"), $("ch-help"), "mes-chords:help"); all(); K.panel($("ch-app"), $("ch-bar"), $("ch-stage"), function () {}); if (window.MESSelect) MESSelect.auto($("ch-app"), 10);
	window.MESChordsDebug = { S: S, all: all, sel: function (a) { sel = a.slice(); strFret = {}; named(); return $("ch-found").textContent; }, go: go, shapes: function () { return shapes; }, tray: function () { return tray; }, play: run, un: un };
})();
