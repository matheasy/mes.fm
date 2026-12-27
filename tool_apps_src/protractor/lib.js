/* MESAngle: the measuring part of mes.fm/protractor (pure, node tests tool_apps_src/protractor-tests.js). Points {x, y} in picture pixels, y down; angles in degrees. */
(function (root) {
	"use strict";
	var D = Math.PI / 180;
	function mod(a, m) { return ((a % m) + m) % m; }
	/* direction of b seen from a: 0 = right, 90 = up */
	function dir(a, b) { return mod(Math.atan2(a.y - b.y, b.x - a.x) / D, 360); }
	/* angle at v between a and b, 0..180 */
	function angle3(a, v, b) { var x1 = a.x - v.x, y1 = a.y - v.y, x2 = b.x - v.x, y2 = b.y - v.y; return Math.abs(Math.atan2(x1 * y2 - y1 * x2, x1 * x2 + y1 * y2)) / D; }
	/* two lines p-q and r-s: the smaller angle between them (0..90) and where they meet (null when parallel) */
	function lines(p, q, r, s) {
		var ax = q.x - p.x, ay = q.y - p.y, bx = s.x - r.x, by = s.y - r.y, c = ax * by - ay * bx, L = Math.hypot(ax, ay) * Math.hypot(bx, by), a = Math.abs(Math.atan2(c, ax * bx + ay * by)) / D;
		var at = Math.abs(c) < 1e-9 * (L || 1) ? null : (function () { var t = ((r.x - p.x) * by - (r.y - p.y) * bx) / c; return { x: p.x + ax * t, y: p.y + ay * t }; })();
		return { a: a > 90 ? 180 - a : a, at: at };
	}
	/* slope of a line against level: -90..90, + = rises to the right. `level` = direction that counts as level (a tilted photo) */
	function slope(p, q, level) { var a = mod(dir(p, q) - (level || 0), 180); return a > 90 ? a - 180 : a; }

	/* ---------- a photo taken at an angle: four corners of something rectangular -> the flat view (homography, 8 equations) ---------- */
	function solve(A, b) { var n = b.length, i, j, k; for (i = 0; i < n; i++) { var p = i; for (j = i + 1; j < n; j++) if (Math.abs(A[j][i]) > Math.abs(A[p][i])) p = j; if (Math.abs(A[p][i]) < 1e-12) return null; var t = A[i]; A[i] = A[p]; A[p] = t; t = b[i]; b[i] = b[p]; b[p] = t; for (j = i + 1; j < n; j++) { var m = A[j][i] / A[i][i]; for (k = i; k < n; k++) A[j][k] -= m * A[i][k]; b[j] -= m * b[i]; } } var x = []; for (i = n - 1; i >= 0; i--) { var s = b[i]; for (j = i + 1; j < n; j++) s -= A[i][j] * x[j]; x[i] = s / A[i][i]; } return x; }
	function homography(src, dst) { var A = [], b = []; for (var i = 0; i < 4; i++) { var s = src[i], d = dst[i]; A.push([s.x, s.y, 1, 0, 0, 0, -s.x * d.x, -s.y * d.x]); b.push(d.x); A.push([0, 0, 0, s.x, s.y, 1, -s.x * d.y, -s.y * d.y]); b.push(d.y); } var h = solve(A, b); return h && h.concat(1); }
	function map(h, p) { var w = h[6] * p.x + h[7] * p.y + h[8]; return { x: (h[0] * p.x + h[1] * p.y + h[2]) / w, y: (h[3] * p.x + h[4] * p.y + h[5]) / w }; }
	/* corners in order round the shape; the first side is `w` long, the next `h`. null when they do not make a proper four-sided shape */
	function flat(c, w, h) { if (!convex(c)) return null; var o = (c[1].x - c[0].x) * (c[2].y - c[1].y) - (c[1].y - c[0].y) * (c[2].x - c[1].x) > 0; return homography(c, o ? [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }] : [{ x: 0, y: h }, { x: w, y: h }, { x: w, y: 0 }, { x: 0, y: 0 }]); }
	function convex(c) { var s = 0; for (var i = 0; i < 4; i++) { var a = c[i], b = c[(i + 1) % 4], d = c[(i + 2) % 4], k = (b.x - a.x) * (d.y - b.y) - (b.y - a.y) * (d.x - b.x); if (Math.abs(k) < 1) return false; if (s && (k > 0) !== (s > 0)) return false; s = k; } return true; }
	/* is every point on the same side of the horizon as the corners? (beyond it the flat view makes no sense) */
	function visible(h, c, pts) { function w(p) { return h[6] * p.x + h[7] * p.y + h[8]; } var s = w(c[0]) > 0; return pts.every(function (p) { return (w(p) > 0) === s && Math.abs(w(p)) > 1e-9; }); }

	/* ---------- units ---------- */
	function dms(a) { var t = Math.round(Math.abs(a) * 3600), d = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), s = t % 60, p = function (v) { return (v < 10 ? "0" : "") + v; }; return (a < 0 ? "−" : "") + d + "° " + p(m) + "′ " + p(s) + "″"; }
	function fmt(a, unit, dec) {
		if (a == null || isNaN(a)) return "–"; if (unit === "dms") return dms(a); var v = unit === "rad" ? a * D : unit === "grad" ? a / 0.9 : unit === "pct" ? 100 * Math.tan(a * D) : a;
		if (unit === "pct" && Math.abs(Math.abs(a) - 90) < 1e-6) return "∞ %"; var s = v.toFixed(unit === "rad" ? dec + 2 : dec); if (+s === 0) s = (0).toFixed(unit === "rad" ? dec + 2 : dec); return s.replace("-", "−") + ({ rad: " rad", grad: " gon", pct: " %" }[unit] || "°");
	}
	function kind(a) { return a < 0.05 ? "zero angle" : a < 89.95 ? "acute" : a <= 90.05 ? "right angle" : a < 179.95 ? "obtuse" : a <= 180.05 ? "straight" : a < 359.95 ? "reflex" : "full turn"; }
	/* slope as builders say it: 1 in n, and x in 12 (roof pitch) */
	function ratio(a) { var t = Math.abs(Math.tan(a * D)); return { oneIn: t < 1e-6 ? Infinity : 1 / t, in12: t * 12 }; }

	/* ---------- snap a drawn line to the nearest edge in the picture ----------
	   g = {w, h, d: gray values}. Both ends slide across the line by up to `r` pixels; the line that crosses the strongest edge wins (coarse, then fine). Ends keep their place along the line. */
	function sample(g, x, y) { var i = Math.floor(x), j = Math.floor(y); if (i < 0 || j < 0 || i >= g.w - 1 || j >= g.h - 1) return NaN; var u = x - i, v = y - j, k = j * g.w + i; return (g.d[k] * (1 - u) + g.d[k + 1] * u) * (1 - v) + (g.d[k + g.w] * (1 - u) + g.d[k + g.w + 1] * u) * v; }
	function edge(g, p, q, r) {
		var L = Math.hypot(q.x - p.x, q.y - p.y); if (L < 8) return null; var nx = -(q.y - p.y) / L, ny = (q.x - p.x) / L, n = Math.max(12, Math.min(90, Math.round(L / 2))), best = null;
		function score(a, b) { var s = 0, c = 0, w = 1.2; for (var i = 0; i <= n; i++) { var t = i / n, o = a + (b - a) * t, x = p.x + (q.x - p.x) * t + nx * o, y = p.y + (q.y - p.y) * t + ny * o, u = sample(g, x + nx * w, y + ny * w), v = sample(g, x - nx * w, y - ny * w); if (u === u && v === v) { s += u - v; c++; } } return c < n * 0.6 ? 0 : Math.abs(s) / c; }
		function scan(a0, b0, R, st) { for (var a = a0 - R; a <= a0 + R + 1e-9; a += st) for (var b = b0 - R; b <= b0 + R + 1e-9; b += st) { var s = score(a, b) * (1 - 0.15 * (Math.abs(a) + Math.abs(b)) / 2 / r); if (!best || s > best.s) best = { s: s, a: a, b: b }; } }
		scan(0, 0, r, Math.max(1, r / 12)); scan(best.a, best.b, Math.max(1, r / 12), 0.5); scan(best.a, best.b, 0.5, 0.1);
		if (best.s < 6) return null; return { p: { x: p.x + nx * best.a, y: p.y + ny * best.a }, q: { x: q.x + nx * best.b, y: q.y + ny * best.b }, s: best.s };
	}
	/* a corner: both arms are snapped, the corner goes where they cross */
	function snap3(g, a, v, b, r) { var m = function (p, t) { return { x: v.x + (p.x - v.x) * t, y: v.y + (p.y - v.y) * t }; }, e = edge(g, m(a, 0.12), a, r), f = edge(g, m(b, 0.12), b, r); if (!e && !f) return null; var l1 = e || { p: v, q: a }, l2 = f || { p: v, q: b }, x = lines(l1.p, l1.q, l2.p, l2.q); if (!x.at || x.a < 3 || Math.hypot(x.at.x - v.x, x.at.y - v.y) > r * 4) return null; return { a: l1.q, v: x.at, b: l2.q }; }

	/* ---------- the phone's tilt ----------
	   beta, gamma from deviceorientation -> the direction "up" in the phone's own axes (x right, y to the top edge, z out of the screen) */
	function upVec(beta, gamma) { var b = beta * D, g = gamma * D; return { x: -Math.cos(b) * Math.sin(g), y: Math.sin(b), z: Math.cos(b) * Math.cos(g) }; }
	/* for the screen as it is held (so = screen.orientation.angle: 90 = turned left, the phone's right edge is up) */
	function toScreen(u, so) { var a = so * D, c = Math.cos(a), s = Math.sin(a); return { x: u.x * c - u.y * s, y: u.x * s + u.y * c, z: u.z }; }
	/* flat = how far from lying flat (0..180); roll = how far the screen's top edge is turned from upright, + = clockwise; aim = how far the back camera looks above (+) or below (-) level */
	function tilt(u) { return { flat: Math.acos(Math.max(-1, Math.min(1, u.z))) / D, roll: Math.atan2(-u.x, u.y) / D, aim: -Math.asin(Math.max(-1, Math.min(1, u.z))) / D, x: Math.asin(Math.max(-1, Math.min(1, u.x))) / D, y: Math.asin(Math.max(-1, Math.min(1, u.y))) / D }; }
	/* standing on one edge: the angle of that edge against level, -45..45 */
	function edgeTilt(roll) { var a = mod(roll + 45, 90) - 45; return a; }
	/* angle between two directions of "up" (turn the phone from one surface to the other) */
	function between(u, v) { return Math.acos(Math.max(-1, Math.min(1, u.x * v.x + u.y * v.y + u.z * v.z))) / D; }
	/* height of something from its distance and the two angles to top and foot (from eye level) */
	function height(dist, top, foot) { return dist * (Math.tan(top * D) - Math.tan(foot * D)); }
	/* no tape measure: you stand on the same ground, your eye is `eye` high and look down to the foot */
	function distFromEye(eye, foot) { return foot < -0.5 ? eye / Math.tan(-foot * D) : NaN; }

	var A = { mod: mod, dir: dir, angle3: angle3, lines: lines, slope: slope, homography: homography, map: map, flat: flat, convex: convex, visible: visible, dms: dms, fmt: fmt, kind: kind, ratio: ratio, edge: edge, snap3: snap3, upVec: upVec, toScreen: toScreen, tilt: tilt, edgeTilt: edgeTilt, between: between, height: height, distFromEye: distFromEye };
	if (typeof module !== "undefined" && module.exports) module.exports = A; root.MESAngle = A;
})(typeof window !== "undefined" ? window : globalThis);
