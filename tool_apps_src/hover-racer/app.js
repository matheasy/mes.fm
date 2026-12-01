/* MES Hover Racer page (mes.fm/hover-racer). Rules, tracks, physics, computer pilots: lib.js (window.MESHover). 3D: view3d.js (window.HR3D).
   Settings + best times: localStorage "mes-hover-racer:v1"; the ghost of the best lap per track: "mes-hover-racer:ghost:<track>".
   The race runs in fixed 1/120 s steps; drawing happens once per animation frame.
   Debug: window.MESHoverDebug (race, step(seconds) for a hidden pane where requestAnimationFrame does not run, start(), key(name, down)). */
(function () {
	"use strict";
	var H = window.MESHover;
	var root = document.getElementById("hr");
	if (!H || !root) return;
	var $ = function (id) { return document.getElementById(id); };
	var LS = "mes-hover-racer:v1", DT = 1 / 120;
	var COARSE = !!(window.matchMedia && matchMedia("(pointer: coarse)").matches);
	function now() { return (window.performance && performance.now) ? performance.now() : Date.now(); }
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
	var toastT;
	function toast(msg) { var t = $("hr-toast"); t.textContent = msg; t.classList.add("tu-toast--show"); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove("tu-toast--show"); }, 3200); }

	/* ---------- settings + records ---------- */
	var S = { track: "mesa", ship: "comet", mode: "race", lvl: "normal", riv: 5, laps: 3, cam: "chase", snd: true, vol: 0.6, auto: COARSE, lines: true, map: true, ghost: "trial", name: "", rec: {}, rtab: "mesa" };
	try { var sv = JSON.parse(localStorage.getItem(LS) || "null"); if (sv && typeof sv === "object") for (var k in S) if (sv[k] !== undefined) S[k] = sv[k]; } catch (e) {}
	function save() { try { localStorage.setItem(LS, JSON.stringify(S)); } catch (e) {} }
	function ghostKey(id) { return "mes-hover-racer:ghost:" + id; }
	function loadGhost(id) { try { var g = JSON.parse(localStorage.getItem(ghostKey(id)) || "null"); return g && H.ghostOk(H.build(id), g) ? g : null; } catch (e) { return null; } }
	function saveGhost(id, g) { try { localStorage.setItem(ghostKey(id), JSON.stringify(H.packGhost(g))); } catch (e) {} }
	(function fromQuery() {
		var q = new URLSearchParams(location.search);
		var t = q.get("track"); if (t && H.TRACKS.some(function (d) { return d.id === t; })) S.track = t;
		if (q.get("mode") === "trial") S.mode = "trial";
	})();

	/* ---------- setup UI ---------- */
	function drawThumb(cv, id) {
		var tr = H.build(id), c = cv.getContext("2d"), w = cv.width, h = cv.height, m = H.mapPoints(tr, w, h, 8);
		var th = window.HR3D ? window.HR3D.THEMES[{ mesa: "sunset", orbit: "space", coil: "city", aurora: "aurora" }[id]] : null;
		var gr = c.createLinearGradient(0, 0, 0, h), sky = th ? th.sky : ["#111", "#333"];
		sky.forEach(function (col, i) { gr.addColorStop(i / (sky.length - 1), col); });
		c.fillStyle = gr; c.fillRect(0, 0, w, h);
		c.lineWidth = 4; c.strokeStyle = th ? th.edge : "#fff"; c.lineJoin = "round"; c.beginPath();
		for (var i = 0; i <= tr.N; i += 4) { var p = m.map(tr.P[(i % tr.N) * 3], tr.P[(i % tr.N) * 3 + 2]); if (!i) c.moveTo(p[0], p[1]); else c.lineTo(p[0], p[1]); }
		c.closePath(); c.stroke();
		c.lineWidth = 1.5; c.strokeStyle = "#fff"; c.stroke();
		var p0 = m.map(tr.P[0], tr.P[2]); c.fillStyle = "#fff"; c.beginPath(); c.arc(p0[0], p0[1], 4, 0, 7); c.fill();
	}
	function setupUi() {
		var box = $("hr-tracks");
		box.innerHTML = H.TRACKS.map(function (d) { return '<button type="button" class="hr-trk" role="radio" data-t="' + d.id + '" aria-checked="false"><canvas width="240" height="120"></canvas><b>' + esc(d.name) + '</b><small>' + (H.build(d.id).L / 1000).toFixed(1) + ' km</small></button>'; }).join("");
		[].forEach.call(box.querySelectorAll(".hr-trk"), function (b) {
			drawThumb(b.querySelector("canvas"), b.getAttribute("data-t"));
			b.addEventListener("click", function () { if (run.state === "play") return; S.track = b.getAttribute("data-t"); S.rtab = S.track; save(); syncSetup(); newPreview(); renderRecs(); });
		});
		$("hr-ship").innerHTML = H.SHIPS.map(function (s) { return '<option value="' + s.id + '">' + esc(s.name) + " (" + esc(s.note) + ")</option>"; }).join("");
		[].forEach.call($("hr-md").querySelectorAll("button"), function (b) { b.addEventListener("click", function () { S.mode = b.getAttribute("data-v"); save(); syncSetup(); newPreview(); }); });
		$("hr-lvl").addEventListener("change", function () { S.lvl = this.value; save(); });
		$("hr-riv").addEventListener("change", function () { S.riv = +this.value; save(); newPreview(); });
		$("hr-laps").addEventListener("change", function () { S.laps = +this.value; save(); });
		$("hr-ship").addEventListener("change", function () { S.ship = this.value; save(); newPreview(); });
		$("hr-cam").addEventListener("change", function () { S.cam = this.value; save(); if (view) view.camInit = false; });
		$("hr-snd").addEventListener("click", function () { S.snd = !S.snd; save(); syncSetup(); if (!S.snd) engineOff(); });
		$("hr-setbtn").addEventListener("click", function () { var s = $("hr-settings"); s.hidden = !s.hidden; this.setAttribute("aria-expanded", s.hidden ? "false" : "true"); if (!s.hidden) s.scrollIntoView({ block: "nearest", behavior: "smooth" }); });
		$("hr-vol").addEventListener("input", function () { S.vol = +this.value; save(); if (master) master.gain.value = S.vol; });
		$("hr-ghost").addEventListener("change", function () { S.ghost = this.value; save(); });
		$("hr-name").addEventListener("change", function () { S.name = this.value.trim().slice(0, 20); save(); });
		[["hr-auto", "auto"], ["hr-lines", "lines"], ["hr-mapon", "map"]].forEach(function (p) { $(p[0]).addEventListener("change", function () { S[p[1]] = this.checked; save(); syncSetup(); }); });
		$("hr-go").addEventListener("click", function () { if (run.state === "pause") resume(); else start(); });
		$("hr-pause").addEventListener("click", function () { if (run.state === "play") pause(); else if (run.state === "pause") resume(); });
		$("hr-restart").addEventListener("click", function () { start(); });
		$("hr-rclear").addEventListener("click", function () {
			var d = H.track(S.rtab); if (!confirm("Clear your best times and ghost on " + d.name + "?")) return;
			delete S.rec[d.id]; save(); try { localStorage.removeItem(ghostKey(d.id)); } catch (e) {} renderRecs(); toast("Cleared.");
		});
	}
	function syncSetup() {
		[].forEach.call($("hr-tracks").querySelectorAll(".hr-trk"), function (b) { b.setAttribute("aria-checked", b.getAttribute("data-t") === S.track ? "true" : "false"); });
		[].forEach.call($("hr-md").querySelectorAll("button"), function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-v") === S.mode ? "true" : "false"); });
		[].forEach.call(root.querySelectorAll(".hr-raceonly"), function (el) { el.hidden = S.mode !== "race"; });
		$("hr-lvl").value = S.lvl; $("hr-riv").value = String(S.riv); $("hr-laps").value = String(S.laps); $("hr-ship").value = S.ship; $("hr-cam").value = S.cam;
		$("hr-vol").value = S.vol; $("hr-ghost").value = S.ghost; $("hr-name").value = S.name;
		$("hr-auto").checked = !!S.auto; $("hr-lines").checked = !!S.lines; $("hr-mapon").checked = !!S.map;
		$("hr-snd").textContent = S.snd ? "🔊" : "🔇"; $("hr-snd").setAttribute("aria-pressed", S.snd ? "true" : "false");
		$("hr-map").hidden = !S.map;
		var d = H.track(S.track);
		$("hr-desc").textContent = d.name + ": " + d.desc + (S.mode === "trial" ? " Time trial: just you and the ghost of your best lap, as many laps as you like." : "");
		root.classList.toggle("hr-touchon", COARSE);
		$("hr-touch").hidden = !COARSE;
		$("hr-touch").querySelector(".hr-tth").hidden = !!S.auto;
	}

	/* ---------- sound (WebAudio, made here: no files) ---------- */
	var AC = null, master = null, eng = null;
	function audio() {
		if (AC) { if (AC.state === "suspended") AC.resume(); return AC; }
		var C = window.AudioContext || window.webkitAudioContext; if (!C) return null;
		AC = new C(); master = AC.createGain(); master.gain.value = S.vol; master.connect(AC.destination);
		return AC;
	}
	var noiseBuf = null;
	function noise() {
		if (noiseBuf) return noiseBuf;
		noiseBuf = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate);
		var d = noiseBuf.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
		return noiseBuf;
	}
	function tone(f, dur, type, vol, f2, when) {
		if (!S.snd || !AC) return;
		var t = AC.currentTime + (when || 0), o = AC.createOscillator(), g = AC.createGain();
		o.type = type || "square"; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
		g.gain.setValueAtTime(vol || 0.15, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
		o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
	}
	function burst(dur, freq, vol, q) {
		if (!S.snd || !AC) return;
		var t = AC.currentTime, s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
		s.buffer = noise(); f.type = "bandpass"; f.frequency.value = freq; f.Q.value = q || 0.8;
		g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
		s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random()); s.stop(t + dur + 0.05);
	}
	function engineOn() {
		if (!S.snd || !audio() || eng) return;
		var o1 = AC.createOscillator(), o2 = AC.createOscillator(), f = AC.createBiquadFilter(), g = AC.createGain();
		o1.type = "sawtooth"; o2.type = "square"; o2.detune.value = 9; f.type = "lowpass"; f.Q.value = 3; g.gain.value = 0;
		o1.connect(f); o2.connect(f); f.connect(g); g.connect(master); o1.start(); o2.start();
		var w = AC.createBufferSource(), wf = AC.createBiquadFilter(), wg = AC.createGain();
		w.buffer = noise(); w.loop = true; wf.type = "bandpass"; wf.frequency.value = 900; wf.Q.value = 0.6; wg.gain.value = 0;
		w.connect(wf); wf.connect(wg); wg.connect(master); w.start();
		eng = { o1: o1, o2: o2, f: f, g: g, w: w, wf: wf, wg: wg };
	}
	function engineOff() {
		if (!eng) return;
		var e = eng; eng = null;
		try { var t = AC.currentTime; e.g.gain.setTargetAtTime(0, t, 0.05); e.wg.gain.setTargetAtTime(0, t, 0.05); setTimeout(function () { try { e.o1.stop(); e.o2.stop(); e.w.stop(); } catch (er) {} }, 300); } catch (er) {}
	}
	function engineSet(me) {
		if (!eng || !AC) return;
		var t = AC.currentTime, v = me.v, b = me.boost > 0 ? 1 : 0;
		eng.o1.frequency.setTargetAtTime(48 + v * 0.95 + b * 30, t, 0.05);
		eng.o2.frequency.setTargetAtTime(48.4 + v * 0.95 + b * 30, t, 0.05);
		eng.f.frequency.setTargetAtTime(300 + v * 22 + (me.inp.th ? 500 : 0) + b * 900, t, 0.08);
		eng.g.gain.setTargetAtTime(run.state === "play" ? 0.05 + (me.inp.th ? 0.03 : 0) + b * 0.02 : 0, t, 0.08);
		eng.wf.frequency.setTargetAtTime(500 + v * 14, t, 0.1);
		eng.wg.gain.setTargetAtTime(run.state === "play" ? Math.min(0.12, (v / 150) * (v / 150) * 0.1 + (me.inp.abL || me.inp.abR ? 0.03 : 0)) : 0, t, 0.1);
	}

	/* ---------- input ---------- */
	var keys = {}, touch = {}, pad = {};
	var KEYMAP = { ArrowUp: "th", KeyW: "th", ArrowDown: "br", KeyS: "br", ArrowLeft: "L", KeyA: "L", ArrowRight: "R", KeyD: "R", KeyQ: "abL", KeyE: "abR" };
	function inField(e) { var t = e.target; return t && (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA" || t.isContentEditable); }
	function stageActive() { var r = $("hr-stage").getBoundingClientRect(); return run.state === "play" || run.state === "pause" || (r.bottom > 0 && r.top < innerHeight && document.activeElement === $("hr-stage")); }
	document.addEventListener("keydown", function (e) {
		if (inField(e) || e.ctrlKey || e.metaKey || e.altKey) return;
		var a = KEYMAP[e.code], playing = run.state === "play";
		if (a && (playing || run.state === "pause")) { keys[a] = true; e.preventDefault(); return; }
		if (!stageActive()) return;
		if (e.code === "Enter") { e.preventDefault(); if (run.state === "pause") resume(); else if (run.state !== "play") start(); }
		else if (e.code === "KeyP" || e.code === "Escape") { if (playing) { pause(); e.preventDefault(); } else if (run.state === "pause" && e.code === "KeyP") resume(); }
		else if (e.code === "KeyR" && run.race) { start(); e.preventDefault(); }
		else if (e.code === "KeyC") { var o = ["chase", "cockpit", "far"]; S.cam = o[(o.indexOf(S.cam) + 1) % 3]; save(); syncSetup(); if (view) view.camInit = false; }
		else if (e.code === "KeyM") { S.snd = !S.snd; save(); syncSetup(); if (!S.snd) engineOff(); else if (playing) engineOn(); }
	});
	document.addEventListener("keyup", function (e) { var a = KEYMAP[e.code]; if (a) keys[a] = false; });
	window.addEventListener("blur", function () { keys = {}; touch = {}; });
	document.addEventListener("visibilitychange", function () { if (document.hidden && run.state === "play") pause(); });
	function wireTouch() {
		[].forEach.call($("hr-touch").querySelectorAll("button"), function (b) {
			var k2 = b.getAttribute("data-k");
			function on(e) { e.preventDefault(); touch[k2] = true; b.classList.add("on"); audio(); }
			function off(e) { if (e) e.preventDefault(); touch[k2] = false; b.classList.remove("on"); }
			b.addEventListener("pointerdown", function (e) { b.setPointerCapture && b.setPointerCapture(e.pointerId); on(e); });
			b.addEventListener("pointerup", off); b.addEventListener("pointercancel", off); b.addEventListener("lostpointercapture", function () { off(); });
			b.addEventListener("contextmenu", function (e) { e.preventDefault(); });
		});
	}
	var padPrev = {};
	function readPad() {
		pad = {};
		var gps = navigator.getGamepads ? navigator.getGamepads() : [], gp = null;
		for (var i = 0; i < gps.length; i++) if (gps[i] && gps[i].connected) { gp = gps[i]; break; }
		if (!gp) return;
		var b = function (n) { return gp.buttons[n] ? (gp.buttons[n].value || (gp.buttons[n].pressed ? 1 : 0)) : 0; };
		var ax = gp.axes[0] || 0; if (Math.abs(ax) < 0.12) ax = 0;
		pad.st = ax; pad.th = Math.max(b(7), b(0)); pad.br = Math.max(b(6), b(1)); pad.abL = b(4) > 0.5; pad.abR = b(5) > 0.5;
		if (b(14) > 0.5) pad.st = -1; if (b(15) > 0.5) pad.st = 1;
		var y = b(3) > 0.5, st = b(9) > 0.5;
		if (y && !padPrev.y) { var o = ["chase", "cockpit", "far"]; S.cam = o[(o.indexOf(S.cam) + 1) % 3]; save(); syncSetup(); }
		if (st && !padPrev.st) { if (run.state === "play") pause(); else if (run.state === "pause") resume(); else start(); }
		padPrev = { y: y, st: st };
	}
	function applyInput(me) {
		var st = (keys.R || touch.R ? 1 : 0) - (keys.L || touch.L ? 1 : 0);
		if (pad.st) st = pad.st;
		me.inp.st = st;
		me.inp.th = (S.auto || keys.th || touch.th) ? 1 : (pad.th || 0);
		me.inp.br = keys.br || touch.br ? 1 : (pad.br || 0);
		if (me.inp.br > 0.2 && S.auto && !keys.th && !touch.th) me.inp.th = 0;
		me.inp.abL = keys.abL || touch.abL || pad.abL ? 1 : 0;
		me.inp.abR = keys.abR || touch.abR || pad.abR ? 1 : 0;
	}

	/* ---------- race control ---------- */
	var run = { state: "idle", race: null, acc: 0, last: 0, ghost: null, grec: null, shake: 0, msgT: 0, lastBeep: 4, newRec: null };
	var view = null, viewing = false, snapNext = false;
	function makeRace(count) {
		return H.newRace({ track: S.track, ship: S.ship, mode: S.mode, level: S.lvl, rivals: S.riv, laps: S.mode === "trial" ? 999 : S.laps, name: S.name || "You", count: count });
	}
	function newPreview() {
		run.state = "idle"; run.race = makeRace(3); engineOff();
		run.ghost = loadGhost(S.track);
		if (view) { view.setTrack(run.race.tr); view.setShips(run.race); }
		drawMapBase();
		showOv('<div><span class="hr-ovt">' + esc(H.track(S.track).name) + "</span><p>" + (COARSE ? "◀ ▶ steer, the Air buttons pull you round tight bends." : "↑ speeds up, ← → steer, Q and E are the airbrakes for tight bends.") + '</p><button type="button" class="hr-ovbtn" data-o="go">▶ Start</button></div>');
		hud(true); buttons();
	}
	function start() {
		audio();
		run.race = makeRace(3); run.acc = 0; run.state = "play"; run.lastBeep = 4; run.grec = null; run.newRec = null;
		run.ghost = loadGhost(S.track);
		if (view) { if (view.tr !== run.race.tr) view.setTrack(run.race.tr); view.setShips(run.race); }
		drawMapBase();
		hideOv(); $("hr-after").hidden = true;
		engineOn(); buttons(); hud(true);
		$("hr-status").textContent = S.mode === "trial" ? "Time trial on " + H.track(S.track).name + ". Press P to stop." : "";
		try { $("hr-stage").focus({ preventScroll: true }); } catch (e) {}
	}
	function pause() { if (run.state !== "play") return; run.state = "pause"; keys = {}; engineSet(run.race.me); showOv('<div><span class="hr-ovt">Paused</span><button type="button" class="hr-ovbtn" data-o="resume">▶ Carry on</button><button type="button" class="hr-ovbtn alt" data-o="restart">↺ Restart</button>' + (S.mode === "trial" ? '<button type="button" class="hr-ovbtn alt" data-o="stop">■ Stop</button>' : "") + "</div>"); buttons(); }
	function resume() { if (run.state !== "pause") return; run.state = "play"; run.last = now(); hideOv(); buttons(); audio(); engineOn(); try { $("hr-stage").focus({ preventScroll: true }); } catch (e) {} }
	function buttons() {
		$("hr-go").textContent = run.state === "pause" ? "▶ Carry on" : run.state === "play" ? "▶ Racing" : "▶ Start";
		$("hr-go").disabled = run.state === "play";
		$("hr-pause").disabled = !(run.state === "play" || run.state === "pause");
		$("hr-pause").textContent = run.state === "pause" ? "▶ Carry on" : "❚❚ Pause";
		$("hr-restart").disabled = !run.race || run.state === "idle";
	}
	function showOv(html) { var o = $("hr-ov"); o.innerHTML = html; o.hidden = false; }
	function hideOv() { $("hr-ov").hidden = true; }
	$("hr-ov").addEventListener("click", function (e) {
		var b = e.target.closest("[data-o]"); if (!b) return;
		var o = b.getAttribute("data-o");
		if (o === "go" || o === "restart") start(); else if (o === "resume") resume();
		else if (o === "stop") { run.state = "done"; engineOff(); finishTrial(); }
		else if (o === "next") { var i = H.TRACKS.findIndex(function (d) { return d.id === S.track; }); S.track = H.TRACKS[(i + 1) % H.TRACKS.length].id; S.rtab = S.track; save(); syncSetup(); renderRecs(); start(); }
	});
	function msg(html, ms) { var m = $("hr-msg"); m.innerHTML = html; m.classList.add("on"); clearTimeout(run.msgT); run.msgT = setTimeout(function () { m.classList.remove("on"); }, ms || 1400); }

	/* records */
	function recOf(id) { return S.rec[id] || (S.rec[id] = { laps: [], races: {} }); }
	function onLap(t) {
		var me = run.race.me, d = H.track(S.track), r = recOf(d.id), prevBest = r.laps.length ? r.laps[0].t : Infinity;
		var entry = { t: Math.round(t * 1000) / 1000, ship: me.spec.name, name: S.name || "", d: Date.now() };
		r.laps = H.addBest(r.laps, entry, 10); save();
		var g = run.grec; run.grec = null;
		if (g && g.s.length) { g.t = t; var old = loadGhost(d.id); if ((!old || t < old.t) && H.ghostOk(run.race.tr, g)) { saveGhost(d.id, g); run.ghost = loadGhost(d.id); } }
		var best = t < prevBest;
		if (best) run.newRec = entry.d;
		var final = run.race.mode === "race" && me.lap === run.race.laps;
		msg(H.fmt(t) + "<small>" + (best ? "Best lap!" : (isFinite(prevBest) ? "+" + (t - prevBest).toFixed(3) + " s on your best" : "Lap " + (me.lap - 1))) + (final ? " · Final lap" : "") + "</small>", 2000);
		tone(best ? 1046 : 784, 0.18, "triangle", 0.18); tone(best ? 1318 : 988, 0.25, "triangle", 0.16, 0, 0.12);
		renderRecs();
	}
	function finishRace(place) {
		var race = run.race, me = race.me, d = H.track(S.track), r = recOf(d.id), key = S.lvl + "|" + race.laps;
		engineOff();
		var entry = { t: Math.round(me.finishT * 1000) / 1000, ship: me.spec.name, name: S.name || "", d: Date.now(), place: place, riv: race.ships.length - 1 };
		var list = r.races[key] || [], prev = list.length ? list[0].t : Infinity;
		r.races[key] = H.addBest(list, entry, 10); save();
		var order = race.ships.slice().sort(function (a, b) { return a.place - b.place; });
		var rows = order.map(function (s) { return '<tr class="' + (s === me ? "me" : "") + '"><td>' + s.place + "</td><td>" + esc(s === me ? (S.name || "You") : s.name) + "</td><td>" + (s.done ? H.fmt(s.finishT) : "racing") + "</td><td>" + (s.best ? H.fmt(s.best) : "") + "</td></tr>"; }).join("");
		var title = place === 1 ? "You win!" : H.ordinal(place) + " place";
		showOv('<div><span class="hr-ovt">' + title + "</span><p>" + esc(d.name) + ", " + H.LEVELS[S.lvl].name + ", " + race.laps + " lap" + (race.laps > 1 ? "s" : "") + ": " + H.fmt(me.finishT) + (me.finishT < prev ? " · <b>your best</b>" : "") + "</p><table><tr><th></th><th>Pilot</th><th>Time</th><th>Best lap</th></tr>" + rows + '</table><button type="button" class="hr-ovbtn" data-o="restart">↺ Race again</button><button type="button" class="hr-ovbtn alt" data-o="next">Next track ▶</button></div>');
		tone(place === 1 ? 784 : 523, 0.2, "triangle", 0.2); tone(place === 1 ? 988 : 659, 0.2, "triangle", 0.2, 0, 0.18); tone(place === 1 ? 1318 : 784, 0.5, "triangle", 0.2, 0, 0.36);
		$("hr-status").textContent = title + " in " + H.fmt(me.finishT) + ".";
		renderRecs(); buttons();
	}
	function finishTrial() {
		var me = run.race.me;
		showOv('<div><span class="hr-ovt">Time trial</span><p>' + me.laps.length + " lap" + (me.laps.length === 1 ? "" : "s") + (me.best ? ", best " + H.fmt(me.best) : "") + '</p><button type="button" class="hr-ovbtn" data-o="restart">↺ Again</button></div>');
		buttons();
	}
	function renderRecs() {
		$("hr-rtabs").innerHTML = H.TRACKS.map(function (d) { return '<button type="button" class="hr-rtab" role="tab" data-t="' + d.id + '" aria-selected="' + (d.id === S.rtab) + '">' + esc(d.name) + "</button>"; }).join("");
		[].forEach.call($("hr-rtabs").querySelectorAll(".hr-rtab"), function (b) { b.addEventListener("click", function () { S.rtab = b.getAttribute("data-t"); save(); renderRecs(); }); });
		var r = S.rec[S.rtab] || { laps: [], races: {} };
		function when(t) { try { return new Date(t).toLocaleDateString(); } catch (e) { return ""; } }
		function table(list, extra) {
			if (!list || !list.length) return '<p class="hr-empty">No times yet.</p>';
			return "<table><tr><th>#</th><th>Time</th><th>Ship</th>" + (extra ? "<th>Place</th>" : "") + "<th>Date</th></tr>" + list.map(function (e, i) {
				return '<tr class="' + (e.d === run.newRec ? "new" : "") + '"><td>' + (i + 1) + "</td><td>" + H.fmt(e.t) + "</td><td>" + esc(e.ship) + (e.name ? " · " + esc(e.name) : "") + "</td>" + (extra ? "<td>" + (e.place ? H.ordinal(e.place) : "") + "</td>" : "") + "<td>" + when(e.d) + "</td></tr>";
			}).join("") + "</table>";
		}
		var html = "<div><h3>Fastest laps</h3>" + table(r.laps) + "</div>";
		var keys2 = Object.keys(r.races || {}).sort();
		keys2.forEach(function (k3) { var p = k3.split("|"); html += "<div><h3>Races: " + esc((H.LEVELS[p[0]] || {}).name || p[0]) + ", " + p[1] + " lap" + (p[1] === "1" ? "" : "s") + "</h3>" + table(r.races[k3], true) + "</div>"; });
		if (!keys2.length) html += '<div><h3>Races</h3><p class="hr-empty">Finish a race to see your times here.</p></div>';
		var g = loadGhost(S.rtab);
		html += "<div><h3>Ghost</h3><p class=\"hr-empty\">" + (g ? "Saved: your " + H.fmt(g.t) + " lap. Race it in Time trial." : "Not yet: finish a full lap.") + "</p></div>";
		$("hr-rgrid").innerHTML = html;
	}

	/* ---------- HUD + minimap ---------- */
	var mapBase = null, mapXf = null;
	function drawMapBase() {
		var cv = $("hr-map"), tr = run.race.tr;
		mapBase = document.createElement("canvas"); mapBase.width = cv.width; mapBase.height = cv.height;
		var c = mapBase.getContext("2d"); mapXf = H.mapPoints(tr, cv.width, cv.height, 10);
		c.lineJoin = "round"; c.lineWidth = 5; c.strokeStyle = "rgba(255,255,255,0.22)"; c.beginPath();
		for (var i = 0; i <= tr.N; i += 3) { var p = mapXf.map(tr.P[(i % tr.N) * 3], tr.P[(i % tr.N) * 3 + 2]); if (!i) c.moveTo(p[0], p[1]); else c.lineTo(p[0], p[1]); }
		c.closePath(); c.stroke(); c.lineWidth = 1.5; c.strokeStyle = "rgba(255,255,255,0.75)"; c.stroke();
		tr.pads.forEach(function (pd) { var w = H.world(tr, pd.s, pd.x, 0), p = mapXf.map(w[0], w[2]); c.fillStyle = "#ffe34a"; c.fillRect(p[0] - 1.5, p[1] - 1.5, 3, 3); });
		var s0 = mapXf.map(tr.P[0], tr.P[2]); c.fillStyle = "#fff"; c.fillRect(s0[0] - 3, s0[1] - 3, 6, 6);
	}
	function drawMap(ghost) {
		if (!S.map || !mapBase) return;
		var cv = $("hr-map"), c = cv.getContext("2d"), race = run.race, tr = race.tr;
		c.clearRect(0, 0, cv.width, cv.height); c.drawImage(mapBase, 0, 0);
		function dot(s, x, col, r) { var w = H.world(tr, s, x, 0), p = mapXf.map(w[0], w[2]); c.fillStyle = col; c.beginPath(); c.arc(p[0], p[1], r, 0, 7); c.fill(); }
		if (ghost) dot(ghost.s, ghost.x, "rgba(160,235,255,0.7)", 3);
		race.ships.forEach(function (s) { if (s !== race.me) dot(s.s, s.x, "#" + s.spec.body.toString(16).padStart(6, "0"), 3.2); });
		dot(race.me.s, race.me.x, "#fff", 5); dot(race.me.s, race.me.x, "#" + race.me.spec.body.toString(16).padStart(6, "0"), 3.4);
	}
	var hudLast = 0;
	function hud(force) {
		var t = now(); if (!force && t - hudLast < 66) return; hudLast = t;
		var race = run.race; if (!race) return;
		var me = race.me, trial = race.mode === "trial";
		$("hr-lap").textContent = trial ? "Lap " + Math.max(1, me.lap) : "Lap " + Math.min(race.laps, Math.max(1, me.lap)) + "/" + race.laps;
		var lt = race.phase === "count" ? 0 : (me.lap > 0 ? race.t - me.lapStart : race.t);
		$("hr-time").textContent = H.fmt(trial ? lt : (me.done ? me.finishT : race.t));
		var rows = me.laps.slice(-3).map(function (x, i, a) { return '<div class="' + (x === me.best ? "best" : "") + '">' + (trial ? "" : "L" + (me.laps.length - a.length + i + 1) + " ") + H.fmt(x) + "</div>"; }).join("");
		if (!trial && me.lap > 0 && !me.done) rows += "<div>Lap " + H.fmt(lt) + "</div>";
		$("hr-lapt").innerHTML = rows;
		$("hr-pos").innerHTML = trial || !me.place ? "" : me.place + "<small>/" + race.ships.length + "</small>";
		var gap = "";
		if (!trial && race.ships.length > 1 && race.phase !== "count") {
			var others = race.ships.filter(function (s) { return s !== me; }), ahead = null, behind = null;
			others.forEach(function (s) { if (s.place === me.place - 1) ahead = s; if (s.place === me.place + 1) behind = s; });
			var pm = H.progress(race, me);
			if (ahead) gap = "▲ " + ((H.progress(race, ahead) - pm) / Math.max(30, me.v)).toFixed(1) + " s";
			else if (behind) gap = "▼ " + ((pm - H.progress(race, behind)) / Math.max(30, me.v)).toFixed(1) + " s";
		}
		if (trial && run.ghost) gap = "Ghost " + H.fmt(run.ghost.t);
		$("hr-gap").textContent = gap;
		$("hr-kmh").textContent = H.kmh(me.v);
		$("hr-sbar").style.width = Math.min(100, me.v / 150 * 100) + "%";
		$("hr-boost").classList.toggle("on", me.boost > 0);
	}

	/* ---------- the loop ---------- */
	function stepOnce() {
		var race = run.race, me = race.me;
		applyInput(me);
		var wasCount = race.phase === "count";
		H.step(race, DT);
		if (wasCount) {
			var c = Math.ceil(race.count);
			if (c < run.lastBeep && c > 0) { run.lastBeep = c; msg(String(c), 700); tone(440, 0.16, "square", 0.12); }
		}
		race.events.forEach(function (e) {
			if (e.e === "go") { msg("GO!", 800); tone(880, 0.35, "square", 0.14); }
			else if (e.e === "boost") { burst(0.6, 1600, 0.25, 0.5); tone(320, 0.5, "sawtooth", 0.06, 900); run.shake = Math.max(run.shake, 0.12); }
			else if (e.e === "wall") { burst(0.25, 700 + Math.random() * 400, 0.12 + e.k * 0.35, 1.5); run.shake = Math.max(run.shake, 0.15 + e.k * 0.5); }
			else if (e.e === "bump") { burst(0.15, 400, 0.15 * e.k + 0.05, 2); run.shake = Math.max(run.shake, 0.2); }
			else if (e.e === "lap") onLap(e.t);
			else if (e.e === "finish") { run.state = "done"; setTimeout(function () { finishRace(e.place); }, 900); }
		});
		// ghost recording: one sample every GHOST_DT from the start of the lap
		if (race.phase !== "count" && me.lap > 0) {
			if (!run.grec) run.grec = { s: [], x: [], t: 0, start: me.lapStart };
			var g = run.grec;
			while (race.t - g.start >= g.s.length * H.GHOST_DT) { g.s.push(me.s); g.x.push(me.x); if (g.s.length > 40000) break; }
		}
	}
	function ghostNow() {
		var race = run.race, me = race.me;
		if (!run.ghost || S.ghost === "off" || (S.ghost === "trial" && race.mode !== "trial") || me.lap < 1 || race.phase === "count") return null;
		var gh = H.ghostAt(race.tr, run.ghost, race.t - me.lapStart);
		return gh && !gh.end ? gh : null;
	}
	function frame(dtReal) {
		readPad();
		var race = run.race;
		if (run.state === "play" || (run.state === "done" && race)) {
			run.acc += Math.min(0.1, dtReal);
			var n = 0;
			while (run.acc >= DT && n < 24) { stepOnce(); run.acc -= DT; n++; }
			engineSet(race.me);
		}
		run.shake = Math.max(0, run.shake - dtReal * 1.5);
		var gh = race ? ghostNow() : null;
		if (view && race && (viewing || snapNext)) view.draw(race, { cam: S.cam, ghost: gh, dt: dtReal, lines: S.lines, shake: run.shake, snap: snapNext }); snapNext = false;
		if (race) { drawMap(gh); hud(false); }
	}
	function loop(t) {
		var d = run.last ? (t - run.last) / 1000 : 0.016; run.last = t;
		frame(Math.min(0.1, Math.max(0, d)));
		requestAnimationFrame(loop);
	}

	/* ---------- layout + 3D ---------- */
	var stage = $("hr-stage"), box3 = $("hr-3d");
	function layout() { if (view) view.size(box3.clientWidth, box3.clientHeight); }
	if (window.ResizeObserver) new ResizeObserver(layout).observe(box3); else window.addEventListener("resize", layout);
	if (window.IntersectionObserver) new IntersectionObserver(function (es) { viewing = es[0].isIntersecting; }).observe(stage); else viewing = true;
	function boot3d() {
		$("hr-status").textContent = "Loading the 3D view…";
		window.HR3D.create(box3).then(function (v) {
			view = v; layout();
			view.setTrack(run.race.tr); view.setShips(run.race);
			$("hr-status").textContent = "";
			[].forEach.call($("hr-tracks").querySelectorAll(".hr-trk"), function (b) { drawThumb(b.querySelector("canvas"), b.getAttribute("data-t")); });
		}, function () { $("hr-status").textContent = "The 3D view could not load (no WebGL, or the three.js file was blocked). Check your connection and reload."; });
	}
	function addPanel() { var v = $("hr-view"); if (window.MESPanel && !v.__mesPanel) window.MESPanel.add(v, { bar: $("hr-vbar"), stage: stage, onChange: function () { setTimeout(layout, 40); } }); }

	/* ---------- start ---------- */
	setupUi(); syncSetup(); wireTouch();
	newPreview(); renderRecs();
	if (window.MESPanel) addPanel(); else window.addEventListener("load", addPanel);
	boot3d();
	requestAnimationFrame(loop);
	window.MESHoverDebug = {
		get race() { return run.race; }, get view() { return view; }, run: run, S: S, start: start,
		step: function (sec) { if (run.state === "pause") { run.state = "play"; hideOv(); buttons(); } var n = Math.round((sec || 0.016) / DT); for (var i = 0; i < n; i++) { if (run.state === "play" || run.state === "done") stepOnce(); } snapNext = true; frame(0.016); return run.race; },
		key: function (name, down) { keys[name] = down !== false; },
		auto: function (on) { if (run.race) { run.race.me.ai = on !== false; run.race.me.lvl = H.LEVELS.hard; run.race.me.skill = 0.96; } }
	};
})();
