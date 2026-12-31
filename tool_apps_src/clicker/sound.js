/* MES Clicker sounds (window.MESClickSound): every tap sound is made on the spot with Web Audio, no files. play(id, semitones). */
(function () {
	"use strict";
	var ac = null, out = null, noise = null, vol = 0.8, mine = null, live = 0;
	function on() {
		if (!ac) { var A = window.AudioContext || window.webkitAudioContext; if (!A) return null; try { ac = new A({ latencyHint: "interactive" }); } catch (e) { return null; } out = ac.createGain(); var c = ac.createDynamicsCompressor(); c.threshold.value = -14; c.ratio.value = 5; c.attack.value = 0.002; c.release.value = 0.12; out.connect(c); c.connect(ac.destination); out.gain.value = vol; noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); var d = noise.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
		if (ac.state === "suspended" || ac.state === "interrupted") ac.resume(); return ac;
	}
	function env(g, t, a, peak, d) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
	/* tone: type, start Hz, end Hz, volume, length, delay, glide time */
	function tone(ty, f, f2, v, d, w, gl) { var t = ac.currentTime + (w || 0), o = ac.createOscillator(), g = ac.createGain(); o.type = ty; o.frequency.setValueAtTime(f, t); if (f2 && f2 !== f) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + (gl || d)); env(g, t, 0.002, v, d); o.connect(g); g.connect(out); o.start(t); o.stop(t + d + 0.05); track(o); return o; }
	/* noise through a filter: type, Hz, end Hz, Q, volume, length, delay */
	function hiss(ty, f, f2, q, v, d, w) { var t = ac.currentTime + (w || 0), s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noise; b.type = ty; b.Q.value = q; b.frequency.setValueAtTime(f, t); if (f2) b.frequency.exponentialRampToValueAtTime(f2, t + d); env(g, t, 0.001, v, d); s.connect(b); b.connect(g); g.connect(out); s.start(t, Math.random() * 0.5); s.stop(t + d + 0.03); track(s); }
	function track(n) { live++; n.onended = function () { live--; }; }
	function pluck(f, v, d) { [[1, 1], [2, 0.5], [3, 0.28], [4.01, 0.14], [5.02, 0.07]].forEach(function (h) { tone("sine", f * h[0], 0, v * h[1], d / (0.6 + h[0] * 0.4)); }); }
	function voice(f0, f1, f2, form, v, d) {                         // a small sung vowel: saw through two moving formants
		var t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain(); o.type = "sawtooth"; o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f1, t + d * 0.35); o.frequency.linearRampToValueAtTime(f2, t + d); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + d * 0.18); g.gain.setValueAtTime(v, t + d * 0.55); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
		form.forEach(function (q) { var b = ac.createBiquadFilter(), k = ac.createGain(); b.type = "bandpass"; b.Q.value = q[3] || 6; b.frequency.setValueAtTime(q[0], t); b.frequency.linearRampToValueAtTime(q[1], t + d * 0.4); b.frequency.linearRampToValueAtTime(q[2], t + d); o.connect(b); k.gain.value = q[4] || 1; b.connect(k); k.connect(g); }); g.connect(out); o.start(t); o.stop(t + d + 0.02); track(o);
	}
	/* p = pitch factor, r = a little randomness so taps do not sound like a machine */
	var S = {
		pop: ["Pop", function (p) { tone("sine", 320 * p, 980 * p, 0.55, 0.07, 0, 0.05); hiss("highpass", 3000, 0, 0.5, 0.08, 0.015); }],
		crunch: ["Crunch", function (p) { for (var i = 0; i < 5; i++) hiss("bandpass", (900 + Math.random() * 2600) * p, 0, 1.4, 0.5 - i * 0.06, 0.022 + Math.random() * 0.02, i * 0.017 + Math.random() * 0.01); tone("triangle", 150 * p, 90 * p, 0.35, 0.06); }],
		thock: ["Thock", function (p) { tone("sine", 210 * p, 130 * p, 0.7, 0.09); tone("triangle", 460 * p, 330 * p, 0.2, 0.04); hiss("lowpass", 1700 * p, 600, 0.8, 0.5, 0.03); }],
		click: ["Clicky key", function (p) { hiss("bandpass", 4200 * p, 0, 3, 0.7, 0.012); hiss("bandpass", 2500 * p, 0, 2, 0.45, 0.02, 0.018); tone("square", 1900 * p, 1500 * p, 0.05, 0.012); tone("sine", 280 * p, 200 * p, 0.3, 0.05, 0.015); }],
		clack: ["Clack", function (p) { tone("triangle", 720 * p, 520 * p, 0.45, 0.035); hiss("bandpass", 1900 * p, 0, 1.6, 0.6, 0.025); tone("sine", 330 * p, 260 * p, 0.3, 0.06); }],
		tick: ["Tick", function (p) { hiss("bandpass", 5200 * p, 0, 6, 0.8, 0.01); tone("sine", 2200 * p, 1800 * p, 0.18, 0.018); }],
		bubble: ["Bubble", function (p) { tone("sine", 260 * p, 760 * p, 0.5, 0.11, 0, 0.1); tone("sine", 420 * p, 1250 * p, 0.25, 0.08, 0.05, 0.07); }],
		drop: ["Water drop", function (p) { tone("sine", 1500 * p, 560 * p, 0.12, 0.03); tone("sine", 540 * p, 1350 * p, 0.45, 0.13, 0.025, 0.09); }],
		squish: ["Squish", function (p) { hiss("bandpass", 520 * p, 1500 * p, 3, 0.9, 0.09); hiss("bandpass", 1300 * p, 420 * p, 4, 0.7, 0.1, 0.05); tone("sine", 170 * p, 90 * p, 0.35, 0.12); }],
		boing: ["Boing", function (p) { var t = ac.currentTime, o = tone("triangle", 170 * p, 330 * p, 0.45, 0.38, 0, 0.3), l = ac.createOscillator(), g = ac.createGain(); l.frequency.setValueAtTime(26, t); l.frequency.linearRampToValueAtTime(11, t + 0.4); g.gain.setValueAtTime(70 * p, t); g.gain.linearRampToValueAtTime(5, t + 0.4); l.connect(g); g.connect(o.frequency); l.start(t); l.stop(t + 0.45); }],
		bell: ["Little bell", function (p) { [[1, 0.35, 0.7], [2.76, 0.18, 0.4], [5.4, 0.08, 0.2]].forEach(function (h) { tone("sine", 1046 * p * h[0], 0, h[1], h[2]); }); }],
		marimba: ["Marimba", function (p) { tone("sine", 523 * p, 0, 0.6, 0.28); tone("sine", 2093 * p, 0, 0.16, 0.06); hiss("lowpass", 900, 0, 0.7, 0.18, 0.015); }],
		harp: ["Harp", function (p) { pluck(523 * p, 0.36, 0.85); }],
		piano: ["Toy piano", function (p) { pluck(1046 * p, 0.2, 0.4); tone("triangle", 1046 * p, 0, 0.22, 0.4); hiss("bandpass", 3000, 0, 2, 0.12, 0.012); }],
		flute: ["Whistle", function (p) { tone("sine", 940 * p, 1050 * p, 0.34, 0.15, 0, 0.04); hiss("bandpass", 1050 * p, 0, 9, 0.14, 0.12); }],
		coin: ["Coin", function (p) { tone("square", 988 * p, 0, 0.13, 0.06); tone("square", 1319 * p, 0, 0.13, 0.26, 0.06); }],
		arcade: ["Arcade", function (p) { tone("square", 330 * p, 880 * p, 0.17, 0.09, 0, 0.07); tone("sine", 160 * p, 90 * p, 0.4, 0.07); }],
		laser: ["Laser", function (p) { tone("sawtooth", 1700 * p, 190 * p, 0.16, 0.17); tone("sine", 1700 * p, 190 * p, 0.24, 0.17); }],
		drum: ["Drum", function (p) { tone("sine", 175 * p, 58 * p, 0.95, 0.2, 0, 0.09); hiss("lowpass", 1400, 0, 0.6, 0.35, 0.02); }],
		snare: ["Snare", function (p) { hiss("highpass", 1500 * p, 0, 0.6, 0.5, 0.12); tone("triangle", 230 * p, 150 * p, 0.4, 0.08); }],
		clap: ["Clap", function (p) { [0, 0.011, 0.023].forEach(function (w) { hiss("bandpass", 1500 * p, 0, 1.6, 0.7, 0.012, w); }); hiss("bandpass", 1300 * p, 0, 1.2, 0.6, 0.12, 0.034); }],
		meow: ["Meow", function (p) { voice(520 * p, 720 * p, 430 * p, [[700, 1500, 900, 5], [1700, 2600, 1500, 7, 0.7]], 0.75, 0.32); }],
		quack: ["Quack", function (p) { voice(330 * p, 300 * p, 220 * p, [[900, 1250, 800, 5, 1.3], [2100, 2300, 1700, 8, 0.9]], 0.8, 0.15); }],
		woof: ["Woof", function (p) { voice(230 * p, 290 * p, 130 * p, [[450, 850, 420, 4, 1.4], [1300, 1500, 900, 6, 0.6]], 0.95, 0.15); hiss("bandpass", 700 * p, 300, 1, 0.3, 0.08); }],
		kiss: ["Kiss", function (p) { hiss("bandpass", 1300 * p, 3600 * p, 7, 0.9, 0.06); tone("sine", 700 * p, 1700 * p, 0.3, 0.035, 0.055); hiss("highpass", 3000, 0, 1, 0.35, 0.012, 0.06); }],
		zip: ["Zip", function (p) { for (var i = 0; i < 7; i++) hiss("bandpass", (1500 + i * 420) * p, 0, 5, 0.55, 0.01, i * 0.013); }]
	};
	/* tunes: each tap plays the next note (semitones above the sound's own pitch). Old songs that belong to everybody. */
	var TUNES = {
		off: ["No tune", null], up: ["Up the stairs", [0, 2, 4, 5, 7, 9, 11, 12, 11, 9, 7, 5, 4, 2]], dream: ["Dreamy", [0, 4, 7, 11, 12, 11, 7, 4, -3, 0, 4, 7, 9, 7, 4, 0]], pent: ["Sparkles", [0, 7, 4, 9, 2, 12, 7, 14, 4, 16, 9, 2]],
		twinkle: ["Twinkle Twinkle", [0, 0, 7, 7, 9, 9, 7, 5, 5, 4, 4, 2, 2, 0, 7, 7, 5, 5, 4, 4, 2, 7, 7, 5, 5, 4, 4, 2, 0, 0, 7, 7, 9, 9, 7, 5, 5, 4, 4, 2, 2, 0]],
		ode: ["Ode to Joy", [4, 4, 5, 7, 7, 5, 4, 2, 0, 0, 2, 4, 4, 2, 2, 4, 4, 5, 7, 7, 5, 4, 2, 0, 0, 2, 4, 2, 0, 0]],
		bells: ["Jingle Bells", [4, 4, 4, 4, 4, 4, 4, 7, 0, 2, 4, 5, 5, 5, 5, 5, 4, 4, 4, 4, 2, 2, 4, 2, 7, 4, 4, 4, 4, 4, 4, 4, 7, 0, 2, 4, 5, 5, 5, 5, 5, 4, 4, 4, 7, 7, 5, 2, 0]],
		frere: ["Are you sleeping", [0, 2, 4, 0, 0, 2, 4, 0, 4, 5, 7, 4, 5, 7, 7, 9, 7, 5, 4, 0, 7, 9, 7, 5, 4, 0, 0, -5, 0, 0, -5, 0]],
		elise: ["For Elise", [16, 15, 16, 15, 16, 11, 14, 12, 9, 0, 4, 9, 11, 4, 8, 11, 12, 4, 16, 15, 16, 15, 16, 11, 14, 12, 9]]
	};
	function play(id, semi, quiet) {
		if (!vol || !on() || live > 90) return; var p = Math.pow(2, (semi || 0) / 12) * (1 + (Math.random() - 0.5) * 0.012);
		if (id === "mine") { if (!mine) id = "pop"; else { var s = ac.createBufferSource(); s.buffer = mine; s.playbackRate.value = p; s.connect(out); s.start(); track(s); return; } }
		try { (S[id] || S.pop)[1](p); } catch (e) { /* a sound never stops the game */ }
	}
	var FX = {
		buy: function () { tone("triangle", 660, 0, 0.22, 0.09); tone("triangle", 990, 0, 0.22, 0.16, 0.07); }, up: function () { [523, 659, 784, 1047].forEach(function (f, i) { tone("triangle", f, 0, 0.2, 0.18, i * 0.06); }); }, no: function () { tone("sine", 210, 150, 0.25, 0.12); },
		goal: function () { [784, 988, 1175, 1568].forEach(function (f, i) { tone("sine", f, 0, 0.2, 0.32, i * 0.08); }); }, star: function () { for (var i = 0; i < 9; i++) tone("sine", 900 + i * 190, 0, 0.13, 0.22, i * 0.035); }, party: function () { [523, 523, 523, 698, 880, 1047].forEach(function (f, i) { tone("square", f, 0, 0.08, 0.2, i * 0.11); tone("triangle", f, 0, 0.2, 0.24, i * 0.11); }); },
		count: function () { tone("triangle", 440, 0, 0.3, 0.12); }, go: function () { tone("triangle", 880, 0, 0.35, 0.35); }, end: function () { [784, 659, 523].forEach(function (f, i) { tone("triangle", f, 0, 0.25, 0.3, i * 0.13); }); }
	};
	window.MESClickSound = { list: S, tunes: TUNES, play: play, fx: function (k) { if (!vol || !on()) return; try { FX[k](); } catch (e) { /* silent */ } }, wake: on, volume: function (v) { vol = v; if (out) out.gain.value = v; },
		/* the player's own sound: raw bytes of a recording -> Promise(bool). Kept to 1.5 seconds, silence at the start cut off. */
		setMine: function (buf) { if (!buf) { mine = null; return Promise.resolve(true); } if (!on()) return Promise.resolve(false); return ac.decodeAudioData(buf.slice(0)).then(function (a) { var d = a.getChannelData(0), i = 0, top = 0, k; for (k = 0; k < d.length; k++) top = Math.max(top, Math.abs(d[k])); if (top < 0.01) return false; while (i < d.length && Math.abs(d[i]) < top * 0.12) i++; i = Math.max(0, i - 200); var n = Math.min(d.length - i, Math.floor(a.sampleRate * 1.5)), b = ac.createBuffer(1, n, a.sampleRate), o = b.getChannelData(0); for (k = 0; k < n; k++) o[k] = d[i + k] / top * 0.8 * Math.min(1, (n - k) / 800); mine = b; return true; }, function () { return false; }); }, hasMine: function () { return !!mine; } };
})();
