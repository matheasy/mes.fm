/* MES Rock Rumble drawings (window.MESRockArt): everything is drawn by code. Rocks are small 3D shapes (rings of points, one light), so
   they can turn and the light stays where it is; each picture is kept (LRU) and only copied while playing. */
(function () {
	"use strict";
	var L = window.MESRock, PI = Math.PI, FR = 12, MAXK = 260;
	function cvs(w, h) { var c = document.createElement("canvas"); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h || w)); return c; }
	function rgb(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
	function mix(a, b, k) { a = rgb(a); b = rgb(b); return "#" + a.map(function (v, i) { return ("0" + Math.max(0, Math.min(255, Math.round(v + (b[i] - v) * k))).toString(16)).slice(-2); }).join(""); }
	function al(h, a) { var c = rgb(h); return "rgba(" + c + "," + a + ")"; }
	function lit(h, k) { return k >= 0 ? mix(h, "#ffffff", Math.min(1, k)) : mix(h, "#0c0a18", Math.min(1, -k)); }
	function rng(s) { return function () { s |= 0; s = s + 0x6D2B79F5 | 0; var t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

	/* sky top, sky low, far, mid, near, ground top, ground, deep, wall, stone */
	var W = {
		quarry: { sky: ["#5bb8f0", "#d7f2e4"], far: "#9fcfc4", mid: "#74b08d", near: "#4c8f5f", top: "#7cc65a", g: "#9a7650", deep: "#5b4330", wall: "#8b8f86", stone: "#9aa096", moss: "#6fb04c", num: "#ffffff" },
		canyon: { sky: ["#f58a4b", "#ffe2a8"], far: "#e8a06c", mid: "#cd6f46", near: "#a34c33", top: "#e6b070", g: "#bd6f45", deep: "#6e3323", wall: "#b8583a", stone: "#c9764c", num: "#ffffff" },
		frost: { sky: ["#5f8fd6", "#e6f4ff"], far: "#bcd3ee", mid: "#93b2da", near: "#6d8fc2", top: "#ffffff", g: "#b5cfe8", deep: "#5b7ba8", wall: "#8fadd0", stone: "#8698b4", snow: 1, num: "#ffffff" },
		cave: { sky: ["#1b1238", "#54337c"], far: "#3c2766", mid: "#2f1d54", near: "#231541", top: "#8a66c4", g: "#4b3377", deep: "#1c1235", wall: "#3b2763", stone: "#7d6a9e", dark: 1, num: "#ffffff" },
		volcano: { sky: ["#2a0f1c", "#c8452c"], far: "#5c2230", mid: "#421826", near: "#2c111d", top: "#6b4147", g: "#3f2229", deep: "#190c12", wall: "#3b1f28", stone: "#6d5a5f", dark: 1, num: "#ffffff" },
		moon: { sky: ["#070a1f", "#27305e"], far: "#5b6488", mid: "#7a829f", near: "#989fb6", top: "#d3d7e4", g: "#a3a9bf", deep: "#565c78", wall: "#7f86a2", stone: "#b1b6c6", dark: 1, num: "#ffffff" } };
	function pal(k, w) { return k === 1 ? "#7fd4f5" : k === 2 ? "#4a3036" : k === 3 ? "#8d9db3" : k === 4 ? "#8a7a6c" : k === 5 ? "#c8473f" : k === 6 ? "#efe2c2" : (W[w] || W.quarry).stone; }

	/* ---------- rocks ---------- */
	var kept = new Map();
	function shape(k, s, v) {
		var r = rng(k * 97 + s * 31 + v * 7 + 11), n = s === 0 ? 8 : s < 3 ? 10 : 12, j = k === 3 ? 0.05 : k === 6 ? 0.07 : k === 5 ? 0.04 : k === 1 ? 0.16 : 0.13, P = { o: [], m: [], i: [], n: n, sp: [], cr: [], t: [] }, i, a;
		for (i = 0; i < n; i++) { a = (i + (r() - 0.5) * 0.45) / n * 2 * PI; P.o.push([a, 1 - r() * j]); }
		for (i = 0; i < n; i++) { a = (i + 0.5 + (r() - 0.5) * 0.5) / n * 2 * PI; P.m.push([a, 0.68 + (r() - 0.5) * 0.14]); }
		for (i = 0; i < 5; i++) { a = (i + (r() - 0.5) * 0.6) / 5 * 2 * PI; P.i.push([a, 0.3 + (r() - 0.5) * 0.1]); }
		for (i = 0; i < 34; i++) P.sp.push([r() * 2 * PI, Math.sqrt(r()) * 0.86, r(), r()]);
		for (i = 0; i < 9; i++) { var c = [[r() * 2 * PI, 0.12 + r() * 0.2]], q = 0, aa = i * 2.4 + r(); for (q = 0; q < 4; q++) c.push([aa + (r() - 0.5) * 0.7, 0.3 + q * 0.21 + r() * 0.06]); P.cr.push(c); }
		for (i = 0; i < 60; i++) P.t.push((r() - 0.5));
		return P;
	}
	var shapes = {};
	function rock(k, s, v, w, R, ang, dmg) {
		var f = k === 7 ? 0 : ((Math.round(ang / (2 * PI) * FR) % FR) + FR) % FR, px = Math.max(6, Math.round(R)), key = k + "|" + s + "|" + v + "|" + w + "|" + px + "|" + f + "|" + dmg, c = kept.get(key);
		if (c) { kept.delete(key); kept.set(key, c); return c; }
		c = makeRock(k, s, v, w, px, f / FR * 2 * PI, dmg); kept.set(key, c); if (kept.size > MAXK) kept.delete(kept.keys().next().value); return c;
	}
	function makeRock(k, s, v, w, R, rot, dmg) {
		var sk = k + "." + s + "." + v, P = shapes[sk] || (shapes[sk] = shape(k, s, v)), c = cvs(R * 2.3), x = c.getContext("2d"), base = pal(k, w), n = P.n, i, T = [], z;
		x.translate(R * 1.15, R * 1.15); x.lineJoin = x.lineCap = "round";
		function pt(p, d) { var a = p[0] + rot, r = p[1] * (d || 1); return [Math.cos(a) * r, Math.sin(a) * r, Math.sqrt(Math.max(0, 1.04 - r * r))]; }
		var O = P.o.map(function (p) { return pt(p); }), M = P.m.map(function (p) { return pt(p); }), I = P.i.map(function (p) { return pt(p); });
		for (i = 0; i < n; i++) { T.push([O[i], O[(i + 1) % n], M[i]]); T.push([M[i], O[(i + 1) % n], M[(i + 1) % n]]); }
		for (i = 0; i < n; i++) { var qi = Math.floor(i * 5 / n), q2 = Math.floor((i + 1) * 5 / n) % 5; T.push([M[i], M[(i + 1) % n], I[qi]]); if (q2 !== qi) T.push([M[(i + 1) % n], I[q2], I[qi]]); }
		for (i = 1; i < 4; i++) T.push([I[0], I[i], I[i + 1]]);
		function out() { x.beginPath(); O.forEach(function (p, i) { x[i ? "lineTo" : "moveTo"](p[0] * R, p[1] * R); }); x.closePath(); }
		out(); x.fillStyle = base; x.fill(); x.save(); out(); x.clip();
		T.forEach(function (t, i) {
			var a = t[0], b = t[1], d = t[2], ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; if (nz < 0) l = -l;
			var h = (nx * -0.5 + ny * -0.68 + nz * 0.54) / l, e = (h - 0.42) * (k === 3 ? 0.95 : 0.78) + P.t[i % 60] * (k === 5 || k === 3 ? 0.05 : 0.1), col = lit(base, e > 0 ? e * 0.95 : e * 1.05);
			x.beginPath(); x.moveTo(a[0] * R, a[1] * R); x.lineTo(b[0] * R, b[1] * R); x.lineTo(d[0] * R, d[1] * R); x.closePath(); x.fillStyle = col; x.strokeStyle = col; x.lineWidth = Math.max(0.7, R * 0.012); x.fill(); x.stroke();
		});
		/* what makes each kind itself */
		if (k === 0 || k === 7) {
			P.sp.forEach(function (p, i) { z = pt(p); if (w === "moon" && i < 7) { var cr = R * (0.09 + p[2] * 0.11); x.beginPath(); x.ellipse(z[0] * R * 0.85, z[1] * R * 0.85, cr, cr * 0.86, 0, 0, 7); x.fillStyle = "rgba(40,44,74,0.24)"; x.fill(); x.beginPath(); x.arc(z[0] * R * 0.85, z[1] * R * 0.85, cr, 0.3, 2.4); x.strokeStyle = "rgba(255,255,255,0.45)"; x.lineWidth = R * 0.025; x.stroke(); } else { x.fillStyle = p[3] > 0.5 ? "rgba(255,255,255,0.18)" : "rgba(20,14,30,0.18)"; x.beginPath(); x.arc(z[0] * R, z[1] * R, R * (0.014 + p[2] * 0.024), 0, 7); x.fill(); } });
			if (w === "canyon") { x.globalAlpha = 0.24; for (i = -3; i < 4; i++) { x.beginPath(); for (var u = -10; u <= 10; u++) { var X = u / 10, Y = i * 0.27 + Math.sin(u * 0.5 + i) * 0.035, cc = Math.cos(rot), ss = Math.sin(rot); x[u > -10 ? "lineTo" : "moveTo"]((X * cc - Y * ss) * R, (X * ss + Y * cc) * R); } x.strokeStyle = i % 2 ? "#7a2f1c" : "#ffd8a2"; x.lineWidth = R * 0.065; x.stroke(); } x.globalAlpha = 1; }
			if (w === "quarry") cap(x, O, R, "#74b94f", "#4d8f35", 0.3);
			if (w === "frost") cap(x, O, R, "#ffffff", "#bcd6f0", 0.36);
			if (w === "volcano") veins(x, P, pt, R, "#ff7b2e", 0.5, 3);
			if (w === "cave") P.sp.slice(0, 4).forEach(function (p) { z = pt(p, 0.8); gem(x, z[0] * R, z[1] * R, R * (0.13 + p[2] * 0.08), p[3] > 0.5 ? "#c58cff" : "#6fd6ff", p[2] * 6); });
		}
		if (k === 1) { x.globalCompositeOperation = "screen"; var g = x.createRadialGradient(-R * 0.3, -R * 0.4, 0, 0, 0, R); g.addColorStop(0, "rgba(255,255,255,0.75)"); g.addColorStop(0.5, "rgba(140,225,255,0.12)"); g.addColorStop(1, "rgba(40,130,220,0.35)"); x.fillStyle = g; x.fillRect(-R, -R, 2 * R, 2 * R); x.globalCompositeOperation = "source-over"; x.strokeStyle = "rgba(255,255,255,0.6)"; x.lineWidth = R * 0.03; P.cr.slice(0, 3).forEach(function (l) { line(x, l, pt, R); }); }
		if (k === 2) { veins(x, P, pt, R, "#ff6a1f", 1, 8); g = x.createRadialGradient(0, 0, 0, 0, 0, R * 0.72); g.addColorStop(0, "rgba(255,170,40,0.62)"); g.addColorStop(1, "rgba(255,90,20,0)"); x.fillStyle = g; x.fillRect(-R, -R, 2 * R, 2 * R); }
		if (k === 3) { x.strokeStyle = "rgba(20,28,48,0.45)"; x.lineWidth = R * 0.05; x.beginPath(); M.forEach(function (p, i) { x[i ? "lineTo" : "moveTo"](p[0] * R * 1.02, p[1] * R * 1.02); }); x.closePath(); x.stroke(); M.forEach(function (p) { var X = p[0] * R * 1.23, Y = p[1] * R * 1.23, r = R * 0.055; x.fillStyle = "#3c465c"; x.beginPath(); x.arc(X + r * 0.25, Y + r * 0.35, r, 0, 7); x.fill(); x.fillStyle = "#dbe5f3"; x.beginPath(); x.arc(X, Y, r * 0.85, 0, 7); x.fill(); }); }
		if (k === 4) { x.fillStyle = "#33204f"; x.beginPath(); for (i = 0; i < 10; i++) { z = pt([i / 10 * 2 * PI, 0.62 + (i % 2) * 0.07]); x[i ? "lineTo" : "moveTo"](z[0] * R, z[1] * R); } x.closePath(); x.fill(); x.strokeStyle = "#e8d9ff"; x.lineWidth = R * 0.06; x.stroke(); for (i = 0; i < 13; i++) { z = pt([i * 2.4, 0.12 + (i / 13) * 0.46]); gem(x, z[0] * R, z[1] * R, R * 0.17, ["#b46bff", "#8a4dff", "#e59bff", "#6e8bff"][i % 4], i * 1.3 + rot); } }
		if (k === 5) { x.strokeStyle = "#ffd34d"; x.lineWidth = R * 0.14; x.beginPath(); x.arc(0, 0, R * 0.8, 0, 7); x.setLineDash([R * 0.3, R * 0.28]); x.lineDashOffset = -rot * R * 0.8; x.stroke(); x.setLineDash([]); }
		if (k === 6) { P.sp.slice(0, 15).forEach(function (p) { z = pt(p, 0.95); var r = R * (0.045 + p[2] * 0.075); x.fillStyle = "rgba(120,92,50,0.42)"; x.beginPath(); x.ellipse(z[0] * R, z[1] * R, r, r * 0.85, 0, 0, 7); x.fill(); x.strokeStyle = "rgba(255,255,255,0.6)"; x.lineWidth = R * 0.02; x.beginPath(); x.arc(z[0] * R, z[1] * R, r, 0.4, 2.6); x.stroke(); }); }
		if (dmg) { x.strokeStyle = k === 2 ? "rgba(255,225,120,0.95)" : k === 1 ? "rgba(20,80,150,0.75)" : "rgba(18,10,26,0.72)"; x.lineWidth = Math.max(1, R * 0.05); P.cr.slice(0, dmg * 3).forEach(function (l) { line(x, l, pt, R); }); }
		var sh = x.createRadialGradient(-R * 0.35, -R * 0.42, R * 0.2, 0, 0, R * 1.05); sh.addColorStop(0, "rgba(255,255,255,0.22)"); sh.addColorStop(0.45, "rgba(255,255,255,0)"); sh.addColorStop(1, "rgba(10,5,30,0.42)"); x.fillStyle = sh; x.fillRect(-R * 1.1, -R * 1.1, R * 2.2, R * 2.2);
		x.restore(); out(); x.strokeStyle = al(mix(base, "#0a0616", 0.72), 0.85); x.lineWidth = Math.max(1.2, R * 0.055); x.stroke();
		if (k === 5) { x.save(); x.rotate(rot); x.fillStyle = "#3a3340"; x.fillRect(-R * 0.13, -R * 1.1, R * 0.26, R * 0.2); x.restore(); }
		return c;
	}
	function line(x, l, pt, R) { x.beginPath(); l.forEach(function (p, i) { var z = pt(p); x[i ? "lineTo" : "moveTo"](z[0] * R, z[1] * R); }); x.stroke(); }
	function veins(x, P, pt, R, col, a, n) { x.save(); x.shadowColor = col; x.shadowBlur = R * 0.22; x.strokeStyle = al(col, a); x.lineWidth = R * 0.085; P.cr.slice(0, n).forEach(function (l) { line(x, l, pt, R); }); x.shadowBlur = 0; x.strokeStyle = al("#ffe27a", a); x.lineWidth = R * 0.032; P.cr.slice(0, n).forEach(function (l) { line(x, l, pt, R); }); x.restore(); }
	function cap(x, O, R, col, dk, h) { var g = x.createLinearGradient(0, -R, 0, -R * (1 - h * 1.7)); g.addColorStop(0, col); g.addColorStop(1, dk); x.fillStyle = g; x.beginPath(); x.moveTo(-R * 1.2, -R * 1.2); x.lineTo(R * 1.2, -R * 1.2); x.lineTo(R * 1.2, -R * 0.62); for (var i = 12; i >= -12; i--) x.lineTo(i / 10 * R, -R * (1 - h) + (i * i / 100) * R * 0.34 + (i % 2 ? R * 0.075 : -R * 0.03)); x.closePath(); x.fill(); }
	function gem(x, X, Y, r, col, a) { x.save(); x.translate(X, Y); x.rotate(a); x.beginPath(); x.moveTo(0, -r); x.lineTo(r * 0.55, -r * 0.2); x.lineTo(r * 0.4, r * 0.8); x.lineTo(-r * 0.4, r * 0.8); x.lineTo(-r * 0.55, -r * 0.2); x.closePath(); x.fillStyle = col; x.fill(); x.beginPath(); x.moveTo(0, -r); x.lineTo(r * 0.55, -r * 0.2); x.lineTo(0, r * 0.1); x.closePath(); x.fillStyle = "rgba(255,255,255,0.6)"; x.fill(); x.beginPath(); x.moveTo(0, r * 0.1); x.lineTo(r * 0.55, -r * 0.2); x.lineTo(r * 0.4, r * 0.8); x.closePath(); x.fillStyle = "rgba(0,0,30,0.25)"; x.fill(); x.restore(); }

	/* a boss has a face that looks at the player; it gets angrier as its number goes down */
	function face(x, X, Y, R, look, mad, hurt, t) {
		x.save(); x.translate(X, Y); x.lineCap = "round"; x.lineJoin = "round"; var i, bl = (t % 210) < 7 ? 0.12 : 1;
		for (i = -1; i < 2; i += 2) {
			x.save(); x.translate(i * R * 0.34, -R * 0.27); x.beginPath(); x.ellipse(0, 0, R * 0.2, R * (hurt ? 0.1 : 0.23) * bl, 0, 0, 7); x.fillStyle = "#fffdf2"; x.fill(); x.lineWidth = R * 0.045; x.strokeStyle = "#1a1020"; x.stroke();
			if (bl > 0.5 && !hurt) { x.beginPath(); x.arc(look * R * 0.09, R * 0.07, R * 0.105, 0, 7); x.fillStyle = mad > 0.5 ? "#d3202a" : "#2b1a2e"; x.fill(); x.beginPath(); x.arc(look * R * 0.09 - R * 0.035, R * 0.03, R * 0.035, 0, 7); x.fillStyle = "#fff"; x.fill(); }
			x.beginPath(); x.moveTo(-i * R * 0.24, -R * (0.17 - mad * 0.05)); x.lineTo(i * R * 0.24, -R * (0.3 + mad * 0.1)); x.lineWidth = R * 0.1; x.strokeStyle = "#1a1020"; x.stroke(); x.restore();
		}
		x.beginPath(); x.moveTo(-R * 0.38, R * 0.44); x.quadraticCurveTo(0, R * (0.3 + 0.36 * (1 - mad)), R * 0.38, R * 0.44); x.quadraticCurveTo(R * 0.1, R * (0.66 + mad * 0.12), -R * 0.38, R * 0.44); x.fillStyle = "#3b1220"; x.fill(); x.lineWidth = R * 0.045; x.strokeStyle = "#1a1020"; x.stroke();
		x.fillStyle = "#fffdf2"; for (i = -1; i < 2; i++) { x.beginPath(); x.moveTo(i * R * 0.19 - R * 0.06, R * (0.435 - 0.03 * Math.abs(i) + 0.05)); x.lineTo(i * R * 0.19 + R * 0.06, R * (0.435 - 0.03 * Math.abs(i) + 0.05)); x.lineTo(i * R * 0.19, R * 0.59); x.closePath(); x.fill(); }
		x.restore();
	}

	/* ---------- a place: drawn once for the size of the picture. m = {w, h, s (pixels a unit), x0, y0, W, gy} ---------- */
	function place(id, m) {
		var p = W[id], c = cvs(m.w, m.h), x = c.getContext("2d"), r = rng(L.hash(id)), gy = m.y0 + m.gy * m.s, g, i, k, u = Math.max(m.s, m.h / 190), X, Y;
		g = x.createLinearGradient(0, 0, 0, gy); g.addColorStop(0, p.sky[0]); g.addColorStop(1, p.sky[1]); x.fillStyle = g; x.fillRect(0, 0, m.w, m.h);
		function glow(X, Y, R, col, a) { var q = x.createRadialGradient(X, Y, 0, X, Y, R); q.addColorStop(0, al(col, a)); q.addColorStop(1, al(col, 0)); x.fillStyle = q; x.fillRect(X - R, Y - R, 2 * R, 2 * R); }
		if (id === "moon" || id === "cave") for (i = 0; i < 150; i++) { x.fillStyle = "rgba(255,255,255," + (0.15 + r() * 0.6) + ")"; k = u * (0.12 + r() * r() * 0.42); if (id === "cave") { k *= 0.8; x.fillStyle = "rgba(200,150,255," + r() * 0.35 + ")"; } x.beginPath(); x.arc(r() * m.w, r() * gy, k, 0, 7); x.fill(); }
		if (id === "quarry" || id === "frost") { glow(m.w * 0.78, gy * 0.2, u * 46, "#fffbe0", 0.95); for (i = 0; i < 6; i++) cloud(x, r() * m.w, gy * (0.08 + r() * 0.4), u * (6 + r() * 8), id === "frost" ? 0.55 : 0.8); }
		if (id === "canyon") { glow(m.w * 0.5, gy * 0.62, u * 70, "#fff3c0", 0.9); x.fillStyle = "#fff6d6"; x.beginPath(); x.arc(m.w * 0.5, gy * 0.62, u * 11, 0, 7); x.fill(); }
		if (id === "volcano") { glow(m.w * 0.5, gy * 0.66, u * 80, "#ff7a2a", 0.8); }
		if (id === "moon") { X = m.w * 0.24; Y = gy * 0.26; k = u * 13; glow(X, Y, k * 2, "#7fc4ff", 0.5); g = x.createRadialGradient(X - k * 0.4, Y - k * 0.4, 0, X, Y, k); g.addColorStop(0, "#a6e2ff"); g.addColorStop(0.55, "#3a86dc"); g.addColorStop(1, "#0f2a66"); x.fillStyle = g; x.beginPath(); x.arc(X, Y, k, 0, 7); x.fill(); x.save(); x.clip(); x.fillStyle = "#58b36d"; [[-0.3, -0.2, 0.42], [0.35, 0.3, 0.35], [0.1, -0.7, 0.3], [-0.5, 0.55, 0.28]].forEach(function (q) { x.beginPath(); x.ellipse(X + q[0] * k, Y + q[1] * k, q[2] * k, q[2] * k * 0.6, q[0] * 2, 0, 7); x.fill(); }); x.fillStyle = "rgba(255,255,255,0.6)"; [[-0.1, 0.1, 0.6], [0.3, -0.35, 0.5]].forEach(function (q) { x.beginPath(); x.ellipse(X + q[0] * k, Y + q[1] * k, q[2] * k, k * 0.06, -0.2, 0, 7); x.fill(); }); x.restore(); }
		if (id === "cave") { for (i = 0; i < 5; i++) glow(r() * m.w, gy * (0.3 + r() * 0.6), u * (20 + r() * 26), i % 2 ? "#9a4dff" : "#39b9ff", 0.34); }
		/* three rows of hills */
		[["far", 0.62, 30], ["mid", 0.76, 22], ["near", 0.9, 13]].forEach(function (q, n) {
			var col = p[q[0]], by = gy * q[1] + gy * 0.02, amp = u * q[2], st = u * (id === "canyon" ? 17 : 9), pts = [], X = -st, last = r();
			while (X < m.w + st * 2) { var h = id === "canyon" ? (last = r() < 0.45 ? r() : last) : r(); pts.push([X, by - h * amp]); if (id === "canyon") { X += st * (0.5 + r() * 0.7); pts.push([X, by - h * amp + u * 0.6]); X += u * (1 + r() * 2); } else X += st * (0.7 + r() * 0.8); }
			if (id === "volcano" && n === 0) { X = m.w * 0.5; k = u * 44; pts = [[-5, by], [X - k * 1.15, by - u * 4], [X - k * 0.24, by - k * 1.05], [X - k * 0.1, by - k * 0.97], [X + k * 0.12, by - k * 0.99], [X + k * 0.25, by - k * 1.06], [X + k * 1.2, by - u * 3], [m.w + 5, by]]; }
			x.beginPath(); x.moveTo(-9, m.h); pts.forEach(function (t, i) { if (id === "quarry" || id === "moon") { if (!i) x.lineTo(t[0], t[1]); else { var o = pts[i - 1]; x.quadraticCurveTo(o[0], o[1], (o[0] + t[0]) / 2, (o[1] + t[1]) / 2); } } else x.lineTo(t[0], t[1]); }); x.lineTo(m.w + 9, m.h); x.closePath();
			g = x.createLinearGradient(0, by - amp, 0, by + amp * 0.8); g.addColorStop(0, lit(col, 0.1)); g.addColorStop(1, mix(col, p.sky[1], 0.35 - n * 0.1)); x.fillStyle = g; x.fill();
			if (!/quarry|moon/.test(id)) { x.save(); x.clip(); for (i = 1; i < pts.length - 1; i++) { if (pts[i][1] > pts[i - 1][1] || pts[i][1] > pts[i + 1][1]) continue; x.beginPath(); x.moveTo(pts[i][0], pts[i][1]); x.lineTo(pts[i + 1][0], pts[i + 1][1] + u); x.lineTo(pts[i + 1][0], m.h); x.lineTo(pts[i][0] + u * 3, m.h); x.closePath(); x.fillStyle = "rgba(10,5,40,0.1)"; x.fill(); if (id === "frost") { x.beginPath(); x.moveTo(pts[i][0], pts[i][1]); x.lineTo(pts[i][0] - u * 2.6, pts[i][1] + u * 4.5); x.lineTo(pts[i][0] - u * 0.6, pts[i][1] + u * 3.2); x.lineTo(pts[i][0] + u * 0.6, pts[i][1] + u * 5); x.lineTo(pts[i][0] + u * 2.8, pts[i][1] + u * 4); x.closePath(); x.fillStyle = "rgba(255,255,255,0.88)"; x.fill(); } } x.restore(); }
			if (id === "volcano" && n === 0) { X = m.w * 0.5; k = u * 44; x.save(); x.shadowColor = "#ff8a2a"; x.shadowBlur = u * 5; x.strokeStyle = "#ff7a2a"; x.lineWidth = u * 1.4; [[-0.02, -0.12, -0.3], [0.05, 0.16, 0.2]].forEach(function (q) { x.beginPath(); x.moveTo(X + q[0] * k, by - k * 0.98); x.quadraticCurveTo(X + q[1] * k, by - k * 0.6, X + q[2] * k, by - k * 0.1); x.stroke(); }); x.fillStyle = "#ffd36b"; x.beginPath(); x.ellipse(X, by - k * 0.98, k * 0.13, k * 0.025, 0, 0, 7); x.fill(); x.restore(); }
			if (id === "quarry" && n > 0) for (i = 0; i < m.w / u / 7; i++) tree(x, r() * m.w, by - amp * 0.42 + u * r() * 5, u * (2.4 + r() * 2.2) * (n === 2 ? 1.3 : 0.8), mix("#2f7a45", col, 0.3));
		});
		if (id === "cave") { for (i = 0; i < 16; i++) { X = r() * m.w; k = u * (5 + r() * 22); x.fillStyle = mix(p.near, "#000000", r() * 0.3); x.beginPath(); x.moveTo(X - k * 0.24, -2); x.lineTo(X + k * 0.24, -2); x.lineTo(X + k * 0.03, k); x.closePath(); x.fill(); } for (i = 0; i < 12; i++) { X = r() * m.w; for (var j = -1; j < 2; j++) gem(x, X + j * u * 2.6, gy - u * 2, u * (3 + r() * 4), ["#b46bff", "#5fc8ff", "#ff7bd0"][i % 3], j * 0.35); } }
		/* the walls at both sides of the arena */
		for (i = 0; i < 2; i++) { var wx = i ? m.x0 + m.W * m.s : m.x0, len = i ? m.w - wx : wx; if (len > 1) cliff(x, wx, i ? 1 : -1, len, gy, p, u, r); }
		/* the ground */
		g = x.createLinearGradient(0, gy, 0, Math.min(m.h, gy + u * 60)); g.addColorStop(0, p.g); g.addColorStop(1, p.deep); x.fillStyle = g; x.fillRect(0, gy, m.w, m.h - gy);
		for (i = 0; i < (m.h - gy) * m.w / (u * u) / 26; i++) { X = r() * m.w; Y = gy + u * 3 + r() * (m.h - gy); k = u * (0.5 + r() * r() * 3.2); x.fillStyle = r() < 0.5 ? al(lit(p.g, 0.22), 0.4) : "rgba(10,5,20,0.17)"; x.beginPath(); for (j = 0; j < 7; j++) { var a = j / 7 * 6.283, q = k * (0.75 + r() * 0.4); x[j ? "lineTo" : "moveTo"](X + Math.cos(a) * q * 1.25, Y + Math.sin(a) * q * 0.8); } x.closePath(); x.fill(); }
		x.fillStyle = "rgba(10,5,20,0.24)"; x.fillRect(0, gy + u * 1.8, m.w, u * 0.9); g = x.createLinearGradient(0, gy - u * 0.5, 0, gy + u * 2.2); g.addColorStop(0, lit(p.top, 0.28)); g.addColorStop(1, mix(p.top, p.g, 0.25)); x.fillStyle = g; x.beginPath(); x.moveTo(-5, gy); for (X = -5; X <= m.w + u * 3; X += u * 1.6) x.lineTo(X, gy + (Math.round(X / u / 1.6) % 2 ? u * 2.5 : u * 1.7)); x.lineTo(m.w + 5, gy); x.closePath(); x.fill();
		if (id === "quarry") for (i = 0; i < m.w / u / 1.7; i++) { X = r() * m.w; x.strokeStyle = r() < 0.5 ? "#5fa845" : "#93d66c"; x.lineWidth = u * 0.3; x.beginPath(); x.moveTo(X, gy + u * 0.5); x.lineTo(X + (r() - 0.5) * u * 1.4, gy - u * (0.7 + r() * 1.3)); x.stroke(); }
		/* rails for the cart */
		for (X = m.x0; X < m.x0 + m.W * m.s; X += u * 4.4) { x.fillStyle = "#6e4a2c"; x.fillRect(X, gy - u * 0.05, u * 2, u * 1.05); x.fillStyle = "rgba(255,255,255,0.18)"; x.fillRect(X, gy - u * 0.05, u * 2, u * 0.25); }
		x.fillStyle = "#59647a"; x.fillRect(m.x0, gy - u * 0.55, m.W * m.s, u * 0.62); x.fillStyle = "#c8d3e4"; x.fillRect(m.x0, gy - u * 0.55, m.W * m.s, u * 0.2);
		g = x.createRadialGradient(m.w / 2, m.h * 0.46, Math.min(m.w, m.h) * 0.35, m.w / 2, m.h * 0.46, Math.max(m.w, m.h) * 0.75); g.addColorStop(0, "rgba(5,0,30,0)"); g.addColorStop(1, "rgba(5,0,30,0.34)"); x.fillStyle = g; x.fillRect(0, 0, m.w, m.h);
		return c;
	}
	function cloud(x, X, Y, s, a) { x.fillStyle = "rgba(255,255,255," + a + ")"; [[0, 0, 1], [-1, 0.25, 0.7], [1, 0.22, 0.75], [-1.7, 0.45, 0.4], [1.8, 0.45, 0.42]].forEach(function (q) { x.beginPath(); x.arc(X + q[0] * s * 0.8, Y + q[1] * s * 0.7, q[2] * s * 0.62, 0, 7); x.fill(); }); }
	function tree(x, X, Y, s, col) { x.fillStyle = "#5a3d28"; x.fillRect(X - s * 0.12, Y - s * 0.4, s * 0.24, s * 0.7); for (var i = 0; i < 3; i++) { x.fillStyle = lit(col, i * 0.07); x.beginPath(); x.moveTo(X, Y - s * (1.3 + i * 0.55)); x.lineTo(X + s * (0.75 - i * 0.16), Y - s * (0.2 + i * 0.52)); x.lineTo(X - s * (0.75 - i * 0.16), Y - s * (0.2 + i * 0.52)); x.closePath(); x.fill(); } }
	function cliff(x, X, d, len, gy, p, u, r) {
		var Y, pts = [], b = p.wall; for (Y = -u * 3; Y < gy + u * 8; Y += u * (7 + r() * 6)) pts.push([X + d * u * r() * 2.4, Y]); pts.push([X, gy + u * 8]);
		x.save(); x.beginPath(); x.moveTo(X + d * (len + 5), -9); pts.forEach(function (q) { x.lineTo(q[0], q[1]); }); x.lineTo(X + d * (len + 5), gy + u * 8); x.closePath(); var g = x.createLinearGradient(X, 0, X + d * Math.max(len, u * 20), 0); g.addColorStop(0, lit(b, 0.12)); g.addColorStop(1, lit(b, -0.5)); x.fillStyle = g; x.fill(); x.clip();
		for (var i = 0; i < pts.length - 1; i++) { var k = d * u * (4 + r() * 7), e = pts[i], f = pts[i + 1], o = 0; for (; o < 5 && Math.abs(k * o) < len + u * 12; o++) { x.fillStyle = r() < 0.5 ? al(lit(b, 0.45), 0.2 - o * 0.025) : "rgba(8,3,26,0.16)"; x.beginPath(); x.moveTo(e[0] + k * o, e[1] + u * r() * 4); x.lineTo(e[0] + k * (o + 1), e[1] + u * (r() * 6 - 2)); x.lineTo(f[0] + k * (o + 0.8), f[1] - u * r() * 2); x.lineTo(f[0] + k * o, f[1]); x.closePath(); x.fill(); } }
		x.restore(); x.strokeStyle = al(lit(b, 0.55), 0.5); x.lineWidth = u * 0.4; x.beginPath(); pts.forEach(function (q, i) { x[i ? "lineTo" : "moveTo"](q[0] + d * u * 0.2, q[1]); }); x.stroke();
	}

	/* ---------- the cart ---------- */
	var CARTS = [
		{ id: "ember", name: "Ember", c: "#e8553d", t: "#ffd166", need: 0 }, { id: "ocean", name: "Ocean", c: "#2b7fd4", t: "#c6f0ff", need: 6 }, { id: "mint", name: "Mint", c: "#22a883", t: "#fdf3c4", need: 15 }, { id: "berry", name: "Berry", c: "#b23a8c", t: "#ffc9ea", need: 30 },
		{ id: "panda", name: "Panda", c: "#f2f2f5", t: "#2b2b35", need: 50 }, { id: "tiger", name: "Tiger", c: "#f2912b", t: "#3a2418", need: 75, str: 1 }, { id: "night", name: "Night", c: "#33355c", t: "#8ef0ff", need: 105, gl: 1 }, { id: "gold", name: "Gold", c: "#e6ad27", t: "#fff3b0", need: 150, gl: 1 }];
	/* x, gy in pixels, s = pixels a unit, o = {cart, bar, rider (picture), roll, kick, tilt, flash} */
	function cart(x, X, gy, s, o) {
		var P = CARTS[o.cart] || CARTS[0], i, g, n = o.bar || 1; x.save(); x.translate(X, gy - s * 0.5); x.scale(s, s); x.lineJoin = x.lineCap = "round";
		x.fillStyle = "rgba(0,0,20,0.28)"; x.beginPath(); x.ellipse(0, 0.5, 8.6, 1, 0, 0, 7); x.fill(); x.rotate(o.tilt || 0);
		if (o.rider) x.drawImage(o.rider, -9.6, -17.7, 12, 12); else robot(x, P);
		/* barrels */
		for (i = 0; i < n; i++) { var bx = (i - (n - 1) / 2) * 2.6, k = o.kick || 0; x.save(); x.translate(bx, k * 0.8); g = x.createLinearGradient(-1.5, 0, 1.5, 0); g.addColorStop(0, "#6d7890"); g.addColorStop(0.35, "#e3eaf5"); g.addColorStop(1, "#434b60"); x.fillStyle = g; x.strokeStyle = "#20263a"; x.lineWidth = 0.35; rr(x, -1.2, -12.6, 2.4, 9, 0.5); x.fill(); x.stroke(); x.fillStyle = P.t; rr(x, -1.55, -13.1, 3.1, 1.7, 0.5); x.fill(); x.stroke(); x.restore(); }
		/* the tub */
		x.beginPath(); x.moveTo(-7.4, -7.2); x.lineTo(7.4, -7.2); x.lineTo(6.2, -1.9); x.lineTo(-6.2, -1.9); x.closePath(); g = x.createLinearGradient(0, -7.2, 0, -1.9); g.addColorStop(0, lit(P.c, 0.26)); g.addColorStop(0.45, P.c); g.addColorStop(1, lit(P.c, -0.36)); x.fillStyle = g; x.fill(); x.save(); x.clip();
		if (P.str) { x.fillStyle = P.t; for (i = -3; i < 4; i++) { x.beginPath(); x.moveTo(i * 2.4 - 0.6, -7.3); x.lineTo(i * 2.4 + 0.7, -7.3); x.lineTo(i * 2.4 + 0.1, -3.6); x.closePath(); x.fill(); } } x.fillStyle = "rgba(255,255,255,0.2)"; x.fillRect(-8, -7.2, 5, 6); x.restore(); x.strokeStyle = "#20152a"; x.lineWidth = 0.42; x.stroke();
		if (P.gl) { x.shadowColor = P.t; x.shadowBlur = s * 1.3; } x.fillStyle = P.t; rr(x, -8, -8, 16, 1.7, 0.7); x.fill(); x.shadowBlur = 0; x.stroke();
		x.beginPath(); for (i = 0; i < 10; i++) { var a = i / 10 * 2 * PI - PI / 2, r = i % 2 ? 0.75 : 1.6; x.lineTo(Math.cos(a) * r, -4.3 + Math.sin(a) * r); } x.closePath(); x.fillStyle = P.t; x.fill();
		for (i = -1; i < 2; i += 2) { x.save(); x.translate(i * 4.1, -1.6); x.rotate((o.roll || 0) / 1.75); x.beginPath(); x.arc(0, 0, 1.95, 0, 7); x.fillStyle = "#2a2f40"; x.fill(); x.lineWidth = 0.4; x.strokeStyle = "#0f121d"; x.stroke(); x.beginPath(); x.arc(0, 0, 1.2, 0, 7); x.fillStyle = "#aab6ca"; x.fill(); x.strokeStyle = "#59647a"; x.lineWidth = 0.42; for (a = 0; a < 3; a++) { x.rotate(PI / 3); x.beginPath(); x.moveTo(-1.2, 0); x.lineTo(1.2, 0); x.stroke(); } x.restore(); }
		x.restore();
	}
	function rr(x, X, Y, w, h, r) { x.beginPath(); if (x.roundRect) x.roundRect(X, Y, w, h, r); else x.rect(X, Y, w, h); }
	function robot(x, P) { x.save(); x.translate(-3.7, -11.4); x.lineWidth = 0.35; x.strokeStyle = "#20263a"; x.fillStyle = "#8896ad"; rr(x, -2.6, 1.6, 5.2, 3.6, 0.9); x.fill(); x.stroke(); var g = x.createLinearGradient(-3, -4, 3, 2); g.addColorStop(0, "#f4f8ff"); g.addColorStop(1, "#9fb0c8"); x.fillStyle = g; rr(x, -3.5, -3.6, 7, 5.6, 1.8); x.fill(); x.stroke(); x.fillStyle = "#18233c"; rr(x, -2.7, -2.6, 5.4, 3.3, 1.2); x.fill(); x.fillStyle = "#6ff3ff"; x.beginPath(); x.arc(-1.2, -1.1, 0.62, 0, 7); x.arc(1.2, -1.1, 0.62, 0, 7); x.fill(); x.beginPath(); x.moveTo(0, -3.6); x.lineTo(0, -5); x.stroke(); x.fillStyle = P.c; x.beginPath(); x.arc(0, -5.3, 0.75, 0, 7); x.fill(); x.restore(); }

	/* ---------- small things, kept as pictures ---------- */
	var small = {};
	function item(k, px) {
		px = Math.max(8, Math.round(px)); var key = k + "|" + px; if (small[key]) return small[key]; var c = cvs(px * 2), x = c.getContext("2d"), g, i, a; x.translate(px, px); x.scale(px / 10, px / 10); x.lineJoin = x.lineCap = "round";
		if (k === "coin") { x.beginPath(); x.arc(0, 0, 8.6, 0, 7); g = x.createLinearGradient(-6, -8, 6, 8); g.addColorStop(0, "#fff0a0"); g.addColorStop(0.5, "#ffc62e"); g.addColorStop(1, "#d98a0c"); x.fillStyle = g; x.fill(); x.lineWidth = 1.2; x.strokeStyle = "#8a5200"; x.stroke(); x.beginPath(); x.arc(0, 0, 5.9, 0, 7); x.strokeStyle = "rgba(150,90,0,0.55)"; x.lineWidth = 0.9; x.stroke(); x.beginPath(); for (i = 0; i < 10; i++) { a = i / 10 * 2 * PI - PI / 2; x.lineTo(Math.cos(a) * (i % 2 ? 1.7 : 4), Math.sin(a) * (i % 2 ? 1.7 : 4)); } x.closePath(); x.fillStyle = "#fff6c8"; x.fill(); }
		else if (k === "shot" || k === "bigshot") { g = x.createRadialGradient(0, 0, 0, 0, 0, 9); var h = k === "shot" ? "#ffcf3a" : "#ff5fa8"; g.addColorStop(0, "#ffffff"); g.addColorStop(0.35, h); g.addColorStop(1, al(h, 0)); x.fillStyle = g; x.fillRect(-9, -9, 18, 18); x.beginPath(); x.ellipse(0, 0, 2.7, 5.2, 0, 0, 7); x.fillStyle = "#fffbe8"; x.fill(); }
		else { var C = { rapid: "#ff8a1f", wide: "#20a4f3", big: "#e23e8c", slow: "#7a6cff", shield: "#1fb8a6", heart: "#e5304f" }[k]; x.beginPath(); x.arc(0, 0, 8.8, 0, 7); g = x.createRadialGradient(-3, -4, 1, 0, 0, 9); g.addColorStop(0, lit(C, 0.5)); g.addColorStop(1, C); x.fillStyle = g; x.fill(); x.lineWidth = 1.3; x.strokeStyle = "#ffffff"; x.stroke(); x.fillStyle = x.strokeStyle = "#ffffff"; x.lineWidth = 1.7;
			if (k === "rapid") { x.beginPath(); x.moveTo(1.4, -6); x.lineTo(-3.8, 1); x.lineTo(-0.4, 1); x.lineTo(-1.6, 6); x.lineTo(4, -1.4); x.lineTo(0.6, -1.4); x.closePath(); x.fill(); }
			if (k === "wide") for (i = -1; i < 2; i++) { x.beginPath(); x.moveTo(i * 0.8, 5); x.lineTo(i * 4.2, -3.6); x.stroke(); x.beginPath(); x.arc(i * 4.2, -3.8, 1.3, 0, 7); x.fill(); }
			if (k === "big") { x.beginPath(); x.arc(0, 0, 4.4, 0, 7); x.fill(); x.fillStyle = C; x.font = "bold 6px sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText("×2", 0, 0.4); }
			if (k === "slow") { x.beginPath(); x.arc(0, 0, 5, 0, 7); x.stroke(); x.beginPath(); x.moveTo(0, -3); x.lineTo(0, 0); x.lineTo(2.4, 1.4); x.stroke(); }
			if (k === "shield") { x.beginPath(); x.arc(0, 0, 4.9, 0, 7); x.stroke(); x.beginPath(); x.arc(0, 0, 2.9, 3.4, 4.6); x.stroke(); }
			if (k === "heart") heart(x, 0, 0.4, 4.6); }
		return (small[key] = c);
	}
	function heart(x, X, Y, r) { x.beginPath(); x.moveTo(X, Y + r); x.bezierCurveTo(X - r * 1.7, Y - r * 0.15, X - r * 0.75, Y - r * 1.35, X, Y - r * 0.4); x.bezierCurveTo(X + r * 0.75, Y - r * 1.35, X + r * 1.7, Y - r * 0.15, X, Y + r); x.closePath(); x.fill(); }
	function flame(x, X, gy, s, t, k) { for (var i = -2; i < 3; i++) { var h = s * (5 - Math.abs(i) * 1.1) * k * (0.8 + 0.28 * Math.sin(t * 0.31 + i * 1.9)), w = s * 1.5, u = X + i * s * 1.9; [["#ff5a1f", 1], ["#ffb02e", 0.62], ["#fff2a8", 0.3]].forEach(function (q) { x.fillStyle = q[0]; x.beginPath(); x.moveTo(u - w * q[1], gy); x.quadraticCurveTo(u - w * q[1], gy - h * q[1] * 0.5, u + Math.sin(t * 0.2 + i) * s * 0.4, gy - h * q[1]); x.quadraticCurveTo(u + w * q[1], gy - h * q[1] * 0.5, u + w * q[1], gy); x.closePath(); x.fill(); }); } }
	window.MESRockArt = { rock: rock, face: face, place: place, cart: cart, CARTS: CARTS, item: item, heart: heart, flame: flame, WORLD: W, pal: pal, mix: mix, lit: lit, al: al, cvs: cvs, rr: rr, forget: function () { kept.clear(); } };
})();
