/* MES Music on the phone: the metronome's clicks are played by the phone itself (Capacitor plugin "Beat": BeatPlugin / BeatCore in music-app/native),
   so they stay exact with the screen off, when the page is asleep. window.MESBeat is what the metronome talks to (see compose.py METRO).
   The page's clock: pos (seconds of the stream that are being heard now) is asked for twice a second and carried on with performance.now(). */
(function () {
	"use strict";
	var C = window.Capacitor, P = C && C.Plugins && C.Plugins.Beat; if (!P) return;
	var RATE = 48000, off = null, ahead = 0.1, timer = 0, run = 0, ready = null, queue = [], ask = false;
	function b64(f) { var a = new Int16Array(f.length), i, u, s = ""; for (i = 0; i < f.length; i++) a[i] = Math.max(-1, Math.min(1, f[i])) * 32767; u = new Uint8Array(a.buffer); for (i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return btoa(s); }
	function clock(r, t0) {
		if (!r || typeof r.pos !== "number") return; var t1 = performance.now(), mid = (t0 + t1) / 2000, o = r.pos - mid; if (r.ahead >= 0) ahead = r.ahead;
		if (off == null || Math.abs(o - off) > 0.04) off = o; else if (t1 - t0 < 60) off += (o - off) * 0.25;
	}
	function poll() { var me = run, t0 = performance.now(); if (ask) return; ask = true; P.state().then(function (r) { ask = false; if (me !== run) return; if (r.running) clock(r, t0); }, function () { ask = false; }); }
	var B = window.MESBeat = {
		rate: RATE, onStop: null,
		start: function (o) {
			var me = ++run; off = null; ask = false; queue = []; clearInterval(timer);
			ready = P.start({ sounds: o.sounds.map(b64), volume: o.volume, mix: !!o.mix, text: o.text || "" }).then(function () { if (me !== run) return; poll(); setTimeout(poll, 120); setTimeout(poll, 300); timer = setInterval(poll, 500); });
			return ready;
		},
		plan: function (p) { var me = run; if (ready) ready.then(function () { if (me === run) return P.plan({ plan: p }); }).catch(function () { }); },
		sounds: function (l) { P.sounds({ sounds: l.map(b64) }).catch(function () { }); }, volume: function (v) { P.volume({ volume: v }).catch(function () { }); }, mix: function (on) { P.mix({ on: !!on }).catch(function () { }); },
		stop: function () { run++; off = null; clearInterval(timer); P.stop().catch(function () { }); },
		now: function () { return off == null ? null : performance.now() / 1000 + off; }, ahead: function () { return ahead; }, state: function () { return P.state(); }
	};
	P.addListener("stopped", function (e) { if (off == null && !timer) return; clearInterval(timer); if (B.onStop) B.onStop(e && e.why); });
	document.addEventListener("visibilitychange", function () { if (!document.hidden && off != null) { off = null; poll(); } });
	window.MESPhoneAwake = function (on) { P.awake({ on: !!on }).catch(function () { }); };
	document.addEventListener("click", function (e) { if (e.target.closest && e.target.closest("[data-mes=mic-settings]")) P.openSettings().catch(function () { }); });
	/* the clock and battery at the top keep fitting the app's own light or dark look, also after turning the phone (Capacitor would go back to the phone's look) */
	var SB = C.Plugins.SystemBars, was = null; function bars() { var d = document.body.classList.contains("dark-mode"); if (SB && d !== was) { was = d; SB.setStyle({ style: d ? "DARK" : "LIGHT" }).catch(function () { }); } }
	new MutationObserver(bars).observe(document.body, { attributes: true, attributeFilter: ["class"] }); bars();
	document.body.classList.add("no-keys"); document.addEventListener("keydown", function (e) { if (e.key && e.key.length > 1 && e.key !== "Enter" && e.key !== "Backspace" && e.key !== "Unidentified") document.body.classList.remove("no-keys"); }, { passive: true });
})();
