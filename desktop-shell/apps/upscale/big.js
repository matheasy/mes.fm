/* MES Upscale for computers: pictures of any size. The page keeps a whole result in one canvas (80 megapixels at most); here the network's tiles are
   put together row by row, shrunk to the wanted size and packed straight into a PNG file on the disk, so a poster of 1,000 megapixels needs a few
   hundred MB of memory. Pure parts first (node apps/upscale/big-test.js), then run() which gets the page's AI engine handed in. */
(function (root) {
	"use strict";
	var MAX_SIDE = 100000, MAX_AREA = 1e9, TILE = 256;
	/* ---------- PNG, written piece by piece: out(bytes) may return a promise ---------- */
	var CRC = (function () { var t = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
	function crc(b, c) { c = ~(c || 0); for (var i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return ~c >>> 0; }
	function chunk(type, data) {
		var b = new Uint8Array(data.length + 12), v = new DataView(b.buffer); v.setUint32(0, data.length); for (var i = 0; i < 4; i++) b[4 + i] = type.charCodeAt(i); b.set(data, 8); v.setUint32(data.length + 8, crc(b.subarray(4, data.length + 8))); return b;
	}
	function png(W, H, n, out) {   // n = 3 (RGB) or 4 (RGBA) bytes a pixel
		var h = new Uint8Array(13), v = new DataView(h.buffer), line = W * n, prev = new Uint8Array(line), left = H, z = new CompressionStream("deflate"), wr = z.writable.getWriter(), rd = z.readable.getReader(), bad = null;
		v.setUint32(0, W); v.setUint32(4, H); h[8] = 8; h[9] = n === 4 ? 6 : 2;
		var pump = Promise.resolve(out(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]))).then(function () { return out(chunk("IHDR", h)); }).then(function next() { return rd.read().then(function (x) { if (x.done) return; return Promise.resolve(out(chunk("IDAT", x.value))).then(next); }); });
		pump.catch(function (e) { bad = e; wr.abort(e).catch(function () { }); });
		return {
			/* px = rows x W x n bytes; each row is stored as the difference to its left or upper neighbour, whichever is smaller */
			rows: function (px, rows) {
				if (bad) return Promise.reject(bad); if (rows > left) return Promise.reject(new Error("too many rows")); left -= rows;
				var o = new Uint8Array(rows * (line + 1)), p = 0;
				for (var y = 0; y < rows; y++) {
					var a = y * line, sl = 0, su = 0, i, d; for (i = n; i < line; i += 7) { d = px[a + i] - px[a + i - n]; sl += d < 0 ? -d : d; d = px[a + i] - prev[i]; su += d < 0 ? -d : d; }
					if (su < sl) { o[p++] = 2; for (i = 0; i < line; i++) o[p++] = px[a + i] - prev[i]; } else { o[p++] = 1; for (i = 0; i < n; i++) o[p++] = px[a + i]; for (; i < line; i++) o[p++] = px[a + i] - px[a + i - n]; }
					prev.set(px.subarray(a, a + line));
				}
				return wr.write(o).catch(function (e) { throw bad || e; });
			},
			end: function () { if (left) return Promise.reject(new Error("rows are missing")); return wr.close().then(function () { return pump; }).then(function () { return out(chunk("IEND", new Uint8Array(0))); }).catch(function (e) { throw bad || e; }); },
			abort: function () { bad = bad || new Error("stopped"); wr.abort(bad).catch(function () { }); }
		};
	}
	/* ---------- making rows smaller: every new pixel is the average of the area it covers (same result however the rows are cut into pieces) ---------- */
	function spans(from, to) { var l = [], k = from / to; for (var i = 0; i < to; i++) { var a = i * k, b = Math.min(from, a + k), s = Math.floor(a + 1e-9), e = Math.min(from, Math.ceil(b - 1e-9)), w = []; for (var j = s; j < e; j++) w.push(Math.min(b, j + 1) - Math.max(a, j)); l.push({ s: s, w: w, k: k }); } return l; }
	function shrinker(w, h, W, H, sink) {   // RGB rows in, RGB rows out
		if (w === W && h === H) return { rows: function (px, n) { return Promise.resolve(sink(px, n)); }, end: function () { return Promise.resolve(); } };
		var X = spans(w, W), kx = w / W, ky = h / H, acc = new Float32Array(W * 3), next = new Float32Array(W * 3), row = new Float32Array(W * 3), y = 0, oy = 0;
		var xs = new Int32Array(W), xn = new Int32Array(W), at = new Int32Array(W), ws = [], i; for (i = 0; i < W; i++) { xs[i] = X[i].s; xn[i] = X[i].w.length; at[i] = ws.length; ws.push.apply(ws, X[i].w); } var wt = new Float32Array(ws);
		return {
			rows: function (px, n) {
				var out = [], O;
				for (var r = 0; r < n; r++, y++) {
					var b = r * w * 3;
					for (var i = 0; i < W; i++) { var R = 0, G = 0, B = 0, p = b + xs[i] * 3, q = at[i]; for (var j = 0, m = xn[i]; j < m; j++, p += 3, q++) { var f = wt[q]; R += px[p] * f; G += px[p + 1] * f; B += px[p + 2] * f; } row[i * 3] = R; row[i * 3 + 1] = G; row[i * 3 + 2] = B; }
					var edge = (oy + 1) * ky, here = Math.min(1, edge - y); if (here > 1 - 1e-6) here = 1;
					for (i = 0; i < W * 3; i++) acc[i] += row[i] * here;
					if (y + 1 >= edge - 1e-6 || y + 1 === h) {
						O = new Uint8Array(W * 3); var div = 1 / (kx * ky); for (i = 0; i < W * 3; i++) { var v = acc[i] * div + 0.5; O[i] = v > 255 ? 255 : v; } if (oy < H) out.push(O); oy++;
						for (i = 0; i < W * 3; i++) next[i] = row[i] * (1 - here); var t = acc; acc = next; next = t; next.fill(0);
					}
				}
				if (!out.length) return Promise.resolve(); if (out.length === 1) return Promise.resolve(sink(out[0], 1));
				var a = new Uint8Array(out.length * W * 3); out.forEach(function (x, i) { a.set(x, i * W * 3); }); return Promise.resolve(sink(a, out.length));
			},
			end: function () { return oy === H ? Promise.resolve() : Promise.reject(new Error("rows are missing: " + oy + " of " + H)); }
		};
	}
	/* ---------- the plain enlargement, one row at a time: read(y, n) gives RGBA rows of the original. sharp = squares, else smooth ---------- */
	function plain(w, h, W, H, read, sharp) {
		var y0 = -1, y1 = -1, band = null, BAND = 64, xa = new Int32Array(W), xf = new Float32Array(W), x;
		for (x = 0; x < W; x++) { if (sharp) xa[x] = Math.min(w - 1, Math.floor((x + 0.5) * w / W)) * 4; else { var s = Math.max(0, Math.min(w - 1, (x + 0.5) * w / W - 0.5)), i = Math.min(w - 1, Math.floor(s)); xa[x] = i * 4; xf[x] = i + 1 < w ? s - i : 0; } }
		function need(a, b) { if (a >= y0 && b <= y1) return; y0 = a; y1 = Math.min(h, Math.max(b, a + BAND)); band = read(y0, y1 - y0); }
		return function (y, out, o) {   // writes W RGBA pixels into out from o on
			var p, q, k, x;
			if (sharp) { k = Math.min(h - 1, Math.floor((y + 0.5) * h / H)); need(k, k + 1); p = (k - y0) * w * 4; for (x = 0; x < W; x++, o += 4) { q = p + xa[x]; out[o] = band[q]; out[o + 1] = band[q + 1]; out[o + 2] = band[q + 2]; out[o + 3] = band[q + 3]; } return; }
			var s = Math.max(0, Math.min(h - 1, (y + 0.5) * h / H - 0.5)); k = Math.min(h - 1, Math.floor(s)); var f = k + 1 < h ? s - k : 0, dn = f ? w * 4 : 0; need(k, Math.min(h, k + 2)); p = (k - y0) * w * 4;
			for (x = 0; x < W; x++, o += 4) { q = p + xa[x]; var g = xf[x], r = g ? 4 : 0; for (var c = 0; c < 4; c++) { var a = band[q + c], b = band[q + dn + c]; a += (band[q + r + c] - a) * g; b += (band[q + dn + r + c] - b) * g; out[o + c] = a + (b - a) * f + 0.5; } }
		};
	}
	function limits(W, H) { return W <= MAX_SIDE && H <= MAX_SIDE && W * H <= MAX_AREA; }

	/* ---------- the work: j = { src (canvas), W, H, model (or null), sharp, det 0..100, alpha, jpg background no, E = the page's engine, out(bytes), prog(n), stopped(), preview(canvas) } ---------- */
	function mk(w, h) { var c = document.createElement("canvas"); c.width = w; c.height = h; return c; }
	function rest() { return new Promise(function (r) { setTimeout(r, 0); }); }
	/* one pass of the network over a canvas; sink gets the rows at W x H */
	function pass(src, W, H, j, sink) {
		var E = j.E, U = E.U, w = src.width, h = src.height, w4 = w * 4, cx = src.getContext("2d", { willReadFrequently: true });
		return E.session(j.model).then(function (x) {
			var tiles = U.tilePlan(w, h, E.tileOpt(j.model, x.provider)), i = 0, S = shrinker(w4, h * 4, W, H, sink), strip = null;
			function row() {
				if (i >= tiles.length) return S.end();
				var y = tiles[i].cy, ch = tiles[i].ch, len = w4 * ch * 4 * 3; if (!strip || strip.length !== len) strip = new Uint8Array(len);
				function tile() {
					if (j.stopped()) return Promise.reject(new Error("stopped"));
					if (i >= tiles.length || tiles[i].cy !== y) return Promise.resolve();
					var t = tiles[i++], r = U.readRect(t, w, h), feeds = {}; feeds[x.inName] = new x.ort.Tensor("float32", U.toCHW(cx.getImageData(r.x, r.y, r.w, r.h).data, r.w, r.h, t.ww, t.wh), [1, 3, t.wh, t.ww]);
					return E.runTile(x, feeds).then(function (res) {
						x = res.x; var d = res.out.data, W4 = t.ww * 4, n = W4 * t.wh * 4, ox = (t.cx - r.x) * 4, oy = (t.cy - r.y) * 4, cw = t.cw * 4;
						for (var yy = 0; yy < ch * 4; yy++) { var p = (oy + yy) * W4 + ox, o = (yy * w4 + t.cx * 4) * 3; for (var xx = 0; xx < cw; xx++, p++, o += 3) for (var c = 0; c < 3; c++) { var v = d[p + c * n] * 255 + 0.5; strip[o + c] = v < 0 ? 0 : v > 255 ? 255 : v; } }
						j.prog(1); return rest();
					}).then(tile);
				}
				return tile().then(function () { var a = 0, R = ch * 4; return (function part() { if (a >= R) return; if (j.stopped()) throw new Error("stopped"); var n = Math.min(64, R - a), b = strip.subarray(a * w4 * 3, (a + n) * w4 * 3); a += n; return S.rows(b, n).then(rest).then(part); })(); }).then(row);
			}
			return row();
		});
	}
	function run(j) {
		var src = j.src, w = src.width, h = src.height, W = j.W, H = j.H, sx = src.getContext("2d", { willReadFrequently: true }), n = j.alpha ? 4 : 3, P = png(W, H, n, j.out), Y = 0, mixing = !j.model || j.det < 100 || j.alpha;
		var pl = mixing ? plain(w, h, W, H, function (y, k) { return sx.getImageData(0, y, w, k).data; }, j.sharp) : null, line = mixing ? new Uint8ClampedArray(W * 4) : null, det = j.det / 100;
		/* a small copy to look at while the full one goes to the disk */
		var k = Math.min(1, Math.sqrt(16e6 / (W * H))), pv = mk(Math.max(1, Math.round(W * k)), Math.max(1, Math.round(H * k))), pc = pv.getContext("2d"), pr = pc.createImageData(pv.width, 1), py = 0;
		function look(px, y) { while (py < pv.height && Math.min(H - 1, Math.floor((py + 0.5) / k)) === y) { for (var i = 0; i < pv.width; i++) { var q = Math.min(W - 1, Math.floor((i + 0.5) / k)) * n; pr.data[i * 4] = px[q]; pr.data[i * 4 + 1] = px[q + 1]; pr.data[i * 4 + 2] = px[q + 2]; pr.data[i * 4 + 3] = n === 4 ? px[q + 3] : 255; } pc.putImageData(pr, 0, py++); } }
		function sink(rgb, rows) {   // rgb = the AI's rows, or null: plain only
			var o = n === 3 && !mixing ? rgb.slice() : new Uint8Array(rows * W * n);
			for (var y = 0; y < rows; y++) {
				if (mixing) {
					pl(Y + y, line, 0); var a = y * W * 3, b = y * W * n;
					for (var i = 0, q = 0; i < W; i++, q += 4, a += 3, b += n) { for (var c = 0; c < 3; c++) o[b + c] = rgb ? rgb[a + c] * det + line[q + c] * (1 - det) + 0.5 : line[q + c]; if (n === 4) o[b + 3] = line[q + 3]; }
				}
				look(o.subarray(y * W * n, (y + 1) * W * n), Y + y);
			}
			Y += rows; return P.rows(o, rows);
		}
		var p;
		if (!j.model) p = (function part() { if (Y >= H) return Promise.resolve(); if (j.stopped()) return Promise.reject(new Error("stopped")); var r = Math.min(H - Y, Math.max(1, Math.floor(4e6 / W))), was = Y; return Promise.resolve(sink(null, r)).then(function () { j.prog((Y - was) / H); return rest(); }).then(part); })();
		else {
			var flat = src; if (j.alpha) { flat = mk(w, h); var fx = flat.getContext("2d", { willReadFrequently: true }); fx.fillStyle = "#fff"; fx.fillRect(0, 0, w, h); fx.drawImage(src, 0, 0); }
			if (Math.max(W / w, H / h) <= 4 + 1e-9) p = pass(flat, W, H, j, sink);
			else {   // two passes: 4x, to a quarter of the final size, 4x again
				var mw = Math.max(1, Math.round(W / 4)), mh = Math.max(1, Math.round(H / 4)), mid = mk(mw, mh), mx = mid.getContext("2d", { willReadFrequently: true }), my = 0;
				if (mw > w * 4) { mid.width = w * 4; mid.height = h * 4; }   // more than 16x: the first pass is smaller than what the second one needs, so it is enlarged in between
				p = pass(flat, mid.width, mid.height, j, function (rgb, rows) { var id = mx.createImageData(mid.width, rows); for (var i = 0, q = 0; i < rgb.length; i += 3, q += 4) { id.data[q] = rgb[i]; id.data[q + 1] = rgb[i + 1]; id.data[q + 2] = rgb[i + 2]; id.data[q + 3] = 255; } mx.putImageData(id, 0, my); my += rows; }).then(function () { if (mid.width !== mw || mid.height !== mh) { var g = mk(mw, mh), gx = g.getContext("2d", { willReadFrequently: true }); gx.imageSmoothingQuality = "high"; gx.drawImage(mid, 0, 0, mw, mh); mid = g; } return pass(mid, W, H, j, sink); });
			}
		}
		return p.then(P.end).then(function () { return pv; }, function (e) { P.abort(); throw e; });
	}
	var api = { MAX_SIDE: MAX_SIDE, MAX_AREA: MAX_AREA, limits: limits, crc: crc, chunk: chunk, png: png, spans: spans, shrinker: shrinker, plain: plain, run: run };
	if (typeof module !== "undefined" && module.exports) module.exports = api; else root.MESUpBig = api;
})(typeof window !== "undefined" ? window : this);
