/* MES Clicker artwork (window.MESClickArt): everything is drawn by code, so every colour can be chosen.
   Units: the thing you tap sits in a square from -120 to 120 (sheets are 280 wide, for the shadow). make(look, px) paints it once onto its own sheets (base = the part that
   stays, cap = the part that moves when pressed); faces are drawn live on top (they blink and look around). */
(function () {
	"use strict";
	var TAU = Math.PI * 2;
	function rgb(h) { h = String(h || "#888888").replace("#", ""); if (h.length === 3) h = h.replace(/(.)/g, "$1$1"); var n = parseInt(h, 16) || 0; return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
	function hex(a) { return "#" + a.map(function (v) { v = Math.max(0, Math.min(255, Math.round(v))); return (v < 16 ? "0" : "") + v.toString(16); }).join(""); }
	function mix(a, b, t) { a = rgb(a); b = rgb(b); return hex(a.map(function (v, i) { return v + (b[i] - v) * t; })); }
	function lt(c, t) { return mix(c, "#ffffff", t); }
	/* darker but still colourful: towards a deep version of itself, not towards grey */
	function dk(c, t) { var a = rgb(c), m = (a[0] + a[1] + a[2]) / 3; return hex(a.map(function (v) { return (v + (v - m) * t * 0.7) * (1 - t); })); }
	function al(c, t) { var a = rgb(c); return "rgba(" + a[0] + "," + a[1] + "," + a[2] + "," + t + ")"; }
	function lum(c) { var a = rgb(c); return (a[0] * 0.3 + a[1] * 0.59 + a[2] * 0.11) / 255; }
	function rand(s) { var a = s | 0; return function () { a = (a + 0x6D2B79F5) | 0; var t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

	/* ---------- outlines ---------- */
	function P(fn) { var p = new Path2D(); fn(p); return p; }
	function smooth(p, pts) {                                       // closed soft curve through points
		var n = pts.length; for (var i = 0; i < n; i++) { var a = pts[(i + n - 1) % n], b = pts[i], c = pts[(i + 1) % n], d = pts[(i + 2) % n]; if (!i) p.moveTo(b[0], b[1]); p.bezierCurveTo(b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6, c[0] - (d[0] - b[0]) / 6, c[1] - (d[1] - b[1]) / 6, c[0], c[1]); } p.closePath();
	}
	function ring(n, f, x, y) { var o = []; for (var i = 0; i < n; i++) { var a = i / n * TAU - Math.PI / 2, r = f(a, i); o.push([(x || 0) + Math.cos(a) * r, (y || 0) + Math.sin(a) * r]); } return o; }
	function circle(x, y, r, ry) { return P(function (p) { p.ellipse(x, y, r, ry || r, 0, 0, TAU); }); }
	function rrect(x, y, w, h, r) { return P(function (p) { p.roundRect(x, y, w, h, r); }); }
	function heart(x, y, s) { return P(function (p) { p.moveTo(x, y + s * 0.92); p.bezierCurveTo(x - s * 0.35, y + s * 0.62, x - s * 1.12, y + s * 0.2, x - s * 1.05, y - s * 0.34); p.bezierCurveTo(x - s * 0.98, y - s * 0.88, x - s * 0.3, y - s * 1.02, x, y - s * 0.46); p.bezierCurveTo(x + s * 0.3, y - s * 1.02, x + s * 0.98, y - s * 0.88, x + s * 1.05, y - s * 0.34); p.bezierCurveTo(x + s * 1.12, y + s * 0.2, x + s * 0.35, y + s * 0.62, x, y + s * 0.92); p.closePath(); }); }
	function star(x, y, r, k, n) { n = n || 5; return P(function (p) { var o = []; for (var i = 0; i < n * 2; i++) { var a = i / n * Math.PI - Math.PI / 2, q = i % 2 ? r * (k || 0.55) : r; o.push([x + Math.cos(a) * q, y + Math.sin(a) * q]); } round(p, o, r * 0.2); }); }
	function round(p, o, r) { var n = o.length; for (var i = 0; i < n; i++) { var a = o[(i + n - 1) % n], b = o[i], c = o[(i + 1) % n]; if (!i) p.moveTo((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); p.arcTo(b[0], b[1], c[0], c[1], r); } p.closePath(); }
	function tri(x, y, r) { return P(function (p) { round(p, [[x, y - r], [x + r * 0.95, y + r * 0.75], [x - r * 0.95, y + r * 0.75]], r * 0.25); }); }
	function join() { var a = arguments; return P(function (p) { for (var i = 0; i < a.length; i++) p.addPath(a[i]); }); }
	function shift(q, x, y) { return P(function (p) { p.addPath(q, new DOMMatrix([1, 0, 0, 1, x, y])); }); }

	/* ---------- one solid thing: side wall, face, soft light from the upper left, dark lower edge, finish ---------- */
	var K = 1;                                                       // pixels a unit, for the shadows (they ignore the transform)
	var FI = { soft: [0.2, 0.32, 0.12], gloss: [0.32, 0.34, 0.75], jelly: [0.42, 0.2, 0.85], metal: [0.6, 0.55, 0.6], sugar: [0.3, 0.26, 0.15], matte: [0.08, 0.2, 0] };
	function inner(c, path, col, ox, oy, blur, rule) {
		c.save(); c.clip(path, rule || "nonzero"); c.shadowColor = col; c.shadowBlur = blur * K; c.shadowOffsetX = ox * K; c.shadowOffsetY = oy * K; c.fillStyle = "#000";
		var inv = P(function (p) { p.rect(-400, -400, 800, 800); p.addPath(path); }); c.fill(inv, "evenodd"); c.restore();
	}
	function solid(c, path, col, o) {
		o = o || {}; var f = FI[o.fi || "soft"] || FI.soft, d = o.d == null ? 12 : o.d, i, g, rule = o.rule || "nonzero", b = o.b || [-100, -100, 100, 100], jelly = o.fi === "jelly";
		if (o.sh !== 0) { c.save(); c.shadowColor = "rgba(30,10,40,.28)"; c.shadowBlur = 14 * K; c.shadowOffsetY = (d + 7) * K; c.fillStyle = dk(col, 0.4); c.fill(path, rule); c.restore(); }
		for (i = d; i > 0; i -= 1) { c.save(); c.translate(0, i); c.fillStyle = mix(dk(col, 0.42), dk(col, 0.24), 1 - i / d); c.fill(path, rule); c.restore(); }
		var x0 = b[0] + (b[2] - b[0]) * 0.32, y0 = b[1] + (b[3] - b[1]) * 0.24, R = Math.max(b[2] - b[0], b[3] - b[1]) * 0.86;
		if (o.fi === "metal") { g = c.createLinearGradient(b[0], b[1], b[2], b[3]); g.addColorStop(0, lt(col, 0.75)); g.addColorStop(0.22, lt(col, 0.15)); g.addColorStop(0.4, dk(col, 0.22)); g.addColorStop(0.52, lt(col, 0.55)); g.addColorStop(0.7, col); g.addColorStop(1, dk(col, 0.4)); }
		else { g = c.createRadialGradient(x0, y0, 0, x0, y0, R); g.addColorStop(0, lt(col, f[0])); g.addColorStop(0.5, col); g.addColorStop(1, dk(col, f[1])); }
		c.fillStyle = g; if (jelly) c.globalAlpha = 0.93; c.fill(path, rule); c.globalAlpha = 1;
		inner(c, path, al(dk(col, 0.6), jelly ? 0.5 : 0.55), -5, -7, 13, rule); inner(c, path, "rgba(255,255,255," + (0.28 + f[2] * 0.5) + ")", 3.5, 5, 6, rule);
		if (jelly) { c.save(); c.clip(path, rule); g = c.createRadialGradient(b[0] * 0.2 + b[2] * 0.8, b[3], 0, b[0] * 0.2 + b[2] * 0.8, b[3], R * 0.7); g.addColorStop(0, al(lt(col, 0.75), 0.75)); g.addColorStop(1, al(lt(col, 0.7), 0)); c.fillStyle = g; c.fillRect(-130, -130, 260, 260); c.restore(); }
		if (o.fi === "sugar") { c.save(); c.clip(path, rule); var r = rand(77); for (i = 0; i < 520; i++) { c.fillStyle = r() < 0.6 ? "rgba(255,255,255," + (0.35 + r() * 0.6) + ")" : al(dk(col, 0.45), 0.35); c.beginPath(); c.arc(b[0] + r() * (b[2] - b[0]), b[1] + r() * (b[3] - b[1]), 0.5 + r() * 1.1, 0, TAU); c.fill(); } c.restore(); }
	}
	/* the shiny spots of glossy things */
	function shine(c, x, y, w, h, rot, a) { c.save(); c.translate(x, y); c.rotate(rot || 0); var g = c.createLinearGradient(0, -h, 0, h); g.addColorStop(0, "rgba(255,255,255," + a + ")"); g.addColorStop(1, "rgba(255,255,255," + a * 0.12 + ")"); c.fillStyle = g; c.beginPath(); c.ellipse(0, 0, w, h, 0, 0, TAU); c.fill(); c.restore(); }
	function gloss(L) { return (FI[L.fi] || FI.soft)[2]; }

	/* ---------- toppings, scattered evenly inside a region ---------- */
	var T0 = null;
	function spots(region, n, gap, seed, rule) {
		if (!T0) { T0 = document.createElement("canvas").getContext("2d"); }
		var r = rand(seed), out = [], k = 0; while (out.length < n && k++ < 2600) { var x = -110 + r() * 220, y = -110 + r() * 220, ok = T0.isPointInPath(region, x, y, rule || "nonzero"); for (var i = 0; ok && i < out.length; i++) { var a = x - out[i][0], b = y - out[i][1]; if (a * a + b * b < gap * gap) ok = false; } if (ok) out.push([x, y, r(), r()]); } return out;
	}
	var RAIN = ["#ff5d8f", "#ffd23f", "#3bceac", "#4d9de0", "#a06cd5", "#ff8c42"];
	function bit(c, path, col, d) { c.fillStyle = "rgba(40,15,10,.28)"; c.save(); c.translate(1.2, (d || 2) + 1.6); c.fill(path); c.restore(); c.fillStyle = dk(col, 0.3); c.save(); c.translate(0, d || 2); c.fill(path); c.restore(); c.fillStyle = col; c.fill(path); }
	function pick(L, r) { return L.c3 === "rain" ? RAIN[Math.floor(r * 6) % 6] : r < 0.7 ? L.c3 : r < 0.85 ? lt(L.c3, 0.45) : dk(L.c3, 0.18); }
	function toppings(c, L, region, o) {
		o = o || {}; var t = L.top, rule = o.rule; if (!t || t === "none") return; c.save(); c.clip(region, rule || "nonzero");
		if (t === "chips") spots(region, o.chips || 13, 27, 5, rule).forEach(function (s) { c.save(); c.translate(s[0], s[1]); c.rotate(s[2] * 6); var k = 7.5 + s[3] * 4.5, q = P(function (p) { smooth(p, ring(7, function (a, i) { return k * (0.86 + ((i * 37 + s[2] * 90) % 10) / 34); })); }), col = pick(L, s[3] * 0.69); bit(c, q, col, 2.4); c.fillStyle = al(lt(col, 0.7), 0.55); c.beginPath(); c.ellipse(-k * 0.28, -k * 0.36, k * 0.34, k * 0.18, -0.5, 0, TAU); c.fill(); c.restore(); });
		else if (t === "sprinkles") spots(region, o.n || 46, 13, 9, rule).forEach(function (s) { c.save(); c.translate(s[0], s[1]); c.rotate(s[2] * Math.PI); var col = pick(L, s[3]); bit(c, rrect(-6.6, -2.3, 13.2, 4.6, 2.3), col, 1.4); c.fillStyle = "rgba(255,255,255,.55)"; c.fillRect(-4.4, -1.5, 7, 1); c.restore(); });
		else if (t === "dots") spots(region, 26, 19, 3, rule).forEach(function (s) { var k = 4 + s[2] * 2.5, col = pick(L, s[3]); c.save(); c.translate(s[0], s[1]); bit(c, circle(0, 0, k), col, 1.8); c.fillStyle = "rgba(255,255,255,.7)"; c.beginPath(); c.arc(-k * 0.32, -k * 0.35, k * 0.24, 0, TAU); c.fill(); c.restore(); });
		else if (t === "stars" || t === "hearts") spots(region, 17, 25, 4, rule).forEach(function (s) { c.save(); c.translate(s[0], s[1]); c.rotate((s[2] - 0.5) * 1.1); bit(c, t === "stars" ? star(0, 0, 9.5, 0.52) : heart(0, 0, 7), pick(L, s[3]), 1.8); c.restore(); });
		else if (t === "stripes") { c.globalAlpha = 0.88; c.rotate(0.5); for (var i = -8; i < 9; i++) { c.fillStyle = L.c3 === "rain" ? RAIN[(i + 12) % 6] : L.c3; c.fillRect(i * 24 - 5.5, -170, 11, 340); } }
		else if (t === "drizzle") { c.lineCap = "round"; c.lineJoin = "round"; [[dk(L.c3 === "rain" ? "#ff5d8f" : L.c3, 0.3), 2.4], [L.c3 === "rain" ? "#ff5d8f" : L.c3, 0], [al("#ffffff", 0.4), -1.6]].forEach(function (q, k) { c.strokeStyle = q[0]; c.lineWidth = k === 2 ? 1.6 : 6.5; c.beginPath(); for (var x = -120; x <= 120; x += 4) { var y = Math.sin((x + 120) / 240 * Math.PI * 9) * 96 * (1 - 0.0 * x) + q[1] + x * 0.12; if (x === -120) c.moveTo(x, y); else c.lineTo(x, y); } c.stroke(); }); }
		else if (t === "glitter") { var r = rand(12); for (i = 0; i < 240; i++) { c.fillStyle = al(lt(pick(L, r()), r() * 0.8), 0.5 + r() * 0.5); var k = 0.8 + r() * 1.9; c.save(); c.translate(-110 + r() * 220, -110 + r() * 220); c.rotate(r() * 3); c.fillRect(-k, -k, k * 2, k * 2); c.restore(); } }
		else if (t === "swirl") { c.lineCap = "round"; c.strokeStyle = L.c3 === "rain" ? "#ff5d8f" : L.c3; c.lineWidth = 9; c.beginPath(); for (var a = 0; a < TAU * 4; a += 0.1) { var q = 4 + a * 4.4; c.lineTo(Math.cos(a) * q, Math.sin(a) * q); } c.stroke(); }
		c.restore();
	}
	function speck(c, region, col, n, seed) { c.save(); c.clip(region); var r = rand(seed); for (var i = 0; i < n; i++) { c.fillStyle = r() < 0.5 ? al(dk(col, 0.35), 0.35) : al(lt(col, 0.4), 0.4); c.beginPath(); c.ellipse(-100 + r() * 200, -100 + r() * 200, 1 + r() * 2.4, 0.8 + r() * 1.4, r() * 3, 0, TAU); c.fill(); } c.restore(); }

	/* ---------- the things ---------- */
	/* each: name, group, c = standard colours, top, draw(ctx, look) -> paints; f = [x, y, size] of the face; key: 1 = has a base that stays */
	var S = {};
	function def(id, name, grp, c, top, f, draw, base) { S[id] = { id: id, name: name, grp: grp, c: c, top: top, f: f, draw: draw, base: base || null }; }
	var B0 = [-95, -95, 95, 95];
	var cookieP = P2(function (p) { smooth(p, ring(39, function (a, i) { return 92 + [0.5, -0.3, 0.6, 0, -0.5, 0.4, 0.1, -0.4, 0.5, -0.2, 0.3, -0.5, 0.2][i % 13]; })); });
	function P2(fn) { var q = null; return function () { return q || (q = P(fn)); }; }
	def("cookie", "Cookie", "treat", ["#d99a55", "#e9b877", "#5a3018"], "chips", [0, 6, 1], function (c, L) {
		var p = cookieP(); solid(c, p, L.c1, { fi: L.fi, d: 13, b: B0 });
		c.save(); c.clip(p); var g = c.createRadialGradient(-6, -8, 30, 0, 0, 96); g.addColorStop(0, al(L.c2, 0.75)); g.addColorStop(0.62, al(L.c2, 0.25)); g.addColorStop(0.85, al(L.c2, 0)); g.addColorStop(1, al(dk(L.c1, 0.4), 0.45)); c.fillStyle = g; c.fillRect(-120, -120, 240, 240); c.restore();
		speck(c, p, L.c1, 150, 4); c.save(); c.strokeStyle = al(dk(L.c1, 0.45), 0.28); c.lineWidth = 1.6; c.lineCap = "round"; [[-58, -30, -40, -44, -26, -40], [34, 52, 48, 42, 60, 44], [-20, 66, -6, 58, 8, 64], [46, -46, 58, -34, 56, -20]].forEach(function (q) { c.beginPath(); c.moveTo(q[0], q[1]); c.quadraticCurveTo(q[2], q[3], q[4], q[5]); c.stroke(); }); c.restore();
		toppings(c, L, circle(0, 0, 80)); if (gloss(L) > 0.5) shine(c, -34, -58, 34, 13, -0.5, 0.5);
	});
	var ringP = P2(function (p) { p.addPath(P(function (q) { smooth(q, ring(20, function (a, i) { return 92 + (i % 3 - 1); })); })); p.addPath(circle(0, 2, 27, 24)); });
	var iceP = P2(function (p) { smooth(p, ring(22, function (a, i) { return 78 + [4, -3, 5, 0, -5, 4, 1, -4, 6, -2, 3, -4, 2, 5, -4, 0, 4, -2, 3, -5, 2, 0][i]; }, 0, -3)); p.addPath(circle(0, 1, 35, 31)); });
	def("donut", "Donut", "treat", ["#e0a35e", "#ff8fb8", "rain"], "sprinkles", [0, 50, 0.6], function (c, L) {
		solid(c, ringP(), L.c1, { d: 15, b: B0, rule: "evenodd", fi: "soft" }); solid(c, iceP(), L.c2, { d: 5, b: B0, rule: "evenodd", fi: L.fi === "soft" ? "gloss" : L.fi, sh: 0 });
		toppings(c, L, P(function (p) { p.addPath(circle(0, -3, 70)); p.addPath(circle(0, 1, 42, 38)); }), { rule: "evenodd", chips: 11, n: 40 });
		shine(c, -46, -50, 24, 8, -0.75, 0.6); shine(c, 30, -66, 10, 4, 0.4, 0.45);
	});
	def("cupcake", "Cupcake", "treat", ["#7ad3e0", "#ffc1dc", "rain"], "sprinkles", [0, 58, 0.55], function (c, L) {
		var w = P(function (p) { round(p, [[-66, 18], [66, 18], [50, 92], [-50, 92]], 9); }); solid(c, w, L.c1, { d: 7, b: [-66, 18, 66, 92], fi: "soft" });
		c.save(); c.clip(w); for (var i = -6; i < 7; i++) { c.fillStyle = i % 2 ? al(lt(L.c1, 0.6), 0.5) : al(dk(L.c1, 0.4), 0.22); c.beginPath(); c.moveTo(i * 11 - 5, 14); c.lineTo(i * 11 + 5, 14); c.lineTo(i * 8.4 + 4, 100); c.lineTo(i * 8.4 - 4, 100); c.fill(); } c.restore();
		[[0, 10, 82, 26], [0, -20, 66, 24], [0, -48, 47, 21], [2, -72, 27, 17]].forEach(function (q, k) { var b = P(function (p) { smooth(p, ring(16, function (a, i) { return 1; }).map(function (v, i) { return [q[0] + v[0] * q[2] * (1 + (i % 2 ? 0.035 : -0.02)), q[1] + v[1] * q[3] * (1 + (i % 2 ? 0.05 : -0.03))]; })); }); solid(c, b, k % 2 ? lt(L.c2, 0.1) : L.c2, { d: 5, b: [q[0] - q[2], q[1] - q[3], q[0] + q[2], q[1] + q[3]], fi: L.fi, sh: k ? 0 : 1 }); });
		toppings(c, L, P(function (p) { round(p, [[0, -84], [84, 22], [-84, 22]], 20); }), { chips: 9, n: 30 });
		solid(c, circle(4, -93, 13), L.c3 === "rain" ? "#e5383b" : L.c3, { d: 3, b: [-9, -106, 17, -80], fi: "gloss", sh: 0 }); shine(c, 0, -98, 4, 2.4, -0.5, 0.9); shine(c, -36, -54, 14, 5, -0.6, 0.5);
	});
	def("macaron", "Macaron", "treat", ["#c5a3ff", "#fff3c4", "#8f6be0"], "none", [0, -34, 0.8], function (c, L) {
		var top = P(function (p) { p.moveTo(-92, -8); p.bezierCurveTo(-96, -66, -52, -84, 0, -84); p.bezierCurveTo(52, -84, 96, -66, 92, -8); p.quadraticCurveTo(0, 12, -92, -8); }), bot = P(function (p) { p.moveTo(-92, 34); p.quadraticCurveTo(0, 50, 92, 34); p.bezierCurveTo(94, 72, 54, 84, 0, 84); p.bezierCurveTo(-54, 84, -94, 72, -92, 34); });
		function feet(y, s) { return P(function (p) { var o = [], i; for (i = 0; i <= 24; i++) { var x = -93 + i * 7.75; o.push([x, y + (1 - x * x / 8700) * 12 - 8 + (i % 2) * 4 * s]); } for (i = 24; i >= 0; i--) { x = -90 + i * 7.5; o.push([x, y + (1 - x * x / 8700) * 12 + 5 + (i % 3) * 1.6]); } smooth(p, o); }); }
		solid(c, bot, L.c1, { d: 8, b: [-92, 30, 92, 84], fi: L.fi }); solid(c, feet(32, 1), lt(L.c1, 0.14), { d: 2, b: B0, sh: 0 });
		solid(c, P(function (p) { round(p, [[-84, 8], [84, 8], [86, 38], [-86, 38]], 13); }), L.c2, { d: 2, b: [-84, 6, 84, 38], fi: "soft", sh: 0 }); solid(c, feet(1, 1), lt(L.c1, 0.14), { d: 2, b: B0, sh: 0 });
		solid(c, top, L.c1, { d: 0, b: [-92, -84, 92, 4], fi: L.fi, sh: 0 }); toppings(c, L, P(function (p) { p.ellipse(0, -40, 76, 36, 0, 0, TAU); }), { chips: 8, n: 26 }); shine(c, -40, -62, 26, 9, -0.42, 0.35 + gloss(L) * 0.4);
	});
	def("icecream", "Ice cream", "treat", ["#e8b36a", "#9be8c8", "#5a3018"], "chips", [0, -26, 0.85], function (c, L) {
		var cone = P(function (p) { round(p, [[-52, 14], [52, 14], [0, 112]], 7); }); solid(c, cone, L.c1, { d: 4, b: [-52, 14, 52, 112] });
		c.save(); c.clip(cone); c.strokeStyle = al(dk(L.c1, 0.4), 0.5); c.lineWidth = 3; for (var i = -8; i < 12; i++) { c.beginPath(); c.moveTo(i * 17 - 60, 0); c.lineTo(i * 17 + 20, 120); c.moveTo(i * 17 + 20, 0); c.lineTo(i * 17 - 60, 120); c.stroke(); } c.restore();
		var s = P(function (p) { smooth(p, [[-70, -30], [-52, -76], [0, -98], [52, -76], [70, -30], [74, 2], [60, 22], [44, 14], [32, 34], [16, 16], [0, 24], [-16, 14], [-30, 28], [-46, 14], [-62, 24], [-74, 2]]); }); solid(c, s, L.c2, { d: 5, b: [-72, -98, 72, 30], fi: L.fi });
		toppings(c, L, P(function (p) { p.ellipse(0, -36, 60, 52, 0, 0, TAU); }), { chips: 9, n: 32 }); shine(c, -30, -70, 22, 9, -0.6, 0.35 + gloss(L) * 0.4);
	});
	def("lolly", "Lollipop", "treat", ["#ff5d8f", "#ffffff", "#ffd23f"], "none", [0, -20, 0.95], function (c, L) {
		solid(c, rrect(-6, 40, 12, 78, 6), "#f6f1ea", { d: 2, b: [-6, 40, 6, 118] }); var p = circle(0, -20, 84); solid(c, p, L.c1, { d: 9, b: [-84, -104, 84, 64], fi: L.fi === "soft" ? "gloss" : L.fi });
		c.save(); c.clip(p); c.translate(0, -20); for (var k = 0; k < 6; k++) { c.fillStyle = k % 2 ? al(L.c2, 0.92) : al(L.c3 === "rain" ? RAIN[k] : mix(L.c1, L.c3, 0.5), 0.55); c.beginPath(); for (var r = 0; r <= 90; r += 3) { var a = k / 6 * TAU + r * 0.032; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } for (r = 90; r >= 0; r -= 3) { a = (k + 0.55) / 6 * TAU + r * 0.032; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.fill(); } c.restore();
		inner(c, p, "rgba(60,0,40,.4)", -5, -8, 14); inner(c, p, "rgba(255,255,255,.7)", 3, 5, 5); toppings(c, L, circle(0, -20, 72), { chips: 9, n: 30 }); shine(c, -34, -66, 28, 12, -0.6, 0.75);
	});
	def("heart", "Candy heart", "treat", ["#ff6b9d", "#ffd1e3", "#ffffff"], "none", [0, -8, 1], function (c, L) { var p = heart(0, 4, 88); solid(c, p, L.c1, { d: 14, b: B0, fi: L.fi === "soft" ? "gloss" : L.fi }); c.save(); c.strokeStyle = al(L.c2, 0.75); c.lineWidth = 4; c.stroke(heart(0, 3, 74)); c.restore(); toppings(c, L, heart(0, 2, 68), { chips: 10, n: 36 }); shine(c, -46, -44, 24, 12, -0.7, 0.75); shine(c, -66, -14, 5, 9, 0.2, 0.5); });
	def("gummy", "Gummy bear", "treat", ["#39d98a", "#b8ffd9", "#ffffff"], "none", [0, -48, 0.72], function (c, L) {
		var fi = L.fi === "soft" ? "jelly" : L.fi, o = { d: 5, fi: fi }; function q(p, b, s) { o.b = b; o.sh = s ? 1 : 0; solid(c, p, L.c1, o); }
		q(circle(-40, -88, 17), [-57, -105, -23, -71]); q(circle(40, -88, 17), [23, -105, 57, -71]); q(circle(-40, 80, 27, 23), [-67, 57, -13, 103], 1); q(circle(40, 80, 27, 23), [13, 57, 67, 103], 1);
		q(circle(0, 34, 56, 60), [-56, -26, 56, 94], 1); q(circle(-52, 20, 21, 27), [-73, -7, -31, 47]); q(circle(52, 20, 21, 27), [31, -7, 73, 47]); q(circle(0, -50, 53, 46), [-53, -96, 53, -4]);
		c.fillStyle = al(L.c2, 0.35); c.beginPath(); c.ellipse(0, 44, 32, 34, 0, 0, TAU); c.fill(); toppings(c, L, circle(0, 40, 40), { chips: 5, n: 18 }); shine(c, -24, -76, 16, 7, -0.5, 0.85); shine(c, -26, 8, 9, 16, 0.3, 0.55);
	});
	def("star", "Star biscuit", "treat", ["#f0b860", "#fff1b8", "#ff8c42"], "dots", [0, 6, 0.85], function (c, L) { var p = star(0, 6, 104, 0.58); solid(c, p, L.c1, { d: 13, b: B0, fi: "soft" }); speck(c, p, L.c1, 90, 2); var q = star(0, 5, 84, 0.58); solid(c, q, L.c2, { d: 4, b: B0, fi: L.fi, sh: 0 }); toppings(c, L, star(0, 5, 74, 0.6), { chips: 9, n: 30 }); shine(c, -20, -44, 14, 6, -0.9, 0.35 + gloss(L) * 0.4); });
	def("pancake", "Pancakes", "treat", ["#e2a04e", "#a8501a", "#ffe28a"], "none", [0, -26, 0.8], function (c, L) {
		c.save(); [[0, 66, 96], [3, 40, 92], [-2, 14, 94], [0, -14, 90]].forEach(function (q, k) { var p = P(function (r) { r.roundRect(q[0] - q[2], q[1] - 14, q[2] * 2, 32, 16); }); solid(c, p, mix(L.c1, k % 2 ? "#fff0d0" : L.c1, 0.16), { d: 4, b: [-96, q[1] - 14, 96, q[1] + 18], sh: k ? 0 : 1 }); }); c.restore();
		solid(c, circle(0, -34, 88, 42), L.c1, { d: 0, b: [-88, -76, 88, 8], sh: 0 }); var s = P(function (p) { smooth(p, [[-66, -40], [-40, -64], [0, -68], [44, -62], [68, -38], [72, -8], [66, 28], [56, 30], [52, 2], [36, -4], [26, 14], [18, 52], [8, 50], [6, 6], [-14, 0], [-28, 12], [-34, 34], [-44, 32], [-46, -4], [-64, -16]]); });
		solid(c, s, L.c2, { d: 3, b: [-72, -68, 72, 52], fi: "gloss", sh: 0 }); solid(c, P(function (p) { round(p, [[-22, -74], [12, -80], [26, -66], [-8, -58]], 4); }), L.c3 === "rain" ? "#ffe28a" : L.c3, { d: 9, b: [-22, -80, 26, -58], sh: 0 }); toppings(c, L, P(function (p) { p.ellipse(0, -36, 70, 28, 0, 0, TAU); }), { chips: 7, n: 24 }); shine(c, -38, -50, 16, 5, -0.4, 0.7);
	});
	def("duck", "Rubber duck", "treat", ["#ffd52e", "#ff8a1f", "#ffffff"], "none", [6, -50, 0.62], function (c, L) {
		var fi = L.fi === "soft" ? "gloss" : L.fi; solid(c, P(function (p) { smooth(p, [[-104, 0], [-84, 14], [-52, 4], [-10, -2], [40, 2], [84, 18], [94, 50], [66, 84], [0, 94], [-62, 84], [-94, 46]]); }), L.c1, { d: 7, b: [-104, -4, 94, 94], fi: fi }); solid(c, circle(6, -48, 54, 51), L.c1, { d: 0, b: [-48, -99, 60, 3], fi: fi, sh: 0 });
		solid(c, P(function (p) { smooth(p, [[-62, 34], [-20, 26], [18, 38], [8, 64], [-28, 72], [-58, 58]]); }), lt(L.c1, 0.1), { d: 3, b: [-62, 26, 18, 72], fi: fi, sh: 0 }); solid(c, P(function (p) { smooth(p, [[-16, -36], [6, -42], [28, -36], [36, -28], [26, -17], [6, -13], [-14, -17], [-24, -28]]); }), L.c2, { d: 3, b: [-24, -42, 36, -13], fi: "gloss", sh: 0 });
		toppings(c, L, P(function (p) { p.ellipse(30, 44, 42, 32, 0, 0, TAU); }), { chips: 5, n: 16 }); shine(c, -12, -82, 18, 7, -0.4, 0.75);
	});
	def("kitty", "Kitty bun", "treat", ["#ffe3c2", "#ff9fb5", "#ffb85c"], "none", [0, 12, 1.05], function (c, L) {
		var p = P(function (q) { smooth(q, [[-84, -84], [-62, -84], [-34, -62], [0, -66], [34, -62], [62, -84], [84, -84], [86, -40], [94, 14], [70, 66], [0, 86], [-70, 66], [-94, 14], [-86, -40]]); }); solid(c, p, L.c1, { d: 12, b: B0, fi: L.fi });
		c.fillStyle = al(L.c2, 0.85); c.fill(P(function (q) { round(q, [[-76, -72], [-48, -56], [-72, -36]], 6); round(q, [[76, -72], [48, -56], [72, -36]], 6); })); c.save(); c.clip(p); c.fillStyle = al(L.c3 === "rain" ? "#ffb85c" : L.c3, 0.75);[[-14, -70, 8, 24], [0, -72, 8, 30], [14, -70, 8, 24], [-94, 6, 22, 6], [-94, 22, 20, 6], [94, 6, 22, 6], [94, 22, 20, 6]].forEach(function (q) { c.beginPath(); c.ellipse(q[0], q[1], q[2] * (q[2] < 10 ? 0.55 : 1), q[3], 0, 0, TAU); c.fill(); }); c.restore();
		toppings(c, L, P(function (q) { q.ellipse(0, 14, 74, 50, 0, 0, TAU); }), { chips: 9, n: 30 }); shine(c, -46, -46, 22, 8, -0.5, 0.3 + gloss(L) * 0.4);
	});
	/* ---- clickers: a base that stays and a cap that goes down ---- */
	function capText(c, L, y, s) { if (!L.tx) return; c.save(); c.fillStyle = L.c3 === "rain" ? "#ffffff" : L.c3; c.textAlign = "center"; c.textBaseline = "middle"; var n = Array.from(L.tx).length; c.font = "800 " + (n > 2 ? s * 0.55 : n > 1 ? s * 0.78 : s) + "px system-ui, -apple-system, 'Segoe UI', sans-serif"; c.fillText(L.tx, 0, y); c.restore(); }
	function keyBase(c, L, path) { solid(c, path, L.c2, { d: 16, b: [-104, -90, 104, 104], fi: "gloss" }); }
	function well(c, path, L) { c.fillStyle = dk(L.c2, 0.62); c.fill(path); inner(c, path, "rgba(0,0,0,.6)", 0, 9, 10); }
	def("key", "Key cap", "clicker", ["#ffffff", "#8f7bff", "#6a4dff"], "none", [0, -18, 0.95], function (c, L) {
		var skirt = P(function (p) { round(p, [[-66, -72], [66, -72], [84, 58], [-84, 58]], 20); }); solid(c, skirt, dk(L.c1, 0.1), { d: 9, b: [-84, -72, 84, 58], fi: L.fi === "jelly" ? "jelly" : "soft" }); var t = rrect(-60, -76, 120, 108, 24); solid(c, t, lt(L.c1, 0.05), { d: 0, b: [-60, -76, 60, 32], fi: L.fi, sh: 0 }); inner(c, t, al(dk(L.c1, 0.5), 0.35), 0, 7, 12); toppings(c, L, rrect(-52, -68, 104, 92, 18), { chips: 7, n: 26 }); capText(c, L, -20, 62);
	}, function (c, L) { keyBase(c, L, rrect(-104, -86, 208, 184, 38)); well(c, rrect(-90, -72, 180, 154, 28), L); });
	def("kheart", "Heart clicker", "clicker", ["#ff7eb6", "#fff0f6", "#ffffff"], "none", [0, -22, 0.9], function (c, L) { var p = heart(0, -10, 66); solid(c, p, L.c1, { d: 18, b: [-70, -78, 70, 52], fi: L.fi === "soft" ? "gloss" : L.fi }); toppings(c, L, heart(0, -12, 54), { chips: 7, n: 24 }); capText(c, L, -18, 48); shine(c, -34, -48, 17, 8, -0.7, 0.7); }, function (c, L) { keyBase(c, L, heart(0, 4, 100)); well(c, heart(0, 3, 82), L); });
	def("kpaw", "Paw clicker", "clicker", ["#fff3e6", "#c78f5e", "#ff9fb5"], "none", [0, 14, 0.7], function (c, L) {
		var p = P(function (q) { smooth(q, ring(20, function (a) { return 74 + 1.2 * Math.sin(a * 5); }, 0, -12)); }); solid(c, p, L.c1, { d: 18, b: [-76, -88, 76, 64], fi: L.fi }); var t = L.c3 === "rain" ? "#ff9fb5" : L.c3; [[-40, -34, 13, 17, -0.5], [-14, -56, 13, 18, -0.12], [14, -56, 13, 18, 0.12], [40, -34, 13, 17, 0.5]].forEach(function (q) { c.save(); c.translate(q[0], q[1]); c.rotate(q[4]); solid(c, circle(0, 0, q[2], q[3]), t, { d: 1, b: [-13, -18, 13, 18], fi: "gloss", sh: 0 }); c.restore(); });
		solid(c, P(function (q) { smooth(q, [[0, -22], [24, -8], [38, 14], [26, 34], [0, 28], [-26, 34], [-38, 14], [-24, -8]]); }), t, { d: 1, b: [-38, -22, 38, 34], fi: "gloss", sh: 0 }); toppings(c, L, circle(0, -12, 62), { chips: 7, n: 22 });
	}, function (c, L) { keyBase(c, L, circle(0, 2, 101)); well(c, circle(0, 0, 86), L); });
	def("arcade", "Arcade button", "clicker", ["#ff3b3b", "#2b2f45", "#ffffff"], "none", [0, -30, 0.95], function (c, L) { var p = circle(0, -16, 72, 62); solid(c, p, L.c1, { d: 26, b: [-72, -78, 72, 46], fi: L.fi === "soft" ? "gloss" : L.fi }); inner(c, circle(0, -20, 56, 46), "rgba(255,255,255,.35)", 0, 5, 7); toppings(c, L, circle(0, -20, 54, 44), { chips: 7, n: 24 }); capText(c, L, -22, 46); shine(c, -26, -52, 22, 9, -0.4, 0.8); }, function (c, L) { solid(c, circle(0, 26, 104, 78), L.c2, { d: 15, b: [-104, -52, 104, 104], fi: "gloss" }); solid(c, circle(0, 20, 88, 66), "#c9cfdb", { d: 3, b: [-88, -46, 88, 86], fi: "metal", sh: 0 }); well(c, circle(0, 20, 78, 60), L); });
	def("popit", "Bubble pop", "clicker", ["#5fd4ff", "#ffe066", "#ffffff"], "none", [0, -8, 0.9], function (c, L) { var p = circle(0, -4, 66); solid(c, p, L.c1, { d: 10, b: [-66, -70, 66, 62], fi: L.fi === "soft" ? "jelly" : L.fi }); toppings(c, L, circle(0, -6, 52), { chips: 7, n: 24 }); capText(c, L, -4, 48); shine(c, -26, -38, 20, 11, -0.6, 0.9); shine(c, 28, 28, 12, 6, -0.7, 0.35); }, function (c, L) { var b = P(function (p) { smooth(p, ring(32, function (a) { return 97 + 7 * Math.cos(a * 8); })); }); solid(c, b, L.c2, { d: 11, b: B0, fi: "soft" }); well(c, circle(0, 0, 73), { c2: lt(L.c2, 0.1) }); });
	def("gem", "Gem", "clicker", ["#6ee7ff", "#c4b5fd", "#ffffff"], "none", [0, 0, 0.8], function (c, L) {
		var o = [[-54, -78], [54, -78], [98, -28], [0, 98], [-98, -28]], p = P(function (q) { round(q, o, 8); }); solid(c, p, L.c1, { d: 7, b: B0, fi: "jelly" }); c.save(); c.clip(p);
		[[[-54, -78], [-32, -28], [-98, -28], 0.55, 1], [[-54, -78], [0, -78], [-32, -28], 0.25, 1], [[0, -78], [32, -28], [-32, -28], 0.7, 1], [[0, -78], [54, -78], [32, -28], 0.12, 1], [[54, -78], [98, -28], [32, -28], 0.2, 0], [[-98, -28], [-32, -28], [0, 98], 0.3, 1], [[-32, -28], [32, -28], [0, 98], 0.1, 1], [[32, -28], [98, -28], [0, 98], 0.32, 0]].forEach(function (q) { c.fillStyle = q[4] ? "rgba(255,255,255," + q[3] + ")" : al(dk(L.c2, 0.35), q[3]); c.beginPath(); c.moveTo(q[0][0], q[0][1]); c.lineTo(q[1][0], q[1][1]); c.lineTo(q[2][0], q[2][1]); c.fill(); });
		c.fillStyle = al(L.c2, 0.4); c.beginPath(); c.moveTo(-32, -28); c.lineTo(32, -28); c.lineTo(0, 98); c.fill(); c.strokeStyle = "rgba(255,255,255,.75)"; c.lineWidth = 2; c.beginPath(); [[-98, -28, 98, -28], [-54, -78, -32, -28], [-32, -28, 0, -78], [0, -78, 32, -28], [32, -28, 54, -78], [-32, -28, 0, 98], [32, -28, 0, 98]].forEach(function (q) { c.moveTo(q[0], q[1]); c.lineTo(q[2], q[3]); }); c.stroke(); c.restore(); toppings(c, L, P(function (q) { round(q, [[-50, -66], [50, -66], [82, -26], [0, 80], [-82, -26]], 8); }), { chips: 7, n: 26 }); shine(c, -44, -60, 18, 6, -0.3, 0.85);
	});

	/* ---------- faces, drawn live: o = {t seconds, p pressed 0-1, lx, ly where it looks -1..1} ---------- */
	var FACES = { none: "No face", happy: "Happy", joy: "Joy", sleepy: "Sleepy", wink: "Wink", wow: "Wow", cool: "Cool", cat: "Kitty", love: "In love", silly: "Silly", shy: "Shy" };
	function face(c, id, x, y, s, o) {
		if (!id || id === "none") return; o = o || {}; var t = o.t || 0, bl = (t % 4.3) < 0.13 && !o.still, sq = o.p > 0.35, ink = "#3b2230"; c.save(); c.translate(x, y); c.scale(s, s); c.lineCap = "round"; c.lineJoin = "round"; c.strokeStyle = ink; c.fillStyle = ink; c.lineWidth = 5; var ex = 27, ey = -7, lx = (o.lx || 0) * 3, ly = (o.ly || 0) * 2.4;
		function arc(x, y, r, a, b) { c.beginPath(); c.arc(x, y, r, a, b); c.stroke(); }
		function eye(x, k) { c.fillStyle = ink; c.beginPath(); c.ellipse(x + lx, ey + ly, 8.2 * (k || 1), 10.4 * (k || 1), 0, 0, TAU); c.fill(); c.fillStyle = "#fff"; c.beginPath(); c.arc(x - 2.6 + lx, ey - 4 + ly, 3.3 * (k || 1), 0, TAU); c.arc(x + 3 + lx, ey + 3.6 + ly, 1.6, 0, TAU); c.fill(); }
		function shut(x) { c.beginPath(); c.moveTo(x - 9, ey); c.quadraticCurveTo(x, ey + 6, x + 9, ey); c.stroke(); }
		function squeeze(x, d) { c.beginPath(); c.moveTo(x - 8 * d, ey - 8); c.lineTo(x + 6 * d, ey); c.lineTo(x - 8 * d, ey + 8); c.stroke(); }
		function mouth(w, h) { c.fillStyle = "#8c2f45"; c.beginPath(); c.moveTo(-w, 12); c.quadraticCurveTo(0, 7, w, 12); c.bezierCurveTo(w, 12 + h, -w, 12 + h, -w, 12); c.fill(); c.save(); c.clip(); c.fillStyle = "#ff8fa3"; c.beginPath(); c.ellipse(0, 12 + h * 0.85, w * 0.7, h * 0.45, 0, 0, TAU); c.fill(); c.restore(); }
		c.fillStyle = "rgba(255,95,125," + (id === "shy" ? 0.62 : 0.38) + ")"; c.beginPath(); c.ellipse(-46, 9, 11, 7, 0, 0, TAU); c.ellipse(46, 9, 11, 7, 0, 0, TAU); c.fill();
		if (sq && id !== "cool") { squeeze(-ex, 1); squeeze(ex, -1); mouth(11, 17); c.restore(); return; }
		if (id === "happy" || id === "shy" || id === "cat" || id === "silly") { if (bl) { shut(-ex); shut(ex); } else { eye(-ex); eye(ex); } }
		if (id === "happy") { c.beginPath(); c.moveTo(-11, 12); c.quadraticCurveTo(0, 23, 11, 12); c.stroke(); }
		else if (id === "joy") { arc(-ex, ey + 4, 9, Math.PI * 1.08, Math.PI * 1.92); arc(ex, ey + 4, 9, Math.PI * 1.08, Math.PI * 1.92); mouth(15, 20); }
		else if (id === "sleepy") { shut(-ex); shut(ex); c.fillStyle = ink; c.beginPath(); c.ellipse(0, 16, 4.5, 3.6 + Math.sin(t * 1.6) * 1.6, 0, 0, TAU); c.fill(); if (!o.still) { c.font = "800 15px system-ui,sans-serif"; var z = (t * 0.45) % 1; c.globalAlpha = Math.sin(z * Math.PI); c.fillText("z", 50 + z * 12, -22 - z * 26); c.globalAlpha = 1; } }
		else if (id === "wink") { eye(-ex); c.beginPath(); c.moveTo(ex - 9, ey + 1); c.quadraticCurveTo(ex, ey - 7, ex + 9, ey + 1); c.stroke(); c.beginPath(); c.moveTo(-10, 12); c.quadraticCurveTo(2, 23, 13, 9); c.stroke(); }
		else if (id === "wow") { eye(-ex, 1.18); eye(ex, 1.18); c.fillStyle = "#8c2f45"; c.beginPath(); c.ellipse(0, 19, 6.5, 8.5, 0, 0, TAU); c.fill(); }
		else if (id === "cool") { c.fillStyle = "#1b1b26"; c.beginPath(); c.roundRect(-47, -19, 40, 25, [5, 5, 13, 13]); c.roundRect(7, -19, 40, 25, [5, 5, 13, 13]); c.rect(-10, -17, 20, 5); c.fill(); c.strokeStyle = "rgba(255,255,255,.6)"; c.lineWidth = 3; c.beginPath(); c.moveTo(-39, -3); c.lineTo(-29, -14); c.moveTo(15, -3); c.lineTo(25, -14); c.stroke(); c.strokeStyle = ink; c.lineWidth = 5; c.beginPath(); c.moveTo(-8, 17); c.quadraticCurveTo(5, 22, 14, 12); c.stroke(); }
		else if (id === "cat") { c.lineWidth = 4; c.beginPath(); c.moveTo(-13, 10); c.quadraticCurveTo(-7, 19, 0, 10); c.quadraticCurveTo(7, 19, 13, 10); c.stroke(); c.fillStyle = "#ff8fa3"; c.beginPath(); c.moveTo(-5, 4); c.lineTo(5, 4); c.lineTo(0, 10); c.fill(); c.lineWidth = 2.6; c.beginPath(); [[-40, 4, -64, 0], [-40, 12, -64, 15], [40, 4, 64, 0], [40, 12, 64, 15]].forEach(function (q) { c.moveTo(q[0], q[1]); c.lineTo(q[2], q[3]); }); c.stroke(); }
		else if (id === "love") { var k = 1 + 0.08 * Math.sin(t * 6); c.fillStyle = "#ff2e63"; c.fill(heart(-ex, ey, 12 * k)); c.fill(heart(ex, ey, 12 * k)); mouth(12, 16); }
		else if (id === "silly") { c.beginPath(); c.moveTo(-12, 11); c.quadraticCurveTo(0, 17, 12, 11); c.stroke(); c.fillStyle = "#ff7d95"; c.beginPath(); c.roundRect(-1, 13, 12, 14, [0, 0, 6, 6]); c.fill(); }
		else if (id === "shy") { c.lineWidth = 4; c.beginPath(); c.moveTo(-6, 14); c.quadraticCurveTo(-3, 18, 0, 14); c.quadraticCurveTo(3, 18, 6, 14); c.stroke(); }
		c.restore();
	}

	/* ---------- the pointer you tap with (its hot spot is 0,0) ---------- */
	var PTR = { none: "Plain", hand: "Hand", paw: "Paw", wand: "Wand", star: "Star", heart: "Heart", spoon: "Spoon", rocket: "Rocket", fish: "Fish" };
	function pointer(c, id, x, y, s, col, a, down) {
		if (!id || id === "none") return; c.save(); c.translate(x, y); c.scale(s, s); c.globalAlpha = a == null ? 1 : a; if (down) c.scale(0.9, 0.9); var k0 = K; K = 1; var o = { d: 2, fi: "gloss", b: [-20, -10, 40, 60] };
		if (id === "hand") { c.rotate(-0.25); [[-22, 31, 28, 14, 7], [-8, 26, 46, 34, 14], [-8, 0, 15, 46, 7.5], [25, 24, 12, 22, 6], [15.5, 21, 12, 24, 6], [5.5, 19, 12.5, 25, 6.2]].forEach(function (q, k) { var y = rrect(q[0], q[1], q[2], q[3], q[4]); solid(c, y, col, { d: k ? 0 : 2, fi: "soft", b: [q[0] - 4, q[1] - 4, q[0] + q[2] + 4, q[1] + q[3] + 6], sh: k < 3 ? 1 : 0 }); if (k > 2) { c.strokeStyle = al(dk(col, 0.45), 0.35); c.lineWidth = 1; c.stroke(y); } }); solid(c, rrect(-6, 56, 42, 13, 5), "#ffffff", { d: 1, b: [-6, 56, 36, 69], sh: 0 }); c.fillStyle = "rgba(255,255,255,.75)"; c.beginPath(); c.roundRect(-5, 3, 9, 10, 4.5); c.fill(); }
		else if (id === "paw") { c.translate(2, 24); solid(c, circle(0, 6, 25, 26), col, { d: 3, fi: "soft", b: [-25, -20, 25, 32] }); c.fillStyle = "#ff9fb5"; [[-14, -6, 5, 7], [-5, -13, 5, 7], [6, -13, 5, 7], [15, -6, 5, 7]].forEach(function (q) { c.beginPath(); c.ellipse(q[0], q[1], q[2], q[3], 0, 0, TAU); c.fill(); }); c.beginPath(); c.ellipse(0, 10, 12, 9.5, 0, 0, TAU); c.fill(); }
		else if (id === "wand") { c.rotate(-0.5); solid(c, rrect(-3.5, 14, 7, 54, 3.5), "#f5e6ff", { d: 1, b: [-4, 14, 4, 68] }); solid(c, star(0, 4, 19, 0.5), col, o); }
		else if (id === "star") solid(c, star(0, 12, 24, 0.52), col, { d: 3, fi: "gloss", b: [-24, -12, 24, 36] });
		else if (id === "heart") solid(c, heart(0, 13, 19), col, { d: 3, fi: "gloss", b: [-20, -8, 20, 32] });
		else if (id === "spoon") { c.rotate(-0.55); solid(c, rrect(-3.5, 22, 7, 50, 3.5), col, { d: 1, fi: "metal", b: [-4, 22, 4, 72] }); solid(c, circle(0, 13, 13, 17), col, { d: 2, fi: "metal", b: [-13, -4, 13, 30] }); }
		else if (id === "rocket") { c.rotate(-0.5); c.fillStyle = "#ffb703"; c.beginPath(); c.moveTo(-7, 44); c.quadraticCurveTo(0, 66 + (down ? 10 : 0), 7, 44); c.fill(); solid(c, P(function (p) { round(p, [[-20, 46], [-9, 26], [9, 26], [20, 46]], 3); }), dk(col, 0.25), { d: 1, b: [-20, 26, 20, 46] }); solid(c, P(function (p) { p.moveTo(0, -2); p.bezierCurveTo(16, 12, 13, 34, 9, 46); p.lineTo(-9, 46); p.bezierCurveTo(-13, 34, -16, 12, 0, -2); }), col, { d: 1, fi: "gloss", b: [-14, -2, 14, 46], sh: 0 }); solid(c, circle(0, 20, 5), "#cdeffd", { d: 0, b: [-5, 15, 5, 25], sh: 0 }); }
		else if (id === "fish") { c.rotate(0.6); c.translate(30, 0); solid(c, P(function (p) { round(p, [[22, 0], [42, -15], [38, 0], [42, 15]], 3); }), dk(col, 0.15), { d: 1, b: [22, -15, 42, 15] }); solid(c, circle(0, 0, 27, 16), col, { d: 2, fi: "gloss", b: [-27, -16, 27, 16], sh: 0 }); c.fillStyle = "#fff"; c.beginPath(); c.arc(-14, -3, 5, 0, TAU); c.fill(); c.fillStyle = "#222"; c.beginPath(); c.arc(-15, -3, 2.6, 0, TAU); c.fill(); }
		K = k0; c.restore();
	}

	/* ---------- backgrounds: two colours + a pattern ---------- */
	var BGS = { rays: "Sun rays", dots: "Dots", hearts: "Hearts", stars: "Stars", clouds: "Clouds", checks: "Checks", bubbles: "Bubbles", hills: "Hills", space: "Space", plain: "Plain" };
	function background(c, L, w, h, t, px, py) {
		var a = L.b1, b = L.b2, g = c.createLinearGradient(0, 0, 0, h), i, j, r, k = Math.max(w, h), u = Math.max(26, k / 22); g.addColorStop(0, a); g.addColorStop(1, b); c.fillStyle = g; c.fillRect(0, 0, w, h); c.save(); var li = lum(a) + lum(b) > 1.1 ? 0.42 : 0.13, ink = "rgba(255,255,255," + li + ")"; c.fillStyle = ink;
		if (L.bg === "rays") { c.translate(px, py); c.rotate(t * 0.05); for (i = 0; i < 14; i++) { c.rotate(TAU / 14); c.beginPath(); c.moveTo(0, 0); c.lineTo(k * 1.5, -k * 0.17); c.lineTo(k * 1.5, k * 0.17); c.fill(); } c.setTransform(c.getTransform()); }
		else if (L.bg === "dots" || L.bg === "hearts" || L.bg === "stars") { var gap = u * 2.6, off = (t * 9) % (gap * 2), q = L.bg === "hearts" ? heart(0, 0, u * 0.42) : L.bg === "stars" ? star(0, 0, u * 0.6, 0.5) : circle(0, 0, u * 0.42); for (i = -2; i < w / gap + 2; i++) for (j = -3; j < h / gap + 2; j++) { c.save(); c.translate(i * gap + (j % 2 ? gap / 2 : 0), j * gap + off); c.fill(q); c.restore(); } }
		else if (L.bg === "checks") { var s = u * 2; for (i = 0; i < w / s + 1; i++) for (j = 0; j < h / s + 1; j++) if ((i + j) % 2) c.fillRect(i * s, j * s, s, s); }
		else if (L.bg === "bubbles") { r = rand(8); for (i = 0; i < 34; i++) { var z = r(), x = r() * w, y = (r() * h * 1.3 - t * (12 + z * 26)) % (h * 1.3); if (y < 0) y += h * 1.3; y -= h * 0.15; s = u * (0.3 + z * 1.1); c.strokeStyle = "rgba(255,255,255," + (li + 0.12) + ")"; c.lineWidth = 2; c.beginPath(); c.arc(x + Math.sin(t + i) * 8, y, s, 0, TAU); c.globalAlpha = 0.5; c.fill(); c.globalAlpha = 1; c.stroke(); c.beginPath(); c.arc(x + Math.sin(t + i) * 8, y, s * 0.68, 3.5, 4.3); c.stroke(); } }
		else if (L.bg === "clouds" || L.bg === "hills") { r = rand(5); c.fillStyle = "rgba(255,255,255," + (li + 0.25) + ")"; for (i = 0; i < 7; i++) { s = u * (1 + r() * 1.3); x = (r() * (w + s * 8) + t * (3 + r() * 6)) % (w + s * 8) - s * 4; y = h * (0.06 + (L.bg === "hills" ? 0.4 : 0.8) * r()); c.beginPath(); c.arc(x, y, s, 0, TAU); c.arc(x + s * 1.1, y - s * 0.35, s * 1.15, 0, TAU); c.arc(x + s * 2.2, y, s * 0.9, 0, TAU); c.rect(x, y, s * 2.2, s * 0.9); c.fill("nonzero"); } if (L.bg === "hills") [[0.7, 0.12, 0.05], [0.8, 0.26, 0.9], [0.9, 0.42, 2]].forEach(function (q) { c.fillStyle = dk(b, q[1]); c.beginPath(); c.moveTo(0, h); for (var x = 0; x <= w + 20; x += 20) c.lineTo(x, h * q[0] + Math.sin(x / w * 5 + q[2]) * h * 0.05); c.lineTo(w, h); c.fill(); }); }
		else if (L.bg === "space") { r = rand(3); for (i = 0; i < 130; i++) { z = r(); c.fillStyle = "rgba(255,255,255," + (0.25 + 0.75 * Math.abs(Math.sin(t * (0.4 + z) + i))) + ")"; c.beginPath(); c.arc(r() * w, r() * h, 0.6 + z * 1.7, 0, TAU); c.fill(); } var k0 = K; K = 1; c.save(); c.translate(w * 0.84, h * 0.2); c.scale(k / 900, k / 900); solid(c, circle(0, 0, 46), mix(b, "#ff9fd0", 0.6), { d: 0, b: [-46, -46, 46, 46], sh: 0 }); c.strokeStyle = "rgba(255,240,200,.75)"; c.lineWidth = 7; c.beginPath(); c.ellipse(0, 4, 78, 17, -0.3, 0.1, Math.PI - 0.1); c.stroke(); c.restore(); K = k0; }
		c.restore();
	}

	/* paint a look once: {base, cap, f} (canvases of px x px device pixels) */
	function sheet(px, fn) { var v = document.createElement("canvas"); v.width = v.height = Math.max(8, Math.round(px)); var c = v.getContext("2d"); K = v.width / 280; c.setTransform(K, 0, 0, K, v.width / 2, v.width / 2); fn(c); K = 1; return v; }
	function make(L, px) { var s = S[L.sh] || S.cookie; return { base: s.base ? sheet(px, function (c) { s.base(c, L); }) : null, cap: sheet(px, function (c) { s.draw(c, L); }), f: s.f, key: !!s.base }; }
	/* a small picture of a look, for buttons */
	function thumb(L, px, noface) { var m = make(L, px * 1.14), v = document.createElement("canvas"); v.width = v.height = m.cap.width; var c = v.getContext("2d"); if (m.base) c.drawImage(m.base, 0, 0); c.drawImage(m.cap, 0, 0); if (!noface && L.face !== "none") { var k = v.width / 280; c.setTransform(k, 0, 0, k, v.width / 2, v.width / 2); face(c, L.face, m.f[0], m.f[1], m.f[2], { still: 1 }); } var o = document.createElement("canvas"), e = (v.width - px) / 2; o.width = o.height = Math.round(px); o.getContext("2d").drawImage(v, -e, -e); return o; }

	/* ---------- the helpers (64 x 64) ---------- */
	function svg(s) { return '<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">' + s + "</svg>"; }
	var HI = {
		hand: '<path d="M25 6a5 5 0 0 1 10 0v20l3-1 13 4c4 1 6 4 5 8l-3 14c-1 5-5 8-10 8H31c-4 0-7-2-9-5L11 39c-3-5 3-9 7-5l7 6z" fill="#ffc9a3"/><path d="M35 26v9m7-7v8m7-6v7" stroke="#e39a6d" stroke-width="2.6" stroke-linecap="round" fill="none"/><path d="M27 7a3 3 0 0 1 6 0v5h-6z" fill="#fff" opacity=".75"/><path d="M29 59h15c5 0 9-3 10-8l1-5c-6 7-16 8-27 4z" fill="#e39a6d" opacity=".5"/>',
		puppy: '<path d="M10 14C4 18 5 34 11 36l7-14zM54 14c6 4 5 20-1 22l-7-14z" fill="#8b5a33"/><ellipse cx="32" cy="32" rx="22" ry="23" fill="#d9a066"/><path d="M32 9c-6 0-9 8-8 16s4 9 8 9 7-1 8-9-2-16-8-16z" fill="#f7e3c8"/><ellipse cx="32" cy="42" rx="13" ry="10.5" fill="#f7e3c8"/><circle cx="23" cy="29" r="3.8" fill="#2c1b14"/><circle cx="41" cy="29" r="3.8" fill="#2c1b14"/><circle cx="21.8" cy="27.6" r="1.4" fill="#fff"/><circle cx="39.8" cy="27.6" r="1.4" fill="#fff"/><ellipse cx="32" cy="37" rx="5" ry="3.6" fill="#2c1b14"/><path d="M28 46h8v5a4 4 0 0 1-8 0z" fill="#ff7d95"/><path d="M32 40v4m-7 0q7 5 14 0" stroke="#2c1b14" stroke-width="2.2" fill="none" stroke-linecap="round"/>',
		robot: '<path d="M32 4v8" stroke="#7c8aa5" stroke-width="3"/><circle cx="32" cy="5" r="4" fill="#ff5d5d"/><rect x="5" y="25" width="9" height="14" rx="4" fill="#7c8aa5"/><rect x="50" y="25" width="9" height="14" rx="4" fill="#7c8aa5"/><rect x="11" y="12" width="42" height="36" rx="10" fill="#aebbd3"/><path d="M11 38v0c0 6 4 10 10 10h22c6 0 10-4 10-10v-4c-12 8-30 8-42 4z" fill="#7c8aa5" opacity=".55"/><rect x="16" y="18" width="32" height="20" rx="7" fill="#1f2a44"/><circle cx="25" cy="27" r="4" fill="#5ef2ff"/><circle cx="39" cy="27" r="4" fill="#5ef2ff"/><path d="M27 34h10" stroke="#5ef2ff" stroke-width="2.4" stroke-linecap="round"/><rect x="19" y="49" width="26" height="11" rx="5" fill="#8c9ab8"/><circle cx="27" cy="54.5" r="2.4" fill="#ffd23f"/><circle cx="37" cy="54.5" r="2.4" fill="#ff5d8f"/>',
		bubble: '<rect x="13" y="38" width="38" height="21" rx="8" fill="#b388ff"/><rect x="13" y="50" width="38" height="9" rx="4.5" fill="#8a5fe0"/><path d="M22 38a10 8 0 0 1 20 0z" fill="#6d47c4"/><circle cx="32" cy="49" r="4" fill="#ffd23f"/><g fill="#9fe8ff" fill-opacity=".6" stroke="#fff" stroke-width="2"><circle cx="30" cy="23" r="11"/><circle cx="48" cy="15" r="7.5"/><circle cx="14" cy="13" r="6"/></g><path d="M24 20a7 7 0 0 1 5-4M44 13a4 4 0 0 1 3-2" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round"/>',
		garden: '<path d="M6 50q26-9 52 0v5a5 5 0 0 1-5 5H11a5 5 0 0 1-5-5z" fill="#8b5a33"/><path d="M6 50q26-9 52 0-26 6-52 0z" fill="#a97142"/><path d="M19 49V27m26 22V31M32 48V20" stroke="#3aa655" stroke-width="4" stroke-linecap="round"/><path d="M32 37q9-1 10-8-9 0-10 8zM19 41q-8-1-9-7 8 0 9 7z" fill="#5cc873"/><circle cx="19" cy="20" r="9" fill="#ff7eb6"/><path d="M19 11a9 9 0 0 1 0 9 9 9 0 0 0 0 9" fill="none" stroke="#fff" stroke-width="3"/><circle cx="45" cy="25" r="8" fill="#ffd23f"/><path d="M45 17a8 8 0 0 1 0 8 8 8 0 0 0 0 8" fill="none" stroke="#fff" stroke-width="3"/><circle cx="32" cy="12" r="9" fill="#4dc3ff"/><path d="M32 3a9 9 0 0 1 0 9 9 9 0 0 0 0 9" fill="none" stroke="#fff" stroke-width="3"/>',
		van: '<path d="M5 20a5 5 0 0 1 5-5h29v33H5z" fill="#fff3e0"/><path d="M39 22h9c3 0 5 2 6 4l5 10v12H39z" fill="#ff7eb6"/><path d="M43 26h5c2 0 3 1 4 3l3 7H43z" fill="#bfeaff"/><rect x="5" y="40" width="54" height="9" rx="2" fill="#ff5d8f"/><rect x="11" y="23" width="22" height="13" rx="2" fill="#7fd6ff"/><path d="M8 14h28l2 7a4 4 0 0 1-7 1 4 4 0 0 1-7 0 4 4 0 0 1-7 0 4 4 0 0 1-6 0 4 4 0 0 1-5-2z" fill="#ffd23f"/><circle cx="17" cy="50" r="7.5" fill="#3b3f55"/><circle cx="17" cy="50" r="3" fill="#cfd6e6"/><circle cx="47" cy="50" r="7.5" fill="#3b3f55"/><circle cx="47" cy="50" r="3" fill="#cfd6e6"/><path d="M19 8a5 5 0 1 1 9 0l-4.500 7z" fill="#9be8c8"/>',
		slime: '<path d="M24 6h16v14l12 27c3 7-1 13-8 13H20c-7 0-11-6-8-13l12-27z" fill="#e2f6ff"/><path d="M19 33q7-5 13 0t13-1l7 16c2 6-1 10-7 10H19c-6 0-9-4-7-10z" fill="#56e39f"/><circle cx="26" cy="45" r="4" fill="#fff"/><circle cx="39" cy="45" r="4" fill="#fff"/><circle cx="26.600" cy="45.600" r="2.200" fill="#14463a"/><circle cx="38.400" cy="45.600" r="2.200" fill="#14463a"/><path d="M28 52q4.500 4 9 0" stroke="#14463a" stroke-width="2.400" fill="none" stroke-linecap="round"/><rect x="20" y="4" width="24" height="6" rx="3" fill="#7c8aa5"/><circle cx="35" cy="25" r="3" fill="#56e39f"/><circle cx="29" cy="17" r="2.200" fill="#56e39f"/>',
		rainbow: '<g fill="none" stroke-width="5.500"><path d="M8 50a24 24 0 0 1 48 0" stroke="#ff5d5d"/><path d="M13.500 50a18.500 18.500 0 0 1 37 0" stroke="#ffb03f"/><path d="M19 50a13 13 0 0 1 26 0" stroke="#ffe14d"/><path d="M24.500 50a7.500 7.500 0 0 1 15 0" stroke="#4fd18b"/></g><g fill="#fff"><circle cx="9" cy="51" r="7"/><circle cx="17" cy="53" r="6"/><circle cx="55" cy="51" r="7"/><circle cx="47" cy="53" r="6"/></g><g fill="#dbe6f7"><path d="M3 54q10 7 20 0-2 5-10 5t-10-5zM41 54q10 7 20 0-2 5-10 5t-10-5z"/></g><path d="M32 8l2 5 5 .4-4 3.300 1.300 5-4.300-2.700-4.300 2.700 1.300-5-4-3.300 5-.4z" fill="#ffd23f"/>',
		cave: '<path d="M4 58C4 28 16 8 32 8s28 20 28 50z" fill="#6b6f8f"/><path d="M14 58c0-18 7-32 18-32s18 14 18 32z" fill="#2a2647"/><path d="M4 58C4 36 11 17 21 11c-7 12-9 28-9 47z" fill="#8a8fb5"/><path d="M22 58l-4-13 6-8 5 9-2 12z" fill="#ff8fd8"/><path d="M24 37l5 9-2 12h-4z" fill="#ffc4ec"/><path d="M34 58l-3-17 6-11 6 12-3 16z" fill="#7af0ff"/><path d="M37 30l6 12-3 16h-4z" fill="#d2fbff"/><path d="M27 26l2 6 2-6zM36 27l1.500 5 2-4z" fill="#8a8fb5"/>',
		cloud: '<path d="M16 40a11 11 0 0 1 1-22 15 15 0 0 1 28-1 12 12 0 0 1 3 23z" fill="#fff"/><path d="M6 31a11 11 0 0 0 10 9h32a12 12 0 0 0 11-9c-14 6-39 6-53 0z" fill="#cfe0f5"/><circle cx="26" cy="26" r="2.600" fill="#3b3f55"/><circle cx="38" cy="26" r="2.600" fill="#3b3f55"/><path d="M28.500 31q3.500 3 7 0" stroke="#3b3f55" stroke-width="2.200" fill="none" stroke-linecap="round"/><g stroke-width="4" stroke-linecap="round"><path d="M18 46l-2 5" stroke="#ff5d8f"/><path d="M28 47l-2 5" stroke="#ffd23f"/><path d="M38 46l-2 5" stroke="#3bceac"/><path d="M48 47l-2 5" stroke="#4d9de0"/><path d="M23 55l-1.500 4" stroke="#a06cd5"/><path d="M43 55l-1.500 4" stroke="#ff8c42"/></g><path d="M22 9q10-9 20 0l-3 5H25z" fill="#ff7eb6"/>',
		rocket: '<path d="M24 48h16l-3 8q-5 9-10 0z" fill="#ffb703"/><path d="M28 48h8l-2 6q-2 4-4 0z" fill="#fff3b0"/><path d="M18 34L8 47l11 1zM46 34l10 13-11 1z" fill="#ff5d5d"/><path d="M32 2c12 10 15 26 12 46H20C17 28 20 12 32 2z" fill="#eef2fb"/><path d="M32 2c12 10 15 26 12 46h-9c3-20 2-34-3-46z" fill="#c5cfe4"/><path d="M32 2c5 4 8 9 10 14H22c2-5 5-10 10-14z" fill="#ff5d5d"/><circle cx="32" cy="27" r="7.500" fill="#33415c"/><circle cx="32" cy="27" r="5" fill="#7fd6ff"/><path d="M29 25a4 4 0 0 1 3-2" stroke="#fff" stroke-width="2" stroke-linecap="round" fill="none"/>',
		whale: '<path d="M50 22c-3-6 0-10 4-13 1 4 4 5 8 4-1 7-5 11-10 12z" fill="#4757c7"/><path d="M4 36c0-13 10-21 23-21 12 0 18 8 23 8 4 0 5-3 6-6 3 20-7 37-29 37C12 54 4 47 4 36z" fill="#5f74ff"/><path d="M5 40c2 9 10 14 22 14 9 0 16-3 21-8-13 4-31 3-43-6z" fill="#e8ecff"/><path d="M12 47c3 3 6 4 9 5M20 46q5 4 11 4" stroke="#b9c3f5" stroke-width="2" fill="none"/><circle cx="17" cy="34" r="3" fill="#1a1f4a"/><circle cx="16" cy="33" r="1.100" fill="#fff"/><path d="M24 13q-1-8-7-8m7 8q1-8 8-7" stroke="#9fe8ff" stroke-width="3" fill="none" stroke-linecap="round"/><g fill="#ffe066"><path d="M30 24l1 2.600 2.600 1-2.600 1-1 2.600-1-2.600-2.600-1 2.600-1zM40 32l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/></g>',
		teapot: '<path d="M46 27c11-5 16 14 1 19" fill="none" stroke="#1f9d8f" stroke-width="5"/><path d="M14 33L4 22l4-3 12 10z" fill="#1f9d8f"/><ellipse cx="31" cy="38" rx="20" ry="18" fill="#3bceac"/><path d="M12 43c3 8 10 13 19 13s17-5 19-13c-10 7-28 7-38 0z" fill="#1f9d8f"/><path d="M18 22a13 6 0 0 1 26 0z" fill="#ffd23f"/><circle cx="31" cy="13" r="4" fill="#ff5d8f"/><circle cx="31" cy="38" r="10.500" fill="#fffbe9"/><path d="M31 31v7l5 3" stroke="#3b3f55" stroke-width="2.800" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M3 15q3-4 0-8m6 7q3-4 0-8" stroke="#b9c9dd" stroke-width="2.600" fill="none" stroke-linecap="round"/>',
		dream: '<circle cx="32" cy="29" r="22" fill="#2b2157"/><circle cx="32" cy="29" r="22" fill="none" stroke="#c4b5fd" stroke-width="4"/><path d="M37 14a14 14 0 1 0 9 22 12 12 0 0 1-9-22z" fill="#ffe28a"/><g fill="#fff"><circle cx="44" cy="20" r="1.800"/><circle cx="47" cy="29" r="1.400"/><circle cx="20" cy="15" r="1.400"/></g><path d="M41 25l1.200 3 3 1.200-3 1.200-1.200 3-1.200-3-3-1.200 3-1.200z" fill="#ff9fd0"/><path d="M14 51h36l4 9H10z" fill="#8f7bff"/><path d="M14 51h36l1.500 3h-39z" fill="#c4b5fd"/>'
	};
	Object.keys(HI).forEach(function (k) { HI[k] = svg(HI[k]); });
	var STAR = svg('<path d="M32 3l8.500 18.500 20 2.500-14.800 13.700L49.600 58 32 48 14.400 58l3.900-20.300L3.500 24l20-2.500z" fill="#ffd23f" stroke="#ff9f1c" stroke-width="3" stroke-linejoin="round"/><path d="M31 11l-6 13-14 2 10 9" fill="none" stroke="#fff" stroke-width="3" opacity=".8" stroke-linecap="round" stroke-linejoin="round"/><circle cx="26" cy="32" r="3" fill="#7a4a00"/><circle cx="38" cy="32" r="3" fill="#7a4a00"/><path d="M27 38q5 5 10 0" stroke="#7a4a00" stroke-width="2.600" fill="none" stroke-linecap="round"/>');
	var GOLD = svg('<g stroke-linecap="round" stroke-width="13"><path d="M20 44L44 20" stroke="#d98e04"/><path d="M19 42L43 18" stroke="#ffcf3f"/></g><path d="M19 38L37 20" stroke="#fff5c9" stroke-width="3.500" stroke-linecap="round"/><path d="M50 40l1.700 4.300L56 46l-4.300 1.700L50 52l-1.700-4.300L44 46l4.300-1.700zM15 10l1.400 3.600L20 15l-3.600 1.400L15 20l-1.400-3.600L10 15l3.600-1.400z" fill="#ffe28a"/>');

	/* ---------- ready-made looks ---------- */
	var COLS = ["#ffffff", "#ffe3c2", "#ffd23f", "#ff8c42", "#ff3b3b", "#ff5d8f", "#ff9fd0", "#c5a3ff", "#8f5cff", "#4d6bff", "#4dc3ff", "#9be8f5", "#3bceac", "#39d98a", "#a8e05f", "#d99a55", "#8b5a33", "#5a3018", "#8a94a8", "#2b2f45"];
	function look(n, sh, c1, c2, c3, top, fc, fi, bg, b1, b2, ptr, pc, snd, tx) { return { n: n, sh: sh, c1: c1, c2: c2, c3: c3, top: top, face: fc, fi: fi, bg: bg, b1: b1, b2: b2, ptr: ptr, pc: pc, snd: snd, tx: tx || "" }; }
	var LOOKS = [
		look("Warm cookie", "cookie", "#d99a55", "#f0c78c", "#5a3018", "chips", "happy", "soft", "rays", "#ffe6b8", "#ffb27a", "hand", "#ffffff", "crunch"),
		look("Pink donut", "donut", "#e0a35e", "#ff8fb8", "rain", "sprinkles", "none", "gloss", "dots", "#ffd6ea", "#c9b6ff", "hand", "#ff9fd0", "pop"),
		look("Clicky key", "key", "#ffffff", "#8f7bff", "#6a4dff", "none", "none", "soft", "plain", "#dcd4ff", "#a99bff", "hand", "#ffffff", "thock", "A"),
		look("Kitty bun", "kitty", "#ffe3c2", "#ff9fb5", "#ffb85c", "none", "cat", "soft", "hearts", "#fff0d9", "#ffc2d4", "paw", "#ffb85c", "meow"),
		look("Heart clicker", "kheart", "#ff7eb6", "#fff0f6", "#ffffff", "none", "love", "gloss", "hearts", "#ffd1e6", "#ff9fc4", "heart", "#ff3b6b", "click"),
		look("Party cupcake", "cupcake", "#7ad3e0", "#ffc1dc", "rain", "sprinkles", "joy", "soft", "stars", "#c9f4ff", "#ffc9ec", "wand", "#ffd23f", "bell"),
		look("Green gummy", "gummy", "#39d98a", "#b8ffd9", "#ffffff", "none", "happy", "jelly", "bubbles", "#d8ffe9", "#7be0c3", "hand", "#a8e05f", "squish"),
		look("Paw clicker", "kpaw", "#fff3e6", "#c78f5e", "#ff9fb5", "none", "none", "soft", "hills", "#bfeaff", "#a6e08a", "paw", "#d9a066", "clack"),
		look("Space gem", "gem", "#6ee7ff", "#c4b5fd", "#ffffff", "none", "none", "gloss", "space", "#1b1642", "#4b2f8f", "rocket", "#ff5d5d", "laser"),
		look("Bath duck", "duck", "#ffd52e", "#ff8a1f", "#ffffff", "none", "happy", "gloss", "bubbles", "#cdf3ff", "#6cc7f2", "fish", "#ff8c42", "quack"),
		look("Mint scoop", "icecream", "#e8b36a", "#9be8c8", "#5a3018", "chips", "wink", "soft", "clouds", "#bfe9ff", "#e8fbff", "spoon", "#cfd6e6", "drop"),
		look("Big red button", "arcade", "#ff3b3b", "#2b2f45", "#ffffff", "none", "wow", "gloss", "checks", "#ffe28a", "#ffb347", "hand", "#4dc3ff", "arcade"),
		look("Lilac macaron", "macaron", "#c5a3ff", "#fff3c4", "#8f6be0", "none", "sleepy", "soft", "clouds", "#efe2ff", "#cdb8ff", "star", "#ffd23f", "harp"),
		look("Pop bubble", "popit", "#5fd4ff", "#ffe066", "#ffffff", "none", "silly", "jelly", "rays", "#fff2b0", "#8fe3ff", "hand", "#ff9fd0", "bubble"),
		look("Swirl lolly", "lolly", "#ff5d8f", "#ffffff", "#ffd23f", "none", "none", "gloss", "dots", "#fff1c9", "#ffb8d6", "star", "#ff5d8f", "marimba"),
		look("Golden star", "star", "#f0b860", "#ffe680", "rain", "dots", "cool", "metal", "space", "#241a4d", "#7a3b8f", "wand", "#ffd23f", "coin")
	];
	function fix(o) {                                                // any object -> a look that can be drawn
		var d = LOOKS[0], r = {}; o = o || d; function col(k) { return /^#[0-9a-f]{6}$/i.test(o[k]) || (k === "c3" && o[k] === "rain") ? o[k] : d[k]; }
		r.n = String(o.n || "").slice(0, 24); r.sh = S[o.sh] ? o.sh : d.sh; ["c1", "c2", "c3", "b1", "b2", "pc"].forEach(function (k) { r[k] = col(k); }); r.top = TOPS[o.top] ? o.top : "none"; r.face = FACES[o.face] ? o.face : "none"; r.fi = FI[o.fi] ? o.fi : "soft"; r.bg = BGS[o.bg] ? o.bg : "plain"; r.ptr = PTR[o.ptr] ? o.ptr : "none"; r.snd = /^[a-z0-9]{1,12}$/.test(o.snd || "") ? o.snd : "pop"; r.tx = Array.from(String(o.tx || "")).slice(0, 4).join(""); return r;
	}
	var TOPS = { none: "Nothing", chips: "Chips", sprinkles: "Sprinkles", dots: "Pearls", stars: "Stars", hearts: "Hearts", stripes: "Stripes", drizzle: "Drizzle", glitter: "Glitter", swirl: "Swirl" };
	var FIN = { soft: "Baked", gloss: "Shiny", jelly: "Jelly", metal: "Metal", sugar: "Sugar", matte: "Matte" };
	window.MESClickArt = { S: S, FACES: FACES, PTR: PTR, BGS: BGS, TOPS: TOPS, FIN: FIN, COLS: COLS, LOOKS: LOOKS, RAIN: RAIN, HI: HI, STAR: STAR, GOLD: GOLD, make: make, thumb: thumb, face: face, pointer: pointer, background: background, fix: fix, mix: mix, lt: lt, dk: dk, al: al, lum: lum, heart: heart, star: star };
})();
