/* MES Rock Rumble sounds (window.MESRockSound): made with Web Audio, no files. fx(name, x) */
(function () {
	"use strict";
	var ac = null, out = null, noise = null, vol = 0.7, last = {};
	function on() {
		if (!ac) { var A = window.AudioContext || window.webkitAudioContext; if (!A) return null; try { ac = new A({ latencyHint: "interactive" }); } catch (e) { return null; } var c = ac.createDynamicsCompressor(); c.threshold.value = -16; c.ratio.value = 6; out = ac.createGain(); out.gain.value = vol; out.connect(c); c.connect(ac.destination); noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); var d = noise.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
		if (ac.state !== "running") ac.resume(); return ac;
	}
	function tone(ty, f, f2, v, d, w) { var t = ac.currentTime + (w || 0), o = ac.createOscillator(), g = ac.createGain(); o.type = ty; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + d); o.connect(g); g.connect(out); o.start(t); o.stop(t + d + 0.03); }
	function hiss(ty, f, f2, q, v, d, w) { var t = ac.currentTime + (w || 0), s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noise; b.type = ty; b.Q.value = q; b.frequency.setValueAtTime(f, t); if (f2) b.frequency.exponentialRampToValueAtTime(f2, t + d); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d); s.connect(b); b.connect(g); g.connect(out); s.start(t, Math.random() * 0.8, d + 0.05); }
	var gap = { fire: 0.09, hit: 0.05, thud: 0.07, coin: 0.035, break: 0.03, clack: 0.06, boing: 0.07, spark: 0.1 };
	var F = {
		fire: function () { hiss("bandpass", 1500, 700, 1.2, 0.1, 0.05); tone("triangle", 420, 190, 0.07, 0.06); },
		hit: function (k) { if (k === 3) tone("square", 1700 + Math.random() * 300, 1500, 0.035, 0.06); else hiss("bandpass", 2600 + Math.random() * 900, 0, 2.5, 0.12, 0.03); },
		thud: function (s) { tone("sine", 105 - s * 14, 42, 0.16 + s * 0.11, 0.17 + s * 0.04); hiss("lowpass", 420, 120, 0.8, 0.12 + s * 0.06, 0.12); },
		break: function (s) { var i; for (i = 0; i < 3 + s; i++) hiss("bandpass", 700 + Math.random() * 1900 - s * 90, 0, 1.4, 0.34 - i * 0.03, 0.05 + Math.random() * 0.06, i * 0.022); tone("sine", 190 - s * 26, 55, 0.4, 0.2); },
		clack: function (s) { var f = 950 - s * 190 + Math.random() * 160; tone("triangle", f, f * 0.7, 0.13 + s * 0.05, 0.05); hiss("bandpass", f * 1.7, 0, 3, 0.13 + s * 0.05, 0.035); },
		boing: function () { var f = 190 + Math.random() * 60; tone("sine", f, f * 2.1, 0.24, 0.1); tone("sine", f * 2.1, f * 1.3, 0.14, 0.12, 0.09); },
		spark: function () { tone("sawtooth", 1500, 260, 0.1, 0.16); hiss("highpass", 4200, 0, 1, 0.2, 0.14); },
		zip: function () { tone("sine", 380, 1700, 0.2, 0.09); tone("triangle", 1700, 900, 0.1, 0.09, 0.07); },
		back: function () { [330, 494, 659].forEach(function (f, i) { tone("triangle", f, 0, 0.2, 0.2, i * 0.07); }); },
		ice: function () { [2100, 2650, 3170, 3960].forEach(function (f, i) { tone("sine", f, 0, 0.07, 0.35, i * 0.035); }); hiss("highpass", 5200, 0, 0.7, 0.12, 0.3); },
		boom: function () { tone("sine", 130, 28, 0.95, 0.55); hiss("lowpass", 1900, 90, 0.7, 0.85, 0.5); },
		coin: function () { var c = Math.random() * 60; tone("square", 990 + c, 0, 0.045, 0.05); tone("square", 1480 + c, 0, 0.045, 0.13, 0.045); },
		pow: function () { [523, 659, 784, 1047].forEach(function (f, i) { tone("triangle", f, 0, 0.2, 0.17, i * 0.055); }); },
		grow: function () { [392, 587, 880].forEach(function (f, i) { tone("sawtooth", f, f * 1.04, 0.08, 0.2, i * 0.07); }); },
		ouch: function () { tone("sawtooth", 330, 78, 0.28, 0.35); hiss("lowpass", 1300, 200, 0.7, 0.5, 0.22); },
		pop: function () { tone("sine", 480, 1500, 0.35, 0.1); hiss("highpass", 2600, 0, 0.6, 0.2, 0.09); },
		boss: function () { tone("sawtooth", 82, 55, 0.32, 0.8); tone("sawtooth", 87, 58, 0.26, 0.8); hiss("lowpass", 260, 110, 1, 0.6, 0.9); },
		angry: function () { tone("sawtooth", 150, 62, 0.34, 0.45); hiss("bandpass", 420, 180, 2, 0.4, 0.4); },
		won: function () { [523, 659, 784, 1047, 1319].forEach(function (f, i) { tone("triangle", f, 0, 0.26, 0.42, i * 0.1); tone("sine", f * 2, 0, 0.08, 0.3, i * 0.1); }); },
		over: function () { [440, 370, 311, 233].forEach(function (f, i) { tone("triangle", f, f * 0.96, 0.25, 0.4, i * 0.17); }); },
		star: function (n) { tone("triangle", 660 * (1 + (n || 0) * 0.25), 0, 0.28, 0.4); tone("sine", 1320 * (1 + (n || 0) * 0.25), 0, 0.12, 0.5); },
		buy: function () { tone("square", 330, 660, 0.08, 0.1); [880, 1175].forEach(function (f, i) { tone("triangle", f, 0, 0.18, 0.2, 0.08 + i * 0.07); }); },
		tap: function () { tone("sine", 620, 820, 0.12, 0.05); } };
	window.MESRockSound = { volume: function (v) { vol = v; if (out) out.gain.value = v; }, wake: function () { if (vol) on(); }, fx: function (n, x) { if (!vol || !F[n] || !on() || ac.state !== "running") return; var t = ac.currentTime; if (gap[n] && t - (last[n] || -1) < gap[n]) return; last[n] = t; F[n](x || 0); } };
})();
