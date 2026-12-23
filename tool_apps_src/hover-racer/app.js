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
	var MOCK = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || /[?&]mock=1/.test(location.search);
	var S = { hlb: "mesa", hkind: "",  track: "mesa", ship: "comet", mode: "race", lvl: "normal", riv: 5, laps: 3, cam: "chase", snd: true, vol: 0.6, auto: COARSE, lines: true, map: true, ghost: "trial", name: "", rec: {}, rtab: "mesa", tlay: "thumbs", barHide: COARSE };
	try { var sv = JSON.parse(localStorage.getItem(LS) || "null"); if (sv && typeof sv === "object") for (var k in S) if (sv[k] !== undefined) S[k] = sv[k]; } catch (e) {}
	function save() { try { localStorage.setItem(LS, JSON.stringify(S)); } catch (e) {} }
	function ghostKey(id) { return "mes-hover-racer:ghost:" + id; }
	function loadGhost(id) { try { var g = JSON.parse(localStorage.getItem(ghostKey(id)) || "null"); return g && H.ghostOk(H.build(id), g) ? g : null; } catch (e) { return null; } }
	function saveGhost(id, g) { try { localStorage.setItem(ghostKey(id), JSON.stringify(H.packGhost(g))); } catch (e) {} }
	(function fromQuery() {
		var q = new URLSearchParams(location.search);
		var t = q.get("track"); if (t && H.TRACKS.some(function (d) { return d.id === t; })) S.track = t;
		if (q.get("mode") === "trial" || q.get("mode") === "attack") S.mode = q.get("mode");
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
		$("hr-tlay").addEventListener("click", function () { S.tlay = S.tlay === "thumbs" ? "classic" : "thumbs"; save(); syncSetup(); toast(S.tlay === "thumbs" ? "Two thumbs: left turn and left airbrake on the left, right ones on the right, brake in the middle." : "Classic touch buttons."); });
		$("hr-tlaysel").addEventListener("change", function () { S.tlay = this.value; save(); syncSetup(); });
		$("hr-barhide").addEventListener("click", function () { S.barHide = true; save(); applyBar(); });
		$("hr-qmenu").addEventListener("click", function (e) { e.stopPropagation(); S.barHide = false; save(); applyBar(); });
		$("hr-vol").addEventListener("input", function () { S.vol = +this.value; save(); if (master) master.gain.value = S.vol; });
		$("hr-ghost").addEventListener("change", function () { S.ghost = this.value; save(); });
		$("hr-name").addEventListener("change", function () { S.name = this.value.trim().slice(0, 20); save(); });
		[["hr-auto", "auto"], ["hr-lines", "lines"], ["hr-mapon", "map"]].forEach(function (p) { $(p[0]).addEventListener("change", function () { S[p[1]] = this.checked; save(); syncSetup(); }); });
		$("hr-go").addEventListener("click", function () { if (run.state === "pause") resume(); else start(); });
		$("hr-pause").addEventListener("click", function () { if (run.state === "play") pause(); else if (run.state === "pause") resume(); });
		$("hr-restart").addEventListener("click", function () { start(); });
		$("hr-qpause").addEventListener("click", function (e) { e.stopPropagation(); if (run.state === "play") pause(); else if (run.state === "pause") resume(); });
		$("hr-qrestart").addEventListener("click", function (e) { e.stopPropagation(); start(); });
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
		$("hr-desc").textContent = d.name + ": " + d.desc + (S.mode === "trial" ? " Time trial: just you and the ghost of your best lap, as many laps as you like." : S.mode === "attack" ? " Time attack: three laps alone from a standing start; save the run to Hive to put it on the leaderboard below." : "");
		root.classList.toggle("hr-touchon", COARSE);
		$("hr-touch").hidden = !COARSE;
		$("hr-touch").querySelector(".hr-tth").hidden = !!S.auto;
		var two = S.tlay === "thumbs";
		$("hr-touch").classList.toggle("hr-t2", two);
		$("hr-tlay").textContent = two ? "✋ Two thumbs" : "✋ Classic";
		$("hr-tlaysel").value = two ? "thumbs" : "classic";
	}
	/* Fill window / full screen: the bar above the race can be hidden (☰ on the race brings it back), so a phone shows the race edge to edge. */
	function isFill() { return $("hr-view").classList.contains("mes-pfill"); }
	function barHidden() { return isFill() && !!S.barHide; }
	function applyBar() { $("hr-view").classList.toggle("hr-barhid", barHidden()); buttons(); setTimeout(layout, 30); }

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
		var qv = ax * 4; if (Math.abs(qv - run.padQ) > 0.65) run.padQ = Math.round(qv);
		pad.st = run.padQ / 4; pad.th = Math.max(b(7), b(0)); pad.br = Math.max(b(6), b(1)); pad.abL = b(4) > 0.5; pad.abR = b(5) > 0.5;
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
	var run = { stepN: 0, changes: [], lastCode: -1, rec: null, padQ: 0, state: "idle", race: null, acc: 0, last: 0, ghost: null, grec: null, shake: 0, msgT: 0, lastBeep: 4, newRec: null };
	var view = null, viewing = false, snapNext = false;
	function makeRace(count) {
		if (S.mode === "attack") return H.newAttack(S.track, S.ship);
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
		run.stepN = 0; run.changes = []; run.lastCode = -1; run.rec = null; run.savedTrx = null; run.savedHtml = "";
		run.ghost = loadGhost(S.track);
		if (view) { if (view.tr !== run.race.tr) view.setTrack(run.race.tr); view.setShips(run.race); }
		drawMapBase();
		hideOv(); $("hr-after").hidden = true;
		engineOn(); buttons(); hud(true);
		$("hr-status").textContent = S.mode === "trial" ? "Time trial on " + H.track(S.track).name + ". Press P to stop." : S.mode === "attack" ? "Time attack on " + H.track(S.track).name + ": three laps, every input is recorded for Hive." : "";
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
		var racing = run.state === "play" || run.state === "pause";
		var q = $("hr-quick"); if (q) { q.hidden = !(racing || barHidden()); $("hr-qmenu").hidden = !barHidden(); $("hr-qpause").hidden = $("hr-qrestart").hidden = !racing; $("hr-qpause").textContent = run.state === "pause" ? "▶" : "❚❚"; $("hr-qpause").setAttribute("aria-label", run.state === "pause" ? "Carry on" : "Pause"); }
	}
	function showOv(html) { var o = $("hr-ov"); o.innerHTML = html; o.hidden = false; }
	function hideOv() { $("hr-ov").hidden = true; }
	$("hr-ov").addEventListener("click", function (e) {
		var b = e.target.closest("[data-o]"); if (!b) return;
		var o = b.getAttribute("data-o");
		if (o === "go" || o === "restart") start(); else if (o === "resume") resume();
		else if (o === "stop") { run.state = "done"; engineOff(); finishTrial(); }
		else if (o === "share") shareScore();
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
		var race = run.race, me = race.me, d = H.track(S.track), r = recOf(d.id), key = S.mode === "attack" ? "attack|" + race.laps : S.lvl + "|" + race.laps;
		engineOff();
		var entry = { t: Math.round(me.finishT * 1000) / 1000, ship: me.spec.name, name: S.name || "", d: Date.now(), place: place, riv: race.ships.length - 1 };
		var list = r.races[key] || [], prev = list.length ? list[0].t : Infinity;
		r.races[key] = H.addBest(list, entry, 10); save();
		var order = race.ships.slice().sort(function (a, b) { return a.place - b.place; });
		var rows = order.map(function (s) { return '<tr class="' + (s === me ? "me" : "") + '"><td>' + s.place + "</td><td>" + esc(s === me ? (S.name || "You") : s.name) + "</td><td>" + (s.done ? H.fmt(s.finishT) : "racing") + "</td><td>" + (s.best ? H.fmt(s.best) : "") + "</td></tr>"; }).join("");
		var title = race.ships.length === 1 ? "Finished!" : place === 1 ? "You win!" : H.ordinal(place) + " place";
		if (S.mode === "attack") { title = "Time attack: " + H.fmt(me.finishT); afterHive(); }
		showOv('<div><span class="hr-ovt">' + title + "</span><p>" + esc(d.name) + ", " + (S.mode === "attack" ? "Time attack" : H.LEVELS[S.lvl].name) + ", " + race.laps + " lap" + (race.laps > 1 ? "s" : "") + ": " + H.fmt(me.finishT) + (me.finishT < prev ? " · <b>your best</b>" : "") + "</p>" + (S.mode === "attack" ? '<div class="hr-ovhive" id="hr-ovhive"></div>' : "") + "<table><tr><th></th><th>Pilot</th><th>Time</th><th>Best lap</th></tr>" + rows + '</table><button type="button" class="hr-ovbtn" data-o="restart">↺ Race again</button><button type="button" class="hr-ovbtn alt" data-o="next">Next track ▶</button>' + shareBtn() + "</div>");
		if (S.mode === "attack") ovHive();
		tone(place === 1 ? 784 : 523, 0.2, "triangle", 0.2); tone(place === 1 ? 988 : 659, 0.2, "triangle", 0.2, 0, 0.18); tone(place === 1 ? 1318 : 784, 0.5, "triangle", 0.2, 0, 0.36);
		$("hr-status").textContent = title + " in " + H.fmt(me.finishT) + ".";
		renderRecs(); buttons();
	}
	function finishTrial() {
		var me = run.race.me;
		showOv('<div><span class="hr-ovt">Time trial</span><p>' + me.laps.length + " lap" + (me.laps.length === 1 ? "" : "s") + (me.best ? ", best " + H.fmt(me.best) : "") + '</p><button type="button" class="hr-ovbtn" data-o="restart">↺ Again</button>' + (me.best ? shareBtn() : "") + "</div>");
		buttons();
	}
	function shareBtn() { return window.MESScoreShare ? '<button type="button" class="hr-ovbtn alt" data-o="share">' + esc(MESScoreShare.label()) + "</button>" : ""; }
	/* the picture + text for "Share my score" (main_js/score-share.js) */
	function shareScore() {
		var race = run.race, me = race && race.me; if (!me) return;
		var d = H.track(S.track), tr = race.tr, trial = race.mode !== "race", attack = !trial && S.mode === "attack", n = race.ships.length, t = trial ? me.best : me.finishT;
		MESScoreShare.open({
			game: "hover-racer", name: "MES Hover Racer", accent: "#0b7fae", icon: "/hover-racer/img/logo.png", tag: "hoverracer",
			url: "https://mes.fm/hover-racer?track=" + d.id + (trial ? "&mode=trial" : attack ? "&mode=attack" : ""),
			title: H.fmt(t), sub: d.name + ", " + (trial ? "best lap" : attack ? "time attack" : H.ordinal(me.place) + " of " + n),
			stats: [["Laps", trial ? me.laps.length : race.laps]].concat(me.best ? [["Best lap", H.fmt(me.best)]] : [], [["Ship", me.spec.name]], trial || attack ? [] : [["Rivals", H.LEVELS[S.lvl].name]]),
			text: "🏁 " + (trial ? "My best lap on " + d.name + ": " + H.fmt(t) : attack ? "I finished the time attack on " + d.name + " in " + H.fmt(t) : (n > 1 && me.place === 1 ? "I won the race" : n > 1 ? "I came " + H.ordinal(me.place) + " of " + n : "I finished the race") + " on " + d.name + " in " + H.fmt(t)) + " in MES Hover Racer!",
			board: { w: 480, h: 400, draw: function (c) {
				var m = H.mapPoints(tr, 480, 400, 34), th = window.HR3D ? window.HR3D.THEMES[{ mesa: "sunset", orbit: "space", coil: "city", aurora: "aurora" }[d.id]] : null, g = c.createLinearGradient(0, 0, 0, 400);
				(th ? th.sky : ["#101626", "#2b3a5c"]).forEach(function (col, i, a) { g.addColorStop(i / (a.length - 1), col); }); c.fillStyle = g; c.fillRect(0, 0, 480, 400);
				c.lineJoin = "round"; c.beginPath(); for (var i = 0; i <= tr.N; i += 4) { var p = m.map(tr.P[(i % tr.N) * 3], tr.P[(i % tr.N) * 3 + 2]); if (!i) c.moveTo(p[0], p[1]); else c.lineTo(p[0], p[1]); } c.closePath();
				c.lineWidth = 15; c.strokeStyle = "rgba(0,0,0,.45)"; c.stroke(); c.lineWidth = 9; c.strokeStyle = th ? th.edge : "#22b8cf"; c.stroke(); c.lineWidth = 3; c.strokeStyle = "#fff"; c.stroke();
				var s = m.map(tr.P[0], tr.P[2]); c.fillStyle = "#ffd43b"; c.beginPath(); c.arc(s[0], s[1], 9, 0, 7); c.fill(); c.strokeStyle = "#111"; c.stroke();
			} }
		});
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
		keys2.forEach(function (k3) { var p = k3.split("|"); html += "<div><h3>" + (p[0] === "attack" ? "Time attack" : "Races: " + esc((H.LEVELS[p[0]] || {}).name || p[0])) + ", " + p[1] + " lap" + (p[1] === "1" ? "" : "s") + "</h3>" + table(r.races[k3], true) + "</div>"; });
		if (!keys2.length) html += '<div><h3>Races</h3><p class="hr-empty">Finish a race to see your times here.</p></div>';
		var g = loadGhost(S.rtab);
		html += "<div><h3>Ghost</h3><p class=\"hr-empty\">" + (g ? "Saved: your " + H.fmt(g.t) + " lap. Race it in Time trial." : "Not yet: finish a full lap.") + "</p></div>";
		$("hr-rgrid").innerHTML = html;
	}


	/* ---------- Hive: save a Time attack run, leaderboard ---------- */
	var HV = window.MESHive || null;
	function meAcct() { var u = HV && HV.user && HV.user(); return u ? u.name : (MOCK ? (sessionStorage.getItem("mes-hover:mockacct") || "") : ""); }
	function avatar(n) { return HV && HV.avatar ? HV.avatar(n, "small") : "https://images.hive.blog/u/" + encodeURIComponent(n) + "/avatar/small"; }
	function loginHtml() {
		var u = meAcct();
		if (u) return '<p class="hr-who">Signed in as ' + (MOCK ? "" : '<img alt="" src="' + esc(avatar(u)) + '">') + "<b>@" + esc(u) + '</b><button type="button" class="tu-btn" data-h="out">Log out</button></p>';
		return '<div class="hr-hrow"><input class="tu-input" data-h="user" placeholder="Your Hive username" autocomplete="username" spellcheck="false" aria-label="Hive username"><button type="button" class="tu-btn tu-btn--primary" data-h="in">Log in with Hive</button></div>' +
			'<p class="tu-note">' + (MOCK ? "Test copy: any username works here and nothing is signed." : "Hive Keychain (the extension or the phone app) proves you own the account by signing with your posting key. Your keys never leave Keychain.") + "</p>";
	}
	function wireLogin(box, done) {
		box.innerHTML = loginHtml();
		var out = box.querySelector('[data-h="out"]'), inb = box.querySelector('[data-h="in"]'), user = box.querySelector('[data-h="user"]');
		if (out) out.addEventListener("click", function () { if (MOCK && !(HV && HV.user && HV.user())) sessionStorage.removeItem("mes-hover:mockacct"); else if (HV) HV.logout(); refreshLogins(); });
		if (inb) {
			var go = function () {
				var nm = (user.value || "").trim().replace(/^@/, "").toLowerCase();
				if (MOCK) { if (!/^[a-z][a-z0-9.-]{2,15}$/.test(nm)) return toast("That is not a Hive username."); sessionStorage.setItem("mes-hover:mockacct", nm); refreshLogins(); if (done) done(); return; }
				if (!HV) return toast("The Hive helpers did not load: reload the page.");
				inb.disabled = true; inb.textContent = "Check Keychain…";
				HV.login(nm).then(function () { toast("Logged in."); refreshLogins(); if (done) done(); }, function (e) {
					inb.disabled = false; inb.textContent = "Log in with Hive";
					if (e && /keychain|signer/i.test((e.message || "") + (e.code || ""))) { var d = document.createElement("div"); d.innerHTML = HV.helpHtml ? HV.helpHtml() : ""; box.appendChild(d); }
					else toast((e && e.message) || "Could not log in.");
				});
			};
			inb.addEventListener("click", go);
			user.addEventListener("keydown", function (e) { if (e.key === "Enter") go(); });
		}
	}
	function refreshLogins() { wireLogin($("hr-hlogin")); if (!$("hr-after").hidden && run.rec) afterHive(); if ($("hr-ovhive")) ovHive(); loadLb(); }
	// what this browser saved last, per account + track (so the card can say "last saved ...")
	function savedAll() { try { return JSON.parse(localStorage.getItem("mes-hover-racer:saved") || "{}") || {}; } catch (e) { return {}; } }
	function savedPut(u, rec, trx, r) { var a = savedAll(); a[u + "|" + rec.tr] = { t: rec.t, bl: rec.bl, trx: trx || "", d: Date.now(), rank: r.rank, count: r.count, lapRank: r.lapRank, lapCount: r.lapCount, best: r.best !== false }; try { localStorage.setItem("mes-hover-racer:saved", JSON.stringify(a)); } catch (e) {} }
	function trxLink(trx, label) { return trx && !/^mock/.test(trx) ? '<a href="https://hivehub.dev/tx/' + esc(trx) + '" target="_blank" rel="noopener">' + (label || "transaction") + "</a>" : ""; }
	function histLink(u) { return '<a href="https://hiveblocks.com/@' + esc(u) + '" target="_blank" rel="noopener">your Hive history</a>'; }
	function ago(d) { var s = (Date.now() - d) / 1000; return s < 90 ? "just now" : s < 5400 ? Math.round(s / 60) + " min ago" : s < 129600 ? Math.round(s / 3600) + " h ago" : new Date(d).toLocaleDateString(); }
	var STEPS = '<ol class="hr-steps"><li>Pick <b>Time attack (Hive)</b> as the mode above the race.</li><li>Finish the 3 laps.</li><li>Press the big <b>⬢ Save to Hive</b> button on the results screen and approve it in Keychain.</li></ol>';
	// "Your saved runs" under the login line
	function loadMine() {
		var box = $("hr-hmine"), u = meAcct(), tr = S.hlb, nm = H.track(tr).name;
		if (!u) { box.innerHTML = '<p class="hr-mine hr-mine--off"><b>Not signed in: your runs are not being saved to Hive.</b> A Time attack run only goes on this leaderboard when you log in with Hive (just above) and press <b>⬢ Save to Hive</b> after the race. Your times are still kept in this browser under "Best times".</p>'; return; }
		var last = savedAll()[u + "|" + tr];
		box.innerHTML = '<div class="hr-mine"><b>Your saved runs on ' + esc(nm) + ':</b> <span class="hr-sub">checking…</span></div>';
		api("GET", null, { mine: u, track: tr }).then(function (r) {
			if (meAcct() !== u || S.hlb !== tr) return;
			var m = (r && r.mine) || {}, line = function (lab, x, key) {
				if (!x) return "<li>" + lab + ': <span class="hr-none">None saved yet</span></li>';
				return "<li>" + lab + ': <span class="hr-ok">Saved on Hive ✓</span> <b>' + H.fmt(x[key] / 1000) + "</b> · <b>#" + x.rank + "</b> of " + x.count + " · " + (trxLink(x.trx) || histLink(u)) + "</li>";
			};
			var html = '<div class="hr-mine"><b>Your saved runs on ' + esc(nm) + " (@" + esc(u) + "):</b>";
			if (!r.ok) html += '<p class="hr-sub">Could not check right now (' + esc(r.error || "error") + ").</p>";
			else html += "<ul>" + line("3 laps", m.t, "t") + line("Best lap", m.lap, "bl") + "</ul>";
			if (last) html += '<p class="hr-sub">Last saved from this browser: ' + H.fmt(last.t / 1000) + " (best lap " + H.fmt(last.bl / 1000) + "), " + ago(last.d) + (trxLink(last.trx) ? " · " + trxLink(last.trx) : "") + ".</p>";
			if (r.ok && !m.t) html += '<p class="hr-sub">How to get on the board:</p>' + STEPS;
			box.innerHTML = html + "</div>";
		});
	}
	// the save box on the results screen (works in Fill window too)
	function ovHive() {
		var box = $("hr-ovhive"); if (!box) return;
		var rec = run.rec, u = meAcct();
		if (!rec) { box.innerHTML = '<p class="hr-ovsave">' + (run.recTooLong ? "This run changed inputs too often to fit in one Hive message, so it can not be saved. A smoother run (fewer quick taps) fits." : "This run can not be saved to Hive.") + "</p>"; return; }
		if (run.savedTrx) { box.innerHTML = '<p class="hr-hmsg ok">' + (run.savedHtml || "Saved on Hive ✓") + "</p>"; return; }
		if (!u) { box.innerHTML = '<p class="hr-ovsave"><b>Not saved yet.</b> Log in with Hive to put this run on the leaderboard:</p><div data-h="login"></div>'; wireLogin(box.querySelector('[data-h="login"]'), ovHive); return; }
		box.innerHTML = '<button type="button" class="hr-ovbtn hr-savebig" data-h="send">⬢ Save to Hive</button><p class="hr-ovsub">as <b>@' + esc(u) + '</b>, puts ' + H.fmt(rec.t / 1000) + ' on the leaderboard (one Keychain approval, free)</p><p class="hr-hmsg" role="status"></p>';
		box.querySelector('[data-h="send"]').addEventListener("click", function () { sendHive(rec, u); });
	}
	// write the save status to the results screen and the box under the race
	function hmsg(html, cls) { [].forEach.call(document.querySelectorAll("#hr .hr-hmsg"), function (el) { el.innerHTML = html; el.className = "hr-hmsg" + (cls ? " " + cls : ""); }); }
	function hbtns(dis, txt) { [].forEach.call(document.querySelectorAll('#hr [data-h="send"]'), function (b) { b.disabled = dis; if (txt) b.textContent = txt; }); }
	if (HV && HV.onChange) HV.onChange(function () { refreshLogins(); });
	function afterHive() {
		var box = $("hr-after"), rec = run.rec;
		box.hidden = false;
		if (!rec) { box.innerHTML = "<h3>Save to Hive</h3><p class=\"hr-sub\">" + (run.recTooLong ? "This run changed inputs too often to fit in one Hive message, so it can not be checked. A smoother run (fewer quick taps) fits." : "Only Time attack runs can be saved.") + "</p>"; return; }
		var u = meAcct();
		box.innerHTML = "<h3>Save to Hive: " + esc(H.track(rec.tr).name) + ", " + H.fmt(rec.t / 1000) + " (best lap " + H.fmt(rec.bl / 1000) + ")</h3>" +
			'<p class="hr-sub">Sends one public, permanent message (custom_json id <code>mes_hover</code>) from your Hive account with your track, ship, time and every input change. It uses only your posting key, through Keychain, and costs no HIVE.</p><div data-h="box"></div>';
		var hb = box.querySelector('[data-h="box"]');
		if (!u) { wireLogin(hb, afterHive); return; }
		if (run.savedTrx) { hb.innerHTML = '<p class="hr-hmsg ok">' + (run.savedHtml || "Saved on Hive ✓") + "</p>"; return; }
		hb.innerHTML = '<p class="hr-who">' + (MOCK ? "" : '<img alt="" src="' + esc(avatar(u)) + '">') + "<b>@" + esc(u) + '</b><button type="button" class="tu-btn tu-btn--primary hr-savebtn" data-h="send">⬢ Save to Hive</button></p><p class="hr-hmsg" role="status"></p>';
		hb.querySelector('[data-h="send"]').addEventListener("click", function () { sendHive(rec, u); });
	}
	function sendHive(rec, u) {
		var v = H.verify(rec);
		if (!v.ok) { hmsg("✗ Not saved: this run did not replay exactly on this browser (" + esc(v.why) + ").", "bad"); return; }
		hbtns(true, "Waiting for Keychain…"); hmsg("Approve the message in Keychain…");
		var json = H.json(rec);
		var p = MOCK && !(HV && HV.user && HV.user()) ? Promise.resolve({ trx: "mock" + Date.now().toString(16) }) : (HV ? HV.keychain() : Promise.resolve(null)).then(function (kc) {
			if (!kc) { var e = new Error("Hive Keychain is not installed in this browser."); e.code = "nokeychain"; throw e; }
			return new Promise(function (okf, no) {
				kc.requestCustomJson(u, H.ID, "Posting", json, "Save a Hover Racer run (" + H.track(rec.tr).name + ", " + H.fmt(rec.t / 1000) + ")", function (r) {
					if (r && r.success) { var x = r.result || {}; okf({ trx: x.id || x.tx_id || x.trx_id || "" }); }
					else no(new Error((r && (r.message || (r.error && (r.error.message || r.error)))) || "Cancelled in Keychain"));
				});
			});
		});
		p.then(function (res) {
			hbtns(true, "Checking…");
			hmsg("Sent to Hive" + (trxLink(res.trx) ? " (" + trxLink(res.trx) + ")" : "") + ". Checking it for the leaderboard…");
			submit(u, res.trx, rec, 0);
		}, function (e) {
			hbtns(false, "⬢ Save to Hive"); hmsg("✗ Not saved: " + esc((e && e.message) || "cancelled") + ". Press Save to try again.", "bad");
			if (e && e.code === "nokeychain" && HV && HV.helpHtml) { var d = document.createElement("div"); d.innerHTML = HV.helpHtml(); var m = document.querySelector("#hr-after .hr-hmsg"); if (m) m.appendChild(d); }
		});
	}
	function submit(u, trx, rec, tries) {
		api("POST", { act: "submit", acct: u, trx: trx }, null, rec).then(function (r) {
			if (r.ok) {
				run.savedTrx = trx || "saved";
				run.savedHtml = "<b>✓ Saved on Hive and on the leaderboard:</b> #" + r.rank + " of " + r.count + " for 3 laps, #" + r.lapRank + " of " + r.lapCount + " for the best lap." + (r.best === false ? " Your earlier 3-lap time was better, so that one stays on the board." : "") + (trxLink(trx) ? " " + trxLink(trx, "Proof on Hive") : "");
				savedPut(u, rec, trx, r);
				hbtns(true, "✓ Saved"); hmsg(run.savedHtml, "ok"); [].forEach.call(document.querySelectorAll("#hr .hr-ovsub"), function (el) { el.hidden = true; });
				S.hlb = rec.tr; save(); loadLb();
			} else if (r.code === 404 && tries < 8) { hmsg("Sent. Waiting for the next Hive block… (" + (tries + 1) + ")"); setTimeout(function () { submit(u, trx, rec, tries + 1); }, 3500); }
			else { hbtns(true, "Sent"); hmsg("✗ Sent to Hive, but not added to the leaderboard: " + esc(String(r.error || "unknown problem").replace(/\.$/, "")) + ".", "bad"); }
		});
	}
	function loadLb() {
		$("hr-htabs").innerHTML = H.TRACKS.map(function (d) { return '<button type="button" class="hr-rtab" role="tab" data-t="' + d.id + '" aria-selected="' + (d.id === S.hlb) + '">' + esc(d.name) + "</button>"; }).join("");
		[].forEach.call($("hr-hkind").querySelectorAll("button"), function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-v") === S.hkind ? "true" : "false"); });
		var key = S.hlb + S.hkind, lap = !!S.hkind;
		$("hr-hlist").innerHTML = '<p class="hr-sub">Loading…</p>';
		loadMine();
		api("GET", null, { board: key, n: 50 }).then(function (r) {
			if (!r.ok) { $("hr-hlist").innerHTML = '<p class="hr-sub">' + esc(r.error || "Could not load the leaderboard.") + "</p>"; return; }
			var top = r.top || [];
			if (!top.length) { $("hr-hlist").innerHTML = '<p class="hr-sub">No runs yet on ' + esc(H.track(S.hlb).name) + '. Choose Time attack, finish three laps, press "Save to Hive", and yours can be the first.</p>'; return; }
			var u = meAcct();
			$("hr-hlist").innerHTML = '<table class="hr-tbl"><thead><tr><th>#</th><th>Pilot</th><th>' + (lap ? "Best lap" : "3 laps") + "</th><th>" + (lap ? "3 laps" : "Best lap") + "</th><th>Ship</th><th>Proof</th></tr></thead><tbody>" +
				top.map(function (x, i) {
					var sp = H.SHIPS.filter(function (s2) { return s2.id === x.sh; })[0];
					return '<tr class="' + (x.acct === u ? "me" : "") + '"><td>' + (i + 1) + "</td><td>" + (MOCK ? "" : '<img alt="" loading="lazy" src="' + esc(avatar(x.acct)) + '">') + '<a href="https://peakd.com/@' + esc(x.acct) + '" target="_blank" rel="noopener">@' + esc(x.acct) + "</a>" + (x.acct === u ? ' <span class="hr-you">you</span>' : "") + "</td><td><b>" + H.fmt((lap ? x.bl : x.t) / 1000) + "</b></td><td>" + H.fmt((lap ? x.t : x.bl) / 1000) + "</td><td>" + esc(sp ? sp.name : x.sh) + "</td><td>" +
						(x.trx && !/^mock/.test(x.trx) ? '<a href="https://hivehub.dev/tx/' + esc(x.trx) + '" target="_blank" rel="noopener">on Hive</a>' : "—") + "</td></tr>";
				}).join("") + "</tbody></table>" + (r.count > top.length ? '<p class="hr-sub">' + r.count + " pilots in all.</p>" : "");
		});
	}
	$("hr-htabs").addEventListener("click", function (e) { var b = e.target.closest("[data-t]"); if (!b) return; S.hlb = b.getAttribute("data-t"); save(); loadLb(); });
	$("hr-hkind").addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; S.hkind = b.getAttribute("data-v"); save(); loadLb(); });
	$("hr-href").addEventListener("click", loadLb);
	function api(method, body, query, rec) {
		if (MOCK) return Promise.resolve(mockApi(method, body || {}, query || {}, rec));
		var url = "/api/hover" + (query ? "?" + new URLSearchParams(query).toString() : "");
		var opt = method === "POST" ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {};
		return fetch(url, opt).then(function (r) {
			return r.json().catch(function () { return {}; }).then(function (j) { j.code = r.status; if (!r.ok && !j.error) j.error = "HTTP " + r.status; j.ok = r.ok && j.ok !== false; return j; });
		}, function () { return { ok: false, code: 0, error: "Could not reach mes.fm" }; });
	}
	// local stand-in for /api/hover (localhost or ?mock=1): same checks, kept in this browser
	function mockApi(method, b, q, rec) {
		var db; try { db = JSON.parse(localStorage.getItem("mes-hover:mock") || "{}"); } catch (e) { db = {}; }
		db.lb = db.lb || {};
		if (method === "GET" && q.mine) { var mine = {}; [["t", q.track], ["lap", q.track + ":lap"]].forEach(function (k) { var L1 = db.lb[k[1]] || [], i = L1.findIndex(function (x) { return x.acct === q.mine; }); mine[k[0]] = i < 0 ? null : Object.assign({ rank: i + 1, count: L1.length }, L1[i]); }); return { ok: true, mine: mine }; }
		if (method === "GET") { var l = db.lb[q.board] || []; return { ok: true, top: l.slice(0, +q.n || 25), count: l.length }; }
		var v = H.verify(rec); if (!v.ok) return { ok: false, code: 422, error: v.why };
		var out = { ok: true, board: v.board };
		[[v.board, "t", ""], [v.board + ":lap", "bl", "lap"]].forEach(function (k) {
			var L2 = db.lb[k[0]] || [], old = L2.filter(function (x) { return x.acct === b.acct; })[0], best = !old || rec[k[1]] < old[k[1]];
			if (best) { L2 = L2.filter(function (x) { return x.acct !== b.acct; }); L2.push({ acct: b.acct, t: rec.t, bl: rec.bl, sh: rec.sh, trx: b.trx, ts: Date.now() }); L2.sort(function (x, y) { return x[k[1]] - y[k[1]]; }); db.lb[k[0]] = L2; }
			var rk = 1 + L2.findIndex(function (x) { return x.acct === b.acct; });
			if (k[2]) { out.lapRank = rk; out.lapCount = L2.length; } else { out.rank = rk; out.count = L2.length; out.best = best; }
		});
		try { localStorage.setItem("mes-hover:mock", JSON.stringify(db)); } catch (e) {}
		return out;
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
		if (run.autoPilot && race.phase === "go") H.aiDrive(race, me, DT);   // debug: the computer flies you (its inputs are recorded like yours)
		var code = H.inpCode(me.inp); H.inpOf(code, me.inp);
		if (code !== run.lastCode) { run.changes.push([run.stepN, code]); run.lastCode = code; }
		var wasCount = race.phase === "count", v0 = me.v;
		H.step(race, DT);
		run.stepN++;
		if (wasCount) {
			var c = Math.ceil(race.count);
			if (c < run.lastBeep && c > 0) { run.lastBeep = c; msg(String(c), 700); tone(440, 0.16, "square", 0.12); }
		}
		race.events.forEach(function (e) {
			if (e.e === "go") { msg("GO!", 800); tone(880, 0.35, "square", 0.14); }
			else if (e.e === "boost") { burst(0.6, 1600, 0.25, 0.5); tone(320, 0.5, "sawtooth", 0.06, 900); run.shake = Math.max(run.shake, 0.12); }
			else if (e.e === "wall" || e.e === "bump") onHit(e, v0 - me.v);
			else if (e.e === "lap") onLap(e.t);
			else if (e.e === "finish") {
				run.state = "done";
				if (S.mode === "attack") {
					var res = { done: true, n: run.stepN, t: me.finishT, bl: me.best };
					run.rec = H.record(S.track, me.spec.id, run.changes, res);
					run.recTooLong = !run.rec;
				}
				setTimeout(function () { finishRace(e.place); }, 900);
			}
		});
		// ghost recording: one sample every GHOST_DT from the start of the lap
		if (race.phase !== "count" && me.lap > 0) {
			if (!run.grec) run.grec = { s: [], x: [], t: 0, start: me.lapStart };
			var g = run.grec;
			while (race.t - g.start >= g.s.length * H.GHOST_DT) { g.s.push(me.s); g.x.push(me.x); if (g.s.length > 40000) break; }
		}
	}
	// hitting the side rail or another ship: a scrape and a thud, sparks + a red flash on the ship and the rail (view.hit),
	// a red edge round the picture and how much speed it cost, so it is obvious why you slowed down
	var hitAcc = { dv: 0, t: 0 }, hitTimer = 0;
	function onHit(e, dv) {
		var wall = e.e === "wall", k = e.k || 0.5, me = run.race.me;
		var tNow = now(), loud = tNow - hitAcc.t > 160;      // walls send an event every step while you scrape: keep the sound / flash from stacking
		if (loud) {
			burst(wall ? 0.32 : 0.2, wall ? 2400 + Math.random() * 900 : 380, (wall ? 0.16 : 0.2) + k * 0.32, wall ? 3 : 1.2);
			tone(wall ? 120 : 90, 0.22, "sawtooth", 0.07 + k * 0.08, 45);
			if (wall) tone(1800 + Math.random() * 600, 0.12, "square", 0.025 + k * 0.03, 900);
		}
		run.shake = Math.max(run.shake, (wall ? 0.18 : 0.22) + k * 0.5);
		if (view && view.hit) view.hit(e.e, me, k);
		if (tNow - hitAcc.t > 900) hitAcc.dv = 0;
		hitAcc.dv += Math.max(0, dv); hitAcc.t = tNow;
		var st = $("hr-stage"); st.classList.remove("hr-hit"); void st.offsetWidth; st.classList.add("hr-hit");
		var lost = Math.round(hitAcc.dv * 3.6), chip = $("hr-loss");
		if (lost >= 1) { chip.textContent = "−" + lost + " km/h"; chip.classList.add("on"); }
		clearTimeout(hitTimer); hitTimer = setTimeout(function () { chip.classList.remove("on"); st.classList.remove("hr-hit"); }, 1100);
	}
	function ghostNow() {
		var race = run.race, me = race.me;
		if (!run.ghost || S.ghost === "off" || (S.ghost === "trial" && race.mode !== "trial" && S.mode !== "attack") || me.lap < 1 || race.phase === "count") return null;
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
	function addPanel() { var v = $("hr-view"); if (window.MESPanel && !v.__mesPanel) window.MESPanel.add(v, { bar: $("hr-vbar"), stage: stage, onChange: function () { applyBar(); setTimeout(layout, 40); } }); }

	/* ---------- start ---------- */
	setupUi(); syncSetup(); wireTouch();
	newPreview(); renderRecs();
	wireLogin($("hr-hlogin")); loadLb();
	if (window.MESPanel) addPanel(); else window.addEventListener("load", addPanel);
	boot3d();
	requestAnimationFrame(loop);
	window.MESHoverDebug = {
		get race() { return run.race; }, get rec() { return run.rec; }, get view() { return view; }, run: run, S: S, start: start,
		step: function (sec) { if (run.state === "pause") { run.state = "play"; hideOv(); buttons(); } var n = Math.round((sec || 0.016) / DT); for (var i = 0; i < n; i++) { if (run.state === "play" || run.state === "done") stepOnce(); } snapNext = true; frame(0.016); return run.race; },
		key: function (name, down) { keys[name] = down !== false; },
		auto: function (on) { run.autoPilot = on !== false; if (run.race) { run.race.me.lvl = H.LEVELS.hard; run.race.me.skill = H.LEVELS.hard.skill; } }
	};
})();
