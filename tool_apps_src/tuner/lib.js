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
