/* MES Landsnip drawing kit: map themes, land patterns, player heads, trails. Pictures = 4 x 4 sheets in img/ (animals, food, space by Gemini, props by Grok).
   window.MESSnipArt.make(imgPath, ready) -> {theme, tile, head, trail, prop, sheet, coin} */
window.MESSnipArt = (function () {
	"use strict";
	var TAU = Math.PI * 2, SHEETS = ["animals", "food", "space", "props"];
	/* sea = around the map, side = the cliff under the ground, g1 / g2 = ground, dot = marks on it, rocks / trees = places in the props sheet */
	var THEMES = {
		meadow: { sea: "#2b7fb8", sea2: "#3b92ca", side: "#7a5a35", g1: "#cfe8a8", g2: "#c2df98", dot: "#a9cc7c", rock: [8, 4], out: [4, 5] },
		island: { sea: "#1489b5", sea2: "#2aa3cc", side: "#c79a55", g1: "#f4e3b2", g2: "#eedaa2", dot: "#dcc485", rock: [6, 8], out: [6] },
		desert: { sea: "#b5633a", sea2: "#c47448", side: "#8a4424", g1: "#f3cf95", g2: "#ebc484", dot: "#d9ad69", rock: [15, 7], out: [7, 15] },
		snow: { sea: "#356a9c", sea2: "#4479ab", side: "#8db7d8", g1: "#eef6fc", g2: "#e2eef8", dot: "#c6dcee", rock: [10, 9], out: [9] },
		candy: { sea: "#8f4fb0", sea2: "#a060c0", side: "#c5578f", g1: "#fde3ef", g2: "#fad6e7", dot: "#f3b9d3", rock: [12, 13], out: [13, 12] },
		moon: { sea: "#161a33", sea2: "#20254a", side: "#6d7286", g1: "#d3d6e0", g2: "#c7cbd8", dot: "#afb4c4", rock: [11], out: [], stars: 1 },
		twins: { sea: "#0f8f8a", sea2: "#24a59f", side: "#8c6a3c", g1: "#d9ecb5", g2: "#cfe5a5", dot: "#b2d083", rock: [4, 8], out: [6, 4] },
		night: { sea: "#0d1226", sea2: "#151c38", side: "#2a3560", g1: "#3a4776", g2: "#33406d", dot: "#50609a", rock: [14], out: [14], dark: 1 }
	};
	function mk(w, h) { var c = document.createElement("canvas"); c.width = w; c.height = h || w; return c; }
	function mix(a, b, t) { var i, o = "#"; for (i = 1; i < 7; i += 2) { var x = parseInt(a.substr(i, 2), 16), y = parseInt(b.substr(i, 2), 16); o += ("0" + Math.round(x + (y - x) * t).toString(16)).slice(-2); } return o; }
	function lum(a) { return (parseInt(a.substr(1, 2), 16) * 0.3 + parseInt(a.substr(3, 2), 16) * 0.59 + parseInt(a.substr(5, 2), 16) * 0.11) / 255; }
	function far(a, b) { var s = 0, i; for (i = 1; i < 7; i += 2) s += Math.abs(parseInt(a.substr(i, 2), 16) - parseInt(b.substr(i, 2), 16)); return s; }
	function star(c, x, y, r, n) { c.beginPath(); n = n || 5; for (var i = 0; i < n * 2; i++) { var a = i / n * Math.PI - Math.PI / 2, q = i % 2 ? r * 0.45 : r; c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } c.closePath(); }
	function heart(c, x, y, r) { c.beginPath(); c.moveTo(x, y + r * 0.9); c.bezierCurveTo(x - r * 1.5, y - r * 0.2, x - r * 0.7, y - r * 1.2, x, y - r * 0.35); c.bezierCurveTo(x + r * 0.7, y - r * 1.2, x + r * 1.5, y - r * 0.2, x, y + r * 0.9); c.closePath(); }
	function leaf(c, x, y, r, a) { c.beginPath(); c.save(); c.translate(x, y); c.rotate(a || 0); c.moveTo(-r, 0); c.quadraticCurveTo(0, -r * 0.9, r, 0); c.quadraticCurveTo(0, r * 0.9, -r, 0); c.restore(); c.closePath(); }
	function bolt(c, x, y, r) { c.beginPath(); [[0.25, -1], [-0.55, 0.15], [-0.05, 0.15], [-0.25, 1], [0.55, -0.2], [0.05, -0.2]].forEach(function (p) { c.lineTo(x + p[0] * r, y + p[1] * r); }); c.closePath(); }
	/* one square of a pattern that repeats without a seam (N px) */
	function motif(c, m, N, a, b) {
		var i, j, q = N / 4; c.fillStyle = b; c.strokeStyle = b; c.lineCap = "round"; c.lineJoin = "round";
		function nine(f) { for (var u = -1; u < 2; u++) for (var v = -1; v < 2; v++) { c.save(); c.translate(u * N, v * N); f(); c.restore(); } }
		if (m === "dots") for (i = 0; i < 4; i++) for (j = 0; j < 4; j++) { c.beginPath(); c.arc((i + (j % 2 ? 0.75 : 0.25)) * q, (j + 0.5) * q, q * 0.22, 0, TAU); c.fill(); }
		else if (m === "check") for (i = 0; i < 4; i++) for (j = 0; j < 4; j++) { if ((i + j) % 2) c.fillRect(i * q, j * q, q, q); }
		else if (m === "stripe") for (i = 0; i < 4; i++) c.fillRect(0, i * q, N, q / 2);
		else if (m === "zebra") { c.lineWidth = q * 0.42; for (j = -1; j < 5; j++) { c.beginPath(); for (i = -1; i <= 17; i++) c.lineTo(i * N / 16, (j + 0.5) * q + Math.sin(i / 16 * TAU) * q * 0.42 + Math.sin(i / 8 * TAU + j * Math.PI) * q * 0.14); c.stroke(); } }
		else if (m === "brick") { c.lineWidth = N * 0.018; for (j = 0; j < 8; j++) { c.beginPath(); c.moveTo(0, j * N / 8); c.lineTo(N, j * N / 8); c.stroke(); for (i = 0; i < 4; i++) { var x = (i + (j % 2 ? 0.5 : 0)) * q; c.beginPath(); c.moveTo(x, j * N / 8); c.lineTo(x, (j + 1) * N / 8); c.stroke(); } } }
		else if (m === "hex") { c.lineWidth = N * 0.022; var hx = N / 4, hy = N / 6; nine(function () { for (j = 0; j < 4; j++) for (i = 0; i < 4; i++) { var X = (i + (j % 2 ? 0.5 : 0)) * hx, Y = j * N / 4; c.beginPath(); c.moveTo(X, Y); c.lineTo(X, Y + hy); c.lineTo(X + hx / 2, Y + N / 4); c.moveTo(X, Y + hy); c.lineTo(X - hx / 2, Y + N / 4); c.stroke(); } }); }
		else if (m === "wave") { c.lineWidth = N * 0.035; for (j = 0; j < 5; j++) { c.beginPath(); for (i = 0; i <= 32; i++) c.lineTo(i * N / 32, (j + 0.5) * N / 5 + Math.sin(i / 32 * TAU * 2 + j * TAU / 5 * 2) * N * 0.045); c.stroke(); } }
		else if (m === "zig") { c.lineWidth = N * 0.045; nine(function () { for (j = 0; j < 4; j++) { c.beginPath(); for (i = 0; i <= 8; i++) c.lineTo(i * N / 8, (j + 0.5) * q + (i % 2 ? q * 0.3 : -q * 0.3)); c.stroke(); } }); }
		else if (m === "spots") { var S = [[0.12, 0.15, 1], [0.45, 0.08, 0.8], [0.8, 0.2, 1.1], [0.28, 0.4, 1.1], [0.62, 0.42, 0.9], [0.95, 0.5, 0.9], [0.1, 0.68, 0.9], [0.42, 0.72, 1.1], [0.76, 0.76, 1], [0.24, 0.95, 0.8], [0.6, 0.97, 0.8]]; nine(function () { S.forEach(function (s, k) { var r = N * 0.05 * s[2]; c.lineWidth = r * 0.75; c.beginPath(); c.arc(s[0] * N, s[1] * N, r, k, k + 2.2); c.stroke(); c.beginPath(); c.arc(s[0] * N, s[1] * N, r, k + 3, k + 5); c.stroke(); }); }); }
		else if (m === "camo") { var B = [[0.15, 0.2, 0.16, 0.09], [0.6, 0.12, 0.2, 0.1], [0.9, 0.42, 0.13, 0.12], [0.38, 0.5, 0.2, 0.1], [0.12, 0.75, 0.15, 0.11], [0.7, 0.72, 0.18, 0.1], [0.45, 0.9, 0.14, 0.07]]; nine(function () { B.forEach(function (s, k) { c.fillStyle = k % 3 === 1 ? mix(a, "#000000", 0.12) : k % 3 === 2 ? mix(a, "#ffffff", 0.2) : b; c.beginPath(); c.ellipse(s[0] * N, s[1] * N, s[2] * N, s[3] * N, k, 0, TAU); c.fill(); c.beginPath(); c.ellipse((s[0] + 0.07) * N, (s[1] + 0.05) * N, s[2] * N * 0.6, s[3] * N, k + 1, 0, TAU); c.fill(); }); }); }
		else if (m === "heart") for (i = 0; i < 3; i++) for (j = 0; j < 4; j++) { heart(c, (i + (j % 2 ? 0.72 : 0.25)) * N / 3, (j + 0.5) * q, q * 0.24); c.fill(); }
		else if (m === "star") nine(function () { [[0.15, 0.2, 1], [0.55, 0.1, 0.6], [0.85, 0.32, 0.9], [0.38, 0.45, 0.7], [0.1, 0.62, 0.6], [0.66, 0.62, 1.1], [0.3, 0.85, 1], [0.9, 0.86, 0.6]].forEach(function (s) { star(c, s[0] * N, s[1] * N, N * 0.055 * s[2]); c.fill(); }); });
		else if (m === "plaid") { c.globalAlpha = 0.45; for (i = 0; i < 2; i++) { c.fillRect(i * N / 2 + N * 0.08, 0, N * 0.09, N); c.fillRect(0, i * N / 2 + N * 0.08, N, N * 0.09); c.fillRect(i * N / 2 + N * 0.32, 0, N * 0.025, N); c.fillRect(0, i * N / 2 + N * 0.32, N, N * 0.025); } c.globalAlpha = 1; }
		else if (m === "confetti") nine(function () { var C = [b, "#2f9be0", "#f7b500", "#34b36b", "#8a4fd8"]; for (i = 0; i < 26; i++) { c.save(); c.translate(((i * 0.381) % 1) * N, ((i * 0.617 + 0.1) % 1) * N); c.rotate(i * 1.7); c.fillStyle = C[i % 5]; c.fillRect(-N * 0.03, -N * 0.012, N * 0.06, N * 0.026); c.restore(); } });
		else if (m === "circuit") { c.lineWidth = N * 0.016; nine(function () { [[0.05, 0.2, 0.4, 0.2, 0.55, 0.35], [0.55, 0.1, 0.95, 0.1], [0.75, 0.3, 0.75, 0.55, 0.95, 0.75], [0.1, 0.45, 0.3, 0.45, 0.45, 0.6, 0.45, 0.85], [0.1, 0.7, 0.25, 0.85], [0.62, 0.9, 0.85, 0.9]].forEach(function (p) { c.beginPath(); for (var k = 0; k < p.length; k += 2) c.lineTo(p[k] * N, p[k + 1] * N); c.stroke(); [0, p.length - 2].forEach(function (k) { c.beginPath(); c.arc(p[k] * N, p[k + 1] * N, N * 0.022, 0, TAU); c.fill(); }); }); }); }
		else if (m === "lava") { c.lineWidth = N * 0.03; nine(function () { [[0, 0.3, 0.2, 0.22, 0.4, 0.35, 0.62, 0.2, 0.8, 0.32, 1, 0.3], [0.4, 0.35, 0.36, 0.6, 0.5, 0.78, 0.42, 1], [0.42, 0, 0.5, 0.14, 0.62, 0.2], [0.8, 0.32, 0.86, 0.6, 0.7, 0.8, 0.5, 0.78], [0, 0.72, 0.2, 0.66, 0.36, 0.6], [0.86, 0.6, 1, 0.72]].forEach(function (p) { c.beginPath(); for (var k = 0; k < p.length; k += 2) c.lineTo(p[k] * N, p[k + 1] * N); c.stroke(); }); }); }
	}
	function shirt(c, k, N, b) {
		var i; c.fillStyle = b;
		if (k === "vert") for (i = 0; i < 4; i++) c.fillRect(i * N / 4, 0, N / 8, N);
		else if (k === "hoops") for (i = 0; i < 4; i++) c.fillRect(0, i * N / 4, N, N / 8);
		else if (k === "half") for (i = 0; i < 2; i++) c.fillRect(i * N / 2, 0, N / 4, N);
		else if (k === "sash") for (i = -2; i < 3; i++) { c.beginPath(); c.moveTo(i * N / 2, 0); c.lineTo(i * N / 2 + N / 6, 0); c.lineTo(i * N / 2 + N / 6 + N, N); c.lineTo(i * N / 2 + N, N); c.fill(); }
		else [[0.25, 0.25], [0.75, 0.25], [0, 0.75], [0.5, 0.75], [1, 0.75]].forEach(function (p) { bolt(c, p[0] * N, p[1] * N, N * 0.17); c.fill(); });
	}
	function make(path, ready) {
		var im = {}, tiles = {}, heads = {}, left = SHEETS.length;
		SHEETS.forEach(function (k) { var i = new Image(); i.onload = function () { im[k] = i; tiles = {}; heads = {}; if (ready) ready(--left === 0); }; i.src = path + k + ".webp"; });
		function pic(c, sh, k, x, y, s) { var i = im[sh]; if (!i) return false; var q = i.width / 4; c.drawImage(i, k % 4 * q, (k >> 2) * q, q, q, x - s / 2, y - s / 2, s, s); return true; }
		/* the repeating square of a land */
		function tile(sk) {
			if (tiles[sk.id]) return tiles[sk.id]; var N = 256, t = mk(N), c = t.getContext("2d");
			c.fillStyle = sk.c; c.fillRect(0, 0, N, N);
			if (sk.m === "team") shirt(c, sk.k, N, mix(sk.c, sk.d, 0.82));
			else if (sk.m === "pic") { c.fillStyle = mix(sk.c, "#ffffff", 0.14); c.beginPath(); c.arc(N / 4, N / 4, N * 0.19, 0, TAU); c.arc(N * 0.75, N * 0.75, N * 0.19, 0, TAU); c.fill(); c.globalAlpha = 0.62; pic(c, sk.s[0], sk.s[1], N / 4, N / 4, N * 0.36); pic(c, sk.s[0], sk.s[1], N * 0.75, N * 0.75, N * 0.36); c.globalAlpha = 1; }
			else if (sk.m) motif(c, sk.m, N, sk.c, mix(sk.c, sk.d, 0.8));
			else { c.fillStyle = mix(sk.c, "#ffffff", 0.09); c.fillRect(0, 0, N / 2, N / 2); c.fillRect(N / 2, N / 2, N / 2, N / 2); }
			return (tiles[sk.id] = t);
		}
		/* the player: a cube seen from above and a little from the front (with eyes, or an avatar's face on it), or a sticker. key + px are cached. EYE = where the middle of the top is */
		function box(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
		function head(sk, px, face) {
			var id = (face ? "av" + face.__n : sk.id) + ":" + (px = Math.max(16, Math.round(px / 8) * 8)); if (heads[id]) return heads[id];
			var t = mk(px), c = t.getContext("2d"), pics = sk.m === "pic" && !face, g, X = px * 0.13, Y = px * 0.08, w = px * 0.74, h = px * 0.68;
			if (pics && pic(c, sk.s[0], sk.s[1], px / 2, px / 2, px)) return (heads[id] = t);
			c.fillStyle = "#fff"; box(c, px * 0.08, px * 0.03, px * 0.84, px * 0.94, px * 0.17); c.fill();
			g = c.createLinearGradient(0, Y + h, 0, px * 0.92); g.addColorStop(0, mix(sk.c, "#000000", 0.24)); g.addColorStop(1, mix(sk.c, "#000000", 0.48)); c.fillStyle = g; box(c, X, Y, w, px * 0.84, px * 0.13); c.fill();
			c.save(); box(c, X, Y, w, h, px * 0.13); c.clip();
			if (face) { c.fillStyle = mix(sk.c, "#ffffff", 0.55); c.fillRect(0, 0, px, px); c.drawImage(face, px / 2 - h / 2, Y, h, h); }
			else { c.drawImage(tile(sk), 0, 0, 256, 256, X, Y, w, w); g = c.createLinearGradient(X, Y, X + w * 0.6, Y + h); g.addColorStop(0, "rgba(255,255,255,0.42)"); g.addColorStop(0.55, "rgba(255,255,255,0)"); g.addColorStop(1, "rgba(0,0,0,0.12)"); c.fillStyle = g; c.fillRect(0, 0, px, px); }
			c.restore(); c.strokeStyle = "rgba(255,255,255,0.55)"; c.lineWidth = px * 0.022; box(c, X, Y, w, h, px * 0.13); c.stroke();
			return pics ? t : (heads[id] = t);
		}
		function eyes(c, x, y, r, a, blink) {
			var dx = Math.cos(a) * r, dy = Math.sin(a) * r, k; for (k = -1; k < 2; k += 2) {
				var ex = x + dx * 0.22 + k * r * 0.33, ey = y + dy * 0.2 - r * 0.08; c.fillStyle = "#fff"; c.beginPath(); c.ellipse(ex, ey, r * 0.25, r * (blink ? 0.05 : 0.3), 0, 0, TAU); c.fill();
				if (!blink) { c.fillStyle = "#17202c"; c.beginPath(); c.arc(ex + dx * 0.1, ey + dy * 0.13, r * 0.14, 0, TAU); c.fill(); }
			}
		}
		/* a trail along the flat point list p (x, y, ...): w = width, tm = seconds, for moving kinds */
		function trail(c, kind, sk, p, w, tm) {
			var n = p.length, i, col = sk.c, lite = mix(col, "#ffffff", 0.35); if (n < 4) return;
			function line() { c.beginPath(); c.moveTo(p[0], p[1]); for (var k = 2; k < n - 2; k += 2) c.quadraticCurveTo(p[k], p[k + 1], (p[k] + p[k + 2]) / 2, (p[k + 1] + p[k + 3]) / 2); c.lineTo(p[n - 2], p[n - 1]); }
			function every(step, f) { var L = 0, next = step * 0.5, q = 0; for (var k = 2; k < n; k += 2) { var dx = p[k] - p[k - 2], dy = p[k + 1] - p[k - 1], d = Math.sqrt(dx * dx + dy * dy); while (d > 0 && next < L + d) { var t = (next - L) / d; f(p[k - 2] + dx * t, p[k - 1] + dy * t, q++, Math.atan2(dy, dx)); next += step; } L += d; } }
			function stroke(s, l, a) { c.strokeStyle = s; c.lineWidth = l; c.globalAlpha = a == null ? 1 : a; c.stroke(); c.globalAlpha = 1; }
			c.lineCap = "round"; c.lineJoin = "round"; line();
			if (kind === "dash") { stroke(lite, w, 0.45); c.setLineDash([w * 1.1, w * 1.3]); c.lineCap = "butt"; line(); stroke(col, w); c.setLineDash([]); }
			else if (kind === "dots") { stroke(lite, w, 0.35); every(w * 0.95, function (x, y, q) { c.fillStyle = q % 2 ? lite : col; c.beginPath(); c.arc(x, y, w * (q % 2 ? 0.34 : 0.5), 0, TAU); c.fill(); c.fillStyle = "rgba(255,255,255,0.6)"; c.beginPath(); c.arc(x - w * 0.14, y - w * 0.16, w * 0.12, 0, TAU); c.fill(); }); }
			else if (kind === "rainbow") { stroke("#ffffff", w * 1.12, 0.6); every(w * 0.4, function (x, y, q) { c.fillStyle = "hsl(" + ((q * 11 - tm * 90) % 360) + ",85%,60%)"; c.beginPath(); c.arc(x, y, w * 0.5, 0, TAU); c.fill(); }); }
			else if (kind === "candy") { stroke("#ffffff", w); every(w * 0.95, function (x, y, q, a) { c.strokeStyle = col; c.lineWidth = w * 0.34; c.lineCap = "butt"; c.beginPath(); c.moveTo(x + Math.cos(a + 2) * w * 0.52, y + Math.sin(a + 2) * w * 0.52); c.lineTo(x - Math.cos(a + 2) * w * 0.52, y - Math.sin(a + 2) * w * 0.52); c.stroke(); }); }
			else if (kind === "neon") { stroke(col, w * 1.5, 0.28); stroke(lite, w * 0.85, 0.9); stroke("#ffffff", w * 0.32); }
			else if (kind === "rail") { stroke(mix(col, "#ffffff", 0.6), w, 0.55); every(w * 0.7, function (x, y, q, a) { c.strokeStyle = "#7b5330"; c.lineWidth = w * 0.22; c.lineCap = "butt"; c.beginPath(); c.moveTo(x - Math.sin(a) * w * 0.55, y + Math.cos(a) * w * 0.55); c.lineTo(x + Math.sin(a) * w * 0.55, y - Math.cos(a) * w * 0.55); c.stroke(); }); [-1, 1].forEach(function (s) { c.fillStyle = col; every(w * 0.13, function (x, y, q, a) { c.beginPath(); c.arc(x - Math.sin(a) * w * 0.33 * s, y + Math.cos(a) * w * 0.33 * s, w * 0.09, 0, TAU); c.fill(); }); }); }
			else if (kind === "fire" || kind === "ice") { var F = kind === "fire" ? ["#ff5a1f", "#ffa62b", "#ffe66b"] : ["#3aa8ea", "#9fe0ff", "#ffffff"]; stroke(F[0], w); every(w * 0.62, function (x, y, q) { var k = 0.62 + 0.22 * Math.sin(tm * 9 + q * 2.1); c.fillStyle = F[1]; if (kind === "fire") { c.beginPath(); c.arc(x, y, w * 0.5 * k, 0, TAU); } else star(c, x, y, w * 0.62 * k, 6); c.fill(); c.fillStyle = F[2]; c.beginPath(); c.arc(x, y, w * 0.24 * k, 0, TAU); c.fill(); }); stroke(col, w * 0.16, 0.9); }
			else {
				stroke(lite, w); if (kind === "plain") { stroke(mix(col, "#ffffff", 0.12), w * 0.62); return; }
				every(w * 1.15, function (x, y, q, a) {
					c.fillStyle = "#fff"; if (kind === "stars") star(c, x, y, w * 0.46); else if (kind === "hearts") heart(c, x, y, w * 0.36); else if (kind === "leaves") { c.fillStyle = q % 2 ? "#4f9e3a" : "#8cc152"; leaf(c, x, y, w * 0.55, a + 0.6); }
					else if (kind === "notes") { c.fillStyle = "#22313f"; c.beginPath(); c.ellipse(x - w * 0.1, y + w * 0.2, w * 0.2, w * 0.15, -0.3, 0, TAU); c.rect(x + w * 0.03, y - w * 0.42, w * 0.08, w * 0.6); c.rect(x + w * 0.03, y - w * 0.42, w * 0.28, w * 0.12); }
					else { var s = q % 2 ? 1 : -1, X = x - Math.sin(a) * w * 0.2 * s, Y = y + Math.cos(a) * w * 0.2 * s; c.beginPath(); c.arc(X, Y, w * 0.17, 0, TAU); [-0.7, 0, 0.7].forEach(function (b) { c.moveTo(X + Math.cos(a + b) * w * 0.28 + w * 0.08, Y + Math.sin(a + b) * w * 0.28); c.arc(X + Math.cos(a + b) * w * 0.28, Y + Math.sin(a + b) * w * 0.28, w * 0.08, 0, TAU); }); }
					c.fill();
				});
			}
		}
		return { theme: function (k) { return THEMES[k]; }, tile: tile, head: head, eyes: eyes, trail: trail, pic: pic, has: function (k) { return !!im[k]; }, forget: function () { heads = {}; } };
	}
	return { make: make, mix: mix, lum: lum, far: far, star: star, heart: heart, leaf: leaf, bolt: bolt, canvas: mk, THEMES: THEMES };
})();
