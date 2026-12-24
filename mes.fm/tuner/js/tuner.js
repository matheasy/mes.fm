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

/* MESTuner: the pure part of mes.fm/tuner. Finds the pitch of a short piece of sound (needs MESMusic for notes).
   Method: autocorrelation of a Hann-windowed frame divided by the autocorrelation of the window (Boersma 1993), done with an FFT.
   The first strong peak gives the period; the peaks at 2, 3, 4 ... periods then sharpen it, because an error is divided by the count. */
(function (g) {
	"use strict";
	var U = {}, MM = g.MESMusic || (typeof require !== "undefined" ? require("../music-kit/lib.js") : null);
	/* in-place radix-2 FFT with tables kept per size */
	var tabs = {};
	function fft(re, im) {
		var n = re.length, i, j, k, t = tabs[n]; if (!t) { t = tabs[n] = { c: new Float64Array(n / 2), s: new Float64Array(n / 2) }; for (i = 0; i < n / 2; i++) { t.c[i] = Math.cos(2 * Math.PI * i / n); t.s[i] = Math.sin(2 * Math.PI * i / n); } }
		for (i = 1, j = 0; i < n; i++) { for (k = n >> 1; j & k; k >>= 1) j ^= k; j ^= k; if (i < j) { var a = re[i]; re[i] = re[j]; re[j] = a; a = im[i]; im[i] = im[j]; im[j] = a; } }
		for (var len = 2; len <= n; len <<= 1) { var h = len >> 1, st = n / len; for (i = 0; i < n; i += len) for (j = 0, k = 0; j < h; j++, k += st) { var c = t.c[k], s = -t.s[k], p = i + j, q = p + h, xr = re[q] * c - im[q] * s, xi = re[q] * s + im[q] * c; re[q] = re[p] - xr; im[q] = im[p] - xi; re[p] += xr; im[p] += xi; } }
	}
	U.fft = fft;
	function acf(x, N) { var re = new Float64Array(N), im = new Float64Array(N), i; for (i = 0; i < x.length; i++) re[i] = x[i]; fft(re, im); for (i = 0; i < N; i++) { re[i] = re[i] * re[i] + im[i] * im[i]; im[i] = 0; } fft(re, im); return re; }
	var wins = {};
	function win(n, N) { var w = wins[n]; if (!w) { var a = new Float64Array(n); for (var i = 0; i < n; i++) a[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * (i + 0.5) / n); var r = acf(a, N), z = r[0]; for (i = 0; i < N; i++) r[i] /= z; w = wins[n] = { a: a, r: r }; } return w; }
	U.rms = function (x) { var s = 0, m = 0, i, n = x.length; for (i = 0; i < n; i++) m += x[i]; m /= n; for (i = 0; i < n; i++) s += (x[i] - m) * (x[i] - m); return Math.sqrt(s / n); };

	/* detect(samples, rate, {min, max}) -> {f, clear (0 to 1), rms} or null. Good down to about 5 periods in the frame */
	U.detect = function (x, sr, o) {
		o = o || {}; var n = x.length, N = 1; while (N < n * 1.5) N <<= 1; var w = win(n, N), y = new Float64Array(n), m = 0, i, e = 0;
		for (i = 0; i < n; i++) m += x[i]; m /= n; for (i = 0; i < n; i++) { y[i] = (x[i] - m) * w.a[i]; e += y[i] * y[i]; } if (!(e > 1e-12)) return null;
		var r = acf(y, N), z = r[0], hi = Math.min(Math.floor(n / 2) - 2, Math.ceil(sr / (o.min || 25))), lo = Math.max(2, Math.floor(sr / (o.max || 5000)));
		for (i = 0; i <= hi + 30; i++) r[i] = r[i] / z / w.r[i];
		/* top of the curve near a sample. Short periods make sharp peaks between the samples, so there the curve is first drawn finely (sinc interpolation, exact for sampled sound) */
		function at(v) { var c = Math.floor(v), s = 0, j, q, W = 24; if (v === c) return r[c]; for (j = c - W + 1; j <= c + W; j++) { q = v - j; s += r[Math.abs(j)] * Math.sin(Math.PI * q) / (Math.PI * q) * (0.5 + 0.5 * Math.cos(Math.PI * q / W)); } return s; }
		function para(a, b, c) { var d = a - 2 * b + c, p = d < 0 ? (a - c) / (2 * d) : 0; return p > 1 || p < -1 ? 0 : p; }
		function top(k, fine) {
			var p = para(r[k - 1], r[k], r[k + 1]), v = r[k] - (r[k - 1] - r[k + 1]) * p / 4, x = k + p; if (!fine) return [x, v];
			for (var h = 0.35; h > 0.02; h *= 0.4) for (var z2 = 0; z2 < 3; z2++) { var m0 = at(x), q = para(at(x - h), m0, at(x + h)); x += q * h; if (Math.abs(q) < 0.6) break; } return [x, at(x)];
		}
		var pk = [], up = false, best = 0; for (i = 1; i < lo && r[i] > 0.3; i++) { /* down from the peak at zero */ }
		for (i = Math.max(1, Math.min(i, lo)); i <= hi; i++) { if (r[i] < 0) up = true; if (r[i] > r[i - 1] && r[i] >= r[i + 1] && r[i] > 0.2 && (up || dip(i))) { var t = top(i); if (t[0] >= lo) { pk.push([t[0], t[1], i]); if (t[1] > best) best = t[1]; } } }
		function dip(k) { for (var j = 1; j < k; j++) if (r[j] < r[k] - 0.12) return true; return false; }
		if (!pk.length || best < (o.clear || 0.5)) return null;
		/* the shortest period that is nearly as strong as the strongest one */
		var c0 = null; for (i = 0; i < pk.length; i++) if (pk[i][1] >= Math.min(best, 1) * 0.9) { c0 = pk[i]; break; }
		var fine = c0[0] < 160; if (fine) c0 = top(c0[2], true); var T = c0[0], clear = Math.min(1, c0[1]), k = 2;
		/* sharpen with later periods while they stay strong and where expected */
		for (; k <= 24 && T * k < hi - 1; k += fine && k > 6 ? 3 : 1) { var c = Math.round(T * k), b = c, q; for (q = c - 2; q <= c + 2; q++) if (r[q] > r[b]) b = q; if (r[b] < clear * (fine ? 0.6 : 0.93) || r[b] < r[b - 1] || r[b] < r[b + 1]) break; var tt = top(b, fine)[0] / k; if (Math.abs(tt / T - 1) > 0.006) break; T = tt; }
		return { f: sr / T, clear: clear, rms: Math.sqrt(e / n / 0.375) };
	};
	/* the page's way in: `buf` = the latest samples (newest at the end). High notes use a short piece and react fast, low notes a long one */
	U.listen = function (buf, sr, o) {
		var L = Math.min(buf.length, Math.pow(2, Math.round(Math.log2(sr * 0.09)))), a = U.detect(buf.subarray(buf.length - L), sr, o);
		if (a && a.f * L / sr > 14) return a; var M = Math.min(buf.length, L * 2), b = M > L ? U.detect(buf.subarray(buf.length - M), sr, o) : null; if (b && b.f * M / sr > 11) return b;
		var D = Math.min(buf.length, L * 4), d = D > M ? U.detect(buf.subarray(buf.length - D), sr, o) : null; return d || b || a;
	};

	/* calm needle: middle of the last few readings; a jump to another note starts again after two readings agree */
	U.smooth = function (size) {
		var a = [], odd = null; size = size || 7;
		return { add: function (f) {
			if (a.length) { var ref = med(a); if (Math.abs(1200 * Math.log2(f / ref)) > 45) { if (odd && Math.abs(1200 * Math.log2(f / odd)) < 45) { a = [odd, f]; odd = null; return med(a); } odd = f; return ref; } }
			odd = null; a.push(f); if (a.length > size) a.shift(); return med(a);
		}, clear: function () { a = []; odd = null; }, count: function () { return a.length; } };
	};
	function med(a) { var s = a.slice().sort(function (p, q) { return p - q; }), n = s.length, k = Math.max(1, Math.floor(n / 2)), o = Math.floor((n - k) / 2), t = 0; for (var i = 0; i < k; i++) t += s[o + i]; return t / k; }

	/* which string of a tuning is meant: the nearest one; the one before stays until another is clearly nearer */
	U.string = function (f, midis, a4, last) {
		var b = -1, bd = 1e9; midis.forEach(function (m, i) { var d = Math.abs(MM.cents(f, MM.freq(m, a4))); if (d < bd - 1e-6) { bd = d; b = i; } });
		if (last != null && last >= 0 && last < midis.length && last !== b) { var dl = Math.abs(MM.cents(f, MM.freq(midis[last], a4))); if (dl < bd + 40) b = last; }
		return { i: b, cents: MM.cents(f, MM.freq(midis[b], a4)) };
	};
	U.say = function (cents, strings) { var a = Math.abs(cents); if (a <= 3) return "In tune"; var lo = cents < 0; return (a > 60 ? "Much too " : a > 12 ? "Too " : "A little ") + (lo ? "low" : "high") + (strings ? lo ? ": tighten the string" : ": loosen the string" : ""); };
	/* written note of a transposing instrument: B♭ clarinet reads C when B♭ sounds */
	U.TRANS = [["0", "Concert pitch (C)", 0], ["bb", "B♭ instruments (trumpet, clarinet, tenor and soprano sax)", 2], ["eb", "E♭ instruments (alto and baritone sax)", 9], ["f", "F instruments (French horn)", 7], ["a", "A clarinet", 3]];
	g.MESTuner = U; if (typeof module !== "undefined" && module.exports) module.exports = U;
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

/* MES Tuner (mes.fm/tuner). Pitch = MESTuner (lib.js), notes and tunings = MESMusic, page helpers + sound = MESKitM. */
(function () {
	"use strict";
	var U = window.MESTuner, M = window.MESMusic, K = window.MESKitM, root = document.getElementById("tn"); if (!U || !M || !K || !root) return;
	var $ = K.$, DEF = { t: "gtr", c: "", a4: 440, fl: false, tr: "0", gate: 30, mic: "" }, st = K.store("mes-tuner:v1", DEF, ["t", "c", "a4", "fl", "tr"]), S = st.S;
	function fix() { if (S.t !== "any" && S.t !== "own" && !M.tuning(S.t)) S.t = "gtr"; S.a4 = Math.round(K.clamp(S.a4, 400, 480) * 10) / 10; S.gate = K.clamp(S.gate, 0, 100); if (!U.TRANS.some(function (x) { return x[0] === S.tr; })) S.tr = "0"; } fix();
	function strings() { return S.t === "any" ? null : S.t === "own" ? M.parseTuning(S.c || "E A D G B E") || [] : M.tuning(S.t).midi; }
	function shift() { return S.t === "any" ? U.TRANS.filter(function (x) { return x[0] === S.tr; })[0][2] : 0; } function flats() { var t = M.tuning(S.t); return S.fl || !!(t && t.fl); }
	function nm(m, o) { return M.name(m + shift(), flats(), o); }

	/* ---------- microphone ---------- */
	var stream = null, node = null, an = null, buf = null, poll = 0, sm = U.smooth(7), got = null, lost = 0, hist = [], lock = -1, near = -1, done = {}, good = 0, demo = null, ref = null, asking = false, level = 0;
	function gateRms() { return Math.pow(10, (-66 + S.gate * 0.44) / 20); }
	function err(t) { $("tn-err").innerHTML = t; $("tn-err").hidden = !t; }
	function session(t) { try { if (navigator.audioSession) navigator.audioSession.type = t; } catch (e) { /* older Safari */ } }
	function analyser() { var ac = K.ac(); an = ac.createAnalyser(); an.fftSize = 16384; buf = new Float32Array(16384); return an; }
	function micOn() {
		if (asking) return; err(""); if (!window.isSecureContext || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { err("<b>This browser gives web pages no microphone.</b> Open mes.fm/tuner in Safari, Chrome, Edge or Firefox. You can still press a string to hear its note and tune by ear."); return; }
		if (!K.audio()) return; demoOff(); hushRef(); asking = true; $("tn-mic").textContent = "Waiting for your OK…"; session("play-and-record"); var want = { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 }; if (S.mic) want.deviceId = { ideal: S.mic };
		navigator.mediaDevices.getUserMedia({ audio: want }).then(function (s) {
			asking = false; stream = s; node = K.ac().createMediaStreamSource(s); node.connect(analyser()); s.getAudioTracks()[0].addEventListener("ended", function () { micOff(); err("<b>The microphone was disconnected.</b> Plug it in and turn it on again."); }); if (pick) pick.refresh(); run();
		}).catch(function (e) {
			asking = false; session("playback"); btn(); var n = e && e.name; err(n === "NotAllowedError" || n === "SecurityError" ? "<b>The microphone is blocked for this page.</b> Press the icon at the left of the address bar, allow the microphone, then try again. If it stays blocked, allow your browser in the microphone settings of your phone or computer. You can still press a string to hear its note and tune by ear."
				: n === "NotFoundError" || n === "OverconstrainedError" ? "<b>No microphone found.</b> Plug one in, or press a string to hear its note and tune by ear." : n === "NotReadableError" ? "<b>Another app is using the microphone.</b> Close it, then try again." : "<b>The microphone could not start.</b> " + K.esc(e && e.message || ""));
		});
	}
	function micOff() { if (stream) stream.getTracks().forEach(function (t) { t.stop(); }); stream = null; if (node) node.disconnect(); node = null; session("playback"); idle(); }
	function idle() { clearInterval(poll); poll = 0; K.awake(false); got = null; sm.clear(); hist = []; near = -1; good = 0; level = 0; $("tn-lev").style.width = 0; say(""); btn(); marks(); ask(); }
	function run() { sm.clear(); got = null; clearInterval(poll); poll = setInterval(tick, 40); K.awake(true); btn(); ask(); }
	function btn() { var b = $("tn-mic"); b.textContent = stream ? "■ Turn off the microphone" : "🎙 Turn on the microphone"; b.setAttribute("aria-pressed", stream ? "true" : "false"); $("tn-demo").setAttribute("aria-pressed", demo ? "true" : "false"); $("tn-demob").hidden = !demo; }
	function tick() {
		if (!an || K.ac().state !== "running") return; an.getFloatTimeDomainData(buf); if (ref && !demo) { got = null; return; }
		var r = U.rms(buf.subarray(buf.length - 2048)), t = performance.now(), d = null; level = K.clamp((20 * Math.log10(r + 1e-7) + 66) / 56, 0, 1); $("tn-lev").style.width = level * 100 + "%"; if (r > gateRms() || demo) d = U.listen(buf, K.ac().sampleRate, { min: 25, max: 4800, clear: 0.6 });
		if (d) { lost = t; read(sm.add(d.f), t, d.clear); } else if (got && t - lost > 1400) { got = null; sm.clear(); near = -1; good = 0; say(""); marks(); }
		while (hist.length && t - hist[0].t > 9000) hist.shift(); ask();
	}
	function read(f, t, clear) {
		var ss = strings(), n, c, target; if (ss && ss.length) { var x = lock >= 0 ? { i: lock, cents: M.cents(f, M.freq(ss[lock], S.a4)) } : U.string(f, ss, S.a4, near); if (x.i !== near || !got) { near = x.i; good = 0; got = got || { f: f, midi: ss[near], cents: x.cents }; marks(); } target = ss[near]; c = x.cents; } else { n = M.nearest(f, S.a4); target = n.midi; c = n.cents; }
		got = { f: f, midi: target, cents: c, far: Math.abs(c) > 60 ? M.nearest(f, S.a4).midi : null }; hist.push({ t: t, c: c, k: target }); if (Math.abs(c) <= 3) { if (!good) good = t; if (t - good > 700 && ss && !done[near] && sm.count() > 3) { done[near] = 1; marks(); if (ss.every(function (_, i) { return done[i]; })) K.toast("All strings are in tune"); } } else good = 0; say(U.say(c, !!ss), Math.abs(c) <= 3);
	}
	var spoken = "", spokeAt = 0; function say(t, g) { var p = $("tn-say"), v = t || (stream ? "Listening… play one note." : demo ? "" : "Press the button and play one note."); if (p.textContent !== v) p.textContent = v; p.classList.toggle("is-good", !!g); var now = performance.now(); if (got && t && now - spokeAt > 2500) { var q = nm(got.midi) + ", " + t; if (q !== spoken) { spoken = q; spokeAt = now; $("tn-live").textContent = q; } } }

	/* ---------- reference tones: a rich tone, so that small speakers play the low strings too ---------- */
	function wave(f, gain) { var ac = K.ac(), o = ac.createOscillator(), g = ac.createGain(), n = 16, re = new Float32Array(n), im = new Float32Array(n); for (var h = 1; h < n; h++) im[h] = Math.pow(h, f < 130 ? -0.9 : -1.5); o.setPeriodicWave(ac.createPeriodicWave(re, im)); o.frequency.value = f; g.gain.value = 0; g.gain.setTargetAtTime(gain, ac.currentTime, 0.03); o.connect(g); o.start(); return { o: o, g: g, end: function () { g.gain.setTargetAtTime(0, ac.currentTime, 0.05); o.stop(ac.currentTime + 0.4); } }; }
	function hushRef() { if (ref) { ref.w.end(); clearTimeout(ref.to); ref = null; sm.clear(); marks(); } }
	function tone(midi, secs) { hushRef(); if (!K.audio()) return; var w = wave(M.freq(midi, S.a4), 0.2); w.g.connect(K.out()); ref = { w: w, midi: midi, to: secs ? setTimeout(hushRef, secs * 1000) : 0 }; marks(); ask(); }

	/* ---------- made-up string ---------- */
	function demoOn() { micOff(); err(""); if (!K.audio()) return; var ss = strings(); demo = { midi: ss && ss.length ? ss[lock >= 0 ? lock : Math.floor(Math.random() * ss.length)] : 52 + Math.floor(Math.random() * 20), off: 0 }; do demo.off = Math.round((Math.random() * 90 - 45) * 2) / 2; while (Math.abs(demo.off) < 12); $("tn-peg").value = 0; demo.w = wave(M.freq(demo.midi, S.a4), 0.12); demo.w.g.connect(analyser()); demo.w.g.connect(K.out()); peg(); run(); }
	function peg() { if (demo) demo.w.o.frequency.setTargetAtTime(M.freq(demo.midi, S.a4) * Math.pow(2, (demo.off + +$("tn-peg").value) / 1200), K.ac().currentTime, 0.02); }
	function demoOff() { if (!demo) return; demo.w.end(); demo = null; idle(); }

	/* ---------- dial ---------- */
	var cv = $("tn-c"), raf = 0, pos = 0, vis = 0, roll = 0, lastT = 0;
	function ask() { if (!raf) raf = requestAnimationFrame(function (t) { raf = 0; var dt = Math.min(0.1, (t - lastT) / 1000 || 0.016); lastT = t; step(dt); draw(); if (poll || vis > 0.01) ask(); }); }
	function step(dt) { var c = got ? K.clamp(got.cents, -58, 58) : 0; pos += (c - pos) * Math.min(1, dt * (got ? 11 : 3)); vis += ((got ? 1 : 0) - vis) * Math.min(1, dt * 9); if (got) roll += dt * K.clamp(got.cents, -100, 100) * 3.2; }
	function draw() {
		var w = cv.clientWidth, h = cv.clientHeight, d = Math.min(3, window.devicePixelRatio || 1); if (!w || !h) return; if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); }
		var c = cv.getContext("2d"), C = function (v) { return K.col(root, v); }, ink = C("--mu-ink"), mut = C("--mu-mut"), line = C("--mu-line"), good = C("--mu-good"), mid = C("--mu-mid"), bad = C("--mu-bad"), acc = C("--accent"); c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, w, h);
		var hh = h < 230 ? 0 : Math.min(90, h * 0.24), sh = h < 200 ? 10 : 16, dh = h - hh - sh - 14, A = Math.PI * 0.36, R = Math.min(dh - 34, (w / 2 - 26) / Math.sin(A)), cx = w / 2, cy = 26 + R, a = function (x) { return x / 50 * A; }, X = function (x, r) { return cx + Math.sin(a(x)) * r; }, Y = function (x, r) { return cy - Math.cos(a(x)) * r; }, cen = got ? got.cents : 0, col = Math.abs(cen) <= 3 ? good : Math.abs(cen) <= 15 ? mid : bad, i;
		/* scale */
		c.lineCap = "butt"; c.lineWidth = 9; c.strokeStyle = line; c.beginPath(); c.arc(cx, cy, R, -Math.PI / 2 - A, -Math.PI / 2 + A); c.stroke(); c.strokeStyle = good; c.lineWidth = got && Math.abs(cen) <= 3 ? 14 : 9; c.beginPath(); c.arc(cx, cy, R, -Math.PI / 2 + a(-3), -Math.PI / 2 + a(3)); c.stroke();
		for (i = -50; i <= 50; i += 5) { var bigT = i % 25 === 0; c.strokeStyle = i ? mut : good; c.lineWidth = bigT ? 2.5 : 1.2; c.beginPath(); c.moveTo(X(i, R - 9), Y(i, R - 9)); c.lineTo(X(i, R - (bigT ? 22 : 15)), Y(i, R - (bigT ? 22 : 15))); c.stroke(); }
		c.font = "12px MESAcc, Helvetica, Arial, sans-serif"; c.fillStyle = mut; c.textAlign = "center"; [-50, -25, 25, 50].forEach(function (q) { c.fillText((q > 0 ? "+" : "−") + Math.abs(q), X(q, R + 13), Y(q, R + 13) + 4); }); c.textAlign = "left"; c.fillText("too low", 6, 14); c.textAlign = "right"; c.fillText("too high", w - 6, 14);
		/* needle: only its outer part, the note stands in the middle */
		c.globalAlpha = 0.25 + 0.75 * vis; c.strokeStyle = got ? col : mut; c.lineWidth = 5; c.lineCap = "round"; var r0 = R * 0.56; c.beginPath(); c.moveTo(X(pos, r0), Y(pos, r0)); c.lineTo(X(pos, R - 4), Y(pos, R - 4)); c.stroke(); c.beginPath(); c.arc(X(pos, R - 2), Y(pos, R - 2), 7, 0, 7); c.fillStyle = got ? col : mut; c.fill(); c.globalAlpha = 1;
		var by = 26 + dh - 34, ty = Math.min(by, cy) - 8, fs = Math.min(dh * 0.36, w * 0.24, 120); c.textAlign = "center"; c.fillStyle = got ? col : mut; c.font = "800 " + fs + "px MESAcc, Helvetica, Arial, sans-serif"; var lab = ref && !demo ? nm(ref.midi) : got ? nm(got.midi) : "–", oc = ref && !demo ? ref.midi : got ? got.midi : null; c.fillText(lab, cx, ty - fs * 0.22); if (oc != null) { var lw = c.measureText(lab).width; c.font = "700 " + fs * 0.34 + "px MESAcc, Helvetica, Arial, sans-serif"; c.textAlign = "left"; c.fillText(nm(oc, true).replace(/[^\d-]/g, ""), cx + lw / 2 + 3, ty - fs * 0.16); c.textAlign = "center"; }
		c.font = "700 15px MESAcc, Helvetica, Arial, sans-serif"; c.fillStyle = ink; var line2 = ref && !demo ? M.freq(ref.midi, S.a4).toFixed(2) + " Hz" : got ? (Math.abs(cen) < 0.05 ? "0" : (cen > 0 ? "+" : "−") + Math.abs(cen).toFixed(1)) + " cents  ·  " + got.f.toFixed(got.f < 1000 ? 2 : 1) + " Hz" : ""; c.fillText(line2, cx, ty + 4); if (got || ref) { c.font = "12px MESAcc, Helvetica, Arial, sans-serif"; c.fillStyle = mut; c.fillText(ref && !demo ? "reference tone" : got.far != null ? "hears " + nm(got.far, true) + ", wants " + nm(got.midi, true) : "goal " + M.freq(got.midi, S.a4).toFixed(2) + " Hz", cx, ty + 21); }
		/* stripes: stand still when the pitch is right */
		var sy = h - hh - sh - 2, p = 28, off = ((roll % p) + p) % p; c.save(); c.beginPath(); c.rect(8, sy, w - 16, sh); c.clip(); c.fillStyle = line; c.fillRect(8, sy, w - 16, sh); if (got) { c.fillStyle = col; for (i = -p; i < w + p; i += p) c.fillRect(8 + i + off, sy, p / 2, sh); } c.restore();
		/* the last nine seconds */
		if (hh) { var gy = h - hh + 4, gh = hh - 8, t = performance.now(), py = function (v) { return gy + gh / 2 - K.clamp(v, -50, 50) / 50 * gh / 2; }; c.fillStyle = good; c.globalAlpha = 0.16; c.fillRect(8, py(5), w - 16, py(-5) - py(5)); c.globalAlpha = 1; c.strokeStyle = line; c.lineWidth = 1; c.beginPath(); c.moveTo(8, py(0)); c.lineTo(w - 8, py(0)); c.stroke(); c.lineWidth = 2.5; for (i = 1; i < hist.length; i++) { var u = hist[i - 1], v = hist[i]; if (v.k !== u.k || v.t - u.t > 300) continue; c.strokeStyle = Math.abs(v.c) <= 5 ? good : acc; c.beginPath(); c.moveTo(w - 8 - (t - u.t) / 9000 * (w - 16), py(u.c)); c.lineTo(w - 8 - (t - v.t) / 9000 * (w - 16), py(v.c)); c.stroke(); } }
	}

	/* ---------- strings and controls ---------- */
	var oct = 4;
	function pegs() {
		var ss = strings(), h = ""; if (ss) h = ss.map(function (m, i) { return '<button type="button" class="tn-str" data-s="' + i + '" title="Hear this string and tune only it">' + nm(m) + "<small>" + M.freq(m, S.a4).toFixed(1) + "</small></button>"; }).join(""); else { for (var k = 0; k < 12; k++) h += '<button type="button" class="tn-str" data-m="' + ((oct + 1) * 12 + k - shift()) + '" title="Hear this note">' + M.name(k, flats()) + "</button>"; h += '<span class="mu-row"><button type="button" class="mu-b" data-o="-1" aria-label="One octave lower">−</button><span>octave ' + oct + '</span><button type="button" class="mu-b" data-o="1" aria-label="One octave higher">+</button></span>'; }
		$("tn-strs").innerHTML = h; marks();
	}
	function marks() { [].forEach.call($("tn-strs").querySelectorAll(".tn-str"), function (b) { var i = b.dataset.s, m = +b.dataset.m, s = i != null; b.classList.toggle("near", s && +i === near && lock < 0 && !!(got || demo)); b.classList.toggle("ok", s && !!done[i]); b.setAttribute("aria-pressed", s ? (+i === lock ? "true" : "false") : ref && ref.midi === m ? "true" : "false"); }); }
	$("tn-strs").addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; if (b.dataset.o) { oct = K.clamp(oct + +b.dataset.o, 0, 8); pegs(); return; } if (b.dataset.m) { var m = +b.dataset.m; if (ref && ref.midi === m) hushRef(); else tone(m); return; } str(+b.dataset.s); });
	function str(i) { var ss = strings(); if (!ss || i >= ss.length) return; if (lock === i) { lock = -1; hushRef(); } else { lock = i; near = i; if (!demo) tone(ss[i], 2.6); } got = null; good = 0; marks(); ask(); }
	function changed() { fix(); hushRef(); lock = -1; near = -1; done = {}; got = null; hist = []; sm.clear(); var own = S.t === "own"; $("tn-tun").value = S.t; $("tn-cbox").hidden = !own; if (document.activeElement !== $("tn-cust")) $("tn-cust").value = S.c; $("tn-cust").style.borderColor = own && S.c && !M.parseTuning(S.c) ? "var(--mu-bad)" : ""; if (document.activeElement !== $("tn-a4")) $("tn-a4").value = S.a4; $("tn-trb").hidden = S.t !== "any"; $("tn-tr").value = S.tr; $("tn-gate").value = S.gate; $("tn-gatem").style.left = "calc(" + K.clamp((-66 + S.gate * 0.44 + 66) / 56 * 100, 0, 99) + "%)"; $("tn-mode").textContent = S.t === "any" ? "Tune an instrument" : "Any note"; fS.paint(); aS.paint(); pegs(); ask(); st.save(); }
	var grp = "", opts = '<option value="any" data-search="chromatic voice singing flute piano">Any note (chromatic)</option><option value="own" data-search="custom">My own tuning…</option>'; M.TUNINGS.forEach(function (t) { if (t.group !== grp) { opts += (grp ? "</optgroup>" : "") + '<optgroup label="' + t.group + '">'; grp = t.group; } opts += '<option value="' + t.id + '" data-search="' + t.group + " " + t.t + '">' + (t.group === "Guitar" || t.group === "Bass" || t.group === "Ukulele" ? t.group + ": " : "") + t.name + "</option>"; }); $("tn-tun").innerHTML = opts + "</optgroup>";
	$("tn-tr").innerHTML = U.TRANS.map(function (x) { return '<option value="' + x[0] + '">' + x[1] + "</option>"; }).join("");
	var fS = K.choice($("tn-fl"), [[false, "Sharps ♯"], [true, "Flats ♭"]], function () { return S.fl; }, function (v) { S.fl = v; changed(); }), aS = K.choice($("tn-a4s"), [[415, "415"], [432, "432"], [440, "440"], [442, "442"]], function () { return S.a4; }, function (v) { S.a4 = v; $("tn-a4").value = v; changed(); });
	var lastT2 = S.t === "any" ? "gtr" : S.t; $("tn-mode").addEventListener("click", function () { if (S.t === "any") S.t = lastT2; else { lastT2 = S.t; S.t = "any"; } changed(); }); $("tn-tun").addEventListener("change", function () { S.t = this.value; changed(); }); $("tn-tr").addEventListener("change", function () { S.tr = this.value; changed(); }); $("tn-cust").addEventListener("input", function () { S.c = this.value; changed(); });
	$("tn-a4").addEventListener("input", function () { var v = parseFloat(this.value); if (v >= 400 && v <= 480) { S.a4 = v; changed(); } }); $("tn-a4").addEventListener("change", function () { this.value = S.a4; }); $("tn-gate").addEventListener("input", function () { S.gate = +this.value; $("tn-gatem").style.left = "calc(" + K.clamp(S.gate * 0.44 / 56 * 100, 0, 99) + "%)"; st.save(); });
	$("tn-mic").addEventListener("click", function () { if (stream) micOff(); else micOn(); }); $("tn-demo").addEventListener("click", function () { if (demo) demoOff(); else demoOn(); }); $("tn-peg").addEventListener("input", peg); $("tn-next").addEventListener("click", function () { demoOff(); lock = -1; demoOn(); });
	$("tn-link").addEventListener("click", function () { K.copy(st.link(), "Link copied: it opens this tuning"); }); $("tn-reset").addEventListener("click", function () { for (var k in DEF) if (k !== "mic") S[k] = DEF[k]; changed(); });
	$("tn-tab").innerHTML = ["gtr", "gtr-dropd", "bass", "uke", "violin", "viola", "cello", "mandolin", "banjo"].map(function (id) { var t = M.tuning(id); return "<tr><td><button type='button' data-t='" + id + "'>" + (t.group === "Violin family" || t.group === "More" ? t.name : t.group + ", " + t.name.toLowerCase().replace("drop d", "drop D").replace("high g", "high G")) + "</button></td><td>" + t.midi.map(function (m) { return M.name(m); }).join(" ") + "</td><td>" + M.freq(Math.min.apply(null, t.midi)).toFixed(1) + " Hz</td></tr>"; }).join(""); $("tn-tab").addEventListener("click", function (e) { var b = e.target.closest("[data-t]"); if (b) { S.t = b.dataset.t; changed(); $("tn-app").scrollIntoView({ block: "start", behavior: K.reduced ? "auto" : "smooth" }); } });
	document.addEventListener("keydown", function (e) { if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || K.typing(e)) return; if (e.key === "m" || e.key === "M") { if (stream) micOff(); else micOn(); } else if (/^[1-9]$/.test(e.key)) str(+e.key - 1); else if (e.key === "0") { lock = -1; hushRef(); } });
	window.addEventListener("pagehide", function () { demoOff(); hushRef(); if (stream) micOff(); }); document.addEventListener("visibilitychange", function () { if (document.hidden) { hushRef(); demoOff(); if (stream) { micOff(); $("tn-say").textContent = "The microphone was turned off when you left the page."; } } });
	var pick = null; if (window.MESMicPick) pick = MESMicPick.attach($("tn-micsel"), { value: S.mic, onChange: function (id) { S.mic = id || ""; st.save(); if (stream) { micOff(); micOn(); } } });
	K.volume($("tn-vol")); K.help($("tn-helpb"), $("tn-help"), "mes-tuner:help"); btn(); changed(); K.panel($("tn-app"), $("tn-bar"), $("tn-stage"), draw); K.onTheme(draw); if (document.fonts && document.fonts.load) document.fonts.load("20px MESAcc", "♭♯").then(draw, draw); if (window.ResizeObserver) new ResizeObserver(draw).observe(cv); if (window.MESSelect) MESSelect.auto($("tn-app"), 10); draw();
	window.MESTunerDebug = { S: S, tick: tick, got: function () { return got; }, demo: function () { return demo; }, frame: function (dt) { step(dt || 1); draw(); }, feed: function (f, n) { for (var i = 0; i < (n || 8); i++) read(sm.add(f), performance.now() - ((n || 8) - i) * 40, 1); }, err: err, done: function () { return done; } };
})();
