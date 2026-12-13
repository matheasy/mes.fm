/* MES Document Scanner maths (MESScan): pure functions on plain pixel arrays, so they run in node too.
   Corners are [x, y] in source pixels, ordered top-left, top-right, bottom-right, bottom-left (screen coordinates, y down).
   Tests: node tool_apps_src/scan-tests.js */
(function (root) {
	"use strict";

	/* ---------- geometry ---------- */
	function solve(A, b) { // Gaussian elimination with partial pivoting; A is n x n (array of rows), b length n
		var n = b.length, M = A.map(function (r, i) { return r.slice().concat([b[i]]); }), i, j, k;
		for (i = 0; i < n; i++) {
			var p = i; for (j = i + 1; j < n; j++) if (Math.abs(M[j][i]) > Math.abs(M[p][i])) p = j;
			if (Math.abs(M[p][i]) < 1e-12) return null;
			var t = M[i]; M[i] = M[p]; M[p] = t;
			for (j = i + 1; j < n; j++) { var f = M[j][i] / M[i][i]; for (k = i; k <= n; k++) M[j][k] -= f * M[i][k]; }
		}
		var x = new Array(n);
		for (i = n - 1; i >= 0; i--) { var s = M[i][n]; for (j = i + 1; j < n; j++) s -= M[i][j] * x[j]; x[i] = s / M[i][i]; }
		return x;
	}
	/* 3x3 homography (flat array of 9, h[8] = 1) taking the 4 points `from` to the 4 points `to` */
	function homography(from, to) {
		var A = [], b = [], i;
		for (i = 0; i < 4; i++) {
			var x = from[i][0], y = from[i][1], u = to[i][0], v = to[i][1];
			A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
			A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
		}
		var h = solve(A, b); if (!h) return null;
		h.push(1); return h;
	}
	function apply(h, x, y) { var z = h[6] * x + h[7] * y + h[8]; return [(h[0] * x + h[1] * y + h[2]) / z, (h[3] * x + h[4] * y + h[5]) / z]; }
	function invert(h) {
		var a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], k = h[7], i = h[8];
		var A = e * i - f * k, B = -(d * i - f * g), C = d * k - e * g, det = a * A + b * B + c * C;
		if (Math.abs(det) < 1e-15) return null;
		var r = [A, -(b * i - c * k), b * f - c * e, B, a * i - c * g, -(a * f - c * d), C, -(a * k - b * g), a * e - b * d];
		return r.map(function (v) { return v / r[8]; });
	}
	function dist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }
	function area(q) { var s = 0; for (var i = 0; i < q.length; i++) { var a = q[i], b = q[(i + 1) % q.length]; s += a[0] * b[1] - b[0] * a[1]; } return Math.abs(s) / 2; }
	/* any 4 points -> top-left, top-right, bottom-right, bottom-left (clockwise on screen) */
	function orderCorners(pts) {
		var cx = 0, cy = 0; pts.forEach(function (p) { cx += p[0] / pts.length; cy += p[1] / pts.length; });
		var s = pts.map(function (p) { return [p[0], p[1]]; }).sort(function (a, b) { return Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx); });
		// atan2 order with y down = clockwise on screen; start at the point with the smallest x + y
		var start = 0; s.forEach(function (p, i) { if (p[0] + p[1] < s[start][0] + s[start][1]) start = i; });
		var o = s.slice(start).concat(s.slice(0, start));
		// two points tied on x + y (a diamond): prefer the one higher up as top-left
		return o;
	}
	function isConvex(q) {
		var sign = 0;
		for (var i = 0; i < 4; i++) {
			var a = q[i], b = q[(i + 1) % 4], c = q[(i + 2) % 4], cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
			if (Math.abs(cr) < 1e-9) return false;
			var sg = cr > 0 ? 1 : -1; if (!sign) sign = sg; else if (sg !== sign) return false;
		}
		return true;
	}
	/* size of the flattened page: average of opposite sides (keeps the paper's shape) */
	function quadSize(q) {
		var w = (dist(q[0], q[1]) + dist(q[3], q[2])) / 2, h = (dist(q[0], q[3]) + dist(q[1], q[2])) / 2;
		return { w: w, h: h };
	}
	function fullQuad(w, h, inset) { var m = inset || 0; return [[w * m, h * m], [w * (1 - m), h * m], [w * (1 - m), h * (1 - m)], [w * m, h * (1 - m)]]; }
	/* corners turned with the picture: rot = quarter turns clockwise, w / h = size BEFORE turning */
	function rotPoint(p, w, h, rot) { rot = ((rot % 4) + 4) % 4; return rot === 1 ? [h - p[1], p[0]] : rot === 2 ? [w - p[0], h - p[1]] : rot === 3 ? [p[1], w - p[0]] : [p[0], p[1]]; }
	function unrotPoint(d, w, h, rot) { rot = ((rot % 4) + 4) % 4; return rot === 1 ? [d[1], h - d[0]] : rot === 2 ? [w - d[0], h - d[1]] : rot === 3 ? [w - d[1], d[0]] : [d[0], d[1]]; }
	function convexHull(pts) {
		var p = pts.slice().sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
		if (p.length < 3) return p;
		function cross(o, a, b) { return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); }
		var lo = [], up = [], i;
		for (i = 0; i < p.length; i++) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p[i]) <= 0) lo.pop(); lo.push(p[i]); }
		for (i = p.length - 1; i >= 0; i--) { while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], p[i]) <= 0) up.pop(); up.push(p[i]); }
		lo.pop(); up.pop(); return lo.concat(up);
	}
	/* the biggest 4-corner shape whose corners are hull points (exact search, hull is small) */
	function maxQuad(hull) {
		var n = hull.length; if (n < 4) return null;
		if (n > 60) { var st = n / 60, h2 = []; for (var t = 0; t < n; t += st) h2.push(hull[Math.floor(t)]); hull = h2; n = hull.length; }
		function tri(a, b, c) { return Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2; }
		var best = -1, bq = null, i, j, k, l;
		for (i = 0; i < n; i++) for (k = i + 2; k < n; k++) {
			var bj = -1, bjv = -1, bl = -1, blv = -1;
			for (j = i + 1; j < k; j++) { var v = tri(hull[i], hull[j], hull[k]); if (v > bjv) { bjv = v; bj = j; } }
			for (l = k + 1; l < n + i; l++) { var v2 = tri(hull[i], hull[k], hull[l % n]); if (v2 > blv) { blv = v2; bl = l % n; } }
			if (bj >= 0 && bl >= 0 && bjv + blv > best) { best = bjv + blv; bq = [hull[i], hull[bj], hull[k], hull[bl]]; }
		}
		return bq;
	}

	/* ---------- pixels ---------- */
	function gray(rgba, n) { var g = new Float32Array(n); for (var i = 0, j = 0; i < n; i++, j += 4) g[i] = 0.299 * rgba[j] + 0.587 * rgba[j + 1] + 0.114 * rgba[j + 2]; return g; }
	function boxBlur(g, w, h, r) {
		var t = new Float32Array(g.length), o = new Float32Array(g.length), x, y, s, n = 2 * r + 1;
		for (y = 0; y < h; y++) { s = 0; for (x = -r; x <= r; x++) s += g[y * w + Math.min(w - 1, Math.max(0, x))]; for (x = 0; x < w; x++) { t[y * w + x] = s / n; s += g[y * w + Math.min(w - 1, x + r + 1)] - g[y * w + Math.max(0, x - r)]; } }
		for (x = 0; x < w; x++) { s = 0; for (y = -r; y <= r; y++) s += t[Math.min(h - 1, Math.max(0, y)) * w + x]; for (y = 0; y < h; y++) { o[y * w + x] = s / n; s += t[Math.min(h - 1, y + r + 1) * w + x] - t[Math.max(0, y - r) * w + x]; } }
		return o;
	}
	function otsu(g) {
		var hist = new Array(256).fill(0), i; for (i = 0; i < g.length; i++) hist[Math.max(0, Math.min(255, g[i] | 0))]++;
		var tot = g.length, sum = 0; for (i = 0; i < 256; i++) sum += i * hist[i];
		var sB = 0, wB = 0, best = 0, th = 128; for (i = 0; i < 256; i++) { wB += hist[i]; if (!wB) continue; var wF = tot - wB; if (!wF) break; sB += i * hist[i]; var mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) * (mB - mF); if (v > best) { best = v; th = i; } }
		return th;
	}
	/* Find the paper in a small grey picture (w x h, ~360 px): the biggest area brighter than the table, then the
	   biggest 4-corner shape round it. Returns corners in these pixels, or null (no page, or it fills the picture). */
	function findPage(g, w, h, opt) {
		opt = opt || {};
		var b = boxBlur(boxBlur(g, w, h, 2), w, h, 2), th = otsu(b);
		var lab = new Int32Array(w * h), best = 0, bestId = 0, id = 0, stack = [], p;
		for (p = 0; p < w * h; p++) {
			if (lab[p] || b[p] <= th) continue; id++; var n = 0; stack.push(p); lab[p] = id;
			while (stack.length) {
				var q = stack.pop(); n++; var qx = q % w, qy = (q / w) | 0;
				if (qx > 0 && !lab[q - 1] && b[q - 1] > th) { lab[q - 1] = id; stack.push(q - 1); }
				if (qx < w - 1 && !lab[q + 1] && b[q + 1] > th) { lab[q + 1] = id; stack.push(q + 1); }
				if (qy > 0 && !lab[q - w] && b[q - w] > th) { lab[q - w] = id; stack.push(q - w); }
				if (qy < h - 1 && !lab[q + w] && b[q + w] > th) { lab[q + w] = id; stack.push(q + w); }
			}
			if (n > best) { best = n; bestId = id; }
		}
		if (best < (opt.minFrac || 0.1) * w * h) return null;
		var pts = [], edge = 0, x, y;
		for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
			if (lab[y * w + x] !== bestId) continue;
			if (x === 0 || y === 0 || x === w - 1 || y === h - 1) edge++;
			// only boundary pixels go into the hull
			if (x === 0 || y === 0 || x === w - 1 || y === h - 1 || lab[y * w + x - 1] !== bestId || lab[y * w + x + 1] !== bestId || lab[(y - 1) * w + x] !== bestId || lab[(y + 1) * w + x] !== bestId) pts.push([x + 0.5, y + 0.5]);
		}
		if (edge > 2 * (w + h) * 0.6) return null; // the paper fills the whole photo: nothing to cut
		var quad = maxQuad(convexHull(pts)); if (!quad) return null;
		quad = orderCorners(quad);
		if (!isConvex(quad) || area(quad) < (opt.minFrac || 0.1) * w * h) return null;
		return quad;
	}
	/* flatten: cut quad q out of src (RGBA, sw x sh) into a W x H rectangle, bilinear */
	function warp(src, sw, sh, q, W, H) {
		var out = new Uint8ClampedArray(W * H * 4), m = homography([[0, 0], [W, 0], [W, H], [0, H]], q), x, y;
		if (!m) return out;
		for (y = 0; y < H; y++) {
			var vy = y + 0.5;
			for (x = 0; x < W; x++) {
				var vx = x + 0.5, z = m[6] * vx + m[7] * vy + 1, px = (m[0] * vx + m[1] * vy + m[2]) / z - 0.5, py = (m[3] * vx + m[4] * vy + m[5]) / z - 0.5;
				var ix = Math.floor(px), iy = Math.floor(py), fx = px - ix, fy = py - iy;
				if (ix < 0) { ix = 0; fx = 0; } if (iy < 0) { iy = 0; fy = 0; } if (ix >= sw - 1) { ix = Math.max(0, sw - 2); fx = sw > 1 ? 1 : 0; } if (iy >= sh - 1) { iy = Math.max(0, sh - 2); fy = sh > 1 ? 1 : 0; }
				var i00 = (iy * sw + ix) * 4, i10 = sw > 1 ? i00 + 4 : i00, i01 = sh > 1 ? i00 + sw * 4 : i00, i11 = sw > 1 ? i01 + 4 : i01, o = (y * W + x) * 4;
				for (var c = 0; c < 3; c++) out[o + c] = (src[i00 + c] * (1 - fx) + src[i10 + c] * fx) * (1 - fy) + (src[i01 + c] * (1 - fx) + src[i11 + c] * fx) * fy;
				out[o + 3] = 255;
			}
		}
		return out;
	}
	/* the paper's own brightness everywhere (bright value of each cell, spread over inky cells, smoothed) */
	function bgField(L, w, h) {
		var cs = Math.max(8, Math.round(Math.min(w, h) / 36)), gw = Math.ceil(w / cs), gh = Math.ceil(h / cs), grid = new Float32Array(gw * gh), gx, gy;
		for (gy = 0; gy < gh; gy++) for (gx = 0; gx < gw; gx++) {
			var vals = []; for (var yy = gy * cs; yy < Math.min(h, (gy + 1) * cs); yy += 2) for (var xx = gx * cs; xx < Math.min(w, (gx + 1) * cs); xx += 2) vals.push(L[yy * w + xx]);
			vals.sort(function (a, b) { return a - b; }); grid[gy * gw + gx] = vals[Math.floor(vals.length * 0.9)] || 255;
		}
		var g2 = new Float32Array(grid.length);
		for (gy = 0; gy < gh; gy++) for (gx = 0; gx < gw; gx++) { var mx = 0; for (var a = -1; a <= 1; a++) for (var b = -1; b <= 1; b++) { var y2 = gy + a, x2 = gx + b; if (y2 >= 0 && y2 < gh && x2 >= 0 && x2 < gw) mx = Math.max(mx, grid[y2 * gw + x2]); } g2[gy * gw + gx] = mx; }
		g2 = boxBlur(boxBlur(g2, gw, gh, 1), gw, gh, 1);
		var out = new Float32Array(w * h);
		for (var py = 0; py < h; py++) {
			var fy = Math.min(gh - 1.001, Math.max(0, py / cs - 0.5)), iy = fy | 0, ay = fy - iy;
			for (var px = 0; px < w; px++) {
				var fx = Math.min(gw - 1.001, Math.max(0, px / cs - 0.5)), ix = fx | 0, ax = fx - ix, i = iy * gw + ix, i2 = Math.min(i + 1, g2.length - 1), i3 = Math.min(i + gw, g2.length - 1), i4 = Math.min(i3 + 1, g2.length - 1);
				out[py * w + px] = Math.max(30, (g2[i] * (1 - ax) + g2[i2] * ax) * (1 - ay) + (g2[i3] * (1 - ax) + g2[i4] * ax) * ay);
			}
		}
		return out;
	}
	var FILTERS = [
		["auto", "✨ Auto"], ["colour", "🎨 Colour scan"], ["gray", "◐ Greyscale"], ["bw", "◼ Black & white"],
		["noshadow", "☀ No shadows"], ["photo", "🖼 Photo"], ["original", "Original"]
	];
	/* apply a look in place. opt.bright / opt.contrast: -100..100, opt.bwLevel: 0..100 (how much ink counts as black) */
	function filter(d, w, h, mode, opt) {
		opt = opt || {};
		var n = w * h, p, ch, v;
		if (mode === "auto") mode = "colour";
		if (mode === "colour" || mode === "noshadow") {
			var lo = mode === "colour" ? 0.3 : 0.12, hi = mode === "colour" ? 0.9 : 0.97, pw = mode === "colour" ? 1.35 : 1.1;
			for (ch = 0; ch < 3; ch++) {
				var C = new Float32Array(n); for (p = 0; p < n; p++) C[p] = d[p * 4 + ch];
				var B = bgField(C, w, h);
				for (p = 0; p < n; p++) { var t = Math.min(1, Math.max(0, (C[p] / B[p] - lo) / (hi - lo))); d[p * 4 + ch] = Math.pow(t, pw) * 255; }
			}
			if (mode === "colour") sharpen(d, w, h, 0.6);
		} else if (mode === "gray" || mode === "bw") {
			var L = gray(d, n), BL = bgField(L, w, h);
			for (p = 0; p < n; p++) L[p] = Math.min(1, Math.max(0, (L[p] / BL[p] - 0.3) / 0.6));
			if (mode === "gray") { for (p = 0; p < n; p++) { v = Math.pow(L[p], 1.35) * 255; d[p * 4] = d[p * 4 + 1] = d[p * 4 + 2] = v; } sharpen(d, w, h, 0.6); }
			else {
				// adaptive threshold: a pixel is ink when clearly darker than its neighbourhood (Bradley), plus a global floor
				var r = Math.max(4, Math.round(Math.min(w, h) / 60)), M = boxBlur(L, w, h, r), k = 0.06 + ((opt.bwLevel == null ? 50 : opt.bwLevel) - 50) / 600;
				for (p = 0; p < n; p++) { v = (L[p] < M[p] - k || L[p] < 0.33) ? 0 : 255; d[p * 4] = d[p * 4 + 1] = d[p * 4 + 2] = v; }
			}
		} else if (mode === "photo") {
			// stretch each channel between its 1% and 99% points (lifts dull light), a little more colour
			for (ch = 0; ch < 3; ch++) {
				var hist = new Uint32Array(256); for (p = 0; p < n; p++) hist[d[p * 4 + ch]]++;
				var a = 0, b = 255, s = 0; for (; a < 255; a++) { s += hist[a]; if (s > n * 0.01) break; } s = 0; for (; b > 0; b--) { s += hist[b]; if (s > n * 0.01) break; }
				if (b - a < 20) continue; for (p = 0; p < n; p++) d[p * 4 + ch] = (d[p * 4 + ch] - a) * 255 / (b - a);
			}
			for (p = 0; p < n; p++) { var o = p * 4, m = (d[o] + d[o + 1] + d[o + 2]) / 3; for (ch = 0; ch < 3; ch++) d[o + ch] = m + (d[o + ch] - m) * 1.15; }
		}
		var br = (opt.bright || 0) * 1.28, ct = 1 + (opt.contrast || 0) / 100;
		if (br || ct !== 1) for (p = 0; p < n; p++) for (ch = 0; ch < 3; ch++) d[p * 4 + ch] = (d[p * 4 + ch] - 128) * ct + 128 + br;
		return d;
	}
	function sharpen(d, w, h, amt) {
		var copy = new Uint8ClampedArray(d), p, ch;
		for (var y = 1; y < h - 1; y++) for (var x = 1; x < w - 1; x++) {
			p = (y * w + x) * 4;
			for (ch = 0; ch < 3; ch++) { var avg = (copy[p + ch - 4] + copy[p + ch + 4] + copy[p + ch - w * 4] + copy[p + ch + w * 4]) / 4; d[p + ch] = copy[p + ch] + amt * (copy[p + ch] - avg); }
		}
	}
	/* how far text lines lean (degrees, + = clockwise lean that needs turning back): the angle whose row profile of
	   dark pixels is the most "spiky" (lines and gaps). Also says whether the text runs up and down (sideways page). */
	function textAngle(g, w, h, opt) {
		opt = opt || {};
		var th = otsu(g), xs = [], ys = [], p, step = 1;
		var dark = 0; for (p = 0; p < g.length; p++) if (g[p] <= th) dark++;
		if (dark < 50 || dark > g.length * 0.5) return { angle: 0, sideways: false, sure: 0 };
		step = Math.max(1, Math.round(dark / 30000));
		var c = 0; for (p = 0; p < g.length; p++) if (g[p] <= th && (c++ % step) === 0) { xs.push(p % w - w / 2); ys.push(((p / w) | 0) - h / 2); }
		function score(deg, cols) {
			var a = deg * Math.PI / 180, sn = Math.sin(a), cs = Math.cos(a), R = Math.ceil(Math.hypot(w, h)) + 2, bins = new Float32Array(R * 2), i;
			for (i = 0; i < xs.length; i++) { var v = cols ? xs[i] * cs + ys[i] * sn : -xs[i] * sn + ys[i] * cs; bins[Math.round(v) + R]++; }
			var s = 0; for (i = 1; i < bins.length; i++) { var dlt = bins[i] - bins[i - 1]; s += dlt * dlt; }
			return s;
		}
		var max = opt.max || 10, best = 0, bs = -1, d;
		for (d = -max; d <= max + 1e-9; d += 0.5) { var s = score(d); if (s > bs) { bs = s; best = d; } }
		for (d = best - 0.5; d <= best + 0.5 + 1e-9; d += 0.1) { var s2 = score(d); if (s2 > bs) { bs = s2; best = d; } }
		var colBest = 0; for (d = -max; d <= max + 1e-9; d += 1) colBest = Math.max(colBest, score(d, true));
		return { angle: Math.round(best * 10) / 10, sideways: colBest > bs * 1.35, sure: bs };
	}

	/* ---------- export ---------- */
	var SIZES = { a4: [595.28, 841.89], letter: [612, 792], legal: [612, 1008] };
	/* where a picture of iw x ih pixels goes on a page. size = a4 / letter / legal / fit; margin in points.
	   fit pages are the picture's own shape at `dpi` (default 150). Pages turn sideways for wide pictures. */
	function placeOnPage(iw, ih, size, margin, dpi) {
		margin = margin || 0;
		if (size === "fit" || !SIZES[size]) { var k = 72 / (dpi || 150), pw = iw * k + 2 * margin, ph = ih * k + 2 * margin; return { pw: pw, ph: ph, x: margin, y: margin, w: iw * k, h: ih * k }; }
		var s = SIZES[size], P = iw > ih ? [s[1], s[0]] : [s[0], s[1]], aw = P[0] - 2 * margin, ah = P[1] - 2 * margin, f = Math.min(aw / iw, ah / ih);
		var w = iw * f, h = ih * f; return { pw: P[0], ph: P[1], x: (P[0] - w) / 2, y: (P[1] - h) / 2, w: w, h: h };
	}
	/* OCR words (bbox in picture pixels) -> invisible-text spots on the PDF page (points, y from the bottom) */
	function textSpots(words, iw, ih, place) {
		var kx = place.w / iw, ky = place.h / ih, out = [];
		(words || []).forEach(function (wd) {
			var t = winAnsi(wd.text || "").trim(); if (!t || !wd.bbox) return;
			var b = wd.bbox, hh = (b.y1 - b.y0) * ky; if (hh <= 0) return;
			out.push({ text: t, x: place.x + b.x0 * kx, y: place.y + place.h - b.y1 * ky + hh * 0.2, size: hh * 1.05, width: (b.x1 - b.x0) * kx });
		});
		return out;
	}
	/* characters a standard PDF font can draw; others become "?" (only the hidden search text uses this) */
	function winAnsi(s) { return String(s).replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").replace(/[^\x20-\x7e\xa0-\xff]/g, "?"); }
	function pad(n) { return (n < 10 ? "0" : "") + n; }
	function scanName(d) { d = d || new Date(); return "Scan " + d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + " " + pad(d.getHours()) + "." + pad(d.getMinutes()); }
	function safeName(s) { return String(s || "").replace(/[\\/:*?"<>|\x00-\x1f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "Scan"; }
	/* largest size for the flattened page: keeps the paper's shape, at most maxSide on the long side */
	function outSize(q, maxSide) {
		var s = quadSize(q), k = Math.min(1, (maxSide || 2400) / Math.max(s.w, s.h, 1));
		return { w: Math.max(8, Math.round(s.w * k)), h: Math.max(8, Math.round(s.h * k)) };
	}
	function move(arr, from, to) { var a = arr.slice(), x = a.splice(from, 1)[0]; a.splice(to, 0, x); return a; }

	var api = {
		solve: solve, homography: homography, apply: apply, invert: invert, dist: dist, area: area, orderCorners: orderCorners, isConvex: isConvex,
		quadSize: quadSize, fullQuad: fullQuad, rotPoint: rotPoint, unrotPoint: unrotPoint, convexHull: convexHull, maxQuad: maxQuad,
		gray: gray, boxBlur: boxBlur, otsu: otsu, findPage: findPage, warp: warp, bgField: bgField, FILTERS: FILTERS, filter: filter, textAngle: textAngle,
		SIZES: SIZES, placeOnPage: placeOnPage, textSpots: textSpots, winAnsi: winAnsi, scanName: scanName, safeName: safeName, outSize: outSize, move: move
	};
	if (typeof module === "object" && module.exports) module.exports = api; else root.MESScan = api;
})(this);
