/* MES Upscale: pure helpers (no DOM), node-tested by tool_apps_src/upscale-tests.js.
 * Sizes and passes, tile plans for the x4 networks (dynamic-size and fixed 256x256 inputs), tensor packing, names. */
(function (root) {
	"use strict";
	var MAX_SIDE = 16384, MAX_AREA = 80e6; // a browser canvas (and memory) limit we stay under
	var MODES = {
		photo: { name: "Photo & everyday", ai: true, model: "general", note: "Photos, screenshots, logos, scans." },
		art: { name: "Drawing, anime & cartoon", ai: true, model: "art", note: "Clean lines and flat colours: anime, cartoons, comics, illustrations." },
		pixel: { name: "Pixel art (sharp squares)", ai: false, note: "Every pixel becomes a crisp square. For game sprites and icons." },
		smooth: { name: "No AI (plain resize)", ai: false, note: "A normal smooth resize, for comparison." }
	};
	var MODELS = {
		general: { file: "realesr-general-x4v3.onnx", mb: 4.9, fixed: 0, name: "Real-ESRGAN general x4v3" },
		art: { file: "realesr-animevideov3-256.onnx", mb: 2.5, fixed: 256, name: "Real-ESRGAN anime video v3" }
	};
	function clampInt(v, a, b) { v = Math.round(+v); if (!isFinite(v)) v = a; return v < a ? a : v > b ? b : v; }
	/* wanted output size: by = "scale" (val = factor) | "width" | "height" (val = px). Keeps the aspect ratio. */
	function targetSize(w, h, by, val) {
		var f;
		if (by === "width") f = (+val || w) / w; else if (by === "height") f = (+val || h) / h; else f = +val || 2;
		if (!(f > 0)) f = 1;
		var W = Math.max(1, Math.round(w * f)), H = Math.max(1, Math.round(h * f));
		return { W: W, H: H, f: W / w, ok: W <= MAX_SIDE && H <= MAX_SIDE && W * H <= MAX_AREA, tooBig: !(W <= MAX_SIDE && H <= MAX_SIDE && W * H <= MAX_AREA) };
	}
	/* how the AI gets there. Each pass is x4. f <= 4: one pass, then resample down to the target.
	 * f > 4: first pass x4, resample to target/4, second pass x4 = the target exactly (so the big intermediate is never bigger than the result). */
	function plan(w, h, W, H) {
		var f = Math.max(W / w, H / h), steps = [];
		if (f <= 1) return { passes: 0, steps: [{ type: "resize", w: W, h: H }], f: f };
		if (f <= 4) { steps.push({ type: "ai", inW: w, inH: h }); if (W !== w * 4 || H !== h * 4) steps.push({ type: "resize", w: W, h: H }); return { passes: 1, steps: steps, f: f }; }
		var mw = Math.max(1, Math.round(W / 4)), mh = Math.max(1, Math.round(H / 4));
		steps.push({ type: "ai", inW: w, inH: h });
		steps.push({ type: "resize", w: mw, h: mh });
		steps.push({ type: "ai", inW: mw, inH: mh });
		if (mw * 4 !== W || mh * 4 !== H) steps.push({ type: "resize", w: W, h: H });
		return { passes: 2, steps: steps, f: f };
	}
	/* tiles for an x4 network. core = the part of each tile that is kept; pad = context on every side that is thrown away.
	 * fixed > 0: the network only takes fixed x fixed inputs, so every window is exactly that size (moved inside the picture at the edges,
	 * and padded by repeating the edge when the picture itself is smaller). */
	function tilePlan(w, h, opt) {
		opt = opt || {}; var fixed = opt.fixed || 0, pad = opt.pad == null ? 16 : opt.pad, core = fixed ? fixed - 2 * pad : (opt.tile || 256), out = [];
		for (var y = 0; y < h; y += core) for (var x = 0; x < w; x += core) {
			var cw = Math.min(core, w - x), ch = Math.min(core, h - y), wx, wy, ww, wh;
			if (fixed) {
				ww = fixed; wh = fixed;
				wx = w < ww ? 0 : Math.max(0, Math.min(x - pad, w - ww));
				wy = h < wh ? 0 : Math.max(0, Math.min(y - pad, h - wh));
			} else {
				wx = Math.max(0, x - pad); wy = Math.max(0, y - pad);
				ww = Math.min(w, x + cw + pad) - wx; wh = Math.min(h, y + ch + pad) - wy;
			}
			out.push({ cx: x, cy: y, cw: cw, ch: ch, wx: wx, wy: wy, ww: ww, wh: wh });
		}
		return out;
	}
	/* pixels of the source to read for a window: always inside the picture; the rest of a fixed window is filled by repeating edges. */
	function readRect(t, w, h) { var x0 = Math.max(0, t.wx), y0 = Math.max(0, t.wy); return { x: x0, y: y0, w: Math.min(w, t.wx + t.ww) - x0, h: Math.min(h, t.wy + t.wh) - y0 }; }
	/* RGBA bytes (rw x rh) -> float32 CHW 0..1 of size ww x wh, edge pixels repeated where the window is bigger than the read area */
	function toCHW(rgba, rw, rh, ww, wh) {
		var n = ww * wh, f = new Float32Array(3 * n);
		for (var y = 0; y < wh; y++) {
			var sy = y < rh ? y : rh - 1;
			for (var x = 0; x < ww; x++) {
				var sx = x < rw ? x : rw - 1, s = (sy * rw + sx) * 4, d = y * ww + x;
				f[d] = rgba[s] / 255; f[n + d] = rgba[s + 1] / 255; f[2 * n + d] = rgba[s + 2] / 255;
			}
		}
		return f;
	}
	/* float32 CHW (ww x wh) -> RGBA bytes, opaque */
	function fromCHW(d, ww, wh, outRGBA) {
		var m = ww * wh, a = outRGBA || new Uint8ClampedArray(m * 4);
		for (var k = 0; k < m; k++) { a[k * 4] = d[k] * 255; a[k * 4 + 1] = d[m + k] * 255; a[k * 4 + 2] = d[2 * m + k] * 255; a[k * 4 + 3] = 255; }
		return a;
	}
	/* number of network runs for a picture (for progress and the time estimate) */
	function countTiles(w, h, W, H, opt) {
		var p = plan(w, h, W, H), n = 0;
		p.steps.forEach(function (s) { if (s.type === "ai") n += tilePlan(s.inW, s.inH, opt).length; });
		return n;
	}
	/* rough seconds: measured on an M-series laptop (~0.3 s per 256 px tile on WebGPU, ~1.8 s per 128 px tile and ~7 s per fixed 256 px tile on the CPU) */
	function estimateSec(tiles, opt) { opt = opt || {}; var per = opt.gpu ? 0.3 : (opt.fixed ? 7 : 1.8); return Math.round(tiles * per); }
	function fmtSec(s) { if (s < 60) return Math.max(1, Math.round(s)) + " s"; var m = Math.round(s / 60); return m < 60 ? m + " min" : (m / 60).toFixed(1) + " h"; }
	function baseName(n) { n = String(n || "picture").replace(/^.*[\\/]/, ""); var i = n.lastIndexOf("."); return (i > 0 ? n.slice(0, i) : n) || "picture"; }
	function fmtFactor(f) { var r = Math.round(f * 100) / 100; return (r === Math.round(r) ? String(r) : r.toFixed(2).replace(/0$/, "")) + "x"; }
	function outName(name, f, ext, W, H, by) { return baseName(name) + "-upscaled-" + (by === "scale" ? fmtFactor(f) : W + "x" + H) + "." + ext; }
	function sameSize(a, b) { return a.w === b.w && a.h === b.h; }

	/* ---------- Sharp text (2026-12-04): read the words with OCR, erase the soft letters in the upscaled picture, type them again crisp ---------- */
	// OCR words (Tesseract: {text, confidence, bbox:{x0,y0,x1,y1}} in the picture Tesseract saw, `k` times the original) -> labels in original pixels
	function ocrLabels(words, opt) {
		opt = opt || {}; var k = opt.k || 1, W = opt.w || 1e9, H = opt.h || 1e9, minConf = opt.minConf == null ? 55 : opt.minConf, out = [];
		(words || []).forEach(function (wd) {
			var t = String(wd.text || "").replace(/[‐-―−~]/g, "-").replace(/\s+/g, " ").trim(), b = wd.bbox || {};
			t = t.replace(/^[\s.,:;'"`|()\[\]{}_]+/, "").replace(/[\s.,:;'"`|()\[\]{}_]+$/, "").replace(/^-\s+(?=\d)/, "-");   // stray dots, brackets, quotes at the ends
			if (!t || !/[0-9A-Za-zÀ-ɏ]/.test(t) || (wd.confidence || 0) < minConf) return;
			var conf0 = wd.confidence || 0, letters = t.replace(/[^A-Za-zÀ-ɏ]/g, "").length, digits = t.replace(/[^0-9]/g, "").length;
			if (!digits && (letters < 2 ? conf0 < 92 : letters < 3 ? conf0 < 90 : conf0 < 70)) return;   // short letter scraps are usually bits of lines
			if (digits && letters >= digits) return;   // "a5", "Pd1": a mix that is no word and no number
			var x = b.x0 / k, y = b.y0 / k, w = (b.x1 - b.x0) / k, h = (b.y1 - b.y0) / k;
			if (!(w >= 2 && h >= 4) || h > H * 0.3 || w > W * 0.8) return;
			if (/^[\W_]+$/.test(t)) return;
			out.push({ t: t, x: x, y: y, w: w, h: h, conf: Math.round(wd.confidence || 0) });
		});
		// the same word read twice (overlapping boxes): keep the surer one
		out.sort(function (a, b) { return b.conf - a.conf; });
		var kept = [];
		out.forEach(function (a) { if (!kept.some(function (b) { var ix = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), iy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); return ix > 0 && iy > 0 && ix * iy > 0.5 * Math.min(a.w * a.h, b.w * b.h); })) kept.push(a); });
		// a picture whose text is mostly numbers (maps, charts, tables): drop words unless read with high certainty
		var num = function (l) { return /^[-+]?\d+([.,]\d+)?\s*[%°]?$/.test(l.t); }, nn = kept.filter(num).length;
		if (nn >= 3 && nn >= kept.length * 0.6) {
			kept = kept.filter(function (l) { return num(l) ? true : l.t.length > 1 && l.conf >= 90; });
			// labels of a map / chart share one size: drop odd-sized reads and thin or unsure single digits (bits of coastlines and lines)
			var hs = kept.filter(function (l) { return l.t.length > 1 && l.conf >= 85; }).map(function (l) { return l.h; }).sort(function (a, b) { return a - b; });
			if (hs.length >= 3) {
				var mh = hs[hs.length >> 1];
				kept = kept.filter(function (l) { return l.h >= mh * 0.7 && l.h <= mh * 1.5 && (l.t.replace(/\D/g, "").length > 1 || (l.conf >= 85 && l.w >= l.h * 0.45)); });
			}
		}
		kept.sort(function (a, b) { return a.y - b.y || a.x - b.x; });
		kept.forEach(function (a, i) { a.id = i + 1; });
		return kept;
	}
	function lum(d, i) { return 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; }
	/* ink of a label: rgba = the upscaled picture's pixels of the rectangle (rw x rh) around the label, (bx, by, bw, bh) = the label's box inside it.
	   The background is the ring outside the box; ink = box pixels clearly darker (or lighter, for light text) than it. Returns {mask, color, dark} */
	function inkMask(rgba, rw, rh, bx, by, bw, bh, opt) {
		opt = opt || {};
		var ring = [], inside = [];
		for (var y = 0; y < rh; y++) for (var x = 0; x < rw; x++) {
			var i = (y * rw + x) * 4, inBox = x >= bx && x < bx + bw && y >= by && y < by + bh;
			(inBox ? inside : ring).push(lum(rgba, i));
		}
		if (!ring.length || !inside.length) return { mask: new Uint8Array(rw * rh), color: [0, 0, 0], dark: true, n: 0 };
		ring.sort(function (a, b) { return a - b; }); var bg = ring[ring.length >> 1];
		inside.sort(function (a, b) { return a - b; });
		var lo = inside[Math.floor(inside.length * 0.04)], hi = inside[Math.floor(inside.length * 0.96)];
		var dark = (bg - lo) >= (hi - bg), ext = dark ? lo : hi, thr = opt.thr == null ? 0.35 : opt.thr;
		var cut = bg + (ext - bg) * thr, mask = new Uint8Array(rw * rh), cs = [0, 0, 0], cn = 0, n = 0, near = bg + (ext - bg) * 0.75;
		for (var yy = Math.max(0, by - 1); yy < Math.min(rh, by + bh + 1); yy++) for (var xx = Math.max(0, bx - 1); xx < Math.min(rw, bx + bw + 1); xx++) {
			var j = yy * rw + xx, L = lum(rgba, j * 4);
			if (dark ? L < cut : L > cut) { mask[j] = 1; n++; if (dark ? L <= near : L >= near) { cs[0] += rgba[j * 4]; cs[1] += rgba[j * 4 + 1]; cs[2] += rgba[j * 4 + 2]; cn++; } }
		}
		var color = cn ? [Math.round(cs[0] / cn), Math.round(cs[1] / cn), Math.round(cs[2] / cn)] : (dark ? [0, 0, 0] : [255, 255, 255]);
		return { mask: mask, color: color, dark: dark, n: n, bg: bg };
	}
	// grow a mask by r pixels (square)
	function dilate(mask, w, h, r) {
		if (r < 1) return mask;
		var out = new Uint8Array(mask.length);
		for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
			if (!mask[y * w + x]) continue;
			for (var dy = -r; dy <= r; dy++) { var yy = y + dy; if (yy < 0 || yy >= h) continue; for (var dx = -r; dx <= r; dx++) { var xx = x + dx; if (xx >= 0 && xx < w) out[yy * w + xx] = 1; } }
		}
		return out;
	}
	/* fill the masked pixels from their neighbours, layer by layer from the outside in (onion peel), so coloured bands and lines run on under the erased letters */
	function inpaint(rgba, w, h, mask) {
		var m = new Uint8Array(mask), left = 0, i;
		for (i = 0; i < m.length; i++) if (m[i]) left++;
		var guard = w + h;
		while (left > 0 && guard-- > 0) {
			var fill = [];
			for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
				var j = y * w + x; if (!m[j]) continue;
				var r = 0, g = 0, b = 0, a = 0, c = 0;
				for (var dy = -1; dy <= 1; dy++) { var yy = y + dy; if (yy < 0 || yy >= h) continue; for (var dx = -1; dx <= 1; dx++) { var xx = x + dx; if (xx < 0 || xx >= w || (!dx && !dy)) continue; var q = yy * w + xx; if (m[q]) continue; var wt = dx && dy ? 0.7 : 1, k4 = q * 4; r += rgba[k4] * wt; g += rgba[k4 + 1] * wt; b += rgba[k4 + 2] * wt; a += rgba[k4 + 3] * wt; c += wt; } }
				if (c >= 1.6 || (c > 0 && guard < w + h - 3)) fill.push(j, r / c, g / c, b / c, a / c);
			}
			if (!fill.length) break;
			for (i = 0; i < fill.length; i += 5) { var p = fill[i] * 4; rgba[p] = fill[i + 1]; rgba[p + 1] = fill[i + 2]; rgba[p + 2] = fill[i + 3]; rgba[p + 3] = fill[i + 4]; m[fill[i]] = 0; left--; }
		}
		return rgba;
	}
	/* font size so the typed text's ink fills the box: m = ink size of the text at 100 px ({w, h}); box = {w, h}. Height decides, width only
	   pulls it down when the text would be much wider than the box (a wrong guess of the letters) */
	function fitSize(m, box) {
		if (!(m && m.w > 0 && m.h > 0)) return Math.max(6, box.h);
		var byH = 100 * box.h / m.h, byW = 100 * box.w / m.w;
		return Math.max(4, byW < byH * 0.8 ? Math.max(byW, byH * 0.6) : byH);
	}
	// where to put the text origin (textAlign left, baseline alphabetic) so its ink is centred in the box; mt = measureText result
	function placeText(mt, box) {
		var L = mt.actualBoundingBoxLeft || 0, R = mt.actualBoundingBoxRight || mt.width || 0, A = mt.actualBoundingBoxAscent || 0, D = mt.actualBoundingBoxDescent || 0;
		return { x: box.x + box.w / 2 - (R - L) / 2, y: box.y + box.h / 2 + (A - D) / 2 };
	}
	/* a picture made easier to read for OCR: each pixel's darkness against its neighbourhood (box blur of radius r, three passes), so coloured
	   bands and shading become white and thin dark strokes (letters) black; light text on dark ground is flipped first when most of the picture is dark */
	function textPrep(rgba, w, h, r) {
		var n = w * h, L = new Float32Array(n), B = new Float32Array(n), T = new Float32Array(n), i, sum = 0;
		for (i = 0; i < n; i++) { L[i] = lum(rgba, i * 4); sum += L[i]; }
		if (sum / n < 100) for (i = 0; i < n; i++) L[i] = 255 - L[i];
		r = Math.max(2, r | 0); B.set(L);
		function pass(src, dst, horiz) {
			var len = horiz ? w : h, lines = horiz ? h : w, d = 2 * r + 1;
			for (var a = 0; a < lines; a++) {
				var acc = 0, idx = function (b) { b = b < 0 ? 0 : b >= len ? len - 1 : b; return horiz ? a * w + b : b * w + a; };
				for (var b = -r; b <= r; b++) acc += src[idx(b)];
				for (var b2 = 0; b2 < len; b2++) { dst[idx(b2)] = acc / d; acc += src[idx(b2 + r + 1)] - src[idx(b2 - r)]; }
			}
		}
		for (var k = 0; k < 3; k++) { pass(B, T, true); pass(T, B, false); }
		for (i = 0; i < n; i++) { var bg = Math.max(B[i], L[i]), v = 255 - Math.max(0, bg - L[i]) * 4; v = v < 0 ? 0 : v; rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = v; rgba[i * 4 + 3] = 255; }
		return rgba;
	}
	/* word boxes in a textPrep'd picture: dark connected blobs of letter size (long contour lines and big shapes are left out), joined
	   left-to-right into words when they sit on the same line close together. Small blobs (minus signs, dots) only join a word next to them.
	   Returns [{x, y, w, h}] in the picture's pixels. */
	function textBoxes(rgba, w, h, opt) {
		opt = opt || {};
		var n = w * h, lab = new Int32Array(n), comps = [], stack = new Int32Array(n), cut = opt.cut || 128;
		for (var s0 = 0; s0 < n; s0++) {
			if (lab[s0] || rgba[s0 * 4] >= cut) continue;
			var id = comps.length + 1, sp = 0, x0 = w, y0 = h, x1 = 0, y1 = 0, cnt = 0;
			stack[sp++] = s0; lab[s0] = id;
			while (sp) {
				var p = stack[--sp], px = p % w, py = (p - px) / w; cnt++;
				if (px < x0) x0 = px; if (px > x1) x1 = px; if (py < y0) y0 = py; if (py > y1) y1 = py;
				for (var dy = -1; dy <= 1; dy++) { var qy = py + dy; if (qy < 0 || qy >= h) continue; for (var dx = -1; dx <= 1; dx++) { var qx = px + dx; if (qx < 0 || qx >= w) continue; var q = qy * w + qx; if (!lab[q] && rgba[q * 4] < cut) { lab[q] = id; stack[sp++] = q; } } }
			}
			comps.push({ x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, n: cnt });
		}
		var minH = opt.minH || 7, maxH = opt.maxH || Math.max(minH + 1, h * 0.12);
		var glyph = comps.filter(function (c) { return c.h >= minH && c.h <= maxH && c.w <= c.h * 1.3 && c.w >= 1 && c.n >= c.h * 0.8 && c.n <= c.w * c.h * 0.9; });
		if (!glyph.length) return [];
		var hs = glyph.map(function (c) { return c.h; }).sort(function (a, b) { return a - b; }), med = hs[hs.length >> 1];
		glyph = glyph.filter(function (c) { return c.h >= med * 0.55 && c.h <= med * 2.2; });
		var small = comps.filter(function (c) { return c.h < med * 0.55 && c.w <= med * 1.2 && c.w >= 2 && c.h <= med * 0.4; });   // minus signs, dots
		glyph.sort(function (a, b) { return a.x - b.x; });
		var words = [];
		glyph.forEach(function (c) {
			var best = null;
			words.forEach(function (wd) {
				var gap = c.x - (wd.x + wd.w), cy = c.y + c.h / 2, wy = wd.y + wd.h / 2, hh = Math.max(c.h, wd.gh);
				if (gap > -hh * 0.3 && gap < hh * 0.75 && Math.abs(cy - wy) < hh * 0.35 && Math.abs(c.h - wd.gh) < hh * 0.45 && (!best || gap < best.g)) best = { wd: wd, g: gap };
			});
			if (best) { var wd = best.wd, X1 = Math.max(wd.x + wd.w, c.x + c.w), Y0 = Math.min(wd.y, c.y), Y1 = Math.max(wd.y + wd.h, c.y + c.h); wd.w = X1 - wd.x; wd.y = Y0; wd.h = Y1 - Y0; wd.n++; wd.gh = Math.max(wd.gh, c.h); }
			else words.push({ x: c.x, y: c.y, w: c.w, h: c.h, n: 1, gh: c.h });
		});
		small.forEach(function (c) {   // a minus sign just left of a word, at mid height
			words.forEach(function (wd) {
				var cy = c.y + c.h / 2, gap = wd.x - (c.x + c.w);
				if (gap >= -1 && gap < wd.gh * 1.0 && cy > wd.y + wd.h * 0.25 && cy < wd.y + wd.h * 0.8 && c.w >= wd.gh * 0.25) { var X0 = c.x; wd.w += wd.x - X0; wd.x = X0; }
			});
		});
		return words.filter(function (wd) { return wd.w <= wd.gh * 14; }).map(function (wd) { return { x: wd.x, y: wd.y, w: wd.w, h: wd.h, n: wd.n }; });
	}
	var FONTS = { sans: "Arial, Helvetica, sans-serif", serif: "Georgia, 'Times New Roman', serif", mono: "'Courier New', monospace", narrow: "'Arial Narrow', 'Roboto Condensed', Arial, sans-serif" };
	var api = { MAX_SIDE: MAX_SIDE, MAX_AREA: MAX_AREA, MODES: MODES, MODELS: MODELS, clampInt: clampInt, targetSize: targetSize, plan: plan, tilePlan: tilePlan, readRect: readRect,
		toCHW: toCHW, fromCHW: fromCHW, countTiles: countTiles, estimateSec: estimateSec, fmtSec: fmtSec, baseName: baseName, fmtFactor: fmtFactor, outName: outName, sameSize: sameSize,
		ocrLabels: ocrLabels, textPrep: textPrep, textBoxes: textBoxes, inkMask: inkMask, dilate: dilate, inpaint: inpaint, fitSize: fitSize, placeText: placeText, FONTS: FONTS };
	if (typeof module !== "undefined" && module.exports) module.exports = api; else root.MESUp = api;
})(this);
