/* The Spacetime tab of the Time Dilation Simulator: a spacetime diagram with two events you drag and the interval between them, a 3D light cone, and a path you draw yourself.
   Maths: MESRel (lib.js, node-tested). app.js calls MESSpacetime(ctx) once and then resize() / step(dt). Everything is kept in HOME coordinates; the ship's view is worked out with R.lorentz.
   Links: ?tab=spacetime&sm=diagram|cone|path & ea=x,ct & eb=x,ct & u=0.6 & sv=home|ship|both & p=x,y,ct & path=x:ct,x:ct & curve=1 */
(function () {
	"use strict";
	var HOME = "#6cb2ff", SHIP = "#ff9a86", LIGHT = "#ffd27a", SPACE = "#54c878", TIME = "#5aa9ff", GAP = "#ffd34d", CA = "#ffffff", CB = "#f79ac9", DIM = "#9aa5bb", TXT = "#e8ecf5", BAD = "#ff5a5a", PI = Math.PI, TAU = PI * 2;
	window.MESSpacetime = function (X) {
		var R = X.R, $ = X.$, num = X.num, clamp = X.clamp, cv = $("td-sc"), c = cv.getContext("2d"), stage = $("td-sstage"), wrap = stage.parentNode;
		var MODES = ["diagram", "cone", "path"], UMAX = 0.99;
		var S = { sm: "diagram", a: { x: 0, ct: 0 }, b: { x: 3, ct: 5 }, u: 0.6, view: "home", snap: true, light: true, now: true, read: false, grid: false, hyper: false,
			p: { x: 1.5, y: 1, ct: 3 }, yaw: -0.6, pitch: 0.36, T: 5, plane: true, nodes: null, smooth: false };
		S.nodes = [{ x: 0, ct: 0 }, { x: 4, ct: 5 }, { x: 0, ct: 10 }];
		var play = false, prog = 1, sel = "b", drag = null, hand = false, walk = -1, V = {}, held = 0, PM = null;

		/* ---- words and numbers ---- */
		function f(x, d) { if (Math.abs(x) < 1e-9) return "0"; return R.sig(x, d || 4).replace(/^-/, "−"); }
		function yrs(x) { return f(x) + (Math.abs(Math.abs(x) - 1) < 1e-9 ? " year" : " years"); }
		function lys(x) { return f(x) + (Math.abs(Math.abs(x) - 1) < 1e-9 ? " light-year" : " light-years"); }
		function speedTxt(u) { return Math.abs(u) < 1e-9 ? "at rest" : R.fmtPct(Math.abs(u)) + " of c to the " + (u > 0 ? "right" : "left"); }
		function sub(a, b) { return { x: a.x - b.x, ct: a.ct - b.ct }; }
		var KIND = { timelike: ["Timelike", "more time than space: a clock can travel from one to the other"], lightlike: ["Lightlike", "exactly as much space as time: only light can make the trip"], spacelike: ["Spacelike", "more space than time: nothing can get from one to the other"], same: ["The same event", "same place, same moment"] };
		var KCOL = { timelike: "#8ec5ff", lightlike: LIGHT, spacelike: "#7fdc9c", same: TXT };
		function first(dct) { var o = R.order(dct); return o === 0 ? "same moment" : (o > 0 ? "A" : "B") + " first by " + yrs(Math.abs(dct)); }

		/* ---- drawing helpers ---- */
		function line(x1, y1, x2, y2, col, w, dash) { c.strokeStyle = col; c.lineWidth = w || 1; c.setLineDash(dash || []); c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); c.setLineDash([]); }
		function dot(x, y, r, col, ring) { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); if (ring) { c.strokeStyle = ring; c.lineWidth = 2; c.stroke(); } }
		function text(s, x, y, col, size, align, bold) { c.font = (bold ? "700 " : "") + size + "px sans-serif"; c.textAlign = align || "left"; c.lineJoin = "round"; c.strokeStyle = "rgba(6,9,16,0.9)"; c.lineWidth = 4; c.strokeText(s, x, y); c.fillStyle = col; c.fillText(s, x, y); }
		function math(s, x, y, col, size, align) { c.font = "italic " + size + "px 'Cambria Math','STIX Two Math',Georgia,serif"; c.textAlign = align || "left"; c.fillStyle = col; c.fillText(s, x, y); }
		function box(r) { c.fillStyle = "#080b12"; c.beginPath(); c.rect(r[0], r[1], r[2], r[3]); c.fill(); }
		function wrapText(s, x, y, w, lh, col, size, align) { c.font = size + "px sans-serif"; var ws = s.split(" "), l = "", n = 0; ws.forEach(function (q) { if (l && c.measureText(l + " " + q).width > w) { text(l, x, y + n * lh, col, size, align); n++; l = q; } else l = l ? l + " " + q : q; }); text(l, x, y + n * lh, col, size, align); return n + 1; }

		/* ================= 1. the diagram ================= */
		var RSTEP = [6, 8, 10, 15, 20, 30, 50, 75, 100, 150, 200, 300, 500, 1000, 2000];
		function toView(e, who) { return who === "ship" ? R.lorentz(e, S.u) : e; }
		function fromView(e, who) { return who === "ship" ? R.lorentz(e, -S.u) : e; }
		function reach(views) { var m = 0; views.forEach(function (w) { [S.a, S.b].forEach(function (e) { var q = toView(e, w); m = Math.max(m, Math.abs(q.x), Math.abs(q.ct)); }); }); m *= 1.08; for (var i = 0; i < RSTEP.length; i++) if (m <= RSTEP[i]) return RSTEP[i]; return m; }
		function gridStep(r) { return r <= 10 ? 1 : r <= 20 ? 2 : r <= 50 ? 5 : r <= 100 ? 10 : r <= 200 ? 20 : r <= 500 ? 50 : 200; }
		function diagram(r, who, rr, fs) {   /* r = [x, y, w, h]; rr = half the height (or width) in light-years; both axes share one scale, so light is always at 45 degrees */
			var ox = r[0] + r[2] / 2, oy = r[1] + r[3] / 2, s = Math.min(r[2], r[3]) / 2 / (rr * 1.04), xm = r[2] / 2 / s, tm = r[3] / 2 / s, g = gridStep(rr), i, far = (xm + tm) * 3;
			function PX(e) { return ox + e.x * s; } function PY(e) { return oy - e.ct * s; }
			V[who] = { r: r, ox: ox, oy: oy, s: s };
			c.save(); box(r); c.clip();
			var A = toView(S.a, who), B = toView(S.b, who), ax = PX(A), ay = PY(A), F = far * s;
			if (S.light) {
				c.fillStyle = "rgba(90,169,255,0.10)"; c.beginPath(); c.moveTo(ax, ay); c.lineTo(ax - F, ay - F); c.lineTo(ax + F, ay - F); c.closePath(); c.fill();
				c.fillStyle = "rgba(240,110,150,0.09)"; c.beginPath(); c.moveTo(ax, ay); c.lineTo(ax - F, ay + F); c.lineTo(ax + F, ay + F); c.closePath(); c.fill();
			}
			c.strokeStyle = "#1a2130"; c.lineWidth = 1; c.beginPath(); for (i = -Math.floor(xm / g) * g; i <= xm; i += g) { c.moveTo(ox + i * s, r[1]); c.lineTo(ox + i * s, r[1] + r[3]); } for (i = -Math.floor(tm / g) * g; i <= tm; i += g) { c.moveTo(r[0], oy - i * s); c.lineTo(r[0] + r[2], oy - i * s); } c.stroke();
			var ub = who === "ship" ? -S.u : S.u, moving = Math.abs(S.u) > 1e-9, own = who === "ship" ? SHIP : HOME, oth = who === "ship" ? HOME : SHIP, pr = who === "ship" ? "′" : "", po = who === "ship" ? "" : "′", gam = R.gammaOf(S.u);
			if (S.grid && moving) { c.strokeStyle = who === "ship" ? "rgba(108,178,255,0.22)" : "rgba(255,154,134,0.22)"; c.lineWidth = 1; c.beginPath(); var n = Math.min(60, Math.ceil((xm + tm) * gam / g)); for (i = -n; i <= n; i++) { var k = i * g, p0 = R.lorentz({ x: k, ct: 0 }, -ub), p1 = R.lorentz({ x: 0, ct: k }, -ub); c.moveTo(PX(p0) - ub * F, PY(p0) + F); c.lineTo(PX(p0) + ub * F, PY(p0) - F); c.moveTo(PX(p1) - F, PY(p1) + ub * F); c.lineTo(PX(p1) + F, PY(p1) - ub * F); } c.stroke(); }
			/* light through A */
			if (S.light) { line(ax - F, ay - F, ax + F, ay + F, "rgba(255,210,122,0.6)", 1.4, [6, 5]); line(ax - F, ay + F, ax + F, ay - F, "rgba(255,210,122,0.6)", 1.4, [6, 5]); }
			/* every event with the same interval from A: a hyperbola (two branches) */
			var D = sub(B, A), s2 = R.interval2(D.x, D.ct), kind = R.intervalKind(D.x, D.ct);
			if (S.hyper && (kind === "timelike" || kind === "spacelike")) { var q = Math.sqrt(Math.abs(s2)), L = Math.asinh((xm + tm) * 2 / q) || 1; c.strokeStyle = "rgba(255,211,77,0.75)"; c.lineWidth = 1.6; [1, -1].forEach(function (sg) { c.beginPath(); for (var j = 0; j <= 160; j++) { var w = -L + 2 * L * j / 160, hx = kind === "timelike" ? q * Math.sinh(w) : sg * q * Math.cosh(w), ht = kind === "timelike" ? sg * q * Math.cosh(w) : q * Math.sinh(w); c[j ? "lineTo" : "moveTo"](ax + hx * s, ay - ht * s); } c.stroke(); }); }
			/* the viewer's own axes */
			line(r[0], oy, r[0] + r[2], oy, own, 1.8); line(ox, r[1], ox, r[1] + r[3], own, 1.8);
			var small = Math.max(9, fs * 0.76); for (i = g; i < tm; i += g) { if (rr / g > 8 && Math.round(i / g) % 2) continue; text(f(i), ox - 5, oy - i * s + 4, DIM, small, "right"); text(f(-i), ox - 5, oy + i * s + 4, DIM, small, "right"); } for (i = g; i < xm; i += g) { if (rr / g > 8 && Math.round(i / g) % 2) continue; text(f(i), ox + i * s, oy + small + 4, DIM, small, "center"); text(f(-i), ox - i * s, oy + small + 4, DIM, small, "center"); }
			/* the other one's axes, tilted; ticks where that person's own clock / tape measure shows 1, 2, 3 ... */
			var reachT = Math.min(tm / 1, Math.abs(ub) > 0 ? xm / Math.abs(ub) : 1e9), hd = null;
			if (moving) {
				line(ox - ub * F, oy + F, ox + ub * F, oy - F, oth, 1.8); line(ox - F, oy + ub * F, ox + F, oy - ub * F, oth, 1.8);
				c.fillStyle = oth; for (i = -40; i <= 40; i++) { if (!i) continue; var tk = R.lorentz({ x: 0, ct: i * g }, -ub), sk = R.lorentz({ x: i * g, ct: 0 }, -ub); if (Math.abs(tk.ct) < tm) { c.beginPath(); c.arc(PX(tk), PY(tk), 2.4, 0, TAU); c.fill(); } if (Math.abs(sk.x) < xm) { c.beginPath(); c.arc(PX(sk), PY(sk), 2.4, 0, TAU); c.fill(); } }
			}
			var hk = drag && drag.t === "axis" ? drag.k || 0.8 : [0.8, 0.62, 0.92, 0.45].filter(function (z) { return [A, B].every(function (E) { return Math.hypot(ox + ub * reachT * z * s - PX(E), oy - reachT * z * s - PY(E)) > 36; }); })[0] || 0.8;   /* the grip on the time line keeps clear of A and B */
			hd = { x: ox + ub * reachT * hk * s, y: oy - reachT * hk * s, k: hk }; V[who].hd = hd;
			/* now lines through A */
			if (S.now) { line(r[0], ay, r[0] + r[2], ay, own, 1.3, [2, 5]); if (moving) line(ax - F, ay + ub * F, ax + F, ay - ub * F, oth, 1.3, [2, 5]);
				text((who === "ship" ? "ship" : "home") + ": “now” at A", r[0] + 6, ay - 5, own, small); if (moving && Math.abs(ub) > 0.04) { var lx = Math.min(r[0] + r[2] - 6, ub > 0 ? ax + (ay - r[1] - 20) / ub : ax + (r[1] + r[3] - ay - 12) / -ub); c.save(); c.translate(lx, ay - ub * (lx - ax)); c.rotate(-Math.atan(ub)); text((who === "ship" ? "home" : "ship") + ": “now” at A", -4, -6, oth, small, "right"); c.restore(); } }
			/* reading lines for both events */
			if (S.read) [A, B].forEach(function (E) { var X0 = PX(E), Y0 = PY(E); line(X0, Y0, X0, oy, own, 1.2, [4, 4]); line(X0, Y0, ox, Y0, own, 1.2, [4, 4]); if (moving) { var o = R.lorentz(E, ub), fx = R.lorentz({ x: o.x, ct: 0 }, -ub), ft = R.lorentz({ x: 0, ct: o.ct }, -ub); line(X0, Y0, PX(fx), PY(fx), oth, 1.2, [4, 4]); line(X0, Y0, PX(ft), PY(ft), oth, 1.2, [4, 4]); } });
			line(ax, ay, PX(B), PY(B), KCOL[kind], 2.4);
			/* names */
			var top = r[1] + fs * 1.3;
			text((who === "ship" ? "The ship's view" : "The view from home") + (moving || r[2] < 460 ? "" : " (the ship is at rest)"), r[0] + 8, top, own, fs, "left", true);
			text("ct" + pr, ox + 7, r[1] + fs * 1.4, own, fs, "left", true); text("x" + pr, r[0] + r[2] - 8, oy - 7, own, fs, "right", true);
			if (moving) { var xe = Math.min(xm, tm / Math.max(1e-9, Math.abs(ub))) * 0.9; text("x" + po, ox + xe * s, oy - ub * xe * s + fs + 6, oth, fs, "center", true); }
			dot(hd.x, hd.y, 9, "#0d1220", oth); c.fillStyle = oth; c.font = "700 11px sans-serif"; c.textAlign = "center"; c.fillText("↔", hd.x, hd.y + 4); var hl = (who === "ship" ? "home" : "ship") + (moving ? " ct" + po : ""), hr = ub >= 0; c.font = "700 " + fs * 0.9 + "px sans-serif"; var hw = c.measureText(hl).width + 20; if (hr && hd.x + hw > r[0] + r[2]) hr = false; else if (!hr && hd.x - hw < r[0]) hr = true;
			text(hl, hd.x + (hr ? 14 : -14), hd.y + 4, oth, fs * 0.9, hr ? "left" : "right", true);
			if (S.light && r[2] > 230) { if (ay - r[1] > 70) text("A's future", ax - 28, Math.max(r[1] + fs * 4.4, ay - r[3] * 0.33), "rgba(142,197,255,0.85)", small, "right"); if (r[1] + r[3] - ay > 60) text("A's past", ax - 28, Math.min(r[1] + r[3] - 12, ay + r[3] * 0.34), "rgba(247,154,201,0.85)", small, "right"); }
			[[A, CA, "A", "a"], [B, CB, "B", "b"]].forEach(function (z) { var zx = PX(z[0]), zy = PY(z[0]); dot(zx, zy, sel === z[3] ? 8 : 7, z[1], "#05070d"); if (sel === z[3]) { c.strokeStyle = z[1]; c.lineWidth = 1.5; c.beginPath(); c.arc(zx, zy, 12, 0, TAU); c.stroke(); } var lab = z[2] + " (" + f(z[0].x, 3) + ", " + f(z[0].ct, 3) + ")", right = zx < r[0] + r[2] - 90; text(lab, zx + (right ? 15 : -15), zy + (z[3] === "a" ? fs + 6 : -8), z[1], fs, right ? "left" : "right", true); });
			c.restore(); c.strokeStyle = "#2a3040"; c.lineWidth = 1; c.strokeRect(r[0] + 0.5, r[1] + 0.5, r[2] - 1, r[3] - 1);
		}
		function niceTop(m) { var st = [1, 2, 3, 5, 8, 10, 15, 20, 30, 40, 50, 75, 100, 150, 200, 300, 500], i = 0; for (i = 0; i < st.length; i++) if (m <= st[i] * 0.98) return st[i]; var e = Math.pow(10, Math.floor(Math.log10(m))); return Math.ceil(m / e) * e; }
		function bars(r, fs) {
			var h = sub(S.b, S.a), q = R.lorentz(h, S.u), s2 = R.interval2(h.x, h.ct), kind = R.intervalKind(h.x, h.ct), G = [["(Δx)²", h.x * h.x, q.x * q.x, SPACE], ["−(cΔt)²", -h.ct * h.ct, -q.ct * q.ct, TIME], ["(Δs)²", s2, s2, GAP]], m = 0;
			G.forEach(function (g) { m = Math.max(m, Math.abs(g[1]), Math.abs(g[2])); }); m = niceTop(m || 1);
			box(r); c.strokeStyle = "#2a3040"; c.lineWidth = 1; c.strokeRect(r[0] + 0.5, r[1] + 0.5, r[2] - 1, r[3] - 1);
			var low = r[3] < 230 && r[2] > 300;   /* a low, wide box (phones): formula and name share one line */
			math("(Δs)² = (Δx)² − (cΔt)²", low ? r[0] + 10 : r[0] + r[2] / 2, r[1] + fs * 1.6, TXT, Math.min(fs * 1.25, r[2] / 11.5), low ? "left" : "center"); text(KIND[kind][0].toLowerCase(), low ? r[0] + r[2] - 10 : r[0] + r[2] / 2, r[1] + fs * (low ? 1.6 : 3), KCOL[kind], fs, low ? "right" : "center", true);
			var top = r[1] + fs * (low ? 2.6 : 4.6), bot = r[1] + r[3] - fs * 2.9, mid = (top + bot) / 2, hh = (bot - top) / 2 - fs * 0.6, gw = (r[2] - 12) / 3, bw = Math.min(38, gw * 0.4), sm = Math.max(9, fs * 0.76);
			G.forEach(function (g, i) { var gx = r[0] + 6 + gw * (i + 0.5); [1, 2].forEach(function (k) { var v = g[k] / m, x = gx + (k === 1 ? -bw - 1.5 : 1.5), H = Math.abs(v) * hh; c.globalAlpha = k === 1 ? 1 : 0.55; c.fillStyle = g[3]; c.fillRect(x, v > 0 ? mid - H : mid, bw, Math.max(0.5, H)); c.globalAlpha = 1; if (k === 2) { c.strokeStyle = SHIP; c.lineWidth = 1.5; c.strokeRect(x + 0.75, (v > 0 ? mid - H : mid) + 0.75, bw - 1.5, Math.max(0.5, H - 1.5)); }
					text(k === 1 ? "home" : "ship", x + bw / 2, r[1] + r[3] - fs * 1.7, k === 1 ? HOME : SHIP, Math.min(sm, bw * 0.42 + 2), "center"); var vs = f(g[k], 3), sz = Math.min(sm + 1, bw * 1.9 / Math.max(2.4, vs.length)); text(vs, x + bw / 2, v > 0 ? mid - H - 4 : mid + H + sz + 1, g[3], Math.max(8, sz), "center"); });
				math(g[0], gx, r[1] + r[3] - fs * 0.5, TXT, fs, "center"); });
			line(r[0] + 6, mid, r[0] + r[2] - 6, mid, "#7d879b", 1.2);
		}
		function drawDiagram(W, H, fs) {
			var both = S.view === "both", views = both ? ["home", "ship"] : [S.view === "ship" ? "ship" : "home"], tall = W < H * 1.15, bw, areas; V = {};
			if (!held) V.rr = reach(views); else V.rr = held;
			if (tall) { bw = clamp(H * 0.3, 120, 210); var dh = H - bw - 8; areas = both ? [[4, 4, W - 8, dh / 2 - 6], [4, dh / 2 + 2, W - 8, dh / 2 - 6]] : [[4, 4, W - 8, dh - 4]]; bars([4, H - bw - 4, W - 8, bw], Math.min(fs, 12)); }
			else { bw = clamp(W * (both ? 0.22 : 0.3), 150, 330); var dw = W - bw - 12; areas = both ? [[4, 4, dw / 2 - 4, H - 8], [dw / 2 + 4, 4, dw / 2 - 4, H - 8]] : [[4, 4, dw, H - 8]]; bars([W - bw - 4, 4, bw, H - 8], Math.min(fs, bw / 15)); }
			var rr = V.rr; views.forEach(function (w, i) { diagram(areas[i], w, rr, fs); }); V.rr = rr; V.views = views;
		}

		/* ================= 2. the light cone ================= */
		var HC = 5;
		function proj(x, y, t) { var a = Math.cos(S.yaw), b = Math.sin(S.yaw), x1 = x * a - y * b, y1 = x * b + y * a; return [V.cx + V.k * x1, V.cy - V.k * (t * Math.cos(S.pitch) + y1 * Math.sin(S.pitch)), y1 * Math.cos(S.pitch) - t * Math.sin(S.pitch)]; }
		function poly(pts, fill, stroke, w) { c.beginPath(); pts.forEach(function (p, i) { c[i ? "lineTo" : "moveTo"](p[0], p[1]); }); c.closePath(); if (fill) { c.fillStyle = fill; c.fill(); } if (stroke) { c.strokeStyle = stroke; c.lineWidth = w || 1; c.stroke(); } }
		function ring(rad, t, col, w, fill) { var pts = []; for (var i = 0; i < 72; i++) pts.push(proj(rad * Math.cos(i / 72 * TAU), rad * Math.sin(i / 72 * TAU), t)); poly(pts, fill, col, w); }
		function coneHalf(sg, rgb) {
			var n = 48, tri = [], i; for (i = 0; i < n; i++) { var a = i / n * TAU, b = (i + 1) / n * TAU, m = (a + b) / 2, p = proj(HC * Math.cos(a), HC * Math.sin(a), sg * HC), q = proj(HC * Math.cos(b), HC * Math.sin(b), sg * HC); tri.push({ p: p, q: q, z: (p[2] + q[2]) / 2, l: 0.13 + 0.1 * (0.5 + 0.5 * Math.cos(m + S.yaw - 0.8)) }); }
			tri.sort(function (a, b) { return b.z - a.z; }); var o = proj(0, 0, 0); tri.forEach(function (t) { poly([o, t.p, t.q], "rgba(" + rgb + "," + t.l.toFixed(3) + ")"); });
			for (i = 1; i <= HC; i++) ring(i, sg * i, "rgba(" + rgb + "," + (i === HC ? 0.95 : 0.3) + ")", i === HC ? 1.8 : 1);
			for (i = 0; i < 12; i++) { var e = proj(HC * Math.cos(i / 12 * TAU), HC * Math.sin(i / 12 * TAU), sg * HC); line(o[0], o[1], e[0], e[1], "rgba(" + rgb + ",0.25)", 1); }
		}
		function coneP() { return coneShip() ? R.lorentz(S.p, S.u) : S.p; }
		function coneShip() { return S.view === "ship"; }
		var REG = { future: ["In A's future", "A can still affect it: a ship or a signal gets there in time", "#8ec5ff"], past: ["In A's past", "it could have affected A: a ship or a signal reaches A in time", "#f79ac9"], elsewhere: ["Elsewhere", "too far away for the time between them: neither can affect the other", "#7fdc9c"], "future-light": ["On the future cone", "only light sent out from A arrives there", LIGHT], "past-light": ["On the past cone", "A sees it now: its light is just arriving", LIGHT], here: ["At A itself", "the same event", TXT] };
		function drawCone(W, H, fs) {
			var tall = W < H * 1.15, iw = tall ? Math.min(118, W * 0.3) : clamp(W * 0.26, 130, 240), mapR = tall ? [W - iw - 6, H - iw - 6, iw, iw] : [W - iw - 8, (H - iw) / 2, iw, iw], cw = tall ? W : W - iw - 16;
			var cp = Math.cos(S.pitch), sp = Math.sin(S.pitch), need = HC * (cp + sp) * 2 + 1.2; V = { cx: cw / 2, cy: H / 2 + (tall ? 0 : 4), k: Math.min(H / need, cw / (2 * HC * 1.22)) }; V.map = mapR;
			var ship = coneShip(), own = ship ? SHIP : HOME, oth = ship ? HOME : SHIP, ub = ship ? -S.u : S.u, P = coneP(), T = S.T, sm = Math.max(9, fs * 0.82), i, moving = Math.abs(S.u) > 1e-9;
			coneHalf(-1, "240,110,150");
			/* the "now" sheets: the viewer's (flat) and the other one's (tilted). They touch the cone only at A */
			if (S.plane) { var E = HC * 1.12; c.lineWidth = 1; var gr = []; for (i = -5; i <= 5; i++) { var g1 = proj(i, -5, 0), g2 = proj(i, 5, 0), g3 = proj(-5, i, 0), g4 = proj(5, i, 0); line(g1[0], g1[1], g2[0], g2[1], "rgba(154,165,187,0.2)", 1); line(g3[0], g3[1], g4[0], g4[1], "rgba(154,165,187,0.2)", 1); }
				poly([proj(-E, -E, 0), proj(E, -E, 0), proj(E, E, 0), proj(-E, E, 0)], ship ? "rgba(255,154,134,0.10)" : "rgba(108,178,255,0.10)", own, 1);
				if (moving) poly([proj(-E, -E, -ub * E), proj(E, -E, ub * E), proj(E, E, ub * E), proj(-E, E, -ub * E)], ship ? "rgba(108,178,255,0.13)" : "rgba(255,154,134,0.13)", oth, 1.2); if (cw > 380) { var cor = function (k, sg) { return [[-E, -E], [E, -E], [E, E], [-E, E]].map(function (z) { return proj(z[0], z[1], k * z[0]); }).sort(function (a, b) { return sg * (a[0] - b[0]); })[0]; }, n1 = cor(0, -1), n2 = cor(ub, 1);
					text(ship ? "ship: “now”" : "home: “now”", Math.min(n1[0], cw - 6), n1[1] + sm + 6, own, sm, "right"); if (moving) text(ship ? "home: “now”" : "ship: “now”", Math.max(n2[0], 6), n2[1] + (n2[1] > proj(-E, -E, 0)[1] ? sm + 6 : -6), oth, sm); } }
			/* axes */
			var ex = proj(HC * 1.12, 0, 0), ey = proj(0, HC * 1.12, 0), e0 = proj(0, 0, -HC), e1 = proj(0, 0, HC * 1.1), pr = ship ? "′" : "", o = proj(0, 0, 0), nx = proj(-HC, 0, 0), ny = proj(0, -HC, 0);
			line(nx[0], nx[1], ex[0], ex[1], own, 1.6); line(ny[0], ny[1], ey[0], ey[1], own, 1.6);
			coneHalf(1, "90,169,255");
			line(e0[0], e0[1], e1[0], e1[1], own, 1.8);
			if (moving) { var w0 = proj(-ub * HC, 0, -HC), w1 = proj(ub * HC, 0, HC); line(w0[0], w0[1], w1[0], w1[1], oth, 2.2); text(ship ? "home" : "ship", w1[0] + 8, w1[1] - 4, oth, fs, "left", true); }
			text("x" + pr, ex[0] + 6, ex[1] + 4, own, fs, "left", true); text("y" + pr, ey[0] + 6, ey[1] + 4, own, fs, "left", true); text("ct" + pr, e1[0] - 8, e1[1] + 2, own, fs, "right", true);
			/* the flash of light at the moment T */
			ring(Math.abs(T), T, LIGHT, 2.6, "rgba(255,210,122,0.12)");
			/* where P sits for every other ship: it slides on a curve that never crosses the cone */
			if (ship || drag === "spd") { c.strokeStyle = "rgba(255,211,77,0.75)"; c.lineWidth = 1.6; c.setLineDash([5, 4]); c.beginPath(); for (i = 0; i <= 120; i++) { var ps = R.lorentz(S.p, Math.tanh(-2.4 + 4.8 * i / 120)), pq = proj(ps.x, ps.y, ps.ct); c[i ? "lineTo" : "moveTo"](pq[0], pq[1]); } c.stroke(); c.setLineDash([]); }
			var reg = REG[R.coneRegion(S.p)], pp = proj(P.x, P.y, P.ct), pf = proj(P.x, P.y, 0); line(o[0], o[1], pp[0], pp[1], reg[2], 2.4); line(pp[0], pp[1], pf[0], pf[1], "rgba(247,154,201,0.7)", 1.4, [3, 4]); dot(pf[0], pf[1], 3, "rgba(247,154,201,0.8)");
			dot(o[0], o[1], 6, CA, "#05070d"); text("A", o[0] - 12, o[1] + 16, CA, fs, "right", true); dot(pp[0], pp[1], 9, CB, "#05070d"); text("P", pp[0], pp[1] - 14, CB, fs * 1.05, "center", true);
			V.p = pp; V.ph = [pp[0] + 30, pp[1]]; dot(V.ph[0], V.ph[1], 11, "#0d1220", CB); c.fillStyle = CB; c.font = "700 13px sans-serif"; c.textAlign = "center"; c.fillText("↕", V.ph[0], V.ph[1] + 5);
			var ft = proj(0, 0, HC), pt = proj(0, 0, -HC); text("future", ft[0] - V.k * 2.4, ft[1] + 4, "#8ec5ff", fs, "center", true); text("past", pt[0] - V.k * 2.4, pt[1] + 4, "#f79ac9", fs, "center", true); if (cw > 330) { var el = V.k * 4.1; text("elsewhere", V.cx - el, V.cy - V.k * 1.3, "#7fdc9c", fs, "center", true); }
			text(ship ? "The ship's view" : "The view from home", 10, fs * 1.6, own, fs, "left", true); if (cw > 480) text("drag to turn · drag P to move it · ↕ earlier or later", 10, fs * 3, DIM, sm);
			/* map of space at the moment T: the circle of light */
			var r = mapR, mk = r[2] / 2 / (HC * 1.12), mx = r[0] + r[2] / 2, my = r[1] + r[3] / 2; c.save(); box(r); c.clip(); line(r[0], my, r[0] + r[2], my, "#2a3040", 1); line(mx, r[1], mx, r[1] + r[3], "#2a3040", 1); c.fillStyle = "rgba(255,210,122,0.13)"; c.strokeStyle = LIGHT; c.lineWidth = 2; c.beginPath(); c.arc(mx, my, Math.abs(T) * mk, 0, TAU); c.fill(); c.stroke(); dot(mx, my, 4, CA); dot(mx + P.x * mk, my - P.y * mk, 5, CB); text("A", mx - 6, my + 14, CA, sm, "right", true); text("P", mx + P.x * mk + 8, my - P.y * mk + 4, CB, sm, "left", true); c.restore(); c.strokeStyle = "#2a3040"; c.lineWidth = 1; c.strokeRect(r[0] + 0.5, r[1] + 0.5, r[2] - 1, r[3] - 1);
			text(tall ? "from above" : "Space seen from above", mx, r[1] - 7, TXT, sm, "center", true);
			var tt = Math.abs(T) < 0.05 ? "the flash happens now, at A" : T > 0 ? yrs(+T.toFixed(1)) + " after A: light has spread" : yrs(+(-T).toFixed(1)) + " before A: light closing in"; if (tall) text(tt, 10, H - 10, LIGHT, sm); else { wrapText(tt, mx, r[1] + r[3] + sm * 1.5, r[2] + 6, sm * 1.3, LIGHT, sm, "center"); }
		}

		/* ================= 3. your own path ================= */
		function model() { PM = R.pathModel(S.nodes, S.smooth); return PM; }
		function endT() { return S.nodes[S.nodes.length - 1]; }
		function straightTau() { var e = endT(); return R.ownTime(e.x, e.ct); }
		function drawPath(W, H, fs) {
			var tall = W < H * 1.15, bh = tall ? clamp(H * 0.25, 112, 150) : 0, bw = tall ? 0 : clamp(W * 0.36, 210, 380), r = tall ? [4, 4, W - 8, H - bh - 10] : [4, 4, W - bw - 12, H - 8], E = endT(), T = E.ct;
			var pad = fs * 1.9, s = Math.min((r[3] - pad * 1.7) / T, (r[2] - 20) / (T * 1.06)), ox = r[0] + r[2] / 2, oy = r[1] + r[3] - pad * 0.8, xm = r[2] / 2 / s, i, sm = Math.max(9, fs * 0.8), P = PM || model();
			if (!drag && s > 0) { /* keep both ends in the picture */ }
			V = { r: r, ox: ox, oy: oy, s: s }; function PX(x) { return ox + x * s; } function PY(t) { return oy - t * s; }
			c.save(); box(r); c.clip(); c.strokeStyle = "#1a2130"; c.lineWidth = 1; c.beginPath(); for (i = -Math.floor(xm); i <= xm; i++) { c.moveTo(PX(i), r[1]); c.lineTo(PX(i), r[1] + r[3]); } for (i = 0; i <= T + 1; i++) { c.moveTo(r[0], PY(i)); c.lineTo(r[0] + r[2], PY(i)); } c.stroke();
			/* the diamond that anything slower than light must stay inside: after A, before B */
			var hx1 = (T + E.x) / 2, hx2 = (E.x - T) / 2; poly([[PX(0), PY(0)], [PX(hx1), PY(hx1)], [PX(E.x), PY(T)], [PX(hx2), PY(-hx2)]], "rgba(90,169,255,0.09)"); c.setLineDash([6, 5]); poly([[PX(0), PY(0)], [PX(hx1), PY(hx1)], [PX(E.x), PY(T)], [PX(hx2), PY(-hx2)]], null, "rgba(255,210,122,0.55)", 1.3); c.setLineDash([]);
			var lim = Math.max(9, sm); for (i = 1; i <= T; i++) if (i % 2 === 0) text(f(i), r[0] + 22, PY(i) + 4, DIM, lim, "right"); text("ct (home years)", r[0] + 6, r[1] + sm * 1.4, DIM, lim); text("x (light-years) →", r[0] + r[2] - 6, r[1] + r[3] - 6, DIM, lim, "right"); if (r[2] > 330) { c.save(); c.translate(PX(hx1 * 0.62) + 9, PY(hx1 * 0.62) + 9); c.rotate(-PI / 4); text("light", 0, 0, LIGHT, lim, "center"); c.restore(); }
			/* straight path and your path, with a dot for each year of own time */
			var st = straightTau(), now = P.t0 + prog * (P.t1 - P.t0), unit = 1;
			line(PX(0), PY(0), PX(E.x), PY(T), HOME, 2.6); for (i = unit; i < st - 1e-6; i += unit) { var q = i / st; dot(PX(E.x * q), PY(T * q), 3.6, HOME); }
			c.strokeStyle = CB; c.lineWidth = 3; c.lineJoin = "round"; c.beginPath(); if (S.smooth) for (i = 0; i <= 240; i++) { var t = P.t0 + (P.t1 - P.t0) * i / 240; c[i ? "lineTo" : "moveTo"](PX(P.x(t)), PY(t)); } else S.nodes.forEach(function (n, k) { c[k ? "lineTo" : "moveTo"](PX(n.x), PY(n.ct)); }); c.stroke();
			if (P.ok) for (i = unit; i < P.total - 1e-6; i += unit) { var tq = P.atTau(i); dot(PX(P.x(tq)), PY(tq), 3.8, "#ffe3f1", CB); }
			P.fast.forEach(function (g) { c.strokeStyle = "rgba(255,90,90,0.35)"; c.lineWidth = 11; c.beginPath(); for (var j = 0; j <= 40; j++) { var t2 = g[0] + (g[1] - g[0]) * j / 40; c[j ? "lineTo" : "moveTo"](PX(P.x(t2)), PY(t2)); } c.stroke(); c.strokeStyle = BAD; c.lineWidth = 3; c.setLineDash([7, 5]); c.stroke(); c.setLineDash([]); var tm = (g[0] + g[1]) / 2, xx = PX(P.x(tm)), rt = P.x(tm) >= E.x * tm / T; c.font = "700 " + sm + "px sans-serif"; var fw = c.measureText("too fast: not allowed").width + 18; var ly = PY(tm); if (rt && xx + fw > r[0] + r[2]) { xx = r[0] + r[2] - fw; ly += 30; } else if (!rt && xx - fw < r[0]) { xx = r[0] + fw; ly += 30; } text("too fast: not allowed", xx + (rt ? 14 : -14), ly, BAD, sm, rt ? "left" : "right", true); });
			if (drag && drag.pts) { c.strokeStyle = "#ffe3f1"; c.lineWidth = 2; c.setLineDash([3, 3]); c.beginPath(); drag.pts.forEach(function (p, k) { c[k ? "lineTo" : "moveTo"](PX(p.x), PY(p.ct)); }); c.stroke(); c.setLineDash([]); }
			S.nodes.forEach(function (n, k) { if (k === 0 || k === S.nodes.length - 1) return; dot(PX(n.x), PY(n.ct), 7.5, sel === k ? CB : "#0d1220", CB); });
			dot(PX(0), PY(0), 8, CA, "#05070d"); text("A: goodbye", PX(0) + 14, PY(0) + 5, CA, fs, "left", true); dot(PX(E.x), PY(T), 8, CA, "#05070d"); text("B: meet again", PX(E.x) + 14, PY(T) + 5, CA, fs, "left", true);
			if (prog < 1) { line(r[0], PY(now), r[0] + r[2], PY(now), "rgba(255,255,255,0.35)", 1, [3, 4]); dot(PX(E.x * now / T), PY(now), 8, HOME, "#fff"); if (P.ok) dot(PX(P.x(now)), PY(now), 8, CB, "#fff"); }
			c.restore(); c.strokeStyle = "#2a3040"; c.lineWidth = 1; c.strokeRect(r[0] + 0.5, r[1] + 0.5, r[2] - 1, r[3] - 1);
			/* the two clocks */
			var b = tall ? [4, H - bh - 2, W - 8, bh - 2] : [W - bw - 4, 4, bw, H - 8]; box(b); c.strokeRect(b[0] + 0.5, b[1] + 0.5, b[2] - 1, b[3] - 1);
			var s1 = st * prog, y1 = P.ok ? P.tau(now) : 0, rows = [["Straight path", s1, st, HOME, true], ["Your path", y1, P.total, CB, P.ok]], rh = tall ? bh / 2 - 4 : Math.min(b[3] * 0.27, 130), y0 = tall ? b[1] + 2 : b[1] + fs * 2.6;
			if (!tall) text("Years on each clock", b[0] + 12, b[1] + fs * 1.7, TXT, fs * 1.05, "left", true);
			rows.forEach(function (w, k) { var y = y0 + k * rh, cr = Math.min(rh * 0.34, 34), kx = b[0] + 14 + cr, ky = y + rh / 2, bx = kx + cr + 14, bwid = b[0] + b[2] - 12 - bx;
				c.fillStyle = "#0e1424"; c.strokeStyle = w[4] ? w[3] : BAD; c.lineWidth = 2.5; c.beginPath(); c.arc(kx, ky, cr, 0, TAU); c.fill(); c.stroke(); for (var j = 0; j < 12; j++) { var an = j / 12 * TAU; line(kx + Math.cos(an) * cr * 0.8, ky + Math.sin(an) * cr * 0.8, kx + Math.cos(an) * cr * 0.93, ky + Math.sin(an) * cr * 0.93, "#c9d2e6", 1.2); }
				if (w[4]) { var ha = (w[1] % 1) * TAU - PI / 2; line(kx, ky, kx + Math.cos(ha) * cr * 0.72, ky + Math.sin(ha) * cr * 0.72, w[3], 2.4); dot(kx, ky, 2.5, "#fff"); } else text("✕", kx, ky + cr * 0.35, BAD, cr, "center", true);
				text(w[0], bx, ky - 14, w[3], fs, "left", true); text(w[4] ? yrs(+w[1].toFixed(3)) : "not possible", bx + bwid, ky - 14, w[4] ? TXT : BAD, fs, "right", true);
				c.fillStyle = "#1a2130"; c.fillRect(bx, ky - 6, bwid, 14); if (w[4]) { c.fillStyle = w[3]; c.globalAlpha = 0.35; c.fillRect(bx, ky - 6, bwid * w[2] / T, 14); c.globalAlpha = 1; c.fillRect(bx, ky - 6, bwid * w[1] / T, 14); } });
			if (!tall) { var ty = y0 + rows.length * rh + fs * 1.6, lost = st - P.total, msg = !P.ok ? "The red part goes faster than light. No clock, and no person, can fly it. Pull that bend back inside the dashed diamond." : lost < 5e-4 ? "Your path is the straight one. Drag it sideways anywhere to bend it and see your clock lose time." : "Bending the path cost " + yrs(+lost.toFixed(3)) + ". Every sideways step is taken away from your time, so the straight path always has the most.";
				wrapText(msg, b[0] + 12, ty, b[2] - 24, fs * 1.45, P.ok ? TXT : "#ffb0b0", fs); }
		}

		/* ================= the picture ================= */
		function draw() {
			if (X.tab() !== "spacetime" || !X.SZ.s) return; var W = X.SZ.s.w, H = X.SZ.s.h, d = X.dpr(), wk = $("td-walk"), side = !wk.hidden && wk.offsetHeight ? (W > H * 1.6 && H < 430 ? "l" : "t") : "";
			wk.classList.toggle("td-walk--l", side === "l"); var ctl = $("td-s-ctl"), cb = ctl.offsetParent === null ? 0 : ctl.offsetHeight, l = side === "l" ? wk.offsetWidth : 0, t = side === "t" ? wk.offsetHeight : 0;
			ctl.style.left = l + "px"; c.setTransform(d, 0, 0, d, 0, 0); c.fillStyle = "#05070d"; c.fillRect(0, 0, W, H); c.save(); c.translate(l, t); var w = W - l, h = Math.max(120, H - t - cb), fs = clamp(Math.min(w * 0.0165, h * 0.028), 11, 15);
			if (S.sm === "diagram") drawDiagram(w, h, fs); else if (S.sm === "cone") drawCone(w, h, fs); else drawPath(w, h, fs);
			c.restore(); V.dx = l; V.dy = t;
		}
		function resize() {
			var wk = $("td-walk");
			X.sizeStage(stage, c, cv, function (w) { if (w >= 620) return S.sm === "diagram" && S.view === "both" ? 1.95 : 1.62; return S.sm === "diagram" ? (S.view === "both" ? 0.52 : 0.67) : S.sm === "cone" ? 0.88 : 0.72; }, "s", function () { var ctl = $("td-s-ctl"); return (wk.hidden ? 0 : wk.offsetHeight) + (ctl.offsetParent === null ? 0 : ctl.offsetHeight); });
			draw();
		}

		/* ================= words beside the picture ================= */
		function ro(list) { $("td-s-ros").innerHTML = list.map(function (z) { return '<div class="td-ro"><span>' + z[0] + "</span><b>" + z[1] + "</b><small>" + z[2] + "</small></div>"; }).join(""); }
		function squares(d) { return f(d.x * d.x) + (d.y !== undefined ? " + " + f(d.y * d.y) : "") + " − " + f(d.ct * d.ct); }
		function words() {
			var u = S.u, h = sub(S.b, S.a), q = R.lorentz(h, u), k = R.intervalKind(h.x, h.ct), s2 = R.interval2(h.x, h.ct), g = R.gammaOf(u);
			$("td-s-spv").textContent = speedTxt(u) + " (γ = " + X.gTxt(g) + ")"; $("td-s-ctlv").textContent = Math.abs(u) < 1e-9 ? "at rest" : (u < 0 ? "−" : "") + R.fmtPct(Math.abs(u)) + " of c";
			if (S.sm === "diagram") {
				var pv = R.samePlaceSpeed(h.x, h.ct), mv = R.sameMomentSpeed(h.x, h.ct);
				ro([["Kind of interval", KIND[k][0], KIND[k][1]], ["Interval (Δs)²", f(s2), "home: " + squares(h) + " · ship: " + squares(q)],
					k === "timelike" ? ["Own time from A to B", yrs(R.ownTime(h.x, h.ct)), Math.abs(pv) < 1e-9 ? "on a clock that stays put at home" : "on a clock flying straight from A to B at " + R.fmtPct(Math.abs(pv)) + " of c"] : k === "spacelike" ? ["Own distance from A to B", lys(R.ownLength(h.x, h.ct)), Math.abs(mv) < 1e-9 ? "measured at home, where both happen at once" : "for a ship at " + R.fmtPct(Math.abs(mv)) + " of c, to whom both happen at once"] : ["Own time from A to B", "0", "a clock cannot make this trip, only light can"],
					["Which comes first?", R.order(h.ct) === R.order(q.ct) ? (R.order(h.ct) ? (h.ct > 0 ? "A" : "B") + " for both" : "Same moment for both") : "They disagree", "home: " + first(h.ct) + " · ship: " + first(q.ct)]]);
				$("td-s-tab").innerHTML = "<thead><tr><th></th><th>Home reads</th><th>Ship reads</th></tr></thead><tbody>" + [["Space Δx", f(h.x) + " ly", f(q.x) + " ly"], ["Time Δt", f(h.ct) + " yr", f(q.ct) + " yr"], ["(Δx)²", f(h.x * h.x), f(q.x * q.x)], ["(cΔt)²", f(h.ct * h.ct), f(q.ct * q.ct)], ["(Δs)²", "<b>" + f(s2) + "</b>", "<b>" + f(R.interval2(q.x, q.ct)) + "</b>"], ["First?", first(h.ct), first(q.ct)]].map(function (z) { return "<tr><td>" + z.join("</td><td>") + "</td></tr>"; }).join("") + "</tbody>";
				var b = $("td-s-line"), can = pv !== null ? pv : mv; b.disabled = can === null || Math.abs(can) > UMAX; b.textContent = pv !== null ? "Fly from A to B (same place for the ship)" : mv !== null ? "Make A and B happen at the same moment" : "No ship can line these two up";
				$("td-s-note").innerHTML = k === "spacelike" ? "A and B are <b>spacelike</b>: " + (Math.abs(mv) < 1e-9 ? "at home they happen at the same moment. A ship going one way finds A first, a ship going the other way finds B first. That is allowed, because neither can affect the other." : Math.abs(mv) > UMAX ? "only a ship faster than 99% of c could see their order flip." : "for a ship at " + speedTxt(mv) + " they happen at the same moment. Any faster that way, and B" + (h.ct >= 0 ? " comes before A" : " comes after A") + ". That is allowed, because neither can affect the other.") : k === "timelike" ? "A and B are <b>timelike</b>: " + (h.ct > 0 ? "A comes first" : "B comes first") + " for every ship, whatever its speed. Causes always come before their effects." : k === "lightlike" ? "A and B are joined by a <b>ray of light</b>. Every ship agrees on that, because light has the same speed for all of them." : "A and B are the same event. Drag them apart.";
				[["ax", S.a.x], ["at", S.a.ct], ["bx", S.b.x], ["bt", S.b.ct]].forEach(function (z) { var e = $("td-s-" + z[0]); if (document.activeElement !== e) e.value = +z[1].toFixed(4); });
			} else if (S.sm === "cone") {
				var P = S.p, w = R.lorentz(P, u), rg = REG[R.coneRegion(P)], dist = Math.hypot(P.x, P.y), sp = Math.abs(P.ct) > 1e-12 ? dist / Math.abs(P.ct) : Infinity;
				ro([["Where is P?", rg[0], rg[1]], ["Interval (Δs)² from A", f(R.interval2(P.x, P.ct, P.y)), "home: " + squares(P) + " · ship: " + squares(w)], ["Speed needed to link them", dist < 1e-9 ? "none" : sp === Infinity ? "impossible" : f(sp, 3) + " c", sp > 1 + 1e-9 ? "faster than light, so nothing can" : Math.abs(sp - 1) < 1e-9 ? "exactly the speed of light" : "slower than light: possible"], ["When is P?", first(P.ct).replace("B", "P"), "home; for the ship: " + first(w.ct).replace("B", "P")]]);
				[["px", P.x], ["py", P.y], ["pt", P.ct]].forEach(function (z) { var e = $("td-s-" + z[0]); if (document.activeElement !== e) e.value = +z[1].toFixed(3); }); $("td-s-T").value = Math.round(S.T * 20); $("td-s-Tv").textContent = Math.abs(S.T) < 0.03 ? "the moment of A" : yrs(+Math.abs(S.T).toFixed(2)) + (S.T > 0 ? " after A" : " before A");
			} else {
				var M = model(), st = straightTau(), lost = st - M.total, E = endT(), leg = R.polylineOwnTime(S.nodes);
				ro([["Straight path", yrs(st), "own time from A to B: the longest there is"], ["Your path", M.ok ? yrs(+M.total.toFixed(4)) : "Not possible", M.ok ? "own time on the clock you carry" : "part of it is faster than light"], ["Bending cost you", M.ok ? yrs(+Math.max(0, lost).toFixed(4)) : "–", M.ok && lost > 5e-4 ? f(100 * lost / st, 3) + "% younger than the one who went straight" : M.ok ? "no difference" : "no clock can fly this path"], ["Fastest moment", M.top > 1e9 ? "–" : f(M.top, 3) + " c", M.ok ? "slower than light all the way" : "light speed (1 c) is the limit"]]);
				$("td-s-sum").innerHTML = S.smooth ? "A smooth path is added up in tiny straight steps: <b>" + (M.ok ? yrs(+M.total.toFixed(4)) : "not possible") + "</b>." : S.nodes.length > 9 ? S.nodes.length - 1 + " straight pieces add up to <b>" + (M.ok ? yrs(+M.total.toFixed(4)) : "not possible") + "</b>." : leg.legs.map(function (z, i) { return "<li>Piece " + (i + 1) + ": " + (z.kind === "timelike" ? "√(" + f(z.dct) + "² − " + f(Math.abs(z.dx)) + "²) = <b>" + yrs(z.tau) + "</b>" : '<b class="td-bad">' + (z.kind === "lightlike" ? "light speed: only light can" : "faster than light: not allowed") + "</b>") + "</li>"; }).join("");
				var e2 = $("td-s-ex"); if (document.activeElement !== e2) e2.value = +E.x.toFixed(3); $("td-s-del").disabled = !(typeof sel === "number" && sel > 0 && sel < S.nodes.length - 1);
			}
		}
		function pressed(host, attr, val) { Array.prototype.forEach.call($(host).querySelectorAll("button"), function (b) { b.setAttribute("aria-pressed", b.getAttribute(attr) === val ? "true" : "false"); }); }
		function paint() {
			pressed("td-s-mode", "data-sm", S.sm); pressed("td-s-view", "data-sv", S.sm === "cone" && S.view === "both" ? "home" : S.view);
			Array.prototype.forEach.call(X.root.querySelectorAll("[data-for]"), function (e) { e.hidden = e.getAttribute("data-for").split(" ").indexOf(S.sm) < 0; });
			$("td-s-sp").value = $("td-s-ctlr").value = Math.round(S.u * 100); if (document.activeElement !== $("td-s-u")) $("td-s-u").value = +S.u.toFixed(4);
			["snap", "light", "now", "read", "grid", "hyper", "plane", "smooth"].forEach(function (k) { $("td-s-o-" + k).checked = S[k]; }); $("td-s-hand").setAttribute("aria-pressed", hand ? "true" : "false");
			var pb = $("td-s-play"); pb.hidden = S.sm === "diagram"; pb.textContent = play ? "❚❚ Pause" : S.sm === "cone" ? "▶ Play the flash" : "▶ Fly both paths"; pb.setAttribute("aria-pressed", play ? "true" : "false");
			$("td-s-chips").hidden = S.sm !== "diagram"; $("td-s-pchips").hidden = S.sm !== "path";
		}
		var saveT = 0;
		function save() { clearTimeout(saveT); saveT = setTimeout(function () { if (walk >= 0) return; X.sset({ sp: { sm: S.sm, a: S.a, b: S.b, u: S.u, view: S.view, snap: S.snap, light: S.light, now: S.now, read: S.read, grid: S.grid, hyper: S.hyper, plane: S.plane, p: S.p, nodes: S.nodes, smooth: S.smooth } }); }, 250); }
		function refresh(layout) { paint(); words(); if (layout) resize(); else draw(); save(); }
		function setU(u) { S.u = clamp(+u || 0, -UMAX, UMAX); refresh(); }
		function stop() { play = false; prog = 1; if (S.sm === "cone") S.T = 5; }
		function keepUrl() { try { var u = new URL(location.href); if (u.searchParams.has("sm") && u.searchParams.get("sm") !== S.sm) { ["ea", "eb", "u", "sv", "p", "path", "curve", "walk"].forEach(function (k) { u.searchParams.delete(k); }); u.searchParams.set("sm", S.sm); history.replaceState(null, "", u); } } catch (e) { /* ignore */ } }   /* a link's own picture must not come back on reload after the visitor chose another */
		function setMode(m) { if (MODES.indexOf(m) < 0) return; play = false; prog = 1; S.sm = m; sel = m === "path" ? null : "b"; hand = false; keepUrl(); refresh(true); }

		/* ================= pointer: mouse, pen and touch ================= */
		function at(e) { var b = cv.getBoundingClientRect(); return { x: (e.clientX - b.left) * (cv.clientWidth / b.width) - (V.dx || 0), y: (e.clientY - b.top) * (cv.clientHeight / b.height) - (V.dy || 0) }; }
		function near(p, x, y, d) { return Math.hypot(p.x - x, p.y - y) <= d; }
		function snap(v) { return S.snap ? Math.round(v * 2) / 2 : v; }
		function inR(p, r) { return p.x >= r[0] && p.x <= r[0] + r[2] && p.y >= r[1] && p.y <= r[1] + r[3]; }
		function hit(p, touch) {   /* what is under the pointer? null = nothing (a touch then scrolls the page) */
			var d = touch ? 30 : 16, i, best = null, bd = d;
			if (S.sm === "diagram") {
				(V.views || []).forEach(function (w) { var v = V[w]; if (!v || !inR(p, v.r)) return; ["a", "b"].forEach(function (k) { var e = toView(S[k], w), q = Math.hypot(p.x - v.ox - e.x * v.s, p.y - v.oy + e.ct * v.s) - (k === sel ? 1 : 0); if (q < bd) { bd = q; best = { t: "ev", k: k, w: w }; } }); var h = Math.hypot(p.x - v.hd.x, p.y - v.hd.y); if (h < bd) { bd = h; best = { t: "axis", w: w, k: v.hd.k }; } }); return best;
			}
			if (S.sm === "cone") { if (near(p, V.ph[0], V.ph[1], touch ? 22 : 14)) return { t: "pz" }; if (near(p, V.p[0], V.p[1], touch ? 26 : 15)) return { t: "p" }; if (V.map && inR(p, V.map)) return null; return { t: "turn" }; }
			if (!V.r || !inR(p, V.r)) return null; for (i = 1; i < S.nodes.length; i++) { var n = S.nodes[i], q = Math.hypot(p.x - V.ox - n.x * V.s, p.y - V.oy + n.ct * V.s); if (q < bd) { bd = q; best = { t: "node", i: i }; } }
			if (hand) return { t: "hand" }; if (best) return best;
			var ct = (V.oy - p.y) / V.s; if (ct > 0.2 && ct < endT().ct - 0.2 && Math.abs(PM.x(ct) * V.s + V.ox - p.x) < (touch ? 34 : 24)) return { t: "bend", ct: ct }; return null;
		}
		function moveNode(i, p) { var n = S.nodes, last = n.length - 1, T = n[last].ct, x = (p.x - V.ox) / V.s, ct = (V.oy - p.y) / V.s; if (i === last) { n[last].x = clamp(snap(x), -T * 0.6, T * 0.6); return; } var lo = n[i - 1].ct + 0.1, hi = n[i + 1].ct - 0.1; n[i] = { x: clamp(snap(x), -T, T), ct: clamp(snap(ct), Math.min(lo, hi), Math.max(lo, hi)) }; }
		function down(e) {
			if (e.button) return; var p = at(e), h = hit(p, e.pointerType !== "mouse"); if (!h) return; drag = h; play = false; prog = 1; h.p0 = p; try { cv.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ } cv.classList.add("td-ptr"); cv.focus({ preventScroll: true });
			if (h.t === "ev") { sel = h.k; held = V.rr; var v = V[h.w], q = toView(S[h.k], h.w); h.off = { x: p.x - v.ox - q.x * v.s, y: p.y - v.oy + q.ct * v.s }; }
			else if (h.t === "axis") held = V.rr;
			else if (h.t === "turn") { h.yaw = S.yaw; h.pitch = S.pitch; }
			else if (h.t === "p" || h.t === "pz") h.P = coneP();
			else if (h.t === "node") sel = h.i;
			else if (h.t === "bend") { var i = 1; while (S.nodes[i].ct < h.ct) i++; if (S.nodes.length < 60 && S.nodes[i].ct - S.nodes[i - 1].ct > 0.25) { S.nodes.splice(i, 0, { x: PM.x(h.ct), ct: h.ct }); h.t = "node"; h.i = sel = i; } else drag = null; }
			else if (h.t === "hand") { h.pts = [{ x: 0, ct: 0 }]; }
			refresh();
		}
		function move(e) {
			var p = at(e); if (!drag) { var h = e.pointerType === "mouse" && hit(p, false); cv.style.cursor = !h ? "default" : h.t === "turn" ? "grab" : h.t === "hand" ? "crosshair" : h.t === "bend" ? "ew-resize" : "pointer"; return; }
			var d = drag;
			if (d.t === "ev") { var v = V[d.w], q = { x: snap((p.x - d.off.x - v.ox) / v.s), ct: snap((v.oy - p.y + d.off.y) / v.s) }, mx = v.r[2] / 2 / v.s * 0.96, mt = v.r[3] / 2 / v.s * 0.96; q.x = clamp(q.x, -mx, mx); q.ct = clamp(q.ct, -mt, mt); var hq = fromView(q, d.w); S[d.k] = hq; }
			else if (d.t === "axis") { var w = V[d.w], X1 = p.x - w.ox, Y1 = w.oy - p.y, u = Math.abs(Y1) < 1 ? UMAX * Math.sign(X1) : clamp(X1 / Math.max(Math.abs(Y1), 1), -UMAX, UMAX); if (Y1 < 0) u = -u; u = Math.round((d.w === "ship" ? -u : u) * 100) / 100; S.u = u; }
			else if (d.t === "turn") { S.yaw = d.yaw - (p.x - d.p0.x) * 0.01; S.pitch = clamp(d.pitch + (p.y - d.p0.y) * 0.008, 0, PI / 2); }
			else if (d.t === "p" || d.t === "pz") {
				var P = { x: d.P.x, y: d.P.y, ct: d.P.ct }, X2 = (p.x - d.p0.x) / V.k, Y2 = -(p.y - d.p0.y) / V.k; if (d.t === "pz") P.ct += Y2 / Math.max(0.3, Math.cos(S.pitch)); else { Y2 /= Math.max(0.3, Math.sin(S.pitch)); P.x += X2 * Math.cos(S.yaw) + Y2 * Math.sin(S.yaw); P.y += -X2 * Math.sin(S.yaw) + Y2 * Math.cos(S.yaw); }
				P.x = clamp(snap(P.x), -HC, HC); P.y = clamp(snap(P.y), -HC, HC); P.ct = clamp(snap(P.ct), -HC, HC); S.p = coneShip() ? R.lorentz(P, -S.u) : P;
			}
			else if (d.t === "node") moveNode(d.i, p);
			else if (d.t === "hand") { var T = endT().ct, pt = { x: clamp((p.x - V.ox) / V.s, -T, T), ct: (V.oy - p.y) / V.s }; while (d.pts.length > 1 && d.pts[d.pts.length - 1].ct >= pt.ct - 0.04) d.pts.pop(); if (pt.ct > 0.12 && pt.ct < T - 0.12) d.pts.push(pt); }
			refresh();
		}
		function up() {
			if (!drag) return; var d = drag; drag = null; held = 0;
			if (d.t === "hand" && d.pts.length > 1) { var E = endT(); S.nodes = R.simplify(d.pts.concat([{ x: E.x, ct: E.ct }]), 0.07); sel = null; hand = false; }
			refresh();
		}
		cv.addEventListener("pointerdown", down); cv.addEventListener("pointermove", move); cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
		cv.addEventListener("touchstart", function (e) { if (e.touches.length === 1 && (drag || hit(at(e.touches[0]), true))) e.preventDefault(); }, { passive: false });   /* a finger on something draggable drags it; anywhere else it scrolls the page */
		cv.addEventListener("keydown", function (e) {
			var dx = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0, dy = e.key === "ArrowUp" ? 1 : e.key === "ArrowDown" ? -1 : 0, st = e.shiftKey ? 0.1 : 0.5, k = e.key.toLowerCase(); if (e.ctrlKey || e.metaKey || e.altKey) return; cv.classList.remove("td-ptr");
			if (S.sm === "diagram") { if (k === "a" || k === "b") sel = k; else if (k === "+" || k === "=") S.u = clamp(S.u + 0.05, -UMAX, UMAX); else if (k === "-") S.u = clamp(S.u - 0.05, -UMAX, UMAX); else if (dx || dy) S[sel] = { x: clamp(S[sel].x + dx * st, -1000, 1000), ct: clamp(S[sel].ct + dy * st, -1000, 1000) }; else return; }
			else if (S.sm === "cone") { if (!dx && !dy) return; S.yaw += dx * 0.1; S.pitch = clamp(S.pitch + dy * 0.08, 0, PI / 2); }
			else { var n = S.nodes, L = n.length; if (typeof sel !== "number" || sel < 1 || sel >= L) { if (dx || dy) { if (L < 3) return; sel = 1; } else return; } if (k === "delete" || k === "backspace") removeBend(); else if (dx || dy) { if (sel === L - 1) n[sel].x = clamp(n[sel].x + dx * st, -6, 6); else n[sel] = { x: clamp(n[sel].x + dx * st, -10, 10), ct: clamp(n[sel].ct + dy * st, n[sel - 1].ct + 0.1, n[sel + 1].ct - 0.1) }; } else return; }
			e.preventDefault(); refresh();
		});

		/* ================= controls ================= */
		$("td-s-mode").onclick = function (e) { var b = e.target.closest("button"); if (b) { endWalk(); setMode(b.getAttribute("data-sm")); } };
		$("td-s-view").onclick = function (e) { var b = e.target.closest("button"); if (b) { S.view = b.getAttribute("data-sv"); refresh(true); } };
		$("td-s-sp").oninput = $("td-s-ctlr").oninput = function () { setU(+this.value / 100); };
		$("td-s-u").oninput = function () { setU(num(this.value, -UMAX, UMAX, S.u)); }; $("td-s-u").onchange = function () { this.value = +S.u.toFixed(4); };
		["snap", "light", "now", "read", "grid", "hyper", "plane", "smooth"].forEach(function (k) { $("td-s-o-" + k).onchange = function () { S[k] = this.checked; refresh(); }; });
		[["ax", "a", "x"], ["at", "a", "ct"], ["bx", "b", "x"], ["bt", "b", "ct"]].forEach(function (z) { $("td-s-" + z[0]).oninput = function () { var o = { x: S[z[1]].x, ct: S[z[1]].ct }; o[z[2]] = num(this.value, -1000, 1000, o[z[2]]); S[z[1]] = o; refresh(); }; });
		[["px", "x"], ["py", "y"], ["pt", "ct"]].forEach(function (z) { $("td-s-" + z[0]).oninput = function () { var o = { x: S.p.x, y: S.p.y, ct: S.p.ct }; o[z[1]] = num(this.value, -HC, HC, o[z[1]]); S.p = o; refresh(); }; });
		$("td-s-T").oninput = function () { play = false; S.T = +this.value / 20; refresh(); };
		$("td-s-line").onclick = function () { var h = sub(S.b, S.a), v = R.samePlaceSpeed(h.x, h.ct); if (v === null) v = R.sameMomentSpeed(h.x, h.ct); if (v !== null) setU(v); };
		var PAIRS = [["A clock can go", 3, 5], ["Only light", 4, 4], ["Too far apart", 5, 2], ["Same place", 0, 4], ["Same moment", 4, 0], ["Before A", -2, -5]];
		$("td-s-chips").innerHTML = PAIRS.map(function (p) { return '<button type="button">' + p[0] + "</button>"; }).join(""); $("td-s-chips").onclick = function (e) { var i = Array.prototype.indexOf.call(this.children, e.target.closest("button")); if (i < 0) return; S.a = { x: 0, ct: 0 }; S.b = { x: PAIRS[i][1], ct: PAIRS[i][2] }; sel = "b"; refresh(); };
		var PATHS = [["Straight", [[0, 0], [0, 10]], 0], ["Twin trip at 0.8c", [[0, 0], [4, 5], [0, 10]], 0], ["Smooth there and back", [[0, 0], [2.5, 5], [0, 10]], 1], ["Zigzag", [[0, 0], [1.5, 2], [-1, 5], [1.5, 8], [0, 10]], 0], ["Too fast", [[0, 0], [4.5, 3], [0, 10]], 0]];
		function setPath(l, sm) { S.nodes = l.map(function (n) { return { x: n[0], ct: n[1] }; }); S.smooth = !!sm; sel = null; play = false; prog = 1; }
		$("td-s-pchips").innerHTML = PATHS.map(function (p) { return '<button type="button">' + p[0] + "</button>"; }).join(""); $("td-s-pchips").onclick = function (e) { var i = Array.prototype.indexOf.call(this.children, e.target.closest("button")); if (i < 0) return; setPath(PATHS[i][1], PATHS[i][2]); refresh(); };
		function removeBend() { if (typeof sel === "number" && sel > 0 && sel < S.nodes.length - 1) { S.nodes.splice(sel, 1); sel = null; } }
		$("td-s-del").onclick = function () { removeBend(); refresh(); }; $("td-s-hand").onclick = function () { hand = !hand; refresh(); }; $("td-s-ex").oninput = function () { endT().x = num(this.value, -6, 6, endT().x); refresh(); };
		$("td-s-play").onclick = function () { play = !play; if (play && S.sm === "cone" && S.T >= HC) S.T = -HC; if (play && S.sm === "path" && prog >= 1) prog = 0; refresh(); };
		$("td-s-reset").onclick = function () { stop(); if (S.sm === "diagram") { S.a = { x: 0, ct: 0 }; S.b = { x: 3, ct: 5 }; S.u = 0.6; sel = "b"; } else if (S.sm === "cone") { S.p = { x: 1.5, y: 1, ct: 3 }; S.yaw = -0.6; S.pitch = 0.36; S.u = 0.6; } else setPath(PATHS[1][1], 0); refresh(); };
		$("td-s-link").onclick = function () { var u = new URL(location.href), P = u.searchParams; u.search = ""; u.hash = ""; P = u.searchParams; function n(x) { return String(+x.toFixed(4)); } P.set("tab", "spacetime"); P.set("sm", S.sm); if (S.sm !== "path") { P.set("u", n(S.u)); P.set("sv", S.view); } if (S.sm === "diagram") { P.set("ea", n(S.a.x) + "," + n(S.a.ct)); P.set("eb", n(S.b.x) + "," + n(S.b.ct)); } else if (S.sm === "cone") P.set("p", n(S.p.x) + "," + n(S.p.y) + "," + n(S.p.ct)); else { P.set("path", S.nodes.map(function (z) { return n(z.x) + ":" + n(z.ct); }).join(",")); if (S.smooth) P.set("curve", "1"); } X.copyLink(u.toString()); };
		$("td-s-png").onclick = function () { draw(); X.pngOf(cv, "spacetime-" + S.sm + ".png"); };
		$("td-s-trip").onclick = function () { X.setTab("trip"); };

		/* ================= the guided walk ================= */
		function pose(o) { for (var k in o) S[k] = o[k]; play = false; prog = 1; if (S.sm === "cone") S.T = o.T === undefined ? 5 : o.T; sel = S.sm === "path" ? null : "b"; hand = false; }
		var O = { x: 0, ct: 0 }, plain = { light: false, now: false, read: false, grid: false, hyper: false };
		function mix(a, b) { var o = {}, k; for (k in a) o[k] = a[k]; for (k in b) o[k] = b[k]; return o; }
		var WALK = [
			["A map of space and time", "Across is <b>where</b>, up is <b>when</b>. A dot is an <b>event</b>: one place at one moment. One square is one light-year across and one year up. Drag <b>B</b> around.", mix(plain, { sm: "diagram", view: "home", u: 0, a: O, b: { x: 3, ct: 5 } })],
			["Light goes at 45°", "Light covers one light-year each year, so its path is always a 45° line. Here B lies right on it: <b>only light</b> gets from A to B. The two squares cancel and the interval is <b>0</b>.", mix(plain, { sm: "diagram", view: "home", u: 0, a: O, b: { x: 4, ct: 4 }, light: true })],
			["Distance, with a minus sign", "On a flat map, distances add up as squares. In spacetime the time part is <b>taken away</b>: (Δs)² = (Δx)² − (cΔt)². Here 9 − 25 = −16. A clock flying from A to B shows √16 = <b>4 years</b>, not 5.", mix(plain, { sm: "diagram", view: "home", u: 0, a: O, b: { x: 3, ct: 5 }, light: true })],
			["Now look from a ship", "A ship at 60% of c flies through A and B. Its time line tilts, and its “now” line tilts just as much. For the ship A and B are at the same place, 4 years apart. The bars change, but the yellow one <b>stays the same</b>. Slide the speed.", mix(plain, { sm: "diagram", view: "both", u: 0.6, a: O, b: { x: 3, ct: 5 }, light: true })],
			["Whose “now”?", "These events are too far apart for light to link them. At home A comes first. At 40% of c they happen <b>at the same moment</b>, and for a faster ship <b>B comes first</b>. This flip only happens to spacelike pairs, so no effect ever comes before its cause.", mix(plain, { sm: "diagram", view: "home", u: 0.4, a: O, b: { x: 5, ct: 2 }, light: true, now: true })],
			["The light cone", "Add a second direction in space and the 45° lines become a <b>cone</b>. Above A is its future, below is its past, and outside is “elsewhere”. Turn the picture, drag P, and press <b>Play the flash</b> to see light spread out.", { sm: "cone", view: "home", u: 0.5, p: { x: 1.5, y: 1, ct: 3 }, plane: true, yaw: -0.6, pitch: 0.36 }],
			["The straight path is the longest", "Two people part at A and meet again at B. Each carries a clock. Drag the pink path: every sideways step is <b>taken away</b> from its time, so the straight path always has the <b>most</b> years. Parts faster than light turn red.", { sm: "path", nodes: [{ x: 0, ct: 0 }, { x: 4, ct: 5 }, { x: 0, ct: 10 }], smooth: false }],
			["That is the twin paradox", "The twin who flies away and back takes the bent path, so that twin is younger: 6 years against 10. See it with ships and ages in the <button type=\"button\" class=\"td-lk\" data-go=\"trip\">Twin trip tab</button>, or read the maths in <a href=\"/time-dilation-explained\">Time Dilation Explained</a>.", { sm: "path", nodes: [{ x: 0, ct: 0 }, { x: 4, ct: 5 }, { x: 0, ct: 10 }], smooth: false }]
		];
		var kept = null, KEEP = ["view", "light", "now", "read", "grid", "hyper", "plane"];   /* the visitor's own choices, put back when the walk ends */
		function showWalk(i) {
			if (walk < 0) { kept = {}; KEEP.forEach(function (k) { kept[k] = S[k]; }); }
			walk = clamp(i, 0, WALK.length - 1); var w = WALK[walk]; pose(JSON.parse(JSON.stringify(w[2]))); $("td-walk").hidden = false; $("td-walk-t").textContent = walk + 1 + " of " + WALK.length + " · " + w[0]; $("td-walk-b").innerHTML = w[1];
			$("td-walk-p").disabled = walk === 0; $("td-walk-n").textContent = walk === WALK.length - 1 ? "Finish" : "Next ›"; $("td-s-walk").setAttribute("aria-pressed", "true"); refresh(true);
		}
		function endWalk() { if (walk < 0) return; walk = -1; if (kept) { KEEP.forEach(function (k) { S[k] = kept[k]; }); kept = null; } $("td-walk").hidden = true; $("td-s-walk").setAttribute("aria-pressed", "false"); }
		$("td-s-walk").onclick = function () { if (walk >= 0) { endWalk(); refresh(true); } else showWalk(0); };
		$("td-walk-p").onclick = function () { showWalk(walk - 1); }; $("td-walk-n").onclick = function () { if (walk === WALK.length - 1) { endWalk(); refresh(true); } else showWalk(walk + 1); }; $("td-walk-x").onclick = function () { endWalk(); refresh(true); };
		$("td-walk-b").onclick = function (e) { if (!e.target.closest("[data-go]")) return; endWalk(); refresh(true); X.setTab("trip"); };

		/* ================= start: saved state, then the link ================= */
		function ev(o, d) { return o && isFinite(o.x) && isFinite(o.ct) ? { x: clamp(+o.x, -1000, 1000), ct: clamp(+o.ct, -1000, 1000) } : d; }
		function goodNodes(l) { if (!Array.isArray(l) || l.length < 2 || l.length > 80) return null; var out = []; for (var i = 0; i < l.length; i++) { var n = l[i]; if (!n || !isFinite(n.x) || !isFinite(n.ct) || (i && n.ct - out[i - 1].ct < 0.01) || Math.abs(n.x) > 12) return null; out.push({ x: +n.x, ct: +n.ct }); } var e = out[out.length - 1]; return out[0].x === 0 && out[0].ct === 0 && Math.abs(e.ct - 10) < 1e-6 && Math.abs(e.x) <= 6 ? out : null; }
		(function () {
			var o = X.saved.sp || {}, q = X.q, z, v; if (MODES.indexOf(o.sm) >= 0) S.sm = o.sm; S.a = ev(o.a, S.a); S.b = ev(o.b, S.b); S.u = num(o.u, -UMAX, UMAX, S.u); if (/^(home|ship|both)$/.test(o.view || "")) S.view = o.view;
			["snap", "light", "now", "read", "grid", "hyper", "plane", "smooth"].forEach(function (k) { if (typeof o[k] === "boolean") S[k] = o[k]; }); if (o.p && isFinite(o.p.x) && isFinite(o.p.y) && isFinite(o.p.ct)) S.p = { x: +o.p.x, y: +o.p.y, ct: +o.p.ct }; S.nodes = goodNodes(o.nodes) || S.nodes;
			function list(k, n) { var s = (q.get(k) || "").split(",").map(Number); return s.length === n && s.every(isFinite) && q.get(k) ? s : null; }
			if (MODES.indexOf(q.get("sm")) >= 0) S.sm = q.get("sm"); if ((z = list("ea", 2))) S.a = ev({ x: z[0], ct: z[1] }, S.a); if ((z = list("eb", 2))) S.b = ev({ x: z[0], ct: z[1] }, S.b); if (q.get("u") !== null) S.u = num(q.get("u"), -UMAX, UMAX, S.u); if (/^(home|ship|both)$/.test(q.get("sv") || "")) S.view = q.get("sv");
			if ((z = list("p", 3))) S.p = { x: clamp(z[0], -HC, HC), y: clamp(z[1], -HC, HC), ct: clamp(z[2], -HC, HC) }; if (q.get("path")) { v = goodNodes(q.get("path").split(",").map(function (s) { var a = s.split(":"); return { x: a[0] === "" ? NaN : +a[0], ct: a[1] === undefined ? NaN : +a[1] }; })); if (v) { S.nodes = v; S.smooth = q.get("curve") === "1"; } }
			if (S.sm === "path") sel = null; paint(); words(); if (q.get("walk") === "1") setTimeout(function () { showWalk(0); }, 0);
		})();
		return {
			S: S, resize: resize, draw: draw, setMode: setMode, setU: setU, walk: showWalk, get V() { return V; }, get PM() { return PM; }, hit: hit,
			fromTrip: function (beta) { endWalk(); var b = clamp(beta || 0.8, 0.05, 0.99); setPath([[0, 0], [+(b * 5).toFixed(3), 5], [0, 10]], 0); S.sm = "path"; hand = false; keepUrl(); paint(); words(); save(); X.setTab("spacetime"); },
			step: function (dt) { if (!play) return; if (S.sm === "cone") { S.T += dt * 1.6; if (S.T >= HC) { S.T = HC; play = false; } } else if (S.sm === "path") { prog += dt / 7; if (prog >= 1) { prog = 1; play = false; } } else play = false; if (!play) paint(); if (S.sm === "cone") words(); draw(); }
		};
	};
})();
