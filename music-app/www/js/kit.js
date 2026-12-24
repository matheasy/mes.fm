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
		var q = new URLSearchParams(""), linked = false; linkKeys.forEach(function (k) { if (q.has(k)) linked = true; }); if (linked) linkKeys.forEach(function (k) { if (q.has(k)) put(k, q.get(k)); else S[k] = JSON.parse(JSON.stringify(def[k])); });
		return { S: S, linked: linked, save: function () { clearTimeout(t); t = setTimeout(function () { try { localStorage.setItem(key, JSON.stringify(S)); } catch (e) { /* no storage */ } }, 150); },
			link: function () { var p = new URLSearchParams(); linkKeys.forEach(function (k) { if (String(S[k]) !== String(def[k])) p.set(k, typeof S[k] === "boolean" ? (S[k] ? "1" : "0") : S[k]); }); var s = p.toString(); return "https://mes.fm/" + key.replace(/^mes-|:.*$/g, "") + (s ? "?" + s : ""); } };
	};
	var tt = 0, toast = null;
	K.toast = function (msg) {
		if (!toast) { toast = document.createElement("div"); toast.className = "tu-toast"; toast.setAttribute("role", "status"); }
		var host = document.getElementById("mu-tabs-root"); if (toast.parentNode !== host) host.appendChild(toast);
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
			var C = window.AudioContext || window.webkitAudioContext; if (!C) { K.toast("The sound could not start"); return null; }
			try { ac = new C({ latencyHint: "interactive" }); } catch (e) { try { ac = new C(); } catch (e2) { K.toast("The sound could not start"); return null; } }
			out = ac.createGain(); out.gain.value = K.vol * K.vol; var lim = ac.createDynamicsCompressor(); lim.threshold.value = -10; lim.knee.value = 8; lim.ratio.value = 12; lim.attack.value = 0.002; lim.release.value = 0.15; out.connect(lim); lim.connect(ac.destination);
			try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch (e) { /* older Safari */ }   // iPhone: also with the silent switch on
		}
		if (ac.state !== "running") { var p = ac.resume(); if (p && p.catch) p.catch(function () {}); }
		return ac;
	};
	K.out = function () { return out; };
	var vols = []; K.volume = function (inp) { inp.min = 0; inp.max = 100; inp.value = Math.round(K.vol * 100); inp.addEventListener("input", function () { K.vol = inp.value / 100; if (out) out.gain.setTargetAtTime(K.vol * K.vol, ac.currentTime, 0.02); try { localStorage.setItem(VK, String(K.vol)); } catch (e) { /* no storage */ } vols.forEach(function (x) { if (x !== inp) x.value = inp.value; }); if (window.MESBeat) window.MESBeat.volume(K.vol * K.vol); }); vols.push(inp); };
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
	var holds = {}; K.tool = function (id) { var k = Object.create(K); k.awake = function (on) { holds[id] = on; K.awake(Object.keys(holds).some(function (x) { return holds[x]; })); }; return k; };
	K.awake = function (on) { want = on; if (window.MESPhoneAwake) return window.MESPhoneAwake(on); if (on) ask(); else if (lock) { lock.release().catch(function () {}); lock = null; } };
	document.addEventListener("visibilitychange", ask);
	window.MESKitM = K;
})();