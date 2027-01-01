/* MES Screenshot: pure helpers (no DOM). Rectangles in picture pixels {x, y, w, h}. Node: tool_apps_src/screenshot-tests.js */
var MESShot = (function () {
	"use strict";
	var RATIOS = [["free", "Free", 0], ["1:1", "1:1", 1], ["4:3", "4:3", 4 / 3], ["16:9", "16:9", 16 / 9], ["9:16", "9:16", 9 / 16], ["3:2", "3:2", 1.5], ["yt", "YouTube thumbnail", 16 / 9]];
	var COLORS = ["#e11d48", "#f97316", "#facc15", "#16a34a", "#2563eb", "#7c3aed", "#111111", "#ffffff"];
	var DELAYS = [["0", "Now"], ["3", "3 s"], ["5", "5 s"], ["10", "10 s"], ["leave", "When I leave this page"]];
	function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
	function normRect(x0, y0, x1, y1) { return { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) }; }
	/* keep a rectangle inside a W x H picture (moves it in, shrinks it only if bigger) */
	function clampRect(r, W, H) {
		var w = clamp(Math.round(r.w), 1, W), h = clamp(Math.round(r.h), 1, H);
		return { x: clamp(Math.round(r.x), 0, W - w), y: clamp(Math.round(r.y), 0, H - h), w: w, h: h };
	}
	function ratioOf(id) { for (var i = 0; i < RATIOS.length; i++) if (RATIOS[i][0] === id) return RATIOS[i][2]; return 0; }
	/* a drag from (x0, y0) to (x1, y1), held to the ratio (w / h; 0 = free) and inside the picture */
	function dragRect(x0, y0, x1, y1, ratio, W, H) {
		x1 = clamp(x1, 0, W); y1 = clamp(y1, 0, H);
		var dx = x1 - x0, dy = y1 - y0;
		if (ratio > 0) {
			var sx = dx < 0 ? -1 : 1, sy = dy < 0 ? -1 : 1, w = Math.abs(dx), h = Math.abs(dy);
			if (w / (h || 1e-9) > ratio) w = h * ratio; else h = w / ratio;
			var maxW = sx > 0 ? W - x0 : x0, maxH = sy > 0 ? H - y0 : y0;
			if (w > maxW) { w = maxW; h = w / ratio; }
			if (h > maxH) { h = maxH; w = h * ratio; }
			dx = sx * w; dy = sy * h;
		}
		return normRect(x0, y0, x0 + dx, y0 + dy);
	}
	/* biggest box of a ratio centred in W x H (used when a ratio chip is picked) */
	function centerRatio(ratio, W, H) {
		if (!(ratio > 0)) return { x: 0, y: 0, w: W, h: H };
		var w = W, h = w / ratio; if (h > H) { h = H; w = h * ratio; }
		return { x: Math.round((W - w) / 2), y: Math.round((H - h) / 2), w: Math.round(w), h: Math.round(h) };
	}
	/* move a handle (n, s, e, w, ne, nw, se, sw, or "move") of rectangle r by (dx, dy) */
	function resizeRect(r, hnd, dx, dy, W, H, ratio, min) {
		min = min || 8;
		if (hnd === "move") return { x: clamp(r.x + dx, 0, W - r.w), y: clamp(r.y + dy, 0, H - r.h), w: r.w, h: r.h };
		var x0 = r.x, y0 = r.y, x1 = r.x + r.w, y1 = r.y + r.h;
		if (hnd.indexOf("w") >= 0) x0 = clamp(x0 + dx, 0, x1 - min);
		if (hnd.indexOf("e") >= 0) x1 = clamp(x1 + dx, x0 + min, W);
		if (hnd.indexOf("n") >= 0) y0 = clamp(y0 + dy, 0, y1 - min);
		if (hnd.indexOf("s") >= 0) y1 = clamp(y1 + dy, y0 + min, H);
		var out = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
		if (ratio > 0) {
			var sideOnly = hnd.length === 1, horiz = hnd === "e" || hnd === "w";
			if (sideOnly ? horiz : out.w / out.h > ratio) out.h = out.w / ratio; else out.w = out.h * ratio;
			if (hnd.indexOf("n") >= 0) out.y = y1 - out.h;
			if (hnd.indexOf("w") >= 0) out.x = x1 - out.w;
			if (out.x < 0 || out.y < 0 || out.x + out.w > W + 0.5 || out.y + out.h > H + 0.5) return r;
		}
		return out;
	}
	/* scale that fits a w x h picture into a box (never above maxScale) */
	function fitScale(w, h, bw, bh, maxScale) { if (!(w > 0 && h > 0)) return 1; var s = Math.min(bw / w, bh / h); return maxScale ? Math.min(s, maxScale) : s; }
	/* arrow: shaft ends where the head starts; head = triangle points */
	function arrowGeom(x0, y0, x1, y1, w) {
		var dx = x1 - x0, dy = y1 - y0, L = Math.sqrt(dx * dx + dy * dy) || 1, ux = dx / L, uy = dy / L;
		var hl = Math.min(L * 0.6, Math.max(w < 2 ? 4 + w * 3 : 10, w * 4.2)), hw = hl * 0.62;
		var bx = x1 - ux * hl, by = y1 - uy * hl;
		/* w = the width to draw the shaft with: a very thick arrow on a short drag stays an arrow (the head is always wider) */
		return { w: Math.min(w, hw * 0.9), shaft: [x0, y0, x1 - ux * hl * 0.8, y1 - uy * hl * 0.8], head: [x1, y1, bx - uy * hw, by + ux * hw, bx + uy * hw, by - ux * hw] };
	}
	function nextStep(anns) { var n = 0; (anns || []).forEach(function (a) { if (a.t === "step" && a.n > n) n = a.n; }); return n + 1; }
	function pad2(n) { return (n < 10 ? "0" : "") + n; }
	function fileName(d, ext, n) {
		d = d || new Date();
		var s = "screenshot-" + d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()) + "-" + pad2(d.getHours()) + pad2(d.getMinutes()) + pad2(d.getSeconds());
		return s + (n > 1 ? "-" + n : "") + "." + (ext || "png");
	}
	function extFor(mime) { return mime === "image/jpeg" ? "jpg" : mime === "image/webp" ? "webp" : "png"; }
	/* text box size in picture px (1.25 em a line). The page sets api.textEm = the real width of a line in em; without it 0.6 em a character */
	function textBox(a) { var lines = String(a.text || "").split("\n"), m = 0; lines.forEach(function (l) { m = Math.max(m, api.textEm ? api.textEm(l) : l.length * 0.6); }); var s = a.s || 28, p = a.bg ? s * 0.35 : 0; return { x: a.x - p, y: a.y - p, w: Math.max(s, m * s) + 2 * p, h: lines.length * s * 1.25 + 2 * p }; }
	function annBox(a) {
		if (a.t === "pen" || a.t === "hl") { var p = a.pts, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (var i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); } var h = (a.w || 4) / 2; return { x: x0 - h, y: y0 - h, w: x1 - x0 + 2 * h, h: y1 - y0 + 2 * h }; }
		if (a.t === "arrow" || a.t === "line") { var h = (a.w || 4) / 2, q = [a.x0, a.y0, a.x1, a.y1], X0, Y0, X1, Y1; if (a.t === "arrow") { var ag = arrowGeom(a.x0, a.y0, a.x1, a.y1, a.w || 4); q = q.concat(ag.head); h = ag.w / 2; } X0 = X1 = q[0]; Y0 = Y1 = q[1]; for (var j = 2; j < q.length; j += 2) { X0 = Math.min(X0, q[j]); X1 = Math.max(X1, q[j]); Y0 = Math.min(Y0, q[j + 1]); Y1 = Math.max(Y1, q[j + 1]); } return { x: X0 - h, y: Y0 - h, w: X1 - X0 + 2 * h, h: Y1 - Y0 + 2 * h }; }
		if (a.t === "step") { var R = a.r || 18; return { x: a.x - R, y: a.y - R, w: 2 * R, h: 2 * R }; }
		if (a.t === "text") return textBox(a);
		return { x: a.x, y: a.y, w: a.ww, h: a.hh };
	}
	function segDist(px, py, x0, y0, x1, y1) { var dx = x1 - x0, dy = y1 - y0, L = dx * dx + dy * dy, t = L ? clamp(((px - x0) * dx + (py - y0) * dy) / L, 0, 1) : 0, ex = x0 + t * dx - px, ey = y0 + t * dy - py; return Math.sqrt(ex * ex + ey * ey); }
	/* is (x, y) on this annotation? tol in picture px */
	function hit(a, x, y, tol) {
		tol = tol || 6;
		if (a.t === "pen" || a.t === "hl") { var p = a.pts, w = (a.w || 4) / 2 + tol; if (p.length === 2) return segDist(x, y, p[0], p[1], p[0], p[1]) <= w; for (var i = 0; i + 3 < p.length; i += 2) if (segDist(x, y, p[i], p[i + 1], p[i + 2], p[i + 3]) <= w) return true; return false; }
		if (a.t === "arrow" || a.t === "line") return segDist(x, y, a.x0, a.y0, a.x1, a.y1) <= (a.w || 4) / 2 + tol;
		if (a.t === "step") { var dx = x - a.x, dy = y - a.y; return Math.sqrt(dx * dx + dy * dy) <= (a.r || 18) + tol; }
		if (a.t === "rect" && !a.fill) { var b = annBox(a), o = (a.w || 4) / 2 + tol; var inO = x >= b.x - o && x <= b.x + b.w + o && y >= b.y - o && y <= b.y + b.h + o; var inI = x > b.x + o && x < b.x + b.w - o && y > b.y + o && y < b.y + b.h - o; return inO && !inI; }
		if (a.t === "ellipse" && !a.fill) { var cx = a.x + a.ww / 2, cy = a.y + a.hh / 2, rx = a.ww / 2 || 1, ry = a.hh / 2 || 1, d = Math.sqrt(Math.pow((x - cx) / rx, 2) + Math.pow((y - cy) / ry, 2)), band = ((a.w || 4) / 2 + tol) / Math.min(rx, ry); return Math.abs(d - 1) <= band; }
		var bb = annBox(a); return x >= bb.x - tol && x <= bb.x + bb.w + tol && y >= bb.y - tol && y <= bb.y + bb.h + tol;
	}
	/* topmost annotation under the point, or -1 */
	function hitTop(anns, x, y, tol) { for (var i = anns.length - 1; i >= 0; i--) if (hit(anns[i], x, y, tol)) return i; return -1; }
	function moved(a, dx, dy) {
		var b = JSON.parse(JSON.stringify(a));
		if (b.pts) for (var i = 0; i < b.pts.length; i += 2) { b.pts[i] += dx; b.pts[i + 1] += dy; }
		if (b.x0 != null) { b.x0 += dx; b.y0 += dy; b.x1 += dx; b.y1 += dy; }
		if (b.x != null) { b.x += dx; b.y += dy; }
		return b;
	}
	/* ---------- resizing a mark by its handles ---------- */
	/* lines and arrows have their two ends, text and numbers their corners (they keep their shape), everything else corners and sides */
	function annHandles(a) {
		if (a.t === "arrow" || a.t === "line") return [{ h: "p0", x: a.x0, y: a.y0 }, { h: "p1", x: a.x1, y: a.y1 }];
		var b = annBox(a), c = [["nw", 0, 0], ["ne", 1, 0], ["se", 1, 1], ["sw", 0, 1]];
		if (a.t !== "text" && a.t !== "step") c = c.concat([["n", 0.5, 0], ["e", 1, 0.5], ["s", 0.5, 1], ["w", 0, 0.5]]);
		return c.map(function (q) { return { h: q[0], x: b.x + b.w * q[1], y: b.y + b.h * q[2] }; });
	}
	/* the handle under (x, y), or null. tol in picture px; inside a small mark the zones shrink, so its middle still moves it */
	function hitHandle(a, x, y, tol) {
		var b = annBox(a), inside = x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h, line = a.t === "arrow" || a.t === "line", t = line ? Math.min(tol, Math.max(tol / 3, Math.hypot(a.x1 - a.x0, a.y1 - a.y0) / 3)) : inside ? Math.min(tol, b.w / 4, b.h / 4) : tol, best = null, bd = Infinity;
		annHandles(a).forEach(function (h) { var dx = Math.abs(h.x - x), dy = Math.abs(h.y - y), d = Math.max(dx, dy); if (d <= t && d < bd) { bd = d; best = h.h; } });
		return best;
	}
	/* mark a with handle h pulled by (dx, dy). keep = hold the shape (Shift); text and numbers always hold it */
	function resizeAnn(a, h, dx, dy, keep) {
		var b = JSON.parse(JSON.stringify(a)), q = annBox(a), L;
		if (h === "p0") { b.x0 += dx; b.y0 += dy; return b; } if (h === "p1") { b.x1 += dx; b.y1 += dy; return b; }
		var W = h.indexOf("w") >= 0, E = h.indexOf("e") >= 0, N = h.indexOf("n") >= 0, S = h.indexOf("s") >= 0, fx = W ? q.x + q.w : q.x, fy = N ? q.y + q.h : q.y; /* the side that stays */
		var kx = W ? (q.w - dx) / (q.w || 1) : E ? (q.w + dx) / (q.w || 1) : 1, ky = N ? (q.h - dy) / (q.h || 1) : S ? (q.h + dy) / (q.h || 1) : 1;
		if (a.t === "text" || a.t === "step") {
			var old = a.t === "text" ? a.s : a.r * 2; L = LIM[a.t]; var k = clamp(Math.max(kx, ky), L[0] / old, L[1] / old);
			if (a.t === "text") b.s = a.s * k; else b.r = a.r * k;
			b.x = fx + (a.x - fx) * k; b.y = fy + (a.y - fy) * k; return b;
		}
		if (keep && (W || E) && (N || S)) { var m = Math.max(Math.abs(kx), Math.abs(ky)); kx = kx < 0 ? -m : m; ky = ky < 0 ? -m : m; }
		if (b.pts) {
			/* the ink keeps its thickness: the points are stretched between the insides of the stroke */
			var hw = (a.w || 4) / 2, iw = q.w - 2 * hw, ih = q.h - 2 * hw, ix = W ? q.x + q.w - hw : q.x + hw, iy = N ? q.y + q.h - hw : q.y + hw;
			var px = iw > 0.5 ? Math.max(0.02, W ? (iw - dx) / iw : E ? (iw + dx) / iw : 1) : 1, py = ih > 0.5 ? Math.max(0.02, N ? (ih - dy) / ih : S ? (ih + dy) / ih : 1) : 1;
			if (keep && (W || E) && (N || S)) px = py = Math.max(px, py);
			for (var i = 0; i < b.pts.length; i += 2) { b.pts[i] = ix + (b.pts[i] - ix) * px; b.pts[i + 1] = iy + (b.pts[i + 1] - iy) * py; } return b;
		}
		var r = normRect(fx, fy, W || E ? fx + (W ? -q.w : q.w) * kx : fx + q.w, N || S ? fy + (N ? -q.h : q.h) * ky : fy + q.h);
		b.x = r.x; b.y = r.y; b.ww = Math.max(1, r.w); b.hh = Math.max(1, r.h); return b;
	}
	/* on the line of a mark (or on a text / number)? The inside of a blurred or filled area does not count: there the drawing tools draw */
	function hitEdge(a, x, y, tol) { return hit(a.t === "blur" || a.t === "pix" || a.fill ? { t: "rect", x: a.x, y: a.y, ww: a.ww, hh: a.hh, w: 1 } : a, x, y, tol); }
	function edgeTop(anns, x, y, tol, ok) { for (var i = anns.length - 1; i >= 0; i--) if ((!ok || ok(anns[i])) && hitEdge(anns[i], x, y, tol)) return i; return -1; }

	/* ---------- zoom ---------- */
	/* where the part `area` of the picture lies in a bw x bh box. z = null (fitted) or { s, cx, cy }: the scale and the picture point in the middle.
	   -> { s, ox, oy, fit, z } (ox, oy = place of the area's corner; z = the zoom kept inside the picture) */
	var ZMAX = 40, EDGE = 60;
	function viewOf(area, bw, bh, pad, z) {
		var fit = fitScale(area.w, area.h, Math.max(20, bw - 2 * pad), Math.max(20, bh - 2 * pad), 2), s = z ? clamp(z.s, Math.min(fit, 1) / 4, ZMAX) : fit;
		function at(len, box, c) { var w = len * s, m = Math.min(EDGE, box / 4); return w + 2 * pad <= box ? (box - w) / 2 : clamp(box / 2 - c * s, box - w - m, m); }
		var ox = at(area.w, bw, z ? z.cx - area.x : 0), oy = at(area.h, bh, z ? z.cy - area.y : 0);
		return { s: s, ox: ox, oy: oy, fit: fit, z: z ? { s: s, cx: area.x + (bw / 2 - ox) / s, cy: area.y + (bh / 2 - oy) / s } : null };
	}
	/* zoom to scale s with the picture point under (px, py) staying there */
	function zoomAt(v, area, s, px, py, bw, bh) { s = clamp(s, Math.min(v.fit, 1) / 4, ZMAX); var ix = area.x + (px - v.ox) / v.s, iy = area.y + (py - v.oy) / v.s; return { s: s, cx: ix + (bw / 2 - px) / s, cy: iy + (bh / 2 - py) / s }; }
	/* the next round zoom for the + and - buttons */
	var STEPS = [0.05, 0.1, 0.15, 0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 3, 4, 6, 8, 12, 16, 24, 32, 40];
	function zoomStep(s, d) { var i; if (d > 0) { for (i = 0; i < STEPS.length; i++) if (STEPS[i] > s * 1.01) return STEPS[i]; return ZMAX; } for (i = STEPS.length - 1; i >= 0; i--) if (STEPS[i] < s * 0.99) return STEPS[i]; return s / 1.25; }
	/* how much one turn of the wheel changes the zoom. A mouse wheel gives big or odd numbers (a Mac starts with 4 for a whole notch), a trackpad many small
	   whole ones, a pinch comes as Ctrl + wheel */
	function wheelZoom(dy, mode, ctrl, wd) {
		if (mode) dy *= mode === 1 ? 33 : 400; var a = Math.abs(dy); if (!a) return 1;
		var mouse = mode || a !== Math.round(a) || (wd && Math.abs(wd) >= 120 && wd % 120 === 0), k = mouse ? clamp(a * 0.0016, 0.07, 0.35) : Math.min(0.3, a * (ctrl ? 0.01 : 0.004));
		return Math.exp(dy > 0 ? -k : k);
	}
	/* drop points closer than d (pen strokes), keeps the last */
	function thin(pts, d) { if (pts.length <= 4) return pts.slice(); var out = [pts[0], pts[1]], d2 = d * d; for (var i = 2; i < pts.length; i += 2) { var lx = out[out.length - 2], ly = out[out.length - 1], dx = pts[i] - lx, dy = pts[i + 1] - ly; if (dx * dx + dy * dy >= d2 || i === pts.length - 2) out.push(pts[i], pts[i + 1]); } return out; }
	/* stroke width that looks the same on any picture size: base px at 1600 px wide */
	function strokeFor(size, W, H) { var k = Math.max(W, H) / 1600; k = clamp(k, 0.6, 3); return Math.max(1, Math.round({ xs: 1, s: 3, m: 5, l: 9, xl: 20, xxl: 60 }[size || "m"] * k)); }
	function fontFor(size, W, H) { var k = clamp(Math.max(W, H) / 1600, 0.6, 3); return Math.round({ xs: 11, s: 18, m: 28, l: 44, xl: 90, xxl: 200 }[size || "m"] * k); }
	/* square size of Pixelate / how far Blur spreads, in picture px, for a strength preset */
	function pixFor(size, W, H) { return Math.max(4, Math.round(Math.max(W, H) / 160 * ({ xs: 0.25, s: 0.5, m: 1, l: 2, xl: 4, xxl: 8 }[size || "m"]) * 1.6)); }
	function blurFor(size, W, H) { return Math.max(3, Math.round(Math.max(W, H) / 220 * ({ xs: 0.25, s: 0.5, m: 1, l: 2, xl: 4, xxl: 8 }[size || "m"]) * 2)); }
	/* the sizes a tool can have (its own per family, kept in the settings): a preset name (scales with the picture) or a number of picture px */
	var FAM = { pen: "pen", hl: "hl", arrow: "line", line: "line", rect: "line", ellipse: "line", text: "text", step: "step", blur: "blur", pix: "pix" };
	var LIM = { pen: [0.3, 2000], hl: [1, 2000], line: [0.3, 2000], text: [3, 3000], step: [6, 3000], blur: [2, 1000], pix: [2, 1000] };
	var PRE = ["xs", "s", "m", "l", "xl", "xxl"];
	function presetPx(fam, p, W, H) { return fam === "text" ? fontFor(p, W, H) : fam === "step" ? 2 * Math.round(fontFor(p, W, H) * 0.75) : fam === "blur" ? blurFor(p, W, H) : fam === "pix" ? pixFor(p, W, H) : strokeFor(p, W, H) * (fam === "hl" ? 4 : 1); }
	function sizePx(fam, v, W, H) { var L = LIM[fam]; return typeof v === "number" && isFinite(v) ? clamp(v, L[0], L[1]) : presetPx(fam, PRE.indexOf(v) >= 0 ? v : "m", W, H); }
	/* settings saved before each tool had its own size: one S / M / L for all, and one strength */
	function sizesFrom(sz, size, blur) { var o = {}; Object.keys(LIM).forEach(function (f) { var v = sz && sz[f]; o[f] = typeof v === "number" && isFinite(v) || PRE.indexOf(v) >= 0 ? v : (f === "blur" || f === "pix" ? blur : size); if (typeof o[f] !== "number" && PRE.indexOf(o[f]) < 0) o[f] = "m"; }); return o; }
	/* the size of a mark that is already on the picture (step = its diameter), and changing it */
	function annSize(a, W, H) { return a.t === "text" ? a.s : a.t === "step" ? a.r * 2 : a.t === "blur" || a.t === "pix" ? (typeof a.amt === "number" ? a.amt : presetPx(a.t, a.amt || "m", W, H)) : a.w; }
	function setAnnSize(a, v) { if (a.t === "text") a.s = v; else if (a.t === "step") a.r = v / 2; else if (a.t === "blur" || a.t === "pix") a.amt = v; else a.w = v; return a; }
	function countdown(n) { var o = []; for (var i = n; i >= 1; i--) o.push(i); return o; }
	function isImageType(t) { return /^image\/(png|jpe?g|webp|gif|bmp|avif|svg\+xml|x-icon)$/i.test(t || ""); }
	/* a capture's grab size: never above maxSide on its long side (browsers can hand 8K screens) */
	function grabSize(w, h, maxSide) { var m = Math.max(w, h); if (!maxSide || m <= maxSide) return { w: w, h: h }; var k = maxSide / m; return { w: Math.round(w * k), h: Math.round(h * k) }; }
	/* tabs = ids of the open screenshots, in order. Pure so the page and the desktop app agree. */
	function tabsClean(tabs, ids, max) { var seen = {}, out = []; (tabs || []).forEach(function (t) { if (ids.indexOf(t) >= 0 && !seen[t]) { seen[t] = 1; out.push(t); } }); return max && out.length > max ? out.slice(out.length - max) : out; }
	function tabsOpen(tabs, id, after, max) { var t = (tabs || []).filter(function (x) { return x !== id; }), i = after != null ? t.indexOf(after) : -1; if (i >= 0) t.splice(i + 1, 0, id); else t.push(id); while (max && t.length > max) t.splice(t[0] === id ? 1 : 0, 1); return t; }
	/* closing tab id: the new list and which tab to show next (right neighbour, else left, else null) */
	function tabsClose(tabs, id, cur) { var i = tabs.indexOf(id), t = tabs.filter(function (x) { return x !== id; }); if (i < 0) return { tabs: t, next: cur }; return { tabs: t, next: cur !== id ? cur : t.length ? t[Math.min(i, t.length - 1)] : null }; }
	function tabsMove(tabs, id, to) { var t = tabs.filter(function (x) { return x !== id; }); to = clamp(to, 0, t.length); t.splice(to, 0, id); return t; }
	function tabsStep(tabs, cur, d) { if (!tabs.length) return null; var i = tabs.indexOf(cur); if (i < 0) return tabs[0]; return tabs[((i + d) % tabs.length + tabs.length) % tabs.length]; }
	// a file name that is not taken in the folder yet: "a.png", "a (2).png"...
	function freeName(name, have) { var low = have.map(function (x) { return String(x).toLowerCase(); }), m = /^(.*?)(\.[^.]*)?$/.exec(name), n = name, i = 2; while (low.indexOf(n.toLowerCase()) >= 0) n = m[1] + " (" + i++ + ")" + (m[2] || ""); return n; }
	var api = { freeName: freeName, RATIOS: RATIOS, COLORS: COLORS, DELAYS: DELAYS, clamp: clamp, normRect: normRect, clampRect: clampRect, ratioOf: ratioOf, dragRect: dragRect, centerRatio: centerRatio, resizeRect: resizeRect, fitScale: fitScale, arrowGeom: arrowGeom, nextStep: nextStep, fileName: fileName, extFor: extFor, textBox: textBox, annBox: annBox, segDist: segDist, hit: hit, hitTop: hitTop, annHandles: annHandles, hitHandle: hitHandle, resizeAnn: resizeAnn, hitEdge: hitEdge, edgeTop: edgeTop, viewOf: viewOf, zoomAt: zoomAt, zoomStep: zoomStep, wheelZoom: wheelZoom, ZMAX: ZMAX, moved: moved, thin: thin, strokeFor: strokeFor, fontFor: fontFor, pixFor: pixFor, blurFor: blurFor, FAM: FAM, LIM: LIM, PRE: PRE, presetPx: presetPx, sizePx: sizePx, sizesFrom: sizesFrom, annSize: annSize, setAnnSize: setAnnSize, countdown: countdown, isImageType: isImageType, grabSize: grabSize, tabsClean: tabsClean, tabsOpen: tabsOpen, tabsClose: tabsClose, tabsMove: tabsMove, tabsStep: tabsStep };
	if (typeof module !== "undefined" && module.exports) module.exports = api;
	return api;
})();
