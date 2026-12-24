/* Where everything goes in the "Where we are in the seasons" picture (embed.js, shown on mes.fm/moon): pure, no DOM.  window.MESOrbit; node: require().
   The big Earth is "now", four small ones mark the solstices and equinoxes. Within a couple of weeks of one of those days the big Earth stands on the
   small one, so the small one is left out (one Earth, never two on top of each other) and its name and date move aside just far enough to stay
   clear of the globe, its axis, the Sun and the other names. Tests (every day of the year, many widths): node tool_apps_src/solstice-tests.js */
(function (root) {
	"use strict";
	var R = Math.PI / 180, EPS = 23.4393 * R, ALT = 19 * R, AX = Math.sin(EPS), AY = -Math.cos(EPS) * Math.cos(ALT), POLE = 1.55;   // the axis as drawn: from the centre to AX, AY times r x POLE
	function size(w) {
		var sm = w < 520, h = Math.round(Math.max(270, Math.min(430, w * 0.5))), rx = w / 2 - (sm ? 44 : 92);
		return { w: w, h: h, sm: sm, cx: w / 2, cy: h / 2 + 4, rx: rx, ry: Math.min(rx * 0.42, h / 2 - (sm ? 74 : 78)), fs: sm ? 11 : 13, rg: sm ? 11 : 15, re: sm ? 21 : 29, sun: sm ? 34 : 48 };
	}
	function at(g, lon) { var p = (lon + 90) * R; return [g.cx + g.rx * Math.cos(p), g.cy - g.ry * Math.sin(p), p]; }   // sun longitude -> the Earth's place (270 = December = right)
	function toSeg(x, y, ax, ay, bx, by) { var dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L)) : 0; return Math.hypot(x - ax - t * dx, y - ay - t * dy); }
	// one drawn Earth as simple shapes: disc, axis from pole to pole, the box of the "N"
	function globe(x, y, r, n) { var a = AX * r * POLE, b = AY * r * POLE; return { x: x, y: y, r: r, ax: [x - a, y - b, x + a, y + b], n: n ? [x + AX * r * 1.7 + 2, y + AY * r * 1.7 - 8, x + AX * r * 1.7 + 12, y + AY * r * 1.7 + 3] : null }; }
	function hitBox(a, b, m) { return a[0] < b[2] + m && a[2] > b[0] - m && a[1] < b[3] + m && a[3] > b[1] - m; }
	function discBox(x, y, r, b, m) { return Math.hypot(x - Math.max(b[0], Math.min(b[2], x)), y - Math.max(b[1], Math.min(b[3], y))) < r + m; }
	function globeBox(g, b, m) {
		if (discBox(g.x, g.y, g.r, b, m) || (g.n && hitBox(g.n, b, m))) return true;
		for (var i = 0; i <= 12; i++) { var t = i / 12; if (discBox(g.ax[0] + (g.ax[2] - g.ax[0]) * t, g.ax[1] + (g.ax[3] - g.ax[1]) * t, 1.2, b, m)) return true; }
		return false;
	}
	function globesTouch(a, b, m) {
		return Math.hypot(a.x - b.x, a.y - b.y) < a.r + b.r + m || toSeg(b.x, b.y, a.ax[0], a.ax[1], a.ax[2], a.ax[3]) < b.r + m || toSeg(a.x, a.y, b.ax[0], b.ax[1], b.ax[2], b.ax[3]) < a.r + m ||
			!!(a.n && globeBox({ x: b.x, y: b.y, r: b.r, ax: b.ax }, a.n, m)) || !!(b.n && globeBox(a, b.n, m));
	}
	function onOrbit(g, b) { var i, j, inn = 0, out = 0; for (i = 0; i <= 6; i++) for (j = 0; j <= 2; j++) { var x = (b[0] + (b[2] - b[0]) * i / 6 - g.cx) / g.rx, y = (b[1] + (b[3] - b[1]) * j / 2 - g.cy) / g.ry; if (x * x + y * y < 1) inn++; else out++; } return inn && out; }
	/* w = width of the picture; lon = the Sun's longitude now; texts = [[name, date line] x 4] for March, June, September, December;
	   measure(text, fontSize, bold) -> width. -> {g, now: [x, y, angle], marks: [{x, y, phi, show, side, tx, ty, box}]} */
	function layout(w, lon, texts, measure) {
		var g = size(w), m = measure || function (t, fs, b) { return t.length * fs * (b ? 0.58 : 0.53); }, e = at(g, lon), big = globe(e[0], e[1], g.re, true);
		var L = texts.map(function (tt, j) {
			var p = at(g, j * 90), side = j === 1 ? "start" : j === 3 ? "end" : "middle", W = Math.max(m(tt[0], g.fs, true), m(tt[1], g.fs - 1, false)), small = globe(p[0], p[1], g.rg, false);
			var tx = j === 1 ? (g.sm ? 6 : 14) : j === 3 ? w - (g.sm ? 6 : 14) : p[0], ty = j === 0 ? p[1] - g.rg - 32 : j === 2 ? p[1] + g.rg + 22 : p[1] + (g.sm ? 48 : 58);
			return { x: p[0], y: p[1], phi: p[2], small: small, show: !globesTouch(big, small, 4), side: side, tx: tx, ty: ty, W: W };
		});
		function boxAt(q, tx, ty) { var x = q.side === "start" ? tx : q.side === "end" ? tx - q.W : tx - q.W / 2; return [x, ty - g.fs * 0.8, x + q.W, ty + g.fs + 3 + g.fs * 0.25]; }
		function bad(q, b) {
			if (b[0] < 3 || b[2] > w - 3 || b[1] < 3 || b[3] > g.h - 3 || globeBox(big, b, 4) || discBox(g.cx, g.cy, g.sun * 0.75, b, 2)) return true;
			return L.some(function (o) { return (o.show && globeBox(o.small, b, 3)) || (o !== q && hitBox(b, o.box, 5)); });
		}
		L.forEach(function (q) { q.box = boxAt(q, q.tx, q.ty); });
		L.forEach(function (q) {
			if (!bad(q, q.box)) return;
			var best = null, c0 = 1e9, sx = q.tx, sy = q.ty;
			for (var dy = -120; dy <= 120; dy += 3) for (var dx = -168; dx <= 168; dx += 4) {
				var d = Math.hypot(dx, dy); if (d >= c0) continue;
				var b = boxAt(q, sx + dx, sy + dy); if (bad(q, b)) continue;
				var c = d + (onOrbit(g, b) ? 60 : 0); if (c < c0) { c0 = c; best = [sx + dx, sy + dy, b]; }
			}
			if (best) { q.tx = best[0]; q.ty = best[1]; q.box = best[2]; }
		});
		return { g: g, now: e, big: big, marks: L };
	}
	var api = { size: size, at: at, layout: layout, globeBox: globeBox, globesTouch: globesTouch, hitBox: hitBox, POLE: POLE };
	if (typeof module !== "undefined" && module.exports) module.exports = api;
	root.MESOrbit = api;
})(typeof window !== "undefined" ? window : globalThis);
