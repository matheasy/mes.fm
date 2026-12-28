/* MES Bike Ride, the page: riding (by itself or steered), options, sounds, breathing guide. lib.js = MESRide, view3d.js = BikeView, ../ride-kit/scene.js = MESRideKit. */
(function () {
	"use strict";
	var R = window.MESRide, calm = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
	var K = window.MESSport.kit("br", "mes-bike-ride:v1", { place: "ridge", hour: 18, flow: false, wx: "clear", pace: 6.6, km: 5, mode: "auto", bre: "off", vol: 0.8, mus: 0, on: true, comp: true, shud: false, mph: /^en-(US|GB)/.test(navigator.language || ""), hands: true, high: false, steady: calm, q: "auto", snd: true, seed: "", tilt: false, lv: -1 }); if (!K) return;
	var S = K.S, $ = K.$, stage = $("stage"), V = null, W = null, b = null, SND = new window.MESRideKit.Sound(), going = false, stopped = false, ended = 0, hour = S.hour, look = { y: 0, p: 0, t: 0, ty: 0, tp: 0 }, keys = {}, drag = null, steer = 0, tiltV = 0, pad = null, gov = null, bob = { y: 0, v: 0, last: 0 }, skyT = 9, press = 0;
	if (!R.PLACES[S.place]) S.place = "ridge"; S.tilt = false;

	/* a link brings its own ride */
	(function () { var q = new URLSearchParams(location.search), c = R.parse(q.get("r")), h = parseFloat(q.get("t")), w = q.get("w"); if (c) { S.place = c.place; S.km = c.km; S.seed = c.seed; } if (h >= 0 && h < 24) hour = S.hour = h; if (["clear", "clouds", "mist", "rain"].indexOf(w) >= 0) S.wx = w; if (q.get("mode") === "auto" || q.get("mode") === "me") S.mode = q.get("mode"); })();
	function newSeed() { return Math.random().toString(36).slice(2, 7); }
	if (!S.seed) S.seed = newSeed();

	function clock(h) { var m = Math.round(h * 60) % 1440, H = Math.floor(m / 60), M = m % 60; return ((H + 11) % 12 + 1) + ":" + (M < 10 ? "0" : "") + M + (H < 12 ? " am" : " pm"); }
	function part(h) { return h < 5.6 || h >= 20.6 ? "night" : h < 7.5 ? "sunrise" : h < 11.5 ? "morning" : h < 14 ? "midday" : h < 17 ? "afternoon" : h < 18.7 ? "evening sun" : h < 19.7 ? "sunset" : "dusk"; }
	function dist(m) { return S.mph ? (m / 1609.34).toFixed(1) + " mi" : (m / 1000).toFixed(1) + " km"; }
	function status() { if (!b) return; var left = Math.max(0, W.len - b.s), nm = W.place.name + ", " + part(hour); $("status").textContent = left < 25 ? nm + ". You are at the water." : nm + ". " + dist(left) + " to the sea."; }
	var hintT = 0; function hint(t, sec) { $("hint").textContent = t || ""; clearTimeout(hintT); if (t) hintT = setTimeout(function () { $("hint").textContent = ""; }, (sec || 5) * 1000); }

	function setSky() { var w = S.wx; V.setSky({ hour: hour, cover: w === "clear" ? 0.18 : w === "clouds" ? 0.5 : w === "mist" ? 0.4 : 0.95, mist: w === "mist" ? 0.75 : w === "rain" ? 0.28 : 0, rain: w === "rain", far: W.id === "mesa" ? 11000 : W.id === "alpine" ? 11000 : W.id === "ridge" ? 10000 : 8000 }); $("hourv").textContent = clock(hour); }
	function load(keepHour) { W = R.world({ place: S.place, seed: S.seed, km: S.km }); b = R.bikeAt(W, 0); ended = 0; stopped = false; look.y = look.p = look.ty = look.tp = 0; if (!keepHour) hour = S.hour; V.load(W); setSky(); K.save(); sync(); status(); }
	function fadeTo(fn) { $("fade").classList.add("is-on"); setTimeout(function () { fn(); setTimeout(function () { $("fade").classList.remove("is-on"); }, 350); }, 1650); }
	function nextRide(place) { fadeTo(function () { S.place = place || R.ORDER[(R.ORDER.indexOf(S.place) + 1) % R.ORDER.length]; S.seed = newSeed(); load(true); K.hideBanner(); }); }

	/* ---- options ---- */
	var ART = { ridge: "linear-gradient(170deg,#7db4dd 0 38%,#2c7fa0 38% 52%,#6b9a35 52%)", autumn: "linear-gradient(170deg,#c9d6dd 0 35%,#d28a24 35% 70%,#a8462a 70%)", alpine: "linear-gradient(170deg,#6fa3da 0 28%,#e8eef5 28% 48%,#3d6b3a 48%)", lavender: "linear-gradient(170deg,#e9c98f 0 38%,#7a52b8 38% 74%,#a08a45 74%)", mesa: "linear-gradient(170deg,#8fc4e0 0 34%,#c2603a 34% 70%,#d29a5c 70%)" };
	$("place").innerHTML = R.ORDER.map(function (id) { return '<button type="button" data-v="' + id + '" title="' + K.esc(R.PLACES[id].note) + '" style="background:' + ART[id] + '">' + K.esc(R.PLACES[id].name) + "</button>"; }).join("");
	$("km").innerHTML = Object.keys(R.LENGTHS).map(function (k) { return '<option value="' + k + '">' + R.LENGTHS[k] + "</option>"; }).join("");
	$("bre").insertAdjacentHTML("beforeend", Object.keys(R.BREATH).map(function (k) { return '<option value="' + k + '">' + R.BREATH[k].name + "</option>"; }).join(""));
	function pressed(id, v) { [].forEach.call($(id).querySelectorAll("[data-v]"), function (x) { x.setAttribute("aria-pressed", String(x.getAttribute("data-v") === String(v))); }); }
	function sync() {
		pressed("place", S.place); pressed("wx", S.wx); pressed("pace", S.pace); $("hour").value = hour; $("hourv").textContent = clock(hour);
		$("modeb").textContent = S.mode === "auto" ? "🚲 Just ride" : "🙌 I steer"; $("modeb").setAttribute("aria-label", S.mode === "auto" ? "The bike steers itself. Press to steer yourself." : "You steer. Press to let the bike steer itself.");
		$("stop").textContent = stopped ? "▶ Ride on" : "⏸ Stop and look"; var me = S.mode !== "auto" && going; $("brake").hidden = $("pedal").hidden = !(me && K.TOUCH); $("hud").hidden = !S.shud; $("breath").hidden = S.bre === "off" || !going; $("un").textContent = S.mph ? "mph" : "km/h";
	}
	$("place").addEventListener("click", function (e) { var x = e.target.closest("[data-v]"); if (x) nextRide(x.getAttribute("data-v")); });
	$("wx").addEventListener("click", function (e) { var x = e.target.closest("[data-v]"); if (!x) return; S.wx = x.getAttribute("data-v"); K.save(); sync(); setSky(); });
	$("pace").addEventListener("click", function (e) { var x = e.target.closest("[data-v]"); if (!x) return; S.pace = +x.getAttribute("data-v"); K.save(); sync(); });
	$("hour").addEventListener("input", function () { hour = S.hour = +this.value; K.save(); setSky(); status(); });
	$("hq").addEventListener("click", function (e) { var x = e.target.closest("[data-h]"); if (!x) return; hour = S.hour = +x.getAttribute("data-h"); K.save(); setSky(); sync(); status(); });
	K.sel("km", "km", function () { nextRide(S.place); }); K.sel("bre", "bre", function () { br0 = ride; sync(); });
	["flow", "on", "comp", "shud", "mph", "hands", "high", "steady"].forEach(function (k) { K.chk(k, k, function () { sync(); status(); }); });
	$("vol").value = S.vol; $("mus").value = S.mus; $("vol").addEventListener("input", function () { S.vol = +this.value; K.save(); }); $("mus").addEventListener("input", function () { S.mus = +this.value; K.save(); });
	K.sel("q", "q", function () { gov = null; quality(); });
	function options(on) { var o = $("opt"); o.hidden = !on; $("gear").setAttribute("aria-expanded", String(on)); if (on) $("optx").focus({ preventScroll: true }); else if (o.contains(document.activeElement)) $("gear").focus({ preventScroll: true }); wake(); }
	$("gear").addEventListener("click", function () { options($("opt").hidden); }); $("optx").addEventListener("click", function () { options(false); });
	$("modeb").addEventListener("click", function () { mode(S.mode === "auto" ? "me" : "auto"); }); $("stop").addEventListener("click", function () { halt(); });
	$("new").addEventListener("click", function () { nextRide(); }); $("photo").addEventListener("click", photo); $("link").addEventListener("click", function () { K.copy(location.origin + location.pathname + "?r=" + R.code({ place: S.place, km: S.km, seed: S.seed }) + "&t=" + (Math.round(hour * 10) / 10) + "&w=" + S.wx, "Link copied. It opens exactly this ride."); });
	function mode(m) { S.mode = m; K.save(); sync(); hint(m === "auto" ? "The bike steers itself. Drag to look around." : K.TOUCH ? "Slide a finger left or right to lean." : "← → lean, ↑ pedal, ↓ brake. Press R to let the bike steer again.", 6); }
	function halt() { if (!going) return; stopped = !stopped; sync(); if (stopped) hint("Take your time. Drag to look around.", 5); }
	function photo() { if (!V || !b) return; var a = document.createElement("a"); a.href = V.photo(b, viewOpts(0)); a.download = "mes-bike-ride-" + S.place + ".jpg"; document.body.appendChild(a); a.click(); a.remove(); SND.puff(2600, 0.8, 0.05, 0.2); K.toast("Picture saved."); }

	/* ---- sound ---- */
	var hub = null, nextBird = 2, nextPeb = 0, nextNote = 1, chord = 0;
	function soundOn() { if (S.snd !== false && SND.start()) SND.volume(0.9); }
	$("snd").textContent = S.snd !== false ? "🔊" : "🔇"; $("snd").addEventListener("click", function () { S.snd = S.snd === false; K.save(); $("snd").textContent = S.snd ? "🔊" : "🔇"; if (S.snd) soundOn(); else SND.stop(); });
	function freehub(rate, vol) {
		var A = SND.ac; if (!A || !SND.on) return; if (!hub) { var n = A.sampleRate, bf = A.createBuffer(1, n, n), d = bf.getChannelData(0); for (var i = 0; i < 22; i++) { var at = Math.floor(i / 22 * n), am = 0.7 + 0.3 * Math.sin(i * 2.4); for (var j = 0; j < 420; j++) d[at + j] += Math.sin(j * 0.52) * Math.exp(-j / 38) * am; } hub = { s: A.createBufferSource(), g: A.createGain() }; hub.s.buffer = bf; hub.s.loop = true; hub.g.gain.value = 0; hub.s.connect(hub.g); hub.g.connect(SND.master); hub.s.start(); }
		hub.s.playbackRate.setTargetAtTime(Math.max(0.05, rate), A.currentTime, 0.05); hub.g.gain.setTargetAtTime(vol, A.currentTime, 0.05);
	}
	function sounds(dt) {
		if (!SND.on) return; var v = b.v, k = S.vol, on = b.on, h = Math.max(0, W.H(b.x, b.z)), gust = 0.75 + 0.25 * Math.sin(ride * 0.37) * Math.sin(ride * 0.13 + 1), n = window.MESRideKit.sky.night, wet = S.wx === "rain";
		SND.loop("wind", k * (0.018 + 0.0016 * v * v) * gust, 260 + v * 48, "bandpass", 0.55); SND.loop("low", k * (0.10 + 0.012 * v) * gust, 170 + v * 14, "lowpass", 0.4, "brown", 0.4);
		SND.loop("tyre", k * Math.min(0.11, v * 0.0105) * (on ? 1 : 0.55), on ? 620 + v * 62 : 1900, "bandpass", 0.8); SND.loop("leaf", on ? 0 : k * Math.min(0.06, v * 0.007), 3600, "bandpass", 0.5); SND.loop("brk", k * b.brk * Math.min(1, v / 4) * 0.035, 2300, "bandpass", 2.5);
		var sea = Math.exp(-h / 55) * 0.55 + 0.03, wv = 0.62 + 0.38 * Math.sin(ride * 0.62) * Math.sin(ride * 0.21 + 2); SND.loop("sea", k * sea * wv * 0.42, 380 + 260 * wv, "lowpass", 0.3, "brown", 0.7); SND.loop("surf", k * Math.exp(-h / 24) * Math.pow(wv, 3) * 0.09, 2400, "bandpass", 0.4, "", 0.5);
		SND.loop("rain", wet ? k * 0.085 : 0, 5200, "highpass", 0.4, "", 0.8); SND.loop("crick", n > 0.5 && !wet && W.id !== "alpine" ? k * 0.010 * (0.6 + 0.4 * Math.sin(ride * 21)) : 0, 4300, "bandpass", 26, "", 0.02);
		freehub(v / 2.23, b.ped < 0.05 && v > 0.4 ? k * 0.028 * Math.min(1, v / 3) : 0);
		nextPeb -= dt * v; if (nextPeb < 0 && on && v > 0.5) { nextPeb = 0.5 + Math.random() * 2.6; SND.puff(1100 + Math.random() * 2300, 3, 0.02 + Math.random() * 0.03, k * 0.09 * Math.random()); }
		nextBird -= dt; if (nextBird < 0) { nextBird = 2.5 + Math.random() * 8; if (n < 0.4 && !wet) { if ((W.id === "ridge" || h < 40) && Math.random() < 0.45) { for (var g = 0; g < 3; g++) SND.tone(1250 - g * 60, 820, 0.32, k * 0.012, "sawtooth", g * 0.38, 0.06); } else { var f = 2300 + Math.random() * 2200, c = 2 + Math.floor(Math.random() * 5), up = Math.random() < 0.5 ? 1.25 : 0.8; for (var i = 0; i < c; i++) SND.tone(f * (1 + 0.06 * (i % 2)), f * up, 0.07 + 0.05 * Math.random(), k * 0.014, "sine", i * 0.13, 0.015); } } else if (n >= 0.4 && Math.random() < 0.25 && !wet) { SND.tone(410, 392, 0.5, k * 0.03, "sine", 0, 0.1); SND.tone(410, 380, 0.9, k * 0.03, "sine", 0.75, 0.12); } }
		if (S.mus > 0) { nextNote -= dt; if (nextNote < 0) { nextNote = 1.6 + Math.random() * 2.6; var root = [146.83, 123.47, 98, 110][Math.floor(chord++ / 6) % 4], sc = [1, 1.125, 1.25, 1.5, 1.6667, 2, 2.25, 2.5], q = root * sc[Math.floor(Math.random() * 8)], m = S.mus * 0.05; if (chord % 6 === 1) { SND.tone(root / 2, root / 2, 11, m * 1.5, "sine", 0, 3); SND.tone(root * 0.75, root * 0.75, 10, m * 0.9, "triangle", 0.2, 3.5); } SND.tone(q, q, 6.5, m, "sine", 0, 1.4); SND.tone(q * 2, q * 2, 4.5, m * 0.35, "triangle", 0.05, 1.1); SND.tone(q, q, 5, m * 0.35, "sine", 0.55, 1.6); } }
	}
	function bell() { SND.tone(2450, 2440, 1.3, 0.09, "sine"); SND.tone(4130, 4120, 0.8, 0.045, "sine"); SND.tone(2450, 2440, 1.5, 0.07, "sine", 0.16); }

	/* ---- hands on the bars: keys, finger, tilt, controller ---- */
	K.keys(function (e, k) {
		if (e.target.closest && e.target.closest("button") && (k === " " || k === "Enter")) return; if (e.target.type === "range" && /^Arrow/.test(k)) return;
		if (k === "Escape" && !$("opt").hidden) { options(false); e.preventDefault(); e.stopImmediatePropagation(); return; }
		var nm = { ArrowLeft: "l", a: "l", ArrowRight: "r", d: "r", ArrowUp: "u", w: "u", ArrowDown: "x", s: "x" }[k]; wake();
		if (nm) { if (!going) return; e.preventDefault(); keys[nm] = true; if (S.mode === "auto" && (nm === "l" || nm === "r")) mode("me"); if (stopped && nm === "u") { stopped = false; sync(); } return; }
		if (e.repeat) return; if (k === " ") { e.preventDefault(); halt(); } else if (k === "r") mode(S.mode === "auto" ? "me" : "auto"); else if (k === "o") options($("opt").hidden); else if (k === "c") { S.high = !S.high; $("high").checked = S.high; K.save(); } else if (k === "b") bell(); else if (k === "p") photo(); else if (k === "n") nextRide(); else if (k === "m") $("snd").click(); else return; e.stopPropagation();
	});
	document.addEventListener("keyup", function (e) { var k = e.key.length === 1 ? e.key.toLowerCase() : e.key, nm = { ArrowLeft: "l", a: "l", ArrowRight: "r", d: "r", ArrowUp: "u", w: "u", ArrowDown: "x", s: "x" }[k]; if (nm) keys[nm] = false; }); window.addEventListener("blur", function () { keys = {}; });
	var box = $("3d");
	box.addEventListener("pointerdown", function (e) { wake(); if (!$("opt").hidden) { options(false); return; } var st = S.mode !== "auto" && going && e.pointerType === "touch" && !drag; drag = drag && st === false ? drag : { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, steer: st }; try { box.setPointerCapture(e.pointerId); } catch (x) { /* gone */ } stage.classList.add("is-drag"); });
	box.addEventListener("pointermove", function (e) { wake(); if (!drag || drag.id !== e.pointerId) return; if (drag.steer) { drag.v = R.clamp((e.clientX - drag.sx) / 95, -1, 1); return; } look.ty = R.clamp(look.ty + (e.clientX - drag.x) * 0.0042, -2.6, 2.6); look.tp = R.clamp(look.tp + (e.clientY - drag.y) * 0.0032, -0.75, 0.75); look.t = ride; drag.x = e.clientX; drag.y = e.clientY; });
	["pointerup", "pointercancel"].forEach(function (n) { box.addEventListener(n, function (e) { if (drag && drag.id === e.pointerId) { drag = null; stage.classList.remove("is-drag"); look.t = ride; } }); });
	function hold(id, k) { var x = $(id); x.addEventListener("pointerdown", function (e) { e.preventDefault(); keys[k] = true; x.classList.add("is-on"); if (k === "u" && stopped) { stopped = false; sync(); } try { x.setPointerCapture(e.pointerId); } catch (z) { /* gone */ } }); ["pointerup", "pointercancel", "lostpointercapture"].forEach(function (n) { x.addEventListener(n, function () { keys[k] = false; x.classList.remove("is-on"); }); }); x.addEventListener("contextmenu", function (e) { e.preventDefault(); }); } hold("brake", "x"); hold("pedal", "u");
	if (!K.TOUCH || !window.DeviceOrientationEvent) $("tiltl").hidden = true;
	function onTilt(e) { var a = (screen.orientation && screen.orientation.angle) || window.orientation || 0, g = a === 90 ? e.beta : a === 270 || a === -90 ? -e.beta : e.gamma; tiltV = Math.abs(g) < 2.5 ? 0 : R.clamp(g / 26, -1, 1); }
	$("tilt").addEventListener("change", function () { var on = this.checked, c = this, D = window.DeviceOrientationEvent; function go() { S.tilt = on; if (on) { window.addEventListener("deviceorientation", onTilt); if (S.mode === "auto") mode("me"); } else { window.removeEventListener("deviceorientation", onTilt); tiltV = 0; } } if (on && D.requestPermission) D.requestPermission().then(function (r) { if (r === "granted") go(); else { c.checked = false; K.toast("The phone did not allow it."); } }, function () { c.checked = false; }); else go(); });
	function gamepad() { pad = null; if (!navigator.getGamepads) return; var l = navigator.getGamepads(); for (var i = 0; i < l.length; i++) if (l[i] && l[i].connected && l[i].axes.length >= 2) { pad = l[i]; break; } if (!pad) return; var z = function (v) { return Math.abs(v) < 0.14 ? 0 : v; }, B = pad.buttons, rx = z(pad.axes[2] || 0), ry = z(pad.axes[3] || 0); if (rx || ry) { look.ty = R.clamp(look.ty - rx * 0.04, -2.6, 2.6); look.tp = R.clamp(look.tp - ry * 0.025, -0.75, 0.75); look.t = ride; } var a = B[0] && B[0].pressed; if (a && !gamepad.a) { if (!going) begin(S.mode); else halt(); } gamepad.a = a; if (S.mode === "auto" && going && Math.abs(z(pad.axes[0])) > 0.4) mode("me"); }

	/* overlays go away while nothing is touched */
	var idle = 0; function wake() { idle = 0; stage.classList.remove("is-calm"); $("view").classList.remove("is-calm"); } $("view").addEventListener("pointermove", wake); stage.addEventListener("pointermove", wake); stage.addEventListener("focusin", wake);

	/* ---- the loop ---- */
	var ride = 0, br0 = 0, acc = 0, stT = 0;
	function viewOpts() { var st = S.steady; return { yaw: look.y, pitch: look.p, bob: st ? 0 : bob.y, press: st ? 0 : press, hands: S.hands, high: S.high, comp: S.comp, mph: S.mph, wind: S.wx === "rain" ? 1.35 : S.wx === "mist" ? 0.45 : 1, budget: 3 }; }
	function controls() {
		if (!going) return { steer: 0, brake: 1, pedal: 0 }; if (stopped) { var s = S.mode === "auto" ? R.autopilot(b, W, 1).steer : steer; return { steer: s, brake: 0.55, pedal: 0, assist: 0.5 }; }
		if (S.mode === "auto") { var c = R.autopilot(b, W, S.pace); if (keys.x) { c.brake = 0.7; c.pedal = 0; } if (keys.u) { c.pedal = 1; c.brake = 0; } return c; }
		var g = pad ? (Math.abs(pad.axes[0]) < 0.12 ? 0 : pad.axes[0]) : 0, want = (keys.r ? 1 : 0) - (keys.l ? 1 : 0) + (drag && drag.steer ? drag.v || 0 : 0) + tiltV + g; steer += (R.clamp(want, -1, 1) * 0.8 - steer) * 0.06;
		return { steer: steer, brake: Math.max(keys.x ? 0.75 : 0, pad && pad.buttons[6] ? pad.buttons[6].value : 0), pedal: Math.max(keys.u ? 1 : 0, pad && pad.buttons[7] ? pad.buttons[7].value : 0), assist: Math.abs(want) < 0.05 ? 0.35 : 0, power: 1.25 };
	}
	function tick(dt) {
		ride += dt; gamepad(); acc = Math.min(acc + dt, 0.12); while (acc >= 1 / 120) { R.step(b, W, controls(), 1 / 120); acc -= 1 / 120; }
		if (S.flow && going) { hour = (hour + dt / 75) % 24; skyT += dt; if (skyT > 0.25) { skyT = 0; setSky(); if (!$("opt").hidden) $("hour").value = hour; } }
		// the ground shakes the bars a little, the arms take most of it
		var gr = (b.on ? 0.010 : 0.02) * W.N(b.s / 0.55, 3.3) + (b.on ? 0.014 : 0.024) * W.N(b.s / 1.9, 8.1), vy = (gr - bob.last) / Math.max(dt, 0.004); bob.last = gr; bob.v += (R.clamp(vy, -0.9, 0.9) * 9 - bob.y * 190 - bob.v * 15) * dt; bob.y = R.clamp(bob.y + bob.v * dt, -0.05, 0.05); press = R.clamp(gr * 0.9, -0.01, 0.018);
		if (!drag && ride - look.t > (stopped || b.v < 0.4 ? 30 : 3.5)) { look.ty *= 1 - Math.min(1, dt * 0.9); look.tp *= 1 - Math.min(1, dt * 0.9); } var kk = 1 - Math.exp(-dt * 9); look.y += (look.ty - look.y) * kk; look.p += (look.tp - look.p) * kk;
		if (S.mode === "auto" && going) { var a = W.at(b.s + 9 + b.v).th - b.psi; look.auto = (look.auto || 0) + (R.clamp(a, -0.4, 0.4) * 0.45 - (look.auto || 0)) * dt * 1.2; } else look.auto = (look.auto || 0) * (1 - dt * 1.5); var o = viewOpts(); o.yaw += look.auto || 0;
		V.frame(dt, b, o); if (V.ready && !$("load").hidden) { $("load").hidden = true; }
		sounds(dt); idle += dt; if (idle > 3.5 && going && $("opt").hidden && $("banner").hidden && !stage.classList.contains("is-calm") && !(stage.contains(document.activeElement) && document.activeElement.matches(":focus-visible"))) { stage.classList.add("is-calm"); $("view").classList.add("is-calm"); }
		if (S.bre !== "off" && going) { var q = R.breath(S.bre, ride - br0); $("ring").style.transform = "scale(" + (0.36 + 0.64 * q.size).toFixed(3) + ")"; if (q.word !== breatheW) $("bw").textContent = breatheW = q.word; $("bn").textContent = q.left; }
		stT -= dt; if (stT < 0) { stT = 0.4; status(); if (S.shud) { $("sp").textContent = (b.v * (S.mph ? 2.23694 : 3.6)).toFixed(0); $("more").textContent = (b.grade * 100).toFixed(0).replace("-0", "0") + "% slope, " + dist(b.dist); } if (!$("opt").hidden) $("qn").textContent = "Now: " + ["lowest", "low", "medium", "high", "highest"][V.level] + ", " + Math.round(1000 / (gov ? gov.ms : 16)) + " pictures a second"; }
		if (b.end && !ended && going) { ended = ride; arrive(); } if (ended && S.on && S.mode === "auto" && ride - ended > 14 && !$("fade").classList.contains("is-on")) { nextRide(); ended = ride + 1e6; }
	}
	var breatheW = "";
	function arrive() { var again = { t: "The same ride again", fn: function () { fadeTo(function () { load(true); K.hideBanner(); }); } }; if (S.on && S.mode === "auto") { K.banner('<div class="sp-bigt">The sea.</div><small>The next place comes by itself in a moment.</small>'); setTimeout(function () { if ($("banner").classList.contains("is-plain")) K.hideBanner(); }, 7000); } else K.banner('<div class="sp-bigt">You reached the sea.</div><small>' + dist(b.dist) + " in " + Math.round(b.t / 60) + " minutes</small>", [{ t: "Ride on", fn: function () { K.hideBanner(); nextRide(); } }, again]); }
	function quality() { var a = S.q === "auto"; if (!a) { V.setLevel(+S.q); return; } var start = S.lv >= 0 ? S.lv : K.TOUCH ? 1 : 3; gov = R.governor(start, K.TOUCH ? 3 : 4); V.setLevel(start); }
	var last = 0, running = false, vis = true;
	function kick() { if (running || !V) return; running = true; last = 0; requestAnimationFrame(function lp(now) { if (document.hidden || !vis) { running = false; SND.volume(0); return; } var dt = last ? (now - last) / 1000 : 1 / 60; last = now; if (SND.on && SND.vol === 0) SND.volume(0.9); if (S.q === "auto" && V.ready && gov && gov.add(dt)) { V.setLevel(gov.level); S.lv = gov.level; K.save(); } tick(Math.min(0.1, dt)); requestAnimationFrame(lp); }); }
	function begin(m) { going = true; stopped = false; S.mode = m; K.save(); K.hideBanner(); soundOn(); br0 = ride; sync(); mode(m); idle = 0; }
	function hello() { K.banner('<div class="sp-bigt">' + K.esc(W.place.name) + "</div><div>" + K.esc(W.place.note) + '.</div><small>Best with headphones. Nothing to win, nothing to lose.</small>', [{ t: "🚲 Just ride", fn: function () { begin("auto"); } }, { t: "🙌 I steer", fn: function () { begin("me"); } }]); }

	(function add() { if (!window.MESPanel) { window.addEventListener("load", function () { if (window.MESPanel) add(); }); return; } window.MESPanel.add($("view"), { bar: $("pbar"), step: false, onChange: function () { setTimeout(function () { if (V) V.size(); }, 30); wake(); } }); })(); if (window.IntersectionObserver) new IntersectionObserver(function (es) { vis = es[0].isIntersecting; if (vis) kick(); }).observe(stage); document.addEventListener("visibilitychange", function () { if (!document.hidden) kick(); else SND.volume(0); });
	window.MESSport3D.load().then(function (T) { V = window.BikeView($("3d"), T); quality(); load(); hello(); kick(); D.V = V; }).catch(function (e) { $("load").innerHTML = "The 3D picture could not start on this device.<br><small>" + K.esc(e.message || e) + "</small>"; if (window.console) console.error(e); });

	/* the slope picture in the text */
	(function () {
		var g = $("g"); function draw() {
			var p = +g.value / 100, c = $("fig"), x = c.getContext("2d"), dk = K.dark(), ink = dk ? "#ececec" : "#1d2a24", v = R.rollSpeed(p); $("gv").textContent = g.value + "%"; x.clearRect(0, 0, 640, 190); var a = Math.atan(p), X = 300, Y = 118, u = function (s, h) { return [X + s * Math.cos(a) + h * Math.sin(a), Y + s * Math.sin(a) - h * Math.cos(a)]; };
			x.lineWidth = 4; x.strokeStyle = dk ? "#7fd8b4" : "#1f7a5c"; x.beginPath(); x.moveTo.apply(x, u(-290, 0)); x.lineTo.apply(x, u(330, 0)); x.stroke(); x.lineWidth = 3; x.strokeStyle = ink; [[-34, 20], [34, 20]].forEach(function (w) { var q = u(w[0], w[1]); x.beginPath(); x.arc(q[0], q[1], 18, 0, 7); x.stroke(); }); x.beginPath(); [[-34, 20], [-10, 44], [24, 46], [34, 20], [24, 46], [2, 20], [-34, 20], [2, 20], [-10, 44]].forEach(function (w, i) { var q = u(w[0], w[1]); if (i) x.lineTo(q[0], q[1]); else x.moveTo(q[0], q[1]); }); x.stroke(); var hd = u(6, 88); x.beginPath(); x.moveTo.apply(x, u(-12, 48)); x.lineTo.apply(x, u(2, 76)); x.lineTo.apply(x, u(24, 52)); x.stroke(); x.beginPath(); x.arc(hd[0], hd[1], 8, 0, 7); x.stroke();
			function arrow(s, len, col, t, h) { if (Math.abs(len) < 3) return; var A = u(s, h), B = u(s + len, h), e = Math.sign(len); x.strokeStyle = x.fillStyle = col; x.lineWidth = 5; x.beginPath(); x.moveTo(A[0], A[1]); x.lineTo(B[0], B[1]); x.stroke(); var C = u(s + len + e * 13, h), D1 = u(s + len, h + 8), D2 = u(s + len, h - 8); x.beginPath(); x.moveTo(C[0], C[1]); x.lineTo(D1[0], D1[1]); x.lineTo(D2[0], D2[1]); x.fill(); x.font = "bold 15px Arial"; x.textAlign = e > 0 ? "left" : "right"; var L = u(s + len + e * 19, h - 5); x.fillText(t, L[0], L[1]); }
			var F = R.BIKE.m * R.G * Math.sin(a), rr = R.BIKE.m * R.G * Math.cos(a) * R.BIKE.crrTrail, k = 0.9; arrow(62, F * k, dk ? "#ffb454" : "#b85c00", "slope " + F.toFixed(0) + " N", 40); arrow(-62, -Math.min(rr, F || rr) * k, dk ? "#8fc1ff" : "#1c5fb8", "tyres " + Math.min(rr, F).toFixed(0) + " N", 16); arrow(-62, -Math.max(0, F - rr) * k, dk ? "#ff9d9d" : "#b0232f", "air " + Math.max(0, F - rr).toFixed(0) + " N", 52);
			$("gt").textContent = v > 0.5 ? "On a " + g.value + "% slope the bike settles at " + (v * 3.6).toFixed(0) + " km/h (" + (v * 2.23694).toFixed(0) + " mph) without brakes." : "Too flat: the tyres' resistance is bigger than the pull. The bike rolls to a stop.";
		} g.addEventListener("input", draw); draw(); new MutationObserver(draw).observe(document.body, { attributes: true, attributeFilter: ["class"] });
	})();
	var D = window.MESBikeRideDebug = { V: null, S: S, R: R, get b() { return b; }, get W() { return W; }, begin: begin, load: load, hour: function (h) { hour = S.hour = h; setSky(); }, sky: function () { setSky(); }, tick: tick, /* requestAnimationFrame stands still in a hidden pane */ run: function (sec, dt) { for (var t = 0; t < sec; t += dt || 1 / 30) tick(dt || 1 / 30); }, jump: function (s) { b = R.bikeAt(W, s); b.v = S.pace; V.ready = false; }, gov: function () { return gov; }, calm: function () { K.hideBanner(); stage.classList.add("is-calm"); $("view").classList.add("is-calm"); } };
})();
