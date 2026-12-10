/* MES Watermark Remover: pure helpers (node-tested: tool_apps_src/watermark-remover-tests.js).
 * regions(mask, w, h) = the marked areas as boxes (connected pieces; boxes closer than `join` px are merged so one watermark = one AI pass);
 * windowFor(box, w, h) = the square-ish part of the picture sent to the AI (the box + context, at least 512 px, inside the picture);
 * presetBox(kind, w, h) = a starting box where watermarks usually sit; tiles(w, h, T, pad) = upscaling tiles; outName(name, tag, ext). */
(function (root) {
	"use strict";
	function regions(mask, w, h, join) {
		join = join == null ? 24 : join; var seen = new Uint8Array(w * h), out = [], stack = new Int32Array(w * h), i;
		for (i = 0; i < w * h; i++) {
			if (!mask[i] || seen[i]) continue; var sp = 0, x0 = w, y0 = h, x1 = -1, y1 = -1, n = 0; stack[sp++] = i; seen[i] = 1;
			while (sp) { var p = stack[--sp], x = p % w, y = (p - x) / w; n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
				if (x > 0 && mask[p - 1] && !seen[p - 1]) { seen[p - 1] = 1; stack[sp++] = p - 1; } if (x < w - 1 && mask[p + 1] && !seen[p + 1]) { seen[p + 1] = 1; stack[sp++] = p + 1; }
				if (y > 0 && mask[p - w] && !seen[p - w]) { seen[p - w] = 1; stack[sp++] = p - w; } if (y < h - 1 && mask[p + w] && !seen[p + w]) { seen[p + w] = 1; stack[sp++] = p + w; } }
			out.push({ x0: x0, y0: y0, x1: x1, y1: y1, n: n });
		}
		var merged = true;
		while (merged) { merged = false;
			for (var a = 0; a < out.length && !merged; a++) for (var b = a + 1; b < out.length; b++) { var A = out[a], B = out[b];
				if (A.x0 - join <= B.x1 && B.x0 - join <= A.x1 && A.y0 - join <= B.y1 && B.y0 - join <= A.y1) { out[a] = { x0: Math.min(A.x0, B.x0), y0: Math.min(A.y0, B.y0), x1: Math.max(A.x1, B.x1), y1: Math.max(A.y1, B.y1), n: A.n + B.n }; out.splice(b, 1); merged = true; break; } } }
		return out.sort(function (p, q) { return p.y0 - q.y0 || p.x0 - q.x0; });
	}
	function windowFor(box, w, h) {
		var bw = box.x1 - box.x0 + 1, bh = box.y1 - box.y0 + 1, big = Math.max(bw, bh), S = Math.max(512, big + Math.max(96, Math.round(big * 0.6))), ww = Math.min(S, w), wh = Math.min(S, h);
		var x = Math.round(Math.min(Math.max(0, (box.x0 + box.x1) / 2 - ww / 2), w - ww)), y = Math.round(Math.min(Math.max(0, (box.y0 + box.y1) / 2 - wh / 2), h - wh));
		return { x: x, y: y, w: ww, h: wh };
	}
	/* where watermarks usually sit: a corner logo, or a band across the middle */
	function presetBox(kind, w, h) {
		var m = Math.round(Math.min(w, h) * 0.02), bw = Math.round(w * 0.28), bh = Math.round(h * 0.1);
		switch (kind) {
			case "br": return { x: w - bw - m, y: h - bh - m, w: bw, h: bh };
			case "bl": return { x: m, y: h - bh - m, w: bw, h: bh };
			case "tr": return { x: w - bw - m, y: m, w: bw, h: bh };
			case "tl": return { x: m, y: m, w: bw, h: bh };
			case "mid": return { x: Math.round(w * 0.1), y: Math.round(h * 0.42), w: Math.round(w * 0.8), h: Math.round(h * 0.16) };
			case "bottom": return { x: 0, y: h - bh - m, w: w, h: bh };
		}
		return null;
	}
	function tiles(w, h, T, pad) {
		var out = []; for (var ty = 0; ty < h; ty += T) for (var tx = 0; tx < w; tx += T) { var tw = Math.min(T, w - tx), th = Math.min(T, h - ty), x0 = Math.max(0, tx - pad), y0 = Math.max(0, ty - pad); out.push({ tx: tx, ty: ty, tw: tw, th: th, x0: x0, y0: y0, x1: Math.min(w, tx + tw + pad), y1: Math.min(h, ty + th + pad) }); }
		return out;
	}
	function outName(name, tag, ext) { var b = String(name || "picture").replace(/\.[a-z0-9]{2,5}$/i, "").replace(/[\\/:*?"<>|]+/g, "-").trim() || "picture"; return b + "-" + tag + "." + ext; }
	var api = { regions: regions, windowFor: windowFor, presetBox: presetBox, tiles: tiles, outName: outName };
	if (typeof module !== "undefined" && module.exports) module.exports = api;
	if (root) root.MESWm = api;
})(typeof window !== "undefined" ? window : null);
