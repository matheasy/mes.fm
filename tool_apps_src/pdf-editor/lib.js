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
