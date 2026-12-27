/* MES Falling Plank Simulator (mes.fm/falling-plank-simulator). Maths = MESPlank (lib.js), page helpers = MESKit (school-physics-kit). */
(function () {
	"use strict";
	var P = window.MESPlank, K = window.MESKit, root = document.getElementById("fp"); if (!P || !root) return;
	var $ = K.$, sig = K.sig, D = P.D, DEF = { seen: false, a: 30, l: 1, M: 1, m: 0, s: 1, w: "earth", g: 9.81, vec: true, tr: true, coin: false, cup: false, graph: "y" };
	var st = K.store("mes-plank:v1", DEF, ["a", "l", "M", "m", "s", "w", "g", "coin", "cup"]), S = st.S, WORLDS = [["earth", "Earth", 9.81], ["moon", "Moon", 1.62], ["mars", "Mars", 3.71], ["jupiter", "Jupiter", 24.8], ["custom", "My own", 0]];
	S.a = K.clamp(S.a, 1, 89); S.l = K.clamp(S.l, 0.05, 1000); S.M = K.clamp(S.M, 0.001, 1e5); S.m = K.clamp(S.m, 0, 1e5); S.s = K.clamp(S.s, 0.05, 1); S.g = K.clamp(S.g, 0.01, 500);
	/* S.s is the place of the weight as a share of the length */
	function g() { for (var i = 0; i < 4; i++) if (WORLDS[i][0] === S.w) return WORLDS[i][2]; return S.g; }
	function par() { return { l: S.l, M: S.M, m: S.m, s: S.s * S.l, a: S.a, g: g() }; }
	var f, t = 0, playing = false, crit = 0, tie = 0;
	function solve() { f = P.fall(par()); crit = P.critical(f.b.k); tie = P.tie(f.b.k); }

	/* ---------- picture ---------- */
	var cv = $("fp-c"), wrap = $("fp-wrap"), geo = {}, view = null, drag = null;
	function fit(w, h) { var up = Math.max(0.42, Math.sin(Math.min(89, S.a + (drag ? 0 : 3)) * D)), L = Math.max(34, w * 0.07), s = Math.min((w - L - 74) / S.l, (h - 116) / (S.l * up)); return { s: s, L: Math.max(L, (w - S.l * s - 40) / 2), B: 44, w: w, h: h }; }
	function X(x) { return view.L + x * view.s; } function Y(y) { return view.h - view.B - y * view.s; }
	function plank(x, th, C, ghost, w) {
		var n = P.now(par(), th, w), l = S.l, c = Math.cos(th), s = Math.sin(th), tk = K.clamp(l * view.s * 0.03, 8, 16), ox = X(0), oy = Y(0); x.save(); x.translate(ox, oy); x.rotate(-th); var L = l * view.s;
		if (ghost) { x.globalAlpha = ghost; x.fillStyle = C.dark ? "#d9b27c" : "#a87b41"; x.fillRect(0, -tk, L, tk); x.restore(); return; }
		x.fillStyle = C.dark ? "#c99a5b" : "#c8975a"; x.fillRect(0, -tk, L, tk); if (n.rg < l) { x.fillStyle = C.dark ? "#e2574c" : "#d8453a"; x.fillRect(n.rg * view.s, -tk, L - n.rg * view.s, tk); }
		x.strokeStyle = "rgba(60,35,10,0.35)"; x.lineWidth = 1; for (var i = 1; i < 3; i++) { x.beginPath(); x.moveTo(4, -tk * i / 3); x.lineTo(L - 4, -tk * i / 3); x.stroke(); } x.strokeStyle = C.dark ? "#f3e3c8" : "#4a2f12"; x.lineWidth = 1.5; x.strokeRect(0, -tk, L, tk);
		if (S.m > 0) { var sz = K.clamp(9 + 6 * Math.pow(S.m / S.M, 0.4), 10, 24), q = S.s * L; x.fillStyle = C.dark ? "#8b97a8" : "#4c5a6b"; x.fillRect(q - sz / 2, 1, sz, sz); x.strokeStyle = C.dark ? "#fff" : "#1b222c"; x.strokeRect(q - sz / 2, 1, sz, sz); geo.m = { x: ox + q * c + (sz / 2) * s, y: oy - q * s + (sz / 2) * c }; } else geo.m = null;
		x.restore(); geo.tk = tk; geo.rg = n.rg < l ? { x: ox + n.rg * view.s * c, y: oy - n.rg * view.s * s } : null;
	}
	function cupDraw(x, th, C) { var L = S.l * view.s, r = Math.cos(S.a * D) * L, cw = geo.br + 7, ch = geo.br * 1.9, tk = geo.tk, col = C.dark ? "#7ddc97" : "#1b7f3b"; x.save(); x.translate(X(0), Y(0)); x.rotate(-th); x.beginPath(); x.moveTo(r - cw, -tk - ch); x.lineTo(r - cw * 0.75, -tk); x.lineTo(r + cw * 0.75, -tk); x.lineTo(r + cw, -tk - ch); x.fillStyle = col; x.globalAlpha = 0.35; x.fill(); x.globalAlpha = 1; x.strokeStyle = col; x.lineWidth = 3; x.stroke(); x.restore(); }
	function ballX() { return Math.cos(S.a * D) * S.l * view.s + (S.cup ? 0 : geo.br + 12); }
	function ball(x, y, C, ghost) { var r = geo.br, px = view.L + ballX(), py = Y(y) - r - (S.cup ? geo.tk : 0) * (y > 0 ? 1 : 0.4); x.globalAlpha = ghost || 1; x.beginPath(); x.arc(px, py, r, 0, 7); x.fillStyle = C.dark ? "#4f8ef0" : "#1d63c4"; x.fill(); if (!ghost) { x.strokeStyle = C.dark ? "#fff" : "#0d2f63"; x.lineWidth = 1.5; x.stroke(); x.beginPath(); x.arc(px - r * 0.3, py - r * 0.3, r * 0.28, 0, 7); x.fillStyle = "rgba(255,255,255,0.6)"; x.fill(); } x.globalAlpha = 1; return { x: px, y: py }; }
	function draw(x, w, h, C) {
		if (!view || !drag || view.w !== w || view.h !== h) view = fit(w, h); geo.br = K.clamp(S.l * view.s * 0.03, 8, 15);
		var gy = Y(0), q = f.at(t), th = q.th, now = P.now(par(), th, q.w), by = P.ballY(f, t), gr = x.createLinearGradient(0, 0, 0, gy); gr.addColorStop(0, C.dark ? "#141c28" : "#e8f1fb"); gr.addColorStop(1, C.dark ? "#1d2939" : "#fbfdff"); x.fillStyle = gr; x.fillRect(0, 0, w, gy + 1); x.fillStyle = C.dark ? "#39424f" : "#b9c1cb"; x.fillRect(0, gy, w, h - gy);
		/* height scale */
		var gx = C.dark ? "rgba(255,255,255,0.1)" : "rgba(30,50,80,0.1)"; K.ticks(0, (gy - 40) / view.s, 5).forEach(function (v) { if (v > 0) { K.line(x, 0, Y(v), w, Y(v), gx, 1); K.text(x, sig(v) + " m", w - 6, Y(v) - 8, 11.5, C.mut, "right"); } }); K.ticks(0, S.l, 5).forEach(function (v) { K.line(x, X(v), gy, X(v), gy + 5, C.dark ? "#fff" : "#26303c", 1); K.text(x, sig(v), X(v), gy + 15, 11.5, C.dark ? "#fff" : "#1b222c", "center"); });
		geo.tk = K.clamp(S.l * view.s * 0.03, 8, 16);
		if (S.tr && t > 0) { var step = f.max / 9; for (var i = 0; i * step < t - 1e-9; i++) { plank(x, f.at(i * step).th, C, 0.16); ball(x, P.ballY(f, i * step), C, 0.28); } }
		/* the path of the end */
		x.beginPath(); x.arc(X(0), gy, S.l * view.s, -S.a * D, 0); x.strokeStyle = C.mut; x.lineWidth = 1.2; x.setLineDash([4, 5]); x.stroke(); x.setLineDash([]);
		if (t === 0 && !playing) { var pr = 0.86 * S.l, sx = X(pr * Math.cos(th)), sy = Y(pr * Math.sin(th)); K.line(x, sx, sy, sx, gy, C.mut, 4); }
		plank(x, th, C, 0, q.w); var bp = ball(x, by, C), ex = X(S.l * Math.cos(th)), ey = Y(S.l * Math.sin(th)); if (S.cup) cupDraw(x, th, C);
		if (S.coin) for (i = 1; i <= 10; i++) { var co = P.coin(f, S.l * (i - 0.5) / 10, t), a2 = co.on ? th : 0, cx = X(co.x), cy = Y(co.y); x.save(); x.translate(cx, cy); x.rotate(-(co.on ? th : S.a * D)); x.fillStyle = "#f2c230"; x.strokeStyle = "#7a5600"; x.lineWidth = 1.2; x.beginPath(); x.ellipse(0, -geo.tk - 4, Math.min(11, S.l * view.s * 0.035), 3.6, 0, 0, 7); x.fill(); x.stroke(); x.restore(); }
		/* hinge */
		x.fillStyle = C.dark ? "#aeb8c6" : "#5c6675"; x.beginPath(); x.moveTo(X(0) - 13, gy + 11); x.lineTo(X(0), gy - 5); x.lineTo(X(0) + 13, gy + 11); x.closePath(); x.fill(); K.dot(x, X(0), gy - 3, 5, C.dark ? "#fff" : "#1b222c", C.dark ? "#1b222c" : "#fff");
		/* arrows */
		var GL = K.clamp(h * 0.14, 34, 66); if (S.vec) {
			var tot = S.M + S.m, cm = f.b.cm, mx = X(cm * Math.cos(th)), my = Y(cm * Math.sin(th)); K.dot(x, mx, my - geo.tk / 2, 4, C.green, "#fff"); if (!q.down) K.arrow(x, mx, my, mx, my + GL * 0.9, C.green, 3); if (!q.down) K.tag(x, "gravity", mx + 8, my + GL * 0.75, C.green, C, "left", 12);
			var Hk = GL * 0.9 / (tot * g()), hx = now.hx * Hk, hy = now.hy * Hk; if (!q.down) { K.arrow(x, X(0), gy, X(0) + hx, gy - hy, C.purple, 3); if (h > 330) K.tag(x, "hinge", X(0) + Math.min(hx, 0) - 6, gy - Math.max(hy, 14) - 6, C.purple, C, "right", 12); }
			if (!q.down) { var al = now.downAll / g(); K.arrow(x, ex, ey, ex, ey + GL * al, C.red, 3.5); K.tag(x, sig(al, 3) + " g", ex - 8, ey + GL * al - 2, C.red, C, "right", 13); } if (by > 0) { K.arrow(x, bp.x, bp.y, bp.x, bp.y + GL, C.blue, 3.5); K.tag(x, "1 g", bp.x + 10, bp.y + GL - 6, C.blue, C, "left", 13); }
			if (geo.rg && !q.down && h > 300) { K.tag(x, "red: faster than g", geo.rg.x - 6, geo.rg.y - geo.tk - 16, C.red, C, "right", 12); }
		}
		/* angle */
		if (th > 0.02) { var R = Math.min(64, S.l * view.s * 0.24); x.beginPath(); x.arc(X(0), gy, R, -th, 0); x.strokeStyle = C.orange; x.lineWidth = 2; x.stroke(); K.tag(x, sig(th / D, 3) + "°", X(0) + (R + 8) * Math.cos(th / 2), gy - (R + 8) * Math.sin(th / 2) - 3, C.orange, C, "left", 13); }
		if (!playing && t === 0) { K.handle(x, ex, ey, C.red, C, drag === "a"); geo.end = { x: ex, y: ey }; } else geo.end = null; if (geo.m && t === 0) K.handle(x, geo.m.x, geo.m.y, C.mut, C, drag === "m");
		/* the result, said in the picture */
		if (t > 0) { var ga = P.gap(f, t), done = t >= f.max - 1e-9, word = done ? result().short : Math.abs(ga) < S.l * 0.002 ? "side by side" : ga > 0 ? "plank ahead by " + K.si(ga, "m", 2) : "ball ahead by " + K.si(-ga, "m", 2); K.tag(x, word, w / 2, 62, done ? C.ink : ga > 0 ? C.red : C.blue, C, "center", done ? 18 : 14); }
	}
	function result() { var d = f.Tb - f.T, ms = K.si(Math.abs(d), "s", 2); if (Math.abs(d) < f.T * 5e-4) return { short: "A draw!", who: "nobody" }; return d > 0 ? { short: "The plank wins by " + ms, who: "plank" } : { short: "The ball wins by " + ms, who: "ball" }; }
	var stage = K.stage(cv, { aspect: 1.75, aspectS: 1.02, draw: draw });
	K.pointer(cv, {
		hit: function (p) { var R = p.touch ? 36 : 20, d = function (q) { return q ? Math.hypot(p.x - q.x, p.y - q.y) : 1e9; }; if (t === 0 && d(geo.m) < R && d(geo.m) <= d(geo.end)) return { k: "m" }; if (d(geo.end) < R) return { k: "a" }; if (t > 0 && !playing) { var th = f.at(t).th, e = { x: X(S.l * Math.cos(th)), y: Y(S.l * Math.sin(th)) }; if (d(e) < R) return { k: "back" }; } return null; },
		down: function (h) { if (h.k === "back") { t = 0; } playing = false; drag = h.k === "m" ? "m" : "a"; $("fp-hint").hidden = true; paintGo(); stage.ask(); },
		move: function (h, p) { var dx = p.x - X(0), dy = Y(0) - p.y; if (drag === "m") { var th = S.a * D; S.s = K.clamp(Math.round((dx * Math.cos(th) + dy * Math.sin(th)) / view.s / S.l * 100) / 100, 0.05, 1); } else S.a = K.clamp(Math.round(Math.atan2(Math.max(0, dy), Math.max(1, dx)) / D * 2) / 2, 1, 89); changed(true); },
		up: function () { drag = null; changed(); }
	});
	cv.addEventListener("keydown", function (e) { var s = e.shiftKey ? 5 : 1; if (e.key === "ArrowUp" || e.key === "ArrowLeft") S.a = Math.min(89, S.a + s); else if (e.key === "ArrowDown" || e.key === "ArrowRight") S.a = Math.max(1, S.a - s); else if (e.key === " ") { e.preventDefault(); go(); return; } else return; e.preventDefault(); t = 0; playing = false; changed(); });

	/* ---------- playing ---------- */
	var loop = K.loop(function (dt) { if (!playing) { loop.stop(); return; } step(dt); });
	function step(dt) { t = Math.min(f.max, t + dt * +$("fp-sp").value); if (t >= f.max) { playing = false; if (!S.seen) { S.seen = true; changed(); } paintGo(); say(); guess = ""; } paintT(); stage.draw(); }
	function go() { $("fp-hint").hidden = true; if (playing) { playing = false; paintGo(); return; } if (t >= f.max) t = 0; playing = true; loop.start(); paintGo(); }
	function paintGo() { $("fp-go").textContent = playing ? "❚❚ Pause" : t > 0 && t < f.max ? "▶ Go on" : t > 0 ? "↻ Again" : "▶ Let go"; $("fp-go2").textContent = playing ? "❚❚" : t >= f.max ? "↻" : "▶"; }
	function paintT() { $("fp-t").value = Math.round(1000 * t / f.max); $("fp-to").textContent = K.si(t, "s", 3); graph(); }
	$("fp-go").addEventListener("click", go); $("fp-go2").addEventListener("click", go); $("fp-t").addEventListener("input", function () { playing = false; t = f.max * this.value / 1000; paintGo(); paintT(); stage.ask(); });

	/* ---------- numbers ---------- */
	function changed(dragging) {
		if (S.m > 0 && !(S.s > 0)) S.s = 1; solve(); if (t > f.max) t = f.max; F1.paint(); F2.paint(); FG.paint(); wsel.paint(); [["vec", S.vec], ["tr", S.tr], ["coin", S.coin], ["cup", S.cup]].forEach(function (q) { $("fp-" + q[0]).setAttribute("aria-pressed", q[1]); });
		var n = P.now(par(), S.a * D), r = result(); $("fp-cards").innerHTML = !S.seen ? K.card("Plank lands after", "?", "press Let go", "orange") + K.card("Ball lands after", "?", "press Let go", "blue") : K.card("The end starts at", sig(n.down / g(), 3) + " g", sig(n.down) + " m/s² downward", n.down > g() ? "red" : "") + K.card("Plank lands after", K.si(f.T, "s"), "end hits at " + sig(f.wEnd * S.l) + " m/s", "orange") + K.card("Ball lands after", K.si(f.Tb, "s"), "at " + sig(Math.sqrt(2 * g() * f.H)) + " m/s", "blue") + K.card("Turning point", sig(crit) + "°", "below it the end starts faster than g", "purple") + K.card("A draw at", sig(tie) + "°", tie > 0 ? "below it the plank wins" : "the ball never loses", "teal");
		if (!dragging) { say(); work(); } paintT(); paintGo(); stage.ask(); st.save();
	}
	function say() {
		if (!S.seen) { $("fp-say").innerHTML = "Your guess: <button type='button' class='tu-btn' data-guess='ball'>The ball is first</button> <button type='button' class='tu-btn' data-guess='nobody'>Both together</button> <button type='button' class='tu-btn' data-guess='plank'>The plank is first</button>"; return; }
		var r = result(), o = [], n = P.now(par(), S.a * D), done = t >= f.max; if (done && guess) o.push(guess === r.who ? "<b style='color:var(--ph-green)'>Your guess was right!</b>" : "Not what you guessed, and most people get it wrong."); if (done) o.push("<b>" + r.short + ".</b>");
		if (S.a < crit - 0.05) o.push("The end starts down at " + sig(n.down / g()) + " g, faster than the ball, and is ahead all the way."); else if (S.a < tie - 0.05) o.push("The end starts slower than the ball, but speeds up as the plank gets flatter" + (done ? " and overtakes the ball." : ".")); else if (Math.abs(S.a - tie) <= 0.05) o.push("At this angle both land together."); else o.push("The plank starts so steep that it loses too much time at the beginning.");
		if (S.coin) o.push("Coins further out than " + K.si(f.b.keep, "m") + " (" + Math.round(100 * f.b.keep / S.l) + " % of the length) are left behind." + (S.a > 50 ? " At such a steep start they can touch the plank again; 20° to 45° shows it best." : "")); if (S.cup) o.push(f.T < f.Tb && P.ballY(f, f.T) > S.l * 0.05 ? "The cup is in place before the ball comes down: it is caught." : "The plank comes too late to catch the ball in the cup. Start lower."); if (S.m > 0) o.push(S.s > 0.672 ? "The weight slows the end down (without it: 1.5 g when flat, now " + sig(f.b.k) + " g)." : S.s < 0.661 ? "The weight makes the end fall faster (" + sig(f.b.k) + " g when flat, 1.5 g without it)." : "At two thirds of the length the weight changes nothing."); $("fp-say").innerHTML = o.join(" ");
	}
	var guess = ""; $("fp-say").addEventListener("click", function (e) { var b = e.target.closest("[data-guess]"); if (!b) return; guess = b.dataset.guess; $("fp-say").textContent = "Watch closely…"; t = 0; go(); });
	function work() {
		var s = K.step, r = K.fr, p = par(), b = f.b, n = P.now(p, S.a * D), a = sig(S.a) + "°", G = sig(g()), l = sig(S.l), M = sig(S.M), m = sig(S.m), q = sig(p.s), W = S.m > 0, o = "<h3>At the moment of letting go</h3>";
		o += s("Turning effect (torque)", "τ = " + r("l", "2") + " M g cos θ" + (W ? " + s m g cos θ" : "") + " = " + r(l, "2") + " × " + M + " × " + G + " × cos " + a + (W ? " + " + q + " × " + m + " × " + G + " × cos " + a : ""), sig(n.torque) + " N m");
		o += s("Moment of inertia", "I = " + r("1", "3") + " M l²" + (W ? " + m s²" : "") + " = " + r("1", "3") + " × " + M + " × " + l + "²" + (W ? " + " + m + " × " + q + "²" : ""), sig(b.I) + " kg m²"); o += s("Turning acceleration", "α = " + r("τ", "I") + " = " + r(sig(n.torque), sig(b.I)), sig(n.alpha) + " rad/s²"); o += s("The end, along its path", "a = l α = " + l + " × " + sig(n.alpha), sig(n.a) + " m/s²"); o += s("Its downward part", "a<sub>y</sub> = a cos θ = " + sig(n.a) + " × cos " + a, sig(n.down) + " m/s²"); o += s("Compared with the ball", r(sig(n.down), G) + (W ? "" : " = 1.5 cos² " + a), sig(n.down / g()) + " g");
		o += s("Turning point", "cos² θ = " + r("1", sig(b.k)), "θ = " + sig(crit) + "°"); o += s("Faster than g", n.rg < S.l ? "from " + K.si(n.rg, "m") + " to the end" : "no part of the plank at this angle", n.rg < S.l ? Math.round(100 * (1 - n.rg / S.l)) + " % of it" : ""); o += "<h3 style='margin-top:1em'>The race</h3>" + s("Height of the end", "h = l sin θ = " + l + " × sin " + a, K.si(f.H, "m")) + s("Ball", "t = " + K.rt("2h / g") + " = " + K.rt("2 × " + sig(f.H) + " / " + G), K.si(f.Tb, "s")) + s("Plank", "worked out in 600 small steps", K.si(f.T, "s")) + s("End speed of the plank", "v = l " + K.rt("2 × (τ<sub>flat</sub> / I) × sin θ") + ", from energy", sig(f.wEnd * S.l) + " m/s"); o += "<p><b>" + result().short + ".</b></p>"; $("fp-work").innerHTML = o;
	}

	/* ---------- graphs ---------- */
	var G = null, GR = [["y", "Height"], ["v", "Speed"], ["a", "Acceleration"], ["h", "Hinge force"], ["s", "Start angle"], ["d", "Who wins"]], raceKey = "", race = [];
	function graph() {
		var C = K.pal(), p = par(), o = { xl: "time (s)", x0: 0, x1: f.max, aspect: 1.7, cursor: t }, i, A = [], B = [], note, q = f.at(t), n = P.now(p, q.th, q.w), N = 120, gg = g();
		function run(F) { var a = []; for (i = 0; i <= N; i++) { var tt = f.T * i / N * 0.99999, z = f.at(tt); a.push([tt, F(z, tt)]); } return a; } var bt = [], land = t >= f.T, bl = t >= f.Tb;
		if (S.graph === "y") { for (i = 0; i <= N; i++) bt.push([f.Tb * i / N, P.ballY(f, f.Tb * i / N)]); o.yl = "height (m)"; o.y0 = 0; o.series = [{ pts: bt, col: C.blue, name: "ball", dash: [6, 4] }, { pts: run(function (z) { return S.l * Math.sin(z.th); }), col: C.red, name: "plank's end" }]; o.marks = [{ x: t, y: P.ballY(f, t), col: C.blue }, { x: t, y: S.l * Math.sin(q.th), col: C.red }]; note = "The lower curve is ahead."; }
		else if (S.graph === "v") { bt = [[0, 0], [f.Tb, gg * f.Tb]]; o.yl = "downward speed (m/s)"; o.y0 = 0; o.series = [{ pts: bt, col: C.blue, name: "ball", dash: [6, 4] }, { pts: run(function (z) { return -S.l * z.w * Math.cos(z.th); }), col: C.red, name: "plank's end" }]; o.marks = bl ? [] : [{ x: t, y: gg * t, col: C.blue }]; if (!land) o.marks.push({ x: t, y: -S.l * q.w * Math.cos(q.th), col: C.red }); note = "The ball's line is straight, because its acceleration never changes. The plank's line bends upward."; }
		else if (S.graph === "a") { bt = [[0, 1], [f.Tb, 1]]; o.yl = "downward acceleration (in g)"; o.y0 = 0; o.series = [{ pts: bt, col: C.blue, name: "ball", dash: [6, 4] }, { pts: run(function (z) { return P.now(p, z.th, z.w).downAll / gg; }), col: C.red, name: "plank's end" }]; o.marks = land ? [] : [{ x: t, y: n.downAll / gg, col: C.red }]; note = "Once the plank is moving, the end is also pulled toward the hinge (it moves in a circle), and part of that pull points down. So for a steep start it can pass 1 g before the turning point, and then end at " + sig(f.b.k) + " g."; }
		else if (S.graph === "h") { o.yl = "force of the hinge (N)"; o.series = [{ pts: run(function (z) { return P.now(p, z.th, z.w).hx; }), col: C.orange, name: "sideways", dash: [6, 4] }, { pts: run(function (z) { return P.now(p, z.th, z.w).hy; }), col: C.purple, name: "upward" }]; o.marks = land ? [] : [{ x: t, y: n.hx, col: C.orange }, { x: t, y: n.hy, col: C.purple }]; note = "The hinge carries less than the weight (" + sig((S.M + S.m) * gg) + " N) while the plank falls. Sideways it first pushes, then pulls back (below zero)."; }
		else if (S.graph === "s") { for (i = 0; i <= 90; i++) A.push([i, P.now(p, i * D).down / gg]); o.xl = "angle at the start (°)"; o.x1 = 90; o.y0 = 0; o.y1 = Math.max(1.6, f.b.k * 1.08); o.cursor = S.a; o.yl = "start acceleration (in g)"; o.series = [{ pts: [[0, 1], [90, 1]], col: C.blue, name: "ball", dash: [6, 4] }, { pts: A, col: C.red, name: "plank's end" }]; o.marks = [{ x: crit, y: 1, col: C.purple, t: sig(crit) + "°" }, { x: S.a, y: P.now(p, S.a * D).down / gg, col: C.red }]; note = "Left of the crossing the end starts faster than the ball. Drag in the graph to change the angle."; }
		else { var key = [f.b.k, S.l, gg].join(); if (key !== raceKey) { raceKey = key; race = []; for (i = 1; i <= 88; i++) { p.a = i; race.push([i, 1000 * (P.ballTime(p) - P.plankTime(p))]); } } var top = Math.max.apply(0, race.map(function (z) { return z[1]; })); o.xl = "angle at the start (°)"; o.x1 = 90; o.cursor = S.a; o.yl = "lead of the plank (thousandths of a second)"; o.y1 = Math.max(top * 1.4, 1); o.y0 = -Math.max(top * 4, 5); o.series = [{ pts: race, col: C.red }]; o.marks = [{ x: S.a, y: K.clamp(1000 * (f.Tb - f.T), o.y0, o.y1), col: C.red }]; if (tie > 0 && tie < 89) o.marks.unshift({ x: tie, y: 0, col: C.teal, t: "draw " + sig(tie) + "°" }); note = "Above the zero line the plank wins, below it the ball wins. Near 90° the plank hardly starts to fall at all."; }
		G = K.chart($("fp-g"), o); $("fp-gn").textContent = note;
	}
	var gsel = K.choice($("fp-gsel"), GR, function () { return S.graph; }, function (v) { S.graph = v; graph(); st.save(); }), isA = function () { return S.graph === "s" || S.graph === "d"; };
	var gsc = function (p) { if (isA()) { S.a = K.clamp(Math.round(G.ix(p.x) * 2) / 2, 1, 89); t = 0; playing = false; changed(true); return; } t = K.clamp(G.ix(p.x), 0, f.max); playing = false; paintGo(); paintT(); stage.ask(); }; K.pointer($("fp-g"), { hit: function (p) { return G && p.x > G.L - 8 ? { cursor: "ew-resize" } : null; }, down: function (h, p) { gsc(p); }, move: function (h, p) { gsc(p); }, up: function () { if (isA()) changed(); } });
	window.addEventListener("resize", graph); K.onTheme(graph);

	/* ---------- controls ---------- */
	function get(k) { return S[k]; } function set(k, v) { S[k] = v; t = 0; playing = false; changed(); }
	var F1 = K.fields($("fp-f1"), [{ k: "a", label: "Angle at the start", unit: "°", min: 1, max: 89, step: 0.5 }, { k: "l", label: "Length of the plank", unit: "m", min: 0.1, max: 30, log: true, hardMin: 0.05, hardMax: 1000 }, { k: "M", label: "Mass of the plank", unit: "kg", min: 0.05, max: 100, log: true, hardMin: 0.001, hardMax: 1e5 }], get, set);
	var F2 = K.fields($("fp-f2"), [{ k: "m", label: "Its mass", unit: "kg", min: 0, max: 5, step: 0.05, hardMax: 1e5, note: "0 = no weight" }, { k: "s", label: "Its place (0 = hinge, 1 = free end)", unit: "", min: 0.05, max: 1, step: 0.01, only: function () { return S.m > 0; } }], get, set);
	var FG = K.fields($("fp-fg"), [{ k: "g", label: "Gravity g", unit: "m/s²", min: 0.1, max: 30, step: 0.01, hardMin: 0.01, hardMax: 500, only: function () { return S.w === "custom"; } }], get, set);
	var wsel = K.choice($("fp-world"), WORLDS.map(function (w) { return [w[0], w[1], w[2] ? "g = " + w[2] + " m/s²" : "Set gravity yourself"]; }), function () { return S.w; }, function (v) { if (v === "custom" && S.w !== "custom") S.g = g(); S.w = v; t = 0; playing = false; changed(); });
	["vec", "tr", "coin", "cup"].forEach(function (k) { $("fp-" + k).addEventListener("click", function () { S[k] = !S[k]; changed(); }); });
	$("fp-crit").addEventListener("click", function () { S.a = K.clamp(+crit.toFixed(2), 1, 89); t = 0; playing = false; changed(); K.toast("At " + sig(crit) + "° the end starts at exactly 1 g"); }); $("fp-tie").addEventListener("click", function () { if (!(tie > 1 && tie < 89)) { K.toast("No draw is possible with this weight"); return; } S.a = +tie.toFixed(3); t = 0; changed(); go(); });
	$("fp-link").addEventListener("click", function () { K.copy(st.link(), "Link copied: it opens this plank"); }); $("fp-reset").addEventListener("click", function () { for (var k in DEF) if (k !== "seen") S[k] = DEF[k]; t = 0; playing = false; changed(); gsel.paint(); }); K.fullBtn($("fp-full"), wrap);
	var EX = [["30", "The surprise (30°)", { a: 30, m: 0 }], ["42", "Behind, then ahead (42°)", { a: 42, m: 0 }], ["60", "Ball wins (60°)", { a: 60, m: 0 }], ["coin", "Floating coins", { a: 28, m: 0, coin: true }], ["cup", "Catch the ball", { a: 32, m: 0, cup: true }], ["end", "Weight at the end", { a: 30, m: 2, s: 1 }], ["mid", "Weight near the hinge", { a: 30, m: 2, s: 0.4 }], ["tree", "25 m tree", { a: 30, m: 0, l: 25, M: 1000 }], ["moon", "On the Moon", { a: 30, m: 0, w: "moon" }]];
	K.choice($("fp-ex"), EX, function () { return ""; }, function (v) { var e = EX.filter(function (q) { return q[0] === v; })[0][2]; ["l", "M", "m", "s", "w", "coin", "cup"].forEach(function (k) { S[k] = DEF[k]; }); for (var k in e) S[k] = e[k]; $("fp-sp").value = e.l > 5 || e.w ? "0.3" : "0.12"; t = 0; playing = false; changed(); go(); });

	/* ---------- questions ---------- */
	function ask(q, a, unit, w, o) { return { q: q, a: a, unit: unit, work: w, show: function () { ["l", "M", "m", "s", "w", "coin", "cup"].forEach(function (k) { S[k] = DEF[k]; }); for (var k in o) S[k] = o[k]; t = 0; playing = false; changed(); go(); } }; }
	K.quiz($("fp-quiz"), [
		function () { var a = K.pick([0, 15, 20, 25, 40, 45, 60]), v = 1.5 * 9.81 * Math.pow(Math.cos(a * D), 2); return ask("A uniform plank is let go at " + a + "° above the floor. What is the downward acceleration of its free end at the start? (g = 9.81 m/s²)", v, "m/s²", "a<sub>y</sub> = 1.5 g cos² θ = 1.5 × 9.81 × cos² " + a + "° = " + sig(v) + " m/s².", { a: Math.max(1, a) }); },
		function () { var l = K.pick([1.2, 2, 3]), M = K.pick([2, 3, 5]), v = M * l * l / 3; return ask("What is the moment of inertia of a uniform " + l + " m plank of " + M + " kg about a hinge at its end?", v, "kg m²", "I = M l² / 3 = " + M + " × " + l + "² / 3 = " + sig(v) + " kg m².", { l: l, M: M }); },
		function () { var l = K.pick([1.5, 2, 4]), M = K.pick([2, 6, 10]), a = K.pick([20, 30, 60]), v = l / 2 * M * 9.81 * Math.cos(a * D); return ask("A " + l + " m plank of " + M + " kg is held at " + a + "° above the floor. What is the torque of its weight about the hinge? (g = 9.81 m/s²)", v, "N m", "τ = (l/2) M g cos θ = " + l / 2 + " × " + M + " × 9.81 × cos " + a + "° = " + sig(v) + " N m.", { l: l, M: M, a: a }); },
		function () { var l = K.pick([0.9, 1.5, 3, 6]), v = 2 * l / 3; return ask("Coins lie all along a " + l + " m plank. From which distance from the hinge are they left behind when it falls?", v, "m", "A coin is left behind where r α is more than g cos θ. With α = 3 g cos θ / (2 l) this gives r = 2l/3 = " + sig(v) + " m.", { l: l, coin: true, a: 28 }); },
		function () { var l = K.pick([0.5, 1, 2]), a = K.pick([20, 30, 45]), v = Math.sqrt(3 * 9.81 * l * Math.sin(a * D)); return ask("How fast is the free end of a " + l + " m plank when it hits the floor after a start at " + a + "°? (g = 9.81 m/s²)", v, "m/s", "Energy: ½ I ω² = M g (l/2) sin θ, so v = l ω = √(3 g l sin θ) = " + sig(v) + " m/s.", { l: l, a: a }); }]);

	if (st.linked) { $("fp-hint").hidden = true; S.seen = true; } changed();
	window.MESPlankDebug = { S: S, step: step, get f() { return f; }, get t() { return t; }, set t(v) { t = v; paintT(); paintGo(); say(); stage.draw(); }, set: function (o) { for (var k in o) S[k] = o[k]; t = 0; changed(); }, go: go, geo: geo };
})();
