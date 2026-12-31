/* MES Clicker page (mes.fm/clicker). Rules: lib.js (MESClick), drawing: art.js (MESClickArt), sounds: sound.js (MESClickSound),
   leaderboard + copies of the save: main_js/game-kit.js.
   Kept in this browser: "mes-clicker:v1" and "mes-clicker:v1b" (two save slots written in turn, each with a checksum; the newer good one
   is loaded), a third copy in IndexedDB "mes-clicker", "mes-clicker:mine" (the recorded sound). Debug: window.MESClickDebug. */
(function () {
	"use strict";
	var C = window.MESClick, A = window.MESClickArt, N = window.MESClickSound, GK = window.MESGameKit, root = document.getElementById("ck");
	if (!C || !A || !N || !GK || !root) return;
	var $ = function (id) { return document.getElementById(id); }, esc = GK.esc;
	var view = $("ck-view"), stage = $("ck-stage"), play = $("ck-play"), cv = $("ck-cv"), cx = cv.getContext("2d"), body = $("ck-body"), ov = $("ck-ov");
	var SITE = "https://mes.fm/clicker", SL = ["mes-clicker:v1", "mes-clicker:v1b"], IC = {
		on: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500z" fill="currentColor"/><path d="M15.500 9a4.500 4.500 0 0 1 0 6M18.200 6.200a8.500 8.500 0 0 1 0 11.600"/></svg>',
		off: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500z" fill="currentColor"/><path d="M16 9.500l5 5m0-5l-5 5"/></svg>',
		save: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linejoin="round"><path d="M4 4h12.500L20 7.500V20H4z"/><path d="M8 4v5h7V4M7.500 20v-6.500h9V20"/></svg>',
		set: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round"><path d="M4 7h9m5 0h2M4 17h2m5 0h9"/><circle cx="15.500" cy="7" r="2.500"/><circle cx="8.500" cy="17" r="2.500"/></svg>' };
	var toastT; function toast(m) { var t = $("ck-toast"); (document.fullscreenElement || (view.classList.contains("mes-pfill") ? view : root)).appendChild(t); t.textContent = m; t.classList.add("tu-toast--show"); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove("tu-toast--show"); }, 3400); }
	function el(t, c, h) { var e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; }
	function chip(t, fn, cls) { var b = el("button", "ck-c" + (cls ? " " + cls : "")); b.type = "button"; b.innerHTML = t; b.onclick = fn; return b; }
	function plural(n, w) { return C.comma(n) + " " + w + (n === 1 ? "" : "s"); }
	function span(sec) { var h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60); return h >= 48 ? plural(Math.floor(h / 24), "day") : (h ? plural(h, "hour") + (m ? " " : "") : "") + (m || !h ? plural(Math.max(1, m), "minute") : ""); }
	function setText(e, t) { if (e.__t !== t) { e.__t = t; e.textContent = t; } }

	/* ---------- the save ---------- */
	var s, look, my = [], set = { vol: 0.8, snd: 1, tune: "off", pitch: 0, calm: 0, fmt: "", amt: 1, tips: {} }, slot = 0, kept = null, lost = false, TAB = Math.random().toString(36).slice(2), idle = false;
	function text() { return C.pack({ s: s, look: look, my: my, set: set }); }
	function open(o, now) {
		s = C.clean(o && o.s, now); look = A.fix(o && o.look); my = (o && Array.isArray(o.my) ? o.my : []).slice(0, 24).map(A.fix); var q = (o && o.set) || {};
		set.vol = q.vol >= 0 && q.vol <= 1 ? +q.vol : 0.8; set.snd = q.snd === 0 ? 0 : 1; set.tune = N.tunes[q.tune] ? q.tune : "off"; set.pitch = q.pitch >= -12 && q.pitch <= 12 ? Math.round(q.pitch) : 0; set.calm = q.calm ? 1 : 0; set.fmt = /^(short|sci)$/.test(q.fmt) ? q.fmt : ""; set.amt = [1, 10, 100, -1].indexOf(q.amt) >= 0 ? q.amt : 1; set.tips = q.tips && typeof q.tips === "object" ? q.tips : {};
		N.volume(set.snd ? set.vol : 0);
	}
	function idb(fn) { try { var r = indexedDB.open("mes-clicker", 1); r.onupgradeneeded = function () { r.result.createObjectStore("k"); }; r.onsuccess = function () { try { fn(r.result); } catch (e) { /* no database */ } }; } catch (e) { /* no database */ } }
	var idbT = 0, bkT = 0, bk = null;
	function save() {
		if (!s || idle) return; s.rev++; s.t = Date.now(); var t = text(), ok = false;
		try { localStorage.setItem(SL[slot], t); ok = localStorage.getItem(SL[slot]) === t; } catch (e) { /* full or switched off */ }
		if (ok) slot = 1 - slot; else if (!lost) { lost = true; toast("This browser does not let the page keep your game. Save it to a file with the disk button."); }
		if (bk && Date.now() - bkT > 60000) { bkT = Date.now(); bk.changed(); }
		if (Date.now() - idbT > 30000) { idbT = Date.now(); idb(function (d) { d.transaction("k", "readwrite").objectStore("k").put(t, "save"); }); }
	}
	(function () {
		var now = Date.now(), best = null; SL.forEach(function (k, i) { var o = null; try { o = C.unpack(localStorage.getItem(k)); } catch (e) { /* off */ } if (o && (!best || (o.s.rev || 0) > (best.s.rev || 0))) { best = o; slot = 1 - i; } });
		open(best, now);
		if (!best) idb(function (d) { var q = d.transaction("k").objectStore("k").get("save"); q.onsuccess = function () { var o = C.unpack(q.result); if (o && s.taps < 60 && (o.s.all || 0) > s.all) { open(o, Date.now()); away(); fresh(); toast("Your game was found in the second copy and is back."); } }; });
	})();
	window.addEventListener("pagehide", save);
	/* two tabs of the game would overwrite each other: the newest one plays, the other one waits */
	try { localStorage.setItem("mes-clicker:tab", TAB); } catch (e) { /* off */ }
	window.addEventListener("storage", function (e) { if (e.key !== "mes-clicker:tab" || !e.newValue || e.newValue === TAB || idle) return; save(); idle = true; win("Your game is open in another tab", function (b) { b.appendChild(el("p", "", "It goes on there, so nothing is counted twice.")); var r = el("div", "ck-bs"); r.appendChild(chip("Play here", function () { location.reload(); }, "ck-c--go")); b.appendChild(r); }, true); });

	/* ---------- the clock ---------- */
	var last = Date.now();
	function step() {
		var now = Date.now(), dt = (now - last) / 1000; last = now; if (idle) return;
		if (dt > 95 || dt < 0) { s.t = now - Math.max(0, dt) * 1000; away(); } else { C.tick(s, dt); s.t = now; }
		starStep(dt); var g = C.checkGoals(s); if (g.length) { if (g.length > 2) news(A.STAR, g.length + " goals done!", g.map(function (x) { return x.name; }).join(", ") + ". Everything +" + g.length + "%."); else g.forEach(function (x) { news(A.STAR, x.name, x.text + " Everything +1%."); }); N.fx("goal"); if (tabNow === "goals") paint(); }
	}
	function away() { var r = C.offline(s, Date.now()); if (r.v >= 1 && C.count(s) > 0) { win("Welcome back!", function (b) { b.appendChild(el("p", "", "You were away for " + span(r.sec) + ". Your helpers made")); b.appendChild(el("div", "ck-score", esc(fmt(r.v)))); b.appendChild(el("p", "", "sprinkles" + (r.capped ? ", then they stopped for lunch after " + span(r.used) + "." : ".") + (s.perks.night ? "" : " They work at half speed while you are away."))); var q = el("div", "ck-bs"); q.appendChild(chip("Lovely", close, "ck-c--go")); b.appendChild(q); }); } last = Date.now(); }
	setInterval(function () { step(); }, 250);
	setInterval(save, 8000);
	document.addEventListener("visibilitychange", function () { if (document.hidden) save(); else { last = Math.max(last, s.t); step(); } });
	function fmt(n, small) { return C.fmt(n, set.fmt, small); }

	/* ---------- tapping ---------- */
	var W = 0, H = 0, D = 1, cxp = 0, cyp = 0, R = 100, sprites = null, sq = 0, sv = 0, down = 0, bits = [], floats = [], rings = [], rain = [], ptr = { x: 0, y: 0, a: 0, in: false, d: 0, touch: false }, note = 0, clock = 0, held = {};
	function newArt() { sprites = null; }
	function rebuild() { sprites = A.make(look, Math.min(1600, R * 2.8 * D)); play.classList.toggle("has-ptr", look.ptr !== "none"); }
	function layout() {
		var b = stage.getBoundingClientRect(), tall = b.width < 700 && b.height > b.width * 0.9; stage.classList.toggle("is-tall", tall); stage.classList.toggle("is-low", b.height < 430 || (tall && b.height < 620)); stage.classList.toggle("calm", !!set.calm);
		var w = play.clientWidth, h = play.clientHeight; if (!w || !h) return; W = w; H = h; D = Math.min(3, window.devicePixelRatio || 1); cv.width = Math.round(W * D); cv.height = Math.round(H * D);
		var top = $("ck-hud").offsetHeight + 14, bot = stage.classList.contains("is-low") ? 56 : 112; if (tall) bot = 92; R = Math.max(54, Math.min(W * 0.36, (H - top - bot) * 0.5, 270)); cxp = W / 2; cyp = top + (H - top - bot) / 2; newArt();
	}
	if (window.ResizeObserver) new ResizeObserver(function () { layout(); }).observe(play); window.addEventListener("resize", layout);
	function sound() { var t = N.tunes[set.tune][1], semi = set.pitch; if (t) { semi += t[note % t.length]; note++; } N.play(look.snd, semi); if (!s.sounds[look.snd]) s.sounds[look.snd] = 1; }
	function cols() { return look.c3 === "rain" ? A.RAIN : [look.c1, look.c2, look.c3]; }
	function burst(x, y, n, big) { if (set.calm) n = Math.min(n, 2); var c = cols(); for (var i = 0; i < n && bits.length < 260; i++) { var a = Math.random() * Math.PI * 2, v = (120 + Math.random() * 260) * (big || 1); bits.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 190, r: Math.random() * 6, vr: (Math.random() - 0.5) * 14, c: c[Math.floor(Math.random() * c.length)], k: Math.random() < 0.6 ? 0 : 1, s: 0.7 + Math.random() * 0.7, t: 0, life: 0.7 + Math.random() * 0.5 }); } }
	function floaty(x, y, t, big) { if (floats.length > 26) floats.shift(); floats.push({ x: x + (Math.random() - 0.5) * 34, y: y - 12, t: 0, s: t, b: big }); }
	function tapAt(x, y) {
		if (idle || (rush && rush.wait)) return; N.wake(); note++; note--;
		var v, txt, big = false;
		if (rush) { if (rush.g.over) return; var r = act(0); if (!r) { sv += 3; return; } v = r.v; txt = "+" + v; big = rush.g.t < rush.g.x3; }
		else { var q = C.tap(s, Math.random()); txt = "+" + fmt(q.v, true); big = q.crit; if (q.crit) { N.fx("star"); txt += "!"; } }
		sound(); sv += 9; burst(x, y, big ? 16 : 6); floaty(x, y, txt, big); if (!set.calm) rings.push({ x: x, y: y, t: 0 }); if (navigator.vibrate && ptr.touch) try { navigator.vibrate(6); } catch (e) { /* not allowed */ }
		if (!set.tips.tap && s.taps > 12) { set.tips.tap = 1; tip(); }
	}
	function onThing(x, y) { var a = x - cxp, b = y - cyp; return a * a + b * b < R * R * 1.32; }
	function pos(e) { var b = cv.getBoundingClientRect(), k = b.width / (W || 1) || 1; return [(e.clientX - b.left) / k, (e.clientY - b.top) / k]; }
	play.addEventListener("pointerdown", function (e) { if (e.target.closest("button")) return; if (e.pointerType === "mouse" && e.button !== 0) return; e.preventDefault(); play.focus({ preventScroll: true }); var p = pos(e); ptr.x = p[0]; ptr.y = p[1]; ptr.d = 1; ptr.a = 1; ptr.touch = e.pointerType !== "mouse"; if (onThing(p[0], p[1])) { held[e.pointerId] = 1; down = 1; tapAt(p[0], p[1]); } });
	function up(e) { delete held[e.pointerId]; ptr.d = 0; if (!Object.keys(held).length) down = 0; }
	window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
	play.addEventListener("pointermove", function (e) { var p = pos(e); ptr.x = p[0]; ptr.y = p[1]; if (e.pointerType === "mouse") { ptr.in = !e.target.closest("button"); ptr.touch = false; ptr.a = 1; } });
	play.addEventListener("pointerleave", function () { ptr.in = false; }); play.addEventListener("contextmenu", function (e) { e.preventDefault(); });
	["touchstart", "touchmove"].forEach(function (k) { play.addEventListener(k, function (e) { if (!e.target.closest("button")) e.preventDefault(); }, { passive: false }); });
	play.addEventListener("dblclick", function (e) { e.preventDefault(); });

	/* ---------- drawing ---------- */
	var shownN = 0, before = 0;
	function draw(dt) {
		if (!W) layout(); if (!W) return; if (!sprites) rebuild(); clock += dt; var c = cx, i, b; c.setTransform(D, 0, 0, D, 0, 0); A.background(c, look, W, H, set.calm ? 0 : clock, cxp, cyp);
		/* sprinkles made by the helpers rain down behind */
		var rt = rush ? C.rushRate(rush.g) : C.rate(s), want = set.calm || !rt ? 0 : Math.min(38, 4 + Math.log(rt + 1) * 1.9); if (rain.length < want && Math.random() < 0.4) { var q = cols(); rain.push({ x: Math.random() * W, y: -12, v: 60 + Math.random() * 90, r: Math.random() * 6, w: (Math.random() - 0.5) * 3, c: q[Math.floor(Math.random() * q.length)] }); }
		for (i = rain.length - 1; i >= 0; i--) { b = rain[i]; b.y += b.v * dt; b.r += b.w * dt; if (b.y > H + 14) { rain.splice(i, 1); continue; } sprinkle(c, b.x, b.y, b.r, b.c, 0.95, 0.75); }
		/* the thing itself: a spring, so it squashes and wobbles */
		sv += (-420 * sq - 17 * sv) * dt + (down && !sprites.key ? 26 * dt : 0); sq += sv * dt * 3.2; sq = Math.max(-0.5, Math.min(1.3, sq)); var idleK = set.calm ? 0 : Math.sin(clock * 1.7) * 0.012, k = R / 100, press = sprites.key ? Math.min(1, Math.max(0, down * 0.85 + sq * 0.5)) : Math.max(0, sq), S = R * 2.8;
		if (press === 0 && sprites.key) press = 0;
		var bu = rush ? rush.g.t < rush.g.x3 : s.buff.length > 0; if (bu) { var g = c.createRadialGradient(cxp, cyp, R * 0.7, cxp, cyp, R * 1.75); g.addColorStop(0, "rgba(255,230,120," + (0.75 + 0.2 * Math.sin(clock * 7)) + ")"); g.addColorStop(1, "rgba(255,230,120,0)"); c.fillStyle = g; c.beginPath(); c.arc(cxp, cyp, R * 1.75, 0, 7); c.fill(); }
		c.save(); c.translate(cxp, cyp); if (sprites.base) { c.save(); c.scale(1 + idleK * 0.5 + sq * 0.015, 1 + idleK * 0.5 - sq * 0.015); c.drawImage(sprites.base, -S / 2, -S / 2, S, S); c.restore(); c.translate(0, press * 13 * k); c.scale(1 - press * 0.012, 1 - press * 0.02); } else { c.rotate(set.calm ? 0 : Math.sin(clock * 0.9) * 0.02); c.scale(1 + sq * 0.07 + idleK, 1 - sq * 0.1 + idleK); }
		c.drawImage(sprites.cap, -S / 2, -S / 2, S, S); var dx = ptr.x - cxp, dy = ptr.y - cyp, l = Math.sqrt(dx * dx + dy * dy) || 1, f = sprites.f, lk = ptr.a > 0.1 ? Math.min(1, l / 140) : 0; c.scale(k, k); A.face(c, look.face, f[0], f[1], f[2], { t: clock, p: Math.max(down * 0.6, sq), lx: dx / l * lk, ly: dy / l * lk }); c.restore();
		for (i = rings.length - 1; i >= 0; i--) { b = rings[i]; b.t += dt * 2.6; if (b.t > 1) { rings.splice(i, 1); continue; } c.strokeStyle = "rgba(255,255,255," + (0.85 * (1 - b.t)) + ")"; c.lineWidth = 5 * (1 - b.t) + 0.5; c.beginPath(); c.arc(b.x, b.y, 12 + 58 * b.t, 0, 7); c.stroke(); }
		for (i = bits.length - 1; i >= 0; i--) { b = bits[i]; b.t += dt; if (b.t > b.life) { bits.splice(i, 1); continue; } b.vy += 900 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.r += b.vr * dt; var al = Math.min(1, (b.life - b.t) * 4); if (b.k) { c.globalAlpha = al; c.fillStyle = b.c; c.beginPath(); c.arc(b.x, b.y, 3.6 * b.s, 0, 7); c.fill(); c.globalAlpha = 1; } else sprinkle(c, b.x, b.y, b.r, b.c, b.s * 1.1, al); }
		c.textAlign = "center"; c.lineJoin = "round"; for (i = floats.length - 1; i >= 0; i--) { b = floats[i]; b.t += dt; if (b.t > 1.05) { floats.splice(i, 1); continue; } var y = b.y - 92 * (1 - Math.pow(1 - b.t / 1.05, 2)); c.globalAlpha = Math.min(1, (1.05 - b.t) * 3); c.font = "800 " + (b.b ? 34 : 23) * (0.8 + Math.min(0.2, b.t * 2)) + "px system-ui,-apple-system,'Segoe UI',sans-serif"; c.lineWidth = 5; c.strokeStyle = "rgba(45,15,55,.82)"; c.strokeText(b.s, b.x, y); c.fillStyle = b.b ? "#ffe066" : "#ffffff"; c.fillText(b.s, b.x, y); c.globalAlpha = 1; }
		if (ptr.touch || !ptr.in) ptr.a = Math.max(0, ptr.a - dt * (ptr.d ? 0 : 2.8)); if (ptr.a > 0) A.pointer(c, look.ptr, ptr.x, ptr.y, Math.max(0.85, Math.min(1.25, R / 130)), look.pc, Math.min(1, ptr.a * 1.6), ptr.d);
	}
	function sprinkle(c, x, y, r, col, k, a) { c.save(); c.globalAlpha = a; c.translate(x, y); c.rotate(r); c.scale(k, k); c.fillStyle = A.dk(col, 0.25); c.beginPath(); c.roundRect(-7, -1.6, 14, 5, 2.5); c.fill(); c.fillStyle = col; c.beginPath(); c.roundRect(-7, -2.8, 14, 5, 2.5); c.fill(); c.restore(); }
	var lastF = 0, slowT = 0;
	function loop(t) { requestAnimationFrame(loop); var dt = Math.min(0.05, (t - lastF) / 1000 || 0); lastF = t; if (root.offsetParent === null || $("ck-p-play").hidden) return; frame(dt); }
	function frame(dt) { if (rush) rushStep(); draw(dt); hud(dt); slowT += dt; if (slowT > 0.2) { slowT = 0; slow(); } }
	function hud(dt) {
		if (rush) { setText($("ck-n"), C.fmt(C.rushScore(rush.g))); setText($("ck-u"), "made so far"); setText($("ck-r"), C.fmt(Math.floor(rush.g.m / 1000)) + " to spend · " + C.fmt(C.rushRate(rush.g)) + " a second"); return; }
		if (Math.abs(s.n - shownN) > Math.max(1, s.n) * 0.5) shownN = s.n; shownN += (s.n - shownN) * Math.min(1, dt * 14); setText($("ck-n"), fmt(shownN + 0.001)); setText($("ck-u"), Math.floor(shownN) === 1 ? "sprinkle" : "sprinkles"); setText($("ck-r"), fmt(C.rate(s), true) + " a second");
		var co = $("ck-combo"); co.classList.toggle("on", s.combo > 0.04); co.style.setProperty("--v", s.combo.toFixed(3)); setText(co.lastChild, "×" + C.comboX(s).toFixed(1));
	}

	/* ---------- lucky stars ---------- */
	var star = { wait: 25 + Math.random() * 20, on: 0, x: 0, y: 0, vx: 0 };
	$("ck-star").innerHTML = A.STAR;
	function starStep(dt) {
		if (rush) return; if (star.on > 0) { star.on -= dt; star.x += star.vx * dt; if (star.x < 0.12 || star.x > 0.88) star.vx *= -1; place(star.x, star.y + Math.sin(star.on * 1.4) * 0.03); if (star.on <= 0) starHide(); return; }
		if (s.taps < 20) return; star.wait -= Math.min(dt, 5); if (star.wait <= 0 && !document.hidden) { star.on = C.starStay(s); star.x = 0.18 + Math.random() * 0.64; star.y = 0.36 + Math.random() * 0.3; star.vx = (Math.random() < 0.5 ? -1 : 1) * (0.02 + Math.random() * 0.02); place(star.x, star.y); $("ck-star").hidden = false; }
	}
	function place(x, y) { var e = $("ck-star"); e.style.left = x * 100 + "%"; e.style.top = y * 100 + "%"; }
	function starHide() { star.on = 0; star.wait = C.starWait(s, Math.random()); $("ck-star").hidden = true; }
	function catchStar() {
		if ($("ck-star").hidden) return; var x = parseFloat($("ck-star").style.left) / 100 * W, y = parseFloat($("ck-star").style.top) / 100 * H; burst(x, y, 34, 1.4); N.fx("star");
		if (rush) { var r = act(8); $("ck-star").hidden = true; if (r) floaty(x, y, r.k === 0 ? "×3 for 5 seconds!" : "+" + C.fmt(r.v), true); return; }
		var q = C.star(s, Math.random()); starHide(); news(A.STAR, q.text.split(/[!:]/)[0] + "!", q.text.replace(/^[^!:]*[!:]\s*/, "")); if (q.v) floaty(x, y, "+" + fmt(q.v), true); slow();
	}
	$("ck-star").addEventListener("pointerdown", function (e) { e.preventDefault(); e.stopPropagation(); catchStar(); }); $("ck-star").addEventListener("click", function (e) { e.stopPropagation(); catchStar(); });

	/* ---------- messages ---------- */
	function news(ic, a, b) { var d = el("div", "", ic + "<span><b>" + esc(a) + "</b>" + esc(b || "") + "</span>"), n = $("ck-news"); n.appendChild(d); while (n.children.length > 3) n.firstChild.remove(); setTimeout(function () { d.remove(); }, 4600); }
	function tip() { var t = $("ck-tip"), m = ""; if (!rush && !set.tips.tap) m = s.taps ? "" : "Tap it!"; else if (!rush && !set.tips.buy && s.own[0] === 0 && s.n >= C.cost(s, 0, 1)) m = "Hire a Helping Hand in the shop"; t.hidden = !m; setText(t, m); }

	/* ---------- windows on the stage ---------- */
	var onClose = null, stuck = false;
	function win(title, fill, noX, done) { if (onClose) { var f = onClose; onClose = null; f(); } ov.innerHTML = ""; var w = el("div", "ck-win"); w.setAttribute("role", "dialog"); w.setAttribute("aria-label", title); w.appendChild(el("h3", "", esc(title))); if (!noX) { var x = el("button", "ck-x", "✕"); x.type = "button"; x.setAttribute("aria-label", "Close"); x.onclick = close; w.appendChild(x); } fill(w); ov.appendChild(w); ov.hidden = false; ov.scrollTop = 0; stuck = !!noX; onClose = done || null; var b = w.querySelector(".ck-c--go") || w.querySelector("button"); if (b) b.focus({ preventScroll: true }); }
	function close() { if (stuck && idle) return; var f = onClose; onClose = null; if (f) f(); ov.hidden = true; ov.innerHTML = ""; play.focus({ preventScroll: true }); }
	ov.addEventListener("pointerdown", function (e) { if (e.target === ov && !stuck) close(); });

	/* ---------- the panel ---------- */
	var TABS = [["shop", "Helpers"], ["style", "Style"], ["goals", "Goals"], ["party", "Party"]], tabNow = "shop", sub = "looks", paintCol = "c1", rows = {};
	(function () { var b = $("ck-ptabs"); TABS.forEach(function (t) { var e = el("button", "ck-pt", esc(t[1])); e.type = "button"; e.setAttribute("role", "tab"); e.__k = t[0]; e.onclick = function () { tab(t[0]); }; b.appendChild(e); }); b.addEventListener("keydown", function (e) { var d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (!d) return; e.preventDefault(); e.stopPropagation(); var i = TABS.map(function (t) { return t[0]; }).indexOf(tabNow); tab(TABS[(i + d + TABS.length) % TABS.length][0]); b.children[(i + d + TABS.length) % TABS.length].focus(); }); })();
	function tab(k) { if (rush) return; tabNow = k; body.scrollTop = 0; paint(); }
	function badge(e, n) { var b = e.querySelector("em"); if (!n) { if (b) b.remove(); return; } if (!b) { b = el("em"); e.appendChild(b); } setText(b, n > 99 ? "99+" : String(n)); }
	function paint() { [].forEach.call($("ck-ptabs").children, function (e) { e.setAttribute("aria-selected", e.__k === tabNow); e.tabIndex = e.__k === tabNow ? 0 : -1; }); $("ck-ptabs").hidden = !!rush; var y = body.scrollTop; body.innerHTML = ""; rows = {}; if (rush) rushShop(); else ({ shop: shop, style: style, goals: goals, party: partyTab })[tabNow](); body.scrollTop = y; slow(); }
	function fresh() { layout(); newArt(); paint(); quick(); tip(); }

	function amount(i) { return set.amt < 0 ? Math.max(1, C.canBuy(s, i)) : set.amt; }
	function shown() { var m = -1; s.own.forEach(function (n, i) { if (n) m = i; }); return Math.min(C.HELPERS.length, Math.max(2, m + 3)); }
	function shop() {
		var a = el("div", "ck-amt"); a.appendChild(el("span", "", "Buy at a time")); [1, 10, 100, -1].forEach(function (n) { var b = chip(n < 0 ? "Max" : String(n), function () { set.amt = n; [].forEach.call(a.querySelectorAll("button"), function (x) { x.setAttribute("aria-pressed", x === b); }); slow(); }); b.setAttribute("aria-pressed", set.amt === n); a.appendChild(b); }); body.appendChild(a);
		rows.ups = el("div", "ck-ups"); rows.upKey = ""; body.appendChild(rows.ups); rows.list = el("div"); rows.h = []; body.appendChild(rows.list);
	}
	function upIcon(u) { return u.kind === "helper" ? A.HI[C.HELPERS[u.h].id] : u.kind === "luck" ? A.STAR : u.kind === "all" ? A.GOLD : A.HI.hand; }
	function shopSlow() {
		var u = C.ups(s).slice(0, 6), key = u.map(function (x) { return x.id; }).join(); if (key !== rows.upKey) { rows.upKey = key; rows.ups.innerHTML = ""; rows.u = u.map(function (x) { var b = el("button", "ck-up", upIcon(x) + "<b>" + esc(x.name) + "</b><small>" + esc(x.text) + " <strong></strong></small>"); b.type = "button"; b.onclick = function () { if (C.buyUp(s, x.id)) { N.fx("up"); burst(cxp, cyp - R * 0.4, 20); slow(); } else { N.fx("no"); toast("That costs " + fmt(x.cost) + " sprinkles. You have " + fmt(s.n) + "."); } }; rows.ups.appendChild(b); return [b, x, b.querySelector("strong")]; }); }
		(rows.u || []).forEach(function (r) { r[0].classList.toggle("can", s.n >= r[1].cost); setText(r[2], fmt(r[1].cost)); });
		var n = shown(); while (rows.h.length < n) (function (i) { var h = C.HELPERS[i], b = el("button", "ck-row", "<span>" + A.HI[h.id] + "</span><span><b></b><small></small><strong></strong></span><i class=\"own\"></i>"); b.type = "button"; b.onclick = function () { hire(i); }; rows.list.appendChild(b); rows.h.push({ b: b, n: b.querySelector("b"), d: b.querySelector("small"), p: b.querySelector("strong"), o: b.querySelector(".own") }); })(rows.h.length);
		rows.h.forEach(function (r, i) { var h = C.HELPERS[i], q = amount(i), c = C.cost(s, i, q), known = s.own[i] > 0 || i < 2 || s.own[i - 1] > 0 || s.all >= h.cost / 3; r.b.classList.toggle("dark", !known); r.b.classList.toggle("can", s.n >= c); r.b.style.setProperty("--p", Math.min(1, s.n / c).toFixed(3)); setText(r.n, known ? h.name : "???"); setText(r.d, !known ? "Keep going to meet this one." : s.own[i] ? "Each makes " + fmt(C.each(s, i) * C.mult(s), true) + " a second" : h.desc); setText(r.p, fmt(c) + (q > 1 ? " for " + C.comma(q) : "")); setText(r.o, s.own[i] ? C.comma(s.own[i]) : ""); });
	}
	function hire(i) { if (i >= shown()) return; var q = amount(i); if (C.buy(s, i, q)) { N.fx("buy"); set.tips.buy = 1; tip(); team(); slow(); if (rows.h && rows.h[i] && !set.calm && rows.h[i].b.animate) rows.h[i].b.animate([{ transform: "scale(1)" }, { transform: "scale(1.02)" }, { transform: "scale(1)" }], 160); } else { N.fx("no"); toast("That costs " + fmt(C.cost(s, i, q)) + " sprinkles. You have " + fmt(s.n) + "."); } }
	function team() { var t = $("ck-team"), k = s.own.map(function (n) { return n ? 1 : 0; }).join(""); if (t.__k === k) return; t.__k = k; t.innerHTML = ""; C.HELPERS.forEach(function (h, i) { if (s.own[i]) { var e = el("span", "", A.HI[h.id]); e.style.animationDelay = (i * 0.37 % 1.6) + "s"; t.appendChild(e); } }); }
	function slow() {
		if (rush) { if (rows.r) rushSlow(); return; } team(); tip(); if (tabNow === "shop" && rows.h) shopSlow(); else if (tabNow === "party" && rows.party) rows.party(); else if (tabNow === "goals" && rows.goals) rows.goals();
		var p = $("ck-ptabs").children, up = C.ups(s).filter(function (u) { return u.cost <= s.n; }).length; badge(p[0], tabNow === "shop" ? 0 : up); badge(p[3], C.partyGain(s) > Math.max(2, s.gold * 0.3) || C.PERKS.some(function (q) { return !s.perks[q.id] && s.gold >= q.cost; }) ? "!" : 0);
		var bf = s.buff.map(function (b) { return '<i class="' + (b.k === "tap" ? "t" : "") + '">' + (b.k === "tap" ? "Taps ×20" : "Everything ×5") + " · " + Math.ceil(b.t) + "s</i>"; }).join(""), e = $("ck-buffs"); if (e.__h !== bf) { e.__h = bf; e.innerHTML = bf; }
	}

	/* ---- style: the look and the sound ---- */
	var SUBS = [["looks", "Ready-made"], ["shape", "Shape"], ["color", "Colours"], ["top", "Topping"], ["face", "Face"], ["sound", "Sound"], ["ptr", "Pointer"], ["bg", "Background"]];
	function change(fn, quiet) { fn(look); look = A.fix(look); s.looks++; newArt(); if (!quiet) paint(); }
	function opt(cls, name, on, fn, cv) { var b = el("button", "ck-o" + (cls ? " " + cls : "")); b.type = "button"; if (cv) b.appendChild(cv); b.appendChild(document.createTextNode(name)); b.setAttribute("aria-pressed", !!on); b.onclick = fn; return b; }
	function w(o) { return Object.assign({}, look, o); }
	function style() {
		var t = el("div", "ck-subt"); SUBS.forEach(function (q) { var b = chip(q[1], function () { sub = q[0]; body.scrollTop = 0; paint(); }); b.setAttribute("aria-pressed", sub === q[0]); t.appendChild(b); }); body.appendChild(t); var P = 62 * Math.min(2, D), g = el("div", "ck-grid"), l;
		if (sub === "looks") {
			l = el("div", "ck-line"); l.appendChild(chip("🎲 Surprise me", surprise, "ck-c--go")); l.appendChild(chip("♡ Keep this look", function () { if (my.length >= 24) return toast("You can keep 24 looks. Remove one first."); my.unshift(A.fix(w({ n: "Mine " + (my.length + 1) }))); save(); paint(); toast("Kept."); })); body.appendChild(l);
			if (my.length) { body.appendChild(el("span", "ck-lab", "My looks")); my.forEach(function (o, i) { g.appendChild(opt("", o.n, same(o), function () { change(function () { look = A.fix(o); }); }, A.thumb(o, P))); g.lastChild.oncontextmenu = null; }); body.appendChild(g); if (my.some(same)) { l = el("div", "ck-line"); l.appendChild(chip("Remove this one from My looks", function () { my = my.filter(function (o) { return !same(o); }); save(); paint(); })); body.appendChild(l); } g = el("div", "ck-grid"); body.appendChild(el("span", "ck-lab", "Ready-made")); }
			A.LOOKS.forEach(function (o) { g.appendChild(opt("", o.n, same(o), function () { change(function () { look = A.fix(o); }); try1(); }, A.thumb(o, P))); }); body.appendChild(g);
		} else if (sub === "shape") {
			[["treat", "Treats"], ["clicker", "Clickers"]].forEach(function (k) { body.appendChild(el("span", "ck-lab", k[1])); g = el("div", "ck-grid"); Object.keys(A.S).forEach(function (id) { var d = A.S[id]; if (d.grp !== k[0]) return; g.appendChild(opt("", d.name, look.sh === id, function () { change(function (L) { L.sh = id; }); }, A.thumb(w({ sh: id }), P))); }); body.appendChild(g); });
			body.appendChild(el("span", "ck-lab", "Made of")); g = el("div", "ck-grid"); Object.keys(A.FIN).forEach(function (id) { g.appendChild(opt("", A.FIN[id], look.fi === id, function () { change(function (L) { L.fi = id; }); }, A.thumb(w({ fi: id }), P))); }); body.appendChild(g);
			if (/^(key|kheart|arcade|popit)$/.test(look.sh)) { body.appendChild(el("span", "ck-lab", "Letters on it (up to 4)")); l = el("div", "ck-line"); var i = el("input", "tu-input"); i.value = look.tx; i.maxLength = 8; i.placeholder = "A, HI, ♥ …"; i.setAttribute("aria-label", "Letters on the clicker"); i.oninput = function () { change(function (L) { L.tx = i.value; if (i.value) L.face = "none"; }, true); }; l.appendChild(i); body.appendChild(l); }
		} else if (sub === "color") {
			var names = [["c1", "Main colour"], ["c2", A.S[look.sh].grp === "clicker" ? "Base" : "Second colour"], ["c3", "Topping and letters"]]; l = el("div", "ck-subt"); names.forEach(function (q) { var b = chip('<span style="display:inline-block;width:16px;height:16px;border-radius:5px;vertical-align:-3px;margin-right:6px;border:1px solid rgba(128,128,128,.6);background:' + (look[q[0]] === "rain" ? "conic-gradient(#ff5d8f,#ffd23f,#3bceac,#4d9de0,#ff5d8f)" : look[q[0]]) + '"></span>' + q[1], function () { paintCol = q[0]; paint(); }); b.setAttribute("aria-pressed", paintCol === q[0]); l.appendChild(b); }); body.appendChild(l); swatches(paintCol, paintCol === "c3");
			l = el("div", "ck-line"); l.appendChild(chip("🎲 Mix the colours", function () { change(function (L) { var a = pal(); L.c1 = a[0]; L.c2 = a[1]; L.c3 = Math.random() < 0.35 ? "rain" : a[2]; }); })); l.appendChild(chip("Standard colours", function () { change(function (L) { var c = A.S[L.sh].c; L.c1 = c[0]; L.c2 = c[1]; L.c3 = c[2]; }); })); body.appendChild(l);
		} else if (sub === "top") { Object.keys(A.TOPS).forEach(function (id) { g.appendChild(opt("", A.TOPS[id], look.top === id, function () { change(function (L) { L.top = id; }); }, A.thumb(w({ top: id }), P))); }); body.appendChild(g); body.appendChild(el("span", "ck-lab", "Topping colour")); swatches("c3", true); }
		else if (sub === "face") { Object.keys(A.FACES).forEach(function (id) { g.appendChild(opt("", A.FACES[id], look.face === id, function () { change(function (L) { L.face = id; }); }, A.thumb(w({ face: id }), P))); }); body.appendChild(g); }
		else if (sub === "ptr") { Object.keys(A.PTR).forEach(function (id) { var v = document.createElement("canvas"); v.width = v.height = P; var c = v.getContext("2d"); c.scale(P / 62, P / 62); A.pointer(c, id, id === "hand" ? 24 : id === "fish" ? 12 : 31, id === "paw" ? 5 : 8, 0.72, look.pc, 1, 0); g.appendChild(opt("", A.PTR[id], look.ptr === id, function () { change(function (L) { L.ptr = id; }); }, v)); }); body.appendChild(g); body.appendChild(el("span", "ck-lab", "Pointer colour")); swatches("pc"); }
		else if (sub === "bg") { g.className = "ck-grid w"; Object.keys(A.BGS).forEach(function (id) { var v = document.createElement("canvas"); v.width = 232; v.height = 116; A.background(v.getContext("2d"), w({ bg: id }), 232, 116, 3, 116, 62); g.appendChild(opt("bg", A.BGS[id], look.bg === id, function () { change(function (L) { L.bg = id; }); }, v)); }); body.appendChild(g); body.appendChild(el("span", "ck-lab", "Top colour")); swatches("b1"); body.appendChild(el("span", "ck-lab", "Bottom colour")); swatches("b2"); }
		else sounds(g);
	}
	function same(o) { return ["sh", "c1", "c2", "c3", "top", "face", "fi", "tx", "bg", "b1", "b2"].every(function (k) { return o[k] === look[k]; }); }
	function pal() { function hsl(h, sa, l) { h = (h % 360 + 360) % 360; var a = sa * Math.min(l, 1 - l), f = function (n) { var k = (n + h / 30) % 12, v = Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); return (v < 16 ? "0" : "") + v.toString(16); }; return "#" + f(0) + f(8) + f(4); } var h = Math.random() * 360, d = [30, 60, 120, 180, 210][Math.floor(Math.random() * 5)]; return [hsl(h, 0.85, 0.66), hsl(h + d, 0.85, 0.8), hsl(h + d * 2, 0.8, 0.52), hsl(h + 180, 0.75, 0.88), hsl(h + 150, 0.7, 0.72), hsl(h + 60, 0.85, 0.6)]; }
	function any(o) { var k = Object.keys(o); return k[Math.floor(Math.random() * k.length)]; }
	function surprise() { change(function (L) { var a = pal(); L.sh = any(A.S); L.top = Math.random() < 0.3 ? "none" : any(A.TOPS); L.face = Math.random() < 0.25 ? "none" : any(A.FACES); L.fi = any(A.FIN); L.bg = any(A.BGS); L.ptr = any(A.PTR); L.snd = any(N.list); L.tx = ""; L.c1 = a[0]; L.c2 = a[1]; L.c3 = Math.random() < 0.4 ? "rain" : a[2]; L.b1 = a[3]; L.b2 = a[4]; L.pc = a[5]; }); burst(cxp, cyp, 30, 1.3); try1(); }
	function try1() { note = 0; N.play(look.snd, set.pitch); }
	function swatches(k, rain) { var g = el("div", "ck-sws"); function one(c) { var b = el("button", "ck-sw" + (c === "rain" ? " rain" : "")); b.type = "button"; if (c !== "rain") b.style.background = c; b.setAttribute("aria-label", c === "rain" ? "Rainbow" : "Colour " + c); b.title = c === "rain" ? "Rainbow" : c; b.setAttribute("aria-pressed", look[k] === c); b.onclick = function () { change(function (L) { L[k] = c; }); }; g.appendChild(b); } if (rain) one("rain"); A.COLS.forEach(one); var p = el("label", "ck-pick", "+"); p.title = "Any colour"; var i = el("input"); i.type = "color"; i.setAttribute("aria-label", "Any colour"); i.value = look[k] === "rain" ? "#ff5d8f" : look[k]; i.oninput = function () { change(function (L) { L[k] = i.value; }, true); }; i.onchange = function () { paint(); }; p.appendChild(i); g.appendChild(p); body.appendChild(g); }
	var rec = null;
	function sounds(g) {
		g.className = "ck-grid"; Object.keys(N.list).concat(N.hasMine() ? ["mine"] : []).forEach(function (id) { g.appendChild(opt("", id === "mine" ? "★ Mine" : N.list[id][0], look.snd === id, function () { change(function (L) { L.snd = id; }); s.sounds[id] = 1; try1(); })); }); body.appendChild(g);
		body.appendChild(el("span", "ck-lab", "Play a tune while you tap")); g = el("div", "ck-subt"); Object.keys(N.tunes).forEach(function (id) { var b = chip(N.tunes[id][0], function () { set.tune = id; note = 0; paint(); if (id !== "off" && !/^(bell|marimba|harp|piano|flute|bubble|pop|drop|meow|coin|mine)$/.test(look.snd)) toast("Tunes sound best with a musical sound, such as Harp, Marimba or Little bell."); }); b.setAttribute("aria-pressed", set.tune === id); g.appendChild(b); }); body.appendChild(g);
		var l = el("div", "ck-line", "<span class=\"ck-lab\" style=\"flex:0 0 5em;margin:0\">Pitch</span>"), i = el("input"); i.type = "range"; i.min = -12; i.max = 12; i.step = 1; i.value = set.pitch; i.setAttribute("aria-label", "Pitch"); i.oninput = function () { set.pitch = +i.value; try1(); }; l.appendChild(i); body.appendChild(l);
		l = el("div", "ck-line", "<span class=\"ck-lab\" style=\"flex:0 0 5em;margin:0\">Volume</span>"); var v = el("input"); v.type = "range"; v.min = 0; v.max = 1; v.step = 0.05; v.value = set.snd ? set.vol : 0; v.setAttribute("aria-label", "Volume"); v.oninput = function () { set.vol = +v.value; set.snd = set.vol > 0 ? 1 : 0; N.volume(set.vol); quick(); }; v.onchange = try1; l.appendChild(v); body.appendChild(l);
		if (navigator.mediaDevices && window.MediaRecorder) { body.appendChild(el("span", "ck-lab", "Your own sound")); l = el("div", "ck-line"); var b = chip(rec ? "■ Stop" : "● Record (1.5 seconds)", record, rec ? "ck-c--go" : ""); l.appendChild(b); if (N.hasMine()) l.appendChild(chip("Delete it", function () { N.setMine(null); try { localStorage.removeItem("mes-clicker:mine"); } catch (e) { /* off */ } if (look.snd === "mine") look.snd = "pop"; paint(); })); body.appendChild(l); body.appendChild(el("p", "ck-sub", "Pop your lips, click a pen, say \"boop\". The recording stays in this browser and is never sent anywhere.")); }
	}
	function record() {
		if (rec) { try { rec.stop(); } catch (e) { /* stopped */ } return; }
		navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false } }).then(function (st) { var ch = []; rec = new MediaRecorder(st); rec.ondataavailable = function (e) { if (e.data.size) ch.push(e.data); }; rec.onstop = function () { var b = new Blob(ch, { type: rec.mimeType }); rec = null; st.getTracks().forEach(function (t) { t.stop(); }); b.arrayBuffer().then(function (buf) { return N.setMine(buf).then(function (ok) { if (!ok) { toast("Nothing was heard. Try again, a little louder."); paint(); return; } var f = new FileReader(); f.onload = function () { try { localStorage.setItem("mes-clicker:mine", f.result); } catch (e) { /* full: works until the page closes */ } }; f.readAsDataURL(b); change(function (L) { L.snd = "mine"; }); try1(); }); }); }; rec.start(); paint(); setTimeout(function () { if (rec) try { rec.stop(); } catch (e) { /* stopped */ } }, 1900); }, function () { toast("The microphone is not allowed here."); });
	}

	/* ---- goals and party ---- */
	function goals() {
		var head = el("p", "ck-sub"); body.appendChild(head); var L = C.GOALS.slice(), n = C.goalsDone(s); L.sort(function (a, b) { var x = s.goals[a.id] ? 2 : 0, y = s.goals[b.id] ? 2 : 0; return x !== y ? x - y : x ? 0 : b.f(s) / b.to - a.f(s) / a.to; });
		var it = L.map(function (g) { var d = !!s.goals[g.id], e = el("div", "ck-goal" + (d ? " done" : ""), A.STAR + "<div><b>" + esc(g.name) + "</b><small>" + esc(g.text) + "</small></div><span></span>" + (d ? "" : "<u></u>")); body.appendChild(e); return [e, g, e.querySelector("span"), d]; }); setText(head, n + " of " + C.GOALS.length + " done: everything makes " + n + "% more.");
		rows.goals = function () { it.forEach(function (r) { if (r[3]) return setText(r[2], "Done"); var v = r[1].f(s); setText(r[2], r[1].to > 1 ? fmt(Math.min(v, r[1].to)) + " / " + fmt(r[1].to) : ""); r[0].style.setProperty("--p", Math.min(1, v / r[1].to).toFixed(3)); }); };
	}
	function partyTab() {
		var b = el("div", "ck-big", A.GOLD + '<h3>Big party</h3><p>Everybody celebrates, and you start again with no sprinkles, helpers or upgrades. You keep your goals and your style, and you get golden sprinkles: each one makes everything ' + (s.perks.gold ? 3 : 2) + '% better for good.</p><p>You have <b class="ck-goldn" data-g></b>.</p><p data-w></p>'), go = chip("", function () { ask(); }, "ck-c--go"); b.appendChild(go); body.appendChild(b); body.appendChild(el("span", "ck-lab", "Party shop: yours for good"));
		var ps = C.PERKS.map(function (p) { var e = el("button", "ck-row", "<span>" + A.GOLD + "</span><span><b>" + esc(p.name) + "</b><small>" + esc(p.text) + "</small><strong></strong></span>"); e.type = "button"; e.onclick = function () { if (s.perks[p.id]) return; if (C.buyPerk(s, p.id)) { N.fx("up"); paint(); save(); } else { N.fx("no"); toast("That costs " + p.cost + " golden sprinkles. You have " + C.comma(s.gold) + "."); } }; body.appendChild(e); return [e, p, e.querySelector("strong")]; });
		body.appendChild(el("span", "ck-lab", "Your numbers")); var st = el("div", "ck-stat"); body.appendChild(st);
		rows.party = function () {
			var g = C.partyGain(s); setText(b.querySelector("[data-g]"), plural(s.gold, "golden sprinkle")); setText(b.querySelector("[data-w]"), g ? "A party now gives " + plural(g, "golden sprinkle") + ". The next one comes at " + fmt(C.nextGold(s)) + " sprinkles made in all." : "The first one comes at " + fmt(C.nextGold(s)) + " sprinkles made in all. You are at " + fmt(s.all) + "."); setText(go, g ? "Throw a party: +" + C.comma(g) : "Not yet"); go.disabled = !g;
			ps.forEach(function (r) { var own = !!s.perks[r[1].id]; r[0].classList.toggle("can", own || s.gold >= r[1].cost); setText(r[2], own ? "✓ Yours" : plural(r[1].cost, "golden sprinkle")); });
			var h = [["Sprinkles in all", fmt(s.all)], ["Since the last party", fmt(s.run)], ["Taps", C.comma(s.taps)], ["One tap makes", fmt(C.tapValue(s), true)], ["Helpers", C.comma(C.count(s))], ["Lucky stars", C.comma(s.stars)], ["Parties", C.comma(s.parties)], ["Best Rush", C.comma(s.rush)], ["Time played", span(s.play)]].map(function (r) { return "<span>" + r[0] + "</span><b>" + esc(r[1]) + "</b>"; }).join(""); if (st.__h !== h) { st.__h = h; st.innerHTML = h; }
		};
	}
	function ask() { var g = C.partyGain(s); if (!g) return; win("Throw the party?", function (b) { b.appendChild(el("p", "", "You get <b>" + plural(g, "golden sprinkle") + "</b>. Your " + fmt(s.n) + " sprinkles, " + plural(C.count(s), "helper") + " and all upgrades start again from nothing.")); var r = el("div", "ck-bs"); r.appendChild(chip("Party!", function () { C.party(s); close(); N.fx("party"); for (var i = 0; i < 5; i++) burst(W * (0.2 + 0.15 * i), H * 0.4, 30, 1.7); news(A.GOLD, "What a party!", "+" + plural(g, "golden sprinkle")); shownN = 0; save(); tab("party"); }, "ck-c--go")); r.appendChild(chip("Not now", close)); b.appendChild(r); }); }

	/* ---------- buttons on the picture ---------- */
	function quick() { $("ck-snd").innerHTML = set.snd ? IC.on : IC.off; $("ck-snd").setAttribute("aria-pressed", !!set.snd); $("ck-safe").innerHTML = IC.save; $("ck-set").innerHTML = IC.set; }
	function mute() { set.snd = set.snd ? 0 : 1; if (set.snd && !set.vol) set.vol = 0.8; N.volume(set.snd ? set.vol : 0); quick(); if (set.snd) try1(); }
	$("ck-snd").onclick = mute; $("ck-rushb").onclick = function () { rushMenu(); };
	var park = el("div"); park.hidden = true; root.appendChild(park);
	$("ck-safe").onclick = function () {
		save(); win("Keep your game safe", function (b) {
			b.appendChild(el("p", "", lost ? "This browser is not keeping the game by itself, so please use one of these." : "The game is saved in this browser by itself. To keep it if the browser is cleared, or to go on with it on another device, use one of these.")); if (!park.firstChild) { var box = el("div"); park.appendChild(box); bk = GK.backup(box, { app: "clicker", name: "MES Clicker", folder: "Clicker", file: "my-clicker", ext: "mesclick", code: 1, toast: toast, text: function () { save(); return text(); }, restore: restore }); } b.appendChild(park.firstChild);
			b.appendChild(el("p", "", "")); var r = el("div", "ck-bs"); r.appendChild(chip("Start all over", function () { win("Delete this game?", function (d) { d.appendChild(el("p", "", "Everything goes back to zero, your golden sprinkles and goals too. Your looks stay. This cannot be undone.")); var q = el("div", "ck-bs"); q.appendChild(chip("Keep my game", close, "ck-c--go")); q.appendChild(chip("Delete it", function () { var rv = s.rev; s = C.fresh(Date.now()); s.rev = rv; set.tips = {}; shownN = 0; save(); close(); fresh(); })); d.appendChild(q); }); })); b.appendChild(r);
		}, false, function () { var g = ov.querySelector(".gk") || document.querySelector("#ck .ck-win .gk"); if (g) park.appendChild(g); });
	};
	function restore(t) { var o = C.unpack(t); if (!o) return false; var a = C.clean(o.s, Date.now()); if (s.all > a.all && s.all > 1000 && !confirm("The game you have here is further along (" + C.fmt(s.all) + " sprinkles in all) than the one you are opening (" + C.fmt(a.all) + "). Open it anyway?")) return "Your game here was kept."; var rv = Math.max(s.rev, a.rev); open(o, Date.now()); s.rev = rv; shownN = s.n; setTimeout(function () { away(); fresh(); save(); }, 0); return "Your game is back: " + C.fmt(a.all) + " sprinkles in all."; }
	/* the window with the save parts is emptied by close(): move the parts out first */
	$("ck-set").onclick = function () { win("Settings", function (b) { var l = el("div", "ck-line"); [["calm", "Less movement"]].forEach(function (q) { var a = el("label"), i = el("input"); i.type = "checkbox"; i.checked = !!set[q[0]]; i.onchange = function () { set[q[0]] = i.checked ? 1 : 0; bits = []; rain = []; layout(); }; a.appendChild(i); a.appendChild(document.createTextNode(q[1])); l.appendChild(a); }); b.appendChild(l); b.appendChild(el("span", "ck-lab", "Big numbers")); l = el("div", "ck-subt"); [["", "1.23 million"], ["short", "1.23 M"], ["sci", "1.23 × 10^6"]].forEach(function (q) { var x = chip(q[1], function () { set.fmt = q[0]; [].forEach.call(l.children, function (y) { y.setAttribute("aria-pressed", y === x); }); paint(); }); x.setAttribute("aria-pressed", set.fmt === q[0]); l.appendChild(x); }); b.appendChild(l); b.appendChild(el("p", "ck-sub", "Keys: <kbd>Space</kbd> tap, <kbd>1</kbd>-<kbd>9</kbd> hire, <kbd>S</kbd> star, <kbd>R</kbd> Rush, <kbd>M</kbd> sound, <kbd>F</kbd> Fill window.")); }); };

	/* ---------- the 60 second Rush ---------- */
	var rush = null, last60 = null;
	function rushMenu() {
		if (rush) return; var d = C.utcDate(Date.now()); win("60 second Rush", function (b) { b.appendChild(el("p", "", "Start with nothing and make as many sprinkles as you can in one minute. Tap, then hire helpers early: they pay back all the way to the end. Your long game waits meanwhile and is not touched.")); var m = el("div", "ck-modes"); [["Today's Rush", "Same stars for everybody today. Has its own leaderboard.", d], ["Free Rush", "A new one each time, for the all-time leaderboard.", ""]].forEach(function (q) { var x = el("button", "", "<b>" + esc(q[0]) + "</b>" + esc(q[1])); x.type = "button"; x.onclick = function () { close(); rushGo(q[2]); }; m.appendChild(x); }); b.appendChild(m); if (s.rush) b.appendChild(el("p", "ck-sub", "Your best so far: <b>" + C.comma(s.rush) + "</b>")); });
	}
	function rushGo(date) { save(); starHide(); $("ck-star").hidden = true; bits = []; floats = []; rain = []; rush = { g: C.rushNew(date ? C.dailySeed(date) : "f" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7)), date: date, list: [], t0: performance.now() + 3000, wait: 3, seen: -1 }; stage.classList.add("is-rush"); layout(); paint(); N.fx("count"); }
	function rnow() { return Math.floor(performance.now() - rush.t0); }
	function act(c) { var g = rush.g, t = Math.min(C.R_MS - 1, rnow()), d = Math.max(0, t - g.t), r = C.rushAct(g, d, c); if (r) { var i = rush.list, o = rush.lastT || 0; i.push([g.t - o, c]); rush.lastT = g.t; } return r; }
	function rushStep() {
		var t = rnow(), g = rush.g; if (t < 0) { var n = Math.ceil(-t / 1000); if (n !== rush.wait) { rush.wait = n; N.fx("count"); } return; } if (rush.wait) { rush.wait = 0; N.fx("go"); floaty(cxp, cyp - R, "Go!", true); }
		C.rushTo(g, t); var i = C.rushStar(g), e = $("ck-star"); if (i >= 0 && i !== rush.seen) { rush.seen = i; place(0.16 + g.stars[i][2] / 1000 * 0.68, 0.36 + g.stars[i][3] / 1000 * 0.38); e.hidden = false; } else if (i < 0 && !e.hidden) e.hidden = true; if (g.over) rushEnd();
	}
	function rushShop() {
		var t = el("div", "ck-time", "<i></i>"); body.appendChild(t); rows.bar = t.firstChild; rows.left = el("div", "ck-amt"); rows.left.appendChild(el("span", "")); rows.left.appendChild(chip("Stop", function () { rush = null; done60(); })); body.appendChild(rows.left);
		rows.r = [7, 1, 2, 3, 4, 5, 6].map(function (c) { var h = c < 7 ? C.HELPERS[c - 1] : null, b = el("button", "ck-row", "<span>" + (h ? A.HI[h.id] : A.GOLD) + "</span><span><b>" + (h ? h.name : "Bigger tap") + "</b><small>" + (h ? C.comma(C.RH[c - 1][2]) + " a second" : "Each tap makes 1 more") + "</small><strong></strong></span><i class=\"own\"></i>"); b.type = "button"; b.addEventListener("pointerdown", function (e) { if (e.pointerType !== "mouse") { e.preventDefault(); b.__t = 1; rbuy(c); } }); b.onclick = function () { if (b.__t) { b.__t = 0; return; } rbuy(c); }; body.appendChild(b); return [b, c, b.querySelector("strong"), b.querySelector(".own")]; });
	}
	function rbuy(c) { if (!rush || rush.wait || rush.g.over) return; if (act(c)) { N.fx("buy"); rushSlow(); } else N.fx("no"); }
	function rushSlow() { var g = rush.g; rows.bar.style.transform = "scaleX(" + (1 - g.t / C.R_MS).toFixed(4) + ")"; setText(rows.left.firstChild, rush.wait ? "Starts in " + rush.wait + "…" : Math.ceil((C.R_MS - g.t) / 1000) + " seconds left"); rows.r.forEach(function (r) { var p = C.rushCost(g, r[1]); r[0].classList.toggle("can", g.m >= p * 1000); r[0].style.setProperty("--p", Math.min(1, g.m / p / 1000).toFixed(3)); setText(r[2], C.fmt(p)); setText(r[3], String(r[1] === 7 ? g.tap : g.own[r[1] - 1] || "")); }); }
	function done60() { stage.classList.remove("is-rush"); $("ck-star").hidden = true; last = Date.now(); layout(); paint(); }
	function rushEnd() {
		var R0 = rush, g = R0.g, sc = C.rushScore(g), best = sc > s.rush, recd = C.rushRecord(g, R0.list, R0.date); rush = null; last60 = recd; s.rush = Math.max(s.rush, sc); s.rushes++; N.fx("end"); done60(); save();
		win(best ? "A new best!" : "Time is up!", function (b) {
			b.appendChild(el("div", "ck-score", C.comma(sc))); b.appendChild(el("p", "", "sprinkles with " + plural(g.taps, "tap") + (R0.date ? " in today's Rush." : ".") + (best ? "" : " Your best is " + C.comma(s.rush) + "."))); var r = el("div", "ck-bs"), h = el("div");
			r.appendChild(chip("↻ Again", function () { close(); rushGo(R0.date); }, "ck-c--go")); r.appendChild(chip("Save to the Hive leaderboard", function () { kit.saveBox(h, recd); })); if (window.MESScoreShare) r.appendChild(chip(esc(MESScoreShare.label()), function () { share(recd); })); r.appendChild(chip("Leaderboard", function () { close(); lbKey = R0.date ? "d" : "r"; page("lb"); })); b.appendChild(r); b.appendChild(h);
		});
	}
	function share(r) { var im = A.make(look, 480), v = A.thumb(look, 480); im = null; MESScoreShare.open({ game: "clicker", name: "MES Clicker", accent: "#d6246a", icon: "/img/clicker-logo.png", tag: "clicker", url: SITE, title: C.comma(r.sc), sub: "60 second Rush" + (r.d ? ", " + r.d : ""), stats: [["Taps", C.comma(r.n)], ["Taps a second", (r.n / 60).toFixed(1)]], text: "I made " + C.comma(r.sc) + " sprinkles in 60 seconds in MES Clicker!", board: { w: 480, h: 480, draw: function (c) { A.background(c, look, 480, 480, 2, 240, 240); c.drawImage(v, 30, 30, 420, 420); } } }); }

	/* ---------- keyboard ---------- */
	document.addEventListener("keydown", function (e) {
		if (e.ctrlKey || e.metaKey || e.altKey || $("ck-p-play").hidden || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable) return; var full = view.classList.contains("mes-pfill"), inside = view.contains(e.target); if (!full && !inside) return;
		if (e.key === "Escape" && !ov.hidden) { e.preventDefault(); e.stopPropagation(); close(); return; } if (!ov.hidden) return; var bt = e.target.closest("button"), k = e.key.toLowerCase();
		if ((k === " " || k === "enter") && !bt) { e.preventDefault(); if (e.repeat) return; down = 1; ptr.touch = true; tapAt(cxp + (Math.random() - 0.5) * R * 0.7, cyp - R * 0.2 + (Math.random() - 0.5) * R * 0.5); return; }
		if (e.repeat) return; if (/^[1-9]$/.test(k)) { if (rush) { if (k <= "7") rbuy(+k === 1 ? 7 : +k - 1); } else hire(+k - 1); } else if (k === "s") catchStar(); else if (k === "m") mute(); else if (k === "r") rushMenu(); else return; e.preventDefault();
	}, true);
	document.addEventListener("keyup", function (e) { if (e.key === " " || e.key === "Enter") down = Object.keys(held).length ? 1 : 0; });

	/* ---------- page tabs, leaderboard ---------- */
	var kit = GK.make({ game: "clicker", name: "MES Clicker", lib: C, toast: toast, desc: function (r) { return "Save a Clicker Rush (" + C.comma(r.sc) + " sprinkles)"; } }), lbKey = "d";
	function page(k) { [].forEach.call(root.querySelectorAll(".ck-tab"), function (b) { var on = b.getAttribute("data-t") === k; b.setAttribute("aria-selected", on); b.tabIndex = on ? 0 : -1; }); if (k === "lb" && view.classList.contains("mes-pfill") && view.__mesPanel) view.__mesPanel.fill.click(); $("ck-p-play").hidden = k !== "play"; $("ck-p-lb").hidden = k !== "lb"; if (k === "lb") lb(); else layout(); }
	root.querySelector(".ck-tabs").addEventListener("click", function (e) { var b = e.target.closest("[data-t]"); if (b) page(b.getAttribute("data-t")); }); root.querySelector(".ck-tabs").addEventListener("keydown", function (e) { if (e.key === "ArrowLeft" || e.key === "ArrowRight") { var k = $("ck-p-play").hidden ? "play" : "lb"; page(k); root.querySelector('.ck-tab[data-t="' + k + '"]').focus(); } });
	function lb() { [].forEach.call($("ck-lbk").children, function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-v") === lbKey); }); var d = C.utcDate(Date.now()); setText($("ck-lbnote"), lbKey === "d" ? "Most sprinkles in today's Rush (" + d + ", UTC)." : "Most sprinkles in any free Rush."); kit.login($("ck-login"), lb); kit.board($("ck-lb"), lbKey === "d" ? "d:" + d : "r", [["Sprinkles", function (x) { return "<b>" + C.comma(x.sc) + "</b>"; }], ["Taps", function (x) { return C.comma(x.n | 0); }]], "Nobody yet. Play a 60 second Rush, save it to Hive, and be the first."); }
	$("ck-lbk").addEventListener("click", function (e) { var b = e.target.closest("[data-v]"); if (b) { lbKey = b.getAttribute("data-v"); lb(); } }); $("ck-lbref").onclick = lb;

	/* ---------- start ---------- */
	try { var mn = localStorage.getItem("mes-clicker:mine"); if (mn) window.addEventListener("pointerdown", function f() { window.removeEventListener("pointerdown", f, true); fetch(mn).then(function (r) { return r.arrayBuffer(); }).then(function (b) { return N.setMine(b); }).catch(function () { /* the recording is gone: the pop sound plays instead */ }); }, true); } catch (e) { /* off */ }
	document.documentElement.classList.add("ck-gaming"); if (s.t && C.count(s)) away(); shownN = s.n; fresh();
	(function wait(n) { if (window.MESPanel) { if (!view.__mesPanel) window.MESPanel.add(view, { bar: $("ck-vbar"), title: "MES Clicker", onChange: function () { setTimeout(layout, 40); } }); } else if (n < 200) setTimeout(function () { wait(n + 1); }, 50); })(0);
	if (/[?&]rush=1/.test(location.search)) rushMenu();
	requestAnimationFrame(loop);
	window.MESClickDebug = { C: C, A: A, get s() { return s; }, set s(v) { s = v; shownN = s.n; fresh(); }, get look() { return look; }, set look(v) { look = A.fix(v); newArt(); paint(); }, set: set, get rush() { return rush; }, tab: tab, sub: function (k) { sub = k; tab("style"); }, tap: function () { tapAt(cxp, cyp); }, frame: frame, run: function (sec) { for (var i = 0; i < sec * 60; i++) frame(1 / 60); }, save: save, away: away, slow: slow, rushGo: rushGo, layout: layout, star: function () { star.wait = 0; starStep(0.01); }, close: close, page: page };
})();
