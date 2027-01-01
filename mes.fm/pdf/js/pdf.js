/* MES PDF Editor -- pure helpers (no DOM, no pdf.js / pdf-lib). Browser global `PDM`; node: require('./tool_apps_src/pdf-editor/lib.js'); tests: node tool_apps_src/pdf-editor-tests.js
 * Annotations live in PDF user space (points, origin bottom-left, y up) of the SOURCE page, so rotating a page just rotates what is drawn on it. */
(function (root) {
	"use strict";
	var uid = 0; function newId(p) { uid++; return (p || "a") + Date.now().toString(36) + uid.toString(36); }
	function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	/* ---------- the page view: PDF point <-> canvas pixel, for a page of W x H points whose view box starts at (x0, y0), rotated clockwise by rot degrees ---------- */
	function Viewport(W, H, x0, y0, rot, scale) {
		rot = ((Math.round(rot / 90) % 4) + 4) % 4 * 90; var s = scale || 1, q = rot === 90 || rot === 270;
		this.W = W; this.H = H; this.x0 = x0 || 0; this.y0 = y0 || 0; this.rot = rot; this.scale = s; this.width = (q ? H : W) * s; this.height = (q ? W : H) * s;
	}
	Viewport.prototype.toView = function (x, y) {
		var X = x - this.x0, Y = y - this.y0, s = this.scale, W = this.W, H = this.H;
		switch (this.rot) { case 90: return [Y * s, X * s]; case 180: return [(W - X) * s, Y * s]; case 270: return [(H - Y) * s, (W - X) * s]; default: return [X * s, (H - Y) * s]; }
	};
	Viewport.prototype.toPdf = function (px, py) {
		var s = this.scale, W = this.W, H = this.H, X, Y;
		switch (this.rot) { case 90: Y = px / s; X = py / s; break; case 180: X = W - px / s; Y = py / s; break; case 270: Y = H - px / s; X = W - py / s; break; default: X = px / s; Y = H - py / s; }
		return [X + this.x0, Y + this.y0];
	};
	// a length along the page's x axis, in pixels (for line widths and font sizes)
	Viewport.prototype.len = function (l) { return l * this.scale; };
	/* ---------- text ---------- */
	var WINANSI_EXTRA = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
	function winAnsiOk(str) { for (var i = 0; i < str.length; i++) { var c = str.charCodeAt(i); if (c === 10 || c === 13 || c === 9) continue; if (c >= 32 && c <= 126) continue; if (c >= 160 && c <= 255) continue; if (WINANSI_EXTRA.indexOf(str[i]) >= 0) continue; return false; } return true; }
	// word-wrap `text` (with \n) to maxW using measure(str) -> width; very long words are split
	function wrapLines(text, maxW, measure) {
		var out = [];
		String(text == null ? "" : text).split(/\r?\n/).forEach(function (para) {
			if (para === "") { out.push(""); return; }
			var words = para.split(/(\s+)/), line = "";
			words.forEach(function (w) {
				if (w === "") return;
				var t = line + w;
				if (measure(t) <= maxW || line === "") { if (measure(t) > maxW && !/^\s+$/.test(w)) { var cur = line; for (var i = 0; i < w.length; i++) { if (measure(cur + w[i]) > maxW && cur !== "") { out.push(cur); cur = ""; } cur += w[i]; } line = cur; } else line = t; }
				else { out.push(line.replace(/\s+$/, "")); line = /^\s+$/.test(w) ? "" : w; }
			});
			out.push(line.replace(/\s+$/, ""));
		});
		return out.length ? out : [""];
	}
	var LINE_H = 1.2, ASCENT = 0.86, PAD = 3;
	// height of a text annotation holding n lines
	function textHeight(n, size, lh) { return n * size * (lh || LINE_H) + PAD * 2; }
	/* ---------- turning a page's text items into editable lines (for the Edit text tool) ----------
	 * items: [{ str, transform:[a,b,c,d,e,f], width, height, fontName }] in PDF user space; styles[fontName].fontFamily tells serif / monospace / sans */
	function groupText(items, styles) {
		var it = items.filter(function (i) { return i && typeof i.str === "string" && i.str.trim() !== "" && i.transform; }).map(function (i) { var size = Math.hypot(i.transform[2], i.transform[3]) || i.height || 10; return { s: i.str, x: i.transform[4], y: i.transform[5], w: i.width, size: size, family: familyOf(i, styles) }; });
		it.sort(function (a, b) { return Math.abs(b.y - a.y) > 0.4 * Math.min(a.size, b.size) ? b.y - a.y : a.x - b.x; });
		var lines = [], cur = null;
		it.forEach(function (i) {
			if (cur && Math.abs(cur.y - i.y) < 0.4 * cur.size && i.x - (cur.x + cur.w) < 1.2 * cur.size && i.x >= cur.x - 1) { var gap = i.x - (cur.x + cur.w); cur.text += (gap > 0.15 * cur.size && !/\s$/.test(cur.text) ? " " : "") + i.s; cur.w = i.x + i.w - cur.x; cur.size = Math.max(cur.size, i.size); }
			else { cur = { text: i.s, x: i.x, y: i.y, w: i.w, size: i.size, family: i.family }; lines.push(cur); }
		});
		return lines;
	}
	/* reading order (2026-12-07): groupText's lines go top to bottom across the whole page, so Read aloud and Find read a page with
	   columns or side-by-side cards row by row (one line of each column in turn). readOrder() groups the lines into blocks (lines
	   stacked closely with overlapping x and a similar size), then orders the blocks by recursive XY-cut: a vertical gap that no block
	   crosses splits the region into left and right first (columns, cards), else horizontal gaps split it into bands top to bottom.
	   Returns the same line objects in reading order; a one-column page comes back unchanged. */
	function readOrder(lines) {
		if (!lines || lines.length < 3) return lines || [];
		// top to bottom first (the extension hands lines over in the PDF's own drawing order); lines on one row keep their order
		lines = lines.slice().sort(function (a, b) { var d = b.y - a.y; return Math.abs(d) < 0.4 * Math.min(a.size, b.size) ? 0 : d; });
		var blocks = [];
		lines.forEach(function (l) {
			var top = l.y + 0.88 * l.size, bot = l.y - 0.22 * l.size, best = null, bd = 1e9;
			blocks.forEach(function (b) {
				var last = b.ls[b.ls.length - 1], dy = last.y - l.y;
				if (dy <= 0.2 * l.size || dy > 2.1 * Math.max(l.size, last.size)) return;
				var r = l.size / last.size; if (r > 1.6 || r < 0.625) return;
				var ov = Math.min(b.x1, l.x + l.w) - Math.max(b.x0, l.x); if (ov <= 0.2 * Math.min(l.w, b.x1 - b.x0)) return;
				if (dy < bd) { bd = dy; best = b; }
			});
			if (best) { best.ls.push(l); best.x0 = Math.min(best.x0, l.x); best.x1 = Math.max(best.x1, l.x + l.w); best.y0 = Math.min(best.y0, bot); }
			else blocks.push({ ls: [l], x0: l.x, x1: l.x + l.w, y0: bot, y1: top });
		});
		if (blocks.length < 2) return lines;
		var out = [];
		function cut(bs) {
			if (bs.length === 1) { out.push.apply(out, bs[0].ls); return; }
			var v = bs.slice().sort(function (a, b) { return a.x0 - b.x0; }), right = v[0].x1, i;
			for (i = 1; i < v.length; i++) { if (v[i].x0 > right + 2 && !tableCut(v.slice(0, i), v.slice(i))) { cut(v.slice(0, i)); cut(v.slice(i)); return; } right = Math.max(right, v[i].x1); }
			var h = bs.slice().sort(function (a, b) { return b.y1 - a.y1; }), low = h[0].y0, from = 0, parts = [];
			for (i = 1; i < h.length; i++) { if (h[i].y1 < low - 0.5) { parts.push(h.slice(from, i)); from = i; } low = Math.min(low, h[i].y0); }
			parts.push(h.slice(from));
			// a row of tiles (big numbers over captions, small headings over text) splits into a band of numbers and a band of captions:
			// join two bands that are both split into the same columns when their text sizes differ (a table's rows have one size, so a
			// table still reads row by row)
			for (i = 0; i + 1 < parts.length; i++) {
				var a = parts[i], b = parts[i + 1], na = vcols(a), nb = vcols(b), sa = medSize(a), sb = medSize(b);
				if (na > 1 && na === nb && vcols(a.concat(b)) === na && Math.max(sa, sb) > 1.15 * Math.min(sa, sb)) { parts.splice(i, 2, a.concat(b)); i--; }
			}
			if (parts.length > 1) { parts.forEach(cut); return; }
			// overlapping blocks with no clean cut (a table row whose label sits a little lower than its numbers): rows top to bottom,
			// a block joins the row when its middle falls inside the row's height, each row left to right
			var rows = [];
			h.forEach(function (b) { var mid = (b.y0 + b.y1) / 2, r = rows[rows.length - 1]; if (r && mid <= r.y1 && mid >= r.y0) { r.bs.push(b); r.y0 = Math.min(r.y0, b.y0); } else rows.push({ bs: [b], y0: b.y0, y1: b.y1 }); });
			rows.forEach(function (r) { r.bs.sort(function (a, b) { return a.x0 - b.x0; }).forEach(function (b) { out.push.apply(out, b.ls); }); });
		}
		// a table's cells are one-line blocks lined up in rows: don't read it column by column
		function tableCut(a, b) {
			var one = function (bs) { return bs.every(function (x) { return x.ls.length === 1; }); };
			if (!one(a) || !one(b)) return false;
			var sm = a.length <= b.length ? a : b, other = sm === a ? b : a, hit = 0;
			sm.forEach(function (x) { var l = x.ls[0]; if (other.some(function (y) { return Math.abs(y.ls[0].y - l.y) < 0.4 * l.size; })) hit++; });
			return hit >= Math.max(2, 0.6 * sm.length);
		}
		function vcols(bs) { var v = bs.slice().sort(function (a, b) { return a.x0 - b.x0; }), right = v[0].x1, n = 1; for (var k = 1; k < v.length; k++) { if (v[k].x0 > right + 2) n++; right = Math.max(right, v[k].x1); } return n; }
		function medSize(bs) { var z = []; bs.forEach(function (b) { b.ls.forEach(function (l) { z.push(l.size); }); }); z.sort(function (a, b) { return a - b; }); return z[z.length >> 1] || 1; }
		cut(blocks);
		return out;
	}
	// how a colour looks under the "Dark pages" filter (CSS invert(0.92) hue-rotate(180deg)): things that stand in for the page itself
	// (an Edit text patch and its text) are shown that way, so they match the flipped page; the file keeps the real colours
	function darkCol(hex) {
		var c = hexToRgb(hex), f = function (v) { return v * 0.08 + (1 - v) * 0.92; }, r = f(c[0]), g = f(c[1]), b = f(c[2]), k = function (v) { return clamp(v, 0, 1) * 255; };
		return rgbToHex(k(-0.574 * r + 1.43 * g + 0.144 * b), k(0.426 * r + 0.43 * g + 0.144 * b), k(0.426 * r + 1.43 * g - 0.856 * b));
	}
	// the right edge of the column a line sits in: the lines above and below it of a similar size that overlap it and are close
	// (an edited line wraps inside its own column instead of running across the next one)
	function colRight(lines, l) {
		var set = [l], x0 = l.x, x1 = l.x + l.w, grew = true;
		while (grew) { grew = false; lines.forEach(function (c) {
			if (set.indexOf(c) >= 0) return; var r = c.size / l.size; if (r > 1.6 || r < 0.625) return;
			var ov = Math.min(x1, c.x + c.w) - Math.max(x0, c.x); if (ov <= 0.2 * Math.min(c.w, x1 - x0)) return;
			var near = set.some(function (m) { var dy = Math.abs(m.y - c.y); return dy > 0.2 * c.size && dy <= 2.1 * Math.max(c.size, m.size); }); if (!near) return;
			set.push(c); x0 = Math.min(x0, c.x); x1 = Math.max(x1, c.x + c.w); grew = true; }); }
		return x1;
	}
	// the colour of the paper behind something: the most common colour among the samples (text and lines touching the edge are left out);
	// samples are [r, g, b, a]; transparent ones are skipped
	function paperOf(samples) {
		var bins = {}, best = null; samples.forEach(function (d) { if (d[3] < 250) return; var key = (d[0] >> 4) + "," + (d[1] >> 4) + "," + (d[2] >> 4), b = bins[key] || (bins[key] = { n: 0, r: 0, g: 0, b: 0 }); b.n++; b.r += d[0]; b.g += d[1]; b.b += d[2]; if (!best || b.n > best.n) best = b; });
		return best ? rgbToHex(best.r / best.n, best.g / best.n, best.b / best.n) : null;
	}
	// the text colour inside a box: the pixel that differs most from the paper (anti-aliased edges are lighter, the core of a letter is the ink)
	function inkOf(samples, paper) {
		var q = hexToRgb(paper || "#ffffff"), p = { r: q[0] * 255, g: q[1] * 255, b: q[2] * 255 }, best = null, bd = -1; samples.forEach(function (d) { if (d[3] < 250) return; var x = Math.abs(d[0] - p.r) + Math.abs(d[1] - p.g) + Math.abs(d[2] - p.b); if (x > bd) { bd = x; best = d; } });
		return best && bd > 60 ? rgbToHex(best[0], best[1], best[2]) : null;
	}
	// the paragraph a line belongs to: the lines just above / below it, of the same size, overlapping it, one line-gap apart,
	// top to bottom, plus its text joined into one (a word split by a hyphen at a line end is joined again)
	function paraOf(lines, l) {
		var set = [l], grew = true;
		while (grew) { grew = false; lines.forEach(function (c) {
			if (set.indexOf(c) >= 0) return; var r = c.size / l.size; if (r > 1.12 || r < 0.89) return;
			var ok = set.some(function (m) { var dy = Math.abs(m.y - c.y), ov = Math.min(m.x + m.w, c.x + c.w) - Math.max(m.x, c.x); return dy > 0.6 * c.size && dy <= 1.75 * c.size && ov > 0.2 * Math.min(m.w, c.w) && Math.abs(m.x - c.x) < 3 * c.size; });
			if (ok) { set.push(c); grew = true; } }); }
		set.sort(function (a, b) { return b.y - a.y; });
		var text = ""; set.forEach(function (m, i) { var t = m.text.trim(); if (!i) text = t; else if (/[a-z]-$/.test(text) && /^[a-z]/.test(t)) text = text.slice(0, -1) + t; else text += " " + t; });
		var x0 = Math.min.apply(null, set.map(function (m) { return m.x; })), x1 = Math.max.apply(null, set.map(function (m) { return m.x + m.w; }));
		return { lines: set, text: text, x0: x0, x1: x1, top: set[0].y + 0.95 * l.size, bot: set[set.length - 1].y - 0.28 * l.size, gap: set.length > 1 ? (set[0].y - set[set.length - 1].y) / (set.length - 1) : 0 };
	}
	function readLines(items, styles) { return readOrder(groupText(items, styles)); }
	function familyOf(i, styles) { var f = styles && styles[i.fontName] && styles[i.fontName].fontFamily || "", n = String(i.fontName || "") + " " + f; return /mono|courier|consol/i.test(n) ? "mono" : /serif/i.test(f) && !/sans/i.test(f) || /times|georgia|garamond|minion|palatino|serif/i.test(n) && !/sans/i.test(n) ? "serif" : "sans"; }
	function lineAt(lines, x, y, pad) {   // pad: also take the nearest line within this distance (a finger is not precise)
		for (var i = 0; i < lines.length; i++) { var l = lines[i]; if (x >= l.x - 2 && x <= l.x + l.w + 2 && y >= l.y - 0.28 * l.size && y <= l.y + 0.95 * l.size) return l; }
		if (!pad) return null; var best = null, bd = pad;
		lines.forEach(function (l) { var dx = Math.max(l.x - 2 - x, 0, x - (l.x + l.w + 2)), dy = Math.max(l.y - 0.28 * l.size - y, 0, y - (l.y + 0.95 * l.size)), d = Math.hypot(dx, dy); if (d <= bd) { bd = d; best = l; } });
		return best;
	}
	/* ---------- annotations: boxes, hit tests, moving ---------- */
	function bbox(a) {
		switch (a.t) {
			case "pen": var xs = a.pts.map(function (p) { return p[0]; }), ys = a.pts.map(function (p) { return p[1]; }), h = (a.width || 1) / 2; return { x: Math.min.apply(null, xs) - h, y: Math.min.apply(null, ys) - h, w: Math.max.apply(null, xs) - Math.min.apply(null, xs) + 2 * h, h: Math.max.apply(null, ys) - Math.min.apply(null, ys) + 2 * h };
			case "line": case "arrow": { var m = Math.max(a.sw || 1, 1) / 2 + (a.t === "arrow" ? (a.sw || 1) * 3 : 0); return { x: Math.min(a.x1, a.x2) - m, y: Math.min(a.y1, a.y2) - m, w: Math.abs(a.x2 - a.x1) + 2 * m, h: Math.abs(a.y2 - a.y1) + 2 * m }; }
			case "note": return { x: a.x, y: a.y - 18, w: 18, h: 18 };
			default: return { x: a.x, y: a.y, w: a.w, h: a.h };
		}
	}
	function distToSegment(px, py, x1, y1, x2, y2) { var dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy, t = l2 ? clamp(((px - x1) * dx + (py - y1) * dy) / l2, 0, 1) : 0; return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy)); }
	function hit(a, x, y, tol) {
		tol = tol || 4;
		if (a.t === "pen") { var h = (a.width || 1) / 2 + tol; for (var i = 1; i < a.pts.length; i++) if (distToSegment(x, y, a.pts[i - 1][0], a.pts[i - 1][1], a.pts[i][0], a.pts[i][1]) <= h) return true; return a.pts.length === 1 && Math.hypot(x - a.pts[0][0], y - a.pts[0][1]) <= h; }
		if (a.t === "line" || a.t === "arrow") return distToSegment(x, y, a.x1, a.y1, a.x2, a.y2) <= (a.sw || 1) / 2 + tol;
		var b = bbox(a); if (a.t === "ellipse" && !a.fill) { var cx = b.x + b.w / 2, cy = b.y + b.h / 2, rx = b.w / 2, ry = b.h / 2; if (rx < 1 || ry < 1) return false; var d = Math.hypot((x - cx) / rx, (y - cy) / ry); return Math.abs(d - 1) <= (tol + (a.sw || 1)) / Math.min(rx, ry) + 0.02 || false; }
		if (a.t === "rect" && !a.fill && a.stroke) { var inner = x > b.x + tol + (a.sw || 1) && x < b.x + b.w - tol - (a.sw || 1) && y > b.y + tol + (a.sw || 1) && y < b.y + b.h - tol - (a.sw || 1); return x >= b.x - tol && x <= b.x + b.w + tol && y >= b.y - tol && y <= b.y + b.h + tol && !inner; }
		return x >= b.x - tol && x <= b.x + b.w + tol && y >= b.y - tol && y <= b.y + b.h + tol;
	}
	// the topmost annotation under a point (list order = paint order)
	function pick(list, x, y, tol) { for (var i = list.length - 1; i >= 0; i--) if (hit(list[i], x, y, tol)) return list[i]; return null; }
	function move(a, dx, dy) {
		if (a.t === "pen") a.pts = a.pts.map(function (p) { return [p[0] + dx, p[1] + dy]; });
		else if (a.t === "line" || a.t === "arrow") { a.x1 += dx; a.x2 += dx; a.y1 += dy; a.y2 += dy; }
		else { a.x += dx; a.y += dy; }
		return a;
	}
	// resize a box-shaped annotation by dragging a corner (corner = "nw" | "ne" | "sw" | "se"; y is up); keepRatio for pictures
	function resizeBox(a, corner, px, py, keepRatio) {
		var x0 = a.x, y0 = a.y, x1 = a.x + a.w, y1 = a.y + a.h, ratio = a.w / (a.h || 1), nx0 = x0, ny0 = y0, nx1 = x1, ny1 = y1;
		if (corner[1] === "w") nx0 = px; else nx1 = px; if (corner[0] === "n") ny1 = py; else ny0 = py;
		if (keepRatio) { var w = Math.abs(nx1 - nx0), h = w / ratio; if (corner[0] === "n") ny1 = ny0 + h; else ny0 = ny1 - h; }
		var minS = 6; if (Math.abs(nx1 - nx0) < minS) nx1 = nx0 + (corner[1] === "w" ? -minS : minS); if (Math.abs(ny1 - ny0) < minS) ny1 = ny0 + (corner[0] === "n" ? minS : -minS);
		a.x = Math.min(nx0, nx1); a.w = Math.abs(nx1 - nx0); a.y = Math.min(ny0, ny1); a.h = Math.abs(ny1 - ny0); return a;
	}
	/* ---------- freehand strokes: drop near-duplicate points, then Ramer-Douglas-Peucker ---------- */
	function simplify(pts, eps) {
		if (pts.length < 3) return pts.slice();
		function rdp(i0, i1, keep) { var d = 0, idx = -1; for (var i = i0 + 1; i < i1; i++) { var dd = distToSegment(pts[i][0], pts[i][1], pts[i0][0], pts[i0][1], pts[i1][0], pts[i1][1]); if (dd > d) { d = dd; idx = i; } } if (d > eps) { keep[idx] = true; rdp(i0, idx, keep); rdp(idx, i1, keep); } }
		var keep = {}; keep[0] = true; keep[pts.length - 1] = true; rdp(0, pts.length - 1, keep); return pts.filter(function (p, i) { return keep[i]; });
	}
	// Chaikin smoothing (one pass keeps the ends)
	function smooth(pts, passes) {
		var p = pts.slice(); for (var k = 0; k < (passes == null ? 1 : passes); k++) { if (p.length < 3) break; var o = [p[0]]; for (var i = 0; i < p.length - 1; i++) { var a = p[i], b = p[i + 1]; o.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]], [0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]); } o.push(p[p.length - 1]); p = o; } return p;
	}
	/* ---------- images: the box around the non-transparent pixels of RGBA data (for a trimmed signature) ---------- */
	function alphaBounds(data, w, h, thresh) {
		var minx = w, miny = h, maxx = -1, maxy = -1, t = thresh == null ? 8 : thresh;
		for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > t) { if (x < minx) minx = x; if (x > maxx) maxx = x; if (y < miny) miny = y; if (y > maxy) maxy = y; }
		return maxx < 0 ? null : { x: minx, y: miny, w: maxx - minx + 1, h: maxy - miny + 1 };
	}
	// make near-white pixels transparent (a photographed or scanned signature): soft edge between lo and hi lightness
	function whiteToAlpha(data, lo, hi) {
		lo = lo == null ? 200 : lo; hi = hi == null ? 245 : hi;
		for (var i = 0; i < data.length; i += 4) { var l = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2], a = l <= lo ? 255 : l >= hi ? 0 : Math.round(255 * (hi - l) / (hi - lo)); data[i + 3] = Math.min(data[i + 3], a); if (a < 255) { data[i] = Math.min(data[i], 60); data[i + 1] = Math.min(data[i + 1], 60); data[i + 2] = Math.min(data[i + 2], 80); } }
		return data;
	}
	/* ---------- colours and files ---------- */
	function hexToRgb(h) { var m = /^#?([0-9a-f]{6})$/i.exec(h || ""); if (!m) { m = /^#?([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(h || ""); if (m) return [parseInt(m[1] + m[1], 16) / 255, parseInt(m[2] + m[2], 16) / 255, parseInt(m[3] + m[3], 16) / 255]; return [0, 0, 0]; } var n = parseInt(m[1], 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; }
	function rgbToHex(r, g, b) { return "#" + [r, g, b].map(function (v) { var x = clamp(Math.round(v), 0, 255).toString(16); return x.length < 2 ? "0" + x : x; }).join(""); }
	function editedName(name) { var base = String(name || "document").replace(/\.pdf$/i, "").replace(/[\\/:*?"<>|]+/g, "-").trim() || "document"; return base + (/-edited$/i.test(base) ? "" : "-edited") + ".pdf"; }
	function formatBytes(n) { return n < 1024 ? n + " B" : n < 1048576 ? (n / 1024).toFixed(0) + " KB" : (n / 1048576).toFixed(1) + " MB"; }
	/* ---------- undo / redo over JSON snapshots ---------- */
	function History(limit) { this.limit = limit || 80; this.stack = []; this.i = -1; }
	History.prototype.reset = function (snap) { this.stack = [snap]; this.i = 0; };
	History.prototype.push = function (snap) { if (this.i >= 0 && this.stack[this.i] === snap) return false; this.stack = this.stack.slice(0, this.i + 1); this.stack.push(snap); if (this.stack.length > this.limit) this.stack.shift(); this.i = this.stack.length - 1; return true; };
	History.prototype.canUndo = function () { return this.i > 0; }; History.prototype.canRedo = function () { return this.i < this.stack.length - 1; };
	History.prototype.undo = function () { return this.canUndo() ? this.stack[--this.i] : null; }; History.prototype.redo = function () { return this.canRedo() ? this.stack[++this.i] : null; };
	// default stamps / sizes
	var SIZES = { sigW: 150, stampW: 28, noteW: 18 };
	// boxes for other people to fill: [kind, button label, caption, width pt, height pt]
	var FIELD_KINDS = [["sig", "✍ Signature", "Signature", 190, 44], ["initials", "Initials", "Initials", 64, 36], ["name", "Name", "Full name", 180, 22], ["date", "Date", "Date", 110, 22], ["text", "Text", "Text", 180, 22]];
	function fieldKind(k) { for (var i = 0; i < FIELD_KINDS.length; i++) if (FIELD_KINDS[i][0] === k) return FIELD_KINDS[i]; return FIELD_KINDS[0]; }
	function fieldSize(k) { var f = fieldKind(k); return [f[3], f[4]]; }
	// date formats for Date boxes: [key, shown to people, Acrobat's AFDate format]
	var DATE_FMTS = [["us", "MM/DD/YYYY", "mm/dd/yyyy"], ["eu", "DD/MM/YYYY", "dd/mm/yyyy"], ["iso", "YYYY-MM-DD", "yyyy-mm-dd"], ["long", "Month D, YYYY", "mmmm d, yyyy"]];
	function dateFmt(k) { for (var i = 0; i < DATE_FMTS.length; i++) if (DATE_FMTS[i][0] === k) return DATE_FMTS[i]; return DATE_FMTS[0]; }
	/* the date / time put into a text (Text, Sign and Stamps tools): w = {y, m (1-12), d, h, i} on the clock, what = date | time | both */
	var WHEN_FMTS = ["long", "full", "dmy", "short", "us", "eu", "iso"], MONTHS = "January February March April May June July August September October November December".split(" "), WDAYS = "Sunday Monday Tuesday Wednesday Thursday Friday Saturday".split(" ");
	function whenDate(w, fmt) {
		var p2 = function (n) { return (n < 10 ? "0" : "") + n; }, mo = MONTHS[w.m - 1], y4 = String(w.y).padStart(4, "0");
		if (fmt === "eu") return p2(w.d) + "/" + p2(w.m) + "/" + y4; if (fmt === "iso") return y4 + "-" + p2(w.m) + "-" + p2(w.d);
		if (fmt === "long") return mo + " " + w.d + ", " + w.y; if (fmt === "dmy") return w.d + " " + mo + " " + w.y; if (fmt === "short") return w.d + " " + mo.slice(0, 3) + " " + w.y;
		if (fmt === "full") { var t = new Date(Date.UTC(2000, w.m - 1, w.d)); t.setUTCFullYear(w.y); return WDAYS[t.getUTCDay()] + ", " + mo + " " + w.d + ", " + w.y; }
		return p2(w.m) + "/" + p2(w.d) + "/" + y4;
	}
	function whenTime(w, c24) { var mi = (w.i < 10 ? "0" : "") + w.i; return c24 ? (w.h < 10 ? "0" : "") + w.h + ":" + mi : (w.h % 12 || 12) + ":" + mi + (w.h < 12 ? " AM" : " PM"); }
	function whenText(w, what, fmt, c24) { return what === "time" ? whenTime(w, c24) : what === "both" ? whenDate(w, fmt) + (fmt === "long" || fmt === "full" || fmt === "dmy" ? " at " : " ") + whenTime(w, c24) : whenDate(w, fmt); }
	function whenNow(d) { d = d || new Date(); return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate(), h: d.getHours(), i: d.getMinutes() }; }
	function fieldCaption(a) { return fieldLabel(a) + (a.kind === "date" ? " (" + dateFmt(a.fmt)[1] + ")" : ""); }
	function fieldLabel(a) { var who = String(a.who || "").trim(); return (who ? who + ": " : "") + fieldKind(a.kind)[2]; }
	// a unique PDF field name ("." means a hierarchy level in AcroForm names, so it is replaced)
	/* Can the edited pages be written into the opened PDF itself (keeps its form fields, links, title, attachments)? Yes when every page of it
	   is still there in its own order; added pages go in between. -> [{ own: k } | { blank: 1 } | { copy: 1 }] per page, or null = build a new PDF
	   (a deleted page must not stay inside the file, so then only the kept pages are copied out). */
	function inPlacePlan(pages, count) {
		var next = 0, plan = pages.map(function (p) { if (p.blank) return { blank: 1 }; if (p.src === 0 && p.index === next) return { own: next++ }; return { copy: 1 }; });
		return count > 0 && next === count ? plan : null;
	}
	function fieldName(a, used) { var base = fieldLabel(a).replace(/[.:]+/g, " ").replace(/\s+/g, " ").trim() || "Field", n = 1, name = base; while (used[name]) { n++; name = base + " " + n; } used[name] = 1; return name; }

	/* ---------- bookmarks: find a table of contents or headings in the text of the pages (also used on OCR'd lines) ----------
	   a page = { lines: gap-aware lines [{text, x, y, size}], rows: y-grouped rows (a wide gap becomes a tab), H }; y grows upwards like PDF space */
	function rowsOf(items) {
		var it = items.filter(function (i) { return i && typeof i.str === "string" && i.str.trim() !== "" && i.transform; }).map(function (i) { return { s: i.str, x: i.transform[4], y: i.transform[5], w: i.width || 0, size: Math.hypot(i.transform[2], i.transform[3]) || i.height || 10 }; });
		it.sort(function (a, b) { return Math.abs(b.y - a.y) > 0.45 * Math.min(a.size, b.size) ? b.y - a.y : a.x - b.x; });
		var rows = [], cur = null;
		it.forEach(function (i) {
			if (cur && Math.abs(cur.y - i.y) < 0.45 * Math.min(cur.size, i.size)) { var gap = i.x - (cur.x + cur.w); cur.text += gap > 2 * cur.size ? "\t" : gap > 0.15 * cur.size && !/\s$/.test(cur.text) ? " " : ""; cur.text += i.s; cur.w = Math.max(cur.w, i.x + i.w - cur.x); cur.size = Math.max(cur.size, i.size); }
			else { cur = { text: i.s, x: i.x, y: i.y, w: i.w, size: i.size }; rows.push(cur); }
		});
		return rows;
	}
	function bmNorm(s) { return String(s || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim(); }
	function bodySize(pages) { var w = {}; pages.forEach(function (p) { (p.lines || []).forEach(function (l) { var k = Math.round(l.size * 2) / 2; w[k] = (w[k] || 0) + String(l.text).length; }); }); var best = 0, bk = 10; Object.keys(w).forEach(function (k) { if (w[k] > best) { best = w[k]; bk = +k; } }); return bk; }
	function isScanned(pages) { if (!pages.length) return false; var t = 0; pages.forEach(function (p) { var c = 0; (p.lines || []).forEach(function (l) { c += String(l.text).replace(/\s/g, "").length; }); if (c >= 40) t++; }); return t / pages.length < 0.3; }
	var TOC_RE = /^(.*?[A-Za-zÀ-ɏ].*?)\s*(?:[.·•…_ ]{3,}|\t|\s[.·•…_]{2,}\s?)\s*(\d{1,4})$/;
	function findToc(pages) {
		var n = pages.length, lim = Math.min(n, 30), entries = [], tocPages = [], last = -9;
		for (var pi = 0; pi < lim; pi++) {
			var got = [];
			var prev = null;   // an entry that runs over two lines: its first line has no page number
			(pages[pi].rows || pages[pi].lines || []).forEach(function (r) {
				var t = String(r.text).replace(/\s+$/, ""), m = t.match(TOC_RE);
				if (!m) { prev = /[A-Za-zÀ-ɏ]/.test(t) && t.length <= 120 && !/\t/.test(t) ? r : null; return; }
				var title = m[1].replace(/[\s.·•…_\t]+$/, "").replace(/\t/g, " ").replace(/\s{2,}/g, " ").trim(), x = r.x;
				if (prev && prev.y - r.y > 0 && prev.y - r.y <= 1.9 * Math.max(prev.size, r.size) && prev.x <= r.x + 2) { title = String(prev.text).replace(/\s+/g, " ").trim() + " " + title; x = prev.x; }
				prev = null; if (title.length < 2 || title.length > 200) return; got.push({ t: title, num: +m[2], x: x, tp: pi });
			});
			if (got.length >= 4 && (pi - last <= 2 || !tocPages.length)) { tocPages.push(pi); last = pi; entries = entries.concat(got); }
			else if (tocPages.length && pi - last > 2) break;
		}
		if (entries.length < 4) return { items: [], tocPages: [] };
		var inc = 0; for (var i = 1; i < entries.length; i++) if (entries[i].num >= entries[i - 1].num) inc++;
		if (inc / (entries.length - 1) < 0.7) return { items: [], tocPages: [] };
		// levels: indentation first, else the depth of a "1.2.3" number
		var xs = []; entries.forEach(function (e) { var k = Math.round(e.x / 6); if (xs.indexOf(k) < 0) xs.push(k); }); xs.sort(function (a, b) { return a - b; });
		entries.forEach(function (e) { var lv = xs.length > 1 ? xs.indexOf(Math.round(e.x / 6)) : 0, m = e.t.match(/^(\d+(?:\.\d+)+)\s/); if (xs.length <= 1 && m) lv = m[1].split(".").length - 1; e.lv = Math.min(2, Math.max(0, lv)); });
		// printed page number -> PDF page: vote on where the titles really appear
		var body = bodySize(pages), start = tocPages[tocPages.length - 1] + 1, votes = {}, found = [];
		entries.forEach(function (e, ei) {
			var tn = bmNorm(e.t).slice(0, 50); if (tn.length < 4) return;
			for (var pi = start; pi < n; pi++) { var hit = null; (pages[pi].lines || []).some(function (l) { var ln = bmNorm(l.text); if (ln.length >= 4 && l.size >= body * 0.9 && (ln.indexOf(tn) === 0 || (ln.length >= 8 && tn.indexOf(ln) === 0))) { hit = l; return true; } return false; }); if (hit) { var off = pi - (e.num - 1); votes[off] = (votes[off] || 0) + 1; found.push({ ei: ei, pi: pi, y: hit.y + hit.size }); } }
		});
		var off = 0, bestV = 0; Object.keys(votes).forEach(function (k) { if (votes[k] > bestV || (votes[k] === bestV && Math.abs(+k) < Math.abs(off))) { bestV = votes[k]; off = +k; } });
		var sure = bestV >= Math.max(2, Math.ceil(entries.length * 0.3));
		var items = entries.map(function (e, ei) {
			var pi = Math.max(0, Math.min(n - 1, e.num - 1 + off)), y = null;
			found.forEach(function (f) { if (f.ei === ei && Math.abs(f.pi - pi) <= 2 && y == null) { pi = f.pi; y = f.y; } });
			return { t: e.t, pi: pi, y: y, lv: e.lv };
		});
		return { items: items, tocPages: tocPages, sure: sure, offset: off };
	}
	var KW_RE = /^(chapter|part|book|section|lesson|unit|appendix|preface|foreword|introduction|prologue|epilogue|contents|table of contents|index|conclusion|afterword|acknowledg\w*|bibliography|references|glossary|notes|summary)\b/i;
	function findHeadings(pages, skip) {
		var n = pages.length, body = bodySize(pages), seen = {}, cands = [];
		// running headers / footers: the same text on many pages (with a page number, only near the top or bottom edge: "Chapter 3" lines must stay)
		var seenD = {}; pages.forEach(function (p, pi) { var keys = {}; (p.lines || []).forEach(function (l) { var k = bmNorm(l.text), kd = "#" + k.replace(/\d+/g, "#"); [k, kd].forEach(function (x) { if (x && x !== "#" && !keys[x]) { keys[x] = 1; seen[x] = (seen[x] || 0) + 1; } }); }); });
		function running(l, p) { var k = bmNorm(l.text); if (seen[k] >= rep) return true; var edge = p.H && (l.y > p.H * 0.9 || l.y < p.H * 0.1); return !!edge && seen["#" + k.replace(/\d+/g, "#")] >= rep; }
		var rep = Math.max(3, Math.ceil(n * 0.25));
		// a size that is mostly used for long lines is paragraph text (a bigger font for some passages), not headings
		var tot = {}, longs = {}; pages.forEach(function (p) { (p.lines || []).forEach(function (l) { var k = Math.round(l.size); tot[k] = (tot[k] || 0) + 1; if (String(l.text).length > 55) longs[k] = (longs[k] || 0) + 1; }); });
		function paraSize(sz) { var k = Math.round(sz); return tot[k] >= 6 && (longs[k] || 0) / tot[k] > 0.3; }
		pages.forEach(function (p, pi) {
			if (skip && skip.indexOf(pi) >= 0) return;
			(p.lines || []).forEach(function (l) {
				var t = String(l.text).replace(/\s+/g, " ").trim(), letters = (t.match(/[A-Za-zÀ-ɏ]/g) || []).length;
				if (letters < 2 || t.length > 110 || /^(page\s*)?\d+$/i.test(t) || running(l, p)) return;
				var up = (t.match(/[A-ZÀ-Þ]/g) || []).length, big = l.size >= body * 1.18, kw = KW_RE.test(t) && t.length <= 80 && l.size >= body * 0.95,
					caps = t.length <= 70 && letters >= 4 && up / letters >= 0.8 && l.size >= body * 1.08 && !/[.,;:]$/.test(t);
				if (big && !kw && !caps && paraSize(l.size)) return; if (!(big || kw || caps)) return; if (!kw && (t.length > 80 || (t.length > 50 && /[.?!]$/.test(t)) || /[:;,]$/.test(t) || /^[a-z\u00e0-\u00ff(\[]/.test(t) || /[\u2190-\u21ff\u2200-\u22ff=<>\u0391-\u03c9]/.test(t))) return;
				cands.push({ t: t, pi: pi, y: l.y + l.size, size: l.size, key: Math.round(l.size), kw: kw, ch: /^(chapter|part|book)\b/i.test(t) });
			});
		});
		// a title that runs over two lines becomes one bookmark
		var merged = [];
		cands.forEach(function (c) { var prev = merged[merged.length - 1]; if (prev && prev.pi === c.pi && prev.key === c.key && prev.lastY - c.y >= 0 && prev.lastY - (c.y - c.size) <= 2.4 * c.size && (prev.t + " " + c.t).length <= 130) { prev.t += " " + c.t; prev.lastY = c.y - c.size; } else { c.lastY = c.y - c.size; merged.push(c); } });
		// levels by size: the biggest headings are level 1
		var counts = {}; merged.forEach(function (c) { counts[c.key] = (counts[c.key] || 0) + 1; });
		var keys = Object.keys(counts).map(Number).sort(function (a, b) { return b - a; }).filter(function (k) { return counts[k] <= Math.max(6, n * 3); });
		var items = merged.filter(function (c) { return keys.indexOf(c.key) >= 0 || c.kw; }).map(function (c) { var r = keys.indexOf(c.key); return { t: c.t, pi: c.pi, y: c.y, lv: c.ch ? 0 : Math.min(2, Math.max(0, r)) }; });
		var out = []; items.forEach(function (b) { var p = out[out.length - 1]; if (p && Math.abs(p.pi - b.pi) <= 1 && bmNorm(p.t) === bmNorm(b.t)) return; out.push(b); });
		var cap = Math.max(80, n * 2); for (var lv = 2; out.length > cap && lv > 0; lv--) out = out.filter(function (b) { return b.lv < lv; });
		return out;
	}
	function makeBookmarks(pages) {
		if (isScanned(pages)) return { items: [], how: "scanned" };
		var toc = findToc(pages);
		if (toc.items.length >= 4) { var items = toc.items.slice(); if (!items.some(function (b) { return b.pi === toc.tocPages[0]; })) items.unshift({ t: "Contents", pi: toc.tocPages[0], y: null, lv: 0 }); return { items: items, how: "toc", sure: toc.sure }; }
		var h = findHeadings(pages, toc.tocPages);
		return { items: h, how: h.length ? "headings" : "none" };
	}
	// flat list with levels -> tree (a level can only go one deeper than the item before it)
	function bmTree(flat) {
		var root = { kids: [] }, stack = [root];
		flat.forEach(function (b) { var lv = Math.max(0, Math.min(b.lv | 0, stack.length - 1)); stack.length = lv + 1; var node = { b: b, kids: [] }; stack[lv].kids.push(node); stack.push(node); });
		return root.kids;
	}
	/* find (2026-11-23): one page's searchable text = its lines (PDM.groupText) joined like the text layer's spans ("line text" + " ");
	   starts[i] = where line i begins. lineParts(starts, lens, a, b) cuts a match into [{li, a, b}] per line (offsets inside the line). */
	function pageText(lines) { var s = "", starts = []; (lines || []).forEach(function (l) { starts.push(s.length); s += l.text + " "; }); return { s: s, starts: starts }; }
	function lineParts(starts, lens, a, b) {
		var out = [];
		for (var i = 0; i < starts.length; i++) { var s0 = starts[i], s1 = s0 + lens[i]; if (s1 <= a) continue; if (s0 >= b) break; var x = Math.max(a, s0) - s0, y = Math.min(b, s1) - s0; if (y > x) out.push({ li: i, a: x, b: y }); }
		return out;
	}
	/* zoom (2026-12-23): up to 6400%, less for long PDFs because browsers can't lay out a page taller than about 16 million px; tall = all pages together at 100% */
	function maxZoom(tall) { return Math.max(5, Math.min(64, tall > 0 ? 15e6 / tall : 64)); }
	// one press of + or -: a fifth, from 500% on a half
	function zoomStep(z, dir) { return dir > 0 ? z * (z >= 5 ? 1.5 : 1.2) : z / (z > 5.01 ? 1.5 : 1.2); }
	// canvas pixels per screen pixel for a whole page of w x h: k, or less when the picture would pass maxPx pixels or 8192 a side
	function pageScale(w, h, k, maxPx) { return Math.min(k, Math.sqrt(maxPx / (w * h)), 8192 / Math.max(w, h)); }
	// the part of a w x h page inside the box [left, top, right, bottom] plus a margin (share of the box), on whole canvas pixels; null = none of it
	function viewPart(b, w, h, m, k) {
		var mx = (b[2] - b[0]) * m, my = (b[3] - b[1]) * m, x0 = Math.max(0, b[0] - mx), y0 = Math.max(0, b[1] - my), x1 = Math.min(w, b[2] + mx), y1 = Math.min(h, b[3] + my);
		if (x1 - x0 < 1 || y1 - y0 < 1) return null; x0 = Math.floor(x0 * k) / k; y0 = Math.floor(y0 * k) / k; return { x: x0, y: y0, w: Math.ceil((x1 - x0) * k) / k, h: Math.ceil((y1 - y0) * k) / k };
	}
	/* the page <-> the MES PDF apps: mespdf://open?name=&size= tells the desktop app which file in Downloads was just saved for it; #open=name on
	   mes.fm/pdf is the way back (the person picks the file: a page can't be handed one by an app) */
	function appLink(name, size) { return "mespdf://open" + (name ? "?name=" + encodeURIComponent(name) + "&size=" + size : ""); }
	function webLink(name) { return "https://mes.fm/pdf" + (name ? "#open=" + encodeURIComponent(name) : ""); }
	function fromHash(h) { var m = /^#open=(.+)$/.exec(h || ""); if (!m) return ""; try { return decodeURIComponent(m[1]).replace(/[\u0000-\u001f]/g, "").split(/[\\/]/).pop().slice(0, 200); } catch (e) { return ""; } }
	function deviceOf(ua, touch) { return /Android/i.test(ua) ? "android" : /iPhone|iPod|iPad/i.test(ua) || (/Macintosh/i.test(ua) && touch > 1) ? "ios" : /Macintosh/i.test(ua) ? "mac" : /Windows/i.test(ua) ? "win" : "other"; }
	/* recently opened PDFs (recent.js): at most n in the list, a copy of at most "one" bytes each and "total" bytes together */
	var RECENT = { n: 20, one: 150 * 1048576, total: 400 * 1048576 };
	// [{ key, size of the copy }] newest first -> the keys to delete; the newest always stays
	function recentPrune(list, lim) { lim = lim || RECENT; var sum = 0; return list.filter(function (r, i) { sum += r.size || 0; var over = i >= lim.n || (i > 0 && sum > lim.total); if (over) sum -= r.size || 0; return over; }).map(function (r) { return r.key; }); }
	function recentNorm(s) { return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); }
	// every typed word is somewhere in the (already normalised) name
	function recentHit(name, q) { return recentNorm(q).split(/\s+/).every(function (w) { return name.indexOf(w) >= 0; }); }
	/* where you were in each PDF: [{ k (the file), n (its name), p (pages), cur, off, z (0 = fitted to the width), t }], newest first. A PDF saved with
	   changes or moved has another key: then the name with the same number of pages counts */
	function placePut(list, r, max) { return [r].concat((list || []).filter(function (x) { return x && x.k !== r.k; })).slice(0, max || 300); }
	function placeFind(list, k, name, pages) {
		list = (list || []).filter(function (x) { return x && x.k; }); var a = list.filter(function (x) { return x.k === k; })[0] || (name ? list.filter(function (x) { return x.n === name && (!pages || x.p === pages); })[0] : null);
		return a || null;
	}
	function ago(t, now) {
		var m = Math.floor((now - t) / 60000), a = new Date(t), b = new Date(now); if (m < 1) return "just now"; if (m < 60) return m + " min ago";
		var days = Math.round((new Date(b.getFullYear(), b.getMonth(), b.getDate()) - new Date(a.getFullYear(), a.getMonth(), a.getDate())) / 864e5), hm = a.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
		return days < 1 ? "today " + hm : days === 1 ? "yesterday " + hm : a.toLocaleDateString([], { year: "numeric", month: "short", day: "numeric" });
	}
	var PDM = { placePut: placePut, placeFind: placeFind, RECENT: RECENT, recentPrune: recentPrune, recentNorm: recentNorm, recentHit: recentHit, ago: ago, maxZoom: maxZoom, zoomStep: zoomStep, pageScale: pageScale, viewPart: viewPart, appLink: appLink, webLink: webLink, fromHash: fromHash, deviceOf: deviceOf, WHEN_FMTS: WHEN_FMTS, whenText: whenText, whenNow: whenNow, pageText: pageText, lineParts: lineParts, inPlacePlan: inPlacePlan, rowsOf: rowsOf, bmNorm: bmNorm, bodySize: bodySize, isScanned: isScanned, findToc: findToc, findHeadings: findHeadings, makeBookmarks: makeBookmarks, bmTree: bmTree, newId: newId, clamp: clamp, esc: esc, Viewport: Viewport, winAnsiOk: winAnsiOk, wrapLines: wrapLines, LINE_H: LINE_H, ASCENT: ASCENT, PAD: PAD, textHeight: textHeight, groupText: groupText, readOrder: readOrder, readLines: readLines, darkCol: darkCol, colRight: colRight, paraOf: paraOf, paperOf: paperOf, inkOf: inkOf, lineAt: lineAt, bbox: bbox, hit: hit, pick: pick, move: move, resizeBox: resizeBox, distToSegment: distToSegment, simplify: simplify, smooth: smooth, alphaBounds: alphaBounds, whiteToAlpha: whiteToAlpha, hexToRgb: hexToRgb, rgbToHex: rgbToHex, editedName: editedName, formatBytes: formatBytes, History: History, SIZES: SIZES, FIELD_KINDS: FIELD_KINDS, fieldKind: fieldKind, fieldSize: fieldSize, fieldLabel: fieldLabel, fieldName: fieldName, DATE_FMTS: DATE_FMTS, dateFmt: dateFmt, fieldCaption: fieldCaption };
	if (typeof module !== "undefined" && module.exports) module.exports = PDM; else root.PDM = PDM;
})(typeof window !== "undefined" ? window : this);

/* MES PDF Editor: the model (sources, pages, annotations), library loading, page rendering, annotation painting, history. Global `PD`. */
(function () {
	"use strict";
	var M = window.PDM, PD = window.PD = { M: M, doc: null, tool: "select", sel: null, dirty: false, images: {}, S: { thumbs: true, win: null }, hooks: {}, clip: null };
	var $ = PD.$ = function (id) { return document.getElementById(id); };
	/* ---------- panes (split view): every view of the PDF is a pane with its own page, zoom, scroll and drawn pages. There is one PD.doc for all of them.
	   V = the pane the code works on now, A = the active one (the last one pressed); they differ only inside PD.inPane. PD.zoom / PD.cur / PD.fitMode are V's. ---------- */
	function mkPane(el, pages) { return { el: el, pages: pages, zoom: 1, cur: 0, fit: true, st: {}, tasks: {}, drawn: [], io: null }; }
	var V = mkPane($("pd-view"), $("pd-pages")), A = V; PD.panes = [V]; PD.mkPane = mkPane;
	[["zoom", "zoom"], ["cur", "cur"], ["fitMode", "fit"]].forEach(function (k) { Object.defineProperty(PD, k[0], { get: function () { return V[k[1]]; }, set: function (v) { V[k[1]] = v; } }); });
	function st(p) { return V.st[p.id] || (V.st[p.id] = {}); }   // how a page is drawn in this pane: _vis, _rendered, _rkey, _rt, _dr, _dt
	PD.pane = function () { return V; }; PD.active = function () { return A; }; PD.view = function () { return V.el; };
	PD.inPane = function (v, fn) { var o = V; V = v; try { return fn(); } finally { V = o; } };
	PD.eachPane = function (fn) { PD.panes.slice().forEach(function (v) { PD.inPane(v, function () { fn(v); }); }); };
	PD.paneOf = function (node) { return PD.panes.filter(function (v) { return v.el.contains(node); })[0] || A; };
	PD.activate = function (v) { if (v === A || PD.panes.indexOf(v) < 0) return; if (PD.isEditing && PD.isEditing()) PD.endEdit(); V = A = v; PD.emit("active", v); if (PD.doc) PD.emit("cur"); };
	PD.dropViews = function () { PD.eachPane(function (v) { if (v.io) v.io.disconnect(); Object.keys(v.tasks).forEach(function (k) { try { v.tasks[k].cancel(); } catch (e) {} }); v.tasks = {}; v.st = {}; v.drawn = []; v.pages.innerHTML = ""; }); };   // another PDF is shown next
	$("pd-split").addEventListener("scroll", function (e) { var v = PD.panes.filter(function (x) { return x.el === e.target; })[0]; if (v) PD.inPane(v, function () { PD.emit("scroll", v); }); }, { capture: true, passive: true });
	var KEY = "mes-pdf-editor:v1";
	try { var sv = JSON.parse(localStorage.getItem(KEY) || "null"); if (sv) { if (sv.thumbs === false) PD.S.thumbs = false; if (sv.win === false) PD.S.win = false; PD.S.prefs = sv.prefs || {}; if (sv.dark) PD.S.dark = true; if (sv.thumbsM) PD.S.thumbsM = true; if (sv.h) PD.S.h = sv.h; if (sv.hM) PD.S.hM = sv.hM; if (sv.bm) PD.S.bm = true; if (sv.bmM) PD.S.bmM = true; if (sv.side === "right") PD.S.side = "right"; PD.S.thW = +sv.thW || 0; PD.S.bmW = +sv.bmW || 0; PD.S.cut = sv.cut || null; if (sv.read === true || sv.read === false) PD.S.read = sv.read; } } catch (e) {}
	PD.S.prefs = PD.S.prefs || {};
	PD.thumbsOn = function () { var r = document.getElementById("pd"); return r && r.classList.contains("pd-compact") ? !!PD.S.thumbsM : PD.S.thumbs !== false; };
	PD.saveS = function () { try { localStorage.setItem(KEY, JSON.stringify({ thumbs: PD.S.thumbs, win: PD.S.win, dark: !!PD.S.dark, prefs: PD.S.prefs, thumbsM: !!PD.S.thumbsM, h: PD.S.h || 0, hM: PD.S.hM || 0, bm: !!PD.S.bm, bmM: !!PD.S.bmM, read: PD.S.read, side: PD.S.side, thW: PD.S.thW || 0, bmW: PD.S.bmW || 0, cut: PD.S.cut || null })); } catch (e) {} };
	PD.on = function (n, f) { (PD.hooks[n] = PD.hooks[n] || []).push(f); }; PD.emit = function (n, a) { (PD.hooks[n] || []).forEach(function (f) { try { f(a); } catch (e) { console.error(e); } }); };
	PD.toast = function (msg, ms) { var t = $("pd-toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(PD.toast._t); PD.toast._t = setTimeout(function () { t.classList.remove("show"); }, ms || 2200); };
	PD.hint = function (s) { $("pd-hint").textContent = s || ""; };

	/* ---------- libraries (loaded on first use, from cdnjs, pinned) ---------- */
	var PDFJS = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js", PDFJS_WORKER = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js", PDFLIB = "https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js";
	function loadScript(src) { return new Promise(function (res, rej) { var s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = function () { rej(new Error("Could not load " + src)); }; document.head.appendChild(s); }); }
	PD.ensureLibs = function () {
		if (!PD._libs) PD._libs = Promise.all([loadScript(PDFJS), loadScript(PDFLIB)]).then(function () { window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER; }).catch(function (e) { PD._libs = null; throw e; });
		return PD._libs;
	};
	var dpr = function () { return Math.min(window.devicePixelRatio || 1, 2.5); };

	/* ---------- document model ---------- */
	function pageEntry(src, index, proxy) { var v = proxy.view; return { id: M.newId("p"), src: src, index: index, W: v[2] - v[0], H: v[3] - v[1], x0: v[0], y0: v[1], rot0: proxy.rotate || 0, rot: 0, annots: [], proxy: proxy }; }
	function blankEntry(w, h) { return { id: M.newId("p"), src: -1, index: -1, blank: true, W: w, H: h, x0: 0, y0: 0, rot0: 0, rot: 0, annots: [], proxy: null }; }
	PD.blankPage = blankEntry;
	function askPassword(reason) {
		return new Promise(function (res) {
			PD.dialog('<h3>This PDF is password protected</h3><p class="pd-note">' + (reason === 2 ? "That password was not right. Try again." : "Type the password to open it. It stays in your browser.") + '</p><div class="pd-row"><input type="password" id="pd-pw" autocomplete="off" aria-label="Password"></div><div class="pd-end"><button type="button" class="pd-btn" id="pd-pw-no">Cancel</button><button type="button" class="pd-btn pd-btn--primary" id="pd-pw-ok">Open</button></div>');
			var inp = $("pd-pw"); inp.focus(); function done(v) { PD.closeDialog(); res(v); }
			$("pd-pw-ok").onclick = function () { done(inp.value); }; $("pd-pw-no").onclick = function () { done(null); }; inp.addEventListener("keydown", function (e) { if (e.key === "Enter") done(inp.value); });
		});
	}
	// load a file's bytes as a new source; returns { src index, pages entries }
	PD.loadSource = async function (bytes, name) {
		await PD.ensureLibs();
		var task = window.pdfjsLib.getDocument({ data: bytes.slice(0) });
		task.onPassword = function (update, reason) { askPassword(reason).then(function (pw) { if (pw == null) task.destroy(); else update(pw); }); };
		var pdf = await task.promise, n = pdf.numPages, proxies = [];
		// pages are asked for 48 at a time (one by one took seconds on a 1,000-page book)
		for (var i = 1; i <= n; i += 48) { var batch = []; for (var j = i; j < Math.min(n + 1, i + 48); j++) batch.push(pdf.getPage(j)); (await Promise.all(batch)).forEach(function (pg) { proxies.push(pg); }); if (n > 200) PD.busy(true, "Opening... page " + proxies.length + " of " + n); }
		var s = { bytes: bytes, name: name, pdf: pdf, proxies: proxies, locked: false, libDoc: null };
		return s;
	};
	PD.open = async function (file) {
		try {
			PD.busy(true, "Opening " + file.name + "...");
			var bytes = new Uint8Array(await file.arrayBuffer()); if (String.fromCharCode.apply(null, bytes.slice(0, 5)) !== "%PDF-") { var head = String.fromCharCode.apply(null, bytes.slice(0, 1024)); if (head.indexOf("%PDF-") < 0) throw new Error("That does not look like a PDF file."); }
			var s = await PD.loadSource(bytes, file.name);
			PD.doc = { name: file.name, srcs: [s], pages: s.proxies.map(function (p, i) { return pageEntry(0, i, p); }), bms: [] };
			PD.images = {}; PD.sel = null; PD.cur = 0; PD.dirty = false; PD.hist.reset(PD.snapshot()); PD.layout(true); PD.emit("open");
		} catch (e) { console.error(e); PD.toast((e && e.message) || "Could not open that PDF", 4500); } finally { PD.busy(false); }
	};
	PD.newBlank = async function () { await PD.ensureLibs(); PD.doc = { name: "Untitled.pdf", srcs: [], pages: [blankEntry(612, 792)], bms: [] }; PD.images = {}; PD.sel = null; PD.cur = 0; PD.dirty = false; PD.hist.reset(PD.snapshot()); PD.layout(true); PD.emit("open"); };
	PD.addPdf = async function (file) {
		if (!PD.doc) return PD.open(file);
		try { PD.busy(true, "Adding pages..."); var bytes = new Uint8Array(await file.arrayBuffer()), s = await PD.loadSource(bytes, file.name), si = PD.doc.srcs.push(s) - 1; s.proxies.forEach(function (p, i) { PD.doc.pages.push(pageEntry(si, i, p)); }); PD.commit(); PD.layout(); PD.toast("Added " + s.proxies.length + (s.proxies.length === 1 ? " page" : " pages")); }
		catch (e) { PD.toast((e && e.message) || "Could not add that PDF", 4500); } finally { PD.busy(false); }
	};
	PD.busy = function (on, msg) { var e = $("pd-st-doc"); if (on) { e._old = e.textContent; e.textContent = msg || "Working..."; document.body.style.cursor = "progress"; } else { if (e._old != null) e.textContent = e._old; document.body.style.cursor = ""; PD.status(); } };
	PD.status = function () { var d = PD.doc; $("pd-st-doc").textContent = d ? d.pages.length + (d.pages.length === 1 ? " page" : " pages") + (PD.dirty ? " · unsaved changes" : "") : "No file"; $("pd-name").textContent = d ? d.name : "No file open"; document.title = (d && PD.dirty ? "* " : "") + (PD._title || (PD._title = document.title.replace(/^\* /, ""))); };
	PD.page = function (id) { return PD.doc ? PD.doc.pages.filter(function (p) { return p.id === id; })[0] : null; };
	PD.vp = function (p, scale) { return new M.Viewport(p.W, p.H, p.x0, p.y0, p.rot0 + p.rot, scale == null ? PD.zoom : scale); };

	/* ---------- history: JSON snapshots of the page list and every annotation ---------- */
	PD.hist = new M.History(80);
	PD.snapshot = function () { return JSON.stringify({ pages: PD.doc ? PD.doc.pages.map(function (p) { return { id: p.id, src: p.src, index: p.index, blank: !!p.blank, W: p.W, H: p.H, x0: p.x0, y0: p.y0, rot0: p.rot0, rot: p.rot, annots: p.annots }; }) : [], bms: PD.doc && PD.doc.bms || [] }); };
	PD.commit = function () { if (!PD.doc) return; PD.dirty = true; if (PD.hist.push(PD.snapshot())) PD.emit("history"); PD.status(); };
	function restore(snap) {
		if (!snap || !PD.doc) return; var d = JSON.parse(snap), selId = PD.sel && PD.sel.id;
		PD.doc.pages = d.pages.map(function (q) { var p = Object.assign({}, q); p.proxy = q.blank ? null : PD.doc.srcs[q.src].proxies[q.index]; return p; });
		PD.sel = null; if (selId) PD.doc.pages.forEach(function (p) { p.annots.forEach(function (a) { if (a.id === selId) PD.sel = { page: p.id, id: a.id }; }); });
		PD.doc.bms = d.bms || []; PD.dirty = true; PD.layout(); PD.emit("history"); PD.status();
	}
	PD.restore = restore;
	PD.undo = function () { var s = PD.hist.undo(); if (s) restore(s); }; PD.redo = function () { var s = PD.hist.redo(); if (s) restore(s); };

	/* ---------- text measuring with the real PDF font metrics (so the editor wraps exactly as the export will) ---------- */
	var FONTS = { sans: ["Helvetica", "Helvetica-Bold", "Helvetica-Oblique", "Helvetica-BoldOblique"], serif: ["Times-Roman", "Times-Bold", "Times-Italic", "Times-BoldItalic"], mono: ["Courier", "Courier-Bold", "Courier-Oblique", "Courier-BoldOblique"] };
	var CSSF = { sans: 'Helvetica, Arial, "Liberation Sans", sans-serif', serif: '"Times New Roman", Times, "Liberation Serif", serif', mono: '"Courier New", Courier, "Liberation Mono", monospace' };
	PD.fontName = function (a) { return FONTS[a.font || "sans"][(a.bold ? 1 : 0) + (a.italic ? 2 : 0)]; };
	PD.cssFont = function (a, px) { return (a.italic ? "italic " : "") + (a.bold ? "bold " : "") + px + "px " + CSSF[a.font || "sans"]; };
	var mctx = document.createElement("canvas").getContext("2d");
	PD.measure = function (a, str) { mctx.font = PD.cssFont(a, 100); return mctx.measureText(str).width / 100 * (a.size || 12); };   // widths of the standard fonts match their system look-alikes closely; the export wraps with the same function
	PD.layoutText = function (a) {
		var raster = !M.winAnsiOk(a.text || ""), inner = Math.max(8, a.w - M.PAD * 2); a.raster = raster; a.lines = M.wrapLines(a.text || "", inner, function (s) { return PD.measure(a, s); });
		var h = M.textHeight(a.lines.length, a.size, a.lh); a.y = a.y + a.h - h; a.h = h; return a;   // grows downward: the top edge stays put
	};

	/* ---------- painting annotations (also used to flatten pages) ---------- */
	function poly(ctx, vp, pts) { ctx.beginPath(); pts.forEach(function (p, i) { var v = vp.toView(p[0], p[1]); if (i) ctx.lineTo(v[0], v[1]); else ctx.moveTo(v[0], v[1]); }); ctx.closePath(); }
	function corners(a) { return [[a.x, a.y], [a.x + a.w, a.y], [a.x + a.w, a.y + a.h], [a.x, a.y + a.h]]; }
	PD.image = function (id) { var r = PD.images[id]; if (!r) return null; if (!r.el) { r.el = new Image(); r.el.onload = function () { PD.emit("imgload"); }; r.el.src = r.data; } return r.el.complete && r.el.naturalWidth ? r.el : null; };
	PD.stampPath = function (kind) { return kind === "check" ? [[0.08, 0.55], [0.38, 0.88], [0.94, 0.12]] : kind === "cross" ? null : null; };
	PD.paintAnnot = function (ctx, vp, a, state) {
		if (a.pg && state && state.dark) { var d = {}; for (var kk in a) d[kk] = a[kk]; ["fill", "color", "bg", "stroke"].forEach(function (f) { if (d[f]) d[f] = M.darkCol(d[f]); }); a = d; }
		var s = vp.scale; ctx.save(); ctx.lineCap = "round"; ctx.lineJoin = "round";
		switch (a.t) {
			case "pen": ctx.globalAlpha = a.alpha || 1; ctx.strokeStyle = a.color; ctx.lineWidth = Math.max(0.5, vp.len(a.width)); ctx.beginPath(); a.pts.forEach(function (p, i) { var v = vp.toView(p[0], p[1]); if (i) ctx.lineTo(v[0], v[1]); else ctx.moveTo(v[0], v[1]); }); if (a.pts.length === 1) { var v0 = vp.toView(a.pts[0][0], a.pts[0][1]); ctx.lineTo(v0[0] + 0.01, v0[1]); } ctx.stroke(); break;
			case "rect": ctx.globalAlpha = a.alpha || 1; poly(ctx, vp, corners(a)); if (a.fill) { ctx.fillStyle = a.fill; ctx.fill(); } if (a.stroke && a.sw > 0) { ctx.strokeStyle = a.stroke; ctx.lineWidth = vp.len(a.sw); ctx.lineJoin = "miter"; ctx.stroke(); } break;
			case "ellipse": ctx.globalAlpha = a.alpha || 1; { var c = vp.toView(a.x + a.w / 2, a.y + a.h / 2), q = vp.rot % 180 === 90; ctx.translate(c[0], c[1]); ctx.beginPath(); ctx.ellipse(0, 0, Math.max(0.5, (q ? a.h : a.w) / 2 * s), Math.max(0.5, (q ? a.w : a.h) / 2 * s), 0, 0, Math.PI * 2); } ctx.setTransform ? 0 : 0; if (a.fill) { ctx.fillStyle = a.fill; ctx.fill(); } if (a.stroke && a.sw > 0) { ctx.strokeStyle = a.stroke; ctx.lineWidth = vp.len(a.sw); ctx.stroke(); } break;
			case "line": case "arrow": {
				ctx.strokeStyle = a.color; ctx.lineWidth = vp.len(a.sw); var p1 = vp.toView(a.x1, a.y1), p2 = vp.toView(a.x2, a.y2); ctx.beginPath(); ctx.moveTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]); ctx.stroke();
				if (a.t === "arrow") { var ang = Math.atan2(a.y2 - a.y1, a.x2 - a.x1), L = Math.max(8, a.sw * 4); [Math.PI - 0.45, Math.PI + 0.45].forEach(function (d) { var q2 = vp.toView(a.x2 + Math.cos(ang + d) * L, a.y2 + Math.sin(ang + d) * L); ctx.beginPath(); ctx.moveTo(p2[0], p2[1]); ctx.lineTo(q2[0], q2[1]); ctx.stroke(); }); }
				break; }
			case "text": paintText(ctx, vp, a, state); break;
			case "img": { var im = PD.image(a.img); var o = vp.toView(a.x, a.y + a.h); ctx.translate(o[0], o[1]); ctx.rotate(vp.rot * Math.PI / 180); if (im) ctx.drawImage(im, 0, 0, a.w * s, a.h * s); else { ctx.fillStyle = "#ddd"; ctx.fillRect(0, 0, a.w * s, a.h * s); } break; }
			case "stamp": { ctx.strokeStyle = a.color; ctx.fillStyle = a.color; ctx.lineWidth = Math.max(1, a.w * s * 0.13); var P = function (u, v) { return vp.toView(a.x + u * a.w, a.y + (1 - v) * a.h); };
				if (a.kind === "check") { var pts = [[0.1, 0.55], [0.38, 0.85], [0.92, 0.15]].map(function (p) { return P(p[0], p[1]); }); ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); ctx.lineTo(pts[1][0], pts[1][1]); ctx.lineTo(pts[2][0], pts[2][1]); ctx.stroke(); }
				else if (a.kind === "cross") { var A = P(0.15, 0.15), B = P(0.85, 0.85), C = P(0.85, 0.15), D = P(0.15, 0.85); ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.moveTo(C[0], C[1]); ctx.lineTo(D[0], D[1]); ctx.stroke(); }
				else { var Cc = P(0.5, 0.5); ctx.beginPath(); ctx.arc(Cc[0], Cc[1], a.w * s * 0.36, 0, Math.PI * 2); ctx.fill(); } break; }
			case "field": paintField(ctx, vp, a); break;
			case "note": { var n0 = vp.toView(a.x, a.y), r = vp.len(9); ctx.fillStyle = a.color || "#ffd54f"; ctx.strokeStyle = "#8a6d00"; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(n0[0] + r, n0[1] - r, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.fillStyle = "#5d4a00"; ctx.fillRect(n0[0] + r * 0.5, n0[1] - r * 1.3, r, r * 0.16); ctx.fillRect(n0[0] + r * 0.5, n0[1] - r * 0.95, r, r * 0.16); ctx.fillRect(n0[0] + r * 0.5, n0[1] - r * 0.6, r * 0.65, r * 0.16); break; }
		}
		ctx.restore();
	};
	// a box for someone else to sign / fill: light blue fill, dashed border, caption above it
	function paintField(ctx, vp, a) {
		var c = corners(a).map(function (q) { return vp.toView(q[0], q[1]); }), xs = c.map(function (q) { return q[0]; }), ys = c.map(function (q) { return q[1]; }), x0 = Math.min.apply(null, xs), y0 = Math.min.apply(null, ys), w = Math.max.apply(null, xs) - x0, h = Math.max.apply(null, ys) - y0, s = vp.scale;
		ctx.fillStyle = "rgba(26,115,232,0.10)"; ctx.fillRect(x0, y0, w, h); ctx.strokeStyle = "#1a73e8"; ctx.lineWidth = Math.max(1, 1 * s); ctx.setLineDash([4 * s, 3 * s]); ctx.strokeRect(x0, y0, w, h); ctx.setLineDash([]);
		var fs = Math.max(6, 7.5 * s); ctx.font = "600 " + fs + "px Helvetica, Arial, sans-serif"; ctx.fillStyle = "#1a73e8"; ctx.textBaseline = "bottom"; ctx.fillText(M.fieldCaption(a) + (a.req !== false ? " *" : ""), x0, y0 - 2 * s);
		if (a.kind === "sig" || a.kind === "initials") { var ly = y0 + h * 0.74; ctx.beginPath(); ctx.moveTo(x0 + h * 0.45, ly); ctx.lineTo(x0 + w - 6 * s, ly); ctx.lineWidth = Math.max(0.8, 0.8 * s); ctx.stroke(); if (a.kind === "sig") { ctx.font = Math.max(7, h * 0.32) + "px Helvetica, Arial, sans-serif"; ctx.textBaseline = "alphabetic"; ctx.fillText("✕", x0 + h * 0.12, ly - 2 * s); } }
	}
	function paintText(ctx, vp, a, state) {
		var s = vp.scale, origin = vp.toView(a.x, a.y + a.h);
		if (a.bg) { ctx.save(); poly(ctx, vp, corners(a)); ctx.fillStyle = a.bg; ctx.fill(); ctx.restore(); }
		if (!(a.lines && a.lines.length)) return;
		if (a.raster) { var cv = PD.rasterText(a, Math.max(2, s * 2)); ctx.translate(origin[0], origin[1]); ctx.rotate(vp.rot * Math.PI / 180); ctx.drawImage(cv, 0, 0, a.w * s, a.h * s); return; }
		ctx.translate(origin[0], origin[1]); ctx.rotate(vp.rot * Math.PI / 180); ctx.fillStyle = a.color; ctx.font = PD.cssFont(a, a.size * s); ctx.textBaseline = "alphabetic";
		a.lines.forEach(function (line, i) { var w = PD.measure(a, line), dx = a.align === "center" ? (a.w - w) / 2 : a.align === "right" ? a.w - M.PAD - w : M.PAD; ctx.fillText(line, dx * s, (M.PAD + M.ASCENT * a.size + i * a.size * (a.lh || M.LINE_H)) * s); });
	}
	// text with characters the standard PDF fonts cannot show (Cyrillic, Greek, CJK...) is drawn to a picture, in the editor and in the file alike
	PD.rasterText = function (a, k) {
		var cv = document.createElement("canvas"); cv.width = Math.ceil(a.w * k); cv.height = Math.ceil(a.h * k); var c = cv.getContext("2d"); c.fillStyle = a.color; c.font = PD.cssFont(a, a.size * k).replace(CSSF[a.font || "sans"], CSSF[a.font || "sans"] + ', "Noto Sans", "Segoe UI", sans-serif'); c.textBaseline = "alphabetic";
		a.lines.forEach(function (line, i) { var w = c.measureText(line).width / k, dx = a.align === "center" ? (a.w - w) / 2 : a.align === "right" ? a.w - M.PAD - w : M.PAD; c.fillText(line, dx * k, (M.PAD + M.ASCENT * a.size + i * a.size * (a.lh || M.LINE_H)) * k); }); return cv;
	};
	PD.paintAll = function (ctx, vp, annots, state) { annots.forEach(function (a) { if (a.formKey && a.t !== "img" && state && state.skipForm) return; PD.paintAnnot(ctx, vp, a, state); }); };

	/* ---------- the pages on screen ---------- */
	PD.pageEl = function (p) { return V.pages.querySelector('.pd-page[data-id="' + p.id + '"]'); };
	PD.fitWidth = function () { var v = V.el, p = PD.doc && PD.doc.pages[Math.max(0, PD.cur)]; if (!p || !v.clientWidth) return; var q = (p.rot0 + p.rot) % 180 === 90, w = q ? p.H : p.W; return Math.max(0.2, Math.min(4, (v.clientWidth - 40) / w)); };
	// zoom about a point (the middle of the view, or the mouse for Ctrl+wheel): remember which page is under it and where on that page,
	// then put the same spot back under the same point. (Scaling scrollTop by the zoom ratio drifted pages away: the gaps between pages
	// do not grow with the zoom, so in a long PDF every zoom step jumped further.)
	PD.maxZoom = function () { return M.maxZoom(PD.doc ? PD.doc.pages.reduce(function (h, p) { return h + ((p.rot0 + p.rot) % 180 === 90 ? p.W : p.H); }, 0) : 0); };
	PD.setZoom = function (z, at) {
		z = Math.max(0.2, Math.min(PD.maxZoom(), z)); if (Math.abs(z - PD.zoom) < 0.001) return; var v = V.el, vr = v.getBoundingClientRect();
		var ax = at && at.x != null ? at.x - vr.left : v.clientWidth / 2, ay = at && at.y != null ? at.y - vr.top : v.clientHeight / 2;
		var kids = V.pages.children, hit = null, fx = 0.5, fy = 0, best = Infinity;
		for (var i = 0; i < kids.length; i++) { var r = kids[i].getBoundingClientRect(), y = vr.top + ay; var dy = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0; if (dy < best) { best = dy; hit = kids[i]; fy = r.height ? (y - r.top) / r.height : 0; fx = r.width ? (vr.left + ax - r.left) / r.width : 0.5; if (!dy) break; } else if (r.top > y) break; }
		var id = hit && hit.dataset.id; PD.zoom = z; PD.layout(false, true);
		var el = id && V.pages.querySelector('.pd-page[data-id="' + id + '"]');
		if (el) { var r2 = el.getBoundingClientRect(), vr2 = v.getBoundingClientRect(); v.scrollTop += (r2.top + fy * r2.height) - (vr2.top + ay); v.scrollLeft += (r2.left + fx * r2.width) - (vr2.left + ax); }
		details(); zoomText();
	};
	function zoomText() { if (V === A) $("pd-zoom").textContent = Math.round(V.zoom * 100) + "%"; PD.emit("pane", V); } PD.zoomText = zoomText;
	PD.on("active", zoomText);
	/* zoomOnly = only this pane changed (its zoom); else every pane is laid out again */
	PD.layout = function (fresh, zoomOnly) {
		var d = PD.doc; $("pd-empty").hidden = !!d; $("pd").classList.toggle("pd-nodoc", !d); if (!d) { PD.dropViews(); return; }
		if (zoomOnly) layPane(); else PD.eachPane(function () { if (fresh) PD.cur = 0; PD.cur = Math.max(0, Math.min(PD.cur, d.pages.length - 1)); layPane(fresh); });
		PD.inPane(A, function () { PD.emit("layout"); });
	};
	function layPane(fresh) {
		var v = V, d = PD.doc, pagesEl = v.pages; if (fresh) { PD.zoom = 1; PD.zoom = PD.fitWidth() || 1; zoomText(); }
		if (v.io) v.io.disconnect(); v.io = new IntersectionObserver(function (es) { if (v.dead) return; PD.inPane(v, function () { es.forEach(function (e) { var p = PD.page(e.target.dataset.id), s; if (p) { s = st(p); if (e.isIntersecting) { s._vis = true; sizeOverlay(p, true); clearTimeout(s._rt); s._rt = setTimeout(function () { if (!v.dead) PD.inPane(v, function () { renderPage(p); detail(p); }); }, 60); } else { s._vis = false; dropDetail(p); clearTimeout(s._rt); if (v.tasks[p.id]) { try { v.tasks[p.id].cancel(); } catch (x) {} delete v.tasks[p.id]; } } } }); trimPages(); }); }, { root: v.el, rootMargin: PD.panes.length > 1 ? "350px 0px" : "700px 0px" });
		var existing = {}; [].forEach.call(pagesEl.children, function (el) { existing[el.dataset.id] = el; }); var frag = document.createDocumentFragment();
		d.pages.forEach(function (p, i) {
			var vp = PD.vp(p), el = existing[p.id]; delete existing[p.id];
			if (!el) { delete v.st[p.id]; el = document.createElement("div"); el.className = "pd-page"; el.dataset.id = p.id; el.innerHTML = '<canvas class="pd-c"></canvas><canvas class="pd-o" tabindex="-1"></canvas><span class="pd-pagenum"></span>'; }
			el.style.width = Math.round(vp.width) + "px"; el.style.height = Math.round(vp.height) + "px"; el.querySelector(".pd-pagenum").textContent = i + 1; el.classList.toggle("is-cur", i === PD.cur);
			if (st(p)._rkey !== zkey(p)) st(p)._rendered = false; frag.appendChild(el); v.io.observe(el);
		});
		pagesEl.innerHTML = ""; pagesEl.appendChild(frag); d.pages.forEach(function (p) { sizeCanvas(p); paintOverlay(p); });
		for (var gone in existing) delete v.st[gone];
		var vw = v.el, ex = vw.scrollWidth - vw.clientWidth; if (PD.fitMode && ex > 0 && vw.scrollLeft === 0) vw.scrollLeft = ex / 2;   // a wider (landscape) page elsewhere in the PDF: keep the fitted pages in view
	}
	/* Zoomed in far, a whole page no longer fits in a canvas (browsers stop at 16,384 px a side, phones much earlier): the page keeps one picture of at
	   most PAGE_PX pixels, and the part in view gets its own sharp pair of canvases on top (.pd-dc = the page, .pd-do = what was added), redrawn on scrolling. */
	var PAGE_PX = window.matchMedia && matchMedia("(pointer: coarse)").matches ? 10e6 : 24e6;
	function pageK(p) { var vp = PD.vp(p); return M.pageScale(vp.width, vp.height, dpr(), PAGE_PX); }   // canvas pixels per screen pixel of the whole-page picture
	function zkey(p) { return (PD.zoom * pageK(p)).toFixed(3) + "|" + (p.rot0 + p.rot); }
	function dropDetail(p) { var s = st(p); if (s._dt) { try { s._dt.cancel(); } catch (e) {} s._dt = null; } s._dr = null; var el = PD.pageEl(p); if (el) [].forEach.call(el.querySelectorAll(".pd-dc,.pd-do"), function (c) { c.width = c.height = 0; c.remove(); }); }
	function detail(p) {
		var pn = V, s = st(p), el = PD.pageEl(p); if (!el) return; if (!s._vis || pageK(p) >= dpr()) { if (s._dr) dropDetail(p); return; }
		var v = V.el.getBoundingClientRect(), r = el.getBoundingClientRect(), k = dpr(), see = M.viewPart([v.left - r.left, v.top - r.top, v.right - r.left, v.bottom - r.top], r.width, r.height, 0, k);
		if (!see) return dropDetail(p); var o = s._dr, key = PD.zoom.toFixed(4) + "|" + (p.rot0 + p.rot) + "|" + k;
		if (o && o.key === key && o.x <= see.x && o.y <= see.y && o.x + o.w >= see.x + see.w && o.y + o.h >= see.y + see.h) return;
		if (o && o.key !== key) { dropDetail(p); }
		var g = s._dr = M.viewPart([v.left - r.left, v.top - r.top, v.right - r.left, v.bottom - r.top], r.width, r.height, 0.15, k); g.key = key;
		function put(cv) { cv.style.left = g.x + "px"; cv.style.top = g.y + "px"; cv.style.width = g.w + "px"; cv.style.height = g.h + "px"; }
		var top = el.querySelector(".pd-do"); if (!top) { top = document.createElement("canvas"); top.className = "pd-do"; el.querySelector(".pd-o").after(top); }
		top.width = Math.round(g.w * k); top.height = Math.round(g.h * k); put(top); paintOverlay(p);
		if (s._dt) { try { s._dt.cancel(); } catch (e) {} s._dt = null; } if (p.blank) return;
		var off = document.createElement("canvas"); off.className = "pd-dc"; off.width = top.width; off.height = top.height; var ctx = off.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, off.width, off.height);
		var task = s._dt = p.proxy.render({ canvasContext: ctx, viewport: p.proxy.getViewport({ scale: PD.zoom * k, rotation: (p.rot0 + p.rot) % 360, offsetX: -g.x * k, offsetY: -g.y * k }) });
		task.promise.then(function () { if (pn.dead || s._dt !== task) return; PD.inPane(pn, function () { s._dt = null; if (s._dr !== g || PD.pageEl(p) !== el) return; var old = el.querySelector(".pd-dc"); put(off); el.querySelector(".pd-c").after(off); if (old) { old.width = old.height = 0; old.remove(); } PD.emit("detail", p); }); },
			function (e) { if (!(e && e.name === "RenderingCancelledException")) console.error(e); });
	}
	function details() { if (PD.doc) PD.doc.pages.forEach(function (p) { var s = V.st[p.id]; if (s && (s._vis || s._dr)) detail(p); }); }
	PD.detailSoon = function () { var v = V; if (!v.detT) v.detT = setTimeout(function () { v.detT = 0; if (!v.dead) PD.inPane(v, details); }, 50); };
	// only pages near the view get real canvas memory: a 1,000-page book at 200% would otherwise ask for many GB
	function sizeCanvas(p) { var el = PD.pageEl(p); if (!el) return; var vp = PD.vp(p); [".pd-c", ".pd-o"].forEach(function (s) { var c = el.querySelector(s); c.style.width = Math.round(vp.width) + "px"; c.style.height = Math.round(vp.height) + "px"; }); if (st(p)._dr && st(p)._dr.key.indexOf(PD.zoom.toFixed(4) + "|" + (p.rot0 + p.rot) + "|") !== 0) dropDetail(p); sizeOverlay(p); }
	function sizeOverlay(p, paint) { var el = PD.pageEl(p); if (!el) return; var c = el.querySelector(".pd-o"); if (!st(p)._vis) { if (c.width) { c.width = 0; c.height = 0; } return; } var vp = PD.vp(p), k = dpr(), far = pageK(p) < k, w = far ? 1 : Math.round(vp.width * k), h = far ? 1 : Math.round(vp.height * k); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; if (paint) paintOverlay(p); } }
	var KEEP = 8;   // drawn pages kept off screen, newest first
	function trimPages() {
		if (!PD.doc) { V.drawn = []; return; } V.drawn = V.drawn.filter(function (p) { return PD.doc.pages.indexOf(p) >= 0; }); PD.doc.pages.forEach(function (p) { if (st(p)._rendered && V.drawn.indexOf(p) < 0) V.drawn.unshift(p); }); var off = V.drawn.filter(function (p) { return !st(p)._vis; });
		off.slice(0, Math.max(0, off.length - (PD.panes.length > 1 ? 4 : KEEP))).forEach(function (p) { var el = PD.pageEl(p); if (V.tasks[p.id]) { try { V.tasks[p.id].cancel(); } catch (e) {} } if (el) { var c = el.querySelector(".pd-c"); c.width = 0; c.height = 0; sizeOverlay(p); } st(p)._rendered = false; V.drawn.splice(V.drawn.indexOf(p), 1); });
	}
	async function renderPage(p, ahead) {
		var pn = V, el = PD.pageEl(p); if (!el || !(st(p)._vis || ahead)) return; var key = zkey(p); if (st(p)._rendered && st(p)._rkey === key) return; var cv = el.querySelector(".pd-c"), k = pageK(p), vp = PD.vp(p);
		if (V.tasks[p.id]) { try { V.tasks[p.id].cancel(); } catch (e) {} }
		var w = Math.round(vp.width * k), h = Math.round(vp.height * k), off = document.createElement("canvas"); off.width = w; off.height = h; var ctx = off.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h);
		if (!p.blank) {
			try { var pv = p.proxy.getViewport({ scale: PD.zoom * k, rotation: (p.rot0 + p.rot) % 360 }), task = p.proxy.render({ canvasContext: ctx, viewport: pv }); V.tasks[p.id] = task; await task.promise; }
			catch (e) { if (e && e.name === "RenderingCancelledException") return; console.error(e); }
		}
		if (pn.dead) return; return PD.inPane(pn, function () {
		if (!PD.doc || PD.pageEl(p) !== el || zkey(p) !== key) return; vp = PD.vp(p); cv.width = w; cv.height = h; cv.style.width = Math.round(vp.width) + "px"; cv.style.height = Math.round(vp.height) + "px"; cv.getContext("2d").drawImage(off, 0, 0); st(p)._rendered = true; st(p)._rkey = key; var di = V.drawn.indexOf(p); if (di >= 0) V.drawn.splice(di, 1); V.drawn.push(p); sizeOverlay(p); paintOverlay(p); trimPages(); PD.emit("rendered", p); });
	}
	PD.renderPage = renderPage;
	/* reading ahead: once the pages in view are drawn, the next two (and the one before) are drawn too while the worker is idle,
	   so turning the page is instant. Some PDFs (book scans re-saved with a dozen fonts per page) take pdf.js seconds per page. */
	var aheadT, aheadRun = 0;
	function readAhead() {
		if (V !== A) return;   // only in the pane you are using
		clearTimeout(aheadT); aheadT = setTimeout(async function () {
			if (!PD.doc) return; var run = ++aheadRun, i0 = PD.cur, list = [i0 + 1, i0 + 2, i0 - 1, i0 + 3];
			if (PD.doc.pages.some(function (p) { return st(p)._vis && !st(p)._rendered && !p.blank; })) return;   // pages in view come first
			for (var j = 0; j < list.length; j++) { var p = PD.doc.pages[list[j]]; if (run !== aheadRun || !PD.doc) return; if (!p || p.blank || (st(p)._rendered && st(p)._rkey === zkey(p))) continue; await renderPage(p, true); }
		}, 250);
	}
	PD.on("rendered", readAhead); PD.on("cur", readAhead);
	// the page's own colour near a point, for the whiteout under edited text
	// pixels of the page's own picture (the PDF's real colours, whatever the Dark pages view shows) in a PDF-space box:
	// ring = points just outside the box (the paper round it), else a grid inside it
	function pagePixels(p, x, y, w, h, ring) {
		var el = PD.pageEl(p); if (!el || !st(p)._rendered) return []; var cv = el.querySelector(".pd-c"); if (!cv || !cv.width) return []; var vp = PD.vp(p), k = cv.width / vp.width, a = vp.toView(x, y), b = vp.toView(x + w, y + h), ctx = cv.getContext("2d"),
			L = Math.min(a[0], b[0]), R = Math.max(a[0], b[0]), T = Math.min(a[1], b[1]), B = Math.max(a[1], b[1]), pts = [], i, j;
		if (ring) { var o = 3; for (i = 0; i <= 8; i++) { var px = L - o + (R - L + 2 * o) * i / 8; pts.push([px, T - o], [px, B + o]); } for (i = 1; i < 4; i++) { var py = T + (B - T) * i / 4; pts.push([L - o, py], [R + o, py]); } }
		else { var nx = Math.max(4, Math.min(80, Math.round((R - L) * k / 2))), ny = Math.max(3, Math.min(20, Math.round((B - T) * k / 2))); for (i = 0; i < nx; i++) for (j = 0; j < ny; j++) pts.push([L + (R - L) * (i + 0.5) / nx, T + (B - T) * (j + 0.5) / ny]); }
		var out = []; pts.forEach(function (q) { var X = Math.round(q[0] * k), Y = Math.round(q[1] * k); if (X < 0 || Y < 0 || X >= cv.width || Y >= cv.height) return; try { out.push(Array.prototype.slice.call(ctx.getImageData(X, Y, 1, 1).data)); } catch (e) {} }); return out;
	}
	PD.sampleColor = function (p, x, y, w, h) { return M.paperOf(pagePixels(p, x, y, w, h, true)) || "#ffffff"; };
	// the colour of the text inside a box (null when nothing stands out from the paper)
	PD.sampleInk = function (p, x, y, w, h, paper) { return M.inkOf(pagePixels(p, x, y, w, h, false), paper); };
	PD.darkPages = function () { var r = document.getElementById("pd"); return !!(r && r.classList.contains("pd-darkpg")); };
	// how an annotation's colour shows on screen: patches that stand in for the page (pg) follow the Dark pages view
	PD.showCol = function (a, col) { return col && a && a.pg && PD.darkPages() ? M.darkCol(col) : col; };
	PD.selAnnot = function () { if (!PD.sel || !PD.doc) return null; var p = PD.page(PD.sel.page); if (!p) return null; for (var i = 0; i < p.annots.length; i++) if (p.annots[i].id === PD.sel.id) return p.annots[i]; return null; };
	// corner handles of the selected annotation in view pixels: { name: [px, py] }
	PD.handles = function (p, a, vp) {
		if (!a) return null; if (a.t === "line" || a.t === "arrow") return { p1: vp.toView(a.x1, a.y1), p2: vp.toView(a.x2, a.y2) };
		if (a.t === "pen" || a.t === "note" || a.t === "stamp" && false) return null; if (a.t === "note") return null;
		return { sw: vp.toView(a.x, a.y), se: vp.toView(a.x + a.w, a.y), ne: vp.toView(a.x + a.w, a.y + a.h), nw: vp.toView(a.x, a.y + a.h) };
	};
	// on a touch screen a round move handle sits under the selected item (above it near the page bottom), so even a tiny text can be dragged
	PD.gripPos = function (p, a, vp) {
		if (!a || !PD.touchUI) return null; var b = M.bbox(a), pts = [[b.x, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h], [b.x + b.w, b.y]].map(function (q) { return vp.toView(q[0], q[1]); }),
			xs = pts.map(function (q) { return q[0]; }), ys = pts.map(function (q) { return q[1]; }), cx = (Math.min.apply(null, xs) + Math.max.apply(null, xs)) / 2, bot = Math.max.apply(null, ys) + 30, top = Math.min.apply(null, ys) - 30;
		return [Math.max(18, Math.min(vp.width - 18, cx)), bot + 18 <= vp.height ? bot : top - 18 >= 0 ? top : Math.min(vp.height - 18, bot)];
	};
	function paintGrip(ctx, g) {
		ctx.save(); ctx.fillStyle = "#2f80ff"; ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(g[0], g[1], 15, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
		ctx.lineWidth = 1.8; ctx.lineCap = "round"; [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) { var ex = g[0] + d[0] * 9, ey = g[1] + d[1] * 9; ctx.beginPath(); ctx.moveTo(g[0] - d[0] * 9, g[1] - d[1] * 9); ctx.lineTo(ex, ey); ctx.moveTo(ex, ey); ctx.lineTo(ex - d[0] * 3 - d[1] * 3, ey - d[1] * 3 - d[0] * 3); ctx.moveTo(ex, ey); ctx.lineTo(ex - d[0] * 3 + d[1] * 3, ey - d[1] * 3 + d[0] * 3); ctx.stroke(); });
		ctx.restore();
	}
	function paintOverlay(p) {
		var el = PD.pageEl(p); if (!el) return; var cv = el.querySelector(".pd-o"), g = null; if (!cv.width) return; if (pageK(p) < dpr()) { g = st(p)._dr; cv = el.querySelector(".pd-do"); if (!g || !cv) return; }
		var k = cv.width / (parseFloat(cv.style.width) || 1) || dpr(), ctx = cv.getContext("2d"), vp = PD.vp(p);
		ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); ctx.setTransform(k, 0, 0, k, g ? -g.x * k : 0, g ? -g.y * k : 0);
		var st = { skipForm: PD.tool === "form", dark: PD.darkPages() }; PD.paintAll(ctx, vp, p.annots, st); if (p._live) PD.paintAnnot(ctx, vp, p._live, st);
		var a = PD.sel && PD.sel.page === p.id ? PD.selAnnot() : null;
		if (a && !p._hideSel) {
			ctx.save(); ctx.strokeStyle = "#2f80ff"; ctx.fillStyle = "#fff"; ctx.lineWidth = 1.5; ctx.setLineDash([5, 4]);
			var b = M.bbox(a), pts = [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]].map(function (q) { return vp.toView(q[0], q[1]); }); ctx.beginPath(); pts.forEach(function (q, i) { if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); ctx.closePath(); ctx.stroke(); ctx.setLineDash([]);
			var hs = PD.handles(p, a, vp), hz = PD.touchUI ? 8 : 5; if (hs) Object.keys(hs).forEach(function (n) { ctx.beginPath(); ctx.rect(hs[n][0] - hz, hs[n][1] - hz, hz * 2, hz * 2); ctx.fill(); ctx.stroke(); }); ctx.restore();
			var gp = PD.gripPos(p, a, vp); if (gp) paintGrip(ctx, gp);
			if (a.t === "note" && a.text) { var o = vp.toView(a.x + 20, a.y); ctx.save(); ctx.font = "12px sans-serif"; var tw = Math.min(220, ctx.measureText(a.text).width + 14); ctx.fillStyle = "#fff8d6"; ctx.strokeStyle = "#8a6d00"; ctx.fillRect(o[0], o[1] - 40, tw, 26); ctx.strokeRect(o[0], o[1] - 40, tw, 26); ctx.fillStyle = "#333"; ctx.fillText(a.text.slice(0, 40) + (a.text.length > 40 ? "..." : ""), o[0] + 7, o[1] - 23); ctx.restore(); }
		}
	}
	PD.paintOverlay = PD.repaint = function (p) { PD.eachPane(function () { if (p) paintOverlay(p); else if (PD.doc) PD.doc.pages.forEach(paintOverlay); }); };   // in every pane: what is drawn in one shows in the others at once
	PD.isDrawn = function (p) { return !!st(p)._rendered; };
	PD.on("imgload", function () { PD.repaint(); });
	PD.zoomTo = function (z) { PD.setZoom(z); };
	/* the current page = the one at the middle of the view */
	PD.trackCurrent = function () {
		if (!PD.doc) return; var v = V.el, mid = v.getBoundingClientRect().top + v.clientHeight / 2, best = PD.cur, bd = 1e9;
		[].forEach.call(V.pages.children, function (el, i) { var r = el.getBoundingClientRect(), d = Math.abs((r.top + r.bottom) / 2 - mid); if (r.top <= mid && r.bottom >= mid) { bd = -1; best = i; } else if (bd >= 0 && d < bd) { bd = d; best = i; } });
		if (best !== PD.cur) { PD.cur = best; PD.curMoved(); }
	};
	PD.curMoved = function () { [].forEach.call(V.pages.children, function (el, i) { el.classList.toggle("is-cur", i === V.cur); }); PD.emit("pane", V); if (V === A) PD.emit("cur"); };
	// a far jump goes straight there (a smooth scroll past hundreds of pages started drawing each of them)
	PD.goPage = function (i) { var el = V.pages.children[i]; if (el) { V.el.scrollTo({ top: el.offsetTop, behavior: Math.abs(i - PD.cur) > 3 ? "auto" : "smooth" }); PD.cur = i; PD.curMoved(); } };

	/* ---------- annotation helpers ---------- */
	PD.addAnnot = function (p, a, noSelect) { a.id = a.id || M.newId("a"); p.annots.push(a); if (!noSelect) PD.sel = { page: p.id, id: a.id }; PD.repaint(p); return a; };
	PD.removeSel = function () { var a = PD.selAnnot(); if (!a) return; var p = PD.page(PD.sel.page); p.annots = p.annots.filter(function (x) { return x.id !== a.id; }); PD.sel = null; PD.repaint(p); PD.commit(); PD.emit("sel"); };
	PD.select = function (p, a) { var old = PD.sel && PD.page(PD.sel.page); PD.sel = a ? { page: p.id, id: a.id } : null; if (old) PD.repaint(old); if (p) PD.repaint(p); PD.emit("sel"); };

	/* ---------- dialogs ---------- */
	PD.dialog = function (html, onClose) { var m = $("pd-modal"), d = $("pd-dlg"); d.innerHTML = html; m.hidden = false; PD._onClose = onClose || null; };
	PD.closeDialog = function () { var m = $("pd-modal"); m.hidden = true; $("pd-dlg").innerHTML = ""; if (PD._onClose) { var f = PD._onClose; PD._onClose = null; f(); } };
	$("pd-modal").addEventListener("mousedown", function (e) { if (e.target === this && !PD.noBackdropClose) PD.closeDialog(); });
	window.addEventListener("beforeunload", function (e) { if (!window.__mesCloudLeaving && (PD.anyDirty ? PD.anyDirty() : PD.dirty)) { e.preventDefault(); e.returnValue = ""; } });
})();

/* MES PDF Editor: tools, option bar, pointer handling, text editing, page list. Uses PD (core.js). */
(function () {
	"use strict";
	var PD = window.PD, M = PD.M, $ = PD.$, P = PD.S.prefs;
	var def = { text: { font: "sans", size: 14, bold: false, italic: false, color: "#111111", align: "left", bg: "" }, draw: { color: "#1a56db", width: 2 }, hl: { color: "#ffeb3b", mode: "box" }, shape: { kind: "rect", stroke: "#e53935", sw: 2, fill: "" }, cover: { mode: "paper" }, stamp: { kind: "check", color: "#1b8a3a", size: 24, fmt: "us" }, note: { color: "#ffd54f" }, field: { mode: "mine", kind: "sig", who: "", req: true, fmt: "us" }, when: { what: "date", fmt: "long", c24: false } };
	Object.keys(def).forEach(function (k) { P[k] = Object.assign({}, def[k], P[k] || {}); });
	var COLORS = ["#111111", "#e53935", "#1a56db", "#1b8a3a", "#f59e0b", "#8e24aa"], HL = ["#ffeb3b", "#76ff03", "#ff80ab", "#40c4ff", "#ffab40"];
	var TOOLS = [
		{ id: "select", name: "Select", icon: "↖", key: "v", hint: "Click an item to select it. Drag to move, drag a corner to resize, press Delete to remove. Drag over the page's own text (or double-click a word) to copy or highlight it." },
		{ id: "text", name: "Text", icon: "T", key: "t", hint: "Click the page where the text should start, then type." },
		{ id: "edittext", name: "Edit text", icon: "✎", key: "e", hint: "Click existing text to change its paragraph." },
		{ id: "draw", name: "Draw", icon: "✏", key: "p", hint: "Draw freehand with a mouse, finger or pen." },
		{ id: "highlight", name: "Highlight", icon: "▨", key: "h", hint: "Drag over the text to highlight." },
		{ id: "shapes", name: "Shapes", icon: "▭", key: "s", hint: "Drag to draw. Hold Shift for a square, circle or straight angle." },
		{ id: "cover", name: "Cover", icon: "▮", key: "w", hint: "Drag a box over what you want to hide. Use Black to redact." },
		{ id: "sign", name: "Sign", icon: "✍", key: "g", hint: "Pick your signature and click where it goes, or choose \"Boxes for others\" to place signature, initials, name and date boxes for someone else to fill." },
		{ id: "stamp", name: "Stamps", icon: "✔", key: "k", hint: "Click to place a check mark, cross, dot or today's date." },
		{ id: "form", name: "Fill form", icon: "\u2611", key: "r", hint: "Type into the fields of a fillable PDF form. Use the Text tool for forms with no fields." },
		{ id: "note", name: "Comment", icon: "≡", key: "n", hint: "Click to add a comment note." },
		{ id: "image", name: "Image", icon: "▣", key: "i", hint: "Choose a picture, then click where it goes." }
	];
	var byId = {}; TOOLS.forEach(function (t) { byId[t.id] = t; }); PD.TOOLS = TOOLS;
	function savePrefs() { PD.saveS(); }

	/* ---------- the tool column ---------- */
	function buildTools() {
		$("pd-tools").innerHTML = TOOLS.map(function (t) { return '<button type="button" class="pd-tool" data-t="' + t.id + '" aria-pressed="false" title="' + t.name + " (" + t.key.toUpperCase() + ")" + '"><span class="pd-ti">' + t.icon + "</span><span>" + t.name + "</span></button>"; }).join("");
		$("pd-tools").addEventListener("click", function (e) { var b = e.target.closest(".pd-tool"); if (b) PD.setTool(b.dataset.t); });
	}
	PD.setTool = function (id) {
		if (!byId[id]) return; endEdit(); PD.tool = id; PD.armed = null; [].forEach.call($("pd-tools").children, function (b) { b.setAttribute("aria-pressed", String(b.dataset.t === id)); });
		if (id !== "select" && PD.sel) { var p = PD.page(PD.sel.page); PD.sel = null; if (p) PD.repaint(p); }
		if (id === "edittext") preloadLines(); if (PD.formRefresh) PD.formRefresh(); PD.hint(byId[id].hint); $("pd-split").style.cursor = id === "select" ? "default" : id === "text" || id === "edittext" ? "text" : "crosshair"; buildOpts();
	};

	/* ---------- option bar: bound either to the tool's preferences or to the selected annotation ---------- */
	function el(html) { var d = document.createElement("div"); d.innerHTML = html; return d.firstElementChild; }
	function swatches(label, colors, get, set, any) {
		var w = el('<label>' + label + ' <span class="pd-sw"></span></label>'), box = w.querySelector(".pd-sw");
		function draw() { box.innerHTML = ""; colors.forEach(function (c) { var b = el('<button type="button" aria-label="' + c + '" aria-pressed="' + (get() === c) + '" style="background:' + c + '"></button>'); b.onclick = function () { set(c, true); draw(); }; box.appendChild(b); });
			if (any) { var inp = el('<input type="color" value="' + (/^#[0-9a-f]{6}$/i.test(get()) ? get() : "#000000") + '" aria-label="Any colour">'); inp.addEventListener("input", function () { set(inp.value, false); }); inp.addEventListener("change", function () { set(inp.value, true); draw(); }); box.appendChild(inp); } }
		draw(); return w;
	}
	function range(label, min, max, step, get, set, unit) {
		var w = el('<label>' + label + ' <input type="range" min="' + min + '" max="' + max + '" step="' + step + '" value="' + get() + '"><span class="pd-dim">' + get() + (unit || "") + "</span></label>"), inp = w.querySelector("input"), out = w.querySelector("span");
		inp.addEventListener("input", function () { out.textContent = inp.value + (unit || ""); set(+inp.value, false); }); inp.addEventListener("change", function () { set(+inp.value, true); }); return w;
	}
	function select(label, opts, get, set) {
		var w = el("<label>" + label + " <select>" + opts.map(function (o) { return '<option value="' + o[0] + '"' + (String(get()) === String(o[0]) ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + "</select></label>"); w.querySelector("select").addEventListener("change", function () { set(this.value, true); }); return w;
	}
	function seg(label, opts, get, set) {
		var w = el((label ? "<label>" + label + " " : "<span>") + '<span class="pd-seg"></span>' + (label ? "</label>" : "</span>")), box = w.querySelector(".pd-seg");
		function draw() { box.innerHTML = ""; opts.forEach(function (o) { var b = el('<button type="button" aria-pressed="' + (String(get()) === String(o[0])) + '" title="' + (o[2] || "") + '">' + o[1] + "</button>"); b.onclick = function () { set(o[0], true); draw(); }; box.appendChild(b); }); } draw(); return w;
	}
	function toggle(label, get, set) { var w = el('<button type="button" class="pd-ib pd-ib--txt" aria-pressed="' + !!get() + '">' + label + "</button>"); w.onclick = function () { var v = !(w.getAttribute("aria-pressed") === "true"); w.setAttribute("aria-pressed", String(v)); set(v, true); }; return w; }
	function button(label, fn, primary) { var b = el('<button type="button" class="pd-btn' + (primary ? " pd-btn--primary" : "") + '">' + label + "</button>"); b.onclick = fn; return b; }
	// writes a value either to the selected annotation (live repaint + commit on change) or to the tool's prefs
	function binder(target, key, annot, afterSet) {
		return function (v, fin) { target[key] = v; if (annot) { var p = PD.page(PD.sel.page); if (annot.t === "text") PD.layoutText(annot); if (afterSet) afterSet(annot); PD.repaint(p); if (editing && editing.a === annot) { placeTa(editing.p, annot); if (editing.isNew && PD.tool === "text" && key in P.text) { P.text[key] = v; savePrefs(); } } if (fin) PD.commit(); } else savePrefs(); };
	}
	function textControls(t, annot) {
		var b = function (k) { return binder(t, k, annot); }, out = [];
		out.push(select("Font", [["sans", "Sans"], ["serif", "Serif"], ["mono", "Mono"]], function () { return t.font; }, b("font")));
		out.push(el('<label>Size <input type="number" min="4" max="200" step="1" value="' + t.size + '" style="width:4.2em"></label>')); out[out.length - 1].querySelector("input").addEventListener("input", function () { var v = Math.max(4, Math.min(200, +this.value || 12)); b("size")(v, false); }); out[out.length - 1].querySelector("input").addEventListener("change", function () { b("size")(Math.max(4, Math.min(200, +this.value || 12)), true); });
		out.push(toggle("<b>B</b>", function () { return t.bold; }, b("bold"))); out.push(toggle("<i>I</i>", function () { return t.italic; }, b("italic")));
		out.push(seg("", [["left", "≡L"], ["center", "≡C"], ["right", "≡R"]], function () { return t.align; }, b("align")));
		out.push(swatches("Colour", COLORS, function () { return t.color; }, b("color"), true));
		out.push(select("Background", [["", "None"], ["#ffffff", "White"], ["#fff59d", "Yellow"]], function () { return t.bg || ""; }, function (v, f) { b("bg")(v || null, f); }));
		return out;
	}
	// boxes for other people to sign / fill (become real PDF form fields on download)
	function fieldControls(f, annot) {
		var out = [], b = function (k) { return binder(f, k, annot); };
		out.push(seg("", M.FIELD_KINDS.map(function (k) { return [k[0], k[1]]; }), function () { return f.kind; }, function (v, fin) { f.kind = v; if (annot) { var d = M.fieldSize(v); if (annot.h < d[1] * 0.6 || annot.h > d[1] * 1.8) { var top = annot.y + annot.h; annot.w = d[0]; annot.h = d[1]; annot.y = top - d[1]; } } b("kind")(v, fin); buildOpts(); }));
		var w = el('<label>Signer <input type="text" maxlength="30" placeholder="e.g. Tenant" style="width:8em" value="' + M.esc(f.who || "") + '"></label>'), inp = w.querySelector("input");
		inp.addEventListener("input", function () { b("who")(inp.value.slice(0, 30), false); }); inp.addEventListener("change", function () { b("who")(inp.value.slice(0, 30), true); }); out.push(w);
		if (f.kind === "date") out.push(select("Format", M.DATE_FMTS.map(function (d) { return [d[0], d[1]]; }), function () { return f.fmt || "us"; }, b("fmt")));
		out.push(toggle("Required", function () { return f.req !== false; }, function (v) { b("req")(v, true); }));
		return out;
	}
	function fieldDown(c) {
		c.e.preventDefault(); var f = P.field, d = M.fieldSize(f.kind), W = Math.min(d[0], c.p.W * 0.9), a = { t: "field", kind: f.kind, who: f.who || "", req: f.req !== false, fmt: f.fmt || "us", x: c.x - W / 2, y: c.y - d[1] / 2, w: W, h: d[1] };
		a.x = Math.max(c.p.x0, Math.min(c.p.x0 + c.p.W - W, a.x)); a.y = Math.max(c.p.y0, Math.min(c.p.y0 + c.p.H - d[1] - 10, a.y)); PD.addAnnot(c.p, a, true); PD.commit();
		PD.toast(M.fieldLabel(a) + " box added. Click again for another, or use Select to move or resize it.", 3000);
	}
	// on a phone the options row only shows when it has options, so selecting something would push the pages down under the finger: scroll by the same amount
	function buildOpts() { var vs = PD.panes.map(function (v) { return [v.el, v.el.getBoundingClientRect().top]; }); buildOpts0(); if (!PD.doc) return; vs.forEach(function (v) { var d = v[0].getBoundingClientRect().top - v[1]; if (d) v[0].scrollTop += d; }); if (editing) replace(); }
	function buildOpts0() {
		var o = $("pd-opts"); o.innerHTML = ""; var add = function (x) { if (Array.isArray(x)) x.forEach(add); else if (x) o.appendChild(x); };
		var a = PD.tool === "select" || (editing && editing.kind === "text") ? PD.selAnnot() : null, t = PD.tool;
		if (a) {
			add(el('<span class="pd-note">Selected: ' + ({ text: "text", pen: "drawing", rect: "box", ellipse: "ellipse", line: "line", arrow: "arrow", img: "picture", stamp: "stamp", note: "comment", field: "box for others" }[a.t] || a.t) + "</span>"));
			if (a.t === "text") { add(textControls(a, a)); add(whenControls()); if (!editing) add(button("✎ Edit text", function () { editText(PD.page(PD.sel.page), a); }, true)); }
			else if (a.t === "pen") { add(swatches("Colour", a.alpha ? HL : COLORS, function () { return a.color; }, binder(a, "color", a), !a.alpha)); add(range("Width", 1, a.alpha ? 40 : 14, 1, function () { return a.width; }, binder(a, "width", a), " pt")); }
			else if (a.t === "rect" || a.t === "ellipse") { add(swatches("Line", COLORS, function () { return a.stroke || "#e53935"; }, binder(a, "stroke", a), true)); add(range("Width", 0, 12, 1, function () { return a.sw || 0; }, binder(a, "sw", a), " pt")); add(swatches("Fill", ["#ffffff", "#000000", "#ffeb3b"], function () { return a.fill || ""; }, binder(a, "fill", a), true)); add(button("No fill", function () { binder(a, "fill", a)(null, true); buildOpts(); })); }
			else if (a.t === "line" || a.t === "arrow") { add(swatches("Colour", COLORS, function () { return a.color; }, binder(a, "color", a), true)); add(range("Width", 1, 12, 1, function () { return a.sw; }, binder(a, "sw", a), " pt")); }
			else if (a.t === "stamp") { add(swatches("Colour", COLORS, function () { return a.color; }, binder(a, "color", a), true)); }
			else if (a.t === "note") { add(button("Edit comment", function () { editNote(PD.page(PD.sel.page), a); })); }
			else if (a.t === "field") { add(fieldControls(a, a)); }
			if (editing) return; add(button("Duplicate", function () { duplicateSel(); })); add(button("Copy", function () { PD.copySel(); })); add(button("To front", function () { PD.orderSel(true); })); add(button("Delete", function () { PD.removeSel(); })); return;
		}
		if (t === "select") { add(el('<span class="pd-note">' + (PD.touchUI ? "Tap an item to select it, drag it (or its round handle) to move it, tap a selected text to type in it." : "Click an item to select it. Its options appear here.") + '</span>')); return; }
		if (t === "text") { add(textControls(P.text, null)); add(whenControls()); if (PD.armed && PD.armed.kind === "when") add(el('<span class="pd-note pd-warn">Click on the page where the date should go.</span>')); }
		else if (t === "form") add(el('<span class="pd-note">Click a highlighted field and type. Check boxes and drop-downs work too. What you fill in is saved into the PDF when you download it.</span>'));
		else if (t === "edittext") add(el('<span class="pd-note">Click existing text. Its paragraph is covered with a patch in the paper colour and an editable box in the same colour and spacing takes its place, wrapping inside its column.</span>'));
		else if (t === "draw") { add(swatches("Colour", COLORS, function () { return P.draw.color; }, binder(P.draw, "color"), true)); add(range("Width", 1, 14, 1, function () { return P.draw.width; }, binder(P.draw, "width"), " pt")); }
		else if (t === "highlight") { add(seg("", [["box", "Box"], ["free", "Freehand"]], function () { return P.hl.mode; }, binder(P.hl, "mode"))); add(swatches("Colour", HL, function () { return P.hl.color; }, binder(P.hl, "color"), true)); }
		else if (t === "shapes") { add(seg("", [["rect", "Rectangle"], ["ellipse", "Ellipse"], ["line", "Line"], ["arrow", "Arrow"]], function () { return P.shape.kind; }, binder(P.shape, "kind"))); add(swatches("Line", COLORS, function () { return P.shape.stroke; }, binder(P.shape, "stroke"), true)); add(range("Width", 1, 12, 1, function () { return P.shape.sw; }, binder(P.shape, "sw"), " pt")); add(select("Fill", [["", "None"], ["#ffffff", "White"], ["#ffeb3b", "Yellow"], ["#000000", "Black"]], function () { return P.shape.fill || ""; }, function (v, f) { binder(P.shape, "fill")(v || "", f); })); }
		else if (t === "cover") { add(seg("", [["paper", "Match paper"], ["white", "White"], ["black", "Black (redact)"]], function () { return P.cover.mode; }, binder(P.cover, "mode"))); add(el('<span class="pd-note">A cover hides what is under it on screen. To remove the hidden text for good, turn on <b>Flatten pages</b> when you download.</span>')); }
		else if (t === "sign") { add(seg("", [["mine", "✍ My signature"], ["others", "▭ Boxes for others"]], function () { return P.field.mode; }, function (v) { P.field.mode = v; savePrefs(); PD.armed = null; buildOpts(); }));
			if (P.field.mode === "others") { add(fieldControls(P.field, null)); add(el('<span class="pd-note">Click the page to place the box. In the downloaded PDF it is a real fillable field: signers can sign it in Acrobat, Preview or here with Fill form.</span>')); }
			else { PD.signOptions(o, add, button); add(whenControls()); if (PD.armed && PD.armed.kind === "when") add(el('<span class="pd-note pd-warn">Click on the page where the date should go.</span>')); } }
		else if (t === "stamp") { add(seg("", [["check", "✔ Check"], ["cross", "✘ Cross"], ["dot", "● Dot"], ["date", "Date"]], function () { return P.stamp.kind; }, binder(P.stamp, "kind"))); add(swatches("Colour", COLORS, function () { return P.stamp.color; }, binder(P.stamp, "color"), true)); add(range("Size", 10, 80, 2, function () { return P.stamp.size; }, binder(P.stamp, "size"), " pt")); add(select("Date format", M.WHEN_FMTS.map(function (f) { return [f, dateText(f)]; }), function () { return P.stamp.fmt; }, binder(P.stamp, "fmt"))); }
		else if (t === "note") { add(swatches("Colour", ["#ffd54f", "#a5d6a7", "#90caf9", "#f48fb1"], function () { return P.note.color; }, binder(P.note, "color"), false)); add(el('<span class="pd-note">Comments are saved as real PDF comment notes, readable in other PDF viewers.</span>')); }
		else if (t === "image") { add(button("Choose a picture...", function () { $("pd-imgfile").click(); }, true)); add(PD.armed && PD.armed.kind === "img" ? el('<span class="pd-note">Now click where it should go.</span>') : null); }
	}
	PD.buildOpts = buildOpts; PD.on("sel", buildOpts);

	/* ---------- pointer interaction ---------- */
	var drag = null;
	function ctxOf(e) {
		var pe = e.target.closest && e.target.closest(".pd-page"); if (!pe) return null; var p = PD.page(pe.dataset.id); if (!p) return null; var vp = PD.vp(p), r = pe.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top, pt = vp.toPdf(px, py);
		return { p: p, vp: vp, px: px, py: py, x: pt[0], y: pt[1], e: e, tol: (PD.touchUI ? 12 : 5) / PD.zoom, pe: pe };
	}
	function toPdfFrom(c, e) { var r = c.pe.getBoundingClientRect(), pt = c.vp.toPdf(e.clientX - r.left, e.clientY - r.top); return pt; }
	function setCur(p) { var i = PD.doc.pages.indexOf(p); if (i >= 0 && i !== PD.cur) { PD.cur = i; PD.curMoved(); } }
	/* Touch (2026-12-02): the page scrolls with a finger (.pd-o has touch-action pan-x pan-y, and in Select the text layer is on top), so
	   a drag that must not scroll (move, resize, draw, shapes) cancels the touch's scrolling in touchstart (blockTouch), and tap tools
	   (Text, Edit text, Comment, Stamps, Image, Sign) act when the finger lifts without having moved, so swiping still scrolls. */
	var tap = null, blockTouch = false, eatTouchEnd = false, TAP_TOOLS = { text: 1, edittext: 1, note: 1, stamp: 1, image: 1, sign: 1 };
	PD.touchUI = !!(window.matchMedia && matchMedia("(pointer: coarse)").matches);
	function runTap(tl, c) { if (tl === "text") return textDown(c); if (tl === "edittext") return editTextDown(c); if (tl === "note") return noteDown(c); if (tl === "stamp") return stampDown(c); if (tl === "image") return imageDown(c); if (tl === "sign") return signDown(c); }
	function onDown(e) {
		if (!PD.doc || drag || e.button > 0 || (e.pointerType === "mouse" && e.button !== 0)) return; var fing = e.pointerType !== "mouse";
		if (fing !== PD.touchUI) { PD.touchUI = fing; if (PD.sel && PD.page(PD.sel.page)) PD.repaint(PD.page(PD.sel.page)); }
		blockTouch = false; tap = null; var c = ctxOf(e); if (!c) { if (!$("pd-textedit").hidden) { endEdit(); return; } if (PD.tool === "select" && PD.sel && e.target.matches(".pd-view, .pd-pages")) PD.select(null, null); return; }
		var ended = false; if (!$("pd-textedit").hidden) { endEdit(); ended = true; }
		setCur(c.p); var tl = PD.tool;
		if (tl === "select") return selectDown(c);
		if (TAP_TOOLS[tl]) { if (fing) { if (!ended) tap = { c: c, id: e.pointerId, x: e.clientX, y: e.clientY, tl: tl }; return; } return runTap(tl, c); }
		if (tl === "draw" || (tl === "highlight" && P.hl.mode === "free")) { var hl = tl === "highlight"; drag = { kind: "pen", c: c, live: { t: "pen", pts: [[c.x, c.y]], color: hl ? P.hl.color : P.draw.color, width: hl ? 14 : P.draw.width, alpha: hl ? 0.38 : undefined } }; c.p._live = drag.live; PD.repaint(c.p); }
		else if (tl === "highlight" || tl === "cover" || tl === "shapes") { drag = { kind: "shape", c: c, x0: c.x, y0: c.y, live: null }; }
		else return;
		blockTouch = true; try { c.pe.setPointerCapture(e.pointerId); } catch (x) {} e.preventDefault();
	}
	function shapeFrom(d, x, y, shift) {
		var tl = PD.tool, x0 = d.x0, y0 = d.y0;
		if (tl === "shapes" && (P.shape.kind === "line" || P.shape.kind === "arrow")) { if (shift) { var ang = Math.round(Math.atan2(y - y0, x - x0) / (Math.PI / 4)) * Math.PI / 4, L = Math.hypot(x - x0, y - y0); x = x0 + Math.cos(ang) * L; y = y0 + Math.sin(ang) * L; } return { t: P.shape.kind, x1: x0, y1: y0, x2: x, y2: y, color: P.shape.stroke, sw: P.shape.sw }; }
		if (shift && tl === "shapes") { var s = Math.max(Math.abs(x - x0), Math.abs(y - y0)); x = x0 + (x >= x0 ? s : -s); y = y0 + (y >= y0 ? s : -s); }
		var a = { x: Math.min(x0, x), y: Math.min(y0, y), w: Math.abs(x - x0), h: Math.abs(y - y0) };
		if (tl === "highlight") return Object.assign({ t: "rect", fill: P.hl.color, stroke: null, sw: 0, alpha: 0.38 }, a);
		if (tl === "cover") return Object.assign({ t: "rect", fill: P.cover.mode === "black" ? "#000000" : P.cover.mode === "white" ? "#ffffff" : (d.paper || "#ffffff"), stroke: null, sw: 0 }, a);
		return Object.assign({ t: P.shape.kind, stroke: P.shape.stroke, sw: P.shape.sw, fill: P.shape.fill || null }, a);
	}
	function onMove(e) {
		if (tap && e.pointerId === tap.id && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 10) tap = null;
		if (!drag) return; var c = drag.c, pt = toPdfFrom(c, e);
		if (drag.kind === "pen") { var l = drag.live, last = l.pts[l.pts.length - 1]; if (Math.hypot(pt[0] - last[0], pt[1] - last[1]) > 0.6 / PD.zoom) { l.pts.push(pt); PD.repaint(c.p); } }
		else if (drag.kind === "shape") { if (drag.paper == null && PD.tool === "cover") drag.paper = PD.sampleColor(c.p, Math.min(drag.x0, pt[0]), Math.min(drag.y0, pt[1]), Math.abs(pt[0] - drag.x0), Math.abs(pt[1] - drag.y0)); drag.live = shapeFrom(drag, pt[0], pt[1], e.shiftKey); if (drag.paper && P.cover.mode === "paper" && PD.tool === "cover") { drag.live.fill = PD.sampleColor(c.p, drag.live.x, drag.live.y, drag.live.w, drag.live.h); drag.live.pg = 1; } c.p._live = drag.live; PD.repaint(c.p); }
		else if (drag.kind === "move") { var dx = pt[0] - drag.last[0], dy = pt[1] - drag.last[1]; if (!drag.moved && Math.hypot(dx, dy) < 1.5 / PD.zoom) return; drag.moved = true; drag.last = pt; M.move(drag.a, dx, dy); keepOn(c.p, drag.a); PD.repaint(c.p); }
		else if (drag.kind === "resize") { resizeTo(drag, pt, e.shiftKey); PD.repaint(c.p); drag.moved = true; }
		e.preventDefault();
	}
	function onUp(e) {
		if (tap && e.pointerId === tap.id) { var tp = tap; tap = null; eatTouchEnd = true; runTap(tp.tl, tp.c); return; }
		if (!drag) return; var d = drag; drag = null; var c = d.c, p = c.p;
		if (d.kind === "pen") { p._live = null; var pts = M.smooth(M.simplify(d.live.pts, 0.25), 1); if (d.live.pts.length > 1 || true) { d.live.pts = d.live.pts.length < 3 ? d.live.pts : pts; PD.addAnnot(p, d.live, true); PD.commit(); } }
		else if (d.kind === "shape") { p._live = null; var a = d.live; if (a && ((a.w != null && a.w > 3 && a.h > 3) || (a.x2 != null && Math.hypot(a.x2 - a.x1, a.y2 - a.y1) > 4))) { PD.addAnnot(p, a, PD.tool !== "shapes"); if (PD.tool === "shapes") { PD.setTool("select"); PD.select(p, a); } PD.commit(); } else PD.repaint(p); }
		else if (d.moved) { PD.commit(); PD.repaint(p); buildOpts(); }
		else if (d.kind === "move" && d.wasSel && PD.tool === "select") { if (d.a.t === "text") { eatTouchEnd = true; editText(p, d.a); } else if (d.a.t === "note") { eatTouchEnd = true; editNote(p, d.a); } }
	}
	document.addEventListener("pointermove", onMove); document.addEventListener("pointerup", onUp); document.addEventListener("pointercancel", function () { tap = null; if (drag) { var p = drag.c.p; p._live = null; drag = null; PD.repaint(p); } });
	function bindPointer() { var v = $("pd-split"); v.addEventListener("pointerdown", onDown);
		v.addEventListener("touchstart", function (e) { if (blockTouch) e.preventDefault(); }, { passive: false });
		v.addEventListener("touchmove", function (e) { if (drag) e.preventDefault(); }, { passive: false });
		v.addEventListener("touchend", function (e) { blockTouch = false; if (eatTouchEnd) { eatTouchEnd = false; e.preventDefault(); } }, { passive: false }); v.addEventListener("dblclick", function (e) { if (PD.tool !== "select") return; var c = ctxOf(e); if (!c) return; var a = M.pick(c.p.annots, c.x, c.y, c.tol); if (a && a.t === "text") { PD.select(c.p, a); editText(c.p, a); } else if (a && a.t === "note") { PD.select(c.p, a); editNote(c.p, a); } }); }

	// a dragged item can go past the page edge but never right off it (it could not be found again)
	function keepOn(p, a) { var b = M.bbox(a), m = Math.min(20, b.w / 2, b.h / 2 + 4), dx = 0, dy = 0; if (b.x + b.w < p.x0 + m) dx = p.x0 + m - b.x - b.w; else if (b.x > p.x0 + p.W - m) dx = p.x0 + p.W - m - b.x; if (b.y + b.h < p.y0 + m) dy = p.y0 + m - b.y - b.h; else if (b.y > p.y0 + p.H - m) dy = p.y0 + p.H - m - b.y; if (dx || dy) M.move(a, dx, dy); }
	/* ----- select / move / resize ----- */
	function selectDown(c) {
		var sel = PD.sel && PD.sel.page === c.p.id ? PD.selAnnot() : null;
		if (sel) { var hs = PD.handles(c.p, sel, c.vp), hr = PD.touchUI ? (hs && hs.se && M.hit(sel, c.x, c.y, 0.01) ? Math.min(10, 0.25 * Math.min(Math.abs(hs.se[0] - hs.nw[0]) || 99, Math.abs(hs.se[1] - hs.nw[1]) || 99)) : 24) : 11; /* a finger inside a small box moves it; the big handle zone is only outside the box */ if (hs) { var hit = null, hd = 1e9; Object.keys(hs).forEach(function (n) { var dd = Math.hypot(hs[n][0] - c.px, hs[n][1] - c.py); if (dd <= hr && dd < hd) { hd = dd; hit = n; } }); if (hit) { drag = { kind: "resize", c: c, a: sel, corner: hit, top: sel.y + (sel.h || 0) }; blockTouch = true; c.pe.setPointerCapture(c.e.pointerId); c.e.preventDefault(); return; } }
			var g = PD.gripPos(c.p, sel, c.vp); if (g && Math.hypot(g[0] - c.px, g[1] - c.py) <= 26) { drag = { kind: "move", c: c, a: sel, last: [c.x, c.y], moved: false }; blockTouch = true; c.pe.setPointerCapture(c.e.pointerId); c.e.preventDefault(); return; } }
		var a = M.pick(c.p.annots, c.x, c.y, c.tol);
		if (a) { var was = a === sel; PD.select(c.p, a); drag = { kind: "move", c: c, a: a, last: [c.x, c.y], moved: false, wasSel: was }; blockTouch = true; c.pe.setPointerCapture(c.e.pointerId); c.e.preventDefault(); }
		else PD.select(null, null);
	}
	function resizeTo(d, pt, shift) {
		var a = d.a;
		if (a.t === "line" || a.t === "arrow") { if (d.corner === "p1") { a.x1 = pt[0]; a.y1 = pt[1]; } else { a.x2 = pt[0]; a.y2 = pt[1]; } return; }
		if (a.t === "text") { var top = d.top, tmp = { x: a.x, y: a.y, w: a.w, h: a.h }; M.resizeBox(tmp, d.corner, pt[0], pt[1], false); a.x = tmp.x; a.w = Math.max(30, tmp.w); a.y = top - a.h; PD.layoutText(a); return; }
		M.resizeBox(a, d.corner, pt[0], pt[1], a.t === "img" || a.t === "stamp" || !!shift);
	}

	/* ----- text ----- */
	PD.makeText = function (p, x, top, props, text) {
		var a = Object.assign({ t: "text", x: x, w: 220, text: text || "", size: 14, font: "sans", bold: false, italic: false, color: "#111111", align: "left", bg: null }, props); a.h = M.textHeight(1, a.size, a.lh); a.y = top - a.h; var vb = p.W; if (a.x + a.w > p.x0 + p.W) a.x = Math.max(p.x0 + 4, p.x0 + p.W - a.w - 4); PD.layoutText(a); return a;
	};
	function textDown(c) { if (PD.armed && PD.armed.kind === "when") return whenDown(c); var hit = M.pick(c.p.annots, c.x, c.y, c.tol); if (hit && hit.t === "text") { c.e.preventDefault(); return editText(c.p, hit); } var t = P.text, a = PD.makeText(c.p, c.x, c.y, { size: t.size, font: t.font, bold: t.bold, italic: t.italic, color: t.color, align: t.align, bg: t.bg || null }); PD.addAnnot(c.p, a); c.e.preventDefault(); editText(c.p, a, true); }
	var editing = null, ta = null, tebar = null, tew = null;
	/* the box you type in sits over the text. Below 16px it is drawn at 16px and scaled down (iOS zooms the page when a smaller field gets focus). */
	function placeTa(p, a) {
		var pe = PD.pageEl(p); if (!pe) return; var r = pe.getBoundingClientRect(), vp = PD.vp(p), o = vp.toView(a.x, a.y + a.h), s = PD.zoom, fs = a.size * s, f = fs < 16 ? 16 / fs : 1;
		ta.style.left = (r.left + o[0]) + "px"; ta.style.top = (r.top + o[1]) + "px"; ta.style.width = (a.w * s * f) + "px"; ta.style.height = (a.h * s * f) + "px";
		ta.style.transformOrigin = "0 0"; ta.style.transform = "rotate(" + vp.rot + "deg)" + (f > 1 ? " scale(" + (1 / f) + ")" : ""); ta.style.font = PD.cssFont(a, fs * f); ta.style.lineHeight = ((a.lh || M.LINE_H) * fs * f) + "px"; ta.style.padding = (M.PAD * s * f) + "px"; ta.style.borderWidth = Math.max(1, Math.round(2 * f)) + "px"; ta.style.color = PD.showCol(a, a.color); ta.style.textAlign = a.align || "left"; ta.style.boxSizing = "border-box"; ta.style.background = PD.showCol(a, a.bg || a.pgBg) || "rgba(255,255,255,0.96)";
		placeBar();
	}
	// the little bar under the box: drag ✥ to move the text, ↔ on the right edge for the width, Done, delete
	function buildBar() {
		if (tebar) return; var host = ta.parentNode;
		tebar = el('<div class="pd-tebar" hidden><button type="button" class="pd-tegrip" data-a="move" title="Drag to move the text" aria-label="Drag to move the text">✥ Move</button><button type="button" data-a="done" title="Done (Ctrl+Enter)">✓ Done</button><button type="button" data-a="del" title="Delete this text" aria-label="Delete this text">🗑</button></div>');
		tew = el('<div class="pd-tewidth" hidden title="Drag to make the text box wider or narrower" aria-hidden="true"></div>'); host.appendChild(tebar); host.appendChild(tew);
		tebar.addEventListener("pointerdown", function (e) { e.preventDefault(); var b = e.target.closest("button"); if (b && b.dataset.a === "move") dragFrom(e, b, "move"); });   // preventDefault keeps the keyboard up
		tebar.addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b || !editing) return; if (b.dataset.a === "done") endEdit(); else if (b.dataset.a === "del") { ta.value = ""; endEdit(); } });
		tew.addEventListener("pointerdown", function (e) { e.preventDefault(); dragFrom(e, tew, "width"); });
	}
	function dragFrom(e, elx, kind) {
		if (!editing) return; var ed = editing, p = ed.p, a = ed.a, pe = PD.pageEl(p), vp = PD.vp(p), r0 = pe.getBoundingClientRect(), last = vp.toPdf(e.clientX - r0.left, e.clientY - r0.top), x0 = e.clientX, w0 = a.w, moved = false;
		try { elx.setPointerCapture(e.pointerId); } catch (x) {}
		function mv(ev) {
			if (editing !== ed) return up(); var r = pe.getBoundingClientRect();
			if (kind === "move") { var pt = vp.toPdf(ev.clientX - r.left, ev.clientY - r.top); M.move(a, pt[0] - last[0], pt[1] - last[1]); last = pt; keepOn(p, a); }
			else { a.w = Math.max(30, Math.min(p.x0 + p.W - a.x, w0 + (ev.clientX - x0) / PD.zoom)); PD.layoutText(a); }
			moved = true; placeTa(p, a); PD.repaint(p); ev.preventDefault();
		}
		function up() { elx.removeEventListener("pointermove", mv); elx.removeEventListener("pointerup", up); elx.removeEventListener("pointercancel", up); if (moved && editing === ed && !ed.isNew) ed.moved = true; }
		elx.addEventListener("pointermove", mv); elx.addEventListener("pointerup", up); elx.addEventListener("pointercancel", up);
	}
	function placeBar() {
		if (!tebar || !editing) return; var isText = editing.kind === "text"; tebar.hidden = false; tebar.classList.toggle("is-note", !isText);
		var r = ta.getBoundingClientRect(), vv = window.visualViewport, vt = vv ? vv.offsetTop : 0, vh = vv ? vv.offsetTop + vv.height : window.innerHeight, vw = window.innerWidth, bh = tebar.offsetHeight || 40, bw = tebar.offsetWidth || 200;
		var hb = isText ? Math.max(r.bottom, r.top + r.height / 2 + 22) : r.bottom, ht = isText ? Math.min(r.top, r.top + r.height / 2 - 22) : r.top, x = r.left, y;   // clear of the width handle
		if (hb + 6 + bh <= vh - 4) y = hb + 6; else if (ht - bh - 6 >= vt + 4) y = ht - bh - 6;
		else { y = r.top + r.height / 2 - bh / 2; x = r.right + (isText ? 28 : 8); if (x + bw > vw - 4) x = r.left - bw - 8; if (x < 4) x = vw - bw - 4; }   // phone sideways with the keyboard up: beside the box
		tebar.style.left = Math.max(4, Math.min(vw - bw - 4, x)) + "px"; tebar.style.top = Math.max(vt + 4, Math.min(vh - bh - 4, y)) + "px";
		var rot = PD.vp(editing.p).rot; tew.hidden = !isText || rot % 360 !== 0; if (!tew.hidden) { tew.style.left = (r.right - 9) + "px"; tew.style.top = (r.top + r.height / 2 - 22) + "px"; }
	}
	function hideBar() { if (tebar) tebar.hidden = true; if (tew) tew.hidden = true; }
	function replace() { if (!editing) return; if (editing.kind === "text") placeTa(editing.p, editing.a); else placeNote(editing.p, editing.a); }
	// keep the box where the text is when the page scrolls or the phone keyboard opens, and scroll it above the keyboard
	function keepVisible() {
		if (!editing) return; var v = PD.view(), vr = v.getBoundingClientRect(), r = ta.getBoundingClientRect(), vv = window.visualViewport, bottom = Math.min(vr.bottom, vv ? vv.offsetTop + vv.height : window.innerHeight) - ((tebar && tebar.offsetHeight) || 40) - 12, top = Math.max(vr.top, vv ? vv.offsetTop : 0) + 8;
		if (r.bottom > bottom && r.top - (r.bottom - bottom) >= top) v.scrollTop += r.bottom - bottom; else if (r.top < top) v.scrollTop -= top - r.top; replace();
	}
	PD.on("scroll", function () { if (editing && PD.pane() === PD.active()) replace(); });
	window.addEventListener("scroll", function () { if (editing) replace(); }, { passive: true }); window.addEventListener("resize", function () { if (editing) setTimeout(keepVisible, 60); });
	if (window.visualViewport) { visualViewport.addEventListener("resize", function () { if (editing) setTimeout(keepVisible, 60); }); visualViewport.addEventListener("scroll", function () { if (editing) replace(); }); }
	function editText(p, a, isNew) {
		endEdit(); ta = $("pd-textedit"); buildBar(); editing = { p: p, a: a, isNew: !!isNew, before: a.text, kind: "text" }; ta.hidden = false; ta.value = a.text; p._hideSel = true; ta.className = "pd-textedit"; PD.sel = { page: p.id, id: a.id }; placeTa(p, a); ta.focus({ preventScroll: true }); ta.setSelectionRange(ta.value.length, ta.value.length);
		ta.oninput = function () { a.text = ta.value; PD.layoutText(a); placeTa(p, a); PD.repaint(p); };
		ta.onkeydown = function (e) { if (e.key === "Escape") { e.preventDefault(); endEdit(); } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); endEdit(); } e.stopPropagation(); };
		PD.repaint(p); PD.emit("sel"); setTimeout(keepVisible, 350);
	}
	function placeNote(p, a) { var pe = PD.pageEl(p), r = pe.getBoundingClientRect(), vp = PD.vp(p), o = vp.toView(a.x + 22, a.y); ta.style.left = Math.max(4, Math.min(window.innerWidth - 250, r.left + o[0])) + "px"; ta.style.top = Math.max(4, r.top + o[1] - 60) + "px"; placeBar(); }
	function editNote(p, a) {
		endEdit(); ta = $("pd-textedit"); buildBar(); editing = { p: p, a: a, isNew: !a.text, before: a.text || "", kind: "note" }; ta.hidden = false; ta.value = a.text || ""; ta.className = "pd-textedit";
		ta.style.width = "240px"; ta.style.height = "90px"; ta.style.transform = "none"; ta.style.font = "16px/1.3 sans-serif"; ta.style.lineHeight = ""; ta.style.borderWidth = ""; ta.style.padding = "6px"; ta.style.color = "#333"; ta.style.background = "#fff8d6"; ta.style.textAlign = "left"; placeNote(p, a);
		ta.focus({ preventScroll: true }); ta.oninput = function () { a.text = ta.value; }; ta.onkeydown = function (e) { if (e.key === "Escape") { e.preventDefault(); endEdit(); } e.stopPropagation(); }; setTimeout(keepVisible, 350);
	}
	function endEdit() {
		if (!editing) { if (ta) ta.hidden = true; hideBar(); return; } var e = editing, p = e.p, a = e.a; editing = null; ta.hidden = true; hideBar(); ta.oninput = ta.onkeydown = null; p._hideSel = false;
		if (e.kind === "text") { a.text = ta.value; if (!a.text.trim()) { p.annots = p.annots.filter(function (x) { return x !== a; }); if (PD.sel && PD.sel.id === a.id) PD.sel = null; if (!e.isNew) PD.commit(); else if (e.cover) { PD.commit(); } } else { PD.layoutText(a); if (e.isNew || a.text !== e.before || e.moved) PD.commit(); } }
		else { a.text = ta.value; if (!a.text.trim() && e.isNew) { p.annots = p.annots.filter(function (x) { return x !== a; }); PD.sel = null; } else if (a.text !== e.before) PD.commit(); }
		if (PD.tool !== "select") PD.sel = null;
		PD.repaint(p); PD.emit("sel");
	}
	PD.endEdit = endEdit; PD.isEditing = function () { return !!editing; };
	function noteDown(c) { var a = { t: "note", x: c.x, y: c.y, text: "", color: P.note.color }; PD.addAnnot(c.p, a); c.e.preventDefault(); editNote(c.p, a); }
	/* ----- edit existing text ----- */
	// read every page's text when the tool is picked, so a tap can open the box at once (a phone only brings up the keyboard for a box opened right in the tap)
	function preloadLines() { if (!PD.doc) return; PD.doc.pages.forEach(function (p) { if (p.blank || p._lines || p._linesP || !p.proxy) return; p._linesP = p.proxy.getTextContent().then(function (tc) { p._lines = M.readLines(tc.items, tc.styles); }).catch(function () { p._lines = []; }); }); }
	async function editTextDown(c) {
		c.e.preventDefault(); var p = c.p; if (p.blank) return PD.toast("This page has no existing text. Use the Text tool.");
		if (!p._lines) { try { PD.hint("Reading the page's text..."); var tc = await p.proxy.getTextContent(); p._lines = M.readLines(tc.items, tc.styles); } catch (e) { p._lines = []; } PD.hint(byId.edittext.hint); }
		// a click on text added here (an edited paragraph that grew over the lines below) edits that text, not the page's line under it
		var mine = M.pick(p.annots, c.x, c.y, c.tol); if (mine && mine.t === "text") { PD.select(p, mine); return editText(p, mine); }
		var l = M.lineAt(p._lines, c.x, c.y, PD.touchUI ? c.tol : 0); if (!l) return PD.toast(p._lines.length ? "No text there. Click on a line of text." : "No selectable text on this page (a scan?). Use Cover and Text instead.", 3500);
		// the whole paragraph the line is in becomes one box, so a longer text re-wraps inside its column; a patch in the paper's colour
		// covers the old lines, the new text keeps the line's own colour and line spacing (pg: they stand in for the page, so the Dark pages
		// view shows them flipped like the page; the file keeps the real colours)
		var para = M.paraOf(p._lines, l), top0 = para.lines[0], key = top0.text + "@" + Math.round(top0.x) + "," + Math.round(top0.y);
		var already = p.annots.filter(function (x) { return x.coverOf === key || x.coverOf === l.text + "@" + Math.round(l.x) + "," + Math.round(l.y); })[0]; if (already) { var t0 = p.annots.filter(function (x) { return x.id === already.textId; })[0]; if (t0) { PD.select(p, t0); return editText(p, t0); } }   // (no text left: its patch is reused below)
		var pad = 1.5, bx = para.x0 - pad, by = para.bot, bw = para.x1 - para.x0 + pad * 2, bh = para.top - para.bot, fill = PD.sampleColor(p, bx, by, bw, bh), ink = PD.sampleInk(p, l.x, l.y - 0.2 * l.size, l.w, l.size * 1.05, fill) || "#000000";
		var right = Math.min(Math.max(M.colRight(p._lines, l), para.x1), p.x0 + p.W - 12), boxW = Math.max(para.x1 - para.x0 + M.PAD * 2 + 4, right - para.x0 + M.PAD * 2 + 2), lh = para.gap ? Math.max(1, Math.min(2.2, para.gap / l.size)) : null;
		var props = { size: Math.round(l.size * 10) / 10, font: l.family, color: ink, w: boxW }; if (lh) props.lh = Math.round(lh * 100) / 100;
		var cover = { id: M.newId("a"), t: "rect", x: bx, y: by, w: bw, h: bh, fill: fill, stroke: null, sw: 0, pg: 1 }, text = PD.makeText(p, para.x0 - M.PAD, top0.y + M.ASCENT * l.size + M.PAD, props, para.text);
		text.pg = 1; text.pgBg = fill;   // the patch goes first in the list (under everything added), so it never hides text typed earlier
		text.id = M.newId("a"); if (already) { cover = already; } else { cover.coverOf = key; p.annots.unshift(cover); } cover.textId = text.id; PD.addAnnot(p, text); editing = null; editText(p, text, true); editing.cover = true;
	}

	/* ----- stamps, images, signatures ----- */
	function dateText(fmt) { return M.whenText(M.whenNow(), "date", fmt); }

	/* ----- date and time: into the text being typed, at the end of the selected text, or placed with a click (Text and Sign tools) ----- */
	function whenControls() {
		return [button("📅 Today", function () { var W = P.when; putWhen(M.whenText(M.whenNow(), W.what === "time" ? "date" : W.what, W.fmt, W.c24), whereNow()); }), button("Date / time…", function () { whenDialog(whereNow()); })].map(function (b, i) {
			b.classList.add("pd-when"); b.title = i ? "Pick a date, a time and how it is written" : "Put in today's date (" + dateText(P.when.fmt) + ")";
			b.addEventListener("pointerdown", function (e) { e.preventDefault(); }); return b;   // the text box being typed in keeps its caret
		});
	}
	function whereNow() {
		if (editing && editing.kind === "text" && ta) return { p: editing.p, a: editing.a, v: ta.value, s: ta.selectionStart, e: ta.selectionEnd };
		var a = PD.tool === "select" ? PD.selAnnot() : null; if (a && a.t === "text") { var v = a.text || ""; return { p: PD.page(PD.sel.page), a: a, v: v && !/\s$/.test(v) ? v + " " : v, end: true }; }
		return null;
	}
	function putWhen(txt, at) {
		if (!at) { PD.armed = { kind: "when", text: txt }; buildOpts(); PD.toast("Click on the page where “" + txt + "” should go"); return; }
		var s = at.end ? at.v.length : at.s, v = at.v.slice(0, s) + txt + at.v.slice(at.end ? s : at.e), a = at.a, p = at.p;
		if (editing && editing.a === a) endEdit();
		var there = p.annots.indexOf(a) >= 0; a.text = v; if (!there) a.w = Math.max(a.w || 0, PD.measure(a, v) + M.PAD * 2 + 6);
		PD.layoutText(a); if (there) PD.repaint(p); else PD.addAnnot(p, a); PD.commit();
		if (at.end) { PD.select(p, a); return; }
		editText(p, a); ta.setSelectionRange(s + txt.length, s + txt.length);
	}
	function whenDialog(at) {
		var W = P.when, now = M.whenNow(), p2 = function (n) { return (n < 10 ? "0" : "") + n; };
		PD.dialog('<h3>Date and time</h3><div class="pd-row"><label>Date <input type="date" id="pd-w-d"></label><label>Time <input type="time" id="pd-w-t" data-native-time></label><button type="button" class="pd-btn" id="pd-w-now">Now</button></div>'
			+ '<div class="pd-row"><span class="pd-seg" id="pd-w-what"><button type="button" data-v="date">Date</button><button type="button" data-v="time">Time</button><button type="button" data-v="both">Date and time</button></span><label><input type="checkbox" id="pd-w-24"' + (W.c24 ? " checked" : "") + '> 24-hour clock</label></div>'
			+ '<div class="pd-whens" id="pd-w-f" role="listbox" aria-label="How it is written"></div>'
			+ '<div class="pd-end"><button type="button" class="pd-btn" id="pd-w-no">Cancel</button><button type="button" class="pd-btn pd-btn--primary" id="pd-w-ok">' + (at ? "Put it in the text" : "Place on the page") + "</button></div>");
		var D = $("pd-w-d"), T = $("pd-w-t");
		function setNow() { now = M.whenNow(); D.value = String(now.y).padStart(4, "0") + "-" + p2(now.m) + "-" + p2(now.d); T.value = p2(now.h) + ":" + p2(now.i); }
		function read() { var d = D.value.split("-").map(Number), t = T.value.split(":").map(Number); return { y: d[0] || now.y, m: d[1] || now.m, d: d[2] || now.d, h: T.value ? t[0] : now.h, i: T.value ? t[1] : now.i }; }
		function draw() {
			[].forEach.call($("pd-w-what").children, function (b) { b.setAttribute("aria-pressed", String(b.dataset.v === W.what)); });
			var w = read(), fs = W.what === "time" ? [W.fmt] : M.WHEN_FMTS;
			$("pd-w-f").innerHTML = fs.map(function (f) { return '<button type="button" role="option" data-f="' + f + '" aria-selected="' + (f === W.fmt) + '">' + M.esc(M.whenText(w, W.what, f, W.c24)) + (f === "us" ? " <small>month first</small>" : f === "eu" ? " <small>day first</small>" : "") + "</button>"; }).join("");
		}
		$("pd-w-now").onclick = function () { setNow(); draw(); }; D.oninput = T.oninput = draw;
		$("pd-w-what").onclick = function (e) { var b = e.target.closest("button"); if (b) { W.what = b.dataset.v; savePrefs(); draw(); } };
		$("pd-w-24").onchange = function () { W.c24 = this.checked; savePrefs(); draw(); };
		$("pd-w-f").onclick = function (e) { var b = e.target.closest("button"); if (b) { W.fmt = b.dataset.f; savePrefs(); draw(); } };
		$("pd-w-f").ondblclick = function (e) { if (e.target.closest("button")) $("pd-w-ok").click(); };
		$("pd-w-no").onclick = PD.closeDialog;
		$("pd-w-ok").onclick = function () { var x = M.whenText(read(), W.what, W.fmt, W.c24); PD.closeDialog(); putWhen(x, at); };
		setNow(); draw(); $("pd-w-ok").focus();
	}
	// an armed date goes down as an ordinary text (its look = the Text tool's), selected so it can be moved
	function whenDown(c) {
		var t = P.text, txt = PD.armed.text, a = PD.makeText(c.p, c.x, c.y, { size: t.size, font: t.font, bold: t.bold, italic: t.italic, color: t.color, align: t.align, bg: t.bg || null, w: 160 }, txt); c.e.preventDefault();
		a.w = PD.measure(a, txt) + M.PAD * 2 + 6; PD.layoutText(a); PD.addAnnot(c.p, a); PD.commit(); PD.setTool("select"); PD.select(c.p, a);
	}
	function stampDown(c) {
		var s = P.stamp; c.e.preventDefault();
		if (s.kind === "date") { var a = PD.makeText(c.p, c.x, c.y, { size: Math.max(10, Math.min(30, s.size * 0.6)), color: s.color, w: 160 }, dateText(s.fmt)); a.w = Math.max(60, PD.measure(a, a.text) + M.PAD * 2 + 4); PD.layoutText(a); PD.addAnnot(c.p, a); PD.commit(); return; }
		var a2 = { t: "stamp", kind: s.kind, x: c.x - s.size / 2, y: c.y - s.size / 2, w: s.size, h: s.size, color: s.color }; PD.addAnnot(c.p, a2); PD.commit();
	}
	PD.placeImage = function (p, x, y, id, w0, h0, kind) {
		var W = Math.min(kind === "sig" ? M.SIZES.sigW : 220, p.W * 0.6), H = W * h0 / w0, a = { t: "img", img: id, kind: kind || "img", x: x - W / 2, y: y - H / 2, w: W, h: H }; a.x = Math.max(p.x0, Math.min(p.x0 + p.W - W, a.x)); a.y = Math.max(p.y0, Math.min(p.y0 + p.H - H, a.y)); PD.addAnnot(p, a); PD.commit(); PD.setTool("select"); PD.select(p, a); return a;
	};
	function imageDown(c) { if (!PD.armed || PD.armed.kind !== "img") { $("pd-imgfile").click(); return; } c.e.preventDefault(); var ar = PD.armed; PD.placeImage(c.p, c.x, c.y, ar.id, ar.w, ar.h, "img"); }
	function signDown(c) { if (P.field.mode === "others") return fieldDown(c); if (PD.armed && PD.armed.kind === "when") return whenDown(c); if (!PD.armed || PD.armed.kind !== "sig") { PD.toast("Pick or create a signature first"); return; } c.e.preventDefault(); var ar = PD.armed; PD.placeImage(c.p, c.x, c.y, ar.id, ar.w, ar.h, "sig"); }
	PD.loadImageFile = function (file) {
		return new Promise(function (res) { var fr = new FileReader(); fr.onload = function () { var im = new Image(); im.onload = function () { var id = M.newId("i"); PD.images[id] = { data: fr.result, w: im.naturalWidth, h: im.naturalHeight }; res({ id: id, w: im.naturalWidth, h: im.naturalHeight }); }; im.onerror = function () { PD.toast("That picture could not be read"); res(null); }; im.src = fr.result; }; fr.readAsDataURL(file); });
	};
	PD.addImageData = function (data, w, h) { var id = M.newId("i"); PD.images[id] = { data: data, w: w, h: h }; return id; };
	/* ---------- copy / cut / paste / duplicate (+ right-click menu) ----------
	   The clipboard keeps the item AND its picture data (pictures live in PD.images, which belongs to one tab), and is also kept in
	   localStorage, so an item copied in one PDF can be pasted into another tab, after a reload, or in another browser tab. */
	var CLIPKEY = "mes-pdf-editor:clip", pasteN = 0;
	function cleanCopy(a) { var c = JSON.parse(JSON.stringify(a)); c.id = M.newId("a"); delete c.coverOf; delete c.textId; return c; }
	function clipOf(a) { var c = { v: 1, a: JSON.parse(JSON.stringify(a)), img: null, t: Date.now() }; if (a.t === "img" && a.img && PD.images[a.img]) { var r = PD.images[a.img]; c.img = { data: r.data, w: r.w, h: r.h }; } return c; }
	function readClip() { var c = null; try { c = JSON.parse(localStorage.getItem(CLIPKEY) || "null"); } catch (e) {} var m = PD.clip ? JSON.parse(PD.clip) : null; if (m && (!c || (m.t || 0) >= (c.t || 0))) c = m; return c && c.a ? c : null; }
	function imgFor(c, a) { if (a.t !== "img") return; if (a.img && PD.images[a.img] && (!c.img || PD.images[a.img].data === c.img.data)) return; if (c.img) a.img = PD.addImageData(c.img.data, c.img.w, c.img.h); }
	function duplicateSel() { var a = PD.selAnnot(); if (!a) return; var p = PD.page(PD.sel.page), c = cleanCopy(a); M.move(c, 12, -12); p.annots.push(c); PD.sel = { page: p.id, id: c.id }; PD.repaint(p); PD.commit(); buildOpts(); PD.emit("sel"); }
	PD.duplicateSel = duplicateSel;
	PD.hasClip = function () { return !!readClip(); };
	PD.copySel = function (quiet) { var a = PD.selAnnot(); if (!a) return false; var c = clipOf(a), s = JSON.stringify(c); PD.clip = s; pasteN = 0; try { localStorage.setItem(CLIPKEY, s); } catch (e) { try { localStorage.removeItem(CLIPKEY); } catch (e2) {} } if (!quiet) PD.toast("Copied. Paste with Ctrl+V, or right-click where it should go.", 2200); return true; };
	PD.cutSel = function () { if (!PD.copySel(true)) return false; PD.removeSel(); PD.toast("Cut. Paste with Ctrl+V, or right-click where it should go.", 2200); return true; };
	/* at = {page, x, y} (PDF points) puts the item's middle there; without it the copy lands a little down-right of the original, further each time */
	PD.pasteClip = function (at) {
		var c = readClip(); if (!c || !PD.doc) return false; var p = at ? at.page : PD.doc.pages[PD.cur], a = cleanCopy(c.a); imgFor(c, a);
		if (at) { var b = M.bbox(a); M.move(a, at.x - (b.x + b.w / 2), at.y - (b.y + b.h / 2)); pasteN = 0; }
		else { pasteN++; var b0 = M.bbox(a); if (b0.x > p.x0 + p.W || b0.x + b0.w < p.x0 || b0.y > p.y0 + p.H || b0.y + b0.h < p.y0) M.move(a, p.x0 + p.W / 2 - b0.x - b0.w / 2, p.y0 + p.H / 2 - b0.y - b0.h / 2); else M.move(a, 14 * pasteN, -14 * pasteN); }
		keepOn(p, a); p.annots.push(a); PD.sel = { page: p.id, id: a.id }; PD.setTool("select"); PD.repaint(p); PD.commit(); buildOpts(); PD.emit("sel"); return true;
	};
	PD.orderSel = function (front) { var a = PD.selAnnot(); if (!a) return; var p = PD.page(PD.sel.page), rest = p.annots.filter(function (x) { return x !== a; }); p.annots = front ? rest.concat([a]) : [a].concat(rest); PD.repaint(p); PD.commit(); };
	var ctxMenu = null;
	function closeCtx() { if (ctxMenu) { ctxMenu.remove(); ctxMenu = null; } }
	function openCtx(e, items) {
		closeCtx(); var root = $("pd"), r = root.getBoundingClientRect(), m = document.createElement("div"); m.className = "pd-ctx"; m.setAttribute("role", "menu");
		items.forEach(function (it) { if (it === "-") { m.appendChild(el('<div class="pd-ctx-sep"></div>')); return; } var b = el('<button type="button" role="menuitem"><span>' + it[0] + '</span>' + (it[2] ? '<kbd>' + it[2] + '</kbd>' : "") + '</button>'); b.disabled = !!it[3]; b.onclick = function () { closeCtx(); it[1](); }; m.appendChild(b); });
		root.appendChild(m); var w = m.offsetWidth, h = m.offsetHeight, x = Math.min(e.clientX - r.left, r.width - w - 4), y = e.clientY - r.top; if (y + h > r.height - 4) y = Math.max(4, y - h); m.style.left = Math.max(4, x) + "px"; m.style.top = y + "px"; ctxMenu = m;
		var f = m.querySelector("button:not(:disabled)"); if (f) f.focus({ preventScroll: true });
		m.addEventListener("keydown", function (k) { var bs = [].slice.call(m.querySelectorAll("button:not(:disabled)")), i = bs.indexOf(document.activeElement); if (k.key === "Escape") { k.preventDefault(); closeCtx(); } else if (k.key === "ArrowDown" || k.key === "ArrowUp") { k.preventDefault(); var n = bs[(i + (k.key === "ArrowDown" ? 1 : bs.length - 1)) % bs.length]; if (n) n.focus(); } k.stopPropagation(); });
	}
	document.addEventListener("pointerdown", function (e) { if (ctxMenu && !ctxMenu.contains(e.target)) closeCtx(); }, true);
	window.addEventListener("blur", closeCtx); document.addEventListener("scroll", closeCtx, true);
	var MOD = "Ctrl+";   /* Ctrl works on a Mac too (keys check ctrlKey or metaKey) */
	function onCtx(e) {
		if (!PD.doc || editing) return; var c = ctxOf(e); if (!c) return; var a = M.pick(c.p.annots, c.x, c.y, c.tol);
		if (!a) { var s = window.getSelection && String(window.getSelection() || ""); if (s.trim()) return; }   // right-click on the page's own selected text: the browser's menu (Copy)
		e.preventDefault(); setCur(c.p); var here = { page: c.p, x: c.x, y: c.y }, has = PD.hasClip();
		if (a) {
			if (PD.tool !== "select") PD.setTool("select"); PD.select(c.p, a); buildOpts();
			openCtx(e, [["Copy", function () { PD.copySel(); }, MOD + "C"], ["Cut", function () { PD.cutSel(); }, MOD + "X"], ["Paste here", function () { PD.pasteClip(here); }, MOD + "V", !has], ["Duplicate", duplicateSel, MOD + "D"], "-",
				["Bring to front", function () { PD.orderSel(true); }], ["Send to back", function () { PD.orderSel(false); }], "-", ["Delete", function () { PD.removeSel(); }, "Del"]]);
		} else openCtx(e, [["Paste here", function () { PD.pasteClip(here); }, MOD + "V", !has]].concat(has ? [] : [["Copy an item first (select it, then " + MOD + "C)", function () {}, "", true]]));
	}
	$("pd-split").addEventListener("contextmenu", onCtx);

	/* ---------- page list (thumbnails): rotate, delete, duplicate, reorder, add ---------- */
	var thumbQueue = Promise.resolve();
	function thumbRender(p, canvas) {
		thumbQueue = thumbQueue.then(async function () {
			if (!canvas.isConnected) return; var vp = PD.vp(p, 1), sc = Math.max(120, Math.min(600, canvas.clientWidth || 0)) / vp.width, tv = PD.vp(p, sc), k = 1.5; canvas.width = Math.round(tv.width * k); canvas.height = Math.round(tv.height * k); var ctx = canvas.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
			if (!p.blank) { try { await p.proxy.render({ canvasContext: ctx, viewport: p.proxy.getViewport({ scale: sc * k, rotation: (p.rot0 + p.rot) % 360 }) }).promise; } catch (e) {} }
			ctx.save(); ctx.scale(k, k); PD.paintAll(ctx, tv, p.annots); ctx.restore();
		}).catch(function () {});
	}
	function buildThumbs() {
		var box = $("pd-thumbs"); box.classList.toggle("is-off", !PD.thumbsOn() || !PD.doc); if (!PD.doc) { box.innerHTML = ""; thSig = ""; return; } if (!PD.thumbsOn()) { thSig = ""; return; }
		var sig = PD.doc.pages.map(function (p) { return p.id + ":" + p.rot; }).join(","); if (sig === thSig && box.querySelector(".pd-th")) return; thSig = sig;
		box.innerHTML = '<div class="pd-col-h"><b>Pages</b>' + PD.sideBtn() + '</div>' + PD.doc.pages.map(function (p, i) { return '<div class="pd-th' + (i === PD.cur ? " is-cur" : "") + '" draggable="true" data-i="' + i + '"><canvas></canvas><div class="pd-th-n">' + (i + 1) + '</div><div class="pd-th-act"><button type="button" data-a="rl" title="Rotate left" aria-label="Rotate page ' + (i + 1) + ' left">↶</button><button type="button" data-a="rr" title="Rotate right" aria-label="Rotate page ' + (i + 1) + ' right">↷</button><button type="button" data-a="dup" title="Duplicate page" aria-label="Duplicate page ' + (i + 1) + '">⧉</button><button type="button" data-a="blank" title="Add a blank page after this one" aria-label="Add a blank page after page ' + (i + 1) + '">+</button><button type="button" data-a="del" title="Delete page" aria-label="Delete page ' + (i + 1) + '">✕</button></div></div>'; }).join("") + '<div class="pd-thumbs-add"><button type="button" data-a="addblank">+ Blank page</button><button type="button" data-a="addpdf">+ Pages from a PDF</button></div>';
		// small pictures are drawn only when they scroll into the list (drawing all of a 1,000-page book first held up the pages themselves)
		if (thIO) thIO.disconnect(); thIO = new IntersectionObserver(function (es) { es.forEach(function (e) { var th = e.target, p = PD.doc && PD.doc.pages[+th.dataset.i]; th._vis = e.isIntersecting; if (e.isIntersecting && p && !th._done) { th._done = true; thumbRender(p, th.querySelector("canvas")); } }); }, { root: box, rootMargin: "400px 0px" });
		[].forEach.call(box.querySelectorAll(".pd-th"), function (th, i) { var vp = PD.vp(PD.doc.pages[i], 120 / PD.vp(PD.doc.pages[i], 1).width), c = th.querySelector("canvas"); c.style.aspectRatio = vp.width + " / " + vp.height; thIO.observe(th); });
	}
	var thIO, thSig = "";
	function pageOp(op, i) {
		var d = PD.doc, p = d.pages[i]; PD.endEdit();
		if (op === "rl" || op === "rr") { p.rot = (p.rot + (op === "rl" ? 270 : 90)) % 360; }
		else if (op === "del") { if (d.pages.length < 2) return PD.toast("A PDF needs at least one page"); d.pages.splice(i, 1); PD.sel = null; }
		else if (op === "dup") { var c = Object.assign({}, p, { id: M.newId("p"), annots: JSON.parse(JSON.stringify(p.annots)), _live: null }); c.annots.forEach(function (a) { a.id = M.newId("a"); delete a.coverOf; delete a.textId; }); d.pages.splice(i + 1, 0, c); }
		else if (op === "blank") { var q = PD.vp(p, 1); d.pages.splice(i + 1, 0, PD.blankPage(p.W, p.H)); }
		PD.commit(); PD.layout(); if (op === "blank" || op === "dup") PD.goPage(i + 1);
	}
	function bindThumbs() {
		var box = $("pd-thumbs"), from = null;
		box.addEventListener("click", function (e) { var b = e.target.closest("button"); var th = e.target.closest(".pd-th"); if (b && b.dataset.a === "addblank") { var cp = PD.doc.pages[PD.cur] || PD.doc.pages[PD.doc.pages.length - 1]; PD.doc.pages.push(PD.blankPage(cp.W, cp.H)); PD.commit(); PD.layout(); PD.goPage(PD.doc.pages.length - 1); return; } if (b && b.dataset.a === "addpdf") { $("pd-addfile").click(); return; } if (b && th) { pageOp(b.dataset.a, +th.dataset.i); return; } if (th) PD.goPage(+th.dataset.i); });
		box.addEventListener("dragstart", function (e) { var th = e.target.closest(".pd-th"); if (!th) return; from = +th.dataset.i; e.dataTransfer.effectAllowed = "move"; try { e.dataTransfer.setData("text/plain", "page"); } catch (x) {} });
		box.addEventListener("dragover", function (e) { if (from == null) return; e.preventDefault(); var th = e.target.closest(".pd-th"); [].forEach.call(box.querySelectorAll(".is-over"), function (x) { x.classList.remove("is-over"); }); if (th) th.classList.add("is-over"); });
		box.addEventListener("drop", function (e) { if (from == null) return; e.preventDefault(); var th = e.target.closest(".pd-th"); if (th) { var to = +th.dataset.i; if (to !== from) { var pg = PD.doc.pages.splice(from, 1)[0]; PD.doc.pages.splice(to, 0, pg); PD.cur = to; PD.commit(); PD.layout(); } } from = null; });
		box.addEventListener("dragend", function () { from = null; [].forEach.call(box.querySelectorAll(".is-over"), function (x) { x.classList.remove("is-over"); }); });
	}
	var thumbT; PD.on("layout", function () { clearTimeout(thumbT); thumbT = setTimeout(buildThumbs, 120); }); PD.on("cur", function () { [].forEach.call($("pd-thumbs").querySelectorAll(".pd-th"), function (x, i) { x.classList.toggle("is-cur", i === PD.cur); }); var cur = $("pd-thumbs").querySelector(".is-cur"); if (cur && PD.thumbsOn()) { var box = $("pd-thumbs"); if (cur.offsetTop < box.scrollTop || cur.offsetTop + cur.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = cur.offsetTop - 20; } });
	PD.redrawThumbs = function () { [].forEach.call($("pd-thumbs").querySelectorAll(".pd-th"), function (th, i) { if (!PD.doc || !PD.doc.pages[i]) return; if (th._vis) thumbRender(PD.doc.pages[i], th.querySelector("canvas")); else th._done = false; }); };   // the list got wider or narrower
	PD.refreshThumb = function (p) { var i = PD.doc.pages.indexOf(p), th = $("pd-thumbs").querySelectorAll(".pd-th")[i]; if (th) thumbRender(p, th.querySelector("canvas")); };
	var tt; PD.on("history", function () { clearTimeout(tt); tt = setTimeout(function () { if (PD.doc && PD.thumbsOn()) { [].forEach.call($("pd-thumbs").querySelectorAll(".pd-th"), function (th, i) { if (!PD.doc.pages[i]) return; if (th._vis) thumbRender(PD.doc.pages[i], th.querySelector("canvas")); else th._done = false; }); } }, 600); });
	PD.init = { buildTools: buildTools, bindPointer: bindPointer, bindThumbs: bindThumbs };
})();

/* MES PDF Editor: fill the fillable fields (AcroForm widgets) of a PDF. pdf.js reports each field's rectangle; real inputs sit over the page, and what the person types becomes an ordinary
 * annotation (text / check mark) tagged with the field (formKey), so undo, rotate-free export and flattening all work as for everything else. Uses PD. */
(function () {
	"use strict";
	var PD = window.PD, M = PD.M, $ = PD.$;
	PD.fields = async function (p) {
		if (p._ff) return p._ff; if (p.blank || !p.proxy) return (p._ff = []);
		try { var an = await p.proxy.getAnnotations({ intent: "display" }); p._ff = an.filter(function (a) { return a.subtype === "Widget" && a.rect && !a.readOnly && !a.pushButton && (a.fieldType === "Tx" || a.fieldType === "Btn" || a.fieldType === "Ch" || a.fieldType === "Sig") && !a.hidden; }); } catch (e) { p._ff = []; }
		return p._ff;
	};
	function rectOf(f) { var r = f.rect, x0 = Math.min(r[0], r[2]), x1 = Math.max(r[0], r[2]), y0 = Math.min(r[1], r[3]), y1 = Math.max(r[1], r[3]); return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }; }
	function key(f) { return f.fieldType === "Btn" && f.radioButton ? "r:" + f.fieldName : "f:" + (f.id || f.fieldName); }
	function annotFor(p, k) { for (var i = 0; i < p.annots.length; i++) if (p.annots[i].formKey === k) return p.annots[i]; return null; }
	function drop(p, k) { p.annots = p.annots.filter(function (a) { return a.formKey !== k; }); }
	function setText(p, f, value) {
		var k = key(f), r = rectOf(f), old = annotFor(p, k); if (!String(value).trim()) { if (old) { drop(p, k); return true; } return false; }
		var multi = !!f.multiLine, size = multi ? 11 : Math.max(7, Math.min(16, r.h * 0.62)), baseline = multi ? r.y + r.h - 3 - size * M.ASCENT : r.y + (r.h - size) / 2 + size * 0.22, top = baseline + M.PAD + M.ASCENT * size;
		if (old && old.text === value) return false; drop(p, k); var a = PD.makeText(p, r.x - M.PAD + 1, top, { size: size, font: "sans", color: "#000000", w: r.w + M.PAD * 2 - 2 }, value); a.formKey = k; p.annots.push(a); return true;
	}
	function setCheck(p, f, on, radioGroup) {
		var k = key(f), r = rectOf(f); drop(p, k); if (!on) return;
		var s = Math.min(r.w, r.h), a = { id: M.newId("a"), t: "stamp", kind: "check", x: r.x + (r.w - s) / 2, y: r.y + (r.h - s) / 2, w: s, h: s, color: "#000000", formKey: k, formValue: f.buttonValue || f.exportValue || "" }; p.annots.push(a);
	}
	var pending = null; function commitSoon() { clearTimeout(pending); pending = setTimeout(function () { PD.commit(); }, 250); }
	async function build(p) {
		var pn = PD.pane(), el = PD.pageEl(p); if (!el) return; if (PD.tool !== "form") { var o0 = el.querySelector(".pd-ff"); if (o0) o0.remove(); return; }
		var fl = await PD.fields(p); if (!pn.dead && PD.tool === "form") PD.inPane(pn, function () { boxes(p, fl); });
	}
	function boxes(p, fl) {
		var el = PD.pageEl(p); if (!el) return; var old = el.querySelector(".pd-ff"), zk = PD.zoom + "|" + p.rot, ae = document.activeElement;
		// the field you are typing in stays as it is (making it anew took the cursor out of it), unless Undo or another view changed it
		if (old && old._zk === zk && old.contains(ae) && ae._now && ae._now()) return;
		if (old) old.remove(); if (!fl.length) return; var vp = PD.vp(p), box = document.createElement("div"); box.className = "pd-ff"; box._zk = zk; box.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;";
		if (vp.rot !== 0) { var n = document.createElement("div"); n.className = "pd-note"; n.style.cssText = "position:absolute;left:6px;top:6px;background:#fff8d6;color:#333;padding:4px 8px;border-radius:4px;pointer-events:auto"; n.textContent = "Rotated page: form fields cannot be filled here. Rotate it back or use the Text tool."; box.appendChild(n); el.appendChild(box); return; }
		var s = PD.zoom;
		fl.forEach(function (f) {
			var r = rectOf(f), a = vp.toView(r.x, r.y + r.h), k = key(f), cur = annotFor(p, k), inp;
			var st = "position:absolute;pointer-events:auto;box-sizing:border-box;left:" + a[0] + "px;top:" + a[1] + "px;width:" + (r.w * s) + "px;height:" + (r.h * s) + "px;margin:0;";
			var fs = Math.max(7, Math.min(16, r.h * 0.62)) * s, look = "background:rgba(222,234,255,0.9);border:1px solid rgba(26,115,232,0.6);color:#000;font:" + fs + "px Helvetica,Arial,sans-serif;padding:0 2px;outline:none;";
			if (f.fieldType === "Sig") {   // signature box: click to put a signature in it
				inp = document.createElement("button"); inp.type = "button"; inp.className = "pd-ffsig" + (cur ? " is-signed" : ""); inp.style.cssText = st + "cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0;font:600 " + Math.max(9, Math.min(15, r.h * 0.34)) * s + "px Helvetica,Arial,sans-serif;" + (cur ? "background:transparent;border:1px dashed rgba(26,115,232,0.5);color:transparent;" : "background:rgba(255,236,150,0.92);border:1px solid #e0a800;color:#5d4a00;");
				inp.textContent = cur ? "" : "✍ Click to sign"; inp.title = cur ? "Click to sign again" : "Put your signature here"; inp.setAttribute("aria-label", (cur ? "Change the signature in " : "Sign ") + (f.alternativeText || f.fieldName || "the signature box"));
				inp.addEventListener("click", function () { PD.signInto(p, r, k); });
			} else if (f.fieldType === "Tx") {
				inp = document.createElement(f.multiLine ? "textarea" : "input"); if (!f.multiLine) inp.type = f.password ? "password" : "text"; if (f.maxLen) inp.maxLength = f.maxLen; inp.value = cur ? cur.text : (f.fieldValue || ""); var fm = /AFDate_(?:Keystroke|Format)Ex\(\s*["']([^"']+)["']/.exec(Object.keys(f.actions || {}).map(function (n) { return [].concat(f.actions[n]).join(" "); }).join(" ")); if (fm) { inp.placeholder = fm[1].toUpperCase().replace("MMMM", "Month").replace(/^MONTH D,/, "Month D,"); inp.title = "Date, written as " + inp.placeholder; } inp.style.cssText = st + look + (f.multiLine ? "resize:none;padding:2px;line-height:1.15;font-size:" + (11 * s) + "px;" : "");
				inp.setAttribute("aria-label", f.alternativeText || f.fieldName || "Form field"); inp.addEventListener("input", function () { if (setText(p, f, inp.value)) { PD.repaint(p); commitSoon(); } });
			} else if (f.fieldType === "Ch") {
				inp = document.createElement("select"); inp.style.cssText = st + look; var opts = f.options || []; inp.innerHTML = '<option value=""></option>' + opts.map(function (o) { return '<option value="' + M.esc(o.exportValue) + '">' + M.esc(o.displayValue || o.exportValue) + "</option>"; }).join(""); var sv = cur ? cur.text : Array.isArray(f.fieldValue) ? f.fieldValue[0] : f.fieldValue; opts.forEach(function (o) { if (sv === o.displayValue || sv === o.exportValue) inp.value = o.exportValue; });
				inp.setAttribute("aria-label", f.alternativeText || f.fieldName || "Form drop-down"); inp.addEventListener("change", function () { var o = opts.filter(function (x) { return x.exportValue === inp.value; })[0]; if (setText(p, f, o ? (o.displayValue || o.exportValue) : "")) { PD.repaint(p); commitSoon(); } });
			} else {   // check box or radio button
				inp = document.createElement("input"); inp.type = f.radioButton ? "radio" : "checkbox"; inp.style.cssText = st + "opacity:0.001;cursor:pointer;"; var wrapStyle = "position:absolute;pointer-events:none;box-sizing:border-box;left:" + a[0] + "px;top:" + a[1] + "px;width:" + (r.w * s) + "px;height:" + (r.h * s) + "px;background:rgba(222,234,255,0.9);border:1px solid rgba(26,115,232,0.6);";
				var vis = document.createElement("div"); vis.style.cssText = wrapStyle + "display:flex;align-items:center;justify-content:center;color:#000;font:bold " + (Math.min(r.w, r.h) * s * 0.85) + "px sans-serif;line-height:1;"; var on = !!cur || (!cur && !annotFor(p, key(f)) && (f.fieldValue && f.fieldValue !== "Off" && f.fieldValue === (f.buttonValue || f.exportValue || "Yes") || f.fieldValue === true)); inp.checked = !!cur; vis.textContent = cur ? "✓" : ""; box.appendChild(vis);
				inp.setAttribute("aria-label", f.alternativeText || f.fieldName || "Form option"); inp.addEventListener("change", function () { if (f.radioButton) { var grp = (p._ff || []).filter(function (x) { return x.radioButton && x.fieldName === f.fieldName; }); drop(p, key(f)); if (inp.checked) setCheck(p, f, true); box.querySelectorAll('input[type=radio]').forEach(function (rr) { if (rr !== inp && rr.dataset.g === f.fieldName) { rr.checked = false; rr._vis.textContent = ""; } }); } else setCheck(p, f, inp.checked); vis.textContent = inp.checked ? "✓" : ""; PD.repaint(p); commitSoon(); }); inp.dataset.g = f.fieldName || ""; inp._vis = vis;
			}
			if (f.fieldType === "Tx") inp._now = function () { var c = annotFor(p, k); return inp.value === (c ? c.text : (f.fieldValue || "")) || (!c && !inp.value.trim()); };
			box.appendChild(inp);
		});
		el.appendChild(box);
	}
	// place a signature image fitted into a signature box (the newest saved signature, or the one just made)
	PD.signInto = function (p, r, k) {
		var put = function (sig) { if (!sig) return; var img = PD.sigImage(sig), sc = Math.min(r.w * 0.94 / sig.w, r.h * 0.9 / sig.h), w = sig.w * sc, h = sig.h * sc; drop(p, k); p.annots.push({ id: M.newId("a"), t: "img", img: img, kind: "sig", x: r.x + (r.w - w) / 2, y: r.y + (r.h - h) / 2, w: w, h: h, formKey: k }); PD.repaint(p); PD.commit(); PD.eachPane(function () { build(p); }); PD.toast("Signed. Click the box again to use another signature.", 3000); };
		var list = PD.savedSigs(); if (PD.armed && PD.armed.kind === "sig" && PD.armed.sig) return put(PD.armed.sig);
		if (list.length === 1) return put(list[0]);
		PD.chooseSig(put);
	};
	PD.formRefresh = function () { if (!PD.doc) return; PD.eachPane(function () { PD.doc.pages.forEach(function (p) { build(p); }); }); PD.repaint(); };
	PD.on("layout", function () { if (PD.tool === "form") PD.formRefresh(); }); PD.on("history", function () { if (PD.tool === "form") PD.formRefresh(); });
	PD.on("rendered", function (p) { if (PD.tool === "form") build(p); });
	// tell the person when a PDF has fillable fields
	PD.on("open", function () {
		(async function () { var n = 0, d = PD.doc; if (!d || PD.switching) return; for (var i = 0; i < Math.min(d.pages.length, 40); i++) { n += (await PD.fields(d.pages[i])).length; if (n) break; } if (PD.doc === d && n) { PD.toast("This PDF has fillable fields. Choose the Fill form tool to type into them.", 5000); var b = $("pd-tools").querySelector('[data-t="form"]'); if (b) { b.style.outline = "2px solid var(--pd-on)"; setTimeout(function () { b.style.outline = ""; }, 6000); } } })();
	});
})();

/* MES PDF Editor: signatures (type, draw, upload), saved in this browser only. Uses PD. */
(function () {
	"use strict";
	var PD = window.PD, M = PD.M, $ = PD.$, SKEY = "mes-pdf-editor:sigs";
	var FONTS = ["Great Vibes", "Dancing Script", "Sacramento", "Mrs Saint Delafield", "Homemade Apple", "Caveat"], INK = [["#111111", "Black"], ["#1a2f8a", "Blue"], ["#b3261e", "Red"]];
	function load() { try { var a = JSON.parse(localStorage.getItem(SKEY) || "[]"); return Array.isArray(a) ? a.filter(function (s) { return s && /^data:image\/png;base64,/.test(s.data || ""); }).slice(0, 8) : []; } catch (e) { return []; } }
	function save(list) { try { localStorage.setItem(SKEY, JSON.stringify(list.slice(0, 8))); return true; } catch (e) { PD.toast("Could not save the signature in this browser (storage is full or blocked)"); return false; } }
	var fontsLinked = false; function linkFonts() { if (fontsLinked) return; fontsLinked = true; var l = document.createElement("link"); l.rel = "stylesheet"; l.href = "https://fonts.googleapis.com/css2?family=Caveat:wght@600&family=Dancing+Script:wght@600&family=Great+Vibes&family=Homemade+Apple&family=Mrs+Saint+Delafield&family=Sacramento&display=swap"; document.head.appendChild(l); }
	function arm(s) { if (!s.imgId || !PD.images[s.imgId]) s.imgId = PD.addImageData(s.data, s.w, s.h); PD.armed = { kind: "sig", id: s.imgId, w: s.w, h: s.h, sig: s }; }
	PD.savedSigs = load;
	PD.sigImage = function (s) { if (!s.imgId || !PD.images[s.imgId]) s.imgId = PD.addImageData(s.data, s.w, s.h); return s.imgId; };
	var sigCb = null;
	// pick one of the saved signatures (or make a new one) for a signature box; cb(sig)
	PD.chooseSig = function (cb) {
		var list = load(); if (!list.length) { sigCb = cb; PD.signDialog(); return; }
		PD.dialog('<h3>Choose a signature</h3><div class="pd-sigs" id="pd-cs"></div><div class="pd-end"><button type="button" class="pd-btn" id="pd-cs-new">Create a new one...</button><button type="button" class="pd-btn" id="pd-cs-no">Cancel</button></div>');
		var g = $("pd-cs"); list.forEach(function (s, i) { var b = document.createElement("button"); b.type = "button"; b.className = "pd-sigc"; b.style.cursor = "pointer"; b.innerHTML = '<img alt="Saved signature ' + (i + 1) + '" src="' + s.data + '">'; b.onclick = function () { PD.closeDialog(); cb(s); }; g.appendChild(b); });
		$("pd-cs-new").onclick = function () { PD.closeDialog(); sigCb = cb; PD.signDialog(); }; $("pd-cs-no").onclick = PD.closeDialog;
	};
	PD.signOptions = function (o, add, button) {
		var list = load(); add(button("Create signature...", function () { sigCb = null; PD.signDialog(); }, true));
		var wrap = document.createElement("span"); wrap.className = "pd-sigs-bar"; wrap.style.cssText = "display:inline-flex;gap:0.4em;align-items:center;flex-wrap:wrap";
		list.forEach(function (s, i) { var b = document.createElement("button"); b.type = "button"; b.className = "pd-btn"; b.style.cssText = "background:#fff;padding:0.15em 0.4em;border-radius:0.4em;height:2.4em;" + (PD.armed && PD.armed.sigIndex === i ? "outline:2px solid var(--pd-on);" : ""); b.title = "Use this signature"; b.innerHTML = '<img alt="Saved signature ' + (i + 1) + '" style="height:1.9em;display:block" src="' + s.data + '">'; b.onclick = function () { arm(s); PD.armed.sigIndex = i; PD.toast("Click on the page where the signature should go"); PD.buildOpts(); }; wrap.appendChild(b); });
		add(wrap); if (list.length) add(button("Manage...", function () { PD.manageSigs(); })); else { var n = document.createElement("span"); n.className = "pd-note"; n.textContent = "No saved signatures yet."; add(n); }
		if (PD.armed && PD.armed.kind === "sig") { var h = document.createElement("span"); h.className = "pd-note pd-warn"; h.textContent = "Click on the page where it should go."; add(h); }
	};
	PD.manageSigs = function () {
		var list = load(); PD.dialog('<h3>Saved signatures</h3><p class="pd-note">They are stored only in this browser. Delete any you no longer want.</p><div class="pd-sigs" id="pd-sg"></div><div class="pd-end"><button type="button" class="pd-btn pd-btn--primary" id="pd-sg-done">Done</button></div>', function () { PD.buildOpts(); });
		function draw() { var g = $("pd-sg"); g.innerHTML = ""; list.forEach(function (s, i) { var c = document.createElement("div"); c.className = "pd-sigc"; c.innerHTML = '<img alt="Saved signature ' + (i + 1) + '" src="' + s.data + '"><button type="button" aria-label="Delete this signature">✕</button>'; c.querySelector("button").onclick = function () { list.splice(i, 1); save(list); PD.armed = null; draw(); }; g.appendChild(c); }); if (!list.length) g.innerHTML = '<span class="pd-note">None saved.</span>'; }
		draw(); $("pd-sg-done").onclick = PD.closeDialog;
	};
	// trim transparent margins, return { data, w, h }
	function finish(canvas) {
		var ctx = canvas.getContext("2d"), d = ctx.getImageData(0, 0, canvas.width, canvas.height), b = M.alphaBounds(d.data, canvas.width, canvas.height, 10); if (!b) return null; var pad = Math.round(Math.max(b.w, b.h) * 0.03) + 2, x = Math.max(0, b.x - pad), y = Math.max(0, b.y - pad), w = Math.min(canvas.width - x, b.w + pad * 2), h = Math.min(canvas.height - y, b.h + pad * 2), out = document.createElement("canvas"); out.width = w; out.height = h; out.getContext("2d").drawImage(canvas, x, y, w, h, 0, 0, w, h);
		var max = 900; if (w > max) { var o2 = document.createElement("canvas"); o2.width = max; o2.height = Math.round(h * max / w); o2.getContext("2d").drawImage(out, 0, 0, o2.width, o2.height); return { data: o2.toDataURL("image/png"), w: o2.width, h: o2.height }; }
		return { data: out.toDataURL("image/png"), w: w, h: h };
	}
	PD.signDialog = function () {
		linkFonts(); var tab = "type", ink = INK[0][0], fontIdx = 0, name = "", result = null, strokes = [], upImg = null, removeBg = true, saveIt = true;
		PD.noBackdropClose = true;
		PD.dialog('<h3>Create your signature</h3><div class="pd-tabs" role="tablist"><button type="button" role="tab" data-tab="type" aria-selected="true">Type</button><button type="button" role="tab" data-tab="draw" aria-selected="false">Draw</button><button type="button" role="tab" data-tab="upload" aria-selected="false">Upload</button></div><div id="pd-sg-body"></div><div class="pd-row"><span class="pd-note">Ink</span><span class="pd-sw" id="pd-sg-ink"></span></div><label class="pd-chk"><input type="checkbox" id="pd-sg-save" checked> <span>Save it in this browser for next time (it never leaves your device)</span></label><div class="pd-end"><button type="button" class="pd-btn" id="pd-sg-cancel">Cancel</button><button type="button" class="pd-btn pd-btn--primary" id="pd-sg-use" disabled>Use this signature</button></div>', function () { PD.noBackdropClose = false; });
		var body = $("pd-sg-body"), useBtn = $("pd-sg-use");
		function setResult(r) { result = r; useBtn.disabled = !r; }
		function drawInk() { var box = $("pd-sg-ink"); box.innerHTML = ""; INK.forEach(function (c) { var b = document.createElement("button"); b.type = "button"; b.style.background = c[0]; b.title = c[1]; b.setAttribute("aria-label", c[1]); b.setAttribute("aria-pressed", String(c[0] === ink)); b.onclick = function () { ink = c[0]; drawInk(); render(); }; box.appendChild(b); }); }
		function typeRender() {
			var txt = name.trim(); if (!txt) { setResult(null); var pv = body.querySelector(".pd-sigprev"); if (pv) pv.innerHTML = '<span class="pd-note" style="color:#666">Your signature appears here</span>'; return; }
			var f = FONTS[fontIdx]; document.fonts.load('96px "' + f + '"', txt).then(function () { var c = document.createElement("canvas"), ctx = c.getContext("2d"), sz = 120; ctx.font = sz + 'px "' + f + '", cursive'; var w = Math.ceil(ctx.measureText(txt).width) + 60; c.width = Math.min(3000, w); c.height = sz * 2; ctx.font = sz + 'px "' + f + '", cursive'; ctx.fillStyle = ink; ctx.textBaseline = "middle"; ctx.fillText(txt, 30, sz); var r = finish(c); setResult(r); var pv = body.querySelector(".pd-sigprev"); if (pv && r) pv.innerHTML = '<img alt="Signature preview" style="max-width:100%;max-height:6em" src="' + r.data + '">'; });
		}
		function typeUI() {
			body.innerHTML = '<div class="pd-row"><input type="text" id="pd-sg-name" placeholder="Type your name" maxlength="60" autocomplete="off" aria-label="Your name" value="' + M.esc(name) + '"></div><div class="pd-fonts" id="pd-sg-fonts"></div><div class="pd-sigprev"></div>';
			var fb = $("pd-sg-fonts"); function fonts() { fb.innerHTML = ""; FONTS.forEach(function (f, i) { var d = document.createElement("div"); d.className = "pd-fontc" + (i === fontIdx ? " is-on" : ""); d.style.fontFamily = '"' + f + '", cursive'; d.style.color = '#111'; d.textContent = name.trim() || "Your name"; d.title = f; d.onclick = function () { fontIdx = i; fonts(); typeRender(); }; fb.appendChild(d); }); } fonts();
			$("pd-sg-name").addEventListener("input", function () { name = this.value; fonts(); typeRender(); }); $("pd-sg-name").focus(); typeRender();
		}
		function drawUI() {
			body.innerHTML = '<canvas class="pd-pad" id="pd-pad" width="1200" height="360" aria-label="Draw your signature here"></canvas><div class="pd-row"><button type="button" class="pd-btn" id="pd-pad-undo">Undo</button><button type="button" class="pd-btn" id="pd-pad-clear">Clear</button><span class="pd-note">Draw with a mouse, trackpad, finger or pen.</span></div>';
			var cv = $("pd-pad"), ctx = cv.getContext("2d"), cur = null;
			function redraw() { ctx.clearRect(0, 0, cv.width, cv.height); ctx.strokeStyle = ink; ctx.lineCap = ctx.lineJoin = "round"; strokes.forEach(function (s) { ctx.lineWidth = 7; ctx.beginPath(); var p = s.pts; if (p.length === 1) { ctx.arc(p[0][0], p[0][1], 3.5, 0, 7); ctx.fillStyle = ink; ctx.fill(); return; } ctx.moveTo(p[0][0], p[0][1]); for (var i = 1; i < p.length - 1; i++) { var mx = (p[i][0] + p[i + 1][0]) / 2, my = (p[i][1] + p[i + 1][1]) / 2; ctx.quadraticCurveTo(p[i][0], p[i][1], mx, my); } ctx.lineTo(p[p.length - 1][0], p[p.length - 1][1]); ctx.stroke(); }); setResult(strokes.length ? finish(cv) : null); }
			function pt(e) { var r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height]; }
			cv.addEventListener("pointerdown", function (e) { cv.setPointerCapture(e.pointerId); cur = { pts: [pt(e)] }; strokes.push(cur); redraw(); e.preventDefault(); });
			cv.addEventListener("pointermove", function (e) { if (!cur) return; cur.pts.push(pt(e)); redraw(); }); ["pointerup", "pointercancel"].forEach(function (n) { cv.addEventListener(n, function () { cur = null; }); });
			$("pd-pad-undo").onclick = function () { strokes.pop(); redraw(); }; $("pd-pad-clear").onclick = function () { strokes = []; redraw(); }; redraw(); cv._redraw = redraw;
		}
		function uploadUI() {
			body.innerHTML = '<div class="pd-row"><input type="file" id="pd-sg-file" accept="image/*" aria-label="Choose a picture of your signature"></div><label class="pd-chk"><input type="checkbox" id="pd-sg-bg" ' + (removeBg ? "checked" : "") + '> <span>Remove the white background</span></label><div class="pd-sigprev"><span class="pd-note" style="color:#666">Choose a photo or scan of your signature on white paper</span></div>';
			function proc() { if (!upImg) return; var c = document.createElement("canvas"), s = Math.min(1, 1000 / upImg.naturalWidth); c.width = Math.max(1, Math.round(upImg.naturalWidth * s)); c.height = Math.max(1, Math.round(upImg.naturalHeight * s)); var x = c.getContext("2d"); x.drawImage(upImg, 0, 0, c.width, c.height); if (removeBg) { var d = x.getImageData(0, 0, c.width, c.height); M.whiteToAlpha(d.data, 190, 240); x.putImageData(d, 0, 0); } var r = finish(c); setResult(r); var pv = body.querySelector(".pd-sigprev"); if (pv && r) pv.innerHTML = '<img alt="Signature preview" style="max-width:100%;max-height:7em" src="' + r.data + '">'; }
			$("pd-sg-file").addEventListener("change", function () { var f = this.files[0]; if (!f) return; var fr = new FileReader(); fr.onload = function () { var im = new Image(); im.onload = function () { upImg = im; proc(); }; im.src = fr.result; }; fr.readAsDataURL(f); }); $("pd-sg-bg").addEventListener("change", function () { removeBg = this.checked; proc(); });
		}
		function render() { if (tab === "type") typeUI(); else if (tab === "draw") drawUI(); else uploadUI(); }
		[].forEach.call(PD.$("pd-dlg").querySelectorAll(".pd-tabs button"), function (b) { b.onclick = function () { tab = b.dataset.tab; [].forEach.call(b.parentNode.children, function (x) { x.setAttribute("aria-selected", String(x === b)); }); setResult(null); render(); }; });
		$("pd-sg-save").onchange = function () { saveIt = this.checked; }; $("pd-sg-cancel").onclick = function () { sigCb = null; PD.closeDialog(); };
		useBtn.onclick = function () { if (!result) return; var s = { id: M.newId("s"), data: result.data, w: result.w, h: result.h }; if (saveIt) { var list = load(); list.unshift({ id: s.id, data: s.data, w: s.w, h: s.h }); save(list); } PD.closeDialog(); if (sigCb) { var cb = sigCb; sigCb = null; cb(s); return; } arm(s); PD.armed.sigIndex = saveIt ? 0 : -1; PD.setTool("sign"); arm(s); PD.buildOpts(); PD.toast("Click on the page where the signature should go", 3500); };
		drawInk(); render();
	};
})();

/* MES PDF Editor: 🔖 Bookmarks. Reads the PDF's own outline when it opens, makes bookmarks from a table of contents or the headings
   (PDM.makeBookmarks; scanned books are read with Tesseract.js first), lets you rename / move / indent / delete them, and writes them
   into the downloaded PDF as a real outline (PD.writeOutline, called by export.js). A bookmark = { id, t, pg (page id), y (PDF y or null), lv }. */
(function () {
	"use strict";
	var PD = window.PD, M = PD.M, $ = PD.$, root = $("pd"), panel = $("pd-bm"), btn = $("pd-bmbtn"), selId = null, busy = null, made = null;
	function esc(s) { return M.esc(String(s == null ? "" : s)); }
	function compact() { return root.classList.contains("pd-compact"); }
	PD.bmOn = function () { return compact() ? !!PD.S.bmM : !!PD.S.bm; };
	function bms() { return PD.doc ? (PD.doc.bms = PD.doc.bms || []) : []; }
	function pageIndex(id) { if (!PD.doc) return -1; for (var i = 0; i < PD.doc.pages.length; i++) if (PD.doc.pages[i].id === id) return i; return -1; }
	function changed(note) { if (note != null) made = note; PD.commit(); render(); }

	/* ---------- the PDF's own outline ---------- */
	async function readOutline(doc) {
		var s = doc.srcs[0]; if (!s || !s.pdf) return;
		var ol; try { ol = await s.pdf.getOutline(); } catch (e) { return; } if (!ol || !ol.length || PD.doc !== doc) return;
		var out = [];
		async function walk(list, lv) {
			for (var i = 0; i < list.length && out.length < 3000; i++) {
				var it = list[i], dest = it.dest, pi = -1, y = null;
				try {
					if (typeof dest === "string") dest = await s.pdf.getDestination(dest);
					if (Array.isArray(dest) && dest.length) { var ref = dest[0]; pi = typeof ref === "number" ? ref : await s.pdf.getPageIndex(ref); var kind = dest[1] && dest[1].name; if (kind === "XYZ" && typeof dest[3] === "number") y = dest[3]; else if ((kind === "FitH" || kind === "FitBH") && typeof dest[2] === "number") y = dest[2]; }
				} catch (e) { pi = -1; }
				var page = pi >= 0 ? doc.pages.filter(function (p) { return p.src === 0 && p.index === pi; })[0] : null;
				out.push({ id: M.newId("b"), t: String(it.title || "Untitled").replace(/\s+/g, " ").trim() || "Untitled", pg: page ? page.id : null, y: y, lv: Math.min(lv, 5) });
				if (it.items && it.items.length) await walk(it.items, lv + 1);
			}
		}
		await walk(ol, 0);
		if (PD.doc !== doc || !out.length) return;
		doc.bms = out; doc.bmFrom = "pdf"; doc.bm0 = JSON.stringify(out); made = null;
		PD.hist.reset(PD.snapshot()); render();
		if (!PD.S.bmAsked && !PD.bmOn() && out.length >= 3) PD.toast("This PDF has " + out.length + " bookmarks: tap 🔖 to see them", 3500);
	}
	PD.on("open", function () { selId = null; made = null; if (!PD.switching) query = ""; if (busy) busy.stop = true; render(); var d = PD.doc; if (!d || d._keep) return; readOutline(d).then(function () { if (PD.doc === d && !bms().length && d.pages.length >= 12) made = "This PDF has no bookmarks. Make them from its table of contents or headings:"; render(); }); });
	PD.on("history", render); PD.on("layout", function () { if (PD.bmOn()) markCur(); }); PD.on("cur", markCur);

	/* ---------- making them ---------- */
	async function textPages(stopper, prog) {
		var pages = [], n = PD.doc.pages.length;
		for (var i = 0; i < n; i++) {
			if (stopper.stop) return null; var p = PD.doc.pages[i];
			if (p.blank || !p.proxy) { pages.push({ lines: [], rows: [], H: p.H }); continue; }
			try { var tc = await p.proxy.getTextContent(); pages.push({ lines: M.groupText(tc.items, tc.styles), rows: M.rowsOf(tc.items), H: p.H }); } catch (e) { pages.push({ lines: [], rows: [], H: p.H }); }
			if (i % 10 === 9) { prog((i + 1) / n, "Reading page " + (i + 1) + " of " + n + "..."); await new Promise(function (r) { setTimeout(r, 0); }); }
		}
		return pages;
	}
	var tess = null;
	function loadTess() { if (window.Tesseract) return Promise.resolve(); if (tess) return tess; tess = new Promise(function (res, rej) { var sc = document.createElement("script"); sc.src = "https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.min.js"; sc.onload = res; sc.onerror = function () { tess = null; rej(new Error("Could not load the text reader. Check your connection.")); }; document.head.appendChild(sc); }); return tess; }
	async function ocrPages(stopper, prog) {
		await loadTess(); prog(0.01, "Getting the text reader ready (about 5 MB, once)...");
		var worker = await window.Tesseract.createWorker("eng"), n = PD.doc.pages.length, pages = [];
		try {
			for (var i = 0; i < n; i++) {
				if (stopper.stop) break; var p = PD.doc.pages[i]; prog(i / n, "Reading the pictures of the pages: " + (i + 1) + " of " + n + "... (Stop keeps what is read so far)");
				if (p.blank || !p.proxy) { pages.push({ lines: [], rows: [], H: p.H }); continue; }
				var vp0 = p.proxy.getViewport({ scale: 1, rotation: (p.rot0 + p.rot) % 360 }), sc = Math.min(2.2, 1500 / vp0.width), vp = p.proxy.getViewport({ scale: sc, rotation: (p.rot0 + p.rot) % 360 }), cv = document.createElement("canvas");
				cv.width = Math.round(vp.width); cv.height = Math.round(vp.height); var ctx = cv.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, cv.width, cv.height);
				await p.proxy.render({ canvasContext: ctx, viewport: vp }).promise;
				var r = await worker.recognize(cv, {}, { blocks: true, text: false }), lines = [], H = cv.height / sc;
				((r.data && r.data.blocks) || []).forEach(function (b) { (b.paragraphs || []).forEach(function (pa) { (pa.lines || []).forEach(function (l) { var t = String(l.text || "").replace(/\s+/g, " ").trim(), bb = l.bbox; if (!t || !bb || (l.confidence != null && l.confidence < 45)) return; var h = (bb.y1 - bb.y0) / sc; lines.push({ text: t, x: bb.x0 / sc, y: H - bb.y1 / sc, size: Math.max(4, h * 0.82) }); }); }); });
				pages.push({ lines: lines, rows: lines, H: H }); cv.width = cv.height = 1;
			}
		} finally { try { await worker.terminate(); } catch (e) {} }
		while (pages.length < n) pages.push({ lines: [], rows: [], H: 0 });
		return pages;
	}
	function adopt(res, how) {
		var list = res.items.map(function (b) { var p = PD.doc.pages[b.pi]; return { id: M.newId("b"), t: b.t, pg: p ? p.id : null, y: b.y, lv: b.lv | 0 }; });
		PD.doc.bms = list; PD.doc.bmFrom = how;
		var note = res.how === "toc" ? "Made from the table of contents" + (res.sure ? "." : ". The page numbers are a best guess: check a few and fix them with ⇅ or Set page.") : "Made from the headings. Check them: rename, indent or delete with the buttons under a bookmark.";
		changed(note + (how === "ocr" ? " (read from the pictures of the pages)" : "") + " They are saved into the PDF when you download it.");
		PD.toast(list.length + " bookmarks made", 2500);
	}
	async function make(useOcr) {
		if (!PD.doc) return PD.toast("Open a PDF first"); if (busy) return;
		if (bms().length && !window.confirm("Replace the " + bms().length + " bookmarks you have with new ones?")) return;
		var stopper = busy = { stop: false }, doc = PD.doc; render();
		var prog = function (f, msg) { if (busy !== stopper) return; var bar = panel.querySelector(".pd-bm-prog i"), nt = panel.querySelector(".pd-bm-note"); if (bar) bar.style.width = Math.round(Math.max(0, Math.min(1, f)) * 100) + "%"; if (nt) nt.textContent = msg; };
		try {
			var pages = useOcr ? await ocrPages(stopper, prog) : await textPages(stopper, prog);
			if (PD.doc !== doc) return; if (!pages) { made = "Stopped."; return; }
			var res = M.makeBookmarks(pages);
			if (res.how === "scanned" && !useOcr) { made = "This PDF is scanned (its pages are pictures), so there is no text to find headings in. Read the pictures first (OCR). It takes a few seconds a page."; busy = null; render(true); return; }
			if (!res.items.length) { made = "No table of contents or headings were found. Add bookmarks yourself with + Add."; return; }
			adopt(res, useOcr ? "ocr" : "text");
		} catch (e) { console.error(e); made = "Something went wrong: " + ((e && e.message) || e); }
		finally { if (busy === stopper) busy = null; render(); }
	}

	/* ---------- the panel ---------- */
	function show(on) { if (compact()) PD.S.bmM = on; else PD.S.bm = on; PD.S.bmAsked = true; PD.saveS(); render(); if (PD.doc) setTimeout(function () { PD.emit("room"); }, 30); }
	PD.toggleBookmarks = function () { show(!PD.bmOn()); };
	btn.onclick = PD.toggleBookmarks;
	function curPageId() { var p = PD.doc && PD.doc.pages[PD.cur]; return p && p.id; }
	function markCur() {
		if (!PD.bmOn() || !PD.doc) return; var list = bms(), cur = PD.cur, best = null;
		list.forEach(function (b) { var i = pageIndex(b.pg); if (i >= 0 && i <= cur && (!best || i >= pageIndex(best.pg))) best = b; });
		[].forEach.call(panel.querySelectorAll(".pd-bmr"), function (r) { r.classList.toggle("is-cur", !!best && r.dataset.id === best.id); });
	}
	function render(scanned) {
		var on = PD.bmOn() && !!PD.doc; panel.hidden = !on; btn.setAttribute("aria-pressed", String(on)); if (!on) return;
		var list = bms(), html = '<div class="pd-bm-h"><b>Bookmarks</b><span class="pd-note">' + (list.length || "") + '</span>' + PD.sideBtn() + '<button type="button" class="pd-ib pd-bm-x" data-a="close" aria-label="Close bookmarks">&#10005;</button></div>';
		html += '<div class="pd-bm-act">' + (busy ? '<button type="button" class="pd-btn" data-a="stop">Stop</button>' : '<button type="button" class="pd-btn pd-btn--primary" data-a="make" title="Find the table of contents or the headings and make bookmarks">&#10024; Make bookmarks</button><button type="button" class="pd-btn" data-a="add" title="Add a bookmark for the page you are on">+ Add</button>' + (list.length ? '<button type="button" class="pd-btn pd-bm-del" data-a="clear" title="Delete every bookmark in this PDF (asks first; Undo brings them back)">&#128465; Delete all</button>' : "")) + '</div>';
		if (scanned === true && !busy) html += '<div class="pd-bm-act"><button type="button" class="pd-btn pd-btn--primary" data-a="ocr">Read the pages (OCR)</button></div>';
		html += busy ? '<div class="pd-bm-prog"><i></i></div><div class="pd-bm-note">Working...</div>' : '<div class="pd-bm-note">' + esc(made || "") + '</div>';
		if (list.length > 1 && !busy) html += '<div class="pd-bm-find"><span class="pd-bm-qw"><input type="search" class="pd-bm-q" placeholder="Search ' + list.length + ' bookmarks" aria-label="Search the bookmarks" value="' + esc(query) + '" spellcheck="false" autocomplete="off"><button type="button" class="pd-bm-qx" data-a="qclear" title="Clear the search (Esc)" aria-label="Clear the search"' + (query ? "" : " hidden") + '>&#10005;</button></span><span class="pd-bm-qn" aria-live="polite"></span></div>';
		html += '<div class="pd-bm-list" role="tree">';
		if (!list.length) html += '<div class="pd-bm-empty">No bookmarks yet. <b>&#10024; Make bookmarks</b> finds the table of contents or the headings; <b>+ Add</b> marks the page you are on.</div>';
		list.forEach(function (b, i) {
			var pi = pageIndex(b.pg), sel = b.id === selId, ed = b.id === editId;
			html += '<div class="pd-bmr' + (sel ? " is-sel" : "") + (ed ? " is-edit" : "") + (pi < 0 ? " is-gone" : "") + '" data-id="' + b.id + '" data-lv="' + b.lv + '" role="treeitem" aria-level="' + (b.lv + 1) + '"><button type="button" class="pd-bmr-t" data-a="go" style="padding-left:' + (0.55 + b.lv * 1.1) + 'em" title="' + (pi < 0 ? "Its page was deleted" : "Go to page " + (pi + 1)) + '"><span class="pd-bmr-n">' + esc(b.t) + '</span><span class="pd-bmr-p">' + (pi < 0 ? "&ndash;" : pi + 1) + "</span></button>" + (busy ? "" : '<button type="button" class="pd-bmr-e" data-a="edit" title="Edit this bookmark: rename, move, set page, delete" aria-label="Edit ' + esc(b.t) + '" aria-expanded="' + (b.id === editId) + '">&#9998;</button>');
			if (ed) html += '<div class="pd-bmr-tools" style="padding-left:' + (0.55 + b.lv * 1.1) + 'em"><button type="button" data-a="ren" title="Rename" aria-label="Rename">&#9998;</button><button type="button" data-a="out" title="Move left (one level up)" aria-label="Move left" ' + (b.lv ? "" : "disabled") + '>&#8676;</button><button type="button" data-a="in" title="Move right (under the one above)" aria-label="Move right" ' + (i && b.lv <= list[i - 1].lv ? "" : "disabled") + '>&#8677;</button><button type="button" data-a="up" title="Move up" aria-label="Move up" ' + (i ? "" : "disabled") + '>&#8593;</button><button type="button" data-a="down" title="Move down" aria-label="Move down" ' + (i < list.length - 1 ? "" : "disabled") + '>&#8595;</button><button type="button" data-a="here" title="Point it at the page you are on now">Set page</button><button type="button" data-a="del" class="pd-bmr-del" title="Delete this bookmark (Undo brings it back)" aria-label="Delete">&#128465;</button><button type="button" data-a="edone" class="pd-bmr-done" title="Close the edit buttons">Done</button></div>';
			html += "</div>";
		});
		var ae = document.activeElement, had = ae && ae.classList && ae.classList.contains("pd-bm-q"), ss = had ? ae.selectionStart : 0;
		var ol = panel.querySelector(".pd-bm-list"), keep = ol ? ol.scrollTop : 0;
		panel.innerHTML = html + "</div>"; markCur(); filter();
		var nl = panel.querySelector(".pd-bm-list"); if (nl) nl.scrollTop = keep;
		if (had) { var q2 = panel.querySelector(".pd-bm-q"); if (q2) { q2.focus(); try { q2.setSelectionRange(ss, ss); } catch (x) {} } }
		if (revealNext) { revealNext = false; reveal(); }
	}
	// scroll the bookmark list (only the list, never the page) so the clicked bookmark, else the one for the page you are on, is in view
	var revealNext = false;
	function reveal(center) {
		var l = panel.querySelector(".pd-bm-list"), r = panel.querySelector(".pd-bmr.is-sel:not([hidden])") || panel.querySelector(".pd-bmr.is-cur:not([hidden])"); if (!l || !r) return;
		var lt = l.getBoundingClientRect(), rt = r.getBoundingClientRect(), top = rt.top - lt.top + l.scrollTop;
		if (center) l.scrollTop = Math.max(0, top - (l.clientHeight - rt.height) / 2);
		else if (rt.top < lt.top) l.scrollTop = top - 8; else if (rt.bottom > lt.bottom) l.scrollTop = top + rt.height - l.clientHeight + 8;
	}
	/* ---------- search: every word must be in the title (capitals and accents ignored); the chapters above a match stay as context ---------- */
	var query = "", editId = null;
	function norm(t) { return String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); }
	function mark(t, words) {
		var n = norm(t), hit = new Array(t.length + 1).fill(false); if (n.length !== t.length) return esc(t);
		words.forEach(function (w) { var i = 0; while ((i = n.indexOf(w, i)) >= 0) { for (var k = i; k < i + w.length; k++) hit[k] = true; i += w.length; } });
		var out = "", on = false; for (var j = 0; j < t.length; j++) { if (hit[j] !== on) { out += on ? "</mark>" : "<mark>"; on = hit[j]; } out += esc(t[j]); } return out + (on ? "</mark>" : "");
	}
	function filter() {
		var list = bms(), rows = panel.querySelectorAll(".pd-bmr"), words = norm(query).split(/\s+/).filter(Boolean), qn = panel.querySelector(".pd-bm-qn"), byId = {};
		list.forEach(function (b, i) { byId[b.id] = i; });
		var show = list.map(function () { return !words.length; }), hit = list.map(function (b) { var n = norm(b.t); return words.length > 0 && words.every(function (w) { return n.indexOf(w) >= 0; }); }), count = 0;
		if (words.length) list.forEach(function (b, i) { if (!hit[i]) return; count++; show[i] = true; var lv = b.lv; for (var k = i - 1; k >= 0 && lv > 0; k--) if (list[k].lv < lv) { show[k] = true; lv = list[k].lv; } });
		[].forEach.call(rows, function (r) { var i = byId[r.dataset.id], b = list[i]; if (b == null) return; r.hidden = !show[i]; r.classList.toggle("is-ctx", words.length > 0 && !hit[i]); var n = r.querySelector(".pd-bmr-n"); if (n) n.innerHTML = words.length && hit[i] ? mark(b.t, words) : esc(b.t); });
		if (qn) qn.textContent = words.length ? (count ? count + " found" : "None found") : ""; var qx = panel.querySelector(".pd-bm-qx"); if (qx) qx.hidden = !query;
		var empty = panel.querySelector(".pd-bm-none"); if (words.length && !count) { if (!empty) { empty = document.createElement("div"); empty.className = "pd-bm-empty pd-bm-none"; panel.querySelector(".pd-bm-list").appendChild(empty); } empty.textContent = "No bookmark has those words. Ctrl+F searches the text of the whole PDF."; } else if (empty) empty.remove();
	}
	panel.addEventListener("input", function (e) { if (!e.target.classList.contains("pd-bm-q")) return; query = e.target.value; filter(); });
	panel.addEventListener("keydown", function (e) {
		var t = e.target;
		if (t.classList && t.classList.contains("pd-bm-q")) {
			if (e.key === "Escape" && query) { e.preventDefault(); t.value = query = ""; filter(); reveal(true); return; }
			if (e.key === "Enter" || e.key === "ArrowDown") { var first = panel.querySelector(".pd-bmr:not([hidden]):not(.is-ctx) .pd-bmr-t"); if (first) { e.preventDefault(); if (e.key === "Enter") first.click(); else first.focus(); } return; }
		}
		if ((e.key === "ArrowDown" || e.key === "ArrowUp") && t.classList && t.classList.contains("pd-bmr-t")) {
			var all = [].slice.call(panel.querySelectorAll(".pd-bmr:not([hidden]) > .pd-bmr-t")), i = all.indexOf(t), j = i + (e.key === "ArrowDown" ? 1 : -1);
			e.preventDefault(); if (j >= 0 && all[j]) all[j].focus(); else if (j < 0) { var q = panel.querySelector(".pd-bm-q"); if (q) q.focus(); }
		}
	});
	function goTo(b) {
		var pi = pageIndex(b.pg); if (pi < 0) return PD.toast("The page of this bookmark was deleted");
		var p = PD.doc.pages[pi], el = PD.pageEl(p), v = PD.view(); if (!el) return PD.goPage(pi);
		var dy = 0; if (b.y != null) { var pt = PD.vp(p).toView(p.x0, b.y); dy = Math.max(0, pt[1] - 12); }
		v.scrollTo({ top: el.offsetTop + dy - 8, behavior: "smooth" }); PD.cur = pi; PD.curMoved();
		if (compact()) show(false);
	}
	function rename(b) {
		var row = panel.querySelector('.pd-bmr[data-id="' + b.id + '"] .pd-bmr-t'); if (!row) return;
		row.outerHTML = '<input type="text" class="pd-bm-ed" value="' + esc(b.t) + '" aria-label="Bookmark name">';
		var inp = panel.querySelector(".pd-bm-ed"); inp.focus(); inp.select(); var done = false;
		function fin(ok) { if (done) return; done = true; var v = inp.value.replace(/\s+/g, " ").trim(); if (ok && v && v !== b.t) { b.t = v; changed(); } else render(); }
		inp.addEventListener("keydown", function (e) { e.stopPropagation(); if (e.key === "Enter") fin(true); else if (e.key === "Escape") fin(false); }); inp.addEventListener("blur", function () { fin(true); });
	}
	panel.addEventListener("click", function (e) {
		var b0 = e.target.closest("button"); if (!b0) return; var a = b0.dataset.a, row = b0.closest(".pd-bmr"), list = bms(), i = row ? list.findIndex(function (x) { return x.id === row.dataset.id; }) : -1, b = list[i];
		if (a === "side") return PD.flipSide(); if (a === "close") return show(false); if (a === "make") return make(false); if (a === "ocr") return make(true); if (a === "stop") { if (busy) busy.stop = true; return; }
		if (a === "qclear") { query = ""; var qi = panel.querySelector(".pd-bm-q"); if (qi) { qi.value = ""; qi.focus(); } filter(); reveal(true); return; }
		if (a === "clear") { if (window.confirm("Delete ALL " + list.length + " bookmarks in this PDF?\n(To clear the search instead, press the \u2715 in the search box.)")) { PD.doc.bms = []; selId = null; changed(""); } return; }
		if (a === "add") { var p = PD.doc.pages[PD.cur], nb = { id: M.newId("b"), t: "Page " + (PD.cur + 1), pg: p.id, y: null, lv: 0 }, at = list.length; for (var k = 0; k < list.length; k++) if (pageIndex(list[k].pg) > PD.cur) { at = k; break; } if (at > 0) nb.lv = Math.min(list[at - 1].lv, 5); list.splice(at, 0, nb); selId = nb.id; editId = nb.id; revealNext = true; changed(); rename(nb); return; }
		if (!b) return;
		if (a === "go") {
			selId = b.id;
			if (editId && editId !== b.id) { editId = null; render(); }
			else [].forEach.call(panel.querySelectorAll(".pd-bmr"), function (r) { r.classList.toggle("is-sel", r.dataset.id === b.id); });
			goTo(b); return;
		}
		if (a === "edit") { editId = editId === b.id ? null : b.id; selId = b.id; revealNext = true; render(); return; }
		if (a === "edone") { editId = null; render(); return; }
		if (a === "ren") return rename(b);
		if (a === "del") { list.splice(i, 1); selId = null; editId = null; PD.toast("Bookmark deleted (Ctrl+Z brings it back)"); return changed(); }
		if (a === "out") { b.lv = Math.max(0, b.lv - 1); return changed(); } if (a === "in") { if (i) b.lv = Math.min(list[i - 1].lv + 1, b.lv + 1, 5); return changed(); }
		if (a === "up" && i > 0) { list.splice(i - 1, 0, list.splice(i, 1)[0]); return changed(); } if (a === "down" && i < list.length - 1) { list.splice(i + 1, 0, list.splice(i, 1)[0]); return changed(); }
		if (a === "here") { b.pg = curPageId(); b.y = null; PD.toast("Now goes to page " + (PD.cur + 1)); return changed(); }
	});
	panel.addEventListener("keydown", function (e) { e.stopPropagation(); });
	document.addEventListener("keydown", function (e) { var t = e.target; if (e.ctrlKey || e.metaKey || e.altKey || !PD.doc || (t && /INPUT|TEXTAREA|SELECT/.test(t.tagName)) || PD.isEditing()) return; if (e.key === "b" || e.key === "B") PD.toggleBookmarks(); });
	PD.renderBookmarks = render;

	/* ---------- writing them into the downloaded PDF (pdf-lib low level: /Outlines with /First /Last /Next /Prev /Parent /Count, /Dest [page /XYZ null top null]) ---------- */
	PD.writeOutline = function (L, out, destOf, inPlace) {
		if (inPlace && PD.doc.bm0 && JSON.stringify(bms()) === PD.doc.bm0) return;   // the file's own bookmarks, not touched: they are already in it
		var list = bms().filter(function (b) { return pageIndex(b.pg) >= 0; }); if (!list.length) { if (inPlace && PD.doc.bmFrom) out.catalog.delete(L.PDFName.of("Outlines")); return; }
		var ctx = out.context, tree = M.bmTree(list), rootRef = ctx.nextRef(), pages = out.getPages();
		function build(nodes, parentRef) {
			var refs = nodes.map(function () { return ctx.nextRef(); }), total = 0;
			nodes.forEach(function (nd, k) {
				var b = nd.b, pi = pageIndex(b.pg), d = destOf(pi, b.y), dict = { Title: L.PDFHexString.fromText(b.t), Parent: parentRef, Dest: [pages[pi].ref, L.PDFName.of("XYZ"), null, d == null ? null : L.PDFNumber.of(Math.round(d * 100) / 100), null] };
				if (k > 0) dict.Prev = refs[k - 1]; if (k < nodes.length - 1) dict.Next = refs[k + 1];
				if (nd.kids.length) { var sub = build(nd.kids, refs[k]); dict.First = sub.first; dict.Last = sub.last; dict.Count = L.PDFNumber.of(-nd.kids.length); }
				ctx.assign(refs[k], ctx.obj(dict)); total++;
			});
			return { first: refs[0], last: refs[refs.length - 1], count: total };
		}
		var top = build(tree, rootRef);
		ctx.assign(rootRef, ctx.obj({ Type: "Outlines", First: top.first, Last: top.last, Count: L.PDFNumber.of(top.count) }));
		out.catalog.set(L.PDFName.of("Outlines"), rootRef);
	};
	render();
})();

/* MES PDF Editor: export with pdf-lib (text and shapes stay vector), flatten mode (pages become pictures), print. Uses PD. */
(function () {
	"use strict";
	var PD = window.PD, M = PD.M, $ = PD.$;
	var STD = { "Helvetica": "Helvetica", "Helvetica-Bold": "HelveticaBold", "Helvetica-Oblique": "HelveticaOblique", "Helvetica-BoldOblique": "HelveticaBoldOblique", "Times-Roman": "TimesRoman", "Times-Bold": "TimesRomanBold", "Times-Italic": "TimesRomanItalic", "Times-BoldItalic": "TimesRomanBoldItalic", "Courier": "Courier", "Courier-Bold": "CourierBold", "Courier-Oblique": "CourierOblique", "Courier-BoldOblique": "CourierBoldOblique" };
	function dataBytes(url) { var b = atob(url.split(",")[1]), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
	function col(L, hex) { var c = M.hexToRgb(hex); return L.rgb(c[0], c[1], c[2]); }

	// inPlace: the edits are drawn on the opened PDF itself, so its form fields, links, title and attachments stay
	async function vector(inPlace) {
		var L = window.PDFLib, s0 = PD.doc.srcs[0], plan = null, out = null;
		if (inPlace) { if (!s0) return null; plan = M.inPlacePlan(PD.doc.pages, s0.proxies.length); if (!plan) return null; out = await L.PDFDocument.load(s0.bytes, { updateMetadata: false }); if (out.getPageCount() !== s0.proxies.length) return null; }
		else out = await L.PDFDocument.create();
		var src = {}, fonts = {}, imgs = {};
		async function getSrc(i) { if (!src[i]) src[i] = await L.PDFDocument.load(PD.doc.srcs[i].bytes, { updateMetadata: false }); return src[i]; }
		async function font(a) { var n = PD.fontName(a); if (!fonts[n]) fonts[n] = await out.embedFont(L.StandardFonts[STD[n]]); return fonts[n]; }
		async function image(id) { if (!imgs[id]) { var d = PD.images[id].data, b = dataBytes(d); imgs[id] = /^data:image\/png/.test(d) ? await out.embedPng(b) : await out.embedJpg(b); } return imgs[id]; }
		async function pngImage(canvas) { var d = canvas.toDataURL("image/png"); return out.embedPng(dataBytes(d)); }
		for (var pi = 0; pi < PD.doc.pages.length; pi++) {
			var p = PD.doc.pages[pi], page;
			if (plan) {
				if (plan[pi].own != null) page = out.getPage(pi);
				else if (p.blank) page = out.insertPage(pi, [p.W, p.H]);
				else { var si = await getSrc(p.src), ci = await out.copyPages(si, [p.index]); page = out.insertPage(pi, ci[0]); }
			} else if (p.blank) page = out.addPage([p.W, p.H]); else { var s = await getSrc(p.src), cp = await out.copyPages(s, [p.index]); page = out.addPage(cp[0]); }
			if (p.rot) page.setRotation(L.degrees((((page.getRotation().angle + p.rot) % 360) + 360) % 360));
			for (var ai = 0; ai < p.annots.length; ai++) await draw(L, out, page, p.annots[ai], font, image, pngImage);
			if (pi % 8 === 7) await new Promise(function (r) { setTimeout(r, 0); });
		}
		if (PD.writeOutline) try { PD.writeOutline(L, out, function (pi, y) { var p = PD.doc.pages[pi]; return y == null ? p.y0 + p.H : y; }, !!plan); } catch (e) { console.error("bookmarks", e); }
		out.setProducer("MES PDF Editor (mes.fm/pdf)"); out.setModificationDate(new Date());
		return out.save();
	}
	async function draw(L, out, page, a, font, image, pngImage) {
		var O = function (v) { return v == null ? 1 : v; };
		switch (a.t) {
			case "pen": {
				if (a.pts.length === 1) { page.drawCircle({ x: a.pts[0][0], y: a.pts[0][1], size: a.width / 2, color: col(L, a.color), opacity: O(a.alpha) }); break; }
				var d = "M " + a.pts.map(function (q) { return q[0].toFixed(2) + " " + (-q[1]).toFixed(2); }).join(" L ");
				page.drawSvgPath(d, { x: 0, y: 0, borderColor: col(L, a.color), borderWidth: a.width, borderOpacity: O(a.alpha), borderLineCap: L.LineCapStyle.Round }); break; }
			case "rect": { var o = { x: a.x, y: a.y, width: a.w, height: a.h }; if (a.fill) { o.color = col(L, a.fill); o.opacity = O(a.alpha); } if (a.stroke && a.sw > 0) { o.borderColor = col(L, a.stroke); o.borderWidth = a.sw; } if (a.fill || (a.stroke && a.sw > 0)) page.drawRectangle(o); break; }
			case "ellipse": { var e = { x: a.x + a.w / 2, y: a.y + a.h / 2, xScale: a.w / 2, yScale: a.h / 2 }; if (a.fill) { e.color = col(L, a.fill); e.opacity = O(a.alpha); } if (a.stroke && a.sw > 0) { e.borderColor = col(L, a.stroke); e.borderWidth = a.sw; } if (a.fill || (a.stroke && a.sw > 0)) page.drawEllipse(e); break; }
			case "line": case "arrow": {
				var c = col(L, a.color), seg = function (x1, y1, x2, y2) { page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: a.sw, color: c, lineCap: L.LineCapStyle.Round }); }; seg(a.x1, a.y1, a.x2, a.y2);
				if (a.t === "arrow") { var ang = Math.atan2(a.y2 - a.y1, a.x2 - a.x1), len = Math.max(8, a.sw * 4); [Math.PI - 0.45, Math.PI + 0.45].forEach(function (dd) { seg(a.x2, a.y2, a.x2 + Math.cos(ang + dd) * len, a.y2 + Math.sin(ang + dd) * len); }); } break; }
			case "text": {
				if (a.bg) page.drawRectangle({ x: a.x, y: a.y, width: a.w, height: a.h, color: col(L, a.bg) });
				if (!(a.lines && a.lines.length)) break;
				if (a.raster) { var img = await pngImage(PD.rasterText(a, 3)); page.drawImage(img, { x: a.x, y: a.y, width: a.w, height: a.h }); break; }
				var f = await font(a), top = a.y + a.h;
				a.lines.forEach(function (line, i) { var t = line.replace(/\t/g, "    "), w = f.widthOfTextAtSize(t, a.size), dx = a.align === "center" ? (a.w - w) / 2 : a.align === "right" ? a.w - M.PAD - w : M.PAD; if (t) page.drawText(t, { x: a.x + dx, y: top - M.PAD - M.ASCENT * a.size - i * a.size * (a.lh || M.LINE_H), size: a.size, font: f, color: col(L, a.color) }); }); break; }
			case "img": { var im = await image(a.img); page.drawImage(im, { x: a.x, y: a.y, width: a.w, height: a.h }); break; }
			case "stamp": {
				var sc = col(L, a.color), th = Math.max(1, a.w * 0.13), P2 = function (u, v) { return { x: a.x + u * a.w, y: a.y + v * a.h }; }, ln = function (p1, p2) { page.drawLine({ start: p1, end: p2, thickness: th, color: sc, lineCap: L.LineCapStyle.Round }); };
				if (a.kind === "check") { ln(P2(0.1, 0.45), P2(0.38, 0.15)); ln(P2(0.38, 0.15), P2(0.92, 0.85)); } else if (a.kind === "cross") { ln(P2(0.15, 0.85), P2(0.85, 0.15)); ln(P2(0.85, 0.85), P2(0.15, 0.15)); } else page.drawCircle({ x: a.x + a.w / 2, y: a.y + a.h / 2, size: a.w * 0.36, color: sc }); break; }
			case "field": {   // a box for someone else: drawn on the page (so every viewer shows it) plus a real AcroForm field on top
				var blue = L.rgb(0.102, 0.451, 0.91), hf = await font({ font: "sans", bold: true });
				page.drawRectangle({ x: a.x, y: a.y, width: a.w, height: a.h, color: blue, opacity: 0.1, borderColor: blue, borderWidth: 0.8, borderOpacity: 1, borderDashArray: [4, 3] });
				var cap = M.fieldCaption(a) + (a.req !== false ? " *" : ""); if (M.winAnsiOk(cap)) page.drawText(cap, { x: a.x, y: a.y + a.h + 2.5, size: 7, font: hf, color: blue });
				if (a.kind === "sig" || a.kind === "initials") { var ly = a.y + a.h * 0.26; page.drawLine({ start: { x: a.x + a.h * 0.45, y: ly }, end: { x: a.x + a.w - 6, y: ly }, thickness: 0.8, color: blue }); if (a.kind === "sig") page.drawText("X", { x: a.x + a.h * 0.14, y: ly + 2, size: Math.max(7, a.h * 0.28), font: hf, color: blue }); }
				var form = out.getForm(), used = out.__mesNames || (out.__mesNames = form.getFields().reduce(function (o, f) { o[f.getName()] = 1; return o; }, {})), name = M.fieldName(a, used);
				if (a.kind === "sig") {
					var c2 = out.context, sd = c2.obj({ Type: "Annot", Subtype: "Widget", FT: "Sig", T: L.PDFHexString.fromText(name), TU: L.PDFHexString.fromText(M.fieldLabel(a)), Rect: [a.x, a.y, a.x + a.w, a.y + a.h], F: 4, Ff: a.req !== false ? 2 : 0, P: page.ref }), sref = c2.register(sd), sarr = page.node.Annots();
					if (sarr) sarr.push(sref); else page.node.set(L.PDFName.of("Annots"), c2.obj([sref])); form.acroForm.addField(sref);
				} else {
					var tf = form.createTextField(name); if (a.req !== false) tf.enableRequired();
					tf.addToPage(page, { x: a.x, y: a.y, width: a.w, height: a.h, borderWidth: 0, borderColor: undefined, backgroundColor: undefined, textColor: L.rgb(0, 0, 0) }); tf.setFontSize(Math.max(6, Math.min(12, a.h * 0.55)));
					try { tf.acroField.dict.set(L.PDFName.of("TU"), L.PDFHexString.fromText(M.fieldCaption(a))); } catch (e) {}
					if (a.kind === "date") try { var af = M.dateFmt(a.fmt)[2], js = function (f) { return out.context.obj({ S: "JavaScript", JS: L.PDFString.of(f + '("' + af + '");') }); }; tf.acroField.dict.set(L.PDFName.of("AA"), out.context.obj({ K: js("AFDate_KeystrokeEx"), F: js("AFDate_FormatEx") })); } catch (e) { console.error("date format", e); }
				}
				break; }
			case "note": {
				var rgb = M.hexToRgb(a.color || "#ffd54f"), ctx = out.context, annot = ctx.obj({ Type: "Annot", Subtype: "Text", Rect: [a.x, a.y - 18, a.x + 18, a.y], Contents: L.PDFHexString.fromText(a.text || ""), T: L.PDFHexString.fromText("Comment"), Name: "Comment", C: rgb, F: 4 }), ref = ctx.register(annot), arr = page.node.Annots();
				if (arr) arr.push(ref); else page.node.set(L.PDFName.of("Annots"), ctx.obj([ref])); break; }
		}
	}
	// flatten: every page becomes a picture (hidden text under covers is gone, file is bigger, text is no longer selectable)
	async function flatten(dpi, onProgress) {
		var L = window.PDFLib, out = await L.PDFDocument.create(), scale = dpi / 72, q = dpi >= 200 ? 0.9 : dpi >= 150 ? 0.86 : 0.8;
		for (var i = 0; i < PD.doc.pages.length; i++) {
			var p = PD.doc.pages[i], vp = PD.vp(p, scale), cv = document.createElement("canvas"); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height); var ctx = cv.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, cv.width, cv.height);
			if (!p.blank) await p.proxy.render({ canvasContext: ctx, viewport: p.proxy.getViewport({ scale: scale, rotation: (p.rot0 + p.rot) % 360 }) }).promise;
			PD.paintAll(ctx, vp, p.annots);
			var blob = await new Promise(function (r) { cv.toBlob(r, "image/jpeg", q); }), bytes = new Uint8Array(await blob.arrayBuffer()), img = await out.embedJpg(bytes), page = out.addPage([vp.width / scale, vp.height / scale]); page.drawImage(img, { x: 0, y: 0, width: vp.width / scale, height: vp.height / scale }); cv.width = cv.height = 1;
			if (onProgress) onProgress(i + 1, PD.doc.pages.length); await new Promise(function (r) { setTimeout(r, 0); });
		}
		if (PD.writeOutline) try { PD.writeOutline(L, out, function (pi, y) { var p = PD.doc.pages[pi], v = PD.vp(p, 1); return y == null ? v.height : v.height - v.toView(p.x0, y)[1]; }); } catch (e) { console.error("bookmarks", e); }
		out.setProducer("MES PDF Editor (mes.fm/pdf)"); return out.save();
	}
	PD.exportBytes = async function (opts, onProgress) {
		await PD.ensureLibs(); if (opts.flatten) return { bytes: await flatten(opts.dpi || 150, onProgress), flattened: true };
		try { var same = await vector(true); if (same) return { bytes: same, flattened: false }; } catch (e) { console.warn("not written in place", e); }
		try { return { bytes: await vector(), flattened: false }; }
		catch (e) { console.error(e); var enc = /encrypt/i.test(String(e && (e.name + e.message))); PD.toast(enc ? "This PDF is password protected, so the edited copy is saved as flattened pages." : "Could not keep the original page content, so the copy is saved as flattened pages.", 5000); return { bytes: await flatten(opts.dpi || 150, onProgress), flattened: true }; }
	};
	function save(bytes, name) { if (PD.saveCopy) return PD.saveCopy(bytes, name); var blob = new Blob([bytes], { type: "application/pdf" }), url = URL.createObjectURL(blob), a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 20000); }
	PD.saveFile = save;
	PD.exportDialog = function () {
		if (!PD.doc) return PD.toast("Open a PDF first"); PD.endEdit();
		var hasBlack = PD.doc.pages.some(function (p) { return p.annots.some(function (a) { return a.t === "rect" && /^#0{6}$/.test(a.fill || "") && !a.alpha; }); }), hasCover = PD.doc.pages.some(function (p) { return p.annots.some(function (a) { return a.t === "rect" && a.fill && !a.alpha && !a.stroke; }); }); var hasField = PD.doc.pages.some(function (p) { return p.annots.some(function (a) { return a.t === "field"; }); });
		PD.dialog('<h3>Download your PDF</h3><div class="pd-row"><input type="text" id="pd-x-name" aria-label="File name" value="' + M.esc(M.editedName(PD.doc.name)) + '"></div>' + (hasBlack ? '<p class="pd-note pd-warn"><b>You have black cover boxes.</b> They hide text on screen, but the words are still inside the file unless you flatten it.</p>' : hasCover ? '<p class="pd-note">Cover boxes hide what is under them on screen. To remove the hidden text from the file, flatten it.</p>' : "") + (hasField ? '<p class="pd-note">Your signature / name / date boxes become real fillable fields. Leave <b>Flatten pages</b> off, or they turn into plain pictures nobody can fill.</p>' : "") + '<label class="pd-chk"><input type="checkbox" id="pd-x-flat" ' + (hasBlack ? "checked" : "") + '><span><b>Flatten pages</b> (removes hidden text, so redactions are permanent; the file gets bigger and its text can no longer be selected)</span></label><div class="pd-row" id="pd-x-q" ' + (hasBlack ? "" : "hidden") + '><label class="pd-note">Quality <select id="pd-x-dpi" style="width:auto"><option value="100">Small (100 dpi)</option><option value="150" selected>Standard (150 dpi)</option><option value="220">High (220 dpi)</option></select></label></div><div class="pd-note" id="pd-x-st"></div><div class="pd-end"><button type="button" class="pd-btn" id="pd-x-no">Cancel</button><button type="button" class="pd-btn pd-btn--primary" id="pd-x-go">Download</button></div>');
		var flat = $("pd-x-flat"); flat.onchange = function () { $("pd-x-q").hidden = !flat.checked; }; $("pd-x-no").onclick = PD.closeDialog;
		$("pd-x-go").onclick = async function () {
			var name = ($("pd-x-name").value || "document.pdf").trim(); if (!/\.pdf$/i.test(name)) name += ".pdf"; $("pd-x-go").disabled = true; var st = $("pd-x-st");
			try { st.textContent = "Building the PDF..."; var r = await PD.exportBytes({ flatten: flat.checked, dpi: +$("pd-x-dpi").value }, function (i, n) { st.textContent = "Rendering page " + i + " of " + n + "..."; }); if ((await save(r.bytes, name)) === false) { st.textContent = ""; $("pd-x-go").disabled = false; return; } if (!PD.doc.home) PD.dirty = false; PD.status(); PD.closeDialog(); PD.toast("Downloaded " + name + " (" + M.formatBytes(r.bytes.length) + ")", 3500); }
			catch (e) { console.error(e); st.textContent = "Something went wrong: " + ((e && e.message) || e); $("pd-x-go").disabled = false; }
		};
	};
	PD.printPdf = async function () {
		if (!PD.doc) return PD.toast("Open a PDF first"); PD.endEdit();
		if (PD.printBytes) { try { PD.toast("Preparing to print..."); return await PD.printBytes((await PD.exportBytes({ flatten: false })).bytes, PD.doc.name); } catch (e) { return PD.toast("Could not print: " + ((e && e.message) || e), 5000); } }
		var win = window.open("", "_blank"); try { PD.toast("Preparing to print..."); var r = await PD.exportBytes({ flatten: false }), url = URL.createObjectURL(new Blob([r.bytes], { type: "application/pdf" })); if (win) { win.location.href = url; } else { var a = document.createElement("a"); a.href = url; a.target = "_blank"; document.body.appendChild(a); a.click(); a.remove(); } setTimeout(function () { URL.revokeObjectURL(url); }, 120000); }
		catch (e) { if (win) win.close(); PD.toast("Could not prepare the PDF for printing", 4000); }
	};
})();

/* MES PDF Editor: saving back to the file a PDF was opened from. doc.home = where it lives:
   { name, same(home) -> bool|Promise, ready() (optional: ask for permission inside the key press), changed() -> Promise<bool>, write(Uint8Array) -> Promise }.
   Made by the installed web app (manifest file_handlers -> launchQueue, below) and by the MES PDF desktop app (pdf-desktop/desktop.js,
   which also sets PD.pickHome = "Save as" and PD.saveCopy). A PDF opened with the normal file box has no home: Ctrl+S then shows Download. Uses PD. */
(function () {
	"use strict";
	var PD = window.PD, M = PD.M;
	// a question with buttons [[id, label, primary]] in the page's own dialog -> Promise of the id, or null when it is closed
	PD.ask = function (title, text, btns) {
		return new Promise(function (res) {
			var done = false; function fin(v) { if (done) return; done = true; res(v); }
			PD.dialog('<h3>' + M.esc(title) + '</h3><p class="pd-note">' + M.esc(text) + '</p><div class="pd-end">' + btns.map(function (b) { return '<button type="button" class="pd-btn' + (b[2] ? " pd-btn--primary" : "") + '" data-ask="' + b[0] + '">' + M.esc(b[1]) + '</button>'; }).join("") + '</div>', function () { fin(null); });
			var all = document.querySelectorAll("#pd-dlg [data-ask]"); [].forEach.call(all, function (b) { b.onclick = function () { fin(b.getAttribute("data-ask")); PD.closeDialog(); }; if (b.classList.contains("pd-btn--primary")) b.focus(); });
		});
	};
	PD.hasBlack = function () { return PD.doc.pages.some(function (p) { return p.annots.some(function (a) { return a.t === "rect" && /^#0{6}$/.test(a.fill || "") && !a.alpha; }); }); };
	var OVER = [["copy", "Save a copy instead", 1], ["over", "Save over it", 0], ["no", "Cancel", 0]], ONLY = [["over", "Save", 1], ["no", "Cancel", 0]];
	function choices() { return PD.pickHome ? OVER : ONLY; }
	/* Save to doc.home (or, with as = true or no home yet, to a place picked with PD.pickHome). Resolves true when the file was written. */
	async function run(as) {
		PD.endEdit(); var d = PD.doc, h = as ? null : d.home, ans;
		if (h) {
			if (h.ready) await h.ready();
			if (await h.changed()) { ans = await PD.ask(h.name + " was changed by another program", "It is not the same as when you opened it here. Saving over it loses those other changes.", choices()); if (ans === "copy") h = null; else if (ans !== "over") return false; }
		}
		var flat = PD.hasBlack();
		if (h && flat && !d.flatOk) {
			ans = await PD.ask("Save with the black boxes made permanent?", "So nobody can read what is under your black boxes, every page is saved as a picture. The text of " + h.name + " can no longer be selected or searched, and this cannot be undone in the file.", choices());
			if (ans === "copy") h = null; else if (ans === "over") d.flatOk = true; else return false;
		}
		if (!h) { if (!PD.pickHome) return false; h = await PD.pickHome(d.home && !as ? M.editedName(d.name) : d.name, d); if (!h) return false; }
		var rev = PD.snapshot(), r; PD.busy(true, "Saving " + h.name + "...");
		try { r = await PD.exportBytes({ flatten: flat, dpi: 150 }); } finally { PD.busy(false); }
		if (r.flattened && !flat && !d.flatOk && d.home === h) {
			ans = await PD.ask("Only pictures of the pages can be saved", "This PDF is locked with a password (or built in a way that can't be rewritten), so its pages can only be saved as pictures, without the password. Keep the original and save a copy?", choices());
			if (ans === "over") d.flatOk = true; else if (ans === "copy" && PD.pickHome) { h = await PD.pickHome(M.editedName(d.name), d); if (!h) return false; } else return false;
		}
		await h.write(r.bytes instanceof Uint8Array ? r.bytes : new Uint8Array(r.bytes));
		var first = !d.savedOnce; d.savedOnce = true; d.home = h; d.name = h.name; PD.dirty = PD.snapshot() !== rev; PD.status(); PD.emit("saved", d);
		PD.toast("Saved " + h.name + (first ? ". What you added stays editable until you close this PDF." : ""), first ? 4500 : 2000);
		return true;
	}
	PD.saving = null;   // tabs.js waits for it: a save must finish before another PDF is shown
	PD.saveHome = function (as) {
		if (!PD.doc) { PD.toast("Open a PDF first"); return Promise.resolve(false); }
		if (PD.saving) return PD.saving;
		var p = run(!!as).catch(function (e) { console.error(e); PD.toast("Not saved: " + ((e && e.message) || e), 7000); return false; }).then(function (ok) { PD.saving = null; return ok; });
		PD.saving = p; return p;
	};
	/* open a file that has a home; a PDF that is already open is shown again instead of opened twice */
	var chain = Promise.resolve();
	PD.openHome = function (file, home) {
		chain = chain.then(async function () {
			var docs = PD.openDocs ? PD.openDocs() : [];
			for (var i = 0; i < docs.length; i++) if (docs[i].home && await docs[i].home.same(home)) { await PD.showDoc(docs[i]); return true; }
			var before = PD.doc; await PD.open(file); if (!PD.doc || PD.doc === before) return false;
			PD.doc.home = home; PD.emit("saved", PD.doc); return true;
		}).catch(function (e) { console.error(e); PD.toast("Could not open " + home.name, 5000); return false; });
		return chain;
	};
	/* the installed web app: "Open with MES PDF" (mes.fm/pdf/manifest.webmanifest file_handlers) hands over file handles, so Ctrl+S can write back */
	PD.handleHome = function (h, f) {
		var lm = f.lastModified;
		return {
			name: f.name, handle: h,
			same: function (o) { return o.handle && h.isSameEntry ? h.isSameEntry(o.handle) : false; },
			ready: async function () { if (h.requestPermission && (await h.requestPermission({ mode: "readwrite" })) !== "granted") throw new Error("the browser was not allowed to write to " + f.name + ". Use Download PDF for a copy."); },
			changed: async function () { return (await h.getFile()).lastModified !== lm; },
			write: async function (u8) { var w = await h.createWritable(); await w.write(u8); await w.close(); lm = (await h.getFile()).lastModified; }
		};
	};
	PD.openHandles = async function (list) { for (var i = 0; i < list.length; i++) { if (list[i].kind === "directory") continue; var f = await list[i].getFile(); await PD.openHome(f, PD.handleHome(list[i], f)); } };
	PD.homeInit = function () {
		if (window.MESPdfDesk) return;
		// the Install button (Chrome / Edge / Brave offer it) and, once the builds are uploaded (desktop.json), the desktop downloads
		var ib = PD.$("pd-install"), note = PD.$("pd-instnote"), ev = null;
		if (ib) {
			window.addEventListener("beforeinstallprompt", function (e) { e.preventDefault(); ev = e; ib.hidden = false; });
			ib.onclick = function () { if (!ev) return; ev.prompt(); ev.userChoice.then(function (r) { if (r && r.outcome === "accepted") ib.hidden = true; ev = null; }); };
			window.addEventListener("appinstalled", function () { ib.hidden = true; note.textContent = "Installed. Now make it the default, as described above."; });
			if (window.matchMedia && matchMedia("(display-mode: standalone)").matches) note.textContent = "You are using the installed app: only making it the default is left.";
			fetch("/pdf/desktop.json", { cache: "no-cache" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
				var list = j ? [["mac", "Mac (Apple chip)"], ["macIntel", "Mac (Intel)"], ["msstore", "Microsoft Store"], ["win", "Windows"]].filter(function (x) { return j[x[0]]; }) : []; if (!list.length) return;
				PD.$("pd-dlrow").innerHTML = list.map(function (x) { return '<a class="tu-btn tu-btn--primary" href="' + M.esc(j[x[0]]) + '" rel="nofollow">' + x[1] + "</a> "; }).join(""); PD.$("pd-desk").hidden = false;
			}).catch(function () {});
		}
		if ("launchQueue" in window) window.launchQueue.setConsumer(function (lp) {
			if (lp.files && lp.files.length) PD.openHandles([].slice.call(lp.files)).then(function () { if (PD.doc && PD.doc.home) PD.toast("Ctrl+S (Cmd+S on a Mac) saves back to " + PD.doc.name, 5000); });
		});
	};
})();

/* MES PDF Editor: "Open in app" on mes.fm/pdf and "Open on mes.fm" in the apps (the same button, #pd-openin). Nothing is uploaded.
   - computer: a copy is saved to Downloads and mespdf://open?name=&size= starts the desktop app, which opens exactly that file (pdf-desktop/src/main.js);
   - phone: the share sheet hands the PDF itself to the MES PDF app;
   - back: the app saves the PDF and opens mes.fm/pdf#open=<name>, where the page asks for that file (an app can't put a file into a web page).
   A page can't know whether an app is installed, so the box always says where to get it. Uses PD. */
(function () {
	"use strict";
	var PD = window.PD, M = PD.M, $ = PD.$, desk = window.MESPdfDesk, phone = window.MESAppSave, dev = M.deviceOf(navigator.userAgent, navigator.maxTouchPoints || 0);
	function box(title, body, btns) { PD.dialog("<h3>" + title + "</h3>" + body + '<div class="pd-note" id="pd-oi-st" role="status"></div><div class="pd-end">' + btns + "</div>"); var x = $("pd-oi-x"); if (x) x.onclick = PD.closeDialog; }
	function btn(id, label, main) { return '<button type="button" class="pd-btn' + (main ? " pd-btn--primary" : "") + '" id="' + id + '">' + label + "</button>"; }
	function say(t) { var s = $("pd-oi-st"); if (s) s.textContent = t; }
	PD.on("open", function () { if (PD.doc && !PD.doc.snap0) PD.doc.snap0 = PD.snapshot(); });
	// the PDF as it is now; one that was not changed goes over as it came (a locked PDF stays as it is)
	async function now() {
		PD.endEdit(); var d = PD.doc, s = d.srcs[0];
		if (s && s.bytes && !d.savedOnce && d.snap0 === PD.snapshot()) return new Uint8Array(s.bytes);
		var r = await PD.exportBytes({ flatten: PD.hasBlack(), dpi: 150 }); return r.bytes instanceof Uint8Array ? r.bytes : new Uint8Array(r.bytes);
	}
	var BLACK = '<p class="pd-note pd-warn">Your black boxes are made permanent in this copy: its pages become pictures, so nobody can read what is under them.</p>';
	function get() {
		if (dev === "android") return '<a href="/mobile-apps#android-pdf" target="_blank" rel="noopener">Get it for Android</a>';
		if (dev === "ios") return '<a href="https://apps.apple.com/us/app/id6840862916" target="_blank" rel="noopener">Get it on the App Store</a>';
		return '<a href="/desktop-apps#pdf" target="_blank" rel="noopener">Get it for Mac and Windows</a>';
	}
	// an unknown link type does nothing in a hidden frame; in the page itself some browsers would show an error page or ask to leave
	function start(url) { var f = document.createElement("iframe"); f.hidden = true; f.style.display = "none"; f.src = url; document.body.appendChild(f); setTimeout(function () { f.remove(); }, 5000); }
	async function toApp() {
		var d = PD.doc, touch = dev === "android" || dev === "ios";
		if (!d && touch) return PD.toast("Open a PDF first");
		if (!d) { start(M.appLink()); return PD.toast("Starting MES PDF. Nothing happened? Get it at mes.fm/desktop-apps", 6000); }
		if (dev === "other") return PD.toast("The MES PDF app is for Mac, Windows, iPhone and Android. Use Download PDF here.", 5000);
		box("Open in the MES PDF app", (touch ? '<p class="pd-note">Press <b>Share</b>, then pick <b>MES PDF</b> in the list.</p>' : '<p class="pd-note">A copy is saved in your <b>Downloads</b> folder and opens in MES PDF. If the browser asks, allow it to open MES PDF.</p>')
			+ (PD.hasBlack() ? BLACK : "") + '<p class="pd-note">No MES PDF app' + (touch ? " in the list" : " yet, or nothing happens") + "? " + get() + (touch ? "." : ' (version 1.1 or newer).') + "</p>", btn("pd-oi-x", "Close") + btn("pd-oi-go", touch ? "Share" : "Open in MES PDF", 1));
		var go = $("pd-oi-go"), bytes, name = M.editedName(d.name); go.disabled = true; say("Getting the PDF ready...");   // made first: browsers only allow the next step right after a press
		try { bytes = await now(); if (d.snap0 === PD.snapshot() && !d.savedOnce) name = M.editedName(d.name).replace(/-edited\.pdf$/, ".pdf"); } catch (e) { console.error(e); return say("Could not get the PDF ready: " + ((e && e.message) || e)); }
		if (!go.isConnected) return; say("");
		var file = touch ? new File([bytes], name, { type: "application/pdf" }) : null;
		if (touch && !(navigator.canShare && navigator.canShare({ files: [file] }))) { say("This browser can't share files. Use Download PDF, then open the file from your Files app with MES PDF."); return; }
		go.disabled = false; go.focus();
		go.onclick = function () {
			if (touch) { navigator.share({ files: [file] }).then(PD.closeDialog, function (e) { if (e && e.name !== "AbortError") say("Could not share it: " + e.message); }); return; }
			PD.saveFile(bytes, name); say("Saved " + name + ". Starting MES PDF...");
			setTimeout(function () { start(M.appLink(name, bytes.length)); }, 400);
		};
	}
	async function toWeb() {
		var d = PD.doc;
		if (desk) {
			if (d && (!d.home || PD.dirty) && !(await PD.saveHome())) return;   // the browser opens the file on the disk, so it has to be there
			return desk.web(d ? d.home.path : "").catch(function (e) { PD.toast("Could not open the browser: " + e.message, 5000); });
		}
		if (!d) { window.open(M.webLink(), "_blank"); return; }
		var name = M.editedName(d.name);
		box("Open on mes.fm", '<p class="pd-note"><b>1.</b> Save the PDF on this phone.<br><b>2.</b> Open mes.fm/pdf and choose that PDF there. It is not uploaded.</p>' + (PD.hasBlack() ? BLACK : ""), btn("pd-oi-x", "Close") + btn("pd-oi-save", "1. Save", 1) + btn("pd-oi-go", "2. Open mes.fm"));
		$("pd-oi-save").onclick = async function () { this.disabled = true; say("Getting the PDF ready..."); try { var b = await now(); say(""); phone(new Blob([b], { type: "application/pdf" }), name); } catch (e) { say("Could not save it: " + ((e && e.message) || e)); } this.disabled = false; };
		$("pd-oi-go").onclick = function () { window.open(M.webLink(name), "_blank"); };
	}
	// mes.fm/pdf#open=name, opened by an app: ask for that PDF
	function asked() {
		var name = M.fromHash(location.hash); if (!name) return; history.replaceState(null, "", location.pathname + location.search);
		box("Open " + M.esc(name) + " here", '<p class="pd-note">Press <b>Choose the PDF</b> and pick <b>' + M.esc(name) + "</b>" + (dev === "mac" || dev === "win" ? ", or drag it onto this page from the folder MES PDF just showed you" : "") + ". It stays on your device.</p>", btn("pd-oi-x", "Close") + btn("pd-oi-go", "Choose the PDF", 1));
		$("pd-oi-go").onclick = function () { PD.closeDialog(); $("pd-file").click(); }; $("pd-oi-go").focus();
		var dlg = $("pd-modal"); dlg.ondragover = function (e) { e.preventDefault(); };
		dlg.ondrop = function (e) { e.preventDefault(); var l = [].filter.call(e.dataTransfer.files, function (f) { return /pdf/i.test(f.type) || /\.pdf$/i.test(f.name); }); if (l.length) { PD.closeDialog(); l.reduce(function (p, f) { return p.then(function () { return PD.open(f); }); }, Promise.resolve()); } };
	}
	PD.openInInit = function () {
		var b = $("pd-openin"), app = desk || phone; if (!b) return;
		if (app) { b.innerHTML = "&#8599; Open on mes.fm"; b.title = "Open this PDF on the mes.fm/pdf website in your browser"; }
		b.onclick = app ? toWeb : toApp; PD.openOnWeb = toWeb;
		if (!app) { asked(); window.addEventListener("hashchange", asked); }
	};
})();

/* PDF Editor: Find (Ctrl/Cmd+F) and the "Page [ n ] / N" box (2026-11-23). The shared bar is main_js/find-bar.js (MESFind).
   It searches the PDF's own text of every page (pdf.js getTextContent, grouped into lines by PDM.groupText, cached on the page as
   p._lines), lists the matches by page with a snippet, and highlights them on the page through the invisible text layer that
   Read aloud already uses (PD.textLayer: one span per line, span._li = line index). Text added with the tools is not searched.
   Pages with no text at all (scanned pictures) are counted and named in the note. */
(function () {
	"use strict";
	var F = window.MESFind, PD = window.PD, M = window.PDM, $ = function (id) { return document.getElementById(id); };
	if (!F || !PD || !M) return;
	var root = $("pd"), wrap = $("pd-findwrap");
	if (!root || !wrap) return;
	async function linesOf(p) {
		if (p.blank || !p.proxy) return [];
		if (!p._lines) { try { var tc = await p.proxy.getTextContent(); p._lines = M.readLines(tc.items, tc.styles); } catch (e) { p._lines = []; } }
		return p._lines;
	}
	var shown = [];   // hits currently painted
	async function search(q, o, progress) {
		if (!PD.doc) return { hits: [], note: "Open a PDF first" };
		var pages = PD.doc.pages, hits = [], empty = 0, total = 0, t0 = Date.now(), capped = false;
		for (var i = 0; i < pages.length; i++) {
			var p = pages[i]; if (p.blank) continue;
			if (!p._lines && Date.now() - t0 > 250) progress("Page " + (i + 1) + "/" + pages.length);
			var lines = await linesOf(p), pt = M.pageText(lines);
			if (!lines.length) { empty++; continue; }
			total++;
			var found = F.find(pt.s, q, { caseSensitive: o.caseSensitive, wholeWord: o.wholeWord, max: 5000 - hits.length });
			found.forEach(function (m) { hits.push({ g: i, gl: "Page " + (i + 1), text: pt.s, a: m[0], b: m[1], p: p, starts: pt.starts, lens: lines.map(function (l) { return l.text.length + 1; }) }); });
			if (hits.length >= 5000) { capped = true; break; }
		}
		var note = empty ? (empty === pages.length ? "This PDF has no text to search: its pages are pictures (a scan). Bookmarks → Make bookmarks can read them with OCR." : empty + (empty === 1 ? " page has" : " pages have") + " no text (scanned pictures) and could not be searched.") : "";
		var start = 0; for (var k = 0; k < hits.length; k++) if (hits[k].g >= PD.cur) { start = k; break; }
		return { hits: hits, note: note, capped: capped, start: start };
	}
	function rangesFor(h) {
		var el = PD.pageEl(h.p), tl = el && el.querySelector(".pd-tl"); if (!tl) return [];
		var byLi = {}; [].forEach.call(tl.childNodes, function (sp) { byLi[sp._li] = sp; });
		var parts = M.lineParts(h.starts, h.lens, h.a, h.b), out = [];
		parts.forEach(function (pt) { var sp = byLi[pt.li], tn = sp && sp.firstChild; if (!tn) return; var r = document.createRange(); r.setStart(tn, Math.min(pt.a, tn.length)); r.setEnd(tn, Math.min(pt.b, tn.length)); out.push(r); });
		return out;
	}
	var curHit = null;
	async function paintAll(scroll) {
		var hits = bar.hits(), pages = {};
		var cg = curHit ? curHit.g : PD.cur;   // only the pages round the current hit get a text layer: a common word in a big book is on every page
		hits.forEach(function (h) { if (Math.abs(h.g - cg) <= 2) pages[h.g] = h.p; });
		if (PD.tlKeep) { PD.tlKeep.find = Object.keys(pages).map(function (g) { return pages[g]; }); PD.tlSweep(); }
		for (var g in pages) await PD.textLayer(pages[g]);
		var all = [], cur = [];
		hits.forEach(function (h) { var rs = rangesFor(h); all = all.concat(rs); if (h === curHit) cur = rs; });
		F.paint(all, null);
		if (window.Highlight && CSS.highlights) { var hc = new Highlight(); cur.forEach(function (r) { hc.add(r); }); CSS.highlights.set("mes-find-cur", hc); }
		if (scroll && cur[0]) F.reveal(PD.view(), cur[0].getBoundingClientRect());
		else if (scroll && curHit) { var el = PD.pageEl(curHit.p); if (el) F.reveal(PD.view(), el.getBoundingClientRect()); }
	}
	var paintT = 0;
	function go(h) {
		curHit = h;
		var i = PD.doc.pages.indexOf(h.p); if (i >= 0 && i !== PD.cur) { PD.cur = i; PD.curMoved(); }
		var el = PD.pageEl(h.p); if (el && !el.querySelector(".pd-tl")) F.reveal(PD.view(), el.getBoundingClientRect());
		clearTimeout(paintT); paintT = setTimeout(function () { paintAll(true); }, 0);
	}
	function clear() { curHit = null; F.unpaint(); if (PD.tlKeep) { PD.tlKeep.find = []; PD.tlSweep(); } }
	var bar = F.bar({ mount: wrap, theme: "dark", groupWord: "pages", placeholder: "Find in this PDF…", search: search, go: go, clear: clear,
		onOpen: function () { wrap.hidden = false; $("pd-findbtn").setAttribute("aria-pressed", "true"); },
		onClose: function () { wrap.hidden = true; $("pd-findbtn").setAttribute("aria-pressed", "false"); } });
	function openFind() { if (!PD.doc) { PD.toast("Open a PDF first"); return; } var sel = String(getSelection() || ""); bar.open(sel); }
	$("pd-findbtn").onclick = function () { if (bar.isOpen()) bar.close(); else openFind(); };
	F.keys(root, { open: openFind, next: function () { if (bar.isOpen()) bar.next(); else openFind(); }, prev: function () { if (bar.isOpen()) bar.prev(); else openFind(); }, when: function () { return !!PD.doc; } });
	PD.on("open", function () { if (bar.isOpen()) bar.refresh(false); else clear(); });
	PD.on("layout", function () { if (bar.isOpen() && bar.hits().length) { clearTimeout(paintT); paintT = setTimeout(function () { paintAll(false); }, 60); } });
	PD.on("active", function () { if (bar.isOpen() && bar.hits().length) { clearTimeout(paintT); paintT = setTimeout(function () { paintAll(false); }, 60); } });   // the pane you use shows the matches
	/* page box */
	var pb = F.pageBox({ label: "Page", theme: "dark", aria: "Page number: type one and press Enter", onGo: function (n) { PD.goPage(n - 1); } });
	$("pd-pagebox").appendChild(pb.el);
	function syncPage() { pb.set(PD.doc ? PD.cur + 1 : 0, PD.doc ? PD.doc.pages.length : 0); }
	PD.on("cur", syncPage); PD.on("open", syncPage); PD.on("layout", syncPage); PD.on("history", syncPage); syncPage();
})();

/* Select and copy the PDF's own text (2026-11-28): in the Select tool the invisible text layer (PD.textLayer, one span per line,
   built in app.js for Read aloud / Find) takes the mouse, so you can drag over the page's text or double-click a word like in any
   PDF viewer, no Edit text needed. A small bar then offers Copy and Highlight (the highlight is an ordinary highlight box per line,
   so it can be moved, recoloured, undone and is saved into the PDF). Ctrl/Cmd+C works as usual. Scanned PDFs (pictures of pages)
   have no text layer, so nothing changes there. */
(function () {
	"use strict";
	var PD = window.PD; if (!PD) return;
	var $ = PD.$, root = $("pd");

	/* every page that gets drawn also gets its text layer, so text is selectable without pressing anything first */
	PD.on("rendered", function (p) { if (PD.textLayer) PD.textLayer(p); });
	PD.on("open", function () { hideBar(); });
	function sync() { root.classList.toggle("pd-tsel", PD.tool === "select"); if (PD.tool !== "select") hideBar(); }
	var setTool = PD.setTool; PD.setTool = function (id) { setTool(id); sync(); };
	sync();

	/* the bar */
	var bar = document.createElement("div"); bar.className = "pd-selbar"; bar.hidden = true;
	bar.innerHTML = '<button type="button" data-a="copy">⧉ Copy</button><button type="button" data-a="hl">▨ Highlight</button>';
	root.appendChild(bar);
	function hideBar() { bar.hidden = true; }
	function selRange() {
		var s = window.getSelection(); if (!s || s.isCollapsed || !s.rangeCount) return null;
		var r = s.getRangeAt(0), n = r.commonAncestorContainer; n = n.nodeType === 1 ? n : n.parentNode;
		if (!n || !n.closest || !n.closest(".pd-pages")) return null;
		var a = r.startContainer.parentNode, b = r.endContainer.parentNode;
		if (!(a.closest && a.closest(".pd-tl")) && !(b.closest && b.closest(".pd-tl"))) return null;
		return String(s).trim() ? r : null;
	}
	function showBar() {
		var r = selRange(); if (!r || PD.tool !== "select") { hideBar(); return; }
		var rs = r.getClientRects(), last = rs[rs.length - 1]; if (!last) { hideBar(); return; }
		var box = root.getBoundingClientRect(); bar.hidden = false;
		var x = Math.min(box.right - bar.offsetWidth - 6, Math.max(box.left + 6, last.right - bar.offsetWidth / 2)), y = last.bottom + 8;
		if (y + bar.offsetHeight > box.bottom - 6) y = rs[0].top - bar.offsetHeight - 8;
		bar.style.left = (x - box.left) + "px"; bar.style.top = (y - box.top) + "px";
	}
	var t = 0;
	document.addEventListener("selectionchange", function () { clearTimeout(t); t = setTimeout(function () { if (!selRange()) hideBar(); }, 60); });
	$("pd-split").addEventListener("pointerup", function () { setTimeout(showBar, 10); });
	$("pd-split").addEventListener("keyup", function (e) { if (e.shiftKey) showBar(); });
	PD.on("scroll", function () { if (!bar.hidden) showBar(); });
	bar.addEventListener("pointerdown", function (e) { e.preventDefault(); });   // keep the selection while pressing the bar
	bar.addEventListener("click", function (e) {
		var b = e.target.closest("button"); if (!b) return;
		var r = selRange(); if (!r) { hideBar(); return; }
		if (b.dataset.a === "copy") copy(r); else highlight(r);
	});

	/* copy: lines of the PDF become lines of text */
	function textOf(r) {
		var out = [], spans = [].slice.call(PD.paneOf(r.startContainer).pages.querySelectorAll(".pd-tl span")).filter(function (sp) { return r.intersectsNode(sp); });
		spans.forEach(function (sp) {
			var s = sp.textContent, a = 0, z = s.length;
			if (sp.contains(r.startContainer)) a = r.startOffset; if (sp.contains(r.endContainer)) z = r.endOffset;
			out.push(s.slice(a, z).replace(/\s+$/, ""));
		});
		return out.join("\n").trim() || String(window.getSelection()).trim();
	}
	function copy(r) {
		var txt = textOf(r);
		var done = function () { PD.toast("Copied " + (txt.length > 40 ? txt.length + " characters" : "“" + txt + "”")); };
		if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, fallback); else fallback();
		function fallback() { var ta = document.createElement("textarea"); ta.value = txt; ta.style.cssText = "position:fixed;left:-9999px"; document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); done(); } catch (x) { PD.toast("Press Ctrl+C to copy"); } ta.remove(); }
	}
	document.addEventListener("copy", function (e) {   // Ctrl/Cmd+C: same line breaks as the Copy button
		var r = selRange(); if (!r || !e.clipboardData) return;
		e.clipboardData.setData("text/plain", textOf(r)); e.preventDefault();
	});

	/* highlight: one box per line part, in PDF coordinates */
	function highlight(r) { PD.inPane(PD.paneOf(r.startContainer), function () { highlightIn(r); }); }
	function highlightIn(r) {
		var col = (PD.S && PD.S.prefs && PD.S.prefs.hl && PD.S.prefs.hl.color) || "#ffeb3b", touched = {}, n = 0;
		[].slice.call(r.getClientRects()).forEach(function (cr) {
			if (cr.width < 2 || cr.height < 2) return;
			var el = document.elementFromPoint(cr.left + cr.width / 2, cr.top + cr.height / 2), pe = el && el.closest && el.closest(".pd-page");
			if (!pe) { var pages = PD.view().querySelectorAll(".pd-page"); for (var i = 0; i < pages.length; i++) { var b = pages[i].getBoundingClientRect(); if (cr.top >= b.top - 2 && cr.bottom <= b.bottom + 2) { pe = pages[i]; break; } } }
			var p = pe && PD.page(pe.dataset.id); if (!p) return;
			var vp = PD.vp(p), pr = pe.getBoundingClientRect(), a = vp.toPdf(cr.left - pr.left, cr.top - pr.top), z = vp.toPdf(cr.right - pr.left, cr.bottom - pr.top);
			var x = Math.min(a[0], z[0]), y = Math.min(a[1], z[1]), w = Math.abs(a[0] - z[0]), h = Math.abs(a[1] - z[1]);
			if (w < 0.5 || h < 0.5) return;
			PD.addAnnot(p, { t: "rect", fill: col, stroke: null, sw: 0, alpha: 0.38, x: x, y: y, w: w, h: h }, true); touched[p.id] = p; n++;
		});
		if (!n) return;
		Object.keys(touched).forEach(function (k) { PD.repaint(touched[k]); });
		PD.commit(); window.getSelection().removeAllRanges(); hideBar();
		PD.toast("Highlighted. Undo with Ctrl+Z; click it with Select to move or recolour it.");
	}
})();

/* MES PDF Editor: several PDFs open at once (a tab strip over the editor), and the open PDFs, their edits, the page you were on,
   the zoom and Full window kept when this browser tab is refreshed. The files and edits are kept in this browser's IndexedDB
   ("mes-pdf-editor": store "src" = the PDF bytes, shared by tabs with the same file; store "tab" = one record per open PDF), and the
   list of tabs of THIS browser tab in sessionStorage, so another browser tab starts empty and a closed tab is forgotten
   (records not touched for 3 days are deleted when the page loads). Nothing leaves the browser. Started by app.js (PD.tabsInit). */
(function () {
	"use strict";
	var PD = window.PD, M = PD.M, $ = PD.$;
	var tabs = [], act = null, api = null, opening = 0, SKEY = "mes-pdf-editor:session", MAXB = 600 * 1024 * 1024, OLD = 3 * 864e5;

	/* ---------- IndexedDB ---------- */
	var dbp;
	function db() {
		if (!window.indexedDB) return Promise.reject(new Error("no IndexedDB"));
		return dbp || (dbp = new Promise(function (res, rej) { var r = indexedDB.open("mes-pdf-editor", 1); r.onupgradeneeded = function () { var d = r.result; if (!d.objectStoreNames.contains("tab")) d.createObjectStore("tab", { keyPath: "id" }); if (!d.objectStoreNames.contains("src")) d.createObjectStore("src"); }; r.onsuccess = function () { res(r.result); }; r.onerror = function () { dbp = null; rej(r.error); }; }));
	}
	function tx(stores, mode, fn) { return db().then(function (d) { return new Promise(function (res, rej) { var t = d.transaction(stores, mode), out = {}; fn(t, out); t.oncomplete = function () { res(out); }; t.onerror = t.onabort = function () { rej(t.error); }; }); }); }
	function getOne(store, key) { return tx([store], "readonly", function (t, o) { var r = t.objectStore(store).get(key); r.onsuccess = function () { o.v = r.result; }; }).then(function (o) { return o.v; }); }
	// a short key for a file: name, size and a hash of its first and last 64 KB (the same file opened twice is stored once)
	function srcKey(s) {
		if (s._key) return s._key; var b = s.bytes, h = 2166136261, n = b.length, i;
		function eat(a, z) { for (i = a; i < z; i++) { h ^= b[i]; h = Math.imul(h, 16777619); } }
		eat(0, Math.min(n, 65536)); eat(Math.max(65536, n - 65536), n);
		return (s._key = "f|" + n + "|" + (h >>> 0).toString(36) + "|" + String(s.name || "").slice(0, 80));
	}

	PD.srcKey = srcKey;

	/* ---------- this browser tab's list (sessionStorage) ---------- */
	function readMeta() { try { return JSON.parse(sessionStorage.getItem(SKEY) || "null"); } catch (e) { return null; } }
	function writeMeta() {
		try {
			var keep = tabs.filter(function (T) { return !T.noKeep; });
			sessionStorage.setItem(SKEY, JSON.stringify({ tabs: keep.map(function (T) { return T.id; }), names: keep.reduce(function (o, T) { o[T.id] = T.name; return o; }, {}), act: act && !act.noKeep ? act.id : null, win: api ? api.isWin() : false }));
		} catch (e) {}
	}

	/* ---------- the state of one tab ---------- */
	function newTab() { var T = { id: M.newId("t"), name: "PDF", doc: null, images: {}, hist: new M.History(80), cur: 0, dirty: false, zoom: 1, fit: true, off: 0 }; tabs.push(T); return T; }
	function offset() { var v = PD.view(), el = PD.pane().pages.children[PD.cur]; return el ? (v.scrollTop - el.offsetTop) / PD.zoom : 0; }
	function capture() { if (!act || !PD.doc) return; act.doc = PD.doc; act.images = PD.images; act.hist = PD.hist; act.cur = PD.cur; act.dirty = PD.dirty; act.zoom = PD.zoom; act.fit = !!PD.fitMode; act.off = offset(); act.name = PD.doc.name; act.split = PD.splitState(); twins(act); if (PD.notePlace) PD.notePlace(); }
	/* the same PDF open twice (PD.dupTab): the tabs share one doc, its history and its pictures, so an edit in one is an edit in the other */
	function twins(T) { if (T.doc) tabs.forEach(function (x) { if (x !== T && x.doc === T.doc) { x.dirty = T.dirty; x.name = T.name; } }); }
	function others(T) { return T.doc ? tabs.filter(function (x) { return x !== T && x.doc === T.doc; }) : []; }
	PD.placeOffset = offset;
	function blank() { PD.doc = null; PD.images = {}; PD.hist = new M.History(80); PD.sel = null; PD.setSplit("1"); PD.cur = 0; PD.dirty = false; PD.layout(); }
	function apply(T) {
		act = T; PD.doc = T.doc; PD.images = T.images; PD.hist = T.hist; PD.sel = null; PD.dropViews(); PD.setSplit(T.split || "1", T); PD.dirty = T.dirty;
		T.doc._keep = true; PD.zoomText();
		PD.switching = true; try { PD.layout(); PD.emit("open"); PD.emit("history"); } finally { PD.switching = false; }
		if (PD.fitMode && api) api.refit();
		PD.eachPane(function (v) { var el = v.pages.children[PD.cur]; if (el) v.el.scrollTop = el.offsetTop + (v.off0 || 0) * PD.zoom; PD.trackCurrent(); }); T.doc._placed = true;
		PD.status(); render(); writeMeta();
	}
	PD.tabCount = function () { return tabs.length; };
	PD.openDocs = function () { capture(); return uniq(tabs.filter(function (T) { return T.doc; })); };
	function uniq(l) { return l.map(function (T) { return T.doc; }).filter(function (d, i, a) { return a.indexOf(d) === i; }); }
	PD.dirtyDocs = function () { capture(); return uniq(tabs.filter(function (T) { return T.doc && T.dirty; })); };
	PD.showDoc = function (d) { if (act && act.doc === d && PD.doc === d) return Promise.resolve(); var T = tabs.filter(function (x) { return x.doc === d; })[0]; return T ? activate(T) : Promise.resolve(); };
	PD.closeTab = function () { return act ? close(act) : Promise.resolve(false); };
	// the same PDF in a second tab, at the same place
	PD.dupTab = function () {
		if (!act || !PD.doc) return; if (PD.isEditing && PD.isEditing()) PD.endEdit(); if (!PD.doc.share) PD.doc.share = M.newId("s"); capture(); var S = act, T = newTab(); tabs.splice(tabs.indexOf(T), 1); tabs.splice(tabs.indexOf(S) + 1, 0, T);
		["name", "doc", "images", "hist", "cur", "dirty", "zoom", "fit", "off"].forEach(function (k) { T[k] = S[k]; }); apply(T); saveNow(); PD.toast("The same PDF in a second tab. What you change in one shows in the other.", 4000);
	};
	PD.tabsOf = function (share) { capture(); return tabs.filter(function (T) { return T.doc && T.doc.share === share; }); };
	PD.tabsChanged = function () { render(); saveSoon(); };
	PD.stepTab = function (n) { if (tabs.length > 1) activate(tabs[(tabs.indexOf(act) + n + tabs.length) % tabs.length]); };
	PD.anyDirty = function () { capture(); return tabs.some(function (T) { return T.dirty; }); };

	/* ---------- keeping it for a refresh ---------- */
	var saveT;
	function saveSoon(ms) { clearTimeout(saveT); saveT = setTimeout(saveNow, ms == null ? 700 : ms); }
	function saveNow() {
		clearTimeout(saveT); if (PD.noKeep) return Promise.resolve(); if (!act || !PD.doc || act.doc !== PD.doc) return Promise.resolve(); capture(); var T = act, d = T.doc;
		var total = d.srcs.reduce(function (a, s) { return a + s.bytes.length; }, 0);
		if (total > MAXB) { if (!T.noKeep) { T.noKeep = true; writeMeta(); } return Promise.resolve(); }
		var rec = { id: T.id, t: Date.now(), name: d.name, srcs: d.srcs.map(srcKey), snap: PD.snapshot(), bmFrom: d.bmFrom || null, bm0: d.bm0 || null, cur: T.cur, off: T.off, zoom: T.zoom, fit: T.fit, dirty: T.dirty,
			images: Object.keys(T.images).reduce(function (o, k) { var r = T.images[k]; o[k] = { data: r.data, w: r.w, h: r.h }; return o; }, {}) };
		rec.share = d.share || null; rec.split = T.split;
		var all = [rec].concat(others(T).map(function (x) { return Object.assign({}, rec, { id: x.id, cur: x.cur, off: x.off, zoom: x.zoom, fit: x.fit, split: x.split }); }));
		writeMeta();
		return tx(["tab", "src"], "readwrite", function (t) { d.srcs.forEach(function (s) { if (!s._stored) { t.objectStore("src").put({ name: s.name, bytes: s.bytes, t: Date.now() }, srcKey(s)); s._stored = true; } }); all.forEach(function (r) { t.objectStore("tab").put(r); }); })
			.catch(function (e) { d.srcs.forEach(function (s) { s._stored = false; }); console.warn("PDF not kept for a refresh", e); });
	}
	// records of tabs closed or not opened for 3 days go, then the files no tab uses any more
	function cleanup() {
		var live = {}; tabs.forEach(function (T) { live[T.id] = 1; });
		return tx(["tab", "src"], "readwrite", function (t) {
			var ts = t.objectStore("tab"), used = {};
			ts.openCursor().onsuccess = function (e) {
				var c = e.target.result; if (c) { var r = c.value; if (!live[r.id] && r.t < Date.now() - OLD) c.delete(); else (r.srcs || []).forEach(function (k) { used[k] = 1; }); c.continue(); return; }
				t.objectStore("src").openKeyCursor().onsuccess = function (e2) { var k = e2.target.result; if (!k) return; if (!used[k.primaryKey]) t.objectStore("src").delete(k.primaryKey); k.continue(); };
			};
		}).catch(function () {});
	}
	function forget(T) { tx(["tab"], "readwrite", function (t) { t.objectStore("tab").delete(T.id); }).then(cleanup, function () {}); }

	// a tab listed after a refresh: its PDF is read back from IndexedDB the first time it is shown
	async function load(T) {
		var rec = await getOne("tab", T.id); if (!rec) throw new Error("gone");
		T.cur = rec.cur || 0; T.off = rec.off || 0; T.zoom = rec.zoom || 1; T.fit = rec.fit !== false; T.split = rec.split || "1";
		function joined() { var x = rec.share && tabs.filter(function (x) { return x !== T && x.doc && x.doc.share === rec.share; })[0]; if (x) { T.doc = x.doc; T.images = x.images; T.hist = x.hist; T.dirty = x.dirty; T.name = x.name; T.pend = false; } return !!x; }
		if (joined()) return;
		PD.busy(true, "Opening " + rec.name + "...");
		try {
			var srcs = [];
			for (var i = 0; i < rec.srcs.length; i++) { var r = await getOne("src", rec.srcs[i]); if (!r) throw new Error("gone"); var s = await PD.loadSource(r.bytes, r.name); s._key = rec.srcs[i]; s._stored = true; srcs.push(s); }
			if (joined()) return;   // the other tab of the same PDF got there first
			var d = JSON.parse(rec.snap);
			T.doc = { name: rec.name, share: rec.share || undefined, srcs: srcs, bms: d.bms || [], bmFrom: rec.bmFrom || undefined, bm0: rec.bm0 || undefined, pages: d.pages.map(function (q) { var p = Object.assign({}, q); p.proxy = q.blank ? null : srcs[q.src].proxies[q.index]; return p; }) };
			T.images = rec.images || {}; T.hist = new M.History(80); T.hist.reset(rec.snap); T.dirty = !!rec.dirty; T.name = rec.name; T.pend = false;
		} finally { PD.busy(false); }
		if (rec.share && PD.sameAsk) PD.sameAsk(T.doc);
	}
	async function activate(T) {
		if (PD.saving) await PD.saving;
		if (T === act && PD.doc === T.doc) return;
		if (PD.isEditing && PD.isEditing()) PD.endEdit();
		capture(); if (act && act !== T) saveNow();
		if (T.pend) {
			try { await load(T); }
			catch (e) { PD.toast(T.name + " could not be opened again" + (e && e.message === "gone" ? " (it was too big to keep, or the browser cleared it)." : "."), 5000); drop(T); if (act && act !== T && act.doc) apply(act); else { act = null; blank(); PD.emit("open"); render(); } return; }
		}
		apply(T);
	}
	function drop(T) { var i = tabs.indexOf(T); if (i >= 0) tabs.splice(i, 1); render(); writeMeta(); }
	async function close(T) {
		if (PD.saving) await PD.saving; if (PD.isEditing && PD.isEditing()) PD.endEdit();
		if (T === act) capture();
		if (others(T).length) { /* it stays open in the other tab: nothing is lost */ }
		else if (T.dirty && PD.pickHome) {   // the desktop app: Save / Don't save / Cancel
			await activate(T); var a = await PD.ask("Save the changes to " + T.name + "?", "Your changes are lost if you don't save them.", [["save", "Save", 1], ["lose", "Don't save", 0], ["no", "Cancel", 0]]);
			if (a === "save") { if (!(await PD.saveHome())) return false; } else if (a !== "lose") return false;
		} else if (T.dirty && !window.confirm(T.name + " has unsaved edits. Close it and lose them?")) return false;
		if (T.doc && !others(T).length && PD.sameBye) PD.sameBye(T.doc);
		var i = tabs.indexOf(T); drop(T); forget(T);
		if (T !== act) return;
		var next = tabs[Math.min(i, tabs.length - 1)];
		if (next) { act = null; activate(next); } else { act = null; blank(); PD.switching = true; try { PD.emit("open"); } finally { PD.switching = false; } PD.status(); render(); writeMeta(); }
	}

	/* ---------- opening: a PDF opened while another is open goes into a new tab ---------- */
	function wrapOpen(fn) {
		return async function () {
			if (PD.saving) await PD.saving;
			var prev = null; opening++;
			try {
				if (PD.doc) { capture(); saveNow(); prev = act; act = newTab(); blank(); render(); } else if (!act) { act = newTab(); }
				var mine = act; await fn.apply(PD, arguments);
				if (!PD.doc || act !== mine) { if (act === mine) { drop(mine); act = null; if (prev) apply(prev); else render(); } return; }
				mine.doc = PD.doc; mine.name = PD.doc.name; mine.doc._keep = true; render(); saveNow();
			} finally { opening--; }
		};
	}
	// a PDF that came from another window of the same PDF (same.js): make() -> { doc, images, dirty, snap }
	PD.openMade = wrapOpen(async function (name, make) { PD.busy(true, "Opening " + name + "..."); try { await PD.ensureLibs(); var r = await make(); PD.doc = r.doc; PD.images = r.images; PD.sel = null; PD.cur = 0; PD.dirty = r.dirty; PD.hist.reset(r.snap); PD.layout(true); PD.emit("open"); } finally { PD.busy(false); } });
	PD.open = wrapOpen(PD.open); PD.newBlank = wrapOpen(PD.newBlank);

	/* ---------- the strip ---------- */
	var strip, tabTog, tabsOff = false;
	try { tabsOff = localStorage.getItem("mes-pdf-editor:tabsoff") === "1"; } catch (e) {}
	// narrow editor (pd-compact): the tabs get their own full-width row under the top bar (they were squeezed to nothing beside the
	// buttons), and a "▤ N" button in the top row shows / hides that row to save height (choice kept in localStorage)
	function place() {
		if (!strip) return; var root = $("pd"), compact = root.classList.contains("pd-compact"), top = root.querySelector(".pd-top");
		if (compact) { if (strip.previousElementSibling !== top) top.parentNode.insertBefore(strip, top.nextSibling); strip.classList.add("pd-dtrow"); }
		else { var nm = $("pd-name"); if (nm && strip.previousElementSibling !== nm) nm.parentNode.insertBefore(strip, nm.nextSibling); strip.classList.remove("pd-dtrow"); }
		var on = tabs.length > 0;
		root.classList.toggle("pd-tabsoff", compact && on && tabsOff);
		if (tabTog) {
			tabTog.hidden = !(compact && on);
			tabTog.setAttribute("aria-pressed", String(!tabsOff));
			tabTog.innerHTML = '<span aria-hidden="true">&#9636;</span> ' + tabs.length + '<span class="pd-tt-c" aria-hidden="true">' + (tabsOff ? " &#9662;" : " &#9652;") + "</span>";
			tabTog.title = (tabsOff ? "Show" : "Hide") + " the row of open PDFs (" + tabs.length + " open)";
			tabTog.setAttribute("aria-label", tabTog.title);
		}
	}
	function render() {
		if (!strip) return; var root = $("pd"), on = tabs.length > 0; strip.hidden = !on; root.classList.toggle("pd-hastabs", on); place();
		strip.innerHTML = tabs.map(function (T) {
			var me = T === act, nth = T.doc ? tabs.filter(function (x) { return x.doc === T.doc; }).indexOf(T) : 0, nm = M.esc((T.name || "PDF") + (nth ? " (" + (nth + 1) + ")" : "")), dirty = me ? PD.dirty : T.dirty;
			return '<div class="pd-dt' + (me ? " is-on" : "") + '" role="tab" tabindex="' + (me ? 0 : -1) + '" aria-selected="' + me + '" draggable="true" data-id="' + T.id + '" title="' + nm + (T.noKeep ? " (too big to keep after a refresh)" : "") + '"><span class="pd-dt-n">' + nm + '</span>' + (dirty ? '<span class="pd-dt-d" aria-label="unsaved edits" title="Unsaved edits">●</span>' : "") + '<button type="button" class="pd-dt-x" data-x="' + T.id + '" aria-label="Close ' + nm + '" title="Close">✕</button></div>';
		}).join("") + '<button type="button" class="pd-dt-add" id="pd-dt-add" title="Open another PDF in a new tab (Ctrl+O)" aria-label="Open another PDF in a new tab">+</button>';
		var cur = strip.querySelector(".is-on"); if (cur && cur.scrollIntoView) { var r = cur.getBoundingClientRect(), s = strip.getBoundingClientRect(); if (r.left < s.left || r.right > s.right) strip.scrollLeft += r.left - s.left - 20; }
	}
	function byId(id) { return tabs.filter(function (T) { return T.id === id; })[0]; }
	function wire() {
		strip = $("pd-doctabs"); if (!strip) return;
		tabTog = document.createElement("button"); tabTog.type = "button"; tabTog.id = "pd-tabtog"; tabTog.className = "pd-ib pd-ib--txt"; tabTog.hidden = true;
		var nm0 = $("pd-name"); nm0.parentNode.insertBefore(tabTog, nm0);
		tabTog.addEventListener("click", function () { tabsOff = !tabsOff; try { localStorage.setItem("mes-pdf-editor:tabsoff", tabsOff ? "1" : "0"); } catch (e) {} place(); if (PD.layout) PD.layout(); });
		if (window.MutationObserver) { var c0 = null; new MutationObserver(function () { var c = $("pd").classList.contains("pd-compact"); if (c !== c0) { c0 = c; place(); } }).observe($("pd"), { attributes: true, attributeFilter: ["class"] }); }
		strip.addEventListener("click", function (e) { var x = e.target.closest("[data-x]"); if (x) { e.stopPropagation(); var T = byId(x.dataset.x); if (T) close(T); return; } if (e.target.closest("#pd-dt-add")) { $("pd-file").click(); return; } var t = e.target.closest(".pd-dt"); if (t) { var T2 = byId(t.dataset.id); if (T2) activate(T2); } });
		strip.addEventListener("auxclick", function (e) { if (e.button !== 1) return; var t = e.target.closest(".pd-dt"), T = t && byId(t.dataset.id); if (T) { e.preventDefault(); close(T); } });
		strip.addEventListener("mousedown", function (e) { if (e.button === 1 && e.target.closest(".pd-dt")) e.preventDefault(); });
		strip.addEventListener("keydown", function (e) {
			var t = e.target.closest(".pd-dt"); if (!t) return; var i = tabs.indexOf(byId(t.dataset.id)), j = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : -2;
			if (e.key === "Delete") { e.preventDefault(); close(tabs[i]); return; } if (e.key === "Enter" || e.key === " ") { e.preventDefault(); activate(tabs[i]); return; }
			if (j >= -1 && tabs[j]) { e.preventDefault(); activate(tabs[j]).then(function () { var el = strip.querySelector(".is-on"); if (el) el.focus(); }); }
		});
		// drag a tab along the strip to change the order
		var dragId = null;
		strip.addEventListener("dragstart", function (e) { var t = e.target.closest(".pd-dt"); if (!t) return; dragId = t.dataset.id; e.dataTransfer.effectAllowed = "move"; try { e.dataTransfer.setData("text/plain", t.title); } catch (x) {} });
		strip.addEventListener("dragover", function (e) { if (dragId) e.preventDefault(); });
		strip.addEventListener("drop", function (e) { if (!dragId) return; e.preventDefault(); var t = e.target.closest(".pd-dt"), A = byId(dragId), B = t && byId(t.dataset.id); dragId = null; if (!A || !B || A === B) return; var r = t.getBoundingClientRect(), after = e.clientX > r.left + r.width / 2; tabs.splice(tabs.indexOf(A), 1); tabs.splice(tabs.indexOf(B) + (after ? 1 : 0), 0, A); render(); writeMeta(); });
		strip.addEventListener("dragend", function () { dragId = null; });
	}

	/* ---------- start ---------- */
	PD.tabsInit = function (a) {
		api = a; wire();
		var st0 = PD.status; PD.status = function () { st0(); var nb = $("pd-nativebtn"); if (nb) nb.hidden = !PD.doc; if (act && act.doc === PD.doc && act.dirty !== PD.dirty) { act.dirty = PD.dirty; twins(act); render(); } else if (act && PD.doc && act.name !== PD.doc.name) { act.name = PD.doc.name; twins(act); render(); } };
		PD.on("history", function () { saveSoon(); }); PD.on("cur", function () { saveSoon(900); }); PD.on("layout", function () { saveSoon(900); });
		PD.on("scroll", function () { if (PD.doc) saveSoon(600); }); PD.on("panes", function () { saveSoon(); });
		window.addEventListener("pagehide", function () { saveNow(); }); document.addEventListener("visibilitychange", function () { if (document.hidden) saveNow(); });
		if (window.MutationObserver) { var w0 = a.isWin(); new MutationObserver(function () { var w = a.isWin(); if (w !== w0) { w0 = w; writeMeta(); } }).observe($("pd"), { attributes: true, attributeFilter: ["class"] }); }
		// Ctrl+Tab is taken by the browser: Alt+PageDown / Alt+PageUp go to the next / previous PDF
		document.addEventListener("keydown", function (e) { if (!e.altKey || tabs.length < 2 || (e.key !== "PageDown" && e.key !== "PageUp")) return; e.preventDefault(); var i = tabs.indexOf(act), j = (i + (e.key === "PageDown" ? 1 : -1) + tabs.length) % tabs.length; activate(tabs[j]); });
		var meta = readMeta();
		if (meta && meta.win && !a.isWin()) a.toggleWin(true);
		if (meta && meta.tabs && meta.tabs.length) {
			var back = meta.tabs.map(function (id) { return { id: id, name: (meta.names && meta.names[id]) || "PDF", pend: true, hist: new M.History(80), images: {} }; });
			tabs = back.concat(tabs); render();
			var first = byId(meta.act) || back[0];
			if (!PD.doc && !opening) activate(first).then(cleanup); else cleanup();
		} else cleanup();
		PD.status();
	};
})();

/* MES PDF Editor: recently opened PDFs (the list on the start screen and the Recent button).
   On mes.fm/pdf and in the phone app: IndexedDB "mes-pdf-recent", store "files" = { key, name, size, time, blob | handle | big }. A page can't open a file
   again by its place on the disk, so it keeps a copy of the PDF as it was opened; the installed web app gets a file handle and keeps that instead
   (it reads the file itself, and Save writes into it). Too big to copy (M.RECENT.one) = only the name is kept.
   In the desktop app PD.recentHost (pdf-desktop/desktop.js) keeps places on the disk: { list() -> [{ key, name, note, time }], open(key), forget(key | ""), on(bool | undefined) -> bool }.
   Nothing leaves the device. Uses PD. */
(function () {
	"use strict";
	var PD = window.PD, M = PD.M, $ = PD.$, desk = !!window.MESPdfDesk, OFF = "mes-pdf-editor:norecent", off = false;
	try { off = localStorage.getItem(OFF) === "1"; } catch (e) {}

	/* ---------- the store ---------- */
	var dbp;
	function db() {
		if (!window.indexedDB) return Promise.reject(new Error("no IndexedDB"));
		return dbp || (dbp = new Promise(function (res, rej) { var r = indexedDB.open("mes-pdf-recent", 1); r.onupgradeneeded = function () { r.result.createObjectStore("files", { keyPath: "key" }); }; r.onsuccess = function () { res(r.result); }; r.onerror = function () { dbp = null; rej(r.error); }; }));
	}
	function store(mode, fn) { return db().then(function (d) { return new Promise(function (res, rej) { var t = d.transaction("files", mode), q = fn(t.objectStore("files")); t.oncomplete = function () { res(q && q.result); }; t.onerror = t.onabort = function () { rej(t.error); }; }); }); }
	function all() { return store("readonly", function (s) { return s.getAll(); }).then(function (l) { return (l || []).sort(function (a, b) { return b.time - a.time; }); }); }
	async function put(rec) {
		await store("readwrite", function (s) { s.put(rec); });
		var drop = M.recentPrune((await all()).map(function (r) { return { key: r.key, size: r.blob ? r.blob.size : 0 }; }));
		if (drop.length) await store("readwrite", function (s) { drop.forEach(function (k) { s.delete(k); }); });
	}
	async function remember(file) {
		if (off || desk || !PD.doc || !PD.doc.srcs[0]) return;
		var s = PD.doc.srcs[0], rec = { key: PD.srcKey(s), name: file.name || PD.doc.name, size: s.bytes.length, time: Date.now() }, h = file.mesHandle;
		if (h) {   // the same file changed since last time has another key: one line per file
			rec.handle = h; var l = await all(); for (var i = 0; i < l.length; i++) if (l[i].handle && l[i].key !== rec.key && await h.isSameEntry(l[i].handle).catch(function () { return false; })) await forget(l[i].key);
		} else if (rec.size > M.RECENT.one) rec.big = true; else rec.blob = new Blob([s.bytes], { type: "application/pdf" });
		try { await put(rec); } catch (e) { console.warn("Not kept in the recent list", e); }   // storage full or switched off in the browser
		show();
	}
	function forget(key) { return store("readwrite", function (s) { if (key) s.delete(key); else s.clear(); }); }

	/* ---------- the place in each PDF: localStorage "mes-pdf-editor:places", kept while "Remember the PDFs I open" is on ---------- */
	var PL = "mes-pdf-editor:places", noteT, lastNote = "";
	function places() { try { var l = JSON.parse(localStorage.getItem(PL) || "[]"); return Array.isArray(l) ? l : []; } catch (e) { return []; } }
	function setPlaces(l) { try { if (l.length) localStorage.setItem(PL, JSON.stringify(l)); else localStorage.removeItem(PL); } catch (e) {} }
	function dropPlace(key) { lastNote = ""; setPlaces(key ? places().filter(function (x) { return x.k !== key; }) : []); }
	function placeKey(d) { return d.home && d.home.path || d._pk || (d.srcs[0] ? PD.srcKey(d.srcs[0]) : ""); }
	// with unsaved changes the file still has its old pages: the page is counted in the file, not in what is on the screen
	function filePage(d, i) { if (!PD.dirty) return i; for (; i >= 0; i--) { var p = d.pages[i]; if (p && !p.blank && p.src === 0) return p.index; } return 0; }
	PD.notePlace = function () {
		var d = PD.doc; if (off || !kept || !d || !d._placed) return; var k = placeKey(d); if (!k) return;
		var r = { k: k, n: d.name, p: PD.dirty && d.srcs[0] ? d.srcs[0].proxies.length : d.pages.length, cur: filePage(d, PD.cur), off: Math.round(PD.placeOffset()), z: PD.fitMode ? 0 : Math.round(PD.zoom * 1000) / 1000 }, s = JSON.stringify(r);
		if (s === lastNote) return; lastNote = s; r.t = Date.now(); setPlaces(M.placePut(places(), r));
	};
	function noteSoon() { clearTimeout(noteT); noteT = setTimeout(PD.notePlace, 500); }
	PD.on("cur", noteSoon); PD.on("layout", noteSoon); PD.on("saved", function () { lastNote = ""; noteSoon(); }); PD.on("scroll", noteSoon);
	window.addEventListener("pagehide", function () { PD.notePlace(); }); document.addEventListener("visibilitychange", function () { if (document.hidden) PD.notePlace(); });
	function goBack(d) {
		var r = off || !kept ? null : M.placeFind(places(), placeKey(d), d.name, d.pages.length), el, v = PD.view();
		if (r) {
			if (!r.z) PD.emit("room"); else if (Math.abs(r.z - PD.zoom) > 0.001) PD.setZoom(r.z);   // "room" = fit to the width now, not in a moment: that would move the page
			el = PD.pane().pages.children[Math.min(r.cur || 0, d.pages.length - 1)];
			if (el && (r.cur || r.off > 0)) { v.scrollTop = el.offsetTop + (r.off || 0) * PD.zoom; PD.trackCurrent(); if (r.cur > 0) PD.toast("Back on page " + (r.cur + 1) + " of " + d.pages.length + ", where you were", 3000); }
		}
		d._placed = true;
	}

	/* ---------- every opened PDF is noted ---------- */
	var open0 = PD.open, home0 = PD.openHome;
	PD.open = async function (file) { var was = PD.doc; await open0.apply(PD, arguments); if (PD.doc && PD.doc !== was) { if (file.mesPath) PD.doc._pk = file.mesPath; try { goBack(PD.doc); } catch (e) { PD.doc._placed = true; console.warn(e); } remember(file).catch(function () {}); } };
	PD.openHome = function (file, home) { if (home.handle) file.mesHandle = home.handle; if (home.path) file.mesPath = home.path; return home0.call(PD, file, home); };

	async function reopen(key) {
		var r = await store("readonly", function (s) { return s.get(key); }); if (!r) return show();
		var d = (PD.openDocs ? PD.openDocs() : []).filter(function (x) { return x.srcs[0] && PD.srcKey(x.srcs[0]) === key; })[0]; if (d) return PD.showDoc(d);
		if (r.handle) {
			var h = r.handle, f;
			if (h.requestPermission && (await h.requestPermission({ mode: "read" })) !== "granted") return gone(r, "The browser may not open " + r.name, "It asks before a page may read a file again. Press the PDF in the list once more and choose Allow, or choose the file yourself.");
			try { f = await h.getFile(); } catch (e) { return gone(r, r.name + " is not there any more", e && e.name === "NotFoundError" ? "It was moved, renamed or deleted, or it is on a disk that is not connected. Choose it where it is now, or take it off the list." : "The browser could not read it. Choose the file yourself, or take it off the list."); }
			return PD.openHome(f, PD.handleHome(h, f));
		}
		if (r.big || !r.blob) return gone(r, "Choose " + r.name + " again", "At " + M.formatBytes(r.size) + " it was too big to keep a copy of, so only its name is in the list.");
		return PD.open(new File([r.blob], r.name, { type: "application/pdf" }));
	}
	async function gone(r, title, text) {
		var a = await PD.ask(title, text, [["pick", "Choose the file", 1], ["drop", "Take it off the list", 0], ["no", "Cancel", 0]]);
		if (a === "pick") $("pd-file").click(); else if (a === "drop") { await forget(r.key); show(); }
	}
	var mine = {
		list: function () { return off ? Promise.resolve([]) : all().then(function (l) { return l.map(function (r) { return { key: r.key, name: r.name, note: M.formatBytes(r.size), time: r.time }; }); }); },
		open: reopen, forget: forget,
		on: function (v) { if (v !== undefined) { off = !v; try { if (off) localStorage.setItem(OFF, "1"); else localStorage.removeItem(OFF); } catch (e) {} if (off) forget("").catch(function () {}); } return !off; }
	};
	function host() { return PD.recentHost || mine; }

	/* ---------- the two lists ---------- */
	var box = $("pd-recent"), menu = $("pd-recmenu"), btn = $("pd-recbtn"), list = [], kept = true;
	function rows(l) {
		var pl = places();
		return l.map(function (r) {
			var k = M.esc(r.key), n = M.esc(r.name), at = M.placeFind(pl, r.key), pg = at && at.p > 1 ? "page " + (at.cur + 1) + " of " + at.p + " \u00b7 " : "";
			return '<div class="pd-rec" data-n="' + M.esc(M.recentNorm(r.name + " " + (r.note || ""))) + '"><button type="button" class="pd-rec-o" data-rk="' + k + '" title="' + n + (desk ? "\n" + M.esc(r.note || "") : "") + '"><b>' + n + "</b><small>" + M.esc(pg + M.ago(r.time, Date.now()) + (r.note ? " \u00b7 " + r.note : "")) + '</small></button><button type="button" class="pd-rec-x" data-rx="' + k + '" aria-label="Take ' + n + ' off the list" title="Take it off the list">\u2715</button></div>';
		}).join("");
	}
	function fill(el, head) {
		var q = el.querySelector(".pd-rec-q"), had = q ? q.value : "";
		el.innerHTML = head + (list.length > 9 ? '<input type="search" class="pd-rec-q" placeholder="Find a PDF" aria-label="Find a recent PDF" autocomplete="off" spellcheck="false">' : "")
			+ (list.length ? '<div class="pd-rec-l">' + rows(list) + '</div><div class="pd-rec-none" hidden>No PDF with that name.</div>' : "")
			+ (list.length ? '<div class="pd-rec-f">' + (desk ? "Only on this computer." : "Kept on this device only, as you opened them.") + ' <button type="button" class="pd-rec-c" data-rclear="1">Clear all</button></div>' : "");
		q = el.querySelector(".pd-rec-q"); if (q && had) { q.value = had; sift(el); }
	}
	function sift(el) { var q = el.querySelector(".pd-rec-q"), w = q ? q.value : "", n = 0; [].forEach.call(el.querySelectorAll(".pd-rec"), function (r) { r.hidden = !M.recentHit(r.dataset.n, w); if (!r.hidden) n++; }); var o = el.querySelector(".pd-rec-none"); if (o) o.hidden = n > 0; }
	async function show() {
		try { list = await host().list(); kept = await host().on(); } catch (e) { list = []; }
		var c = $("pd-reckeep"); if (c) c.checked = kept;
		box.hidden = !list.length && !kept; fill(box, '<div class="pd-rec-h">Recent PDFs</div>' + (list.length ? "" : '<div class="pd-rec-none">PDFs you open show up here, and open again on the page where you were.</div>'));
		fill(menu, '<div class="pd-rec-h">Recent PDFs</div>' + (list.length ? "" : '<div class="pd-rec-none">' + (kept ? "PDFs you open show up here." : "Nothing is kept: \u201cRemember the PDFs I open\u201d is off on the start screen.") + "</div>"));
		if (!menu.hidden) place();
	}
	PD.showRecent = show;
	function place() {   // under the button, inside the editor (which may fill the window)
		var root = $("pd").getBoundingClientRect(), a = btn.getBoundingClientRect(), b = a.width ? a : $("pd-more").getBoundingClientRect(), w = Math.min(380, root.width - 16);
		menu.style.width = w + "px"; menu.style.left = Math.max(8, Math.min(b.left - root.left, root.width - w - 8)) + "px"; menu.style.top = b.bottom - root.top + 4 + "px"; menu.style.maxHeight = Math.max(150, Math.min(root.bottom, window.innerHeight) - b.bottom - 14) + "px";
	}
	function shut() { if (menu.hidden) return; menu.hidden = true; btn.setAttribute("aria-expanded", "false"); }
	btn.addEventListener("click", function (e) {
		e.stopPropagation(); if (!menu.hidden) return shut(); var at = btn.getBoundingClientRect();
		show().then(function () { menu.hidden = false; btn.setAttribute("aria-expanded", "true"); place(); var q = menu.querySelector(".pd-rec-q, .pd-rec-o"); if (q && !(window.matchMedia && matchMedia("(pointer: coarse)").matches)) q.focus({ preventScroll: true }); });
		if (at.width && $("pd-morebar").contains(btn)) $("pd-morebar").hidden = true, $("pd-more").setAttribute("aria-expanded", "false");
	});
	document.addEventListener("pointerdown", function (e) { if (!menu.contains(e.target) && !btn.contains(e.target)) shut(); }, true);
	window.addEventListener("resize", shut);
	function fail(e) { console.error(e); PD.toast("Could not open it: " + ((e && e.message) || e), 5000); }
	[box, menu].forEach(function (el) {
		el.addEventListener("click", function (e) {
			var o = e.target.closest("[data-rk]"), x = e.target.closest("[data-rx]"), again = function () { return show().then(function () { var n = el.querySelector(".pd-rec-q, .pd-rec-o"); if (n && !el.hidden) n.focus({ preventScroll: true }); }); };
			if (o) { shut(); Promise.resolve(host().open(o.dataset.rk)).catch(fail); }
			else if (x) dropPlace(x.dataset.rx), host().forget(x.dataset.rx).then(again).catch(fail);
			else if (e.target.closest("[data-rclear]")) PD.ask("Clear the list of recent PDFs?", desk ? "Your PDF files stay where they are." : "The copies kept on this device are deleted too. Your own PDF files stay where they are.", [["yes", "Clear all", 1], ["no", "Cancel", 0]]).then(function (a) { if (a === "yes") { dropPlace(""); return host().forget("").then(show); } }).catch(fail);
		});
		el.addEventListener("input", function () { sift(el); });
		el.addEventListener("keydown", function (e) {
			e.stopPropagation(); if (e.key === "Escape" && el === menu) { e.preventDefault(); shut(); btn.focus(); return; }
			var os = [].filter.call(el.querySelectorAll(".pd-rec-o"), function (b) { return !b.parentNode.hidden; }), i = os.indexOf(document.activeElement);
			if (e.key === "Enter" && e.target.matches(".pd-rec-q")) { e.preventDefault(); if (os[0]) os[0].click(); }
			else if (e.key === "ArrowDown" && os[i + 1]) { e.preventDefault(); os[i + 1].focus(); }
			else if (e.key === "ArrowUp" && i > 0) { e.preventDefault(); os[i - 1].focus(); }
		});
	});
	var keep = $("pd-reckeep"); if (keep) keep.addEventListener("change", function () { if (!keep.checked) dropPlace(""); Promise.resolve(host().on(keep.checked)).then(show); });
	PD.on("open", function () { shut(); if (!PD.doc) show().then(function () { var e = $("pd-empty"); if (e) e.scrollTop = 0; }); });
	if (!desk) show();
})();

/* MES PDF Editor: split view and the side columns.
   Split view: the same PDF in 1, 2 (side by side / stacked) or 4 views, each with its own page, zoom and scroll (the panes of core.js; the first keeps the ids
   pd-view / pd-pages). The dividers can be dragged (double-click = halves, arrow keys too); where they are is kept for next time (PD.S.cut). The views of each open
   PDF are part of its tab (tabs.js: PD.splitState / PD.setSplit). Small screens show two at most.
   Columns: the page list and the bookmarks get a grip to make them wider or narrower, and a button that moves them to the other side; both are remembered. Uses PD. */
(function () {
	"use strict";
	var PD = window.PD, M = PD.M, $ = PD.$, root = $("pd"), split = $("pd-split"), btn = $("pd-splitbtn"), menu = $("pd-splitmenu");
	var COUNT = { "1": 1, "2h": 2, "2v": 2, "4": 4 }, mode = "1", wanted = "1", first = PD.panes[0]; first.wrap = first.el.parentNode;
	function small() { return root.classList.contains("pd-compact"); }

	/* ---------- the small bar over each view (only when there is more than one) ---------- */
	function barOf(v) {
		var b = v.wrap.querySelector(".pd-pbar"); v.bar = b;
		b.innerHTML = '<label class="pd-pb-p">Page <input type="text" inputmode="numeric" autocomplete="off" aria-label="Page in this view: type a number and press Enter"> / <span></span></label><span class="pd-pb-z"><button type="button" data-a="out" title="Zoom out" aria-label="Zoom out in this view">&minus;</button><button type="button" data-a="fit" title="Fit the page width">100%</button><button type="button" data-a="in" title="Zoom in" aria-label="Zoom in in this view">+</button></span><button type="button" data-a="only" title="Keep only this view" aria-label="Keep only this view">&#10005; <span class="pd-lbl">Only this</span></button>';
		var inp = b.querySelector("input");
		function go() { var n = parseInt(inp.value, 10); if (PD.doc && n) PD.inPane(v, function () { PD.goPage(Math.max(1, Math.min(PD.doc.pages.length, n)) - 1); }); show(v); }
		inp.addEventListener("keydown", function (e) { e.stopPropagation(); if (e.key === "Enter") { e.preventDefault(); go(); inp.select(); } else if (e.key === "Escape") { show(v, true); inp.blur(); } });
		inp.addEventListener("focus", function () { inp.select(); }); inp.addEventListener("change", go);
		b.addEventListener("click", function (e) {
			var x = e.target.closest("button"); if (!x || !PD.doc) return; PD.activate(v); var a = x.dataset.a;
			if (a === "out" || a === "in") PD.setZoom(M.zoomStep(PD.zoom, a === "in" ? 1 : -1)); else if (a === "fit") { var z = PD.fitWidth(); if (z) { PD.setZoom(z); PD.fitMode = true; } } else PD.setSplit("1");
		});
	}
	function show(v, force) {
		if (!v.bar || mode === "1") return; var n = PD.doc ? PD.doc.pages.length : 0, i = v.bar.querySelector("input"); if (force || document.activeElement !== i || i.value === "") i.value = n ? v.cur + 1 : ""; else if (+i.value !== v.cur + 1) i.value = v.cur + 1;
		i.style.width = Math.max(2, String(n).length) + 1.6 + "ch"; v.bar.querySelector(".pd-pb-p span").textContent = n; v.bar.querySelector('[data-a="fit"]').textContent = Math.round(v.zoom * 100) + "%";
	}
	function showAll() { PD.panes.forEach(function (v) { show(v); v.wrap.classList.toggle("is-act", v === PD.active()); }); }
	PD.on("pane", show); ["active", "layout", "history", "open"].forEach(function (n) { PD.on(n, showAll); });
	split.addEventListener("pointerdown", function (e) { var w = e.target.closest(".pd-pane"); if (w) PD.panes.forEach(function (v) { if (v.wrap === w) PD.activate(v); }); }, true);
	split.addEventListener("focusin", function (e) { var w = e.target.closest(".pd-pane"); if (w && !e.target.closest(".pd-pbar")) PD.panes.forEach(function (v) { if (v.wrap === w) PD.activate(v); }); });

	/* ---------- making and taking away views ---------- */
	function add() {
		var w = document.createElement("div"); w.className = "pd-pane pd-n" + PD.panes.length; w.innerHTML = '<div class="pd-pbar"></div><div class="pd-view"><div class="pd-pages"></div></div>'; split.insertBefore(w, $("pd-empty"));
		var v = PD.mkPane(w.querySelector(".pd-view"), w.querySelector(".pd-pages")); v.wrap = w; PD.panes.push(v); barOf(v); if (ro) ro.observe(v.el); return v;
	}
	function drop(v) {
		v.dead = true; if (v.io) v.io.disconnect(); clearTimeout(v.scrollT); if (ro) ro.unobserve(v.el);
		Object.keys(v.tasks).forEach(function (k) { try { v.tasks[k].cancel(); } catch (e) {} }); Object.keys(v.st).forEach(function (k) { clearTimeout(v.st[k]._rt); if (v.st[k]._dt) try { v.st[k]._dt.cancel(); } catch (e) {} });
		[].forEach.call(v.el.querySelectorAll("canvas"), function (c) { c.width = c.height = 0; }); v.wrap.remove(); PD.panes.splice(PD.panes.indexOf(v), 1);
	}
	function stateOf() { var l = []; PD.eachPane(function (v) { l.push({ cur: v.cur, off: PD.placeOffset(), zoom: v.zoom, fit: v.fit }); }); return l; }
	PD.splitState = function () { return mode === "1" ? "1" : { m: wanted, act: PD.panes.indexOf(PD.active()), p: stateOf() }; };
	function fits(m) { var n = root.classList.contains("pd-narrow"); return !small() ? m : m === "4" ? n ? "2v" : "2h" : m === "2v" && !n && window.innerHeight < 560 ? "2h" : m; }   // a phone: two views at most, and side by side when it is held sideways
	/* how = "1" | "2h" | "2v" | "4", or what splitState gave. tab = the tab being shown (tabs.js lays it out and scrolls it itself) */
	PD.setSplit = function (how, tab) {
		if (PD.isEditing && PD.isEditing()) PD.endEdit();
		var s = how && how.p ? how : null, m = s ? s.m : COUNT[how] ? how : "1", list = s ? s.p.slice() : tab ? [tab] : stateOf(), act = s ? s.act || 0 : tab ? 0 : PD.panes.indexOf(PD.active());
		if (!tab && !PD.doc && m !== "1") return PD.toast("Open a PDF first");
		wanted = m; m = fits(m);
		var n = COUNT[m], on = list[act] || list[0];
		while (list.length > n) { var k = list.length - 1; if (list[k] === on) k--; list.splice(k, 1); } while (list.length < n) list.push(Object.assign({}, on)); act = list.indexOf(on);
		mode = m; while (PD.panes.length > n) drop(PD.panes[PD.panes.length - 1]); while (PD.panes.length < n) add();
		PD.panes.forEach(function (v, i) { var q = list[i]; v.cur = Math.max(0, q.cur || 0); v.zoom = q.zoom || 1; v.fit = q.fit !== false; v.off0 = q.off || 0; });
		["1", "2h", "2v", "4"].forEach(function (x) { split.classList.toggle("is-" + x, x === m); }); root.classList.toggle("pd-split-on", n > 1); btn.setAttribute("aria-pressed", String(n > 1)); cut();
		PD.activate(PD.panes[act]); showAll(); if (tab || !PD.doc) return;
		PD.layout(); PD.emit("room");
		PD.eachPane(function (v) { var el = v.pages.children[v.cur]; if (el) v.el.scrollTop = el.offsetTop + v.off0 * v.zoom; PD.trackCurrent(); }); PD.zoomText(); PD.emit("panes");
	};
	PD.splitMode = function () { return mode; };
	PD.splitFit = function () { if (fits(wanted) !== mode) PD.setSplit(wanted); };   // the window became small or big again

	/* ---------- dividers ---------- */
	function part(x) { x = +x; return x > 0 ? Math.max(0.12, Math.min(0.88, x)) : 0.5; }
	function cut() {
		var c = PD.S.cut || {}, x = part(c.x), y = part(c.y), t = function (a) { return "minmax(0," + a + "fr) var(--pd-gap) minmax(0," + (1 - a) + "fr)"; };
		split.style.gridTemplateColumns = mode === "2h" || mode === "4" ? t(x) : "minmax(0,1fr)"; split.style.gridTemplateRows = mode === "2v" || mode === "4" ? t(y) : "minmax(0,1fr)";
		$("pd-cutx").setAttribute("aria-valuenow", Math.round(x * 100)); $("pd-cuty").setAttribute("aria-valuenow", Math.round(y * 100));
	}
	var roomT = 0; function room() { if (!roomT) roomT = setTimeout(function () { roomT = 0; PD.emit("room"); }, 70); }
	function setCut(x, y) { var c = PD.S.cut = Object.assign({}, PD.S.cut); if (x != null) c.x = part(x); if (y != null) c.y = part(y); cut(); room(); }
	function drag(el, move, done, twice) {
		el.addEventListener("pointerdown", function (e) {
			if (e.button > 0) return; e.preventDefault(); e.stopPropagation(); el.setPointerCapture(e.pointerId); el.classList.add("is-drag"); var any = false;
			function mv(ev) { any = true; move(ev); } function up() { el.classList.remove("is-drag"); el.removeEventListener("pointermove", mv); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up); if (any) done(); }
			el.addEventListener("pointermove", mv); el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
		});
		el.addEventListener("dblclick", function (e) { e.preventDefault(); e.stopPropagation(); twice(); done(); });
	}
	function keys(el, fn) { el.addEventListener("keydown", function (e) { var d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d) return; e.preventDefault(); e.stopPropagation(); fn(d[0], d[1]); PD.saveS(); }); }
	[["pd-cutx", 1, 0], ["pd-cuty", 0, 1], ["pd-cutc", 1, 1]].forEach(function (q) {
		var el = $(q[0]); drag(el, function (e) { var r = split.getBoundingClientRect(); setCut(q[1] ? (e.clientX - r.left) / r.width : null, q[2] ? (e.clientY - r.top) / r.height : null); }, PD.saveS, function () { setCut(q[1] ? 0.5 : null, q[2] ? 0.5 : null); });
		keys(el, function (x, y) { var c = PD.S.cut || {}; setCut(q[1] && x ? part(c.x) + x * 0.04 : null, q[2] && y ? part(c.y) + y * 0.04 : null); });
	});
	var ro = window.ResizeObserver ? new ResizeObserver(room) : null; if (ro) ro.observe(first.el);

	/* ---------- the menu ---------- */
	var PIC = { "1": "", "2h": '<path d="M12 3v14"/>', "2v": '<path d="M2 10h20"/>', "4": '<path d="M12 3v14M2 10h20"/>' }, NAME = { "1": "One view", "2h": "Side by side", "2v": "Stacked", "4": "Four views" };
	function fill() {
		var app = window.Capacitor || window.MESAppSave, h = '<div class="pd-sm-t">See different pages of this PDF at the same time</div><div class="pd-sm-g">' + ["1", "2h", "2v", "4"].map(function (m, i) { return fits(m) !== m ? "" : '<button type="button" data-m="' + m + '" aria-pressed="' + (m === mode) + '" title="' + NAME[m] + " (" + (i + 1) + ')"><svg viewBox="0 0 24 20" width="46" height="38" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="2" y="3" width="20" height="14" rx="1.5"/>' + PIC[m] + "</svg>" + NAME[m] + "</button>"; }).join("") + "</div>";
		h += '<button type="button" class="pd-sm-b" data-m="tab">&#10697; Same PDF in a new tab</button>' + (app || !PD.sameWindow ? "" : '<button type="button" class="pd-sm-b" data-m="win">&#10064; Same PDF in a new window</button>') + '<div class="pd-sm-n">What you change in one view, tab or window shows in the others.</div>';
		menu.innerHTML = h;
	}
	function shut() { if (menu.hidden) return; menu.hidden = true; btn.setAttribute("aria-expanded", "false"); }
	btn.addEventListener("click", function (e) {
		e.stopPropagation(); if (!menu.hidden) return shut(); var at = btn.getBoundingClientRect(), r = root.getBoundingClientRect(), more = $("pd-morebar");
		if (!PD.doc) return PD.toast("Open a PDF first"); if (more.contains(btn)) { at = $("pd-more").getBoundingClientRect(); more.hidden = true; $("pd-more").setAttribute("aria-expanded", "false"); }
		fill(); menu.hidden = false; btn.setAttribute("aria-expanded", "true"); var w = menu.offsetWidth; menu.style.left = Math.max(8, Math.min(at.left - r.left, r.width - w - 8)) + "px"; menu.style.top = at.bottom - r.top + 4 + "px"; menu.style.maxHeight = Math.max(150, Math.min(r.bottom, window.innerHeight) - at.bottom - 14) + "px"; menu.querySelector("button").focus({ preventScroll: true });
	});
	menu.addEventListener("click", function (e) { var b = e.target.closest("[data-m]"); if (!b) return; var m = b.dataset.m; shut(); if (m === "tab") PD.dupTab(); else if (m === "win") PD.sameWindow(); else PD.setSplit(m); });
	menu.addEventListener("keydown", function (e) { e.stopPropagation(); if (e.key === "Escape") { e.preventDefault(); shut(); btn.focus(); } });
	document.addEventListener("pointerdown", function (e) { if (!menu.contains(e.target) && !btn.contains(e.target)) shut(); }, true); window.addEventListener("resize", shut);

	/* ---------- the page list and the bookmarks: width and side ---------- */
	PD.sideBtn = function () { var r = PD.S.side === "right"; return '<button type="button" class="pd-ib pd-side" data-a="side" title="Move this column to the ' + (r ? "left" : "right") + ' side" aria-label="Move this column to the ' + (r ? "left" : "right") + ' side">' + (r ? "&#8676;" : "&#8677;") + "</button>"; };
	function widths() {
		root.classList.toggle("pd-right", PD.S.side === "right");
		[["thW", "--pd-thw"], ["bmW", "--pd-bmw"]].forEach(function (q) { if (PD.S[q[0]]) root.style.setProperty(q[1], PD.S[q[0]] + "px"); else root.style.removeProperty(q[1]); });
	}
	PD.flipSide = function () {
		PD.S.side = PD.S.side === "right" ? "left" : "right"; PD.saveS(); widths(); if (PD.renderBookmarks) PD.renderBookmarks();
		[].forEach.call(root.querySelectorAll("#pd-thumbs .pd-side"), function (b) { b.outerHTML = PD.sideBtn(); });
	};
	$("pd-thumbs").addEventListener("click", function (e) { if (e.target.closest(".pd-side")) { e.stopPropagation(); PD.flipSide(); } }, true);
	[["pd-thgrip", "pd-thumbs", "thW"], ["pd-bmgrip", "pd-bm", "bmW"]].forEach(function (q) {
		var g = $(q[0]), col = $(q[1]), key = q[2];
		function set(w) { PD.S[key] = w ? Math.round(Math.max(key === "thW" ? 84 : 150, Math.min(root.clientWidth * 0.5, w))) : 0; widths(); room(); }
		function done() { PD.saveS(); PD.emit("room"); if (key === "thW" && PD.redrawThumbs) PD.redrawThumbs(); }
		drag(g, function (e) { var r = col.getBoundingClientRect(); set(PD.S.side === "right" ? r.right - e.clientX : e.clientX - r.left); }, done, function () { set(0); });
		keys(g, function (x) { if (x) { set(col.offsetWidth + x * 16 * (PD.S.side === "right" ? -1 : 1)); done(); } });
	});
	widths(); barOf(first); cut();
})();

/* MES PDF Editor: the same PDF in a second WINDOW ("Same PDF in a new window"; a second tab inside the editor is PD.dupTab in tabs.js). The windows talk over a
   BroadcastChannel of this browser / this program: the new one (address #same=<id>) asks for the PDF and gets it from the one that has it, and every change after that
   goes to the others as a snapshot (the same one Undo uses). Nothing is uploaded. Saving into the file is done by the window that opened the file. Uses PD. */
(function () {
	"use strict";
	var PD = window.PD, M = PD.M, D = window.MESPdfDesk, ME = M.newId("w") + Math.random().toString(36).slice(2, 7), ch = null;
	if (!window.BroadcastChannel) return;
	function post(k, share, o) { if (ch) ch.postMessage(Object.assign({ k: k, s: share, from: ME }, o)); }
	function holder(share) { return PD.tabsOf(share)[0]; }
	function srcs(d, from) { return d.srcs.slice(from || 0).map(function (s) { return { name: s.name, bytes: s.bytes }; }); }
	function imgs(list) { var o = {}; Object.keys(list).forEach(function (k) { o[k] = { data: list[k].data, w: list[k].w, h: list[k].h }; }); return o; }
	function snapOf(T) { return T.doc === PD.doc ? PD.snapshot() : T.hist.stack[T.hist.i]; }
	PD.sameWindow = function () {
		if (!PD.doc) return PD.toast("Open a PDF first"); PD.endEdit(); var d = PD.doc; if (!d.share) d.share = M.newId("s"); listen(); PD.tabsChanged();
		if (D) return D.openSame(d.share, d.name).catch(function (e) { PD.toast("Could not open a window: " + e.message, 5000); });
		// noopener: the new window starts empty (else it would also get this tab's list of open PDFs)
		window.open(location.pathname + "#same=" + d.share, "_blank", "noopener,width=" + Math.round(Math.min(1100, screen.availWidth * 0.6)) + ",height=" + Math.round(screen.availHeight * 0.9));
		PD.toast("What you change in one window shows in the other.", 3500);
	};

	/* ---------- telling the others ---------- */
	var mute = false, told = {}, saving = {};
	function tell() { var d = PD.doc; if (mute || !ch || !d || !d.share) return; var n = d._told == null ? d.srcs.length : d._told; post("edit", d.share, { snap: PD.snapshot(), at: n, srcs: srcs(d, n), images: imgs(PD.images), dirty: PD.dirty, name: d.name }); d._told = d.srcs.length; told[d.share] = PD.dirty; }
	PD.on("history", tell);
	var st0 = PD.status; PD.status = function () { st0.apply(PD, arguments); var d = PD.doc; if (!mute && ch && d && d.share && told[d.share] !== PD.dirty + d.name) { told[d.share] = PD.dirty + d.name; post("state", d.share, { dirty: PD.dirty, name: d.name }); } };
	PD.sameBye = function (d) { if (d.share) post("bye", d.share); };
	window.addEventListener("blur", function () { if (ch && PD.doc && PD.doc.share && PD.isEditing()) PD.endEdit(); });   // going over to the other window: what you typed goes along
	PD.sameAsk = function (d) { listen(); post("hi", d.share, { have: d.srcs.length }); };   // after a refresh: did the other window go on without us?

	/* ---------- hearing from them ---------- */
	async function take(T, m) {
		var d = T.doc, add = m.srcs || []; for (var i = Math.max(0, d.srcs.length - (m.at || 0)); i < add.length; i++) d.srcs.push(await PD.loadSource(add[i].bytes, add[i].name)); d._told = d.srcs.length;
		Object.keys(m.images || {}).forEach(function (k) { if (!T.images[k]) T.images[k] = m.images[k]; }); if (m.name) d.name = m.name;
		mute = true;
		try {
			told[d.share] = m.dirty + d.name;
			if (d === PD.doc) { if (m.snap !== PD.snapshot()) { if (PD.isEditing()) PD.endEdit(); PD.hist.push(m.snap); PD.restore(m.snap); } PD.dirty = m.dirty; PD.status(); }
			else { var q = JSON.parse(m.snap); d.pages = q.pages.map(function (p) { p.proxy = p.blank ? null : d.srcs[p.src].proxies[p.index]; return p; }); d.bms = q.bms || []; T.hist.push(m.snap); PD.tabsOf(d.share).forEach(function (x) { x.dirty = m.dirty; x.name = d.name; }); PD.tabsChanged(); }
		} finally { mute = false; }
	}
	var joining = null, line = Promise.resolve();
	async function hear(m) {
		var T = holder(m.s), d = T && T.doc;
		if (m.k === "doc" && m.to === ME && joining && joining.s === m.s) { var j = joining; joining = null; return j.got(m); }
		if (m.k === "ack" && m.to === ME && saving[m.s]) return saving[m.s].ack(); if (m.k === "done" && m.to === ME && saving[m.s]) return saving[m.s].done(m);
		if (!d) return;
		if (m.k === "hi") { var snap = snapOf(T); if (!snap) return; if (m.have != null) post("edit", m.s, { to: m.from, snap: snap, at: m.have, srcs: srcs(d, m.have), images: imgs(T.images), dirty: T.dirty, name: d.name }); else post("doc", m.s, { to: m.from, name: d.name, srcs: srcs(d), snap: snap, images: imgs(T.images), bmFrom: d.bmFrom || null, bm0: d.bm0 || null, cur: T.cur, dirty: T.dirty }); return; }
		if (m.k === "edit" && (!m.to || m.to === ME)) return take(T, m);
		if (m.k === "state") { mute = true; try { told[m.s] = m.dirty + m.name; d.name = m.name; PD.tabsOf(m.s).forEach(function (x) { x.dirty = m.dirty; x.name = m.name; }); if (d === PD.doc) { PD.dirty = m.dirty; PD.status(); } PD.tabsChanged(); } finally { mute = false; } return; }
		if (m.k === "bye") { if (D && D.second) window.close(); return; }
		if (m.k === "save" && (d.home || (PD.pickHome && !(D && D.second)))) { post("ack", m.s, { to: m.from }); save(m, d); }
	}
	async function save(m, d) { var ok = false; try { await PD.showDoc(d); ok = await PD.saveHome(!!m.as); } catch (e) { console.error(e); } post("done", m.s, { to: m.from, ok: !!ok, name: d.name }); }
	function listen() { if (ch) return; ch = new BroadcastChannel("mes-pdf-same"); ch.onmessage = function (e) { var m = e.data; if (m && m.from !== ME) line = line.then(function () { return hear(m); }).catch(function (x) { console.error(x); }); }; }

	/* Save pressed in a window that did not open the file: the one that did writes it. true = being done */
	PD.saveOther = function (as) {
		var d = PD.doc; if (!ch || !d || !d.joined || d.home) return false; if (saving[d.share]) return true;
		var no = setTimeout(function () { delete saving[d.share]; d.joined = false; if (PD.pickHome) PD.saveHome(as); else PD.exportDialog(); }, 1200), ask = 0;   // that window is gone, or its PDF has no file of its own
		saving[d.share] = { ack: function () { clearTimeout(no); ask = setTimeout(function () { PD.toast("The other window is saving it, or has a question for you there.", 5000); }, 2500); }, done: function (r) { clearTimeout(ask); delete saving[d.share]; PD.toast(r.ok ? "Saved " + r.name : "Not saved", 2500); } };
		post("save", d.share, { as: !!as }); return true;
	};

	/* ---------- this IS the second window ---------- */
	async function join(share) {
		listen(); if (!D) history.replaceState(null, "", location.pathname + location.search); PD.busy(true, "Getting the PDF from the other window...");
		var m = await new Promise(function (res) { joining = { s: share, got: res }; post("hi", share); setTimeout(function () { if (joining) { joining = null; res(null); } }, 15000); }); PD.busy(false);
		if (!m) return PD.toast("The other window is closed, or it no longer has this PDF. Open the PDF here instead.", 7000);
		await PD.openMade(m.name, async function () {
			var list = []; for (var i = 0; i < m.srcs.length; i++) list.push(await PD.loadSource(m.srcs[i].bytes, m.srcs[i].name)); var q = JSON.parse(m.snap);
			return { images: m.images || {}, dirty: m.dirty, snap: m.snap, doc: { name: m.name, share: share, joined: true, _told: list.length, srcs: list, bms: q.bms || [], bmFrom: m.bmFrom || undefined, bm0: m.bm0 || undefined, pages: q.pages.map(function (p) { p.proxy = p.blank ? null : list[p.src].proxies[p.index]; return p; }) } };
		});
		if (PD.doc) { told[share] = PD.dirty + PD.doc.name; PD.goPage(m.cur || 0); }
	}
	PD.sameInit = function () { var m = /^#same=([\w-]{4,40})$/.exec(location.hash); if (m) join(m[1]).catch(function (e) { PD.busy(false); console.error(e); PD.toast("Could not open it here: " + ((e && e.message) || e), 6000); }); };
})();

/* MES PDF Editor -- mes.fm/pdf (wiring: files, drag and drop, zoom, keyboard, window mode). The work is in core.js / tools.js / sign.js / export.js (global PD, helpers in lib.js as PDM). */
(function () {
	"use strict";
	var PD = window.PD, M = PD.M, $ = PD.$, root = $("pd");
	if (!root) return;
	PD.init.buildTools(); PD.init.bindPointer(); PD.init.bindThumbs(); PD.setTool("select");
	// a Word or text file goes to the Word Viewer / Text Viewer (window.MESLinkOpen, /main_js/link-open.js)
	function openFile(f) {
		if (!f) return; var LK = window.MESLinkOpen;
		if (!/pdf/i.test(f.type) && !/\.pdf$/i.test(f.name)) {
			var k = LK ? LK.kindOf(f.name, f.type) : "other";
			if (k === "docx" || k === "text") return LK.sendTo(k, f, { busy: !!PD.doc });
			return PD.toast("Please choose a PDF file", 3000);
		}
		return PD.open(f);   // a PDF opened while another is open goes into a new tab (tabs.js)
	}
	["pd-open", "pd-e-open"].forEach(function (id) { $(id).addEventListener("click", function () { $("pd-file").click(); }); });
	async function openFiles(list) { list = [].slice.call(list || []); for (var i = 0; i < list.length; i++) await openFile(list[i]); }
	$("pd-file").addEventListener("change", function () { var l = [].slice.call(this.files); this.value = ""; openFiles(l); });
	$("pd-addfile").addEventListener("change", function () { if (this.files[0]) PD.addPdf(this.files[0]); this.value = ""; });
	$("pd-e-blank").addEventListener("click", function () { PD.newBlank(); });
	$("pd-imgfile").addEventListener("change", async function () { var f = this.files[0]; this.value = ""; if (!f || !PD.doc) return; var r = await PD.loadImageFile(f); if (r) { PD.setTool("image"); PD.armed = { kind: "img", id: r.id, w: r.w, h: r.h }; PD.buildOpts(); PD.toast("Click where the picture should go", 3000); } });
	/* open from a link: the empty-page box, the "From link" button, a link pasted anywhere, or ?url= (MESLinkOpen in /main_js/link-open.js) */
	var LO = window.MESLinkOpen;
	function linkNote(msg, warn) { var n = $("pd-linknote"); if (!n) return; n.hidden = !msg; n.textContent = msg || ""; n.classList.toggle("is-warn", !!warn); }
	async function openLink(raw) {
		if (!LO) return PD.toast("Could not load the link opener");
		PD.busy(true, "Fetching the PDF..."); $("pd-linkgo").disabled = true;
		try { var f = await LO.get(raw, { kind: "pdf", onStatus: function (m) { linkNote(m); $("pd-st-doc").textContent = m; } }); PD.busy(false); linkNote(""); if (f.mesKind && f.mesKind !== "pdf") { await LO.sendTo(f.mesKind, f, { busy: false }); return; } await PD.open(f); PD.toast(f.mesVia === "mes" ? "Opened (fetched through mes.fm, no copy kept)" : "Opened from " + f.mesHost, 3500); }
		catch (e) { PD.busy(false); var m = (e && e.message || String(e)) + " You can also download the PDF and drop it here."; linkNote(m, true); PD.toast(m, 7000); }
		finally { $("pd-linkgo").disabled = false; }
	}
	$("pd-linkform").addEventListener("submit", function (e) { e.preventDefault(); openLink($("pd-link").value); });
	$("pd-openlink").addEventListener("click", function () {
		PD.dialog('<h3 style="margin:0 0 .6em">Open a PDF from a link</h3><form id="pd-dlink" autocomplete="off" style="display:flex;gap:.5em;flex-wrap:wrap"><input type="url" id="pd-dlinkin" class="pd-link" placeholder="https://..." aria-label="Link to a PDF" style="flex:1;min-width:14em" spellcheck="false"><button type="submit" class="pd-btn pd-btn--primary">Open</button><button type="button" class="pd-btn" id="pd-dlinkx">Cancel</button></form><p style="margin:.7em 0 0;opacity:.8;font-size:.92em">Tip: you can also just paste a link anywhere on this page. Google Docs, Drive and Dropbox links work when shared publicly. Files over 4.4 MB from sites that block other sites have to be downloaded first.</p>');
		var i = $("pd-dlinkin"); setTimeout(function () { i.focus(); }, 30);
		$("pd-dlinkx").onclick = function () { PD.closeDialog(); };
		$("pd-dlink").onsubmit = function (e) { e.preventDefault(); var v = i.value; PD.closeDialog(); openLink(v); };
	});
	document.addEventListener("paste", function (e) {
		var t = e.target; if (t && /INPUT|TEXTAREA|SELECT/.test(t.tagName) || (t && t.isContentEditable) || (PD.isEditing && PD.isEditing())) return;
		var cd = e.clipboardData, txt = cd && cd.getData("text/plain"); if (cd && cd.files && cd.files.length) return;
		if (LO && LO.looksLikeLink(txt) && (!PD.doc || /\.pdf(\?|#|$)/i.test(txt) || /docs\.google\.com|drive\.google\.com|dropbox\.com/i.test(txt))) { e.preventDefault(); e.stopImmediatePropagation(); openLink(txt.trim()); }
	}, true);
	// a file handed over by another MES page (?handoff=) or the MES Read Aloud extension (?ext=&k=), else ?url=
	if (LO) LO.receive().then(function (f) {
		if (f) { PD.open(f).then(function () { if (f.mesFromExt) PD.toast("Opened from MES Read Aloud. Press Read aloud to listen.", 5000); }); return; }
		if (LO.fromQuery()) { var q0 = LO.fromQuery(); $("pd-link").value = q0; openLink(q0); }
	}, function (e) { linkNote(e.message, true); PD.toast(e.message, 7000); });
	/* drag and drop: a PDF opens, a picture is placed on the page under the pointer */
	var view = $("pd-split"), depth = 0;
	function hasFiles(e) { return e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], "Files") >= 0; }
	view.addEventListener("dragenter", function (e) { if (hasFiles(e)) { depth++; view.classList.add("is-over"); } }); view.addEventListener("dragleave", function () { depth = Math.max(0, depth - 1); if (!depth) view.classList.remove("is-over"); });
	view.addEventListener("dragover", function (e) { if (hasFiles(e)) e.preventDefault(); });
	view.addEventListener("drop", async function (e) {
		depth = 0; view.classList.remove("is-over"); if (!hasFiles(e)) return; e.preventDefault(); var f = e.dataTransfer.files[0]; if (!f) return;
		var pdfs = [].filter.call(e.dataTransfer.files, function (x) { return /pdf/i.test(x.type) || /\.pdf$/i.test(x.name); }); if (pdfs.length) return openFiles(pdfs);   // several PDFs dropped: one tab each
		if (/^image\//.test(f.type) && PD.doc) { PD.activate(PD.paneOf(e.target)); var pe = e.target.closest && e.target.closest(".pd-page"), p = (pe && PD.page(pe.dataset.id)) || PD.doc.pages[PD.cur], x = p.x0 + p.W / 2, y = p.y0 + p.H / 2; if (pe) { var r = pe.getBoundingClientRect(), pt = PD.vp(p).toPdf(e.clientX - r.left, e.clientY - r.top); x = pt[0]; y = pt[1]; } var im = await PD.loadImageFile(f); if (im) PD.placeImage(p, x, y, im.id, im.w, im.h, "img"); }
	});
	document.addEventListener("paste", async function (e) {
		if (!PD.doc || PD.isEditing() || (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName))) return; var cd = e.clipboardData, f = null; if (cd && cd.files) for (var i = 0; i < cd.files.length; i++) if (/^image\//.test(cd.files[i].type)) { f = cd.files[i]; break; }
		if (f) { e.preventDefault(); var p = PD.doc.pages[PD.cur], im = await PD.loadImageFile(f); if (im) PD.placeImage(p, p.x0 + p.W / 2, p.y0 + p.H / 2, im.id, im.w, im.h, "img"); } else if (PD.hasClip()) { e.preventDefault(); PD.pasteClip(); }
	});
	/* undo / redo / history */
	$("pd-undo").onclick = function () { PD.endEdit(); PD.undo(); }; $("pd-redo").onclick = function () { PD.endEdit(); PD.redo(); };
	function histBtns() { $("pd-undo").disabled = !PD.hist.canUndo(); $("pd-redo").disabled = !PD.hist.canRedo(); } PD.on("history", histBtns); PD.on("open", histBtns);
	PD.on("open", function () { PD.setTool("select"); PD.status(); });   // no automatic Full window: the Standard / Wide / Theatre switch and the sidebar stay available (Full window is one click away, key F)
	PD.on("sel", function () { var a = PD.selAnnot(); $("pd-st-sel").textContent = a ? "Selected: " + a.t : ""; });
	/* zoom */
	$("pd-zin").onclick = function () { PD.setZoom(M.zoomStep(PD.zoom, 1)); }; $("pd-zout").onclick = function () { PD.setZoom(M.zoomStep(PD.zoom, -1)); }; $("pd-zoom").onclick = function () { var z = PD.fitWidth(); if (!z) return; if (Math.abs(PD.zoom - z) < 0.01) PD.setZoom(1); else { PD.setZoom(z); PD.fitMode = true; } };
	view.addEventListener("wheel", function (e) { if (!(e.ctrlKey || e.metaKey) || !PD.doc) return; e.preventDefault(); PD.activate(PD.paneOf(e.target)); PD.setZoom(PD.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1), { x: e.clientX, y: e.clientY }); }, { passive: false });
	PD.on("scroll", function (v) { clearTimeout(v.scrollT); v.scrollT = setTimeout(function () { if (!v.dead) PD.inPane(v, PD.trackCurrent); }, 80); PD.detailSoon(); });
	var rz; window.addEventListener("resize", function () { clearTimeout(rz); rz = setTimeout(refit, 200); });
	/* page list and window mode */
	function showThumbs() { var on = PD.thumbsOn(); $("pd-thumbbtn").setAttribute("aria-pressed", String(on)); $("pd-thumbs").classList.toggle("is-off", !on || !PD.doc); }
	// the page list has its own on/off choice on a phone (off by default there, on by default on a computer)
	$("pd-thumbbtn").onclick = function () { var on = !PD.thumbsOn(); if (root.classList.contains("pd-compact")) PD.S.thumbsM = on; else PD.S.thumbs = on; PD.saveS(); showThumbs(); if (on) PD.layout(); }; showThumbs(); PD.on("open", showThumbs);
	function winLabel(on) { var b = $("pd-winbtn"); b.innerHTML = on ? '<span aria-hidden="true">&#10005;</span><span class="pd-lbl"> Exit full window</span><span class="pd-wsl"> Exit</span>' : '<span aria-hidden="true">&#10530;</span><span class="pd-lbl"> Full window</span><span class="pd-wsl"> Full</span>'; b.title = on ? "Back to the normal page (F or Esc)" : "Fill the browser window (F)"; }
	function toggleWin(auto) { var on = !root.classList.contains("pd-win"); root.classList.toggle("pd-win", on); document.documentElement.classList.toggle("pd-win-on", on); $("pd-winbtn").setAttribute("aria-pressed", String(on)); winLabel(on); if (!auto) { PD.S.win = on; PD.saveS(); } if (PD.doc) setTimeout(refit, 80); }
	$("pd-winbtn").onclick = function () { var was = root.classList.contains("pd-win"); toggleWin(); if (was && document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(function () {}); }; winLabel(false);
	// phones: a big "use the whole screen" bar above the editor (the top row's own button scrolls out of sight); on touch screens it also asks for real full screen so the browser's bars go away
	$("pd-fullstrip").onclick = function () {
		if (!root.classList.contains("pd-win")) toggleWin();
		var touch = window.matchMedia && matchMedia("(pointer: coarse)").matches, el = document.documentElement;
		if (touch && !document.fullscreenElement && el.requestFullscreen) el.requestFullscreen({ navigationUI: "hide" }).catch(function () {});
	};
	document.addEventListener("fullscreenchange", function () { if (!document.fullscreenElement && root.classList.contains("pd-win") && root.classList.contains("pd-compact") && PD.doc) setTimeout(refit, 80); });
	/* Read mode: the editing tools go away and only the pages are left. A PDF of more than 150 pages opens in it unless you have
	   chosen otherwise (the button's last choice is remembered). Picking a tool, or pressing M or the button, goes back to editing. */
	var BIG = 150;
	function readMode(on, save) {
		root.classList.toggle("pd-readmode", on); $("pd-readbtn").setAttribute("aria-pressed", String(on)); $("pd-readbtn").querySelector(".pd-lbl").textContent = on ? " Edit" : " Read mode";
		$("pd-readbtn").title = on ? "Back to editing: show the tools (M)" : "Read mode: hide the editing tools and just read. Big PDFs open in it (M)";
		if (on && PD.tool !== "select") PD.setTool("select"); if (save) { PD.S.read = on; PD.saveS(); } if (PD.doc) setTimeout(refit, 60);
	}
	PD.readMode = readMode; PD.isReading = function () { return root.classList.contains("pd-readmode"); };
	$("pd-readbtn").onclick = function () { readMode(!PD.isReading(), true); };
	// the browser's own viewer (PDFium in Chrome / Brave / Edge, pdf.js in Firefox) draws some big PDFs much faster; it gets the file as opened, without edits made here
	$("pd-nativebtn").onclick = function () {
		var d = PD.doc, s = d && d.srcs[0]; if (!s) return PD.toast("Open a PDF first");
		if (PD.dirty && !window.confirm("The browser's viewer shows the PDF as it was opened, without the changes made here. Open it?")) return;
		var url = URL.createObjectURL(new Blob([s.bytes], { type: "application/pdf" })), w = window.open(url + "#page=" + ((d.pages[PD.cur] && d.pages[PD.cur].src === 0 ? d.pages[PD.cur].index : 0) + 1), "_blank");
		if (!w) PD.toast("Your browser blocked the new tab. Allow pop-ups for mes.fm, or press Download PDF and open the file.", 6000);
		setTimeout(function () { URL.revokeObjectURL(url); }, 120000);
	};
	PD.on("open", function () { if (PD.switching) return; var n = PD.doc ? PD.doc.pages.length : 0, on = PD.S.read === true || (PD.S.read == null && n > BIG); readMode(on); if (on && PD.S.read == null) PD.toast("A big PDF: opened in Read mode. Press Edit (top right) for the tools.", 5000); });
	// choosing a tool any other way (keyboard, a sign button...) leaves Read mode
	var setTool0 = PD.setTool; PD.setTool = function (id) { setTool0(id); if (id !== "select" && PD.isReading()) readMode(false); };
	/* Dark pages (saved with the other settings) */
	function darkPages(on, save) { root.classList.toggle("pd-darkpg", on); var b = $("pd-darkbtn"); b.setAttribute("aria-pressed", String(on)); b.innerHTML = on ? "&#9680; Light pages" : "&#9680; Dark pages"; if (save) { PD.S.dark = on; PD.saveS(); } if (PD.doc) PD.doc.pages.forEach(function (p) { PD.repaint(p); }); }
	$("pd-darkbtn").onclick = function () { darkPages(!root.classList.contains("pd-darkpg"), true); }; darkPages(!!PD.S.dark);
	$("pd-book").onclick = async function () { if (!PD.doc) return PD.toast("Open a PDF first"); try { var r = await PD.exportBytes({ flatten: PD.hasBlack(), dpi: 150 }); await window.MESLinkOpen.sendTo("audiobook", new File([r.bytes], PD.doc.name || "document.pdf", { type: "application/pdf" }), { busy: true }); } catch (e) { PD.toast("Could not hand the PDF over: " + ((e && e.message) || e)); } };
	if (window.Capacitor || /Electron/.test(navigator.userAgent)) $("pd-book").style.display = "none"; // the page is not inside the apps
	$("pd-print").onclick = function () { PD.printPdf(); }; $("pd-export").onclick = function () { PD.exportDialog(); };
	PD.fitMode = true; var oz = PD.setZoom; PD.setZoom = function (z) { PD.fitMode = false; oz.apply(PD, arguments); };
	// a refit (window mode, width mode, sidebar, resize) keeps the zoom in 'fit width' mode; only the person's own zoom choice turns it off
	function refit() { if (PD.doc) PD.eachPane(function () { if (!PD.fitMode) return; var z = PD.fitWidth(); if (z && Math.abs(z - PD.zoom) > 0.01) { oz.call(PD, z); PD.fitMode = true; } }); }
	/* keyboard */
	document.addEventListener("keydown", function (e) {
		if (!PD.doc && !(e.ctrlKey || e.metaKey)) return; var t = e.target, typing = t && /INPUT|TEXTAREA|SELECT/.test(t.tagName); if (typing || PD.isEditing() || !$("pd-modal").hidden) { if (e.key === "Escape" && !$("pd-modal").hidden) PD.closeDialog(); return; }
		var k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
		if (mod && k === "z") { e.preventDefault(); e.shiftKey ? PD.redo() : PD.undo(); return; } if (mod && k === "y") { e.preventDefault(); PD.redo(); return; }
		if (mod && k === "d") { e.preventDefault(); PD.duplicateSel(); return; } if (mod && k === "c") { if (PD.copySel()) e.preventDefault(); return; } if (mod && k === "x") { if (PD.cutSel()) e.preventDefault(); return; } if (mod && e.code === "KeyS" && e.altKey === e.shiftKey) { /* Save = Ctrl / Cmd + S, Save as = Ctrl / Cmd + Alt + Shift + S; Cmd + Shift + S belongs to MES Screenshot */ e.preventDefault(); PD.endEdit(); if (!PD.doc) return; if (PD.saveOther && PD.saveOther(e.shiftKey)) return; if (!e.shiftKey && cloud && cloud.save(PD.doc)) return; if (PD.pickHome || (PD.doc.home && !e.shiftKey)) { PD.saveHome(e.shiftKey); return; } PD.exportDialog(); return; } if (mod && k === "p") { if (PD.doc) { e.preventDefault(); PD.printPdf(); } return; } if (mod && k === "o") { e.preventDefault(); $("pd-file").click(); return; } if (mod) return;
		if (e.key === "Delete" || e.key === "Backspace") { if (PD.selAnnot()) { e.preventDefault(); PD.removeSel(); } return; }
		if (e.key === "Escape") { if (PD.selAnnot()) PD.select(null, null); else if (PD.tool !== "select") PD.setTool("select"); else if (root.classList.contains("pd-win")) toggleWin(); return; }
		var step = e.shiftKey ? 10 : 1, mv = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key]; if (mv && PD.nudge(mv[0], mv[1])) { e.preventDefault(); return; }
		if (k === "+" || k === "=") { PD.setZoom(M.zoomStep(PD.zoom, 1)); return; } if (k === "-") { PD.setZoom(M.zoomStep(PD.zoom, -1)); return; } if (k === "0") { var z = PD.fitWidth(); if (z) PD.setZoom(z); return; } if (/^[1-4]$/.test(k) && !e.altKey) { PD.setSplit(["1", "2h", "2v", "4"][k - 1]); return; } if (k === "f") { toggleWin(); return; } if (k === "d") { darkPages(!root.classList.contains("pd-darkpg"), true); return; } if (k === "m") { readMode(!PD.isReading(), true); return; }
		if (!PD.isReading()) PD.TOOLS.forEach(function (tl) { if (tl.key === k && PD.doc) PD.setTool(tl.id); });
	});
	/* the width mode (Standard / Wide / Theatre), the sidebar and Full window all change the room: keep a fit-to-width zoom fitted */
	if (window.ResizeObserver) { var ro, last = 0; new ResizeObserver(function () { var w = view.clientWidth; if (Math.abs(w - last) < 4) return; last = w; clearTimeout(ro); ro = setTimeout(refit, 150); }).observe(view); PD.on("panes", function () { if (ra && ra.v && ra.v.dead && window.MESReadAloud) window.MESReadAloud.stop(); }); }
	/* ---- read aloud: the MES Read Aloud engine (main_js/site-read-aloud.js, the browser extension's reader) reads the PDF's own text.
	   Each page gets an invisible text layer (one span per line, from pdf.js getTextContent grouped by PDM.groupText), laid out at zoom 1
	   and scaled with the page, so the word being read is highlighted on the page itself. Reading starts at the page you are on. Text you
	   added with the tools is not read (only the PDF's own text). The header's speaker button uses the same source (window.__mesraSource). */
	var measureCtx = document.createElement("canvas").getContext("2d");
	/* p._lines (pdf.js getTextContent grouped into lines) is kept per page: small, and it saves asking pdf.js again */
	async function pageLines(p) {
		if (!p._lines) { if (!p._linesP) p._linesP = p.proxy.getTextContent().then(function (tc) { return M.readLines(tc.items, tc.styles); }, function () { return []; }); p._lines = await p._linesP; p._linesP = null; }
		return p._lines;
	}
	async function textLayer(p) {
		var pn = PD.pane(); if (!PD.pageEl(p) || p.blank || !p.proxy) return 0;
		if (!p._lines) await pageLines(p);
		return pn.dead ? 0 : PD.inPane(pn, function () { return layerOf(p); });
	}
	function layerOf(p) {
		var el = PD.pageEl(p); if (!el) return 0;
		var tl = el.querySelector(".pd-tl");
		if (!tl || tl._key !== (p.rot0 + p.rot)) {
			if (tl) tl.remove();
			var vp = PD.vp(p, 1); tl = document.createElement("div"); tl.className = "pd-tl"; tl._key = p.rot0 + p.rot;
			tl.style.width = vp.width + "px"; tl.style.height = vp.height + "px"; tl.setAttribute("aria-hidden", "false");
			var q = (p.rot0 + p.rot) % 180 === 90;
			p._lines.forEach(function (l, li) {
				var a = vp.toView(l.x, l.y - 0.22 * l.size), b = vp.toView(l.x + l.w, l.y + 0.88 * l.size), x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]), w = Math.abs(a[0] - b[0]), h = Math.abs(a[1] - b[1]);
				if (w < 1 || h < 1) return;
				var sp = document.createElement("span"), fs = (q ? w : h) * 0.9; sp.textContent = l.text + " "; sp._li = li;   // the space keeps the last word of a line apart from the next line's first
				measureCtx.font = fs + "px sans-serif"; var mw = measureCtx.measureText(l.text).width || 1;
				sp.style.cssText = "left:" + x + "px;top:" + y + "px;font-size:" + fs + "px;height:" + (q ? w : h) + "px;transform:" + (q ? "translate(" + w + "px,0) rotate(90deg) " : "") + "scaleX(" + ((q ? h : w) / mw) + ")";
				tl.appendChild(sp);
			});
			el.appendChild(tl);
		}
		tl.style.transform = "scale(" + PD.zoom + ")";
		return tl.childNodes.length;
	}
	PD.textLayer = textLayer;
	/* Text layers are only kept where they are needed (2026-12-04: Read aloud on a 1,356-page book built one for every page, 64,000+ spans
	   that were never removed, and zooming then took over a second): pages that are drawn (Select text), the pages Read aloud is reading
	   (PD.tlKeep.read) and the pages round the current Find hit (PD.tlKeep.find). Everything else is dropped, a moment after pages change. */
	PD.tlKeep = { read: [], find: [] };
	function tlSweep() {
		if (!PD.doc) return; var keep = PD.tlKeep.read.concat(PD.tlKeep.find);
		PD.eachPane(function (v) { v.pages.querySelectorAll(".pd-tl").forEach(function (tl) {
			var p = PD.page(tl.parentNode.dataset.id); if (!p || (!PD.isDrawn(p) && keep.indexOf(p) < 0)) tl.remove();
		}); });
	}
	var sweepT = 0; PD.tlSweep = function () { clearTimeout(sweepT); sweepT = setTimeout(tlSweep, 400); };
	PD.on("rendered", PD.tlSweep);
	PD.on("layout", function () { if (PD.doc) PD.eachPane(function (v) { v.pages.querySelectorAll(".pd-tl").forEach(function (tl) { var p = PD.page(tl.parentNode.dataset.id); if (!p || tl._key !== (p.rot0 + p.rot)) tl.remove(); else tl.style.transform = "scale(" + PD.zoom + ")"; }); }); });
	function startPage() {
		var p = PD.doc && PD.doc.pages[Math.max(0, PD.cur)], v = PD.view().getBoundingClientRect();
		if (PD.doc) for (var i = 0; i < PD.doc.pages.length; i++) { var el = PD.pageEl(PD.doc.pages[i]); if (el && el.getBoundingClientRect().bottom > v.top + 40) { p = PD.doc.pages[i]; break; } }
		return Math.max(0, PD.doc.pages.indexOf(p));
	}
	/* Read aloud reads a few pages at a time: the reader asks for more (window.__mesraSource.more) when it reaches the end of what it has,
	   and the pages it has finished lose their text layer. The next pages' text is fetched from pdf.js in the background while it reads. */
	var RA_LINES = 90, RA_MAXP = 4, RA_SCAN = 40, ra = null;
	async function raWindow(from) {
		var pages = PD.doc.pages, got = [], n = 0, scanned = 0, i = from;
		while (i < pages.length && got.length < RA_MAXP && scanned < RA_SCAN && (n < RA_LINES || !got.length)) {
			var p = pages[i++]; scanned++;
			if (p.blank || !p.proxy) continue;
			var k = (await pageLines(p)).length; if (!k) continue;
			got.push(p); n += k;
		}
		return { pages: got, next: i };
	}
	function raIn(fn) { return PD.inPane(ra && ra.v && !ra.v.dead ? ra.v : PD.active(), fn); }   // it stays in the view where it was started
	async function raUse(w) {
		var old = PD.tlKeep.read; PD.tlKeep.read = w.pages; ra.next = w.next; var n = 0;
		for (var j = 0; j < w.pages.length; j++) n += await raIn(function () { return textLayer(w.pages[j]); });
		if (old.length) tlSweep();
		for (var k = w.next; k < Math.min(PD.doc.pages.length, w.next + RA_MAXP); k++) { var p = PD.doc.pages[k]; if (!p.blank && p.proxy && !p._lines) pageLines(p); }   // read ahead, no DOM
		return n;
	}
	window.__mesraSource = {
		roots: function () {
			if (!PD.doc) return [];
			if (!ra) {   // the header's speaker button: start from the drawn pages from the one in view on (they already have their layer); more follows
				var from = startPage(), got = [];
				for (var i = from; i < PD.doc.pages.length && got.length < RA_MAXP; i++) { var pg = PD.doc.pages[i], e = PD.pageEl(pg); if (e && e.querySelector(".pd-tl")) got.push(pg); else if (got.length) break; }
				ra = { v: PD.pane(), next: got.length ? PD.doc.pages.indexOf(got[got.length - 1]) + 1 : from }; PD.tlKeep.read = got;
			}
			return raIn(function () { return PD.tlKeep.read.map(function (p) { var el = PD.pageEl(p); return el && el.querySelector(".pd-tl"); }).filter(Boolean); });
		},
		start: function () { return null; },
		more: async function () {
			if (!ra || !PD.doc) return false;
			while (ra.next < PD.doc.pages.length) { var w = await raWindow(ra.next); if (!ra) return false; if (w.pages.length) return (await raUse(w)) > 0; ra.next = w.next; }
			return false;
		},
		stop: function () { ra = null; PD.tlKeep.read = []; PD.tlSweep(); }
	};
	var raLoading = false, raBtn = $("pd-read");
	async function readAloud() {
		if (!PD.doc) { PD.toast("Open a PDF first"); return; }
		if (window.MESReadAloud && window.MESReadAloud.isActive && window.MESReadAloud.isActive()) { window.MESReadAloud.toggle(); return; }
		if (raLoading) return; raLoading = true; raBtn.setAttribute("aria-busy", "true");
		ra = { next: 0, v: PD.active() }; var n = 0, from = startPage();
		while (from < PD.doc.pages.length && !n) { var w = await raWindow(from); if (!w.pages.length) { from = w.next; if (w.next >= PD.doc.pages.length) break; continue; } n = await raUse(w); from = w.next; }
		if (!n) { ra = null; PD.tlKeep.read = []; raLoading = false; raBtn.removeAttribute("aria-busy"); PD.toast(startPage() > 0 ? "No text to read from this page on. Scroll up to read earlier pages." : "This PDF has no text to read: it is probably a scan (pictures of pages). mes.fm/image-to-text can read text from a picture.", 6000); return; }
		var go = function () { raLoading = false; raBtn.removeAttribute("aria-busy"); if (window.MESReadAloud) window.MESReadAloud.read(); };
		if (window.MESReadAloud) { go(); return; }
		var sc = document.createElement("script"); sc.src = "/main_js/site-read-aloud.js?v=2"; sc.onload = go;
		sc.onerror = function () { raLoading = false; raBtn.removeAttribute("aria-busy"); PD.toast("Read aloud could not load. Check your connection and try again."); };
		document.head.appendChild(sc);
	}
	raBtn.onclick = readAloud;
	document.addEventListener("keydown", function (e) { if (e.altKey && e.shiftKey && e.code === "KeyR" && PD.doc) { e.preventDefault(); readAloud(); } });
	PD.on("open", function () { if (window.MESReadAloud) window.MESReadAloud.stop(); ra = null; PD.tlKeep.read = []; PD.tlKeep.find = []; });

	/* ---------- ☁ Cloud: open from / keep saved to OneDrive, Dropbox, Google Drive or a synced folder (/main_js/cloud-files.js) ----------
	   A save writes the same PDF as Download (annotations drawn into the pages; comments as PDF notes). Black cover boxes always make a
	   flattened save, like the Download dialog's default, so a redaction never leaves the hidden words in the cloud copy. */
	var cloud = window.MESCloud ? window.MESCloud.attach({
		app: "pdf", folder: "MES Apps/PDF", what: "PDF", defExt: "pdf", btnClass: "pd-btn", before: $("pd-name"), replaces: true, toast: function (m) { PD.toast(m, 3500); },
		exts: [".pdf"],
		accept: [{ description: "PDF", accept: { "application/pdf": [".pdf"] } }],
		doc: function () { return PD.doc; },
		name: function (d) { return d.name; },
		writeName: function (n) { return /\.pdf$/i.test(n || "") ? n : (n || "document").replace(/\.[A-Za-z0-9]{1,6}$/, "") + ".pdf"; },
		bytes: function (d) {
			if (d !== PD.doc) return Promise.reject(new Error("That PDF is no longer open."));
			if (PD.isEditing()) PD.endEdit();
			var flat = PD.hasBlack();
			return PD.exportBytes({ flatten: flat, dpi: 150 }).then(function (r) { return r.bytes instanceof Uint8Array ? r.bytes : new Uint8Array(r.bytes); });
		},
		open: function (u8, name) { var before = PD.doc; return PD.open(new File([u8], name, { type: "application/pdf" })).then(function () { return PD.doc && PD.doc !== before ? PD.doc : null; }); },
		dirty: function (d) { return d === PD.doc && !!PD.dirty; },
		saved: function (d, name) { if (name && name !== d.name) d.name = name; if (d === PD.doc) PD.dirty = false; PD.status(); }
	}) : null;
	if (cloud) PD.on("history", function () { if (PD.dirty) cloud.changed(PD.doc); });
	PD.on("room", refit);

	/* ---------- phone / small window layout ----------
	   pd-compact (editor under 700px wide, or a window under 560px tall): one short top row, the rarely used buttons move into a bar behind "⋯",
	   small tools, no empty options row, page list off by default; pd-narrow (portrait phone) also puts the tools in a row above the pages.
	   Decided from the editor's own width, so Standard / Wide / Theatre and the sidebar count too. */
	var moreBar = $("pd-morebar"), moreBtn = $("pd-more"), xs = null, compact = null;
	function moveX(on) {
		if (!xs) { xs = [].slice.call(root.querySelectorAll(".pd-top .pd-x")); var cb = document.getElementById("mcl-btn-pdf"); if (cb) xs.splice(1, 0, cb); xs.forEach(function (el) { var m = document.createComment(""); el.parentNode.insertBefore(m, el); el._home = m; }); }
		xs.forEach(function (el) { if (on) moreBar.appendChild(el); else el._home.parentNode.insertBefore(el, el._home.nextSibling); });
	}
	function setMore(open) { moreBar.hidden = !open; moreBtn.setAttribute("aria-expanded", String(open)); }
	moreBtn.onclick = function () { setMore(moreBar.hidden); };
	moreBar.addEventListener("click", function (e) { var b = e.target.closest("button"); if (b && b.id !== "pd-darkbtn" && b.id !== "pd-thumbbtn") setMore(false); });
	// compact: the Full window button sits at the end of the scrolling top row, pinned to its right edge (position:sticky needs it to be a child of the scrolling row itself)
	var winHome = null;
	function placeWin(c) { var b = $("pd-winbtn"), top = root.querySelector(".pd-top"); if (!b || !top) return; if (c) { if (!winHome) winHome = { p: b.parentNode, n: b.nextSibling }; top.appendChild(b); } else if (winHome) { winHome.p.insertBefore(b, winHome.n); } }
	function applyH() { var h = root.classList.contains("pd-compact") ? PD.S.hM : PD.S.h; root.style.height = h && !root.classList.contains("pd-win") ? h + "px" : ""; }
	function measure() {
		var w = root.clientWidth || window.innerWidth, wh = window.innerHeight, c = w < 700 || wh < 560, n = c && w < 620 && wh > w * 0.9;
		root.classList.toggle("pd-narrow", n);
		if (c === compact) { if (PD.splitFit) PD.splitFit(); return; } compact = c; root.classList.toggle("pd-compact", c); moveX(c); placeWin(c); if (!c) setMore(false);
		showThumbs(); applyH(); if (PD.splitFit) PD.splitFit(); if (PD.renderBookmarks) PD.renderBookmarks(); if (PD.doc) { PD.layout(); setTimeout(refit, 60); }
	}
	// on a phone, bring the whole editor into view right under the site's floating bar when a PDF opens
	PD.on("open", function () { if (PD.switching || !root.classList.contains("pd-compact") || root.classList.contains("pd-win")) return; var nav = document.getElementById("compact-nav"), off = nav ? Math.max(nav.offsetHeight, 52) : 0; window.scrollTo({ top: Math.max(0, root.getBoundingClientRect().top + window.scrollY - off - 4), behavior: "smooth" }); });
	measure(); window.addEventListener("resize", measure); window.addEventListener("orientationchange", function () { setTimeout(measure, 250); });
	if (window.ResizeObserver) new ResizeObserver(function () { measure(); }).observe(root);
	var otw = toggleWin; toggleWin = function (auto) { otw(auto); applyH(); setTimeout(measure, 30); };
	/* the grip under the editor: drag to make it taller or shorter (saved; phone and computer separately), double-click goes back to normal */
	var grip = $("pd-grip");
	grip.addEventListener("pointerdown", function (e) {
		e.preventDefault(); grip.setPointerCapture(e.pointerId); var y0 = e.clientY, h0 = root.offsetHeight, key = root.classList.contains("pd-compact") ? "hM" : "h";
		function mv(ev) { var h = Math.round(Math.max(320, Math.min(3000, h0 + ev.clientY - y0))); root.style.height = h + "px"; PD.S[key] = h; }
		function up() { grip.removeEventListener("pointermove", mv); grip.removeEventListener("pointerup", up); grip.removeEventListener("pointercancel", up); PD.saveS(); refit(); }
		grip.addEventListener("pointermove", mv); grip.addEventListener("pointerup", up); grip.addEventListener("pointercancel", up);
	});
	grip.addEventListener("dblclick", function () { PD.S[root.classList.contains("pd-compact") ? "hM" : "h"] = 0; PD.saveS(); applyH(); refit(); });
	grip.addEventListener("keydown", function (e) { var d = e.key === "ArrowDown" ? 40 : e.key === "ArrowUp" ? -40 : 0; if (!d) return; e.preventDefault(); e.stopPropagation(); var key = root.classList.contains("pd-compact") ? "hM" : "h", h = Math.max(320, root.offsetHeight + d); PD.S[key] = h; PD.saveS(); applyH(); });
	PD.tabsInit({ refit: refit, isWin: function () { return root.classList.contains("pd-win"); }, toggleWin: function (auto) { toggleWin(auto); } });
	PD.homeInit(); PD.openInInit(); if (PD.sameInit) PD.sameInit();
	PD.status();
})();
