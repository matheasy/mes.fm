/* MES Projectile Motion Simulator (mes.fm/projectile-motion-simulator). Maths = MESProj (lib.js), page helpers = MESKit (school-physics-kit). */
(function () {
	"use strict";
	var P = window.MESProj, K = window.MESKit, root = document.getElementById("pj"); if (!P || !root) return;
	var $ = K.$, sig = K.sig, DEG = Math.PI / 180;
	var DEF = { v: 20, a: 45, h: 1.5, w: "earth", air: true, th: "football", g: 9.81, rho: 1.225, m: 1, d: 0.1, cd: 0.47, vec: true, tgt: false, tx: 25, ty: 0, graph: "y" };
	var st = K.store("mes-projectile:v1", DEF, ["v", "a", "h", "w", "air", "th", "g", "rho", "m", "d", "cd", "tgt", "tx", "ty"]), S = st.S;
	S.v = K.clamp(S.v, 0.1, 2000); S.a = K.clamp(S.a, -90, 90); S.h = K.clamp(S.h, 0, 10000); S.g = K.clamp(S.g, 0.01, 500); S.rho = K.clamp(S.rho, 0, 1000); S.m = K.clamp(S.m, 1e-4, 1e5); S.d = K.clamp(S.d, 0.001, 20); S.cd = K.clamp(S.cd, 0, 5); S.tx = K.clamp(S.tx, 0.5, 1e6); S.ty = K.clamp(S.ty, 0, 1e5);
	var old = [], t = 0, playing = false, fly, vac, view = null, frozen = false, best = null, hits = [];
	function world() { var w = P.by(P.WORLDS, S.w); return w.id === "custom" ? { id: "custom", name: "your planet", g: S.g, rho: S.rho, sky: w.sky, ground: w.ground } : w; }
	function thing() { var o = P.by(P.THINGS, S.th); return o.id === "custom" ? { id: "custom", name: "your ball", m: S.m, d: S.d, cd: S.cd, col: o.col } : o; }
	function kNow() { var w = world(), o = thing(); return S.air ? P.dragK({ rho: w.rho, cd: o.cd, d: o.d, m: o.m }) : 0; }
	function setup() { return { v: S.v, deg: S.a, g: world().g, h: S.h, k: kNow() }; }
	function solve() { fly = P.fly(setup()); vac = kNow() ? P.fly({ v: S.v, deg: S.a, g: world().g, h: S.h, k: 0 }) : fly; }

	/* ---------- picture ---------- */
	var cv = $("pj-c"), wrap = $("pj-wrap"), geo = {};
	function fit(w, h) {
		var x1 = Math.max(fly.R, S.tgt ? S.tx : 0, vac.R < fly.R * 3 ? vac.R : fly.R * 1.6, 0.5), y1 = Math.max(fly.H, vac.H < fly.H * 2.2 ? vac.H : fly.H * 1.4, S.tgt ? S.ty : 0, 0.5);
		old.forEach(function (o) { x1 = Math.max(x1, o.R); y1 = Math.max(y1, o.H); });
		var L = Math.max(46, w * 0.08), R = 26, T = 58, B = 46, s = Math.min((w - L - R) / x1, (h - T - B) / y1), up = arrowPx(w, h) * Math.min(S.v / vScale(), 1.25) * Math.sin(Math.max(0, S.a) * DEG) + 64;
		if (S.h > 0) s = Math.min(s, Math.max((h - B - up) / S.h, (h - B) * 0.25 / S.h));   // room for the aiming arrow above a high platform
		return { s: s, L: L, B: B, w: w, h: h };
	}
	function X(x) { return view.L + x * view.s; } function Y(y) { return view.h - view.B - y * view.s; }
	function vScale() { var m = K.niceStep(S.v, 1); if (m < S.v) m *= m < S.v / 2 ? 5 : 2; return Math.max(m, 1); }
	var arrowMax = 0;
	function arrowPx(w, h) { return Math.min(w, h) * 0.42; }
	function draw(x, w, h, C) {
		if (!view || !frozen || view.w !== w || view.h !== h) view = fit(w, h);
		if (!frozen) arrowMax = vScale();
		var W = world(), dk = C.dark ? 2 : 0, gy = Y(0), gr = x.createLinearGradient(0, 0, 0, gy); gr.addColorStop(0, W.sky[dk]); gr.addColorStop(1, W.sky[dk + 1]); x.fillStyle = gr; x.fillRect(0, 0, w, h);
		if (C.dark) { x.fillStyle = "rgba(255,255,255,0.5)"; for (var q = 0; q < 40; q++) x.fillRect((q * 197.3) % w, (q * 89.7) % (gy * 0.8 || 1), 1.4, 1.4); }
		x.fillStyle = W.ground[C.dark ? 1 : 0]; x.fillRect(0, gy, w, h - gy);
		/* scale: ground and height marks */
		var gx = C.dark ? "rgba(255,255,255,0.13)" : "rgba(30,50,80,0.13)", ink = C.dark ? "#f2f5fa" : "#17202b";
		K.ticks(0, (w - view.L) / view.s, w < 520 ? 5 : 9).forEach(function (v) { K.line(x, X(v), gy, X(v), 0, gx, 1); K.text(x, sig(v) + (v ? "" : " m"), X(v), gy + 14, 12, C.dark ? "#fff" : "#10161d", "center", 600); });
		K.ticks(0, gy / view.s, h < 380 ? 4 : 6).forEach(function (v) { if (v <= 0) return; K.line(x, X(0), Y(v), w, Y(v), gx, 1); K.text(x, sig(v), X(0) - 24, Y(v), 12, ink, "right", 600); });
		/* platform */
		var px = X(0), py = Y(S.h); if (S.h > 0) { x.fillStyle = C.dark ? "#5b6675" : "#8a94a3"; x.fillRect(px - 20, py + 5, 26, Math.max(0, gy - py - 5)); x.fillStyle = C.dark ? "#8d99a9" : "#5c6675"; x.fillRect(px - 23, py + 4, 32, 5); }
		geo.plat = { x: px - 8, y: py + 14 };
		/* older paths */
		old.forEach(function (o, i) { path(x, o.pts, C.mut, 1.5, [2, 5]); });
		var kk = kNow(); if (kk > 0) { path(x, vac.pts, C.dark ? "#cfd8e6" : "#4c5a6b", 1.8, [7, 6]); if (X(vac.R) < w - 60 && X(vac.R) - X(fly.R) > 70) K.tag(x, "no air", X(vac.R), Y(0) - 14, C.dark ? "#cfd8e6" : "#4c5a6b", C, "center", 12); }
		/* target */
		if (S.tgt) { var tx = X(S.tx), ty = Y(S.ty); if (S.ty > 0) K.line(x, tx, ty, tx, gy, C.red, 2, [4, 4]); K.dot(x, tx, ty, 11, C.red, "#fff"); K.dot(x, tx, ty, 6, "#fff"); K.dot(x, tx, ty, 2.8, C.red); K.tag(x, "target " + sig(S.tx) + " m" + (S.ty > 0 ? ", " + sig(S.ty) + " m up" : ""), tx, ty - 26, C.red, C, "center", 12); geo.tgt = { x: tx, y: ty }; } else geo.tgt = null;
		path(x, fly.pts, C.blue, 3);
		/* top and landing marks */
		if (fly.tH > 0 && fly.H - S.h > 12 / view.s) { K.line(x, X(fly.xH), Y(fly.H), X(fly.xH), gy, C.purple, 1.3, [3, 4]); K.tag(x, "top " + sig(fly.H) + " m", X(fly.xH), Y(fly.H) - 15, C.purple, C, "center", 12); }
		K.dot(x, X(fly.R), gy, 4.5, C.blue, "#fff"); K.tag(x, sig(fly.R) + " m", X(fly.R), gy - 15 - (kk > 0 && Math.abs(X(vac.R) - X(fly.R)) < 60 ? 18 : 0), C.blue, C, "center", 12.5);
		/* the ball now */
		var p = fly.at(t), bx = X(p.x), by = Y(p.y), o = thing(), r = K.clamp(o.d * view.s / 2, 6, 40), show = t > 0;
		if (show) {
			if (S.vec) { var ks = arrowPx(w, h) * 0.55 / Math.max(arrowMax, 1), ax = p.vx * ks, ay = -p.vy * ks; K.arrow(x, bx, by, bx + ax, by, C.orange, 2, 8); K.arrow(x, bx, by, bx, by + ay, C.orange, 2, 8); K.arrow(x, bx, by, bx + ax, by + ay, C.red, 3);
				if (Math.abs(ax) > 26) K.tag(x, "vₓ " + sig(p.vx, 3), bx + ax + 6, by, C.orange, C, "left", 11.5); if (Math.abs(ay) > 22) K.tag(x, "vᵧ " + sig(p.vy, 3), bx, by + ay + (ay > 0 ? 12 : -12), C.orange, C, "center", 11.5);
				if (kk > 0) { var ad = Math.hypot(p.ax, p.ay + W.g), gk = 46 / W.g; K.arrow(x, bx, by, bx, by + 46, C.green, 2.4, 8); if (ad * gk > 4) { var q2 = Math.min(1, 90 / (ad * gk)); K.arrow(x, bx, by, bx + p.ax * gk * q2, by - (p.ay + W.g) * gk * q2, C.purple, 2.4, 8); } } }
			ball(x, bx, by, r, o);
		} else ball(x, px, py - 2, Math.min(r, 14), o);
		/* aiming arrow */
		var len = arrowPx(w, h) * Math.min(S.v / arrowMax, 1.25), tx2 = px + len * Math.cos(S.a * DEG), ty2 = py - len * Math.sin(S.a * DEG);
		x.globalAlpha = show && playing ? 0.35 : 1; K.line(x, px, py, px + 60, py, C.dark ? "#cfd8e6" : "#4c5a6b", 1, [3, 3]); x.beginPath(); x.arc(px, py, 34, -Math.max(0, S.a) * DEG, -Math.min(0, S.a) * DEG); x.strokeStyle = C.red; x.lineWidth = 1.5; x.stroke();
		K.arrow(x, px, py, tx2, ty2, C.red, 4, 15); K.handle(x, tx2, ty2, C.red, C, drag === "aim"); K.tag(x, sig(S.v) + " m/s at " + sig(S.a) + "°", tx2 + 16, ty2 - 4, C.red, C, "left", 13); x.globalAlpha = 1; geo.aim = { x: tx2, y: ty2 }; geo.org = { x: px, y: py };
		if (S.vec && show && kk > 0 && w > 560) { K.tag(x, "■ gravity", w - 12, 58, C.green, C, "right", 12); K.tag(x, "■ drag", w - 12, 78, C.purple, C, "right", 12); K.tag(x, "■ velocity", w - 12, 98, C.red, C, "right", 12); }
	}
	function path(x, pts, col, wd, dash) { x.beginPath(); var st2 = Math.max(1, Math.floor(pts.length / 700)); for (var i = 0; i < pts.length; i += st2) { if (i) x.lineTo(X(pts[i].x), Y(pts[i].y)); else x.moveTo(X(pts[i].x), Y(pts[i].y)); } var e = pts[pts.length - 1]; x.lineTo(X(e.x), Y(e.y)); x.strokeStyle = col; x.lineWidth = wd; x.setLineDash(dash || []); x.lineJoin = "round"; x.stroke(); x.setLineDash([]); }
	function ball(x, a, b, r, o) { x.beginPath(); x.arc(a, b, r, 0, 7); x.fillStyle = o.col; x.fill(); x.strokeStyle = "#1b222c"; x.lineWidth = 1.5; x.stroke(); x.beginPath(); x.arc(a - r * 0.3, b - r * 0.3, r * 0.3, 0, 7); x.fillStyle = "rgba(255,255,255,0.55)"; x.fill(); }
	var stage = K.stage(cv, { aspect: 1.9, aspectS: 1.05, draw: draw }), drag = null;

	K.pointer(cv, {
		hit: function (p) { if (!geo.aim) return null; var R = p.touch ? 34 : 18, D = function (q) { return q ? Math.hypot(p.x - q.x, p.y - q.y) : 1e9; };
			var a = D(geo.aim), b = D(geo.tgt), c = D(geo.plat); if (a < R && a <= b) return { k: "aim" }; if (b < R + 4) return { k: "tgt" }; if (c < R) return { k: "plat", cursor: "ns-resize" };
			if (view && Math.abs(p.y - Y(fly.at(t).y)) < R && t > 0 && Math.abs(p.x - X(fly.at(t).x)) < R) return { k: "ball" }; return null; },
		down: function (h) { drag = h.k; frozen = true; playing = false; paintGo(); $("pj-hint").hidden = true; stage.ask(); },
		move: function (h, p) {
			if (h.k === "aim") { var dx = p.x - geo.org.x, dy = geo.org.y - p.y, L = Math.hypot(dx, dy); if (L < 6) return; var a = Math.atan2(dy, dx) / DEG; a = K.clamp(a > 90 ? 90 : a < -90 ? -90 : a, S.h > 0 ? -90 : 0, 90); S.a = Math.round(a * 2) / 2; var sv = arrowMax / arrowPx(stage.w, stage.h) * L, q = K.niceStep(arrowMax, 100); S.v = K.clamp(+(Math.round(sv / q) * q).toPrecision(6), q, arrowMax * 1.25); }
			else if (h.k === "tgt") { var q2 = K.niceStep(40 / view.s, 40) || 0.1; S.tx = Math.max(q2, +(Math.round((p.x - view.L) / view.s / q2) * q2).toPrecision(6)); S.ty = Math.max(0, +(Math.round((view.h - view.B - p.y) / view.s / q2) * q2).toPrecision(6)); if (S.ty * view.s < 10) S.ty = 0; }
			else if (h.k === "plat") { var q3 = K.niceStep(40 / view.s, 40) || 0.1; S.h = Math.max(0, +(Math.round((view.h - view.B - p.y + 12) / view.s / q3) * q3).toPrecision(6)); }
			else if (h.k === "ball") { var bi = 0, bd = 1e9; fly.pts.forEach(function (o) { var d = Math.hypot(X(o.x) - p.x, Y(o.y) - p.y); if (d < bd) { bd = d; bi = o.t; } }); t = bi; paintT(); stage.ask(); return; }
			changed(true);
		},
		up: function (h) { drag = null; frozen = false; if (h.k !== "ball") changed(); else stage.ask(); }
	});
	cv.addEventListener("keydown", function (e) { var s = e.shiftKey ? 5 : 1; if (e.key === "ArrowLeft") S.a = Math.min(90, S.a + s); else if (e.key === "ArrowRight") S.a = Math.max(S.h > 0 ? -90 : 0, S.a - s); else if (e.key === "ArrowUp") S.v = Math.min(2000, S.v + s); else if (e.key === "ArrowDown") S.v = Math.max(1, S.v - s); else if (e.key === " ") { e.preventDefault(); go(); return; } else return; e.preventDefault(); changed(); });

	/* ---------- playing ---------- */
	var loop = K.loop(function (dt) { if (!playing) { loop.stop(); return; } step(dt); });
	function step(dt) { t = Math.min(fly.T, t + dt * +$("pj-sp").value); if (t >= fly.T) { playing = false; paintGo(); } paintT(); stage.draw(); }
	function go() { if (playing) { playing = false; paintGo(); return; } if (t >= fly.T || t === 0) { t = 0; } playing = true; loop.start(); paintGo(); }
	function paintGo() { $("pj-go").textContent = playing ? "❚❚ Pause" : t > 0 && t < fly.T ? "▶ Go on" : "▶ Throw"; }
	function paintT() { $("pj-t").value = Math.round(1000 * t / fly.T); $("pj-to").textContent = sig(t, 3) + " s"; graph(); }
	$("pj-go").addEventListener("click", function () { $("pj-hint").hidden = true; if (!playing && (t >= fly.T || t === 0)) remember(); go(); });
	$("pj-t").addEventListener("input", function () { playing = false; t = fly.T * this.value / 1000; paintGo(); paintT(); stage.ask(); });
	$("pj-clr").addEventListener("click", function () { old = []; stage.ask(); K.toast("Old paths cleared"); });
	var lastKey = ""; function remember() { var key = JSON.stringify(setup()); if (key === lastKey) return; lastKey = key; old.push({ pts: fly.pts, R: fly.R, H: fly.H, key: key }); if (old.length > 6) old.shift(); }

	/* ---------- numbers ---------- */
	function changed(dragging) {
		var part = fly ? t / fly.T : 0; solve(); if (t > 0 && !playing) t = part * fly.T; else if (t > fly.T) t = fly.T;
		if (S.h === 0 && S.a < 0) { S.a = 0; solve(); }
		F.paint(); wsel.paint(); $("pj-air").checked = S.air; $("pj-thing").value = S.th; $("pj-vec").setAttribute("aria-pressed", S.vec); $("pj-tgt").setAttribute("aria-pressed", S.tgt);
		F2.paint(); F3.paint();
		var W = world(), k = kNow(), o = thing(), vt = P.terminal(W.g, k);
		$("pj-airl").textContent = W.rho ? "Air resistance (air " + sig(W.rho) + " kg/m³ on " + W.name + ")" : "Air resistance (there is no air on the " + W.name + ")";
		$("pj-cards").innerHTML = K.card("Range", sig(fly.R) + " m", k ? "without air " + sig(vac.R) + " m" : "distance along the ground", "blue") + K.card("Greatest height", sig(fly.H) + " m", "after " + sig(fly.tH) + " s", "purple") + K.card("Time in the air", sig(fly.T) + " s", k ? "without air " + sig(vac.T) + " s" : "") + K.card("Speed on landing", sig(fly.vEnd) + " m/s", sig(fly.angEnd) + "° below level", "red") + (k ? K.card("Terminal speed", sig(vt) + " m/s", "drag = weight at this speed", "teal") : "");
		if (!dragging) { if (S.tgt) hits = P.hit(setup(), S.tx, S.ty); say(); work(); }
		paintT(); paintGo(); stage.ask(); st.save();
	}
	function say() {
		var W = world(), o = thing(), k = kNow(), txt = [], vol = Math.PI * Math.pow(o.d, 3) / 6, bu = W.rho * vol / o.m;
		if (S.tgt) { var y = P.heightAt(fly, S.tx), miss = y === null ? null : y - S.ty; txt.push(hits.length ? "To hit the target at " + sig(S.v) + " m/s: " + hits.map(function (a, i) { return "<button type='button' class='tu-btn' data-hit='" + a + "'>" + (hits.length > 1 ? (i ? "high throw " : "low throw ") : "") + sig(a) + "°</button>"; }).join(" or ") : "The target is out of reach at " + sig(S.v) + " m/s. Throw faster or move it closer."); if (miss !== null && Math.abs(miss) < 0.3 + o.d) txt.push("<b style='color:var(--ph-green)'>This throw hits it.</b>"); }
		if (k && bu > 0.1) txt.push("Careful: on " + W.name + " the air is so thick that buoyancy would carry " + (bu >= 1 ? "all" : Math.round(bu * 100) + " %") + " of this ball's weight. This page leaves buoyancy out.");
		if (!txt.length) txt.push(k ? "Dashed line: the same throw without air. The air takes " + Math.round(100 * (1 - fly.R / Math.max(vac.R, 1e-9))) + " % off the range." : "No air here: the path is a perfect parabola and the ball's mass makes no difference.");
		$("pj-say").innerHTML = txt.join(" ");
	}
	$("pj-say").addEventListener("click", function (e) { var b = e.target.closest("[data-hit]"); if (!b) return; S.a = +(+b.dataset.hit).toPrecision(6); t = 0; changed(); remember(); go(); });
	function work() {
		var W = world(), k = kNow(), V = P.vacuum(S.v, S.a, W.g, S.h), g = sig(W.g), a = sig(S.a) + "°", h = sig(S.h), s = K.step, f = K.fr, out = "<h3>" + (k ? "First without air (exact)" : "Step by step") + "</h3>";
		out += s("Sideways speed", "vₓ = v cos θ = " + sig(S.v) + " × cos " + a, sig(V.vx) + " m/s") + s("Upward speed", "vᵧ = v sin θ = " + sig(S.v) + " × sin " + a, sig(V.vy) + " m/s");
		out += s("Time to the top", "t = " + f("vᵧ", "g") + " = " + f(sig(V.vy), g), V.vy > 0 ? sig(V.tH) + " s" : "it starts at the top") + s("Greatest height", (S.h ? "H = h + " : "H = ") + f("vᵧ²", "2g") + " = " + (S.h ? h + " + " : "") + f(sig(V.vy) + "²", "2 × " + g), sig(V.H) + " m");
		out += S.h ? s("Time in the air", "T = " + f("vᵧ + " + K.rt("vᵧ² + 2gh"), "g") + " = " + f(sig(V.vy) + " + " + K.rt(sig(V.vy) + "² + 2 × " + g + " × " + h), g), sig(V.T) + " s") : s("Time in the air", "T = " + f("2vᵧ", "g") + " = " + f("2 × " + sig(V.vy), g), sig(V.T) + " s");
		out += s("Range", "R = vₓ T = " + sig(V.vx) + " × " + sig(V.T), sig(V.R) + " m") + s("Speed on landing", "v = " + K.rt("v² + 2gh") + " = " + K.rt(sig(S.v) + "² + 2 × " + g + " × " + h), sig(V.vEnd) + " m/s");
		if (k) { var o = thing(), A = Math.PI * o.d * o.d / 4, F0 = 0.5 * W.rho * o.cd * A * S.v * S.v; out += "<h3 style='margin-top:1em'>Now with air</h3>" + s("Front area", "A = π(d/2)² with d = " + K.si(o.d, "m"), sig(A * 1e4) + " cm²") + s("Drag at the start", "F = ½ρC<sub>d</sub>Av² = ½ × " + sig(W.rho) + " × " + sig(o.cd) + " × " + sig(A) + " × " + sig(S.v) + "²", K.si(F0, "N")) + s("Compared with its weight", "mg = " + sig(o.m) + " × " + g + " = " + K.si(o.m * W.g, "N"), sig(F0 / (o.m * W.g), 2) + " × the weight") + s("Terminal speed", K.rt(f("2mg", "ρC<sub>d</sub>A")), sig(P.terminal(W.g, k)) + " m/s") + s("The flight", "worked out in " + (fly.pts.length - 1).toLocaleString("en-US") + " small steps", "R = " + sig(fly.R) + " m"); }
		$("pj-work").innerHTML = out;
	}

	/* ---------- graphs ---------- */
	var G = null, GR = [["y", "Height"], ["x", "Distance"], ["v", "Speeds"], ["e", "Energy"]];
	function graph() {
		var C = K.pal(), p = fly.pts, step = Math.max(1, Math.floor(p.length / 400)), q = p.filter(function (o, i) { return i % step === 0 || i === p.length - 1; }), W = world(), m = thing().m, o = { xl: "time (s)", cursor: t, x0: 0, aspect: 1.7, min: 220, max: 340 }, at = fly.at(t), ser = function (f, col, name, dash) { return { pts: q.map(function (z) { return [z.t, f(z)]; }), col: col, name: name, dash: dash }; }, note = "";
		if (S.graph === "y") { o.yl = "height (m)"; o.series = [ser(function (z) { return z.y; }, C.blue)]; o.marks = [{ x: t, y: at.y, col: C.blue }]; note = "At " + sig(t) + " s the ball is " + sig(at.y) + " m up. The slope of this graph is the vertical speed: flat at the top."; }
		else if (S.graph === "x") { o.yl = "distance (m)"; o.series = [ser(function (z) { return z.x; }, C.blue)]; o.marks = [{ x: t, y: at.x, col: C.blue }]; note = fly.k ? "The line bends over: the air slows the sideways motion." : "A straight line: the sideways speed never changes."; }
		else if (S.graph === "v") { o.yl = "speed (m/s)"; o.series = [ser(function (z) { return z.vx; }, C.orange, "sideways", [6, 4]), ser(function (z) { return z.vy; }, C.green, "upward"), ser(function (z) { return Math.hypot(z.vx, z.vy); }, C.red, "total")]; o.marks = [{ x: t, y: at.v, col: C.red }]; note = fly.k ? "Gravity still pulls the upward speed down, but the air now changes both parts." : "The upward speed falls in a straight line with slope −g = −" + sig(W.g) + " m/s²."; }
		else { o.yl = "energy (J)"; o.y0 = 0; o.series = [ser(function (z) { return m * W.g * z.y; }, C.green, "height"), ser(function (z) { return m * (z.vx * z.vx + z.vy * z.vy) / 2; }, C.orange, "motion", [6, 4]), ser(function (z) { return m * W.g * z.y + m * (z.vx * z.vx + z.vy * z.vy) / 2; }, C.blue, "total")]; o.marks = [{ x: t, y: m * W.g * at.y + m * at.v * at.v / 2, col: C.blue }]; note = fly.k ? "The total drops: the ball gives energy to the air as heat and moving air." : "Height energy mgh and motion energy ½mv² swap; the total stays the same."; }
		G = K.chart($("pj-g"), o); $("pj-gn").textContent = note;
	}
	K.choice($("pj-gsel"), GR, function () { return S.graph; }, function (v) { S.graph = v; graph(); st.save(); });
	var gsc = function (p) { t = K.clamp(G.ix(p.x), 0, fly.T); playing = false; paintGo(); paintT(); stage.ask(); }; K.pointer($("pj-g"), { hit: function (p) { return G && p.x > G.L - 8 ? { cursor: "ew-resize" } : null; }, down: function (h, p) { gsc(p); }, move: function (h, p) { gsc(p); } });
	window.addEventListener("resize", graph); K.onTheme(graph);

	/* ---------- controls ---------- */
	function get(k) { return S[k]; } function set(k, v) { S[k] = v; changed(); }
	var F = K.fields($("pj-f1"), [{ k: "v", label: "Speed", unit: "m/s", min: 1, max: 100, step: 0.5, hardMin: 0.1, hardMax: 2000 }, { k: "a", label: "Angle", unit: "°", min: 0, max: 90, step: 0.5, hardMin: -90, hardMax: 90 }, { k: "h", label: "Starting height", unit: "m", min: 0, max: 50, step: 0.1, hardMax: 10000 },
		{ k: "g", label: "Gravity g", unit: "m/s²", min: 0.1, max: 30, step: 0.01, hardMin: 0.01, hardMax: 500, only: function () { return S.w === "custom"; } }, { k: "rho", label: "Air density", unit: "kg/m³", min: 0, max: 10, step: 0.005, hardMax: 1000, only: function () { return S.w === "custom"; } }], get, set);
	var F2 = K.fields($("pj-f2"), [{ k: "m", label: "Mass", unit: "kg", min: 0.001, max: 100, log: true, hardMin: 0.0001, hardMax: 1e5, only: cus }, { k: "d", label: "Diameter", unit: "m", min: 0.005, max: 2, log: true, hardMin: 0.001, hardMax: 20, only: cus }, { k: "cd", label: "Drag coefficient", unit: "", min: 0, max: 1.5, step: 0.01, hardMax: 5, only: cus }], get, set);
	var F3 = K.fields($("pj-f3"), [{ k: "tx", label: "Target distance", unit: "m", min: 1, max: 200, step: 0.5, hardMin: 0.1, hardMax: 1e6, only: function () { return S.tgt; } }, { k: "ty", label: "Target height", unit: "m", min: 0, max: 50, step: 0.1, hardMax: 1e5, only: function () { return S.tgt; } }], get, set);
	function cus() { return S.th === "custom"; }
	var wsel = K.choice($("pj-world"), P.WORLDS.map(function (w) { return [w.id, w.name.replace(" (cloud tops)", ""), w.id === "custom" ? "Set gravity and air yourself" : "g = " + w.g + " m/s², air " + w.rho + " kg/m³"]; }), function () { return S.w; }, function (v) { if (v === "custom" && S.w !== "custom") { var w = world(); S.g = w.g; S.rho = w.rho; } S.w = v; changed(); });
	$("pj-thing").innerHTML = P.THINGS.map(function (o) { return "<option value='" + o.id + "'>" + o.name + (o.id === "custom" ? "" : " · " + K.si(o.m * 1000, "g").replace(" kg", " kg")) + "</option>"; }).join("");
	$("pj-thing").addEventListener("change", function () { if (this.value === "custom") { var o = thing(); S.m = o.m; S.d = o.d; S.cd = o.cd; } S.th = this.value; changed(); });
	$("pj-air").addEventListener("change", function () { S.air = this.checked; changed(); });
	$("pj-vec").addEventListener("click", function () { S.vec = !S.vec; if (S.vec && !t) t = fly.T * 0.35; changed(); });
	$("pj-tgt").addEventListener("click", function () { S.tgt = !S.tgt; if (S.tgt && (S.tx > fly.R * 2 || S.tx < fly.R * 0.2)) { S.tx = +(fly.R * 0.8).toPrecision(2) || 1; S.ty = 0; } changed(); });
	$("pj-best").addEventListener("click", function () { best = P.bestAngle(setup()); S.a = Math.round(best * 10) / 10; t = 0; changed(); K.toast("Furthest at " + sig(best) + "°: " + sig(fly.R) + " m"); remember(); go(); });
	$("pj-link").addEventListener("click", function () { K.copy(st.link(), "Link copied: it opens this throw"); });
	$("pj-reset").addEventListener("click", function () { for (var k in DEF) S[k] = DEF[k]; old = []; t = 0; changed(); });
	K.fullBtn($("pj-full"), wrap);
	var EX = [["goal", "Goal kick", { v: 28, a: 40, h: 0, w: "earth", air: true, th: "football", tgt: false }], ["cliff", "Off a cliff", { v: 15, a: 0, h: 45, w: "earth", air: false, th: "shot", tgt: false }], ["shot", "Shot put", { v: 14, a: 38, h: 2.1, w: "earth", air: true, th: "shot", tgt: false }], ["moon", "Golf on the Moon", { v: 45, a: 30, h: 0, w: "moon", air: true, th: "golf", tgt: false }], ["pp", "Table tennis ball", { v: 20, a: 40, h: 1, w: "earth", air: true, th: "pingpong", tgt: false }], ["hoop", "Free throw", { v: 9.2, a: 52, h: 2.1, w: "earth", air: false, th: "basket", tgt: true, tx: 4.19, ty: 3.05 }], ["up", "Straight up", { v: 20, a: 90, h: 0, w: "earth", air: false, th: "tennis", tgt: false }]];
	K.choice($("pj-ex"), EX, function () { return ""; }, function (v) { var e = EX.filter(function (q) { return q[0] === v; })[0]; for (var k in e[2]) S[k] = e[2][k]; old = []; lastKey = ""; t = 0; playing = false; changed(); remember(); go(); });

	/* ---------- questions ---------- */
	function ask(q, a, unit, work, set2) { return { q: q, a: a, unit: unit, work: work, show: function () { S.w = "earth"; S.air = false; S.th = "shot"; S.tgt = false; for (var k in set2) S[k] = set2[k]; old = []; t = 0; changed(); go(); } }; }
	K.quiz($("pj-quiz"), [
		function () { var h = K.pick([5, 10, 20, 45, 80]), v = K.pick([4, 8, 12, 15]), T = Math.sqrt(2 * h / 9.81); return ask("A ball rolls off a " + h + " m high cliff at " + v + " m/s, going level. How long does it take to reach the ground? (g = 9.81 m/s², no air)", T, "s", "t = √(2h/g) = √(2 × " + h + " / 9.81) = " + sig(T) + " s. The sideways speed plays no part.", { v: v, a: 0, h: h }); },
		function () { var h = K.pick([5, 20, 45]), v = K.pick([6, 10, 14]), T = Math.sqrt(2 * h / 9.81); return ask("A stone is thrown level at " + v + " m/s from a " + h + " m tower. How far from the foot of the tower does it land? (no air)", v * T, "m", "Time to fall t = √(2h/g) = " + sig(T) + " s, then x = v t = " + v + " × " + sig(T) + " = " + sig(v * T) + " m.", { v: v, a: 0, h: h }); },
		function () { var v = K.pick([10, 20, 25, 30]), a = K.pick([30, 45, 60]), V = P.vacuum(v, a, 9.81, 0); return ask("A ball is kicked from level ground at " + v + " m/s, " + a + "° above the ground. How far away does it land? (no air)", V.R, "m", "R = v² sin 2θ / g = " + v + "² × sin " + 2 * a + "° / 9.81 = " + sig(V.R) + " m.", { v: v, a: a, h: 0 }); },
		function () { var v = K.pick([12, 18, 24]), a = K.pick([30, 45, 60, 90]), V = P.vacuum(v, a, 9.81, 0); return ask("A ball leaves the ground at " + v + " m/s, " + a + "° up. What is its greatest height? (no air)", V.H, "m", "vᵧ = " + v + " × sin " + a + "° = " + sig(V.vy) + " m/s, H = vᵧ²/(2g) = " + sig(V.H) + " m.", { v: v, a: a, h: 0 }); }]);

	if (/[?&]/.test(location.search) && st.linked) $("pj-hint").hidden = true;
	solve(); if (S.vec) t = fly.T * 0.35; changed();
	window.MESProjDebug = { S: S, step: step, get fly() { return fly; }, get t() { return t; }, set: function (o) { for (var k in o) S[k] = o[k]; changed(); }, go: go, geo: geo };
})();
