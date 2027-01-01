/* MES Image Converter helpers -- pure code shared by mes.fm/image-converter and mes.fm/photo-editor (lib_from), node-testable:
 * node tool_apps_src/image-converter-tests.js. Formats, output sizes, file names, a store-only ZIP writer / reader (crc32). */
var MESImg = (function () {
	"use strict";
	var FORMATS = {
		jpg: { mime: "image/jpeg", ext: "jpg", name: "JPEG", lossy: true, alpha: false },
		png: { mime: "image/png", ext: "png", name: "PNG", lossy: false, alpha: true },
		webp: { mime: "image/webp", ext: "webp", name: "WebP", lossy: true, alpha: true }
	};
	function extOf(name) { var m = /\.([A-Za-z0-9]+)$/.exec(name || ""); return m ? m[1].toLowerCase() : ""; }
	function baseName(name) { return String(name || "image").replace(/^.*[\\\/]/, "").replace(/\.[A-Za-z0-9]+$/, "") || "image"; }
	function cleanFileName(s) { return String(s).replace(/[\\\/:*?"<>|\u0000-\u001f]/g, "_").replace(/^\.+/, "").slice(0, 150) || "image"; }
	/* output size: mode "keep" | "width" | "height" | "box" | "percent"; never enlarges unless `enlarge` */
	function fitSize(w, h, o) {
		o = o || {}; var mode = o.mode || "keep", s = 1;
		if (mode === "width" && o.w > 0) s = o.w / w;
		else if (mode === "height" && o.h > 0) s = o.h / h;
		else if (mode === "box" && (o.w > 0 || o.h > 0)) s = Math.min(o.w > 0 ? o.w / w : Infinity, o.h > 0 ? o.h / h : Infinity);
		else if (mode === "percent" && o.p > 0) s = o.p / 100;
		if (!o.enlarge && s > 1) s = 1;
		return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)), scale: s };
	}
	/* de-duplicate names inside one batch / ZIP: a.jpg, a (2).jpg, a (3).jpg */
	function uniqueName(name, used) {
		var key = name.toLowerCase();
		if (!used[key]) { used[key] = 1; return name; }
		var ext = extOf(name), base = ext ? name.slice(0, -ext.length - 1) : name, n = ++used[key], cand;
		do { cand = base + " (" + n + ")" + (ext ? "." + ext : ""); n++; } while (used[cand.toLowerCase()]);
		used[cand.toLowerCase()] = 1; return cand;
	}
	/* output file name: pattern with {name}, {n} (1-based), {w}, {h}; falls back to name + suffix */
	function outName(pattern, file, n, fmt, w, h) {
		var base = baseName(file);
		var p = (pattern && pattern.indexOf("{") >= 0) ? pattern : (base + (pattern || ""));
		p = p.replace(/\{name\}/g, base).replace(/\{n\}/g, String(n)).replace(/\{w\}/g, String(w || "")).replace(/\{h\}/g, String(h || ""));
		return cleanFileName(p) + "." + FORMATS[fmt].ext;
	}
	function formatBytes(b) {
		if (b < 1024) return b + " B";
		if (b < 1048576) return (b / 1024).toFixed(b < 10240 ? 1 : 0) + " KB";
		return (b / 1048576).toFixed(b < 10485760 ? 2 : 1) + " MB";
	}
	var CRC = null;
	function crc32(u8) {
		if (!CRC) { CRC = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c >>> 0; } }
		var crc = 0xFFFFFFFF; for (var i = 0; i < u8.length; i++) crc = CRC[(crc ^ u8[i]) & 255] ^ (crc >>> 8);
		return (crc ^ 0xFFFFFFFF) >>> 0;
	}
	function utf8(s) { return typeof TextEncoder !== "undefined" ? new TextEncoder().encode(s) : Uint8Array.from(unescape(encodeURIComponent(s)), function (c) { return c.charCodeAt(0); }); }
	/* ZIP, "store" method only (images are already compressed): files = [{name, data: Uint8Array}] -> Uint8Array */
	function zipStore(files, when) {
		var d = when || new Date(), dt = ((d.getFullYear() - 1980) << 9 | (d.getMonth() + 1) << 5 | d.getDate()) & 0xFFFF, tm = (d.getHours() << 11 | d.getMinutes() << 5 | (d.getSeconds() >> 1)) & 0xFFFF;
		var parts = [], central = [], offset = 0;
		files.forEach(function (f) {
			var nm = utf8(f.name), crc = crc32(f.data), size = f.data.length;
			var lh = new DataView(new ArrayBuffer(30)); lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
			lh.setUint16(10, tm, true); lh.setUint16(12, dt, true); lh.setUint32(14, crc, true); lh.setUint32(18, size, true); lh.setUint32(22, size, true); lh.setUint16(26, nm.length, true); lh.setUint16(28, 0, true);
			parts.push(new Uint8Array(lh.buffer), nm, f.data);
			var ch = new DataView(new ArrayBuffer(46)); ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
			ch.setUint16(12, tm, true); ch.setUint16(14, dt, true); ch.setUint32(16, crc, true); ch.setUint32(20, size, true); ch.setUint32(24, size, true); ch.setUint16(28, nm.length, true);
			ch.setUint32(42, offset, true);
			central.push(new Uint8Array(ch.buffer), nm);
			offset += 30 + nm.length + size;
		});
		var csize = 0; central.forEach(function (c) { csize += c.length; });
		var end = new DataView(new ArrayBuffer(22)); end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, csize, true); end.setUint32(16, offset, true);
		var all = parts.concat(central, [new Uint8Array(end.buffer)]), total = 0; all.forEach(function (p) { total += p.length; });
		var out = new Uint8Array(total), pos = 0; all.forEach(function (p) { out.set(p, pos); pos += p.length; });
		return out;
	}
	/* read a stored-only ZIP (the ones zipStore() writes) -> [{name, data}] ; returns null when it is not one */
	function zipRead(u8) {
		var dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), i = u8.length - 22;
		while (i >= 0 && dv.getUint32(i, true) !== 0x06054b50) i--;
		if (i < 0) return null;
		var n = dv.getUint16(i + 10, true), p = dv.getUint32(i + 16, true), out = [], dec = new TextDecoder();
		for (var k = 0; k < n; k++) {
			if (dv.getUint32(p, true) !== 0x02014b50) return null;
			var method = dv.getUint16(p + 10, true), csz = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
			if (method !== 0) return null;
			var name = dec.decode(u8.subarray(p + 46, p + 46 + nl)), lnl = dv.getUint16(lo + 26, true), lel = dv.getUint16(lo + 28, true), st = lo + 30 + lnl + lel;
			out.push({ name: name, data: u8.subarray(st, st + csz) });
			p += 46 + nl + el + cl;
		}
		return out;
	}
	/* ---------- hand pictures from one MES tool to another in the same browser (round 10: Photo Editor <-> Compressor <-> Image Converter) ----------
	 * The pictures go through IndexedDB "mes-handoff" (same site, never uploaded) under a random id; the other page is opened with ?handoff=<id> and
	 * takes them (they are deleted when taken, and anything older than an hour is cleared). send() opens the new tab inside the click so pop-up
	 * blockers allow it, then points it at the page once the pictures are stored. */
	var HDB = "mes-handoff";
	function hdb() { return new Promise(function (res, rej) { if (typeof indexedDB === "undefined") { rej(new Error("no IndexedDB")); return; } var r = indexedDB.open(HDB, 1); r.onupgradeneeded = function () { r.result.createObjectStore("h"); }; r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; }); }
	function htx(mode, fn) { return hdb().then(function (db) { return new Promise(function (res, rej) { var t = db.transaction("h", mode), st = t.objectStore("h"), out = fn(st); t.oncomplete = function () { db.close(); res(out && out.result !== undefined ? out.result : out); }; t.onerror = function () { db.close(); rej(t.error); }; }); }); }
	function handoffPut(files) {
		var id = Date.now().toString(36) + Math.random().toString(36).slice(2, 10), list = (files || []).map(function (f) { return { name: f.name || "picture.png", type: f.type || (f.blob && f.blob.type) || "image/png", blob: f.blob || f }; });
		return htx("readwrite", function (st) { var c = st.openCursor(); c.onsuccess = function () { var cur = c.result; if (!cur) return; if (!cur.value || Date.now() - cur.value.t > 3600e3) cur.delete(); cur.continue(); }; st.put({ t: Date.now(), files: list }, id); }).then(function () { return id; });
	}
	function handoffTake(id) {
		var got = null; return htx("readwrite", function (st) { var g = st.get(String(id)); g.onsuccess = function () { got = g.result || null; if (got) st.delete(String(id)); }; }).then(function () {
			if (!got) return []; return got.files.map(function (f) { try { return new File([f.blob], f.name, { type: f.type }); } catch (e) { var b = f.blob; b.name = f.name; return b; } });
		});
	}
	/* to = "/photo" | "/compress" | "/image-converter"; files = [File or {blob, name}]. Returns a promise; onBlocked(url) is called when no tab could open. */
	function handoffSend(to, files, onBlocked) {
		var w = null; try { w = window.open("about:blank", "_blank"); } catch (e) {}
		return handoffPut(files).then(function (id) { var url = to + (to.indexOf("?") < 0 ? "?" : "&") + "handoff=" + encodeURIComponent(id); if (w && !w.closed) { try { w.opener = null; } catch (e) {} w.location.href = url; } else if (onBlocked) onBlocked(url); else location.href = url; return id; }, function (e) { if (w) w.close(); throw e; });
	}
	/* the pictures handed to this page (?handoff=<id>), and the address cleaned so a reload doesn't ask again */
	function handoffReceive() {
		if (typeof location === "undefined") return Promise.resolve([]); var m = /[?&]handoff=([\w-]+)/.exec(location.search); if (!m) return Promise.resolve([]);
		try { var u = new URL(location.href); u.searchParams.delete("handoff"); history.replaceState(history.state, "", u.pathname + (u.search || "") + u.hash); } catch (e) {}
		return handoffTake(m[1]).catch(function () { return []; });
	}
	var api = { FORMATS: FORMATS, extOf: extOf, baseName: baseName, cleanFileName: cleanFileName, fitSize: fitSize, uniqueName: uniqueName, outName: outName, formatBytes: formatBytes, crc32: crc32, zipStore: zipStore, zipRead: zipRead, handoffPut: handoffPut, handoffTake: handoffTake, handoffSend: handoffSend, handoffReceive: handoffReceive };
	if (typeof module !== "undefined" && module.exports) module.exports = api;
	return api;
})();

/* MES Photo Editor pixel library -- pure functions on RGBA Uint8ClampedArray / Uint8Array masks, no DOM, node-testable:
 * node tool_apps_src/photo-editor-tests.js. Adjustments (levels, curves, brightness / contrast, hue / saturation, vibrance, exposure, temperature,
 * invert, grayscale, sepia, threshold, posterize), filters (gaussian / box blur, unsharp mask, noise, pixelate, vignette, 3x3 convolution) and mask
 * helpers (flood select, grow / shrink, feather). Alpha is never touched by colour adjustments. */
var MESPixel = (function () {
	"use strict";
	function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
	function hexToRgb(h) {
		h = String(h || "#000").replace("#", "");
		if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
		var n = parseInt(h.slice(0, 6), 16); if (isNaN(n)) n = 0;
		return [n >> 16 & 255, n >> 8 & 255, n & 255];
	}
	function rgbToHex(r, g, b) { return "#" + [r, g, b].map(function (v) { v = clamp(Math.round(v), 0, 255); return (v < 16 ? "0" : "") + v.toString(16); }).join(""); }
	function rgbToHsl(r, g, b) {
		r /= 255; g /= 255; b /= 255; var mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, h = 0, s = 0, d = mx - mn;
		if (d > 1e-9) { s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; }
		return [h, s, l];
	}
	function hue2(p, q, t) { if (t < 0) t += 1; if (t > 1) t -= 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 0.5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; }
	function hslToRgb(h, s, l) {
		h = ((h % 360) + 360) % 360 / 360;
		if (s <= 0) return [l * 255, l * 255, l * 255];
		var q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
		return [hue2(p, q, h + 1 / 3) * 255, hue2(p, q, h) * 255, hue2(p, q, h - 1 / 3) * 255];
	}
	function histogram(d) {
		var R = new Uint32Array(256), G = new Uint32Array(256), B = new Uint32Array(256), L = new Uint32Array(256);
		for (var i = 0; i < d.length; i += 4) { if (d[i + 3] === 0) continue; R[d[i]]++; G[d[i + 1]]++; B[d[i + 2]]++; L[Math.round(d[i] * 0.2126 + d[i + 1] * 0.7152 + d[i + 2] * 0.0722)]++; }
		return { r: R, g: G, b: B, l: L };
	}
	function identityLUT() { var l = new Uint8Array(256); for (var i = 0; i < 256; i++) l[i] = i; return l; }
	function applyLUT(d, lr, lg, lb) {
		lg = lg || lr; lb = lb || lr;
		for (var i = 0; i < d.length; i += 4) { d[i] = lr[d[i]]; d[i + 1] = lg[d[i + 1]]; d[i + 2] = lb[d[i + 2]]; }
	}
	function levelsLUT(inB, inW, gamma, outB, outW) {
		var l = new Uint8Array(256), span = Math.max(1, inW - inB), g = 1 / Math.max(0.01, gamma);
		for (var i = 0; i < 256; i++) { var v = clamp((i - inB) / span, 0, 1); v = Math.pow(v, g); l[i] = Math.round(outB + v * (outW - outB)); }
		return l;
	}
	/* monotone cubic (Fritsch-Carlson) through points [[x,y],...] on 0..255 */
	function curveLUT(pts) {
		var p = pts.slice().sort(function (a, b) { return a[0] - b[0]; }), n = p.length, lut = new Uint8Array(256);
		if (n < 2) return identityLUT();
		var dx = [], dy = [], m = [], c1 = [];
		for (var i = 0; i < n - 1; i++) { dx[i] = Math.max(1e-6, p[i + 1][0] - p[i][0]); dy[i] = p[i + 1][1] - p[i][1]; m[i] = dy[i] / dx[i]; }
		c1[0] = m[0]; c1[n - 1] = m[n - 2];
		for (i = 1; i < n - 1; i++) c1[i] = m[i - 1] * m[i] <= 0 ? 0 : 3 * (dx[i - 1] + dx[i]) / ((dx[i - 1] + dx[i] + dx[i]) / m[i - 1] + (dx[i - 1] + dx[i] + dx[i - 1]) / m[i]);
		for (var x = 0; x < 256; x++) {
			var v;
			if (x <= p[0][0]) v = p[0][1]; else if (x >= p[n - 1][0]) v = p[n - 1][1];
			else {
				var k = 0; while (k < n - 2 && x > p[k + 1][0]) k++;
				var t = (x - p[k][0]) / dx[k], t2 = t * t, t3 = t2 * t;
				v = (2 * t3 - 3 * t2 + 1) * p[k][1] + (t3 - 2 * t2 + t) * dx[k] * c1[k] + (-2 * t3 + 3 * t2) * p[k + 1][1] + (t3 - t2) * dx[k] * c1[k + 1];
			}
			lut[x] = clamp(Math.round(v), 0, 255);
		}
		return lut;
	}
	function brightnessContrast(d, b, c) {
		var off = b * 2.55, cc = c * 2.55, f = (259 * (cc + 255)) / (255 * (259 - cc)), lut = new Uint8Array(256);
		for (var i = 0; i < 256; i++) lut[i] = clamp(Math.round((i - 128) * f + 128 + off), 0, 255);
		applyLUT(d, lut);
	}
	function exposure(d, ev, offset, gamma) {
		var lut = new Uint8Array(256), m = Math.pow(2, ev), g = 1 / Math.max(0.01, gamma);
		for (var i = 0; i < 256; i++) lut[i] = Math.round(255 * Math.pow(clamp(i / 255 * m + offset, 0, 1), g));
		applyLUT(d, lut);
	}
	function hueSat(d, h, s, l) {
		var sf = s >= 0 ? 1 + s / 100 : 1 + s / 100;
		for (var i = 0; i < d.length; i += 4) {
			var hsl = rgbToHsl(d[i], d[i + 1], d[i + 2]), S = clamp(hsl[1] * sf, 0, 1), L = hsl[2];
			if (l > 0) L = L + (1 - L) * l / 100; else if (l < 0) L = L * (1 + l / 100);
			var c = hslToRgb(hsl[0] + h, S, L); d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2];
		}
	}
	function vibrance(d, v) {
		var k = v / 100;
		for (var i = 0; i < d.length; i += 4) {
			var r = d[i], g = d[i + 1], b = d[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b), avg = (r + g + b) / 3, sat = mx ? (mx - mn) / mx : 0;
			var f = k >= 0 ? 1 + k * (1 - sat) : 1 + k;
			d[i] = avg + (r - avg) * f; d[i + 1] = avg + (g - avg) * f; d[i + 2] = avg + (b - avg) * f;
		}
	}
	function temperature(d, t, tint) {
		var rf = 1 + t / 200, bf = 1 - t / 200, gf = 1 - tint / 200;
		for (var i = 0; i < d.length; i += 4) { d[i] *= rf; d[i + 1] *= gf; d[i + 2] *= bf; }
	}
	function invert(d) { for (var i = 0; i < d.length; i += 4) { d[i] = 255 - d[i]; d[i + 1] = 255 - d[i + 1]; d[i + 2] = 255 - d[i + 2]; } }
	function grayscale(d) { for (var i = 0; i < d.length; i += 4) { var y = d[i] * 0.2126 + d[i + 1] * 0.7152 + d[i + 2] * 0.0722; d[i] = d[i + 1] = d[i + 2] = y; } }
	function sepia(d) {
		for (var i = 0; i < d.length; i += 4) { var r = d[i], g = d[i + 1], b = d[i + 2];
			d[i] = r * 0.393 + g * 0.769 + b * 0.189; d[i + 1] = r * 0.349 + g * 0.686 + b * 0.168; d[i + 2] = r * 0.272 + g * 0.534 + b * 0.131; }
	}
	function threshold(d, t) { for (var i = 0; i < d.length; i += 4) { var y = d[i] * 0.2126 + d[i + 1] * 0.7152 + d[i + 2] * 0.0722, v = y >= t ? 255 : 0; d[i] = d[i + 1] = d[i + 2] = v; } }
	function posterize(d, n) {
		n = Math.max(2, Math.round(n)); var lut = new Uint8Array(256);
		for (var i = 0; i < 256; i++) lut[i] = Math.round(Math.round(i / 255 * (n - 1)) / (n - 1) * 255);
		applyLUT(d, lut);
	}
	/* ---- blur (premultiplied alpha, edge-clamped running sums, three box passes approximate a gaussian) ---- */
	function boxSizes(sigma, n) {
		var w = Math.sqrt(12 * sigma * sigma / n + 1), wl = Math.floor(w); if (wl % 2 === 0) wl--; var wu = wl + 2;
		var m = Math.round((12 * sigma * sigma - n * wl * wl - 4 * n * wl - 3 * n) / (-4 * wl - 4)), s = [];
		for (var i = 0; i < n; i++) s.push(((i < m ? wl : wu) - 1) / 2);
		return s;
	}
	function boxPass(src, dst, w, h, r, nc, horiz) {
		r = Math.max(0, Math.round(r)); if (r === 0) { dst.set(src); return; }
		var len = horiz ? w : h, lines = horiz ? h : w, step = horiz ? nc : w * nc, lstep = horiz ? w * nc : nc, div = 2 * r + 1;
		for (var l = 0; l < lines; l++) {
			var base = l * lstep;
			for (var c = 0; c < nc; c++) {
				var o = base + c, first = src[o], last = src[o + (len - 1) * step], sum = (r + 1) * first;
				for (var j = 0; j < r; j++) sum += src[o + Math.min(j, len - 1) * step];
				for (var i = 0; i < len; i++) {
					var add = src[o + Math.min(i + r, len - 1) * step], rem = i - r - 1 < 0 ? first : src[o + (i - r - 1) * step];
					sum += add - rem; dst[o + i * step] = (sum / div + 0.5) | 0;
				}
			}
		}
	}
	function blurPlane(a, w, h, nc, sigma) {
		if (sigma <= 0.3) return;
		var tmp = new Uint8ClampedArray(a.length), boxes = boxSizes(sigma, 3);
		for (var p = 0; p < 3; p++) { boxPass(a, tmp, w, h, boxes[p], nc, true); boxPass(tmp, a, w, h, boxes[p], nc, false); }
	}
	function premultiply(d) { for (var i = 0; i < d.length; i += 4) { var a = d[i + 3]; if (a < 255) { d[i] = d[i] * a / 255 + 0.5 | 0; d[i + 1] = d[i + 1] * a / 255 + 0.5 | 0; d[i + 2] = d[i + 2] * a / 255 + 0.5 | 0; } } }
	function unpremultiply(d) { for (var i = 0; i < d.length; i += 4) { var a = d[i + 3]; if (a > 0 && a < 255) { d[i] = Math.min(255, d[i] * 255 / a + 0.5 | 0); d[i + 1] = Math.min(255, d[i + 1] * 255 / a + 0.5 | 0); d[i + 2] = Math.min(255, d[i + 2] * 255 / a + 0.5 | 0); } } }
	function gaussianBlur(d, w, h, radius) { premultiply(d); blurPlane(d, w, h, 4, radius / 2); unpremultiply(d); }
	function boxBlur(d, w, h, radius) {
		premultiply(d); var tmp = new Uint8ClampedArray(d.length); boxPass(d, tmp, w, h, radius, 4, true); boxPass(tmp, d, w, h, radius, 4, false); unpremultiply(d);
	}
	function unsharp(d, w, h, amount, radius, thr) {
		var b = new Uint8ClampedArray(d), k2 = amount / 100; gaussianBlur(b, w, h, radius);
		for (var i = 0; i < d.length; i += 4) for (var c = 0; c < 3; c++) {
			var diff = d[i + c] - b[i + c]; if (Math.abs(diff) > thr) d[i + c] = d[i + c] + diff * k2;
		}
	}
	function rng(seed) { var a = seed >>> 0; return function () { a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
	function noise(d, amount, mono, seed) {
		var r = rng(seed || 1), s = amount * 2.55;
		function g() { return (r() + r() + r() - 1.5) * 2; }
		for (var i = 0; i < d.length; i += 4) {
			if (mono) { var n = g() * s; d[i] += n; d[i + 1] += n; d[i + 2] += n; } else { d[i] += g() * s; d[i + 1] += g() * s; d[i + 2] += g() * s; }
		}
	}
	function pixelate(d, w, h, size) {
		size = Math.max(1, Math.round(size));
		for (var by = 0; by < h; by += size) for (var bx = 0; bx < w; bx += size) {
			var x1 = Math.min(w, bx + size), y1 = Math.min(h, by + size), r = 0, g = 0, b = 0, a = 0, n = 0, wsum = 0;
			for (var y = by; y < y1; y++) for (var x = bx; x < x1; x++) { var i = (y * w + x) * 4, al = d[i + 3]; r += d[i] * al; g += d[i + 1] * al; b += d[i + 2] * al; a += al; wsum += al; n++; }
			var ra = n ? a / n : 0, rr = wsum ? r / wsum : 0, rg = wsum ? g / wsum : 0, rb = wsum ? b / wsum : 0;
			for (y = by; y < y1; y++) for (x = bx; x < x1; x++) { i = (y * w + x) * 4; d[i] = rr; d[i + 1] = rg; d[i + 2] = rb; d[i + 3] = ra; }
		}
	}
	/* darken (amount > 0) or lighten (< 0) the edges; size = clear centre 0..100, feather = softness 0..100 */
	function vignette(d, w, h, amount, size, feather) {
		var cx = w / 2, cy = h / 2, maxd = Math.sqrt(cx * cx + cy * cy), s0 = size / 100, f = Math.max(0.01, feather / 100), k = amount / 100;
		for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
			var dd = Math.sqrt((x - cx) * (x - cx) + (y - cy) * (y - cy)) / maxd, t = clamp((dd - s0) / f, 0, 1); t = t * t * (3 - 2 * t);
			var i = (y * w + x) * 4;
			if (k >= 0) { var m = 1 - k * t; d[i] *= m; d[i + 1] *= m; d[i + 2] *= m; } else { var q = -k * t; d[i] += (255 - d[i]) * q; d[i + 1] += (255 - d[i + 1]) * q; d[i + 2] += (255 - d[i + 2]) * q; }
		}
	}
	function convolve(d, w, h, kernel, div, bias) {
		var src = new Uint8ClampedArray(d);
		for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
			var o = (y * w + x) * 4;
			for (var c = 0; c < 3; c++) {
				var s = 0, k = 0;
				for (var ky = -1; ky <= 1; ky++) for (var kx = -1; kx <= 1; kx++) { var xx = clamp(x + kx, 0, w - 1), yy = clamp(y + ky, 0, h - 1); s += src[(yy * w + xx) * 4 + c] * kernel[k++]; }
				d[o + c] = s / (div || 1) + (bias || 0);
			}
		}
	}
	/* ---- masks (Uint8Array w*h, 0..255) ---- */
	function colorDiff(d, i, r, g, b, a) { return Math.max(Math.abs(d[i] - r), Math.abs(d[i + 1] - g), Math.abs(d[i + 2] - b), Math.abs(d[i + 3] - a)); }
	function floodMask(d, w, h, x, y, tol, contiguous) {
		var mask = new Uint8Array(w * h); x = x | 0; y = y | 0; if (x < 0 || y < 0 || x >= w || y >= h) return mask;
		var o = (y * w + x) * 4, r = d[o], g = d[o + 1], b = d[o + 2], a = d[o + 3];
		if (!contiguous) { for (var p = 0; p < w * h; p++) if (colorDiff(d, p * 4, r, g, b, a) <= tol) mask[p] = 255; return mask; }
		var stack = [x, y];
		while (stack.length) {
			var cy = stack.pop(), cx = stack.pop(), lx = cx;
			while (lx >= 0 && !mask[cy * w + lx] && colorDiff(d, (cy * w + lx) * 4, r, g, b, a) <= tol) lx--;
			lx++; var up = false, dn = false;
			for (var px = lx; px < w && !mask[cy * w + px] && colorDiff(d, (cy * w + px) * 4, r, g, b, a) <= tol; px++) {
				mask[cy * w + px] = 255;
				if (cy > 0) { var m = !mask[(cy - 1) * w + px] && colorDiff(d, ((cy - 1) * w + px) * 4, r, g, b, a) <= tol; if (m && !up) { stack.push(px, cy - 1); } up = m; }
				if (cy < h - 1) { var m2 = !mask[(cy + 1) * w + px] && colorDiff(d, ((cy + 1) * w + px) * 4, r, g, b, a) <= tol; if (m2 && !dn) { stack.push(px, cy + 1); } dn = m2; }
			}
		}
		return mask;
	}
	function dilate1(src, dst, w, h, r, horiz, isMax) {
		var len = horiz ? w : h, lines = horiz ? h : w, step = horiz ? 1 : w, lstep = horiz ? w : 1;
		for (var l = 0; l < lines; l++) { var base = l * lstep;
			for (var i = 0; i < len; i++) { var best = isMax ? 0 : 255, lo = Math.max(0, i - r), hi = Math.min(len - 1, i + r);
				if (!isMax && (i - r < 0 || i + r > len - 1)) best = 0;      // outside the image counts as empty when shrinking: selections shrink off the edges too
				else for (var j = lo; j <= hi; j++) { var v = src[base + j * step]; if (isMax ? v > best : v < best) best = v; }
				dst[base + i * step] = best; } }
	}
	function growShrinkMask(mask, w, h, r, grow) {
		r = Math.max(0, Math.round(r)); if (!r) return new Uint8Array(mask);
		var a = new Uint8Array(w * h), b = new Uint8Array(w * h); dilate1(mask, a, w, h, r, true, grow); dilate1(a, b, w, h, r, false, grow); return b;
	}
	function featherMask(mask, w, h, radius) { var m = new Uint8ClampedArray(mask); blurPlane(m, w, h, 1, radius / 2); return new Uint8Array(m.buffer); }
	/* Spill of a strongly coloured background (green / blue / red screen) left in edge pixels after it was deleted:
	   which channel is the key's (-1 = a neutral or mixed colour such as white, black or yellow: nothing to clean) */
	function spillChannel(rgb) { if (!rgb) return -1; var k = rgb[1] >= rgb[0] && rgb[1] >= rgb[2] ? 1 : rgb[2] >= rgb[0] ? 2 : 0, o = Math.max(rgb[(k + 1) % 3], rgb[(k + 2) % 3]); return rgb[k] - o >= 60 ? k : -1; }
	/* pull the key channel of every visible pixel inside `region` (a w*h mask, null = all) down to the larger of the other two:
	   dark green rims become the dark outline they were blended from. Returns how many pixels changed. */
	function despill(d, w, h, rgb, region) { var k = spillChannel(rgb); if (k < 0) return 0; var a = (k + 1) % 3, b = (k + 2) % 3, n = 0;
		for (var i = 0, p = 0; i < d.length; i += 4, p++) { if (!d[i + 3] || (region && !region[p])) continue; var m = Math.max(d[i + a], d[i + b]); if (d[i + k] > m) { d[i + k] = m; n++; } }
		return n; }
	function invertMask(mask) { var o = new Uint8Array(mask.length); for (var i = 0; i < mask.length; i++) o[i] = 255 - mask[i]; return o; }
	function maskBounds(mask, w, h) {
		var x0 = w, y0 = h, x1 = -1, y1 = -1;
		for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) if (mask[y * w + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
		return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
	}
	/* bounding box of non-transparent pixels (alpha > thr) */
	function opaqueBounds(d, w, h, thr) {
		var x0 = w, y0 = h, x1 = -1, y1 = -1; thr = thr || 0;
		for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > thr) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
		return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
	}
	/* blend `after` into `before` by a mask (0..255 per pixel); both RGBA data arrays of the same size */
	function blendByMask(before, after, mask) {
		for (var p = 0, i = 0; p < mask.length; p++, i += 4) { var m = mask[p]; if (m === 255) continue; if (m === 0) { after[i] = before[i]; after[i + 1] = before[i + 1]; after[i + 2] = before[i + 2]; after[i + 3] = before[i + 3]; continue; }
			var k = m / 255; after[i] = before[i] + (after[i] - before[i]) * k; after[i + 1] = before[i + 1] + (after[i + 1] - before[i + 1]) * k; after[i + 2] = before[i + 2] + (after[i + 2] - before[i + 2]) * k; after[i + 3] = before[i + 3] + (after[i + 3] - before[i + 3]) * k; }
	}
	function autoLevels(hist, clip) {
		var tot = 0, i; for (i = 0; i < 256; i++) tot += hist[i]; if (!tot) return { black: 0, white: 255 };
		var lim = tot * (clip == null ? 0.005 : clip), s = 0, b = 0, w = 255;
		for (i = 0; i < 256; i++) { s += hist[i]; if (s > lim) { b = i; break; } }
		s = 0; for (i = 255; i >= 0; i--) { s += hist[i]; if (s > lim) { w = i; break; } }
		if (w - b < 2) { b = 0; w = 255; } return { black: b, white: w };
	}
	/* ---------- UI helpers (pure): where a layer came from, the width of the side panels ---------- */
	var HOW = { open: "Opened from a file", drop: "Dropped onto the editor", paste: "Pasted", folder: "From a folder on this computer", "folder-ro": "From a folder (read only)", psd: "From a Photoshop file", xcf: "From a GIMP file", project: "From a project file", autosave: "From the autosaved session", merge: "Merged from layers", made: "Made in the editor" };
	function bytesText(b) { b = +b || 0; return b < 1024 ? b + " B" : b < 1048576 ? (b / 1024).toFixed(b < 10240 ? 1 : 0) + " KB" : (b / 1048576).toFixed(b < 10485760 ? 1 : 0) + " MB"; }
	/* s = layer.src: {how, file, path, dir, bytes, from: [names], copy, ai: [steps], clip} -> {how, label, where, bytes, text} */
	function describeSource(s) {
		s = s || {}; var how = HOW[s.how] ? s.how : "made", label = HOW[how], where = "";
		if (how === "folder") where = (s.dir ? s.dir + "/" : "") + (s.file || "");
		else if (how === "folder-ro") where = s.path || ((s.dir ? s.dir + "/" : "") + (s.file || ""));
		else if (how === "paste") label = s.clip === "editor" ? "Pasted (copied inside the editor)" : "Pasted from the clipboard";
		else if (how === "merge") { var f = s.from || []; where = f.slice(0, 3).join(", ") + (f.length > 3 ? " and " + (f.length - 3) + " more" : ""); }
		else if (how !== "made") where = s.path || s.file || "";
		var bytes = s.bytes > 0 ? bytesText(s.bytes) : "", ai = (s.ai || []).join(", ");
		return { how: how, label: label, where: where, bytes: bytes, text: label + (where ? ": " + where : "") + (bytes ? " (" + bytes + ")" : "") + (s.copy ? ", duplicated" : "") + (ai ? " · then AI: " + ai : "") };
	}
	/* side panels: a width in em kept between 12 em and 48 em, and never so wide that the picture gets less than 240 px */
	function panelClamp(em, mainPx, otherPx, fontPx) {
		fontPx = fontPx > 0 ? fontPx : 13; var max = Math.max(12, Math.min(48, ((mainPx || 0) - (otherPx || 0) - 240) / fontPx)); em = +em; if (!isFinite(em)) em = 17.5;
		return Math.round(clamp(em, 12, max) * 100) / 100;
	}
	/* ---------- layout maths: Move tool (multi-selection boxes, snapping) and the text editor (wrapping with string offsets, caret hit-testing) ---------- */
	function unionBox(list) {
		var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, any = false;
		(list || []).forEach(function (b) { if (!b) return; any = true; x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h); });
		return any ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
	}
	function boxesTouch(a, b) { return !!a && !!b && a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h; }
	function rectFrom(x0, y0, x1, y1) { return { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) }; }
	/* snap lines: the canvas (edges + centre, kind "c") and every other layer's box (edges + centre, kind "l") */
	function snapTargets(W, H, boxes) {
		var tx = W == null ? [] : [{ p: 0, k: "c" }, { p: W / 2, k: "c" }, { p: W, k: "c" }], ty = H == null ? [] : [{ p: 0, k: "c" }, { p: H / 2, k: "c" }, { p: H, k: "c" }];
		(boxes || []).forEach(function (b) { if (!b) return; tx.push({ p: b.x, k: "l" }, { p: b.x + b.w / 2, k: "l" }, { p: b.x + b.w, k: "l" }); ty.push({ p: b.y, k: "l" }, { p: b.y + b.h / 2, k: "l" }, { p: b.y + b.h, k: "l" }); });
		return { x: tx, y: ty };
	}
	/* the closest target to any of the moving positions `vals`, if within `th`: {d (add it to the positions), p, k, i (which position)}; on a tie the canvas wins */
	function snapAxis(vals, targets, th) {
		var best = null;
		vals.forEach(function (v, i) { if (v == null || !isFinite(v)) return; targets.forEach(function (t) { var d = t.p - v, ad = Math.abs(d); if (ad > th) return; if (!best || ad < Math.abs(best.d) - 1e-9 || (Math.abs(ad - Math.abs(best.d)) <= 1e-9 && t.k === "c" && best.k !== "c")) best = { d: d, p: t.p, k: t.k, i: i }; }); });
		return best;
	}
	/* every target that a (snapped) position lies on = the guide lines to draw */
	function guidesOn(vals, targets) { var out = [], seen = {}; vals.forEach(function (v) { targets.forEach(function (t) { if (Math.abs(t.p - v) < 0.5) { var key = t.p.toFixed(2) + t.k; if (!seen[key]) { seen[key] = 1; out.push({ p: t.p, k: t.k }); } } }); }); return out; }
	/* moving a box: left / centre / right and top / middle / bottom snap independently. {dx, dy, gx, gy} */
	function snapBox(box, tg, th) {
		var vx = [box.x, box.x + box.w / 2, box.x + box.w], vy = [box.y, box.y + box.h / 2, box.y + box.h], sx = snapAxis(vx, tg.x, th), sy = snapAxis(vy, tg.y, th), dx = sx ? sx.d : 0, dy = sy ? sy.d : 0;
		return { dx: dx, dy: dy, gx: sx ? guidesOn(vx.map(function (v) { return v + dx; }), tg.x) : [], gy: sy ? guidesOn(vy.map(function (v) { return v + dy; }), tg.y) : [] };
	}
	/* a quantity that is linear in a parameter (v0 at f0, v1 at f1): the parameter that gives `target`, null when the quantity does not change */
	function linSolve(f0, v0, f1, v1, target) { var dv = v1 - v0; if (Math.abs(dv) < 1e-12) return null; return f0 + (target - v0) * (f1 - f0) / dv; }
	function scaleAbout(p, a, f) { return a + (p - a) * f; }
	/* word wrap that remembers where each line came from in the string: [{text, start, end}] (end = start + text.length; a wrapped line loses its trailing spaces).
	 * measure(s, start) = width of s, which begins at string index start (rich text: bold / italic parts measure wider) */
	/* a text layer re-rendered at a new size: how far its centre moves (in the layer's own pixels) so the text keeps its anchor: left-aligned text keeps
	 * its left edge, centred text its centre, right-aligned text its right edge; the top stays put. o / n = {w, h, pad, mw} before / after (canvas size,
	 * padding round the text, text box width); without an old pad / mw (first render) the canvas edges are used, as before round 8. */
	/* ---------- round 9: angles for the Move tool (rotate handle, Angle field, 90° buttons) ---------- */
	/* a layer's rotation (radians) as degrees in (-180, 180], rounded to 0.1 */
	function angleDeg(rot) { var d = (rot || 0) * 180 / Math.PI; d = ((d % 360) + 360) % 360; if (d > 180) d -= 360; d = Math.round(d * 10) / 10; return d === -180 ? 180 : (Object.is && Object.is(d, -0)) ? 0 : d; }
	function degToRot(deg) { var d = ((+deg || 0) % 360 + 360) % 360; if (d > 180) d -= 360; return d * Math.PI / 180; }
	/* while dragging: step > 0 = only multiples of step degrees (Shift); else multiples of 90 pull the angle within magnet degrees */
	function snapAngle(rot, step, magnet) {
		var d = rot * 180 / Math.PI; if (step > 0) return Math.round(d / step) * step * Math.PI / 180;
		if (magnet > 0) { var q = Math.round(d / 90) * 90; if (Math.abs(d - q) <= magnet) return q * Math.PI / 180; }
		return rot;
	}
	/* ---------- round 9: saving a PSD (or a picture) again and again without a file picker ----------
	 * The browser decides the name of a download; when a file of that name is already in Downloads it adds " (1)", " (2)"... We cannot overwrite it,
	 * so the editor keeps a version number in the name instead, the way people name drafts: "header.psd", then "header-v2.psd", "header-v3.psd". */
	function versionedName(base, ext, n) { base = String(base || "image").replace(/[-_ ]v\d+$/i, "").replace(/ \(\d+\)$/, ""); return n > 1 ? base + "-v" + n + "." + ext : base + "." + ext; }
	/* the version a file name already carries ("header-v3.psd" -> {base: "header", n: 3}); "header (2).psd" made by the browser counts as version 2 */
	function nameVersion(name) { var m = /^(.*?)(?:[-_ ]v(\d+)| \((\d+)\))?(\.[^.]+)?$/i.exec(String(name || "")); if (!m) return { base: String(name || ""), n: 1 }; return { base: m[1], n: m[2] ? +m[2] : m[3] ? +m[3] + 1 : 1 }; }
	/* a small fingerprint of a layer's pixels (an RGBA byte array; only the alpha, which survives the premultiplied-alpha round trip of a canvas exactly), so a PSD written by this editor can tell whether Photoshop changed a text layer's pixels */
	function pixelSig(data, w, h) { var hsh = 2166136261 >>> 0, n = w * h, step = Math.max(1, Math.floor(n / 4096)); for (var i = 0; i < n; i += step) { var k = i * 4; hsh ^= data[k + 3]; hsh = Math.imul(hsh, 16777619) >>> 0; } return w + "x" + h + ":" + hsh.toString(36); }
	/* our layer details stored inside a PSD (XMP), read back: [{i, name, sig, text, cx, cy, sx, sy, rot}]; anything that does not look right is dropped */
	var PSD_MARK = "mes-photo-editor";
	function psdMetaEncode(list) { return JSON.stringify({ app: PSD_MARK, v: 1, layers: list }); }
	function psdMetaDecode(str) {
		var m = /<mes:layers>([\s\S]*?)<\/mes:layers>/.exec(String(str || "")), raw = m ? m[1] : String(str || ""), o;
		raw = raw.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
		try { o = JSON.parse(raw); } catch (e) { return []; } if (!o || o.app !== PSD_MARK || !Array.isArray(o.layers)) return [];
		return o.layers.filter(function (l) { return l && typeof l.i === "number" && typeof l.sig === "string" && l.text && typeof l.text.str === "string" && isFinite(l.cx) && isFinite(l.cy); });
	}
	function psdXmp(json) { var esc = String(json).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
		return '<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:mes="https://mes.fm/photo/ns/1.0/"><mes:layers>' + esc + '</mes:layers></rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>'; }
	/* round 11: the Move tool's box round a text layer = the text box (lay = {pad, mw, bh}, plus a gap g) grown to take in every drawn pixel (ink =
	 * {x, y, w, h} in layer px: outline, shadow, letters that reach past their advance, the layer style), so it always surrounds what you see, also
	 * when the pixels were drawn in a font that this browser cannot measure yet (a reopened project). gl / gr / gt / gb = how far each frame edge
	 * sits outside the text box (the side pills keep that offset while dragging). */
	function textFrameBox(lay, ink, g) {
		var p = lay.pad, u0 = p - g, v0 = p - g, u1 = p + lay.mw + g, v1 = p + lay.bh + g;
		if (ink && ink.w > 0 && ink.h > 0) { u0 = Math.min(u0, ink.x - 2); v0 = Math.min(v0, ink.y - 2); u1 = Math.max(u1, ink.x + ink.w + 2); v1 = Math.max(v1, ink.y + ink.h + 2); }
		return { u0: u0, v0: v0, u1: u1, v1: v1, g: g, gl: p - u0, gr: u1 - (p + lay.mw), gt: p - v0, gb: v1 - (p + lay.bh) };
	}
	/* round 11: should a text layer keep its pixels instead of being drawn again? Only when its font is a web font (Google / a font file) that this browser
	 * cannot draw right now and the pixels on the layer are worth keeping: drawn in this very font (drawn = the font string they were drawn with, undefined
	 * = not known, e.g. a reopened project, undo, PSD: assumed to be this font), or in another real font while the new one is still loading (a font just
	 * picked: the old look stays until it arrives; once its load has failed the fallback is used). drawn === "" = drawn in a fallback already: no loss.
	 * Without this the text silently switched to the browser's default font when the box was dragged. o = {web, available, failed, real, drawn, font}
	 * Round 12: failed = the font failed to load, cannot be loaded (a font file not loaded again) or has been loading for over 10 s: then the text is
	 * editable again (a subscriber's text layer stopped responding for good when its font never arrived). */
	function textHold(o) {
		if (!o || !o.web || o.available || !o.real || o.drawn === "") return false;
		return !o.failed;   // round 12: never for good: once the font has failed (or can't be loaded at all) the text is editable again, in a stand-in font
	}
	/* round 11: the font families of a text stack that are the same font as a font file named `name` (old projects stored the file's own name, round 10
	 * a letters-only alias plus the name): used to point those texts at the file again when it is loaded */
	function fontFileMatch(stackNames, name, alias) {
		var n = String(name || "").toLowerCase(), a = String(alias || "").toLowerCase();
		return (stackNames || []).some(function (x, i) { var k = String(x).toLowerCase(); return k === a || (k === n && (i === 0 || /^mesfile/i.test(stackNames[0]))); });
	}
	/* text on a path (an ellipse or circle, like Photoshop / Photopea "type on a path"). Angles: 0 = top of the ellipse, growing clockwise on screen
	 * (y down). ellipseTable = cumulative arc length round the ellipse (centre 0,0), so letters are spaced evenly along the line, not by angle. */
	function ellipseTable(rx, ry, n) {
		n = n || 1024; rx = Math.max(0.5, Math.abs(rx)); ry = Math.max(0.5, Math.abs(ry)); var s = new Float64Array(n + 1), px = 0, py = -ry, tot = 0;
		for (var i = 1; i <= n; i++) { var f = i / n * Math.PI * 2, x = rx * Math.sin(f), y = -ry * Math.cos(f); tot += Math.hypot(x - px, y - py); s[i] = tot; px = x; py = y; }
		return { rx: rx, ry: ry, n: n, s: s, P: tot };
	}
	/* the point at arc length d from the top (any d: wraps round), with the clockwise tangent (tx, ty) */
	function ellipseAt(tab, d) {
		var P = tab.P, n = tab.n, s = tab.s; d = ((d % P) + P) % P; var lo = 0, hi = n;
		while (hi - lo > 1) { var m = (lo + hi) >> 1; if (s[m] <= d) lo = m; else hi = m; }
		var seg = s[hi] - s[lo] || 1, f = (lo + (d - s[lo]) / seg) / n * Math.PI * 2, tx = tab.rx * Math.cos(f), ty = tab.ry * Math.sin(f), tl = Math.hypot(tx, ty) || 1;
		return { x: tab.rx * Math.sin(f), y: -tab.ry * Math.cos(f), tx: tx / tl, ty: ty / tl, f: f };
	}
	function ellipseArcAt(tab, deg) { var f = ((deg % 360) + 360) % 360 / 360 * tab.n, i = Math.floor(f), j = Math.min(tab.n, i + 1); return tab.s[i] + (tab.s[j] - tab.s[i]) * (f - i); }
	/* where each letter goes: o = {rx, ry, adv: [advance width of each letter], start (deg: where the text is anchored), dir (1 = clockwise, letters
	 * standing outside the line, e.g. the top of a badge; -1 = anti-clockwise, letters standing inside, e.g. the bottom of a badge, still reading left to
	 * right), align ("left" = the text starts at the angle, "center", "right" = ends there)}. Returns chars [{x, y, a (rotation), w, ux, uy (letter's up)}]
	 * at each letter's middle, and bounds [{x, y, a}] at the n + 1 caret places between letters (centre 0,0). */
	function pathPlace(o) {
		var tab = ellipseTable(o.rx, o.ry), dir = o.dir < 0 ? -1 : 1, adv = o.adv || [], tot = 0; adv.forEach(function (w) { tot += w; });
		var s0 = ellipseArcAt(tab, o.start || 0), f = o.align === "center" ? 0.5 : o.align === "right" ? 1 : 0; s0 -= dir * f * tot;
		var put = function (d) { var p = ellipseAt(tab, s0 + dir * d), rx = p.tx * dir, ry = p.ty * dir; return { x: p.x, y: p.y, a: Math.atan2(ry, rx), ux: ry, uy: -rx }; };
		var chars = [], bounds = [], acc = 0;
		for (var i = 0; i < adv.length; i++) { bounds.push(put(acc)); var c = put(acc + adv[i] / 2); c.w = adv[i]; chars.push(c); acc += adv[i]; }
		bounds.push(put(acc));
		return { chars: chars, bounds: bounds, total: tot, P: tab.P };
	}
	/* how far a point (centre 0,0) is from the ellipse line, roughly in px (good for "is the pointer on the line?") */
	function ellipseDist(rx, ry, x, y) {
		rx = Math.max(0.5, Math.abs(rx)); ry = Math.max(0.5, Math.abs(ry)); var f = Math.atan2(x / rx, -y / ry);
		for (var k = 0; k < 4; k++) { var ex = rx * Math.sin(f), ey = -ry * Math.cos(f), tx = rx * Math.cos(f), ty = ry * Math.sin(f), g = (x - ex) * tx + (y - ey) * ty, h = tx * tx + ty * ty; f += g / (h || 1); }
		return Math.hypot(x - rx * Math.sin(f), y + ry * Math.cos(f));
	}
	function textAnchorShift(align, o, n) {
		var f = align === "center" ? 0.5 : align === "right" ? 1 : 0, known = o.pad != null && o.mw != null;
		var ax0 = known ? o.pad + f * o.mw : f * o.w, ax1 = known ? n.pad + f * n.mw : f * n.w, ay0 = known ? o.pad : 0, ay1 = known ? n.pad : 0;
		return { dx: (ax0 - o.w / 2) - (ax1 - n.w / 2), dy: (ay0 - o.h / 2) - (ay1 - n.h / 2) };
	}
	/* layer-panel state that is not part of the picture (is a group folded?) survives undo / redo / history clicks: copy it, by layer id, from the
	 * layers on screen onto the restored ones; layers that did not exist on screen keep what the snapshot had */
	function carryUiState(cur, next, keys) {
		var by = {}; (cur || []).forEach(function (L) { by[L.id] = L; });
		(next || []).forEach(function (L) { var c = by[L.id]; if (!c) return; keys.forEach(function (k) { if (k in c) L[k] = c[k]; }); });
		return next;
	}
	function wrapLines(str, lim, measure) {
		str = String(str == null ? "" : str); var out = [], pos = 0;
		str.split("\n").forEach(function (para) {
			var base = pos; pos += para.length + 1;
			if (measure(para, base) <= lim) { out.push({ text: para, start: base, end: base + para.length }); return; }
			var cur = "", cs = base, tp = base;
			var push = function (s, st, trim) { var tx = trim ? s.replace(/\s+$/, "") : s; out.push({ text: tx, start: st, end: st + tx.length }); };
			para.split(/(\s+)/).forEach(function (wd) {
				var ws = tp; tp += wd.length; if (!wd) return;
				if (cur && measure((cur + wd).replace(/\s+$/, ""), cur ? cs : ws) > lim) { push(cur, cs, true); if (/^\s+$/.test(wd)) { cur = ""; cs = tp; } else { cur = wd; cs = ws; } }
				else { if (!cur) cs = ws; cur += wd; }
				while (measure(cur.replace(/\s+$/, ""), cs) > lim && cur.length > 1) { var k = cur.length - 1; while (k > 1 && measure(cur.slice(0, k), cs) > lim) k--; push(cur.slice(0, k), cs, false); cur = cur.slice(k); cs += k; }   // one word longer than the box
			});
			push(cur, cs, true);
		});
		return out;
	}
	/* ---------- rich text: per-character bold / italic / underline ----------
	 * A text layer may carry rich = a string as long as the text, one digit per character: bit 1 bold, 2 italic, 4 underline (so "0" plain, "5" bold + underline).
	 * rich = null means every character uses the layer's own bold / italic / underline. Kept as a string so it survives JSON (history, .mesproj, duplicate). */
	function richMask(b, i, u) { return (b ? 1 : 0) | (i ? 2 : 0) | (u ? 4 : 0); }
	function richRepeat(m, n) { var s = ""; for (var k = 0; k < n; k++) s += m; return s; }
	/* the text changed from oldS to newS (typing, paste, delete, undo inside the box): keep each kept character's style; new characters take the style of the
	 * character before them (or after them, at the very start) */
	function richEdit(rich, oldS, newS, def) {
		if (rich == null) return null; oldS = String(oldS); newS = String(newS); var ol = oldS.length, nl = newS.length, p = 0, s = 0;
		if (rich.length !== ol) rich = (rich + richRepeat(String(def || 0), ol)).slice(0, ol);
		while (p < ol && p < nl && oldS[p] === newS[p]) p++;
		while (s < ol - p && s < nl - p && oldS[ol - 1 - s] === newS[nl - 1 - s]) s++;
		var m = p > 0 ? rich[p - 1] : ol > 0 ? rich[0] : String(def || 0);
		return rich.slice(0, p) + richRepeat(m, nl - p - s) + rich.slice(ol - s);
	}
	/* switch one style bit on or off for the characters a..b */
	function richSet(rich, a, b, bit, on) { var out = rich.slice(0, a); for (var i = a; i < b && i < rich.length; i++) { var m = +rich[i]; out += String(on ? m | bit : m & ~bit); } return out + rich.slice(Math.min(b, rich.length)); }
	/* does every character a..b have the bit? (an empty range: the character before it) */
	function richAll(rich, a, b, bit) { if (b <= a) { var c = rich[Math.max(0, a - 1)]; return !!(c != null && (+c & bit)); } for (var i = a; i < b; i++) if (!(+rich[i] & bit)) return false; return true; }
	/* all characters the same -> {rich: null, mask}; else {rich, mask = the bits every character has} */
	function richNorm(rich) {
		if (rich == null || !rich.length) return { rich: null, mask: rich && rich.length ? +rich[0] : null };
		var all = 7, same = true; for (var i = 0; i < rich.length; i++) { all &= +rich[i]; if (rich[i] !== rich[0]) same = false; }
		return same ? { rich: null, mask: +rich[0] } : { rich: rich, mask: all };
	}
	/* the runs of one style in a..b: [{s, e, m}] (no rich = one run with the layer's mask) */
	function richSegs(rich, a, b, base) {
		if (rich == null) return b > a ? [{ s: a, e: b, m: base }] : []; var out = [], st = a;
		for (var i = a + 1; i <= b; i++) if (i === b || rich[i] !== rich[st]) { out.push({ s: st, e: i, m: +rich[st] }); st = i; }
		return out;
	}
	/* ---------- per-character text size (t.rsz): one factor per character, 1 = the layer's Size; null = every character at the layer's Size ----------
	 * Factors (not pixel sizes) so scaling the whole text (corners, Size slider without a selection, Auto-fit) keeps the mix. Plain array: survives JSON. */
	function sizeEdit(rsz, oldS, newS) {
		if (rsz == null) return null; oldS = String(oldS); newS = String(newS); var ol = oldS.length, nl = newS.length, p = 0, s = 0, a = rsz.slice(0, ol);
		while (a.length < ol) a.push(1);
		while (p < ol && p < nl && oldS[p] === newS[p]) p++;
		while (s < ol - p && s < nl - p && oldS[ol - 1 - s] === newS[nl - 1 - s]) s++;
		var k = p > 0 ? a[p - 1] : ol > 0 ? a[0] : 1, mid = []; for (var i = 0; i < nl - p - s; i++) mid.push(k);
		return a.slice(0, p).concat(mid, a.slice(ol - s));
	}
	/* set characters a..b to factor k (rounded to 0.001) */
	function sizeSet(rsz, n, a, b, k) { var out = []; k = Math.round(k * 1000) / 1000; for (var i = 0; i < n; i++) out.push(i >= a && i < b ? k : rsz && rsz[i] != null ? rsz[i] : 1); return out; }
	/* all the same -> {rsz: null, k}; else {rsz, k: null} */
	function sizeNorm(rsz) { if (!rsz || !rsz.length) return { rsz: null, k: 1 }; for (var i = 1; i < rsz.length; i++) if (rsz[i] !== rsz[0]) return { rsz: rsz, k: null }; return { rsz: null, k: rsz[0] }; }
	/* runs of equal style AND size in a..b: [{s, e, m, k}] */
	function textSegs(rich, rsz, a, b, base) {
		var out = [], st = a; if (b <= a) return out;
		var M = function (i) { return rich == null ? base : +rich[i]; }, K = function (i) { return rsz == null ? 1 : rsz[i]; };
		for (var i = a + 1; i <= b; i++) if (i === b || M(i) !== M(st) || K(i) !== K(st)) { out.push({ s: st, e: i, m: M(st), k: K(st) }); st = i; }
		return out;
	}
	/* the biggest factor on each line (an empty line: the character before it, so a blank line after big text stays big) */
	function lineScales(lines, rsz) {
		return lines.map(function (ln) { if (rsz == null) return 1; var m = 0; for (var i = ln.start; i < ln.end; i++) m = Math.max(m, rsz[i]); if (!m) m = rsz[Math.max(0, ln.start - 1)] || rsz[ln.start] || 1; return m; });
	}
	/* Auto-fit text: the largest font size whose wrapped text fits a box w x h (box height = size * (lh * lines + 0.25), like the editor's text frame),
	 * without breaking a word. measureAt(size) -> measure(s, start). Returns a size in steps of 0.5 between lo and hi. */
	function fitFontSize(str, w, h, lh, measureAt, lo, hi) {
		str = String(str == null ? "" : str); lo = lo || 4; hi = hi || 1000; if (!(w > 0) || !(h > 0)) return null;
		var words = [], re = /\S+/g, mm; while ((mm = re.exec(str))) words.push([mm[0], mm.index]);
		var fits = function (sz) { var me = measureAt(sz); for (var k = 0; k < words.length; k++) if (me(words[k][0], words[k][1]) > w) return false; return sz * (lh * wrapLines(str, w, me).length + 0.25) <= h; };
		if (!fits(lo)) return lo; if (fits(hi)) return hi;
		var a = lo, b = hi; for (var it = 0; it < 40 && b - a > 0.25; it++) { var mid = (a + b) / 2; if (fits(mid)) a = mid; else b = mid; }
		return Math.max(lo, Math.floor(a * 2) / 2);
	}
	/* a dropped / picked folder: the project.json that is closest to the top and the project files next to it.
	 * paths = "Fetzer/project.json", ... -> {prefix: "Fetzer/", files: [paths]} or null when there is no project.json */
	function folderProject(paths) {
		var pre = projectPrefix(paths); if (pre === null) return null;
		return { prefix: pre, files: (paths || []).filter(function (n) { if (n.indexOf(pre) !== 0 || /(^|\/)__MACOSX\//.test(n) || /(^|\/)\._/.test(n)) return false; var r = n.slice(pre.length); return /^(project\.json|layer-[^\/]+\.png|mask-[^\/]+\.png)$/.test(r); }) };
	}
	/* which line a string index is on, and how far into it: {line, k} */
	function caretLine(lines, idx) {
		var li = 0; for (var i = 0; i < lines.length; i++) { if (lines[i].start <= idx) li = i; else break; }
		var L = lines[li]; return { line: li, k: Math.max(0, Math.min(L.text.length, idx - L.start)) };
	}
	/* the string index closest to x (measured from the line's own left edge) */
	function hitInLine(line, x, measure) { var best = 0, bd = Infinity; for (var k = 0; k <= line.text.length; k++) { var d = Math.abs(measure(line.text.slice(0, k), line.start) - x); if (d < bd) { bd = d; best = k; } } return line.start + best; }
	/* the word around a string index (double-click): [start, end] */
	function wordAt(str, idx) {
		// a run of non-space characters ("2.0", "don't"), without punctuation stuck to its ends ("Fetzer," -> "Fetzer")
		str = String(str); var sp = function (c) { return !c || /\s/.test(c); }, PU = /[.,;:!?()\[\]{}"“”‘’'«»]/, a = idx;
		if (sp(str[a]) && !sp(str[a - 1])) a--;
		if (sp(str[a])) return [idx, idx];
		while (a > 0 && !sp(str[a - 1])) a--; var b = a; while (b < str.length && !sp(str[b])) b++;
		var a2 = a, b2 = b; while (a2 < b2 && PU.test(str[a2])) a2++; while (b2 > a2 && PU.test(str[b2 - 1])) b2--;
		return a2 < b2 && idx >= a2 && idx <= b2 ? [a2, b2] : [a, b];
	}
	/* arrow keys on the focused grip: the grip moves with the arrow, so the panels get wider when it moves towards the picture's side */
	function panelKey(key, shift, sideLeft) {
		var step = shift ? 4 : 1;
		if (key === "ArrowLeft" || key === "ArrowRight") return { d: (key === "ArrowRight" ? 1 : -1) * (sideLeft ? 1 : -1) * step };
		if (key === "Home") return { to: "min" }; if (key === "End") return { to: "max" }; if (key === "Enter") return { to: "reset" };
		return null;
	}
	/* ---------- project files and recent projects (round 5) ---------- */
	/* a .mesproj is a ZIP: what kind of project file is this name? */
	function projectKind(name) { name = String(name || "").toLowerCase(); return /\.mesproj$/.test(name) ? "mesproj" : /\.zip$/.test(name) ? "zip" : null; }
	/* "Fetzer.mesproj" / "Fetzer.zip" / "Fetzer.mesproj.zip" -> "Fetzer" */
	function projectBase(name) { var s = String(name || "").replace(/^.*[\\\/]/, "").replace(/(\.mesproj)?(\.zip)?$/i, "").replace(/\.mesproj$/i, "").trim(); return s || "Untitled"; }
	/* a file name for a project: base cleaned of characters file systems refuse, + .mesproj or .zip */
	function projectFileName(base, kind) { var b = String(base || "").replace(/[\\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().replace(/^\.+/, "").slice(0, 120) || "Untitled"; return b + (kind === "zip" ? ".zip" : ".mesproj"); }
	/* "PK\3\4" (or an empty ZIP's "PK\5\6") at the start */
	function isZipBytes(u8) { return !!u8 && u8.length >= 4 && u8[0] === 0x50 && u8[1] === 0x4b && ((u8[2] === 3 && u8[3] === 4) || (u8[2] === 5 && u8[3] === 6)); }
	/* the ZIP's entries from its central directory: [{name, method (0 stored, 8 deflate), data (still compressed), size}], or null when it is not a ZIP we can read */
	function zipEntries(u8) {
		if (!u8 || u8.length < 22) return null; var dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), i = u8.length - 22, stop = Math.max(0, u8.length - 22 - 65557);
		while (i >= stop && dv.getUint32(i, true) !== 0x06054b50) i--; if (i < stop) return null;
		var n = dv.getUint16(i + 10, true), p = dv.getUint32(i + 16, true), out = [], dec = typeof TextDecoder !== "undefined" ? new TextDecoder() : null;
		for (var k = 0; k < n; k++) {
			if (p + 46 > u8.length || dv.getUint32(p, true) !== 0x02014b50) return null;
			var method = dv.getUint16(p + 10, true), csz = dv.getUint32(p + 20, true), usz = dv.getUint32(p + 24, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
			var nb = u8.subarray(p + 46, p + 46 + nl), name = dec ? dec.decode(nb) : String.fromCharCode.apply(null, nb);
			if (lo + 30 > u8.length || dv.getUint32(lo, true) !== 0x04034b50) return null;
			var st = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true);
			if (method !== 0 && method !== 8) return null; if (st + csz > u8.length) return null;
			if (!/\/$/.test(name)) out.push({ name: name, method: method, data: u8.subarray(st, st + csz), size: usz });
			p += 46 + nl + xl + cl;
		}
		return out;
	}
	/* where project.json sits inside the ZIP ("" at the top, "Fetzer/" when someone zipped the folder), ignoring macOS "__MACOSX/" copies; null = no project.json */
	function projectPrefix(names) {
		var best = null; (names || []).forEach(function (n) { if (/(^|\/)__MACOSX\//.test(n) || /(^|\/)\._/.test(n)) return; var m = /^(.*\/)?project\.json$/.exec(n); if (m) { var pre = m[1] || ""; if (best === null || pre.length < best.length) best = pre; } });
		return best;
	}
	/* recent projects: entries {id, t (last used), bytes (autosave size, 0 = none), file (a remembered project file)}.
	 * Newest first; at most max entries; autosaves beyond the byte budget are dropped (the newest autosave is always kept); an entry that loses its
	 * autosave and has no remembered file is dropped altogether. -> {keep, drop: [ids], dropAuto: [ids that keep their entry but lose the autosave]} */
	function pruneRecent(list, max, budget) {
		max = max || 8; budget = budget || 500e6; var seen = {}, sorted = (list || []).filter(function (e) { if (!e || !e.id || seen[e.id]) return false; seen[e.id] = 1; return true; }).slice().sort(function (a, b) { return (b.t || 0) - (a.t || 0); });
		var keep = [], drop = [], dropAuto = [], used = 0, kept = 0;
		sorted.forEach(function (e) {
			if (kept >= max) { drop.push(e.id); return; }
			var b = e.bytes > 0 ? e.bytes : 0, e2 = e;
			if (b && used + b > budget && used > 0) { if (!e.file) { drop.push(e.id); return; } e2 = Object.assign({}, e, { bytes: 0 }); dropAuto.push(e.id); b = 0; }
			used += b; kept++; keep.push(e2);
		});
		return { keep: keep, drop: drop, dropAuto: dropAuto };
	}
	/* put an entry at the top (merged into the old one with the same id) */
	function upsertRecent(list, entry) { var old = null, rest = (list || []).filter(function (e) { if (e.id === entry.id) { old = e; return false; } return true; }); return [Object.assign({}, old || {}, entry)].concat(rest); }
	/* "saved just now" / "saved 2 min ago" / "saved 3 h ago" / "saved on 24 Oct" */
	function agoText(t, now) {
		if (!t) return ""; var s = Math.max(0, Math.round(((now || Date.now()) - t) / 1000));
		if (s < 45) return "just now"; if (s < 90) return "1 min ago"; var m = Math.round(s / 60); if (m < 60) return m + " min ago"; var h = Math.round(m / 60); if (h < 24) return h + " h ago";
		var d = new Date(t), MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]; return "on " + d.getDate() + " " + MON[d.getMonth()] + (h > 24 * 300 ? " " + d.getFullYear() : "");
	}
	/* did the file change on disk since we read / wrote it? (a sync client rewriting the same time stamp is not a change; 1 s of slack for coarse file systems) */
	function diskChanged(known, current) { return !!(known && current && Math.abs(current - known) > 1000); }
	/* one PNG name per layer for "Export every layer as PNG": "01 Background.png", unique, safe for any file system */
	function layerFileNames(names) {
		var used = {}, w = String((names || []).length).length < 2 ? 2 : String(names.length).length;
		return (names || []).map(function (nm, i) {
			var b = String(nm || "Layer").replace(/[\\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "Layer", num = String(i + 1); while (num.length < w) num = "0" + num;
			var f = num + " " + b + ".png", k = 2; while (used[f.toLowerCase()]) f = num + " " + b + " (" + (k++) + ").png"; used[f.toLowerCase()] = 1; return f;
		});
	}
	/* ---------- round 7 (2026-10-28) ---------- */
	/* colour picker maths: HSV <-> RGB (h 0-360, s / v 0-1, rgb 0-255) and a forgiving parser for typed colours ("#abc", "abc", "#aabbcc", "rgb(1, 2, 3)", "1,2,3") -> "#rrggbb" or null */
	function rgbToHsv(r, g, b) { r /= 255; g /= 255; b /= 255; var mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, h = 0; if (d > 1e-9) { h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; } return [h, mx > 0 ? d / mx : 0, mx]; }
	function hsvToRgb(h, s, v) { h = ((h % 360) + 360) % 360 / 60; var i = Math.floor(h), f = h - i, p = v * (1 - s), q = v * (1 - s * f), t = v * (1 - s * (1 - f)), m = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i % 6]; return [m[0] * 255, m[1] * 255, m[2] * 255]; }
	function parseColor(str) {
		var s = String(str == null ? "" : str).trim().toLowerCase(), m;
		if ((m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/.exec(s))) { var h = m[1]; if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2]; return "#" + h; }
		if ((m = /^(?:rgba?\()?\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*(?:[, \/]\s*[\d.]+%?\s*)?\)?$/.exec(s))) { var v = [+m[1], +m[2], +m[3]]; if (v.every(function (x) { return x <= 255; })) return rgbToHex(v[0], v[1], v[2]); }
		return null;
	}
	/* perceived lightness 0-1 of a hex colour (a mask brush: dark hides, light shows) */
	function lightness(hex) { var c = hexToRgb(hex); return (c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722) / 255; }
	/* squared Euclidean distance transform (Felzenszwalb & Huttenlocher): for every pixel, the squared distance to the nearest pixel where on[i] is true */
	function edt(on, w, h) {
		var INF = 1e20, d = new Float64Array(w * h), n = Math.max(w, h), f = new Float64Array(n), z = new Float64Array(n + 1), v = new Int32Array(n), out = new Float64Array(n);
		for (var i = 0; i < w * h; i++) d[i] = on[i] ? 0 : INF;
		function pass(len) { var k = 0; v[0] = 0; z[0] = -INF; z[1] = INF; for (var q = 1; q < len; q++) { var sq; while (true) { var r = v[k]; sq = ((f[q] + q * q) - (f[r] + r * r)) / (2 * q - 2 * r); if (sq <= z[k]) { k--; if (k < 0) { k = 0; break; } } else break; } k++; v[k] = q; z[k] = sq; z[k + 1] = INF; } k = 0; for (var q2 = 0; q2 < len; q2++) { while (z[k + 1] < q2) k++; var dd = q2 - v[k]; out[q2] = dd * dd + f[v[k]]; } }
		for (var x = 0; x < w; x++) { for (var y = 0; y < h; y++) f[y] = d[y * w + x]; pass(h); for (y = 0; y < h; y++) d[y * w + x] = out[y]; }
		for (var y2 = 0; y2 < h; y2++) { for (var x2 = 0; x2 < w; x2++) f[x2] = d[y2 * w + x2]; pass(w); for (x2 = 0; x2 < w; x2++) d[y2 * w + x2] = out[x2]; }
		return d;
	}
	/* the alpha (0-255) of an outline / stroke around the opaque part of a picture: pos "outside" | "inside" | "center", width in pixels.
	   alpha = the picture's alpha channel (the caller leaves enough transparent margin round it for an outside stroke). Anti-aliased by half a pixel. */
	function outlineAlpha(alpha, w, h, width, pos) {
		var n = w * h, inside = new Uint8Array(n), outside = new Uint8Array(n), out = new Uint8Array(n), r = Math.max(0, +width || 0); if (!r) return out;
		for (var i = 0; i < n; i++) { if (alpha[i] >= 128) inside[i] = 1; else outside[i] = 1; }
		var dOut = pos === "inside" ? null : edt(inside, w, h), dIn = pos === "outside" ? null : edt(outside, w, h), ro = pos === "center" ? r / 2 : r, ri = pos === "center" ? r / 2 : r;
		for (var j = 0; j < n; j++) {
			var a = 0;
			if (dOut && !inside[j]) { var d1 = Math.sqrt(dOut[j]) - 0.5; a = clamp(ro + 0.5 - d1, 0, 1); }
			else if (dIn && inside[j]) { var d2 = Math.sqrt(dIn[j]) - 0.5; a = clamp(ri + 0.5 - d2, 0, 1); }
			out[j] = Math.round(a * 255);
		}
		return out;
	}
	/* the tool panel's layout: groups [{id, name, open, tools: [ids]}] + hidden [ids]. Unknown ids are dropped, every known tool that is in no group and not
	   hidden goes into the first group (so new tools always show up), and every group keeps a name. */
	function normToolLayout(lay, all, defGroups) {
		var seen = {}, groups = [], hidden = [], ok = function (id) { return all.indexOf(id) >= 0 && !seen[id]; };
		var src = lay && Array.isArray(lay.groups) && lay.groups.length ? lay.groups : defGroups;
		((lay && lay.hidden) || []).forEach(function (id) { if (ok(id)) { seen[id] = 1; hidden.push(id); } });
		src.forEach(function (g, i) { var ts = []; (g.tools || []).forEach(function (id) { if (ok(id)) { seen[id] = 1; ts.push(id); } }); groups.push({ id: String(g.id || "g" + i), name: String(g.name || "Tools").slice(0, 40), open: g.open !== false, tools: ts }); });
		if (!groups.length) groups.push({ id: "g0", name: "Tools", open: true, tools: [] });
		all.forEach(function (id) { if (!seen[id]) { seen[id] = 1; var home = null; defGroups.forEach(function (g) { if ((g.tools || []).indexOf(id) >= 0) home = g.id; }); var tg = groups.filter(function (g) { return g.id === home; })[0] || groups[0]; tg.tools.push(id); } });
		return { groups: groups, hidden: hidden };
	}
	/* move a tool to another place in the layout: to group gid before index at (at = -1 or past the end: last); "hidden" hides it */
	function moveTool(lay, id, gid, at) {
		var L = { groups: lay.groups.map(function (g) { return Object.assign({}, g, { tools: g.tools.filter(function (t) { return t !== id; }) }); }), hidden: lay.hidden.filter(function (t) { return t !== id; }) };
		if (gid === "hidden") { L.hidden.push(id); return L; }
		var g = L.groups.filter(function (x) { return x.id === gid; })[0] || L.groups[0]; if (at == null || at < 0 || at > g.tools.length) at = g.tools.length; g.tools.splice(at, 0, id); return L;
	}
	/* a layer crop box {x, y, w, h} in the layer's own pixels, kept inside the canvas and at least 1 px; null when it covers the whole canvas */
	function clampCrop(c, cw, ch) {
		if (!c) return null; var x0 = clamp(Math.round(c.x), 0, cw - 1), y0 = clamp(Math.round(c.y), 0, ch - 1), x1 = clamp(Math.round(c.x + c.w), x0 + 1, cw), y1 = clamp(Math.round(c.y + c.h), y0 + 1, ch);
		if (x0 === 0 && y0 === 0 && x1 === cw && y1 === ch) return null; return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
	}
	/* drag one edge / corner of a crop box (hx, hy in -1 / 0 / 1; dx, dy in layer pixels) */
	function dragCrop(c, hx, hy, dx, dy, cw, ch) {
		var x0 = c.x, y0 = c.y, x1 = c.x + c.w, y1 = c.y + c.h;
		if (hx < 0) x0 = clamp(x0 + dx, 0, x1 - 1); if (hx > 0) x1 = clamp(x1 + dx, x0 + 1, cw); if (hy < 0) y0 = clamp(y0 + dy, 0, y1 - 1); if (hy > 0) y1 = clamp(y1 + dy, y0 + 1, ch);
		return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
	}
	/* the crop box after the layer's canvas was shifted (grown / cut) by ox, oy and is now cw x ch */
	function shiftCrop(c, ox, oy, cw, ch) { if (!c) return null; return clampCrop({ x: c.x + ox, y: c.y + oy, w: c.w, h: c.h }, cw, ch); }

	/* a random id for a project (kept in project.json, so autosaves of the same project from different files and sessions line up) */
	function newProjectId(rand) { rand = rand || Math.random; var s = "p"; for (var i = 0; i < 12; i++) s += "abcdefghijklmnopqrstuvwxyz0123456789"[Math.floor(rand() * 36)]; return s; }


	/* ================= layer styles (Photoshop / Photopea style), pure maths =================
	   A layer style is worked out from the layer's alpha (0-255, with a transparent margin round it) as a list of planes: each plane is a coverage
	   (Float32 0-1) with one colour (or an RGBA picture for the gradient overlay), a blend mode and an opacity, drawn either UNDER the layer
	   (drop shadow, outer glow, the outside of a bevel, an outside stroke) or OVER it (inner shadow, inner glow, satin, colour / gradient overlay, the
	   inside of a bevel, an inside / centre stroke), already clipped to where they belong. Sizes are in the layer's own pixels (geo.sc converts from
	   image pixels), angles are on the image (geo.vec turns an image vector into the layer's axes, so a rotated layer keeps its light from upper left).
	   Blend modes are canvas globalCompositeOperation names ("source-over" = Normal, "lighter" = Linear Dodge). */
	var FXDEF = {
		fill: 1,
		bevel: { on: false, style: "inner", tech: "smooth", depth: 100, dir: "up", size: 5, soften: 0, angle: 120, alt: 30, gl: true, hiMode: "screen", hiC: "#ffffff", hiOp: 0.75, shMode: "multiply", shC: "#000000", shOp: 0.75 },
		outline: { on: false, w: 3, c: "#000000", pos: "outside", op: 1, mode: "source-over" },
		ishadow: { on: false, c: "#000000", op: 0.75, mode: "multiply", angle: 120, dist: 5, choke: 0, size: 5, gl: true },
		iglow: { on: false, c: "#ffffbe", op: 0.75, mode: "screen", size: 5, choke: 0, src: "edge" },
		satin: { on: false, c: "#000000", op: 0.5, mode: "multiply", angle: 19, dist: 11, size: 14, invert: true },
		color: { on: false, c: "#ff0000", op: 1, mode: "source-over" },
		grad: { on: false, op: 1, mode: "source-over", type: "linear", angle: 90, scale: 100, reverse: false, stops: [{ p: 0, c: "#000000", a: 1 }, { p: 1, c: "#ffffff", a: 1 }] },
		oglow: { on: false, c: "#ffffbe", op: 0.75, mode: "screen", size: 5, spread: 0 },
		shadow: { on: false, c: "#000000", op: 0.75, mode: "multiply", angle: 120, dist: 5, spread: 0, blur: 5, gl: true, knock: true }
	};
	var FXKEYS = ["bevel", "outline", "ishadow", "iglow", "satin", "color", "grad", "oglow", "shadow"];
	/* a complete style object from a stored one (older styles had outline {on,w,c,pos,op} and shadow {on,c,op,blur,dx,dy}) */
	function fxNorm(fx) {
		var o = { fill: fx && fx.fill != null ? clamp(+fx.fill, 0, 1) : 1 };
		FXKEYS.forEach(function (k) { var d = FXDEF[k], s = fx && fx[k]; o[k] = Object.assign({}, d, s || {}); });
		if (fx && fx.tall) o.tall = true;   // round 12: on a text layer, style the text's own outline / shadow / box too (default: the letters only)
		var sh = fx && fx.shadow;
		if (sh && sh.angle == null && (sh.dx != null || sh.dy != null)) { var dx = +sh.dx || 0, dy = +sh.dy || 0; o.shadow.dist = Math.round(Math.hypot(dx, dy) * 10) / 10; o.shadow.angle = o.shadow.dist ? Math.round(Math.atan2(dy, -dx) * 180 / Math.PI) : 120; o.shadow.gl = false; if (!sh.mode) o.shadow.mode = "source-over"; if (sh.knock == null) o.shadow.knock = true; if (sh.spread == null) o.shadow.spread = 0; }
		if (fx && fx.outline && !fx.outline.mode) o.outline.mode = "source-over";
		o.grad.stops = (o.grad.stops && o.grad.stops.length >= 2 ? o.grad.stops : FXDEF.grad.stops).map(function (s) { return { p: clamp(+s.p || 0, 0, 1), c: parseColor(s.c) || "#000000", a: s.a == null ? 1 : clamp(+s.a, 0, 1) }; }).sort(function (a, b) { return a.p - b.p; });
		return o;
	}
	function fxAny(fx) { if (!fx) return false; var o = fxNorm(fx); if (o.fill < 1) return true; for (var i = 0; i < FXKEYS.length; i++) { var e = o[FXKEYS[i]]; if (e.on && (FXKEYS[i] !== "outline" || e.w > 0)) return true; } return false; }
	/* the angle a shadow-like effect uses (its own, or the image's global light) */
	function fxAngle(e, light) { return e.gl && light && light.angle != null ? +light.angle : +e.angle; }
	/* the offset (image px, y down) of a shadow cast away from a light at `angle` degrees (Photoshop: 120 = light from the upper left) */
	function fxOffset(angle, dist) { var a = angle * Math.PI / 180; return { x: -Math.cos(a) * dist, y: Math.sin(a) * dist }; }
	/* how far (image px) a style reaches past the layer's pixels */
	function fxReach(fx, light) {
		if (!fx) return 0; var o = fxNorm(fx), r = 0;
		if (o.outline.on && o.outline.pos !== "inside") r = Math.max(r, o.outline.pos === "center" ? o.outline.w / 2 : o.outline.w);
		if (o.shadow.on) r = Math.max(r, o.shadow.blur * 1.6 + o.shadow.dist + 2);
		if (o.oglow.on) r = Math.max(r, o.oglow.size * 1.6 + 2);
		if (o.bevel.on && o.bevel.style !== "inner") r = Math.max(r, o.bevel.size + o.bevel.soften * 2 + 2);
		return Math.ceil(r) + 2;
	}
	/* signed distance to the shape's edge (+ inside, - outside), half-pixel accurate; anti-aliased edge pixels use their alpha */
	function sdField(alpha, w, h) {
		var n = w * h, ins = new Uint8Array(n), outs = new Uint8Array(n), sd = new Float32Array(n);
		for (var i = 0; i < n; i++) { if (alpha[i] >= 128) ins[i] = 1; else outs[i] = 1; }
		var dO = edt(outs, w, h), dI = edt(ins, w, h);
		for (var j = 0; j < n; j++) { var a = alpha[j], s = ins[j] ? Math.sqrt(dO[j]) - 0.5 : 0.5 - Math.sqrt(dI[j]); if (a > 0 && a < 255 && Math.abs(s) <= 1) s = a / 255 - 0.5; sd[j] = s; }
		return sd;
	}
	/* coverage of the shape grown (+) or shrunk (-) by `off` pixels */
	function sdCover(sd, off) { var n = sd.length, o = new Float32Array(n); off = off || 0; for (var i = 0; i < n; i++) { var v = sd[i] + off + 0.5; o[i] = v <= 0 ? 0 : v >= 1 ? 1 : v; } return o; }
	function boxPassF(src, dst, w, h, r, horiz) {
		r = Math.max(0, Math.round(r)); if (r === 0) { dst.set(src); return; }
		var len = horiz ? w : h, lines = horiz ? h : w, step = horiz ? 1 : w, lstep = horiz ? w : 1, div = 2 * r + 1;
		for (var l = 0; l < lines; l++) {
			var o = l * lstep, first = src[o], last = src[o + (len - 1) * step], sum = (r + 1) * first;
			for (var j = 0; j < r; j++) sum += src[o + Math.min(j, len - 1) * step];
			for (var i = 0; i < len; i++) { var ai = i + r, add = ai < len ? src[o + ai * step] : last, rem = i - r - 1 < 0 ? first : src[o + (i - r - 1) * step]; sum += add - rem; dst[o + i * step] = sum / div; }
		}
	}
	/* gaussian-like blur of a Float32 plane (three box passes), in place; sigma in pixels */
	function blurF(a, w, h, sigma) {
		if (!(sigma > 0.3)) return a; var tmp = new Float32Array(a.length), bx = boxSizes(sigma, 3);
		for (var p = 0; p < 3; p++) { boxPassF(a, tmp, w, h, bx[p], true); boxPassF(tmp, a, w, h, bx[p], false); }
		return a;
	}
	/* move a plane by (dx, dy) whole pixels; what comes in from outside is `fill` */
	function shiftF(a, w, h, dx, dy, fill) {
		dx = Math.round(dx); dy = Math.round(dy); var o = new Float32Array(a.length); if (fill) o.fill(fill);
		for (var y = 0; y < h; y++) { var sy = y - dy; if (sy < 0 || sy >= h) continue; for (var x = 0; x < w; x++) { var sx = x - dx; if (sx >= 0 && sx < w) o[y * w + x] = a[sy * w + sx]; } }
		return o;
	}
	function mulF(a, b) { for (var i = 0; i < a.length; i++) a[i] *= b[i]; return a; }
	function invF(a) { for (var i = 0; i < a.length; i++) a[i] = 1 - a[i]; return a; }
	/* colour of a gradient (stops [{p 0-1, c hex, a 0-1}], sorted) at t: [r, g, b, a 0-1] */
	function gradAt(stops, t) {
		t = clamp(t, 0, 1); if (!stops.length) return [0, 0, 0, 1]; var s0 = stops[0], s1 = stops[stops.length - 1];
		if (t <= s0.p) { var c0 = hexToRgb(s0.c); return [c0[0], c0[1], c0[2], s0.a]; } if (t >= s1.p) { var c1 = hexToRgb(s1.c); return [c1[0], c1[1], c1[2], s1.a]; }
		for (var i = 1; i < stops.length; i++) { var b = stops[i]; if (t <= b.p) { var a = stops[i - 1], k = b.p > a.p ? (t - a.p) / (b.p - a.p) : 0, ca = hexToRgb(a.c), cb = hexToRgb(b.c); return [ca[0] + (cb[0] - ca[0]) * k, ca[1] + (cb[1] - ca[1]) * k, ca[2] + (cb[2] - ca[2]) * k, a.a + (b.a - a.a) * k]; } }
		return [0, 0, 0, 1];
	}
	/* the gradient overlay's colour for every pixel (RGBA, straight alpha) over the box {x, y, w, h}; dir = unit vector (layer axes) start -> end */
	function gradPlane(w, h, box, g, dir) {
		var out = new Uint8ClampedArray(w * h * 4), cx = box.x + box.w / 2, cy = box.y + box.h / 2, sc = Math.max(0.1, (g.scale || 100) / 100), ux = dir.x, uy = dir.y, vx = -uy, vy = ux;
		var half = Math.max(0.5, (Math.abs(ux) * box.w + Math.abs(uy) * box.h) / 2) * sc, rad = Math.max(0.5, Math.hypot(box.w, box.h) / 2 * sc), lut = [];
		for (var q = 0; q <= 1024; q++) lut.push(gradAt(g.stops, q / 1024));
		var a0 = Math.atan2(uy, ux);
		for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
			var px = x + 0.5 - cx, py = y + 0.5 - cy, along = px * ux + py * uy, across = px * vx + py * vy, t;
			if (g.type === "radial") t = Math.hypot(px, py) / rad; else if (g.type === "reflected") t = Math.abs(along) / half; else if (g.type === "diamond") t = (Math.abs(along) + Math.abs(across)) / rad;
			else if (g.type === "angle") { var an = Math.atan2(py, px) - a0; t = ((an / (2 * Math.PI)) % 1 + 1) % 1; } else t = 0.5 + along / (2 * half);
			if (g.reverse) t = 1 - t; var c = lut[Math.round(clamp(t, 0, 1) * 1024)], i = (y * w + x) * 4; out[i] = c[0]; out[i + 1] = c[1]; out[i + 2] = c[2]; out[i + 3] = Math.round(c[3] * 255);
		}
		return out;
	}
	/* Bevel and Emboss: highlight and shadow amounts (0-1) inside and outside the shape, from a height map built on the signed distance field and lit
	   from `light` = {x, y} (unit vector toward the light in the layer's pixel axes) at `b.alt` degrees above the surface. */
	function bevelPlanes(sd, w, h, b, light) {
		var n = w * h, size = Math.max(0.5, +b.size || 1), H = new Float32Array(n), st = b.style || "inner", tech = b.tech || "smooth";
		for (var i = 0; i < n; i++) {
			var s = sd[i], t;
			if (st === "outer") t = s >= 0 ? 1 : clamp(1 + s / size, 0, 1);
			else if (st === "emboss" || st === "stroke") t = clamp(0.5 + s / size, 0, 1);
			else if (st === "pillow") t = clamp(Math.abs(s) / (size / 2), 0, 1);
			else t = s <= 0 ? 0 : clamp(s / size, 0, 1);
			var f = tech === "smooth" ? 1 - (1 - t) * (1 - t) : t;
			H[i] = f * size;
		}
		if (tech === "smooth") blurF(H, w, h, Math.max(0.6, size * 0.22)); else if (tech === "soft") blurF(H, w, h, 0.9);
		if (b.soften > 0) blurF(H, w, h, b.soften / 2);
		/* Shading like Photoshop's rather than a strict Lambert model (where a very steep slope turns away from a low light and goes dark again): how
		   much a slope faces the light (cos of the angle between its downhill direction and the light) times how steep it is (saturating, so Depth
		   raises the contrast until it is full), stronger for a low light (altitude 0) and faint for a light straight overhead (90). */
		var k = (+b.depth || 100) / 100 * (b.dir === "down" ? -1 : 1), alt = clamp(+b.alt || 0, 0, 90) * Math.PI / 180, A = 0.15 + 1.35 * Math.cos(alt), lx = light.x, ly = light.y;
		var inner = st !== "outer", outer = st !== "inner", hiIn = inner ? new Float32Array(n) : null, shIn = inner ? new Float32Array(n) : null, hiOut = outer ? new Float32Array(n) : null, shOut = outer ? new Float32Array(n) : null;
		for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
			var j = y * w + x, gx = (H[x < w - 1 ? j + 1 : j] - H[x > 0 ? j - 1 : j]) / 2 * k, gy = (H[y < h - 1 ? j + w : j] - H[y > 0 ? j - w : j]) / 2 * k, gl = Math.sqrt(gx * gx + gy * gy);
			if (gl < 1e-6) continue;
			var v = (-gx * lx - gy * ly) / gl * (1 - Math.exp(-gl * 1.2)) * A, hi = v > 0 ? (v > 1 ? 1 : v) : 0, sh = v < 0 ? (v < -1 ? 1 : -v) : 0, cov = sd[j] + 0.5; cov = cov <= 0 ? 0 : cov >= 1 ? 1 : cov;
			if (inner) { hiIn[j] = hi * cov; shIn[j] = sh * cov; } if (outer) { hiOut[j] = hi * (1 - cov); shOut[j] = sh * (1 - cov); }
		}
		return { hiIn: hiIn, shIn: shIn, hiOut: hiOut, shOut: shOut };
	}
	/* bounding box of the opaque part of an alpha plane (for the gradient overlay); the whole plane when empty */
	function alphaBox(alpha, w, h) {
		var x0 = w, y0 = h, x1 = -1, y1 = -1; for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) if (alpha[y * w + x] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
		return x1 < 0 ? { x: 0, y: 0, w: w, h: h } : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
	}
	/* every plane of a layer style. alpha = Uint8 (w x h, with margin); base = {sd} (cached signed distance, optional);
	   geo = {sc: layer px per image px (1 = no scaling), vec(x, y) -> image vector in layer axes, light: {angle, alt} (global light)}.
	   -> [{k, under, a (Float32 coverage), rgb [r,g,b] | rgba (Uint8ClampedArray), mode, op}] in drawing order (under first, bottom to top, then over). */
	function fxPlanes(alpha, w, h, fx, geo, base) {
		var o = fxNorm(fx), n = w * h, sc = geo && geo.sc > 0 ? geo.sc : 1, vec = geo && geo.vec || function (x, y) { return { x: x, y: y }; }, light = geo && geo.light || { angle: 120, alt: 30 };
		var sd = base && base.sd && base.sd.length === n ? base.sd : sdField(alpha, w, h), cov = sdCover(sd, 0), under = [], over = [];
		var px = function (v) { return (+v || 0) / sc; }, unit = function (x, y) { var v = vec(x, y), l = Math.hypot(v.x, v.y) || 1; return { x: v.x / l, y: v.y / l }; }, rgb = function (c) { return hexToRgb(c); };
		var knock = o.fill < 1;
		if (o.shadow.on) { var S = o.shadow, sz = px(S.blur), spr = clamp(+S.spread || 0, 0, 100) / 100, off = fxOffset(fxAngle(S, light), +S.dist || 0), v = vec(off.x, off.y), a = blurF(sdCover(sd, sz * spr), w, h, sz * (1 - spr) / 2); a = shiftF(a, w, h, v.x, v.y, 0); if (knock && S.knock !== false) mulF(a, invF(Float32Array.from(cov))); under.push({ k: "shadow", under: true, a: a, rgb: rgb(S.c), mode: S.mode, op: S.op }); }
		if (o.oglow.on) { var G = o.oglow, gs = px(G.size), gp = clamp(+G.spread || 0, 0, 100) / 100, ga = blurF(sdCover(sd, gs * gp), w, h, gs * (1 - gp) / 2); if (knock) mulF(ga, invF(Float32Array.from(cov))); under.push({ k: "oglow", under: true, a: ga, rgb: rgb(G.c), mode: G.mode, op: G.op }); }
		var bv = null; if (o.bevel.on) { var B = o.bevel, la = (B.gl ? light.angle : B.angle) * Math.PI / 180, alt = B.gl && light.alt != null ? light.alt : B.alt; bv = bevelPlanes(sd, w, h, { style: B.style, tech: B.tech, depth: B.depth, dir: B.dir, size: px(B.size), soften: px(B.soften), alt: alt }, unit(Math.cos(la), -Math.sin(la)));
			if (bv.shOut) under.push({ k: "bevel-sh-out", under: true, a: bv.shOut, rgb: rgb(B.shC), mode: B.shMode, op: B.shOp }); if (bv.hiOut) under.push({ k: "bevel-hi-out", under: true, a: bv.hiOut, rgb: rgb(B.hiC), mode: B.hiMode, op: B.hiOp }); }
		var ol = o.outline.on && o.outline.w > 0 ? o.outline : null, olA = null;
		if (ol) {   // the shape grown minus the shape shrunk, from the distance field (exact, anti-aliased, no extra distance transform)
			var ow = px(ol.w), g1 = sdCover(sd, ol.pos === "inside" ? 0 : ol.pos === "center" ? ow / 2 : ow), g0 = sdCover(sd, ol.pos === "outside" ? 0 : ol.pos === "center" ? -ow / 2 : -ow); olA = g1; for (var q = 0; q < n; q++) { var dv = g1[q] - g0[q]; olA[q] = dv > 0 ? dv : 0; } if (ol.pos === "outside") under.push({ k: "outline", under: true, a: olA, rgb: rgb(ol.c), mode: ol.mode, op: ol.op }); }
		if (o.ishadow.on) { var I = o.ishadow, isz = px(I.size), ich = clamp(+I.choke || 0, 0, 100) / 100, io = fxOffset(fxAngle(I, light), +I.dist || 0), iv = vec(io.x, io.y), inv = invF(sdCover(sd, -isz * ich)); inv = shiftF(inv, w, h, iv.x, iv.y, 1); blurF(inv, w, h, isz * (1 - ich) / 2); mulF(inv, cov); over.push({ k: "ishadow", a: inv, rgb: rgb(I.c), mode: I.mode, op: I.op }); }
		if (o.iglow.on) { var J = o.iglow, js = px(J.size), jc = clamp(+J.choke || 0, 0, 100) / 100, ed = blurF(invF(sdCover(sd, -js * jc)), w, h, js * (1 - jc) / 2); if (J.src === "center") invF(ed); mulF(ed, cov); over.push({ k: "iglow", a: ed, rgb: rgb(J.c), mode: J.mode, op: J.op }); }
		if (o.satin.on) { var T = o.satin, sa = T.angle * Math.PI / 180, sv = vec(Math.cos(sa) * T.dist, -Math.sin(sa) * T.dist), s1 = blurF(shiftF(cov, w, h, sv.x, sv.y, 0), w, h, px(T.size) / 2), s2 = blurF(shiftF(cov, w, h, -sv.x, -sv.y, 0), w, h, px(T.size) / 2), sat = new Float32Array(n); for (var u = 0; u < n; u++) sat[u] = Math.abs(s1[u] - s2[u]); if (T.invert) invF(sat); mulF(sat, cov); over.push({ k: "satin", a: sat, rgb: rgb(T.c), mode: T.mode, op: T.op }); }
		if (o.color.on) over.push({ k: "color", a: Float32Array.from(cov), rgb: rgb(o.color.c), mode: o.color.mode, op: o.color.op });
		if (o.grad.on) { var g = o.grad, gaRad = g.angle * Math.PI / 180, dir = unit(Math.cos(gaRad), -Math.sin(gaRad)); over.push({ k: "grad", a: Float32Array.from(cov), rgba: gradPlane(w, h, alphaBox(alpha, w, h), g, dir), mode: g.mode, op: g.op }); }
		if (bv && bv.shIn) { over.push({ k: "bevel-sh", a: bv.shIn, rgb: rgb(o.bevel.shC), mode: o.bevel.shMode, op: o.bevel.shOp }); over.push({ k: "bevel-hi", a: bv.hiIn, rgb: rgb(o.bevel.hiC), mode: o.bevel.hiMode, op: o.bevel.hiOp }); }
		if (ol && ol.pos !== "outside") over.push({ k: "outline", a: olA, rgb: rgb(ol.c), mode: ol.mode, op: ol.op });
		return under.concat(over.map(function (p) { p.under = false; return p; }));
	}
	/* ---- Photoshop (ag-psd) layer effects <-> our style ---- */
	var PSD_MODES = { "normal": "source-over", "multiply": "multiply", "screen": "screen", "overlay": "overlay", "darken": "darken", "lighten": "lighten", "color dodge": "color-dodge", "color burn": "color-burn", "hard light": "hard-light", "soft light": "soft-light", "difference": "difference", "exclusion": "exclusion", "hue": "hue", "saturation": "saturation", "color": "color", "luminosity": "luminosity", "linear dodge": "lighter" };
	function modeFromPsd(m, notes, what) { var k = String(m || "normal").toLowerCase(); if (PSD_MODES[k]) return PSD_MODES[k]; if (notes) notes.push(what + ": blend mode “" + m + "” is drawn as Normal"); return "source-over"; }
	function modeToPsd(m) { for (var k in PSD_MODES) if (PSD_MODES[k] === m) return k; return "normal"; }
	function colorFromPsd(c) {
		if (!c) return "#000000"; if (c.r != null) return rgbToHex(c.r, c.g, c.b); if (c.fr != null) return rgbToHex(c.fr * 255, c.fg * 255, c.fb * 255);
		if (c.k != null && c.c == null) { var g = 255 - clamp(c.k, 0, 100) * 2.55; return rgbToHex(g, g, g); }
		if (c.h != null && c.s != null && c.b != null) { var rgb = hsvToRgb(c.h, c.s / 100, c.b / 100); return rgbToHex(rgb[0], rgb[1], rgb[2]); }
		if (c.c != null && c.m != null) { var K = c.k / 100; return rgbToHex(255 * (1 - c.c / 100) * (1 - K), 255 * (1 - c.m / 100) * (1 - K), 255 * (1 - c.y / 100) * (1 - K)); }
		return "#000000";
	}
	function colorToPsd(hex) { var c = hexToRgb(hex); return { r: c[0], g: c[1], b: c[2] }; }
	/* a UnitsValue (or plain number) in pixels; scale = the effects' own scale (1 = 100%) */
	function unitsPx(u, scale) { if (u == null) return 0; var v = typeof u === "number" ? u : +u.value || 0; if (u && u.units === "Percent") return v; return v * (scale || 1); }
	function opac(v, d) { if (v == null) return d; v = +v; return v > 1 ? v / 100 : v; }
	function pct(u) { if (u == null) return 0; var v = typeof u === "number" ? u : +u.value || 0; return clamp(v, 0, 100); }
	function on(e) { return !!e && e.enabled !== false && e.present !== false; }
	/* ag-psd's layer.effects (+ fillOpacity) -> {fx (our style or null), notes [strings: what could not be drawn]} */
	function fxFromPsd(eff, fillOpacity, globalAngle, globalAlt) {
		var notes = [], fx = JSON.parse(JSON.stringify(FXDEF)), any = false; if (fillOpacity != null && fillOpacity < 1) { fx.fill = clamp(fillOpacity, 0, 1); any = true; }
		if (!eff || eff.disabled) { if (eff && eff.disabled) notes.push("the layer's effects were switched off in the file (kept off)"); return { fx: any ? fx : null, notes: notes, light: null }; }
		var s = eff.scale || 1, gA = globalAngle == null ? 120 : globalAngle, gAlt = globalAlt == null ? 30 : globalAlt;
		var ang = function (e, d) { return e.useGlobalLight ? gA : e.angle == null ? d : e.angle; };
		var ds = (eff.dropShadow || []).filter(on); if (ds.length) { var d = ds[0]; Object.assign(fx.shadow, { on: true, c: colorFromPsd(d.color), op: opac(d.opacity, 0.75), mode: modeFromPsd(d.blendMode, notes, "Drop shadow"), angle: ang(d, 120), gl: !!d.useGlobalLight, dist: unitsPx(d.distance, s), blur: unitsPx(d.size, s), spread: pct(d.choke), knock: d.layerConceals !== false }); any = true; if (ds.length > 1) notes.push("Drop shadow: " + ds.length + " shadows, only the first is drawn"); if (d.contour && d.contour.name && !/linear/i.test(d.contour.name)) notes.push("Drop shadow: contour “" + d.contour.name + "” is drawn as Linear"); }
		var is = (eff.innerShadow || []).filter(on); if (is.length) { var q = is[0]; Object.assign(fx.ishadow, { on: true, c: colorFromPsd(q.color), op: opac(q.opacity, 0.75), mode: modeFromPsd(q.blendMode, notes, "Inner shadow"), angle: ang(q, 120), gl: !!q.useGlobalLight, dist: unitsPx(q.distance, s), size: unitsPx(q.size, s), choke: pct(q.choke) }); any = true; if (is.length > 1) notes.push("Inner shadow: only the first of " + is.length + " is drawn"); }
		if (on(eff.outerGlow)) { var g = eff.outerGlow; Object.assign(fx.oglow, { on: true, c: colorFromPsd(g.color), op: opac(g.opacity, 0.75), mode: modeFromPsd(g.blendMode, notes, "Outer glow"), size: unitsPx(g.size, s), spread: pct(g.choke) }); any = true; if (g.noise) notes.push("Outer glow: noise is left out"); }
		if (on(eff.innerGlow)) { var ig = eff.innerGlow; Object.assign(fx.iglow, { on: true, c: colorFromPsd(ig.color), op: opac(ig.opacity, 0.75), mode: modeFromPsd(ig.blendMode, notes, "Inner glow"), size: unitsPx(ig.size, s), choke: pct(ig.choke), src: ig.source === "center" ? "center" : "edge" }); any = true; }
		if (on(eff.bevel)) { var b = eff.bevel, ST = { "inner bevel": "inner", "outer bevel": "outer", "emboss": "emboss", "pillow emboss": "pillow", "stroke emboss": "stroke" }, TE = { "smooth": "smooth", "chisel hard": "hard", "chisel soft": "soft" };
			Object.assign(fx.bevel, { on: true, style: ST[b.style] || "inner", tech: TE[b.technique] || "smooth", depth: b.strength == null ? 100 : Math.round(+b.strength * 1000) / 10, dir: b.direction === "down" ? "down" : "up", size: unitsPx(b.size, s), soften: unitsPx(b.soften, s), angle: ang(b, 120), alt: b.useGlobalLight ? gAlt : b.altitude == null ? 30 : b.altitude, gl: !!b.useGlobalLight,
				hiMode: modeFromPsd(b.highlightBlendMode || "screen", notes, "Bevel highlight"), hiC: colorFromPsd(b.highlightColor || { r: 255, g: 255, b: 255 }), hiOp: opac(b.highlightOpacity, 0.75), shMode: modeFromPsd(b.shadowBlendMode || "multiply", notes, "Bevel shadow"), shC: colorFromPsd(b.shadowColor), shOp: opac(b.shadowOpacity, 0.75) }); any = true;
			if (b.style === "stroke emboss") notes.push("Bevel and emboss: Stroke Emboss is drawn as Emboss"); if (b.contour && b.contour.name && !/linear/i.test(b.contour.name)) notes.push("Bevel and emboss: gloss contour “" + b.contour.name + "” is drawn as Linear"); if (b.useTexture) notes.push("Bevel and emboss: Texture is left out"); if (b.useShape) notes.push("Bevel and emboss: Contour (shape) is left out"); }
		var sf = (eff.solidFill || []).filter(on); if (sf.length) { var f = sf[0]; Object.assign(fx.color, { on: true, c: colorFromPsd(f.color), op: opac(f.opacity, 1), mode: modeFromPsd(f.blendMode, notes, "Color overlay") }); any = true; }
		var go = (eff.gradientOverlay || []).filter(on); if (go.length) { var gr = go[0], gd = gr.gradient || {}, stops = [];
			if (gd.type === "noise" || !gd.colorStops) notes.push("Gradient overlay: a noise gradient is drawn black to white");
			else { var ops = (gd.opacityStops || []).map(function (o) { return { p: clamp((o.location || 0) / 4096, 0, 1), a: opac(o.opacity, 1) }; }).sort(function (a, b) { return a.p - b.p; }), aAt = function (p) { if (!ops.length) return 1; if (p <= ops[0].p) return ops[0].a; for (var i = 1; i < ops.length; i++) if (p <= ops[i].p) { var A = ops[i - 1], Bq = ops[i], k = Bq.p > A.p ? (p - A.p) / (Bq.p - A.p) : 0; return A.a + (Bq.a - A.a) * k; } return ops[ops.length - 1].a; };
				gd.colorStops.forEach(function (c) { var p = clamp((c.location || 0) / 4096, 0, 1); stops.push({ p: p, c: colorFromPsd(c.color), a: aAt(p) }); }); stops.sort(function (a, b) { return a.p - b.p; }); }
			var GT = { linear: "linear", radial: "radial", angle: "angle", reflected: "reflected", diamond: "diamond" };
			Object.assign(fx.grad, { on: true, op: opac(gr.opacity, 1), mode: modeFromPsd(gr.blendMode, notes, "Gradient overlay"), type: GT[gr.type] || "linear", angle: gr.angle == null ? 90 : gr.angle, scale: gr.scale == null ? 100 : Math.round(+gr.scale * 1000) / 10, reverse: !!gr.reverse }); if (stops.length >= 2) fx.grad.stops = stops; any = true; if (gr.align === false) notes.push("Gradient overlay: “Align with layer” off is drawn aligned"); }
		var sk = (eff.stroke || []).filter(on); if (sk.length) { var k2 = sk[0], sc2 = colorFromPsd(k2.color); if (k2.fillType === "gradient" && k2.gradient && k2.gradient.colorStops && k2.gradient.colorStops[0]) { sc2 = colorFromPsd(k2.gradient.colorStops[0].color); notes.push("Stroke: a gradient stroke is drawn in its first colour"); } else if (k2.fillType === "pattern") notes.push("Stroke: a pattern stroke is drawn in one colour");
			Object.assign(fx.outline, { on: true, w: unitsPx(k2.size, s), c: sc2, pos: k2.position || "outside", op: opac(k2.opacity, 1), mode: modeFromPsd(k2.blendMode, notes, "Stroke") }); any = true; if (sk.length > 1) notes.push("Stroke: only the first of " + sk.length + " strokes is drawn"); }
		if (on(eff.satin)) { var sa = eff.satin; Object.assign(fx.satin, { on: true, c: colorFromPsd(sa.color), op: opac(sa.opacity, 0.5), mode: modeFromPsd(sa.blendMode, notes, "Satin"), angle: sa.angle == null ? 19 : sa.angle, dist: unitsPx(sa.distance, s), size: unitsPx(sa.size, s), invert: sa.invert !== false }); any = true; if (sa.contour && sa.contour.name && !/linear|gaussian/i.test(sa.contour.name)) notes.push("Satin: contour “" + sa.contour.name + "” is drawn as Gaussian"); }
		if (on(eff.patternOverlay)) notes.push("Pattern overlay is left out (patterns are not supported yet)");
		return { fx: any ? fx : null, notes: notes };
	}
	/* our style -> ag-psd layer.effects (only what is switched on) + fillOpacity. ag-psd keeps Depth (strength) and the gradient scale as fractions (3.39 =
	   339%) and will not write a Percent unit for Spread / Choke (ag-psd 30.1.1 rejects it), so those are written as a plain number in Pixels units. */
	function fxToPsd(fx, globalAngle) {
		var o = fxNorm(fx), e = {}, U = function (v) { return { units: "Pixels", value: Math.round(v * 100) / 100 }; }, P = function (v) { return { units: "Pixels", value: Math.round(v) }; }, gA = globalAngle == null ? 120 : globalAngle, any = false;
		if (o.shadow.on) { var S = o.shadow; e.dropShadow = [{ enabled: true, present: true, showInDialog: true, color: colorToPsd(S.c), opacity: S.op, blendMode: modeToPsd(S.mode), angle: S.gl ? gA : S.angle, useGlobalLight: !!S.gl, distance: U(S.dist), size: U(S.blur), choke: P(S.spread), layerConceals: S.knock !== false, antialiased: false }]; any = true; }
		if (o.ishadow.on) { var I = o.ishadow; e.innerShadow = [{ enabled: true, present: true, showInDialog: true, color: colorToPsd(I.c), opacity: I.op, blendMode: modeToPsd(I.mode), angle: I.gl ? gA : I.angle, useGlobalLight: !!I.gl, distance: U(I.dist), size: U(I.size), choke: P(I.choke) }]; any = true; }
		if (o.oglow.on) { var G = o.oglow; e.outerGlow = { enabled: true, present: true, showInDialog: true, color: colorToPsd(G.c), opacity: G.op, blendMode: modeToPsd(G.mode), size: U(G.size), choke: P(G.spread), source: "edge", range: 50, jitter: 0, noise: 0 }; any = true; }
		if (o.iglow.on) { var J = o.iglow; e.innerGlow = { enabled: true, present: true, showInDialog: true, color: colorToPsd(J.c), opacity: J.op, blendMode: modeToPsd(J.mode), size: U(J.size), choke: P(J.choke), source: J.src === "center" ? "center" : "edge", range: 50, jitter: 0, noise: 0 }; any = true; }
		if (o.bevel.on) { var B = o.bevel, ST = { inner: "inner bevel", outer: "outer bevel", emboss: "emboss", pillow: "pillow emboss", stroke: "stroke emboss" }, TE = { smooth: "smooth", hard: "chisel hard", soft: "chisel soft" };
			e.bevel = { enabled: true, present: true, showInDialog: true, style: ST[B.style] || "inner bevel", technique: TE[B.tech] || "smooth", strength: Math.round(B.depth) / 100, direction: B.dir === "down" ? "down" : "up", size: U(B.size), soften: U(B.soften), angle: B.gl ? gA : B.angle, altitude: B.alt, useGlobalLight: !!B.gl,
				highlightBlendMode: modeToPsd(B.hiMode), highlightColor: colorToPsd(B.hiC), highlightOpacity: B.hiOp, shadowBlendMode: modeToPsd(B.shMode), shadowColor: colorToPsd(B.shC), shadowOpacity: B.shOp }; any = true; }
		if (o.satin.on) { var T = o.satin; e.satin = { enabled: true, present: true, showInDialog: true, color: colorToPsd(T.c), opacity: T.op, blendMode: modeToPsd(T.mode), angle: T.angle, distance: U(T.dist), size: U(T.size), invert: !!T.invert }; any = true; }
		if (o.color.on) { e.solidFill = [{ enabled: true, present: true, showInDialog: true, color: colorToPsd(o.color.c), opacity: o.color.op, blendMode: modeToPsd(o.color.mode) }]; any = true; }
		if (o.grad.on) { var g = o.grad; e.gradientOverlay = [{ enabled: true, present: true, showInDialog: true, opacity: g.op, blendMode: modeToPsd(g.mode), align: true, scale: g.scale / 100, reverse: !!g.reverse, type: g.type, angle: g.angle, dither: false,
			gradient: { name: "Custom", type: "solid", smoothness: 4096, colorStops: g.stops.map(function (s) { return { color: colorToPsd(s.c), location: Math.round(s.p * 4096), midpoint: 50 }; }), opacityStops: g.stops.map(function (s) { return { opacity: s.a, location: Math.round(s.p * 4096), midpoint: 50 }; }) } }]; any = true; }
		if (o.outline.on && o.outline.w > 0) { var L = o.outline; e.stroke = [{ enabled: true, present: true, showInDialog: true, size: U(L.w), position: L.pos === "center" ? "center" : L.pos === "inside" ? "inside" : "outside", fillType: "color", blendMode: modeToPsd(L.mode), opacity: L.op, color: colorToPsd(L.c) }]; any = true; }
		return { effects: any ? Object.assign({ scale: 1 }, e) : null, fillOpacity: o.fill };
	}

	/* ---------- round 10: Quick adjust (Canva-style sliders + filters), kept on a layer (L.adj) and drawn live, never baked unless asked ----------
	 * a = { temp, tint, bright, contrast, hi, sh, wh, bl, vib, sat } each -100..100 (0 = no change), plus filter = { id, amt 0..100 }.
	 * Order: the filter (mixed with the original by its intensity), then the sliders: white balance, brightness (a gamma, so black and white stay),
	 * contrast round mid-grey, tone (highlights / shadows / whites / blacks by luminance), vibrance (weak colours more), saturation (-100 = grey). */
	var ADJKEYS = ["temp", "tint", "bright", "contrast", "hi", "sh", "wh", "bl", "vib", "sat"];
	var QFILTERS = [
		{ id: "bw", name: "B&W", a: { sat: -100, contrast: 12 } }, { id: "noir", name: "Noir", a: { sat: -100, contrast: 45, sh: -15, bl: -20 } },
		{ id: "sepia", name: "Sepia", a: { contrast: 5 }, tone: "sepia" }, { id: "vivid", name: "Vivid", a: { sat: 28, vib: 30, contrast: 14 } },
		{ id: "cool", name: "Cool", a: { temp: -38, tint: -4, vib: 8 } }, { id: "warm", name: "Warm", a: { temp: 38, tint: 4, sat: 6 } },
		{ id: "fade", name: "Fade", a: { contrast: -22, sat: -18 }, fade: 0.16 }, { id: "matte", name: "Matte", a: { contrast: -12, sh: 18, sat: -10 }, fade: 0.1 },
		{ id: "dramatic", name: "Dramatic", a: { contrast: 42, hi: -30, sh: 22, sat: -12, bl: -12 } }, { id: "vintage", name: "Vintage", a: { contrast: -8, temp: 18, sat: -25 }, tone: "sepia", toneK: 0.35, fade: 0.12 },
		{ id: "bright", name: "Bright", a: { bright: 25, hi: -10, sh: 15, vib: 12 } }, { id: "mono-blue", name: "Blue tint", a: { sat: -100, contrast: 10 }, tone: "blue" }
	];
	function adjNorm(a) {
		var o = {}; a = a || {}; ADJKEYS.forEach(function (k) { var v = +a[k]; o[k] = isFinite(v) ? clamp(Math.round(v), -100, 100) : 0; });
		var f = a.filter && typeof a.filter === "object" ? a.filter : null; o.filter = f && QFILTERS.some(function (q) { return q.id === f.id; }) ? { id: f.id, amt: isFinite(+f.amt) ? clamp(Math.round(+f.amt), 0, 100) : 100 } : null;
		return o;
	}
	function adjAny(a) { if (!a) return false; for (var i = 0; i < ADJKEYS.length; i++) if (+a[ADJKEYS[i]]) return true; return !!(a.filter && a.filter.id && +a.filter.amt > 0); }
	function smooth(e0, e1, x) { var t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); }
	function adjCore(d, a, tone, toneK, fade) {
		var temp = (a.temp || 0) / 100, tint = (a.tint || 0) / 100, br = (a.bright || 0) / 100, ct = (a.contrast || 0) / 100, hi = (a.hi || 0) / 100, sh = (a.sh || 0) / 100, wh = (a.wh || 0) / 100, bl = (a.bl || 0) / 100;
		var vib = (a.vib || 0) / 100, satF = 1 + (a.sat || 0) / 100, tk = toneK == null ? 1 : toneK, fd = fade || 0;
		var g = Math.pow(2, -br * 0.9), k = ct >= 0 ? 1 + ct * 1.6 : 1 + ct * 0.85, lut = new Float32Array(256);
		for (var v = 0; v < 256; v++) { var x = Math.pow(v / 255, g); x = (x - 0.5) * k + 0.5; lut[v] = x * 255; }
		var rAdd = temp * 32 + tint * 14, gAdd = -tint * 26, bAdd = -temp * 32 + tint * 14, tones = hi || sh || wh || bl, vs = vib || satF !== 1 || tone;
		for (var i = 0; i < d.length; i += 4) {
			if (!d[i + 3]) continue;
			var r = d[i] + rAdd, gg = d[i + 1] + gAdd, b = d[i + 2] + bAdd; r = r < 0 ? 0 : r > 255 ? 255 : r; gg = gg < 0 ? 0 : gg > 255 ? 255 : gg; b = b < 0 ? 0 : b > 255 ? 255 : b;
			r = lut[r | 0] + (lut[Math.min(255, (r | 0) + 1)] - lut[r | 0]) * (r - (r | 0)); gg = lut[gg | 0] + (lut[Math.min(255, (gg | 0) + 1)] - lut[gg | 0]) * (gg - (gg | 0)); b = lut[b | 0] + (lut[Math.min(255, (b | 0) + 1)] - lut[b | 0]) * (b - (b | 0));
			if (tones) {
				var Y = clamp((0.2126 * r + 0.7152 * gg + 0.0722 * b) / 255, 0, 1);
				var dl = hi * 0.32 * smooth(0.35, 0.95, Y) + sh * 0.32 * (1 - smooth(0.05, 0.65, Y)) + wh * 0.25 * smooth(0.65, 1, Y) + bl * 0.25 * (1 - smooth(0, 0.35, Y));
				dl *= 255; r += dl; gg += dl; b += dl;
			}
			if (fd) { var lo = fd * 255 * 0.35, sc = 1 - fd * 0.47; r = lo + r * sc; gg = lo + gg * sc; b = lo + b * sc; }   // fade: lifted blacks, softer whites
			if (vs) {
				var y = 0.2126 * r + 0.7152 * gg + 0.0722 * b, f = satF;
				if (vib) { var mx = Math.max(r, gg, b), mn = Math.min(r, gg, b), st = clamp((mx - mn) / 255, 0, 1); f *= vib > 0 ? 1 + vib * (1 - st) : 1 + vib; }
				r = y + (r - y) * f; gg = y + (gg - y) * f; b = y + (b - y) * f;
				if (tone) { var sr, sg, sb; if (tone === "sepia") { sr = y * 1.07 + 18; sg = y * 0.94 + 8; sb = y * 0.74; } else { sr = y * 0.85; sg = y * 0.95 + 4; sb = y * 1.05 + 22; } r = r + (sr - r) * tk; gg = gg + (sg - gg) * tk; b = b + (sb - b) * tk; }
			}
			d[i] = r; d[i + 1] = gg; d[i + 2] = b;   // a Uint8ClampedArray clamps and rounds
		}
	}
	/* the whole Quick adjust on RGBA pixels (in place) */
	function quickAdjust(d, a) {
		a = adjNorm(a); var f = a.filter ? QFILTERS.filter(function (q) { return q.id === a.filter.id; })[0] : null;
		if (f && a.filter.amt > 0) {
			var amt = a.filter.amt / 100, o = amt < 1 ? new Uint8ClampedArray(d) : null; adjCore(d, f.a, f.tone, f.toneK, f.fade);
			if (o) for (var i = 0; i < d.length; i += 4) { d[i] = o[i] + (d[i] - o[i]) * amt; d[i + 1] = o[i + 1] + (d[i + 1] - o[i + 1]) * amt; d[i + 2] = o[i + 2] + (d[i + 2] - o[i + 2]) * amt; }
		}
		var any = false; ADJKEYS.forEach(function (k) { if (a[k]) any = true; }); if (any) adjCore(d, a);
	}

	/* what a device can hold: longest side, pixels of one picture, bytes of undo history. Phones and tablets close a page that uses too much memory, and
	   iPhones / iPads give a blank canvas over 4096 x 4096 pixels (an iPad calls itself a Mac, but has a touch screen) */
	function deviceLimit(o) {
		o = o || {}; var ua = o.ua || "", small = /Android|iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && o.touch > 1);
		if (!small) return { px: 16384, area: 120e6, history: 700e6, small: false };
		var weak = !!o.mem && o.mem <= 3; return { px: 8192, area: weak ? 8388608 : 16777216, history: weak ? 120e6 : 300e6, small: true };
	}
	function maxScale(w, h, px, area) { return Math.min(px / w, px / h, Math.sqrt(area / (w * h))); }
	function limitScale(w, h, px, area) { return Math.min(1, maxScale(w, h, px, area)); }   // 1 = fits
	var api = { deviceLimit: deviceLimit, maxScale: maxScale, limitScale: limitScale, FXDEF: FXDEF, FXKEYS: FXKEYS, fxNorm: fxNorm, fxAny: fxAny, fxAngle: fxAngle, fxOffset: fxOffset, fxReach: fxReach, sdField: sdField, sdCover: sdCover, blurF: blurF, shiftF: shiftF, gradAt: gradAt, gradPlane: gradPlane, bevelPlanes: bevelPlanes, alphaBox: alphaBox, fxPlanes: fxPlanes, fxFromPsd: fxFromPsd, fxToPsd: fxToPsd, colorFromPsd: colorFromPsd, modeFromPsd: modeFromPsd, modeToPsd: modeToPsd, rgbToHsv: rgbToHsv, hsvToRgb: hsvToRgb, parseColor: parseColor, lightness: lightness, edt: edt, outlineAlpha: outlineAlpha, normToolLayout: normToolLayout, moveTool: moveTool, clampCrop: clampCrop, dragCrop: dragCrop, shiftCrop: shiftCrop, projectKind: projectKind, projectBase: projectBase, projectFileName: projectFileName, isZipBytes: isZipBytes, zipEntries: zipEntries, projectPrefix: projectPrefix, pruneRecent: pruneRecent, upsertRecent: upsertRecent, agoText: agoText, diskChanged: diskChanged, layerFileNames: layerFileNames, newProjectId: newProjectId,
		unionBox: unionBox, boxesTouch: boxesTouch, rectFrom: rectFrom, snapTargets: snapTargets, snapAxis: snapAxis, snapBox: snapBox, guidesOn: guidesOn, linSolve: linSolve, scaleAbout: scaleAbout, wrapLines: wrapLines, textAnchorShift: textAnchorShift, ellipseTable: ellipseTable, ellipseAt: ellipseAt, pathPlace: pathPlace, ellipseDist: ellipseDist, textFrameBox: textFrameBox, textHold: textHold, fontFileMatch: fontFileMatch, angleDeg: angleDeg, degToRot: degToRot, snapAngle: snapAngle, versionedName: versionedName, nameVersion: nameVersion, pixelSig: pixelSig, psdMetaEncode: psdMetaEncode, psdMetaDecode: psdMetaDecode, psdXmp: psdXmp, carryUiState: carryUiState, richMask: richMask, richEdit: richEdit, richSet: richSet, richAll: richAll, richNorm: richNorm, richSegs: richSegs, sizeEdit: sizeEdit, sizeSet: sizeSet, sizeNorm: sizeNorm, textSegs: textSegs, lineScales: lineScales, fitFontSize: fitFontSize, folderProject: folderProject, caretLine: caretLine, hitInLine: hitInLine, wordAt: wordAt, describeSource: describeSource, bytesText: bytesText, panelClamp: panelClamp, panelKey: panelKey, clamp: clamp, hexToRgb: hexToRgb, rgbToHex: rgbToHex, rgbToHsl: rgbToHsl, hslToRgb: hslToRgb, histogram: histogram, identityLUT: identityLUT, applyLUT: applyLUT, levelsLUT: levelsLUT, curveLUT: curveLUT,
		brightnessContrast: brightnessContrast, exposure: exposure, hueSat: hueSat, vibrance: vibrance, temperature: temperature, invert: invert, grayscale: grayscale, sepia: sepia, threshold: threshold, posterize: posterize,
		gaussianBlur: gaussianBlur, boxBlur: boxBlur, unsharp: unsharp, noise: noise, pixelate: pixelate, vignette: vignette, convolve: convolve, floodMask: floodMask, growShrinkMask: growShrinkMask, featherMask: featherMask, invertMask: invertMask, spillChannel: spillChannel, despill: despill,
		maskBounds: maskBounds, opaqueBounds: opaqueBounds, ADJKEYS: ADJKEYS, QFILTERS: QFILTERS, adjNorm: adjNorm, adjAny: adjAny, quickAdjust: quickAdjust, blendByMask: blendByMask, autoLevels: autoLevels, premultiply: premultiply, unpremultiply: unpremultiply };
	if (typeof module !== "undefined" && module.exports) module.exports = api;
	return api;
})();

/* MES size control (tool_apps_src/size-control/size.js): one "how big?" control for the drawing tools: quick presets, a slider, a number you
   can type, and a preview at real size on the picture while you change it. Bundled into the page scripts of Screenshot, Draw, Notes and the
   Photo Editor (js_parts), and copied into mes.fm/main_js/photo-prep.js by `node tool_apps_src/size-control/sync.js` (the tests check the copy).

   The slider is not linear: every step is about 1% bigger, so 0.5 -> 1 px gets as much room as 250 -> 500 px.
   MESSize.create({lo, hi, value, presets: [[label, value], ...], unit: "px", label: "Size", nowrap: bool,
                   onInput(v, src), onChange(v, src)}) -> {el, get(), set(v), setup({lo, hi, value, presets, label, unit}), step(dir)}
     onInput = while dragging / typing, onChange = when it is settled (one undo step). src = "slider" | "type" | "preset" | "step".
   MESSize.ghost(stage, cssPx, {kind: "dot" | "ring" | "text" | "blocks", color, alpha, label}) shows the real size over the stage for a moment.
   Pure parts (node): toPos, fromPos, round, fmt, parse, step. */
(function (G) {
	"use strict";
	var STEPS = 1000, Z = {};
	function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
	/* sizes people would type: 0.05 steps under 1, 0.1 under 10, 0.5 under 50, whole numbers above */
	Z.round = function (v) { var q = v < 1 ? 20 : v < 10 ? 10 : v < 50 ? 2 : 1; return Math.round(v * q) / q; };
	/* slider position 0..1000 <-> size. lo may be 0 ("no line"): then the first 2% of the slider is 0 */
	Z.toPos = function (v, lo, hi) {
		if (lo <= 0) { if (v <= 0) return 0; return Math.round(20 + (STEPS - 20) * Math.log(clamp(v, 0.25, hi) / 0.25) / Math.log(hi / 0.25)); }
		return Math.round(STEPS * Math.log(clamp(v, lo, hi) / lo) / Math.log(hi / lo));
	};
	Z.fromPos = function (p, lo, hi) {
		p = clamp(p, 0, STEPS);
		if (lo <= 0) return p < 10 ? 0 : clamp(Z.round(0.25 * Math.pow(hi / 0.25, Math.max(0, p - 20) / (STEPS - 20))), 0.25, hi);
		return p >= STEPS ? hi : p <= 0 ? lo : clamp(Z.round(lo * Math.pow(hi / lo, p / STEPS)), lo, hi);
	};
	Z.fmt = function (v) { return String(Math.round(v * 100) / 100); };
	/* "2,5", "12 px", ".5" -> number, or null */
	Z.parse = function (s, lo, hi) {
		var m = /^\s*(\d+(?:[.,]\d*)?|[.,]\d+)\s*[a-z%]*\s*$/i.exec(String(s)); if (!m) return null;
		var v = parseFloat(m[1].replace(",", ".")); return isFinite(v) ? clamp(v, lo, hi) : null;
	};
	/* one arrow-key step: about 5% (10 = bigger steps), always enough to change the number */
	Z.step = function (v, dir, lo, hi, big) {
		var u = v + (dir > 0 ? 1e-9 : -1e-9), g = u < 1 ? 0.1 : u < 10 ? 0.5 : u < 50 ? 1 : u < 200 ? 5 : 10;
		var n = (dir > 0 ? Math.floor(v / g + 1e-6) + (big ? 10 : 1) : Math.ceil(v / g - 1e-6) - (big ? 10 : 1)) * g;
		return clamp(Math.round(n * 100) / 100, lo, hi);
	};

	var CSS =
		".mes-size{display:inline-flex;flex-wrap:wrap;align-items:center;gap:.35em .5em;max-width:100%;color:inherit;font-size:1em}" +
		".mes-size.is-nowrap{flex-wrap:nowrap}" +
		"html body .mes-size.mes-size.mes-size :is(span,button,input,i){color:inherit}" +
		".mes-size[hidden]{display:none!important}" +
		".mes-size .mz-l{font-weight:600;font-size:.88em;white-space:nowrap}" +
		".mes-size .mz-main{display:inline-flex;align-items:center;gap:.45em;flex:1 1 13em;min-width:0}" +
		".mes-size.is-nowrap .mz-main{flex:0 0 auto}" +
		".mes-size .mz-dot{flex:none;width:30px;height:30px;display:inline-flex;align-items:center;justify-content:center;overflow:hidden;border-radius:6px;border:1px solid rgba(128,140,155,.55)}" +
		".mes-size .mz-dot i{display:block;border-radius:50%;background:currentColor;flex:none}" +
		"html body .mes-size.mes-size.mes-size input.mz-r{flex:1 1 8em;width:9em;min-width:5em;max-width:16em;height:32px;margin:0;padding:0;accent-color:var(--accent,#2563eb);cursor:pointer;background:none;border:0;touch-action:pan-y}" +
		"html body .mes-size.mes-size.mes-size input.mz-n{flex:none;width:4.4em;min-width:0;height:32px;margin:0;padding:0 .35em;box-sizing:border-box;font:inherit;font-size:.92em;text-align:right;border:1px solid rgba(128,140,155,.75);border-radius:6px;background:transparent;font-variant-numeric:tabular-nums}" +
		".mes-size .mz-n:focus-visible,.mes-size .mz-p button:focus-visible{outline:3px solid var(--accent,#2563eb);outline-offset:1px}" +
		".mes-size .mz-u{font-size:.82em;opacity:.85}" +
		".mes-size .mz-p{display:inline-flex;flex-wrap:wrap;gap:3px}" +
		".mes-size.is-nowrap .mz-p{flex-wrap:nowrap}" +
		"html body .mes-size.mes-size.mes-size .mz-p button{font:inherit;font-size:.82em;font-weight:600;line-height:1;min-width:32px;min-height:32px;width:auto;height:auto;padding:0 .5em;margin:0;border:1px solid rgba(128,140,155,.55);border-radius:6px;background:transparent;cursor:pointer;box-shadow:none}" +
		"html body .mes-size.mes-size.mes-size .mz-p button:hover{background:rgba(128,140,155,.22)}" +
		"html body .mes-size.mes-size.mes-size .mz-p button[aria-pressed=true]{background:rgba(128,140,155,.32);border-color:currentColor;box-shadow:inset 0 0 0 1px currentColor}" +
		"@media (pointer:coarse){html body .mes-size.mes-size.mes-size .mz-p button{min-width:38px;min-height:38px}html body .mes-size.mes-size.mes-size input.mz-n{height:38px;font-size:16px}html body .mes-size.mes-size.mes-size input.mz-r{height:38px}}" +
		".mz-ghost{position:absolute;inset:0;z-index:40;pointer-events:none;overflow:hidden;display:flex;align-items:center;justify-content:center;opacity:0;transition:opacity .25s}" +
		".mz-ghost.is-on{opacity:1;transition:none}" +
		".mz-ghost>i{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);box-sizing:border-box;font-style:normal;white-space:nowrap;line-height:1}" +
		".mz-ghost>b{position:absolute;left:50%;top:10px;transform:translateX(-50%);padding:.25em .7em;border-radius:999px;background:rgba(17,24,39,.88);color:#fff!important;font:700 14px/1.3 system-ui,-apple-system,'Segoe UI',Arial,sans-serif;white-space:nowrap}";
	function css() { if (document.getElementById("mes-size-css")) return; var s = document.createElement("style"); s.id = "mes-size-css"; s.textContent = CSS; document.head.appendChild(s); }
	function mk(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

	Z.create = function (o) {
		css();
		var lo = 0.5, hi = 500, val = 1, pre = [], unit = "px", timer = 0, pend = null, api = {};
		var root = mk("span", "mes-size" + (o.nowrap ? " is-nowrap" : "")), lab = mk("span", "mz-l"), main = mk("span", "mz-main"), dot = mk("span", "mz-dot"), pip = mk("i"), r = mk("input", "mz-r"), n = mk("input", "mz-n"), u = mk("span", "mz-u"), p = mk("span", "mz-p");
		root.setAttribute("role", "group"); dot.setAttribute("aria-hidden", "true"); dot.appendChild(pip);
		r.type = "range"; r.min = 0; r.max = STEPS; r.step = 1; n.type = "text"; n.inputMode = "decimal"; n.autocomplete = "off"; n.spellcheck = false; n.setAttribute("data-no-step", ""); p.setAttribute("role", "group");
		main.appendChild(dot); main.appendChild(r); main.appendChild(n); main.appendChild(u); root.appendChild(lab); root.appendChild(main); root.appendChild(p);
		function paint(skip) {
			if (skip !== "n") n.value = Z.fmt(val);
			if (skip !== "r") r.value = Z.toPos(val, lo, hi);
			r.setAttribute("aria-valuetext", Z.fmt(val) + " " + unit); var d = Math.min(26, val); pip.style.width = pip.style.height = d + "px";
			Array.prototype.forEach.call(p.children, function (b) { b.setAttribute("aria-pressed", Math.abs(+b.getAttribute("data-v") - val) < 0.005 ? "true" : "false"); });
		}
		function live(v, src, skip) { val = v; paint(skip); pend = src; if (o.onInput) o.onInput(v, src); }
		function settle() { clearTimeout(timer); if (pend == null) return; var s = pend; pend = null; if (o.onChange) o.onChange(val, s); }
		function soon() { clearTimeout(timer); timer = setTimeout(settle, 500); }
		r.addEventListener("input", function (e) { e.stopPropagation(); live(Z.fromPos(+r.value, lo, hi), "slider", "r"); });
		r.addEventListener("change", function (e) { e.stopPropagation(); settle(); });
		r.addEventListener("keydown", function (e) {
			var d = e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : e.key === "PageUp" ? 2 : e.key === "PageDown" ? -2 : 0;
			if (!d || e.ctrlKey || e.metaKey || e.altKey) return; e.preventDefault(); e.stopPropagation(); live(Z.step(val, d, lo, hi, Math.abs(d) > 1 || e.shiftKey), "step"); soon();
		});
		n.addEventListener("focus", function () { setTimeout(function () { if (document.activeElement === n) n.select(); }, 0); });
		n.addEventListener("input", function (e) { e.stopPropagation(); var raw = parseFloat(String(n.value).replace(",", ".")), v = Z.parse(n.value, lo, hi); if (v == null || raw < lo) return; live(v, "type", "n"); });
		function typed() { var v = Z.parse(n.value, lo, hi); if (v != null && v !== val) live(v, "type"); else paint(); settle(); }
		n.addEventListener("change", function (e) { e.stopPropagation(); typed(); });
		n.addEventListener("blur", typed);
		n.addEventListener("keydown", function (e) {
			if (e.key === "Enter") { e.preventDefault(); typed(); n.select(); }
			else if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); live(Z.step(val, e.key === "ArrowUp" ? 1 : -1, lo, hi, e.shiftKey), "step"); soon(); }
			if (e.key !== "Escape" && e.key !== "Tab") e.stopPropagation();
		});
		p.addEventListener("click", function (e) { var b = e.target.closest("button[data-v]"); if (!b) return; e.stopPropagation(); live(+b.getAttribute("data-v"), "preset"); settle(); });
		api.el = root; api.input = n;
		api.get = function () { return val; };
		api.set = function (v) { clearTimeout(timer); pend = null; val = clamp(+v || 0, lo, hi); paint(document.activeElement === n ? "n" : ""); };
		api.step = function (dir) { live(Z.step(val, dir, lo, hi), "step"); soon(); return val; };
		api.setup = function (c) {
			settle();
			if (c.lo != null) lo = c.lo; if (c.hi != null) hi = c.hi; if (c.unit != null) unit = c.unit;
			if (c.label != null) { lab.textContent = c.label; r.setAttribute("aria-label", c.label); n.setAttribute("aria-label", c.label + ": type a number"); p.setAttribute("aria-label", c.label + ": quick sizes"); }
			u.textContent = unit; n.title = "Type any size from " + Z.fmt(lo) + " to " + Z.fmt(hi) + " (↑ ↓ change it, Shift = bigger steps)";
			if (c.presets) { pre = c.presets; p.innerHTML = ""; pre.forEach(function (x) { var b = mk("button", "", x[0]); b.type = "button"; b.setAttribute("data-v", x[1]); b.title = Z.fmt(x[1]) + " " + unit; b.setAttribute("aria-label", (String(x[0]) === Z.fmt(x[1]) ? "" : x[0] + ", ") + Z.fmt(x[1]) + " " + unit); p.appendChild(b); }); }
			api.set(c.value != null ? c.value : val); return api;
		};
		return api.setup({ lo: o.lo, hi: o.hi, unit: o.unit, label: o.label || "Size", presets: o.presets || [], value: o.value });
	};

	/* the size as it will look on the picture, over the middle of the stage, gone after a moment */
	Z.ghost = function (stage, px, o) {
		if (!stage) return; css(); o = o || {};
		var g = stage.querySelector(":scope > .mz-ghost"); if (!g) { g = mk("div", "mz-ghost"); g.setAttribute("aria-hidden", "true"); g.appendChild(mk("i")); g.appendChild(mk("b")); stage.appendChild(g); stage.addEventListener("pointerdown", function () { Z.hideGhost(stage); }, true); }
		var i = g.firstChild, c = o.color || "#2563eb", k = o.kind || "dot", s = i.style; i.textContent = ""; s.cssText = "";
		if (k === "text") { i.textContent = "Aa"; s.font = "700 " + Math.max(1, px) + "px system-ui,-apple-system,'Segoe UI',Arial,sans-serif"; s.setProperty("color", c, "important"); s.textShadow = "0 0 2px #fff,0 0 2px #fff,0 0 3px rgba(0,0,0,.6)"; }
		else {
			s.width = s.height = Math.max(0.5, px) + "px"; s.borderRadius = k === "blocks" ? "0" : "50%"; s.boxShadow = "0 0 0 1px #fff,0 0 0 2px rgba(0,0,0,.65)";
			if (k === "dot") { s.background = c; s.opacity = String(o.alpha || 0.85); } else s.background = "rgba(128,140,155,.35)";
		}
		g.lastChild.textContent = o.label || ""; g.lastChild.hidden = !o.label; g.classList.add("is-on"); clearTimeout(g._t); g._t = setTimeout(function () { g.classList.remove("is-on"); }, o.ms || 900);
	};
	Z.hideGhost = function (stage) { var g = stage && stage.querySelector(":scope > .mz-ghost"); if (g) { clearTimeout(g._t); g.classList.remove("is-on"); } };

	if (typeof module !== "undefined" && module.exports) module.exports = Z;
	if (G && !G.MESSize) G.MESSize = Z;
})(typeof window !== "undefined" ? window : null);

/* MES Photo Editor core: document + layer model, compositing, selection, history, image-level operations, project files.
 * Layers are canvases with a non-destructive transform (centre cx, cy, scale sx, sy, rotation rot): moving / scaling / rotating costs nothing and is
 * "baked" into pixels only when something paints on the layer. Everything that changes the picture ends in PE.commit(label) = one undo step. */
(function () {
	"use strict";
	var PE = window.PE = window.PE || {};
	var P = window.MESPixel, I = window.MESImg;
	var listeners = {};
	PE.on = function (ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); };
	PE.emit = function (ev, a, b) { (listeners[ev] || []).forEach(function (f) { try { f(a, b); } catch (e) { console.error(e); } }); };
	PE.doc = null; PE.fg = "#000000"; PE.bg = "#ffffff"; PE.sel = null; PE.dirty = false; PE.view = { zoom: 1, px: 0, py: 0, w: 0, h: 0, dpr: 1 };
	PE.BLENDS = [["source-over", "Normal"], ["multiply", "Multiply"], ["screen", "Screen"], ["overlay", "Overlay"], ["darken", "Darken"], ["lighten", "Lighten"], ["color-dodge", "Color Dodge"], ["color-burn", "Color Burn"], ["hard-light", "Hard Light"], ["soft-light", "Soft Light"], ["difference", "Difference"], ["exclusion", "Exclusion"], ["hue", "Hue"], ["saturation", "Saturation"], ["color", "Color"], ["luminosity", "Luminosity"]];
	/* the largest picture the editor keeps in memory, and how much undo may use. A phone or tablet closes a page (or an app) that uses too much, and
	   iPhones refuse canvases over 4096 x 4096: MESPixel.deviceLimit says what is safe there */
	var LIM = P.deviceLimit(typeof navigator === "undefined" ? {} : { ua: navigator.userAgent, touch: navigator.maxTouchPoints, mem: navigator.deviceMemory });
	PE.MAXPX = LIM.px; PE.MAXAREA = LIM.area; PE.HISTMEM = LIM.history; PE.SMALLDEV = LIM.small;
	/* a picture (image, bitmap, canvas) no bigger than that: {src, w, h, scaled} */
	PE.fitSource = function (src) {
		var w = src.naturalWidth || src.width, h = src.naturalHeight || src.height, s = P.limitScale(w, h, PE.MAXPX, PE.MAXAREA); if (s >= 1) return { src: src, w: w, h: h, scaled: false };
		var c = mk(Math.max(1, Math.floor(w * s)), Math.max(1, Math.floor(h * s))), x = c.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(src, 0, 0, c.width, c.height); if (src.close) src.close(); return { src: c, w: c.width, h: c.height, scaled: true, w0: w, h0: h };
	};
	function mp(w, h) { var v = w * h / 1e6; return v >= 10 ? Math.round(v) : v.toFixed(1); }
	PE.scaledNote = function (f) { return PE.SMALLDEV ? "This picture is larger than a phone or tablet can safely edit (about " + mp(PE.MAXAREA, 1) + " megapixels), so it is opened at " + f.w + " × " + f.h + ". Your original file is not changed." : "Very large image: scaled down to " + f.w + " × " + f.h + " to fit the browser"; };

	function mk(w, h) { var c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
	function clone(c) { var n = mk(c.width, c.height); n.getContext("2d").drawImage(c, 0, 0); return n; }
	PE.mk = mk; PE.clone = clone;
	var tmps = {};
	PE.tmp = function (key, w, h) { var c = tmps[key] || (tmps[key] = mk(w, h)); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } else { var x = c.getContext("2d"); x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = "source-over"; x.clearRect(0, 0, w, h); } return c; };

	/* ---------- layers ---------- */
	PE.makeLayer = function (o) {
		o = o || {}; var d = PE.doc, w = o.w || (d ? d.w : 1), h = o.h || (d ? d.h : 1);
		var c = o.canvas || mk(w, h);
		return { id: d ? d.next++ : 1, name: o.name || "Layer", type: o.type || "raster", canvas: c, cx: o.cx != null ? o.cx : (o.x || 0) + c.width / 2, cy: o.cy != null ? o.cy : (o.y || 0) + c.height / 2,
			sx: 1, sy: 1, rot: 0, visible: true, opacity: 1, blend: "source-over", locked: false, text: o.text || null, mask: null, editMask: false, rev: 0, _snap: null, group: null, collapsed: false, _p: null, src: o.src || null, crop: null, fx: null };
	};
	/* where a layer came from (shown in File -> Files and folders): {how: open|drop|paste|folder|folder-ro|psd|xcf|project|autosave|merge|made, file, path, dir, bytes, w, h, t, hk (memory-only key of a folder file handle), copy, ai: [steps]}.
	 * src objects are never changed in place (history snapshots share them): every update makes a new object. */
	PE.mkSrc = function (meta, w, h) { var s = {}; meta = meta || {}; for (var k in meta) if (meta[k] != null && meta[k] !== "") s[k] = meta[k]; if (!s.how) s.how = "made"; if (w) { s.w = Math.round(w); s.h = Math.round(h); } s.t = Date.now(); return s; };
	PE.markAi = function (L, what) { if (!L) return; var s = L.src || { how: "made" }, ai = (s.ai || []).concat([what]).slice(-6); L.src = Object.assign({}, s, { ai: ai }); };
	PE.active = function () { var d = PE.doc; if (!d) return null; for (var i = 0; i < d.layers.length; i++) if (d.layers[i].id === d.activeId) return d.layers[i]; return d.layers[d.layers.length - 1] || null; };
	PE.layerById = function (id) { var d = PE.doc; for (var i = 0; i < d.layers.length; i++) if (d.layers[i].id === id) return d.layers[i]; return null; };
	PE.indexOf = function (L) { return PE.doc.layers.indexOf(L); };
	PE.setActive = function (id) { PE.doc.activeId = id; PE.emit("layers"); PE.emit("active"); };
	PE.touch = function (L) { if (L) L.rev++; PE.invalidate(); };
	/* ---------- groups: a group is a header layer (type "group", 1x1 canvas) that comes AFTER its members in the flat array; members point at it with `group` (its id). Members are always contiguous. ---------- */
	PE.isGroup = function (L) { return !!L && L.type === "group"; };
	PE.makeGroup = function (name) { var G = PE.makeLayer({ name: name || "Group", w: 1, h: 1, type: "group" }); return G; };
	PE.relink = function () { var d = PE.doc, m = {}; d.layers.forEach(function (L) { m[L.id] = L; }); d.layers.forEach(function (L) { L._p = L.group != null ? (m[L.group] || null) : null; }); };
	PE.kidsOf = function (G) { return PE.doc.layers.filter(function (L) { return L.group === G.id; }); };
	PE.descendants = function (G) { var out = [], d = PE.doc; (function walk(g) { d.layers.forEach(function (L) { if (L.group === g.id) { if (PE.isGroup(L)) walk(L); out.push(L); } }); })(G); return d.layers.filter(function (L) { return out.indexOf(L) >= 0; }); };
	PE.blockOf = function (L) { return PE.isGroup(L) ? PE.descendants(L).concat([L]) : [L]; };
	PE.ancestorsOf = function (L) { var out = [], d = PE.doc, p = L.group; while (p != null) { var g = PE.layerById(p); if (!g) break; out.push(g); p = g.group; } return out; };
	PE.depthOf = function (L) { return PE.ancestorsOf(L).length; };
	PE.topGroupOf = function (L) { var a = PE.ancestorsOf(L); return a.length ? a[a.length - 1] : L; };
	PE.effVisible = function (L) { if (!L.visible) return false; for (var p = L._p; p; p = p._p) if (!p.visible) return false; return true; };
	PE.translate = function (L, dx, dy) { if (PE.isGroup(L)) PE.descendants(L).forEach(function (k) { if (!PE.isGroup(k)) { k.cx += dx; k.cy += dy; k.rev++; } }); else { L.cx += dx; L.cy += dy; } PE.invalidate(); };
	PE.groupBounds = function (G) { var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, any = false; PE.descendants(G).forEach(function (k) { if (PE.isGroup(k)) return; var b = PE.bounds(k); any = true; x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h); }); return any ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : { x: 0, y: 0, w: 0, h: 0 }; };
	PE.addLayer = function (L, index) {
		var d = PE.doc;
		if (index == null) {
			var a = PE.active();
			if (!a) index = d.layers.length;
			else if (PE.isGroup(a)) { if (!a.collapsed) { L.group = a.id; index = d.layers.indexOf(a); } else { L.group = a.group; index = d.layers.indexOf(a) + 1; } }
			else { L.group = a.group; index = d.layers.indexOf(a) + 1; }
		}
		d.layers.splice(index, 0, L); d.activeId = L.id; PE.relink(); PE.emit("layers"); PE.invalidate(); return L;
	};
	PE.origin = function (L) { return { x: Math.round(L.cx - L.canvas.width / 2), y: Math.round(L.cy - L.canvas.height / 2) }; };
	PE.isIdentity = function (L) { return L.sx === 1 && L.sy === 1 && L.rot === 0; };
	function matrix(L) { var c = Math.cos(L.rot), s = Math.sin(L.rot); return [c * L.sx, s * L.sx, -s * L.sy, c * L.sy, L.cx, L.cy]; }
	PE.corners = function (L) {
		if (PE.isGroup(L)) { var gb = PE.groupBounds(L); return [[gb.x, gb.y], [gb.x + gb.w, gb.y], [gb.x + gb.w, gb.y + gb.h], [gb.x, gb.y + gb.h]]; }
		var m = matrix(L), hw = L.canvas.width / 2, hh = L.canvas.height / 2;
		return [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(function (p) { return [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]]; });
	};
	PE.bounds = function (L) { if (PE.isGroup(L)) return PE.groupBounds(L); var c = PE.corners(L), x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; c.forEach(function (p) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }); return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }; };
	PE.toLayerPt = function (L, x, y) { var c = Math.cos(L.rot), s = Math.sin(L.rot), dx = x - L.cx, dy = y - L.cy; return { x: (c * dx + s * dy) / L.sx + L.canvas.width / 2, y: (-s * dx + c * dy) / L.sy + L.canvas.height / 2 }; };
	/* opts.unlocked: a locked layer (or one inside a locked group) is not clickable, the click goes to what is under it */
	PE.isLockedDeep = function (L) { if (L.locked) return true; return PE.ancestorsOf ? PE.ancestorsOf(L).some(function (g) { return g.locked; }) : false; };
	PE.layerAt = function (x, y, opts) {
		var ls = PE.doc.layers, ul = opts && opts.unlocked;
		for (var i = ls.length - 1; i >= 0; i--) {
			var L = ls[i]; if (PE.isGroup(L) || !PE.effVisible(L) || (ul && PE.isLockedDeep(L))) continue; var p = PE.toLayerPt(L, x, y);
			if (p.x < 0 || p.y < 0 || p.x >= L.canvas.width || p.y >= L.canvas.height) continue;
			var cr = L.crop; if (cr && (p.x < cr.x || p.y < cr.y || p.x >= cr.x + cr.w || p.y >= cr.y + cr.h)) continue;   // hidden by the layer's crop box
			try { if (L.canvas.getContext("2d").getImageData(p.x | 0, p.y | 0, 1, 1).data[3] > 8) return L; } catch (e) { return L; }
		}
		return null;
	};
	/* bake the transform into the pixels (scale / rotation / flip) so tools can paint in layer space */
	PE.bake = function (L) {
		if (PE.isIdentity(L)) return;
		L.shape = null;   // a scaled / turned shape becomes plain pixels once baked
		var cr = L.crop, m0 = matrix(L);
		if (cr && Math.abs(Math.sin(L.rot)) > 1e-9 && Math.abs(Math.cos(L.rot)) > 1e-9) { cropIntoMask(L); cr = null; }   // a crop box turned at an odd angle can't stay a box: it becomes part of the layer mask (still undoable, nothing is deleted)
		var b = PE.bounds(L), ox = Math.floor(b.x + 1e-6), oy = Math.floor(b.y + 1e-6), W = Math.max(1, Math.ceil(b.x + b.w - 1e-6) - ox), H = Math.max(1, Math.ceil(b.y + b.h - 1e-6) - oy);
		if (W * H > PE.MAXAREA) { PE.toast("That layer would be too large to edit"); return; }
		var m = matrix(L), nc = mk(W, H), x = nc.getContext("2d"); x.imageSmoothingQuality = "high";
		x.setTransform(m[0], m[1], m[2], m[3], m[4] - ox, m[5] - oy); x.drawImage(L.canvas, -L.canvas.width / 2, -L.canvas.height / 2); x.setTransform(1, 0, 0, 1, 0, 0);   // reset: tools later draw into this canvas with its own 2D context, and a leftover scale / offset put Delete, brush and fill marks in the wrong place
		if (L.mask) { var nm = mk(W, H), mx = nm.getContext("2d"); mx.setTransform(m[0], m[1], m[2], m[3], m[4] - ox, m[5] - oy); mx.drawImage(L.mask, -L.canvas.width / 2, -L.canvas.height / 2); mx.setTransform(1, 0, 0, 1, 0, 0); L.mask = nm; }
		if (cr) { var pts = [[cr.x, cr.y], [cr.x + cr.w, cr.y + cr.h]].map(function (q) { var u = q[0] - L.canvas.width / 2, v = q[1] - L.canvas.height / 2; return [m0[0] * u + m0[2] * v + m0[4] - ox, m0[1] * u + m0[3] * v + m0[5] - oy]; });
			L.crop = P.clampCrop({ x: Math.min(pts[0][0], pts[1][0]), y: Math.min(pts[0][1], pts[1][1]), w: Math.abs(pts[1][0] - pts[0][0]), h: Math.abs(pts[1][1] - pts[0][1]) }, W, H); }
		L.canvas = nc; L.cx = ox + W / 2; L.cy = oy + H / 2; L.sx = L.sy = 1; L.rot = 0; L.rev++;
	};
	/* fold a layer's crop box into its mask (used before baking a layer turned at an odd angle) */
	function cropIntoMask(L) {
		var cr = L.crop; if (!cr) return; var w = L.canvas.width, h = L.canvas.height, m = L.mask || (function () { var c = mk(w, h), x = c.getContext("2d"); x.fillStyle = "#000"; x.fillRect(0, 0, w, h); return c; })(), x = m.getContext("2d");
		x.save(); x.globalCompositeOperation = "destination-in"; x.fillStyle = "#000"; x.fillRect(cr.x, cr.y, cr.w, cr.h); x.restore(); L.mask = m; L.crop = null; L.rev++;
	}
	PE.cropIntoMask = cropIntoMask;
	/* grow a layer's canvas (and mask) so it covers rect {x,y,w,h} (doc coordinates); the layer must be baked */
	PE.growLayer = function (L, r) {
		var o = PE.origin(L), w = L.canvas.width, h = L.canvas.height, x0 = Math.min(o.x, Math.floor(r.x)), y0 = Math.min(o.y, Math.floor(r.y)), x1 = Math.max(o.x + w, Math.ceil(r.x + r.w)), y1 = Math.max(o.y + h, Math.ceil(r.y + r.h));
		if (x0 === o.x && y0 === o.y && x1 === o.x + w && y1 === o.y + h) return;
		var W = x1 - x0, H = y1 - y0; if (W * H > PE.MAXAREA || W > PE.MAXPX * 2) return;
		var nc = mk(W, H); nc.getContext("2d").drawImage(L.canvas, o.x - x0, o.y - y0);
		if (L.mask) { var nm = mk(W, H), mx = nm.getContext("2d"); mx.fillStyle = "#000"; mx.fillRect(0, 0, W, H); mx.clearRect(o.x - x0, o.y - y0, w, h); mx.drawImage(L.mask, o.x - x0, o.y - y0); L.mask = nm; }
		if (L.crop) L.crop = P.shiftCrop(L.crop, o.x - x0, o.y - y0, W, H);
		L.canvas = nc; L.cx = x0 + W / 2; L.cy = y0 + H / 2; L.rev++;
	};
	/* shrink a baked layer's canvas (and mask) to rect {x,y,w,h} in doc coordinates, clipped to what it has now (the opposite of growLayer) */
	PE.cropLayerTo = function (L, r) {
		var o = PE.origin(L), w = L.canvas.width, h = L.canvas.height, x0 = Math.max(o.x, Math.floor(r.x)), y0 = Math.max(o.y, Math.floor(r.y)), x1 = Math.min(o.x + w, Math.ceil(r.x + r.w)), y1 = Math.min(o.y + h, Math.ceil(r.y + r.h));
		if (x1 <= x0 || y1 <= y0 || (x0 === o.x && y0 === o.y && x1 === o.x + w && y1 === o.y + h)) return;
		var W = x1 - x0, H = y1 - y0, nc = mk(W, H); nc.getContext("2d").drawImage(L.canvas, x0 - o.x, y0 - o.y, W, H, 0, 0, W, H);
		if (L.mask) { var nm = mk(W, H); nm.getContext("2d").drawImage(L.mask, x0 - o.x, y0 - o.y, W, H, 0, 0, W, H); L.mask = nm; }
		if (L.crop) L.crop = P.shiftCrop(L.crop, o.x - x0, o.y - y0, W, H);
		L.canvas = nc; L.cx = x0 + W / 2; L.cy = y0 + H / 2; L.rev++;
	};
	PE.rasterize = function (L) { if (L.type === "text") { L.type = "raster"; L.text = null; L.rev++; } };
	/* make a layer ready for painting: raster, baked, at least as big as the document; returns false if locked / not possible */
	PE.prepare = function (L, quiet, noGrow) {
		if (!L) { if (!quiet) PE.toast("Add or open an image first"); return false; }
		if (L.locked) { if (!quiet) PE.toast("This layer is locked"); return false; }
		if (PE.isGroup(L)) { if (!quiet) PE.toast("This is a group: select a layer inside it"); return false; }
		if (L.type === "text" && !quiet) { PE.askRasterize(L); return false; }   // round 12: painting / filters / Delete used to turn a text layer into a picture without a word
		L.eq = null; L.shape = null;
		if (L.type === "text") { PE.rasterize(L); PE.emit("layers"); }
		PE.bake(L); if (!noGrow) PE.growLayer(L, { x: 0, y: 0, w: PE.doc.w, h: PE.doc.h }); return true;
	};

	/* ---------- text layers ---------- */
	PE.TEXTDEF = { str: "Text", font: "Arial, Helvetica, sans-serif", size: 64, bold: false, italic: false, underline: false, color: "#000000", align: "left", lh: 1.2, bgOn: false, bgColor: "#ffeb3b", bgPad: 12, bgRadius: 8, strokeOn: false, stroke: "#ffffff", strokeW: 4, shadowOn: false, shadow: "#000000", shadowBlur: 8, shadowDx: 4, shadowDy: 4, ls: 0, wrapW: 0, fit: false, boxH: 0, pathOn: false, pathRx: 240, pathRy: 240, pathStart: 0, pathDir: "cw", pathSide: "base", pathOff: 0 };
	/* rich text (MESPixel.rich*): t.rich = one style digit per character (1 bold, 2 italic, 4 underline) or null = the layer's own bold / italic / underline */
	PE.textRich = function (t) { return t && typeof t.rich === "string" && t.rich.length === String(t.str).length && t.rich.length ? t.rich : null; };
	PE.textSizes = function (t) { return t && Array.isArray(t.rsz) && t.rsz.length === String(t.str).length && t.rsz.length ? t.rsz : null; };
	PE.textMask = function (t) { return P.richMask(t.bold, t.italic, t.underline); };
	/* round 10: built by MESFontCat.fontShorthand, which quotes family names Firefox would reject (the reason a font "went back to default") */
	function fontFor(t, m, size) { var F = window.MESFontCat; var sz = size == null ? t.size : size; return F ? F.fontShorthand(m, sz, t.font) : (m & 2 ? "italic " : "") + (m & 1 ? "bold " : "") + sz + "px " + t.font; }
	PE.textFont = fontFor;
	/* round 10: set ctx.font and notice when the browser silently refuses it (it then keeps the old / default font): retry with the first family
	 * alone, then the generic family, and say once which font could not be used, instead of quietly drawing in the default font */
	var fontWarned = {};
	function setFont(ctx, fn) {
		ctx._mesFont = fn; ctx.font = "1px serif"; var probe = ctx.font; ctx.font = fn; if (ctx.font !== probe || /^1px serif$/.test(fn)) return true;
		var F = window.MESFontCat, m = /^((?:italic |bold )*)([\d.]+px) (.*)$/.exec(fn), alt = m && F ? [m[1] + m[2] + " " + F.normStack(F.familyOf(m[3])) + ", sans-serif", m[1] + m[2] + " sans-serif"] : [];
		for (var i = 0; i < alt.length; i++) { ctx.font = alt[i]; if (ctx.font !== probe) break; }
		if (!fontWarned[fn]) { fontWarned[fn] = 1; if (window.console) console.warn("MES Photo Editor: the browser refused the font", fn); }
		return false;
	}
	PE.setCtxFont = setFont;
	/* ---- round 11: is a text's font really drawable right now? ----
	 * document.fonts.check() is no help (it answers true for a family with no faces at all), so the font is measured: a probe string in "<family>, monospace"
	 * against plain monospace (and serif, sans-serif). Same widths for all three = the browser falls back = the font is not available. Cached per family,
	 * forgotten whenever fonts finish loading. Only web fonts (Google Fonts, font files, faces added to document.fonts) are checked: an installed font
	 * does not come and go between two drawings. */
	var avail = {}, webFam = {}, pctx = null, fontFailed = {};
	function famKey(n) { return String(n || "").toLowerCase(); }
	function probeFam(name) {
		var k = famKey(name); if (Object.prototype.hasOwnProperty.call(avail, k)) return avail[k]; var F = window.MESFontCat; if (!F) return (avail[k] = true);
		var c = pctx || (pctx = mk(4, 4).getContext("2d")), s = "mmmmmmmmmlliWWWQ@#0123AaBbYyZz", fam = F.normStack('"' + String(name).replace(/["\\]/g, "") + '"'), ok = false;
		["monospace", "serif", "sans-serif"].forEach(function (g) { if (ok) return; c.font = "40px " + g; var w0 = c.measureText(s).width; c.font = "40px " + fam + ", " + g; if (Math.abs(c.measureText(s).width - w0) > 0.05) ok = true; });
		// a loaded face counts too (a font with no Latin letters measures like the fallback with the probe string)
		if (!ok && document.fonts && document.fonts.forEach) document.fonts.forEach(function (ff) { if (!ok && ff.status === "loaded" && famKey(String(ff.family).replace(/^['"]|['"]$/g, "")) === k) ok = true; });
		return (avail[k] = ok);
	}
	function isWebFam(name) {
		var k = famKey(name), F = window.MESFontCat; if (!k) return false; if (Object.prototype.hasOwnProperty.call(webFam, k)) return webFam[k];
		var w = /^mesfile/.test(k) || !!(F && F.googleCat && F.googleCat(name));
		if (!w && document.fonts && document.fonts.forEach) document.fonts.forEach(function (ff) { if (famKey(String(ff.family).replace(/^['"]|['"]$/g, "")) === k) w = true; });
		return (webFam[k] = w);
	}
	PE.fontAvailable = function (stack) { var F = window.MESFontCat; if (!F) return true; var fam = F.familyOf(stack); return !isWebFam(fam) || probeFam(fam) || F.splitStack(stack).slice(1).some(function (n) { return !/^(serif|sans-serif|monospace|cursive|fantasy|system-ui)$/i.test(n) && probeFam(n); }); };
	PE.fontForget = function () { avail = {}; webFam = {}; };
	PE.fontFailed = function (name, yes) { if (yes === undefined) return !!fontFailed[famKey(name)]; if (yes) fontFailed[famKey(name)] = 1; else delete fontFailed[famKey(name)]; };
	if (document.fonts && document.fonts.addEventListener) ["loadingdone", "loadingerror"].forEach(function (ev) { document.fonts.addEventListener(ev, function () { PE.fontForget(); }); });
	/* the family to wait for when a text layer must keep its pixels (P.textHold), else null */
	var pendSince = {};
	function gaveUp(fam) {   // round 12: nothing will make this font appear by itself (or it has had 10 s): edits go ahead in a stand-in font
		var k = famKey(fam), F = window.MESFontCat; if (fontFailed[k] || !(F && F.googleCat && F.googleCat(fam))) return true;
		if (!pendSince[k]) { pendSince[k] = Date.now(); setTimeout(function () { PE.fontForget(); }, 10500); return false; } return Date.now() - pendSince[k] > 10000;
	}
	PE.textFontHold = function (L) {
		var t = L && L.text, F = window.MESFontCat; if (!t || !F) return null; var fam = F.familyOf(t.font), c = L.canvas, web = isWebFam(fam), av = PE.fontAvailable(t.font);
		if (av) delete pendSince[famKey(fam)];
		return P.textHold({ web: web, available: av, failed: !web || av ? false : gaveUp(fam), real: !!(c && c.width > 4 && c.height > 4), drawn: L._drawnFont, font: t.font }) ? fam : null;
	};
	/* round 12: a text drawn in a stand-in font because its own font is missing: say so (its font setting is kept, so loading the font brings it back) */
	var missT = {};
	PE.fontMissingNote = function (t) {
		var F = window.MESFontCat; if (!F || !t || PE.fontAvailable(t.font)) return; var fam = F.familyOf(t.font), k = famKey(fam); if (!isWebFam(fam)) return;
		var now = Date.now(); if (missT[k] && now - missT[k] < 15000) return; missT[k] = now;
		var nm = fam; if (/^mesfile/i.test(fam)) { var n2 = F.splitStack(t.font)[1]; if (n2 && !/^(serif|sans-serif|monospace|cursive)$/i.test(n2)) nm = n2; }
		PE.toast("The font \u201c" + nm + "\u201d is not available in this browser, so this text uses a stand-in font for now. Its font setting is kept: " + (/^mesfile/i.test(fam) ? "load the font file again (Text tool \u2192 Load font file\u2026)" : "it changes back when the font loads") + ", or pick another font.", 7000);
	};
	/* say (at most every few seconds) why the text cannot change yet, and start loading a Google font */
	var needT = {};
	PE.fontNeeded = function (fam) {
		var F = window.MESFontCat, k = famKey(fam), now = Date.now(), google = F && F.googleCat && F.googleCat(fam); if (google && PE.loadGoogleFont) PE.loadGoogleFont(fam);
		if (needT[k] && now - needT[k] < 4000) return; needT[k] = now;
		var nm = fam; if (/^mesfile/i.test(fam)) { PE.doc && PE.doc.layers.some(function (L) { if (L.text && F.familyOf(L.text.font) === fam) { var n2 = F.splitStack(L.text.font)[1]; if (n2 && !/^(serif|sans-serif|monospace|cursive)$/i.test(n2)) nm = n2; return true; } }); }
		PE.toast(google ? "Loading the font \u201c" + fam + "\u201d\u2026 the text keeps its look and changes as soon as it arrives" : "This text uses the font \u201c" + nm + "\u201d, which is not loaded in this browser. Load it again (Text tool \u2192 Load font file\u2026) or pick another font to change the text; until then it keeps its look", 6000);
	};
	/* every pixel the layer shows round its text: its own pixels (outline, shadow, overhanging letters) and the layer style, in layer px (cached) */
	PE.textInkBox = function (L) {
		var c = L.canvas, fx = fxOn(L) && !L.noFx ? fxCanvases(L) : null, fk = fx && L._fxc ? L._fxc.key : "", k = L._inkb;
		if (k && k.c === c && k.rev === L.rev && k.fk === fk) return k.b;
		var b = null; if (c.width * c.height <= 16e6) { try { b = P.opaqueBounds(c.getContext("2d").getImageData(0, 0, c.width, c.height).data, c.width, c.height, 24); } catch (x) { b = null; } }
		if (fx) [].concat(fx.under, fx.over).forEach(function (pl) {
			if (pl.bb === undefined) { pl.bb = null; try { var r = P.opaqueBounds(pl.c.getContext("2d").getImageData(0, 0, pl.c.width, pl.c.height).data, pl.c.width, pl.c.height, 24); if (r) pl.bb = { x: r.x - fx.mg, y: r.y - fx.mg, w: r.w, h: r.h }; } catch (x) { } }
			if (pl.bb) b = b ? P.unionBox([b, pl.bb]) : pl.bb;
		});
		L._inkb = { c: c, rev: L.rev, fk: fk, b: b }; return b;
	};
	/* a measure(s, start) for a text at a given size: rich parts are measured with their own font */
	function measurer(t, size, ctx) {
		var rich = PE.textRich(t), base = PE.textMask(t), ls = (t.ls || 0) + "px", cache = {}, set = function (fn) { if (ctx._mesFont !== fn) setFont(ctx, fn); if ("letterSpacing" in ctx && ctx.letterSpacing !== ls) ctx.letterSpacing = ls; };
		var rsz = PE.textSizes(t);
		if (!rich && !rsz) { var f = fontFor(t, base, size); return function (s) { var w = cache[s]; if (w == null) { set(f); w = cache[s] = ctx.measureText(s).width; } return w; }; }
		return function (s, st) {
			st = st || 0; var key = st + "|" + s, w = cache[key]; if (w != null) return w; w = 0;
			P.textSegs(rich, rsz, st, st + s.length, base).forEach(function (g) { set(fontFor(t, g.m, size * g.k)); w += ctx.measureText(s.slice(g.s - st, g.e - st)).width; });
			return (cache[key] = w);
		};
	}
	/* how far the ink of the letters reaches outside the text box (left of a line, right of its advance width, above the ascent we allow, below the line) */
	function inkOver(t, lines, lw, ctx, km) {
		var rich = PE.textRich(t), rsz = PE.textSizes(t), base = PE.textMask(t), worst = 0, lhp = t.size * t.lh;
		if (!ctx.measureText || !("actualBoundingBoxRight" in (ctx.measureText("x") || {}))) return 0;
		lines.forEach(function (ln, i) {
			if (!ln.text) return; var segs = P.textSegs(rich, rsz, ln.start, ln.end, base), x0 = 0, top = t.size * 0.92 * (km ? km[i] : 1);
			segs.forEach(function (g, k) {
				setFont(ctx, fontFor(t, g.m, t.size * g.k)); var tx = ln.text.slice(g.s - ln.start, g.e - ln.start), mm = ctx.measureText(tx);
				if (k === 0) worst = Math.max(worst, mm.actualBoundingBoxLeft || 0);
				if (k === segs.length - 1) worst = Math.max(worst, x0 + (mm.actualBoundingBoxRight || 0) - lw[i]);
				worst = Math.max(worst, (mm.actualBoundingBoxAscent || 0) - top, i === lines.length - 1 ? (mm.actualBoundingBoxDescent || 0) - (t.size * 0.3 + Math.max(0, lhp - t.size)) * (km ? km[i] : 1) : 0);
				x0 += mm.width;
			});
		});
		return Math.max(0, Math.ceil(worst));
	}
	/* Auto-fit text: the font size that fills the box (Box width x box height) */
	PE.fitTextSize = function (L) {
		var t = L.text; if (!t || !t.fit || !(t.wrapW > 0) || !(t.boxH > 0)) return null; var m = lmc || (lmc = mk(8, 8).getContext("2d"));
		return P.fitFontSize(t.str, t.wrapW, t.boxH, t.lh, function (sz) { return measurer(t, sz, m); }, 4, Math.min(1000, t.boxH * 1.2));
	};
	/* where every line of a text layer sits in its canvas (shared by the renderer and the on-canvas text editor: caret, selection, click-to-place).
	 * lines = [{text, start, end}] with string offsets (MESPixel.wrapLines), lx[i] = left edge of line i, base[i] = its baseline, measure(s, start) = width in px,
	 * bh = height of the text box (the text, or the Auto-fit box when that is taller) */
	var lmc = null;
	/* text on a path (Photoshop / Photopea "type on a path"): the letters follow an ellipse round the layer's centre (t.pathOn, pathRx / pathRy = the
	 * ellipse's half width / height in layer px, pathStart = where the text is anchored in degrees from the top, clockwise; pathDir "cw" = letters stand
	 * outside the line (top of a badge), "ccw" = inside (bottom of a badge, still read left to right); pathSide = which part of the letters touches the
	 * line: their bottom (base), middle or top; pathOff = extra px away from the line). One line: Enter becomes a space. The layout keeps the shape the
	 * straight-text code expects (one line, pad, mw, bh = the ellipse's box) plus .path = every letter's place, used by the renderer and the caret. */
	PE.textOnPath = function (t) { return !!(t && t.pathOn); };
	function pathLayout(L, t, key) {
		var rich = PE.textRich(t), rsz = PE.textSizes(t), base = PE.textMask(t), str = String(t.str).replace(/\n/g, " "), n = str.length, m = lmc || (lmc = mk(8, 8).getContext("2d")), ls = t.ls || 0;
		var adv = [], ks = [], ms = [], maxK = 1; if ("letterSpacing" in m) m.letterSpacing = "0px";
		P.textSegs(rich, rsz, 0, n, base).forEach(function (g) { setFont(m, fontFor(t, g.m, t.size * g.k)); var sub = str.slice(g.s, g.e), prev = 0; for (var j = 1; j <= sub.length; j++) { var w = m.measureText(sub.slice(0, j)).width; adv.push(Math.max(0, w - prev + ls)); prev = w; ks.push(g.k); ms.push(g.m); maxK = Math.max(maxK, g.k); } });
		m._mesFont = null;
		var sw = t.strokeOn ? Math.max(0, t.strokeW || 0) : 0, off = +t.pathOff || 0, sh = t.shadowOn ? t.shadowBlur * 2 + Math.max(Math.abs(t.shadowDx), Math.abs(t.shadowDy)) : 0;
		var M = Math.ceil(t.size * maxK * 1.3 + sw + sh + Math.abs(off) + 4), rx = Math.max(4, Math.abs(+t.pathRx || 0)), ry = Math.max(4, Math.abs(+t.pathRy || 0)), W = Math.ceil(2 * (rx + M)), H = Math.ceil(2 * (ry + M));
		var dir = t.pathDir === "ccw" ? -1 : 1, fy = t.pathSide === "top" ? 0.74 : t.pathSide === "mid" ? 0.36 : 0, pl = P.pathPlace({ rx: rx, ry: ry, adv: adv, start: +t.pathStart || 0, dir: dir, align: t.align });
		var mvp = function (q) { q.x += W / 2; q.y += H / 2; return q; }; pl.chars.forEach(mvp); pl.bounds.forEach(mvp);
		var yb = ks.map(function (k) { return fy * t.size * k - off; });
		var measure = function (s2, st) { st = st || 0; var w = 0; for (var i = 0; i < s2.length; i++) w += adv[st + i] || 0; return w; }, lhp = t.size * t.lh;
		L._lay = { key: key, font: fontFor(t, base), rich: rich, lines: [{ text: str, start: 0, end: n }], lw: [pl.total], lx: [M], base: [M + t.size * 0.92], mw: W - 2 * M, lhp: lhp, pad: M, bgp: 0, bh: H - 2 * M, fit: false, W: W, H: H, size: t.size, measure: measure, km: [1], lhs: [lhp], tops: [0], th: lhp, lastK: 1, rsz: rsz,
			path: { str: str, chars: pl.chars, bounds: pl.bounds, yb: yb, ks: ks, ms: ms, adv: adv, dir: dir, rx: rx, ry: ry, cx: W / 2, cy: H / 2, fy: fy, off: off, total: pl.total, P: pl.P } };
		return L._lay;
	}
	/* draw the letters of a path text: full = shadow, outline and fill (the layer), else just the letters in black (for layer styles) */
	function drawPathText(x, t, lay, full) {
		var p = lay.path, ls = t.ls || 0, sz = t.size, sw = full && t.strokeOn ? Math.max(0, t.strokeW || 0) : 0, uOff = Math.max(1, sz * 0.11), uTh = Math.max(1, sz * 0.065), cur = null;
		if ("letterSpacing" in x) x.letterSpacing = "0px"; x.textBaseline = "alphabetic"; x.lineJoin = "round"; x.textAlign = "center";
		var each = function (fn) { p.chars.forEach(function (c, i) { var ch = p.str[i]; if (!ch) return; var fn2 = fontFor(t, p.ms[i], sz * p.ks[i]); if (fn2 !== cur) { setFont(x, fn2); cur = fn2; } x.save(); x.translate(c.x, c.y); x.rotate(c.a); fn(ch, -ls / 2, p.yb[i], p.ks[i], c.w - ls, p.ms[i]); x.restore(); }); };
		var bar = function (k, w, y, mm, f) { if (mm & 4 && w > 0) f(-w / 2 - ls / 2, y + uOff * k, w, uTh * k); };
		if (!full) { x.fillStyle = "#000"; each(function (ch, cx, y, k, w, mm) { if (ch !== " ") x.fillText(ch, cx, y); bar(k, w, y, mm, function (a, b, c2, d) { x.fillRect(a, b, c2, d); }); }); return; }
		if (t.shadowOn) { x.save(); x.shadowColor = t.shadow; x.shadowBlur = t.shadowBlur; x.shadowOffsetX = t.shadowDx; x.shadowOffsetY = t.shadowDy; x.fillStyle = t.color; each(function (ch, cx, y, k, w, mm) { if (ch !== " ") x.fillText(ch, cx, y); bar(k, w, y, mm, function (a, b, c2, d) { x.fillRect(a, b, c2, d); }); }); x.restore(); cur = null; }
		if (sw > 0) { x.strokeStyle = t.stroke; x.lineWidth = sw * 2; each(function (ch, cx, y, k, w, mm) { if (ch !== " ") x.strokeText(ch, cx, y); bar(k, w, y, mm, function (a, b, c2, d) { x.strokeRect(a, b, c2, d); }); }); }
		x.fillStyle = t.color; each(function (ch, cx, y, k, w, mm) { if (ch !== " ") x.fillText(ch, cx, y); bar(k, w, y, mm, function (a, b, c2, d) { x.fillRect(a, b, c2, d); }); });
	}
	/* the ellipse of a path text in image coordinates (centre, half axes, turn), for the overlay guide and hit tests */
	PE.textPathGeom = function (L) {
		if (!L || !L.text || !L.text.pathOn) return null; var lay = PE.textLayout(L); if (!lay || !lay.path) return null; var p = lay.path;
		return { cx: L.cx, cy: L.cy, rx: p.rx * Math.abs(L.sx), ry: p.ry * Math.abs(L.sy), rot: L.rot, lay: lay };
	};
	/* is a point (image coordinates) on a path text's letters: within about one letter height of the line where the letters are? */
	PE.textPathHit = function (L, x, y, slackPx) {
		var g = PE.textPathGeom(L); if (!g) return false; var q = PE.toLayerPt(L, x, y), p = g.lay.path, u = q.x - p.cx, v = q.y - p.cy, d = P.ellipseDist(p.rx, p.ry, u, v);
		if (!p.chars.length) return Math.abs(d) < L.text.size * 0.7 + (slackPx || 0);   // an empty new text: on the line
		// near a letter: each letter's middle sits half a letter height up from where its baseline is (up = the letter's own up)
		var sz = L.text.size, sl = (slackPx || 0) / Math.max(1e-6, Math.abs(L.sx));
		for (var i = 0; i < p.chars.length; i++) { var c = p.chars[i], k = p.ks[i] || 1, h = (0.37 * sz * k - p.yb[i]), mx = c.x + c.ux * h, my = c.y + c.uy * h; if (Math.hypot(q.x - mx, q.y - my) < Math.max(c.w * 0.75, sz * k * 0.6) + sl) return true; }
		return false;
	};
	PE.textLayout = function (L) {
		var t = L.text; if (!t) return null;
		if (t.pathOn) { var pkey = JSON.stringify(["path", PE.fontAvailable(t.font), t.str, fontFor(t, PE.textMask(t)), PE.textRich(t), PE.textSizes(t), t.ls || 0, t.align, t.size, t.strokeOn && t.strokeW, t.shadowOn && [t.shadowBlur, t.shadowDx, t.shadowDy], t.pathRx, t.pathRy, t.pathStart, t.pathDir, t.pathSide, t.pathOff]); if (L._lay && L._lay.key === pkey) return L._lay; return pathLayout(L, t, pkey); } var rich = PE.textRich(t), f = fontFor(t, PE.textMask(t)), dw = PE.doc ? PE.doc.w : 1200, fit = !!(t.fit && t.wrapW > 0 && t.boxH > 0);
		var rsz = PE.textSizes(t), key = JSON.stringify([PE.fontAvailable(t.font), t.str, f, rich, rsz, t.ls || 0, t.wrapW, t.lh, t.align, t.bgOn && t.bgPad, t.strokeOn && t.strokeW, t.shadowOn && [t.shadowBlur, t.shadowDx, t.shadowDy], t.wrapW > 0 ? 0 : dw, fit && t.boxH]);
		if (L._lay && L._lay.key === key) return L._lay;
		var m = lmc || (lmc = mk(8, 8).getContext("2d")), measure = measurer(t, t.size, m);
		// word wrap: an explicit box width (Box width option / the handles on the box), else never wider than 90% of the image so pasted text stays reasonable
		var lim = t.wrapW > 0 ? t.wrapW : Math.max(160, dw * 0.9), lines = P.wrapLines(t.str, lim, measure);
		var lw = lines.map(function (s) { return measure(s.text, s.start); }), mw = t.wrapW > 0 ? t.wrapW : Math.max.apply(null, lw.concat([1])), lhp = t.size * t.lh;
		var km = P.lineScales(lines, rsz), lhs = km.map(function (k) { return lhp * k; }), tops = [], cum = 0; lhs.forEach(function (h) { tops.push(cum); cum += h; }); var lastK = km[km.length - 1] || 1;   // per-character sizes: each line is as tall as its biggest letters
		var ink = inkOver(t, lines, lw, m, km);   // round 9: letters that reach past their own width (italics, script fonts, big sizes) get room so they are never cut off
		var sw = t.strokeOn ? Math.max(0, t.strokeW || 0) : 0, bgp = t.bgOn ? t.bgPad : 0, pad = Math.ceil(bgp + sw + (t.shadowOn ? t.shadowBlur * 2 + Math.max(Math.abs(t.shadowDx), Math.abs(t.shadowDy)) : 0) + Math.max(t.size * 0.15, ink) + 2);
		var lx = lw.map(function (w) { return t.align === "center" ? pad + mw / 2 - w / 2 : t.align === "right" ? pad + mw - w : pad; }), base = lines.map(function (s, i) { return pad + tops[i] + t.size * 0.92 * km[i]; });
		var th = cum + t.size * 0.25 * lastK, bh = fit ? Math.max(t.boxH, th) : th;
		L._lay = { key: key, font: f, rich: rich, lines: lines, lw: lw, lx: lx, base: base, mw: mw, lhp: lhp, pad: pad, bgp: bgp, bh: bh, fit: fit, W: Math.ceil(mw) + pad * 2, H: Math.ceil(Math.max(cum + t.size * 0.3 * lastK, bh + t.size * 0.05)) + pad * 2, size: t.size, measure: measure, km: km, lhs: lhs, tops: tops, th: cum, lastK: lastK, rsz: rsz };
		return L._lay;
	};
	PE.renderText = function (L) {
		// round 11: a text whose pixels were drawn in a web font this browser has not got (yet) keeps them: drawing it again now would switch it to the default font
		var held = PE.textFontHold(L); if (held) { PE.fontNeeded(held); return false; }
		if (L._drawnFont !== "" && L.canvas && L.canvas.width > 4) PE.fontMissingNote(L.text);
		var t = L.text; if (t.pathOn) return renderPathText(L); if (t.fit) { var fs = PE.fitTextSize(L); if (fs) t.size = fs; }
		var lay = PE.textLayout(L), lines = lay.lines, mw = lay.mw, lhp = lay.lhp, bgp = lay.bgp, pad = lay.pad, rich = lay.rich, base = PE.textMask(t), sz = t.size;
		var W = lay.W, H = lay.H; if (W * H > PE.MAXAREA) return;
		var oldW = L.canvas.width, oldH = L.canvas.height, c = mk(W, H), x = c.getContext("2d"), sw = t.strokeOn ? Math.max(0, t.strokeW || 0) : 0;
		if ("letterSpacing" in x) x.letterSpacing = (t.ls || 0) + "px"; x.textBaseline = "alphabetic"; x.lineJoin = "round"; x.textAlign = "left";
		if (t.bgOn) { var inner = Math.ceil(lay.th + sz * 0.3 * lay.lastK - sz * 0.1) - Math.round(sz * 0.05); if (lay.fit) inner = Math.max(inner, Math.ceil(lay.bh)); var bx = pad - bgp, by = pad - bgp, bw = Math.ceil(mw) + bgp * 2, bh = inner + bgp * 2, br = Math.min(t.bgRadius, bw / 2, bh / 2); x.fillStyle = t.bgColor; x.beginPath(); x.moveTo(bx + br, by); x.arcTo(bx + bw, by, bx + bw, by + bh, br); x.arcTo(bx + bw, by + bh, bx, by + bh, br); x.arcTo(bx, by + bh, bx, by, br); x.arcTo(bx, by, bx + bw, by, br); x.closePath(); x.fill(); }
		// underline: scaled to the font size, from the first to the last underlined letter of each run (not the letter spacing after the last one)
		var uOff = Math.max(1, sz * 0.11), uTh = Math.max(1, sz * 0.065), ls = t.ls || 0;
		lines.forEach(function (ln, i) {
			var py = lay.base[i], x0 = lay.lx[i], segs = P.textSegs(rich, lay.rsz, ln.start, ln.end, base), ul = [];
			segs.forEach(function (g) { g.x = x0 + lay.measure(ln.text.slice(0, g.s - ln.start), ln.start); g.txt = ln.text.slice(g.s - ln.start, g.e - ln.start); });
			segs.forEach(function (g) { if (!(g.m & 4)) return; var xe = x0 + lay.measure(ln.text.slice(0, g.e - ln.start), ln.start) - (ls > 0 ? ls : 0), last = ul[ul.length - 1]; if (last && last.e === g.s) { last.e = g.e; last.x1 = xe; last.k = Math.max(last.k, g.k); } else ul.push({ s: g.s, e: g.e, x0: g.x, x1: xe, k: g.k }); });
			ul = ul.filter(function (u) { return u.x1 > u.x0; });
			var draw = function (fn) { segs.forEach(function (g) { setFont(x, fontFor(t, g.m, sz * g.k)); fn(g); }); };
			var bars = function (fn) { ul.forEach(function (u) { fn(u.x0, py + uOff * u.k, u.x1 - u.x0, uTh * u.k); }); };
			if (t.shadowOn) { x.save(); x.shadowColor = t.shadow; x.shadowBlur = t.shadowBlur; x.shadowOffsetX = t.shadowDx; x.shadowOffsetY = t.shadowDy; x.fillStyle = t.color; draw(function (g) { x.fillText(g.txt, g.x, py); }); bars(function (a, b, w, h) { x.fillRect(a, b, w, h); }); x.restore(); }
			if (sw > 0) { x.strokeStyle = t.stroke; x.lineWidth = sw * 2; draw(function (g) { x.strokeText(g.txt, g.x, py); }); bars(function (a, b, w, h) { x.strokeRect(a, b, w, h); }); }
			x.fillStyle = t.color; draw(function (g) { x.fillText(g.txt, g.x, py); }); bars(function (a, b, w, h) { x.fillRect(a, b, w, h); });
		});
		// keep the text's anchor where it was (round 8): left-aligned = its left edge, centred = its centre, right-aligned = its right edge; the top stays put
		var sh = P.textAnchorShift(t.align, { w: oldW, h: oldH, pad: L._pad, mw: L._amw }, { w: W, h: H, pad: pad, mw: mw }), dx = sh.dx, dy = sh.dy, m6 = matrix(L);
		L._pad = pad; L._amw = mw;
		L.cx += m6[0] * dx + m6[2] * dy; L.cy += m6[1] * dx + m6[3] * dy; L.canvas = c; L.rev++;
		L._drawnFont = PE.fontAvailable(t.font) ? t.font : "";   // round 11: what the pixels were drawn in ("" = a fallback: drawing it again later is no loss)
		L._glyph = { c: c, g: textDecor(t) ? textGlyphs(L, lay) : null };
		if (L.mask) { L.mask = null; } if (L.crop) L.crop = P.clampCrop(L.crop, W, H);
	};

	function renderPathText(L) {
		var t = L.text, lay = PE.textLayout(L), W = lay.W, H = lay.H; if (W * H > PE.MAXAREA) return;
		var c = mk(W, H); drawPathText(c.getContext("2d"), t, lay, true);
		L._pad = lay.pad; L._amw = lay.mw; L.canvas = c; L.rev++;   // the ellipse's centre stays where it is (the layer is centred on it)
		L._drawnFont = PE.fontAvailable(t.font) ? t.font : "";
		L._glyph = { c: c, g: textDecor(t) ? textGlyphs(L, lay) : null };
		if (L.mask) { L.mask = null; } if (L.crop) L.crop = P.clampCrop(L.crop, W, H);
	}
	/* round 12: a layer style on a text layer follows the LETTERS, not the text's own Outline / Shadow / background box (a subscriber: "the layer style on
	 * the text is working on the outline, not just the text itself"). textGlyphs = the letters (and underlines) alone, in the same place on a canvas the size
	 * of the layer's; kept with the canvas it belongs to, made again after undo / reopening when the layout still matches the pixels. */
	function textDecor(t) { return !!(t && ((t.strokeOn && t.strokeW > 0) || t.bgOn || t.shadowOn)); }
	function textGlyphs(L, lay) {
		if (lay.path) { var cp = mk(lay.W, lay.H); drawPathText(cp.getContext("2d"), L.text, lay, false); return cp; }
		var t = L.text, c = mk(lay.W, lay.H), x = c.getContext("2d"), rich = lay.rich, base = PE.textMask(t), sz = t.size, uOff = Math.max(1, sz * 0.11), uTh = Math.max(1, sz * 0.065), ls = t.ls || 0;
		if ("letterSpacing" in x) x.letterSpacing = ls + "px"; x.textBaseline = "alphabetic"; x.textAlign = "left"; x.fillStyle = "#000";
		lay.lines.forEach(function (ln, i) {
			var py = lay.base[i], x0 = lay.lx[i];
			P.textSegs(rich, lay.rsz, ln.start, ln.end, base).forEach(function (g) {
				var gx = x0 + lay.measure(ln.text.slice(0, g.s - ln.start), ln.start); setFont(x, fontFor(t, g.m, sz * g.k)); x.fillText(ln.text.slice(g.s - ln.start, g.e - ln.start), gx, py);
				if (g.m & 4) { var xe = x0 + lay.measure(ln.text.slice(0, g.e - ln.start), ln.start) - (ls > 0 ? ls : 0); if (xe > gx) x.fillRect(gx, py + uOff * g.k, xe - gx, uTh * g.k); }
			});
		});
		return c;
	}
	function glyphFor(L) {
		if (L.type !== "text" || !L.text || !textDecor(L.text) || (L.fx && L.fx.tall)) return null;
		var gl = L._glyph; if (gl && gl.c === L.canvas) return gl.g;
		var g = null;
		try { if (!PE.textFontHold(L)) { var lay = PE.textLayout(L); if (lay && lay.W === L.canvas.width && lay.H === L.canvas.height) g = textGlyphs(L, lay); } } catch (e) { g = null; }
		L._glyph = { c: L.canvas, g: g }; return g;
	}
	PE.textGlyphCanvas = glyphFor;

	/* ---------- layer styles (L.fx): Photoshop-style effects (bevel and emboss, stroke, inner / drop shadow, inner / outer glow, satin, colour and
	   gradient overlay, fill opacity) worked out from the layer's visible pixels (mask and crop included), never baked into the layer: change or remove
	   them any time (Layer -> Layer style). The maths is MESPixel.fxPlanes (lib.js); here each plane becomes a canvas in the layer's own pixel space
	   (with a margin round it), cached per layer, so panning and zooming cost nothing. The image's global light (Photoshop's "Use Global Light") is
	   PE.doc.light = {angle, alt}. */
	PE.FXDEF = P.FXDEF;
	function fxOn(L) { return !!(L && L.fx && P.fxAny(L.fx)); }
	PE.hasFx = fxOn;
	PE.light = function () { var d = PE.doc; return d && d.light ? d.light : { angle: 120, alt: 30 }; };
	/* how far (image px) the style reaches past the layer's pixels: for bounding boxes (XCF export) */
	PE.fxReach = function (L) { return fxOn(L) ? P.fxReach(L.fx, PE.light()) : 0; };
	function fxCanvases(L) {
		var f = L.fx, cw = L.canvas.width, ch = L.canvas.height, sc = Math.max(0.01, Math.sqrt(Math.abs(L.sx * L.sy))), lt = PE.light(), key = [L.rev, cw, ch, L.sx, L.sy, L.rot, JSON.stringify(L.crop), JSON.stringify(f), lt.angle, lt.alt, !!L.mask, !!L.maskOff].join("|"), k = L._fxc;
		if (k && k.key === key && k.c === L.canvas) return k.r;
		var reach = P.fxReach(f, lt) / sc, mg = Math.ceil((reach + 2) / 16) * 16, W = cw + mg * 2, H = ch + mg * 2, r = { mg: mg, under: [], over: [], fill: P.fxNorm(f).fill };
		if (W * H > 24e6) { L._fxc = { key: key, c: L.canvas, r: r }; return r; }   // too big to work out in a browser: drawn without the style
		// the shape (alpha) and its distance field only change when the pixels do: cached apart from the effect settings so dragging a slider is quick
		var glyph = glyphFor(L), bkey = [L.rev, cw, ch, mg, JSON.stringify(L.crop), !!L.mask, !!L.maskOff, glyph ? 1 : 0].join("|"), b = L._fxb;
		if (!b || b.key !== bkey || b.c !== L.canvas) {
			var src = mk(W, H), sx = src.getContext("2d"); sx.drawImage(glyph || L.canvas, mg, mg);
			if (L.mask && !L.maskOff) { sx.globalCompositeOperation = "destination-in"; sx.drawImage(L.mask, mg, mg); }
			if (L.crop) { sx.globalCompositeOperation = "destination-in"; sx.fillStyle = "#000"; sx.fillRect(mg + L.crop.x, mg + L.crop.y, L.crop.w, L.crop.h); }
			var id = sx.getImageData(0, 0, W, H), al = new Uint8Array(W * H); for (var i = 0; i < al.length; i++) al[i] = id.data[i * 4 + 3];
			b = L._fxb = { key: bkey, c: L.canvas, alpha: al, sd: P.sdField(al, W, H) };
		}
		// an image vector in the layer's own axes (down-right on the image stays down-right however the layer is turned or flipped)
		var co = Math.cos(L.rot), si = Math.sin(L.rot), geo = { sc: sc, light: lt, vec: function (vx, vy) { return { x: (co * vx + si * vy) / L.sx, y: (-si * vx + co * vy) / L.sy }; } };
		var planes = P.fxPlanes(b.alpha, W, H, f, geo, b);
		planes.forEach(function (pl) {
			var c = mk(W, H), x = c.getContext("2d"), d = x.createImageData(W, H), dd = d.data, a = pl.a, n = W * H, any = false;
			if (pl.rgba) { var g = pl.rgba; for (var j = 0; j < n; j++) { var v = a[j] * g[j * 4 + 3]; if (v < 0.5) continue; any = true; dd[j * 4] = g[j * 4]; dd[j * 4 + 1] = g[j * 4 + 1]; dd[j * 4 + 2] = g[j * 4 + 2]; dd[j * 4 + 3] = v; } }
			else { var R = pl.rgb[0], G = pl.rgb[1], B = pl.rgb[2]; for (var q = 0; q < n; q++) { var w = a[q]; if (w < 0.002) continue; any = true; dd[q * 4] = R; dd[q * 4 + 1] = G; dd[q * 4 + 2] = B; dd[q * 4 + 3] = w * 255 + 0.5; } }
			if (!any) return; x.putImageData(d, 0, 0); (pl.under ? r.under : r.over).push({ c: c, mode: pl.mode || "source-over", op: pl.op == null ? 1 : +pl.op, k: pl.k });
		});
		L._fxc = { key: key, c: L.canvas, r: r }; return r;
	}
	PE.fxCanvases = fxCanvases;

	/* ---------- compositing ---------- */
	function clipCrop(x, L) { var cr = L.crop; if (!cr) return; x.beginPath(); x.rect(cr.x - L.canvas.width / 2, cr.y - L.canvas.height / 2, cr.w, cr.h); x.clip(); }
	/* round 10: Quick adjust (L.adj, adjust.js): the layer's pixels with the sliders / filter applied, cached per layer. While a slider is being
	 * dragged (L._adjLive) a big layer is worked out on a copy of at most ~1.2 megapixels (drawn stretched), then once at full size when it stops.
	 * PE.adjBefore = the Before / After button: draw the layers without their adjustments. */
	PE.adjCanvas = function (L) {
		if (!L.adj || PE.adjBefore || !P.adjAny(L.adj) || L.type === "group") return null;
		var cw = L.canvas.width, ch = L.canvas.height, big = cw * ch > 1.25e6, live = big && L._adjLive, k = live ? Math.sqrt(1.2e6 / (cw * ch)) : 1;
		var key = [L.rev, cw, ch, JSON.stringify(L.adj), live ? 1 : 0].join("|"), c0 = L._adjc;
		if (c0 && c0.key === key && c0.src === L.canvas) return c0.c;
		var w = Math.max(1, Math.round(cw * k)), h = Math.max(1, Math.round(ch * k)), c = mk(w, h), x = c.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(L.canvas, 0, 0, w, h);
		try { var id = x.getImageData(0, 0, w, h); P.quickAdjust(id.data, L.adj); x.putImageData(id, 0, 0); } catch (e) { return null; }
		L._adjc = { key: key, src: L.canvas, c: c }; return c;
	};
	function drawLayer(ctx, L, base, tmpKey, w, h) {
		if (PE.isGroup(L) || !L.visible) return; var op = L.opacity; for (var gp = L._p; gp; gp = gp._p) { if (!gp.visible) return; op *= gp.opacity; } if (op <= 0) return;
		var src = L.preview || (L.adj ? PE.adjCanvas(L) : null) || L.canvas, cw = L.canvas.width, ch = L.canvas.height, m = matrix(L), fx = fxOn(L) && !L.noFx ? fxCanvases(L) : null, msk = L.mask && !L.maskOff ? L.mask : null;
		if (L.mask && L.viewMask && PE.maskView) { src = PE.maskView(L); msk = null; fx = null; }   // Alt-click on the mask box: show the mask itself (white = shown)
		var needTmp = msk || L.live || fx;
		if (fx && fx.under.length) {   // drop shadow, outer glow, outside stroke / bevel: under the layer, blended with what is below it (their own blend modes)
			ctx.save(); ctx.setTransform(base[0] * m[0] + base[2] * m[1], base[1] * m[0] + base[3] * m[1], base[0] * m[2] + base[2] * m[3], base[1] * m[2] + base[3] * m[3], base[0] * m[4] + base[2] * m[5] + base[4], base[1] * m[4] + base[3] * m[5] + base[5]);
			ctx.imageSmoothingQuality = "high";
			fx.under.forEach(function (u) { ctx.globalAlpha = op * u.op; ctx.globalCompositeOperation = u.mode; ctx.drawImage(u.c, -cw / 2 - fx.mg, -ch / 2 - fx.mg); }); ctx.restore();
		}
		if (!needTmp) {
			ctx.save(); ctx.globalAlpha = op; ctx.globalCompositeOperation = L.blend;
			ctx.setTransform(base[0] * m[0] + base[2] * m[1], base[1] * m[0] + base[3] * m[1], base[0] * m[2] + base[2] * m[3], base[1] * m[2] + base[3] * m[3], base[0] * m[4] + base[2] * m[5] + base[4], base[1] * m[4] + base[3] * m[5] + base[5]);
			clipCrop(ctx, L); ctx.drawImage(src, -cw / 2, -ch / 2, cw, ch); ctx.restore(); return;
		}
		var t = PE.tmp(tmpKey, w, h), tx = t.getContext("2d");
		tx.save(); tx.setTransform(base[0] * m[0] + base[2] * m[1], base[1] * m[0] + base[3] * m[1], base[0] * m[2] + base[2] * m[3], base[1] * m[2] + base[3] * m[3], base[0] * m[4] + base[2] * m[5] + base[4], base[1] * m[4] + base[3] * m[5] + base[5]);
		tx.imageSmoothingQuality = "high"; tx.imageSmoothingEnabled = ctx.imageSmoothingEnabled;
		clipCrop(tx, L);
		if (fx && fx.fill < 1) tx.globalAlpha = fx.fill;   // fill opacity fades the pixels, not the effects
		tx.drawImage(src, -cw / 2, -ch / 2, cw, ch); tx.globalAlpha = 1;
		if (L.live && L.live.target !== "mask") { tx.globalCompositeOperation = L.live.erase ? "destination-out" : "source-over"; tx.globalAlpha = L.live.alpha; tx.drawImage(L.live.buf, -cw / 2, -ch / 2); tx.globalAlpha = 1; }
		if (msk) {
			tx.globalCompositeOperation = "destination-in";
			if (L.live && L.live.target === "mask") { var mm = PE.tmp(tmpKey + "m", L.mask.width, L.mask.height), mc = mm.getContext("2d"); mc.drawImage(L.mask, 0, 0); mc.globalCompositeOperation = L.live.erase ? "destination-out" : "source-over"; mc.globalAlpha = L.live.alpha; mc.drawImage(L.live.buf, 0, 0); tx.drawImage(mm, -cw / 2, -ch / 2); }
			else tx.drawImage(L.mask, -cw / 2, -ch / 2);
		}
		tx.restore();
		if (fx && fx.over.length) {   // inner shadow / glow, satin, overlays, the inside of a bevel, an inside stroke: on the layer, clipped to its shape
			tx.save(); tx.setTransform(base[0] * m[0] + base[2] * m[1], base[1] * m[0] + base[3] * m[1], base[0] * m[2] + base[2] * m[3], base[1] * m[2] + base[3] * m[3], base[0] * m[4] + base[2] * m[5] + base[4], base[1] * m[4] + base[3] * m[5] + base[5]);
			tx.imageSmoothingQuality = "high"; tx.imageSmoothingEnabled = ctx.imageSmoothingEnabled;
			fx.over.forEach(function (o) { tx.globalAlpha = o.op; tx.globalCompositeOperation = o.mode; tx.drawImage(o.c, -cw / 2 - fx.mg, -ch / 2 - fx.mg); });
			tx.restore();
		}
		ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = op; ctx.globalCompositeOperation = L.blend; ctx.drawImage(t, 0, 0); ctx.restore();
	}
	PE.drawLayer = drawLayer;
	/* the whole picture as a document-size canvas (export, copy merged, thumbnails) */
	PE.flatten = function (o) {
		o = o || {}; var d = PE.doc; PE.relink(); var sc = o.scale || 1, W = Math.max(1, Math.round(d.w * sc)), H = Math.max(1, Math.round(d.h * sc)), c = mk(W, H), x = c.getContext("2d");
		if (o.fill) { x.fillStyle = o.fill; x.fillRect(0, 0, W, H); }
		x.imageSmoothingQuality = "high";
		d.layers.forEach(function (L) { if (o.only && o.only.indexOf(L) < 0) return; drawLayer(x, L, [sc, 0, 0, sc, 0, 0], "exp", W, H); });
		return c;
	};
	PE.invalidate = function () { if (PE._raf) return; PE._raf = requestAnimationFrame(function () { PE._raf = 0; PE.render(); PE.drawOverlay(); }); };
	PE.invalidateOverlay = function () { if (PE._oraf) return; PE._oraf = requestAnimationFrame(function () { PE._oraf = 0; PE.drawOverlay(); }); };

	/* ---------- view ---------- */
	PE.toDoc = function (cx, cy) { var r = PE.els.over.getBoundingClientRect(), v = PE.view; return { x: (cx - r.left - v.px) / v.zoom, y: (cy - r.top - v.py) / v.zoom }; };
	PE.toScreen = function (x, y) { var v = PE.view; return { x: x * v.zoom + v.px, y: y * v.zoom + v.py }; };
	/* grow = the Fit button / Ctrl+0 / View > Fit on screen: also zoom IN so a small picture fills the space (2026-12-12);
	   other fits (opening, pasting, new document) stop at 100% so a small picture is not blown up by itself */
	PE.fit = function (pad, grow) {
		var v = PE.view, d = PE.doc; if (!d || !v.w) return; pad = pad == null ? 24 : pad;
		var z = Math.min((v.w - pad * 2) / d.w, (v.h - pad * 2) / d.h); v.zoom = Math.min(Math.max(z, 0.02), grow ? 32 : 1); v.px = (v.w - d.w * v.zoom) / 2; v.py = (v.h - d.h * v.zoom) / 2; PE.emit("view"); PE.invalidate();
	};
	PE.setZoom = function (z, sx, sy) {
		var v = PE.view; z = Math.min(64, Math.max(0.02, z)); if (sx == null) { sx = v.w / 2; sy = v.h / 2; }
		var dx = (sx - v.px) / v.zoom, dy = (sy - v.py) / v.zoom; v.zoom = z; v.px = sx - dx * z; v.py = sy - dy * z; PE.emit("view"); PE.invalidate();
	};
	PE.panBy = function (dx, dy) { PE.view.px += dx; PE.view.py += dy; PE.emit("view"); PE.invalidate(); };
	var checker = null;
	function checkerPattern(ctx, dpr, dark) {
		var s = Math.round(8 * dpr), c = mk(s * 2, s * 2), x = c.getContext("2d");
		x.fillStyle = dark ? "#3a3a3a" : "#ffffff"; x.fillRect(0, 0, s * 2, s * 2); x.fillStyle = dark ? "#2e2e2e" : "#cfcfcf"; x.fillRect(0, 0, s, s); x.fillRect(s, s, s, s);
		return ctx.createPattern(c, "repeat");
	}
	PE.render = function () {
		var v = PE.view, c = PE.els.main; if (!c || !v.w) return;
		var W = Math.round(v.w * v.dpr), H = Math.round(v.h * v.dpr);
		if (c.width !== W || c.height !== H) { c.width = W; c.height = H; checker = null; }
		var ctx = c.getContext("2d"); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = "#1b1b1f"; ctx.fillRect(0, 0, W, H);
		var d = PE.doc; if (!d) return; PE.relink();
		var z = v.zoom * v.dpr, ox = v.px * v.dpr, oy = v.py * v.dpr, rx = ox, ry = oy, rw = d.w * z, rh = d.h * z;
		ctx.save(); ctx.shadowColor = "rgba(0,0,0,0.6)"; ctx.shadowBlur = 18 * v.dpr; ctx.fillStyle = "#000"; ctx.fillRect(rx, ry, rw, rh); ctx.restore();
		ctx.save(); ctx.beginPath(); ctx.rect(rx, ry, rw, rh); ctx.clip();
		if (!checker) checker = checkerPattern(ctx, v.dpr, true);
		ctx.fillStyle = PE.docBg || checker; ctx.fillRect(rx, ry, rw, rh);
		var comp = PE.tmp("comp", W, H), cx = comp.getContext("2d"); cx.imageSmoothingEnabled = z < 2; cx.imageSmoothingQuality = "high";
		var base = [z, 0, 0, z, ox, oy];
		d.layers.forEach(function (L) { drawLayer(cx, L, base, "lt", W, H); });
		ctx.drawImage(comp, 0, 0);
		if (PE.showGrid && z >= 6) { ctx.strokeStyle = "rgba(128,128,128,0.35)"; ctx.lineWidth = 1; ctx.beginPath(); for (var gx = 0; gx <= d.w; gx++) { ctx.moveTo(Math.round(rx + gx * z) + 0.5, ry); ctx.lineTo(Math.round(rx + gx * z) + 0.5, ry + rh); } for (var gy = 0; gy <= d.h; gy++) { ctx.moveTo(rx, Math.round(ry + gy * z) + 0.5); ctx.lineTo(rx + rw, Math.round(ry + gy * z) + 0.5); } ctx.stroke(); }
		ctx.restore();
	};

	/* ---------- selection (a document-size canvas, alpha = how selected) ---------- */
	function selCanvas() { if (!PE.sel) PE.sel = { c: mk(PE.doc.w, PE.doc.h), ver: 0 }; return PE.sel; }
	PE.selChanged = function () { var s = PE.sel; if (s) { s.ver++; s.u8 = null; s.bb = undefined; } PE.emit("sel"); PE.invalidateOverlay(); };
	/* shape(ctx): draws the new region in white; mode "new" | "add" | "sub" | "int" */
	PE.selShape = function (draw, mode) {
		if (!PE.sel && (mode === "sub" || mode === "int")) mode = "new"; /* nothing to subtract from: start a selection instead of making an empty one */
		var d = PE.doc, s = selCanvas(), n = mk(d.w, d.h), nx = n.getContext("2d"); nx.fillStyle = "#fff"; draw(nx);
		PE.selCombine(n, mode);
	};
	PE.selCombine = function (n, mode) {
		if (!PE.sel && (mode === "sub" || mode === "int")) mode = "new";
		var s = selCanvas(), x = s.c.getContext("2d");
		if (mode === "add") { x.globalCompositeOperation = "source-over"; x.drawImage(n, 0, 0); }
		else if (mode === "sub") { x.globalCompositeOperation = "destination-out"; x.drawImage(n, 0, 0); }
		else if (mode === "int") { x.globalCompositeOperation = "destination-in"; x.drawImage(n, 0, 0); }
		else { x.globalCompositeOperation = "copy"; x.drawImage(n, 0, 0); }
		x.globalCompositeOperation = "source-over"; PE.selChanged(); PE.selTrim();
	};
	PE.selMask = function () { var s = PE.sel; if (!s) return null; if (!s.u8) { var d = s.c.getContext("2d").getImageData(0, 0, s.c.width, s.c.height).data, u = new Uint8Array(s.c.width * s.c.height); for (var i = 0; i < u.length; i++) u[i] = d[i * 4 + 3]; s.u8 = u; } return s.u8; };
	PE.selBounds = function () { var s = PE.sel; if (!s) return null; if (s.bb === undefined) s.bb = P.maskBounds(PE.selMask(), s.c.width, s.c.height); return s.bb; };
	PE.selTrim = function () { if (PE.sel && !PE.selBounds()) { PE.sel = null; PE.emit("sel"); PE.invalidateOverlay(); } };
	PE.selFromMask = function (u8, mode) {
		var d = PE.doc, n = mk(d.w, d.h), x = n.getContext("2d"), id = x.createImageData(d.w, d.h), a = id.data;
		for (var i = 0; i < u8.length; i++) { a[i * 4] = a[i * 4 + 1] = a[i * 4 + 2] = 255; a[i * 4 + 3] = u8[i]; }
		x.putImageData(id, 0, 0); PE.selCombine(n, mode || "new");
	};
	PE.selAll = function () { PE.selShape(function (x) { x.fillRect(0, 0, PE.doc.w, PE.doc.h); }, "new"); };
	PE.selClear = function () { if (PE.sel) { PE.lastSel = { c: clone(PE.sel.c), ell: PE.sel.ell || null, w: PE.doc.w, h: PE.doc.h }; PE.sel = null; PE.emit("sel"); PE.invalidateOverlay(); } };
	/* 2026-12-03: bring back the selection that was last deselected (Photoshop's Select > Reselect, Ctrl+Shift+D) */
	PE.selReselect = function () { var r = PE.lastSel, d = PE.doc; if (!d || !r || r.w !== d.w || r.h !== d.h) { PE.toast && PE.toast("Nothing to reselect: make a selection, deselect it, then this brings it back"); return false; } PE.selCombine(r.c, "new"); if (PE.sel) PE.sel.ell = r.ell; PE.commit("Reselect"); return true; };
	PE.selInvert = function () { var d = PE.doc; if (!PE.sel) { PE.selAll(); return; } var m = P.invertMask(PE.selMask()); PE.selFromMask(m, "new"); };
	PE.selGrow = function (r, grow) { if (!PE.sel) return; var d = PE.doc; PE.selFromMask(P.growShrinkMask(PE.selMask(), d.w, d.h, r, grow), "new"); };
	PE.selFeather = function (r) { if (!PE.sel) return; var d = PE.doc; PE.selFromMask(P.featherMask(PE.selMask(), d.w, d.h, r), "new"); };
	/* the selection cut out for a doc-space rect, drawn into ctx (destination-in) so a dab / shape stays inside it */
	PE.restrictToSel = function (ctx, x, y, w, h) {
		if (!PE.sel) return; var sc = PE.sel.c, sx = Math.max(0, x), sy = Math.max(0, y), sw = Math.min(sc.width, x + w) - sx, sh = Math.min(sc.height, y + h) - sy;
		ctx.save(); ctx.globalCompositeOperation = "destination-in"; ctx.setTransform(1, 0, 0, 1, 0, 0);
		if (sw <= 0 || sh <= 0) { ctx.clearRect(0, 0, w, h); ctx.restore(); return; }
		var cc = PE.tmp("selcrop", Math.ceil(w), Math.ceil(h)); cc.getContext("2d").drawImage(sc, sx, sy, sw, sh, sx - x, sy - y, sw, sh);
		ctx.drawImage(cc, 0, 0); ctx.restore();
	};

	/* ---------- pixel operations on a layer (adjustments, filters, fills), limited to the selection ---------- */
	PE.layerData = function (L) { return L.canvas.getContext("2d").getImageData(0, 0, L.canvas.width, L.canvas.height); };
	PE.selMaskForLayer = function (L) {
		if (!PE.sel) return null; var o = PE.origin(L), w = L.canvas.width, h = L.canvas.height, m = PE.selMask(), sw = PE.sel.c.width, sh = PE.sel.c.height, out = new Uint8Array(w * h);
		for (var y = 0; y < h; y++) { var dy = y + o.y; if (dy < 0 || dy >= sh) continue; for (var x = 0; x < w; x++) { var dx = x + o.x; if (dx >= 0 && dx < sw) out[y * w + x] = m[dy * sw + dx]; } }
		return out;
	};
	PE.applyPixels = function (L, fn, label, noCommit) {
		if (!PE.prepare(L, false, true)) return false;
		var id = PE.layerData(L), before = PE.sel ? new Uint8ClampedArray(id.data) : null; fn(id.data, id.width, id.height);
		if (before) P.blendByMask(before, id.data, PE.selMaskForLayer(L));
		L.canvas.getContext("2d").putImageData(id, 0, 0); L.rev++; PE.invalidate(); if (!noCommit) PE.commit(label); return true;
	};

	/* ---------- history ---------- */
	var H = PE.hist = { stack: [], idx: -1 };
	function snapLayer(L) {
		var s = L._snap; if (!s || s.rev !== L.rev || (L.mask ? !s.m : !!s.m)) { s = L._snap = { rev: L.rev, c: clone(L.canvas), m: L.mask ? clone(L.mask) : null }; }
		return { meta: { id: L.id, _pad: L._pad, _amw: L._amw, group: L.group, collapsed: L.collapsed, name: L.name, type: L.type, cx: L.cx, cy: L.cy, sx: L.sx, sy: L.sy, rot: L.rot, visible: L.visible, opacity: L.opacity, blend: L.blend, locked: L.locked, text: L.text ? JSON.parse(JSON.stringify(L.text)) : null, eq: L.eq ? JSON.parse(JSON.stringify(L.eq)) : null, shape: L.shape ? JSON.parse(JSON.stringify(L.shape)) : null, editMask: L.editMask, maskOff: !!L.maskOff, src: L.src || null, crop: L.crop ? Object.assign({}, L.crop) : null, fx: L.fx ? JSON.parse(JSON.stringify(L.fx)) : null, adj: L.adj ? JSON.parse(JSON.stringify(L.adj)) : null }, snap: s };
	}
	var lastSel = { ver: -1, obj: null };
	function takeSnapshot(label) {
		var d = PE.doc, sel = null;
		if (PE.sel) { if (lastSel.obj && lastSel.ver === PE.sel.ver && lastSel.c === PE.sel.c) sel = lastSel.snap; else { sel = clone(PE.sel.c); lastSel = { ver: PE.sel.ver, c: PE.sel.c, snap: sel, obj: PE.sel }; } }
		return { label: label, w: d.w, h: d.h, active: d.activeId, layers: d.layers.map(snapLayer), sel: sel, comps: JSON.stringify(d.comps || []), light: d.light ? Object.assign({}, d.light) : null, t: Date.now() };
	}
	function sameState(a, b) {   // round 9: a commit that changes nothing (a style set back to what it was, a flush right after a step) adds no undo step
		if (!a || !b || a.w !== b.w || a.h !== b.h || a.active !== b.active || a.sel !== b.sel || a.comps !== b.comps || JSON.stringify(a.light) !== JSON.stringify(b.light) || a.layers.length !== b.layers.length) return false;
		for (var i = 0; i < a.layers.length; i++) { var x = a.layers[i], y = b.layers[i]; if (x.snap !== y.snap) return false; if (JSON.stringify(x.meta) !== JSON.stringify(y.meta)) return false; }
		return true;
	}
	PE.commit = function (label) {
		if (!PE.doc) return; var snap = takeSnapshot(label);
		if (H.idx >= 0 && H.idx === H.stack.length - 1 && sameState(H.stack[H.idx], snap)) { PE.emit("layers"); PE.invalidate(); return; }
		PE.dirty = true;
		H.stack.length = H.idx + 1; H.stack.push(snap); H.idx = H.stack.length - 1;
		var budget = PE.HISTMEM, total = function () { var seen = new Set(), t = 0; H.stack.forEach(function (e) { e.layers.forEach(function (l) { if (!seen.has(l.snap)) { seen.add(l.snap); t += l.snap.c.width * l.snap.c.height * 4 + (l.snap.m ? l.snap.m.width * l.snap.m.height * 4 : 0); } }); }); return t; };
		while (H.stack.length > 2 && (H.stack.length > 100 || total() > budget)) { H.stack.shift(); H.idx--; }
		PE.emit("history"); PE.emit("layers"); PE.invalidate(); PE.scheduleAutosave && PE.scheduleAutosave();
	};
	function restore(e) {
		var d = PE.doc, shown = d.layers; d.w = e.w; d.h = e.h; d.layers = e.layers.map(function (l) {
			var L = PE.makeLayer({ canvas: clone(l.snap.c), type: l.meta.type, name: l.meta.name, text: l.meta.text }); for (var k in l.meta) if (k !== "text" && k !== "eq" && k !== "shape" && k !== "crop" && k !== "fx" && k !== "adj") L[k] = l.meta[k]; L.adj = l.meta.adj ? JSON.parse(JSON.stringify(l.meta.adj)) : null; L.crop = l.meta.crop ? Object.assign({}, l.meta.crop) : null; L.fx = l.meta.fx ? JSON.parse(JSON.stringify(l.meta.fx)) : null; L.text = l.meta.text ? JSON.parse(JSON.stringify(l.meta.text)) : null; L.eq = l.meta.eq ? JSON.parse(JSON.stringify(l.meta.eq)) : null; L.shape = l.meta.shape ? JSON.parse(JSON.stringify(l.meta.shape)) : null;
			L.mask = l.snap.m ? clone(l.snap.m) : null; L.rev = l.snap.rev; L._snap = l.snap; return L; });
		P.carryUiState(shown, d.layers, ["collapsed"]);   // undo / redo never folds or unfolds a group (round 8)
		d.comps = JSON.parse(e.comps || "[]"); d.light = e.light ? Object.assign({}, e.light) : null; d.activeId = e.active; if (!PE.layerById(d.activeId) && d.layers.length) d.activeId = d.layers[d.layers.length - 1].id;
		PE.sel = e.sel ? { c: clone(e.sel), ver: ++PE.selSeq } : null; PE.relink(); PE.emit("sel"); PE.emit("history"); PE.emit("layers"); PE.emit("comps"); PE.emit("docsize"); PE.invalidate(); PE.scheduleAutosave && PE.scheduleAutosave();
	}
	PE.selSeq = 1000;
	/* round 9: changes that are written to the history a moment later (a text being typed, a style slider, arrow-key nudges, the opacity slider)
	 * are registered here, and Undo / Redo / a click in History first writes them. Before, Undo jumped over them: it threw away the unsaved
	 * change AND the step before it (with a text open since the picture was opened, that was straight back to the opened file). */
	var pending = {};
	PE.later = function (key, fn, ms) { var p = pending[key]; if (p) clearTimeout(p.t); var job = { fn: fn }; job.t = setTimeout(function () { if (pending[key] === job) delete pending[key]; fn(); }, ms); pending[key] = job; };
	PE.cancelLater = function (key) { var p = pending[key]; if (p) { clearTimeout(p.t); delete pending[key]; } };
	PE.flushPending = function () {
		Object.keys(pending).forEach(function (k) { var p = pending[k]; delete pending[k]; clearTimeout(p.t); try { p.fn(); } catch (e) {} });
		if (PE.textEditing && PE.textEditing()) PE.endTextEdit(false);
	};
	PE.hasPending = function () { return Object.keys(pending).length > 0; };
	PE.hasPendingKey = function (k) { return !!pending[k]; };
	PE.undo = function () { if (PE.pointerBusy && PE.pointerBusy()) return; PE.flushPending(); if (H.idx > 0) { H.idx--; restore(H.stack[H.idx]); } };
	PE.redo = function () { if (PE.pointerBusy && PE.pointerBusy()) return; PE.flushPending(); if (H.idx < H.stack.length - 1) { H.idx++; restore(H.stack[H.idx]); } };
	PE.gotoHistory = function (i) { PE.flushPending(); if (i >= 0 && i < H.stack.length && i !== H.idx) { H.idx = i; restore(H.stack[i]); } };
	/* opening a file is the first step of its history: "New document" (the empty canvas made on the way) is not something to undo back to */
	PE.historyStartHere = function () { if (H.idx >= 0) { H.stack = [H.stack[H.idx]]; H.idx = 0; PE.emit("history"); } };

	/* ---------- documents ---------- */
	PE.newDoc = function (w, h, bg, name) {
		w = Math.round(w); h = Math.round(h); if (!(w > 0 && h > 0) || w > PE.MAXPX || h > PE.MAXPX || w * h > PE.MAXAREA) { PE.toast(PE.SMALLDEV ? "That size is too large for a phone or tablet (about " + mp(PE.MAXAREA, 1) + " megapixels at most)" : "That size is too large for a browser (max " + PE.MAXPX + " px a side)"); return false; }
		if (PE.beforeNewDoc) PE.beforeNewDoc(null);   // round 13: tabs.js keeps the open document in its own tab
		PE.doc = { w: w, h: h, layers: [], activeId: 0, next: 1, name: name || "Untitled", comps: [], pid: P.newProjectId() }; PE.sel = null; H.stack = []; H.idx = -1; lastSel = { ver: -1 };
		var L = PE.makeLayer({ name: bg ? "Background" : "Layer 1" }); if (bg) { var x = L.canvas.getContext("2d"); x.fillStyle = bg; x.fillRect(0, 0, w, h); }
		PE.doc.layers.push(L); PE.doc.activeId = L.id; PE.commit("New document"); PE.dirty = false; PE.emit("docsize"); PE.emit("sel"); PE.fit(); return true;
	};
	PE.openImageSource = function (src, name, meta) {
		var w = src.naturalWidth || src.width, h = src.naturalHeight || src.height, w0 = w, h0 = h;
		var fs = PE.fitSource(src); src = fs.src; w = fs.w; h = fs.h; if (fs.scaled) setTimeout(function () { PE.toast(PE.scaledNote(fs), 9000); }, 350);   // after the "opened" messages
		if (!PE.newDoc(w, h, null, I.baseName(name || "image"))) return false;
		var L = PE.doc.layers[0]; L.name = "Background"; L.canvas.getContext("2d").drawImage(src, 0, 0); if (src.close) src.close(); L.rev++; L.src = PE.mkSrc(meta || { how: "open", file: name }, w0, h0); PE.doc.file = L.src; PE.commit("Open " + (name || "image")); PE.historyStartHere(); PE.dirty = false; PE.fit(); return true;
	};
	PE.decodeFile = function (file) {
		if (window.createImageBitmap && !PE.SMALLDEV && !/svg/.test(file.type)) return createImageBitmap(file)   /* a phone reads a huge photo through <img>, which it can shrink while reading */
			.catch(function () { return viaImg(file); });
		return viaImg(file);
	};
	function viaImg(file) { return new Promise(function (res, rej) { var u = URL.createObjectURL(file), im = new Image(); im.onload = function () { URL.revokeObjectURL(u); res(im); }; im.onerror = function () { URL.revokeObjectURL(u); rej(new Error("Can't read this image")); }; im.src = u; }); }
	/* add an image / canvas as a new layer, centred (scaled down if bigger than the document) */
	PE.placeSource = function (src, name, at, meta) {
		var w0 = src.naturalWidth || src.width, h0 = src.naturalHeight || src.height, fs = PE.fitSource(src), w = fs.w, h = fs.h, c = fs.scaled ? fs.src : mk(w, h); if (!fs.scaled) c.getContext("2d").drawImage(src, 0, 0);
		var L = PE.makeLayer({ canvas: c, name: name || "Layer", cx: at ? at.x : PE.doc.w / 2, cy: at ? at.y : PE.doc.h / 2, src: meta ? PE.mkSrc(meta, w0, h0) : null });
		var fitted = 0; if (!at && !PE.placeFull && (w > PE.doc.w || h > PE.doc.h)) { var s = Math.min(PE.doc.w / w, PE.doc.h / h); L.sx = L.sy = s; fitted = s; }   // PE.placeFull = Edit → "Paste big pictures at their original size"
		if (!at) { L.cx = Math.round(PE.doc.w / 2 * 2) / 2; L.cy = Math.round(PE.doc.h / 2 * 2) / 2; if (PE.isIdentity(L)) { L.cx = Math.round(L.cx - w / 2) + w / 2; L.cy = Math.round(L.cy - h / 2) + h / 2; } }
		PE.addLayer(L); PE.commit("Place " + (name || "image"));
		if (fitted) PE.toast("Shrunk to " + Math.round(fitted * 100) + "% to fit the canvas. Right-click the layer → Original size (100%) for its real size", 5000);
		return L;
	};
	/* scale 100%: the layer's pixels at their real size (keeps its turn, flip and centre). Not for groups or equations (those draw at 2× and show at ½) */
	PE.canOriginalSize = function (L) { return !!L && !PE.isGroup(L) && !L.eq && !(Math.abs(Math.abs(L.sx) - 1) < 1e-6 && Math.abs(Math.abs(L.sy) - 1) < 1e-6); };
	PE.originalSize = function (L) {
		L = L || PE.active(); if (!L) { PE.toast("Select a layer first"); return; }
		if (PE.isGroup(L)) { PE.toast("Pick one layer inside the group: a group has no size of its own"); return; }
		if (L.eq) { PE.toast("Equations are drawn sharp at any size: change their size in the equation editor"); return; }
		if (!PE.canOriginalSize(L)) { PE.toast("“" + L.name + "” is already at its original size (100%)"); return; }
		if (L.locked) { PE.toast("Unlock the layer first"); return; }
		L.sx = L.sx < 0 ? -1 : 1; L.sy = L.sy < 0 ? -1 : 1; L.rev++; PE.invalidate(); PE.commit("Original size"); PE.emit("layers");
		PE.toast("“" + L.name + "” is at its original size: " + L.canvas.width + " × " + L.canvas.height + " px");
	};

	/* ---------- layer commands ---------- */
	PE.newRasterLayer = function (name) { PE.addLayer(PE.makeLayer({ name: name || "Layer " + PE.doc.next })); PE.commit("New layer"); };
	/* a detached copy of one layer with everything on it: pixels, size / turn / flip, place, text, mask, crop, layer style, quick adjust (used by Duplicate and Copy / Paste) */
	PE.copyLayerObj = function (B, suffix) {
		var n = PE.makeLayer({ canvas: clone(B.canvas), type: B.type, name: B.name + (suffix || ""), text: B.text ? JSON.parse(JSON.stringify(B.text)) : null });
		["cx", "cy", "sx", "sy", "rot", "visible", "opacity", "blend", "collapsed", "_pad", "_amw", "_drawnFont"].forEach(function (k) { if (B[k] !== undefined) n[k] = B[k]; }); if (B.eq) n.eq = JSON.parse(JSON.stringify(B.eq)); if (B.shape) n.shape = JSON.parse(JSON.stringify(B.shape)); if (B.mask) n.mask = clone(B.mask); if (B.src) n.src = Object.assign({}, B.src, { copy: true }); if (B.crop) n.crop = Object.assign({}, B.crop); if (B.fx) n.fx = JSON.parse(JSON.stringify(B.fx)); if (B.adj) n.adj = JSON.parse(JSON.stringify(B.adj)); return n;
	};
	/* Duplicate / Delete act on every picked layer (Layers panel Ctrl / Shift-click or the Move tool's multi-pick), as ONE undo step; a group stands for
	   its members. With nothing extra picked they act on the active layer as before. (A subscriber picked many layers and only one was deleted.) */
	function pickedRoots(L) {
		if (L) return [L]; var set = PE.moveSet ? PE.moveSet() : []; if (set.length) return set; var A = PE.active(); return A ? [A] : [];
	}
	function dupOne(L) {
		var d = PE.doc, block = PE.blockOf(L), map = {}, copies = block.map(function (B) {
			var n = PE.copyLayerObj(B, B === L ? " copy" : ""); map[B.id] = n; return n; });
		copies.forEach(function (n, i) { var B = block[i]; n.group = B === L ? L.group : (map[B.group] ? map[B.group].id : L.group); });
		var at = d.layers.indexOf(L) + 1; Array.prototype.splice.apply(d.layers, [at, 0].concat(copies)); return copies[copies.length - 1];
	}
	PE.duplicateLayer = function (L) {
		var d = PE.doc; if (!d) return; var list = pickedRoots(L); if (!list.length) return;
		list.sort(function (a, b) { return d.layers.indexOf(b) - d.layers.indexOf(a); });   // top first, so inserting copies never shifts the ones still to do
		var tops = list.map(dupOne); d.activeId = tops[0].id; PE.relink();
		if (list.length > 1 && PE.setMulti) PE.setMulti(tops.map(function (n) { return n.id; }));
		PE.commit(list.length > 1 ? "Duplicate " + list.length + " layers" : "Duplicate " + (PE.isGroup(list[0]) ? "group" : "layer"));
	};
	PE.deleteLayer = function (L) {
		var d = PE.doc; if (!d) return; var list = pickedRoots(L); if (!list.length) return;
		var gone = []; list.forEach(function (R) { PE.blockOf(R).forEach(function (B) { if (gone.indexOf(B) < 0) gone.push(B); }); });
		var i = Math.min.apply(null, gone.map(function (B) { return d.layers.indexOf(B); }));
		d.layers = d.layers.filter(function (x) { return gone.indexOf(x) < 0; });
		if (!d.layers.length) d.layers.push(PE.makeLayer({ name: "Layer 1" })); d.activeId = d.layers[Math.max(0, Math.min(i, d.layers.length - 1))].id; PE.relink();
		if (PE.setMulti) PE.setMulti([]);
		PE.commit(list.length > 1 ? "Delete " + list.length + " layers" : "Delete " + (PE.isGroup(list[0]) ? "group" : "layer"));
	};
	/* lock / hide every picked layer together (the right-click menu) */
	PE.setPickedFlag = function (key, on, L) {
		var list = (L && PE.multi && PE.multi().indexOf(L) < 0) ? [L] : pickedRoots(); if (!list.length) return;
		list.forEach(function (x) { x[key] = on; if (key === "visible" && PE.touch) PE.touch(x); });
		var n = list.length > 1 ? " " + list.length + " layers" : " layer"; PE.commit(key === "locked" ? (on ? "Lock" : "Unlock") + n : (on ? "Show" : "Hide") + n);
	};
	/* move a layer (with its members, if a group) next to `target`: zone "above" (higher in the stack) / "below" / "into" (target is a group: becomes its top member) */
	PE.relocate = function (src, target, zone) {
		var d = PE.doc; if (!src || !target || src === target) return false;
		if (PE.isGroup(src) && PE.descendants(src).indexOf(target) >= 0) return false;
		var block = PE.blockOf(src); d.layers = d.layers.filter(function (x) { return block.indexOf(x) < 0; });
		var ti = d.layers.indexOf(target), at, parent;
		if (zone === "into" && PE.isGroup(target)) { parent = target.id; at = ti; }
		else { parent = target.group; if (zone === "below") { at = ti - (PE.isGroup(target) ? PE.descendants(target).length : 0); } else at = ti + 1; }
		src.group = parent; Array.prototype.splice.apply(d.layers, [Math.max(0, at), 0].concat(block)); PE.relink(); PE.commit("Reorder layers"); return true;
	};
	PE.moveLayer = function (L, to) {
		var d = PE.doc; var sibs = d.layers.filter(function (x) { return x.group === L.group; }), i = sibs.indexOf(L), t = Math.max(0, Math.min(sibs.length - 1, to)); if (i < 0 || i === t) return;
		var other = sibs[t]; PE.relocate(L, other, t > i ? "above" : "below");
	};
	PE.stepLayer = function (L, dir) { var sibs = PE.doc.layers.filter(function (x) { return x.group === L.group; }), i = sibs.indexOf(L); PE.moveLayer(L, i + dir); };
	PE.groupLayers = function (list) {
		var d = PE.doc; list = (list || []).filter(Boolean); if (!list.length) { PE.toast("Select the layers to group (Ctrl-click in the Layers panel)"); return null; }
		list.sort(function (a, b) { return d.layers.indexOf(a) - d.layers.indexOf(b); }); var top = list[list.length - 1], parent = top.group;
		var members = list.filter(function (L) { return L.group === parent; }); if (!members.length) members = [top];
		var blocks = []; members.forEach(function (L) { PE.blockOf(L).forEach(function (B) { if (blocks.indexOf(B) < 0) blocks.push(B); }); }); blocks = d.layers.filter(function (x) { return blocks.indexOf(x) >= 0; });
		var G = PE.makeGroup("Group " + d.next), topIdx = d.layers.indexOf(top), before = d.layers.slice(0, topIdx + 1).filter(function (x) { return blocks.indexOf(x) < 0; }).length;
		d.layers = d.layers.filter(function (x) { return blocks.indexOf(x) < 0; }); G.group = parent; members.forEach(function (L) { L.group = G.id; });
		Array.prototype.splice.apply(d.layers, [before, 0].concat(blocks, [G])); d.activeId = G.id; PE.relink(); PE.commit("Group layers"); return G;
	};
	PE.ungroup = function (G) {
		G = G || PE.active(); if (!PE.isGroup(G)) { PE.toast("Select a group first"); return; } var d = PE.doc, kids = PE.kidsOf(G); kids.forEach(function (k) { k.group = G.group; });
		d.layers = d.layers.filter(function (x) { return x !== G; }); d.activeId = kids.length ? kids[kids.length - 1].id : (d.layers[d.layers.length - 1] || {}).id; PE.relink(); PE.commit("Ungroup");
	};
	PE.mergeLayers = function (list, label) {
		var d = PE.doc; list = d.layers.filter(function (L) { return list.indexOf(L) >= 0 && !PE.isGroup(L); }); if (list.length < 2) return; PE.relink();
		var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; list.forEach(function (L) { var b = PE.bounds(L); x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h); });
		x0 = Math.floor(x0); y0 = Math.floor(y0); var W = Math.ceil(x1) - x0, Hh = Math.ceil(y1) - y0; if (W * Hh > PE.MAXAREA) { PE.toast("Merged layer would be too large"); return; }
		var c = mk(W, Hh), x = c.getContext("2d"); x.imageSmoothingQuality = "high"; list.forEach(function (L) { drawLayer(x, L, [1, 0, 0, 1, -x0, -y0], "merge", W, Hh); });
		var top = list[list.length - 1], n = PE.makeLayer({ canvas: c, name: list[0].name, x: x0, y: y0, src: { how: "merge", from: list.map(function (L) { return L.name; }).reverse(), t: Date.now() } }), at = d.layers.indexOf(top); n.group = top.group;
		d.layers = d.layers.filter(function (L) { return list.indexOf(L) < 0; }); d.layers.splice(Math.min(at - list.length + 1, d.layers.length), 0, n); d.activeId = n.id; PE.relink(); PE.commit(label || "Merge layers");
	};
	PE.mergeDown = function () { var d = PE.doc, L = PE.active(), i = PE.indexOf(L); if (!L || PE.isGroup(L)) { PE.toast("Select a normal layer to merge"); return; } var below = d.layers[i - 1]; if (!below || PE.isGroup(below) || below.group !== L.group) { PE.toast("There is no layer directly below in this group"); return; } PE.mergeLayers([below, L], "Merge down"); };
	PE.mergeVisible = function () { PE.relink(); PE.mergeLayers(PE.doc.layers.filter(function (L) { return PE.effVisible(L) && !PE.isGroup(L); }), "Merge visible"); };
	PE.flattenImage = function () { var d = PE.doc, all = d.layers.filter(function (L) { return !PE.isGroup(L) && PE.effVisible(L); }); if (all.length < 2 && d.layers.length === all.length) return; d.layers.forEach(function (L) { L.group = null; }); PE.relink(); PE.mergeLayers(all, "Flatten image"); d.layers = d.layers.filter(function (L) { return !PE.isGroup(L); }); var L = PE.active(); if (L) L.name = "Background"; PE.commit("Flatten image"); };
	PE.layerFromSelection = function (cut) {
		var L = PE.active(), b = PE.selBounds(); if (!L || !b) { PE.toast("Make a selection first"); return; }
		var c = mk(b.w, b.h), x = c.getContext("2d"); drawLayer(x, L, [1, 0, 0, 1, -b.x, -b.y], "sel", b.w, b.h); x.globalCompositeOperation = "destination-in"; x.drawImage(PE.sel.c, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h);
		var n = PE.makeLayer({ canvas: c, name: (cut ? "Cut" : "Copy") + " of " + L.name, x: b.x, y: b.y });
		if (cut && PE.prepare(L, false, true)) { var o = PE.origin(L), lx = L.canvas.getContext("2d"); lx.save(); lx.globalCompositeOperation = "destination-out"; lx.drawImage(PE.sel.c, -o.x, -o.y); lx.restore(); L.rev++; }
		n.group = L.group; PE.addLayer(n, PE.indexOf(L) + 1); PE.commit(cut ? "Layer via cut" : "Layer via copy");
	};
	PE.addMask = function (L, fromSel) {
		L = L || PE.active(); if (!L || L.mask) return; PE.bake(L); var m = mk(L.canvas.width, L.canvas.height), x = m.getContext("2d");
		if (fromSel && PE.sel) { var o = PE.origin(L); x.drawImage(PE.sel.c, -o.x, -o.y); } else { x.fillStyle = "#000"; x.fillRect(0, 0, m.width, m.height); }
		L.mask = m; L.editMask = true; L.rev++; PE.commit("Add layer mask");
	};
	PE.applyMask = function (L) { L = L || PE.active(); if (!L || !L.mask) return; PE.bake(L); var x = L.canvas.getContext("2d"); x.save(); x.globalCompositeOperation = "destination-in"; x.drawImage(L.mask, 0, 0); x.restore(); L.mask = null; L.editMask = false; L.maskOff = false; L.viewMask = false; L.rev++; PE.commit("Apply layer mask"); };
	PE.deleteMask = function (L) { L = L || PE.active(); if (!L || !L.mask) return; L.mask = null; L.editMask = false; L.maskOff = false; L.viewMask = false; L.rev++; PE.commit("Delete layer mask"); };

	/* ---------- comps (scenes): named states of every layer's visibility, position, scale, rotation, opacity and blend mode (like Photoshop layer comps). Layers that did not exist when a comp was
	   saved are hidden when it is applied, so a comp always shows what it showed. "Export all comps" turns one project with many groups into a set of pictures. ---------- */
	PE.compCapture = function () { var st = {}; PE.doc.layers.forEach(function (L) { st[L.id] = { v: L.visible ? 1 : 0, cx: L.cx, cy: L.cy, sx: L.sx, sy: L.sy, rot: L.rot, o: L.opacity, b: L.blend }; }); return st; };
	PE.compSave = function (name) { var d = PE.doc; d.comps = d.comps || []; var c = { id: "c" + (d.next++), name: name || "Comp " + (d.comps.length + 1), st: PE.compCapture() }; d.comps.push(c); PE.commit("Save comp \"" + c.name + "\""); PE.emit("comps"); return c; };
	PE.compUpdate = function (c) { c.st = PE.compCapture(); PE.commit("Update comp \"" + c.name + "\""); PE.emit("comps"); };
	PE.compApplyState = function (c) { var d = PE.doc; d.layers.forEach(function (L) { var s = c.st[L.id]; if (!s) { L.visible = false; return; } L.visible = !!s.v; L.cx = s.cx; L.cy = s.cy; L.sx = s.sx; L.sy = s.sy; L.rot = s.rot; L.opacity = s.o; L.blend = s.b; L.rev++; }); PE.relink(); PE.invalidate(); };
	PE.compApply = function (c) { PE.compApplyState(c); PE.commit("Show comp \"" + c.name + "\""); PE.emit("comps"); };
	PE.compMatches = function (c) { var d = PE.doc, ok = true; d.layers.forEach(function (L) { var s = c.st[L.id]; if (!s) { if (L.visible) ok = false; return; } if (!!s.v !== L.visible || Math.abs(s.cx - L.cx) > 0.01 || Math.abs(s.cy - L.cy) > 0.01 || s.sx !== L.sx || s.sy !== L.sy || s.rot !== L.rot || Math.abs(s.o - L.opacity) > 0.001 || s.b !== L.blend) ok = false; }); return ok; };
	PE.compDelete = function (c) { var d = PE.doc; d.comps = d.comps.filter(function (x) { return x !== c; }); PE.commit("Delete comp"); PE.emit("comps"); };
	PE.compRename = function (c, name) { c.name = name; PE.commit("Rename comp"); PE.emit("comps"); };
	PE.compMove = function (c, dir) { var a = PE.doc.comps, i = a.indexOf(c), j = i + dir; if (j < 0 || j >= a.length) return; a.splice(i, 1); a.splice(j, 0, c); PE.commit("Reorder comps"); PE.emit("comps"); };

	/* ---------- image-level operations ---------- */
	PE.cropTo = function (x, y, w, h) {
		x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h); if (w < 1 || h < 1) return;
		var d = PE.doc; d.layers.forEach(function (L) { L.cx -= x; L.cy -= y; }); d.w = w; d.h = h; PE.sel = null; PE.emit("sel"); PE.emit("docsize"); PE.commit("Crop"); PE.fit();
	};
	/* set the canvas to rect {x,y,w,h} measured from the current top-left (x / y may be negative to grow upwards / leftwards), optional fill colour layer at the bottom */
	PE.canvasRect = function (x, y, w, h, fill) {
		var d = PE.doc; x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h); if (w < 1 || h < 1) return; if (w * h > PE.MAXAREA || w > PE.MAXPX || h > PE.MAXPX) { PE.toast("Too large"); return; }
		d.layers.forEach(function (L) { L.cx -= x; L.cy -= y; }); d.w = w; d.h = h;
		if (fill) { var L = PE.makeLayer({ name: "Background" }); L.canvas.getContext("2d").fillStyle = fill; L.canvas.getContext("2d").fillRect(0, 0, w, h); d.layers.unshift(L); }
		PE.sel = null; PE.emit("sel"); PE.emit("docsize"); PE.commit("Canvas size"); PE.fit();
	};
	PE.canvasSize = function (w, h, ax, ay, fill) {
		var d = PE.doc; w = Math.round(w); h = Math.round(h); if (w * h > PE.MAXAREA || w > PE.MAXPX || h > PE.MAXPX) { PE.toast("Too large"); return; }
		var dx = Math.round((w - d.w) * ax), dy = Math.round((h - d.h) * ay); d.layers.forEach(function (L) { L.cx += dx; L.cy += dy; }); d.w = w; d.h = h;
		if (fill) { var L = PE.makeLayer({ name: "Background" }); L.canvas.getContext("2d").fillStyle = fill; L.canvas.getContext("2d").fillRect(0, 0, w, h); d.layers.unshift(L); }
		PE.sel = null; PE.emit("sel"); PE.emit("docsize"); PE.commit("Canvas size"); PE.fit();
	};
	PE.resizeImage = function (w, h) {
		var d = PE.doc, fx = w / d.w, fy = h / d.h; w = Math.round(w); h = Math.round(h); if (w * h > PE.MAXAREA || w > PE.MAXPX || h > PE.MAXPX) { PE.toast("Too large"); return; }
		d.layers.forEach(function (L) {
			if (L.type === "text" && Math.abs(fx - fy) < 1e-6) { L.text.size = Math.max(1, L.text.size * fx); L.text.strokeW *= fx; L.text.shadowBlur *= fx; L.text.shadowDx *= fx; L.text.shadowDy *= fx; var ocx = L.cx * fx, ocy = L.cy * fy; PE.renderText(L); L.cx = ocx; L.cy = ocy; return; }
			if (L.type === "text") PE.rasterize(L);
			PE.bake(L); L.shape = null; var nw = Math.max(1, Math.round(L.canvas.width * fx)), nh = Math.max(1, Math.round(L.canvas.height * fy));
			var ow0 = L.canvas.width, oh0 = L.canvas.height; L.canvas = PE.resample(L.canvas, nw, nh); if (L.mask) L.mask = PE.resample(L.mask, nw, nh); if (L.crop) L.crop = P.clampCrop({ x: L.crop.x * nw / ow0, y: L.crop.y * nh / oh0, w: L.crop.w * nw / ow0, h: L.crop.h * nh / oh0 }, nw, nh); L.cx *= fx; L.cy *= fy; L.cx = Math.round(L.cx - nw / 2) + nw / 2; L.cy = Math.round(L.cy - nh / 2) + nh / 2; L.rev++;
		});
		d.w = w; d.h = h; PE.sel = null; PE.emit("sel"); PE.emit("docsize"); PE.commit("Image size"); PE.fit();
	};
	/* high-quality resample: halve repeatedly while shrinking by more than 2x, then one final draw */
	PE.resample = function (src, w, h) {
		var cur = src; while (cur.width / 2 >= w && cur.height / 2 >= h) { var t = mk(Math.max(w, Math.floor(cur.width / 2)), Math.max(h, Math.floor(cur.height / 2))), tx = t.getContext("2d"); tx.imageSmoothingQuality = "high"; tx.drawImage(cur, 0, 0, t.width, t.height); cur = t; }
		var out = mk(w, h), x = out.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(cur, 0, 0, w, h); return out;
	};
	PE.rotateImage = function (deg) {
		var d = PE.doc, a = deg * Math.PI / 180, W = d.w, Hh = d.h, nw = deg === 180 ? W : Hh, nh = deg === 180 ? Hh : W, c = Math.cos(a), s = Math.sin(a);
		d.layers.forEach(function (L) { var dx = L.cx - W / 2, dy = L.cy - Hh / 2; L.cx = nw / 2 + dx * c - dy * s; L.cy = nh / 2 + dx * s + dy * c; L.rot += a; });
		d.w = nw; d.h = nh; PE.sel = null; PE.emit("sel"); PE.emit("docsize"); PE.commit("Rotate " + deg + "°"); PE.fit();
	};
	PE.flipImage = function (horizontal) {
		var d = PE.doc; d.layers.forEach(function (L) { if (horizontal) { L.cx = d.w - L.cx; L.sx = -L.sx; L.rot = -L.rot; } else { L.cy = d.h - L.cy; L.sy = -L.sy; L.rot = -L.rot; } });
		PE.sel = null; PE.emit("sel"); PE.commit("Flip " + (horizontal ? "horizontal" : "vertical")); PE.invalidate();
	};
	PE.flipLayer = function (horizontal) { var L = PE.active(); if (!L) return; if (PE.isGroup(L)) { PE.toast("Select a normal layer"); return; } if (horizontal) { L.sx = -L.sx; L.rot = -L.rot; } else { L.sy = -L.sy; L.rot = -L.rot; } PE.touch(L); PE.commit("Flip layer"); };
	PE.trim = function () {
		var d = PE.doc, c = PE.flatten(), id = c.getContext("2d").getImageData(0, 0, c.width, c.height), b = P.opaqueBounds(id.data, c.width, c.height, 0);
		if (!b) { PE.toast("Nothing to trim: the image is empty"); return; } if (b.w === d.w && b.h === d.h) { PE.toast("No transparent edges to trim"); return; } PE.cropTo(b.x, b.y, b.w, b.h);
	};

	/* ---------- export ---------- */
	PE.exportBlob = function (fmt, quality, opts) {
		opts = opts || {}; var F = I.FORMATS[fmt], d = PE.doc, sc = opts.scale || 1; if (sc > 1) sc = Math.max(1, sc * P.limitScale(d.w * sc, d.h * sc, PE.MAXPX, PE.MAXAREA));   // never more than the device can draw
		var c = PE.flatten({ scale: sc, fill: F.alpha ? null : (opts.bg || "#ffffff") });
		return new Promise(function (res, rej) { c.toBlob(function (b) { b && b.type === F.mime ? res(b) : rej(new Error("This browser can't save " + F.name)); }, F.mime, quality); });
	};

	/* ---------- project files (.mesproj = stored ZIP: project.json + PNG per layer / mask) ---------- */
	function canvasBytes(c) { return new Promise(function (res) { c.toBlob(function (b) { b.arrayBuffer().then(function (ab) { res(new Uint8Array(ab)); }); }, "image/png"); }); }
	PE.projectBlob = function () {
		var d = PE.doc, files = [], metas = [], jobs = [];
		d.layers.forEach(function (L) {
			var m = { id: L.id, group: L.group, collapsed: L.collapsed, name: L.name, type: L.type, cx: L.cx, cy: L.cy, sx: L.sx, sy: L.sy, rot: L.rot, visible: L.visible, opacity: L.opacity, blend: L.blend, locked: L.locked, text: L.text, w: L.canvas.width, h: L.canvas.height, hasMask: !!L.mask, eq: L.eq || null, shape: L.shape || null, src: L.src ? Object.assign({}, L.src, { hk: undefined }) : null, crop: L.crop || null, fx: L.fx || null, adj: L.adj || null, maskOff: !!L.maskOff }; metas.push(m);
			jobs.push(canvasBytes(L.canvas).then(function (u) { files.push({ name: "layer-" + L.id + ".png", data: u }); }));
			if (L.mask) jobs.push(canvasBytes(L.mask).then(function (u) { files.push({ name: "mask-" + L.id + ".png", data: u }); }));
		});
		return Promise.all(jobs).then(function () {
			files.unshift({ name: "project.json", data: new TextEncoder().encode(JSON.stringify({ app: "MES Photo Editor", v: 2, pid: d.pid || (d.pid = P.newProjectId()), w: d.w, h: d.h, name: d.name, active: d.activeId, next: d.next, layers: metas, comps: d.comps || [], light: d.light || null })) });
			return new Blob([I.zipStore(files)], { type: "application/zip" });
		});
	};
	function loadPng(u8) { return new Promise(function (res, rej) { var u = URL.createObjectURL(new Blob([u8], { type: "image/png" })), im = new Image(); im.onload = function () { var c = mk(im.naturalWidth, im.naturalHeight); c.getContext("2d").drawImage(im, 0, 0); URL.revokeObjectURL(u); res(c); }; im.onerror = function () { rej(new Error("bad layer image")); }; im.src = u; }); }
	/* the files of a ZIP (stored, or deflated as Finder / Explorer / 7-Zip make them) with project.json's folder stripped from the names */
	PE.readProjectZip = function (u8) {
		var ents = P.zipEntries(u8); if (!ents) return Promise.reject(new Error("Not a MES project file (not a ZIP this editor can read)"));
		var pre = P.projectPrefix(ents.map(function (e) { return e.name; })); if (pre === null) return Promise.reject(new Error("Not a MES project file: the ZIP has no project.json"));
		ents = ents.filter(function (e) { return e.name.indexOf(pre) === 0 && !/(^|\/)__MACOSX\//.test(e.name); });
		return Promise.all(ents.map(function (e) {
			var name = e.name.slice(pre.length); if (e.method === 0) return { name: name, data: e.data };
			if (typeof DecompressionStream !== "function") throw new Error("This browser cannot unpack compressed ZIPs: save the project from the editor (it writes an uncompressed one)");
			return new Response(new Blob([e.data]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer().then(function (ab) { return { name: name, data: new Uint8Array(ab) }; });
		}));
	};
	PE.isProjectZip = function (u8) { var e = P.isZipBytes(u8) && P.zipEntries(u8); return !!(e && P.projectPrefix(e.map(function (x) { return x.name; })) !== null); };
	/* opts: {pid} = the project id to use when project.json has none (an autosave from before round 5) */
	PE.loadProject = function (buf, fileName, meta, opts) {
		opts = opts || {}; return PE.readProjectZip(new Uint8Array(buf)).then(function (files) { return loadProjectFiles(files, fileName, meta, opts); });
	};
	function loadProjectFiles(files, fileName, meta, opts) {
		var by = {}; files.forEach(function (f) { by[f.name] = f.data; }); if (!by["project.json"]) return Promise.reject(new Error("Not a MES project file"));
		var p = JSON.parse(new TextDecoder().decode(by["project.json"])), layers = [];
		return Promise.all(p.layers.map(function (m, i) {
			return loadPng(by["layer-" + m.id + ".png"]).then(function (c) { var L = PE.makeLayer({ canvas: c, name: m.name, type: m.type, text: m.text }); L.id = m.id; L.eq = m.eq || null; L.shape = m.shape && typeof m.shape === "object" ? m.shape : null; L.src = m.src || (m.type === "group" ? null : { how: fileName === "autosave" ? "autosave" : "project", file: fileName === "autosave" ? "" : fileName || "" }); ["cx", "cy", "sx", "sy", "rot", "visible", "opacity", "blend", "locked", "group", "collapsed"].forEach(function (k) { if (m[k] !== undefined) L[k] = m[k]; }); L.crop = m.crop ? P.clampCrop(m.crop, c.width, c.height) : null; L.fx = m.fx && typeof m.fx === "object" ? m.fx : null; L.adj = m.adj && typeof m.adj === "object" ? P.adjNorm(m.adj) : null; L.maskOff = !!m.maskOff; if (L.type === "text" && L.text) { try { var tl0 = PE.textLayout(L); L._pad = tl0.pad; L._amw = tl0.mw; } catch (x) {} } layers[i] = L; return m.hasMask ? loadPng(by["mask-" + m.id + ".png"]).then(function (mc) { L.mask = mc; }) : null; });
		})).then(function () {
			if (PE.beforeNewDoc && PE.beforeNewDoc(p.pid || opts.pid || null) === "fresh") { p.pid = null; opts.pid = null; }   // round 13: the same project is open (with changes) in another tab: this one becomes a copy
			PE.doc = { w: p.w, h: p.h, layers: layers, activeId: p.active, next: p.next || 1000, name: p.name || "Untitled", comps: p.comps || [], light: p.light && typeof p.light === "object" ? { angle: +p.light.angle || 120, alt: +p.light.alt || 30 } : null, pid: p.pid || opts.pid || P.newProjectId(), file: PE.mkSrc(fileName === "autosave" ? { how: "autosave" } : Object.assign({ how: "project", file: fileName }, meta || {}, { how: "project" })) }; PE.relink(); PE.sel = null; H.stack = []; H.idx = -1; lastSel = { ver: -1 };
			PE.commit("Open project"); PE.dirty = false; PE.emit("docsize"); PE.emit("sel"); PE.fit();
		});
	}
})();

/* MES Photo Editor tools, part 1: pointer dispatch (pan / pinch / tools), overlay, move + transform, selection tools, crop, painting (brush, eraser,
 * clone stamp, retouch), bucket, gradient, eyedropper, hand, zoom. Each tool = {id, name, key, icon, opts, ui, down, move, up, overlay, ...}. */
(function () {
	"use strict";
	var PE = window.PE, P = window.MESPixel, mk = PE.mk;
	PE.tools = {}; PE.toolOrder = []; PE.toolId = "move"; PE.opt = {}; PE.ptr = { x: 0, y: 0, inside: false };
	PE.defTool = function (t) { PE.tools[t.id] = t; PE.toolOrder.push(t.id); PE.opt[t.id] = JSON.parse(JSON.stringify(t.opts || {})); };
	PE.tool = function () { return PE.tools[PE.toolId]; };
	PE.setTool = function (id) { if (!PE.tools[id]) return; var old = PE.tool(); if (old && old.cancel) old.cancel(); PE.toolId = id; PE.emit("tool"); PE.invalidateOverlay(); };
	function rgba(hex, a) { var c = P.hexToRgb(hex); return "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + a + ")"; }
	PE.rgba = rgba;
	function ev2(e) { var p = PE.toDoc(e.clientX, e.clientY); return { x: p.x, y: p.y, sx: e.clientX, sy: e.clientY, shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey || e.metaKey, pressure: e.pointerType === "pen" ? (e.pressure || 0.5) : 1, pen: e.pointerType === "pen", e: e }; }

	/* ---------- pointer dispatch ---------- */
	/* a pen (Apple Pencil, S Pen, tablet) draws; once one was used, a finger moves the page instead of painting, and the hand that rests on the screen does nothing */
	var PAINT = /^(brush|eraser|smudge|clone|retouch|objerase|lasso)$/, penSeen = false;
	function penDown() { return Object.keys(down).some(function (k) { return down[k].pen; }); }
	var down = {}, gesture = null, panning = null, spaceDown = false, current = null;
	PE.setSpace = function (v) { spaceDown = v; };
	PE.pointerBusy = function () { return Object.keys(down).length > 0 || !!current; };   // a stroke / drag is going on (auto-save to the project file waits)
	PE.initPointer = function () {
		var el = PE.els.over;
		el.addEventListener("pointerdown", function (e) {
			if (!PE.doc) return; var pen = e.pointerType === "pen", palm = e.pointerType === "touch" && penSeen && PAINT.test(PE.toolId);
			if (pen) { penSeen = true; if (Object.keys(down).length) { if (current && current.abort) current.abort(); current = gesture = panning = null; down = {}; } } else if (penDown()) return;
			el.setPointerCapture(e.pointerId); down[e.pointerId] = { x: e.clientX, y: e.clientY, pen: pen };
			var n = Object.keys(down).length;
			if (n === 2) { if (current && current.abort) current.abort(); current = null; startGesture(); return; }
			if (n > 2) return;
			if (e.button === 1 || e.button === 2 && false || spaceDown || palm || PE.toolId === "hand") { panning = { x: e.clientX, y: e.clientY }; el.style.cursor = "grabbing"; return; }
			if (e.button !== 0) return;
			var t = PE.tool(); if (t.down) { current = t; t.down(ev2(e)); }
		});
		el.addEventListener("pointermove", function (e) {
			var r = el.getBoundingClientRect(); PE.ptr.x = e.clientX - r.left; PE.ptr.y = e.clientY - r.top; PE.ptr.inside = true;
			if (down[e.pointerId]) down[e.pointerId] = { x: e.clientX, y: e.clientY, pen: down[e.pointerId].pen }; else if (e.pointerType === "touch") return;
			if (gesture) { moveGesture(); return; }
			if (panning) { PE.panBy(e.clientX - panning.x, e.clientY - panning.y); panning = { x: e.clientX, y: e.clientY }; return; }
			var evs = (e.getCoalescedEvents && e.getCoalescedEvents()) || [e]; if (!evs.length) evs = [e];
			if (current && current.move && down[e.pointerId]) evs.forEach(function (c) { current.move(ev2(c)); });
			else { var t = PE.tool(); if (t.hover) t.hover(ev2(e)); }
			PE.emit("pointer", PE.toDoc(e.clientX, e.clientY)); PE.invalidateOverlay();
		});
		function end(e) {
			if (!down[e.pointerId]) return; delete down[e.pointerId];
			if (gesture) { if (Object.keys(down).length < 2) gesture = null; return; }
			if (panning) { panning = null; el.style.cursor = ""; return; }
			if (current) { var t = current; current = null; if (t.up) t.up(ev2(e)); }
			if (PE.focusText) setTimeout(PE.focusText, 0);
			PE.invalidateOverlay();
		}
		el.addEventListener("pointerup", end); el.addEventListener("pointercancel", end);
		el.addEventListener("mousedown", function (e) { if (PE.textEditing && PE.textEditing()) e.preventDefault(); });   // keep the keyboard on the text being edited (no blur, no end of the edit)
		el.addEventListener("pointerleave", function () { PE.ptr.inside = false; PE.invalidateOverlay(); });
		el.addEventListener("dblclick", function (e) { var t = PE.tool(); if (t.dbl && PE.doc) t.dbl(ev2(e)); });
		el.addEventListener("contextmenu", function (e) { e.preventDefault(); });
		el.addEventListener("wheel", function (e) {
			if (!PE.doc) return; e.preventDefault(); var r = el.getBoundingClientRect();
			if (e.ctrlKey || e.metaKey) PE.setZoom(PE.view.zoom * Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.01)), e.clientX - r.left, e.clientY - r.top);
			else if (e.altKey) PE.setZoom(PE.view.zoom * Math.exp(-e.deltaY * 0.004), e.clientX - r.left, e.clientY - r.top);
			else PE.panBy(-(e.shiftKey ? e.deltaY : e.deltaX), -(e.shiftKey ? 0 : e.deltaY));
		}, { passive: false });
	};
	function startGesture() { var k = Object.keys(down), a = down[k[0]], b = down[k[1]]; gesture = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, z: PE.view.zoom }; }
	function moveGesture() {
		var k = Object.keys(down); if (k.length < 2) return; var a = down[k[0]], b = down[k[1]], d = Math.hypot(a.x - b.x, a.y - b.y) || 1, cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2, r = PE.els.over.getBoundingClientRect();
		PE.panBy(cx - gesture.cx, cy - gesture.cy); PE.setZoom(gesture.z * d / gesture.d, cx - r.left, cy - r.top); gesture.cx = cx; gesture.cy = cy;
	}

	/* ---------- overlay: selection ants, tool overlays, brush cursor ---------- */
	var ants = { key: "", a: null, b: null }, phase = 0;
	function buildAnts() {
		var v = PE.view, s = PE.sel; if (!s) return null; var key = [s.ver, v.zoom, v.px, v.py, v.w, v.h, v.dpr].join(","); if (ants.key === key) return ants;
		var W = Math.round(v.w * v.dpr), Hh = Math.round(v.h * v.dpr), t = PE.tmp("ants", W, Hh), x = t.getContext("2d"), z = v.zoom * v.dpr;
		x.setTransform(z, 0, 0, z, v.px * v.dpr, v.py * v.dpr); x.imageSmoothingEnabled = z < 2; x.drawImage(s.c, 0, 0);
		var src = x.getImageData(0, 0, W, Hh).data, ia = new ImageData(W, Hh), ib = new ImageData(W, Hh), da = ia.data, db = ib.data, T = v.dpr >= 1.5 ? 2 : 1, dl = Math.round(4 * T);   // round 9: ants 2 device px wide on hi-dpi screens (1 px was hard to see)
		var out = function (xx, y) { return xx < 0 || y < 0 || xx >= W || y >= Hh || src[(y * W + xx) * 4 + 3] <= 127; };
		for (var y = 0; y < Hh; y++) for (var xx = 0; xx < W; xx++) {
			var i = (y * W + xx) * 4; if (src[i + 3] <= 127) continue;
			var edge = false; for (var k = 1; k <= T && !edge; k++) edge = out(xx - k, y) || out(xx + k, y) || out(xx, y - k) || out(xx, y + k); if (!edge) continue;
			var on = (Math.floor((xx + y) / dl)) & 1, o = on ? 255 : 0, o2 = on ? 0 : 255;
			da[i] = da[i + 1] = da[i + 2] = o; da[i + 3] = 255; db[i] = db[i + 1] = db[i + 2] = o2; db[i + 3] = 255;
		}
		var ca = mk(W, Hh), cb = mk(W, Hh), ct = mk(W, Hh), tx = ct.getContext("2d"); ca.getContext("2d").putImageData(ia, 0, 0); cb.getContext("2d").putImageData(ib, 0, 0);
		tx.drawImage(t, 0, 0); tx.globalCompositeOperation = "source-in"; tx.fillStyle = "rgba(40,120,255,0.34)"; tx.fillRect(0, 0, W, Hh);   // a light blue wash over what is selected (shown while a selection tool is in hand)
		ants = { key: key, a: ca, b: cb, tint: ct }; return ants;
	}
	setInterval(function () { if (PE.sel && !document.hidden) { phase ^= 1; PE.invalidateOverlay(); } }, 450);
	PE.drawOverlay = function () {
		var c = PE.els.over, v = PE.view; if (!c || !v.w) return; var W = Math.round(v.w * v.dpr), Hh = Math.round(v.h * v.dpr);
		if (c.width !== W || c.height !== Hh) { c.width = W; c.height = Hh; }
		var x = c.getContext("2d"); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, W, Hh); if (!PE.doc) return;
		if (PE.sel && !PE.selHidden) { var a = buildAnts(); if (a) { var to = PE.opt[PE.toolId]; if ((/^(marquee|lasso|wand)$/.test(PE.toolId) || PE.selTint) && !(to && to.tint === false) && !(PE.modalOpen && PE.modalOpen()) && !PE.quickAdjOpen) x.drawImage(a.tint, 0, 0); x.drawImage(phase ? a.b : a.a, 0, 0); } }   // 2026-12-03: the blue wash hid the real colours (subscriber): never while an adjustment window is open, and "Blue tint" turns it off
		x.setTransform(v.dpr, 0, 0, v.dpr, 0, 0);
		var t = PE.tool(); if (t && t.overlay) t.overlay(x, v);
		if (PE.guides && PE.guides.length) {   // snap guides: magenta = the canvas (edges, centre), cyan = another layer
			x.lineWidth = 1; ["c", "l"].forEach(function (kind) { x.strokeStyle = kind === "c" ? "#ff3df0" : "#22d3ee"; x.beginPath(); PE.guides.forEach(function (g) { if ((g.k || "c") !== kind) return; if (g.v != null) { var sx = Math.round(g.v * v.zoom + v.px) + 0.5; x.moveTo(sx, 0); x.lineTo(sx, v.h); } else { var sy = Math.round(g.h * v.zoom + v.py) + 0.5; x.moveTo(0, sy); x.lineTo(v.w, sy); } }); x.stroke(); });
		}
		if (PE.ptr.inside && t && t.cursorSize && !PE.spaceHeld) {
			var r = t.cursorSize() * v.zoom / 2; if (r > 1) { x.lineWidth = 1; x.strokeStyle = "rgba(0,0,0,0.85)"; x.beginPath(); x.arc(PE.ptr.x, PE.ptr.y, r, 0, 6.2832); x.stroke(); x.strokeStyle = "rgba(255,255,255,0.9)"; x.beginPath(); x.arc(PE.ptr.x, PE.ptr.y, r + 1, 0, 6.2832); x.stroke(); }
		}
	};
	/* round 9: the outline of a selected layer: a dark line under a bright blue one, so it shows on light and dark pictures alike */
	PE.selOutline = function (x, pts, faint) {
		x.save(); x.lineJoin = "round"; x.beginPath(); pts.forEach(function (p, i) { i ? x.lineTo(p.x, p.y) : x.moveTo(p.x, p.y); }); x.closePath();
		x.strokeStyle = "rgba(0,0,0,0.55)"; x.lineWidth = faint ? 2.5 : 3.5; x.stroke(); x.strokeStyle = faint ? "rgba(77,163,255,0.8)" : "#3b9bff"; x.lineWidth = faint ? 1 : 1.75; x.stroke(); x.restore();
	};
	/* a small name tag above a box (screen points), e.g. "Title text" or "3 layers" */
	PE.selTag = function (x, pts, label, col) {
		var minY = Infinity, lx = 0; pts.forEach(function (p) { if (p.y < minY - 0.5 || (Math.abs(p.y - minY) < 0.5 && p.x < lx)) { minY = p.y; lx = p.x; } });
		x.save(); x.font = "600 11px system-ui,sans-serif"; var t = label.length > 40 ? label.slice(0, 39) + "…" : label, w = x.measureText(t).width + 12, y = Math.max(2, minY - 20);
		x.fillStyle = col || "rgba(26,115,232,0.95)"; x.beginPath(); if (x.roundRect) x.roundRect(lx, y, w, 17, 4); else x.rect(lx, y, w, 17); x.fill(); x.fillStyle = "#fff"; x.fillText(t, lx + 6, y + 12.5); x.restore();
	};
	PE.handleBox = function (x, cx, cy, s) { x.fillStyle = "#fff"; x.strokeStyle = "#1a73e8"; x.lineWidth = 1.5; x.beginPath(); x.rect(cx - s, cy - s, s * 2, s * 2); x.fill(); x.stroke(); };

	/* ---------- small helpers ---------- */
	function saveOpt(id) { PE.emit("opts", id); }
	PE.sample = function (x, y, n, merged) {
		var h = Math.floor(n / 2), c = mk(n, n), cx = c.getContext("2d"), L = PE.active();
		if (merged || !L) PE.doc.layers.forEach(function (l) { PE.drawLayer(cx, l, [1, 0, 0, 1, -Math.floor(x) + h, -Math.floor(y) + h], "smp", n, n); });
		else PE.drawLayer(cx, L, [1, 0, 0, 1, -Math.floor(x) + h, -Math.floor(y) + h], "smp", n, n);
		var d = cx.getImageData(0, 0, n, n).data, r = 0, g = 0, b = 0, a = 0, k = n * n; for (var i = 0; i < d.length; i += 4) { var al = d[i + 3]; r += d[i] * al; g += d[i + 1] * al; b += d[i + 2] * al; a += al; }
		if (!a) return null; return { r: r / a, g: g / a, b: b / a, a: a / k / 255 };
	};
	/* composite a document-space canvas onto the active layer (or its mask), restricted to the selection */
	PE.paintInto = function (L, src, dx, dy, o) {
		o = o || {}; var cv = (o.target === "mask" && L.mask) ? L.mask : L.canvas, og = PE.origin(L), x = cv.getContext("2d"), w = src.width, h = src.height, s = src;
		if (PE.sel) { s = PE.tmp("pi", w, h); s.getContext("2d").drawImage(src, 0, 0); PE.restrictToSel(s.getContext("2d"), Math.round(dx), Math.round(dy), w, h); }
		x.save(); x.globalAlpha = o.alpha == null ? 1 : o.alpha; x.globalCompositeOperation = o.erase ? "destination-out" : "source-over"; x.drawImage(s, Math.round(dx) - og.x, Math.round(dy) - og.y); x.restore(); L.rev++;
	};

	/* ---------- Move + free transform: one layer, a group, or several layers at once ----------
	 * The Move tool acts on PE.moveSet(): the layers picked in the Layers panel (Ctrl / Shift-click) or with a rubber band on the canvas, else the active layer.
	 * Snapping (MESPixel.snapBox / snapAxis): the canvas edges + centre lines and, with "Snap to other layers", every other visible layer's visible box
	 * (its non-transparent pixels, so a text snaps by its letters, not by the padding around them). 6 screen px; Ctrl (or Alt while moving) = no snapping. */
	var HANDLES = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]];
	/* round 12: a layer cropped with Crop Layer gets its box, handles and rotate handle on the part that shows (the crop box), not the whole hidden canvas.
	 * frameOf = that box in layer pixels measured from the layer's centre; fpt = a point of it in picture coordinates (u, v = -1..1 across it) */
	function frameOf(L) { var W = L.canvas.width, H = L.canvas.height, cr = !isTxt(L) && L.crop; return cr ? { x0: cr.x - W / 2, y0: cr.y - H / 2, w: cr.w, h: cr.h } : { x0: -W / 2, y0: -H / 2, w: W, h: H }; }
	function fpt(L, u, v, f) { f = f || frameOf(L); var c = Math.cos(L.rot), s = Math.sin(L.rot), lx = (f.x0 + (u + 1) / 2 * f.w) * L.sx, ly = (f.y0 + (v + 1) / 2 * f.h) * L.sy; return { x: L.cx + c * lx - s * ly, y: L.cy + s * lx + c * ly }; }
	function cropped(L) { return !!(L && L.crop && !isTxt(L) && !PE.isGroup(L)); }
	function handleScreen(L, hd) { var p = fpt(L, hd[0], hd[1]); return PE.toScreen(p.x, p.y); }
	/* round 10: a text layer's box is the frame round its words (PE.textFramePt), not the padded layer canvas: one box, no second bigger one */
	function isTxt(L) { return !!(L && L.type === "text" && L.text && PE.textFramePt); }
	function hScreen(L, hd) { if (isTxt(L)) { var d = PE.textFramePt(L, hd[0], hd[1]); return PE.toScreen(d.x, d.y); } return handleScreen(L, hd); }
	PE.rotHandlePt = function (L) { var h = rotHandle(L); return { x: h.x, y: h.y }; };
	function boxCorners(L) { if (isTxt(L)) return PE.textFrameCorners(L); if (cropped(L)) { var f = frameOf(L); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(function (q) { var p = fpt(L, q[0], q[1], f); return [p.x, p.y]; }); } return PE.corners(L); }
	function boxHandle(b, hd) { return PE.toScreen(b.x + (hd[0] + 1) / 2 * b.w, b.y + (hd[1] + 1) / 2 * b.h); }
	function scr(e) { var r = PE.els.over.getBoundingClientRect(); return { x: e.sx - r.left, y: e.sy - r.top }; }
	/* round 9: the round rotate handle on a stem above the layer's top edge (it turns with the layer) */
	var angleBox = {};
	/* round 11: for a text layer the handle stands on the middle of its box (the box is not always centred on the layer: a shadow to one side) */
	function rotHandle(L) { var T = hScreen(L, [0, -1]), C = isTxt(L) || cropped(L) ? hScreen(L, [0, 0]) : PE.toScreen(L.cx, L.cy), dx = T.x - C.x, dy = T.y - C.y, l = Math.hypot(dx, dy); if (l < 1) { dx = Math.sin(L.rot); dy = -Math.cos(L.rot); l = 1; } return { x: T.x + dx / l * 28, y: T.y + dy / l * 28, tx: T.x, ty: T.y }; }
	function drawRotHandle(x, L, rot) {
		var h = rotHandle(L); x.save(); x.strokeStyle = "#1a73e8"; x.lineWidth = 1.5; x.beginPath(); x.moveTo(h.tx, h.ty); x.lineTo(h.x, h.y); x.stroke();
		x.fillStyle = rot ? "#1a73e8" : "#fff"; x.beginPath(); x.arc(h.x, h.y, 7, 0, Math.PI * 2); x.fill(); x.stroke();
		x.strokeStyle = rot ? "#fff" : "#1a73e8"; x.lineWidth = 1.4; x.beginPath(); x.arc(h.x, h.y, 3.6, -Math.PI * 0.9, Math.PI * 0.55); x.stroke();   // a little turning arrow
		var ax = h.x + 3.6 * Math.cos(Math.PI * 0.55), ay = h.y + 3.6 * Math.sin(Math.PI * 0.55); x.beginPath(); x.moveTo(ax - 2.6, ay + 0.4); x.lineTo(ax + 0.6, ay - 2.4); x.lineTo(ax + 1.2, ay + 1.6); x.closePath(); x.fillStyle = rot ? "#fff" : "#1a73e8"; x.fill();
		if (rot && rot.at) { var lbl = P.angleDeg(L.rot) + "°", sp = PE.toScreen(rot.at.x, rot.at.y); x.font = "600 12px system-ui,sans-serif"; var w = x.measureText(lbl).width + 12; x.fillStyle = "rgba(20,20,28,0.88)"; x.fillRect(sp.x + 14, sp.y + 10, w, 20); x.fillStyle = "#fff"; x.fillText(lbl, sp.x + 20, sp.y + 24); }
		x.restore();
	}
	var ROT_CUR = "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'><path d='M12 4a8 8 0 1 1-7.4 5' fill='none' stroke='white' stroke-width='4'/><path d='M12 4a8 8 0 1 1-7.4 5' fill='none' stroke='black' stroke-width='2'/><path d='M1 6l4.5 4.5L8 5z' fill='black' stroke='white'/></svg>\") 12 12, crosshair";
	function handleCursor(A, e) {
		var o = PE.opt.move; if (!A || !o.handles || PE.moveSet().length !== 1 || PE.isGroup(A) || A.locked || !A.visible) return "default"; var sp = scr(e), i;
		var rh = rotHandle(A); if (Math.hypot(rh.x - sp.x, rh.y - sp.y) < 11) return ROT_CUR;
		var isText = A.type === "text" && A.text;
		if (isText) { for (i = 0; i < 8; i += 2) { if (A.text.fit) break; var st = hScreen(A, HANDLES[i]); if (Math.hypot(st.x - sp.x, st.y - sp.y) < 10) { var C0 = hScreen(A, [0, 0]), q0 = ((Math.round(Math.atan2(st.y - C0.y, st.x - C0.x) * 180 / Math.PI / 45) % 4) + 4) % 4; return ["ew-resize", "nwse-resize", "ns-resize", "nesw-resize"][q0]; } } }
		else for (i = 0; i < 8; i++) { var s = handleScreen(A, HANDLES[i]); if (Math.hypot(s.x - sp.x, s.y - sp.y) < 9) { var ang = Math.atan2(s.y - PE.toScreen(A.cx, A.cy).y, s.x - PE.toScreen(A.cx, A.cy).x) * 180 / Math.PI, q = ((Math.round(ang / 45) % 4) + 4) % 4; return ["ew-resize", "nwse-resize", "ns-resize", "nesw-resize"][q]; } }
		for (i = 0; i < 4; i++) { var c = hScreen(A, HANDLES[i * 2]), dd = Math.hypot(c.x - sp.x, c.y - sp.y); if (dd >= 10 && dd < 30 && !PE.layerAtPoint(A, e.x, e.y)) return ROT_CUR; }
		return PE.layerAtPoint(A, e.x, e.y) ? "move" : "default";
	}
	PE.rotateLayerBy = function (deg) { var L = PE.active(); if (!L) return; if (PE.isGroup(L)) { PE.toast("Groups can't be turned yet: select a layer inside it"); return; } if (L.locked) { PE.toast("This layer is locked"); return; } L.rot = P.degToRot(P.angleDeg(L.rot) + deg); PE.invalidate(); PE.commit("Rotate layer " + (deg > 0 ? "right" : "left") + " 90°"); PE.emit("opts", "move"); };
	var mv = null, hoverTM = null, hoverPick = null;
	function pickTarget(hit, L, groupsOn) {
		if (!groupsOn) return hit; var anc = PE.ancestorsOf(hit); if (!anc.length) return hit; if (L === hit) return hit; if (L && anc.indexOf(L) >= 0) return L;
		if (L && PE.topGroupOf(L) === PE.topGroupOf(hit)) return hit; return PE.topGroupOf(hit);
	}
	/* the layers the Move tool works on (a group in the list stands for its members, so a member listed as well is dropped) */
	PE.moveSet = function () {
		if (!PE.doc) return []; var m = PE.multi ? PE.multi() : [], A = PE.active(), list = m.length > 1 ? m : (A ? [A] : []);
		return list.filter(function (L) { return !PE.ancestorsOf(L).some(function (g) { return list.indexOf(g) >= 0; }); });
	};
	function leaves(set) { var out = []; set.forEach(function (L) { (PE.isGroup(L) ? PE.descendants(L) : [L]).forEach(function (k) { if (!PE.isGroup(k) && out.indexOf(k) < 0) out.push(k); }); }); return out; }
	/* visible box: the non-transparent part of a layer, in document coordinates (cached per pixel revision); null = nothing visible */
	function visLocal(L) {
		var c = L.canvas, v = L._vb, ck = L.crop ? [L.crop.x, L.crop.y, L.crop.w, L.crop.h].join(",") : ""; if (v && v.rev === L.rev && v.c === c && v.ck === ck) return v.r;
		var r = { x: 0, y: 0, w: c.width, h: c.height };
		if (c.width * c.height <= 16e6) { try { r = P.opaqueBounds(c.getContext("2d").getImageData(0, 0, c.width, c.height).data, c.width, c.height, 8); } catch (x) { } }
		if (r && L.crop) { var cr = L.crop, x0 = Math.max(r.x, cr.x), y0 = Math.max(r.y, cr.y), x1 = Math.min(r.x + r.w, cr.x + cr.w), y1 = Math.min(r.y + r.h, cr.y + cr.h); r = x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null; }   // only what the crop box shows
		L._vb = { rev: L.rev, c: c, r: r, ck: ck }; return r;
	}
	function locToDoc(L, u, v) { var c = Math.cos(L.rot), s = Math.sin(L.rot), lx = (u - L.canvas.width / 2) * L.sx, ly = (v - L.canvas.height / 2) * L.sy; return { x: L.cx + c * lx - s * ly, y: L.cy + s * lx + c * ly }; }
	PE.visBox = function (L) {
		if (PE.isGroup(L)) return P.unionBox(PE.descendants(L).filter(function (k) { return !PE.isGroup(k) && PE.effVisible(k); }).map(PE.visBox));
		var r = visLocal(L); if (!r) return null; var pts = [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]].map(function (q) { return locToDoc(L, q[0], q[1]); });
		var xs = pts.map(function (p) { return p.x; }), ys = pts.map(function (p) { return p.y; }), x0 = Math.min.apply(null, xs), y0 = Math.min.apply(null, ys); return { x: x0, y: y0, w: Math.max.apply(null, xs) - x0, h: Math.max.apply(null, ys) - y0 };
	};
	function setBox(set) { return P.unionBox(set.map(function (L) { return PE.bounds(L); })); }
	function targetsFor(moving) {
		var o = PE.opt.move, d = PE.doc, boxes = [];
		if (o.snapLayers) d.layers.forEach(function (L) { if (PE.isGroup(L) || moving.indexOf(L) >= 0 || !PE.effVisible(L) || L.opacity <= 0) return; var b = PE.visBox(L); if (b && b.w > 0 && b.h > 0) boxes.push(b); });
		return P.snapTargets(o.snap ? d.w : null, o.snap ? d.h : null, boxes);
	}
	function snapOn(e) { var o = PE.opt.move; return (o.snap || o.snapLayers) && !e.ctrl; }
	function guidesFrom(gx, gy) { PE.guides = gx.map(function (g) { return { v: g.p, k: g.k }; }).concat(gy.map(function (g) { return { h: g.p, k: g.k }; })); }
	function th() { return 6 / PE.view.zoom; }
	function startMove(set, e) {
		set = set.filter(function (L) { return !L.locked; }); if (!set.length) { PE.toast("This layer is locked"); mv = null; return; }
		var items = leaves(set).filter(function (k) { return !k.locked; });
		mv = { kind: "move", set: set, items: items.map(function (k) { return [k, k.cx, k.cy]; }), p0: e, moved: false, box0: P.unionBox(items.filter(PE.effVisible).map(PE.visBox)), tg: targetsFor(items) };
	}
	function rotStart(A, e) { var pin = cropped(A), p = pin ? fpt(A, 0, 0) : { x: A.cx, y: A.cy }; return { kind: "rot", L: A, px: p.x, py: p.y, pin: pin, cx0: A.cx, cy0: A.cy, a0: Math.atan2(e.y - p.y, e.x - p.x), rot0: A.rot }; }
	/* round 12: resize a cropped layer by its crop box: the opposite side (Alt: the middle) of the box stays put; corners keep the shape unless Shift */
	function cropScale(m, e) {
		var L = m.L, f = frameOf(L), hd = m.h, c = Math.cos(m.rot), s = Math.sin(m.rot), sx0 = m.sx0, sy0 = m.sy0;
		var qx = e.alt || !hd[0] ? f.x0 + f.w / 2 : f.x0 + (1 - hd[0]) / 2 * f.w, qy = e.alt || !hd[1] ? f.y0 + f.h / 2 : f.y0 + (1 - hd[1]) / 2 * f.h;
		var Ax = m.cx0 + c * qx * sx0 - s * qy * sy0, Ay = m.cy0 + s * qx * sx0 + c * qy * sy0, dx = e.x - Ax, dy = e.y - Ay, lx = c * dx + s * dy, ly = -s * dx + c * dy;
		var W0 = f.w * Math.abs(sx0), H0 = f.h * Math.abs(sy0), k = e.alt ? 2 : 1;
		var nw = hd[0] ? Math.max(2, lx * Math.sign(hd[0] * sx0 || 1) * k) : W0, nh = hd[1] ? Math.max(2, ly * Math.sign(hd[1] * sy0 || 1) * k) : H0;
		var uniform = (hd[0] && hd[1]) ? !e.shift : e.shift;
		if (uniform && hd[0] && hd[1]) { var g = Math.max(nw / W0, nh / H0); nw = W0 * g; nh = H0 * g; } else if (uniform) { var g2 = hd[0] ? nw / W0 : nh / H0; nw = W0 * g2; nh = H0 * g2; }
		var sx = Math.sign(sx0 || 1) * nw / f.w, sy = Math.sign(sy0 || 1) * nh / f.h;
		L.sx = sx; L.sy = sy; L.cx = Ax - (c * qx * sx - s * qy * sy); L.cy = Ay - (s * qx * sx + c * qy * sy);
	}
	/* one layer's resize, as before: from the dragged handle (Shift = the other proportion rule, Alt = from the centre) */
	function scaleDims(m, e) {
		var L = m.L, c = Math.cos(m.rot), s = Math.sin(m.rot), dx2 = e.x - m.cx0, dy2 = e.y - m.cy0, lx = c * dx2 + s * dy2, ly = -s * dx2 + c * dy2, hd = m.h, W0 = L.canvas.width * Math.abs(m.sx0), H0 = L.canvas.height * Math.abs(m.sy0);
		var ax = e.alt ? 0 : -hd[0] * W0 / 2, ay = e.alt ? 0 : -hd[1] * H0 / 2, nw = hd[0] ? Math.max(2, (lx - ax) * hd[0] * (e.alt ? 2 : 1)) : W0, nh = hd[1] ? Math.max(2, (ly - ay) * hd[1] * (e.alt ? 2 : 1)) : H0;
		var uniform = (hd[0] && hd[1]) ? !e.shift : e.shift;
		if (uniform && hd[0] && hd[1]) { var f = Math.max(nw / W0, nh / H0); nw = W0 * f; nh = H0 * f; } else if (uniform) { var f2 = hd[0] ? nw / W0 : nh / H0; nw = W0 * f2; nh = H0 * f2; }
		return { nw: nw, nh: nh, uniform: uniform, W0: W0, H0: H0, ax: ax, ay: ay };
	}
	function applyDims(m, d, nw, nh, alt) {
		var L = m.L, c = Math.cos(m.rot), s = Math.sin(m.rot), hd = m.h, ncx = alt ? 0 : d.ax + hd[0] * nw / 2, ncy = alt ? 0 : d.ay + hd[1] * nh / 2;
		L.sx = Math.sign(m.sx0 || 1) * nw / L.canvas.width; L.sy = Math.sign(m.sy0 || 1) * nh / L.canvas.height; L.cx = m.cx0 + c * ncx - s * ncy; L.cy = m.cy0 + s * ncx + c * ncy;
	}
	function uprightish(r) { var q = ((r % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI); return q < 1e-6 || Math.abs(q - 2 * Math.PI) < 1e-6; }
	/* snap the moving edges of a box that depends linearly on one size parameter per axis. edgesAt(p, axis) -> [positions]; returns the snapped parameters */
	function snapSizes(e, m, px, py, edgesAt, uniform) {
		var t = m.tg, T = th(), best = { x: null, y: null };
		[["x", px], ["y", py]].forEach(function (q) {
			var ax = q[0], p = q[1]; if (p == null) return; var e0 = edgesAt(p, ax), e1 = edgesAt(p + 1, ax);
			e0.forEach(function (v, i) { var s = P.snapAxis([v], ax === "x" ? t.x : t.y, T); if (!s) return; var np = P.linSolve(p, v, p + 1, e1[i], s.p); if (np == null || !(np > 0)) return; if (!best[ax] || Math.abs(s.d) < Math.abs(best[ax].d)) best[ax] = { d: s.d, p: np, t: s }; });
		});
		if (uniform && best.x && best.y) { if (Math.abs(best.x.d) <= Math.abs(best.y.d)) best.y = null; else best.x = null; }
		return best;
	}
	PE.defTool({ id: "move", name: "Move / Transform", key: "v", icon: "✥", opts: { auto: true, handles: true, snap: true, snapLayers: true, groups: true },
		ui: [{ k: "angle", label: "Angle", type: "number", step: 1, unit: "°", help: "Turn the selected layer to an exact angle (0 = straight). You can also drag the round handle above the layer, or just outside a corner. Hold Shift while dragging to turn in 15° steps." },
			{ type: "button", label: "⟲ 90°", title: "Turn the layer 90° to the left", act: function () { PE.rotateLayerBy(-90); } }, { type: "button", label: "⟳ 90°", title: "Turn the layer 90° to the right", act: function () { PE.rotateLayerBy(90); } }, { type: "button", label: "⇋ Flip H", title: "Flip the layer left to right", act: function () { PE.flipLayer(true); } }, { type: "button", label: "⇵ Flip V", title: "Flip the layer upside down", act: function () { PE.flipLayer(false); } }, { type: "button", label: "1:1 Original size", title: "Set the layer back to 100%: its pixels at their real size (also in the layer's right-click menu)", act: function () { PE.originalSize(); } },
			{ k: "auto", label: "Pick layer on click", type: "check" }, { k: "groups", label: "Pick the whole group", type: "check" }, { k: "handles", label: "Transform handles", type: "check" }, { k: "snap", label: "Snap to canvas edges", type: "check" }, { k: "snapLayers", label: "Snap to other layers", type: "check" }, { type: "button", label: "✎ Edit text / equation / shape", act: function () { var L = PE.active(); if (L && L.type === "text") PE.editActiveText(); else if (L && L.eq) PE.dlgEquation(L); else if (L && L.shape) PE.setTool("shape"); else PE.toast("Select a text, equation or shape layer first (click it on the picture)"); } }, { type: "button", label: "✂ Remove background (AI)", act: function () { PE.aiRemoveBackground(); } }],
		optsTarget: function () { var L = PE.active(); return L && !PE.isGroup(L) ? angleBox : null; },
		optGet: function (k) { if (k !== "angle") return undefined; var L = PE.active(); return L && !PE.isGroup(L) ? P.angleDeg(L.rot) : 0; },
		onopt: function (k, v) { if (k !== "angle") return; var L = PE.active(); if (!L || PE.isGroup(L) || L.locked) return; L.rot = P.degToRot(v); PE.invalidate(); PE.later("angle", function () { PE.commit("Rotate layer"); }, 500); },
		hint: "Drag to move. Drag the round handle above the layer to rotate it (Shift = 15° steps), or type an Angle. Shift / Ctrl-click adds or removes layers; drag on empty canvas to box-select several. Handles resize (Shift = other proportions), just outside a corner rotates. On a text: the corners make the text bigger or smaller (it stays sharp), the side pills change the box width so the words re-wrap. Hold Ctrl (or Alt) while dragging = no snapping. Arrows nudge.",
		down: function (e) {
			var o = PE.opt.move, A = PE.active(), set = PE.moveSet(), multi = set.length > 1, sp = scr(e), i;
			mv = null; PE.guides = [];
			if (o.handles && !e.shift && !e.ctrl) {
				if (multi) {
					var b = setBox(set); if (b) for (i = 0; i < 8; i++) { var hs = boxHandle(b, HANDLES[i]); if (Math.hypot(hs.x - sp.x, hs.y - sp.y) < 9) {
						var its = leaves(set).filter(function (k) { return !k.locked; }); if (its.length !== leaves(set).length) { PE.toast("A locked layer is in the selection"); return; }
						mv = { kind: "mscale", set: set, b0: b, vb0: P.unionBox(its.filter(PE.effVisible).map(PE.visBox)) || b, h: HANDLES[i], items: its.map(function (k) { return [k, k.cx, k.cy, k.sx, k.sy, k.rot]; }), tg: targetsFor(its) }; return; } }
				} else if (A && A.visible && !PE.isGroup(A) && !A.locked) {
					var rh = rotHandle(A); if (Math.hypot(rh.x - sp.x, rh.y - sp.y) < 11) { mv = rotStart(A, e); return; }
					var isText = A.type === "text" && A.text && PE.textBoxHit;
					if (isText) {   // a text layer: the purple handles on its box change the wrap width (and, with Auto-fit text, the box height); Alt on a box corner = scale
						var tbh = PE.textBoxHit(A, e);
						if (tbh) { if (e.alt && tbh.hx !== 0.5 && tbh.hy !== 0.5) { mv = { kind: "tscale", tb: PE.textScaleStart(A, tbh.hx * 2 - 1, tbh.hy * 2 - 1, e, false) }; return; } mv = { kind: "tbox", tb: PE.textBoxStart(A, tbh) }; return; }
						// round 10: the corners of the one text box make the whole text bigger / smaller (font size, so it stays sharp); Alt = about the centre
						if (!A.text.fit) for (i = 0; i < 8; i += 2) { var tc = hScreen(A, HANDLES[i]); if (Math.hypot(tc.x - sp.x, tc.y - sp.y) < 10) { mv = { kind: "tscale", tb: PE.textScaleStart(A, HANDLES[i][0], HANDLES[i][1], e, e.alt) }; return; } }
					}
					if (!isText) for (i = 0; i < 8; i++) { var s = handleScreen(A, HANDLES[i]); if (Math.hypot(s.x - sp.x, s.y - sp.y) < 9) { mv = { kind: "scale", L: A, h: HANDLES[i], sx0: A.sx, sy0: A.sy, cx0: A.cx, cy0: A.cy, rot: A.rot, p0: e, tg: targetsFor([A]) }; return; } }
					var corners = [0, 2, 4, 6].map(function (k) { return hScreen(A, HANDLES[k]); });
					for (i = 0; i < 4; i++) { var dd = Math.hypot(corners[i].x - sp.x, corners[i].y - sp.y); if (dd >= 10 && dd < 30 && !PE.layerAtPoint(A, e.x, e.y)) { mv = rotStart(A, e); return; } }
				}
			}
			var raw = o.auto ? PE.layerAt(e.x, e.y, { unlocked: true }) : null; if (raw && raw !== A && PE.isBackdrop(raw)) raw = null;
			var hit = raw ? pickTarget(raw, multi ? null : A, o.groups) : null;
			if (e.shift || e.ctrl) {   // add to / take out of the selection; on empty canvas a rubber band adds
				if (hit) { var now = PE.toggleMove(hit); if (now) startMove(PE.moveSet(), e); return; }
				mv = { kind: "band", a: e, b: e, add: true }; return;
			}
			if (hit && multi && set.indexOf(hit) >= 0) { startMove(set, e); return; }   // dragging one of the selected layers moves them all
			if (multi && hit && PE.ancestorsOf(hit).some(function (g) { return set.indexOf(g) >= 0; })) { startMove(set, e); return; }
			if (hit) { if (hit !== A || multi) { if (PE.setMulti) PE.setMulti([]); PE.setActive(hit.id); } startMove([hit], e); return; }
			if (!o.auto) { if (set.length) startMove(set, e); return; }
			if (multi) { var mb = setBox(set); if (mb && e.x >= mb.x && e.y >= mb.y && e.x <= mb.x + mb.w && e.y <= mb.y + mb.h) { startMove(set, e); return; } }
			else if (A && !PE.isLockedDeep(A) && PE.layerAtPoint(A, e.x, e.y) && PE.effVisible(A)) { startMove([A], e); return; }   // e.g. dragging the active background picture
			mv = { kind: "band", a: e, b: e, add: false };   // empty canvas (or outside the picture): rubber-band select
		},
		move: function (e) {
			if (!mv) return; var L = mv.L, T = th();
			if (mv.kind === "band") { mv.b = e; PE.invalidateOverlay(); return; }
			if (mv.kind === "tbox") { PE.textBoxMove(mv.tb, e); mv.moved = mv.tb.moved; return; }
			if (mv.kind === "tscale") { PE.textScaleMove(mv.tb, e); mv.moved = mv.tb.moved; return; }
			if (mv.kind === "move") {
				var dx = Math.round(e.x - mv.p0.x), dy = Math.round(e.y - mv.p0.y); if (e.shift) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
				PE.guides = [];
				if (snapOn(e) && !e.alt && mv.box0) {
					var lockX = e.shift && dx === 0, lockY = e.shift && dy === 0, r = P.snapBox({ x: mv.box0.x + dx, y: mv.box0.y + dy, w: mv.box0.w, h: mv.box0.h }, mv.tg, T);   // Shift keeps the drag on one axis: only that axis snaps
					if (!lockX) dx += r.dx; else r.gx = []; if (!lockY) dy += r.dy; else r.gy = []; guidesFrom(r.gx, r.gy);
				}
				mv.items.forEach(function (g) { g[0].cx = g[1] + dx; g[0].cy = g[2] + dy; }); mv.moved = mv.moved || dx !== 0 || dy !== 0; PE.invalidate(); return;
			}
			if (mv.kind === "rot") { var a = Math.atan2(e.y - mv.py, e.x - mv.px), rr = mv.rot0 + (a - mv.a0); rr = P.snapAngle(rr, e.shift ? 15 : 0, e.ctrl ? 0 : 2); L.rot = rr; if (mv.pin) { var pq = fpt(L, 0, 0); L.cx += mv.px - pq.x; L.cy += mv.py - pq.y; } mv.moved = true; mv.at = e; PE.invalidate(); PE.invalidateOverlay(); return; }
			if (mv.kind === "scale") {
				if (cropped(L)) { cropScale(mv, e); mv.moved = true; PE.invalidate(); return; }
				var d = scaleDims(mv, e), nw = d.nw, nh = d.nh; applyDims(mv, d, nw, nh, e.alt); PE.guides = [];
				var vr = visLocal(L);
				if (snapOn(e) && vr && uprightish(mv.rot) && mv.sx0 > 0 && mv.sy0 > 0) {
					var hd = mv.h, W = L.canvas.width, H = L.canvas.height;
					var edgesAt = function (p, ax) { var keep = [L.sx, L.sy, L.cx, L.cy]; if (ax === "x") applyDims(mv, d, p, nh, e.alt); else applyDims(mv, d, nw, p, e.alt); var out = ax === "x" ? [L.cx + (vr.x - W / 2) * L.sx, L.cx + (vr.x + vr.w - W / 2) * L.sx] : [L.cy + (vr.y - H / 2) * L.sy, L.cy + (vr.y + vr.h - H / 2) * L.sy]; L.sx = keep[0]; L.sy = keep[1]; L.cx = keep[2]; L.cy = keep[3]; var side = ax === "x" ? hd[0] : hd[1]; return e.alt ? out : side < 0 ? [out[0], NaN] : [NaN, out[1]]; };
					var bs = snapSizes(e, mv, hd[0] ? nw : null, hd[1] ? nh : null, edgesAt, d.uniform);
					if (bs.x || bs.y) {
						if (d.uniform) { var f = bs.x ? bs.x.p / nw : bs.y.p / nh; nw *= f; nh *= f; } else { if (bs.x) nw = bs.x.p; if (bs.y) nh = bs.y.p; }
						applyDims(mv, d, Math.max(2, nw), Math.max(2, nh), e.alt); guidesFrom(bs.x ? [bs.x.t] : [], bs.y ? [bs.y.t] : []);
					}
				}
				mv.moved = true; PE.invalidate(); return;
			}
			if (mv.kind === "mscale") {
				var b0 = mv.b0, h2 = mv.h, ux = e.alt ? b0.x + b0.w / 2 : h2[0] < 0 ? b0.x + b0.w : b0.x, uy = e.alt ? b0.y + b0.h / 2 : h2[1] < 0 ? b0.y + b0.h : b0.y;
				var ex = h2[0] > 0 ? b0.x + b0.w : b0.x, ey = h2[1] > 0 ? b0.y + b0.h : b0.y, fx = h2[0] ? Math.max(0.02, (e.x - ux) / ((ex - ux) || 1)) : 1, fy = h2[1] ? Math.max(0.02, (e.y - uy) / ((ey - uy) || 1)) : 1;
				var uni = (h2[0] && h2[1]) ? !e.shift : e.shift;
				if (uni && h2[0] && h2[1]) fx = fy = Math.max(fx, fy); else if (uni) { if (h2[0]) fy = fx; else fx = fy; }
				PE.guides = [];
				if (snapOn(e)) {
					var vb = mv.vb0, edgesAt2 = function (f, ax) { var o0 = ax === "x" ? [vb.x, vb.x + vb.w] : [vb.y, vb.y + vb.h], a0 = ax === "x" ? ux : uy, side = ax === "x" ? h2[0] : h2[1], out = o0.map(function (v) { return P.scaleAbout(v, a0, f); }); return e.alt ? out : side < 0 ? [out[0], NaN] : [NaN, out[1]]; };
					var bs2 = snapSizes(e, mv, h2[0] ? fx : null, h2[1] ? fy : null, edgesAt2, uni);
					if (bs2.x || bs2.y) { if (uni) { var g2 = bs2.x ? bs2.x.p : bs2.y.p; if (h2[0] && h2[1]) fx = fy = g2; else fx = fy = g2; } else { if (bs2.x) fx = bs2.x.p; if (bs2.y) fy = bs2.y.p; } guidesFrom(bs2.x ? [bs2.x.t] : [], bs2.y ? [bs2.y.t] : []); }
				}
				mv.items.forEach(function (it) {
					var k = it[0]; k.cx = P.scaleAbout(it[1], ux, fx); k.cy = P.scaleAbout(it[2], uy, fy);
					var q = ((it[5] % Math.PI) + Math.PI) % Math.PI, sxF, syF;
					if (Math.abs(fx - fy) < 1e-9 || q < 1e-6 || Math.PI - q < 1e-6) { sxF = fx; syF = fy; } else if (Math.abs(q - Math.PI / 2) < 1e-6) { sxF = fy; syF = fx; } else { sxF = syF = Math.sqrt(fx * fy); }   // a layer at an odd angle cannot be stretched without skewing: it scales evenly
					k.sx = it[3] * sxF; k.sy = it[4] * syF;
				});
				mv.moved = true; PE.invalidate();
			}
		},
		up: function (e) {
			var m = mv; mv = null; PE.guides = [];
			if (m && m.kind === "band") { bandSelect(m, e); PE.invalidateOverlay(); return; }
			if (m && m.moved) {
				var n = m.set ? m.set.length : 1, grp = m.set && n === 1 && PE.isGroup(m.set[0]);
				if (m.kind === "rot") PE.emit("opts", "move");
				PE.commit(m.kind === "tbox" ? "Text box" : m.kind === "tscale" ? "Text size" : m.kind === "move" ? (n > 1 ? "Move " + n + " layers" : grp ? "Move group" : "Move layer") : m.kind === "rot" ? "Rotate layer" : m.kind === "mscale" ? "Resize " + n + " layers" : "Resize layer");
			}
			PE.invalidateOverlay();
		},
		abort: function () {
			var m = mv; mv = null; PE.guides = []; if (!m) return;
			if (m.kind === "move") m.items.forEach(function (g) { g[0].cx = g[1]; g[0].cy = g[2]; });
			else if (m.kind === "mscale") m.items.forEach(function (it) { var k = it[0]; k.cx = it[1]; k.cy = it[2]; k.sx = it[3]; k.sy = it[4]; });
			else if (m.kind === "tbox" || m.kind === "tscale") PE.textBoxAbort(m.tb);
			else if (m.kind === "scale") { m.L.cx = m.cx0; m.L.cy = m.cy0; m.L.sx = m.sx0; m.L.sy = m.sy0; } else if (m.kind === "rot") { m.L.rot = m.rot0; if (m.cx0 != null) { m.L.cx = m.cx0; m.L.cy = m.cy0; } }
			PE.invalidate();
		},
		cancel: function () { if (mv && mv.kind !== "band") this.abort(); mv = null; hoverTM = null; hoverPick = null; },
		hover: function (e) {   // a text layer under the pointer shows its box; the cursor tells when a box edge can be dragged
			if (!PE.doc) return; var A = PE.active(), h = null; if (PE.opt.move.handles && PE.moveSet().length === 1 && A && A.type === "text" && A.text) h = PE.textBoxHit(A, e);
			var cur = h ? PE.textBoxCursor(h, A) : handleCursor(A, e); PE.els.over.style.cursor = cur;
			// round 10: say what a text box handle does (a tooltip on the canvas)
			var tip = ""; if (isTxt(A)) { if (h) tip = h.hx !== 0.5 && h.hy !== 0.5 ? "Drag to resize the text box (Auto-fit text: the size follows)" : h.hy === 0.5 ? "Drag to change the box width: the words re-wrap, the size stays" : "Drag to change the box height (Auto-fit text)"; else if (/resize/.test(cur)) tip = "Drag the corner to make the text bigger or smaller (Alt: from the centre)"; else if (cur === ROT_CUR) tip = "Drag to rotate"; }
			if (PE.els.over.title !== tip) PE.els.over.title = tip;
			var raw = PE.opt.move.auto ? PE.layerAt(e.x, e.y, { unlocked: true }) : null; if (raw && PE.isBackdrop(raw)) raw = null; var hp2 = raw ? pickTarget(raw, PE.moveSet().length > 1 ? null : A, PE.opt.move.groups) : null; if (hp2 !== hoverPick) { hoverPick = hp2; PE.invalidateOverlay(); } var ht = PE.textAt ? PE.textAt(e) : null; if (ht === A) ht = null; if (ht !== hoverTM) { hoverTM = ht; PE.invalidateOverlay(); }
		},
		overlay: function (x, v) {
			if (hoverTM && PE.doc.layers.indexOf(hoverTM) >= 0 && PE.drawTextFrame) PE.drawTextFrame(x, hoverTM, false);
			if (!mv && hoverPick && PE.ptr.inside && PE.doc.layers.indexOf(hoverPick) >= 0 && PE.moveSet().indexOf(hoverPick) < 0) {   // round 9: the layer a click would pick, outlined thinly while you hover
				var hb = PE.isGroup(hoverPick) ? PE.groupBounds(hoverPick) : null, hp = hb ? [[hb.x, hb.y], [hb.x + hb.w, hb.y], [hb.x + hb.w, hb.y + hb.h], [hb.x, hb.y + hb.h]] : PE.corners(hoverPick);
				x.save(); x.setLineDash([3, 3]); x.beginPath(); hp.map(function (p) { return PE.toScreen(p[0], p[1]); }).forEach(function (p, i) { i ? x.lineTo(p.x, p.y) : x.moveTo(p.x, p.y); }); x.closePath(); x.strokeStyle = "rgba(0,0,0,0.5)"; x.lineWidth = 2.5; x.stroke(); x.strokeStyle = "rgba(120,190,255,0.95)"; x.lineWidth = 1; x.stroke(); x.restore();
			}
			if (mv && mv.kind === "band") { var a = PE.toScreen(mv.a.x, mv.a.y), b = PE.toScreen(mv.b.x, mv.b.y), r = P.rectFrom(a.x, a.y, b.x, b.y); x.fillStyle = "rgba(26,115,232,0.12)"; x.fillRect(r.x, r.y, r.w, r.h); x.lineWidth = 1; [["#000", 0], ["#fff", 4]].forEach(function (p) { x.setLineDash([4, 4]); x.lineDashOffset = p[1]; x.strokeStyle = p[0]; x.strokeRect(r.x + 0.5, r.y + 0.5, r.w, r.h); }); x.setLineDash([]); x.lineDashOffset = 0; }
			var set = PE.moveSet(), o = PE.opt.move; if (!set.length) return;
			if (set.length > 1) {
				set.forEach(function (L) { if (PE.isGroup(L)) { var g = PE.groupBounds(L); if (!g) return; var q = [[g.x, g.y], [g.x + g.w, g.y], [g.x + g.w, g.y + g.h], [g.x, g.y + g.h]].map(function (p) { return PE.toScreen(p[0], p[1]); }); PE.selOutline(x, q); return; } PE.selOutline(x, PE.corners(L).map(function (p) { return PE.toScreen(p[0], p[1]); })); });
				var bb = setBox(set); if (!bb) return; var s0 = PE.toScreen(bb.x, bb.y), s1 = PE.toScreen(bb.x + bb.w, bb.y + bb.h); x.strokeStyle = "#1a73e8"; x.lineWidth = 1.5; x.setLineDash([6, 4]); x.strokeRect(s0.x, s0.y, s1.x - s0.x, s1.y - s0.y); x.setLineDash([]);
				if (o.handles) for (var k = 0; k < 8; k++) { var hs = boxHandle(bb, HANDLES[k]); PE.handleBox(x, hs.x, hs.y, 4.5); }
				x.font = "11px system-ui,sans-serif"; var lbl = set.length + " layers"; x.fillStyle = "rgba(26,115,232,0.9)"; x.fillRect(s0.x, s0.y - 18, x.measureText(lbl).width + 10, 16); x.fillStyle = "#fff"; x.fillText(lbl, s0.x + 5, s0.y - 6);
				return;
			}
			var L = set[0]; if (!o.handles || !L.visible) return;
			if (PE.isGroup(L)) { var gb = PE.groupBounds(L); if (!gb) return; var g0 = PE.toScreen(gb.x, gb.y), g1 = PE.toScreen(gb.x + gb.w, gb.y + gb.h);
				PE.descendants(L).forEach(function (k) { if (!PE.isGroup(k) && PE.effVisible(k)) PE.selOutline(x, PE.corners(k).map(function (p) { return PE.toScreen(p[0], p[1]); }), true); });   // round 9: every layer in the group, faint
				x.save(); x.setLineDash([6, 4]); x.strokeStyle = "rgba(0,0,0,0.55)"; x.lineWidth = 3.5; x.strokeRect(g0.x, g0.y, g1.x - g0.x, g1.y - g0.y); x.strokeStyle = "#3b9bff"; x.lineWidth = 1.75; x.strokeRect(g0.x, g0.y, g1.x - g0.x, g1.y - g0.y); x.restore();
				PE.selTag(x, [g0, { x: g1.x, y: g0.y }], "▸ " + L.name + " (group)"); return; }
			var pts = boxCorners(L).map(function (p) { return PE.toScreen(p[0], p[1]); }); PE.selOutline(x, pts);
			if (!L.locked) drawRotHandle(x, L, mv && mv.kind === "rot" ? mv : null);
			if (!mv && PE.opt.move.tags !== false) PE.selTag(x, pts, L.name + (L.locked ? " 🔒" : ""));
			if (isTxt(L) && L.text.pathOn && PE.drawTextPathGuide) PE.drawTextPathGuide(x, L);   // text on a curve: its ellipse as a dashed line + the orange dot
			if (isTxt(L) && PE.drawTextBoxHandles) {   // round 10: one box. Corners = text size (not with Auto-fit text: there the corners resize the box), side pills = box width
				if (!L.text.fit && !L.locked) for (var j = 0; j < 8; j += 2) { var sj = hScreen(L, HANDLES[j]); PE.handleBox(x, sj.x, sj.y, 4.5); }
				if (!L.locked) PE.drawTextBoxHandles(x, L); return;
			}
			for (var i = 0; i < 8; i++) { var s = handleScreen(L, HANDLES[i]); PE.handleBox(x, s.x, s.y, 4.5); }
		} });
	/* rubber band: every visible, unlocked layer whose visible box the band touches (not the full-canvas background picture); "Pick the whole group" picks groups */
	function bandSelect(m, e) {
		var a = PE.toScreen(m.a.x, m.a.y), b = PE.toScreen(e.x, e.y), o = PE.opt.move, cur = m.add ? PE.moveSet() : [];
		if (Math.hypot(a.x - b.x, a.y - b.y) < 4) { if (!m.add && PE.setMulti) { PE.setMulti([]); } return; }   // a plain click on empty canvas: back to one layer
		var r = P.rectFrom(m.a.x, m.a.y, e.x, e.y), picked = cur.slice();
		PE.doc.layers.forEach(function (L) {
			if (PE.isGroup(L) || !PE.effVisible(L) || L.locked || PE.isBackdrop(L)) return; var vb = PE.visBox(L); if (!P.boxesTouch(vb, r)) return;
			var tgt = o.groups ? PE.topGroupOf(L) : L; if (tgt.locked) return; if (picked.indexOf(tgt) < 0) picked.push(tgt);
		});
		picked = picked.filter(function (L) { return !PE.ancestorsOf(L).some(function (g) { return picked.indexOf(g) >= 0; }); });
		if (!picked.length) { if (!m.add && PE.setMulti) PE.setMulti([]); PE.toast("No layer in that box"); return; }
		var top = picked.slice().sort(function (p, q) { return PE.indexOf(p) - PE.indexOf(q); }).pop();
		if (picked.length === 1) { PE.setMulti([]); PE.setActive(picked[0].id); } else { PE.setActive(top.id); PE.setMulti(picked.map(function (L) { return L.id; })); PE.toast(picked.length + " layers selected: drag one to move them all"); }
	}
	PE.isBackdrop = function (L) { var d = PE.doc, b = PE.bounds(L); return PE.indexOf(L) === 0 && PE.isIdentity(L) && b.x <= 1 && b.y <= 1 && b.x + b.w >= d.w - 1 && b.y + b.h >= d.h - 1; };
	PE.layerAtPoint = function (L, x, y) { if (PE.isGroup(L)) { var gb = PE.groupBounds(L); return x >= gb.x && y >= gb.y && x <= gb.x + gb.w && y <= gb.y + gb.h; } var p = PE.toLayerPt(L, x, y); return p.x >= 0 && p.y >= 0 && p.x < L.canvas.width && p.y < L.canvas.height; };
	/* arrow keys: the whole selection moves (Shift = 10 px); the keys pressed within 0.35 s make one undo step */
	PE.nudge = function (dx, dy) {
		var set = PE.moveSet().filter(function (L) { return !L.locked; }); if (!set.length) { if (PE.active() && PE.active().locked) PE.toast("This layer is locked"); return; }
		set.forEach(function (L) { PE.translate(L, dx, dy); }); PE.invalidate(); var n = set.length;
		PE.later("nudge", function () { PE.commit(n > 1 ? "Move " + n + " layers" : "Move layer"); }, 350);
	};

	/* ---------- selection tools ---------- */
	function selMode(e) { var o = PE.opt[PE.toolId].mode || "new"; return e.shift && e.alt ? "int" : e.shift ? "add" : e.alt ? "sub" : o; }
	var selDrag = null;
	function rectOf(a, b, e, square) { var x0 = a.x, y0 = a.y, x1 = b.x, y1 = b.y; if (square) { var d = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)); x1 = x0 + Math.sign(x1 - x0 || 1) * d; y1 = y0 + Math.sign(y1 - y0 || 1) * d; } if (e && e.alt && false) { x0 = 2 * a.x - x1; y0 = 2 * a.y - y1; } return { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) }; }
	PE.defTool({ id: "marquee", name: "Rectangular / Elliptical Select", key: "m", icon: "⬚", opts: { shape: "rect", mode: "new", feather: 0, tint: true },
		ui: [{ k: "shape", label: "Shape", type: "seg", options: [["rect", "Rectangle"], ["ellipse", "Ellipse"]] }, { k: "mode", label: "Mode", type: "seg", options: [["new", "New"], ["add", "Add"], ["sub", "Subtract"], ["int", "Intersect"]] }, { k: "feather", label: "Feather", type: "range", min: 0, max: 100, step: 1, unit: "px" }, { k: "tint", label: "Blue tint", type: "check", help: "A light blue wash over what is selected, so you can see the selection. Turn it off to see the real colours (it is always hidden while an Adjust or Filter window is open). The dotted edge stays." }],
		hint: "Drag to select. Shift = square / add, Alt = subtract. Drag inside an existing selection to move it. Click to deselect.",
		down: function (e) {
			var inside = PE.sel && PE.opt.marquee.mode === "new" && !e.shift && !e.alt && PE.selMask()[Math.max(0, Math.min(PE.doc.h - 1, Math.floor(e.y))) * PE.doc.w + Math.max(0, Math.min(PE.doc.w - 1, Math.floor(e.x)))] > 127;
			selDrag = inside ? { move: true, p0: e, base: PE.clone(PE.sel.c) } : { a: e, b: e, mode: selMode(e), e: e };
		},
		move: function (e) { if (!selDrag) return; if (selDrag.move) { var dx = Math.round(e.x - selDrag.p0.x), dy = Math.round(e.y - selDrag.p0.y), x = PE.sel.c.getContext("2d"); x.clearRect(0, 0, PE.doc.w, PE.doc.h); x.drawImage(selDrag.base, dx, dy); PE.selChanged(); } else { selDrag.b = e; selDrag.sq = e.shift && selDrag.mode === "new"; PE.invalidateOverlay(); } },
		up: function (e) {
			var d = selDrag; selDrag = null; if (!d) return;
			if (d.move) { PE.commit("Move selection"); return; }
			var o = PE.opt.marquee, r = rectOf(d.a, d.b, e, d.sq); if (r.w < 2 && r.h < 2) { if (PE.sel) { PE.selClear(); PE.commit("Deselect"); } return; }
			PE.selShape(function (x) { if (o.shape === "ellipse") { x.beginPath(); x.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2, 0, 0, 6.2832); x.fill(); } else x.fillRect(r.x, r.y, r.w, r.h); }, d.mode);
			if (PE.sel) PE.sel.ell = o.shape === "ellipse" && d.mode === "new" && !(o.feather > 0) ? { cx: r.x + r.w / 2, cy: r.y + r.h / 2, rx: r.w / 2, ry: r.h / 2 } : null;   // an elliptical selection: the Text tool can type along it
			if (o.feather > 0) PE.selFeather(o.feather); PE.commit("Select");
		},
		overlay: function (x) { if (!selDrag || selDrag.move) return; var r = rectOf(selDrag.a, selDrag.b, null, selDrag.sq), s0 = PE.toScreen(r.x, r.y), z = PE.view.zoom; x.lineWidth = 1; [["#000", 0], ["#fff", 5]].forEach(function (p) { x.setLineDash([5, 5]); x.lineDashOffset = p[1]; x.strokeStyle = p[0]; if (PE.opt.marquee.shape === "ellipse") { x.beginPath(); x.ellipse(s0.x + r.w * z / 2, s0.y + r.h * z / 2, r.w * z / 2, r.h * z / 2, 0, 0, 6.2832); x.stroke(); } else x.strokeRect(s0.x, s0.y, r.w * z, r.h * z); }); x.setLineDash([]); x.lineDashOffset = 0; },
		cancel: function () { selDrag = null; } });
	var lasso = null;
	function lassoDone(mode) { var pts = lasso.pts; lasso = null; if (pts.length < 3) { PE.invalidateOverlay(); return; } PE.selShape(function (x) { x.beginPath(); pts.forEach(function (p, i) { i ? x.lineTo(p.x, p.y) : x.moveTo(p.x, p.y); }); x.closePath(); x.fill(); }, mode); if (PE.opt.lasso.feather > 0) PE.selFeather(PE.opt.lasso.feather); PE.commit("Lasso select"); PE.invalidateOverlay(); }
	PE.defTool({ id: "lasso", name: "Lasso / Polygon Select", key: "l", icon: "➰", opts: { style: "free", mode: "new", feather: 0, tint: true },
		ui: [{ k: "style", label: "Style", type: "seg", options: [["free", "Freehand"], ["poly", "Polygon"]] }, { k: "mode", label: "Mode", type: "seg", options: [["new", "New"], ["add", "Add"], ["sub", "Subtract"], ["int", "Intersect"]] }, { k: "feather", label: "Feather", type: "range", min: 0, max: 100, step: 1, unit: "px" }, { k: "tint", label: "Blue tint", type: "check", help: "A light blue wash over what is selected, so you can see the selection. Turn it off to see the real colours (it is always hidden while an Adjust or Filter window is open). The dotted edge stays." }],
		hint: "Freehand: drag around the area. Polygon: click each corner, double-click or press Enter to close.",
		down: function (e) {
			var o = PE.opt.lasso;
			if (o.style === "poly") { if (!lasso) lasso = { pts: [], mode: selMode(e), poly: true }; var f = lasso.pts[0]; if (f && Math.hypot((f.x - e.x) * PE.view.zoom, (f.y - e.y) * PE.view.zoom) < 8 && lasso.pts.length > 2) { lassoDone(lasso.mode); return; } lasso.pts.push({ x: e.x, y: e.y }); lasso.cur = e; PE.invalidateOverlay(); }
			else lasso = { pts: [{ x: e.x, y: e.y }], mode: selMode(e), free: true };
		},
		move: function (e) { if (lasso && lasso.free) { lasso.pts.push({ x: e.x, y: e.y }); PE.invalidateOverlay(); } },
		hover: function (e) { if (lasso && lasso.poly) { lasso.cur = e; PE.invalidateOverlay(); } },
		up: function () { if (lasso && lasso.free) lassoDone(lasso.mode); },
		dbl: function () { if (lasso && lasso.poly) { lasso.pts.pop(); lassoDone(lasso.mode); } },
		enter: function () { if (lasso && lasso.poly) lassoDone(lasso.mode); }, cancel: function () { lasso = null; },
		overlay: function (x) { if (!lasso) return; x.lineWidth = 1; [["#000", 0], ["#fff", 5]].forEach(function (p) { x.strokeStyle = p[0]; x.setLineDash([5, 5]); x.lineDashOffset = p[1]; x.beginPath(); lasso.pts.forEach(function (q, i) { var s = PE.toScreen(q.x, q.y); i ? x.lineTo(s.x, s.y) : x.moveTo(s.x, s.y); }); if (lasso.poly && lasso.cur) { var c = PE.toScreen(lasso.cur.x, lasso.cur.y); x.lineTo(c.x, c.y); } x.stroke(); }); x.setLineDash([]); x.lineDashOffset = 0; } });
	/* 2026-11-14: simple by default. Without "More options" the wand always does the plain thing: select the colour you click, joined to
	   the spot, on the layer you see there (so Delete hits that layer), new selection each click (Shift adds, Alt subtracts), and Delete also
	   cleans a green / blue / red screen's tint off the edges. The pro settings only apply while "More options" is on. */
	function wandEff() { var o = PE.opt.wand; return o.pro ? o : { tol: o.tol, contiguous: true, merged: false, mode: "new", smooth: true, pick: "top", what: "color", clean: true }; }
	PE.wandEff = wandEff;
	function wandPro(u) { u.show = "pro"; return u; }
	PE.defTool({ id: "wand", name: "Magic Wand (select by colour)", key: "w", icon: "✨", opts: { tol: 32, contiguous: true, merged: false, mode: "new", smooth: true, pick: true, what: "color", clean: true, pro: false, tint: true },
		ui: [{ k: "tol", label: "Tolerance", type: "range", min: 0, max: 255, step: 1, help: "How close a colour has to be to the one you click to be selected too. Low: only that exact colour. Higher: shades of it as well (a green screen with uneven light needs about 40-80). If the selection leaks into your picture, lower it." },
			{ type: "button", label: "⌫ Delete selected", when: function () { return !!PE.sel; }, title: "Remove the selected pixels from the layer (Delete key)", act: function () { PE.clearSelection(); } },
			{ type: "button", label: "⇄ Invert", when: function () { return !!PE.sel; }, title: "Select the opposite part (Ctrl+Shift+I)", act: function () { PE.selInvert(); PE.commit("Invert selection"); PE.emit("opts", "wand"); } },
			{ type: "button", label: "🎨 Remove a colour…", title: "Like Camtasia's Remove a Color: make one colour see-through everywhere on the layer (inside shapes too), with a soft edge, and see it live", act: function () { PE.removeColorDialog(PE.wandColor); } },
			{ k: "tint", label: "Blue tint", type: "check", help: "A light blue wash over what is selected, so you can see the selection. Turn it off to see the real colours (it is always hidden while an Adjust or Filter window is open). The dotted edge stays." },
			{ k: "pro", label: "More options", type: "check", help: "Off (simple): click a colour and it is selected, only the part joined to where you clicked, on the layer you see there. Delete removes it and cleans a green-screen tint off the edges. Shift-click adds more, Alt-click takes some away. On: every setting (select everything else, all layers, add / subtract mode ...) for experts." },
			wandPro({ k: "what", label: "Select", type: "seg", options: [["color", "The colour I click"], ["rest", "Everything else"]], help: "The colour I click (like GIMP and Photoshop): clicking the white background selects the white, and Delete removes it. Everything else: clicking the white selects everything that is NOT white (the drawing), ready to copy (Ctrl+C) and paste as a new layer." }),
			wandPro({ k: "contiguous", label: "Contiguous", type: "check", help: "On: only the area joined to where you click (the background outside a logo, not the same colour inside its letters). Off: that colour everywhere on the layer." }),
			wandPro({ k: "merged", label: "Use what I see (all layers)", type: "check", help: "On: the wand looks at the picture as you see it, all layers together, but Delete still removes from the layer selected in the Layers panel. Off: it looks at one layer only." }),
			wandPro({ k: "pick", label: "Pick the layer under the click", type: "check", help: "On: the wand works on the layer you see where you click (it becomes the selected layer). Off: always the layer selected in the Layers panel." }),
			wandPro({ k: "smooth", label: "Smooth edges", type: "check" }),
			wandPro({ k: "clean", label: "Clean coloured edges on Delete", type: "check", help: "After Delete, takes the tint of a green, blue or red background out of the pixels along the cut, so no coloured rim is left round the outline. White, black and mixed colours are left alone." }),
			wandPro({ k: "mode", label: "Mode", type: "seg", options: [["new", "New"], ["add", "Add"], ["sub", "Subtract"], ["int", "Intersect"]], help: "What a click does with the selection you already have. Shift-click always adds, Alt-click always subtracts." })],
		hint: "Click the background (or any colour) to select it, then press Delete. Only the part joined to your click is selected, so the same colour inside your picture stays. Shift-click adds more, Alt-click takes some away.",
		down: function (e) {
			var o = wandEff(), d = PE.doc, L = PE.active(), mask, w, h, rgb = null;
			if (o.pick === "top") {   // simple: the topmost visible layer that really has a pixel under the click
				for (var ti = d.layers.length - 1; ti >= 0; ti--) {
					var T = d.layers[ti]; if (PE.isGroup(T) || !PE.effVisible(T) || T.locked) continue; var tq = PE.toLayerPt(T, e.x, e.y);
					if (tq.x < 0 || tq.y < 0 || tq.x >= T.canvas.width || tq.y >= T.canvas.height) continue; if (T.canvas.getContext("2d").getImageData(Math.floor(tq.x), Math.floor(tq.y), 1, 1).data[3] < 24) continue;
					if (T !== L) { PE.setActive(T.id); L = T; } break;
				}
			} else if (o.pick && !o.merged && L) {   // the layer that is really visible under the click (a letter on its own layer, a pasted picture ...)
				for (var li = d.layers.length - 1; li >= 0; li--) {
					var C = d.layers[li]; if (C === L) break; if (PE.isGroup(C) || !PE.effVisible(C)) continue; var q = PE.toLayerPt(C, e.x, e.y), cw = C.canvas.width, ch = C.canvas.height;
					if (q.x < 0 || q.y < 0 || q.x >= cw || q.y >= ch) continue; if (C.canvas.getContext("2d").getImageData(Math.floor(q.x), Math.floor(q.y), 1, 1).data[3] < 24) continue;
					if (C !== L && !C.locked) { PE.setActive(C.id); L = C; PE.toast("Picked layer “" + C.name + "”"); } break;
				}
			}
			var px = Math.max(0, Math.min(d.w - 1, Math.floor(e.x))), py = Math.max(0, Math.min(d.h - 1, Math.floor(e.y)));
			if (o.merged || !L) { var c = PE.flatten(), id = c.getContext("2d").getImageData(0, 0, c.width, c.height); mask = P.floodMask(id.data, c.width, c.height, e.x, e.y, o.tol, o.contiguous); w = c.width; h = c.height; var mi0 = (py * w + px) * 4; rgb = [id.data[mi0], id.data[mi0 + 1], id.data[mi0 + 2]]; }
			else { var og = PE.origin(L), lp = PE.toLayerPt(L, e.x, e.y); if (!PE.isIdentity(L)) { PE.bake(L); og = PE.origin(L); lp = { x: e.x - og.x, y: e.y - og.y }; } var data = PE.layerData(L), buf = new Uint8ClampedArray(d.w * d.h * 4);   // the layer on a canvas-size sheet: everything outside the layer is transparent, so clicking empty space selects ALL of it (like Photoshop), not just the layer's own box
				var x0 = Math.max(0, og.x), x1 = Math.min(d.w, og.x + data.width); if (x1 > x0) for (var y = 0; y < data.height; y++) { var dy = y + og.y; if (dy < 0 || dy >= d.h) continue; buf.set(data.data.subarray(((y * data.width) + x0 - og.x) * 4, ((y * data.width) + x1 - og.x) * 4), (dy * d.w + x0) * 4); }
				mask = P.floodMask(buf, d.w, d.h, e.x, e.y, o.tol, o.contiguous); w = d.w; h = d.h; var bi = (py * w + px) * 4; if (buf[bi + 3]) rgb = [buf[bi], buf[bi + 1], buf[bi + 2]]; }
			if (rgb) PE.wandColor = P.rgbToHex ? P.rgbToHex(rgb[0], rgb[1], rgb[2]) : "#" + rgb.map(function (v) { return (v < 16 ? "0" : "") + v.toString(16); }).join("");
			if (o.what === "rest") mask = P.invertMask(mask);
			if (o.smooth) mask = P.featherMask(P.growShrinkMask(mask, w, h, 0, true), w, h, 1.5);
			var n = 0; for (var mi = 0; mi < mask.length; mi++) if (mask[mi] > 127) n++; var pc = n * 100 / mask.length;
			var mode = e.shift && e.alt ? "int" : e.shift ? "add" : e.alt ? "sub" : o.mode;
			PE.selFromMask(mask, mode); PE.wandLast = { sel: PE.sel, layer: L ? L.id : 0, rgb: o.what === "color" && o.clean ? rgb : null };
			PE.commit("Magic wand"); PE.emit("opts", "wand");
			PE.toast((o.what === "rest" ? "Selected everything except that colour" : "Selected that colour") + " (" + (n && pc < 1 ? "under 1" : Math.round(pc)) + "% of the picture, shown in blue). " + (o.what === "rest" ? "Ctrl+C copies it." : "Press Delete to remove it from “" + (L ? L.name : "the layer") + "”."));
		} });

	/* ---------- crop ---------- */
	var crop = null, cdrag = null;
	function cropRatio() { var r = PE.opt.crop.ratio; if (r === "free") return 0; if (r === "orig") return PE.doc.w / PE.doc.h; var p = r.split(":"); return p[0] / p[1]; }
	PE.cropReset = function () { var d = PE.doc; crop = d ? { x: 0, y: 0, w: d.w, h: d.h } : null; PE.invalidateOverlay(); };
	PE.cropApply = function () { if (crop && (crop.w < d().w || crop.h < d().h || crop.x || crop.y)) PE.cropTo(crop.x, crop.y, crop.w, crop.h); crop = null; PE.setTool("move"); };
	function d() { return PE.doc; }
	PE.defTool({ id: "crop", name: "Crop", key: "c", icon: "⛶", opts: { ratio: "free" },
		ui: [{ k: "ratio", label: "Shape", type: "select", options: [["free", "Free"], ["orig", "Original ratio"], ["1:1", "1:1 Square"], ["4:3", "4:3"], ["3:2", "3:2"], ["16:9", "16:9"], ["9:16", "9:16"], ["4:5", "4:5"], ["2:1", "2:1"]] }, { type: "button", label: "✓ Apply crop (Enter)", act: function () { PE.cropApply(); } }, { type: "button", label: "Reset", act: function () { PE.cropReset(); } }],
		hint: "Drag the box or its handles, then press Enter (or Apply). Everything outside is removed.",
		enter: function () { PE.cropApply(); }, cancel: function () { crop = null; cdrag = null; }, activate: function () { PE.cropReset(); },
		down: function (e) {
			if (!crop) PE.cropReset(); var z = PE.view.zoom, r = PE.els.over.getBoundingClientRect(), px = e.sx - r.left, py = e.sy - r.top, s0 = PE.toScreen(crop.x, crop.y), s1 = PE.toScreen(crop.x + crop.w, crop.y + crop.h), t = 9;
			var hx = Math.abs(px - s0.x) < t ? -1 : Math.abs(px - s1.x) < t ? 1 : (Math.abs(px - (s0.x + s1.x) / 2) < t ? 0 : null), hy = Math.abs(py - s0.y) < t ? -1 : Math.abs(py - s1.y) < t ? 1 : (Math.abs(py - (s0.y + s1.y) / 2) < t ? 0 : null);
			var inX = px > s0.x - t && px < s1.x + t, inY = py > s0.y - t && py < s1.y + t;
			if (hx !== null && hy !== null && inX && inY && !(hx === 0 && hy === 0)) cdrag = { kind: "h", hx: hx, hy: hy, c0: Object.assign({}, crop), p0: e };
			else if (px > s0.x && px < s1.x && py > s0.y && py < s1.y && !(crop.x === 0 && crop.y === 0 && crop.w === PE.doc.w && crop.h === PE.doc.h)) cdrag = { kind: "move", c0: Object.assign({}, crop), p0: e };   // round 10: while the box is still the whole picture, a drag inside draws a new box (moving it did nothing)
			else { crop = { x: e.x, y: e.y, w: 1, h: 1 }; cdrag = { kind: "new", p0: e }; }
		},
		move: function (e) {
			if (!cdrag) return; var dd = PE.doc, ratio = cropRatio(), c0 = cdrag.c0;
			if (cdrag.kind === "move") { crop.x = Math.round(Math.max(0, Math.min(dd.w - c0.w, c0.x + e.x - cdrag.p0.x))); crop.y = Math.round(Math.max(0, Math.min(dd.h - c0.h, c0.y + e.y - cdrag.p0.y))); }
			else {
				var x0, y0, x1, y1;
				if (cdrag.kind === "new") { x0 = cdrag.p0.x; y0 = cdrag.p0.y; x1 = e.x; y1 = e.y; }
				else { x0 = c0.x; y0 = c0.y; x1 = c0.x + c0.w; y1 = c0.y + c0.h; if (cdrag.hx === -1) x0 = e.x; if (cdrag.hx === 1) x1 = e.x; if (cdrag.hy === -1) y0 = e.y; if (cdrag.hy === 1) y1 = e.y; }
				x0 = Math.max(0, Math.min(dd.w, x0)); x1 = Math.max(0, Math.min(dd.w, x1)); y0 = Math.max(0, Math.min(dd.h, y0)); y1 = Math.max(0, Math.min(dd.h, y1));
				var w = Math.abs(x1 - x0), h = Math.abs(y1 - y0), sx = x1 >= x0 ? 1 : -1, sy = y1 >= y0 ? 1 : -1;
				if (ratio) { if (w / (h || 1) > ratio) w = h * ratio; else h = w / ratio; }
				var nx = sx > 0 ? x0 : x0 - w, ny = sy > 0 ? y0 : y0 - h; if (cdrag.kind === "h" && ratio) { if (cdrag.hx === -1) nx = x1 - w; if (cdrag.hy === -1) ny = y1 - h; if (cdrag.hx === 0) nx = c0.x + (c0.w - w) / 2; if (cdrag.hy === 0) ny = c0.y + (c0.h - h) / 2; }
				crop = { x: Math.round(Math.max(0, nx)), y: Math.round(Math.max(0, ny)), w: Math.max(1, Math.round(w)), h: Math.max(1, Math.round(h)) };
			}
			PE.emit("cropinfo", crop); PE.invalidateOverlay();
		},
		up: function () { cdrag = null; },
		overlay: function (x, v) {
			if (!crop) return; var a = PE.toScreen(crop.x, crop.y), b = PE.toScreen(crop.x + crop.w, crop.y + crop.h), d0 = PE.toScreen(0, 0), d1 = PE.toScreen(PE.doc.w, PE.doc.h);
			x.fillStyle = "rgba(0,0,0,0.55)"; x.fillRect(d0.x, d0.y, d1.x - d0.x, a.y - d0.y); x.fillRect(d0.x, b.y, d1.x - d0.x, d1.y - b.y); x.fillRect(d0.x, a.y, a.x - d0.x, b.y - a.y); x.fillRect(b.x, a.y, d1.x - b.x, b.y - a.y);
			x.strokeStyle = "#fff"; x.lineWidth = 1.5; x.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y); x.strokeStyle = "rgba(255,255,255,0.4)"; x.lineWidth = 1; x.beginPath();
			for (var i = 1; i < 3; i++) { x.moveTo(a.x + (b.x - a.x) * i / 3, a.y); x.lineTo(a.x + (b.x - a.x) * i / 3, b.y); x.moveTo(a.x, a.y + (b.y - a.y) * i / 3); x.lineTo(b.x, a.y + (b.y - a.y) * i / 3); } x.stroke();
			[[a.x, a.y], [b.x, a.y], [a.x, b.y], [b.x, b.y], [(a.x + b.x) / 2, a.y], [(a.x + b.x) / 2, b.y], [a.x, (a.y + b.y) / 2], [b.x, (a.y + b.y) / 2]].forEach(function (p) { PE.handleBox(x, p[0], p[1], 4); });
			x.fillStyle = "rgba(0,0,0,0.7)"; x.font = "12px system-ui,sans-serif"; var tx = crop.w + " × " + crop.h; x.fillRect(a.x, a.y - 22, x.measureText(tx).width + 12, 20); x.fillStyle = "#fff"; x.fillText(tx, a.x + 6, a.y - 8);
		} });

	/* ---------- painting engine: brush, eraser, clone stamp, retouch ---------- */
	var stroke = null;
	function softDab(x, r, hard, col, cx, cy) {
		if (hard >= 0.98) { x.fillStyle = col.solid; x.beginPath(); x.arc(cx, cy, r, 0, 6.2832); x.fill(); return; }
		var g = x.createRadialGradient(cx, cy, 0, cx, cy, r); g.addColorStop(0, col.solid); g.addColorStop(Math.max(0.01, hard), col.solid); g.addColorStop(1, col.clear); x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r, 0, 6.2832); x.fill();
	}
	function beginStroke(kind, e) {
		var L = PE.active(); var mask = L && L.editMask && L.mask; if (!PE.prepare(L, false, true)) return false;
		var pre = (function () { var q = PE.origin(L); return { x: q.x, y: q.y, w: L.canvas.width, h: L.canvas.height }; })();   // the layer as it was: after the stroke it only grows as far as the paint reached
		PE.growLayer(L, { x: 0, y: 0, w: PE.doc.w, h: PE.doc.h });
		var o = PE.opt[kind === "eraser" ? "eraser" : kind === "clone" ? "clone" : kind === "retouch" ? "retouch" : "brush"], cv = mask ? L.mask : L.canvas, og = PE.origin(L), erase = kind === "eraser";
		if (mask && kind === "brush") erase = P.lightness(PE.fg) < 0.5;   // on a layer mask the Brush follows the colour: dark hides, light shows (like other editors)
		var hex = mask ? "#000000" : (erase ? "#000000" : PE.fg);
		stroke = { kind: kind, L: L, o: o, og: og, target: mask ? "mask" : "pixel", buf: mk(cv.width, cv.height), erase: erase, alpha: (o.opacity == null ? 100 : o.opacity) / 100, col: { solid: rgba(hex, 1), clear: rgba(hex, 0) }, last: null, rem: 0, sm: { x: e.x, y: e.y }, n: 0, pre: pre, bb: null };
		L.live = { buf: stroke.buf, erase: erase, alpha: stroke.alpha, target: stroke.target };
		if (kind === "clone") { if (!PE.cloneSrc) { PE.toast("Alt-click first to set the source point"); L.live = null; stroke = null; return false; } stroke.snap = PE.clone(cv); stroke.off = stroke.aligned ? null : null; stroke.off = { x: PE.cloneSrc.x - e.x, y: PE.cloneSrc.y - e.y }; if (!o.aligned) stroke.start = { x: PE.cloneSrc.x, y: PE.cloneSrc.y, px: e.x, py: e.y }; }
		if (kind === "retouch") { stroke.proc = retouchCopy(cv, o); stroke.alpha = Math.max(0.05, o.strength / 100); L.live.alpha = stroke.alpha; }
		return true;
	}
	function retouchCopy(cv, o) {
		var c = PE.clone(cv), x = c.getContext("2d"), id = x.getImageData(0, 0, c.width, c.height);
		if (o.mode === "blur") P.gaussianBlur(id.data, id.width, id.height, 2 + o.size / 12); else if (o.mode === "sharpen") P.unsharp(id.data, id.width, id.height, 220, 1.2, 0); else if (o.mode === "dodge") P.exposure(id.data, 0.5, 0, 1); else if (o.mode === "burn") P.exposure(id.data, -0.5, 0, 1); else if (o.mode === "saturate") P.vibrance(id.data, 60); else if (o.mode === "desaturate") P.hueSat(id.data, 0, -70, 0);
		x.putImageData(id, 0, 0); return c;
	}
	function dab(px, py, size) {
		if (stroke) { var rr0 = Math.max(0.5, size / 2) + 2, q = stroke.bb; stroke.bb = q ? { x0: Math.min(q.x0, px - rr0), y0: Math.min(q.y0, py - rr0), x1: Math.max(q.x1, px + rr0), y1: Math.max(q.y1, py + rr0) } : { x0: px - rr0, y0: py - rr0, x1: px + rr0, y1: py + rr0 }; }
		var s = stroke, L = s.L, r = Math.max(0.25, size / 2), lx = px - s.og.x, ly = py - s.og.y, bx = s.buf.getContext("2d"), hard = (s.o.hardness == null ? 100 : s.o.hardness) / 100;
		if (!PE.sel && s.kind !== "clone" && s.kind !== "retouch") { softDab(bx, r, hard, s.col, lx, ly); return; }
		var D = Math.ceil(r * 2) + 2, t = PE.tmp("dab", D, D), tx = t.getContext("2d"), c = D / 2;
		if (s.kind === "clone" || s.kind === "retouch") {
			var src = s.kind === "clone" ? s.snap : s.proc, sx, sy; if (s.kind === "clone") { var ox = s.o.aligned ? s.off.x : s.start.x - s.start.px, oy = s.o.aligned ? s.off.y : s.start.y - s.start.py; sx = px + ox - s.og.x; sy = py + oy - s.og.y; } else { sx = lx; sy = ly; }
			tx.drawImage(src, sx - c, sy - c, D, D, 0, 0, D, D); tx.globalCompositeOperation = "destination-in"; softDab(tx, r, Math.min(hard, 0.9), { solid: "#000", clear: "rgba(0,0,0,0)" }, c, c); tx.globalCompositeOperation = "source-over";
		} else softDab(tx, r, hard, s.col, c, c);
		if (PE.sel) PE.restrictToSel(tx, Math.round(px - c), Math.round(py - c), D, D);
		bx.drawImage(t, Math.round(lx - c), Math.round(ly - c));
	}
	function strokeTo(e, first) {
		var s = stroke, o = s.o, sm = (o.smooth || 0) / 100;
		var tx = e.x, ty = e.y; if (sm > 0 && !first) { s.sm.x += (e.x - s.sm.x) * (1 - sm * 0.9); s.sm.y += (e.y - s.sm.y) * (1 - sm * 0.9); tx = s.sm.x; ty = s.sm.y; }
		var size = o.size * (o.pressure && e.pen ? Math.max(0.15, e.pressure) : 1), sp = Math.max(1, o.size * (s.kind === "brush" || s.kind === "eraser" ? 0.1 : 0.2));
		if (first || !s.last) { dab(tx, ty, size); s.last = { x: tx, y: ty }; PE.invalidate(); return; }
		var dx = tx - s.last.x, dy = ty - s.last.y, len = Math.hypot(dx, dy), pos = sp - s.rem;
		while (pos <= len) { dab(s.last.x + dx * pos / len, s.last.y + dy * pos / len, size); pos += sp; }
		s.rem = len - (pos - sp); s.last = { x: tx, y: ty }; PE.invalidate();
	}
	function endStroke(label) {
		var s = stroke; if (!s) return; stroke = null; var L = s.L, cv = s.target === "mask" ? L.mask : L.canvas, x = cv.getContext("2d");
		x.save(); x.globalAlpha = s.alpha; x.globalCompositeOperation = s.erase ? "destination-out" : "source-over"; x.drawImage(s.buf, 0, 0); x.restore(); L.live = null; L.rev++;
		if (s.target === "pixel" && s.pre && s.bb && !L.mask) { var b = s.bb, p0 = s.pre; PE.cropLayerTo(L, { x: Math.min(p0.x, b.x0), y: Math.min(p0.y, b.y0), w: Math.max(p0.x + p0.w, b.x1) - Math.min(p0.x, b.x0), h: Math.max(p0.y + p0.h, b.y1) - Math.min(p0.y, b.y0) }); }
		PE.commit(label);
	}
	/* The end point of each paint stroke, tied to its history step, so Shift-click keeps drawing straight lines after Undo / Redo:
	   history restores make new layer objects (same ids), so match by layer id, and after Undo the line starts from the end of the stroke before. */
	var paintPts = [];   // {snap: the history step the stroke made, lid, x, y}: positions are looked up in the stack, so trimming old steps can't shift them
	function ptAt(p) { var H = PE.hist; return H.stack.indexOf(p.snap); }
	function notePaint(lid, x, y) { var H = PE.hist, k = H.idx; paintPts = paintPts.filter(function (p) { var i = ptAt(p); return i >= 0 && i < k; }); paintPts.push({ snap: H.stack[k], lid: lid, x: x, y: y }); PE.lastPaint = { x: x, y: y }; }
	function paintPt() { var L = PE.active(), k = PE.hist.idx; if (!L) return null; for (var i = paintPts.length - 1; i >= 0; i--) { var j = ptAt(paintPts[i]); if (j >= 0 && j <= k) return paintPts[i].lid === L.id ? paintPts[i] : null; } return null; }
	function paintTool(id, name, key, icon, kind, opts, ui, extra) {
		var t = { id: id, name: name, key: key, icon: icon, opts: opts, ui: ui, hint: "Drag to paint. [ and ] change the size, Shift-click draws a straight line from the last point.",
			cursorSize: function () { return PE.opt[id].size; },
			down: function (e) {
				var o = PE.opt[id]; if (kind === "clone" && e.alt) { PE.cloneSrc = { x: e.x, y: e.y }; PE.toast("Clone source set"); PE.invalidateOverlay(); return; }
				if (!beginStroke(kind, e)) return;
				var lp = paintPt(); if (e.shift && lp && kind !== "clone") { stroke.last = { x: lp.x, y: lp.y }; strokeTo(e, false); } else strokeTo(e, true);
			},
			move: function (e) { if (stroke) strokeTo(e, false); },
			up: function (e) { if (stroke) { var lid = stroke.L.id, lx = stroke.last ? stroke.last.x : e.x, ly = stroke.last ? stroke.last.y : e.y; endStroke(name.split(" ")[0]); notePaint(lid, lx, ly); } },
			abort: function () { if (stroke) { stroke.L.live = null; stroke = null; PE.invalidate(); } }, cancel: function () { if (stroke) { endStroke(name); } } };
		if (extra) for (var k in extra) t[k] = extra[k]; PE.defTool(t);
	}
	var BRUSHUI = [{ k: "size", label: "Size", type: "range", log: true, min: 0.5, max: 2000, step: 1, unit: "px" }, { k: "hardness", label: "Hardness", type: "range", min: 0, max: 100, step: 1, unit: "%" }, { k: "opacity", label: "Opacity", type: "range", min: 1, max: 100, step: 1, unit: "%" }, { k: "smooth", label: "Smoothing", type: "range", min: 0, max: 100, step: 1, unit: "%" }, { k: "pressure", label: "Pen pressure", type: "check" }];
	paintTool("brush", "Brush", "b", "🖌", "brush", { size: 24, hardness: 80, opacity: 100, smooth: 0, pressure: true }, BRUSHUI);
	paintTool("eraser", "Eraser", "e", "◌", "eraser", { size: 40, hardness: 90, opacity: 100, smooth: 0, pressure: true }, BRUSHUI);
	paintTool("clone", "Clone Stamp", "s", "⧉", "clone", { size: 40, hardness: 60, opacity: 100, aligned: true }, [BRUSHUI[0], BRUSHUI[1], BRUSHUI[2], { k: "aligned", label: "Aligned", type: "check" }],
		{ hint: "Alt-click to pick the source area, then paint to copy it. Great for removing blemishes and objects.", overlay: function (x) { if (!PE.cloneSrc) return; var s = PE.toScreen(PE.cloneSrc.x, PE.cloneSrc.y); x.strokeStyle = "#ff3d3d"; x.lineWidth = 1.5; x.beginPath(); x.moveTo(s.x - 8, s.y); x.lineTo(s.x + 8, s.y); x.moveTo(s.x, s.y - 8); x.lineTo(s.x, s.y + 8); x.stroke(); } });
	paintTool("retouch", "Retouch (blur / sharpen / dodge / burn)", "r", "💧", "retouch", { size: 40, hardness: 50, strength: 50, mode: "blur" }, [{ k: "mode", label: "Effect", type: "select", options: [["blur", "Blur"], ["sharpen", "Sharpen"], ["dodge", "Lighten (dodge)"], ["burn", "Darken (burn)"], ["saturate", "Saturate"], ["desaturate", "Desaturate"]] }, BRUSHUI[0], BRUSHUI[1], { k: "strength", label: "Strength", type: "range", min: 5, max: 100, step: 1, unit: "%" }],
		{ hint: "Paint to blur, sharpen, lighten, darken or change saturation just where you drag." });

	/* ---------- smudge: picks up the colours under the pointer and drags them along ---------- */
	(function () {
		var sm = null;
		function region(L, x, y, D) { var c = PE.tmp("smr", D, D), g = c.getContext("2d"); g.clearRect(0, 0, D, D); g.drawImage(L.canvas, Math.round(x), Math.round(y), D, D, 0, 0, D, D); return c; }
		function smudgeDab(px, py) {
			var L = sm.L, o = sm.o, r = Math.max(1, o.size / 2), D = Math.ceil(r * 2) + 2, c = D / 2, lx = px - sm.og.x, ly = py - sm.og.y, rx = lx - c, ry = ly - c;
			var rr = r + 2, q = sm.bb; sm.bb = q ? { x0: Math.min(q.x0, px - rr), y0: Math.min(q.y0, py - rr), x1: Math.max(q.x1, px + rr), y1: Math.max(q.y1, py + rr) } : { x0: px - rr, y0: py - rr, x1: px + rr, y1: py + rr };
			var under = PE.mk(D, D); under.getContext("2d").drawImage(region(L, rx, ry, D), 0, 0);
			if (!sm.carry) { sm.carry = PE.mk(D, D); sm.carry.getContext("2d").drawImage(under, 0, 0); return; }
			var s = Math.max(0.05, o.strength / 100), t = PE.tmp("smt", D, D), tx = t.getContext("2d");
			tx.globalCompositeOperation = "source-over"; tx.clearRect(0, 0, D, D); tx.drawImage(sm.carry, 0, 0); tx.globalCompositeOperation = "destination-in"; softDab(tx, r, Math.min(o.hardness / 100, 0.9), { solid: "#000", clear: "rgba(0,0,0,0)" }, c, c); tx.globalCompositeOperation = "source-over";
			if (PE.sel) PE.restrictToSel(tx, Math.round(px - c), Math.round(py - c), D, D);
			var lg = L.canvas.getContext("2d"); lg.save(); lg.globalAlpha = Math.min(1, s * 0.9 + 0.1); lg.drawImage(t, Math.round(rx), Math.round(ry)); lg.restore();
			var cg = sm.carry.getContext("2d"); cg.save(); cg.globalAlpha = 1 - Math.min(0.95, s * 0.8); cg.drawImage(under, 0, 0); cg.restore();
			L.rev++;
		}
		function moveTo(e, first) {
			var o = sm.o; if (first || !sm.last) { smudgeDab(e.x, e.y); sm.last = { x: e.x, y: e.y }; return; }
			var dx = e.x - sm.last.x, dy = e.y - sm.last.y, len = Math.hypot(dx, dy), sp = Math.max(1, o.size * 0.12), pos = sp - sm.rem;
			while (pos <= len) { smudgeDab(sm.last.x + dx * pos / len, sm.last.y + dy * pos / len); pos += sp; }
			sm.rem = len - (pos - sp); sm.last = { x: e.x, y: e.y }; PE.invalidate();
		}
		function end() {
			if (!sm) return; var s = sm, L = s.L; sm = null;
			if (s.pre && s.bb && !L.mask) { var b = s.bb, p0 = s.pre; PE.cropLayerTo(L, { x: Math.min(p0.x, b.x0), y: Math.min(p0.y, b.y0), w: Math.max(p0.x + p0.w, b.x1) - Math.min(p0.x, b.x0), h: Math.max(p0.y + p0.h, b.y1) - Math.min(p0.y, b.y0) }); }
			L.rev++; PE.commit("Smudge");
		}
		PE.defTool({ id: "smudge", name: "Smudge", key: "n", icon: "👆", opts: { size: 40, hardness: 50, strength: 60 },
			ui: [BRUSHUI[0], BRUSHUI[1], { k: "strength", label: "Strength", type: "range", min: 5, max: 100, step: 1, unit: "%" }],
			hint: "Drag across the picture to smear the colours along, like dragging a finger through wet paint.",
			cursorSize: function () { return PE.opt.smudge.size; },
			down: function (e) {
				var L = PE.active(); if (!L || L.type === "group") return; if (L.editMask && L.mask) { PE.toast("Smudge works on the picture, not on the layer mask"); return; }
				if (!PE.prepare(L, false, true)) return;
				var pre = (function () { var q = PE.origin(L); return { x: q.x, y: q.y, w: L.canvas.width, h: L.canvas.height }; })();
				PE.growLayer(L, { x: 0, y: 0, w: PE.doc.w, h: PE.doc.h });
				sm = { L: L, o: PE.opt.smudge, og: PE.origin(L), pre: pre, bb: null, carry: null, last: null, rem: 0 };
				moveTo(e, true);
			},
			move: function (e) { if (sm) moveTo(e, false); },
			up: function () { end(); }, abort: function () { end(); }, cancel: function () { end(); } });
	})();

	/* ---------- bucket + gradient ---------- */
	PE.defTool({ id: "bucket", name: "Paint Bucket", key: "k", icon: "🪣", opts: { tol: 24, contiguous: true, merged: false, opacity: 100 },
		ui: [{ k: "tol", label: "Tolerance", type: "range", min: 0, max: 255, step: 1 }, { k: "contiguous", label: "Contiguous", type: "check" }, { k: "merged", label: "Sample all layers", type: "check" }, { k: "opacity", label: "Opacity", type: "range", min: 1, max: 100, step: 1, unit: "%" }],
		hint: "Click an area to fill it with the foreground colour. With a selection active, only the selection is filled.",
		down: function (e) {
			var L = PE.active(), o = PE.opt.bucket, d = PE.doc, mask = L && L.editMask && L.mask; if (!PE.prepare(L)) return; var og = PE.origin(L), w = L.canvas.width, h = L.canvas.height, m;
			if (o.merged) { var c = PE.flatten(), id = c.getContext("2d").getImageData(0, 0, c.width, c.height), dm = P.floodMask(id.data, c.width, c.height, e.x, e.y, o.tol, o.contiguous); m = new Uint8Array(w * h); for (var y = 0; y < h; y++) { var dy = y + og.y; if (dy < 0 || dy >= d.h) continue; for (var x = 0; x < w; x++) { var dx = x + og.x; if (dx >= 0 && dx < d.w) m[y * w + x] = dm[dy * d.w + dx]; } } }
			else { var cv = mask ? L.mask : L.canvas, data = cv.getContext("2d").getImageData(0, 0, w, h); m = P.floodMask(data.data, w, h, e.x - og.x, e.y - og.y, o.tol, o.contiguous); }
			var t = mk(w, h), tx = t.getContext("2d"), id2 = tx.createImageData(w, h), col = P.hexToRgb(mask ? "#000000" : PE.fg), a = id2.data; for (var i = 0; i < m.length; i++) { a[i * 4] = col[0]; a[i * 4 + 1] = col[1]; a[i * 4 + 2] = col[2]; a[i * 4 + 3] = m[i]; } tx.putImageData(id2, 0, 0);
			PE.paintInto(L, t, og.x, og.y, { alpha: o.opacity / 100, target: mask ? "mask" : "pixel" }); PE.commit("Bucket fill");
		} });
	var grad = null;
	PE.defTool({ id: "gradient", name: "Gradient", key: "g", icon: "◐", opts: { type: "linear", mode: "fgbg", opacity: 100 },
		ui: [{ k: "type", label: "Type", type: "seg", options: [["linear", "Linear"], ["radial", "Radial"]] }, { k: "mode", label: "Colours", type: "select", options: [["fgbg", "Foreground → Background"], ["fgt", "Foreground → Transparent"], ["fgbgr", "Background → Foreground"]] }, { k: "opacity", label: "Opacity", type: "range", min: 1, max: 100, step: 1, unit: "%" }],
		hint: "Drag from the start to the end of the gradient. Respects the selection.",
		down: function (e) { grad = { a: e, b: e }; }, move: function (e) { if (grad) { grad.b = e.shift ? { x: e.x, y: grad.a.y + (Math.abs(e.x - grad.a.x) > Math.abs(e.y - grad.a.y) ? 0 : e.y - grad.a.y) } : e; if (e.shift && Math.abs(e.x - grad.a.x) < Math.abs(e.y - grad.a.y)) grad.b = { x: grad.a.x, y: e.y }; PE.invalidateOverlay(); } },
		up: function () {
			var g = grad; grad = null; if (!g || Math.hypot(g.b.x - g.a.x, g.b.y - g.a.y) < 2) return; var L = PE.active(), o = PE.opt.gradient, mask = L && L.editMask && L.mask; if (!PE.prepare(L)) return;
			var og = PE.origin(L), w = L.canvas.width, h = L.canvas.height, t = mk(w, h), x = t.getContext("2d"), a = { x: g.a.x - og.x, y: g.a.y - og.y }, b = { x: g.b.x - og.x, y: g.b.y - og.y };
			var gr = o.type === "radial" ? x.createRadialGradient(a.x, a.y, 0, a.x, a.y, Math.hypot(b.x - a.x, b.y - a.y)) : x.createLinearGradient(a.x, a.y, b.x, b.y), c1 = mask ? "#000" : (o.mode === "fgbgr" ? PE.bg : PE.fg), c2 = o.mode === "fgt" ? rgba(PE.fg, 0) : (o.mode === "fgbgr" ? PE.fg : PE.bg);
			if (mask) { gr.addColorStop(0, "#000"); gr.addColorStop(1, "rgba(0,0,0,0)"); } else { gr.addColorStop(0, c1); gr.addColorStop(1, c2); } x.fillStyle = gr; x.fillRect(0, 0, w, h);
			PE.paintInto(L, t, og.x, og.y, { alpha: o.opacity / 100, target: mask ? "mask" : "pixel" }); PE.commit("Gradient");
		},
		overlay: function (x) { if (!grad) return; var a = PE.toScreen(grad.a.x, grad.a.y), b = PE.toScreen(grad.b.x, grad.b.y); x.strokeStyle = "#000"; x.lineWidth = 3; x.beginPath(); x.moveTo(a.x, a.y); x.lineTo(b.x, b.y); x.stroke(); x.strokeStyle = "#fff"; x.lineWidth = 1.5; x.stroke(); x.fillStyle = "#fff"; x.beginPath(); x.arc(a.x, a.y, 4, 0, 6.2832); x.fill(); } });

	/* ---------- eyedropper: press and drag over the picture with a magnifier; the colour is used on release (or, with "Confirm with a button",
	 * from a floating Use / Cancel bar, so the sample point can be dragged around first). PE.pickColorFromImage(req) borrows the tool for one pick
	 * (the 💉 buttons next to the colour wells and the option bar's colour boxes) and goes back to the tool you had. ---------- */
	var pk = null, pickReq = null, pickBar = null, LOUPE_N = 11, LOUPE_Z = 9;
	function sampleHex(x, y) { var o = PE.opt.eyedropper, c = PE.sample(x, y, o.size, o.merged); return c ? { hex: P.rgbToHex(c.r, c.g, c.b), a: c.a } : null; }
	function loupePixels(x, y) {   // the 11 x 11 pixels around the point, drawn like the picture (all layers, or the current layer)
		var n = LOUPE_N, h = Math.floor(n / 2), c = PE.tmp("loupe", n, n), cx = c.getContext("2d"), o = PE.opt.eyedropper, L = PE.active(), base = [1, 0, 0, 1, -Math.floor(x) + h, -Math.floor(y) + h];
		cx.setTransform(1, 0, 0, 1, 0, 0); cx.clearRect(0, 0, n, n);
		if (o.merged || !L) { PE.relink(); PE.doc.layers.forEach(function (l) { PE.drawLayer(cx, l, base, "lpx", n, n); }); } else PE.drawLayer(cx, L, base, "lpx", n, n);
		return c;
	}
	function drawLoupe(x, v, docPt, scrPt, info, note) {
		var n = LOUPE_N, z = LOUPE_Z, S = n * z, pad = 6, W = S + pad * 2, H = S + pad * 2 + 40, off = 26, bx = scrPt.x + off, by = scrPt.y + off;
		if (bx + W > v.w - 4) bx = scrPt.x - off - W; if (by + H > v.h - 4) by = scrPt.y - off - H; bx = Math.max(4, bx); by = Math.max(4, by);
		x.save(); x.shadowColor = "rgba(0,0,0,0.5)"; x.shadowBlur = 10; x.fillStyle = "#1d1d24"; x.beginPath(); if (x.roundRect) x.roundRect(bx, by, W, H, 8); else x.rect(bx, by, W, H); x.fill(); x.restore();
		var gx = bx + pad, gy = by + pad; x.fillStyle = "#6a6a76"; x.fillRect(gx, gy, S, S); x.fillStyle = "#9a9aa6"; for (var i = 0; i < n * 2; i++) for (var j = 0; j < n * 2; j++) if ((i + j) % 2 === 0) x.fillRect(gx + i * z / 2, gy + j * z / 2, z / 2, z / 2);
		x.imageSmoothingEnabled = false; x.drawImage(loupePixels(docPt.x, docPt.y), gx, gy, S, S); x.imageSmoothingEnabled = true;
		x.strokeStyle = "rgba(255,255,255,0.12)"; x.lineWidth = 1; x.beginPath(); for (var k = 1; k < n; k++) { x.moveTo(gx + k * z + 0.5, gy); x.lineTo(gx + k * z + 0.5, gy + S); x.moveTo(gx, gy + k * z + 0.5); x.lineTo(gx + S, gy + k * z + 0.5); } x.stroke();
		var sz = Math.min(n, PE.opt.eyedropper.size), h = Math.floor(n / 2), q = Math.floor(sz / 2), rx = gx + (h - q) * z, ry = gy + (h - q) * z;
		x.lineWidth = 2; x.strokeStyle = "#000"; x.strokeRect(rx - 1, ry - 1, sz * z + 2, sz * z + 2); x.lineWidth = 1; x.strokeStyle = "#fff"; x.strokeRect(rx - 0.5, ry - 0.5, sz * z + 1, sz * z + 1);
		var ty = gy + S + 8; x.fillStyle = info ? info.hex : "#000"; x.fillRect(gx, ty, 26, 26); x.strokeStyle = "#fff"; x.strokeRect(gx + 0.5, ty + 0.5, 25, 25);
		x.fillStyle = "#f2f2f5"; x.font = "bold 13px ui-monospace,Menlo,Consolas,monospace"; x.textBaseline = "middle"; x.fillText(info ? info.hex.toUpperCase() + (info.a < 0.99 ? " " + Math.round(info.a * 100) + "%" : "") : "transparent", gx + 34, ty + 8);
		x.font = "11px system-ui,sans-serif"; x.fillStyle = "#b9b9c6"; x.fillText(note, gx + 34, ty + 21); x.textBaseline = "alphabetic";
	}
	function marker(x, p) { var s = PE.toScreen(p.x, p.y); x.lineWidth = 3; x.strokeStyle = "#000"; x.beginPath(); x.arc(s.x, s.y, 7, 0, 6.2832); x.stroke(); x.lineWidth = 1.5; x.strokeStyle = "#fff"; x.stroke(); x.beginPath(); x.moveTo(s.x - 11, s.y); x.lineTo(s.x - 4, s.y); x.moveTo(s.x + 4, s.y); x.lineTo(s.x + 11, s.y); x.moveTo(s.x, s.y - 11); x.lineTo(s.x, s.y - 4); x.moveTo(s.x, s.y + 4); x.lineTo(s.x, s.y + 11); x.stroke(); }
	function hideBar() { if (pickBar) { pickBar.remove(); pickBar = null; } }
	function placeBar() {
		if (!pickBar || !pk) return; var s = PE.toScreen(pk.x, pk.y), v = PE.view, w = pickBar.offsetWidth || 260, h = pickBar.offsetHeight || 40, l = Math.max(6, Math.min(v.w - w - 6, s.x - w / 2)), t = s.y + 18; if (t + h > v.h - 6) t = s.y - 18 - h;
		pickBar.style.left = l + "px"; pickBar.style.top = Math.max(6, t) + "px";
	}
	function showBar() {
		hideBar(); if (!pk || !pk.info) return; var b = PE.el("div", "pe-pickbar"); b.setAttribute("role", "group"); b.setAttribute("aria-label", "Use the picked colour?");
		b.innerHTML = '<span class="pe-pickbar-sw" style="background:' + pk.info.hex + '"></span><code>' + pk.info.hex.toUpperCase() + '</code><button type="button" class="pe-btn pe-btn--sm pe-btn--primary" data-a="use">Use this colour</button><button type="button" class="pe-btn pe-btn--sm" data-a="no">Cancel</button>';
		b.addEventListener("mousedown", function (e) { e.preventDefault(); e.stopPropagation(); });
		b.addEventListener("click", function (e) { var a = e.target.closest && e.target.closest("[data-a]"); if (!a) return; if (a.dataset.a === "use") applyPick(); else PE.tools.eyedropper.cancel(); });
		PE.els.stage.appendChild(b); pickBar = b; placeBar(); var u = b.querySelector("[data-a=use]"); if (u) u.focus({ preventScroll: true });
	}
	PE.on("view", placeBar);
	function applyPick() {
		var p = pk, r = pickReq; pk = null; hideBar(); PE.invalidateOverlay(); if (!p || !p.info) return;
		// go back to the tool you had BEFORE handing over the colour: its option bar (and the colour well the pick was for) only exists again then (round 8: picking
		// from the colour window of a Text / Shape colour did nothing, because the well was looked up while the Eyedropper's option bar was showing)
		if (r) { pickReq = null; if (r.prev && PE.toolId === "eyedropper") PE.setTool(r.prev); r.apply(p.info.hex, p.alt); PE.toast("Picked " + p.info.hex.toUpperCase() + (r.label ? " for the " + r.label : "")); }
		else if (p.alt) PE.setBg(p.info.hex); else PE.setFg(p.info.hex);
	}
	PE.pickPending = function () { return !!pickReq && PE.toolId === "eyedropper"; };
	PE.pickColorFromImage = function (req) {
		if (!PE.doc) return; var prev = PE.toolId === "eyedropper" ? (pickReq && pickReq.prev) || null : PE.toolId;
		PE.setTool("eyedropper"); pickReq = Object.assign({}, req, { prev: prev }); PE.toast("Press and drag over the picture, let go to use the colour" + (req.label ? " (" + req.label + ")" : "") + ". Esc cancels.");
		PE.els.over.focus({ preventScroll: true });
	};
	PE.defTool({ id: "eyedropper", name: "Eyedropper (pick colour)", key: "i", icon: "💉", opts: { size: 1, merged: true, confirm: false },
		ui: [{ k: "size", label: "Sample", type: "select", options: [[1, "1 pixel"], [3, "3 × 3 average"], [5, "5 × 5 average"], [11, "11 × 11 average"]], num: true }, { k: "merged", label: "All layers", type: "check", help: "On: the colour you see (all layers together). Off: only the selected layer's own pixels." }, { k: "confirm", label: "Confirm with a button", type: "check", help: "Off: the colour is used as soon as you let go. On: letting go leaves a Use this colour / Cancel bar, and you can drag again to move the sample point before you choose." }],
		hint: "Press and drag over the picture: the magnifier shows the pixels and the colour, let go to use it (Alt = background colour). Esc cancels.",
		down: function (e) { hideBar(); pk = { x: e.x, y: e.y, alt: e.alt || (pk && pk.alt), live: true, info: sampleHex(e.x, e.y) }; PE.invalidateOverlay(); },
		move: function (e) { if (!pk || !pk.live) return; pk.x = e.x; pk.y = e.y; pk.info = sampleHex(e.x, e.y); PE.invalidateOverlay(); },
		hover: function () { if (!pk) PE.invalidateOverlay(); },
		up: function () { if (!pk) return; pk.live = false; if (!pk.info) { PE.toast("Nothing there to pick (transparent)"); pk = null; PE.invalidateOverlay(); return; } if (PE.opt.eyedropper.confirm) { showBar(); PE.invalidateOverlay(); } else applyPick(); },
		enter: function () { if (pk && !pk.live) applyPick(); },
		cancel: function () { var r = pickReq; pk = null; pickReq = null; hideBar(); PE.invalidateOverlay(); if (r && r.prev) setTimeout(function () { if (PE.toolId === "eyedropper") PE.setTool(r.prev); }, 0); },
		overlay: function (x, v) {
			if (pk) { marker(x, pk); if (pk.live) drawLoupe(x, v, pk, PE.toScreen(pk.x, pk.y), pk.info, PE.opt.eyedropper.confirm ? "let go, then Use" : "let go to use"); return; }
			if (PE.ptr.inside && !PE.spaceHeld) { var d = { x: (PE.ptr.x - v.px) / v.zoom, y: (PE.ptr.y - v.py) / v.zoom }; drawLoupe(x, v, d, PE.ptr, sampleHex(d.x, d.y), pickReq ? "press to pick" + (pickReq.label ? ": " + pickReq.label : "") : "press and drag"); }
		} });
	/* ---------- hand, zoom ---------- */
	PE.defTool({ id: "hand", name: "Hand (pan)", key: "h", icon: "✋", opts: {}, ui: [], hint: "Drag to pan. You can also hold Space with any tool, or use the middle mouse button." });
	PE.defTool({ id: "zoom", name: "Zoom", key: "z", icon: "🔍", opts: {}, ui: [{ type: "button", label: "Fit (Ctrl+0)", act: function () { PE.fit(); } }, { type: "button", label: "100% (Ctrl+1)", act: function () { PE.setZoom(1); } }], hint: "Click to zoom in, Alt-click to zoom out. Ctrl + wheel also zooms.",
		down: function (e) { var r = PE.els.over.getBoundingClientRect(); PE.setZoom(PE.view.zoom * (e.alt ? 0.5 : 2), e.sx - r.left, e.sy - r.top); } });
	PE.stepBrushSize = function (dir) { var o = PE.opt[PE.toolId]; if (o && o.size != null) { var s = o.size, ns = dir > 0 ? Math.round(s * 1.15 + 1) : Math.max(1, Math.round(s / 1.15 - 1)); o.size = Math.min(2000, Math.max(0.5, s < 6 ? window.MESSize.step(s, dir, 0.5, 2000) : ns)); saveOpt(PE.toolId); PE.invalidateOverlay(); } };
})();

/* MES Photo Editor tools, part 2: text (with label backgrounds), shapes + annotations (arrows, callouts, step badges, highlights, redact), option plumbing. */
(function () {
	"use strict";
	var PE = window.PE, P = window.MESPixel, mk = PE.mk, rgba = PE.rgba;
	PE.optGet = function (id, k) { var t = PE.tools[id]; if (t.optGet) { var ov = t.optGet(k); if (ov !== undefined) return ov; } if (t.optsTarget) { var tg = t.optsTarget(); if (tg) return tg[k]; } return PE.opt[id][k]; };
	PE.optSet = function (id, k, v) { var t = PE.tools[id]; PE.opt[id][k] = v; if (k === "tint") ["marquee", "lasso", "wand"].forEach(function (s) { if (PE.opt[s]) { PE.opt[s].tint = v; PE.emit("opts", s); } }); if (t.optsTarget) { var tg = t.optsTarget(); if (tg && tg !== PE.opt[id]) { if (t.beforeopt) t.beforeopt(k, v); tg[k] = v; if (t.onopt) t.onopt(k, v); } } PE.emit("opts", id); PE.invalidateOverlay(); };

	/* ---------- fonts ---------- */
	PE.FONTS = [["Arial, Helvetica, sans-serif", "Arial"], ["system-ui, -apple-system, 'Segoe UI', sans-serif", "System UI"], ["Verdana, Geneva, sans-serif", "Verdana"], ["'Trebuchet MS', sans-serif", "Trebuchet"], ["Tahoma, sans-serif", "Tahoma"], ["Impact, 'Arial Black', sans-serif", "Impact"], ["Georgia, serif", "Georgia"], ["'Times New Roman', Times, serif", "Times New Roman"], ["'Palatino Linotype', Palatino, serif", "Palatino"], ["'Courier New', Courier, monospace", "Courier New"], ["ui-monospace, Menlo, Consolas, monospace", "Monospace"], ["'Comic Sans MS', 'Comic Neue', cursive", "Comic Sans"], ["'Brush Script MT', cursive", "Brush Script"]];
	/* round 11: texts that used this font file before (a reopened project: older versions stored the file's name, round 10 a letters-only alias) are
	 * pointed at the file again and drawn in it */
	function relinkFontFile(name, fam, v) {
		var F = window.MESFontCat; if (!PE.doc || !F) return; var any = false;
		PE.doc.layers.forEach(function (L) { if (L.type !== "text" || !L.text) return; if (!P.fontFileMatch(F.splitStack(L.text.font), name, fam)) return; L.text.font = v; L._lay = null; L._drawnFont = undefined; PE.renderText(L); L.rev++; any = true; });
		if (any) { PE.invalidate(); PE.emit("layers"); PE.toast("Texts that use \u201c" + name + "\u201d are drawn in it again"); }
	}
	PE.loadFontFile = function (file) {
		// round 10: the label keeps the file's name; the family is a plain identifier every browser accepts in FontFace() and ctx.font (Firefox rejected "8bit Font")
		var name = file.name.replace(/\.[^.]+$/, "").replace(/[^\w \-]/g, "").trim() || "My font", fam = window.MESFontCat ? MESFontCat.safeFamily("MESfile", name) : name.replace(/[^A-Za-z]/g, "") || "MESfile";
		return file.arrayBuffer().then(function (ab) { var ff = new FontFace(fam, ab); return ff.load().then(function () { document.fonts.add(ff); if (PE.fontForget) PE.fontForget(); var v = "'" + fam + "', '" + name.replace(/'/g, "") + "', sans-serif"; relinkFontFile(name, fam, v);   /* the file's own name second: if that font is installed, it is used after a reload too */ PE.FONTS.push([v, name + " (yours)"]); PE.emit("fonts"); PE.optSet("text", "font", v); }); });
	};

	/* ---------- text: edited in place on the canvas, like GIMP ----------
	 * The rendered layer IS what you see while typing: a hidden <textarea> only collects the keys (typing, IME, clipboard, undo inside the box), and the caret,
	 * the selection and the frame are drawn on the overlay from PE.textLayout(L), so they always sit exactly on the letters (also on a rotated or scaled layer).
	 * One edit session = one undo step ("Add text" / "Edit text"), whatever was typed or restyled in between. */
	var te = null, hoverT = null, blinkOn = true, blinkT = 0, tdrag = null, lastDbl = { t: 0, x: 0, y: 0 };
	function editor() { return PE.els.textedit; }
	function locToDoc(L, u, v) { var c = Math.cos(L.rot), s = Math.sin(L.rot), lx = (u - L.canvas.width / 2) * L.sx, ly = (v - L.canvas.height / 2) * L.sy; return { x: L.cx + c * lx - s * ly, y: L.cy + s * lx + c * ly }; }
	/* round 11: the box takes in every drawn pixel too (outline, shadow, overhanging letters, the layer style), not just the text box (P.textFrameBox) */
	function frameOf(L) { var lay = PE.textLayout(L), g = Math.max(2, lay.size * 0.06); return P.textFrameBox(lay, PE.textInkBox ? PE.textInkBox(L) : null, g); }
	/* round 10: ONE box for a text layer: the frame round the words. The Move tool draws its outline, corners and rotate handle on it (not on the
	 * padded layer canvas), so there is no second, bigger box. hx / hy = -1, 0 or 1 across / down the frame -> a point in the image */
	PE.textFramePt = function (L, hx, hy) { var f = frameOf(L); return locToDoc(L, f.u0 + (hx + 1) / 2 * (f.u1 - f.u0), f.v0 + (hy + 1) / 2 * (f.v1 - f.v0)); };
	PE.textFrameCorners = function (L) { return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(function (q) { var d = PE.textFramePt(L, q[0], q[1]); return [d.x, d.y]; }); };
	PE.textLocToDoc = function (L, u, v) { return locToDoc(L, u, v); };
	function placeEditor() {   // the (invisible) key catcher sits over the text so an IME pop-up opens next to it
		if (!te) return; var L = te.L, ta = editor(), t = L.text, v = PE.view, c = Math.cos(L.rot), s = Math.sin(L.rot), lay = PE.textLayout(L), pad = lay.pad;
		var dp = locToDoc(L, pad, pad), sp = PE.toScreen(dp.x, dp.y), z = v.zoom;
		ta.style.cssText = "display:block;left:0;top:0;transform-origin:0 0;transform:matrix(" + (c * L.sx * z) + "," + (s * L.sx * z) + "," + (-s * L.sy * z) + "," + (c * L.sy * z) + "," + sp.x + "," + sp.y + ");font:" + (t.italic ? "italic " : "") + (t.bold ? "bold " : "") + t.size + "px/" + (t.size * t.lh) + "px " + (window.MESFontCat ? MESFontCat.normStack(t.font) : t.font) + ";text-align:" + t.align + ";white-space:pre-wrap;overflow:hidden;width:" + Math.max(20, lay.mw + 4) + "px;height:" + (lay.lhp * lay.lines.length + t.size * 0.2) + "px;letter-spacing:" + (t.ls || 0) + "px;";
	}
	PE.placeTextEditor = placeEditor;
	function poke() { blinkOn = true; PE.invalidateOverlay(); }
	function hitText(e, prefer) {   // the text layer under a point: its whole text box counts (clicking between letters edits, it does not start a new text)
		if (prefer && prefer.type === "text" && prefer.text && PE.effVisible(prefer) && !PE.isLockedDeep(prefer) && onText(prefer, e)) return prefer;   // only a text layer (the active picture under the click is not "a text to edit")
		var ls = PE.doc.layers; for (var i = ls.length - 1; i >= 0; i--) { var L = ls[i]; if (L.type !== "text" || !L.text || !PE.effVisible(L) || PE.isLockedDeep(L)) continue; if (onText(L, e)) return L; }
		return null;
	}
	/* a text on a curve only counts where its letters are (a click in the middle of a circle of text starts a new text, e.g. a logo's middle line) */
	function onText(L, e) { return L.text && L.text.pathOn ? PE.textPathHit(L, e.x, e.y, 6 / Math.max(1e-6, PE.view.zoom)) : PE.layerAtPoint(L, e.x, e.y); }
	function indexAt(L, x, y) {
		var lay0 = PE.textLayout(L); if (lay0.path) { var q = PE.toLayerPt(L, x, y), best = 0, bd = Infinity; lay0.path.bounds.forEach(function (b, i) { var d = Math.hypot(b.x - q.x, b.y - q.y); if (d < bd) { bd = d; best = i; } }); return best; }   // text on a curve: the nearest place between two letters
		var lay = lay0, p = PE.toLayerPt(L, x, y), n = lay.lines.length, i = 0; if (lay.tops) { while (i < n - 1 && p.y - lay.pad >= lay.tops[i + 1]) i++; } else i = Math.max(0, Math.min(n - 1, Math.floor((p.y - lay.pad) / lay.lhp)));
		return P.hitInLine(lay.lines[i], p.x - lay.lx[i], lay.measure);
	}
	function caretK(t, i) { var r = PE.textSizes(t); if (!r) return 1; return r[Math.max(0, i - 1)] || r[i] || 1; }   // the caret is as tall as the letter before it
	function focusIdx(ta) { return ta.selectionDirection === "backward" ? ta.selectionStart : ta.selectionEnd; }
	function anchorIdx(ta) { return ta.selectionDirection === "backward" ? ta.selectionEnd : ta.selectionStart; }
	function setSel(a, b) { var ta = editor(); if (b >= a) ta.setSelectionRange(a, b, "forward"); else ta.setSelectionRange(b, a, "backward"); poke(); }
	function openEdit(L, isNew, caret) {
		if (te && te.L === L) { if (caret != null) { var ta0 = editor(); if (caret === "all") ta0.select(); else ta0.setSelectionRange(caret, caret); } poke(); return; }
		if (!isNew && PE.textFontHold) { var hf = PE.textFontHold(L); if (hf) { PE.fontNeeded(hf); return; } }   // round 11: typing would redraw it in the default font
		if (te) PE.endTextEdit(false);
		te = { L: L, isNew: isNew, orig: JSON.stringify(L.text) }; var ta = editor(); ta.value = L.text.str; placeEditor(); PE.emit("opts", "text");
		var put = function () { if (!te || te.L !== L) return; if (document.activeElement !== ta) ta.focus({ preventScroll: true }); if (caret === "all") ta.select(); else { var k = caret == null ? ta.value.length : caret; ta.setSelectionRange(k, k); } poke(); };
		put(); setTimeout(function () { if (te && te.L === L && document.activeElement !== ta) put(); }, 60);
		clearInterval(blinkT); blinkT = setInterval(function () { if (!te) { clearInterval(blinkT); return; } blinkOn = !blinkOn; PE.invalidateOverlay(); }, 530);
	}
	function dropLayer(L) { PE.doc.layers.splice(PE.doc.layers.indexOf(L), 1); if (!PE.doc.layers.length) PE.doc.layers.push(PE.makeLayer({ name: "Layer 1" })); PE.doc.activeId = PE.doc.layers[PE.doc.layers.length - 1].id; PE.emit("layers"); PE.invalidate(); }
	PE.endTextEdit = function (cancel) {
		if (!te) return; var e = te; te = null; tdrag = null; clearInterval(blinkT); var ta = editor(); ta.style.display = "none"; if (document.activeElement === ta) ta.blur(); var L = e.L;
		if (PE.doc.layers.indexOf(L) < 0) { PE.invalidateOverlay(); return; }   // gone meanwhile (undo, delete)
		setTimeout(function () { PE.emit("opts", "text"); }, 0);   // the Done / Cancel buttons go away
		if (e.isNew && (cancel || !L.text.str.trim())) { if (e.unhide && PE.doc.layers.indexOf(e.unhide) >= 0) { e.unhide.visible = true; PE.emit("layers"); } dropLayer(L); return; }
		var nm = L.text.str.split("\n")[0].slice(0, 24) || "Text";
		if (e.isNew) { L.name = nm; PE.commit("Add text"); } else if (JSON.stringify(L.text) !== e.orig) { if (L.text.str !== JSON.parse(e.orig).str) L.name = nm; PE.commit("Edit text"); }
		PE.invalidate();
	};
	/* round 9: write what has changed in the open text as one undo step and keep editing (font / size / bold / box changes each undo on their own) */
	PE.textCheckpoint = function (label) {
		if (!te) return false; var L = te.L; if (PE.doc.layers.indexOf(L) < 0) return false; var now = JSON.stringify(L.text); if (now === te.orig) return false;
		if (te.isNew) { if (!L.text.str.trim()) return false; L.name = L.text.str.split("\n")[0].slice(0, 24) || "Text"; te.isNew = false; PE.commit("Add text"); }
		else { if (L.text.str !== JSON.parse(te.orig).str) L.name = L.text.str.split("\n")[0].slice(0, 24) || "Text"; PE.commit(label || "Edit text"); }
		te.orig = now; te.typed = false; return true;
	};
	PE.textEditing = function () { return !!te; };
	PE.focusText = function () { if (te) { var ta = editor(); if (document.activeElement !== ta) ta.focus({ preventScroll: true }); } };
	function lineMove(dir, shift, ta) {   // Up / Down / Home / End follow the lines as they are drawn on the canvas (the hidden box wraps differently)
		var L = te.L, lay = PE.textLayout(L), f = focusIdx(ta), cl = P.caretLine(lay.lines, f), line = lay.lines[cl.line], nIdx;
		if (dir === "home") nIdx = line.start; else if (dir === "end") nIdx = line.end;
		else { var x = lay.lx[cl.line] + lay.measure(line.text.slice(0, cl.k), line.start), j = cl.line + dir; if (j < 0) nIdx = 0; else if (j >= lay.lines.length) nIdx = ta.value.length; else nIdx = P.hitInLine(lay.lines[j], x - lay.lx[j], lay.measure); }
		setSel(shift ? anchorIdx(ta) : nIdx, nIdx);
	}
	PE.initTextEditor = function () {
		var ta = editor();
		ta.addEventListener("input", function () { if (!te) return; var tt = te.L.text; if (PE.textRich(tt) || tt.rich) { var nr = P.richNorm(P.richEdit(tt.rich || String(PE.textMask(tt)).repeat(tt.str.length), tt.str, ta.value, PE.textMask(tt))); tt.rich = nr.rich; if (nr.mask != null) normFlags(tt, nr.mask); } if (PE.textSizes(tt) || tt.rsz) { var ns = P.sizeNorm(P.sizeEdit(tt.rsz || [], tt.str, ta.value)); tt.rsz = ns.rsz; if (!ns.rsz && ns.k !== 1 && ta.value.length) { tt.size = Math.round(tt.size * ns.k * 10) / 10; } } tt.str = ta.value; PE.renderText(te.L); PE.touch(te.L); placeEditor(); poke(); });
		ta.addEventListener("keydown", function (e) {
			e.stopPropagation(); if (!te) return; var mod = e.ctrlKey || e.metaKey;
			if (e.key === "Escape" || (e.key === "Enter" && mod)) { e.preventDefault(); PE.endTextEdit(false); return; }
			if (mod && !e.altKey && (e.key.toLowerCase() === "z" || e.key.toLowerCase() === "y")) {   // round 9: Undo / Redo while a text is open = the editor's own history (the letters typed since the last step are a step too)
				e.preventDefault(); var redo = e.key.toLowerCase() === "y" || e.shiftKey; PE.textCheckpoint("Type text"); PE.endTextEdit(false); redo ? PE.redo() : PE.undo(); return;
			}
			if (mod && !e.altKey && !e.shiftKey) { var kb = e.key.toLowerCase(), bit = kb === "b" ? 1 : kb === "i" ? 2 : kb === "u" ? 4 : 0; if (bit) { e.preventDefault(); PE.textToggleStyle(bit); return; } }   // Ctrl / Cmd + B, I, U: bold / italic / underline the selected letters (all of the text when nothing is selected)
			if ((e.key === "ArrowUp" || e.key === "ArrowDown") && !mod && !e.altKey) { e.preventDefault(); lineMove(e.key === "ArrowUp" ? -1 : 1, e.shiftKey, ta); return; }
			if ((e.key === "Home" || e.key === "End") && !mod) { e.preventDefault(); lineMove(e.key === "Home" ? "home" : "end", e.shiftKey, ta); return; }
			setTimeout(poke, 0);
		});
		["keyup", "select", "focus"].forEach(function (t) { ta.addEventListener(t, function () { poke(); selStyleSync(); }); });
		ta.addEventListener("blur", function () { setTimeout(function () {
			var a = document.activeElement, opts = document.getElementById("pe-opts");
			if (!te || a === ta || PE.keepTextEdit) return;
			if (a && opts && opts.contains(a)) return;   // changing the font / size / colour in the option bar keeps the edit going (one undo step)
			PE.endTextEdit(false); }, 120); });
		PE.on("view", function () { if (te) placeEditor(); });
		var opts = document.getElementById("pe-opts");   // a click on the option bar's background must not take the keyboard away from the text
		if (opts) opts.addEventListener("mousedown", function (e) { if (te && !(e.target.closest && e.target.closest("input,select,textarea,button,label,a"))) e.preventDefault(); });
		/* keys that reach the page while a text is open but the key catcher lost focus (a click somewhere neutral): type them into the text instead of
		 * letting them act as tool shortcuts ("b" would switch to the brush) */
		PE.textKey = function (e) {
			if (!te) return false; var k = e.key; if (e.ctrlKey || e.metaKey || e.altKey) return false;
			if (k === "Escape") { PE.endTextEdit(false); return true; }
			ta.focus({ preventScroll: true });
			if (k.length === 1) { var a = ta.selectionStart, b = ta.selectionEnd; ta.setRangeText(k, a, b, "end"); ta.dispatchEvent(new Event("input")); }
			else if (k === "Enter") { var a2 = ta.selectionStart; ta.setRangeText("\n", a2, ta.selectionEnd, "end"); ta.dispatchEvent(new Event("input")); }
			return true;
		};
		PE.on("history", function () { if (te && PE.doc.layers.indexOf(te.L) < 0) { te = null; clearInterval(blinkT); ta.style.display = "none"; } });   // undo / redo replaced the layer objects
	};
	/* ---------- bold / italic / underline of a range (rich text) ---------- */
	function normFlags(t, m) { t.bold = !!(m & 1); t.italic = !!(m & 2); t.underline = !!(m & 4); }
	var BITS = { bold: 1, italic: 2, underline: 4 }, sizeBefore = null;
	/* set (force = true / false) or toggle (force = null) one style bit on the characters a..b of a text layer; the whole text when a..b is empty */
	function styleRange(L, bit, a, b, force) {
		var t = L.text, n = String(t.str).length, key = bit === 1 ? "bold" : bit === 2 ? "italic" : "underline";
		if (!n) { t[key] = force != null ? !!force : !t[key]; t.rich = null; return; }
		if (a == null || b == null || a === b) { a = 0; b = n; }
		var r = PE.textRich(t) || String(PE.textMask(t)).repeat(n), on = force != null ? !!force : !P.richAll(r, a, b, bit);
		var nm = P.richNorm(P.richSet(r, a, b, bit, on)); t.rich = nm.rich; normFlags(t, nm.mask);
	}
	PE.textStyleRange = styleRange;
	function selRange() { if (!te) return null; var ta = editor(); return ta.selectionStart !== ta.selectionEnd ? [ta.selectionStart, ta.selectionEnd] : null; }
	/* Ctrl / Cmd + B, I, U (also outside the text box: then it is the whole active text layer) */
	PE.textToggleStyle = function (bit) {
		var L = te ? te.L : PE.active(); if (!L || L.type !== "text" || !L.text) return false; var rg = selRange();
		styleRange(L, bit, rg ? rg[0] : null, rg ? rg[1] : null, null); PE.renderText(L); PE.touch(L);
		if (te) { placeEditor(); poke(); PE.textCheckpoint(bit === 1 ? "Bold" : bit === 2 ? "Italic" : "Underline"); } else PE.commit(bit === 1 ? "Bold" : bit === 2 ? "Italic" : "Underline");
		lastSig = ""; PE.emit("opts", "text"); return true;
	};
	/* the B / I / U ticks in the option bar show the selected letters while a text is open */
	var lastSig = "";
	function selStyleSync() { if (!te) return; var sg = ["bold", "italic", "underline"].map(function (k) { return PE.optGet("text", k) ? 1 : 0; }).join("") + (selRange() ? "s" : ""); if (sg !== lastSig) { lastSig = sg; PE.emit("opts", "text"); } }

	/* ---------- the text box on the canvas: drag its edges to set the wrap width; with Auto-fit text also its height (the font size follows) ----------
	 * Handles sit on the text frame (not on the layer's padding). hx / hy = 0, 0.5 or 1 across / down the frame; the opposite side stays where it is. */
	var bw = null, tmv = null, bsc = null;   // a text-box drag / a text move / a corner drag (text size) in the Text tool
	/* the four corners of the box in the Text tool: drag = bigger / smaller text (same as the Move tool's corners), so you don't have to switch tools.
	 * With Auto-fit text the corners already belong to the box (boxHandles), so none here. */
	var CORN = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
	function cornerHit(L, e) {
		if (!L || L.type !== "text" || !L.text || L.text.fit || L.locked || !PE.effVisible(L)) return null; var sp = scrOf(e), best = null, bd = 11;
		CORN.forEach(function (q) { var d = PE.textFramePt(L, q[0], q[1]), sc = PE.toScreen(d.x, d.y), dd = Math.hypot(sc.x - sp.x, sc.y - sp.y); if (dd < bd) { bd = dd; best = q; } }); return best;
	}
	function drawCorners(x, L) {
		if (!L || L.type !== "text" || !L.text || L.text.fit || L.locked || !PE.effVisible(L)) return;
		CORN.forEach(function (q) { var d = PE.textFramePt(L, q[0], q[1]), sc = PE.toScreen(d.x, d.y); x.save(); x.translate(sc.x, sc.y); x.rotate(L.rot); x.fillStyle = "#fff"; x.strokeStyle = "#1a73e8"; x.lineWidth = 1.75; x.fillRect(-5, -5, 10, 10); x.strokeRect(-5, -5, 10, 10); x.restore(); });
	}
	var SIDES = [[0, 0.5], [1, 0.5]], ALL8 = [[0, 0], [0.5, 0], [1, 0], [1, 0.5], [1, 1], [0.5, 1], [0, 1], [0, 0.5]];
	function boxHandles(L) {
		if (!L || L.type !== "text" || !L.text || L.text.pathOn || L.locked || !PE.effVisible(L)) return []; var lay = PE.textLayout(L), p = lay.pad;
		// round 10: the grips sit ON the one box (the frame round the words), like Canva: left / right = box width, with Auto-fit text also corners / top / bottom
		var f = frameOf(L);
		return (lay.fit || L.text.fit ? ALL8 : SIDES).map(function (h) { var d = locToDoc(L, f.u0 + h[0] * (f.u1 - f.u0), f.v0 + h[1] * (f.v1 - f.v0)), sc = PE.toScreen(d.x, d.y); return { hx: h[0], hy: h[1], x: d.x, y: d.y, s: { x: sc.x, y: sc.y } }; });
	}
	function scrOf(e) { var r = PE.els.over.getBoundingClientRect(); return { x: e.sx - r.left, y: e.sy - r.top }; }
	/* the handle under the pointer: a dot within 9 px, or anywhere along a left / right edge (5 px) */
	PE.textBoxHit = function (L, e) {
		var hs = boxHandles(L); if (!hs.length) return null; var sp = scrOf(e), best = null, bd = 12;
		hs.forEach(function (h) { var d = Math.hypot(h.s.x - sp.x, h.s.y - sp.y); if (d < bd) { bd = d; best = h; } }); if (best) return best;
		var lay = PE.textLayout(L), p = lay.pad, f = frameOf(L);
		// round 9: anywhere along a left / right edge counts: from the box edge out to the drawn frame line and the grip, 9 px either side
		for (var i = 0; i < hs.length; i++) { var h = hs[i]; if (h.hy !== 0.5) continue; var uu = [p + h.hx * lay.mw, h.hx ? f.u1 : f.u0];
			for (var j = 0; j < 2; j++) { var a = PE.toScreen.apply(null, xy(locToDoc(L, uu[j], f.v0))), b = PE.toScreen.apply(null, xy(locToDoc(L, uu[j], f.v1))), vx = b.x - a.x, vy = b.y - a.y, ll = vx * vx + vy * vy || 1, tt = ((sp.x - a.x) * vx + (sp.y - a.y) * vy) / ll; if (tt < -0.05 || tt > 1.05) continue; if (Math.hypot(sp.x - a.x, sp.y - a.y) < 12 || Math.hypot(sp.x - b.x, sp.y - b.y) < 12) continue;   /* round 10: the corners belong to the size handles */ var dd = Math.hypot(a.x + vx * tt - sp.x, a.y + vy * tt - sp.y), out = ((sp.x - a.x) * (h.hx ? 1 : -1) * Math.cos(L.rot) + (sp.y - a.y) * (h.hx ? 1 : -1) * Math.sin(L.rot)) * (L.sx < 0 ? -1 : 1); if (dd < 9 || (out > 0 && dd < 13)) return h; } }
		return null;
	};
	function xy(d) { return [d.x, d.y]; }
	/* is the point within px screen pixels of the text's frame? */
	function nearFrame(L, e, px) { var f = frameOf(L), q = PE.toLayerPt(L, e.x, e.y), k = px / Math.max(1e-6, PE.view.zoom * Math.abs(L.sx)); return q.x >= f.u0 - k && q.x <= f.u1 + k && q.y >= f.v0 - k && q.y <= f.v1 + k; }
	/* round 12: move a text with the Text tool too (GIMP / Photoshop / Canva): drag its box outline, the ✥ grip under the box, or Ctrl/Cmd + drag inside it */
	function moveGrip(L) {
		var f = frameOf(L), mu = (f.u0 + f.u1) / 2, b = locToDoc(L, mu, f.v1), t = locToDoc(L, mu, f.v0), sb = PE.toScreen(b.x, b.y), st = PE.toScreen(t.x, t.y), d = unit(sb.x - st.x, sb.y - st.y);
		if (Math.hypot(sb.x - st.x, sb.y - st.y) < 1) d = [-Math.sin(L.rot), Math.cos(L.rot)];
		return { x: sb.x + d[0] * 24, y: sb.y + d[1] * 24 };
	}
	function canMoveText(L) { return !!(L && L.type === "text" && L.text && !PE.isLockedDeep(L) && PE.effVisible(L)); }
	PE.textMoveHit = function (L, e) {
		if (!canMoveText(L)) return false; var sp = scrOf(e), g = moveGrip(L); if (Math.hypot(g.x - sp.x, g.y - sp.y) < 13) return "grip";
		if (e.ctrl && nearFrame(L, e, 0)) return "ctrl";
		if (L.text.pathOn) return false;   // text on a curve: its box is the whole ellipse, so its edge must not grab clicks meant for the picture (move it with the grip or Ctrl+drag)
		var f = frameOf(L), q = PE.toLayerPt(L, e.x, e.y), k = 1 / Math.max(1e-6, PE.view.zoom * Math.abs(L.sx)), ky = 1 / Math.max(1e-6, PE.view.zoom * Math.abs(L.sy));
		if (!(q.x >= f.u0 - 9 * k && q.x <= f.u1 + 9 * k && q.y >= f.v0 - 9 * ky && q.y <= f.v1 + 9 * ky)) return false;
		var inner = 3, wS = (f.u1 - f.u0) / k, hS = (f.v1 - f.v0) / ky; if (wS < 40 || hS < 24) inner = -2;   // a small text: only just outside its outline, so clicks on the letters still place the caret
		return (q.x > f.u0 + inner * k && q.x < f.u1 - inner * k && q.y > f.v0 + inner * ky && q.y < f.v1 - inner * ky) ? false : "edge";
	};
	PE.drawTextMoveGrip = function (x, L) {
		if (!canMoveText(L)) return; var g = moveGrip(L); x.save(); x.fillStyle = "#fff"; x.strokeStyle = "#1a73e8"; x.lineWidth = 1.75; x.beginPath(); x.arc(g.x, g.y, 10, 0, Math.PI * 2); x.fill(); x.stroke();
		x.strokeStyle = "#1a73e8"; x.fillStyle = "#1a73e8"; x.lineWidth = 1.5; x.beginPath(); x.moveTo(g.x - 6, g.y); x.lineTo(g.x + 6, g.y); x.moveTo(g.x, g.y - 6); x.lineTo(g.x, g.y + 6); x.stroke();
		[[0, -1], [0, 1], [-1, 0], [1, 0]].forEach(function (a) { var tx = g.x + a[0] * 7, ty = g.y + a[1] * 7, px = -a[1], py = a[0]; x.beginPath(); x.moveTo(tx, ty); x.lineTo(tx - a[0] * 3 + px * 2.5, ty - a[1] * 3 + py * 2.5); x.lineTo(tx - a[0] * 3 - px * 2.5, ty - a[1] * 3 - py * 2.5); x.closePath(); x.fill(); });
		x.restore();
	};
	function unit(x, y) { var l = Math.hypot(x, y) || 1; return [x / l, y / l]; }
	PE.textBoxCursor = function (h, L) { if (!h) return ""; var r = ((L.rot % Math.PI) + Math.PI) % Math.PI, turned = r > Math.PI / 4 && r < Math.PI * 3 / 4; if (h.hy === 0.5) return turned ? "ns-resize" : "ew-resize"; if (h.hx === 0.5) return turned ? "ew-resize" : "ns-resize"; return (h.hx === h.hy) !== turned ? "nwse-resize" : "nesw-resize"; };
	/* round 11: a text whose font is not drawable here (yet) is not re-wrapped or resized: it would come out in the default font */
	function heldDrag(L) { var fam = PE.textFontHold && PE.textFontHold(L); if (!fam) return null; PE.fontNeeded(fam); return { L: L, dead: true, moved: false, orig: JSON.stringify(L.text), cx: L.cx, cy: L.cy }; }
	PE.textBoxStart = function (L, h) {
		var hd = heldDrag(L); if (hd) return hd;
		var lay = PE.textLayout(L), p = lay.pad, f = locToDoc(L, p + (1 - h.hx) * lay.mw, p + (1 - h.hy) * lay.bh), fr = frameOf(L), g = h.hx === 1 ? fr.gr : fr.gl, gy = h.hy === 1 ? fr.gb : fr.gt;
		// the narrowest box that still fits the longest word (Canva does the same: words are never cut in the middle by dragging the box)
		var minW = 20; if (!L.text.fit) String(L.text.str).split(/\s+/).forEach(function (w) { if (w) minW = Math.max(minW, Math.ceil(lay.measure(w, 0))); });
		return { L: L, h: h, fixed: f, g: g, gy: gy, minW: minW, orig: JSON.stringify(L.text), cx: L.cx, cy: L.cy, moved: false };
	};
	PE.textBoxMove = function (b, e) {
		if (b.dead) return; var L = b.L, t = L.text, h = b.h, c = Math.cos(L.rot), s = Math.sin(L.rot), dx = e.x - b.fixed.x, dy = e.y - b.fixed.y, du = (c * dx + s * dy) / L.sx, dv = (-s * dx + c * dy) / L.sy;
		if (h.hx !== 0.5) t.wrapW = Math.max(b.minW || 20, Math.round((h.hx === 1 ? du : -du) - (b.g || 0)));   // the grip is on the frame line, g outside the text box
		if (h.hy !== 0.5 && t.fit) { t.boxH = Math.max(12, Math.round((h.hy === 1 ? dv : -dv) - (b.gy || 0))); if (!(t.wrapW > 0)) t.wrapW = Math.round(PE.textLayout(L).mw); }
		PE.renderText(L); var lay = PE.textLayout(L), p = lay.pad, n = locToDoc(L, p + (1 - h.hx) * lay.mw, p + (1 - h.hy) * lay.bh); L.cx += b.fixed.x - n.x; L.cy += b.fixed.y - n.y;   // the opposite side stays put
		b.moved = true; PE.touch(L); if (te && te.L === L) placeEditor(); PE.emit("opts", PE.toolId === "text" ? "text" : PE.toolId);
	};
	/* round 10: a corner of a text box makes the text bigger / smaller by changing its font size (and the box width, outline, shadow, padding with it),
	 * so the letters stay sharp, instead of stretching the picture of the text. The opposite corner stays put (Alt: the centre). hx / hy = -1 or 1. */
	var SCALEK = ["size", "wrapW", "boxH", "strokeW", "shadowBlur", "shadowDx", "shadowDy", "bgPad", "bgRadius", "ls", "pathRx", "pathRy", "pathOff"];
	PE.textScaleStart = function (L, hx, hy, p0, alt) {
		var hd = heldDrag(L); if (hd) return hd;
		var a = alt ? PE.textFramePt(L, 0, 0) : PE.textFramePt(L, -hx, -hy), t0 = {}; SCALEK.forEach(function (k) { t0[k] = L.text[k]; });
		return { L: L, hx: hx, hy: hy, alt: !!alt, a: a, d0: { x: p0.x - a.x, y: p0.y - a.y }, t0: t0, orig: JSON.stringify(L.text), cx: L.cx, cy: L.cy, moved: false };
	};
	PE.textScaleMove = function (b, e) {
		if (b.dead) return; var L = b.L, t = L.text, d0 = b.d0, l2 = d0.x * d0.x + d0.y * d0.y; if (l2 < 1) return;
		var f = ((e.x - b.a.x) * d0.x + (e.y - b.a.y) * d0.y) / l2; f = Math.max(4 / Math.max(1, b.t0.size), Math.min(1000 / Math.max(1, b.t0.size), f));
		SCALEK.forEach(function (k) { var v = b.t0[k]; if (typeof v !== "number" || !v) return; t[k] = k === "size" ? Math.max(4, Math.round(v * f)) : Math.round(v * f * 10) / 10; });
		PE.renderText(L); var n = b.alt ? PE.textFramePt(L, 0, 0) : PE.textFramePt(L, -b.hx, -b.hy); L.cx += b.a.x - n.x; L.cy += b.a.y - n.y;
		b.moved = true; PE.touch(L); if (te && te.L === L) placeEditor(); PE.emit("opts", PE.toolId === "text" ? "text" : PE.toolId);
	};
	PE.textBoxAbort = function (b) { if (b.dead) return; b.L.text = JSON.parse(b.orig); PE.renderText(b.L); b.L.cx = b.cx; b.L.cy = b.cy; PE.touch(b.L); };
	/* round 10: the box-width grips are white pills with a blue rim on the one blue box (the old purple inner box with its own grips was confusing next to
	 * the blue transform box); turned with the layer */
	PE.drawTextBoxHandles = function (x, L) {
		var r = L.rot + (L.sx < 0 ? Math.PI : 0);
		boxHandles(L).forEach(function (h) { var sp = h.s; x.save(); x.translate(sp.x, sp.y); x.rotate(r); x.fillStyle = "#fff"; x.strokeStyle = "#1a73e8"; x.lineWidth = 1.75; x.beginPath();
			var w = h.hy === 0.5 ? 8 : h.hx === 0.5 ? 22 : 11, hh = h.hy === 0.5 ? 22 : h.hx === 0.5 ? 8 : 11, rr = Math.min(w, hh) / 2;
			if (x.roundRect && (h.hy === 0.5 || h.hx === 0.5)) x.roundRect(-w / 2, -hh / 2, w, hh, rr); else x.rect(-w / 2, -hh / 2, w, hh); x.fill(); x.stroke();
			if (h.hy === 0.5 || h.hx === 0.5) { x.strokeStyle = "#1a73e8"; x.lineWidth = 1; x.beginPath(); if (h.hy === 0.5) { x.moveTo(-1.5, -4); x.lineTo(-1.5, 4); x.moveTo(1.5, -4); x.lineTo(1.5, 4); } else { x.moveTo(-4, -1.5); x.lineTo(4, -1.5); x.moveTo(-4, 1.5); x.lineTo(4, 1.5); } x.stroke(); }
			x.restore(); });
	};
	PE.textAt = function (e) { return hitText(e, null); };
	PE.drawTextFrame = function (x, L, solid) { drawFrame(x, L, solid); };
	function drawFrame(x, L, solid) {
		var f = frameOf(L), pts = [[f.u0, f.v0], [f.u1, f.v0], [f.u1, f.v1], [f.u0, f.v1]].map(function (q) { var d = locToDoc(L, q[0], q[1]); return PE.toScreen(d.x, d.y); });
		x.save(); x.lineWidth = 1; x.setLineDash(solid ? [] : [4, 3]); x.strokeStyle = "rgba(0,0,0,0.65)"; x.beginPath(); pts.forEach(function (p, i) { i ? x.lineTo(p.x + 0.5, p.y + 0.5) : x.moveTo(p.x + 0.5, p.y + 0.5); }); x.closePath(); x.stroke();
		x.lineDashOffset = solid ? 0 : 3.5; x.strokeStyle = solid ? "#3b9bff" : "rgba(255,255,255,0.85)"; x.lineWidth = solid ? 1.75 : 1; x.stroke(); x.restore();
	}
	function drawCaret(x, v) {
		var L = te.L, ta = editor(), lay = PE.textLayout(L), a = ta.selectionStart, b = ta.selectionEnd, sz = lay.size, sc = v.zoom * Math.max(1e-6, Math.abs(L.sx));
		x.save(); x.translate(v.px, v.py); x.scale(v.zoom, v.zoom); var c = Math.cos(L.rot), s = Math.sin(L.rot); x.transform(c * L.sx, s * L.sx, -s * L.sy, c * L.sy, L.cx, L.cy); x.translate(-L.canvas.width / 2, -L.canvas.height / 2);
		if (lay.path) {   // text on a curve: the selection and the caret follow the letters round the ellipse
			var pp = lay.path, kAt = function (i) { return pp.ks[Math.min(pp.ks.length - 1, Math.max(0, i))] || 1; }, ybAt = function (i) { return pp.yb.length ? pp.yb[Math.min(pp.yb.length - 1, Math.max(0, i))] : pp.fy * sz - pp.off; };
			if (a !== b) { x.fillStyle = "rgba(59,130,246,0.38)"; for (var ci = a; ci < b && ci < pp.chars.length; ci++) { var ch = pp.chars[ci], kk2 = kAt(ci); x.save(); x.translate(ch.x, ch.y); x.rotate(ch.a); x.fillRect(-ch.w / 2, ybAt(ci) - sz * 0.86 * kk2, ch.w, sz * 1.1 * kk2); x.restore(); } }
			else if (blinkOn) { var fi = focusIdx(ta), bd = pp.bounds[Math.min(pp.bounds.length - 1, fi)], k3 = kAt(fi - 1), y3 = ybAt(fi - 1); x.translate(bd.x, bd.y); x.rotate(bd.a); x.lineCap = "butt"; x.strokeStyle = "rgba(255,255,255,0.95)"; x.lineWidth = 4 / sc; x.beginPath(); x.moveTo(0, y3 - sz * 0.86 * k3); x.lineTo(0, y3 + sz * 0.24 * k3); x.stroke(); x.strokeStyle = "#111"; x.lineWidth = 2 / sc; x.stroke(); }
			x.restore(); return;
		}
		if (a !== b) {
			x.fillStyle = "rgba(59,130,246,0.38)";
			lay.lines.forEach(function (ln, i) {
				var s0 = Math.max(a, ln.start), s1 = Math.min(b, ln.end); var past = b > ln.end && a <= ln.end;   // the selection runs on past this line: show the line break as selected too
				if (s1 < s0 || (s1 === s0 && !past)) return; var x0 = lay.lx[i] + lay.measure(ln.text.slice(0, s0 - ln.start), ln.start), x1 = lay.lx[i] + lay.measure(ln.text.slice(0, s1 - ln.start), ln.start) + (past ? sz * 0.25 : 0);
				var kk = lay.km ? lay.km[i] : 1; x.fillRect(x0, lay.base[i] - sz * 0.86 * kk, x1 - x0, sz * 1.1 * kk);
			});
		} else if (blinkOn) {
			var cl = P.caretLine(lay.lines, focusIdx(ta)), ln = lay.lines[cl.line], cx = lay.lx[cl.line] + lay.measure(ln.text.slice(0, cl.k), ln.start), ck = caretK(L.text, focusIdx(ta)), y0 = lay.base[cl.line] - sz * 0.86 * ck, y1 = lay.base[cl.line] + sz * 0.24 * ck;
			x.lineCap = "butt"; x.strokeStyle = "rgba(255,255,255,0.95)"; x.lineWidth = 4 / sc; x.beginPath(); x.moveTo(cx, y0); x.lineTo(cx, y1); x.stroke(); x.strokeStyle = "#111"; x.lineWidth = 2 / sc; x.stroke();
		}
		x.restore();
	}
	/* ---------- text on a curve (an ellipse / circle) ----------
	 * Photoshop / Photopea way: draw an ellipse with the Shapes tool, then click its outline with the Text tool. The text then runs along the ellipse,
	 * centred where you clicked (upper half: letters stand outside the line; lower half: inside, still read left to right) and the ellipse layer is hidden
	 * (its eye in Layers brings it back). Or tick "On a curve" for any text. The orange dot on the curve slides the text round it. */
	var hoverE = null, panc = null;
	function ellipseGeom(L) {
		var s = L.shape; if (!s || s.kind !== "ellipse") return null; var r = norm(s.a, s.b, s.sq); if (r.w < 4 || r.h < 4) return null;
		var c = locToDoc(L, r.x + r.w / 2, r.y + r.h / 2); return { L: L, cx: c.x, cy: c.y, rx: r.w / 2 * Math.abs(L.sx), ry: r.h / 2 * Math.abs(L.sy), rot: L.rot, lw: s.o && s.o.stroke ? s.o.width || 0 : 0 };
	}
	/* the ellipse the Text tool would put text on: an ellipse shape layer whose outline is under the pointer (within ~14 screen px), else one the
	 * pointer is inside of (visible ones only: once used, the ellipse is hidden, so a later click in the middle makes a normal text), else an
	 * elliptical selection made with the Marquee tool. Subscriber 2026-11-21: "I click on the ellipse, type, and it types in a straight line":
	 * clicking inside the ellipse used to count as empty canvas. */
	function ellipseAt(e) {
		if (!PE.doc) return null; var z = Math.max(1e-6, PE.view.zoom), ls = PE.doc.layers, inside = null;
		for (var i = ls.length - 1; i >= 0; i--) { var L = ls[i]; if (!L.shape || !PE.effVisible(L) || PE.isLockedDeep(L)) continue; var g = ellipseGeom(L); if (!g) continue;
			var c = Math.cos(-g.rot), s = Math.sin(-g.rot), dx = e.x - g.cx, dy = e.y - g.cy, qx = c * dx - s * dy, qy = s * dx + c * dy;
			g.qx = qx; g.qy = qy;
			if (P.ellipseDist(g.rx, g.ry, qx, qy) < 14 / z + g.lw / 2) return g;
			if (!inside && (qx * qx) / (g.rx * g.rx) + (qy * qy) / (g.ry * g.ry) <= 1) inside = g; }
		if (inside) return inside;
		var se = PE.sel && PE.sel.ell; if (se && se.rx > 2 && se.ry > 2) { var ux = e.x - se.cx, uy = e.y - se.cy;
			if ((ux * ux) / (se.rx * se.rx) + (uy * uy) / (se.ry * se.ry) <= 1 || P.ellipseDist(se.rx, se.ry, ux, uy) < 14 / z) return { L: null, sel: true, cx: se.cx, cy: se.cy, rx: se.rx, ry: se.ry, rot: 0, lw: 0, qx: ux, qy: uy }; }
		return null;
	}
	function textOnEllipse(g, e) {
		var onLine = P.ellipseDist(g.rx, g.ry, g.qx, g.qy) < 14 / Math.max(1e-6, PE.view.zoom) + g.lw / 2;
		var deg = Math.round(Math.atan2(g.qx / g.rx, -g.qy / g.ry) * 180 / Math.PI), lower = Math.abs(deg) > 90;
		if (!onLine) deg = lower ? 180 : 0;   // a click inside the ellipse: the text starts centred at the top (or the bottom, for the lower half)
		var o = JSON.parse(JSON.stringify(PE.opt.text)); o.str = ""; o.pathOn = true; o.pathRx = Math.round(g.rx * 10) / 10; o.pathRy = Math.round(g.ry * 10) / 10; o.pathStart = deg; o.pathDir = lower ? "ccw" : "cw"; o.pathSide = "base"; o.pathOff = 0; o.align = "center"; o.fit = false; o.bgOn = false;
		var L = PE.makeLayer({ type: "text", name: "Text", text: o, w: 4, h: 4 }); PE.renderText(L); L.cx = g.cx; L.cy = g.cy; L.rot = g.rot;
		PE.addLayer(L); if (g.L) g.L.visible = false; else { PE.sel = null; PE.emit("sel"); } PE.emit("layers"); openEdit(L, true, 0); if (te && g.L) te.unhide = g.L;
		PE.toast("Type now: the letters follow the ellipse" + (g.L ? ". The ellipse is hidden (its eye in Layers shows it again)" : "") + ". Drag the orange dot to slide the text round; untick \u201cOn a curve\u201d for straight text.", 6000);
	};
	function anchorPt(L) {   // the orange dot: where the text is anchored on its curve (image coordinates)
		if (!L || L.type !== "text" || !L.text || !L.text.pathOn || L.locked || !PE.effVisible(L)) return null; var g = PE.textPathGeom(L); if (!g) return null; var p = g.lay.path, f = (+L.text.pathStart || 0) * Math.PI / 180;
		return locToDoc(L, p.cx + p.rx * Math.sin(f), p.cy - p.ry * Math.cos(f));
	}
	function anchorHit(L, e) { var a = anchorPt(L); if (!a) return false; var s = PE.toScreen(a.x, a.y), sp = scrOf(e); return Math.hypot(s.x - sp.x, s.y - sp.y) < 10; }
	function ellipsePath(x, cx, cy, rx, ry, rot) { var c0 = PE.toScreen(cx, cy), z = PE.view.zoom; x.beginPath(); x.ellipse(c0.x, c0.y, Math.max(0.5, rx * z), Math.max(0.5, ry * z), rot, 0, Math.PI * 2); }
	function drawEllipseGuide(x, g, hot) { x.save(); ellipsePath(x, g.cx, g.cy, g.rx, g.ry, g.rot); x.lineWidth = hot ? 3 : 1; x.setLineDash(hot ? [] : [5, 4]); x.strokeStyle = "rgba(0,0,0,0.6)"; x.stroke(); x.lineWidth = hot ? 1.75 : 1; x.strokeStyle = hot ? "#ff9800" : "rgba(255,255,255,0.9)"; x.lineDashOffset = 4.5; x.stroke(); x.restore(); }
	function drawPathGuide(x, L) {
		var g = PE.textPathGeom(L); if (!g) return; drawEllipseGuide(x, g, false); var a = anchorPt(L); if (!a) return; var s = PE.toScreen(a.x, a.y);
		x.save(); x.fillStyle = "#ff9800"; x.strokeStyle = "#fff"; x.lineWidth = 2; x.beginPath(); x.arc(s.x, s.y, 6.5, 0, Math.PI * 2); x.fill(); x.stroke(); x.restore();
	}
	PE.drawTextPathGuide = drawPathGuide;
	PE.textEllipseAt = function (e) { return ellipseAt(e); };
	PE.defTool({ id: "text", name: "Text / Label", key: "t", icon: "T", opts: JSON.parse(JSON.stringify(PE.TEXTDEF)), hint: "Text on a curve: draw an ellipse with the Shapes tool (or an elliptical selection), then click on or inside it with this tool and type: the letters follow it. Click empty canvas to add text, click a text to edit it (caret where you click, drag to select, double-click a word, triple-click a line). Ctrl/Cmd+B, I, U = bold, italic, underline of the selected letters; highlight words and move Size to change only their size. Drag a corner of the box to make the text bigger or smaller (Alt = from the centre). Drag the white pills on the sides of the box to change its width so the words re-wrap (with Auto-fit text the corners change the box and the size follows). To move the text, drag its box outline or the ✥ grip under it, or hold Ctrl/Cmd and drag the text (Shift = straight line). Enter = new line, Ctrl+Enter, Esc or a click outside = done.",
		ui: [{ type: "button", label: "✓ Done", cls: "pe-btn--primary", title: "Finish this text (Ctrl+Enter or Esc)", when: function () { return !!te; }, act: function () { PE.endTextEdit(false); PE.emit("opts", "text"); } },
			{ type: "button", label: "✕ Cancel", title: "Throw away the changes made since the last step of this text", when: function () { return !!te; }, act: function () { if (!te) return; var L = te.L, o = te.orig, isNew = te.isNew; L.text = JSON.parse(o); PE.renderText(L); PE.touch(L); PE.endTextEdit(isNew); PE.emit("opts", "text"); } },
			{ k: "font", label: "Font", type: "select", options: "fonts" }, { k: "size", label: "Size", type: "range", log: true, min: 1, max: 2000, step: 1, unit: "px", help: "How big the letters are. The box next to the number picks the unit: pt = points like in Word or Google Docs (12 pt = 16 px, 72 pt = 96 px); px = pixels of the image; pt (72/in) = points the way Photoshop, Photopea and GIMP count them for screen images (1 pt = 1 px). Only the number shown changes: the text looks the same." }, { k: "wrapW", label: "Box width (0 = auto)", type: "range", min: 0, max: 4000, step: 10, unit: "px", hide: "pathOn" }, { k: "fit", label: "Auto-fit text", type: "check", hide: "pathOn" }, { k: "boxH", label: "Box height", type: "range", min: 0, max: 4000, step: 10, unit: "px", show: "fit", hide: "pathOn" }, { k: "bold", label: "Bold", type: "check" }, { k: "italic", label: "Italic", type: "check" }, { k: "underline", label: "Underline", type: "check" }, { k: "align", label: "Align", type: "seg", options: [["left", "Left"], ["center", "Centre"], ["right", "Right"]] }, { k: "lh", label: "Line height", type: "range", min: 0.8, max: 3, step: 0.05, hide: "pathOn" }, { k: "ls", label: "Letter spacing", type: "range", min: -10, max: 60, step: 1, unit: "px" }, { k: "color", label: "Colour", type: "color" },
			{ k: "pathOn", label: "On a curve", type: "check", help: "Text that follows a circle or ellipse (like Photoshop / Photopea \u201ctype on a path\u201d). Quickest way: draw an ellipse with the Shapes tool (Shift = circle), then click its outline with the Text tool: the text runs along it and the ellipse is hidden. Or tick this for any text. Drag the orange dot on the curve to slide the text round it; drag a corner of the box to make text and curve bigger together." },
			{ k: "pathRx", label: "Curve radius \u2194", type: "range", min: 10, max: 3000, step: 1, unit: "px", show: "pathOn" }, { k: "pathRy", label: "Curve radius \u2195", type: "range", min: 10, max: 3000, step: 1, unit: "px", show: "pathOn" },
			{ type: "button", label: "\u25cb Make it a circle", when: function () { var L = PE.active(); return !!(L && L.type === "text" && L.text && L.text.pathOn && L.text.pathRx !== L.text.pathRy); }, act: function () { var L = PE.active(); if (!L || !L.text) return; PE.optSet("text", "pathRy", L.text.pathRx); PE.emit("opts", "text"); } },
			{ k: "pathStart", label: "Position on curve", type: "range", min: -180, max: 180, step: 1, unit: "\u00b0", show: "pathOn", help: "Where the text sits round the curve: 0 = top, 90 = right, 180 / -180 = bottom, -90 = left. With Align = Centre the text is centred there, Left starts there, Right ends there. You can also drag the orange dot on the curve." },
			{ k: "pathDir", label: "Letters", type: "seg", options: [["cw", "Outside (top)"], ["ccw", "Inside (bottom)"]], show: "pathOn", help: "Outside: the letters stand on the outside of the curve and read clockwise, like the top of a round badge. Inside: they stand inside and read the other way, so text along the bottom of a circle still reads left to right." },
			{ k: "pathSide", label: "Line touches", type: "seg", options: [["base", "Bottom"], ["mid", "Middle"], ["top", "Top"]], show: "pathOn", help: "Which part of the letters touches the curve: their bottom (the usual), their middle (the line runs through them) or their top (they hang from it)." },
			{ k: "pathOff", label: "Distance from curve", type: "range", min: -200, max: 200, step: 1, unit: "px", show: "pathOn" },
			{ k: "bgOn", label: "Background box", type: "check", hide: "pathOn" }, { k: "bgColor", label: "Box colour", type: "color", show: "bgOn", hide: "pathOn" }, { k: "bgPad", label: "Padding", type: "range", min: 0, max: 80, step: 1, unit: "px", show: "bgOn", hide: "pathOn" }, { k: "bgRadius", label: "Corners", type: "range", min: 0, max: 80, step: 1, unit: "px", show: "bgOn", hide: "pathOn" },
			{ k: "strokeOn", label: "Outline", type: "check" }, { k: "stroke", label: "Outline colour", type: "color", show: "strokeOn" }, { k: "strokeW", label: "Outline width", type: "range", log: true, min: 0, max: 300, step: 1, unit: "px", show: "strokeOn" },
			{ k: "shadowOn", label: "Shadow", type: "check" }, { k: "shadow", label: "Shadow colour", type: "color", show: "shadowOn" }, { k: "shadowBlur", label: "Blur", type: "range", min: 0, max: 60, step: 1, unit: "px", show: "shadowOn" }, { k: "shadowDx", label: "Shadow X", type: "range", min: -60, max: 60, step: 1, unit: "px", show: "shadowOn" }, { k: "shadowDy", label: "Shadow Y", type: "range", min: -60, max: 60, step: 1, unit: "px", show: "shadowOn" },
			{ type: "button", label: "Load font file…", act: function () { PE.pickFontFile(); } }, { type: "button", label: "Yellow label", act: function () { preset({ bgOn: true, bgColor: "#ffeb3b", color: "#111111", bold: true, bgPad: 14, bgRadius: 8 }); } }, { type: "button", label: "Red callout", act: function () { preset({ bgOn: true, bgColor: "#e53935", color: "#ffffff", bold: true, bgPad: 14, bgRadius: 10 }); } }, { type: "button", label: "Meme text", act: function () { preset({ bgOn: false, color: "#ffffff", strokeOn: true, stroke: "#000000", strokeW: 6, bold: true, font: "Impact, 'Arial Black', sans-serif", align: "center" }); } }],
		optsTarget: function () { var L = PE.active(); return L && L.type === "text" && L.text ? L.text : null; },
		optGet: function (k) {   // B / I / U while a text is open show the selected letters; with mixed styles, ticked = every letter has it
			if (k === "size") { var Ls = te ? te.L : null, rs = Ls && selRange(); if (rs && Ls.text) { var rz = PE.textSizes(Ls.text); return Math.round(Ls.text.size * (rz ? rz[rs[0]] : 1) * 10) / 10; } return undefined; }
			if (!BITS[k]) return undefined; var L = te ? te.L : PE.active(); if (!L || L.type !== "text" || !L.text) return undefined; var t = L.text, r = PE.textRich(t), rg = selRange();
			if (rg) return P.richAll(r || String(PE.textMask(t)).repeat(t.str.length), rg[0], rg[1], BITS[k]); return undefined;
		},
		beforeopt: function (k) { if (te && !PE.hasPendingKey("textstyle")) PE.textCheckpoint("Type text"); if (k === "size") { var Lb = PE.active(); sizeBefore = Lb && Lb.text ? Lb.text.size : null; } },   // round 9: what was typed before a style change is its own undo step
		onopt: function (k, v) { var L = PE.active(); if (!L || L.type !== "text") return; var t = L.text;
			if (BITS[k]) { var rg = te && te.L === L ? selRange() : null; if (rg) styleRange(L, BITS[k], rg[0], rg[1], v); else if (PE.textRich(t)) styleRange(L, BITS[k], 0, t.str.length, v); lastSig = ""; }
			if (k === "pathOn") {   // straight <-> curved: the letters stay about where they were (the layer is centred on the curve's centre)
				var cr = Math.cos(L.rot), sr = Math.sin(L.rot);
				if (v) { t.pathOn = false; L._lay = null; var lw0 = PE.textLayout(L).lw.reduce(function (m2, w) { return Math.max(m2, w); }, 0); t.pathOn = true; L._lay = null; var r0 = Math.max(40, Math.round(lw0 / Math.PI * 1.15)); t.pathRx = t.pathRy = r0; t.pathStart = 0; t.pathDir = "cw"; t.pathSide = "base"; t.pathOff = 0; t.align = "center"; t.fit = false; L.cx -= sr * r0 * L.sy; L.cy += cr * r0 * L.sy; }
				else { var r1 = +t.pathRy || 0; L.cx += sr * r1 * L.sy; L.cy -= cr * r1 * L.sy; }
				PE.opt.text.pathOn = false;   // the next new text is straight again (tick "On a curve" with no text selected to make curved ones)
				setTimeout(function () { PE.emit("opts", "text"); }, 0);
			}
			if (k === "fit" && v) { var ly = PE.textLayout(L); if (!(t.wrapW > 0)) t.wrapW = Math.round(ly.mw); if (!(t.boxH > 0)) t.boxH = Math.round(ly.bh); setTimeout(function () { PE.emit("opts", "text"); }, 0); }
			if (k === "size" && te && te.L === L && selRange() && sizeBefore > 0) {   // only the highlighted letters change size (like GIMP / Camtasia / Word)
				var rg2 = selRange(), n2 = String(t.str).length, ns2 = P.sizeNorm(P.sizeSet(PE.textSizes(t), n2, rg2[0], rg2[1], v / sizeBefore)); t.size = sizeBefore; PE.opt.text.size = sizeBefore;
				if (ns2.rsz) t.rsz = ns2.rsz; else { t.rsz = null; t.size = Math.round(sizeBefore * ns2.k * 10) / 10; }
			}
			else if (k === "size" && t.fit) { t.fit = false; PE.opt.text.fit = false; PE.toast("Auto-fit text is off now, so the size you set is kept"); setTimeout(function () { PE.emit("opts", "text"); }, 0); }
			PE.renderText(L); PE.touch(L); if (te) { placeEditor(); poke(); }
			PE.later("textstyle", function () { if (te) PE.textCheckpoint("Text style"); else PE.commit("Text style"); }, 450); },   // round 9: a style change is its own undo step, also while the text is open (a slider drag = one step)
		overlay: function (x, v) {
			var A = PE.active();
			if (hoverT && hoverT !== A && PE.doc.layers.indexOf(hoverT) >= 0 && !te) drawFrame(x, hoverT, false);
			if (hoverE && !te) drawEllipseGuide(x, hoverE, true);
			if (A && A.type === "text" && A.text && A.text.pathOn) drawPathGuide(x, A);
			if (A && A.type === "text" && A.text) { drawFrame(x, A, !!te); if (te && te.L === A) drawCaret(x, v); }
			if (A && A.type === "text" && A.text) { PE.drawTextBoxHandles(x, A); drawCorners(x, A); }
			if (A && A.type === "text" && A.text) PE.drawTextMoveGrip(x, A);
		},
		hover: function (e) { if (!PE.doc) return; var h = hitText(e, null); if (h !== hoverT) { hoverT = h; PE.invalidateOverlay(); }
			var he = !h && !te ? ellipseAt(e) : null; if ((he && he.L) !== (hoverE && hoverE.L)) { hoverE = he; PE.invalidateOverlay(); } else hoverE = he;
			if (anchorHit(PE.active(), e)) { PE.els.over.style.cursor = "grab"; return; } if (he) { PE.els.over.style.cursor = "copy"; return; } var A = PE.active(), ch = cornerHit(A, e), hh = ch ? { hx: (ch[0] + 1) / 2, hy: (ch[1] + 1) / 2 } : A && A.type === "text" ? PE.textBoxHit(A, e) : null; PE.els.over.style.cursor = hh ? PE.textBoxCursor(hh, A) : (A && PE.textMoveHit(A, e)) ? "move" : "text"; },
		move: function (e) {
			if (panc) { var gq = PE.textPathGeom(panc.L), ql = PE.toLayerPt(panc.L, e.x, e.y), pq = gq.lay.path, deg = Math.atan2((ql.x - pq.cx) / pq.rx, -(ql.y - pq.cy) / pq.ry) * 180 / Math.PI; if (!e.shift) deg = Math.round(deg); else deg = Math.round(deg / 15) * 15; panc.L.text.pathStart = deg; PE.opt.text.pathStart = deg; PE.renderText(panc.L); PE.touch(panc.L); panc.moved = true; if (te && te.L === panc.L) placeEditor(); PE.emit("opts", "text"); return; }
			if (bsc) { PE.textScaleMove(bsc, e); return; }
			if (bw) { PE.textBoxMove(bw, e); return; }
			if (tmv) { var dx = e.x - tmv.x0, dy = e.y - tmv.y0; if (e.shift) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; } if (!tmv.moved && Math.hypot(e.sx - tmv.sx, e.sy - tmv.sy) < 2) return; tmv.L.cx = tmv.cx + dx; tmv.L.cy = tmv.cy + dy; tmv.moved = true; PE.invalidate(); if (te && te.L === tmv.L) placeEditor(); return; }
			if (tdrag && te) { setSel(tdrag.a, indexAt(te.L, e.x, e.y)); }
		},
		up: function () { if (panc) { var p0 = panc; panc = null; if (p0.moved) { if (te) PE.textCheckpoint("Move text on curve"); else PE.commit("Move text on curve"); } if (te) PE.focusText(); return; } if (tmv) { var m0 = tmv; tmv = null; if (m0.moved) { if (te) PE.textCheckpoint("Move text"); else PE.commit("Move text"); } else if (m0.how !== "grip") { m0.ev._noMove = true; PE.tools.text.down(m0.ev); tdrag = null; } if (te) PE.focusText(); return; }   /* round 12: a click on the outline that did not move still edits the text */ if (bsc) { var s0 = bsc; bsc = null; if (s0.moved) { if (te) PE.textCheckpoint("Text size"); else PE.commit("Text size"); } if (te) PE.focusText(); tdrag = null; return; } if (bw) { var w0 = bw; bw = null; if (w0.moved) { if (te) PE.textCheckpoint("Text box"); else PE.commit("Text box"); } } tdrag = null; },
		dbl: function (e) { if (!te || !PE.layerAtPoint(te.L, e.x, e.y)) return; var w = P.wordAt(te.L.text.str, indexAt(te.L, e.x, e.y)); setSel(w[0], w[1]); tdrag = null; lastDbl = { t: Date.now(), x: e.sx, y: e.sy }; },
		down: function (e) {
			var A0 = te ? te.L : PE.active(); if (anchorHit(A0, e)) { panc = { L: A0, orig: A0.text.pathStart, moved: false }; tdrag = null; return; }   // the orange dot on a curved text: slide the text round its curve
			var cq = cornerHit(A0, e); if (cq) { bsc = PE.textScaleStart(A0, cq[0], cq[1], e, e.alt); tdrag = null; return; }   // corner = text size, right here in the Text tool (Alt: about the centre)
			var hh = A0 && A0.type === "text" ? PE.textBoxHit(A0, e) : null; if (hh) { bw = PE.textBoxStart(A0, hh); return; }
			var mh = !e._noMove && A0 && PE.textMoveHit(A0, e); if (mh) { tmv = { L: A0, how: mh, ev: e, x0: e.x, y0: e.y, sx: e.sx, sy: e.sy, cx: A0.cx, cy: A0.cy, moved: false }; tdrag = null; return; }
			var hit = hitText(e, te ? te.L : PE.active());
			if (te && hit === te.L) {
				var idx = indexAt(hit, e.x, e.y), ta = editor();
				if (Date.now() - lastDbl.t < 450 && Math.hypot(e.sx - lastDbl.x, e.sy - lastDbl.y) < 6) { var lay = PE.textLayout(hit), ln = lay.lines[P.caretLine(lay.lines, idx).line]; setSel(ln.start, ln.end); lastDbl.t = 0; return; }   // triple-click = the whole line
				var a = e.shift ? anchorIdx(ta) : idx; setSel(a, idx); tdrag = { a: a }; PE.focusText(); return;
			}
			if (!hit) { var nearL = te ? te.L : PE.active(); if (nearL && nearL.type === "text" && nearL.text && (nearL.text.pathOn ? PE.textPathHit(nearL, e.x, e.y, 14 / Math.max(1e-6, PE.view.zoom)) : nearFrame(nearL, e, 14))) hit = nearL; }   // round 9: a click just outside the text's box (aiming for its edge) stays with that text instead of starting a new, default one
			if (te && hit === te.L) { var ik = indexAt(hit, e.x, e.y); setSel(ik, ik); tdrag = { a: ik }; PE.focusText(); return; }
			if (te) { PE.endTextEdit(false); if (!hit) return; }   // a click outside finishes the edit; the next click on empty canvas starts a new text
			if (hit) { PE.setActive(hit.id); var i2 = indexAt(hit, e.x, e.y); openEdit(hit, false, i2); tdrag = { a: i2 }; return; }
			var ell = ellipseAt(e); if (ell) { textOnEllipse(ell, e); return; }   // a click on an ellipse's outline: type along it (Photoshop / Photopea "type on a path")
			var o = JSON.parse(JSON.stringify(PE.opt.text)); o.str = ""; var L = PE.makeLayer({ type: "text", name: "Text", text: o, w: 4, h: 4 }); PE.renderText(L); var pd = PE.textLayout(L).pad;
			if (o.pathOn) { L.cx = e.x; L.cy = e.y + Math.abs(o.pathRy || 0); } else { L.cx = e.x - pd + L.canvas.width / 2; L.cy = e.y - pd + L.canvas.height / 2; }   // a new curved text: the click is where its letters go (top of the circle)
			PE.addLayer(L); openEdit(L, true, 0);
		}, cancel: function () { if (panc) { panc.L.text.pathStart = panc.orig; PE.renderText(panc.L); PE.touch(panc.L); panc = null; } if (tmv) { tmv.L.cx = tmv.cx; tmv.L.cy = tmv.cy; PE.invalidate(); tmv = null; } if (bw) { PE.textBoxAbort(bw); bw = null; } if (bsc) { PE.textBoxAbort(bsc); bsc = null; } PE.endTextEdit(false); hoverT = null; } });
	function preset(o) { for (var k in o) PE.optSet("text", k, o[k]); PE.emit("opts", "text"); }
	/* open the active text layer for editing: at = a point on the canvas (caret there, from a double-click with the Move tool), else everything selected */
	PE.editActiveText = function (at) { var L = PE.active(); if (L && L.type === "text") { PE.setTool("text"); openEdit(L, false, at ? indexAt(L, at.x, at.y) : "all"); } };
	/* ---------- shapes and annotations ---------- */
	function rr(x, bx, by, bw, bh, r) { r = Math.min(r, bw / 2, bh / 2); x.moveTo(bx + r, by); x.arcTo(bx + bw, by, bx + bw, by + bh, r); x.arcTo(bx + bw, by + bh, bx, by + bh, r); x.arcTo(bx, by + bh, bx, by, r); x.arcTo(bx, by, bx + bw, by, r); x.closePath(); }
	function contrast(hex) { var c = P.hexToRgb(hex); return (c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114) > 150 ? "#111111" : "#ffffff"; }
	function norm(a, b, sq) { var x1 = b.x, y1 = b.y; if (sq) { var d = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)); x1 = a.x + Math.sign(b.x - a.x || 1) * d; y1 = a.y + Math.sign(b.y - a.y || 1) * d; } return { x: Math.min(a.x, x1), y: Math.min(a.y, y1), w: Math.abs(x1 - a.x), h: Math.abs(y1 - a.y), x1: x1, y1: y1 }; }
	function drawShape(x, kind, a, b, o, sq, fg, bg) {
		fg = fg || PE.fg; bg = bg || PE.bg; var sw = o.width, r = norm(a, b, sq);
		x.lineJoin = "round"; x.lineCap = "round"; x.lineWidth = sw;
		if (o.shadow) { x.shadowColor = "rgba(0,0,0,0.45)"; x.shadowBlur = 8; x.shadowOffsetX = 2; x.shadowOffsetY = 3; }
		if (kind === "line" || kind === "arrow") {
			var ex = sq ? r.x1 : b.x, ey = sq ? r.y1 : b.y, ang = Math.atan2(ey - a.y, ex - a.x), hl = Math.max(12, sw * 4.5), len = Math.hypot(ex - a.x, ey - a.y);
			x.strokeStyle = fg; x.fillStyle = fg; x.beginPath(); x.moveTo(a.x, a.y); x.lineTo(kind === "arrow" && len > hl ? ex - Math.cos(ang) * hl * 0.7 : ex, kind === "arrow" && len > hl ? ey - Math.sin(ang) * hl * 0.7 : ey); x.stroke();
			if (kind === "arrow" && len > 2) { var hw = hl * 0.55; x.beginPath(); x.moveTo(ex, ey); x.lineTo(ex - Math.cos(ang) * hl + Math.sin(ang) * hw, ey - Math.sin(ang) * hl - Math.cos(ang) * hw); x.lineTo(ex - Math.cos(ang) * hl - Math.sin(ang) * hw, ey - Math.sin(ang) * hl + Math.cos(ang) * hw); x.closePath(); x.fill(); }
			return;
		}
		x.beginPath();
		if (kind === "ellipse") x.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2, 0, 0, 6.2832);
		else if (kind === "round" || kind === "callout" && false) rr(x, r.x, r.y, r.w, r.h, o.radius);
		else if (kind === "callout") {
			var rad = Math.min(o.radius, r.w / 2, r.h / 2), tx0 = r.x + Math.min(r.w * 0.2, 40), tx1 = r.x + Math.min(r.w * 0.2 + 36, r.w - rad), tipx = r.x - Math.min(r.w * 0.12, 20), tipy = r.y + r.h + Math.min(r.h * 0.4, 36);
			x.moveTo(r.x + rad, r.y); x.arcTo(r.x + r.w, r.y, r.x + r.w, r.y + r.h, rad); x.arcTo(r.x + r.w, r.y + r.h, tx1, r.y + r.h, rad); x.lineTo(tx1, r.y + r.h); x.lineTo(tipx, tipy); x.lineTo(tx0, r.y + r.h); x.arcTo(r.x, r.y + r.h, r.x, r.y, rad); x.arcTo(r.x, r.y, r.x + r.w, r.y, rad); x.closePath();
		} else if (kind === "badge") { var br = Math.max(3, o.badge / 2); x.arc(a.x, a.y, br, 0, 6.2832); }
		else x.rect(r.x, r.y, r.w, r.h);
		if (kind === "highlight") { x.fillStyle = fg; x.fill(); return; }
		if (kind === "badge") { x.fillStyle = fg; x.fill(); if (o.stroke) { x.strokeStyle = bg; x.lineWidth = Math.max(2, o.badge / 12); x.stroke(); } x.shadowColor = "transparent"; x.fillStyle = contrast(fg); x.font = "bold " + Math.round(o.badge * 0.55) + "px Arial, Helvetica, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(String(o.next), a.x, a.y + o.badge * 0.04); return; }
		if (o.fill) { x.fillStyle = bg; x.fill(); x.shadowColor = "transparent"; }
		if (o.stroke) { x.strokeStyle = fg; x.stroke(); }
	}
	function shapePad(kind, o) { return Math.ceil(o.width + (o.shadow ? 16 : 0) + (kind === "arrow" ? Math.max(12, o.width * 4.5) : 0) + (kind === "callout" ? 60 : 0) + 4); }
	function shapeBox(kind, a, b, o, sq) {
		var r = norm(a, b, sq), p = shapePad(kind, o);
		if (kind === "line" || kind === "arrow") { var ex = sq ? r.x1 : b.x, ey = sq ? r.y1 : b.y; r = { x: Math.min(a.x, ex), y: Math.min(a.y, ey), w: Math.abs(ex - a.x), h: Math.abs(ey - a.y) }; }
		if (kind === "badge") { var br = Math.max(3, o.badge / 2); r = { x: a.x - br, y: a.y - br, w: br * 2, h: br * 2 }; }
		return { x: Math.floor(r.x - p), y: Math.floor(r.y - p), w: Math.ceil(r.w + p * 2), h: Math.ceil(r.h + p * 2) };
	}
	var sh = null;
	var KINDS = [["rect", "Rectangle"], ["round", "Rounded box"], ["ellipse", "Ellipse"], ["line", "Line"], ["arrow", "Arrow"], ["callout", "Callout bubble"], ["badge", "Step number"], ["highlight", "Highlight"], ["redact", "Blur / hide area"]];
	var KNAMES = {}; KINDS.forEach(function (k) { KNAMES[k[0]] = k[1]; });
	PE.defTool({ id: "shape", name: "Shapes & Annotations", key: "u", icon: "▭", opts: { kind: "rect", fill: false, stroke: true, width: 6, radius: 12, opacity: 100, newLayer: true, shadow: false, badge: 56, next: 1, redact: "pixelate", amount: 14 },
		ui: [{ type: "note", when: function () { return !!shapeTarget(); }, label: "✎ Editing the selected shape: changes apply to it. Drag on the picture to draw a new one." }, { k: "kind", label: "Shape", type: "select", options: KINDS }, { k: "fgc", label: "Colour", type: "color", hideFor: ["redact"], help: "The outline, line, arrow, highlight and step-number colour (the same as the foreground colour in the Colour panel)." }, { k: "bgc", label: "Fill colour", type: "color", showFor: ["rect", "round", "ellipse", "callout", "badge"], help: "The fill colour of boxes and bubbles, and the ring of a step number (the same as the background colour in the Colour panel)." }, { k: "stroke", label: "Outline", type: "check", hideFor: ["line", "arrow", "badge", "highlight", "redact"] }, { k: "fill", label: "Fill (background colour)", type: "check", hideFor: ["line", "arrow", "badge", "highlight", "redact"] }, { k: "width", label: "Line width", type: "range", min: 1, max: 80, step: 1, unit: "px", hideFor: ["badge", "highlight", "redact"] }, { k: "radius", label: "Corner radius", type: "range", min: 0, max: 120, step: 1, unit: "px", showFor: ["round", "callout"] },
			{ k: "badge", label: "Badge size", type: "range", log: true, min: 6, max: 1000, step: 1, unit: "px", showFor: ["badge"] }, { k: "next", label: "Next number", type: "number", showFor: ["badge"] },
			{ k: "redact", label: "Hide with", type: "seg", options: [["pixelate", "Pixelate"], ["blur", "Blur"], ["solid", "Solid"]], showFor: ["redact"] }, { k: "amount", label: "Strength", type: "range", log: true, min: 2, max: 300, step: 1, showFor: ["redact"] },
			{ k: "opacity", label: "Opacity", type: "range", min: 5, max: 100, step: 1, unit: "%", hideFor: ["redact"] }, { k: "shadow", label: "Drop shadow", type: "check", hideFor: ["redact", "highlight"] }, { k: "newLayer", label: "On a new layer", type: "check", hideFor: ["redact"] }],
		hint: "Drag to draw (Shift = square / straight). Outline uses the foreground colour, fill uses the background colour. Step numbers: just click. Each lands on its own layer so you can move or delete it.",
		optsTarget: function () { var L = shapeTarget(); return L ? L.shape.o : null; },
		optGet: function (k) { var L = shapeTarget(); if (k === "fgc") return L ? L.shape.fg : PE.fg; if (k === "bgc") return L ? L.shape.bg : PE.bg; if (!L) return undefined; if (k === "kind") return L.shape.kind; if (k === "opacity") return Math.round(L.opacity * 100); if (k === "newLayer") return PE.opt.shape.newLayer; return L.shape.o[k] !== undefined ? L.shape.o[k] : undefined; },
		onopt: function (k, v) { var L = shapeTarget(); if (!L) return; var s = L.shape; delete s.o.kind; delete s.o.opacity; delete s.o.newLayer; delete s.o.fgc; delete s.o.bgc;
			if (k === "kind") { if (v === "redact" || (v === "badge") !== (s.kind === "badge")) { PE.toast(v === "redact" ? "Blur / hide area makes a new layer: drag on the picture" : "Draw a new step number by clicking on the picture"); return; } s.kind = v; L.name = KNAMES[v]; if (v === "highlight") L.blend = "multiply"; else if (L.blend === "multiply") L.blend = "normal"; PE.emit("layers"); }
			else if (k === "opacity") { L.opacity = v / 100; PE.invalidate(); PE.later("shape", function () { PE.commit("Shape opacity"); }, 500); return; }
			else if (k === "fgc") s.fg = v; else if (k === "bgc") s.bg = v; else if (k === "newLayer") return;
			PE.shapeRender(L); PE.later("shape", function () { PE.commit("Edit shape"); }, 500); },
		down: function (e) { var o = PE.opt.shape; sh = { a: e, b: e, sq: false }; if (o.kind === "badge") { sh.b = e; } },
		move: function (e) { if (sh) { sh.b = e; sh.sq = e.shift; PE.invalidateOverlay(); } },
		up: function (e) {
			var s = sh; sh = null; if (!s) return; var o = PE.opt.shape, kind = o.kind, a = s.a, b = s.b;
			if (kind !== "badge" && Math.hypot(b.x - a.x, b.y - a.y) < 3) { var hit = PE.layerAt(a.x, a.y); if (hit && hit.shape && hit.id !== PE.doc.activeId) { PE.setActive(hit.id); PE.toast("Selected \u201c" + hit.name + "\u201d: change its settings in the bar above"); } return; }
			var box = shapeBox(kind, a, b, o, s.sq);
			if (kind === "redact") { redact(box, norm(a, b, s.sq), o); return; }
			var c = mk(box.w, box.h), x = c.getContext("2d"); x.translate(-box.x, -box.y); drawShape(x, kind, a, b, o, s.sq); x.setTransform(1, 0, 0, 1, 0, 0);
			var op = o.opacity / 100;
			if (PE.sel) PE.restrictToSel(x, box.x, box.y, box.w, box.h);
			if (o.newLayer || !PE.active()) { var L = PE.makeLayer({ canvas: c, x: box.x, y: box.y, name: KNAMES[kind] }); L.opacity = op; if (kind === "highlight") L.blend = "multiply";
				if (!PE.sel) L.shape = { v: 1, kind: kind, a: { x: a.x - box.x, y: a.y - box.y }, b: { x: b.x - box.x, y: b.y - box.y }, sq: !!s.sq, fg: PE.fg, bg: PE.bg, o: { fill: o.fill, stroke: o.stroke, width: o.width, radius: o.radius, shadow: o.shadow, badge: o.badge, next: o.next } };   // kept so the shape can be changed later (line width, colours, corners ...)
				PE.addLayer(L); PE.commit("Add " + KNAMES[kind].toLowerCase()); }
			else { var A = PE.active(); if (!PE.prepare(A)) return; PE.paintInto(A, c, box.x, box.y, { alpha: op }); PE.commit(KNAMES[kind]); }
			if (kind === "badge") { PE.opt.shape.next++; PE.emit("opts", "shape"); }
		},
		overlay: function (x) {
			if (!sh) return; var o = PE.opt.shape, v = PE.view, kind = o.kind; x.save(); x.setTransform(v.dpr * v.zoom, 0, 0, v.dpr * v.zoom, v.dpr * v.px, v.dpr * v.py); x.globalAlpha = kind === "redact" ? 1 : o.opacity / 100;
			if (kind === "redact") { var r = norm(sh.a, sh.b, sh.sq); x.setLineDash([6 / v.zoom, 5 / v.zoom]); x.lineWidth = 1.5 / v.zoom; x.strokeStyle = "#ff3d3d"; x.fillStyle = "rgba(255,61,61,0.15)"; x.fillRect(r.x, r.y, r.w, r.h); x.strokeRect(r.x, r.y, r.w, r.h); }
			else drawShape(x, kind, sh.a, sh.b, o, sh.sq); x.restore();
		}, cancel: function () { sh = null; } });
	/* the shape being edited: the active layer, when it still remembers how it was drawn */
	function shapeTarget() { var L = PE.doc && PE.active(); return L && L.shape && !L.locked ? L : null; }
	PE.shapeTarget = shapeTarget;
	/* redraw a shape layer from its settings, keeping it where it is on the picture (also when it was moved, scaled or turned) */
	PE.shapeRender = function (L) {
		var s = L.shape; if (!s) return; if (s.kind === "redact") { PE.redactRender(L); return; } var o = s.o, box = shapeBox(s.kind, s.a, s.b, o, s.sq), c = mk(Math.max(1, box.w), Math.max(1, box.h)), x = c.getContext("2d");
		x.translate(-box.x, -box.y); drawShape(x, s.kind, s.a, s.b, o, s.sq, s.fg, s.bg);
		var ow = L.canvas.width, oh = L.canvas.height, dx = (box.x + box.w / 2 - ow / 2) * L.sx, dy = (box.y + box.h / 2 - oh / 2) * L.sy, cs = Math.cos(L.rot), sn = Math.sin(L.rot);
		L.cx += cs * dx - sn * dy; L.cy += sn * dx + cs * dy;
		if (L.mask) { var m = mk(c.width, c.height), mx = m.getContext("2d"); mx.fillStyle = "#fff"; mx.fillRect(0, 0, m.width, m.height); mx.drawImage(L.mask, -box.x, -box.y); L.mask = m; }
		if (L.crop) L.crop = P.shiftCrop(L.crop, -box.x, -box.y, c.width, c.height);
		s.a = { x: s.a.x - box.x, y: s.a.y - box.y }; s.b = { x: s.b.x - box.x, y: s.b.y - box.y };
		L.canvas = c; L.rev++; PE.invalidate(); PE.invalidateOverlay();
	};
	PE.on("opts", function (id) { if (id !== "shape") return; var o = PE.opt.shape; if (shapeTarget()) { o.fgc = o.bgc = null; return; } if (o.fgc && o.fgc !== PE.fg) PE.setFg(o.fgc); if (o.bgc && o.bgc !== PE.bg) PE.setBg(o.bgc); o.fgc = o.bgc = null; });
	/* Blur / hide part of the picture (the "redact" shape kind and the Blur / Hide Area tool): the area is copied from the merged picture, blurred,
	   pixelated or covered, and put on its own layer on top. The layer remembers how it was made (L.shape kind "redact"), so choosing another style
	   or strength while it is selected redraws it from what is under it now. */
	function redactName(m) { return m === "solid" ? "Hidden area" : m === "blur" ? "Blurred area" : "Pixelated area"; }
	function redactPaint(x, w, h, o, color) {
		if (o.redact === "solid") { x.fillStyle = color || PE.fg; x.fillRect(0, 0, w, h); return; }
		var id = x.getImageData(0, 0, w, h); if (o.redact === "blur") { P.gaussianBlur(id.data, w, h, o.amount); P.gaussianBlur(id.data, w, h, o.amount); } else P.pixelate(id.data, w, h, Math.max(2, o.amount)); x.putImageData(id, 0, 0);
	}
	function redact(box, r, o, color) {
		var x0 = Math.max(0, Math.floor(r.x)), y0 = Math.max(0, Math.floor(r.y)), x1 = Math.min(PE.doc.w, Math.ceil(r.x + r.w)), y1 = Math.min(PE.doc.h, Math.ceil(r.y + r.h)), w = x1 - x0, h = y1 - y0; if (w < 2 || h < 2) return null;
		var flat = PE.flatten(), c = mk(w, h), x = c.getContext("2d"); x.drawImage(flat, x0, y0, w, h, 0, 0, w, h);
		color = color || PE.fg; redactPaint(x, w, h, o, color);
		var masked = !!PE.sel; if (masked) PE.restrictToSel(x, x0, y0, w, h);
		var L = PE.makeLayer({ canvas: c, x: x0, y: y0, name: redactName(o.redact) });
		if (!masked) L.shape = { v: 1, kind: "redact", a: { x: 0, y: 0 }, b: { x: w, y: h }, sq: false, fg: color, bg: PE.bg, o: { redact: o.redact, amount: o.amount } };
		PE.addLayer(L, PE.doc.layers.length); PE.setActive && PE.setActive(L.id); PE.commit(o.redact === "solid" ? "Hide area" : o.redact === "blur" ? "Blur area" : "Pixelate area"); return L;
	}
	/* redraw a blur / hide layer where it sits now (after a style or strength change, or after it was moved) */
	PE.redactRender = function (L) {
		var s = L.shape; if (!s || s.kind !== "redact") return; var w = L.canvas.width, h = L.canvas.height;
		if (L.rot || Math.abs(L.sx - 1) > 1e-6 || Math.abs(L.sy - 1) > 1e-6) { PE.bake(L); if (!L.canvas) return; w = L.canvas.width; h = L.canvas.height; L.shape = s; }
		var og = PE.origin ? PE.origin(L) : { x: L.cx - w / 2, y: L.cy - h / 2 }, x0 = Math.round(og.x), y0 = Math.round(og.y);
		var vis = L.visible; L.visible = false; var flat; try { flat = PE.flatten(); } finally { L.visible = vis; }
		var c = mk(w, h), x = c.getContext("2d"); x.drawImage(flat, -x0, -y0); redactPaint(x, w, h, s.o, s.fg);
		L.canvas = c; L.name = redactName(s.o.redact); L.rev++; PE.invalidate(); PE.emit("layers");
	};
	var bh = null;
	PE.defTool({ id: "blur", name: "Blur / Hide Area", key: "p", icon: "▦", opts: { redact: "blur", amount: 24, color: "#000000" },
		ui: [{ type: "note", when: function () { return !!blurTarget(); }, label: "✎ Changing the selected blurred area. Drag on the picture to blur another part." },
			{ k: "redact", label: "Hide with", type: "seg", options: [["blur", "Blur"], ["pixelate", "Pixelate"], ["solid", "Solid colour"]], help: "Blur makes text unreadable but soft. Pixelate turns it into big squares (mosaic). Solid colour covers it completely: the safest for passwords, addresses and other private details." },
			{ k: "amount", label: "Strength", type: "range", log: true, min: 2, max: 300, step: 1, hideFor: ["solid"], help: "How strongly the area is blurred or how big the squares are. If you can still read the text, turn it up." },
			{ k: "color", label: "Colour", type: "color", showFor: ["solid"] }],
		hint: "Drag a box over the text or face you want to hide: it is blurred at once (Ctrl+Z undoes it). Each area is its own layer: click it later to change the style or strength, drag it with the Move tool, or delete it.",
		optsTarget: function () { var L = blurTarget(); return L ? L.shape.o : null; },
		optGet: function (k) { var L = blurTarget(); if (k === "kind") return L ? L.shape.o.redact : PE.opt.blur.redact; if (!L) return undefined; if (k === "color") return L.shape.fg; return L.shape.o[k]; },
		onopt: function (k, v) { var L = blurTarget(); if (!L) return; delete L.shape.o.color; delete L.shape.o.kind; if (k === "color") L.shape.fg = v; PE.redactRender(L); PE.later("blur", function () { PE.commit("Change blurred area"); }, 500); },
		down: function (e) { bh = { a: e, b: e, sq: false }; },
		move: function (e) { if (bh) { bh.b = e; bh.sq = e.shift; PE.invalidateOverlay(); } },
		up: function (e) {
			var s = bh; bh = null; if (!s) return; var a = s.a, b = s.b;
			if (Math.hypot(b.x - a.x, b.y - a.y) < 4) { var hit = PE.layerAt(a.x, a.y); if (hit && hit.shape && hit.shape.kind === "redact") { PE.setActive(hit.id); PE.emit("opts", "blur"); PE.toast("Selected \u201c" + hit.name + "\u201d: change the style or strength in the bar above"); } else PE.toast("Drag a box over the part you want to blur"); return; }
			var o = PE.opt.blur, r = norm(a, b, s.sq), L = redact(null, r, { redact: o.redact, amount: o.amount }, o.color);
			if (L) PE.emit("opts", "blur");
		},
		overlay: function (x) {
			var v = PE.view; x.save(); x.setTransform(v.dpr * v.zoom, 0, 0, v.dpr * v.zoom, v.dpr * v.px, v.dpr * v.py);
			var T = blurTarget(); if (T && !bh) { var og = PE.origin ? PE.origin(T) : { x: T.cx - T.canvas.width / 2, y: T.cy - T.canvas.height / 2 }; x.setLineDash([5 / v.zoom, 4 / v.zoom]); x.lineWidth = 1.5 / v.zoom; x.strokeStyle = "#7c3aed"; x.strokeRect(og.x, og.y, T.canvas.width * T.sx, T.canvas.height * T.sy); }
			if (bh) { var r = norm(bh.a, bh.b, bh.sq); x.setLineDash([6 / v.zoom, 5 / v.zoom]); x.lineWidth = 1.5 / v.zoom; x.strokeStyle = "#ff3d3d"; x.fillStyle = "rgba(255,61,61,0.15)"; x.fillRect(r.x, r.y, r.w, r.h); x.strokeRect(r.x, r.y, r.w, r.h); }
			x.restore();
		}, cancel: function () { bh = null; } });
	function blurTarget() { var L = PE.doc && PE.active(); return L && L.shape && L.shape.kind === "redact" && !L.locked ? L : null; }
	PE.blurTarget = blurTarget;
	/* open the blur tool from a menu / button / the Simple rail, with a word of help */
	PE.startBlur = function (mode) { if (mode) PE.opt.blur.redact = mode; PE.setTool("blur"); PE.emit("opts", "blur"); if (!PE.doc) { PE.toast("Open a picture first, then drag a box over the part to blur"); return; } if (PE.sel && PE.selBounds()) { blurSelection(); return; } PE.toast("Drag a box over the text or face you want to hide"); };
	function blurSelection() { var b = PE.selBounds(), o = PE.opt.blur; redact(null, b, { redact: o.redact, amount: o.amount }, o.color); }
})();

/* MES Photo Editor dialogs: modal + form helpers, adjustments and filters with live preview (levels, curves, ...), image / canvas size, new document, export. */
(function () {
	"use strict";
	var PE = window.PE, P = window.MESPixel, I = window.MESImg, mk = PE.mk;
	function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
	function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	PE.el = el; PE.esc = esc;

	/* ---------- "?" help buttons: a small round button that opens a short explanation next to it ---------- */
	var helpEl = null;
	function closeHelp2() { if (helpEl) { helpEl.remove(); helpEl = null; } }
	PE.helpBtn = function (title, text) {
		var b = el("button", "pe-qh", "?"); b.type = "button"; b.title = text.replace(/<[^>]+>/g, "").slice(0, 160); b.setAttribute("aria-label", "What is " + title + "?");
		b.addEventListener("click", function (e) {
			e.preventDefault(); e.stopPropagation(); var same = helpEl && helpEl._b === b; closeHelp2(); if (same) return;
			var root = PE.els.root || document.body, h = el("div", "pe-qpop"), r = b.getBoundingClientRect(), rr = root.getBoundingClientRect();
			h.innerHTML = "<b>" + esc(title) + "</b><div>" + text + "</div>"; h._b = b; root.appendChild(h); helpEl = h;
			var x = Math.min(Math.max(4, r.left - rr.left - 10), rr.width - h.offsetWidth - 6), y = r.bottom - rr.top + 6; if (y + h.offsetHeight > rr.height - 4) y = Math.max(4, r.top - rr.top - h.offsetHeight - 6); h.style.left = x + "px"; h.style.top = y + "px";
		});
		return b;
	};
	document.addEventListener("mousedown", function (e) { if (helpEl && !(e.target.closest && (e.target.closest(".pe-qpop") || e.target.closest(".pe-qh")))) closeHelp2(); }, true);
	document.addEventListener("keydown", function (e) { if (e.key === "Escape" && helpEl) { closeHelp2(); e.stopPropagation(); } }, true);

	/* ---------- modal ----------
	   Every dialog can be dragged by its title bar (it stays inside the editor) and remembers where it was put for the rest of the session (per kind of
	   dialog: o.key, else its class / title). o.float = a floating window: no dark backdrop, the picture stays usable (zoom, pan, pick) and it turns
	   see-through while one of its sliders is dragged; o.clear = no dark backdrop but clicks outside do nothing (live-preview adjustments). On a phone
	   every dialog is a bottom sheet. */
	var openModal = null, dlgPos = {};
	function isPhone() { return window.matchMedia && window.matchMedia("(max-width: 640px)").matches; }
	PE.modal = function (o) {
		if (openModal) openModal.close(true);
		var back = el("div", "pe-modal" + (o.float ? " pe-modal--float" : "") + (o.clear ? " pe-modal--clear" : "")), box = el("div", "pe-dlg" + (o.wide ? " pe-dlg--wide" : "") + (o.cls ? " " + o.cls : "") + (o.float ? " pe-dlg--float" : "")), head = el("div", "pe-dlg-h"), body = el("div", "pe-dlg-b"), foot = el("div", "pe-dlg-f");
		box.setAttribute("role", "dialog"); box.setAttribute("aria-label", o.title);
		head.innerHTML = "<b>" + esc(o.title) + "</b>"; head.title = "Drag to move this window"; var x = el("button", "pe-x", "✕"); x.type = "button"; x.setAttribute("aria-label", "Close"); head.appendChild(x);
		body.appendChild(o.body); (o.buttons || []).forEach(function (b) { var bt = el("button", "pe-btn" + (b.primary ? " pe-btn--primary" : ""), esc(b.label)); bt.type = "button"; if (b.title) bt.title = b.title; bt.addEventListener("click", function () { b.act(m); }); foot.appendChild(bt); b.el = bt; });
		box.appendChild(head); box.appendChild(body); if (o.buttons) box.appendChild(foot); back.appendChild(box); (PE.els.root || document.body).appendChild(back);
		var key = o.key || (o.cls ? o.cls.split(" ")[0] : String(o.title).split(":")[0]);
		function clampBox() {
			if (!box.classList.contains("is-placed") || isPhone()) return; var bw = back.clientWidth, bh = back.clientHeight, w = box.offsetWidth, h = box.offsetHeight;
			var l = P.clamp(parseFloat(box.style.left) || 0, 0, Math.max(0, bw - w)), t = P.clamp(parseFloat(box.style.top) || 0, 0, Math.max(0, bh - h));
			box.style.left = l + "px"; box.style.top = t + "px";
		}
		/* the left or the right edge of the editor, whichever covers less of o.avoid (a viewport rectangle: the layer being styled) */
		function sideFor() {
			var bw0 = back.clientWidth, w = box.offsetWidth, right = Math.max(8, bw0 - w - 16), left = 16, a = o.avoid; if (!a) return right;
			var br = back.getBoundingClientRect(), cover = function (x0) { return Math.max(0, Math.min(x0 + w, a.right - br.left) - Math.max(x0, a.left - br.left)); };
			return cover(left) < cover(right) ? left : right;
		}
		function placeAt(l, t) { box.classList.add("is-placed"); box.style.left = l + "px"; box.style.top = t + "px"; clampBox(); }
		if (!isPhone()) {
			if (dlgPos[key]) placeAt(dlgPos[key].x, dlgPos[key].y);
			else if (o.float) placeAt(sideFor(), 16);   // out of the way: beside what is being edited, so the picture stays in view
		}
		head.addEventListener("pointerdown", function (e) {
			if (e.button > 0 || e.target.closest("button") || isPhone()) return; e.preventDefault();
			var br = back.getBoundingClientRect(), r = box.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top; placeAt(r.left - br.left, r.top - br.top); box.classList.add("is-dragging");
			try { head.setPointerCapture(e.pointerId); } catch (er) {}
			var mv = function (ev) { box.style.left = (ev.clientX - br.left - dx) + "px"; box.style.top = (ev.clientY - br.top - dy) + "px"; clampBox(); },
				up = function () { head.removeEventListener("pointermove", mv); head.removeEventListener("pointerup", up); head.removeEventListener("pointercancel", up); box.classList.remove("is-dragging"); dlgPos[key] = { x: parseFloat(box.style.left) || 0, y: parseFloat(box.style.top) || 0 }; };
			head.addEventListener("pointermove", mv); head.addEventListener("pointerup", up); head.addEventListener("pointercancel", up);
		});
		head.addEventListener("dblclick", function (e) { if (e.target.closest("button")) return; delete dlgPos[key]; box.classList.remove("is-placed"); box.style.left = box.style.top = ""; if (o.float && !isPhone()) placeAt(sideFor(), 16); });
		// see-through while a slider is dragged, so the picture under the window shows what the slider does
		var peekOff = function () { box.classList.remove("pe-dlg--peek"); document.removeEventListener("pointerup", peekOff, true); document.removeEventListener("pointercancel", peekOff, true); };
		if (o.float || o.clear) body.addEventListener("pointerdown", function (e) { if (e.target.tagName === "INPUT" && e.target.type === "range") { box.classList.add("pe-dlg--peek"); document.addEventListener("pointerup", peekOff, true); document.addEventListener("pointercancel", peekOff, true); } });
		var onResize = function () { clampBox(); }; window.addEventListener("resize", onResize);
		var m = { el: box, body: body, float: !!o.float, close: function (silent) { if (openModal !== m) return; openModal = null; back.remove(); PE.invalidateOverlay && PE.invalidateOverlay(); window.removeEventListener("resize", onResize); document.removeEventListener("keydown", keyH, true); if (o.onClose) o.onClose(silent); } };
		function keyH(e) {
			if (o.float && !box.contains(e.target) && e.key !== "Escape") return;   // a floating window only takes Enter while you are in it
			if (e.key === "Escape") { if (e.target.closest && e.target.closest(".pe-cpop")) return; e.stopPropagation(); m.close(); } else if (e.key === "Enter" && e.target.tagName !== "TEXTAREA" && e.target.tagName !== "BUTTON" && o.buttons) { var p = o.buttons.filter(function (b) { return b.primary; })[0]; if (p) { e.preventDefault(); e.stopPropagation(); p.act(m); } }
		}
		document.addEventListener("keydown", keyH, true); x.addEventListener("click", function () { m.close(); }); back.addEventListener("mousedown", function (e) { if (e.target === back && !o.sticky && !o.clear && !o.float) m.close(); });
		openModal = m; PE.invalidateOverlay && PE.invalidateOverlay(); var f = body.querySelector("input,select,button"); if (f && !o.noFocus) setTimeout(function () { f.focus(); }, 30); return m;
	};
	PE.modalOpen = function () { return !!openModal; };
	/* round 12: painting, erasing, fills, filters or Delete on a TEXT layer: ask, instead of quietly turning it into a picture (its words could no longer be
	 * edited, and a subscriber found a text layer that "no longer responds as a text layer") */
	PE.askRasterize = function (L) {
		if (!L || L.type !== "text") return; var w = el("div");
		w.innerHTML = "<p style=\"margin:0 0 .6em\"><b>" + esc(L.name || "This layer") + "</b> is a text layer, so its words, font and size can still be changed.</p>" +
			"<p style=\"margin:0 0 .6em\">Painting, erasing, filling, filters and Delete only work on picture layers. To keep the text editable, paint on a new layer above it. " +
			"Turning the text into a picture (rasterize) can be undone with Undo, but after that the words can no longer be edited.</p>";
		PE.modal({ title: "This is a text layer", body: w, buttons: [
			{ label: "Cancel", act: function (m) { m.close(); } },
			{ label: "Turn it into a picture", title: "Rasterize: the words become pixels and can no longer be edited (Undo brings the text back)", act: function (m) { m.close(); if (L.type !== "text") return; PE.rasterize(L); PE.emit("layers"); PE.commit("Rasterize text"); PE.toast("\u201c" + (L.name || "Layer") + "\u201d is a picture layer now: do it again. Undo (Ctrl+Z) brings the text back.", 5000); } },
			{ label: "Paint on a new layer", primary: true, title: "Adds an empty layer above the text and selects it; the text stays editable", act: function (m) { m.close(); PE.setActive(L.id); PE.newRasterLayer(); PE.toast("New empty layer added above the text: paint on it. The text layer stays editable.", 4500); } }] });
	};
	/* params: [{k,label,type:range|check|select|color|number|seg,min,max,step,val,unit,options}] -> {el,get()} */
	PE.form = function (params, onChange) {
		var root = el("div", "pe-form"), inputs = {};
		params.forEach(function (p) {
			var row = el("label", "pe-row"), lab = el("span", "pe-row-l", esc(p.label)); row.appendChild(lab); if (p.help) lab.appendChild(PE.helpBtn(p.label, p.help)); var inp, out;
			if (p.type === "check") { inp = el("input"); inp.type = "checkbox"; inp.checked = !!p.val; row.className += " pe-row--check"; }
			else if (p.type === "select") { inp = el("select"); var addOpt = function (par, o) { var op = el("option", null, esc(o[1])); op.value = o[0]; par.appendChild(op); }; p.options.forEach(function (o) { if (o && o.group) { var og = document.createElement("optgroup"); og.label = o.group; o.options.forEach(function (q) { addOpt(og, q); }); inp.appendChild(og); } else addOpt(inp, o); }); inp.value = p.val; }
			else if (p.type === "color") { inp = el("input"); inp.type = "color"; inp.value = p.val; }
			else if (p.type === "seg") { inp = el("div", "pe-seg"); p.options.forEach(function (o) { var b = el("button", null, esc(o[1])); b.type = "button"; b.dataset.v = o[0]; b.addEventListener("click", function () { inp.value = o[0]; sync(); onChange && onChange(); }); inp.appendChild(b); }); inp.value = p.val; var sync = function () { Array.prototype.forEach.call(inp.children, function (b) { b.setAttribute("aria-pressed", b.dataset.v === String(inp.value) ? "true" : "false"); }); }; sync(); }
			else if (p.type === "text") { inp = el("input"); inp.type = "text"; inp.value = p.val == null ? "" : p.val; }
			else if (p.type === "number") { inp = el("input"); inp.type = "number"; inp.value = p.val; if (p.min != null) inp.min = p.min; if (p.max != null) inp.max = p.max; if (p.step != null) inp.step = p.step; }
			else { inp = el("input"); inp.type = "range"; inp.min = p.min; inp.max = p.max; inp.step = p.step || 1; inp.value = p.val; out = el("input", "pe-num"); out.type = "number"; out.min = p.min; out.max = p.max; out.step = p.step || 1; out.value = p.val; inp.addEventListener("input", function () { out.value = inp.value; onChange && onChange(); }); out.addEventListener("input", function () { if (out.value !== "") { inp.value = out.value; onChange && onChange(); } }); }
			if (p.type !== "range") { inp.addEventListener("input", function () { onChange && onChange(); }); inp.addEventListener("change", function () { onChange && onChange(); }); }
			row.appendChild(inp); if (out) { row.appendChild(out); } if (p.unit && out) { row.appendChild(el("span", "pe-unit", esc(p.unit))); }
			inputs[p.k] = { inp: inp, p: p, out: out }; root.appendChild(row);
		});
		return { el: root, inputs: inputs, get: function () { var r = {}; params.forEach(function (p) { var i = inputs[p.k].inp; r[p.k] = p.type === "check" ? i.checked : (p.type === "range" || p.type === "number") ? parseFloat(i.value) : i.value; }); return r; },
			set: function (k, v) { var i = inputs[k]; if (!i) return; if (i.p.type === "check") i.inp.checked = v; else i.inp.value = v; if (i.out) i.out.value = v; if (i.p.type === "seg") Array.prototype.forEach.call(i.inp.children, function (b) { b.setAttribute("aria-pressed", b.dataset.v === String(v) ? "true" : "false"); }); } };
	};

	/* ---------- live-preview engine for adjustments / filters ---------- */
	function maskProxy(L, pw, ph) {
		if (!PE.sel) return null; var o = PE.origin(L), c = PE.tmp("pmask", L.canvas.width, L.canvas.height); c.getContext("2d").drawImage(PE.sel.c, -o.x, -o.y);
		var s = PE.tmp("pmask2", pw, ph), sx = s.getContext("2d"); sx.drawImage(c, 0, 0, pw, ph); var d = sx.getImageData(0, 0, pw, ph).data, m = new Uint8Array(pw * ph); for (var i = 0; i < m.length; i++) m[i] = d[i * 4 + 3]; return m;
	}
	/* run(data, w, h, scale) mutates RGBA data; returns controller {update(), apply(label), cancel()} */
	function previewer(run, scaleKeysFn) {
		var L = PE.active(); if (!PE.prepare(L, false, true)) return null;
		var w = L.canvas.width, h = L.canvas.height, sc = Math.min(1, 1100 / Math.max(w, h)), pw = Math.max(1, Math.round(w * sc)), ph = Math.max(1, Math.round(h * sc)), base = mk(pw, ph);
		base.getContext("2d").drawImage(L.canvas, 0, 0, pw, ph); var baseData = base.getContext("2d").getImageData(0, 0, pw, ph), mask = maskProxy(L, pw, ph), out = mk(pw, ph), timer = 0;
		function render() { timer = 0; var id = new ImageData(new Uint8ClampedArray(baseData.data), pw, ph); run(id.data, pw, ph, sc); if (mask) P.blendByMask(baseData.data, id.data, mask); out.getContext("2d").putImageData(id, 0, 0); L.preview = out; PE.invalidate(); }
		render();
		var touched = false;
		return { touched: function () { return touched; }, update: function () { touched = true; if (!timer) timer = setTimeout(render, 25); }, apply: function (label) { clearTimeout(timer); L.preview = null; PE.applyPixels(L, function (d, W, H) { run(d, W, H, 1); }, label); }, cancel: function () { clearTimeout(timer); L.preview = null; PE.invalidate(); }, L: L };
	}
	/* round 12: a preview window closed any other way than its Cancel button (the ✕, Esc, a click beside it, another window opening) keeps what it shows,
	 * as one undo step, once something in it was changed; untouched it just closes. Cancel puts the picture back. (Same as the Layer style window.) */
	function keepOnClose(pv, st, apply) { return function () { if (st.done) return; st.done = true; if (!st.cancel && pv.touched()) apply(); else pv.cancel(); }; }
	function cancelBtn(st) { return { label: "Cancel", title: "Close without changing the picture", act: function (m) { st.cancel = true; m.close(); } }; }
	function adjustDialog(def) {
		if (!PE.doc || !PE.active()) { PE.toast("Open an image first"); return; }
		if (!def.params || !def.params.length) { PE.applyPixels(PE.active(), function (d, w, h) { def.fn(d, w, h, {}, 1); }, def.title); return; }
		var f, pv, saved = PE.savedParams[def.id] || {}; def.params.forEach(function (p) { if (saved[p.k] != null) p.val = saved[p.k]; });
		var wrap = el("div"); f = PE.form(def.params, function () { pv && pv.update(); }); wrap.appendChild(f.el);
		var scaleKeys = def.scaleKeys || [];
		pv = previewer(function (d, w, h, sc) { var p = f.get(); scaleKeys.forEach(function (k) { p[k] *= sc; }); def.fn(d, w, h, p, sc); });
		if (!pv) return;
		var st = {}, go = function () { PE.savedParams[def.id] = f.get(); pv.apply(def.title); };
		PE.modal({ title: def.title, body: wrap, noFocus: true, clear: true, onClose: keepOnClose(pv, st, go), buttons: [
			{ label: "Reset", act: function () { def.params.forEach(function (p) { f.set(p.k, p.def != null ? p.def : p.val); }); pv.update(); } }].concat((def.buttons || []).map(function (b) { return { label: b.label, title: b.title, act: function () { b.act(f.get()); } }; }), [cancelBtn(st),
			{ label: "Apply", primary: true, act: function (m) { st.done = true; go(); m.close(); } }]) });
	}
	PE.savedParams = {};
	/* Camtasia-style "Remove a colour": the colour comes from the last magic-wand click when there is one */
	PE.removeColorDialog = function (hex) { var def = PE.ADJUST.filter(function (x) { return x.id === "keycolor"; })[0]; if (!def) return; if (hex) { PE.savedParams.keycolor = Object.assign({}, PE.savedParams.keycolor || {}, { c: hex }); } if (PE.sel && PE.toolId === "wand") { PE.selClear ? PE.selClear() : (PE.sel = null); PE.invalidateOverlay(); } adjustDialog(def); };
	PE.adjustDialog = adjustDialog;

	function P2(k, label, min, max, val, step, unit) { return { k: k, label: label, type: "range", min: min, max: max, val: val, def: val, step: step || 1, unit: unit }; }
	PE.ADJUST = [
		{ id: "bc", title: "Brightness / Contrast", params: [P2("b", "Brightness", -100, 100, 0), P2("c", "Contrast", -100, 100, 0)], fn: function (d, w, h, p) { P.brightnessContrast(d, p.b, p.c); } },
		{ id: "levels", title: "Levels…", custom: "levels" }, { id: "curves", title: "Curves…", custom: "curves" },
		{ id: "exposure", title: "Exposure", params: [P2("ev", "Exposure (stops)", -3, 3, 0, 0.05), P2("off", "Offset", -0.5, 0.5, 0, 0.01), P2("g", "Gamma", 0.2, 3, 1, 0.01)], fn: function (d, w, h, p) { P.exposure(d, p.ev, p.off, p.g); } },
		{ id: "hs", title: "Hue / Saturation / Lightness", params: [P2("h", "Hue", -180, 180, 0, 1, "°"), P2("s", "Saturation", -100, 100, 0), P2("l", "Lightness", -100, 100, 0)], fn: function (d, w, h, p) { P.hueSat(d, p.h, p.s, p.l); } },
		{ id: "vibrance", title: "Vibrance", params: [P2("v", "Vibrance", -100, 100, 40)], fn: function (d, w, h, p) { P.vibrance(d, p.v); } },
		{ id: "temp", title: "Temperature / Tint", params: [P2("t", "Warm ↔ Cool", -100, 100, 0), P2("tint", "Green ↔ Magenta", -100, 100, 0)], fn: function (d, w, h, p) { P.temperature(d, p.t, p.tint); } },
		{ id: "threshold", title: "Threshold (black & white)", params: [P2("t", "Threshold", 1, 255, 128)], fn: function (d, w, h, p) { P.threshold(d, p.t); } },
		{ id: "posterize", title: "Posterize", params: [P2("n", "Levels", 2, 32, 5)], fn: function (d, w, h, p) { P.posterize(d, p.n); } },
		{ id: "invert", title: "Invert colours", params: [], fn: function (d) { P.invert(d); } },
		{ id: "gray", title: "Black & white", params: [], fn: function (d) { P.grayscale(d); } },
		{ id: "sepia", title: "Sepia", params: [], fn: function (d) { P.sepia(d); } },
		{ id: "keycolor", title: "Remove a colour (make it see-through)", params: [{ k: "c", label: "Colour to remove", type: "color", val: "#ffffff", help: "Click the swatch and use its eyedropper to pick the colour from the picture (the white background of a scan, a green screen ...)." }, P2("tol", "Tolerance", 0, 255, 30), P2("soft", "Soft edge", 0, 128, 20), { k: "defringe", label: "Defringe (clean edges)", type: "check", val: true, def: true, help: "Takes the removed colour out of the half see-through edge pixels too, so dark lines on white keep no white halo when you put them on another background." }], fn: function (d, w, h, p) { var c = P.hexToRgb(p.c); for (var i = 0; i < d.length; i += 4) { var df = Math.max(Math.abs(d[i] - c[0]), Math.abs(d[i + 1] - c[1]), Math.abs(d[i + 2] - c[2])); var a = Math.min(1, Math.max(0, (df - p.tol) / (p.soft + 1))); if (a < 1 && p.defringe) { if (a <= 0.004) a = 0; else for (var j = 0; j < 3; j++) d[i + j] = Math.max(0, Math.min(255, (d[i + j] - (1 - a) * c[j]) / a)); } d[i + 3] *= a; } } }
	];
	/* ASCII art (shared /main_js/ascii-art.js = window.MESAscii, loaded once when the page starts) */
	var ASCII_SRC = "/main_js/ascii-art.js?v=1", asciiLoad = null;
	PE.loadAscii = function () {
		if (window.MESAscii) return Promise.resolve(window.MESAscii);
		if (!asciiLoad) asciiLoad = new Promise(function (ok, no) { var s = document.createElement("script"); s.src = ASCII_SRC; s.onload = function () { ok(window.MESAscii); }; s.onerror = function () { asciiLoad = null; no(new Error("load")); }; document.head.appendChild(s); });
		return asciiLoad;
	};
	setTimeout(function () { PE.loadAscii().catch(function () {}); }, 1500);
	var ASCII_PARAMS = [P2("cols", "Letters across", 20, 300, 100, 1), { k: "set", label: "Letters", type: "select", val: "standard", options: [["standard", "Standard  .:-=+*#%@"], ["detailed", "Detailed (70 letters)"], ["blocks", "Blocks ░▒▓█"], ["simple", "Simple .oO@"], ["dots", "Dots ·•●"], ["binary", "Binary 01"]] },
		{ k: "color", label: "Colours", type: "seg", val: "mono", options: [["mono", "One colour"], ["color", "Picture colours"], ["green", "Green screen"], ["amber", "Amber"]] },
		P2("contrast", "Contrast", 0.5, 3, 1, 0.05), { k: "invert", label: "Swap light and dark", type: "check", val: false },
		{ k: "fg", label: "Letter colour (one colour)", type: "color", val: "#ffffff" }, { k: "bg", label: "Background", type: "color", val: "#000000" },
		{ k: "clear", label: "See-through background", type: "check", val: false }, { k: "scan", label: "Scan lines (old screen)", type: "check", val: false }];
	function asciiOpt(p) { return { cols: p.cols, set: p.set, color: p.color, contrast: p.contrast, invert: !!p.invert, fg: p.color === "mono" ? p.fg : null, bg: p.clear ? "rgba(0,0,0,0)" : p.bg, scanlines: !!p.scan }; }
	function asciiFill(d, w, h, p) {
		var A = window.MESAscii; if (!A) return;
		var src = document.createElement("canvas"); src.width = w; src.height = h; src.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(d), w, h), 0, 0);
		var out = document.createElement("canvas"); out.width = w; out.height = h; var x = out.getContext("2d");
		A.render(src, x, asciiOpt(p)); d.set(x.getImageData(0, 0, w, h).data);
	}
	PE.copyAsciiText = function (p) {
		var L = PE.active(); if (!PE.doc || !L || !L.canvas) { PE.toast("Open an image first"); return; }
		p = p || PE.savedParams.ascii || {}; ASCII_PARAMS.forEach(function (q) { if (p[q.k] == null) p[q.k] = q.def != null ? q.def : q.val; });
		PE.loadAscii().then(function (A) {
			var txt = A.text(A.grid(L.canvas, asciiOpt(p)));
			var show = function () {   // the browser refused the clipboard: show the text to copy by hand
				var ta = el("textarea", "pe-asciitxt"); ta.readOnly = true; ta.value = txt; ta.rows = 14; ta.spellcheck = false;
				ta.style.cssText = "width:min(80vw,46em);font:9px/1 ui-monospace,Menlo,Consolas,monospace;white-space:pre;overflow:auto;background:#000;color:#e5e7eb;border-radius:6px;padding:6px";
				var w = el("div"); w.appendChild(ta); w.appendChild(el("p", "pe-hint2", "Select all (Ctrl+A) and copy (Ctrl+C). Paste it where the font is monospaced."));
				PE.modal({ title: "ASCII text", body: w, buttons: [{ label: "Close", primary: true, act: function (m) { m.close(); } }] }); setTimeout(function () { ta.focus(); ta.select(); }, 40);
			};
			if (!navigator.clipboard || !navigator.clipboard.writeText) return show();
			return navigator.clipboard.writeText(txt).then(function () { PE.toast("Copied as text: " + p.cols + " letters across. Paste it where the font is monospaced."); }, show);
		}).catch(function () { PE.toast("Could not load the ASCII art part. Check the connection."); });
	};
	PE.FILTERS = [
		{ id: "blur", title: "Gaussian Blur", params: [P2("r", "Radius", 0.5, 100, 6, 0.5, "px")], scaleKeys: ["r"], fn: function (d, w, h, p) { P.gaussianBlur(d, w, h, p.r); } },
		{ id: "unsharp", title: "Sharpen (Unsharp Mask)", params: [P2("a", "Amount", 0, 500, 120, 1, "%"), P2("r", "Radius", 0.3, 20, 1.5, 0.1, "px"), P2("t", "Threshold", 0, 50, 0)], scaleKeys: ["r"], fn: function (d, w, h, p) { P.unsharp(d, w, h, p.a, p.r, p.t); } },
		{ id: "noise", title: "Add Noise", params: [P2("a", "Amount", 1, 100, 12, 1, "%"), { k: "mono", label: "Monochrome", type: "check", val: true }], fn: function (d, w, h, p) { P.noise(d, p.a, p.mono, 7); } },
		{ id: "pixelate", title: "Pixelate", params: [P2("s", "Block size", 2, 120, 12, 1, "px")], scaleKeys: ["s"], fn: function (d, w, h, p) { P.pixelate(d, w, h, p.s); } },
		{ id: "vignette", title: "Vignette", params: [P2("a", "Amount", -100, 100, 60), P2("s", "Size", 0, 100, 35), P2("f", "Softness", 1, 100, 60)], fn: function (d, w, h, p) { P.vignette(d, w, h, p.a, p.s, p.f); } },
		{ id: "emboss", title: "Emboss", params: [], fn: function (d, w, h) { P.convolve(d, w, h, [-2, -1, 0, -1, 1, 1, 0, 1, 2], 1, 128); } },
		{ id: "edges", title: "Find Edges", params: [], fn: function (d, w, h) { P.convolve(d, w, h, [-1, -1, -1, -1, 8, -1, -1, -1, -1], 1, 0); } },
		{ id: "ascii", title: "ASCII art", params: ASCII_PARAMS, fn: function (d, w, h, p) { asciiFill(d, w, h, p); },
			buttons: [{ label: "Copy as text", title: "Copies the letters as plain text, to paste into a chat, a post or code", act: function (p) { PE.copyAsciiText(p); } }] }
	];

	/* ---------- Levels ---------- */
	function histCanvas(hist, w, h, chan) {
		var c = mk(w, h), x = c.getContext("2d"), a = hist, mx = 1; for (var i = 1; i < 255; i++) mx = Math.max(mx, a[i]);
		x.fillStyle = "#16161a"; x.fillRect(0, 0, w, h); x.fillStyle = chan === "r" ? "#e5534b" : chan === "g" ? "#57ab5a" : chan === "b" ? "#539bf5" : "#9aa0a6";
		for (i = 0; i < 256; i++) { var bh = Math.min(h, Math.sqrt(a[i] / mx) * h); x.fillRect(i * w / 256, h - bh, Math.ceil(w / 256) + 0.5, bh); } return c;
	}
	function levelsDialog() {
		var L = PE.active(); if (!PE.doc || !L) { PE.toast("Open an image first"); return; } if (!PE.prepare(L, false, true)) return;
		var id = PE.layerData(L), hist = P.histogram(id.data), chan = "l", wrap = el("div", "pe-lev"), hc = el("canvas", "pe-hist"); hc.width = 256; hc.height = 90; wrap.appendChild(hc);
		var f = PE.form([{ k: "ch", label: "Channel", type: "select", options: [["l", "RGB"], ["r", "Red"], ["g", "Green"], ["b", "Blue"]], val: "l" }, P2("ib", "Input black", 0, 254, 0), P2("g", "Gamma", 0.1, 4, 1, 0.01), P2("iw", "Input white", 1, 255, 255), P2("ob", "Output black", 0, 255, 0), P2("ow", "Output white", 0, 255, 255)], function () { drawH(); pv.update(); });
		wrap.appendChild(f.el); var auto = el("button", "pe-btn", "Auto"); auto.type = "button"; wrap.appendChild(auto);
		function drawH() { var ch = f.get().ch; hc.getContext("2d").drawImage(histCanvas(hist[ch], 256, 90, ch), 0, 0); }
		auto.addEventListener("click", function () { var r = P.autoLevels(hist[f.get().ch], 0.005); f.set("ib", r.black); f.set("iw", r.white); pv.update(); });
		var pv = previewer(function (d) { var p = f.get(), lut = P.levelsLUT(Math.min(p.ib, p.iw - 1), p.iw, p.g, p.ob, p.ow), id = P.identityLUT(); if (p.ch === "l") P.applyLUT(d, lut); else P.applyLUT(d, p.ch === "r" ? lut : id, p.ch === "g" ? lut : id, p.ch === "b" ? lut : id); }); if (!pv) return; drawH();
		var st = {}; PE.modal({ title: "Levels", body: wrap, noFocus: true, onClose: keepOnClose(pv, st, function () { pv.apply("Levels"); }), buttons: [cancelBtn(st), { label: "Apply", primary: true, act: function (m) { st.done = true; pv.apply("Levels"); m.close(); } }] });
	}
	/* ---------- Curves ---------- */
	function curvesDialog() {
		var L = PE.active(); if (!PE.doc || !L) { PE.toast("Open an image first"); return; } if (!PE.prepare(L, false, true)) return;
		var S = 256, cv = el("canvas", "pe-curve"); cv.width = S; cv.height = S; var pts = { l: [[0, 0], [255, 255]], r: [[0, 0], [255, 255]], g: [[0, 0], [255, 255]], b: [[0, 0], [255, 255]] }, chan = "l", drag = -1;
		var wrap = el("div", "pe-cur"), tabs = el("div", "pe-seg"); [["l", "RGB"], ["r", "Red"], ["g", "Green"], ["b", "Blue"]].forEach(function (c) { var b = el("button", null, c[1]); b.type = "button"; b.dataset.c = c[0]; b.addEventListener("click", function () { chan = c[0]; sync(); draw(); }); tabs.appendChild(b); });
		function sync() { Array.prototype.forEach.call(tabs.children, function (b) { b.setAttribute("aria-pressed", b.dataset.c === chan ? "true" : "false"); }); } sync();
		wrap.appendChild(tabs); wrap.appendChild(cv); var hint = el("div", "pe-hint2", "Click the line to add a point, drag to bend the curve, double-click a point to remove it."); wrap.appendChild(hint);
		function draw() {
			var x = cv.getContext("2d"); x.fillStyle = "#16161a"; x.fillRect(0, 0, S, S); x.strokeStyle = "#2c2c33"; x.lineWidth = 1; x.beginPath(); for (var i = 1; i < 4; i++) { x.moveTo(i * S / 4, 0); x.lineTo(i * S / 4, S); x.moveTo(0, i * S / 4); x.lineTo(S, i * S / 4); } x.stroke();
			x.strokeStyle = "#555"; x.beginPath(); x.moveTo(0, S); x.lineTo(S, 0); x.stroke();
			var lut = P.curveLUT(pts[chan]); x.strokeStyle = chan === "r" ? "#e5534b" : chan === "g" ? "#57ab5a" : chan === "b" ? "#539bf5" : "#fff"; x.lineWidth = 2; x.beginPath(); for (i = 0; i < 256; i++) { var py = S - lut[i]; i ? x.lineTo(i, py) : x.moveTo(i, py); } x.stroke();
			pts[chan].forEach(function (p) { x.fillStyle = "#fff"; x.strokeStyle = "#1a73e8"; x.lineWidth = 2; x.beginPath(); x.arc(p[0], S - p[1], 4.5, 0, 6.2832); x.fill(); x.stroke(); });
		}
		function pos(e) { var r = cv.getBoundingClientRect(); return [Math.max(0, Math.min(255, Math.round((e.clientX - r.left) / r.width * S))), Math.max(0, Math.min(255, Math.round(255 - (e.clientY - r.top) / r.height * S)))]; }
		cv.addEventListener("pointerdown", function (e) { cv.setPointerCapture(e.pointerId); var p = pos(e), a = pts[chan], best = -1, bd = 12; a.forEach(function (q, i) { var d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < bd) { bd = d; best = i; } }); if (best < 0) { a.push(p); a.sort(function (u, v) { return u[0] - v[0]; }); best = a.indexOf(p); } drag = best; draw(); pv.update(); });
		cv.addEventListener("pointermove", function (e) { if (drag < 0) return; var a = pts[chan], p = pos(e), q = a[drag]; if (drag > 0 && drag < a.length - 1) { p[0] = Math.max(a[drag - 1][0] + 1, Math.min(a[drag + 1][0] - 1, p[0])); q[0] = p[0]; } else if (drag === 0) p[0] = Math.min(p[0], a[1][0] - 1), q[0] = p[0]; else p[0] = Math.max(p[0], a[a.length - 2][0] + 1), q[0] = p[0]; q[1] = p[1]; draw(); pv.update(); });
		cv.addEventListener("pointerup", function () { drag = -1; });
		cv.addEventListener("dblclick", function (e) { var p = pos(e), a = pts[chan]; for (var i = 1; i < a.length - 1; i++) if (Math.hypot(a[i][0] - p[0], a[i][1] - p[1]) < 12) { a.splice(i, 1); draw(); pv.update(); return; } });
		var pv = previewer(function (d) { var l = P.curveLUT(pts.l), r = P.curveLUT(pts.r), g = P.curveLUT(pts.g), b = P.curveLUT(pts.b); var R = new Uint8Array(256), G = new Uint8Array(256), B = new Uint8Array(256); for (var i = 0; i < 256; i++) { R[i] = l[r[i]]; G[i] = l[g[i]]; B[i] = l[b[i]]; } P.applyLUT(d, R, G, B); }); if (!pv) return; draw();
		var st = {}; PE.modal({ title: "Curves", body: wrap, noFocus: true, onClose: keepOnClose(pv, st, function () { pv.apply("Curves"); }), buttons: [{ label: "Reset", act: function () { pts = { l: [[0, 0], [255, 255]], r: [[0, 0], [255, 255]], g: [[0, 0], [255, 255]], b: [[0, 0], [255, 255]] }; draw(); pv.update(); } }, cancelBtn(st), { label: "Apply", primary: true, act: function (m) { st.done = true; pv.apply("Curves"); m.close(); } }] });
	}
	PE.runAdjust = function (id) {
		var a = PE.ADJUST.concat(PE.FILTERS).filter(function (x) { return x.id === id; })[0]; if (!a) return;
		if (a.id === "ascii" && !window.MESAscii) { PE.loadAscii().then(function () { adjustDialog(a); }, function () { PE.toast("Could not load the ASCII art part. Check the connection."); }); return; }
		if (a.custom === "levels") levelsDialog(); else if (a.custom === "curves") curvesDialog(); else adjustDialog(a);
	};

	/* ---------- image size / canvas size ---------- */
	PE.dlgImageSize = function () {
		var d = PE.doc; if (!d) return; var ratio = d.w / d.h, wrap = el("div");
		var f = PE.form([{ k: "w", label: "Width", type: "number", val: d.w, min: 1, max: PE.MAXPX }, { k: "h", label: "Height", type: "number", val: d.h, min: 1, max: PE.MAXPX }, { k: "lock", label: "Keep proportions", type: "check", val: true }, { k: "pct", label: "Scale", type: "range", min: 5, max: 400, step: 1, val: 100, unit: "%" }], function () { });
		wrap.appendChild(f.el); wrap.appendChild(el("p", "pe-hint2", "Current size: " + d.w + " × " + d.h + " px. Shrinking is smooth (it uses high-quality resampling)."));
		var I1 = f.inputs; I1.w.inp.addEventListener("input", function () { if (I1.lock.inp.checked) { f.set("h", Math.max(1, Math.round(I1.w.inp.value / ratio))); } f.set("pct", Math.round(I1.w.inp.value / d.w * 100)); });
		I1.h.inp.addEventListener("input", function () { if (I1.lock.inp.checked) { f.set("w", Math.max(1, Math.round(I1.h.inp.value * ratio))); } f.set("pct", Math.round(I1.h.inp.value / d.h * 100)); });
		var pc = function () { var p = +I1.pct.inp.value; f.set("w", Math.max(1, Math.round(d.w * p / 100))); f.set("h", Math.max(1, Math.round(d.h * p / 100))); }; I1.pct.inp.addEventListener("input", pc); I1.pct.out.addEventListener("input", pc);
		PE.modal({ title: "Image size", body: wrap, buttons: [{ label: "Cancel", act: function (m) { m.close(); } }, { label: "Resize", primary: true, act: function (m) { var v = f.get(); m.close(); PE.resizeImage(Math.round(v.w), Math.round(v.h)); } }] });
	};
	/* Image → Fit to visible layers: the canvas becomes the box around every visible layer, in one step (same as the Canvas size dialog's quick size) */
	/* the box a layer really shows: a cropped layer (Crop Layer tool) counts only its crop box, not the hidden parts */
	PE.shownBounds = function (L) {
		var cr = L.crop; if (!cr || PE.isGroup(L)) return PE.bounds(L);
		var W = L.canvas.width, H = L.canvas.height, c = Math.cos(L.rot || 0), s = Math.sin(L.rot || 0), x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
		[[cr.x, cr.y], [cr.x + cr.w, cr.y], [cr.x + cr.w, cr.y + cr.h], [cr.x, cr.y + cr.h]].forEach(function (q) { var lx = (q[0] - W / 2) * L.sx, ly = (q[1] - H / 2) * L.sy, x = L.cx + c * lx - s * ly, y = L.cy + s * lx + c * ly; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); });
		return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
	};
	PE.visibleRect = function () {
		var d = PE.doc; if (!d) return null; var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
		d.layers.forEach(function (L) { if (PE.isGroup(L) || !PE.effVisible(L)) return; var b = PE.shownBounds(L); x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h); });
		return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
	};
	PE.fitCanvasToVisible = function () {
		var d = PE.doc; if (!d) return; var r = PE.visibleRect(); if (!r) { PE.toast("No visible layers"); return; }
		var x = Math.round(r.x), y = Math.round(r.y), w = Math.max(1, Math.round(r.x + r.w) - x), h = Math.max(1, Math.round(r.y + r.h) - y);
		if (x === 0 && y === 0 && w === d.w && h === d.h) { PE.toast("The canvas already fits the visible layers"); return; }
		PE.canvasRect(x, y, w, h, null); PE.toast("Canvas fitted to the visible layers: " + w + " × " + h + " px");
	};
	PE.dlgCanvasSize = function () {
		var d = PE.doc; if (!d) return; var wrap = el("div", "pe-cs"), ax = 0.5, ay = 0.5, R = { x: 0, y: 0, w: d.w, h: d.h };
		var thumb = null; try { thumb = PE.flatten(); } catch (e) {}
		var cv = el("canvas", "pe-cs-cv"); cv.width = 440; cv.height = 280; wrap.appendChild(cv); var cx = cv.getContext("2d");
		var f = PE.form([{ k: "size", label: "Common size", help: "Pick a standard size (1080p, vertical 9:16 for Shorts / Reels, square, social media, print). Then use Swap to turn it between landscape and portrait, and choose below what happens to your picture.", type: "select", options: [["", "Custom (type or drag)"]].concat(PE.sizeOptions()), val: "" }, { k: "w", label: "Width", help: "The width of the canvas in pixels. Bigger than the picture adds empty space; smaller crops the picture. Or drag the purple edges in the preview.", type: "number", val: d.w, min: 1, max: PE.MAXPX }, { k: "h", label: "Height", help: "The height of the canvas in pixels.", type: "number", val: d.h, min: 1, max: PE.MAXPX }, { k: "fill", label: "New area", help: "What fills any extra space the bigger canvas adds. Transparent keeps it see-through (use PNG or WebP to keep that).", type: "select", options: [["none", "Transparent"], ["bg", "Background colour"], ["fg", "Foreground colour"], ["white", "White"], ["black", "Black"]], val: "none" }, { k: "pic", label: "Your picture", help: "Keep its size: the canvas grows or crops around the picture (anchor below). Fit inside: the whole picture is scaled to fit the new size, with empty space on two sides if the shape differs. Fill: the picture is scaled to cover the whole new size; parts that stick out are cropped.", type: "seg", options: [["keep", "Keep its size"], ["fit", "Fit inside"], ["fill", "Fill"]], val: "keep" }], function () { var v = f.get(), z = PE.sizeOf(v.size); if (z && (lastSize !== v.size)) { lastSize = v.size; f.set("w", z[1]); f.set("h", z[2]); } fromInputs(); });
		var lastSize = "";
		wrap.appendChild(f.el);
		var swap = el("button", "pe-btn pe-btn--sm", "\u21c4 Swap width and height"); swap.type = "button"; swap.title = "Turn landscape into portrait and back"; swap.addEventListener("click", function () { var v = f.get(); f.set("w", v.h); f.set("h", v.w); lastSize = ""; f.set("size", ""); fromInputs(); });
		var orient = el("span", "pe-hint2"); orient.style.marginLeft = "0.6em"; var srow = el("div", "pe-cs-chips"); srow.appendChild(swap); srow.appendChild(orient); wrap.appendChild(srow);
		var chips = el("div", "pe-cs-chips"); chips.appendChild(el("span", "pe-row-l", "Quick sizes")); chips.appendChild(PE.helpBtn("Quick sizes", "One click to make the canvas exactly as big as: all the visible layers together, just the selected layer, or the current selection. Handy after pasting a picture bigger than the canvas."));
		function chip(label, fn, tip) { var b = el("button", "pe-btn pe-btn--sm", esc(label)); b.type = "button"; b.title = tip; b.addEventListener("click", fn); chips.appendChild(b); }
		function setRect(r) { R = { x: Math.round(r.x), y: Math.round(r.y), w: Math.max(1, Math.round(r.w)), h: Math.max(1, Math.round(r.h)) }; sync(); draw(); }
		function union(list) { var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; list.forEach(function (L) { var b = PE.shownBounds(L); x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h); }); return x1 > x0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null; }
		chip("Fit all visible layers", function () { var r = union(d.layers.filter(function (L) { return !PE.isGroup(L) && PE.effVisible(L); })); if (r) setRect(r); else PE.toast("No visible layers"); }, "Canvas = the box around everything you can see");
		chip("Fit selected layer", function () { var L = PE.active(), r = L && !PE.isGroup(L) ? union([L]) : null; if (r) setRect(r); else PE.toast("Select a layer first"); }, "Canvas = the box around the selected layer");
		chip("Fit selection", function () { var b = PE.selBounds && PE.selBounds(); if (b) setRect(b); else PE.toast("Make a selection first"); }, "Canvas = the box around the current selection");
		chip("Reset", function () { ax = ay = 0.5; setRect({ x: 0, y: 0, w: d.w, h: d.h }); }, "Back to the current size");
		wrap.appendChild(chips);
		var grid = el("div", "pe-anchor"); for (var i = 0; i < 9; i++) { (function (i) { var b = el("button", null, i === 4 ? "●" : ""); b.type = "button"; b.setAttribute("aria-pressed", i === 4 ? "true" : "false"); b.title = "Where the current picture sits inside the new canvas"; b.addEventListener("click", function () { ax = (i % 3) / 2; ay = Math.floor(i / 3) / 2; Array.prototype.forEach.call(grid.children, function (c, j) { c.setAttribute("aria-pressed", j === i ? "true" : "false"); c.textContent = j === i ? "●" : ""; }); fromInputs(); }); grid.appendChild(b); })(i); }
		var row = el("div", "pe-row"); var al = el("span", "pe-row-l", "Anchor"); al.appendChild(PE.helpBtn("Anchor", "When you change the width or height, the anchor decides which side of the picture stays put. Centre grows or shrinks evenly all round; top-left keeps the top-left corner and adds or removes space at the right and bottom.")); row.appendChild(al); row.appendChild(grid); wrap.appendChild(row);
		var info = el("p", "pe-hint2"); wrap.appendChild(info);
		function sync() { R = { x: Math.round(R.x), y: Math.round(R.y), w: Math.max(1, Math.round(R.w)), h: Math.max(1, Math.round(R.h)) }; if (f.get().pic !== "keep") f.set("pic", "keep"); S = 1; T = { w: R.w, h: R.h }; lastSize = ""; f.set("size", ""); orient.textContent = shape(R.w, R.h); f.set("w", R.w); f.set("h", R.h); info.textContent = "Current " + d.w + " × " + d.h + " px → new " + R.w + " × " + R.h + " px" + (R.w * R.h > PE.MAXAREA ? " (too large)" : ""); }
		var S = 1, T = { w: d.w, h: d.h };   // S = how much the picture is scaled (Fit / Fill), T = the new canvas in real pixels; R is drawn in the picture's own (unscaled) pixels
		function scaleFor(w, h, m) { return m === "fit" ? Math.min(w / d.w, h / d.h) : m === "fill" ? Math.max(w / d.w, h / d.h) : 1; }
		function fromInputs() { var v = f.get(), w = Math.max(1, Math.round(v.w || 1)), h = Math.max(1, Math.round(v.h || 1)); T = { w: w, h: h }; S = scaleFor(w, h, v.pic); var rw = w / S, rh = h / S; R = { x: -(rw - d.w) * ax, y: -(rh - d.h) * ay, w: rw, h: rh }; info.textContent = "Current " + d.w + " × " + d.h + " px → new " + w + " × " + h + " px" + (S !== 1 ? " (picture scaled to " + Math.round(S * 100) + "%)" : "") + (w * h > PE.MAXAREA ? " (too large)" : ""); orient.textContent = shape(w, h); var z = PE.sizeOf(v.size); if (z && (z[1] !== w || z[2] !== h)) { lastSize = ""; f.set("size", ""); } draw(); }
		function shape(w, h) { var g = function (a, b) { return b ? g(b, a % b) : a; }, k = g(w, h), r = w / k + ":" + h / k; if (w / k > 50) r = (w / h).toFixed(2) + ":1"; return (w === h ? "Square" : w > h ? "Landscape" : "Portrait") + " \u00b7 " + r; }
		f.inputs.w.inp.addEventListener("input", fromInputs); f.inputs.h.inp.addEventListener("input", fromInputs);
		var sc = 1, ox = 0, oy = 0;
		function view() { var x0 = Math.min(0, R.x), y0 = Math.min(0, R.y), x1 = Math.max(d.w, R.x + R.w), y1 = Math.max(d.h, R.y + R.h), pw = x1 - x0, ph = y1 - y0, m = 26; sc = Math.min((cv.width - m * 2) / pw, (cv.height - m * 2) / ph); ox = (cv.width - pw * sc) / 2 - x0 * sc; oy = (cv.height - ph * sc) / 2 - y0 * sc; }
		function draw() {
			view(); cx.clearRect(0, 0, cv.width, cv.height); cx.fillStyle = "#101014"; cx.fillRect(0, 0, cv.width, cv.height);
			// new canvas area (checker so transparent space reads as empty)
			var nx = ox + R.x * sc, ny = oy + R.y * sc, nw = R.w * sc, nh = R.h * sc; cx.save(); cx.beginPath(); cx.rect(nx, ny, nw, nh); cx.clip(); for (var yy = 0; yy < nh; yy += 10) for (var xx = 0; xx < nw; xx += 10) { cx.fillStyle = ((xx + yy) / 10) % 2 ? "#2a2a33" : "#33333d"; cx.fillRect(nx + xx, ny + yy, 10, 10); } cx.restore();
			if (thumb) { cx.imageSmoothingQuality = "high"; cx.drawImage(thumb, ox, oy, d.w * sc, d.h * sc); } else { cx.fillStyle = "#555"; cx.fillRect(ox, oy, d.w * sc, d.h * sc); }
			cx.strokeStyle = "rgba(255,255,255,0.45)"; cx.setLineDash([4, 3]); cx.lineWidth = 1; cx.strokeRect(ox + 0.5, oy + 0.5, d.w * sc, d.h * sc); cx.setLineDash([]);   // the current picture's edge
			cx.fillStyle = "rgba(0,0,0,0.5)"; // darken what will be cropped away
			cx.save(); cx.beginPath(); cx.rect(ox, oy, d.w * sc, d.h * sc); cx.rect(nx, ny, nw, nh); cx.clip("evenodd"); cx.fillRect(ox, oy, d.w * sc, d.h * sc); cx.restore();
			cx.strokeStyle = "#a78bfa"; cx.lineWidth = 2; cx.strokeRect(nx, ny, nw, nh);
			cx.fillStyle = "#a78bfa"; cx.strokeStyle = "#fff"; cx.lineWidth = 1.5; handles(nx, ny, nw, nh).forEach(function (h) { cx.beginPath(); cx.rect(h.x - 5, h.y - 5, 10, 10); cx.fill(); cx.stroke(); });
		}
		function handles(nx, ny, nw, nh) { return [{ k: "nw", x: nx, y: ny }, { k: "n", x: nx + nw / 2, y: ny }, { k: "ne", x: nx + nw, y: ny }, { k: "e", x: nx + nw, y: ny + nh / 2 }, { k: "se", x: nx + nw, y: ny + nh }, { k: "s", x: nx + nw / 2, y: ny + nh }, { k: "sw", x: nx, y: ny + nh }, { k: "w", x: nx, y: ny + nh / 2 }]; }
		var drag = null;
		function pos(e) { var r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * cv.width / r.width, y: (e.clientY - r.top) * cv.height / r.height }; }
		function hit(p) { var hs = handles(ox + R.x * sc, oy + R.y * sc, R.w * sc, R.h * sc); for (var i = 0; i < hs.length; i++) if (Math.abs(p.x - hs[i].x) < 9 && Math.abs(p.y - hs[i].y) < 9) return hs[i].k; return null; }
		var CUR = { n: "ns-resize", s: "ns-resize", e: "ew-resize", w: "ew-resize", ne: "nesw-resize", sw: "nesw-resize", nw: "nwse-resize", se: "nwse-resize" };
		cv.addEventListener("pointermove", function (e) {
			var p = pos(e); if (!drag) { var k = hit(p); cv.style.cursor = k ? CUR[k] : "default"; return; }
			var dx = Math.round((p.x - drag.p.x) / sc), dy = Math.round((p.y - drag.p.y) / sc), r = { x: drag.R.x, y: drag.R.y, w: drag.R.w, h: drag.R.h }, k = drag.k;
			if (k.indexOf("e") >= 0) r.w = Math.max(1, drag.R.w + dx); if (k.indexOf("s") >= 0) r.h = Math.max(1, drag.R.h + dy);
			if (k.indexOf("w") >= 0) { r.w = Math.max(1, drag.R.w - dx); r.x = drag.R.x + drag.R.w - r.w; } if (k.indexOf("n") >= 0) { r.h = Math.max(1, drag.R.h - dy); r.y = drag.R.y + drag.R.h - r.h; }
			if (e.shiftKey && k.length === 2) { var asp = drag.R.w / drag.R.h; r.h = Math.max(1, Math.round(r.w / asp)); if (k.indexOf("n") >= 0) r.y = drag.R.y + drag.R.h - r.h; }
			R = r; sync(); draw();
		});
		cv.addEventListener("pointerdown", function (e) { var p = pos(e), k = hit(p); if (!k) return; cv.setPointerCapture(e.pointerId); drag = { k: k, p: p, R: { x: R.x, y: R.y, w: R.w, h: R.h } }; });
		cv.addEventListener("pointerup", function () { drag = null; }); cv.addEventListener("pointercancel", function () { drag = null; });
		wrap.appendChild(el("p", "pe-hint2", "Drag the purple handles to resize the canvas (hold Shift on a corner to keep the shape). The dashed line is your picture's current edge; darkened parts will be cropped away."));
		sync(); draw();
		PE.modal({ title: "Canvas size", wide: true, body: wrap, buttons: [{ label: "Cancel", act: function (m) { m.close(); } }, { label: "Apply", primary: true, act: function (m) { var v = f.get(), fill = v.fill === "none" ? null : v.fill === "bg" ? PE.bg : v.fill === "fg" ? PE.fg : v.fill; m.close(); if (S !== 1) { var nw = Math.max(1, Math.round(d.w * S)), nh = Math.max(1, Math.round(d.h * S)); PE.resizeImage(nw, nh); PE.canvasRect(Math.round(-(T.w - nw) * ax), Math.round(-(T.h - nh) * ay), T.w, T.h, fill); } else PE.canvasRect(Math.round(R.x), Math.round(R.y), Math.round(R.w), Math.round(R.h), fill); } }] });
	};

	/* ---------- new solid colour layer (white, black, any colour) ---------- */
	PE.dlgFillLayer = function () {
		var d = PE.doc; if (!d) { PE.toast("Open or create an image first"); return; } var wrap = el("div"), f = PE.form([{ k: "c", label: "Colour", help: "The colour the whole layer is filled with. Pick any colour, or use the quick buttons below.", type: "color", val: "#ffffff" }, { k: "where", label: "Put it", help: "Above the selected layer, or at the very bottom as a background (it then sits behind everything).", type: "select", options: [["above", "Above the selected layer"], ["bottom", "At the bottom (as a background)"]], val: "bottom" }, { k: "name", label: "Layer name", type: "text", val: "Fill" }], null);
		wrap.appendChild(f.el); var q = el("div", "pe-cs-chips"); q.appendChild(el("span", "pe-row-l", "Quick colours"));
		[["White", "#ffffff"], ["Black", "#000000"], ["Foreground", PE.fg], ["Background", PE.bg], ["Grey", "#808080"], ["Red", "#e53935"], ["Yellow", "#ffeb3b"], ["Green", "#43a047"], ["Blue", "#1e88e5"]].forEach(function (c) { var b = el("button", "pe-btn pe-btn--sm", esc(c[0])); b.type = "button"; b.style.cssText = "border-left:1.1em solid " + c[1]; b.addEventListener("click", function () { f.set("c", c[1]); f.set("name", c[0]); }); q.appendChild(b); });
		wrap.appendChild(q); wrap.appendChild(el("p", "pe-hint2", "Adds a new layer filled with one colour, the size of the image. Use it for a white or coloured background, or put it above other layers and lower its opacity for a tint."));
		PE.modal({ title: "New solid colour layer", body: wrap, buttons: [{ label: "Cancel", act: function (m) { m.close(); } }, { label: "Add layer", primary: true, act: function (m) { var v = f.get(); m.close(); var L = PE.makeLayer({ name: v.name || "Fill" }), x = L.canvas.getContext("2d"); x.fillStyle = v.c; x.fillRect(0, 0, L.canvas.width, L.canvas.height); if (v.where === "bottom") { d.layers.unshift(L); PE.setActive(L.id); PE.emit("layers"); PE.invalidate(); } else PE.addLayer(L); PE.commit("New solid colour layer"); } }] });
	};

	/* ---------- new document ---------- */
	/* common picture sizes, grouped; [label, w, h] */
	PE.SIZE_GROUPS = [
		["Video, landscape (16:9)", [["4K UHD", 3840, 2160], ["1440p QHD", 2560, 1440], ["1080p Full HD", 1920, 1080], ["720p HD / YouTube thumbnail", 1280, 720], ["480p", 854, 480]]],
		["Vertical (9:16): Shorts, Reels, TikTok, Stories", [["4K vertical", 2160, 3840], ["1080p vertical", 1080, 1920], ["720p vertical", 720, 1280]]],
		["Square (1:1)", [["Square 2048", 2048, 2048], ["Square post 1080", 1080, 1080], ["Square 1200", 1200, 1200], ["Icon 512", 512, 512], ["Icon 256", 256, 256]]],
		["Social media", [["Share image / link preview", 1200, 630], ["Instagram portrait 4:5", 1080, 1350], ["X / Twitter post", 1600, 900], ["X / Twitter header", 1500, 500], ["YouTube channel banner", 2560, 1440], ["Facebook cover", 1640, 624], ["Pinterest pin 2:3", 1000, 1500]]],
		["Photo and screen", [["4:3 1024 x 768", 1024, 768], ["4:3 1600 x 1200", 1600, 1200], ["3:2 1800 x 1200 (4 x 6 in print)", 1800, 1200], ["Desktop 2560 x 1600 (16:10)", 2560, 1600], ["Small 800 x 600", 800, 600]]],
		["Print at 300 dpi", [["A4 portrait", 2480, 3508], ["A4 landscape", 3508, 2480], ["US Letter portrait", 2550, 3300], ["US Letter landscape", 3300, 2550], ["5 x 7 in", 1500, 2100]]]
	];
	PE.sizeOptions = function () { var out = []; PE.SIZE_GROUPS.forEach(function (g, gi) { out.push({ group: g[0], options: g[1].map(function (s, i) { return [gi + ":" + i, s[0] + "  \u2013  " + s[1] + " \u00d7 " + s[2]]; }) }); }); return out; };
	PE.sizeOf = function (v) { var p = String(v || "").split(":"), g = PE.SIZE_GROUPS[+p[0]]; return g && p.length === 2 ? g[1][+p[1]] : null; };
	PE.PRESETS = [["Full HD 1920 × 1080", 1920, 1080], ["HD 1280 × 720 (YouTube thumbnail)", 1280, 720], ["4K 3840 × 2160", 3840, 2160], ["Social share 1200 × 630", 1200, 630], ["Square post 1080 × 1080", 1080, 1080], ["Portrait post 1080 × 1350", 1080, 1350], ["Story / Reel 1080 × 1920", 1080, 1920], ["X / Twitter post 1600 × 900", 1600, 900], ["Banner 1500 × 500", 1500, 500], ["A4 at 300 dpi 2480 × 3508", 2480, 3508], ["Icon 512 × 512", 512, 512], ["Small 800 × 600", 800, 600]];
	PE.dlgNew = function () {
		var wrap = el("div"), f = PE.form([{ k: "preset", label: "Size", type: "select", options: [["", "Custom"]].concat(PE.sizeOptions()), val: "0:2" }, { k: "w", label: "Width", type: "number", val: 1920, min: 1, max: PE.MAXPX }, { k: "h", label: "Height", type: "number", val: 1080, min: 1, max: PE.MAXPX }, { k: "bg", label: "Background", type: "select", options: [["#ffffff", "White"], ["none", "Transparent"], ["fg", "Foreground colour"], ["bgc", "Background colour"], ["#000000", "Black"]], val: "#ffffff" }], function () { var v = f.get(), z = PE.sizeOf(v.preset); if (z) { f.set("w", z[1]); f.set("h", z[2]); } });
		wrap.appendChild(f.el);
		PE.modal({ title: "New image", body: wrap, buttons: [{ label: "Cancel", act: function (m) { m.close(); } }, { label: "Create", primary: true, act: function (m) { var v = f.get(); m.close(); PE.newDoc(v.w, v.h, v.bg === "none" ? null : v.bg === "fg" ? PE.fg : v.bg === "bgc" ? PE.bg : v.bg, "Untitled"); PE.setTool("move"); } }] });
	};

	/* ---------- export ---------- */
	var HELP_FMT = "<p><b>PNG</b>: perfect quality, keeps transparency. Files are big for photos. Best for screenshots, logos, text, anything with sharp edges or see-through parts.</p><p><b>JPEG</b>: small files for photos, but slightly lossy and no transparency (it fills with the background colour). Works everywhere. Best for photographs and anything you will email or post.</p><p><b>WebP</b>: a newer format that is usually 25-35% smaller than JPEG at the same look, and keeps transparency. Works in all modern browsers and most apps, but some older programs cannot open it.</p>";
	/* the name to suggest for an exported picture: the linked project file, else the document's own name (the opened picture / project), else the first
	   layer's file, else "image" (never "Untitled") */
	PE.docBaseName = function () {
		var d = PE.doc; if (!d) return "image"; var L = PE.projectLink && PE.projectLink(), ok = function (s) { s = String(s || "").trim(); return s && !/^(untitled|image|layer)$/i.test(s) ? s : ""; };
		var n = (L && ok(P.projectBase(L.name))) || ok(d.name) || (d.file && d.file.file && ok(I.baseName(d.file.file)));
		if (!n) d.layers.some(function (k) { return k.src && k.src.file && (n = ok(I.baseName(k.src.file))); });
		return n || "image";
	};
	PE.dlgExport = function () {
		var d = PE.doc; if (!d) return; var wrap = el("div", "pe-exp"), saved = Object.assign({ fmt: "png", q: 90, scale: 100, bg: "#ffffff" }, PE.savedParams.export || {});
		var maxSc = Math.max(100, Math.min(400, Math.floor(100 * window.MESPixel.maxScale(d.w, d.h, PE.MAXPX, PE.MAXAREA))));   // never bigger than the device can draw
		if (saved.pid !== d.pid || !saved.name) saved.name = PE.docBaseName();   // a name typed earlier is kept only for the same project
		var f = PE.form([{ k: "fmt", label: "Format", help: HELP_FMT, type: "seg", options: [["png", "PNG"], ["jpg", "JPEG"], ["webp", "WebP"]], val: saved.fmt }, { k: "q", label: "Quality", help: "How much detail JPEG and WebP keep. Higher looks better but makes a bigger file. 85-92% is a good balance: the picture looks the same and the file is much smaller than PNG. PNG is lossless, so it has no quality setting.", type: "range", min: 30, max: 100, step: 1, val: saved.q, unit: "%" }, { k: "scale", label: "Scale", help: "Makes the exported picture bigger or smaller than the image you are editing. 100% keeps the size. 50% halves the width and height (a quarter of the pixels), handy for web use; 200% doubles it (the pixels are enlarged, it does not add detail).", type: "range", min: 10, max: maxSc, step: 1, val: Math.min(maxSc, saved.scale), unit: "%" }, { k: "bg", label: "Background (JPEG)", help: "JPEG cannot be see-through. Any transparent parts of your image are filled with this colour. PNG and WebP keep transparency, so they ignore this.", type: "color", val: saved.bg }, { k: "name", label: "File name", help: "The name of the downloaded file, without the ending (the ending comes from the format).", type: "text", val: saved.name }], function () { vis(); est(); });
		wrap.appendChild(f.el); var info = el("div", "pe-exp-info", ""); wrap.appendChild(info);
		// round 10: the sister tools, with this picture already in them (MESImg hand-over: same browser, nothing uploaded)
		if (PE.sendPicture) { var more = el("div", "pe-exp-more", "Need it smaller, or many files at once? "); var b1 = el("button", "pe-linkbtn", "Compress it (aim for a size in KB)"), b2 = el("button", "pe-linkbtn", "Image Converter"); b1.type = b2.type = "button"; b1.addEventListener("click", function () { PE.sendPicture("/compress", "the Compressor"); }); b2.addEventListener("click", function () { PE.sendPicture("/image-converter", "the Image Converter"); }); more.appendChild(b1); more.appendChild(document.createTextNode(" · ")); more.appendChild(b2); wrap.appendChild(more); }
		function vis() { var v = f.get(), F = I.FORMATS[v.fmt]; f.inputs.q.inp.closest(".pe-row").style.display = F.lossy ? "" : "none"; f.inputs.bg.inp.closest(".pe-row").style.display = F.alpha ? "none" : ""; }
		var t = 0, token = 0; function est() { clearTimeout(t); t = setTimeout(function () { var v = f.get(), my = ++token; info.textContent = "Calculating…"; PE.exportBlob(v.fmt, v.q / 100, { scale: v.scale / 100, bg: v.bg }).then(function (b) { if (my !== token) return; info.innerHTML = "<b>" + Math.round(d.w * v.scale / 100) + " × " + Math.round(d.h * v.scale / 100) + " px</b> · " + I.formatBytes(b.size); }).catch(function (e) { info.textContent = e.message; }); }, 250); }
		vis(); est();
		function getBlob(v) { return PE.exportBlob(v.fmt, v.q / 100, { scale: v.scale / 100, bg: v.bg }); }
		PE.modal({ title: "Export image", body: wrap, buttons: [{ label: "Copy to clipboard", act: function (m) { var v = f.get(); PE.exportBlob("png", 1, { scale: v.scale / 100 }).then(function (b) { return navigator.clipboard.write([new ClipboardItem({ "image/png": b })]); }).then(function () { PE.toast("Copied as PNG"); }).catch(function () { PE.toast("This browser can't copy images"); }); } },
			{ label: "Cancel", act: function (m) { m.close(); } }, { label: "⬇ Download", primary: true, act: function (m) { var v = f.get(); PE.savedParams.export = Object.assign({ pid: d.pid }, v); getBlob(v).then(function (b) { PE.download(b, I.cleanFileName(v.name || "image") + "." + I.FORMATS[v.fmt].ext); PE.toast("Saved"); m.close(); }).catch(function (e) { PE.toast(e.message); }); } }] });
	};
	/* ---------- export one group as its own image, on a canvas of its own size ---------- */
	PE.dlgExportGroup = function (G) {
		var d = PE.doc; if (!d) return; G = G || PE.active(); while (G && !PE.isGroup(G)) G = d.layers.filter(function (k) { return k.id === G.group; })[0];
		if (!G) { PE.toast("Select a group (or a layer inside one) first"); return; }
		var members = PE.descendants(G).filter(function (k) { return !PE.isGroup(k); }); if (!members.length) { PE.toast("This group has no layers in it"); return; }
		var gb = PE.groupBounds(G), cx0 = Math.floor(gb.x), cy0 = Math.floor(gb.y), cw = Math.max(1, Math.ceil(gb.x + gb.w) - cx0), ch = Math.max(1, Math.ceil(gb.y + gb.h) - cy0);
		var saved = PE.savedParams.groupExport || { fmt: "png", q: 90, area: "contents", fit: "fit", bg: "#ffffff", solid: false }, wrap = el("div", "pe-exp");
		var f = PE.form([{ k: "area", label: "Take from", help: "<p><b>The group's contents</b>: the smallest box around everything in the group (you can use any size below).</p><p><b>The whole canvas</b>: the full image area, with only this group showing.</p>", type: "seg", options: [["contents", "The group's contents"], ["canvas", "The whole canvas"]], val: saved.area },
			{ k: "w", label: "Canvas width", type: "number", min: 1, max: 12000, step: 1, val: cw }, { k: "h", label: "Canvas height", type: "number", min: 1, max: 12000, step: 1, val: ch },
			{ k: "fit", label: "Place the group", help: "<p><b>Fit</b>: scaled to fit inside, nothing cut off.</p><p><b>Fill</b>: scaled to cover the whole canvas, the edges may be cut off.</p><p><b>Actual size</b>: not scaled, centred.</p><p><b>Stretch</b>: squashed to the exact shape.</p>", type: "seg", options: [["fit", "Fit"], ["fill", "Fill"], ["none", "Actual size"], ["stretch", "Stretch"]], val: saved.fit },
			{ k: "solid", label: "Solid background", type: "check", val: saved.solid }, { k: "bg", label: "Background colour", type: "color", val: saved.bg },
			{ k: "fmt", label: "Format", type: "seg", options: [["png", "PNG"], ["jpg", "JPEG"], ["webp", "WebP"]], val: saved.fmt }, { k: "q", label: "Quality", type: "range", min: 30, max: 100, step: 1, val: saved.q, unit: "%" }], function () { vis(); });
		wrap.appendChild(f.el); var info = el("p", "pe-hint2", "Exports only this group (" + members.length + " layer" + (members.length > 1 ? "s" : "") + ") as its own picture, on a canvas of the size you choose. Your document is not changed.");
		wrap.appendChild(info);
		var lastArea = saved.area;
		function vis() { var v = f.get(), F = I.FORMATS[v.fmt]; f.inputs.q.inp.closest(".pe-row").style.display = F.lossy ? "" : "none"; var sol = v.solid || !F.alpha; f.inputs.bg.inp.closest(".pe-row").style.display = sol ? "" : "none"; if (v.area !== lastArea) { lastArea = v.area; f.set("w", v.area === "canvas" ? d.w : cw); f.set("h", v.area === "canvas" ? d.h : ch); } }
		vis();
		function render(v) {
			var rx = v.area === "canvas" ? 0 : cx0, ry = v.area === "canvas" ? 0 : cy0, rw = v.area === "canvas" ? d.w : cw, rh = v.area === "canvas" ? d.h : ch;
			var chain = []; for (var g = G; g; g = d.layers.filter(function (k) { return k.id === g.group; })[0]) chain.push(g); var was = chain.map(function (k) { return k.visible; }); chain.forEach(function (k) { k.visible = true; }); PE.relink();
			var src = mk(rw, rh), sx = src.getContext("2d"); sx.imageSmoothingQuality = "high";
			try { d.layers.forEach(function (L) { if (members.indexOf(L) >= 0) PE.drawLayer(sx, L, [1, 0, 0, 1, -rx, -ry], "exp", rw, rh); }); } finally { chain.forEach(function (k, i) { k.visible = was[i]; }); }
			var W = Math.max(1, Math.min(12000, Math.round(v.w))), H = Math.max(1, Math.min(12000, Math.round(v.h))), out = mk(W, H), x = out.getContext("2d"), F = I.FORMATS[v.fmt];
			if (v.solid || !F.alpha) { x.fillStyle = v.bg; x.fillRect(0, 0, W, H); }
			x.imageSmoothingQuality = "high";
			if (v.fit === "stretch") x.drawImage(src, 0, 0, W, H); else { var k = v.fit === "none" ? 1 : v.fit === "fill" ? Math.max(W / rw, H / rh) : Math.min(W / rw, H / rh); x.drawImage(src, (W - rw * k) / 2, (H - rh * k) / 2, rw * k, rh * k); }
			return out;
		}
		PE.modal({ title: "Export group: " + G.name, body: wrap, buttons: [{ label: "Cancel", act: function (m) { m.close(); } }, { label: "⬇ Download", primary: true, act: function (m) {
			var v = f.get(), F = I.FORMATS[v.fmt]; PE.savedParams.groupExport = v; render(v).toBlob(function (b) { if (!b || b.type !== F.mime) { PE.toast("This browser can't save " + F.name); return; } PE.download(b, I.cleanFileName(G.name || "group") + "." + F.ext); PE.toast("Saved"); m.close(); }, F.mime, v.q / 100); } }] });
	};
	/* ---------- layer effects (new layer under the active one) + round corners + straighten ---------- */
	function flatLayer(L) { var c = mk(L.canvas.width, L.canvas.height); PE.drawLayer(c.getContext("2d"), Object.assign({}, L, { opacity: 1, blend: "source-over", live: null, preview: null, _p: null }), [1, 0, 0, 1, 0, 0], "fl", c.width, c.height); return c; }
	function effectDialog(kind) {
		var L = PE.active(); if (!PE.doc || !L) { PE.toast("Open an image first"); return; } if (L.locked) { PE.toast("This layer is locked"); return; }
		var shadow = kind === "shadow", params = shadow ? [{ k: "c", label: "Colour", type: "color", val: "#000000" }, P2("op", "Opacity", 5, 100, 55, 1, "%"), P2("blur", "Blur", 0, 80, 14, 1, "px"), P2("dx", "Offset X", -80, 80, 6, 1, "px"), P2("dy", "Offset Y", -80, 80, 8, 1, "px")] : [{ k: "c", label: "Colour", type: "color", val: PE.fg }, P2("w", "Width", 1, 60, 6, 1, "px")];
		var wrap = el("div"), f = PE.form(params, null); wrap.appendChild(f.el); wrap.appendChild(el("p", "pe-hint2", shadow ? "Adds a separate shadow layer under this one. Set the offset to 0 and raise the blur for a glow." : "Adds a separate outline layer under this one (follows the shape of the layer's pixels)."));
		PE.modal({ title: shadow ? "Drop shadow" : "Outline", body: wrap, buttons: [{ label: "Cancel", act: function (m) { m.close(); } }, { label: "Add", primary: true, act: function (m) { var v = f.get(); m.close(); makeEffect(L, kind, v); } }] });
	}
	function makeEffect(L, kind, v) {
		PE.bake(L); var src = flatLayer(L), W = src.width, H = src.height, o = PE.origin(L), shadow = kind === "shadow", mg = shadow ? Math.ceil(v.blur * 2 + Math.max(Math.abs(v.dx), Math.abs(v.dy)) + 2) : Math.ceil(v.w + 2), c = mk(W + mg * 2, H + mg * 2), x = c.getContext("2d");
		if (shadow) { var rgb = P.hexToRgb(v.c); x.shadowColor = "rgba(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + "," + v.op / 100 + ")"; x.shadowBlur = v.blur; x.shadowOffsetX = 20000 + v.dx; x.shadowOffsetY = v.dy; x.drawImage(src, mg - 20000, mg); }
		else { var sil = mk(W, H), sx = sil.getContext("2d"); sx.drawImage(src, 0, 0); sx.globalCompositeOperation = "source-in"; sx.fillStyle = v.c; sx.fillRect(0, 0, W, H); var steps = Math.max(16, Math.round(v.w * 6)); for (var i = 0; i < steps; i++) { var a = i / steps * Math.PI * 2; x.drawImage(sil, mg + Math.cos(a) * v.w, mg + Math.sin(a) * v.w); } x.drawImage(sil, mg, mg); }
		var N = PE.makeLayer({ canvas: c, x: o.x - mg, y: o.y - mg, name: (shadow ? "Shadow of " : "Outline of ") + L.name }); PE.addLayer(N, PE.indexOf(L)); PE.setActive(L.id); PE.commit(shadow ? "Drop shadow" : "Outline");
	}
	PE.dlgEffect = effectDialog;
	PE.dlgRoundCorners = function () {
		var L = PE.active(); if (!PE.doc || !L) { PE.toast("Open an image first"); return; } if (!PE.prepare(L, false, true)) return;
		var w = L.canvas.width, h = L.canvas.height, mx = Math.floor(Math.min(w, h) / 2), wrap = el("div"), f = PE.form([P2("r", "Radius", 0, mx, Math.min(24, mx), 1, "px")], function () { pv.update(); }); wrap.appendChild(f.el);
		function round(d, W, Hh, sc) { var r = f.get().r * sc, c = mk(W, Hh), x = c.getContext("2d"); x.putImageData(new ImageData(d, W, Hh), 0, 0); x.globalCompositeOperation = "destination-in"; x.beginPath(); x.moveTo(r, 0); x.arcTo(W, 0, W, Hh, r); x.arcTo(W, Hh, 0, Hh, r); x.arcTo(0, Hh, 0, 0, r); x.arcTo(0, 0, W, 0, r); x.closePath(); x.fill(); d.set(x.getImageData(0, 0, W, Hh).data); }
		var pv = previewer(round); if (!pv) return; var st = {};
		PE.modal({ title: "Round corners", body: wrap, noFocus: true, onClose: keepOnClose(pv, st, function () { pv.apply("Round corners"); }), buttons: [cancelBtn(st), { label: "Apply", primary: true, act: function (m) { st.done = true; pv.apply("Round corners"); m.close(); } }] });
	};
	PE.dlgStraighten = function () {
		var d = PE.doc; if (!d) return; var wrap = el("div"), f = PE.form([P2("a", "Angle", -45, 45, 0, 0.1, "°"), { k: "ex", label: "Grow canvas to fit", type: "check", val: false }], null); wrap.appendChild(f.el); wrap.appendChild(el("p", "pe-hint2", "Rotates every layer about the centre of the image. Use it to level a tilted horizon. Without “Grow canvas”, the corners are cropped."));
		PE.modal({ title: "Rotate / straighten image", body: wrap, buttons: [{ label: "Cancel", act: function (m) { m.close(); } }, { label: "Rotate", primary: true, act: function (m) { var v = f.get(); m.close(); PE.rotateArbitrary(v.a, v.ex); } }] });
	};
	PE.rotateArbitrary = function (deg, expand) {
		if (!deg) return; var d = PE.doc, a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), W = d.w, H = d.h, nw = W, nh = H;
		if (expand) { nw = Math.ceil(Math.abs(W * c) + Math.abs(H * s)); nh = Math.ceil(Math.abs(W * s) + Math.abs(H * c)); }
		d.layers.forEach(function (L) { var dx = L.cx - W / 2, dy = L.cy - H / 2; L.cx = nw / 2 + dx * c - dy * s; L.cy = nh / 2 + dx * s + dy * c; L.rot += a; });
		d.w = nw; d.h = nh; PE.sel = null; PE.emit("sel"); PE.emit("docsize"); PE.commit("Rotate " + deg + "°"); PE.fit();
	};

	/* ---------- export all comps as a set of pictures (one ZIP) ---------- */
	PE.dlgExportComps = function () {
		var d = PE.doc; if (!d) return; var comps = d.comps || []; if (!comps.length) { PE.toast("Save some comps first (Comps tab, + Save current view)"); return; }
		var saved = PE.savedParams.expc || { fmt: "jpg", q: 90, mode: "doc", w: 1280, pat: "{project}-{n}-{comp}", bg: "#ffffff" };
		var wrap = el("div"), f = PE.form([{ k: "fmt", label: "Format", type: "seg", options: [["png", "PNG"], ["jpg", "JPEG"], ["webp", "WebP"]], val: saved.fmt }, { k: "q", label: "Quality", type: "range", min: 30, max: 100, step: 1, val: saved.q, unit: "%" }, { k: "mode", label: "Size", type: "select", options: [["doc", "Same as the image (" + d.w + " × " + d.h + ")"], ["width", "Fixed width"]], val: saved.mode }, { k: "w", label: "Width (px)", type: "number", val: saved.w, min: 16, max: 8000 }, { k: "bg", label: "Background (JPEG)", type: "color", val: saved.bg }, { k: "pat", label: "File names", type: "text", val: saved.pat }], function () { vis(); });
		wrap.appendChild(f.el); function vis() { var v = f.get(); f.inputs.q.inp.closest(".pe-row").style.display = I.FORMATS[v.fmt].lossy ? "" : "none"; f.inputs.bg.inp.closest(".pe-row").style.display = I.FORMATS[v.fmt].alpha ? "none" : ""; f.inputs.w.inp.closest(".pe-row").style.display = v.mode === "width" ? "" : "none"; } vis();
		var list = el("div", "pe-complist"); comps.forEach(function (c, i) { var r = el("label", "pe-row pe-row--check"); var cb = el("input"); cb.type = "checkbox"; cb.checked = true; cb.dataset.i = i; r.appendChild(el("span", "pe-row-l", esc((i + 1) + ". " + c.name))); r.appendChild(cb); list.appendChild(r); }); wrap.appendChild(el("p", "pe-hint2", "Comps to export:")); wrap.appendChild(list); var st = el("p", "pe-hint2"); wrap.appendChild(st);
		PE.modal({ title: "Export all comps", body: wrap, buttons: [{ label: "Cancel", act: function (m) { m.close(); } }, { label: "⬇ Download ZIP", primary: true, act: function (m) {
			var v = f.get(), picked = []; list.querySelectorAll("input").forEach(function (cb) { if (cb.checked) picked.push(comps[+cb.dataset.i]); }); if (!picked.length) { PE.toast("Tick at least one comp"); return; }
			PE.savedParams.expc = v; var back = { st: PE.compCapture() }, files = [], used = {}, F = I.FORMATS[v.fmt], scale = v.mode === "width" ? v.w / d.w : 1, i = 0;
			function next() {
				if (i >= picked.length) { PE.compApplyState(back); PE.emit("comps"); var out = files.length === 1 ? new Blob([files[0].data], { type: F.mime }) : new Blob([I.zipStore(files)], { type: "application/zip" }); PE.download(out, files.length === 1 ? files[0].name : I.cleanFileName(d.name) + "-comps.zip"); PE.toast(files.length + " picture" + (files.length === 1 ? "" : "s") + " saved"); m.close(); return Promise.resolve(); }
				var c = picked[i++]; st.textContent = "Rendering " + i + " of " + picked.length + ": " + c.name; PE.compApplyState(c);
				return new Promise(function (res) { setTimeout(res, 20); }).then(function () { return PE.exportBlob(v.fmt, v.q / 100, { scale: scale, bg: v.bg }); }).then(function (b) { return b.arrayBuffer(); }).then(function (ab) {
					var nm = v.pat.replace(/\{project\}/g, I.baseName(d.name)).replace(/\{n\}/g, String(i)).replace(/\{comp\}/g, c.name); files.push({ name: I.uniqueName(I.cleanFileName(nm) + "." + F.ext, used), data: new Uint8Array(ab) }); return next(); });
			}
			next().catch(function (e) { PE.compApplyState(back); st.textContent = "Could not export: " + (e && e.message ? e.message : e); });
		} }] });
	};

	PE.download = function (blob, name) { var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000); };

	/* ---------- share as a link: Litterbox (up to 3 days) with an automatic fallback to the mes.fm 1-hour picture host ---------- */
	function shrinkJpeg(maxBytes) {   // a JPEG of the whole image that fits maxBytes (steps the quality, then the size, down)
		var scale = Math.min(1, 1600 / Math.max(PE.doc.w, PE.doc.h)), q = 0.88, tries = 0;
		return new Promise(function (res, rej) {
			(function step() { PE.exportBlob("jpg", q, { scale: scale, bg: "#ffffff" }).then(function (b) { if (b.size <= maxBytes) return res(b); if (++tries > 10) return rej(new Error("The picture is too big to shrink enough")); if (q > 0.55) q -= 0.1; else scale *= 0.8; step(); }).catch(rej); })();
		});
	}
	PE.dlgShare = function () {
		var d = PE.doc; if (!d) return;
		var wrap = el("div", "pe-exp"), f = PE.form([
			{ k: "host", label: "Send it to", help: "<p><b>Litterbox</b> is a free temporary file host (catbox.moe). It keeps the picture at full quality for the time you choose, up to 3 days.</p><p><b>mes.fm</b> keeps a smaller copy (a JPEG under 700 KB) for exactly 1 hour at a private link. It is the fallback if Litterbox is busy or down, and is deleted automatically.</p>", type: "select", options: [["lb", "Litterbox (up to 3 days, full quality)"], ["mes", "mes.fm (1 hour, shrunk to a small JPEG)"]], val: "lb" },
			{ k: "fmt", label: "Format", help: HELP_FMT, type: "seg", options: [["png", "PNG"], ["jpg", "JPEG"]], val: "png" },
			{ k: "life", label: "Link lasts", help: "How long the link keeps working before the picture is deleted. Only for Litterbox: the mes.fm link always lasts 1 hour.", type: "select", options: [["1h", "1 hour"], ["12h", "12 hours"], ["24h", "1 day"], ["72h", "3 days"]], val: "72h" },
			{ k: "scale", label: "Size", help: "Shrinks the picture before it is uploaded. Smaller uploads faster and fails less often. 100% = the full image.", type: "range", min: 10, max: 100, step: 5, val: 100, unit: "%" }], null);
		wrap.appendChild(f.el);
		wrap.appendChild(el("p", "pe-hint2", "This uploads a copy of the whole image to a free temporary host and gives you a link. <b>Anyone who has the link can see the picture</b>, and it is deleted automatically when the time is up. MES does not keep it. Don't share anything private."));
		wrap.appendChild(el("p", "pe-hint2", "Want a link that never expires? <b>Copy for Snipboard</b> copies the picture and opens <b>snipboard.io</b>: click on that page and press Ctrl+V (Cmd+V on a Mac) and Snipboard gives you its own permanent link. Snipboard has no upload service we can call for you, so that last paste is yours."));
		var out = el("div", "pe-share-out"); wrap.appendChild(out);
		var busy = false, link = "";
		function show(url, note) {
			link = url; out.innerHTML = ""; var inp = el("input"); inp.type = "text"; inp.readOnly = true; inp.value = url; inp.style.cssText = "width:100%;margin-top:.6em"; inp.addEventListener("focus", function () { inp.select(); }); out.appendChild(inp); if (note) out.appendChild(el("p", "pe-hint2", esc(note))); inp.focus(); inp.select();
		}
		function viaLitterbox(v) {
			return PE.exportBlob(v.fmt, 0.92, { scale: v.scale / 100, bg: "#ffffff" }).then(function (b) {
				if (b.size > 190 * 1024 * 1024) throw new Error("Too big: choose a smaller size");
				var fd = new FormData(); fd.append("reqtype", "fileupload"); fd.append("time", v.life); fd.append("fileToUpload", b, "mes-photo." + (v.fmt === "jpg" ? "jpg" : "png"));
				return fetch("https://litterbox.catbox.moe/resources/internals/api.php", { method: "POST", body: fd });
			}).then(function (r) { return r.text().then(function (t) { if (!r.ok || !/^https:\/\//.test(t.trim())) throw new Error("Litterbox said " + r.status + (/^</.test(t.trim()) ? "" : ": " + t.trim().slice(0, 80))); return t.trim(); }); });
		}
		function viaMes() {
			return shrinkJpeg(650000).then(function (b) { return fetch("/api/image-temp", { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: b }); })
				.then(function (r) { if (!r.ok) throw new Error("mes.fm said " + r.status); return r.json(); }).then(function (j) { if (!j || !j.url) throw new Error("mes.fm gave no link"); return j.url; });
		}
		var m = PE.modal({ title: "Share as a link", body: wrap, buttons: [{ label: "Close", act: function (m) { m.close(); } },
			{ label: "Copy link", act: function () { if (!link) { PE.toast("Upload first"); return; } (navigator.clipboard ? navigator.clipboard.writeText(link) : Promise.reject()).then(function () { PE.toast("Link copied"); }).catch(function () { PE.toast("Select the link and press Ctrl+C"); }); } },
			{ label: "Copy for Snipboard", act: function () {
				var w = window.open("about:blank", "_blank"), v = f.get();   // opened inside the click so a pop-up blocker lets it through
				// the clipboard item is handed over as a PROMISE inside the click: browsers only allow the copy while the click still counts, and rendering a big image takes longer than that
				var png = PE.exportBlob("png", 0.92, { scale: v.scale / 100, bg: "#ffffff" }), done = false;
				try {
					navigator.clipboard.write([new ClipboardItem({ "image/png": png })]).then(function () { done = true; PE.toast("Picture copied: press Ctrl/Cmd+V on the Snipboard page"); if (w) w.location.href = "https://snipboard.io/"; }, function () {
						if (w) w.location.href = "https://snipboard.io/"; PE.toast("The browser would not copy the picture. Use Export to download it, then drag it onto the Snipboard page.");
					});
				} catch (e) { if (w) w.location.href = "https://snipboard.io/"; PE.toast("This browser cannot copy pictures. Use Export, then drag the file onto the Snipboard page."); }
			} },
			{ label: "Upload and get link", primary: true, act: function () {
				if (busy) return; busy = true; var v = f.get(); out.textContent = "Uploading…";
				var first = v.host === "mes" ? viaMes() : viaLitterbox(v);
				first.catch(function (e) { if (v.host === "mes") throw e; out.textContent = "Litterbox did not accept it (" + (e && e.message ? e.message : "no answer") + "). Trying mes.fm instead…"; return viaMes().then(function (u) { u = { url: u }; return u; }); })
				.then(function (url) { busy = false; var fallback = typeof url === "object"; var u = fallback ? url.url : url; show(u, fallback ? "Litterbox failed, so this link is on mes.fm: a smaller JPEG that lasts 1 hour." : (v.host === "mes" ? "This link lasts 1 hour." : "")); navigator.clipboard && navigator.clipboard.writeText(u).then(function () { PE.toast("Link copied"); }).catch(function () {}); })
				.catch(function (e) { busy = false; out.textContent = "Couldn't upload: " + (e && e.message ? e.message : "the host did not answer") + ". Try a smaller size, or download the picture and use another site."; });
			} }] });
	};
})();

/* MES Photo Editor: AI background removal, running in the browser (nothing is uploaded). transformers.js 3.7.6 (jsDelivr, loaded on first use) runs one of two open models:
 * IS-Net "general use" (Apache-2.0, any object; WebGPU fp16 88 MB or CPU int8 46 MB) or MODNet (Apache-2.0, people, 6.6 MB). Models come from huggingface.co and are cached by the browser
 * (Cache API), so the download happens once. (BiRefNet was tried and fails on GPUs with <= 10 storage buffers per shader stage, i.e. Apple GPUs; RMBG / ISNet-ONNX are non-commercial / AGPL.) */
(function () {
	"use strict";
	var PE = window.PE, mk = PE.mk, el = PE.el, esc = PE.esc;
	var LIB = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.6/dist/transformers.min.js", T = null, cache = {};
	var MODELS = { object: { id: "Ko033/isnet-general-use-onnx", label: "Any object (best quality)", mb: function (gpu) { return gpu ? 88 : 46; } }, people: { id: "Xenova/modnet", label: "People and portraits (small, fast)", mb: function () { return 7; }, dtype: "uint8", dev: "wasm" } };
	function hasGpu() { return !!(navigator.gpu); }
	function gpuF16() { return (navigator.gpu ? navigator.gpu.requestAdapter().then(function (a) { return !!(a && a.features.has("shader-f16")); }).catch(function () { return false; }) : Promise.resolve(false)); }
	/* our apps bring their own engine (photo-ai.js: the same models without transformers.js, so nothing but a model is ever downloaded) */
	function local() { return PE.aiEngine || null; }
	function loadLib() { return T ? Promise.resolve(T) : new Function("u", "return import(u)")(LIB).then(function (m) { T = m; return m; }); }
	function getModel(kind, onProgress) {
		if (local()) return local().get(kind, onProgress);
		return Promise.all([loadLib(), gpuF16()]).then(function (r) {
			var M = MODELS[kind], gpu = r[1] && !M.dev, key = kind + (gpu ? ":gpu" : ":cpu"); if (cache[key]) return cache[key];
			var opts = { progress_callback: onProgress, dtype: M.dtype || (gpu ? "fp16" : "q8"), device: M.dev || (gpu ? "webgpu" : "wasm") };
			function load(o) { return Promise.all([T.AutoModel.from_pretrained(M.id, o), T.AutoProcessor.from_pretrained(M.id)]).then(function (a) { return { model: a[0], proc: a[1], gpu: o.device === "webgpu" }; }); }
			return load(opts).catch(function (e) { if (!gpu) throw e; return load({ progress_callback: onProgress, dtype: "q8", device: "wasm" }); }).then(function (m) { return (cache[key] = m); });
		});
	}
	/* canvas -> Float32 mask [0..1] at the model's output size */
	function infer(m, canvas, onStatus) {
		if (local()) { onStatus("Finding the subject…"); return local().infer(m, canvas); }
		return Promise.resolve(T.RawImage.fromCanvas(canvas)).then(function (img) { return m.proc(img); }).then(function (inp) {
			var s = m.model.sessions.model, feed = {}; feed[s.inputNames[0]] = inp.pixel_values; onStatus("Finding the subject…");
			return m.model(feed).then(function (res) {
				var o = res[s.outputNames[0]], dims = o.dims, h = dims[dims.length - 2], w = dims[dims.length - 1];
				return Promise.resolve(o.data).then(function (d) { return { d: d, w: w, h: h }; });
			});
		});
	}
	function smooth(t, a, b) { t = Math.min(1, Math.max(0, (t - a) / (b - a))); return t * t * (3 - 2 * t); }
	/* raw float mask -> canvas (black, alpha = mask) at the target size, with min-max normalisation and an edge style */
	function maskCanvas(r, W, H, edge) {
		var mn = 1e9, mx = -1e9, i, n = r.w * r.h; for (i = 0; i < n; i++) { var v = r.d[i]; if (v < mn) mn = v; if (v > mx) mx = v; }
		var rg = Math.max(1e-6, mx - mn), c = mk(r.w, r.h), x = c.getContext("2d"), id = x.createImageData(r.w, r.h), a = id.data, lo = edge === "sharp" ? 0.4 : edge === "soft" ? 0 : 0.12, hi = edge === "sharp" ? 0.6 : edge === "soft" ? 1 : 0.88;
		for (i = 0; i < n; i++) { var t = (r.d[i] - mn) / rg; a[i * 4 + 3] = Math.round(255 * (edge === "soft" ? t : smooth(t, lo, hi))); }
		x.putImageData(id, 0, 0); var out = mk(W, H), ox = out.getContext("2d"); ox.imageSmoothingEnabled = true; ox.imageSmoothingQuality = "high"; ox.drawImage(c, 0, 0, W, H); return out;
	}
	PE.aiRemoveBackground = function () {
		var L = PE.active(); if (!PE.doc || !L) { PE.toast("Open an image first"); return; }
		if (L.locked) { PE.toast("This layer is locked"); return; }
		var wrap = el("div"), gpuNote = hasGpu();
		var f = PE.form([{ k: "model", label: "Picture type", type: "select", options: [["object", MODELS.object.label], ["people", MODELS.people.label]], val: PE.savedParams.ai ? PE.savedParams.ai.model : "object" },
			{ k: "result", label: "Result", type: "select", options: [["mask", "Hide the background with a layer mask (editable)"], ["cut", "Cut it out permanently"], ["sel", "Select the subject only"]], val: PE.savedParams.ai ? PE.savedParams.ai.result : "mask" },
			{ k: "edge", label: "Edge", type: "seg", options: [["soft", "Soft"], ["normal", "Normal"], ["sharp", "Sharp"]], val: PE.savedParams.ai ? PE.savedParams.ai.edge : "normal" }], function () { size(); });
		wrap.appendChild(f.el); var note = el("p", "pe-hint2"), bar = el("div", "pe-aibar"), fill = el("i"), st = el("div", "pe-hint2"); bar.appendChild(fill); bar.hidden = true; wrap.appendChild(note); wrap.appendChild(bar); wrap.appendChild(st);
		function size() { var M = MODELS[f.get().model]; if (local()) { note.textContent = local().note(f.get().model); return; } note.textContent = "First use downloads a small AI model (about " + M.mb(gpuNote) + " MB, from huggingface.co) and keeps it in your browser, so later runs start instantly. Your picture never leaves your device."; } size();
		var busy = false, cancelled = false, run;
		var m = PE.modal({ title: "Remove background (AI)", body: wrap, sticky: true, onClose: function () { cancelled = true; }, buttons: [{ label: "Cancel", act: function (mm) { mm.close(); } }, { label: "Remove background", primary: true, act: function (mm) { if (busy) return; go(mm); } }] });
		function go(mm) {
			var v = f.get(); PE.savedParams.ai = v; busy = true; var btns = mm.el.querySelectorAll(".pe-dlg-f .pe-btn"); btns[1].disabled = true; btns[1].textContent = "Working…"; bar.hidden = false; var last = {};
			function prog(p) { if (p && p.status === "progress" && p.total > 1e6) { last[p.file] = p; var l = 0, t = 0; for (var k in last) { l += last[k].loaded; t += last[k].total; } fill.style.width = (100 * l / t) + "%"; st.textContent = "Downloading model… " + Math.round(l / 1e6) + " of " + Math.round(t / 1e6) + " MB"; } }
			PE.bake(L); var src = mk(L.canvas.width, L.canvas.height); PE.drawLayer(src.getContext("2d"), Object.assign({}, L, { opacity: 1, blend: "source-over", mask: null, live: null, preview: null, _p: null }), [1, 0, 0, 1, 0, 0], "ai", src.width, src.height);
			st.textContent = "Loading the AI engine…";
			getModel(v.model, prog).then(function (mod) { fill.style.width = "100%"; st.textContent = "Analysing…"; return infer(mod, src, function (t) { st.textContent = t; }); }).then(function (r) {
				if (cancelled) return; var mc = maskCanvas(r, src.width, src.height, v.edge), o = PE.origin(L);
				if (v.result === "sel") { var sc = mk(PE.doc.w, PE.doc.h); sc.getContext("2d").drawImage(mc, o.x, o.y); var sx = sc.getContext("2d"); sx.globalCompositeOperation = "source-in"; sx.fillStyle = "#fff"; sx.fillRect(0, 0, sc.width, sc.height); PE.selCombine(sc, "new"); PE.commit("Select subject (AI)"); }
				else if (v.result === "cut") { var x = L.canvas.getContext("2d"); x.save(); x.globalCompositeOperation = "destination-in"; x.drawImage(mc, 0, 0); x.restore(); if (L.mask) { var mx = L.mask.getContext("2d"); } L.rev++; PE.markAi(L, "background removed"); PE.commit("Remove background (AI)"); }
				else { if (L.mask) { var ex = L.mask.getContext("2d"); ex.save(); ex.globalCompositeOperation = "destination-in"; ex.drawImage(mc, 0, 0); ex.restore(); } else L.mask = mc; L.editMask = true; L.rev++; PE.markAi(L, "background masked"); PE.commit("Remove background (AI)"); }
				PE.emit("layers"); PE.invalidate(); mm.close(); PE.toast(v.result === "mask" ? "Done. Paint on the mask to fix edges: brush reveals, eraser hides." : "Done");
			}).catch(function (e) { busy = false; btns[1].disabled = false; btns[1].textContent = "Try again"; bar.hidden = true; st.textContent = "Could not run the AI model: " + (e && e.message ? e.message : e) + (/fetch|network|load/i.test(String(e && e.message)) ? " (check your connection)" : ""); });
		}
	};
})();

/* MES Photo Editor: shared onnxruntime-web helpers for the AI tools that run plain ONNX files (object erase, upscaling). onnxruntime-web 1.22.0 from jsDelivr (`ort.all.min.js`: WebGPU + wasm);
 * models are fetched once with a progress callback and kept with the Cache API (`mes-photo-editor-models`). A session tries WebGPU first and falls back to wasm if creating it or running it fails
 * (some GPUs, e.g. Apple's, lack features a model needs). */
(function () {
	"use strict";
	var PE = window.PE, ORT = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/ort.all.min.js", CACHE = "mes-photo-editor-models", ortP = null, sessions = {};
	var rt = PE.aiRt = {
		ort: function () { return window.ort ? Promise.resolve(window.ort) : (ortP = ortP || new Promise(function (res, rej) { var s = document.createElement("script"); s.src = ORT; s.onload = function () { res(window.ort); }; s.onerror = function () { ortP = null; rej(new Error("Could not load the AI engine (offline?)")); }; document.head.appendChild(s); })); },
		fetchModel: function (url, mb, onProg) {
			var own = PE.localModels && PE.localModels[url]; if (own) return fetch(own).then(function (r) { return r.arrayBuffer(); });   // packed into our apps
			var c = window.caches ? caches.open(CACHE).catch(function () { return null; }) : Promise.resolve(null);
			return c.then(function (cache) {
				return (cache ? cache.match(url) : Promise.resolve(null)).then(function (hit) {
					if (hit) return hit.arrayBuffer();
					return fetch(url).catch(function (e) { throw rt.offline(mb) || e; }).then(function (r) {
						if (!r.ok) throw new Error("Model download failed (" + r.status + ")"); var total = +r.headers.get("content-length") || mb * 1e6, rd = r.clone().body.getReader(), got = 0, parts = [];
						function pump() { return rd.read().then(function (x) { if (x.done) return; parts.push(x.value); got += x.value.length; onProg(got, total); return pump(); }); }
						return pump().then(function () { var buf = new Uint8Array(got), p = 0; parts.forEach(function (a) { buf.set(a, p); p += a.length; }); if (cache) cache.put(url, new Response(buf, { headers: { "content-type": "application/octet-stream" } })).catch(function () {}); return buf.buffer; });
					});
				});
			});
		},
		/* the plain answer when a model is still missing and there is no connection */
		offline: function (mb) { return new Error("this tool downloads its AI model once (" + Math.round(mb) + " MB), and there is no connection to it right now. Connect to the internet and try again; after that it works offline too"); },
		/* -> {run(feeds) -> outputs, provider} */
		session: function (key, url, mb, onProg, forceWasm) {
			var s = sessions[key]; if (s && !forceWasm) return Promise.resolve(s);
			return Promise.all([rt.ort(), rt.fetchModel(url, mb, onProg)]).then(function (r) {
				var ort = r[0], bytes = r[1], tries = forceWasm || (s && s.provider === "wasm") || !navigator.gpu ? ["wasm"] : ["webgpu", "wasm"];
				function next(i) { return ort.InferenceSession.create(bytes, { executionProviders: [tries[i]] }).then(function (sess) { var o = { sess: sess, provider: tries[i], ort: ort, key: key, url: url, mb: mb, bytes: bytes }; sessions[key] = o; return o; }, function (e) { if (i + 1 < tries.length) return next(i + 1); throw e; }); }
				return next(0);
			});
		},
		/* run with automatic fallback from WebGPU to wasm */
		run: function (o, feeds) {
			return o.sess.run(feeds).then(function (out) { return { out: out, o: o }; }, function (e) {
				if (o.provider !== "webgpu") throw e;
				return rt.session(o.key, o.url, o.mb, function () {}, true).then(function (o2) { return o2.sess.run(feeds).then(function (out) { return { out: out, o: o2 }; }); });
			});
		}
	};
})();

/* MES Photo Editor: AI object erase (inpainting), in the browser. Paint over what you want gone (or use a selection), press Erase: LaMa fills the area from its surroundings.
 * LaMa (Apache-2.0) as OpenCV's 93 MB ONNX build (huggingface.co/opencv/inpainting_lama, derived from Carve/LaMa-ONNX), run by onnxruntime-web 1.22.0 (jsDelivr; WebGPU when it works,
 * else wasm). The model works on 512 x 512, so a window around the marked area (with context) is resampled to 512, filled, resampled back, and only the marked area (grown 2 px,
 * feathered) is copied over the original: everything else keeps its exact pixels. The model file is cached with the Cache API after the first download. */
(function () {
	"use strict";
	var PE = window.PE, P = window.MESPixel, mk = PE.mk, el = PE.el;
	var MODEL = "https://huggingface.co/opencv/inpainting_lama/resolve/main/inpainting_lama_2025jan.onnx", MB = 92.6;
	var provider = "", marks = null, busy = false, stroke = null;
	var SESSKEY = "lama";
	function getSession(onProg) { return PE.aiRt.session(SESSKEY, MODEL, MB, onProg).then(function (o) { provider = o.provider; return o; }); }
	function runSafe(o, img, msk) {
		var ort = o.ort, feeds = { image: new ort.Tensor("float32", img, [1, 3, 512, 512]), mask: new ort.Tensor("float32", msk, [1, 1, 512, 512]) };
		return PE.aiRt.run(o, feeds).then(function (r) { provider = r.o.provider; return r.out.output.data; });
	}

	/* mask (Uint8, document size) -> filled pixels in the active layer */
	function inpaint(L, o, docMask, status) {
		PE.bake(L); var d = PE.doc, og = PE.origin(L), lw = L.canvas.width, lh = L.canvas.height, x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1, y, x;
		for (y = 0; y < d.h; y++) for (x = 0; x < d.w; x++) if (docMask[y * d.w + x]) { var lx = x - og.x, ly = y - og.y; if (lx < 0 || ly < 0 || lx >= lw || ly >= lh) continue; if (lx < x0) x0 = lx; if (lx > x1) x1 = lx; if (ly < y0) y0 = ly; if (ly > y1) y1 = ly; }
		if (x1 < 0) { PE.toast("Mark the object on this layer first"); return Promise.resolve(false); }
		var bw = x1 - x0 + 1, bh = y1 - y0 + 1, want = Math.max(bw, bh) + Math.max(96, Math.round(Math.max(bw, bh) * 0.6)), S = Math.max(512, want), ww = Math.min(S, lw), wh = Math.min(S, lh);
		var wx = Math.round(Math.min(Math.max(0, (x0 + x1) / 2 - ww / 2), lw - ww)), wy = Math.round(Math.min(Math.max(0, (y0 + y1) / 2 - wh / 2), lh - wh));
		var win = mk(ww, wh); win.getContext("2d").drawImage(L.canvas, wx, wy, ww, wh, 0, 0, ww, wh);
		var wm = new Uint8Array(ww * wh); for (y = 0; y < wh; y++) { var dy = y + wy + og.y; if (dy < 0 || dy >= d.h) continue; for (x = 0; x < ww; x++) { var dx = x + wx + og.x; if (dx >= 0 && dx < d.w && docMask[dy * d.w + dx]) wm[y * ww + x] = 255; } }
		var mc = mk(ww, wh), mid = mc.getContext("2d").createImageData(ww, wh); for (var i = 0; i < wm.length; i++) { mid.data[i * 4 + 3] = wm[i]; } mc.getContext("2d").putImageData(mid, 0, 0);
		var a512 = PE.resample(win, 512, 512), m512 = mk(512, 512); m512.getContext("2d").imageSmoothingEnabled = true; m512.getContext("2d").drawImage(mc, 0, 0, 512, 512);
		var ad = a512.getContext("2d").getImageData(0, 0, 512, 512).data, md = m512.getContext("2d").getImageData(0, 0, 512, 512).data, n = 512 * 512, img = new Float32Array(3 * n), msk = new Float32Array(n), mu = new Uint8Array(n);
		for (i = 0; i < n; i++) { img[i] = ad[i * 4] / 255; img[n + i] = ad[i * 4 + 1] / 255; img[2 * n + i] = ad[i * 4 + 2] / 255; mu[i] = md[i * 4 + 3] > 40 ? 255 : 0; }
		mu = P.growShrinkMask(mu, 512, 512, 2, true); for (i = 0; i < n; i++) msk[i] = mu[i] ? 1 : 0;
		status("Filling in the area… " + (provider === "wasm" ? "(about 15 seconds on this device)" : ""));
		return runSafe(o, img, msk).then(function (out) {
			var rc = mk(512, 512), rid = rc.getContext("2d").createImageData(512, 512); for (var k = 0; k < n; k++) { rid.data[k * 4] = out[k]; rid.data[k * 4 + 1] = out[n + k]; rid.data[k * 4 + 2] = out[2 * n + k]; rid.data[k * 4 + 3] = 255; } rc.getContext("2d").putImageData(rid, 0, 0);
			var res = mk(ww, wh), rx = res.getContext("2d"); rx.imageSmoothingQuality = "high"; rx.drawImage(rc, 0, 0, ww, wh);
			var soft = P.featherMask(P.growShrinkMask(wm, ww, wh, 2, true), ww, wh, 3), sc = mk(ww, wh), sid = sc.getContext("2d").createImageData(ww, wh); for (var j = 0; j < soft.length; j++) sid.data[j * 4 + 3] = soft[j]; sc.getContext("2d").putImageData(sid, 0, 0);
			rx.globalCompositeOperation = "destination-in"; rx.drawImage(sc, 0, 0); var lx2 = L.canvas.getContext("2d"); lx2.drawImage(res, wx, wy); L.rev++; PE.markAi(L, "object erased"); PE.commit("Erase object (AI)"); return true;
		});
	}

	/* the dialog that shows progress while the model downloads and runs */
	function process(docMask) {
		var L = PE.active(); if (!PE.doc || !L) { PE.toast("Open an image first"); return; } if (L.locked) { PE.toast("This layer is locked"); return; } if (L.type === "text") { PE.toast("Rasterize the text layer first"); return; } if (busy) return;
		busy = true; var wrap = el("div"), st = el("div", "pe-hint2"), bar = el("div", "pe-aibar"), fill = el("i"); bar.appendChild(fill); wrap.appendChild(el("p", "pe-hint2", "Everything runs on your device. The first time, a " + Math.round(MB) + " MB AI model is downloaded and kept in your browser.")); wrap.appendChild(bar); wrap.appendChild(st); st.textContent = "Loading the AI engine…";
		var m = PE.modal({ title: "Erase object (AI)", body: wrap, sticky: true, onClose: function () { busy = false; } });
		getSession(function (got, total) { fill.style.width = (100 * got / total) + "%"; st.textContent = "Downloading the model… " + Math.round(got / 1e6) + " of " + Math.round(total / 1e6) + " MB"; }).then(function (o) { fill.style.width = "100%"; return inpaint(L, o, docMask, function (t) { st.textContent = t; }); })
			.then(function (ok) { busy = false; m.close(true); if (ok) { clearMarks(); PE.toast("Erased. Undo with Ctrl+Z if you want it back."); } })
			.catch(function (e) { busy = false; st.textContent = "Could not erase: " + (e && e.message ? e.message : e); var b = el("button", "pe-btn", "Close"); b.type = "button"; b.addEventListener("click", function () { m.close(true); }); wrap.appendChild(b); });
	}

	/* ---------- marks (what to erase) ---------- */
	function ensureMarks() { var d = PE.doc; if (!d) return null; if (!marks || marks.width !== d.w || marks.height !== d.h) marks = mk(d.w, d.h); return marks; }
	function clearMarks() { if (marks) marks.getContext("2d").clearRect(0, 0, marks.width, marks.height); PE.invalidateOverlay(); }
	function marksMask() { var d = PE.doc; if (!marks || marks.width !== d.w || marks.height !== d.h) return null; var id = marks.getContext("2d").getImageData(0, 0, d.w, d.h).data, m = new Uint8Array(d.w * d.h), any = false; for (var i = 0; i < m.length; i++) if (id[i * 4 + 3] > 127) { m[i] = 255; any = true; } return any ? m : null; }
	PE.aiEraseRun = function () { var m = marksMask(); if (!m && PE.sel) m = PE.selMask().slice ? new Uint8Array(PE.selMask()) : null; if (!m) { PE.toast("Paint over the object you want to remove first (or make a selection)"); return; } process(m); };
	function seg(a, b, o) { var x = marks.getContext("2d"); x.lineCap = "round"; x.lineJoin = "round"; x.lineWidth = PE.opt.objerase.size; if (o.alt) { x.globalCompositeOperation = "destination-out"; } x.strokeStyle = "#ff2d2d"; x.beginPath(); x.moveTo(a.x, a.y); x.lineTo(b.x, b.y); x.stroke(); x.globalCompositeOperation = "source-over"; }
	/* box marks (2026-12-09, /edits 928107935ed6: watermarks are usually a box in a corner or across the middle): drag a box, or press a quick corner button */
	var boxDrag = null;
	function fillBox(x0, y0, w, h) { ensureMarks(); var x = marks.getContext("2d"); x.fillStyle = "#ff2d2d"; x.fillRect(x0, y0, w, h); PE.invalidateOverlay(); }
	function quickBox(kind) { var d = PE.doc; if (!d) { PE.toast("Open a picture first"); return; } var m = Math.round(Math.min(d.w, d.h) * 0.02), bw = Math.round(d.w * 0.28), bh = Math.round(d.h * 0.1);
		var b = kind === "br" ? [d.w - bw - m, d.h - bh - m] : kind === "bl" ? [m, d.h - bh - m] : kind === "tr" ? [d.w - bw - m, m] : kind === "tl" ? [m, m] : null;
		if (b) fillBox(b[0], b[1], bw, bh); else fillBox(Math.round(d.w * 0.1), Math.round(d.h * 0.42), Math.round(d.w * 0.8), Math.round(d.h * 0.16)); PE.toast("Box marked: adjust it with the brush (Alt un-paints), then press Enter to erase"); }
	/* open the Magic eraser from a menu / the Simple rail, with a word of help (and once, the copyright note) */
	PE.startMagicErase = function () {
		PE.setTool("objerase"); if (!PE.doc) { PE.toast("Open a picture first, then paint over the watermark or object"); return; }
		var k = "mes-photo-editor:wmnote"; var seen = false; try { seen = !!localStorage.getItem(k); localStorage.setItem(k, "1"); } catch (e) {}
		PE.toast(seen ? "Paint over the watermark or object (or switch to Box), then press Enter" : "Magic eraser: paint over the watermark or object, then press Enter. Only remove watermarks from your own pictures or ones you have permission to edit.");
	};
	PE.defTool({ id: "objerase", name: "Magic Eraser / Remove watermark (AI)", key: "j", icon: "🧽", opts: { size: 40, auto: false, mode: "brush" },
		ui: [{ k: "mode", label: "Mark with", type: "seg", options: [["brush", "Brush"], ["box", "Box"]] }, { k: "size", label: "Brush size", type: "range", log: true, min: 1, max: 1000, step: 1, unit: "px" }, { k: "auto", label: "Erase when I release", type: "check" }, { type: "button", label: "✨ Erase marked area (Enter)", act: function () { PE.aiEraseRun(); } }, { type: "button", label: "Use selection", act: function () { if (!PE.sel) { PE.toast("Make a selection first"); return; } ensureMarks(); var x = marks.getContext("2d"); x.drawImage(PE.sel.c, 0, 0); x.globalCompositeOperation = "source-in"; x.fillStyle = "#ff2d2d"; x.fillRect(0, 0, marks.width, marks.height); x.globalCompositeOperation = "source-over"; PE.invalidateOverlay(); } }, { type: "button", label: "Clear marks (Esc)", act: clearMarks }, { type: "button", label: "↘ Corner box", act: function () { quickBox("br"); } }, { type: "button", label: "Middle band", act: function () { quickBox("mid"); } }, { type: "button", label: "Watermark Remover page ↗", act: function () { if (PE.sendPicture && PE.doc) PE.sendPicture("/watermark-remover", "the Watermark Remover"); else window.open("/watermark-remover", "_blank"); } }],
		hint: "Paint over the watermark or object (Alt = un-paint) or drag a Box, then press Enter or the Erase button. AI fills the area from its surroundings. Works best on small objects against plain or repeating backgrounds.",
		cursorSize: function () { return PE.opt.objerase.mode === "box" ? 0 : PE.opt.objerase.size; },
		down: function (e) { if (busy) return; ensureMarks(); if (PE.opt.objerase.mode === "box") { boxDrag = { a: e, b: e, alt: e.alt }; PE.invalidateOverlay(); return; } stroke = { last: e }; seg(e, e, e); PE.invalidateOverlay(); },
		move: function (e) { if (boxDrag) { boxDrag.b = e; PE.invalidateOverlay(); return; } if (!stroke) return; seg(stroke.last, e, e); stroke.last = e; PE.invalidateOverlay(); },
		up: function () { if (boxDrag) { var a = boxDrag.a, b = boxDrag.b, x0 = Math.min(a.x, b.x), y0 = Math.min(a.y, b.y), bw = Math.abs(b.x - a.x), bh = Math.abs(b.y - a.y), alt = boxDrag.alt; boxDrag = null;
			if (bw > 2 && bh > 2) { if (alt) { marks.getContext("2d").clearRect(x0, y0, bw, bh); PE.invalidateOverlay(); } else fillBox(x0, y0, bw, bh); } else PE.invalidateOverlay(); if (PE.opt.objerase.auto && !alt) PE.aiEraseRun(); return; }
			if (!stroke) return; stroke = null; if (PE.opt.objerase.auto) PE.aiEraseRun(); },
		enter: function () { PE.aiEraseRun(); }, cancel: function () { stroke = null; boxDrag = null; clearMarks(); },
		overlay: function (x) { if (!marks || !PE.doc) return; var s = PE.toScreen(0, 0), z = PE.view.zoom; x.save(); x.globalAlpha = 0.5; x.imageSmoothingEnabled = false; x.drawImage(marks, s.x, s.y, marks.width * z, marks.height * z); x.restore();
			if (boxDrag) { var p = PE.toScreen(Math.min(boxDrag.a.x, boxDrag.b.x), Math.min(boxDrag.a.y, boxDrag.b.y)); x.save(); x.strokeStyle = "#ff2d2d"; x.lineWidth = 2; x.setLineDash([6, 4]); x.strokeRect(p.x, p.y, Math.abs(boxDrag.b.x - boxDrag.a.x) * z, Math.abs(boxDrag.b.y - boxDrag.a.y) * z); x.restore(); } } });
})();

/* MES Photo Editor: AI upscaling, in the browser. Real-ESRGAN "general x4v3" (SRVGGNetCompact, BSD-3-Clause; 4.9 MB ONNX from huggingface.co/CoderViking/realesr-general-x4v3-onnx) through onnxruntime-web
 * (see aiort.js). Every raster layer (and its mask) is cut into overlapping tiles (256 px on WebGPU, 128 px on wasm, 16 px of context that is thrown away), each tile goes through the x4 network, and
 * the central part is drawn into the result at x4, or scaled to x2 with high-quality smoothing; alpha is upscaled separately by plain resampling. Text layers are re-rendered at the new size
 * (sharper than any model could make them). The document grows by the same factor; it is one undo step. Measured here: ~0.3 s per 256 px tile on WebGPU, ~0.9 s per 128 px tile on wasm. */
(function () {
	"use strict";
	var PE = window.PE, mk = PE.mk, el = PE.el, I = window.MESImg;
	var MODEL = "https://huggingface.co/CoderViking/realesr-general-x4v3-onnx/resolve/main/realesr-general-x4v3.onnx", MB = 4.9, KEY = "esrgan", busy = false, cancelled = false;
	function hasAlpha(c) { var d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; for (var i = 3; i < d.length; i += 4) if (d[i] < 255) return true; return false; }
	function upscaleCanvas(src, scale, o, prog) {
		var w = src.width, h = src.height, gpu = o.provider === "webgpu", T = gpu ? 256 : 128, pad = 16, out = mk(w * scale, h * scale), ox = out.getContext("2d"), ort = o.ort; ox.imageSmoothingQuality = "high";
		var tiles = []; for (var ty = 0; ty < h; ty += T) for (var tx = 0; tx < w; tx += T) tiles.push([tx, ty]);
		var sx = src.getContext("2d"), idx = 0;
		function next() {
			if (cancelled) return Promise.reject(new Error("cancelled")); if (idx >= tiles.length) return Promise.resolve();
			var t = tiles[idx++], tx = t[0], ty = t[1], tw = Math.min(T, w - tx), th = Math.min(T, h - ty), x0 = Math.max(0, tx - pad), y0 = Math.max(0, ty - pad), x1 = Math.min(w, tx + tw + pad), y1 = Math.min(h, ty + th + pad), rw = x1 - x0, rh = y1 - y0;
			var id = sx.getImageData(x0, y0, rw, rh).data, n = rw * rh, f = new Float32Array(3 * n); for (var i = 0; i < n; i++) { f[i] = id[i * 4] / 255; f[n + i] = id[i * 4 + 1] / 255; f[2 * n + i] = id[i * 4 + 2] / 255; }
			return PE.aiRt.run(o, { input: new ort.Tensor("float32", f, [1, 3, rh, rw]) }).then(function (r) {
				o = r.o; var d = r.out.output.data, W4 = rw * 4, H4 = rh * 4, m = W4 * H4, tc = mk(W4, H4), tid = tc.getContext("2d").createImageData(W4, H4), a = tid.data;
				for (var k = 0; k < m; k++) { var v0 = d[k], v1 = d[m + k], v2 = d[2 * m + k]; a[k * 4] = v0 < 0 ? 0 : v0 > 1 ? 255 : v0 * 255 + 0.5; a[k * 4 + 1] = v1 < 0 ? 0 : v1 > 1 ? 255 : v1 * 255 + 0.5; a[k * 4 + 2] = v2 < 0 ? 0 : v2 > 1 ? 255 : v2 * 255 + 0.5; a[k * 4 + 3] = 255; }
				tc.getContext("2d").putImageData(tid, 0, 0); ox.drawImage(tc, (tx - x0) * 4, (ty - y0) * 4, tw * 4, th * 4, tx * scale, ty * scale, tw * scale, th * scale); prog(1, tiles.length);
				return new Promise(function (res) { setTimeout(res, 0); }).then(next);
			});
		}
		var al = hasAlpha(src);
		return next().then(function () {
			if (al) { var a2 = mk(w, h), ax = a2.getContext("2d"); ax.drawImage(src, 0, 0); ax.globalCompositeOperation = "source-in"; ax.fillStyle = "#fff"; ax.fillRect(0, 0, w, h); var big = mk(w * scale, h * scale), bx = big.getContext("2d"); bx.imageSmoothingQuality = "high"; bx.drawImage(a2, 0, 0, big.width, big.height); ox.globalCompositeOperation = "destination-in"; ox.drawImage(big, 0, 0); ox.globalCompositeOperation = "source-over"; }
			return { canvas: out, o: o };
		});
	}
	PE.aiUpscale = function () {
		var d = PE.doc; if (!d) { PE.toast("Open an image first"); return; } if (busy) return;
		var px = 0, count = 0; d.layers.forEach(function (L) { if (L.type !== "text" && L.type !== "group" && !L.eq) { px += L.canvas.width * L.canvas.height; count++; } });
		var wrap = el("div"), f = PE.form([{ k: "s", label: "Make it", type: "seg", options: [["2", "2× bigger"], ["4", "4× bigger"]], val: (PE.savedParams.up && PE.savedParams.up.s) || "2" }], function () { info(); });
		var info = function () { var s = +f.get().s, W = d.w * s, H = d.h * s, ok = W <= PE.MAXPX && H <= PE.MAXPX && W * H <= PE.MAXAREA, tiles = Math.ceil(px / (128 * 128)); note.innerHTML = "Result: <b>" + W + " × " + H + " px</b> (" + (W * H / 1e6).toFixed(1) + " MP)." + (ok ? "" : ' <span style="color:#ff8a80">Too large for a browser: choose 2× or shrink the image first.</span>') + "<br>About " + tiles + " small tiles to process: seconds on a computer with a GPU, roughly " + Math.max(1, Math.round(tiles * 1.0 / 60)) + " min without one."; };
		wrap.appendChild(f.el); var note = el("p", "pe-hint2"), bar = el("div", "pe-aibar"), fill = el("i"), st = el("div", "pe-hint2"); bar.appendChild(fill); bar.hidden = true; wrap.appendChild(note); wrap.appendChild(el("p", "pe-hint2", "Adds real detail to small or soft pictures (photos, screenshots, logos). First use downloads a 5 MB AI model and keeps it in your browser; everything runs on your device.")); wrap.appendChild(bar); wrap.appendChild(st); info();
		cancelled = false; var m = PE.modal({ title: "Upscale with AI", body: wrap, sticky: true, onClose: function () { if (busy) cancelled = true; } , buttons: [{ label: "Cancel", act: function (mm) { mm.close(); } }, { label: "Upscale", primary: true, act: function (mm) { go(mm); } }] });
		function go(mm) {
			if (busy) return; var s = +f.get().s, W = d.w * s, H = d.h * s; if (W > PE.MAXPX || H > PE.MAXPX || W * H > PE.MAXAREA) { PE.toast("That result would be too large"); return; }
			PE.savedParams.up = f.get(); busy = true; cancelled = false; bar.hidden = false; var btns = mm.el.querySelectorAll(".pe-dlg-f .pe-btn"); btns[1].disabled = true; btns[1].textContent = "Working…"; st.textContent = "Loading the AI engine…";
			PE.aiRt.session(KEY, MODEL, MB, function (g, t) { fill.style.width = (100 * g / t) + "%"; st.textContent = "Downloading the model… " + (g / 1e6).toFixed(1) + " of " + (t / 1e6).toFixed(1) + " MB"; }).then(function (o) {
				var done = 0, total = 0, layers = d.layers.filter(function (L) { return L.type !== "text" && L.type !== "group" && !L.eq; }); layers.forEach(function (L) { var T = o.provider === "webgpu" ? 256 : 128; total += Math.ceil(L.canvas.width / T) * Math.ceil(L.canvas.height / T); }); var t0 = Date.now();
				function prog(a) { done += a; fill.style.width = (100 * done / total) + "%"; var el2 = (Date.now() - t0) / 1000, eta = done ? el2 / done * (total - done) : 0; st.textContent = "Upscaling… tile " + done + " of " + total + (eta > 3 ? " (about " + Math.round(eta) + " s left)" : "") + (o.provider === "wasm" ? " · no GPU found, using the CPU" : ""); }
				var results = []; var chain = Promise.resolve(); layers.forEach(function (L) { chain = chain.then(function () { PE.bake(L); return upscaleCanvas(L.canvas, s, o, prog).then(function (r) { o = r.o; var nm = null; if (L.mask) nm = PE.resample(L.mask, r.canvas.width, r.canvas.height); results.push({ L: L, c: r.canvas, m: nm }); }); }); });
				return chain.then(function () { return results; });
			}).then(function (results) {
				if (cancelled) return; results.forEach(function (r) { r.L.canvas = r.c; if (r.m) r.L.mask = r.m; r.L.rev++; PE.markAi(r.L, "upscaled " + s + "×"); });
				d.layers.forEach(function (L) { var cx = L.cx * s, cy = L.cy * s; if (L.type === "text") { L.text.size *= s; L.text.strokeW *= s; L.text.shadowBlur *= s; L.text.shadowDx *= s; L.text.shadowDy *= s; L.text.bgPad *= s; L.text.bgRadius *= s; PE.renderText(L); L.cx = cx; L.cy = cy; } else { L.cx = cx; L.cy = cy; L.shape = null; if (L.eq) { L.sx *= s; L.sy *= s; L.eq.size *= s; L.eq.nw *= s; L.eq.pad *= s; L.eq.radius *= s; } } });
				d.w = W; d.h = H; PE.sel = null; PE.emit("sel"); PE.emit("docsize"); PE.commit("Upscale " + s + "× (AI)"); PE.fit(); busy = false; mm.close(true); PE.toast("Done: " + W + " × " + H + " px");
			}).catch(function (e) { busy = false; if (cancelled || (e && e.message === "cancelled")) return; btns[1].disabled = false; btns[1].textContent = "Try again"; bar.hidden = true; st.textContent = "Could not upscale: " + (e && e.message ? e.message : e); });
		}
	};
})();

/* MES Photo Editor: LaTeX equations as layers. MathJax 3.2.2 (tex-svg from cdnjs, loaded on first use, `fontCache: none` so the SVG is self-contained) typesets the TeX to SVG at the requested
 * font size, the SVG is rasterised at 2x (so it stays crisp when enlarged: the layer's scale is 1/2) onto a transparent canvas, optionally on a rounded background box. The TeX source and
 * options are kept on the layer (`L.eq`), so Equation tool / double-click re-opens the dialog and re-renders it, keeping the position and any scaling you applied. Pasting text that looks like
 * LaTeX opens the dialog with it. Painting on or adjusting an equation layer turns it into plain pixels (`eq` cleared). */
(function () {
	"use strict";
	var PE = window.PE, mk = PE.mk, el = PE.el, esc = PE.esc;
	var JS = "https://cdnjs.cloudflare.com/ajax/libs/mathjax/3.2.2/es5/tex-svg.js", K = 2, loading = null;
	function loadMJ() {
		if (window.MathJax && window.MathJax.tex2svg) return window.MathJax.startup.promise.then(function () { return window.MathJax; });
		if (loading) return loading;
		window.MathJax = { tex: { processEnvironments: true, tags: "ams", macros: { xleftrightarrow: ["\\overset{#1}{\\longleftrightarrow}", 1], xLeftrightarrow: ["\\overset{#1}{\\Longleftrightarrow}", 1] } }, svg: { fontCache: "none" }, options: { enableMenu: false }, startup: { typeset: false } };
		loading = new Promise(function (res, rej) { var s = document.createElement("script"); s.src = JS; s.onload = function () { window.MathJax.startup.promise.then(function () { res(window.MathJax); }); }; s.onerror = function () { loading = null; rej(new Error("Could not load the equation engine (offline?)")); }; document.head.appendChild(s); });
		return loading;
	}
	/* eq = {tex, size, color, display, bgOn, bg, pad, radius} -> Promise<{canvas, k, nw}> (rejects with Error(message) for invalid TeX) */
	PE.renderEquation = function (eq, k) {
		k = k || K;
		return loadMJ().then(function (MJ) {
			var size = Math.max(8, eq.size || 96), node = MJ.tex2svg(eq.tex || "", { display: eq.display !== false, em: size, ex: size / 2, containerWidth: 1e6 }), bad = node.querySelector("[data-mjx-error]");
			if (bad) throw new Error(bad.getAttribute("data-mjx-error") || "Invalid LaTeX");
			var svg = node.querySelector("svg"), ex = size / 2, w = parseFloat(svg.getAttribute("width")) * ex, h = parseFloat(svg.getAttribute("height")) * ex;
			svg.setAttribute("xmlns", "http://www.w3.org/2000/svg"); svg.setAttribute("width", w * k); svg.setAttribute("height", h * k); svg.removeAttribute("style");
			var src = new XMLSerializer().serializeToString(svg).replace(/currentColor/g, eq.color || "#000000");
			return new Promise(function (res, rej) { var im = new Image(); im.onload = function () { res(im); }; im.onerror = function () { rej(new Error("Could not draw the equation")); }; im.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(src); }).then(function (im) {
				var pad = eq.bgOn ? Math.round((eq.pad || 0) * k) : Math.round(size * 0.04 * k), W = Math.ceil(w * k) + pad * 2, H = Math.ceil(h * k) + pad * 2; if (W * H > PE.MAXAREA) throw new Error("That equation is too large");
				var c = mk(W, H), x = c.getContext("2d");
				if (eq.bgOn) { var r = Math.min((eq.radius || 0) * k, W / 2, H / 2); x.fillStyle = eq.bg || "#ffffff"; x.beginPath(); x.moveTo(r, 0); x.arcTo(W, 0, W, H, r); x.arcTo(W, H, 0, H, r); x.arcTo(0, H, 0, 0, r); x.arcTo(0, 0, W, 0, r); x.closePath(); x.fill(); }
				x.drawImage(im, pad, pad, w * k, h * k); return { canvas: c, k: k, nw: W / k };
			});
		});
	};
	var DEF = { tex: "\\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}", size: 96, color: "#ffffff", display: true, bgOn: false, bg: "#ffffff", pad: 24, radius: 16 };
	var last = null; try { last = JSON.parse(localStorage.getItem("mes-photo-editor:eq") || "null"); } catch (e) {}
	var SNIP = [["a/b", "\\frac{a}{b}"], ["√", "\\sqrt{x}"], ["xⁿ", "x^{n}"], ["xₙ", "x_{n}"], ["∫", "\\int_{a}^{b} f(x)\\,dx"], ["∑", "\\sum_{n=1}^{\\infty} a_n"], ["lim", "\\lim_{x \\to 0}"], ["∂", "\\frac{\\partial f}{\\partial x}"], ["vector", "\\vec{r}\\,'(t)"], ["| |", "\\left| x \\right|"], ["matrix", "\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}"], ["cases", "\\begin{cases} x & x \\ge 0 \\\\ -x & x < 0 \\end{cases}"], ["align", "\\begin{aligned} a &= b + c \\\\ &= d \\end{aligned}"], ["π θ λ", "\\pi \\theta \\lambda \\alpha \\beta"], ["boxed", "\\boxed{x = 1}"]];
	/* edit: an existing equation layer (re-render it), else insert a new one centred at `at` (doc coordinates) */
	PE.dlgEquation = function (edit, at, prefill) {
		if (!PE.doc) { PE.toast("Open or create an image first"); return; }
		var base = edit && edit.eq ? edit.eq : (last || DEF), eq = JSON.parse(JSON.stringify(base)); if (!edit) { eq.color = PE.fg === "#e53935" && !last ? eq.color : eq.color; if (prefill) eq.tex = prefill; }
		var wrap = el("div"), ta = el("textarea", "pe-tex"); ta.value = eq.tex; ta.rows = 4; ta.spellcheck = false; ta.setAttribute("aria-label", "LaTeX"); wrap.appendChild(ta);
		var chips = el("div", "pe-snips"); SNIP.forEach(function (sn) { var b = el("button", "pe-chip2", esc(sn[0])); b.type = "button"; b.title = sn[1]; b.addEventListener("mousedown", function (e) { e.preventDefault(); }); b.addEventListener("click", function () { var a = ta.selectionStart, z = ta.selectionEnd; ta.setRangeText(sn[1], a, z, "end"); ta.focus(); upd(); }); chips.appendChild(b); }); wrap.appendChild(chips);
		var f = PE.form([{ k: "size", label: "Size", type: "range", min: 16, max: 400, step: 1, val: eq.size, unit: "px" }, { k: "color", label: "Colour", type: "color", val: eq.color }, { k: "display", label: "Large style (display)", type: "check", val: eq.display }, { k: "bgOn", label: "Background box", type: "check", val: eq.bgOn }, { k: "bg", label: "Box colour", type: "color", val: eq.bg }, { k: "pad", label: "Padding", type: "range", min: 0, max: 120, step: 1, val: eq.pad, unit: "px" }, { k: "radius", label: "Corners", type: "range", min: 0, max: 80, step: 1, val: eq.radius, unit: "px" }], function () { vis(); upd(); });
		wrap.appendChild(f.el); function vis() { var v = f.get(); ["bg", "pad", "radius"].forEach(function (k) { f.inputs[k].inp.closest(".pe-row").style.display = v.bgOn ? "" : "none"; }); } vis();
		var prev = el("div", "pe-eqprev"), err = el("div", "pe-eqerr"); wrap.appendChild(prev); wrap.appendChild(err);
		var tmr = 0, token = 0, cur = null;
		function upd() { clearTimeout(tmr); tmr = setTimeout(draw, 160); }
		function get() { var v = f.get(); v.tex = ta.value; return v; }
		function draw() { var my = ++token, v = get(); if (!v.tex.trim()) { prev.innerHTML = ""; err.textContent = ""; cur = null; return; } PE.renderEquation(v, 1).then(function (r) { if (my !== token) return; cur = v; err.textContent = ""; r.canvas.style.maxWidth = "100%"; r.canvas.style.maxHeight = "9em"; prev.innerHTML = ""; prev.appendChild(r.canvas); var ink = MESPixel.hexToRgb(v.bgOn ? v.bg : v.color); prev.classList.toggle("pe-eqprev--light", ink[0] * 0.299 + ink[1] * 0.587 + ink[2] * 0.114 < 110); }).catch(function (e) { if (my !== token) return; err.textContent = e.message; }); }
		ta.addEventListener("input", upd); ta.addEventListener("keydown", function (e) { if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); go(); } });
		var m = PE.modal({ title: edit ? "Edit equation" : "Insert equation (LaTeX)", wide: true, body: wrap, noFocus: true, buttons: [{ label: "Cancel", act: function (mm) { mm.close(); } }, { label: edit ? "Update" : "Insert", primary: true, act: function () { go(); } }] });
		setTimeout(function () { ta.focus(); ta.select(); }, 30); draw();
		function go() {
			var v = get(); if (!v.tex.trim()) { PE.toast("Type some LaTeX first"); return; }
			PE.renderEquation(v, K).then(function (r) {
				last = v; try { localStorage.setItem("mes-photo-editor:eq", JSON.stringify(v)); } catch (e) {} v.k = K; v.nw = r.nw; var name = "Eq: " + v.tex.replace(/\s+/g, " ").slice(0, 24);
				if (edit) { var ur = Math.abs(edit.sx) * edit.canvas.width / (edit.eq.nw || (edit.canvas.width / K)), sgx = edit.sx < 0 ? -1 : 1, sgy = edit.sy < 0 ? -1 : 1; edit.canvas = r.canvas; edit.sx = sgx * ur / K; edit.sy = sgy * ur / K; edit.eq = v; edit.name = name; edit.mask = null; edit.rev++; PE.commit("Edit equation"); }
				else { var L = PE.makeLayer({ canvas: r.canvas, name: name, cx: at ? at.x : PE.doc.w / 2, cy: at ? at.y : PE.doc.h / 2 }); L.sx = L.sy = 1 / K; L.eq = v; PE.addLayer(L); PE.commit("Insert equation"); }
				m.close(true); PE.setTool("move");
			}).catch(function (e) { err.textContent = e.message; });
		}
	};
	PE.looksLikeLatex = function (t) { t = String(t || "").trim(); return t.length > 1 && t.length < 4000 && (/\\[a-zA-Z]{2,}/.test(t) || /[\^_]\{/.test(t) || /^\$.*\$$/.test(t)); };
	PE.defTool({ id: "equation", name: "Equation (LaTeX)", key: "q", icon: "∑", opts: {}, ui: [{ type: "button", label: "Insert equation…", act: function () { PE.dlgEquation(null, null); } }, { type: "button", label: "Edit selected equation", act: function () { var L = PE.active(); if (L && L.eq) PE.dlgEquation(L); else PE.toast("Select an equation layer first"); } }],
		hint: "Click where the equation should go, type LaTeX (a live preview appears), then Insert. Click an existing equation to edit it. Equations stay sharp when you enlarge them.",
		down: function (e) { var hit = PE.layerAt(e.x, e.y); if (hit && hit.eq) { PE.setActive(hit.id); PE.dlgEquation(hit); return; } PE.dlgEquation(null, { x: e.x, y: e.y }); } });
})();

/* MES XCF (GIMP's native format), pure, runs in node too.
 * write: window.MESXcf.write({ w, h, layers: [{ name, x, y, w, h, data (RGBA Uint8 array), opacity 0-1, visible, mode (GIMP layer mode number) }] }) -> Uint8Array.
 *   Layers are given bottom-first (like the editor); the file lists them top-first. Format "gimp xcf file" (version 0): 32-bit pointers, 8-bit RGB(A), 64x64 tiles with no compression.
 *   GIMP 2.x and 3 open it. Layer masks, groups and text are not written (the editor flattens them into pixels first). Checked against the independent `gimpformats` Python reader.
 * read: window.MESXcf.read(arrayBuffer | Uint8Array, { inflate }) -> { w, h, version, base, precision, compression, layers (TOP-first, like the file), notes }
 *   Versions 0-26 (32-bit pointers up to v10, 64-bit from v11), RGB / grayscale / indexed with or without alpha, every precision (8/16/32-bit integer, 16/32/64-bit float,
 *   linear or gamma: converted to 8-bit sRGB), tiles uncompressed / RLE / zlib (own inflate, so it is synchronous and finds the end of the last tile itself),
 *   layer masks, groups (PROP_GROUP_ITEM + PROP_ITEM_PATH), text layers (pixels + the text from the gimp-text-layer parasite), offsets, opacity, visibility, modes.
 *   Layer: { name, x, y, w, h, data (RGBA Uint8ClampedArray, null for groups), opacity, visible, mode, blend (canvas op or null when the editor has no such mode),
 *   modeName, mask: { data (Uint8Array, w*h), w, h, x, y } | null, maskOff, group (true for groups), parent (index of the parent group in layers, or -1), text, effects, floating }.
 *   Anything it cannot use is listed in notes (never thrown), except a file that is not an XCF at all. Tests: node tool_apps_src/photo-editor-tests.js (real GIMP 3.2 files in tool_apps_src/photo-editor/xcf-fixtures/). */
(function (root) {
	"use strict";
	var MODES = { "source-over": 0, "multiply": 3, "screen": 4, "overlay": 5, "difference": 6, "darken": 9, "lighten": 10, "hue": 11, "saturation": 12, "color": 13, "luminosity": 14, "color-dodge": 16, "color-burn": 17, "hard-light": 18, "soft-light": 19 };
	function Writer() { this.b = new Uint8Array(1 << 16); this.n = 0; }
	Writer.prototype.need = function (k) { if (this.n + k > this.b.length) { var nb = new Uint8Array(Math.max(this.b.length * 2, this.n + k)); nb.set(this.b); this.b = nb; } };
	Writer.prototype.u8 = function (v) { this.need(1); this.b[this.n++] = v & 255; };
	Writer.prototype.u32 = function (v) { this.need(4); this.b[this.n++] = (v >>> 24) & 255; this.b[this.n++] = (v >>> 16) & 255; this.b[this.n++] = (v >>> 8) & 255; this.b[this.n++] = v & 255; };
	Writer.prototype.patch = function (at, v) { this.b[at] = (v >>> 24) & 255; this.b[at + 1] = (v >>> 16) & 255; this.b[at + 2] = (v >>> 8) & 255; this.b[at + 3] = v & 255; };
	Writer.prototype.bytes = function (arr) { this.need(arr.length); this.b.set(arr, this.n); this.n += arr.length; };
	Writer.prototype.str = function (s) { var e = []; for (var i = 0; i < s.length; i++) { var c = s.charCodeAt(i); if (c < 0x80) e.push(c); else if (c < 0x800) e.push(0xc0 | (c >> 6), 0x80 | (c & 63)); else if (c >= 0xd800 && c < 0xdc00 && i + 1 < s.length) { var c2 = s.charCodeAt(++i), cp = 0x10000 + ((c & 0x3ff) << 10) + (c2 & 0x3ff); e.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63)); } else e.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63)); } e.push(0); this.u32(e.length); this.bytes(e); };   // GIMP strings: byte count incl. the NUL, then the bytes
	function prop(w, id, payload) { w.u32(id); w.u32(payload.length); w.bytes(payload); }
	function p32(v) { return [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]; }
	function write(doc) {
		var w = new Writer(), layers = doc.layers.slice().reverse();
		w.bytes([103, 105, 109, 112, 32, 120, 99, 102, 32, 102, 105, 108, 101, 0]);   // "gimp xcf file\0"
		w.u32(doc.w); w.u32(doc.h); w.u32(0);                                          // size, RGB
		prop(w, 17, [0]);                                                               // PROP_COMPRESSION = none
		prop(w, 19, p32(0x43160000).concat(p32(0x43160000)));                          // PROP_RESOLUTION 150 x 150 dpi (floats)
		w.u32(0); w.u32(0);                                                             // PROP_END
		var ptrAt = w.n; layers.forEach(function () { w.u32(0); }); w.u32(0); w.u32(0); // layer pointers (patched), end of layers, end of channels
		layers.forEach(function (L, li) {
			w.patch(ptrAt + li * 4, w.n);
			w.u32(L.w); w.u32(L.h); w.u32(1); w.str(L.name || "Layer");               // type 1 = RGBA
			prop(w, 6, p32(Math.round(Math.max(0, Math.min(1, L.opacity == null ? 1 : L.opacity)) * 255)));
			prop(w, 8, p32(L.visible === false ? 0 : 1));
			prop(w, 7, p32(L.mode || 0));
			prop(w, 15, p32(L.x | 0).concat(p32(L.y | 0)));
			w.u32(0); w.u32(0);                                                         // PROP_END
			var hAt = w.n; w.u32(0); w.u32(0);                                          // hierarchy pointer, layer-mask pointer (none)
			w.patch(hAt, w.n);
			w.u32(L.w); w.u32(L.h); w.u32(4); var lvAt = w.n; w.u32(0); w.u32(0);       // hierarchy: size, bytes per pixel, pointer to level 0, end of levels
			w.patch(lvAt, w.n);
			var tx = Math.ceil(L.w / 64), ty = Math.ceil(L.h / 64), nt = tx * ty;
			w.u32(L.w); w.u32(L.h); var tAt = w.n; for (var t = 0; t < nt; t++) w.u32(0); w.u32(0);
			for (var j = 0; j < ty; j++) for (var i = 0; i < tx; i++) {
				w.patch(tAt + (j * tx + i) * 4, w.n);
				var x0 = i * 64, y0 = j * 64, tw = Math.min(64, L.w - x0), th = Math.min(64, L.h - y0), buf = new Uint8Array(tw * th * 4);
				for (var yy = 0; yy < th; yy++) { var so = ((y0 + yy) * L.w + x0) * 4; buf.set(L.data.subarray ? L.data.subarray(so, so + tw * 4) : L.data.slice(so, so + tw * 4), yy * tw * 4); }
				w.bytes(buf);
			}
		});
		return w.b.slice(0, w.n);
	}

	/* ================= reader ================= */
	/* zlib inflate (RFC 1950/1951), synchronous; stops at the end of the stream, so trailing bytes (the next tile) are fine. outLen = expected size (grows if needed) */
	var LBASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258], LEXT = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
	var DBASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577], DEXT = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
	var CLORD = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
	function huff(lengths, off, n) {
		var counts = new Uint16Array(16), offs = new Uint16Array(16), syms = new Uint16Array(n), i;
		for (i = 0; i < n; i++) counts[lengths[off + i]]++; counts[0] = 0;
		for (i = 1; i < 16; i++) offs[i] = offs[i - 1] + counts[i - 1];
		for (i = 0; i < n; i++) if (lengths[off + i]) syms[offs[lengths[off + i]]++] = i;
		return { c: counts, s: syms };
	}
	var FIXED = null;
	function fixedTables() {
		if (FIXED) return FIXED; var l = new Uint8Array(288), i; for (i = 0; i < 144; i++) l[i] = 8; for (; i < 256; i++) l[i] = 9; for (; i < 280; i++) l[i] = 7; for (; i < 288; i++) l[i] = 8;
		var d = new Uint8Array(30).fill(5); FIXED = { lt: huff(l, 0, 288), dt: huff(d, 0, 30) }; return FIXED;
	}
	function inflate(src, start, outLen) {
		var p = start || 0, end = src.length, bb = 0, bc = 0, out = new Uint8Array(Math.max(outLen || 0, 1024)), o = 0;
		function bits(n) { while (bc < n) { if (p >= end) throw new Error("zlib data ends early"); bb |= src[p++] << bc; bc += 8; } var v = bb & ((1 << n) - 1); bb >>>= n; bc -= n; return v; }
		function sym(t) { var cur = 0, len = 0, sum = 0, c = t.c; do { if (bc === 0) { if (p >= end) throw new Error("zlib data ends early"); bb = src[p++]; bc = 8; } cur = 2 * cur + (bb & 1); bb >>>= 1; bc--; if (++len > 15) throw new Error("bad zlib code"); sum += c[len]; cur -= c[len]; } while (cur >= 0); return t.s[sum + cur]; }
		function need(k) { if (o + k <= out.length) return; var n2 = new Uint8Array(Math.max(out.length * 2, o + k)); n2.set(out.subarray(0, o)); out = n2; }
		var cmf = src[p], flg = src[p + 1]; if ((cmf & 15) !== 8 || ((cmf << 8) | flg) % 31) throw new Error("not zlib data"); p += 2; if (flg & 32) p += 4;
		var last;
		do {
			last = bits(1); var type = bits(2);
			if (type === 0) {
				bb = 0; bc = 0; if (p + 4 > end) throw new Error("zlib data ends early"); var len = src[p] | (src[p + 1] << 8); p += 4; if (p + len > end) throw new Error("zlib data ends early");
				need(len); out.set(src.subarray(p, p + len), o); o += len; p += len;
			} else if (type === 1 || type === 2) {
				var lt, dt;
				if (type === 1) { var f = fixedTables(); lt = f.lt; dt = f.dt; }
				else {
					var hlit = bits(5) + 257, hdist = bits(5) + 1, hclen = bits(4) + 4, cl = new Uint8Array(19), i;
					for (i = 0; i < hclen; i++) cl[CLORD[i]] = bits(3);
					var ct = huff(cl, 0, 19), lens = new Uint8Array(hlit + hdist), k = 0;
					while (k < hlit + hdist) {
						var s = sym(ct);
						if (s < 16) lens[k++] = s;
						else { var rep, val = 0; if (s === 16) { if (!k) throw new Error("bad zlib lengths"); val = lens[k - 1]; rep = 3 + bits(2); } else if (s === 17) rep = 3 + bits(3); else rep = 11 + bits(7); if (k + rep > hlit + hdist) throw new Error("bad zlib lengths"); while (rep--) lens[k++] = val; }
					}
					lt = huff(lens, 0, hlit); dt = huff(lens, hlit, hdist);
				}
				for (;;) {
					var c = sym(lt);
					if (c < 256) { need(1); out[o++] = c; }
					else if (c === 256) break;
					else {
						c -= 257; if (c >= 29) throw new Error("bad zlib length"); var ln = LBASE[c] + (LEXT[c] ? bits(LEXT[c]) : 0), dc = sym(dt); if (dc >= 30) throw new Error("bad zlib distance");
						var dist = DBASE[dc] + (DEXT[dc] ? bits(DEXT[dc]) : 0); if (dist > o) throw new Error("bad zlib distance"); need(ln);
						for (var q = 0; q < ln; q++, o++) out[o] = out[o - dist];
					}
				}
			} else throw new Error("bad zlib block");
		} while (!last);
		return out.length === o ? out : out.subarray(0, o);
	}

	/* GIMP layer modes -> canvas blend modes the editor has (null = no such mode here: drawn as Normal, and said in a note) */
	var BLEND = { 0: "source-over", 28: "source-over", 61: "source-over", 3: "multiply", 30: "multiply", 4: "screen", 31: "screen", 5: "soft-light", 23: "overlay", 6: "difference", 32: "difference",
		9: "darken", 35: "darken", 10: "lighten", 36: "lighten", 11: "hue", 37: "hue", 24: "hue", 12: "saturation", 38: "saturation", 25: "saturation", 13: "color", 39: "color", 26: "color",
		14: "luminosity", 40: "luminosity", 27: "luminosity", 56: "luminosity", 16: "color-dodge", 42: "color-dodge", 17: "color-burn", 43: "color-burn", 18: "hard-light", 44: "hard-light", 19: "soft-light", 45: "soft-light", 52: "exclusion" };
	var MODE_NAMES = ["Normal (legacy)", "Dissolve", "Behind", "Multiply (legacy)", "Screen (legacy)", "Overlay (old)", "Difference (legacy)", "Addition", "Subtract", "Darken only", "Lighten only", "Hue (HSV)", "Saturation (HSV)", "Color (HSL)", "Value (HSV)",
		"Divide", "Dodge", "Burn", "Hard light", "Soft light", "Grain extract", "Grain merge", "Color erase", "Overlay", "Hue (LCH)", "Chroma (LCH)", "Color (LCH)", "Lightness (LCH)", "Normal", "Behind", "Multiply", "Screen", "Difference",
		"Addition", "Subtract", "Darken only", "Lighten only", "Hue (HSV)", "Saturation (HSV)", "Color (HSL)", "Value (HSV)", "Divide", "Dodge", "Burn", "Hard light", "Soft light", "Grain extract", "Grain merge", "Vivid light", "Pin light",
		"Linear light", "Hard mix", "Exclusion", "Linear burn", "Luma darken only", "Luma lighten only", "Luminance", "Color erase", "Erase", "Merge", "Split", "Pass through"];

	/* precision field -> { b: bytes per component, f: float?, lin: linear light? } */
	function precisionOf(version, p) {
		if (version < 4) return { b: 1, f: false, lin: false, name: "8-bit" };
		var t;
		if (version === 4) t = [[1, 0, 0], [2, 0, 0], [4, 0, 1], [2, 1, 1], [4, 1, 1]][p];
		else if (version <= 6) t = { 100: [1, 0, 1], 150: [1, 0, 0], 200: [2, 0, 1], 250: [2, 0, 0], 300: [4, 0, 1], 350: [4, 0, 0], 400: [2, 1, 1], 450: [2, 1, 0], 500: [4, 1, 1], 550: [4, 1, 0] }[p];
		else { var base = Math.floor(p / 100); t = { 1: [1, 0], 2: [2, 0], 3: [4, 0], 5: [2, 1], 6: [4, 1], 7: [8, 1] }[base]; if (t) t = [t[0], t[1], p % 100 === 0 ? 1 : 0]; }
		if (!t) throw new Error("This GIMP file uses an unknown precision (" + p + ")");
		return { b: t[0], f: !!t[1], lin: !!t[2], name: (t[0] * 8) + "-bit " + (t[1] ? "float" : "integer") + (t[2] ? " linear" : "") };
	}
	var HALF = null, SRGB = null, SRGB_N = 16384;
	function halfTable() { if (HALF) return HALF; HALF = new Float32Array(65536); for (var h = 0; h < 65536; h++) { var s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, f = h & 1023; HALF[h] = e === 0 ? s * f * Math.pow(2, -24) : e === 31 ? (f ? NaN : s * Infinity) : s * (1 + f / 1024) * Math.pow(2, e - 15); } return HALF; }
	function srgbTable() { if (SRGB) return SRGB; SRGB = new Uint8Array(SRGB_N + 1); for (var i = 0; i <= SRGB_N; i++) { var v = i / SRGB_N; SRGB[i] = Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)); } return SRGB; }

	function read(input, opts) {
		opts = opts || {};
		var u = input instanceof Uint8Array ? input : new Uint8Array(input.buffer ? input.buffer : input, input.byteOffset || 0, input.byteLength);
		var dv = new DataView(u.buffer, u.byteOffset, u.byteLength), N = u.length, notes = [], noteSet = {};
		function note(t, who) { if (!noteSet[t]) { noteSet[t] = []; notes.push(t); } if (who && noteSet[t].indexOf(who) < 0) noteSet[t].push(who); }   // one line per kind of problem, with the layers it concerns
		function chk(p, k) { if (p < 0 || p + k > N) throw new Error("The file ends early (damaged or not finished saving)"); }
		var magic = "gimp xcf "; if (N < 26) throw new Error("This is not a GIMP .xcf file"); for (var i = 0; i < 9; i++) if (u[i] !== magic.charCodeAt(i)) throw new Error(u[0] === 0x1f && u[1] === 0x8b ? "This is a compressed .xcf.gz / .xcfgz: unzip it first, or save it from GIMP as a plain .xcf" : "This is not a GIMP .xcf file");
		var tag = String.fromCharCode(u[9], u[10], u[11], u[12]), version;
		if (tag === "file") version = 0; else if (/^v\d{3}$/.test(tag)) version = parseInt(tag.slice(1), 10); else throw new Error("Unknown GIMP file version (" + tag + ")");
		if (version >= 100) throw new Error("This is a CinePaint file (XCF " + version + "), not supported");
		if (version > 26) note("Made by a newer GIMP (file version " + version + "): read as far as this editor understands it");
		var pos = 14, wide = version >= 11;
		function u32() { chk(pos, 4); var v = dv.getUint32(pos); pos += 4; return v; }
		function i32() { chk(pos, 4); var v = dv.getInt32(pos); pos += 4; return v; }
		function ptr() { if (!wide) return u32(); chk(pos, 8); var hi = dv.getUint32(pos), lo = dv.getUint32(pos + 4); pos += 8; return hi * 4294967296 + lo; }
		function str() { var n = u32(); if (!n) return ""; chk(pos, n); var b = u.subarray(pos, pos + n - (u[pos + n - 1] === 0 ? 1 : 0)); pos += n; return utf8(b); }
		function props(cb) {
			for (var guard = 0; guard < 100000; guard++) {
				var id = u32(), len = u32(); if (id === 0) return;
				if (id === 1) { var nc = u32(); chk(pos, nc * 3); cb(id, pos - 4, 4 + nc * 3, nc); pos += nc * 3; continue; }   // PROP_COLORMAP: the length word is wrong in some old files
				chk(pos, len); cb(id, pos, len); pos += len;
			}
			throw new Error("Damaged property list");
		}
		var W = u32(), Hh = u32(), base = u32(); if (!W || !Hh || W > 524288 || Hh > 524288) throw new Error("Damaged GIMP file (canvas " + W + " × " + Hh + ")");
		if (base > 2) throw new Error("Unknown colour mode in this GIMP file");
		var prec = precisionOf(version, version >= 4 ? u32() : 150), compression = 0, cmap = null;
		if (base === 2 && prec.b !== 1) throw new Error("Damaged GIMP file (indexed image with " + prec.name + ")");
		var little = prec.b > 1 && version >= 7 && version <= 11;   // development GIMP builds wrote high-bit data in host order (see the XCF spec)
		props(function (id, p, len, nc) {
			if (id === 17) compression = u[p];
			else if (id === 1 && base === 2) { cmap = new Uint8Array(768); cmap.set(u.subarray(p + 4, p + 4 + Math.min(nc, 256) * 3)); }
		});
		if (compression > 2) throw new Error("This GIMP file uses a compression this editor cannot read (" + compression + ")");
		if (base === 2 && !cmap) { note("Indexed image without a colour map: shown in grey"); cmap = new Uint8Array(768); for (var ci = 0; ci < 256; ci++) cmap[ci * 3] = cmap[ci * 3 + 1] = cmap[ci * 3 + 2] = ci; }
		var lptrs = []; for (var g = 0; g < 1e6; g++) { var lp = ptr(); if (!lp) break; lptrs.push(lp); }
		var chans = 0; try { while (ptr()) chans++; } catch (e) { /* channel list is not needed */ }
		if (chans) note(chans + " saved selection channel" + (chans === 1 ? " was" : "s were") + " left out");
		var srgb = prec.lin || prec.f ? srgbTable() : null;   // float GIMP images are usually linear too; gamma floats skip the curve below
		var half = prec.f && prec.b === 2 ? halfTable() : null;
		/* one component (0..1) at raw[o] */
		function comp(raw, o) {
			switch (prec.b) {
				case 2: { var h = little ? raw[o] | (raw[o + 1] << 8) : (raw[o] << 8) | raw[o + 1]; return half ? half[h] : h / 65535; }
				case 4: { var d4 = new DataView(raw.buffer, raw.byteOffset + o, 4); return prec.f ? d4.getFloat32(0, little) : d4.getUint32(0, little) / 4294967295; }
				case 8: { var d8 = new DataView(raw.buffer, raw.byteOffset + o, 8); return d8.getFloat64(0, little); }
			}
			return raw[o] / 255;
		}
		function to8(v, colour) { if (!(v > 0)) return 0; if (v >= 1) return 255; return colour && prec.lin ? srgb[Math.round(v * SRGB_N)] : Math.round(v * 255); }
		var lin8 = prec.b === 1 && prec.lin ? (function () { var t = new Uint8Array(256), s = srgbTable(); for (var k = 0; k < 256; k++) t[k] = s[Math.round(k / 255 * SRGB_N)]; return t; })() : null;

		/* the pixels of a hierarchy -> raw interleaved bytes (w*h*bpp), or null */
		function pixels(hptr, w, h, bppWant, what) {
			pos = hptr; var hw = u32(), hh = u32(), bpp = u32(), lev = ptr();
			if (hw !== w || hh !== h) throw new Error(what + ": size does not match");
			if (bpp !== bppWant) throw new Error(what + ": " + bpp + " bytes per pixel, expected " + bppWant);
			pos = lev; var lw = u32(), lh = u32(); if (lw !== w || lh !== h) throw new Error(what + ": level size does not match");
			var tx = Math.ceil(w / 64), ty = Math.ceil(h / 64), nt = tx * ty, tp = new Array(nt + 1);
			for (var t = 0; t < nt; t++) { tp[t] = ptr(); if (!tp[t]) throw new Error(what + ": missing tiles"); }
			tp[nt] = ptr() || 0;
			var raw = new Uint8Array(w * h * bpp);
			for (var j = 0; j < ty; j++) for (var i = 0; i < tx; i++) {
				var k = j * tx + i, x0 = i * 64, y0 = j * 64, tw = Math.min(64, w - x0), th = Math.min(64, h - y0), n = tw * th, size = n * bpp, tile, p = tp[k];
				chk(p, 1);
				if (compression === 0) { chk(p, size); tile = u.subarray(p, p + size); }
				else if (compression === 2) { var lim = k + 1 < nt ? Math.min(N, tp[k + 1] > p ? tp[k + 1] : N) : N; tile = (opts.inflate || inflate)(u.subarray(0, lim), p, size); if (tile.length < size) throw new Error(what + ": a tile is too short"); }
				else tile = rle(p, n, bpp);
				for (var yy = 0; yy < th; yy++) raw.set(tile.subarray(yy * tw * bpp, (yy + 1) * tw * bpp), ((y0 + yy) * w + x0) * bpp);
			}
			return raw;
		}
		function rle(p, n, bpp) {
			var out = new Uint8Array(n * bpp);
			for (var c = 0; c < bpp; c++) {
				var k = 0;
				while (k < n) {
					chk(p, 1); var op = u[p++], cnt, v;
					if (op <= 126) { cnt = op + 1; chk(p, 1); v = u[p++]; if (k + cnt > n) throw new Error("Damaged tile (RLE)"); for (; cnt--; k++) out[k * bpp + c] = v; }
					else if (op === 127) { chk(p, 3); cnt = (u[p] << 8) | u[p + 1]; v = u[p + 2]; p += 3; if (k + cnt > n) throw new Error("Damaged tile (RLE)"); for (; cnt--; k++) out[k * bpp + c] = v; }
					else if (op === 128) { chk(p, 2); cnt = (u[p] << 8) | u[p + 1]; p += 2; chk(p, cnt); if (k + cnt > n) throw new Error("Damaged tile (RLE)"); for (; cnt--; k++) out[k * bpp + c] = u[p++]; }
					else { cnt = 256 - op; chk(p, cnt); if (k + cnt > n) throw new Error("Damaged tile (RLE)"); for (; cnt--; k++) out[k * bpp + c] = u[p++]; }
				}
			}
			return out;
		}
		/* raw pixels of one layer -> RGBA 8-bit */
		function toRGBA(raw, w, h, type) {
			var nc = [3, 4, 1, 2, 1, 2][type], alpha = type & 1, out = new Uint8ClampedArray(w * h * 4), n = w * h, b = prec.b, step = nc * b, p, i, o;
			if (type >= 4) { for (p = 0, i = 0, o = 0; p < n; p++, i += step, o += 4) { var ix = raw[i] * 3; out[o] = cmap[ix]; out[o + 1] = cmap[ix + 1]; out[o + 2] = cmap[ix + 2]; out[o + 3] = alpha ? raw[i + 1] : 255; } return out; }
			var grey = type >= 2;
			if (b === 1) {
				for (p = 0, i = 0, o = 0; p < n; p++, i += step, o += 4) {
					var r = raw[i], gg = grey ? r : raw[i + 1], bl = grey ? r : raw[i + 2];
					if (lin8) { r = lin8[r]; gg = lin8[gg]; bl = lin8[bl]; }
					out[o] = r; out[o + 1] = gg; out[o + 2] = bl; out[o + 3] = alpha ? raw[i + nc - 1] : 255;
				}
				return out;
			}
			for (p = 0, i = 0, o = 0; p < n; p++, i += step, o += 4) {
				var r2 = to8(comp(raw, i), true); out[o] = r2;
				out[o + 1] = grey ? r2 : to8(comp(raw, i + b), true); out[o + 2] = grey ? r2 : to8(comp(raw, i + 2 * b), true);
				out[o + 3] = alpha ? to8(comp(raw, i + (nc - 1) * b), false) : 255;
			}
			return out;
		}
		function maskData(raw, w, h) { var n = w * h, out = new Uint8Array(n), b = prec.b; if (b === 1) return raw.length === n ? raw : raw.subarray(0, n); for (var p = 0; p < n; p++) out[p] = to8(comp(raw, p * b), false); return out; }
		function parasiteText(p, len) {
			var e = p + len, q = p, save = pos;
			try {
				while (q < e) { pos = q; var name = str(), flags = u32(), plen = u32(); q = pos + plen; if (q > e) break;
					if (name === "gimp-text-layer") { var s = utf8(u.subarray(pos, pos + plen)), m = /\(text\s+"((?:[^"\\]|\\.)*)"/.exec(s) || /\(markup\s+"((?:[^"\\]|\\.)*)"/.exec(s); pos = save; if (!m) return ""; return m[1].replace(/\\(.)/g, function (a, c) { return c === "n" ? "\n" : c; }).replace(/<[^>]*>/g, ""); } }
			} catch (x) { /* ignore a broken parasite */ }
			pos = save; return null;
		}

		var layers = [], byPath = {}, top = 0;   // top = position of the next top-level item (top-level items carry no PROP_ITEM_PATH)
		lptrs.forEach(function (lp, li) {
			var L = { name: "Layer", x: 0, y: 0, w: 0, h: 0, data: null, opacity: 1, visible: true, mode: 0, blend: "source-over", modeName: "Normal", mask: null, maskOff: false, group: false, parent: -1, text: null, effects: 0, floating: false, path: null };
			try {
				pos = lp; L.w = u32(); L.h = u32(); var type = u32(); L.name = str() || "Layer";
				var opa = null, fopa = null, applyMask = true, isText = false;
				props(function (id, p, len) {
					var v = len >= 4 ? dv.getUint32(p) : 0;
					switch (id) {
						case 5: L.floating = true; break;
						case 6: opa = v; break;
						case 7: L.mode = v; break;
						case 8: L.visible = v !== 0; break;
						case 11: applyMask = v !== 0; break;
						case 15: L.x = dv.getInt32(p); L.y = dv.getInt32(p + 4); break;
						case 21: { var tx = parasiteText(p, len); if (tx != null) { isText = true; L.text = tx; } break; }
						case 26: isText = true; break;
						case 29: L.group = true; break;
						case 30: { var path = []; for (var q = 0; q + 4 <= len; q += 4) path.push(dv.getUint32(p + q)); L.path = path; break; }
						case 33: if (len >= 4) fopa = dv.getFloat32(p); break;
					}
				});
				L.opacity = Math.max(0, Math.min(1, fopa != null && isFinite(fopa) ? fopa : opa != null ? opa / 255 : 1));
				var hptr = ptr(), mptr = ptr();
				if (version >= 20) { var ne = 0; for (var e = 0; e < 1000; e++) { var ep = ptr(); if (!ep) break; ne++; } L.effects = ne; }
				L.modeName = MODE_NAMES[L.mode] || ("Mode " + L.mode);
				if (!L.path || !L.path.length) L.path = [top]; if (L.path.length === 1) top = L.path[0] + 1;
				if (L.path.length > 1) { var pk = L.path.slice(0, -1).join(","); L.parent = byPath[pk] != null ? byPath[pk] : -1; }
				if (L.group) { byPath[L.path.join(",")] = layers.length; L.blend = null; if (mptr) note("Masks on layer groups are not supported: left out", L.name); if (L.mode !== 61 && L.mode !== 0 && L.mode !== 28) note("Group blend modes are not supported: groups are drawn as pass-through", L.name); }
				else {
					if (type > 5 || [0, 0, 2, 2, 4, 4][type] !== base * 2) throw new Error("its colour type does not match the image");
					if (!L.w || !L.h) throw new Error("it is empty");
					if (L.w * L.h > 268435456) throw new Error("it is too large (" + L.w + " × " + L.h + ")");
					var nc = [3, 4, 1, 2, 1, 2][type];
					L.data = toRGBA(pixels(hptr, L.w, L.h, nc * prec.b, "Layer “" + L.name + "”"), L.w, L.h, type);
					L.blend = BLEND[L.mode] !== undefined ? BLEND[L.mode] : null;
					if (L.blend === null) note("Layer mode “" + L.modeName + "” is not in this editor: drawn as Normal", L.name);
					if (L.mode === 5) note("“Overlay (old)” layers from old GIMP files look like Soft light, so they open as Soft light", L.name);
					if (isText) { note("Text layers became pixels, named after their text", L.name); if (L.text && (!L.name || L.name === "Layer")) L.name = L.text.slice(0, 80); }
					if (L.effects) note("GIMP live filters (effects) are not applied: those layers show their pixels without them", L.name);
					if (L.floating) note("A floating selection opened as a normal layer", L.name);
					if (mptr) {
						pos = mptr; var mw = u32(), mh = u32(); str(); props(function () {}); var mh2 = ptr();
						if (mw !== L.w || mh !== L.h) note("A layer mask with the wrong size was left out", L.name);
						else if (!applyMask) { note("Disabled layer masks were left out", L.name); L.maskOff = true; }
						else L.mask = { data: maskData(pixels(mh2, mw, mh, prec.b, "Mask of “" + L.name + "”"), mw, mh), w: mw, h: mh };
					}
				}
				layers.push(L);
			} catch (err) {
				note("Layer " + (li + 1) + (L.name && L.name !== "Layer" ? " (“" + L.name + "”)" : "") + " could not be read: " + (err && err.message || err));
				if (L.group && L.path) { byPath[L.path.join(",")] = layers.length; L.data = null; layers.push(L); }
			}
		});
		notes = notes.map(function (t) { var w = noteSet[t]; return w.length ? t + " (" + w.slice(0, 4).join(", ") + (w.length > 4 ? " and " + (w.length - 4) + " more" : "") + ")" : t; });
		return { w: W, h: Hh, version: version, base: ["RGB", "Grayscale", "Indexed"][base], precision: prec.name, compression: ["none", "RLE", "zlib"][compression], layers: layers, notes: notes };
	}
	function utf8(b) {
		if (typeof TextDecoder !== "undefined") return new TextDecoder("utf-8").decode(b);
		var s = ""; for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); try { return decodeURIComponent(escape(s)); } catch (e) { return s; }
	}

	root.MESXcf = { write: write, read: read, inflate: inflate, MODES: MODES, BLEND: BLEND, MODE_NAMES: MODE_NAMES };
	if (typeof module !== "undefined" && module.exports) module.exports = root.MESXcf;
})(typeof window !== "undefined" ? window : globalThis);

/* MES Photo Editor: GIMP (.xcf) export, and File -> "Files and folders": where each layer came from, the autosave in this browser, and a folder on this computer
 * (File System Access API: Chrome and Edge on a computer, Brave only after brave://flags/#file-system-access-api; elsewhere a read-only folder through <input webkitdirectory>). */
(function () {
	"use strict";
	var PE = window.PE, X = window.MESXcf, P = window.MESPixel, I = window.MESImg, el = PE.el, esc = PE.esc;

	/* ---------- save as GIMP ---------- */
	PE.saveXcf = function () {
		var d = PE.doc; if (!d) { PE.toast("Open or create an image first"); return; } PE.relink();
		var out = [], skipped = 0;
		d.layers.forEach(function (L) {
			if (PE.isGroup(L)) return; var b = PE.bounds(L), fr = PE.fxReach ? PE.fxReach(L) : 0; b = { x: b.x - fr, y: b.y - fr, w: b.w + fr * 2, h: b.h + fr * 2 }; var x0 = Math.max(0, Math.floor(b.x)), y0 = Math.max(0, Math.floor(b.y)), x1 = Math.min(d.w, Math.ceil(b.x + b.w)), y1 = Math.min(d.h, Math.ceil(b.y + b.h));
			if (x1 <= x0 || y1 <= y0) { skipped++; return; }
			var w = x1 - x0, h = y1 - y0, c = PE.mk(w, h), x = c.getContext("2d");
			PE.drawLayer(x, Object.assign({}, L, { _p: null, opacity: 1, blend: "source-over", visible: true }), [1, 0, 0, 1, -x0, -y0], "xcf", w, h);
			var id = x.getImageData(0, 0, w, h); out.push({ name: L.name, x: x0, y: y0, w: w, h: h, data: new Uint8Array(id.data.buffer), opacity: L.opacity, visible: PE.effVisible(L), mode: X.MODES[L.blend] || 0 });
		});
		if (!out.length) { PE.toast("Nothing to save: every layer is outside the canvas"); return; }
		var bytes = X.write({ w: d.w, h: d.h, layers: out });
		PE.download(new Blob([bytes], { type: "image/x-xcf" }), window.MESImg.cleanFileName(d.name) + ".xcf"); PE.toast("Saved a GIMP file with " + out.length + " layer" + (out.length === 1 ? "" : "s") + (skipped ? " (" + skipped + " outside the canvas skipped)" : "") + ". Text became pixels; groups and masks are flattened.");
	};

	/* ---------- open a GIMP file: layers, groups, masks, offsets, opacity, modes (MESXcf.read). place = add into the open image as a group named after the file ---------- */
	PE.loadXcf = function (buf, name, meta, place) {
		var r; try { r = X.read(buf); } catch (e) { PE.toast("Can't open " + name + ": " + (e && e.message || e)); return false; }
		var notes = r.notes.slice(), d, made = [], skipped = 0;
		if (place && PE.doc) d = PE.doc; else { if (!PE.newDoc(r.w, r.h, null, I.baseName(name))) return false; d = PE.doc; d.layers = []; d.file = PE.mkSrc(Object.assign({ file: name }, meta || {}, { how: "xcf" })); }
		var src = PE.mkSrc(Object.assign({}, meta || {}, { how: "xcf", file: name }));
		r.layers.forEach(function (n) {   // top-first, like the file
			var L;
			if (n.group) { L = PE.makeGroup(n.name); L.collapsed = true; }
			else {
				if (!n.data || n.w > PE.MAXPX || n.h > PE.MAXPX || n.w * n.h > PE.MAXAREA) { if (n.data) { skipped++; notes.push("“" + n.name + "” is too large for a browser (" + n.w + " × " + n.h + "): left out"); } made.push(null); return; }
				var c = PE.mk(n.w, n.h); c.getContext("2d").putImageData(new ImageData(n.data, n.w, n.h), 0, 0);
				L = PE.makeLayer({ canvas: c, name: n.name, x: n.x, y: n.y, src: Object.assign({}, src, { w: n.w, h: n.h }) });
				L.blend = n.blend || "source-over";
				if (n.mask) { var mc = PE.mk(n.w, n.h), mx = mc.getContext("2d"), id = mx.createImageData(n.w, n.h), a = id.data, m = n.mask.data; for (var i = 0; i < m.length; i++) a[i * 4 + 3] = m[i]; mx.putImageData(id, 0, 0); L.mask = mc; }
			}
			L.visible = n.visible; L.opacity = n.opacity; made.push(L);
		});
		r.layers.forEach(function (n, i) { var L = made[i]; if (!L) return; var p = n.parent >= 0 ? made[n.parent] : null; L.group = p ? p.id : null; });
		var list = made.filter(Boolean).reverse();   // the editor keeps layers bottom-first, a group's header after its members
		if (!list.some(function (L) { return !PE.isGroup(L); })) { if (!place) { d.layers.push(PE.makeLayer({ name: "Layer 1" })); d.activeId = d.layers[0].id; PE.commit("Open GIMP file"); PE.fit(); PE.emit("docsize"); } PE.toast("No layers could be read from " + name + (notes.length ? ": " + notes[0] : "")); return false; }
		if (place) {
			var G = PE.makeGroup(I.baseName(name)); G.collapsed = true;   // the file becomes one group on top of everything, outside any other group
			list.forEach(function (L) { if (L.group == null) L.group = G.id; }); list.push(G);
			Array.prototype.push.apply(d.layers, list); d.activeId = G.id; PE.relink(); PE.commit("Add GIMP file " + name); PE.emit("layers"); PE.invalidate();
		} else {
			d.layers = list; d.activeId = list[list.length - 1].id; PE.relink(); PE.commit("Open GIMP file"); PE.historyStartHere(); PE.dirty = false; PE.fit(); PE.emit("docsize"); PE.emit("layers");
		}
		PE.setTool("move");
		var nl = list.filter(function (L) { return !PE.isGroup(L); }).length, ng = list.length - nl - (place ? 1 : 0);
		var msg = (place ? "Added " : "Opened ") + nl + " layer" + (nl === 1 ? "" : "s") + (ng ? " and " + ng + " group" + (ng === 1 ? "" : "s") : "") + " from the GIMP file" + (r.precision.indexOf("8-bit") !== 0 || / linear/.test(r.precision) ? " (" + r.precision + ", shown in 8-bit)" : "");
		var info = notes.filter(function (t) { return /^Text layers/.test(t); }); notes = notes.filter(function (t) { return info.indexOf(t) < 0; });
		if (info.length) msg += ". Text layers are now pixels (the text is the layer name)";
		if (!notes.length) { PE.toast(msg); return true; }
		var w = el("div", "pe-xcf-notes"); w.innerHTML = "<p>" + esc(msg) + ". A few things in it work differently here:</p><ul>" + notes.map(function (t) { return "<li>" + esc(t) + "</li>"; }).join("") + "</ul>";
		PE.modal({ title: "Opened “" + name + "”", body: w, buttons: [{ label: "OK", primary: true, act: function (m) { m.close(); } }] });
		return true;
	};

	/* ---------- files and folders ---------- */
	var IMG = /\.(png|jpe?g|webp|gif|bmp|avif|psd|xcf|mesproj|zip)$/i, BRAVE_FLAG = "brave://flags/#file-system-access-api", dirHandle = null, roFiles = null, roName = "";
	var handles = PE.srcHandles = {}, hseq = 0;   // memory only: file handles of pictures added from the connected folder (a handle cannot go into a project file)
	function canFS() { return typeof window.showDirectoryPicker === "function"; }
	function isBrave() { return !!(navigator.brave && typeof navigator.brave.isBrave === "function"); }
	function isMobile() { return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || "") || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform || "")); }
	function idb(fn) { return new Promise(function (res, rej) { var r = indexedDB.open("mes-photo-editor", 1); r.onupgradeneeded = function () { r.result.createObjectStore("kv"); }; r.onsuccess = function () { var db = r.result; Promise.resolve(fn(db.transaction("kv", "readwrite").objectStore("kv"))).then(res, rej); }; r.onerror = function () { rej(r.error); }; }); }
	function rq(r) { return new Promise(function (res, rej) { r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; }); }
	function perm(h, write, ask) { var o = { mode: write ? "readwrite" : "read" }; if (!h || !h.queryPermission) return Promise.resolve("granted"); return h.queryPermission(o).then(function (p) { return p === "granted" || !ask ? p : h.requestPermission(o); }); }
	function permText(p) { return p === "granted" ? "the editor can open and save files there" : p === "prompt" ? "the browser will ask again before the editor saves there" : "the browser blocks saving there"; }
	function errText(x) { return x && x.message ? x.message : String(x); }
	function namesIn(dir) { return (async function () { var used = {}; for await (var k of dir.keys()) used[String(k).toLowerCase()] = 1; return used; })(); }
	function writeFile(dir, name, blob) { return dir.getFileHandle(name, { create: true }).then(function (fh) { return fh.createWritable().then(function (w) { return w.write(blob).then(function () { return w.close(); }, function (e) { try { w.abort(); } catch (x) {} throw e; }); }).then(function () { return fh; }); }); }
	function regHandle(fh, dir) { var k = "h" + (++hseq); handles[k] = { fh: fh, dir: dir, name: fh.name, dirName: dir ? dir.name : "" }; return k; }
	/* a layer's provenance, with the live location of a picture that was moved since it was added */
	function srcOf(s) { var h = s && s.hk && handles[s.hk]; return h ? Object.assign({}, s, { dir: h.dirName, file: h.name }) : s; }
	function retarget(hk, dirName, fileName) { var d = PE.doc; if (!d) return; var fix = function (s) { return s && s.hk === hk ? Object.assign({}, s, { dir: dirName, file: fileName }) : s; }; d.layers.forEach(function (L) { L.src = fix(L.src); }); d.file = fix(d.file); }
	/* move = FileSystemHandle.move() when the browser has it for files on disk, else copy, check the size, then remove the original */
	function moveOne(fh, src, target, name, newName) {
		var copy = function () { return fh.getFile().then(function (f) { return writeFile(target, newName, f).then(function (nfh) { return nfh.getFile().then(function (c) { if (c.size !== f.size) throw new Error("the copy in “" + target.name + "” is incomplete, so the original was kept"); return src.removeEntry(name); }).then(function () { return nfh; }); }); }); };
		if (typeof fh.move !== "function") return copy();
		return fh.move(target, newName).then(function () { return fh; }, function () { return src.getFileHandle(name).then(copy, function () { return target.getFileHandle(newName); }); });
	}
	function thumbOf(L, n) { var c = PE.mk(n, n), x = c.getContext("2d"), w = L.canvas.width, h = L.canvas.height, s = Math.min(n / w, n / h); x.fillStyle = "#4a4a55"; x.fillRect(0, 0, n, n); x.fillStyle = "#6a6a76"; for (var i = 0; i < n; i += 6) for (var j = 0; j < n; j += 6) if (((i + j) / 6) % 2 === 0) x.fillRect(i, j, 6, 6); x.drawImage(L.canvas, (n - w * s) / 2, (n - h * s) / 2, w * s, h * s); c.className = "pe-fx-th"; return c; }
	function btn(t, title) { var b = el("button", "pe-btn pe-btn--sm", esc(t)); b.type = "button"; if (title) b.title = title; return b; }

	/* ---------- folder-access reminder: a chip in the status bar while this site can change files in a folder ----------
	 * The page reaches a folder only through its handle (kept in memory while connected, and in IndexedDB "dir" so Reconnect works next time).
	 * Disconnect drops both, so the editor can no longer reach the folder at all; the browser's own permission entry is removed in its site settings. */
	var folderListeners = []; PE.on("folder", function () { folderListeners = folderListeners.filter(function (f) { return f() !== false; }); });
	var remembered = null, chip = null;   // remembered = the stored handle when the browser still grants write access to it without asking
	var REVOKE = "In Brave or Chrome you can also remove it there: click the icon left of the address (lock or sliders) › Site settings › File editing (or the folder listed in that pop-up).";
	function accessName() { return dirHandle ? dirHandle.name : remembered ? remembered.name : ""; }
	function drawChip() {
		var st = document.querySelector("#pe .pe-status"); if (!st) return; var nm = accessName();
		if (!nm) { if (chip) chip.hidden = true; return; }
		if (!chip) {
			chip = el("span", "pe-fchip"); chip.setAttribute("role", "status"); st.insertBefore(chip, st.firstChild);
			chip.addEventListener("click", function (e) { var b = e.target.closest && e.target.closest("button"); if (!b) return; if (b.dataset.a === "off") PE.disconnectFolder(); else PE.dlgFolder("folder"); });
		}
		chip.hidden = false; chip.title = "This site can open and change files in “" + nm + "” while folder access is on. " + REVOKE;
		chip.innerHTML = '<button type="button" class="pe-fchip-n" data-a="open">📁 Folder access: <b>' + esc(nm) + '</b></button><span aria-hidden="true">·</span><button type="button" class="pe-fchip-x" data-a="off">Disconnect</button>';
	}
	PE.folderAccess = function () { return accessName(); };
	PE.folderHandle = function () { return dirHandle || remembered || null; };   // the connected folder (for Save as / Open pickers to start in, and to show a project file's folder)
	PE.disconnectFolder = function () {
		var nm = accessName(); dirHandle = null; remembered = null; roFiles = null; for (var k in handles) delete handles[k];
		idb(function (st) { return rq(st.delete("dir")); }).catch(function () {}).then(function () { drawChip(); PE.emit("folder"); PE.toast(nm ? "Disconnected “" + nm + "”: the editor can no longer open or change files there" : "No folder is connected"); });
	};
	/* on load: a folder from an earlier visit that the browser still lets the page write to (Chrome's "Allow on every visit") gets the chip too */
	if (canFS()) setTimeout(function () {
		idb(function (st) { return rq(st.get("dir")); }).then(function (h) { if (!h || dirHandle) return; return perm(h, true, false).then(function (p) { if (p === "granted" && !dirHandle) { remembered = h; drawChip(); } }); }).catch(function () {});
	}, 400);

	/* focus: "folder" scrolls to the folder section, anything else opens at the top ("Where your images are") */
	PE.dlgFolder = function (focus) {
		var wrap = el("div", "pe-fx"), token = 0, entries = [], stored = null;
		function sec(title, help) { var s = el("section", "pe-fx-sec"), h = el("h3", "pe-fx-h", esc(title)); if (help) h.appendChild(PE.helpBtn(title, esc(help))); s.appendChild(h); wrap.appendChild(s); return s; }

		/* 1. where the images are */
		var sW = sec("Where your images are"), docP = el("p", "pe-fx-doc"), list = el("div", "pe-fx-list");
		sW.appendChild(el("p", "pe-hint2", "Browsers never show where a file is on your disk (its full path), only its name, and for a connected folder the folder's name. This is everything the editor knows about the open image:"));
		sW.appendChild(docP); sW.appendChild(list);
		function drawWhere() {
			var d = PE.doc; list.innerHTML = ""; if (!d) { docP.textContent = "No image is open."; return; }
			var f = d.file ? P.describeSource(srcOf(d.file)) : null;
			docP.innerHTML = "<b>This image</b>: " + esc(d.name) + " · " + d.w + " × " + d.h + " px · " + esc(f ? f.text : "Made in the editor (New image)");
			var rows = d.layers.slice().reverse().filter(function (L) { return !PE.isGroup(L); }), shown = rows.slice(0, 80); PE.relink();
			shown.forEach(function (L) {
				var s = srcOf(L.src), info = P.describeSource(s), r = el("div", "pe-fx-row"), m = el("div", "pe-fx-m"), grp = PE.ancestorsOf(L).map(function (g) { return g.name; }).reverse().join(" › ");
				r.appendChild(thumbOf(L, 34));
				m.innerHTML = '<b class="pe-fx-n">' + esc(L.name) + "</b>" + (grp ? '<span class="pe-fx-g">in ' + esc(grp) + "</span>" : "") + '<span class="pe-fx-from pe-fx-from--' + info.how + '">' + esc(info.text) + '</span><span class="pe-fx-px">' + L.canvas.width + " × " + L.canvas.height + " px" + (s && s.w && (s.w !== L.canvas.width || s.h !== L.canvas.height) ? " (the file: " + s.w + " × " + s.h + ")" : "") + (L.type === "text" ? " · text layer" : L.eq ? " · equation" : "") + "</span>";
				r.appendChild(m);
				var h = s && s.hk && handles[s.hk];
				if (h && canFS()) { var b = btn("Move to another folder…", "Move the file " + h.name + " out of “" + h.dirName + "” into a folder you choose (you confirm first)"); b.addEventListener("click", function () { moveFile(s.hk, b); }); r.appendChild(b); }
				list.appendChild(r);
			});
			if (!rows.length) list.appendChild(el("p", "pe-hint2", "No layers."));
			if (rows.length > shown.length) list.appendChild(el("p", "pe-hint2", "…and " + (rows.length - shown.length) + " more layers."));
		}

		/* 2. a folder on this computer */
		var sF = sec("Folder on this computer", "Connect a folder and the editor lists its pictures. Click one to add it as a layer (or to open it, if nothing is open); Shift-click opens it as a new image. Nothing is uploaded: the editor reads the files straight from your disk, and only with the permission you give in the browser's pop-up.");
		var stP = el("p", "pe-fx-st"), note = el("div", "pe-fx-note"), bar = el("div", "pe-fold-h"), saveRow = el("div", "pe-fx-save"), search = el("input", "pe-fold-s"), msg = el("p", "pe-hint2"), grid = el("div", "pe-fold-g");
		var acc = el("div", "pe-fx-acc"); acc.hidden = true; acc.setAttribute("role", "note");
		function drawAccess(name) {   // the calm reminder of what "connected" allows, and how to switch it off
			if (!name) { acc.hidden = true; return; } acc.hidden = false;
			acc.innerHTML = "<b>🔓 Folder access is on for “" + esc(name) + "”.</b> While it is, this site can read and change files in that folder (and its subfolders); the editor only writes when you press Save or Move. "
				+ "Turn it off with <i>Disconnect</i>, which forgets the folder here. " + esc(REVOKE) + " <span class=\"pe-fx-tip\">Tip: connect a dedicated folder (say, <i>Thumbnails</i>) rather than your whole OneDrive or Documents.</span> ";
			var off = btn("Disconnect", "Forget this folder: the editor can no longer open or change files in it"); off.addEventListener("click", function () { PE.disconnectFolder(); }); acc.appendChild(off);
		}
		var offL = function () { if (!wrap.isConnected) return false; stored = null; entries = []; grid.innerHTML = ""; msg.textContent = canFS() ? "Choose a folder to see its pictures." : ""; drawAccess(""); refreshState(); drawWhere(); };
		folderListeners.push(offL);
		search.type = "search"; search.placeholder = "Filter by name…"; search.setAttribute("aria-label", "Filter pictures by name");
		var bPick = btn("📂 Choose a folder…", "Pick a folder; the browser asks whether the editor may see and save files in it"), bAgain = btn("↺ Reconnect", "Use the folder from last time again (the browser asks for permission once more)"), bRo = btn("📂 Open a folder (read only)…", "List the pictures of a folder. This browser cannot save into it: saving goes to your Downloads folder"), roInp = el("input");
		roInp.type = "file"; roInp.multiple = true; roInp.setAttribute("webkitdirectory", ""); roInp.hidden = true; roInp.setAttribute("aria-hidden", "true"); bAgain.hidden = true;
		var nameIn = el("input"), kind = el("select"), bSave = btn("⬇ Save"), saveHint = el("p", "pe-hint2");
		nameIn.type = "text"; nameIn.value = PE.doc ? PE.doc.name : "image"; nameIn.setAttribute("aria-label", "File name"); nameIn.spellcheck = false; kind.setAttribute("aria-label", "Save as");
		kind.innerHTML = '<option value="png">PNG picture (flattened)</option><option value="proj">Project .mesproj (keeps layers; it is a ZIP)</option>';
		saveRow.appendChild(el("span", "pe-fx-l", "Save this image as")); saveRow.appendChild(nameIn); saveRow.appendChild(kind); saveRow.appendChild(bSave);
		if (canFS()) { bar.appendChild(bPick); bar.appendChild(bAgain); note.hidden = true; }
		else {
			note.innerHTML = (isBrave() ? "<b>Brave has folder access switched off.</b> To switch it on, copy <code>" + BRAVE_FLAG + "</code> into the address bar, set <i>File System Access API</i> to <i>Enabled</i> and press <i>Relaunch</i>. Then this window can open, save and move files in a folder."
				: isMobile() ? "<b>Phones and tablets cannot connect a folder</b> to a web page. On a computer, Chrome and Edge can (Brave after switching it on)."
				: "<b>This browser cannot connect a folder.</b> Chrome and Edge on a computer can, and Brave after switching on <code>" + BRAVE_FLAG + "</code>. Safari and Firefox cannot.")
				+ " You can still open a folder read only: its pictures are listed below and can be added as layers, but saving goes to your Downloads folder.";
			if (isBrave()) { var bCopy = btn("Copy the address", "Copies " + BRAVE_FLAG + " so you can paste it into Brave's address bar"); bCopy.addEventListener("click", function () { var fail = function () { window.prompt("Copy this address:", BRAVE_FLAG); }; try { navigator.clipboard.writeText(BRAVE_FLAG).then(function () { PE.toast("Copied. Paste it into the address bar"); }, fail); } catch (x) { fail(); } }); note.appendChild(document.createTextNode(" ")); note.appendChild(bCopy); }
			bar.appendChild(bRo); bar.appendChild(roInp);
		}
		[stP, acc, note, bar, saveRow, saveHint, search, msg, grid].forEach(function (x) { sF.appendChild(x); });

		function refreshState() {
			if (canFS()) {
				bPick.textContent = dirHandle ? "📂 Choose another folder…" : "📂 Choose a folder…"; bAgain.hidden = !(stored && !dirHandle); if (stored) bAgain.textContent = "↺ Reconnect to “" + stored.name + "”";
				bSave.textContent = dirHandle ? "⬇ Save into “" + dirHandle.name + "”" : "⬇ Save into a folder…"; saveHint.textContent = dirHandle ? "If a file with that name is already there, you are asked before it is replaced." : "You pick the folder first.";
				if (dirHandle) { var h = dirHandle; perm(h, true, false).then(function (p) { if (h === dirHandle) { stP.innerHTML = "Connected: <b>“" + esc(h.name) + "”</b> · " + esc(permText(p)) + "."; drawAccess(p === "granted" ? h.name : ""); } }).catch(function () {}); }
				else { stP.textContent = remembered ? "“" + remembered.name + "” from last time is not listed yet (press Reconnect), but the browser still lets this site use it." : "No folder is connected." + (stored ? " Last time it was “" + stored.name + "”." : ""); drawAccess(remembered ? remembered.name : ""); }
			} else {
				stP.textContent = roFiles ? "Open read only: “" + roName + "”, " + roFiles.length + " picture" + (roFiles.length === 1 ? "" : "s") + " (subfolders included)." : ""; stP.hidden = !roFiles;
				bSave.textContent = "⬇ Download"; saveHint.textContent = "This browser cannot write into a folder, so the file goes to your Downloads folder.";
			}
		}
		function count(name, n) { msg.textContent = n + " picture" + (n === 1 ? "" : "s") + " in “" + name + "”" + (n > 400 ? " (showing the first 400: use the filter)" : "") + (n ? ". Click: add as a layer · Shift-click: open as a new image." : "."); }
		function roEntries() { return roFiles.map(function (f) { var rel = (f.webkitRelativePath || f.name).split("/").slice(1).join("/") || f.name; return { name: f.name, label: rel, file: function () { return Promise.resolve(f); } }; }); }
		function load(h) {
			dirHandle = h; remembered = null; drawChip(); roFiles = null; var my = ++token; entries = []; grid.innerHTML = ""; msg.textContent = "Reading “" + h.name + "”…"; refreshState();
			(async function () { var out = []; try { var nd = 0; for await (var e of h.values()) { if (e.kind === "file" && IMG.test(e.name)) out.push(e); else if (e.kind === "directory" && nd++ < 300 && !/^(\.|__MACOSX)/.test(e.name)) { try { await e.getFileHandle("project.json"); out.push(e); } catch (x2) { } } } } catch (x) { if (my === token) msg.textContent = "Could not read the folder: " + errText(x); return; }
				if (my !== token) return; out.sort(function (a, b) { return a.name.localeCompare(b.name, undefined, { numeric: true }); }); entries = out.map(function (fh) { return fh.kind === "directory" ? { name: fh.name, label: fh.name + " (project folder)", dirProj: fh, file: function () { return Promise.reject(new Error("a folder")); } } : { name: fh.name, label: fh.name, fh: fh, file: function () { return fh.getFile(); } }; }); count(h.name, entries.length); render(); })();
		}
		function render() {
			var q = search.value.trim().toLowerCase(), shown = entries.filter(function (e) { return !q || e.label.toLowerCase().indexOf(q) >= 0; }).slice(0, 400); grid.innerHTML = "";
			var io = "IntersectionObserver" in window ? new IntersectionObserver(function (es) { es.forEach(function (x) { if (x.isIntersecting) { io.unobserve(x.target); x.target._load(); } }); }, { root: grid, rootMargin: "200px" }) : null;
			shown.forEach(function (e) {
				var t = el("button", "pe-fold-t"), c = el("canvas"), n = el("span", "pe-fold-n", esc(e.label)); t.type = "button"; c.width = 120; c.height = 90; t.appendChild(c); t.appendChild(n); t.title = e.label + " · click: add as a layer · Shift-click: open as a new image";
				t._load = function () { if (e.dirProj) { var xd = c.getContext("2d"); xd.fillStyle = "#2b2540"; xd.fillRect(0, 0, 120, 90); xd.font = "34px sans-serif"; xd.textAlign = "center"; xd.fillText("📁", 60, 48); xd.fillStyle = "#c4b5fd"; xd.font = "bold 12px sans-serif"; xd.fillText("PROJECT", 60, 74); return; }
					if (/\.(psd|xcf|mesproj|zip)$/i.test(e.name)) { var x = c.getContext("2d"); x.fillStyle = "#26262e"; x.fillRect(0, 0, 120, 90); x.fillStyle = "#9b9bab"; x.font = "bold 14px sans-serif"; x.textAlign = "center"; x.fillText(e.name.split(".").pop().toUpperCase(), 60, 50); return; }
					e.file().then(function (f) { return createImageBitmap(f, { resizeWidth: 120, resizeQuality: "medium" }).catch(function () { return PE.decodeFile(f); }); }).then(function (im) { var x = c.getContext("2d"), w = im.width || im.naturalWidth, h = im.height || im.naturalHeight, s = Math.min(120 / w, 90 / h); x.drawImage(im, (120 - w * s) / 2, (90 - h * s) / 2, w * s, h * s); }).catch(function () { n.textContent = "⚠ " + e.label; }); };
				if (io) io.observe(t); else t._load();
				if (e.dirProj) t.title = e.name + " · an unzipped project (project.json + layer PNGs): click to open it; Save then writes back into this folder";
				t.addEventListener("click", function (ev) { if (e.dirProj) { m.close(); PE.openFolderHandle(e.dirProj, "folder").catch(function (x) { PE.toast("Could not open " + e.name + ": " + errText(x)); }); return; } var o = { place: !!PE.doc && !ev.shiftKey }; if (e.fh) { o.how = "folder"; o.dir = dirHandle ? dirHandle.name : ""; o.hk = regHandle(e.fh, dirHandle); o.fh = e.fh; } else { o.how = "folder-ro"; o.dir = roName; }
					e.file().then(function (f) { PE.openFiles([f], o); m.close(); }).catch(function (x) { PE.toast("Could not open " + e.name + ": " + errText(x)); }); });
				grid.appendChild(t);
			});
		}
		search.addEventListener("input", render);
		bPick.addEventListener("click", function () { window.showDirectoryPicker({ id: "mes-photo-folder", mode: "readwrite" }).then(function (h) { stored = h; idb(function (st) { return rq(st.put(h, "dir")); }).catch(function () {}); load(h); }).catch(function (x) { if (!x || x.name !== "AbortError") msg.textContent = "Could not open the folder: " + errText(x); }); });
		bAgain.addEventListener("click", function () { var h = stored; if (!h) return; perm(h, true, true).then(function (p) { if (p === "granted") load(h); else msg.textContent = "The browser did not give access to “" + h.name + "”. Press Reconnect again, or choose the folder."; }).catch(function (x) { msg.textContent = "Could not reconnect: " + errText(x); }); });
		bRo.addEventListener("click", function () { roInp.click(); });
		roInp.addEventListener("change", function () {
			var fs = Array.prototype.slice.call(roInp.files || []); roInp.value = ""; if (!fs.length) return; roName = (fs[0].webkitRelativePath || "").split("/")[0] || "folder"; dirHandle = null; ++token;
			roFiles = fs.filter(function (f) { return IMG.test(f.name); }).sort(function (a, b) { return (a.webkitRelativePath || a.name).localeCompare(b.webkitRelativePath || b.name, undefined, { numeric: true }); });
			entries = roEntries(); count(roName, entries.length); render(); refreshState();
		});
		function saveTo(dh, k, name) {
			return perm(dh, true, true).then(function (p) { if (p !== "granted") throw new Error("the browser did not allow saving into “" + dh.name + "”"); return namesIn(dh); })
				.then(function (used) { if (used[name.toLowerCase()] && !window.confirm("“" + name + "” is already in “" + dh.name + "”. Replace it?")) throw "cancel"; return k === "proj" ? PE.projectBlob() : PE.exportBlob("png", 1, {}); })
				.then(function (b) { return writeFile(dh, name, b); })
				.then(function (fh) { if (k === "proj" && PE.linkProject) return fh.getFile().then(function (f) { PE.doc.name = P.projectBase(name); PE.linkProject(fh, { dir: dh.name, lm: f.lastModified, savedAt: Date.now() }); return fh; }); return fh; });
		}
		bSave.addEventListener("click", function () {
			if (!PE.doc) { PE.toast("Open or create an image first"); return; }
			var k = kind.value, base = I.cleanFileName((nameIn.value || "").trim().replace(/\.(png|mesproj)$/i, "") || PE.doc.name || "image"), name = base + (k === "proj" ? ".mesproj" : ".png");
			var ok = function (where) { if (k === "proj") { PE.dirty = false; if (PE.saveState) PE.saveState(); } PE.toast("Saved " + name + " " + where); };
			if (!canFS()) { (k === "proj" ? PE.projectBlob() : PE.exportBlob("png", 1, {})).then(function (b) { PE.download(b, name); ok("to your Downloads"); }).catch(function (x) { PE.toast("Could not save: " + errText(x)); }); return; }
			bSave.disabled = true;
			(dirHandle ? Promise.resolve(dirHandle) : window.showDirectoryPicker({ id: "mes-photo-folder", mode: "readwrite" }).then(function (h) { stored = h; idb(function (st) { return rq(st.put(h, "dir")); }).catch(function () {}); load(h); return h; }))
				.then(function (dh) { return saveTo(dh, k, name).then(function () { ok("into “" + dh.name + "”"); if (dh === dirHandle) load(dh); }); })
				.catch(function (x) { if (x === "cancel") { PE.toast("Not saved. Change the name to keep both files."); return; } if (x && x.name === "AbortError") return; PE.toast("Could not save: " + errText(x)); })
				.then(function () { bSave.disabled = false; });
		});
		nameIn.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); bSave.click(); } });
		function moveFile(hk, b) {
			var H = handles[hk]; if (!H) return; var src = H.dir, target, newName; b.disabled = true;
			perm(src, true, true).then(function (p) { if (p !== "granted") throw new Error("the browser did not allow changes in “" + src.name + "”"); return window.showDirectoryPicker({ id: "mes-photo-move", mode: "readwrite", startIn: src }); })
				.then(function (t) { target = t; return src.isSameEntry ? src.isSameEntry(t) : false; })
				.then(function (same) { if (same) throw new Error("that is the folder it is in already"); return namesIn(target); })
				.then(function (used) { newName = I.uniqueName(H.name, used);
					var q = "Move “" + H.name + "” from “" + src.name + "” to “" + target.name + "”?" + (newName !== H.name ? "\n\n“" + target.name + "” already has a file called “" + H.name + "”, so the moved one will be called “" + newName + "”." : "") + "\n\nThe original is removed from “" + src.name + "” only after the copy in “" + target.name + "” is complete.";
					if (!window.confirm(q)) throw "cancel"; return moveOne(H.fh, src, target, H.name, newName); })
				.then(function (nfh) { handles[hk] = { fh: nfh, dir: target, name: newName, dirName: target.name }; retarget(hk, target.name, newName); PE.toast("Moved " + newName + " to “" + target.name + "”"); if (dirHandle && src === dirHandle) load(dirHandle); drawWhere(); })
				.catch(function (x) { if (x === "cancel" || (x && x.name === "AbortError")) return; PE.toast(x && x.name === "SecurityError" ? "Press Move again: the browser needs a fresh click to open the folder chooser" : "Could not move: " + errText(x)); })
				.then(function () { b.disabled = false; });
		}

		/* 3. the autosaves in this browser (one per recent project) */
		var sA = sec("Autosave in this browser"), aP = el("p", "pe-fx-auto"), uP = el("p", "pe-hint2"), ab = el("div", "pe-fold-h"), bClear = btn("🗑 Clear all autosaves", "Delete the autosaved copies of your projects from this browser (you are asked first; project files on your disk are not touched)"), bRec = btn("Recent projects…", "Open one of the projects autosaved here or saved to a file");
		sA.appendChild(el("p", "pe-hint2", "While you work, the editor keeps a copy of each project in this browser's own storage (the IndexedDB database “mes-photo-editor” of mes.fm), 5 seconds after each change, so a reload or a crash does not lose your work. The last " + 8 + " projects are kept (500 MB at most) and listed under File → Open recent. They stay on this computer, in this browser only, and are not files you can find in a folder."));
		ab.appendChild(bRec); ab.appendChild(bClear); sA.appendChild(aP); sA.appendChild(ab); sA.appendChild(uP);
		var lk = PE.projectLink && PE.projectLink();
		sA.appendChild(el("p", "pe-hint2", lk ? "💾 This project is saved in the file <b>" + esc(PE.projectWhere()) + "</b>: " + esc(PE.modKey()) + "S writes it there" + (PE.autoFileOn() ? " (and Auto-save does, 20 s after you stop)" : "") + "." : "💾 Save project makes a real file (a .mesproj, which is an ordinary ZIP): in a folder you choose where the browser allows it, else in your Downloads folder. Export makes a flat picture."));
		function drawAuto() {
			(PE.recentReady ? PE.recentReady() : Promise.resolve([])).then(function () { var l = PE.recentList ? PE.recentList() : [], a = l.filter(function (e) { return e.bytes > 0; }), tot = 0; a.forEach(function (e) { tot += e.bytes; });
				bClear.disabled = !a.length; bRec.disabled = !l.length; aP.innerHTML = a.length ? "<b>" + a.length + "</b> project" + (a.length === 1 ? "" : "s") + " autosaved here (" + esc(P.bytesText(tot)) + "), the newest <b>" + esc(a[0].name || "Untitled") + "</b>, " + esc(new Date(a[0].at || a[0].t).toLocaleString()) + "." : "Nothing is autosaved at the moment."; })
				.catch(function () { bClear.disabled = true; aP.textContent = "This browser's storage cannot be read here (a private window, or site data is blocked), so nothing is autosaved."; });
			if (navigator.storage && navigator.storage.estimate) navigator.storage.estimate().then(function (e) { uP.textContent = "All of mes.fm (every tool) uses about " + P.bytesText(e.usage || 0) + " of this browser's storage."; }).catch(function () {});
		}
		bRec.addEventListener("click", function () { m.close(); PE.dlgRecent(); });
		bClear.addEventListener("click", function () { if (!window.confirm("Delete the autosaved copies of all your projects from this browser?\n\nThe image that is open now stays open, and it is autosaved again 5 seconds after your next change. Project files on your disk are not touched.")) return; PE.clearAutosaves().then(function () { PE.toast("Autosaves cleared"); drawAuto(); }).catch(function (x) { PE.toast("Could not clear the autosaves: " + errText(x)); }); });

		/* 4. keep working on another computer */
		var sM = sec("Keep working on another computer", "Three ways to carry a project between computers and browsers. Nothing is stored on mes.fm's servers.");
		if (PE.moveHelpEl) sM.appendChild(PE.moveHelpEl());

		var m = PE.modal({ title: "Files and folders", wide: true, cls: "pe-dlg--files", body: wrap, noFocus: true, buttons: [{ label: "Close", act: function (mm) { mm.close(); } }] });
		drawWhere(); drawAuto(); refreshState();
		if (canFS() && dirHandle) load(dirHandle);
		else if (canFS()) { msg.textContent = "Choose a folder to see its pictures."; idb(function (st) { return rq(st.get("dir")); }).then(function (h) { stored = h || null; refreshState(); }).catch(function () {}); }
		else if (roFiles) { entries = roEntries(); count(roName, entries.length); render(); }
		if (focus === "folder" || focus === "move") setTimeout(function () { var t = focus === "move" ? sM : sF; m.body.scrollTop += t.getBoundingClientRect().top - m.body.getBoundingClientRect().top - 4; }, 0);
		return m;
	};
})();

/* MES Photo Editor: project files across computers (round 5).
 * - the open project can be LINKED to a file on disk (a FileSystemFileHandle from File -> Open, a drop, the connected folder, Save as, or a recent project):
 *   Save (Ctrl/Cmd+S) then overwrites that file in place, Save as (Ctrl/Cmd+Alt+Shift+S) picks a new one; without the File System Access API Save downloads.
 * - optional auto-save to the linked file 20 s after changes stop (never during a stroke / text edit / dialog); before every write the file's lastModified is
 *   compared with what we last read or wrote, and a change made elsewhere (another computer, synced by OneDrive) asks Keep mine / Open theirs.
 * - recent projects: autosaves per project id ("auto:<pid>" in IndexedDB "mes-photo-editor" / "kv") + the list "recent" (name, size, thumbnail, time,
 *   remembered file handle); pruned to 8 entries / 500 MB by MESPixel.pruneRecent. The old single "auto" entry is migrated once.
 * - Download project as .zip (same bytes), Export every layer as PNG (ZIP + layers.json). */
(function () {
	"use strict";
	var PE = window.PE, P = window.MESPixel, I = window.MESImg; if (!PE || !P) return;
	var el = function (t, c, h) { return PE.el(t, c, h); }, esc = function (s) { return PE.esc(s); };
	var KEY = "mes-photo-editor:v1", AUTO_FILE_MS = 20000, MAX_RECENT = 8, BUDGET = 500e6, BRAVE_FLAG = "brave://flags/#file-system-access-api";
	function sget() { try { return JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { return {}; } }
	function sset(o) { try { var c = sget(); for (var k in o) c[k] = o[k]; localStorage.setItem(KEY, JSON.stringify(c)); } catch (e) {} }
	function idb(fn) { return new Promise(function (res, rej) { var r = indexedDB.open("mes-photo-editor", 1); r.onupgradeneeded = function () { r.result.createObjectStore("kv"); }; r.onsuccess = function () { var db = r.result; Promise.resolve(fn(db.transaction("kv", "readwrite").objectStore("kv"))).then(res, rej); }; r.onerror = function () { rej(r.error); }; }); }
	function rq(r) { return new Promise(function (res, rej) { r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; }); }
	function errText(x) { return x && x.message ? x.message : String(x); }
	function needDoc() { if (!PE.doc) { PE.toast("Open or create an image first"); return false; } return true; }
	function canSavePicker() { return typeof window.showSaveFilePicker === "function"; }
	PE.canOpenPicker = function () { return typeof window.showOpenFilePicker === "function"; };
	function isBrave() { return !!(navigator.brave && typeof navigator.brave.isBrave === "function"); }
	var edits = 0; PE.on("history", function () { edits++; });

	/* ---------- the link between the open project and a file on disk ---------- */
	var link = null;   // {doc, handle, name, dir, lm (file's lastModified as we last read / wrote it), savedAt, conflict, needPerm}
	function cur() { if (link && link.doc !== PE.doc) link = null; return link; }
	PE.projectLink = cur;
	function whereText(L) { return L ? (L.dir ? L.dir + "/" : "") + L.name : ""; }
	PE.projectWhere = function () { return whereText(cur()); };
	/* the folder path of a file inside the connected folder ("Thumbnail Meta" when that folder is connected), else "" */
	function dirOf(h) { var dh = PE.folderHandle && PE.folderHandle(); if (!dh || !dh.resolve) return Promise.resolve(""); return dh.resolve(h._folder || h).then(function (p) { return p ? [dh.name].concat(p.slice(0, -1)).join("/") : ""; }).catch(function () { return ""; }); }
	/* call right after a project (or anything) became PE.doc: info = {dir, lm, savedAt, dirty} */
	PE.linkProject = function (h, info) {
		info = info || {}; if (!PE.doc || !h) return; var my = { doc: PE.doc, handle: h, name: h.name, dir: info.dir || "", lm: info.lm || 0, savedAt: info.savedAt || 0 }; link = my;
		if (!info.dir) dirOf(h).then(function (d) { if (d && link === my) { my.dir = d; drawBar(); } });
		if (!my.lm && h.getFile) h.getFile().then(function (f) { if (link === my && !my.lm) my.lm = f.lastModified; }).catch(function () {});
		remember({ fh: h, file: { name: h.name, dir: info.dir || "" } }); drawBar();
	};
	PE.unlinkProject = function () { link = null; drawBar(); };
	PE.setProjectLink = function (l) { link = l || null; drawBar(); };   // round 13: tabs.js gives each tab its own linked file
	function ensurePerm(h, ask) { var o = { mode: "readwrite" }; if (!h.queryPermission) return Promise.resolve(true); return h.queryPermission(o).then(function (p) { return p === "granted" ? true : ask ? h.requestPermission(o).then(function (q) { return q === "granted"; }) : false; }); }
	function writeHandle(h, blob) { return h.createWritable().then(function (w) { return w.write(blob).then(function () { return w.close(); }, function (e) { try { w.abort(); } catch (x) {} throw e; }); }); }

	/* ---------- Save / Save as / download ---------- */
	var saving = null;
	function markSaved(L, e0) { if (edits === e0) { PE.dirty = false; } if (PE.saveState) PE.saveState(); drawBar(); remember({}); }
	/* write the open project into its linked file. interactive = the person pressed Save (may ask for permission and show the conflict question) */
	function saveToLink(interactive) {
		var L = cur(); if (!L) return Promise.resolve(false); if (saving) return saving.then(function () { return interactive ? saveToLink(true) : false; });
		var h = L.handle, e0 = edits;
		saving = ensurePerm(h, interactive).then(function (ok) {
			if (!ok) { L.needPerm = true; drawBar(); if (interactive) PE.toast("The browser did not allow saving to “" + L.name + "”. Use Save project as… to pick a place"); return false; }
			L.needPerm = false; return h.getFile().then(function (f) {
				if (P.diskChanged(L.lm, f.lastModified)) { if (!interactive && L.conflict) return "skip"; L.conflict = true; drawBar(); return askConflict(L, f); }
				return "mine";
			}).then(function (choice) {
				if (choice === "theirs") { L.conflict = false; return openHandle(h, { dir: L.dir }).then(function () { return false; }); }
				if (choice !== "mine") return false;
				L.conflict = false;
				return PE.projectBlob().then(function (b) { return writeHandle(h, b).then(function () { return h.getFile(); }); }).then(function (f2) {
					L.lm = f2.lastModified; L.savedAt = Date.now(); markSaved(L, e0);
					PE.toast((interactive ? "Saved to " : "Auto-saved to ") + whereText(L)); return true;
				});
			});
		}).catch(function (x) { if (x && x.name === "NotAllowedError" && !interactive) { L.needPerm = true; drawBar(); return false; } PE.toast("Could not save to “" + L.name + "”: " + errText(x)); return false; })
			.then(function (r) { saving = null; drawBar(); return r; });
		return saving;
	}
	function askConflict(L, f) {
		return new Promise(function (res) {
			var w = el("div", "pe-fx"); w.innerHTML = "<p><b>“" + esc(L.name) + "” was changed on disk</b> (" + esc(new Date(f.lastModified).toLocaleString()) + ") since it was opened or saved here, maybe on another computer that OneDrive or another sync service brought over.</p>"
				+ "<p class=\"pe-hint2\"><b>Keep mine</b> writes what is open here over that file. <b>Open theirs</b> opens the file as it is on disk now (what is open here is kept in Recent projects as an autosave).</p>";
			var done = false, fin = function (m, v) { if (done) return; done = true; m.close(); res(v); };
			PE.modal({ title: "The project file changed", body: w, sticky: true, onClose: function () { if (!done) { done = true; res("cancel"); } }, buttons: [{ label: "Cancel", act: function (m) { fin(m, "cancel"); } }, { label: "Open theirs", act: function (m) { keepMineAsCopy().then(function () { fin(m, "theirs"); }); } }, { label: "Keep mine", primary: true, act: function (m) { fin(m, "mine"); } }] });
		});
	}
	/* before "Open theirs" replaces it, what is open here goes into Recent projects as its own autosave ("… (my version)"), not linked to the file */
	function keepMineAsCopy() { var d = PE.doc; if (!d) return Promise.resolve(); d.pid = P.newProjectId(); d.name = (d.name || "Untitled") + " (my version)"; return autosaveNow({ fh: null, file: null }, true); }
	PE.saveProject = function () { if (!needDoc()) return; var L = cur(); if (L) return saveToLink(true); if (PE.psdHome && PE.psdHome()) return PE.savePsdNow(); return PE.saveProjectAs(); };   // round 9: a PSD you work in saves to that PSD
	PE.saveProjectAs = function (kind) {
		if (!needDoc()) return; var L = cur(), base = PE.doc.name || "Untitled";
		if (!canSavePicker()) {
			if (!sget().dlNoAsk && !PE._dlExplained) return explainDownload().then(function (go) { if (go) { PE._dlExplained = true; return PE.saveProjectAs(kind); } });
			return PE.projectBlob().then(function (b) { var n = P.projectFileName(base, kind || "mesproj"); PE.download(b, n); PE.dirty = false; if (PE.saveState) PE.saveState(); drawBar();
				PE.toast("Saved " + n + " to your Downloads" + (isBrave() ? " (to save straight into a folder, switch on " + BRAVE_FLAG + ")" : "")); }).catch(function (e) { PE.toast("Could not save the project: " + errText(e)); });
		}
		var dh = PE.folderHandle && PE.folderHandle(), opts = { suggestedName: P.projectFileName(base, kind || (L && P.projectKind(L.name)) || "mesproj"), id: "mes-photo-proj", types: [{ description: "MES Photo Editor project", accept: { "application/zip": [".mesproj", ".zip"] } }] };
		if (L && L.handle) opts.startIn = L.handle._folder || L.handle; else if (dh) opts.startIn = dh;
		// the file is built before the Save window opens: the browser empties an existing file as soon as it is picked (cloud-files.js saveNewFile)
		var e0 = edits;
		return window.MESCloud.saveNewFile({ opts: opts, make: function () { return PE.projectBlob(); }, remake: function (h) {
			var nid = L && L.handle && h !== L.handle, nn = P.projectBase(h.name); if (!nid && nn === PE.doc.name) return null;
			if (nid) PE.doc.pid = P.newProjectId();   // a copy under a new name is its own project in Recent projects
			PE.doc.name = nn; return PE.projectBlob();
		} }).then(function (w) {
			var h = w.h;
			return Promise.resolve(w.f).then(function (f) {
				PE.linkProject(h, { lm: f.lastModified, savedAt: Date.now() }); markSaved(cur(), e0); PE.emit("docsize"); PE.toast("Saved " + h.name + ": " + PE.modKey() + "S now saves to this file");
			});
		}).catch(function (x) { if (x && x.name === "AbortError") return; PE.toast("Could not save the project: " + errText(x)); });
	};
	/* Brave (by default), Safari and Firefox have no way for a page to write to a file it opened: every Save is a NEW download. When the browser is set to
	   "ask where to save each file", that looks like a Save As dialog on every Save. Say so once, and how to get silent saving. */
	function explainDownload() {
		return new Promise(function (res) {
			var br = isBrave(), w = el("div", "pe-fx"), done = false;
			var fn = esc(P.projectFileName(PE.doc.name || "Untitled", "mesproj")), ff = /firefox/i.test(navigator.userAgent);
			w.innerHTML = "<p><b>Your project will be downloaded as a file:</b> <i>" + fn + "</i>. That file <b>is</b> your project: every layer, group and text stays editable.</p>"
				+ "<p><b>To keep working later:</b> open the editor and drop that file on it (or File → Open). It is usually in your <b>Downloads</b> folder.</p>"
				+ "<p>Every Save makes a new copy; the browser adds (1), (2)… to the name. The newest one is your latest work.</p>"
				+ (br ? "<p><b>Brave can save into the same file instead:</b> open <code>" + BRAVE_FLAG + "</code> (paste it into the address bar), set it to <b>Enabled</b> and relaunch Brave.</p>"
					: "<p class=\"pe-hint2\">Chrome and Edge on a computer can save over the same file each time; " + (ff ? "Firefox" : "this browser") + " can't. If a Save window pops up every time, that is the browser asking where to put the download: pick a folder and press Save.</p>")
				+ '<label class="pe-chk"><input type="checkbox" id="pe-dlnoask" checked> Got it: next time just download, without this message</label>';
			var fin = function (m, v) { if (done) return; done = true; if (v && w.querySelector("#pe-dlnoask").checked) sset({ dlNoAsk: true }); m.close(); res(v); };
			var btns = [{ label: "Cancel", act: function (m) { fin(m, false); } }];
			if (br) btns.push({ label: "Copy the Brave setting link", act: function () { try { navigator.clipboard.writeText(BRAVE_FLAG); PE.toast("Copied: paste it into the address bar"); } catch (x) {} } });
			btns.push({ label: "Download my project", primary: true, act: function (m) { fin(m, true); } });
			PE.modal({ title: "Save your project", body: w, onClose: function () { if (!done) { done = true; res(false); } }, buttons: btns });
		});
	}
	PE.downloadProjectZip = function () {
		if (!needDoc()) return; PE.projectBlob().then(function (b) { var n = P.projectFileName(PE.doc.name, "zip"); PE.download(b, n); PE.toast("Downloaded " + n + ": a normal ZIP (project.json + one PNG per layer). Drop it on the editor to keep working"); }).catch(function (e) { PE.toast("Could not make the ZIP: " + errText(e)); });
	};
	PE.modKey = function () { return /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl+"; };

	/* ---------- opening a project from a file handle ---------- */
	function openHandle(h, info) {
		info = info || {};
		return h.getFile().then(function (f) { return f.arrayBuffer().then(function (b) {
			return PE.loadProject(b, f.name, { file: f.name, bytes: f.size, dir: info.dir || "" }).then(function () { PE.linkProject(h, { dir: info.dir, lm: f.lastModified, savedAt: 0 }); if (PE.setTool) PE.setTool("move"); PE.toast("Opened " + f.name + (PE.canOpenPicker() ? " · " + PE.modKey() + "S saves back to it" : "")); });
		}); });
	}
	PE.openProjectHandle = openHandle;
	/* File -> Open project…: a picker that hands back a file handle, so Save can write to the same file later */
	PE.openProjectPicker = function () {
		if (!PE.canOpenPicker()) { PE.pickOpen(); return; }
		var dh = PE.folderHandle && PE.folderHandle(), o = { id: "mes-photo-proj", multiple: false, types: [{ description: "MES Photo Editor project", accept: { "application/zip": [".mesproj", ".zip"] } }] }; if (dh) o.startIn = dh;
		window.showOpenFilePicker(o).then(function (hs) { var h = hs[0]; if (!h) return; if (PE.confirmReplace && !PE.confirmReplace()) return; return openHandle(h, {}); }).catch(function (x) { if (x && x.name === "AbortError") return; PE.toast("Could not open the project: " + errText(x)); });
	};

	/* ---------- auto-save to the project file ---------- */
	var afTimer = 0;
	// one AutoSave setting with the ☁ Cloud link (cloud-files.js prefs, on by default since 2026-12-15; the top-bar AutoSave switch sets it)
	PE.autoFileOn = function () { return PE.cloud ? PE.cloud.auto() : sget().autoFile !== false; };
	PE.setAutoFile = function (on) { if (PE.cloud) PE.cloud.auto(!!on); sset({ autoFile: !!on }); drawBar(); if (on) { var L = cur(); PE.toast(L ? "Auto-save on: changes are written to " + whereText(L) + " " + AUTO_FILE_MS / 1000 + " s after you stop" : "Auto-save on: it starts once the project is saved to a file (Save project as…)"); scheduleFile(); } else PE.toast("Auto-save to the project file is off"); if (PE.rebuildMenus) PE.rebuildMenus(); };
	function scheduleFile(ms) {
		clearTimeout(afTimer); var L = cur(); if (!L || !PE.autoFileOn()) return;
		afTimer = setTimeout(function () {
			var L2 = cur(); if (!L2 || !PE.autoFileOn() || !PE.dirty) return;
			if ((PE.pointerBusy && PE.pointerBusy()) || (PE.textEditing && PE.textEditing()) || (PE.modalOpen && PE.modalOpen()) || saving) { scheduleFile(3000); return; }   // never in the middle of a stroke, a text edit or a dialog
			if (L2.conflict) return;   // waiting for the person to answer Keep mine / Open theirs (or press Save)
			saveToLink(false);
		}, ms || AUTO_FILE_MS);
	}
	PE.on("history", function () { scheduleFile(); setTimeout(drawBar, 0); });
	PE.kickAutoFile = function () { drawBar(); scheduleFile(1500); };

	/* ---------- recent projects (IndexedDB) ---------- */
	var recent = [], chain = Promise.resolve(), ready = null;
	function getList() { return idb(function (st) { return rq(st.get("recent")); }).then(function (l) { return Array.isArray(l) ? l : []; }); }
	function putList(list) { return idb(function (st) { return rq(st.put(list, "recent")); }); }
	/* run list changes one after another (an autosave and a save may finish together) */
	function update(fn) { chain = chain.then(function () { return getList().then(function (list) { return fn(list); }).then(function (list) { if (!list) return; var pr = P.pruneRecent(list, MAX_RECENT, BUDGET), gone = pr.drop.concat(pr.dropAuto); recent = pr.keep; return putList(pr.keep).then(function () { return gone.length ? idb(function (st) { return Promise.all(gone.map(function (id) { return rq(st.delete("auto:" + id)); })); }) : null; }); }); }).catch(function () {}).then(function () { PE.emit("recent"); }); return chain; }
	function thumbOf() { var d = PE.doc, s = Math.min(1, 160 / Math.max(d.w, d.h)); try { return PE.flatten({ scale: s, fill: "#2b2b33" }).toDataURL("image/jpeg", 0.72); } catch (e) { return ""; } }
	/* note the open project in the list (fields = extra fields: fh / file / bytes) */
	function remember(fields, ctx) {
		var d = ctx ? ctx.d : PE.doc; if (!d || !d.pid) return chain; var L = ctx ? ctx.L : cur(), e = Object.assign({ id: d.pid, name: d.name || "Untitled", w: d.w, h: d.h, t: Date.now(), thumb: ctx ? ctx.thumb : thumbOf() }, fields || {});
		if (L && !("fh" in (fields || {}))) { e.fh = L.handle; e.file = { name: L.name, dir: L.dir }; }
		if (e.fh && e.fh._folder) { e.fh = e.fh._folder; e.file = Object.assign({}, e.file || { name: e.fh.name }, { folder: true }); }   // a project folder: IndexedDB keeps the real folder handle
		return update(function (list) { return P.upsertRecent(list, e); });
	}
	PE.rememberProject = remember;
	var asTimer = 0;
	function autosaveNow(extra, always) {
		var d = PE.doc; if (!d || (PE.hist.stack.length < 2 && !always)) return Promise.resolve();
		var ctx = { d: d, L: cur(), thumb: thumbOf() };   // round 13: the tab may be switched before the blob is ready
		return PE.projectBlob().then(function (b) { return idb(function (st) { return rq(st.put({ blob: b, t: Date.now(), name: d.name, w: d.w, h: d.h, pid: d.pid }, "auto:" + d.pid)); }).then(function () { return remember(Object.assign({ bytes: b.size, at: Date.now() }, extra || {}), ctx); }); }).catch(function () {});
	}
	PE.autosaveNow = autosaveNow;
	PE.scheduleAutosave = function () { clearTimeout(asTimer); asTimer = setTimeout(function () { asTimer = 0; autosaveNow(); }, 5000); };
	PE.flushAutosave = function () { if (asTimer) { clearTimeout(asTimer); asTimer = 0; autosaveNow(); } };   // round 13: before a tab switch
	/* the single "auto" autosave of rounds 1-4 becomes the first recent project */
	function migrate() {
		return idb(function (st) { return rq(st.get("auto")); }).then(function (r) {
			if (!r || !r.blob) return; var pid = P.newProjectId();
			return idb(function (st) { return rq(st.put({ blob: r.blob, t: r.t, name: r.name, w: r.w, h: r.h, pid: pid, migrated: true }, "auto:" + pid)); })
				.then(function () { return update(function (list) { return P.upsertRecent(list, { id: pid, name: r.name || "Untitled", w: r.w, h: r.h, t: r.t || Date.now(), bytes: r.blob.size, at: r.t, thumb: "" }); }); })
				.then(function () { return idb(function (st) { return rq(st.delete("auto")); }); });
		}).catch(function () {});
	}
	PE.recentReady = function () { if (!ready) { try { ready = migrate().then(getList).then(function (l) { recent = l; PE.emit("recent"); return l; }).catch(function () { return []; }); } catch (e) { ready = Promise.resolve([]); } } return ready; };
	PE.recentList = function () { return recent.slice(); };
	PE.forgetRecent = function (id) { return idb(function (st) { return rq(st.delete("auto:" + id)); }).catch(function () {}).then(function () { return update(function (list) { return list.filter(function (e) { return e.id !== id; }); }); }); };
	/* delete every autosave (remembered project files stay in the list) */
	PE.clearAutosaves = function () {
		return idb(function (st) { return rq(st.getAllKeys()).then(function (ks) { return Promise.all(ks.filter(function (k) { return k === "auto" || /^auto:/.test(String(k)); }).map(function (k) { return rq(st.delete(k)); })); }); })
			.then(function () { return update(function (list) { return list.filter(function (e) { return e.fh; }).map(function (e) { return Object.assign({}, e, { bytes: 0, at: 0 }); }); }); });
	};
	/* reopen a recent project. The click is the user gesture the browser needs to give the file back (one permission prompt). */
	PE.openRecent = function (e) {
		if (!e) return; if (PE.confirmReplace && !PE.confirmReplace()) return;
		if (e.fh && e.file && e.file.folder && !e.fh._folder) e = Object.assign({}, e, { fh: PE.folderProjectHandle(e.fh) });
		var permP = e.fh ? ensurePerm(e.fh, true).catch(function () { return false; }) : Promise.resolve(false);   // called right away, inside the click
		var autoP = e.bytes > 0 ? idb(function (st) { return rq(st.get("auto:" + e.id)); }).catch(function () { return null; }) : Promise.resolve(null);
		return Promise.all([permP, autoP]).then(function (r) {
			var ok = r[0], a = r[1];
			var fileP = ok ? e.fh.getFile().catch(function () { return null; }) : Promise.resolve(null);
			return fileP.then(function (f) {
				var dir = e.file && e.file.dir || "";
				if (f && (!a || f.lastModified > a.t + 2000)) return openHandle(e.fh, { dir: dir });   // the file is newer (saved here, or changed on another computer): open it
				if (!a) { PE.toast(e.fh ? "The browser did not give the file “" + (e.file && e.file.name || e.name) + "” back. Try again, or open it with File → Open" : "That autosave is gone"); return; }
				return a.blob.arrayBuffer().then(function (b) { return PE.loadProject(b, "autosave", null, { pid: e.id }); }).then(function () {
					if (f) { PE.linkProject(e.fh, { dir: dir, lm: f.lastModified }); PE.dirty = a.t > f.lastModified + 2000; if (PE.saveState) PE.saveState(); drawBar(); }
					if (PE.setTool) PE.setTool("move"); PE.toast("Opened “" + (a.name || e.name) + "” from this browser's autosave (" + new Date(a.t).toLocaleString() + ")" + (f ? " · linked to " + f.name : ""));
				});
			});
		}).catch(function (x) { PE.toast("Could not open it: " + errText(x)); });
	};
	/* a list of recent projects (empty start screen and File -> Open recent) */
	PE.recentEl = function (opts) {
		opts = opts || {}; var box = el("div", "pe-rec" + (opts.compact ? " pe-rec--compact" : ""));
		function draw() {
			box.innerHTML = ""; var list = recent.slice(0, opts.limit || MAX_RECENT); box.hidden = !list.length && !opts.always;
			if (!list.length) { if (opts.always) box.appendChild(el("p", "pe-hint2", "No recent projects in this browser yet. They appear here once you edit something (autosave) or save a project file.")); return; }
			if (opts.title) box.appendChild(el("div", "pe-rec-t", esc(opts.title)));
			var g = el("div", "pe-rec-g"); box.appendChild(g);
			list.forEach(function (e) {
				var it = el("div", "pe-rec-i"), b = el("button", "pe-rec-b"), x = el("button", "pe-rec-x", "✕"); b.type = "button"; x.type = "button"; x.title = "Remove from this list (deletes its autosave; a project file on disk is not touched)"; x.setAttribute("aria-label", "Remove " + (e.name || "project") + " from recent projects");
				var where = e.file ? (e.file.folder ? "📁 " : "📄 ") + (e.file.dir ? e.file.dir + "/" : "") + e.file.name : "", saved = e.bytes > 0 ? "autosave " + P.bytesText(e.bytes) : "";
				b.innerHTML = (e.thumb ? '<img class="pe-rec-th" alt="" src="' + esc(e.thumb) + '">' : '<span class="pe-rec-th pe-rec-th--none" aria-hidden="true">🖼</span>') + '<span class="pe-rec-m"><b class="pe-rec-n">' + esc(e.name || "Untitled") + "</b>"
					+ '<span class="pe-rec-s">' + esc([e.w && e.h ? e.w + " × " + e.h : "", saved, P.agoText(e.t)].filter(Boolean).join(" · ")) + "</span>" + (where ? '<span class="pe-rec-f">' + esc(where) + "</span>" : "") + "</span>";
				b.title = "Open " + (e.name || "this project") + (e.file ? " (the browser may ask once to let the editor use " + e.file.name + " again)" : " from this browser's autosave");
				b.addEventListener("click", function () { if (opts.onPick) opts.onPick(); PE.openRecent(e); });
				x.addEventListener("click", function (ev) { ev.stopPropagation(); if (!window.confirm("Remove “" + (e.name || "Untitled") + "” from Recent projects?" + (e.bytes > 0 ? "\n\nIts autosave in this browser is deleted." : "") + (e.file ? "\n\nThe file " + e.file.name + " on your disk is not touched." : ""))) return; PE.forgetRecent(e.id); });
				it.appendChild(b); it.appendChild(x); g.appendChild(it);
			});
		}
		var off = false; PE.on("recent", function () { if (!off && (box.isConnected || opts.keep)) draw(); }); draw(); box.detach = function () { off = true; };
		return box;
	};
	PE.dlgRecent = function () {
		PE.recentReady().then(function () {
			var w = el("div", "pe-fx"), m; w.appendChild(PE.recentEl({ always: true, onPick: function () { if (m) m.close(); } }));
			w.appendChild(el("p", "pe-hint2", "Each project here is kept in this browser (autosave, up to " + MAX_RECENT + " projects / " + Math.round(BUDGET / 1e6) + " MB) and, once saved to a file, remembered by its file: opening it reads the file again when it is newer than the autosave (for example after you saved it on another computer)."));
			m = PE.modal({ title: "Recent projects", wide: true, body: w, buttons: [{ label: "Open a project file…", act: function (mm) { mm.close(); PE.openProjectPicker(); } }, { label: "Close", primary: true, act: function (mm) { mm.close(); } }] });
		});
	};

	/* ---------- top bar: linked file + saved time + auto-save ---------- */
	var bar = null;
	function drawBar() {
		bar = bar || document.getElementById("pe-projst"); if (!bar) return; var d = PE.doc, L = cur();
		if (PE.cloud && PE.cloud.refresh) PE.cloud.refresh();   // the AutoSave switch follows the linked file
		if (!d) { bar.hidden = true; return; } bar.hidden = false;
		var PL = !L && PE.psdHome && PE.psdHome() ? PE.psdLink() : null;
		if (PL) { var pd = PE.psdDirty(); bar.className = "pe-projst" + (pd ? " is-dirty" : ""); bar.innerHTML = '<span class="pe-projst-f" title="' + esc(PL.handle ? PL.name : PL.base + ".psd") + '">🖼 ' + esc(PL.handle ? PL.name : PL.base + ".psd") + '</span><span class="pe-projst-s">' + esc(pd ? (PL.handle ? "unsaved changes" : "Save = " + PE.psdWhere().replace(/^Downloads \((.*) next\)$/, "download $1")) : PL.savedAt ? "saved " + P.agoText(PL.savedAt) : "opened") + "</span>"; bar.title = PL.handle ? "This picture is linked to " + PL.name + ". " + PE.modKey() + "S writes the layers back into it." : "This browser can't write into the PSD you opened: " + PE.modKey() + "S downloads a new copy (" + PE.psdWhere() + ")."; return; }
		var dirty = !!(PE.dirty && PE.hist.stack.length > 1), st = !L && !canSavePicker() ? (dirty ? "Save = new download" : "") : L ? (L.conflict ? "changed on disk" : L.needPerm && dirty ? "press Save to allow saving" : dirty ? "unsaved changes" : L.savedAt ? "saved " + P.agoText(L.savedAt) : "opened") : dirty ? "not saved to a file" : "";
		var af = PE.autoFileOn(), title = L ? "This project is linked to the file " + whereText(L) + ". " + PE.modKey() + "S writes it there." + (af ? " Auto-save writes changes there " + AUTO_FILE_MS / 1000 + " s after you stop." : "") : "This project is not saved in a file yet: Save project makes one (in a folder you choose, or your Downloads).";
		bar.className = "pe-projst" + (dirty ? " is-dirty" : "") + (L && L.conflict ? " is-warn" : "");
		bar.innerHTML = (L ? '<span class="pe-projst-f" title="' + esc(L.name) + '">' + (L.handle && L.handle._folder ? "📁 " : "📄 ") + esc(L.name) + "</span>" : "") + (st ? '<span class="pe-projst-s">' + esc(st) + "</span>" : "")
			+ (L && af && !L.conflict ? '<span class="pe-projst-s" title="AutoSave is on (the switch in the top bar)">· AutoSave</span>' : "");
		bar.title = title;
	}
	PE.drawProjectBar = drawBar; PE.on("psdlink", function () { setTimeout(drawBar, 0); }); PE.on("history", function () { if (PE.psdLink && PE.psdLink()) setTimeout(drawBar, 0); });
	setInterval(drawBar, 30000); PE.on("docsize", function () { setTimeout(drawBar, 0); });

	/* ---------- Export every layer as PNG (ZIP) ---------- */
	function canvasBytes(c) { return new Promise(function (res, rej) { c.toBlob(function (b) { if (!b) { rej(new Error("a layer is too large to save as PNG")); return; } b.arrayBuffer().then(function (ab) { res(new Uint8Array(ab)); }); }, "image/png"); }); }
	PE.dlgExportLayers = function () {
		if (!needDoc()) return; var d = PE.doc, w = el("div", "pe-fx"), f = PE.form([{ k: "size", label: "Each PNG", type: "seg", options: [["doc", "Image size"], ["own", "Layer's own size"]], val: sget().lexSize || "doc", help: "Image size: every PNG is " + d.w + " × " + d.h + " with the layer in its place, so stacking them in another app rebuilds the picture. Layer's own size: each PNG is just big enough for that layer; layers.json says where it goes." }, { k: "hidden", label: "Include hidden layers", type: "check", val: sget().lexHidden !== false }], null);
		w.appendChild(f.el); w.appendChild(el("p", "pe-hint2", "One PNG per layer (groups are not pictures, their layers are), named after the layers and numbered bottom to top, plus <b>layers.json</b> with each layer's position, size, opacity, blend mode, visibility and group. Masks are applied. For use in GIMP, Photoshop, Figma, Canva, video editors…"));
		PE.modal({ title: "Export every layer as PNG", body: w, buttons: [{ label: "Cancel", act: function (m) { m.close(); } }, { label: "Make ZIP", primary: true, act: function (m) { var v = f.get(); sset({ lexSize: v.size, lexHidden: !!v.hidden }); m.close(); exportLayers(v.size, !!v.hidden); } }] });
	};
	function exportLayers(mode, hidden) {
		var d = PE.doc; PE.relink(); var L0 = d.layers.filter(function (L) { return !PE.isGroup(L) && (hidden || PE.effVisible(L)); });
		if (!L0.length) { PE.toast("No layers to export"); return; }
		var names = P.layerFileNames(L0.map(function (L) { return L.name; })), files = [], meta = [];
		PE.toast("Making " + L0.length + " PNGs…");
		var job = Promise.resolve();
		L0.forEach(function (L, i) { job = job.then(function () {
			var b = PE.bounds(L), x0 = 0, y0 = 0, W = d.w, H = d.h;
			if (mode === "own") { x0 = Math.floor(b.x); y0 = Math.floor(b.y); W = Math.max(1, Math.ceil(b.x + b.w) - x0); H = Math.max(1, Math.ceil(b.y + b.h) - y0); }
			if (W * H > 268e6) throw new Error("“" + L.name + "” is too large for one PNG");
			var c = PE.mk(W, H), x = c.getContext("2d"); x.imageSmoothingQuality = "high";
			PE.drawLayer(x, Object.assign({}, L, { _p: null, visible: true, opacity: 1, blend: "source-over", live: null, preview: null }), [1, 0, 0, 1, -x0, -y0], "lexp", W, H);
			var grp = PE.ancestorsOf ? PE.ancestorsOf(L).map(function (g) { return g.name; }).reverse() : [];
			meta.push({ file: names[i], name: L.name, type: L.type, x: x0, y: y0, w: W, h: H, visible: PE.effVisible(L), opacity: L.opacity, blend: L.blend === "source-over" ? "normal" : L.blend, group: grp, order: i, text: L.type === "text" && L.text ? L.text.str : undefined });
			return canvasBytes(c).then(function (u) { files.push({ name: names[i], data: u }); });
		}); });
		job.then(function () {
			files.push({ name: "layers.json", data: new TextEncoder().encode(JSON.stringify({ app: "MES Photo Editor", note: "One PNG per layer, bottom (first) to top (last). x / y = where the PNG's top-left corner goes on the image.", image: { name: d.name, w: d.w, h: d.h }, mode: mode === "own" ? "layer size" : "image size", layers: meta }, null, 1)) });
			var n = I.cleanFileName(d.name || "image") + " layers.zip"; PE.download(new Blob([I.zipStore(files)], { type: "application/zip" }), n); PE.toast("Downloaded " + n + " (" + L0.length + " PNGs + layers.json)");
		}).catch(function (x) { PE.toast("Could not export the layers: " + errText(x)); });
	}

	/* ---------- a project kept as a FOLDER (an unzipped .mesproj: project.json + layer-N.png + mask-N.png) ----------
	 * A .mesproj is a ZIP. Unzipped (Finder / Explorer / OneDrive sometimes hand it over that way) it is a folder; dropping that folder, choosing it with
	 * File -> Open project folder…, or clicking it in the connected folder opens it with the same loader as the ZIP (the files are put back into one).
	 * With a real folder handle (Chrome / Edge / Brave with the flag) the project is LINKED to the folder: Save writes project.json and the PNGs back into it
	 * (stale layer PNGs are removed). Without one (Safari, Firefox, or the read-only folder input) it opens, and Save makes a new .mesproj file. */
	var FOLDER_MAX = 4000, SKIP_DIR = /^(__MACOSX|\..*|node_modules)$/;
	/* every file under a FileSystemDirectoryHandle, a few folders deep -> [{path, fh}] */
	function listHandle(dh, pre, depth, out) {
		out = out || []; pre = pre || ""; depth = depth || 0;
		return (async function () { for await (var e of dh.values()) { if (out.length >= FOLDER_MAX) break; if (e.kind === "file") out.push({ path: pre + e.name, fh: e }); else if (depth < 4 && !SKIP_DIR.test(e.name)) await listHandle(e, pre + e.name + "/", depth + 1, out); } return out; })();
	}
	/* the same for a dropped FileSystemDirectoryEntry (webkitGetAsEntry: every browser) -> [{path, file}] */
	function listEntry(de, pre, depth, out) {
		out = out || []; pre = pre || ""; depth = depth || 0;
		return new Promise(function (res) {
			var rd = de.createReader(), all = [];
			var next = function () { rd.readEntries(function (es) { if (!es.length) return done(); all = all.concat(Array.prototype.slice.call(es)); next(); }, done); };
			var done = function () { var ch = Promise.resolve(); all.forEach(function (e) { ch = ch.then(function () { if (out.length >= FOLDER_MAX) return; if (e.isFile) return new Promise(function (r2) { e.file(function (f) { out.push({ path: pre + e.name, file: f }); r2(); }, function () { r2(); }); }); if (e.isDirectory && depth < 4 && !SKIP_DIR.test(e.name)) return listEntry(e, pre + e.name + "/", depth + 1, out); }); }); ch.then(function () { res(out); }); };
			next();
		});
	}
	function fileOf(it) { return it.file ? Promise.resolve(it.file) : it.fh.getFile(); }
	/* the project files of a folder listing as one stored ZIP (what PE.loadProject reads) + project.json's lastModified */
	function zipFromList(list, prefix, names) {
		var sel = list.filter(function (it) { return names.indexOf(it.path) >= 0; }), lm = 0;
		return Promise.all(sel.map(function (it) { return fileOf(it).then(function (f) { if (/(^|\/)project\.json$/.test(it.path)) lm = f.lastModified; return f.arrayBuffer().then(function (b) { return { name: it.path.slice(prefix.length), data: new Uint8Array(b) }; }); }); }))
			.then(function (files) { files.sort(function (a, b) { return a.name === "project.json" ? -1 : b.name === "project.json" ? 1 : 0; }); return { zip: I.zipStore(files), lm: lm, n: files.length }; });
	}
	function subDir(dh, prefix) { var parts = prefix.split("/").filter(Boolean), p = Promise.resolve(dh); parts.forEach(function (n) { p = p.then(function (d) { return d.getDirectoryHandle(n); }); }); return p; }
	/* open a folder listing: a project when it has a project.json (the one closest to the top), else its pictures as layers / a new image.
	 * info = {name (the folder's name), dirHandle (a real folder handle, or null), how} */
	PE.openProjectFolder = function (list, info) {
		info = info || {}; var fp = P.folderProject(list.map(function (it) { return it.path; }));
		if (!fp) {
			var imgs = list.filter(function (it) { return /\.(png|jpe?g|webp|gif|bmp|avif|svg|psd|xcf|mesproj|zip)$/i.test(it.path) && !/(^|\/)(__MACOSX\/|\._)/.test(it.path); }).slice(0, 60);
			if (!imgs.length) { PE.toast("“" + (info.name || "That folder") + "” has no MES project (project.json) and no pictures in it"); return Promise.resolve(); }
			return Promise.all(imgs.map(fileOf)).then(function (fs) { PE.toast("“" + (info.name || "folder") + "” is not a MES project (no project.json): its " + fs.length + " picture" + (fs.length === 1 ? "" : "s") + " are opened instead"); PE.openFiles(fs, { place: !!PE.doc, how: info.how || "drop", dir: info.name || "" }); });
		}
		if (PE.confirmReplace && !PE.confirmReplace()) return Promise.resolve();
		var folderName = fp.prefix ? fp.prefix.replace(/\/$/, "").split("/").pop() : info.name || "project";
		PE.toast("Opening the project folder “" + folderName + "”…");
		return zipFromList(list, fp.prefix, fp.files).then(function (z) {
			return PE.loadProject(z.zip, folderName, { file: folderName, dir: info.name && fp.prefix ? info.name : "", bytes: z.zip.length }).then(function () {
				if (!info.dirHandle || !info.dirHandle.getFileHandle) { PE.rememberProject({}); if (PE.setTool) PE.setTool("move"); PE.toast("Opened the project folder “" + folderName + "”. This browser cannot write into a dropped folder, so Save project makes a new .mesproj file" + (PE.canOpenPicker() ? " (File → Open project folder… links the folder instead)" : "")); return; }
				return subDir(info.dirHandle, fp.prefix).then(function (sd) {
					PE.linkProject(PE.folderProjectHandle(sd), { lm: z.lm, dir: fp.prefix ? info.name : "" }); if (PE.setTool) PE.setTool("move");
					PE.toast("Opened the project folder “" + folderName + "”: " + PE.modKey() + "S saves back into it (the browser asks once to allow changes)");
				});
			});
		}).catch(function (x) { PE.toast("Could not open the project folder: " + errText(x)); });
	};
	/* a folder handle that behaves like the project file handle the rest of this file uses (getFile, createWritable, permissions) */
	PE.folderProjectHandle = function (dir) {
		var H = { kind: "file", name: dir.name, _folder: dir,
			queryPermission: function (o) { return dir.queryPermission ? dir.queryPermission(o) : Promise.resolve("granted"); },
			requestPermission: function (o) { return dir.requestPermission ? dir.requestPermission(o) : Promise.resolve("granted"); },
			getFile: function () { return listHandle(dir, "", 3).then(function (list) { var fp = P.folderProject(list.map(function (it) { return it.path; })); if (!fp || fp.prefix) throw new Error("project.json is missing from the folder “" + dir.name + "”"); return zipFromList(list, "", fp.files); })
				.then(function (z) { return { name: dir.name, lastModified: z.lm, size: z.zip.length, arrayBuffer: function () { return Promise.resolve(z.zip.buffer.slice(z.zip.byteOffset, z.zip.byteOffset + z.zip.byteLength)); } }; }); },
			createWritable: function () { var parts = []; return Promise.resolve({ write: function (b) { parts.push(b); return Promise.resolve(); }, close: function () { return writeFolder(dir, new Blob(parts)); }, abort: function () {} }); },
			isSameEntry: function (o) { return Promise.resolve(!!o && (o === H || o._folder === dir)); } };
		return H;
	};
	function writeOne(dir, name, data) { return dir.getFileHandle(name, { create: true }).then(function (fh) { return fh.createWritable(); }).then(function (w) { return w.write(data).then(function () { return w.close(); }); }); }
	/* write a project ZIP into a project folder: the PNGs first, project.json last (its time is the project's time), then remove PNGs no layer uses any more */
	function writeFolder(dir, blob) {
		return blob.arrayBuffer().then(function (ab) {
			var ents = P.zipEntries(new Uint8Array(ab)); if (!ents) throw new Error("could not prepare the project"); var keep = {}, pj = null;
			var ch = Promise.resolve(); ents.forEach(function (e) { keep[e.name] = 1; if (e.name === "project.json") { pj = e; return; } ch = ch.then(function () { return writeOne(dir, e.name, e.data); }); });
			return ch.then(function () { return pj ? writeOne(dir, "project.json", pj.data) : null; }).then(function () {
				return (async function () { var gone = []; for await (var e of dir.values()) if (e.kind === "file" && /^(layer|mask)-[^\/]+\.png$/.test(e.name) && !keep[e.name]) gone.push(e.name); for (var i = 0; i < gone.length; i++) { try { await dir.removeEntry(gone[i]); } catch (x) { } } })();
			});
		});
	}
	/* a drop that contains a folder: the first folder (a real handle when the browser gives one, so Save can write back) */
	PE.openDroppedFolder = function (entry, handleP) {
		return Promise.resolve(handleP).catch(function () { return null; }).then(function (h) {
			if (h && h.kind === "directory") return listHandle(h).then(function (list) { return PE.openProjectFolder(list, { name: h.name, dirHandle: h, how: "drop" }); });
			return listEntry(entry).then(function (list) { return PE.openProjectFolder(list, { name: entry.name, how: "drop" }); });
		}).catch(function (x) { PE.toast("Could not read the folder: " + errText(x)); });
	};
	PE.openFolderHandle = function (h, how) { return listHandle(h).then(function (list) { return PE.openProjectFolder(list, { name: h.name, dirHandle: h, how: how || "folder" }); }); };
	/* File -> Open project folder…: a folder picker that can also save (Chrome / Edge), else the read-only folder input (Safari, Firefox, Brave without the flag) */
	PE.openProjectFolderPicker = function () {
		if (typeof window.showDirectoryPicker === "function") {
			var dh = PE.folderHandle && PE.folderHandle(), o = { id: "mes-photo-projdir", mode: "readwrite" }; if (dh) o.startIn = dh;
			window.showDirectoryPicker(o).then(function (h) { return PE.openFolderHandle(h, "open"); }).catch(function (x) { if (x && x.name === "AbortError") return; PE.toast("Could not open the folder: " + errText(x)); });
			return;
		}
		var inp = document.createElement("input"); inp.type = "file"; inp.multiple = true; inp.setAttribute("webkitdirectory", ""); inp.style.display = "none"; document.body.appendChild(inp);
		inp.addEventListener("change", function () { var fs = Array.prototype.slice.call(inp.files || []); inp.remove(); if (!fs.length) return; var top = (fs[0].webkitRelativePath || "").split("/")[0] || "folder";
			PE.openProjectFolder(fs.map(function (f) { return { path: (f.webkitRelativePath || f.name).split("/").slice(1).join("/") || f.name, file: f }; }), { name: top, how: "open" }); });
		inp.click();
	};
	PE.listFolderHandle = listHandle;

	/* ---------- moving to another computer (in File -> Files and folders) ---------- */
	PE.moveHelpEl = function () {
		var s = el("div", "pe-fx-move");
		s.innerHTML = "<p><b>A. The synced folder way</b> (best with OneDrive, Dropbox, Google Drive for desktop, iCloud Drive): keep your projects in a folder that syncs. On each computer, connect that folder here (or open the project with File → Open), press <b>Save project</b> once and tick <b>Auto-save</b> in the top bar: every change is written to the same file " + AUTO_FILE_MS / 1000 + " s after you stop, the sync service copies it, and on the other computer File → Open recent (or the folder) opens the latest. If both computers changed it, the editor asks <i>Keep mine</i> or <i>Open theirs</i>."
			+ (isBrave() || !canSavePicker() ? " <span class=\"pe-fx-tip\">Brave: this needs <code>" + BRAVE_FLAG + "</code> set to Enabled (then Relaunch). Without it, Save downloads a copy instead.</span>" : "") + "</p>"
			+ "<p><b>B. The file way</b> (any browser, phones too): <b>Save project</b> (or <i>Download project as .zip</i>) makes one file. Copy it to the other computer by USB stick, email, a chat app or any cloud drive, then drag it onto the editor there (or File → Open). A <b>.mesproj is an ordinary ZIP</b> (project.json + one PNG per layer and mask): rename it to .zip to look inside; a .zip like that opens here too.</p>"
			+ "<p><b>C. Not on mes.fm's servers.</b> The editor never uploads your projects: autosaves and Recent projects live only in this browser on this computer, so on another computer they are not there until you bring the file over.</p>";
		return s;
	};

	if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { PE.recentReady(); }); else setTimeout(function () { PE.recentReady(); }, 0);
})();

/* MES Photo Editor round 9 -- a PSD as the working file. Open a .psd, edit, and Save writes back into that same .psd (Chrome / Edge / Opera:
 * File System Access API, like the linked .mesproj), or Save as a new PSD once and keep saving to it. Without that API (Firefox, Safari, Brave by
 * default) every Save is a download: the name gets a version number (header-v2.psd, header-v3.psd) instead of the browser's " (1)", or, if the
 * person prefers, the same name every time for a browser that asks where to save (pick Replace there).
 * Text layers made here stay editable through a PSD: their text, font and position are written into the PSD's XMP metadata (with a fingerprint of
 * the pixels), and read back when the pixels are unchanged; a text Photoshop changed opens as pixels. */
(function () {
	"use strict";
	var PE = window.PE, P = window.MESPixel; if (!PE || !P) return;
	var KEY = "mes-photo-editor:v1", BRAVE_FLAG = "brave://flags/#file-system-access-api";
	function sget() { try { return JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { return {}; } }
	function sset(o) { try { var c = sget(); for (var k in o) c[k] = o[k]; localStorage.setItem(KEY, JSON.stringify(c)); } catch (e) {} }
	function el(t, c, h) { return PE.el(t, c, h); }
	function esc(s) { return PE.esc(s); }
	function canPicker() { return typeof window.showSaveFilePicker === "function"; }
	function isBrave() { return !!(navigator.brave && typeof navigator.brave.isBrave === "function"); }
	function errText(x) { return x && x.message ? x.message : String(x); }
	var edits = 0; PE.on("history", function () { edits++; });

	/* ---------- the link: {doc, handle (or null = downloads), name, base, n (version for downloads), lm, savedAt, savedEdits, conflict} ---------- */
	var link = null;
	function cur() { if (link && link.doc !== PE.doc) link = null; return link; }
	PE.psdLink = cur;
	PE.setPsdLink = function (l, dirty) { link = l || null; if (link) link.savedEdits = dirty ? -1 : edits; PE.emit("psdlink"); };   // round 13: per tab
	PE.linkPsd = function (h, name, info) {
		info = info || {}; if (!PE.doc) return; var nv = P.nameVersion(h ? h.name : name || (PE.doc.name || "image") + ".psd");
		link = { doc: PE.doc, handle: h || null, name: h ? h.name : name, base: nv.base, n: nv.n, lm: info.lm || 0, savedAt: 0, savedEdits: edits, opened: !!info.opened };
		if (h && !link.lm && h.getFile) { var my = link; h.getFile().then(function (f) { if (link === my && !my.lm) my.lm = f.lastModified; }).catch(function () {}); }
		PE.emit("psdlink"); if (PE.saveState) PE.saveState();
	};
	/* Save (Ctrl / Cmd + S) goes to the PSD when the picture came from one (or was saved as one) and no .mesproj is linked */
	PE.psdHome = function () { return !!cur() && !(PE.projectLink && PE.projectLink()); };
	PE.psdDirty = function () { var L = cur(); return !!(L && edits !== L.savedEdits); };
	PE.psdWhere = function () { var L = cur(); return L ? (L.handle ? L.name : "Downloads (" + nextDownloadName(L) + " next)") : ""; };

	/* ---------- writing the PSD ---------- */
	var PSD_LIB = "https://cdn.jsdelivr.net/npm/ag-psd@30.1.1/dist/bundle.js";
	function lib() { return new Promise(function (res, rej) { if (window.agPsd) return res(window.agPsd); PE.toast("Loading PSD support…"); var s = document.createElement("script"); s.src = PSD_LIB; s.onload = function () { window.agPsd ? res(window.agPsd) : rej(new Error("PSD library failed")); }; s.onerror = function () { rej(new Error("Could not load the PSD library (offline?)")); }; document.head.appendChild(s); }); }
	PE.psdLib = lib;
	function sigOf(c) { try { var d = c.getContext("2d").getImageData(0, 0, c.width, c.height); return P.pixelSig(d.data, c.width, c.height); } catch (e) { return ""; } }
	/* the whole document as PSD bytes; text layers keep their text in the XMP */
	PE.psdBlob = function () {
		return lib().then(function (ag) {
			var d = PE.doc; if (PE.flushPending) PE.flushPending();
			var t = PE.psdTree(), nodes = t.nodes || [], nFx = t.nFx, meta = []; delete t.nFx; delete t.nodes; t.canvas = PE.flatten();
			nodes.forEach(function (pr, i) { var L = pr[0], o = pr[1]; if (L.type === "text" && L.text) meta.push({ i: i, name: L.name, sig: sigOf(o.canvas), text: JSON.parse(JSON.stringify(L.text)), cx: L.cx, cy: L.cy, sx: L.sx, sy: L.sy, rot: L.rot, pad: L._pad, amw: L._amw }); });
			if (meta.length) t.imageResources.xmpMetadata = P.psdXmp(P.psdMetaEncode(meta));
			var buf = ag.writePsd(t, { generateThumbnail: false }), n = d.layers.filter(function (L) { return !PE.isGroup(L); }).length;
			return { blob: new Blob([buf], { type: "image/vnd.adobe.photoshop" }), layers: n, fx: nFx, texts: meta.length };
		});
	};
	/* after reading a PSD: our text layers (by position, name and unchanged pixels) */
	PE.psdTextMeta = function (psd) { var x = psd && psd.imageResources && psd.imageResources.xmpMetadata; if (!x || x.indexOf("mes-photo-editor") < 0) return {}; var by = {}; P.psdMetaDecode(x).forEach(function (m) { by[m.i] = m; }); return by; };
	PE.psdTextLayer = function (m, n) {
		if (!m || !n || !n.canvas || (m.name && n.name && m.name !== n.name)) return null; if (sigOf(n.canvas) !== m.sig) return null;
		var L = PE.makeLayer({ type: "text", name: n.name || m.name || "Text", text: Object.assign(JSON.parse(JSON.stringify(PE.TEXTDEF)), m.text), w: 4, h: 4 });
		if (m.pad != null) { L._pad = m.pad; L._amw = m.amw; } PE.renderText(L); L.cx = +m.cx; L.cy = +m.cy; L.sx = +m.sx || 1; L.sy = +m.sy || 1; L.rot = +m.rot || 0; L.rev++; return L;
	};

	function ensurePerm(h, ask) { var o = { mode: "readwrite" }; if (!h.queryPermission) return Promise.resolve(true); return h.queryPermission(o).then(function (p) { return p === "granted" ? true : ask ? h.requestPermission(o).then(function (q) { return q === "granted"; }) : false; }); }
	function writeHandle(h, blob) { return h.createWritable().then(function (w) { return w.write(blob).then(function () { return w.close(); }, function (e) { try { w.abort(); } catch (x) {} throw e; }); }); }
	var saving = null;
	function done(L, e0, where, r) {
		L.savedAt = Date.now(); L.savedEdits = e0; if (!(PE.projectLink && PE.projectLink())) PE.dirty = edits !== e0 ? PE.dirty : false;
		PE.toast("Saved " + where + " (" + r.layers + " layer" + (r.layers === 1 ? "" : "s") + (r.texts ? ", " + r.texts + " text" + (r.texts === 1 ? "" : "s") + " still editable here" : "") + ")");
		PE.emit("psdlink"); if (PE.saveState) PE.saveState();
	}
	/* Save: into the linked PSD; no link yet = Save as */
	PE.savePsdNow = function () {
		if (!PE.doc) { PE.toast("Open or create an image first"); return Promise.resolve(false); }
		var L = cur(); if (!L) return PE.savePsdAs();
		if (!L.handle) return downloadPsd(L);
		if (saving) return saving; var h = L.handle, e0 = edits;
		saving = ensurePerm(h, true).then(function (ok) {
			if (!ok) { PE.toast("The browser did not allow saving to " + L.name + ": use Save as a new PSD… to pick a place"); return false; }
			return h.getFile().then(function (f) {
				if (L.lm && P.diskChanged(L.lm, f.lastModified)) return askChanged(L);
				return "mine";
			}).then(function (ch) {
				if (ch === "copy") return PE.savePsdAs();
				if (ch !== "mine") return false;
				return PE.psdBlob().then(function (r) { return writeHandle(h, r.blob).then(function () { return h.getFile(); }).then(function (f2) { L.lm = f2.lastModified; done(L, e0, "to " + L.name, r); return true; }); });
			});
		}).catch(function (x) { PE.toast("Could not save " + L.name + ": " + errText(x)); return false; }).then(function (r) { saving = null; return r; });
		return saving;
	};
	function askChanged(L) {
		return new Promise(function (res) {
			var w = el("div", "pe-xcf-notes"); w.innerHTML = "<p><b>" + esc(L.name) + "</b> was changed by another program (or on another computer) after you opened it here.</p><p>Replace it with what you have here, or keep both by saving yours as a new file?</p>";
			var fin = false, end = function (m, v) { if (fin) return; fin = true; m.close(); res(v); };
			PE.modal({ title: "The PSD changed", body: w, onClose: function () { if (!fin) { fin = true; res("cancel"); } }, buttons: [{ label: "Cancel", act: function (m) { end(m, "cancel"); } }, { label: "Save mine as a new file…", act: function (m) { end(m, "copy"); } }, { label: "Replace it with mine", primary: true, act: function (m) { end(m, "mine"); } }] });
		});
	}
	/* Save as a new PSD: pick the place once (the file is linked, later Saves go there); without the API it is a download */
	PE.savePsdAs = function () {
		if (!PE.doc) { PE.toast("Open or create an image first"); return Promise.resolve(false); }
		var L = cur(), base = L ? L.base : (window.MESImg ? window.MESImg.cleanFileName(PE.doc.name) : PE.doc.name) || "image";
		if (!canPicker()) return askName(base).then(function (nm) { if (!nm) return false; PE.linkPsd(null, nm + ".psd", {}); var N = cur(); N.base = nm; N.n = 0; N.opened = false; return downloadPsd(N); });
		var e0 = edits, dh = PE.folderHandle && PE.folderHandle(), o = { suggestedName: (L && L.handle ? P.versionedName(L.base, "psd", L.n + 1) : base + ".psd"), id: "mes-photo-psd", types: [{ description: "Photoshop file", accept: { "image/vnd.adobe.photoshop": [".psd"] } }] };
		if (L && L.handle) o.startIn = L.handle; else if (dh) o.startIn = dh;
		var r = null;   // built before the Save window opens: the browser empties an existing file as soon as it is picked
		return window.MESCloud.saveNewFile({ opts: o, make: function () { return PE.psdBlob().then(function (x) { r = x; return x.blob; }); } }).then(function (w) {
			var h = w.h;
			return Promise.resolve(w.f).then(function (f) { PE.linkPsd(h, h.name, { lm: f.lastModified }); var N = cur(); done(N, e0, "as " + h.name + " (" + PE.modKey() + "S now saves to it)", r); return true; });
		}).catch(function (x) { if (x && x.name === "AbortError") return false; PE.toast("Could not save the PSD: " + errText(x)); return false; });
	};

	/* ---------- downloads: the browser cannot write into the file you opened, so name each save clearly ---------- */
	/* default = the same name every time, like Photopea: in Firefox with "Always ask where to save files" you pick the old file and press Replace.
	 * psdNaming replaces the old psdName setting (whose default was numbered copies), so everybody sees the choice once more. */
	function nameMode() { return sget().psdNaming === "ver" ? "ver" : "same"; }
	function nextDownloadName(L) { return nameMode() === "same" ? L.base + ".psd" : P.versionedName(L.base, "psd", Math.max(L.opened ? 2 : 1, L.n + 1)); }
	function downloadPsd(L) {
		var go = function () {
			var e0 = edits, nm = nextDownloadName(L);
			return PE.psdBlob().then(function (r) { PE.download(r.blob, nm); if (nameMode() === "ver") L.n = P.nameVersion(nm).n; done(L, e0, nm + " to your Downloads", r); return true; }).catch(function (x) { PE.toast("Could not save the PSD: " + errText(x)); return false; });
		};
		if ((sget().psdDlSeen && sget().psdNaming) || PE._psdExplained) return go();   // explained once per visit (or never again, if ticked)
		return explain(L).then(function (ok) { if (ok) PE._psdExplained = true; return ok ? go() : false; });
	}
	/* Save as a new PSD without a file picker (Firefox, Safari, Brave without the flag): ask for the name here, then download it under that name */
	function cleanName(v) { return String(v || "").replace(/\.psd$/i, "").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120); }
	function askName(base) {
		return new Promise(function (res) {
			var w = el("div", "pe-xcf-notes pe-psdsave"); w.innerHTML = '<label class="pe-psdname"><span>File name</span> <input type="text" id="pe-psdnm-in" spellcheck="false" autocomplete="off"> <b>.psd</b></label>'
				+ "<p><small>This browser can't write into a file on your computer, so the PSD is downloaded under this name. Later Saves (" + PE.modKey() + "S) use it too.</small></p>";
			var inp = w.querySelector("input"); inp.value = cleanName(base) || "image";
			var fin = false, end = function (m, ok) { if (fin) return; var v = cleanName(inp.value); if (ok && !v) { inp.focus(); return; } fin = true; m.close(); res(ok ? v : null); };
			inp.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); end(curM, true); } });
			var curM = PE.modal({ title: "Save as a new PSD", body: w, onClose: function () { if (!fin) { fin = true; res(null); } }, buttons: [{ label: "Cancel", act: function (m) { end(m, false); } }, { label: "Download the PSD", primary: true, act: function (m) { end(m, true); } }] });
			setTimeout(function () { inp.focus(); inp.select(); }, 30);
		});
	}
	function explain(L) {
		return new Promise(function (res) {
			var br = isBrave(), w = el("div", "pe-xcf-notes pe-psdsave"), v = P.versionedName(L.base, "psd", Math.max(L.opened ? 2 : 1, L.n + 1));
			w.innerHTML = "<p>This browser can't write into a file on your computer, so <b>each Save downloads the PSD</b>. Pick how it is named:</p>"
				+ '<label class="pe-psdsave-o"><input type="radio" name="pe-psdnm" value="same"' + (nameMode() === "same" ? " checked" : "") + "> <span><b>" + esc(L.base) + ".psd</b> every time (like Photopea)<br><small>Best when your browser asks where to save each file (Firefox: Settings → General → Files and Applications → “Always ask you where to save files”): choose the old file and press <b>Replace</b>. Otherwise the browser adds (1), (2)… to the name.</small></span></label>"
				+ '<label class="pe-psdsave-o"><input type="radio" name="pe-psdnm" value="ver"' + (nameMode() === "ver" ? " checked" : "") + "> <span><b>" + esc(v) + "</b>, then <b>" + esc(P.versionedName(L.base, "psd", Math.max(L.opened ? 2 : 1, L.n + 1) + 1)) + "</b>…<br><small>A new numbered copy each time: the highest number is the newest. Delete old ones whenever you like.</small></span></label>"
				+ "<p><small>Want a different name? Cancel, then <b>File → Save as a new PSD…</b></small></p>"
				+ "<p><small>To open a saved PSD again: File → Open, or drop it on the editor. Text you typed here stays editable.</small></p>"
				+ (br ? "<p><small>Brave can save straight into the same file if you switch on <b>" + BRAVE_FLAG + "</b> (then reopen this page).</small></p>" : "<p><small>Chrome, Edge and Opera save straight back into the same file, no downloads.</small></p>")
				+ '<label class="pe-check"><input type="checkbox" id="pe-psdnoask"> Don\'t show this again</label>';
			var fin = false, end = function (m, ok) { if (fin) return; fin = true; var r = w.querySelector('input[name="pe-psdnm"]:checked'); if (ok && r) sset({ psdNaming: r.value }); if (ok && w.querySelector("#pe-psdnoask").checked) sset({ psdDlSeen: true }); m.close(); res(ok); };
			PE.modal({ title: "Save the PSD", body: w, onClose: function () { if (!fin) { fin = true; res(false); } }, buttons: [{ label: "Cancel", act: function (m) { end(m, false); } }, { label: "Download the PSD", primary: true, act: function (m) { end(m, true); } }] });
		});
	}
	PE.psdNameMode = nameMode;
})();

/* MES Photo Editor round 7 (2026-10-28):
 * - our own colour picker (PE.colorPop): every <input type="color"> in the editor opens it instead of the browser's own popup, which closed as soon as
 *   it was used. It stays open (pin) while you work: saturation / brightness square, hue strip, hex, R G B, pick from the picture, recent colours.
 * - Layer style (PE.dlgLayerStyle): a live outline (outside / centre / inside) and drop shadow / glow kept on the layer (L.fx), editable any time.
 * - Layer masks: a short "How masks work" guide (shown the first time a mask is added and from the ? next to the Mask button), and the Brush on a
 *   mask follows the colour: dark hides, light shows (tools.js).
 * - Crop Layer tool (Y): a crop box on one layer (L.crop, in the layer's own pixels) hides its edges without deleting them; drag the edges, drag inside
 *   to slide the window, Show all to uncrop. */
(function () {
	"use strict";
	var PE = window.PE, P = window.MESPixel; if (!PE || !P) return;
	var el = function (t, c, h) { return PE.el(t, c, h); }, esc = function (s) { return PE.esc(s); };
	var KEY = "mes-photo-editor:v1";
	function sget() { try { return JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { return {}; } }
	function sset(o) { try { var c = sget(); for (var k in o) c[k] = o[k]; localStorage.setItem(KEY, JSON.stringify(c)); } catch (e) {} }

	/* ================= colour picker ================= */
	var BASIC = ["#000000", "#ffffff", "#ff3b30", "#ff9500", "#ffcc00", "#34c759", "#00c7be", "#0a84ff", "#5e5ce6", "#bf5af2", "#ff2d55", "#8e8e93"];
	var pop = null;   // {el, inp, key, h, s, v, pinned, changeT}
	function keyOf(inp) {
		if (inp.dataset.ck) return inp.dataset.ck;
		var box = inp.closest(".pe-opt, .pe-row, .pe-sw-fg, .pe-sw-bg, label"), lab = box && box.querySelector(".pe-opt-l, .pe-row-l");
		return (box ? box.className.split(" ")[0] : "x") + ":" + (lab ? lab.textContent.trim() : "");
	}
	function findInput() {
		if (!pop) return null; if (pop.inp && pop.inp.isConnected) return pop.inp;
		var all = document.querySelectorAll("#pe input[type=color]"); for (var i = 0; i < all.length; i++) if (keyOf(all[i]) === pop.key) { pop.inp = all[i]; return all[i]; }
		return null;
	}
	function recent() { var r = sget().crecent; return Array.isArray(r) ? r.filter(function (c) { return /^#[0-9a-f]{6}$/.test(c); }) : []; }
	function pushRecent(c) { var r = recent().filter(function (x) { return x !== c; }); r.unshift(c); sset({ crecent: r.slice(0, 12) }); }
	function hexNow() { var c = P.hsvToRgb(pop.h, pop.s, pop.v); return P.rgbToHex(c[0], c[1], c[2]); }
	function send(fire) {
		var inp = findInput(), hex = hexNow(); if (!inp) return;
		if (inp.value !== hex) { inp.value = hex; inp.dispatchEvent(new Event("input", { bubbles: true })); }
		clearTimeout(pop.changeT); var go = function () { var i2 = findInput(); if (i2) { i2.dispatchEvent(new Event("change", { bubbles: true })); pushRecent(hexNow()); drawRecent(); } };
		if (fire) go(); else pop.changeT = setTimeout(go, 350);
	}
	function setHex(hex, fire) { var c = P.hexToRgb(hex), h = P.rgbToHsv(c[0], c[1], c[2]); if (h[1] > 0.001 && h[2] > 0.001) pop.h = h[0]; pop.s = h[1]; pop.v = h[2]; paint(); send(fire); }
	function paint() {
		if (!pop) return; var e = pop.el, sv = e.querySelector(".pe-cp-sv"), hue = e.querySelector(".pe-cp-hue"), hex = hexNow(), rgb = P.hexToRgb(hex);
		var base = P.hsvToRgb(pop.h, 1, 1); sv.style.background = "linear-gradient(to top, #000, rgba(0,0,0,0)), linear-gradient(to right, #fff, " + P.rgbToHex(base[0], base[1], base[2]) + ")";
		var dot = e.querySelector(".pe-cp-dot"); dot.style.left = (pop.s * 100) + "%"; dot.style.top = ((1 - pop.v) * 100) + "%"; dot.style.background = hex;
		e.querySelector(".pe-cp-hk").style.left = (pop.h / 360 * 100) + "%";
		sv.setAttribute("aria-valuetext", "saturation " + Math.round(pop.s * 100) + "%, brightness " + Math.round(pop.v * 100) + "%"); hue.setAttribute("aria-valuenow", String(Math.round(pop.h)));
		var hx = e.querySelector(".pe-cp-hex"); if (document.activeElement !== hx) hx.value = hex;
		["r", "g", "b"].forEach(function (k, i) { var n = e.querySelector(".pe-cp-" + k); if (document.activeElement !== n) n.value = Math.round(rgb[i]); });
		e.querySelector(".pe-cp-now").style.background = hex;
	}
	function drawRecent() {
		if (!pop) return; var box = pop.el.querySelector(".pe-cp-sw"); box.innerHTML = "";
		var list = recent().concat(BASIC.filter(function (c) { return recent().indexOf(c) < 0; })).slice(0, 18);
		list.forEach(function (c) { var b = el("button", "pe-cp-chip"); b.type = "button"; b.style.background = c; b.title = c; b.setAttribute("aria-label", "Use " + c); b.addEventListener("click", function () { setHex(c, true); }); box.appendChild(b); });
	}
	function dragOn(node, fn) {
		node.addEventListener("pointerdown", function (e) { if (e.button > 0) return; e.preventDefault(); try { node.setPointerCapture(e.pointerId); } catch (x) {} fn(e); var mv = function (ev) { fn(ev); }, up = function () { node.removeEventListener("pointermove", mv); node.removeEventListener("pointerup", up); node.removeEventListener("pointercancel", up); send(true); }; node.addEventListener("pointermove", mv); node.addEventListener("pointerup", up); node.addEventListener("pointercancel", up); });
	}
	function place(inp) {
		var r = inp.getBoundingClientRect(), e = pop.el, w = e.offsetWidth, h = e.offsetHeight, vw = window.innerWidth, vh = window.innerHeight;
		var x = r.left, y = r.bottom + 6; if (x + w > vw - 8) x = vw - w - 8; if (y + h > vh - 8) y = Math.max(8, r.top - h - 6); e.style.left = Math.max(8, x) + "px"; e.style.top = Math.max(8, y) + "px";
	}
	PE.colorPopClose = function () { if (!pop) return; clearTimeout(pop.changeT); var i = findInput(); if (i) i.dispatchEvent(new Event("change", { bubbles: true })); pop.el.remove(); pop = null; };
	PE.colorPop = function (inp) {
		var pinned = sget().cpin !== false;
		if (pop && pop.inp === inp) { PE.colorPopClose(); return; }
		if (pop) PE.colorPopClose();
		var lab = (inp.closest(".pe-opt, .pe-row") || {}).querySelector ? (inp.closest(".pe-opt, .pe-row").querySelector(".pe-opt-l, .pe-row-l") || {}).textContent : "";
		var name = inp.dataset.cname || (lab ? lab.trim() : "Colour");
		var e = el("div", "pe-cpop"); e.setAttribute("role", "dialog"); e.setAttribute("aria-label", "Colour picker: " + name);
		e.innerHTML = '<div class="pe-cp-h"><b class="pe-cp-t">' + esc(name) + '</b><span class="pe-cp-now" aria-hidden="true"></span><button type="button" class="pe-cp-pin" aria-pressed="' + pinned + '" title="Keep this open while you work (clicks on the picture do not close it)">📌</button><button type="button" class="pe-cp-x" aria-label="Close" title="Close (Esc)">✕</button></div>'
			+ '<div class="pe-cp-sv" role="slider" tabindex="0" aria-label="Saturation and brightness (arrow keys)"><span class="pe-cp-dot"></span></div>'
			+ '<div class="pe-cp-hue" role="slider" tabindex="0" aria-label="Hue" aria-valuemin="0" aria-valuemax="360"><span class="pe-cp-hk"></span></div>'
			+ '<div class="pe-cp-row"><label>Hex <input class="pe-cp-hex" type="text" maxlength="24" spellcheck="false" aria-label="Hex colour (or r, g, b)"></label><button type="button" class="pe-mini pe-cp-drop" title="Pick a colour from the picture" aria-label="Pick a colour from the picture">💉</button></div>'
			+ '<div class="pe-cp-row pe-cp-rgb"><label>R <input class="pe-cp-r" type="number" min="0" max="255"></label><label>G <input class="pe-cp-g" type="number" min="0" max="255"></label><label>B <input class="pe-cp-b" type="number" min="0" max="255"></label></div>'
			+ '<div class="pe-cp-sl">Recent and basic colours</div><div class="pe-cp-sw"></div>';
		(PE.els.root || document.body).appendChild(e);
		pop = { el: e, inp: inp, key: keyOf(inp), h: 0, s: 0, v: 0, pinned: pinned };
		var c = P.hexToRgb(inp.value || "#000000"), hv = P.rgbToHsv(c[0], c[1], c[2]); pop.h = hv[0]; pop.s = hv[1]; pop.v = hv[2];
		var sv = e.querySelector(".pe-cp-sv"), hue = e.querySelector(".pe-cp-hue");
		dragOn(sv, function (ev) { var r = sv.getBoundingClientRect(); pop.s = P.clamp((ev.clientX - r.left) / r.width, 0, 1); pop.v = P.clamp(1 - (ev.clientY - r.top) / r.height, 0, 1); paint(); send(false); });
		dragOn(hue, function (ev) { var r = hue.getBoundingClientRect(); pop.h = P.clamp((ev.clientX - r.left) / r.width, 0, 1) * 359.9; paint(); send(false); });
		sv.addEventListener("keydown", function (ev) { var d = ev.shiftKey ? 0.1 : 0.02; if (ev.key === "ArrowLeft") pop.s -= d; else if (ev.key === "ArrowRight") pop.s += d; else if (ev.key === "ArrowUp") pop.v += d; else if (ev.key === "ArrowDown") pop.v -= d; else return; ev.preventDefault(); pop.s = P.clamp(pop.s, 0, 1); pop.v = P.clamp(pop.v, 0, 1); paint(); send(false); });
		hue.addEventListener("keydown", function (ev) { var d = ev.shiftKey ? 15 : 3; if (ev.key === "ArrowLeft" || ev.key === "ArrowDown") pop.h = (pop.h - d + 360) % 360; else if (ev.key === "ArrowRight" || ev.key === "ArrowUp") pop.h = (pop.h + d) % 360; else return; ev.preventDefault(); paint(); send(false); });
		var hx = e.querySelector(".pe-cp-hex"); hx.addEventListener("input", function () { var v = P.parseColor(hx.value); if (v) setHex(v, false); hx.classList.toggle("is-bad", !v); });
		hx.addEventListener("keydown", function (ev) { if (ev.key === "Enter") { var v = P.parseColor(hx.value); if (v) setHex(v, true); } });
		hx.addEventListener("blur", function () { hx.classList.remove("is-bad"); paint(); });
		["r", "g", "b"].forEach(function (k) { var n = e.querySelector(".pe-cp-" + k); n.addEventListener("input", function () { var v = ["r", "g", "b"].map(function (q) { return P.clamp(+e.querySelector(".pe-cp-" + q).value || 0, 0, 255); }); setHex(P.rgbToHex(v[0], v[1], v[2]), false); }); });
		e.querySelector(".pe-cp-drop").addEventListener("click", function () { if (!PE.doc) { PE.toast("Open an image first"); return; } PE.pickColorFromImage({ label: name.toLowerCase(), apply: function (hex) { if (pop) setHex(hex, true); else { var i = findInput(); if (i) { i.value = hex; i.dispatchEvent(new Event("input", { bubbles: true })); i.dispatchEvent(new Event("change", { bubbles: true })); } } } }); });
		e.querySelector(".pe-cp-x").addEventListener("click", PE.colorPopClose);
		var pin = e.querySelector(".pe-cp-pin"); pin.addEventListener("click", function () { pop.pinned = !pop.pinned; pin.setAttribute("aria-pressed", String(pop.pinned)); sset({ cpin: pop.pinned }); });
		// drag the window by its title bar
		var head = e.querySelector(".pe-cp-h"); head.addEventListener("pointerdown", function (ev) { if (ev.target.closest("button")) return; ev.preventDefault(); var r = e.getBoundingClientRect(), dx = ev.clientX - r.left, dy = ev.clientY - r.top; head.setPointerCapture(ev.pointerId);
			var mv = function (m) { e.style.left = P.clamp(m.clientX - dx, 0, window.innerWidth - 60) + "px"; e.style.top = P.clamp(m.clientY - dy, 0, window.innerHeight - 40) + "px"; }, up = function () { head.removeEventListener("pointermove", mv); head.removeEventListener("pointerup", up); }; head.addEventListener("pointermove", mv); head.addEventListener("pointerup", up); });
		drawRecent(); paint(); place(inp); sv.focus({ preventScroll: true });
	};
	/* every colour well in the editor opens our picker (the browser's own closes after one click) */
	document.addEventListener("click", function (e) {
		var t = e.target; if (!t || t.tagName !== "INPUT" || t.type !== "color" || !t.closest("#pe") || t.dataset.native) return;
		e.preventDefault(); PE.colorPop(t);
	}, true);
	document.addEventListener("pointerdown", function (e) {
		if (!pop || e.target.closest(".pe-cpop") || (e.target.tagName === "INPUT" && e.target.type === "color")) return;
		if (PE.pickPending && PE.pickPending()) return;   // picking a colour from the picture for this window: the click on the picture must not close it
		if (!findInput()) { PE.colorPopClose(); return; }   // its colour well went away (a dialog was closed)
		if (!pop.pinned) PE.colorPopClose();
	}, true);
	window.addEventListener("keydown", function (e) { if (pop && e.key === "Enter" && e.target.closest && e.target.closest(".pe-cpop")) { e.stopPropagation(); if (e.target.classList.contains("pe-cp-hex")) { var v = P.parseColor(e.target.value); if (v) setHex(v, true); } return; }   // never the open dialog's OK button
		if (pop && e.key === "Escape" && !(PE.toolId === "eyedropper" && e.target === PE.els.over)) { e.stopPropagation(); e.preventDefault(); PE.colorPopClose(); } }, true);
	window.addEventListener("resize", function () { if (pop && pop.el.getBoundingClientRect().left > window.innerWidth - 40) place(findInput() || pop.el); });

	/* the Layer Style dialog (PE.dlgLayerStyle) moved to layerstyle.js (round 8: the full Photoshop-style set of effects) */

	/* ================= layer masks: the guide ================= */
	var MASKHELP = "<ol class=\"pe-steps\"><li><b>Add a mask.</b> Select a layer and press <b>◑ Mask</b>. Nothing changes yet: a white box appears next to the layer's picture in the Layers list. That box is the mask.</li>"
		+ "<li><b>Paint on the mask.</b> While the mask box is outlined, the Brush paints on the mask, not on the picture: <b>black hides</b> that part of the layer, <b>white brings it back</b>, grey makes it see-through. The Eraser also hides. Press <kbd>X</kbd> to swap black and white.</li>"
		+ "<li><b>Switch back.</b> Click the layer's picture box to paint on the picture again, the mask box to paint on the mask. The status bar says which one you are painting on. Shift-click the mask box to switch the mask off for a moment, Alt-click it to see the mask itself.</li>"
		+ "<li><b>Finish.</b> Nothing is ever deleted, so you can fix mistakes any time. Layer → <b>Apply layer mask</b> makes the hiding permanent; <b>Delete layer mask</b> brings the whole layer back.</li></ol>"
		+ "<p class=\"pe-hint2\">Tip: with a selection made first, the new mask shows only the selected part.</p>";
	PE.maskHelp = function () { var w = el("div", "pe-maskhelp", MASKHELP); PE.modal({ title: "How layer masks work", body: w, buttons: [{ label: "Got it", primary: true, act: function (m) { m.close(); } }] }); };
	var addMask0 = PE.addMask;
	PE.addMask = function (L, fromSel) {
		L = L || PE.active(); if (!L) return; if (PE.isGroup(L)) { PE.toast("Masks go on a layer, not on a group"); return; } if (L.mask) { PE.toast("This layer already has a mask"); return; }
		addMask0(L, fromSel); PE.fg = "#000000"; PE.bg = "#ffffff"; PE.emit("color");
		if (!sget().maskHelpSeen) { sset({ maskHelpSeen: true }); setTimeout(PE.maskHelp, 60); } else PE.toast("Mask added: paint black to hide, white to bring back (X swaps)");
	};
	/* the mask as a black and white picture (Alt-click the mask box) */
	PE.maskView = function (L) {
		var m = L.mask, k = L._mv; if (k && k.rev === L.rev && k.m === m) return k.c; var c = PE.mk(m.width, m.height), x = c.getContext("2d");
		x.drawImage(m, 0, 0); x.globalCompositeOperation = "source-in"; x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.globalCompositeOperation = "destination-over"; x.fillStyle = "#000"; x.fillRect(0, 0, c.width, c.height);
		L._mv = { rev: L.rev, m: m, c: c }; return c;
	};

	/* ================= Crop Layer tool ================= */
	var cd = null, HD = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]];
	function okLayer(quiet) { var L = PE.active(); if (!L || PE.isGroup(L)) { if (!quiet) PE.toast("Select a layer (not a group) to crop"); return null; } if (L.locked) { if (!quiet) PE.toast("This layer is locked"); return null; } return L; }
	function boxOf(L) { return L.crop || { x: 0, y: 0, w: L.canvas.width, h: L.canvas.height }; }
	function toDocPt(L, u, v) { var c = Math.cos(L.rot), s = Math.sin(L.rot), lx = (u - L.canvas.width / 2) * L.sx, ly = (v - L.canvas.height / 2) * L.sy; return { x: L.cx + c * lx - s * ly, y: L.cy + s * lx + c * ly }; }
	function scrPt(L, u, v) { var p = toDocPt(L, u, v); return PE.toScreen(p.x, p.y); }
	PE.clearLayerCrop = function (L) { L = L || PE.active(); if (!L || !L.crop) { PE.toast("This layer is not cropped"); return; } L.crop = null; L.rev++; PE.commit("Show whole layer"); };
	PE.defTool({ id: "layercrop", name: "Crop Layer (hide edges)", key: "y", icon: "⛶", opts: {},
		ui: [{ type: "button", label: "Show whole layer (uncrop)", act: function () { PE.clearLayerCrop(); PE.invalidateOverlay(); } }, { type: "button", label: "✓ Done (Move tool)", act: function () { PE.setTool("move"); } }],
		hint: "Crops one layer without deleting anything: drag the edges or corners of the box to hide parts of the layer, drag inside the box to slide what shows. Show whole layer brings it all back. Then use the Move tool to place the layer. Enter = done.",
		down: function (e) {
			var L = okLayer(); if (!L) return; var b = boxOf(L), sp = PE.toScreen(e.x, e.y), i;
			for (i = 0; i < 8; i++) { var h = HD[i], q = scrPt(L, b.x + (h[0] + 1) / 2 * b.w, b.y + (h[1] + 1) / 2 * b.h); if (Math.hypot(q.x - sp.x, q.y - sp.y) < 11) { cd = { L: L, h: h, b0: Object.assign({}, b), p0: PE.toLayerPt(L, e.x, e.y) }; return; } }
			var p = PE.toLayerPt(L, e.x, e.y); if (p.x >= b.x && p.y >= b.y && p.x <= b.x + b.w && p.y <= b.y + b.h) { cd = { L: L, slide: true, b0: Object.assign({}, b), p0: p }; return; }
			PE.toast("Drag the edges of the box (or inside it) on the selected layer");
		},
		move: function (e) {
			if (!cd) return; var L = cd.L, p = PE.toLayerPt(L, e.x, e.y), dx = p.x - cd.p0.x, dy = p.y - cd.p0.y, cw = L.canvas.width, ch = L.canvas.height, b0 = cd.b0, nb;
			if (cd.slide) nb = { x: P.clamp(b0.x + dx, 0, cw - b0.w), y: P.clamp(b0.y + dy, 0, ch - b0.h), w: b0.w, h: b0.h }; else nb = P.dragCrop(b0, cd.h[0], cd.h[1], dx, dy, cw, ch);
			L.crop = P.clampCrop(nb, cw, ch); L._fxc = null; PE.invalidate(); var bb = boxOf(L); PE.emit("cropinfo", { w: Math.round(bb.w * Math.abs(L.sx)), h: Math.round(bb.h * Math.abs(L.sy)) });
		},
		up: function () { if (!cd) return; var L = cd.L, ch = JSON.stringify(L.crop) !== JSON.stringify(cd.b0.w === L.canvas.width && cd.b0.h === L.canvas.height && !cd.b0.x && !cd.b0.y ? null : cd.b0); cd = null; if (ch) { L.rev++; PE.commit("Crop layer"); } },
		enter: function () { PE.setTool("move"); },
		cancel: function () { cd = null; },
		overlay: function (x) {
			var L = okLayer(true); if (!L || !PE.effVisible(L)) return; var b = boxOf(L), full = [[0, 0], [L.canvas.width, 0], [L.canvas.width, L.canvas.height], [0, L.canvas.height]].map(function (q) { return scrPt(L, q[0], q[1]); }), box = [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]].map(function (q) { return scrPt(L, q[0], q[1]); });
			var dpr = PE.view.dpr || 1; x.save(); x.setTransform(dpr, 0, 0, dpr, 0, 0);
			// the hidden part of the layer, shown faintly so you can see what you are cropping away
			x.globalAlpha = 0.35; x.save(); x.beginPath(); full.forEach(function (p, i) { i ? x.lineTo(p.x, p.y) : x.moveTo(p.x, p.y); }); x.closePath(); box.slice().reverse().forEach(function (p, i) { i ? x.lineTo(p.x, p.y) : x.moveTo(p.x, p.y); }); x.closePath(); x.clip("evenodd");
			var m = [Math.cos(L.rot) * L.sx, Math.sin(L.rot) * L.sx, -Math.sin(L.rot) * L.sy, Math.cos(L.rot) * L.sy], v = PE.view; x.setTransform(dpr * v.zoom * m[0], dpr * v.zoom * m[1], dpr * v.zoom * m[2], dpr * v.zoom * m[3], dpr * (L.cx * v.zoom + v.px), dpr * (L.cy * v.zoom + v.py));
			x.drawImage(L.canvas, -L.canvas.width / 2, -L.canvas.height / 2); x.restore(); x.globalAlpha = 1;
			x.setLineDash([5, 4]); x.strokeStyle = "#9b9bab"; x.lineWidth = 1; x.beginPath(); full.forEach(function (p, i) { i ? x.lineTo(p.x, p.y) : x.moveTo(p.x, p.y); }); x.closePath(); x.stroke(); x.setLineDash([]);
			x.strokeStyle = "#fff"; x.lineWidth = 3; x.beginPath(); box.forEach(function (p, i) { i ? x.lineTo(p.x, p.y) : x.moveTo(p.x, p.y); }); x.closePath(); x.stroke(); x.strokeStyle = "#7c3aed"; x.lineWidth = 1.5; x.stroke();
			HD.forEach(function (h) { var q = scrPt(L, b.x + (h[0] + 1) / 2 * b.w, b.y + (h[1] + 1) / 2 * b.h); x.fillStyle = "#fff"; x.strokeStyle = "#7c3aed"; x.lineWidth = 2; x.beginPath(); x.rect(q.x - 5, q.y - 5, 10, 10); x.fill(); x.stroke(); });
			x.restore();
		} });
	// a Crop layer button in the Move tool's options and the layer's right-click menu (app.js)
	if (PE.tools.move && PE.tools.move.ui) PE.tools.move.ui.push({ type: "button", label: "⛶ Crop layer", act: function () { if (okLayer()) PE.setTool("layercrop"); } });
})();

/* MES Photo Editor round 8 (2026-10-30): the Layer Style dialog, laid out like Photoshop's / Photopea's: a list of effects on the left (tick = on,
 * click the name = edit it), the settings of the selected effect on the right, live on the picture. Effects: Bevel and Emboss (inner / outer bevel,
 * emboss, pillow emboss; smooth / chisel hard / chisel soft; depth, direction, size, soften, angle, altitude, highlight and shadow mode / colour /
 * opacity), Stroke, Inner Shadow, Inner Glow, Satin, Color Overlay, Gradient Overlay, Outer Glow, Drop Shadow, plus Blending Options (blend mode,
 * opacity, fill opacity, the image's global light). The dialog floats: drag it by its title bar, it does not darken the picture, the picture can still
 * be zoomed and panned, and it turns see-through while a slider is dragged. The maths is MESPixel.fxPlanes (lib.js), drawn by core.js.
 * Also: Copy / Paste layer style (the layer's right-click menu and the dialog). */
(function () {
	"use strict";
	var PE = window.PE, P = window.MESPixel; if (!PE || !P || !P.fxPlanes) return;
	var el = function (t, c, h) { return PE.el(t, c, h); }, esc = function (s) { return PE.esc(s); };
	var clone = function (o) { return o == null ? null : JSON.parse(JSON.stringify(o)); };
	var MODES = PE.BLENDS.slice(0, 2).concat([["lighter", "Linear Dodge (Add)"]], PE.BLENDS.slice(2));
	var ITEMS = [["blend", "Blending options"], ["bevel", "Bevel and emboss"], ["outline", "Stroke"], ["ishadow", "Inner shadow"], ["iglow", "Inner glow"], ["satin", "Satin"], ["color", "Color overlay"], ["grad", "Gradient overlay"], ["oglow", "Outer glow"], ["shadow", "Drop shadow"], ["styles", "Ready-made styles"]];
	var NAME = {}; ITEMS.forEach(function (i) { NAME[i[0]] = i[1]; });
	var lastSel = null, fxClip = null;

	function R(k, label, min, max, val, unit, help, step) { return { k: k, label: label, type: "range", min: min, max: max, step: step || 1, val: val, unit: unit || "", help: help }; }
	function M(k, label, val) { return { k: k, label: label || "Blend mode", type: "select", options: MODES, val: val }; }
	function C(k, label, val) { return { k: k, label: label || "Colour", type: "color", val: val }; }
	var H = {
		depth: "How steep the bevel is: higher = stronger light and shadow on its slopes. Photoshop's Depth, 1 to 1000%.",
		size: "How far the effect reaches, in pixels on the image.",
		soften: "Blurs the bevel's shading so its edges look rounder and softer.",
		angle: "Where the light comes from, in degrees: 0 = from the right, 90 = from above, 120 = from the upper left (Photoshop's default).",
		alt: "How high the light is above the surface: low = long shadows and strong shading on the slopes, 90 = straight down (little shading).",
		gl: "Use the image's global light: every effect with this ticked shares one light, so changing the angle here changes it for all of them (on every layer).",
		spread: "Grows the shape before it is blurred: 0% = soft all the way, 100% = a hard edge.",
		choke: "Pushes the edge inward before it is blurred: 0% = soft, 100% = a hard edge.",
		fill: "Fill opacity fades the layer's own pixels but not its effects: set it to 0% to keep only the bevel, stroke or shadow (glass text, outlines).",
		knock: "Hides the drop shadow under the layer itself (it matters when Fill opacity is below 100%).",
		hiMode: "How the highlight mixes with the layer: Screen lightens (Photoshop's default), Normal paints the colour as it is.",
		style: "<p><b>Inner bevel</b>: the edge of the shape is raised inward. <b>Outer bevel</b>: a slope outside the shape. <b>Emboss</b>: both. <b>Pillow emboss</b>: the edge is pressed in. <b>Stroke emboss</b>: drawn as Emboss here.</p>",
		tech: "<p><b>Smooth</b>: round, soft slopes. <b>Chisel hard</b>: straight, sharp slopes (good on text). <b>Chisel soft</b>: straight slopes with softened corners.</p>"
	};
	function paramsFor(k, e, lt) {
		var ang = function (e2) { return e2.gl ? lt.angle : e2.angle; };
		switch (k) {
			case "bevel": return [{ k: "style", label: "Style", type: "select", options: [["inner", "Inner bevel"], ["outer", "Outer bevel"], ["emboss", "Emboss"], ["pillow", "Pillow emboss"], ["stroke", "Stroke emboss"]], val: e.style, help: H.style },
				{ k: "tech", label: "Technique", type: "select", options: [["smooth", "Smooth"], ["hard", "Chisel hard"], ["soft", "Chisel soft"]], val: e.tech, help: H.tech },
				R("depth", "Depth", 1, 1000, e.depth, "%", H.depth), { k: "dir", label: "Direction", type: "seg", options: [["up", "Up"], ["down", "Down"]], val: e.dir }, R("size", "Size", 0, 250, e.size, "px", H.size), R("soften", "Soften", 0, 16, e.soften, "px", H.soften),
				R("angle", "Angle", -180, 180, ang(e), "°", H.angle), R("alt", "Altitude", 0, 90, e.gl ? lt.alt : e.alt, "°", H.alt), { k: "gl", label: "Use global light", type: "check", val: e.gl, help: H.gl },
				M("hiMode", "Highlight mode", e.hiMode), C("hiC", "Highlight colour", e.hiC), R("hiOp", "Highlight opacity", 0, 100, Math.round(e.hiOp * 100), "%"),
				M("shMode", "Shadow mode", e.shMode), C("shC", "Shadow colour", e.shC), R("shOp", "Shadow opacity", 0, 100, Math.round(e.shOp * 100), "%")];
			case "outline": return [R("w", "Size", 1, 250, e.w, "px"), { k: "pos", label: "Position", type: "seg", options: [["outside", "Outside"], ["center", "Centre"], ["inside", "Inside"]], val: e.pos, help: "<p><b>Outside</b>: around the edge, the layer is not covered. <b>Centre</b>: half outside, half over the edge. <b>Inside</b>: over the edge of the layer itself.</p>" }, M("mode", null, e.mode), R("op", "Opacity", 0, 100, Math.round(e.op * 100), "%"), C("c", "Fill colour", e.c)];
			case "ishadow": return [M("mode", null, e.mode), C("c", "Colour", e.c), R("op", "Opacity", 0, 100, Math.round(e.op * 100), "%"), R("angle", "Angle", -180, 180, ang(e), "°", H.angle), { k: "gl", label: "Use global light", type: "check", val: e.gl, help: H.gl }, R("dist", "Distance", 0, 300, e.dist, "px"), R("choke", "Choke", 0, 100, e.choke, "%", H.choke), R("size", "Size", 0, 250, e.size, "px", H.size)];
			case "iglow": return [M("mode", null, e.mode), C("c", "Colour", e.c), R("op", "Opacity", 0, 100, Math.round(e.op * 100), "%"), { k: "src", label: "Source", type: "seg", options: [["center", "Centre"], ["edge", "Edge"]], val: e.src, help: "Edge: the glow comes in from the edges. Centre: it shines out of the middle." }, R("choke", "Choke", 0, 100, e.choke, "%", H.choke), R("size", "Size", 0, 250, e.size, "px", H.size)];
			case "satin": return [M("mode", null, e.mode), C("c", "Colour", e.c), R("op", "Opacity", 0, 100, Math.round(e.op * 100), "%"), R("angle", "Angle", -180, 180, e.angle, "°"), R("dist", "Distance", 1, 250, e.dist, "px"), R("size", "Size", 0, 250, e.size, "px"), { k: "invert", label: "Invert", type: "check", val: e.invert }];
			case "color": return [M("mode", null, e.mode), C("c", "Colour", e.c), R("op", "Opacity", 0, 100, Math.round(e.op * 100), "%")];
			case "grad": return [M("mode", null, e.mode), R("op", "Opacity", 0, 100, Math.round(e.op * 100), "%"), { k: "reverse", label: "Reverse", type: "check", val: e.reverse }, { k: "type", label: "Style", type: "select", options: [["linear", "Linear"], ["radial", "Radial"], ["angle", "Angle"], ["reflected", "Reflected"], ["diamond", "Diamond"]], val: e.type }, R("angle", "Angle", -180, 180, e.angle, "°", "90° = from the bottom (first colour) to the top (last colour)."), R("scale", "Scale", 10, 150, e.scale, "%")];
			case "oglow": return [M("mode", null, e.mode), C("c", "Colour", e.c), R("op", "Opacity", 0, 100, Math.round(e.op * 100), "%"), R("spread", "Spread", 0, 100, e.spread, "%", H.spread), R("size", "Size", 0, 250, e.size, "px", H.size)];
			case "shadow": return [M("mode", null, e.mode), C("c", "Colour", e.c), R("op", "Opacity", 0, 100, Math.round(e.op * 100), "%"), R("angle", "Angle", -180, 180, ang(e), "°", H.angle), { k: "gl", label: "Use global light", type: "check", val: e.gl, help: H.gl }, R("dist", "Distance", 0, 300, e.dist, "px"), R("spread", "Spread", 0, 100, e.spread, "%", H.spread), R("blur", "Size", 0, 250, e.blur, "px", H.size), { k: "knock", label: "Layer knocks out drop shadow", type: "check", val: e.knock !== false, help: H.knock }];
		}
		return [];
	}
	var PCT = { op: 1, hiOp: 1, shOp: 1 };
	/* ready-made styles (the user's title text style first: a yellow / purple chisel bevel with a drop shadow) */
	var PRESETS = [
		["Gold title", "Smooth bevel, yellow highlight, purple shadow, drop shadow", { bevel: { on: true, style: "inner", tech: "smooth", depth: 339, dir: "up", size: 5, soften: 0, angle: 120, alt: 30, gl: true, hiMode: "source-over", hiC: "#ffff00", hiOp: 1, shMode: "source-over", shC: "#7a1f9c", shOp: 1 }, shadow: { on: true, c: "#000000", op: 0.75, mode: "multiply", angle: 120, dist: 6, spread: 0, blur: 8, gl: true, knock: true } }],
		["Chrome", "Silver gradient, hard bevel, dark stroke", { grad: { on: true, op: 1, mode: "source-over", type: "linear", angle: 90, scale: 100, reverse: false, stops: [{ p: 0, c: "#5a5a66", a: 1 }, { p: 0.48, c: "#f2f2f7", a: 1 }, { p: 0.52, c: "#9a9aa6", a: 1 }, { p: 1, c: "#ffffff", a: 1 }] }, bevel: { on: true, style: "inner", tech: "hard", depth: 250, size: 4, soften: 1, gl: true }, outline: { on: true, w: 2, c: "#222228", pos: "outside", op: 1, mode: "source-over" } }],
		["Sticker", "Thick white outline and a soft shadow", { outline: { on: true, w: 10, c: "#ffffff", pos: "outside", op: 1, mode: "source-over" }, shadow: { on: true, c: "#000000", op: 0.5, mode: "multiply", angle: 120, dist: 6, spread: 0, blur: 12, gl: true, knock: true } }],
		["Neon glow", "Coloured outer glow and a light inner glow", { color: { on: true, c: "#ffffff", op: 1, mode: "source-over" }, oglow: { on: true, c: "#ff2bd6", op: 1, mode: "screen", size: 22, spread: 8 }, iglow: { on: true, c: "#ff8ef0", op: 0.9, mode: "screen", size: 6, choke: 0, src: "edge" } }],
		["Embossed", "Pressed into the background", { fill: 0, bevel: { on: true, style: "inner", tech: "smooth", depth: 140, dir: "down", size: 4, soften: 1, gl: true, hiMode: "screen", hiC: "#ffffff", hiOp: 0.8, shMode: "multiply", shC: "#000000", shOp: 0.7 } }],
		["Cut-out shadow", "Inner shadow, as if cut into the picture", { ishadow: { on: true, c: "#000000", op: 0.8, mode: "multiply", angle: 120, dist: 4, choke: 0, size: 6, gl: true }, outline: { on: true, w: 1, c: "#000000", pos: "inside", op: 0.35, mode: "source-over" } }]
	];

	PE.copyLayerStyle = function (L) { L = L || PE.active(); if (!L || !PE.hasFx(L)) { PE.toast("This layer has no layer style to copy"); return; } fxClip = clone(L.fx); PE.toast("Layer style copied: select another layer and Paste layer style"); };
	PE.pasteLayerStyle = function (L) {
		L = L || PE.active(); if (!fxClip) { PE.toast("Copy a layer style first (right-click a layer that has one)"); return; } if (!L || PE.isGroup(L)) { PE.toast("Select a layer (not a group)"); return; } if (L.locked) { PE.toast("This layer is locked"); return; }
		L.fx = clone(fxClip); PE.invalidate(); PE.commit("Paste layer style"); PE.emit("layers");
	};
	PE.hasStyleClip = function () { return !!fxClip; };

	PE.dlgLayerStyle = function (L, focus) {
		L = L || PE.active(); if (!PE.doc || !L) { PE.toast("Open an image first"); return; }
		if (PE.isGroup(L)) { PE.toast("Select a layer (not a group) to give it a layer style"); return; }
		if (L.locked) { PE.toast("This layer is locked"); return; }
		var id = L.id, cur = function () { return PE.layerById(id); }, d = PE.doc, done = false, cancelled = false;
		var old = { fx: clone(L.fx), blend: L.blend, opacity: L.opacity, light: d.light ? Object.assign({}, d.light) : null };
		var F = P.fxNorm(L.fx), st = { blend: L.blend, opacity: L.opacity }, lt = Object.assign({ angle: 120, alt: 30 }, d.light || {});
		var sel = focus === "glow" ? "oglow" : focus || null;
		if (sel && F[sel] && typeof F[sel] === "object" && !F[sel].on) F[sel].on = true;
		if (!sel) { sel = lastSel || "blend"; for (var i = 1; i < ITEMS.length - 1; i++) if (F[ITEMS[i][0]].on) { sel = ITEMS[i][0]; break; } }
		var wrap = el("div", "pe-ls"), list = el("div", "pe-ls-list"), pane = el("div", "pe-ls-pane"); list.setAttribute("role", "list"); wrap.appendChild(list); wrap.appendChild(pane);
		var rows = {};
		ITEMS.forEach(function (it) {
			var k = it[0], row = el("div", "pe-ls-item"); row.setAttribute("role", "listitem"); rows[k] = row;
			if (k !== "blend" && k !== "styles") { var cb = el("input"); cb.type = "checkbox"; cb.setAttribute("aria-label", it[1] + " on / off"); cb.addEventListener("change", function () { F[k].on = cb.checked; if (cb.checked) select(k); else live(); }); row.appendChild(cb); row._cb = cb; }
			else row.appendChild(el("span", "pe-ls-sp"));
			var b = el("button", "pe-ls-name", esc(it[1])); b.type = "button"; b.addEventListener("click", function () { if (k !== "blend" && k !== "styles" && !F[k].on) F[k].on = true; select(k); }); row.appendChild(b);
			list.appendChild(row);
		});
		function syncList() { ITEMS.forEach(function (it) { var r = rows[it[0]]; r.classList.toggle("is-sel", it[0] === sel); r.querySelector(".pe-ls-name").setAttribute("aria-current", it[0] === sel ? "true" : "false"); if (r._cb) r._cb.checked = !!F[it[0]].on; }); }
		function live() {
			var Lc = cur(); if (!Lc) return; Lc.fx = P.fxAny(F) ? clone(F) : null; Lc.blend = st.blend; Lc.opacity = st.opacity;
			if (lt.angle !== (d.light || {}).angle || lt.alt !== (d.light || {}).alt) { d.light = { angle: lt.angle, alt: lt.alt }; d.layers.forEach(function (x) { x._fxc = null; }); }
			syncList(); PE.invalidate();
		}
		function gradEditor(g) {
			var box = el("div", "pe-gred"), bar = el("div", "pe-gred-bar"), stops = el("div", "pe-gred-stops"), tools = el("div", "pe-gred-tools");
			box.appendChild(bar); box.appendChild(stops); box.appendChild(tools);
			function css() { return "linear-gradient(to right, " + g.stops.map(function (s) { var c = P.hexToRgb(s.c); return "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + s.a + ") " + Math.round(s.p * 100) + "%"; }).join(", ") + "), repeating-conic-gradient(#888 0 25%, #bbb 0 50%) 0 0 / 10px 10px"; }
			function draw() {
				bar.style.background = css(); stops.innerHTML = "";
				g.stops.forEach(function (s, i) {
					var r = el("div", "pe-gred-row"), c = el("input"); c.type = "color"; c.value = s.c; c.dataset.ck = "grad:" + i; c.dataset.cname = "Gradient colour " + (i + 1); c.addEventListener("input", function () { s.c = c.value; bar.style.background = css(); live(); });
					var at = el("input", "pe-num"); at.type = "number"; at.min = 0; at.max = 100; at.value = Math.round(s.p * 100); at.title = "Where this colour is (0% = start, 100% = end)"; at.setAttribute("aria-label", "Location of colour " + (i + 1) + " (%)");
					at.addEventListener("change", function () { s.p = P.clamp((+at.value || 0) / 100, 0, 1); g.stops.sort(function (a, b) { return a.p - b.p; }); draw(); live(); });
					var op = el("input", "pe-num"); op.type = "number"; op.min = 0; op.max = 100; op.value = Math.round(s.a * 100); op.title = "Opacity of this colour (%)"; op.setAttribute("aria-label", "Opacity of colour " + (i + 1) + " (%)"); op.addEventListener("input", function () { s.a = P.clamp((+op.value || 0) / 100, 0, 1); bar.style.background = css(); live(); });
					var x = el("button", "pe-mini pe-mini--s", "✕"); x.type = "button"; x.title = "Remove this colour"; x.disabled = g.stops.length <= 2; x.addEventListener("click", function () { g.stops.splice(i, 1); draw(); live(); });
					r.appendChild(c); r.appendChild(el("span", "pe-gred-l", "at")); r.appendChild(at); r.appendChild(el("span", "pe-gred-l", "% · opacity")); r.appendChild(op); r.appendChild(el("span", "pe-gred-l", "%")); r.appendChild(x); stops.appendChild(r);
				});
			}
			var add = el("button", "pe-btn pe-btn--sm", "+ Add colour"); add.type = "button"; add.addEventListener("click", function () { var a = g.stops[0], b = g.stops[g.stops.length - 1], m = P.gradAt(g.stops, 0.5); g.stops.push({ p: 0.5, c: P.rgbToHex(m[0], m[1], m[2]), a: m[3] }); g.stops.sort(function (x, y) { return x.p - y.p; }); void a; void b; draw(); live(); }); tools.appendChild(add);
			[["Black → white", [["#000000", 1], ["#ffffff", 1]]], ["Colour → clear", [["#ffffff", 1], ["#ffffff", 0]]], ["Gold", [["#7a4a00", 1], ["#ffd76a", 1], ["#fff6c8", 1], ["#b07a10", 1]]], ["Sunset", [["#2b1055", 1], ["#d53369", 1], ["#ffb347", 1]]], ["Rainbow", [["#ff0000", 1], ["#ffff00", 1], ["#00ff00", 1], ["#00ffff", 1], ["#0000ff", 1], ["#ff00ff", 1]]]].forEach(function (pr) {
				var b = el("button", "pe-chip2", esc(pr[0])); b.type = "button"; b.addEventListener("click", function () { var n = pr[1].length; g.stops = pr[1].map(function (q, i) { return { p: n === 1 ? 0 : i / (n - 1), c: q[0], a: q[1] }; }); draw(); live(); }); tools.appendChild(b);
			});
			draw(); return box;
		}
		function select(k) {
			sel = k; lastSel = k; pane.innerHTML = ""; live();   // live(): picking an effect by its name switches it on, show that at once
			var head = el("div", "pe-ls-ph"); head.appendChild(el("b", null, esc(NAME[k]))); pane.appendChild(head);
			if (k === "styles") {
				pane.appendChild(el("p", "pe-hint2", "Click one to replace this layer's style with it, then fine-tune it in the list on the left."));
				var g = el("div", "pe-ls-presets");
				PRESETS.forEach(function (pr) { var b = el("button", "pe-ls-preset", "<b>" + esc(pr[0]) + "</b><span>" + esc(pr[1]) + "</span>"); b.type = "button"; b.addEventListener("click", function () { F = P.fxNorm(pr[2]); live(); var first = "blend"; for (var i = 1; i < ITEMS.length - 1; i++) if (F[ITEMS[i][0]].on) { first = ITEMS[i][0]; break; } select(first); }); g.appendChild(b); });
				pane.appendChild(g); return;
			}
			if (k === "blend") {
				var isTxt = !!(cur() && cur().type === "text");
				var fb = PE.form([{ k: "blend", label: "Blend mode", type: "select", options: PE.BLENDS, val: st.blend }, R("opacity", "Opacity", 0, 100, Math.round(st.opacity * 100), "%"), R("fill", "Fill opacity", 0, 100, Math.round(F.fill * 100), "%", H.fill)].concat(isTxt ? [{ k: "tall", label: "Text: style the letters only (not the text's own Outline, Shadow or Box)", type: "check", val: !F.tall, help: "On (normal): the effects follow the letters. Off: they also cover the outline, shadow and background box set in the Text tool, as if the text were a picture." }] : []).concat([
					R("angle", "Global light angle", -180, 180, lt.angle, "°", H.gl), R("alt", "Global light altitude", 0, 90, lt.alt, "°", H.alt)]), function () { var v = fb.get(); if (isTxt) { if (v.tall) delete F.tall; else F.tall = true; } st.blend = v.blend; st.opacity = P.clamp(v.opacity / 100, 0, 1); F.fill = P.clamp(v.fill / 100, 0, 1); lt.angle = v.angle; lt.alt = v.alt; live(); });
				pane.appendChild(fb.el); pane.appendChild(el("p", "pe-hint2", "Not here yet: channels, Blend If, knockout, Pattern overlay and the Contour / Texture options of Bevel and emboss.")); return;
			}
			var e = F[k], params = paramsFor(k, e, lt), f = PE.form(params, function () {
				var v = f.get(); params.forEach(function (p) { var val = v[p.k]; if (PCT[p.k]) val = val / 100; e[p.k] = val; });
				if ((k === "bevel" || k === "shadow" || k === "ishadow") && e.gl) { lt.angle = e.angle; if (k === "bevel") lt.alt = e.alt; }
				if (e.gl !== undefined && v.gl !== undefined) { var was = f._gl; if (was !== v.gl && v.gl) { f.set("angle", lt.angle); e.angle = lt.angle; if (k === "bevel") { f.set("alt", lt.alt); e.alt = lt.alt; } } f._gl = v.gl; }
				e.on = true; live();
			});
			f._gl = e.gl; pane.appendChild(f.el);
			if (k === "grad") pane.insertBefore(gradEditor(e), f.el.nextSibling);
			var reset = el("button", "pe-btn pe-btn--sm pe-ls-reset", "Reset to default"); reset.type = "button"; reset.title = "Put this effect's settings back to Photoshop's defaults"; reset.addEventListener("click", function () { F[k] = Object.assign(clone(P.FXDEF[k]), { on: true }); live(); select(k); }); pane.appendChild(reset);
		}
		live(); select(sel);
		var avoid = null; try { var bx = PE.bounds(L), q0 = PE.toScreen(bx.x, bx.y), q1 = PE.toScreen(bx.x + bx.w, bx.y + bx.h), orr = PE.els.over.getBoundingClientRect(); avoid = { left: orr.left + Math.min(q0.x, q1.x), right: orr.left + Math.max(q0.x, q1.x) }; } catch (e) {}
		var m = PE.modal({ title: "Layer style: " + L.name, body: wrap, float: true, avoid: avoid, wide: true, cls: "pe-dlg--lstyle", key: "lstyle", noFocus: true,
			/* round 12: only the Cancel button throws the changes away. The window shows its changes live, so closing it any other way (the ✕, Esc, another
			 * window opening) keeps what you see, as one undo step (a subscriber lost her bevel settings every time she closed it with the ✕) */
			onClose: function () {
				if (done) return; done = true; var Lc = cur();
				if (cancelled) { if (Lc) { Lc.fx = old.fx; Lc.blend = old.blend; Lc.opacity = old.opacity; } d.light = old.light; d.layers.forEach(function (x) { x._fxc = null; }); PE.invalidate(); return; }
				var changed = !Lc ? false : JSON.stringify([Lc.fx || null, Lc.blend, Lc.opacity, d.light || null]) !== JSON.stringify([old.fx || null, old.blend, old.opacity, old.light || null]);
				if (changed) { PE.commit("Layer style"); PE.emit("layers"); }
			},
			buttons: [
				{ label: "Remove style", title: "Switch every effect off and remove the style", act: function (mm) { done = true; var Lc = cur(); if (Lc) { Lc.fx = null; Lc.blend = old.blend; Lc.opacity = old.opacity; PE.commit("Remove layer style"); PE.emit("layers"); } mm.close(); } },
				{ label: "Copy style", title: "Copy this style to paste it on other layers (right-click a layer → Paste layer style)", act: function () { fxClip = clone(F); PE.toast("Layer style copied"); } },
				{ label: "Cancel", title: "Put the style back the way it was before this window opened", act: function (mm) { cancelled = true; mm.close(); } },
				{ label: "OK", primary: true, act: function (mm) { done = true; live(); PE.commit("Layer style"); PE.emit("layers"); mm.close(); } }] });
		return m;
	};
})();

/* MES Photo Editor round 8 -- the font catalogue (pure, no DOM): browser global `MESFontCat`, node: require('./tool_apps_src/photo-editor/fontcat.js').
 * LOCAL = font names the page looks for on the visitor's own computer (Windows, Mac, Linux, Office; only the ones the canvas probe finds are listed),
 * GOOGLE = popular Google Fonts families (loaded one by one, only when they are previewed or picked). Helpers: CSS stacks, the family name inside a
 * stack, a category guess for names from queryLocalFonts(), search / filter, and the Google Fonts CSS URLs. fontpick.js is the picker UI. */
(function (root) {
	"use strict";
	var CATS = [["all", "All"], ["sans", "Sans-serif"], ["serif", "Serif"], ["display", "Display"], ["hand", "Handwriting"], ["mono", "Monospace"]];
	var GENERIC = { sans: "sans-serif", serif: "serif", display: "sans-serif", hand: "cursive", mono: "monospace" };
	function list(cat, s) { return s.split("|").map(function (n) { return [n.trim(), cat]; }).filter(function (x) { return x[0]; }); }
	var LOCAL = [].concat(
		list("sans", "Arial|Arial Narrow|Arial Rounded MT Bold|Helvetica|Helvetica Neue|Verdana|Tahoma|Trebuchet MS|Segoe UI|Segoe UI Light|Segoe UI Semibold|Segoe UI Black|Calibri|Calibri Light|Candara|Corbel|Bahnschrift|Aptos|Grandview|Seaford|Tenorite|Gill Sans|Gill Sans MT|Optima|Futura|Avenir|Avenir Next|Avenir Next Condensed|Geneva|Century Gothic|Franklin Gothic Medium|Franklin Gothic Book|Lucida Grande|Lucida Sans|Lucida Sans Unicode|Microsoft Sans Serif|Tw Cen MT|Berlin Sans FB|Eras Medium ITC|Maiandra GD|Myriad Pro|Seravek|Skia|Gisha|Euphemia|Leelawadee UI|Nirmala UI|Gadugi|Ebrima|Malgun Gothic|Microsoft YaHei|Microsoft JhengHei|Yu Gothic|Meiryo|MS Gothic|MS PGothic|SimHei|Dotum|Gulim|Apple SD Gothic Neo|Hiragino Sans|PingFang SC|Arial Hebrew|Damascus|Thonburi|Sukhumvit Set|Kohinoor Devanagari|Dubai|Tajawal|Noto Sans|Ubuntu|Cantarell|DejaVu Sans|Liberation Sans|Droid Sans|FreeSans|Nimbus Sans|URW Gothic|Bitstream Vera Sans|Open Sans|Roboto|Lato|Fira Sans|Source Sans Pro|Carlito|Linux Biolinum O|PT Sans|Nanum Gothic|Montserrat|Poppins|Inter|Raleway"),
		list("serif", "Times New Roman|Times|Georgia|Cambria|Constantia|Palatino Linotype|Palatino|Book Antiqua|Bookman Old Style|Garamond|Baskerville|Baskerville Old Face|Big Caslon|Bodoni 72|Bodoni MT|Didot|Hoefler Text|Iowan Old Style|Athelas|Charter|Cochin|Century|Century Schoolbook|Californian FB|Calisto MT|Centaur|Goudy Old Style|High Tower Text|Perpetua|Rockwell|Rockwell Condensed|Bell MT|Footlight MT Light|Lucida Bright|Lucida Fax|Modern No. 20|Elephant|Sitka Text|Sylfaen|Superclarendon|Kefa|Marion|SimSun|NSimSun|MS Mincho|Yu Mincho|Batang|Gungsuh|PMingLiU|Songti SC|Hiragino Mincho ProN|David|Miriam|Traditional Arabic|Simplified Arabic|Sakkal Majalla|Angsana New|Noto Serif|DejaVu Serif|Liberation Serif|Droid Serif|FreeSerif|Nimbus Roman|URW Bookman|C059|P052|Caladea|Gentium|Linux Libertine O|PT Serif|Merriweather|Playfair Display|Lora"),
		list("mono", "Courier New|Courier|Consolas|Lucida Console|Monaco|Menlo|SF Mono|Andale Mono|OCR A Extended|Cascadia Code|Cascadia Mono|Fira Code|Fira Mono|JetBrains Mono|Source Code Pro|Roboto Mono|Inconsolata|Hack|DejaVu Sans Mono|Liberation Mono|Ubuntu Mono|Noto Mono|Droid Sans Mono|FreeMono|Nimbus Mono PS|PT Mono|IBM Plex Mono"),
		list("display", "Impact|Arial Black|Freelance Kamchatka|Haettenschweiler|Copperplate|Copperplate Gothic Bold|Papyrus|Chalkduster|Marker Felt|Comic Sans MS|Luminari|Phosphate|Herculanum|Trattatello|Party LET|American Typewriter|Stencil|Jokerman|Chiller|Ravie|Showcard Gothic|Algerian|Bauhaus 93|Broadway|Cooper Black|Gill Sans Ultra Bold|Rockwell Extra Bold|Bernard MT Condensed|Britannic Bold|Agency FB|Castellar|Playbill|Snap ITC|Curlz MT|Wide Latin|Goudy Stout|Engravers MT|Felix Titling|Colonna MT|Imprint MT Shadow|Magneto|Niagara Engraved|Niagara Solid|Old English Text MT|Onyx|Poor Richard|Harrington|Juice ITC|Gigi|Forte|Harlow Solid Italic|Elephant|Matura MT Script Capitals|Gloucester MT Extra Condensed|Blackadder ITC|Parchment|Academy Engraved LET|Bodoni 72 Smallcaps|Comfortaa|Webdings|Wingdings|Symbol"),
		list("hand", "Brush Script MT|Segoe Script|Segoe Print|Lucida Handwriting|Lucida Calligraphy|Bradley Hand|Bradley Hand ITC|Snell Roundhand|Zapfino|Noteworthy|Chalkboard|Chalkboard SE|Ink Free|Mistral|Kristen ITC|Monotype Corsiva|Apple Chancery|Savoye LET|Edwardian Script ITC|Freestyle Script|French Script MT|Kunstler Script|Palace Script MT|Rage Italic|Script MT Bold|Vivaldi|Vladimir Script|Viner Hand ITC|Tempus Sans ITC|Pristina|Informal Roman|Gabriola|MV Boli|Purisa|Z003")
	);
	var GOOGLE = [].concat(
		list("sans", "Roboto|Open Sans|Montserrat|Lato|Poppins|Inter|Noto Sans|Raleway|Nunito|Nunito Sans|Ubuntu|Rubik|Work Sans|Mulish|Kanit|Fira Sans|Quicksand|Barlow|Manrope|DM Sans|Heebo|PT Sans|Source Sans 3|Karla|Josefin Sans|Libre Franklin|Mukta|Hind|Titillium Web|Arimo|Cabin|Oxygen|Outfit|Figtree|Plus Jakarta Sans|Lexend|Inter Tight|Assistant|Prompt|IBM Plex Sans|Exo 2|Exo|Barlow Condensed|Barlow Semi Condensed|Oswald|Archivo|Archivo Narrow|Red Hat Display|Red Hat Text|Public Sans|Sora|Space Grotesk|Urbanist|Jost|Catamaran|Asap|Encode Sans|Overpass|Maven Pro|Signika|Varela Round|Varela|Abel|Dosis|M PLUS Rounded 1c|Questrial|Saira|Saira Condensed|Chivo|Be Vietnam Pro|Lexend Deca|Sarabun|Albert Sans|Onest|Golos Text|Commissioner|Epilogue|Schibsted Grotesk|Instrument Sans|Gothic A1|Noto Sans JP|Noto Sans KR|Yantramanav|Pathway Gothic One|Fjalla One|Teko|Antonio|League Spartan|Rajdhani|Khand|Russo One|Play|Ropa Sans|Cantarell|Didact Gothic|Mada|Tajawal|Cairo|Almarai|Alata|Sen|Kumbh Sans|Atkinson Hyperlegible|Hanken Grotesk|Wix Madefor Display|Readex Pro|Darker Grotesque|Familjen Grotesk|Tenor Sans|Montserrat Alternates|Nanum Gothic|Istok Web|Actor|Gudea|Magra|Armata|Carme|Telex|Average Sans|Belleza|Marvel|Jura|Advent Pro|Monda|Homenaje|Geologica|Unbounded|Bricolage Grotesque|Afacad|Reddit Sans|Noto Sans Display|Spline Sans|Anek Latin|Hind Siliguri|Ruda|Yanone Kaffeesatz|Archivo Black|Sofia Sans|Mona Sans|Geist"),
		list("serif", "Playfair Display|Merriweather|Lora|Roboto Slab|PT Serif|Noto Serif|Libre Baskerville|EB Garamond|Crimson Text|Crimson Pro|Cormorant Garamond|Cormorant|Source Serif 4|Bitter|Arvo|Zilla Slab|Josefin Slab|Domine|Vollkorn|Alegreya|Spectral|Cardo|Old Standard TT|Libre Caslon Text|DM Serif Display|DM Serif Text|Frank Ruhl Libre|Noticia Text|Slabo 27px|Roboto Serif|IBM Plex Serif|Rokkitt|Tinos|Gelasio|Prata|Cinzel|Marcellus|Bodoni Moda|Abhaya Libre|Literata|Newsreader|Fraunces|Young Serif|Instrument Serif|Gloock|Rozha One|Yeseva One|Rufina|Neuton|Sorts Mill Goudy|Gentium Book Plus|Amiri|Lusitana|Martel|Halant|Kreon|Aleo|Brawler|Unna|Petrona|Trirong|Taviraj|Faustina|Eczar|Libre Bodoni|Bellefair|Quattrocento|Lustria|Ovo|Fanwood Text|Linden Hill|Judson|Esteban|Radley|Podkova|Copse|Sanchez|Glegoo|Crete Round|Alike|Coustard|Arapey|Rasa|Hahmlet|Noto Serif JP|Nanum Myeongjo|Lancelot|Gilda Display|Bentham|Caudex|Forum|Mate|Average|Adamina|Habibi|Kurale|Poly|Junge|Trocchi|Vidaloka|Playfair|Cormorant Infant|Della Respira|Noto Serif Display|Castoro|Brygada 1918|Piazzolla|Besley|Inknut Antiqua|Lustria"),
		list("mono", "Roboto Mono|Source Code Pro|Fira Code|Fira Mono|JetBrains Mono|IBM Plex Mono|Space Mono|Inconsolata|Ubuntu Mono|PT Mono|Courier Prime|Anonymous Pro|Cousine|DM Mono|Red Hat Mono|Noto Sans Mono|Overpass Mono|Major Mono Display|Share Tech Mono|VT323|Nanum Gothic Coding|Sometype Mono|Martian Mono|Azeret Mono|Spline Sans Mono|Victor Mono|Xanh Mono|Syne Mono|B612 Mono|Cutive Mono|Oxygen Mono|Chivo Mono|Geist Mono|Kode Mono|Sono|Lekton"),
		list("display", "Bebas Neue|Anton|Lobster|Abril Fatface|Alfa Slab One|Righteous|Bangers|Fredoka|Passion One|Titan One|Bungee|Bungee Inline|Bungee Shade|Bungee Hairline|Monoton|Press Start 2P|Orbitron|Audiowide|Black Ops One|Staatliches|Rubik Mono One|Shrikhand|Fascinate|Fascinate Inline|Chewy|Luckiest Guy|Creepster|Nosifer|Eater|Frijole|Bowlby One SC|Bowlby One|Lilita One|Paytone One|Ultra|Rammetto One|Sigmar One|Holtwood One SC|Bevan|Coda|Changa One|Racing Sans One|Faster One|Codystar|Lobster Two|Cinzel Decorative|Poiret One|Unica One|Limelight|Vast Shadow|Diplomata SC|Megrim|Wallpoet|Zen Dots|Syncopate|Michroma|Gruppo|Quantico|Iceland|Turret Road|Big Shoulders Display|Silkscreen|Rubik Glitch|Rubik Wet Paint|Rubik Puddles|Rubik Bubbles|Rubik Beastly|Rubik Moonrocks|Rubik Vinyl|Rubik Dirt|Climate Crisis|Bagel Fat One|Dela Gothic One|Grandstander|Baloo 2|Concert One|Boogaloo|Bubblegum Sans|Fredericka the Great|Rye|Special Elite|Calistoga|Coiny|Gravitas One|Erica One|Emblema One|Plaster|Sonsie One|Spicy Rice|Kavoon|Knewave|Lemon|Modak|Atomic Age|Monofett|Henny Penny|Butcherman|Metal Mania|New Rocker|UnifrakturMaguntia|Pirata One|Almendra Display|Uncial Antiqua|MedievalSharp|Germania One|Graduate|Squada One|Saira Stencil One|Stardos Stencil|Allerta Stencil|Oi|Tilt Warp|Tilt Prism|Krona One|Comfortaa|Yatra One|Lily Script One|Patua One|Oleo Script|Kumar One|Playfair Display SC|Carter One|Cherry Cream Soda|Fugaz One|Goblin One|Londrina Solid|Londrina Outline|Mystery Quest|Nova Square|Original Surfer|Ranchers|Sniglet|Stalinist One|Train One|Zilla Slab Highlight|Bigshot One|Sixtyfour|Workbench|Zen Tokyo Zoo|Honk|Nabla|Kablammo|Moirai One|Tourney|Bungee Spice|Rubik Maze|Bungee Outline|Tilt Neon|Foldit|Bungee Tint"),
		list("hand", "Dancing Script|Pacifico|Caveat|Satisfy|Great Vibes|Sacramento|Indie Flower|Shadows Into Light|Amatic SC|Kalam|Patrick Hand|Cookie|Yellowtail|Permanent Marker|Gloria Hallelujah|Courgette|Kaushan Script|Allura|Parisienne|Alex Brush|Tangerine|Pinyon Script|Marck Script|Homemade Apple|Rock Salt|Reenie Beanie|Covered By Your Grace|Architects Daughter|Handlee|Nothing You Could Do|Just Another Hand|Coming Soon|Neucha|Schoolbell|Sue Ellen Francisco|The Girl Next Door|Waiting for the Sunrise|Zeyada|La Belle Aurore|Mrs Saint Delafield|Monsieur La Doulaise|Herr Von Muellerhoff|Petit Formal Script|Mr Dafoe|Italianno|Arizonia|Rochester|Playball|Damion|Leckerli One|Grand Hotel|Merienda|Mali|Gochi Hand|Itim|Sriracha|Nanum Pen Script|Nanum Brush Script|Caveat Brush|Delius|Short Stack|Annie Use Your Telescope|Cedarville Cursive|Dawning of a New Day|Meddon|Over the Rainbow|Swanky and Moo Moo|Loved by the King|Kristi|Qwigley|Ruthie|Vibur|Bad Script|Calligraffitti|Crafty Girls|Mansalva|Square Peg|Birthstone|Ephesis|Imperial Script|Licorice|Love Light|Mea Culpa|Ole|Ms Madi|Corinthia|Water Brush|Whisper|Splash|Send Flowers|Comforter|Gwendolyn|Hurricane|Lavishly Yours|Moon Dance|Updock|Island Moments|Fuggles|Shadows Into Light Two|Bilbo Swash Caps|Charm|Niconne|Norican|Euphoria Script|Clicker Script|Lovers Quarrel|Seaweed Script|Sofia|Felipa|Montez|Engagement|Kalnia Glaze")
	);
	function dedupe(a) { var seen = {}; return a.filter(function (x) { var k = x[0].toLowerCase(); if (seen[k]) return false; seen[k] = 1; return true; }); }
	LOCAL = dedupe(LOCAL); GOOGLE = dedupe(GOOGLE);
	var GMAP = {}; GOOGLE.forEach(function (x) { GMAP[x[0].toLowerCase()] = x[1]; });
	var SYMBOL = /^(webdings|wingdings|symbol|marlett)$/i;

	/* "'Roboto', sans-serif" -> "Roboto"; "Arial, Helvetica, sans-serif" -> "Arial" */
	function familyOf(stack) { var s = String(stack || "").split(",")[0].trim(); return s.replace(/^['"]|['"]$/g, "").trim(); }
	function quote(name) { return /^[a-z-]+$/i.test(name) && /^(serif|sans-serif|monospace|cursive|fantasy|system-ui)$/i.test(name) ? name : "'" + String(name).replace(/['\\]/g, "") + "'"; }
	/* the CSS value stored on a text layer (projects keep it, so the family name travels with the file) */
	function stack(name, cat) { var g = GENERIC[cat] || "sans-serif"; return quote(name) + ", " + g; }
	function googleCat(name) { return GMAP[String(name || "").toLowerCase()] || null; }
	/* a category for a font name from queryLocalFonts() (no category comes with it) */
	function guessCat(name) {
		var n = String(name || "").toLowerCase(); var k = LOCAL.filter(function (x) { return x[0].toLowerCase() === n; })[0]; if (k) return k[1]; if (GMAP[n]) return GMAP[n];
		if (/mono|code|console|courier|typewriter|terminal/.test(n)) return "mono";
		if (/script|hand|brush|marker|chalk|calligraph|signature|pen\b|cursive|kristen|print/.test(n)) return "hand";
		if (/sans/.test(n)) return "sans";
		if (/serif|times|garamond|roman|georgia|antiqua|baskerville|bodoni|caslon|mincho|song|ming|batang|didot|slab|book\b|old style|cambria/.test(n)) return "serif";
		if (/black|poster|display|stencil|shadow|outline|inline|titling|engraved|grunge|decor/.test(n)) return "display";
		return "sans";
	}
	/* filter + order the picker's list: every word of q must be in the name (or the category name); cat "all" / a category; src "all" / "local" / "google" / "recent" */
	var CATNAME = { sans: "sans serif", serif: "serif", display: "display decorative", hand: "handwriting script", mono: "monospace code" };
	/* opts.google === false hides the Google Fonts in the "All" view (they are still listed under "Google Fonts"); in "All" the fonts that need
	 * no download (basic, this computer, your files) come first, Google families after them, unless a search ranks the matches */
	function filter(fonts, q, cat, src, recent, opts) {
		var noG = opts && opts.google === false && (src === "all" || !src), words = String(q || "").toLowerCase().split(/\s+/).filter(Boolean), rec = recent || [];
		var out = fonts.filter(function (f) {
			if (cat && cat !== "all" && f.cat !== cat) return false;
			if (src === "recent" && rec.indexOf(f.value) < 0 && rec.indexOf(f.name) < 0) return false;
			if (noG && f.src === "google") return false;
			if (src === "local" && f.src !== "local" && f.src !== "basic" && f.src !== "file") return false; if (src === "google" && f.src !== "google") return false;
			var hay = (f.name + " " + (CATNAME[f.cat] || "")).toLowerCase(); return words.every(function (w) { return hay.indexOf(w) >= 0; });
		});
		if (src === "recent") out.sort(function (a, b) { return idx(a) - idx(b); });
		else if (words.length) out.sort(function (a, b) { return score(b) - score(a) || g(a) - g(b) || a.name.localeCompare(b.name); });
		else { out = out.map(function (f, i) { return [f, i]; }); out.sort(function (a, b) { return g(a[0]) - g(b[0]) || a[1] - b[1]; }); out = out.map(function (x) { return x[0]; }); }
		function g(f) { return f.src === "google" ? 1 : 0; }
		function idx(f) { var i = rec.indexOf(f.value); if (i < 0) i = rec.indexOf(f.name); return i < 0 ? 999 : i; }
		function score(f) { var n = f.name.toLowerCase(), w = words.join(" "); return (n === w ? 3 : 0) + (n.indexOf(w) === 0 ? 2 : 0) + (n.indexOf(w) >= 0 ? 1 : 0); }
		return out;
	}
	/* order a filtered list: "" = as filter() made it, "az" / "za" = by name, "src" = where it comes from (basic, this computer, your files, Google) then A-Z, "kind" = by category then A-Z */
	var SRCORD = { basic: 0, local: 1, file: 2, google: 3 }, CATORD = { sans: 0, serif: 1, display: 2, hand: 3, mono: 4 };
	function sortFonts(list, how) {
		if (!how) return list; var out = list.slice(), az = function (a, b) { return a.name.localeCompare(b.name, undefined, { sensitivity: "base" }); };
		if (how === "az") out.sort(az);
		else if (how === "azl") out.sort(function (a, b) { return (a.src === "google" ? 1 : 0) - (b.src === "google" ? 1 : 0) || az(a, b); });   // fonts you already have A to Z, then Google Fonts A to Z else if (how === "za") out.sort(function (a, b) { return az(b, a); });
		else if (how === "src") out.sort(function (a, b) { return (SRCORD[a.src] || 0) - (SRCORD[b.src] || 0) || az(a, b); });
		else if (how === "kind") out.sort(function (a, b) { return (CATORD[a.cat] || 0) - (CATORD[b.cat] || 0) || az(a, b); });
		return out;
	}
	/* the letter a font is filed under in the A-Z jump strip: A-Z, or "#" for digits / symbols / other scripts */
	function letterOf(name) { var c = String(name || "").trim().charAt(0).toUpperCase(); try { c = c.normalize("NFD").charAt(0); } catch (e) {} return /[A-Z]/.test(c) ? c : "#"; }
	/* the Google Fonts CSS API: a tiny preview (only the letters of `text`), or the whole family with bold and italic when it has them (try in this order) */
	function googleUrls(name, text) {
		var f = encodeURIComponent(name).replace(/%20/g, "+"), b = "https://fonts.googleapis.com/css2?family=";
		if (text != null) return [b + f + "&text=" + encodeURIComponent(uniqChars(text)) + "&display=block"];
		return [b + f + ":ital,wght@0,400;0,700;1,400;1,700&display=swap", b + f + ":wght@400;700&display=swap", b + f + "&display=swap"];
	}
	/* ---- font strings for canvas (round 10). Firefox (and old Chromium such as Opera on Windows 7) is strict: one bad family name in a stack, e.g.
	 * an unquoted word that starts with a digit ("Press Start 2P"), makes ctx.font = ... silently do nothing, so the text drew in the previous /
	 * default font. normStack() rewrites a stack so every family that is not a plain run of CSS identifiers is double-quoted, generic names stay
	 * bare, broken quotes are repaired; fontShorthand() builds "italic bold 64px <stack>" with a finite size. Both are pure (node-tested). */
	var GENERICS = /^(serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-serif|ui-sans-serif|ui-monospace|ui-rounded|emoji|math|fangsong|-apple-system|BlinkMacSystemFont)$/i;
	var CSSWIDE = /^(inherit|initial|unset|revert|revert-layer|default)$/i;
	var IDENT = /^-?(?:[A-Za-z_]|[^\x00-\x7f])(?:[\w-]|[^\x00-\x7f])*$/;
	function splitStack(stack) {
		var out = [], cur = "", q = null, s = String(stack == null ? "" : stack);
		for (var i = 0; i < s.length; i++) { var c = s[i]; if (q) { if (c === "\\" && i + 1 < s.length) { cur += s[++i]; continue; } if (c === q) { q = null; continue; } cur += c; continue; } if (c === "'" || c === '"') { q = c; continue; } if (c === ",") { out.push(cur); cur = ""; continue; } cur += c; }
		out.push(cur); return out.map(function (x) { return x.replace(/\s+/g, " ").trim(); }).filter(Boolean);
	}
	function famToken(name, wasGeneric) {
		var n = String(name).replace(/[\u0000-\u001f]/g, "").trim(); if (!n) return "";
		if (wasGeneric && GENERICS.test(n)) return n.toLowerCase() === "blinkmacsystemfont" ? "BlinkMacSystemFont" : n.toLowerCase() === "-apple-system" ? "-apple-system" : n.toLowerCase();
		var words = n.split(" "), plain = words.every(function (w) { return IDENT.test(w) && !/^--/.test(w); }) && !(words.length === 1 && (CSSWIDE.test(n) || GENERICS.test(n)));
		return plain ? n : '"' + n.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';
	}
	/* "Arial, 'Press Start 2P', cursive" -> 'Arial, "Press Start 2P", cursive'; a quoted generic ('serif') stays a family name, like CSS */
	var NSMEMO = {}, NSN = 0;
	function normStack(stack) { var k = String(stack == null ? "" : stack); if (Object.prototype.hasOwnProperty.call(NSMEMO, k)) return NSMEMO[k]; if (++NSN > 500) { NSMEMO = {}; NSN = 0; } return (NSMEMO[k] = normStack0(k)); }
	function normStack0(stack) {
		var raw = String(stack == null ? "" : stack), parts = [], q = false, cur = "", gen = true;
		for (var i = 0; i < raw.length; i++) { var c = raw[i]; if (c === "'" || c === '"') gen = false; if (c === ",") { parts.push([cur, gen]); cur = ""; gen = true; continue; } cur += c; }
		parts.push([cur, gen]);
		var names = splitStack(raw), toks = names.map(function (n, k) { var g = parts[k] ? parts[k][1] : true; return famToken(n, g); }).filter(Boolean);
		var seen = {}; toks = toks.filter(function (t) { var k = t.toLowerCase(); if (seen[k]) return false; seen[k] = 1; return true; });
		return toks.length ? toks.join(", ") : "sans-serif";
	}
	/* the canvas / CSS font shorthand for a text: style bits (1 bold, 2 italic), size in px (rounded to 1/100, at least 1) */
	function fontShorthand(bits, size, stack) {
		var sz = +size; if (!isFinite(sz) || sz <= 0) sz = 16; sz = Math.max(1, Math.round(sz * 100) / 100);
		return (bits & 2 ? "italic " : "") + (bits & 1 ? "bold " : "") + sz + "px " + normStack(stack);
	}
	/* a FontFace family name that every browser accepts (Firefox parses it as CSS: "MESpv Press Start 2P" threw there, so previews failed) */
	function safeFamily(prefix, name) { var h = 0, s = String(name || ""); for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; var l = s.replace(/[^A-Za-z]+/g, ""); return (prefix || "MES") + (l || "Font") + "x" + h.toString(36).replace(/[0-9]/g, function (d) { return "abcdefghij"[+d]; }); }
	function uniqChars(s) { var seen = {}, o = ""; Array.from(String(s)).forEach(function (c) { if (!seen[c]) { seen[c] = 1; o += c; } }); return o; }
	/* the first font file url in a Google Fonts CSS answer */
	function firstFontUrl(css) { var m = /url\((['"]?)(https:\/\/[^)'"]+)\1\)/.exec(String(css || "")); return m ? m[2] : null; }
	/* most recently used first, no duplicates, at most n */
	function pushRecent(arr, v, n) { var a = (arr || []).filter(function (x) { return x !== v; }); a.unshift(v); return a.slice(0, n || 10); }

	var api = { CATS: CATS, GENERIC: GENERIC, LOCAL: LOCAL, GOOGLE: GOOGLE, SYMBOL: SYMBOL, familyOf: familyOf, quote: quote, stack: stack, googleCat: googleCat, guessCat: guessCat, filter: filter, sortFonts: sortFonts, letterOf: letterOf, googleUrls: googleUrls, uniqChars: uniqChars, firstFontUrl: firstFontUrl, pushRecent: pushRecent, splitStack: splitStack, normStack: normStack, fontShorthand: fontShorthand, safeFamily: safeFamily };
	if (typeof module !== "undefined" && module.exports) module.exports = api;
	if (root) root.MESFontCat = api;
})(typeof window !== "undefined" ? window : null);

/* MES Photo Editor round 8 -- the font picker (PE.fontButton): a button showing the font in its own face; it opens a searchable list where every font
 * is drawn in itself. Sources: the basic stacks (PE.FONTS), fonts found on this computer (a canvas width probe of ~290 common Windows / Mac / Linux /
 * Office names, so Firefox and Opera users get theirs too; plus queryLocalFonts() in Chrome / Edge behind the "Show all fonts on my computer"
 * button), fonts loaded from a file, and ~530 Google Fonts families. A Google family is fetched only when its row scrolls into view (a tiny preview
 * with just the letters of its name, under a private alias so it never shadows the real font) or when it is picked (the whole family, bold and
 * italic when it has them). Text layers re-render when their font finishes loading; projects keep the family name (PE.ensureFonts on load / undo). */
(function () {
	"use strict";
	var PE = window.PE, F = window.MESFontCat; if (!PE || !F) return;
	var KEY = "mes-photo-editor:v1";
	function sget() { try { return JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { return {}; } }
	function sset(o) { try { var c = sget(); for (var k in o) c[k] = o[k]; localStorage.setItem(KEY, JSON.stringify(c)); } catch (e) {} }
	function el(t, c, h) { var e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; }
	function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }

	/* ---------- which fonts exist ---------- */
	var fonts = null, byName = {};
	function add(name, cat, src, value) { var k = name.toLowerCase(); if (byName[k]) return byName[k]; var f = { name: name, cat: cat, src: src, value: value || F.stack(name, cat) }; byName[k] = f; fonts.push(f); return f; }
	var mctx = null, SAMPLE = "mmmmmmmmmmlli0OoWw@#", BASES = ["monospace", "sans-serif", "serif"], baseW = null;
	function width(f) { mctx.font = f; return mctx.measureText(SAMPLE).width; }
	function installed(name) { if (!mctx) { mctx = document.createElement("canvas").getContext("2d"); baseW = BASES.map(function (b) { return width("72px " + b); }); } for (var i = 0; i < BASES.length; i++) if (Math.abs(width("72px " + F.quote(name) + ", " + BASES[i]) - baseW[i]) > 0.01) return true; return false; }
	function build() {
		if (fonts) return; fonts = [];
		(PE.FONTS || []).forEach(function (x) { var nm = x[1].replace(/ \(yours\)$/, ""), cat = /mono|courier/i.test(x[0]) ? "mono" : /cursive/i.test(x[0]) ? "hand" : /serif/.test(x[0]) && !/sans-serif/.test(x[0]) ? "serif" : /impact/i.test(x[0]) ? "display" : "sans"; add(nm, cat, / \(yours\)$/.test(x[1]) ? "file" : "basic", x[0]); });
		F.LOCAL.forEach(function (x) { if (installed(x[0])) add(x[0], x[1], "local"); });
		(sget().lfonts || []).forEach(function (n) { if (typeof n === "string" && n) add(n, F.guessCat(n), "local"); });
		F.GOOGLE.forEach(function (x) { add(x[0], x[1], "google"); });
	}
	PE.fontList = function () { build(); return fonts; };
	/* try a typed name (and its usual Windows / Mac endings) on this computer; a hit is added to the list and remembered */
	function localByName(q) {
		build(); var base = q.replace(/\s+/g, " ").trim(), tc = base.replace(/\b\w/g, function (c) { return c.toUpperCase(); }), tries = [];
		[tc, base].forEach(function (b) { tries.push(b, b + " Rg", b + " Regular", b + " Std", b + " Pro", b + " MT"); });
		for (var i = 0; i < tries.length; i++) {
			var n = tries[i], had = byName[n.toLowerCase()]; if (had && had.src !== "google") return null;
			if (installed(n)) { var f = had || add(n, F.guessCat(n), "local"); if (had) { had.src = "local"; had.pv = null; } var l = sget().lfonts || []; if (l.indexOf(n) < 0) { l.push(n); sset({ lfonts: l.slice(-3000) }); } return f; }
		}
		return null;
	}
	PE.on("fonts", function () { if (!fonts) return; (PE.FONTS || []).forEach(function (x) { if (/ \(yours\)$/.test(x[1])) { var f = add(x[1].replace(/ \(yours\)$/, ""), "sans", "file", x[0]); f.src = "file"; f.value = x[0]; } }); });
	/* Chrome / Edge: every font on the computer (asks for permission once); the names are kept in this browser so the list is there next time */
	var askedAll = false;   // once per page load (after the first allow the browser does not ask again), so fonts installed later are found too
	function queryLocal() {
		if (!window.queryLocalFonts) { PE.toast("This browser can't list every font. Fonts it can find on your computer are already in the list."); return Promise.resolve(0); }
		return window.queryLocalFonts().then(function (fd) {
			build(); var seen = {}, names = []; fd.forEach(function (d) { if (d.family && !seen[d.family]) { seen[d.family] = 1; names.push(d.family); } });
			var n0 = fonts.length; names.forEach(function (n) { var f = byName[n.toLowerCase()]; if (f && f.src === "google") { f.src = "local"; f.pv = null; } else add(n, F.guessCat(n), "local"); }); sset({ lfonts: names.slice(0, 3000), lfAll: 1 }); askedAll = true;
			PE.toast(names.length + " fonts on this computer" + (fonts.length > n0 ? " (" + (fonts.length - n0) + " new in the list)" : "")); return names.length;
		}).catch(function (x) { PE.toast(x && x.name === "NotAllowedError" ? "The browser did not allow it (you can allow fonts in the site settings)" : "Could not read the fonts: " + (x && x.message || x)); return 0; });
	}

	/* ---------- Google Fonts: previews and the real thing ---------- */
	var PV_ABC = "AaBbCcDdEeFfGgHhIiJjKkLlMmNnOoPpQqRrSsTtUuVvWwXxYyZz0123456789 .,:;!?'&-";   // a preview has the letters of a typed sample too
	var pvQ = [], pvBusy = 0, loaded = {}, loading = {};
	function pvAlias(f) { return F.safeFamily("MESpv", f.name); }   // round 10: no spaces / digits (Firefox parses a FontFace family as CSS and threw on "MESpv Press Start 2P")
	/* round 9: every row that shows a font is repainted when its preview arrives (the list may have been rebuilt meanwhile: search, chips), the rows
	 * on screen jump the queue (urgent = true puts them first), and a failed preview is tried once more before the row is marked */
	function previewFont(f, cb, urgent) {
		if (f.src !== "google" || f.pv === "ok" || f.pv === "bad" || loaded[f.name.toLowerCase()]) { cb && cb(); return; }
		if (f.pv === "q") { if (urgent) { var j = -1; for (var i = 0; i < pvQ.length; i++) if (pvQ[i].f === f) { j = i; break; } if (j > 0) pvQ.unshift(pvQ.splice(j, 1)[0]); } return; }
		f.pv = "q"; var job = { f: f, cb: cb }; if (urgent) pvQ.unshift(job); else pvQ.push(job); pump();
	}
	function pump() {
		while (pvBusy < 6 && pvQ.length) (function (job) {
			pvBusy++; var f = job.f, done = function (ok) { pvBusy--; if (!ok && !f.retry) { f.retry = 1; f.pv = "q"; pvQ.push(job); pump(); return; } f.pv = ok ? "ok" : "bad"; if (job.cb) job.cb(); if (pop && pop.repaint) pop.repaint(f); pump(); };
			fetch(F.googleUrls(f.name, f.name + PV_ABC)[0]).then(function (r) { if (!r.ok) throw new Error(r.status); return r.text(); }).then(function (css) {
				var u = F.firstFontUrl(css); if (!u || !window.FontFace) throw new Error("no font"); var ff = new FontFace(pvAlias(f), "url(" + u + ")"); return ff.load().then(function () { document.fonts.add(ff); done(true); });
			}).catch(function () { done(false); });
		})(pvQ.shift());
	}
	/* load a Google family for real (bold / italic too when the family has them); resolves true when it can be drawn */
	PE.loadGoogleFont = function (name) {
		var k = String(name).toLowerCase(); if (loaded[k]) return Promise.resolve(true); if (loading[k]) return loading[k];
		var urls = F.googleUrls(name), i = 0;
		function next() {
			if (i >= urls.length) return Promise.resolve(false); var u = urls[i++];
			return fetch(u).then(function (r) { if (!r.ok) return next(); return r.text().then(function (css) {
				var st = el("style"); st.setAttribute("data-gfont", name); st.textContent = css; document.head.appendChild(st);
				var q = F.quote(name); return Promise.all(["16px " + q, "bold 16px " + q, "italic 16px " + q].map(function (s) { return document.fonts.load(s).catch(function () {}); })).then(function () { return true; });
			}); }).catch(function () { return next(); });
		}
		var cap = new Promise(function (res) { setTimeout(function () { res(false); }, 12000); });   // round 12: a load that hangs counts as failed
		loading[k] = Promise.race([next(), cap]).then(function (ok) { delete loading[k]; if (PE.fontFailed) PE.fontFailed(name, !ok); if (PE.fontForget) PE.fontForget(); if (ok) { loaded[k] = true; } rerender(name); return ok; }); return loading[k];   // round 11: a failed load lets held texts fall back (P.textHold)
	};
	/* a font finished loading: every text layer that uses it is drawn again (no undo step: the text itself did not change) */
	function rerender(name) {
		if (!PE.doc || !PE.renderText) return; var k = name.toLowerCase(), any = false;
		PE.doc.layers.forEach(function (L) { if (L.type === "text" && L.text && F.familyOf(L.text.font).toLowerCase() === k) { L._lay = null; PE.renderText(L); L.rev++; any = true; } });
		if (any) { PE.invalidate(); PE.emit("layers"); }
		document.querySelectorAll(".pe-fbtn").forEach(function (b) { if (b.dataset.fam && b.dataset.fam.toLowerCase() === k) b.style.fontFamily = F.quote(name) + ", sans-serif"; });
	}
	/* round 10: a catch-all for fonts that arrive late (Firefox loads a bold / italic face only when it is first drawn; a project opened before its
	 * fonts): whenever the browser finishes loading font faces, every text layer using one of those families is measured and drawn again */
	if (document.fonts && document.fonts.addEventListener) {
		var lateFams = {}, lateT = 0;
		document.fonts.addEventListener("loadingdone", function (ev) {
			(ev.fontfaces || []).forEach(function (ff) { var n = String(ff.family || "").replace(/^['"]|['"]$/g, "").toLowerCase(); if (n && n.indexOf("mespv") !== 0) lateFams[n] = 1; });
			clearTimeout(lateT); lateT = setTimeout(function () { var fams = lateFams; lateFams = {}; if (!PE.doc || !PE.renderText) return; var any = false;
				PE.doc.layers.forEach(function (L) { if (L.type === "text" && L.text && fams[F.familyOf(L.text.font).toLowerCase()]) { L._lay = null; PE.renderText(L); L.rev++; any = true; } });
				if (any) { PE.invalidate(); PE.invalidateOverlay && PE.invalidateOverlay(); } }, 30);
		});
	}
	/* make sure every Google font used by the text layers is loaded (after opening a project, undo, paste...) */
	var ensureWarned = false;
	PE.ensureFonts = function () {
		if (!PE.doc) return; var seen = {};
		var fileGone = 0; PE.doc.layers.forEach(function (L) { if (L.type === "text" && L.text && /^MESfile/.test(F.familyOf(L.text.font)) && document.fonts && !document.fonts.check("12px " + F.normStack(L.text.font).split(",")[0])) fileGone++; });
		if (fileGone && !ensureWarned) { ensureWarned = true; PE.toast("A text uses a font file you loaded earlier: load the same file again (Text tool → Load font file…) to see it; until then a similar font is shown"); }
		if (PE.opt && PE.opt.text) { var dn = F.familyOf(PE.opt.text.font); if (F.googleCat(dn) && !loaded[dn.toLowerCase()] && !loading[dn.toLowerCase()] && !installed(dn)) PE.loadGoogleFont(dn); }
		PE.doc.layers.forEach(function (L) { if (L.type !== "text" || !L.text) return; var n = F.familyOf(L.text.font), k = n.toLowerCase(); if (seen[k] || loaded[k] || loading[k] || !F.googleCat(n)) return; seen[k] = 1; if (installed(n)) { loaded[k] = true; return; } PE.loadGoogleFont(n); });
	};
	var ensT = 0; PE.on("layers", function () { clearTimeout(ensT); ensT = setTimeout(PE.ensureFonts, 50); });

	function recent() { var r = sget().frecent; return Array.isArray(r) ? r.filter(function (x) { return typeof x === "string"; }) : []; }
	function faceOf(f) { if (f.src === "google" && !loaded[f.name.toLowerCase()]) return f.pv === "ok" ? "'" + pvAlias(f) + "', sans-serif" : null; return f.value; }

	/* ---------- the button in the option bar ---------- */
	PE.fontButton = function (value, onPick, opt) {
		build(); var fam = F.familyOf(value), f = byName[fam.toLowerCase()];
		if (!f) for (var fi = 0; fi < fonts.length; fi++) if (fonts[fi].value === value) { f = fonts[fi]; break; }   // a font file of your own: shown by its file name, not the internal family
		if (f) fam = f.name; else if (/^MESfile/.test(fam)) { var nm2 = F.splitStack(value)[1]; fam = (nm2 && !/^(sans-serif|serif|cursive|monospace)$/.test(nm2) ? nm2 : "Your font") + " (font file: load it again)"; }
		var b = el("button", "pe-fbtn"); b.type = "button"; b.dataset.noico = "1"; b.dataset.fam = fam; b.setAttribute("aria-haspopup", "listbox"); b.title = "Font: " + fam + " (click for the list: search, preview, " + fonts.length + " fonts)";
		b.innerHTML = '<span class="pe-fbtn-n"></span><span class="pe-fbtn-a" aria-hidden="true">▾</span>'; b.firstChild.textContent = fam;
		var setFace = function () { var face = f ? faceOf(f) : value; b.firstChild.style.fontFamily = face || "inherit"; };
		if (f && f.src === "google" && !loaded[f.name.toLowerCase()]) { previewFont(f, setFace); if (PE.doc) PE.loadGoogleFont(f.name); } setFace();
		b.addEventListener("mousedown", function (e) { e.preventDefault(); });
		b.addEventListener("click", function (e) { e.preventDefault(); openPicker(b, value, onPick, opt); });
		return b;
	};

	/* ---------- the list ---------- */
	var pop = null;
	function closePicker() { if (!pop) return; if (pop.unpv) pop.unpv(); pop.el.remove(); document.removeEventListener("pointerdown", pop.out, true); var b = pop.btn; pop = null; if (b && b.isConnected) b.focus({ preventScroll: true }); }
	PE.fontPickerClose = closePicker;
	function openPicker(btn, value, onPick, opt) {
		if (pop) { var same = pop.btn === btn; closePicker(); if (same) return; }
		build(); var ui = sget().fpick || {}, st = { q: "", cat: ui.cat || "all", src: ui.src || "all", hi: 0, list: [], g: ui.g !== false, sort: ui.sort2 === undefined ? "azl" : /^(azl|za|kind)?$/.test(ui.sort2) ? ui.sort2 : "azl", hv: ui.hv !== false, hvF: null };
		var e = el("div", "pe-fpop"); e.setAttribute("role", "dialog"); e.setAttribute("aria-label", "Choose a font"); e.dataset.noico = "1";
		e.innerHTML = '<div class="pe-fp-drag" title="Drag to move this window (double-click: put it back under the button)"><span class="pe-fp-grip" aria-hidden="true">⠿</span><span class="pe-fp-t">Fonts</span><button type="button" class="pe-fp-less" title="Show fewer / more filters">Less</button></div><div class="pe-fp-h"><input type="search" class="pe-fp-q" placeholder="Type to search ' + fonts.length + ' fonts by name…" aria-label="Search fonts" autocomplete="off" spellcheck="false"><button type="button" class="pe-fp-x" aria-label="Close" title="Close (Esc)">×</button></div>'
			+ '<div class="pe-fp-ord" role="group" aria-label="Order of the list"><span class="pe-fp-ordl">Order:</span></div><div class="pe-fp-abc" role="group" aria-label="Jump to a letter"></div>'
			+ '<div class="pe-fp-chips pe-fp-cats" role="group" aria-label="Kind of font"></div><div class="pe-fp-chips pe-fp-srcs" role="group" aria-label="Where the font comes from"></div>'
			+ '<div class="pe-fp-sample"><label>Sample <input type="text" class="pe-fp-st" maxlength="40" placeholder="(the font name)" aria-label="Sample text shown in every font"></label></div>'
			+ '<div class="pe-fp-list" role="listbox" tabindex="-1" aria-label="Fonts"></div><div class="pe-fp-f"><span class="pe-fp-n"></span><span class="pe-fp-b"></span></div>';
		(PE.els.root || document.body).appendChild(e);
		var gtl = el("label", "pe-fp-gt"), gt = el("input"); gt.type = "checkbox"; gtl.appendChild(gt); gtl.appendChild(document.createTextNode(" Show Google Fonts")); gtl.title = "Untick to list only the fonts on this computer (Google Fonts are downloaded only when you pick one)"; e.querySelector(".pe-fp-sample").appendChild(gtl);
		gt.addEventListener("change", function () { st.g = gt.checked; st.hi = 0; render(); });
		/* round 13: hovering a font (or moving to it with the arrow keys) draws the selected text in it, like Photopea; nothing is kept until you click it */
		var hvl = el("label", "pe-fp-gt"), hvc = el("input"); hvc.type = "checkbox"; hvc.checked = st.hv; hvl.appendChild(hvc); hvl.appendChild(document.createTextNode(" Preview on my text")); hvl.title = "Hover a font to see the selected text in it. Nothing changes until you click a font; moving off the list puts the text back."; hvl.hidden = !(opt && opt.preview); e.querySelector(".pe-fp-sample").appendChild(hvl);
		hvc.addEventListener("change", function () { st.hv = hvc.checked; if (!st.hv) { st.hvF = null; unpreview(); } sset({ fpick: Object.assign({}, sget().fpick || {}, { hv: st.hv }) }); });
		var pv = null, hvT = 0;
		function pvTarget() { if (!opt || !opt.preview || !st.hv || !PE.doc) return null; var L = PE.active(); return L && L.type === "text" && L.text ? L : null; }
		function unpreview() { clearTimeout(hvT); if (!pv) return; var s = pv, L = s.L; pv = null; if (!PE.doc || PE.doc.layers.indexOf(L) < 0) return;
			var o = JSON.parse(s.text); for (var k in o) L.text[k] = o[k]; L.canvas = s.canvas; L.cx = s.cx; L.cy = s.cy; L._pad = s.pad; L._amw = s.amw; L._drawnFont = s.df; L.mask = s.mask; L.crop = s.crop; L._lay = null; L.rev++; PE.invalidate(); }
		function applyPreview(f) {
			if (!f || st.hvF !== f || !pop) return; if (f.value === value) { unpreview(); return; }
			var L = pv ? pv.L : pvTarget(); if (!L) return; var face = faceOf(f);
			if (!face) { if (f.src === "google" && f.pv !== "bad") previewFont(f, function () { applyPreview(f); }, true); return; }
			if (!pv) pv = { L: L, text: JSON.stringify(L.text), canvas: L.canvas, cx: L.cx, cy: L.cy, pad: L._pad, amw: L._amw, df: L._drawnFont, mask: L.mask, crop: L.crop ? JSON.parse(JSON.stringify(L.crop)) : L.crop };
			if (L.text.font === face) return; L.text.font = face; L._lay = null; if (PE.renderText(L) === false) { unpreview(); return; } PE.invalidate();
		}
		function hoverFont(f) { if (!pvTarget() && !pv) return; st.hvF = f; clearTimeout(hvT); hvT = setTimeout(function () { applyPreview(f); }, 50); }
		/* the order is a row of big buttons right under the search box (an older subscriber could not find A to Z in the old drop-down), A to Z by default:
		 * the fonts already on the computer first, then Google Fonts; the letter strip below jumps to a letter (click it again for the same letter among the Google Fonts) */
		var ordEl = e.querySelector(".pe-fp-ord"), abcEl = e.querySelector(".pe-fp-abc"), ORDS = [["azl", "A → Z", "By name, A to Z (the fonts on your computer first, then Google Fonts)"], ["za", "Z → A", "By name, Z to A"], ["", "Suggested", "Fonts that need no download first; while you type, the best matches first"], ["kind", "By kind", "Sans-serif, serif, display, handwriting, monospace; A to Z in each"]];
		ORDS.forEach(function (o) { var b = el("button", null, esc(o[1])); b.type = "button"; b.dataset.v = o[0]; b.title = o[2]; ordEl.appendChild(b); });
		ordEl.addEventListener("click", function (ev) { var b = ev.target.closest("button"); if (!b) return; st.sort = b.dataset.v; st.hi = 0; render(); });
		"ABCDEFGHIJKLMNOPQRSTUVWXYZ#".split("").forEach(function (L) { var b = el("button", null, L); b.type = "button"; b.dataset.l = L; b.title = L === "#" ? "Fonts whose name starts with a number or symbol" : "Jump to fonts starting with " + L; abcEl.appendChild(b); });
		var lastL = "", lastN = 0;
		abcEl.addEventListener("click", function (ev) { var b = ev.target.closest("button"); if (!b || b.disabled) return; var L = b.dataset.l;
			if (st.sort !== "azl" && st.sort !== "za") { st.sort = "azl"; render(); }
			var starts = []; st.list.forEach(function (f, i) { if (F.letterOf(f.name) === L && (i === 0 || F.letterOf(st.list[i - 1].name) !== L)) starts.push(i); }); if (!starts.length) return;
			lastN = L === lastL ? (lastN + 1) % starts.length : 0; lastL = L; st.hi = starts[lastN]; hilite(false);
			var r = document.getElementById("pe-fr-" + st.hi); if (r) { var dv = listEl.querySelector(".pe-fp-div"), off = dv && r._f.src === "google" ? dv.offsetHeight : 0; listEl.scrollTop += r.getBoundingClientRect().top - listEl.getBoundingClientRect().top - off; setTimeout(scanVisible, 0); }
			if (starts.length > 1) PE.toast(L + ": " + (lastN === 0 ? "fonts on your computer. Click " + L + " again for the Google Fonts" : "Google Fonts. Click " + L + " again for the fonts on your computer")); });
		var q = e.querySelector(".pe-fp-q"), listEl = e.querySelector(".pe-fp-list"), cnt = e.querySelector(".pe-fp-n"), sampleIn = e.querySelector(".pe-fp-st");
		sampleIn.value = ui.sample || "";
		var cats = e.querySelector(".pe-fp-cats"), srcs = e.querySelector(".pe-fp-srcs");
		F.CATS.forEach(function (c) { var b = el("button", null, esc(c[1])); b.type = "button"; b.dataset.v = c[0]; cats.appendChild(b); });
		[["all", "All"], ["recent", "Recent"], ["local", "On this computer"], ["google", "Google Fonts"]].forEach(function (c) { var b = el("button", null, esc(c[1])); b.type = "button"; b.dataset.v = c[0]; srcs.appendChild(b); });
		var fb = e.querySelector(".pe-fp-b");
		if (window.queryLocalFonts) { var lb = el("button", "pe-btn pe-btn--sm", "Show all fonts on my computer"); lb.type = "button"; lb.title = "Chrome and Edge can list every installed font (the browser asks once)"; lb.addEventListener("click", function () { queryLocal().then(function () { st.src = "local"; render(true); }); }); fb.appendChild(lb); }
		var ff = el("button", "pe-btn pe-btn--sm", "Load a font file…"); ff.type = "button"; ff.title = "Use a .ttf, .otf or .woff file from your computer"; ff.addEventListener("click", function () { closePicker(); PE.pickFontFile && PE.pickFontFile(); }); fb.appendChild(ff);
		// previews only for the rows on screen (and a few around them): measured on render and while scrolling (no IntersectionObserver: it does not run in some background tabs)
		var io = null, scT = 0;
		function scanVisible() { var lr = listEl.getBoundingClientRect(), top = lr.top - 200, bot = lr.bottom + 200, kids = listEl.children, lo = 0, hi = kids.length - 1;
			while (lo < hi) { var mid = (lo + hi) >> 1; if (kids[mid].getBoundingClientRect().bottom < top) lo = mid + 1; else hi = mid; }
			var vis = []; for (var i = lo; i < kids.length; i++) { var r = kids[i], b = r.getBoundingClientRect(); if (b.top > bot) break; if (r._f && r._f.src === "google" && (!r._f.pv || r._f.pv === "q")) vis.push(r._f); }
			for (var k = vis.length - 1; k >= 0; k--) previewFont(vis[k], null, true); }   // in reverse, so the top row ends up first in the queue
		listEl.addEventListener("scroll", function () { clearTimeout(scT); scT = setTimeout(scanVisible, 60); });
		function paintRow(r) { var face = faceOf(r._f); r.firstChild.style.fontFamily = face || "inherit"; r.classList.toggle("is-wait", !face && r._f.pv !== "bad"); r.classList.toggle("is-bad", r._f.pv === "bad"); }
		function pick(f) {
			sset({ frecent: F.pushRecent(recent(), f.value, 12) }); closePicker(); onPick(f.value);
			if (f.src === "google" && !loaded[f.name.toLowerCase()]) { PE.toast("Loading " + f.name + " from Google Fonts…"); PE.loadGoogleFont(f.name).then(function (ok) { if (!ok) PE.toast("Could not load " + f.name + " (offline?): a similar font is used for now"); }); }
		}
		function render(keepScroll) {
			Array.prototype.forEach.call(cats.children, function (b) { b.setAttribute("aria-pressed", b.dataset.v === st.cat ? "true" : "false"); });
			Array.prototype.forEach.call(srcs.children, function (b) { b.setAttribute("aria-pressed", b.dataset.v === st.src ? "true" : "false"); });
			Array.prototype.forEach.call(ordEl.querySelectorAll("button"), function (b) { b.setAttribute("aria-pressed", b.dataset.v === st.sort ? "true" : "false"); });
			st.list = F.sortFonts(F.filter(fonts, st.q, st.cat, st.src, recent(), { google: st.g }), st.sort); listEl.innerHTML = ""; if (!keepScroll) listEl.scrollTop = 0;
			gt.checked = st.g; gtl.hidden = st.src === "google" || st.src === "recent";
			var cur = F.familyOf(value).toLowerCase(), sample = sampleIn.value.trim(), frag = document.createDocumentFragment();
			var divDone = false;
			st.list.forEach(function (f, i) {
				if (!divDone && f.src === "google" && st.src === "all" && (!st.sort || st.sort === "src" || st.sort === "azl") && i > 0) { divDone = true; var dv = el("div", "pe-fp-div"); dv.setAttribute("role", "presentation"); dv.textContent = "Google Fonts (downloaded only when you pick one)"; frag.appendChild(dv); }
				var r = el("div", "pe-frow" + (f.name.toLowerCase() === cur ? " is-cur" : "")); r.setAttribute("role", "option"); r.id = "pe-fr-" + i; r._f = f; r.dataset.i = i;
				var nm = el("span", "pe-frow-s"); nm.textContent = sample || f.name; r.appendChild(nm);
				var meta = el("span", "pe-frow-m"); meta.textContent = (sample ? f.name + " · " : "") + (f.src === "google" ? "Google" : f.src === "file" ? "your file" : f.src === "basic" ? "basic" : "this computer"); r.appendChild(meta);
				r.title = f.name + (f.src === "google" ? " (Google Fonts: loaded when you pick it)" : ""); paintRow(r); frag.appendChild(r);
			});
			listEl.appendChild(frag);
			/* a font that is installed but not on our list of common names (Firefox / Opera have no way to list every font): the name typed in the
			   search box is tried on the computer itself, also with the endings Windows often adds ("Nasalization" is installed as "Nasalization Rg") */
			var qq = st.q.trim(), found = qq.length >= 3 && !byName[qq.toLowerCase()] ? localByName(qq) : null;
			/* found: show it whatever kind / source filter is on (its kind is only a guess from the name, so "Display" could hide it) */
			if (found) { st.cat = "all"; if (st.src === "google" || st.src === "recent") st.src = "all"; render(keepScroll); PE.toast("Found " + found.name + " on your computer: it is in the list now."); return; }
			var hiddenHere = qq.length >= 3 ? F.filter(fonts, st.q, "all", "all", recent(), { google: false }).filter(function (f) { return st.list.indexOf(f) < 0; }) : [];
			if (hiddenHere.length && !st.list.some(function (f) { return f.src !== "google"; })) {
				var hh = el("button", "pe-fp-none pe-fp-hint pe-fp-more"); hh.type = "button";
				hh.innerHTML = "On your computer, but hidden by the filters: <b>" + esc(hiddenHere.slice(0, 4).map(function (f) { return f.name; }).join(", ")) + "</b>" + (hiddenHere.length > 4 ? " and " + (hiddenHere.length - 4) + " more" : "") + ". Click to show them.";
				hh.addEventListener("click", function () { st.cat = "all"; st.src = "all"; st.hi = 0; render(); });
				listEl.insertBefore(hh, listEl.firstChild);
			} else if (qq.length >= 3 && !st.list.some(function (f) { return f.src !== "google"; }) && window.queryLocalFonts && !askedAll) {
				/* Chrome / Edge / Brave / Opera can list every installed font (the browser asks once): a search with nothing on this computer
				   asks for that list by itself, so part of a name ("nasa") also finds it. Typing counts as the click the browser needs. */
				askedAll = true; var wt = el("div", "pe-fp-none pe-fp-hint"); wt.textContent = "Looking through all the fonts on your computer… (your browser may ask to allow it)"; listEl.insertBefore(wt, listEl.firstChild);
				queryLocal().then(function () { if (pop) render(true); });
			} else if (qq.length >= 3 && !st.list.some(function (f) { return f.src !== "google"; })) {
				var hn = el("div", "pe-fp-none pe-fp-hint");
				hn.innerHTML = "<b>" + esc(qq) + "</b> was not found on this computer. Type the font's <b>whole</b> name (a browser can only check full names), as Windows or your Mac shows it (Windows: Settings › Fonts; some names have an extra word, like “Rg”). A font file you only downloaded is not installed yet: double-click it and press <b>Install</b>, then reload this page, or use it straight away with <b>Load a font file…</b>." +
					(window.queryLocalFonts ? " Or press <b>Show all fonts on my computer</b> below." : "") +
					(/firefox/i.test(navigator.userAgent) ? " Firefox hides fonts you installed yourself in private windows and with Strict tracking protection." : "") +
					"";
				listEl.insertBefore(hn, listEl.firstChild);
			}
			/* most people scroll rather than type: say at the top that typing a name also looks for it on this computer */
			if (!qq && st.src !== "google" && st.src !== "recent") { var tip = el("div", "pe-fp-tip"); tip.setAttribute("role", "presentation"); tip.textContent = "Font missing? Type its name in the search box above: it is looked for on your computer too."; listEl.insertBefore(tip, listEl.firstChild); }
			if (!st.list.length && !listEl.querySelector(".pe-fp-hint")) listEl.innerHTML = '<div class="pe-fp-none">No font matches. Try another word or "All".</div>';
			var has = {}; st.list.forEach(function (f) { has[F.letterOf(f.name)] = 1; }); Array.prototype.forEach.call(abcEl.children, function (b) { b.disabled = !has[b.dataset.l]; }); lastL = "";
			cnt.textContent = st.list.length + (st.list.length === 1 ? " font" : " fonts"); st.hi = Math.max(0, Math.min(st.hi, st.list.length - 1)); hilite(false);
			sset({ fpick: { cat: st.cat, src: st.src, sample: sampleIn.value.trim(), g: st.g, sort2: st.sort, hv: st.hv } }); setTimeout(scanVisible, 0);
		}
		function hilite(scroll) { Array.prototype.forEach.call(listEl.querySelectorAll(".is-hi"), function (r) { r.classList.remove("is-hi"); r.setAttribute("aria-selected", "false"); }); var r = document.getElementById("pe-fr-" + st.hi); if (r && r._f) { r.classList.add("is-hi"); r.setAttribute("aria-selected", "true"); listEl.setAttribute("aria-activedescendant", r.id); if (scroll) { var lb = listEl.getBoundingClientRect(), rb = r.getBoundingClientRect(); if (rb.top < lb.top) listEl.scrollTop -= lb.top - rb.top; else if (rb.bottom > lb.bottom) listEl.scrollTop += rb.bottom - lb.bottom; } e.scrollTop = 0; } }
		cats.addEventListener("click", function (ev) { var b = ev.target.closest("button"); if (!b) return; st.cat = b.dataset.v; st.hi = 0; render(); q.focus(); });
		srcs.addEventListener("click", function (ev) { var b = ev.target.closest("button"); if (!b) return; st.src = b.dataset.v; st.hi = 0; render(); q.focus(); });
		var qt = 0; q.addEventListener("input", function () { clearTimeout(qt); qt = setTimeout(function () { st.q = q.value; st.hi = 0; render(); }, 60); });
		var stt = 0; sampleIn.addEventListener("input", function () { clearTimeout(stt); stt = setTimeout(function () { render(true); }, 150); });
		listEl.addEventListener("click", function (ev) { var r = ev.target.closest(".pe-frow"); if (r && r._f) pick(r._f); });
		listEl.addEventListener("pointerover", function (ev) { if (ev.pointerType === "touch") return; var r = ev.target.closest(".pe-frow"); if (r && r._f) hoverFont(r._f); });
		listEl.addEventListener("pointerleave", function (ev) { if (ev.pointerType === "touch") return; st.hvF = null; unpreview(); });
		e.addEventListener("keydown", function (ev) {
			ev.stopPropagation(); var n = st.list.length;
			if (ev.key === "Escape") { ev.preventDefault(); closePicker(); }
			else if (ev.key === "ArrowDown" || ev.key === "ArrowUp") { ev.preventDefault(); if (n) { st.hi = (st.hi + (ev.key === "ArrowDown" ? 1 : -1) + n) % n; hilite(true); hoverFont(st.list[st.hi]); } }
			else if (ev.key === "PageDown" || ev.key === "PageUp") { ev.preventDefault(); if (n) { st.hi = Math.max(0, Math.min(n - 1, st.hi + (ev.key === "PageDown" ? 10 : -10))); hilite(true); hoverFont(st.list[st.hi]); } }
			else if (ev.key === "Enter" && ev.target !== sampleIn) { ev.preventDefault(); if (st.list[st.hi]) pick(st.list[st.hi]); }
		});
		e.querySelector(".pe-fp-x").addEventListener("click", closePicker);
		var out = function (ev) { if (!pop || ev.target.closest(".pe-fpop") || ev.target.closest(".pe-fbtn") === btn) return; closePicker(); };
		document.addEventListener("pointerdown", out, true);
		pop = { el: e, btn: btn, io: io, out: out, unpv: function () { st.hvF = null; unpreview(); }, repaint: function (f) { Array.prototype.forEach.call(listEl.children, function (r) { if (r._f === f) paintRow(r); }); if (st.hvF === f) applyPreview(f); } };
		// place it under the button (fixed, so it works in Full window and full screen too); on a phone it fills the width
		var r = btn.getBoundingClientRect(), w = Math.min(340, window.innerWidth - 16), h = Math.min(580, window.innerHeight - 16);
		e.style.width = w + "px"; e.style.maxHeight = h + "px"; var x = Math.max(8, Math.min(r.left, window.innerWidth - w - 8)), y = r.bottom + 4; if (y + 420 > window.innerHeight) y = Math.max(8, window.innerHeight - h - 8);
		e.style.left = x + "px"; e.style.top = y + "px"; e.style.maxHeight = Math.min(h, window.innerHeight - y - 8) + "px";
		// move / resize (round 12: it covered most of the picture and could not be moved). Position and size are remembered (fpos, viewport px).
		var pos = sget().fpos || null, keep = function () { var b = e.getBoundingClientRect(); sset({ fpos: { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height), less: e.classList.contains("is-less") } }); };
		var fit = function (x, y, w2, h2) { var W = window.innerWidth, H = window.innerHeight; w2 = Math.max(240, Math.min(w2, W - 8)); h2 = Math.max(220, Math.min(h2, H - 8)); x = Math.max(4 - w2 + 80, Math.min(x, W - 80)); y = Math.max(4, Math.min(y, H - 40)); e.style.left = x + "px"; e.style.top = y + "px"; e.style.width = w2 + "px"; e.style.height = h2 + "px"; e.style.maxHeight = "none"; };
		if (pos && pos.w) fit(pos.x, pos.y, pos.w, pos.h);
		if (pos && pos.less) e.classList.add("is-less");
		var lessB = e.querySelector(".pe-fp-less"), setLess = function () { lessB.textContent = e.classList.contains("is-less") ? "More" : "Less"; }; setLess();
		lessB.addEventListener("click", function () { e.classList.toggle("is-less"); setLess(); keep(); });
		var drag = function (handle, resize) {
			handle.addEventListener("pointerdown", function (ev) { if (ev.button || ev.target.closest("button")) return; ev.preventDefault(); var b = e.getBoundingClientRect(), x0 = ev.clientX, y0 = ev.clientY; try { handle.setPointerCapture(ev.pointerId); } catch (_) {}
				var mv = function (m) { var dx = m.clientX - x0, dy = m.clientY - y0; if (resize) fit(b.left, b.top, b.width + dx, b.height + dy); else fit(b.left + dx, b.top + dy, b.width, b.height); };
				var up = function () { handle.removeEventListener("pointermove", mv); handle.removeEventListener("pointerup", up); handle.removeEventListener("pointercancel", up); keep(); };
				handle.addEventListener("pointermove", mv); handle.addEventListener("pointerup", up); handle.addEventListener("pointercancel", up); });
		};
		var dh = e.querySelector(".pe-fp-drag"); drag(dh, false);
		dh.addEventListener("dblclick", function () { sset({ fpos: null }); var b = btn.getBoundingClientRect(); e.style.height = ""; fit(Math.max(8, Math.min(b.left, window.innerWidth - 348)), b.bottom + 4, 340, Math.min(580, window.innerHeight - b.bottom - 12)); e.style.height = ""; e.style.maxHeight = Math.min(580, window.innerHeight - b.bottom - 12) + "px"; });
		var rz = el("div", "pe-fp-rz"); rz.title = "Drag to make this window bigger or smaller"; rz.setAttribute("aria-hidden", "true"); e.appendChild(rz); drag(rz, true);
		render(); var ci = st.list.findIndex(function (f) { return f.name.toLowerCase() === F.familyOf(value).toLowerCase(); }); if (ci >= 0) { st.hi = ci; hilite(true); }
		q.focus({ preventScroll: true });
	}
	window.addEventListener("resize", function () { if (!pop) return; var b = pop.el.getBoundingClientRect(); if (b.left > window.innerWidth - 80 || b.top > window.innerHeight - 40) closePicker(); });
	window.addEventListener("scroll", function (e) { if (pop && !(e.target && e.target.closest && e.target.closest(".pe-fpop"))) closePicker(); }, true);   // the page scrolled away from the button
})();

/* MES Photo Editor round 8 -- icons that never depend on an emoji font. Windows 7 (Opera, older Firefox) has no colour emoji font and only a few of
 * the symbol characters the editor used, so its buttons showed empty boxes. Every icon character in the editor's own chrome (tool list, menus, panel
 * buttons, top bar, dialogs, toasts) is swapped for a small inline SVG drawn with the text colour: PE.icon(name) builds one, PE.icoize(node) swaps the
 * characters inside a node, and a MutationObserver keeps doing it as the editor redraws itself. Typed text (inputs, layer names, the font list,
 * anything with data-noico) is never touched. The tool list uses PE.toolIcon(id) directly. */
(function () {
	"use strict";
	var PE = window.PE; if (!PE) return;
	var R = function (x, y, w, h, rx, extra) { return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '"' + (rx ? ' rx="' + rx + '"' : "") + (extra || "") + "/>"; };
	var C = function (cx, cy, r, extra) { return '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '"' + (extra || "") + "/>"; };
	var D = function (d, extra) { return '<path d="' + d + '"' + (extra || "") + "/>"; };
	var FILL = ' fill="currentColor" stroke="none"';
	var ICONS = {
		move: D("M12 2v20M2 12h20M12 2 9 5M12 2l3 3M12 22l-3-3M12 22l3-3M2 12l3-3M2 12l3 3M22 12l-3-3M22 12l-3 3"),
		marquee: R(4, 5, 16, 14, 0, ' stroke-dasharray="3 2.5"'),
		lasso: D("M8 17.5C4.5 16 3 13.5 4.5 10.5 6.5 6.5 14 4.5 18 6.5s2.5 7-3 9c-2 .7-4.5.8-7 .3M8 17.5c-1 1.5-.5 3.5 1.5 4"),
		wand: D("M4 20 15 9M13.5 7.5l3 3M17 3v3M15.5 4.5h3M20 9v2M19 10h2M10 3v2M9 4h2"),
		crop: D("M6 2v16h16M2 6h16v16"),
		layercrop: D("M6 2v16h16M2 6h16v16") + R(9, 9, 6, 6, 0, ' stroke-dasharray="2 1.5"'),
		brush: D("M19.5 3.5l1 1L12 14l-2-2zM10 12c-2.5-.5-4.5 1-4.5 3.5 0 1.2-.8 2.3-2 2.5 2.5 2.5 7 2 8-1 .6-1.8 0-3.5-1.5-5"),
		smudge: D("M9 11V5.5a1.5 1.5 0 0 1 3 0V11M12 10.5a1.5 1.5 0 0 1 3 0V12M15 11.5a1.5 1.5 0 0 1 3 0V14c0 4-2.7 7-6.5 7S5 18 5 14.5V13a1.5 1.5 0 0 1 3 0v.5"),
		eraser: D("M20 20H9l-5-5a1.5 1.5 0 0 1 0-2.1l8.9-8.9a1.5 1.5 0 0 1 2.1 0l5 5a1.5 1.5 0 0 1 0 2.1L12 20M8.5 9.5l6 6"),
		clone: D("M9.5 3h5v5l3 3.5h-11L9.5 8zM5 14.5h14v3H5zM7 21h10"),
		retouch: D("M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z"),
		objerase: R(3, 9, 15, 11, 3) + C(7.5, 13, 0.8, FILL) + C(12, 16, 0.8, FILL) + C(13.5, 12, 0.8, FILL) + D("M19.5 2.5v4M17.5 4.5h4"),
		bucket: D("M5 11.5 12 4.5l7.5 7.5-7 7a1.5 1.5 0 0 1-2.1 0l-5.4-5.4a1.5 1.5 0 0 1 0-2.1zM5 11.5h14.5M20.5 15.5s1.5 2 1.5 3a1.5 1.5 0 0 1-3 0c0-1 1.5-3 1.5-3z"),
		gradient: R(3, 3, 18, 18, 2) + D("M21 3 3 21h16a2 2 0 0 0 2-2z", ' fill="currentColor" stroke="none" opacity=".75"'),
		eyedropper: D("M14.5 4.5l5 5M16 3a2.1 2.1 0 0 1 3 3l-2 2-3-3zM13 6.5l-8 8V19h4.5l8-8M5 19l-2 2"),
		hand: D("M7.5 11.5V6a1.5 1.5 0 0 1 3 0v5M10.5 10.5V4.5a1.5 1.5 0 0 1 3 0v6M13.5 10.5V5.5a1.5 1.5 0 0 1 3 0V12M16.5 9a1.5 1.5 0 0 1 3 0v5c0 4-3 7-7 7-3 0-4.7-1.6-6-4l-2-3.8a1.5 1.5 0 0 1 2.5-1.6l1.5 2"),
		zoom: C(10.5, 10.5, 6.5) + D("M15.5 15.5 21 21"),
		text: D("M5 5h14M12 5v14M9 19h6"),
		equation: D("M18 5H6.5l6 7-6 7H18"),
		shape: R(3, 6, 18, 12, 1.5),
		blurarea: R(3, 5, 18, 14, 1.5) + D("M8 5v14M13 5v14M18 5v14M3 10h18M3 15h18", ' stroke-width="1" opacity=".7"'),
		undo: D("M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11"),
		redo: D("M15 14l5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13"),
		expand: D("M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"),
		shrink: D("M4 14h6v6M20 10h-6V4M10 14l-7 7M14 10l7-7"),
		fullscreen: D("M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"),
		save: D("M5 3h11l4 4v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM8 3v5h7V3M7.5 21v-7h9v7"),
		copy: R(8, 8, 13, 13, 2) + D("M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"),
		link: D("M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"),
		download: D("M12 3v13M6.5 11l5.5 5.5 5.5-5.5M4 21h16"),
		folder: D("M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2h8.5A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"),
		folderopen: D("M3 17.5v-11A1.5 1.5 0 0 1 4.5 5H9l2 2h7a1.5 1.5 0 0 1 1.5 1.5V10M3 17.5 5.6 11h16l-2.6 8H4.5A1.5 1.5 0 0 1 3 17.5z"),
		pencil: D("M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"),
		trash: D("M4 7h16M9.5 7V4h5v3M6 7l1 13h10l1-13M10 11v6M14 11v6"),
		lock: R(5, 11, 14, 10, 2) + D("M8 11V8a4 4 0 0 1 8 0v3"),
		unlock: R(5, 11, 14, 10, 2) + D("M8 11V8a4 4 0 0 1 7.6-1.7"),
		mask: C(12, 12, 9) + D("M12 3a9 9 0 0 1 0 18z", FILL),
		halfleft: C(12, 12, 9) + D("M12 3a9 9 0 0 0 0 18z", FILL),
		swap: D("M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4"),
		gear: C(12, 12, 3) + D("M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"),
		pin: D("M9 3h6l-1 6 4 4H6l4-4zM12 13v8"),
		close: D("M6 6l12 12M18 6 6 18"),
		check: D("M4 12.5 9 17.5 20 6.5"),
		eye: D("M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z") + C(12, 12, 3),
		eyeoff: D("M3 3l18 18M10.6 5.1C11 5 11.5 5 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6C3.7 8.4 2 12 2 12s3.6 7 10 7c1.9 0 3.5-.6 4.9-1.4M9.9 9.9a3 3 0 0 0 4.2 4.2"),
		tall: D("M12 3v18M8 7l4-4 4 4M8 17l4 4 4-4"),
		mergedown: D("M12 4v11M7 10.5l5 5 5-5M5 20h14"),
		square: R(5, 5, 14, 14, 1.5, FILL),
		plus: D("M12 5v14M5 12h14"),
		warn: D("M12 3.5 22 20.5H2zM12 10v5M12 17.8v.4"),
		picture: R(3, 4, 18, 16, 2) + C(8.5, 9.5, 1.8) + D("M21 16l-5-5L5 20"),
		page: D("M6 3h8.5L19 7.5V20a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM14 3v5h5"),
		scissors: C(6, 6, 3) + C(6, 18, 3) + D("M8.1 8.1 20 20M8.1 15.9 20 4"),
		rotl: D("M3 4v6h6M3.5 10A8.5 8.5 0 1 1 6 17"),
		rotr: D("M21 4v6h-6M20.5 10A8.5 8.5 0 1 0 18 17"),
		chevr: D("M9 6l6 6-6 6"), chevd: D("M6 9l6 6 6-6"), chevu: D("M6 15l6-6 6 6"),
		search: C(10.5, 10.5, 6.5) + D("M15.5 15.5 21 21"),
		sparkle: D("M12 3l2 5.5L19.5 10.5 14 12.5 12 18l-2-5.5L4.5 10.5 10 8.5zM19 16v4M17 18h4")
	};
	// character -> icon (VS16 after an emoji is dropped with it)
	var GLYPH = { "▦": "blurarea", "✥": "move", "⬚": "marquee", "➰": "lasso", "✨": "sparkle", "⛶": "fullscreen", "🖌": "brush", "👆": "smudge", "◌": "eraser", "🧽": "objerase", "💧": "retouch", "🪣": "bucket", "◐": "halfleft", "💉": "eyedropper", "✋": "hand", "🔍": "search", "🔎": "search", "▭": "shape",
		"↶": "undo", "↷": "redo", "⤢": "expand", "⤡": "shrink", "💾": "save", "⧉": "copy", "🔗": "link", "⬇": "download", "📥": "download", "📁": "folder", "📂": "folderopen", "✎": "pencil", "✏": "pencil", "🗑": "trash", "🔒": "lock", "🔓": "unlock", "◑": "mask", "⇄": "swap", "⚙": "gear", "📌": "pin",
		"✕": "close", "✖": "close", "✓": "check", "✔": "check", "👁": "eye", "⇕": "tall", "⇩": "mergedown", "■": "square", "＋": "plus", "⚠": "warn", "🖼": "picture", "📄": "page", "✂": "scissors", "↺": "rotl", "⟲": "rotl", "⟳": "rotr", "↻": "rotr", "▸": "chevr", "▶": "chevr", "▾": "chevd", "▼": "chevd", "▲": "chevu" };
	var TOOL = { move: "move", marquee: "marquee", lasso: "lasso", wand: "wand", crop: "crop", layercrop: "layercrop", brush: "brush", smudge: "smudge", eraser: "eraser", clone: "clone", retouch: "retouch", objerase: "objerase", bucket: "bucket", gradient: "gradient", eyedropper: "eyedropper", hand: "hand", zoom: "zoom", text: "text", equation: "equation", shape: "shape", blur: "blurarea" };
	var RE = new RegExp("(" + Object.keys(GLYPH).map(function (g) { return g.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }).join("|") + ")️?", "g");
	PE.icon = function (name, cls) { var b = ICONS[name]; if (!b) return ""; return '<svg class="pe-ico' + (cls ? " " + cls : "") + '" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + b + "</svg>"; };
	PE.toolIcon = function (id, fallback) { var n = TOOL[id]; return n ? PE.icon(n) : '<span class="pe-ico-t">' + PE.esc(fallback || "?") + "</span>"; };
	PE.ICONS = ICONS; PE.ICON_GLYPHS = GLYPH;
	var SKIP = "input,textarea,select,option,script,style,code,svg,[data-noico],[contenteditable],.pe-lname,.pe-rec-n,.pe-rename,.pe-comp-name,.pe-help p";
	function swapText(tn) {
		var s = tn.nodeValue; RE.lastIndex = 0; if (!s || !RE.test(s)) return; var par = tn.parentNode; if (!par || (par.closest && par.closest(SKIP))) return;
		RE.lastIndex = 0; var frag = document.createDocumentFragment(), last = 0, m;
		while ((m = RE.exec(s))) { if (m.index > last) frag.appendChild(document.createTextNode(s.slice(last, m.index))); var t = document.createElement("template"); t.innerHTML = PE.icon(GLYPH[m[1]]); frag.appendChild(t.content.firstChild); last = m.index + m[0].length; }
		if (last < s.length) frag.appendChild(document.createTextNode(s.slice(last)));
		par.replaceChild(frag, tn);
	}
	PE.icoize = function (node) {
		if (!node) return; if (node.nodeType === 3) { swapText(node); return; } if (node.nodeType !== 1 || (node.closest && node.closest(SKIP))) return;
		var w = document.createTreeWalker(node, NodeFilter.SHOW_TEXT, null), list = [], n; while ((n = w.nextNode())) { RE.lastIndex = 0; if (RE.test(n.nodeValue)) list.push(n); } list.forEach(swapText);
	};
	function ours(n) { var e = n.nodeType === 1 ? n : n.parentNode; return !!(e && e.closest && e.closest("#pe, .tu-toast")); }
	var queue = [], sched = false;
	function flush() { sched = false; var q = queue; queue = []; q.forEach(function (n) { if (n.isConnected && ours(n)) PE.icoize(n); }); }
	if (window.MutationObserver) {
		new MutationObserver(function (ms) {
			ms.forEach(function (m) { if (m.type === "characterData") queue.push(m.target); else for (var i = 0; i < m.addedNodes.length; i++) queue.push(m.addedNodes[i]); });
			if (queue.length && !sched) { sched = true; flush(); }   // at once (a mutation callback is already a microtask: no box ever paints; rAF would not run in a background tab)
		}).observe(document.body, { childList: true, subtree: true, characterData: true });
	}
	var root = document.getElementById("pe"); if (root) PE.icoize(root);
	var srch = document.getElementById("pe-search"); if (srch) srch.placeholder = srch.placeholder.replace(/^\S+\s+/, "");
})();

/* MES Photo Editor round 10 -- Quick adjust (Canva-style), Simple mode and the hand-over to the Compressor / Image Converter.
 *
 * Quick adjust: a panel of sliders (Temperature, Tint, Brightness, Contrast, Highlights, Shadows, Whites, Blacks, Vibrance, Saturation) and one-click
 * filters with thumbnails + intensity. The settings live on the layer (L.adj, MESPixel.adjNorm) and are drawn live by PE.adjCanvas (core.js), so they
 * stay editable: change them, reset them, or "Apply to pixels" to bake them in. They travel with history, duplicates and .mesproj files; exports, PSD,
 * XCF and merges include them (they all draw through PE.drawLayer). Before / After (button or the \ key) hides every layer's adjustments.
 *
 * Simple mode (a switch in the top bar, remembered): a Canva-like layout with a big picture, a left rail (Uploads, Sizes, Text, Elements, Draw,
 * Crop, Adjust) and a drawer next to it; the full toolbox and the History panel are hidden. Everything stays the same editor underneath.
 *
 * Hand-over: File -> "Compress this picture" / "Convert this picture" send the flattened picture to mes.fm/compress or /image-converter through
 * MESImg.handoffSend (IndexedDB in this browser, nothing uploaded); those pages send pictures back here with ?handoff=<id>. */
(function () {
	"use strict";
	var PE = window.PE, P = window.MESPixel, I = window.MESImg; if (!PE || !P || !P.quickAdjust) return;
	var el = PE.el, esc = PE.esc, $ = function (id) { return document.getElementById(id); };
	var KEY = "mes-photo-editor:v1";
	function sget() { try { return JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { return {}; } }
	function sset(o) { try { var c = sget(); for (var k in o) c[k] = o[k]; localStorage.setItem(KEY, JSON.stringify(c)); } catch (e) {} }

	/* ---------- the panel ---------- */
	var SLIDERS = [
		["White balance", [["temp", "Temperature", "Cooler (blue) to warmer (yellow / orange). Fixes a picture that looks too blue or too yellow.", "pe-adj-r--temp"], ["tint", "Tint", "Green to magenta. Fixes a green cast from shop or office lights.", "pe-adj-r--tint"]]],
		["Light", [["bright", "Brightness", "Lighter or darker overall; pure black and pure white stay as they are."], ["contrast", "Contrast", "More: darks darker and lights lighter (punchier). Less: flatter, softer."], ["hi", "Highlights", "Only the light parts: pull them down to bring back a bright sky or a shiny face."], ["sh", "Shadows", "Only the dark parts: lift them to see detail in a dark corner or a backlit face."], ["wh", "Whites", "The very brightest parts: set where white starts."], ["bl", "Blacks", "The very darkest parts: deeper blacks (minus) or a faded look (plus)."]]],
		["Colour", [["vib", "Vibrance", "Boosts the dull colours more than the bright ones, so skin tones stay natural."], ["sat", "Saturation", "All colours stronger or weaker; -100 = black and white.", "pe-adj-r--sat"]]]
	];
	var box = null, ui = {}, thumbsKey = "", thumbT = 0, liveT = 0, before = false;
	function target() { var L = PE.active(); return L && !PE.isGroup(L) ? L : null; }
	function cur() { var L = target(); return P.adjNorm(L && L.adj); }
	function build() {
		if (box) return box;
		box = el("div", "pe-panel pe-panel--adj"); box.id = "pe-adjp"; box.hidden = true; box.setAttribute("aria-label", "Quick adjust");
		var head = el("div", "pe-ph pe-adj-h"); head.innerHTML = '<span>Adjust</span>';
		var ba = el("button", "pe-mini pe-mini--t pe-adj-ba", "Before / After"); ba.type = "button"; ba.id = "pe-adj-ba"; ba.setAttribute("aria-pressed", "false"); ba.title = "Show the picture without the adjustments (hold the \\ key for a quick look)"; ba.addEventListener("click", function () { setBefore(!before); });
		var cl = el("button", "pe-mini pe-adj-x", "✕"); cl.type = "button"; cl.title = "Close the Adjust panel"; cl.setAttribute("aria-label", "Close the Adjust panel"); cl.addEventListener("click", function () { PE.showAdjust(false); });
		head.appendChild(ba); head.appendChild(cl); box.appendChild(head);
		ui.who = el("div", "pe-adj-who"); box.appendChild(ui.who);
		// filters
		var fh = el("div", "pe-adj-sub", "Filters"); box.appendChild(fh);
		ui.filters = el("div", "pe-adj-fl"); ui.filters.setAttribute("role", "listbox"); ui.filters.setAttribute("aria-label", "Filters"); box.appendChild(ui.filters);
		[{ id: "", name: "Original" }].concat(P.QFILTERS).forEach(function (f) {
			var b = el("button", "pe-adj-f"); b.type = "button"; b.dataset.f = f.id; b.setAttribute("role", "option"); b.title = f.id ? f.name + " filter" : "No filter";
			var c = document.createElement("canvas"); c.width = c.height = 64; c.className = "pe-adj-ft"; b.appendChild(c); b.appendChild(el("span", "pe-adj-fn", esc(f.name)));
			b.addEventListener("click", function () { var a = cur(); a.filter = f.id ? { id: f.id, amt: a.filter && a.filter.id === f.id ? a.filter.amt : 100 } : null; setAdj(a, true, f.id ? "Filter: " + f.name : "No filter"); });
			ui.filters.appendChild(b);
		});
		ui.amtRow = row({ k: "amt", label: "Intensity", help: "How strong the filter is: 100 = the full filter, 50 = half way between the original and the filter.", min: 0, max: 100 }, function (v, live) { var a = cur(); if (!a.filter) return; a.filter.amt = v; setAdj(a, !live, "Filter intensity"); });
		box.appendChild(ui.amtRow.w);
		ui.rows = {};
		SLIDERS.forEach(function (g) {
			box.appendChild(el("div", "pe-adj-sub", esc(g[0])));
			g[1].forEach(function (s) { var r = row({ k: s[0], label: s[1], help: s[2], cls: s[3], min: -100, max: 100 }, function (v, live) { var a = cur(); a[s[0]] = v; setAdj(a, !live, s[1]); }); ui.rows[s[0]] = r; box.appendChild(r.w); });
		});
		var acts = el("div", "pe-adj-acts");
		var rs = el("button", "pe-btn pe-btn--sm", "Reset adjustments"); rs.type = "button"; rs.title = "Back to the original picture (the sliders to 0, no filter)"; rs.addEventListener("click", function () { var L = target(); if (!L || !L.adj) return; L.adj = null; L._adjc = null; PE.invalidate(); PE.commit("Reset adjustments"); sync(); });
		var ap = el("button", "pe-btn pe-btn--sm", "Apply to pixels"); ap.type = "button"; ap.title = "Bake the adjustments into the layer's pixels (they can't be changed afterwards, except with Undo)"; ap.addEventListener("click", applyPixels);
		acts.appendChild(rs); acts.appendChild(ap); box.appendChild(acts);
		box.appendChild(el("p", "pe-adj-note", "The adjustments stay editable: they are kept on the layer (also in saved projects) and only change what you see and export. Painting on the layer paints the original colours."));
		var side = $("pe-side"), sbar = side && side.querySelector(".pe-sbar"); if (side) side.insertBefore(box, sbar ? sbar.nextSibling : side.firstChild);
		return box;
	}
	/* one slider row: label, range, number box, ? help; double-click the slider = 0 */
	function row(o, cb) {
		var w = el("div", "pe-adj-r" + (o.cls ? " " + o.cls : "")), id = "pe-adj-" + o.k, lb = el("label", "pe-adj-l", esc(o.label)); lb.htmlFor = id;
		var rg = el("input"); rg.type = "range"; rg.id = id; rg.min = o.min; rg.max = o.max; rg.step = 1; rg.value = 0;
		var nb = el("input", "pe-num pe-adj-n"); nb.type = "number"; nb.min = o.min; nb.max = o.max; nb.step = 1; nb.value = 0; nb.setAttribute("aria-label", o.label + " (number)");
		var top = el("div", "pe-adj-rt"); top.appendChild(lb); top.appendChild(nb); if (o.help && PE.helpBtn) top.appendChild(PE.helpBtn(o.label, esc(o.help))); w.appendChild(top); w.appendChild(rg);
		rg.addEventListener("input", function () { nb.value = rg.value; cb(+rg.value, true); });
		rg.addEventListener("change", function () { cb(+rg.value, false); });
		rg.addEventListener("dblclick", function () { var z = o.k === "amt" ? 100 : 0; rg.value = nb.value = z; cb(z, false); });
		nb.addEventListener("input", function () { if (nb.value === "" || isNaN(+nb.value)) return; var v = Math.max(o.min, Math.min(o.max, Math.round(+nb.value))); rg.value = v; cb(v, true); });
		nb.addEventListener("change", function () { if (nb.value === "" || isNaN(+nb.value)) nb.value = rg.value; cb(+rg.value, false); });
		nb.addEventListener("keydown", function (e) { e.stopPropagation(); if (e.key === "Enter") nb.blur(); });
		rg.addEventListener("keydown", function (e) { e.stopPropagation(); });
		return { w: w, rg: rg, nb: nb, set: function (v) { if (document.activeElement !== nb) nb.value = v; rg.value = v; } };
	}
	/* change the active layer's adjustments: live = while a slider moves (quick preview of big layers), else the full picture + an undo step */
	function setAdj(a, final, label) {
		var L = target(); if (!L) { PE.toast(PE.doc ? "Select a layer first (in the Layers panel)" : "Open a picture first"); sync(); return; }
		if (L.locked) { PE.toast("This layer is locked"); sync(); return; }
		a = P.adjNorm(a); L.adj = P.adjAny(a) || a.filter ? a : null; L._adjLive = !final; if (before) setBefore(false);
		clearTimeout(liveT); if (!final) liveT = setTimeout(function () { L._adjLive = false; PE.invalidate(); }, 260);
		PE.invalidate(); syncFilters(a);
		PE.later("adjust", function () { L._adjLive = false; PE.invalidate(); PE.commit(label ? "Adjust: " + label : "Adjust"); }, final ? 30 : 600);
	}
	function applyPixels() {
		var L = target(); if (!L || !L.adj || !P.adjAny(L.adj)) { PE.toast("Nothing to apply: move a slider or pick a filter first"); return; }
		if (L.locked) { PE.toast("This layer is locked"); return; }
		if (PE.flushPending) PE.flushPending();
		var a = L.adj; L.adj = null; L._adjc = null; if (L.type === "text" || L.eq) PE.prepare(L, true, true);
		var x = L.canvas.getContext("2d"), id = x.getImageData(0, 0, L.canvas.width, L.canvas.height); P.quickAdjust(id.data, a); x.putImageData(id, 0, 0); L.rev++;
		PE.invalidate(); PE.commit("Apply adjustments"); sync(); PE.toast("Adjustments are now part of the layer's pixels");
	}
	function setBefore(v) {
		before = !!v; PE.adjBefore = before; var b = $("pe-adj-ba"); if (b) { b.setAttribute("aria-pressed", before ? "true" : "false"); b.textContent = before ? "Showing before" : "Before / After"; }
		PE.invalidate();
	}
	PE.adjSetBefore = setBefore;
	function sync() {
		if (!box || box.hidden) return; var L = target(), a = cur();
		ui.who.innerHTML = !PE.doc ? "Open a picture to adjust it." : !L ? "Select a layer (groups can't be adjusted: pick a layer inside)." : "Changes the layer <b>" + esc(L.name) + "</b>" + (L.adj && P.adjAny(L.adj) ? ' <span class="pe-adj-on">adjusted</span>' : "") + (L.locked ? " (locked)" : "");
		box.classList.toggle("is-off", !L);
		Object.keys(ui.rows).forEach(function (k) { ui.rows[k].set(a[k]); ui.rows[k].rg.disabled = ui.rows[k].nb.disabled = !L; });
		syncFilters(a); thumbs();
	}
	function syncFilters(a) {
		Array.prototype.forEach.call(ui.filters.children, function (b) { var on = a.filter ? b.dataset.f === a.filter.id : !b.dataset.f; b.setAttribute("aria-selected", on ? "true" : "false"); b.classList.toggle("is-on", on); });
		ui.amtRow.w.hidden = !a.filter; if (a.filter) ui.amtRow.set(a.filter.amt);
	}
	/* filter thumbnails: the selected layer (or the whole picture) shrunk to 64 px, each filter applied at full strength */
	function thumbs() {
		clearTimeout(thumbT); thumbT = setTimeout(function () {
			var L = target(); if (!box || box.hidden) return; var src = L ? L.canvas : null, k = L ? L.id + ":" + L.rev + ":" + src.width + "x" + src.height : "none"; if (k === thumbsKey) return; thumbsKey = k;
			var base = document.createElement("canvas"); base.width = base.height = 64; var bx = base.getContext("2d");
			if (src) { var s = Math.min(src.width, src.height), sx = (src.width - s) / 2, sy = (src.height - s) / 2; bx.fillStyle = "#808080"; bx.fillRect(0, 0, 64, 64); bx.imageSmoothingQuality = "high"; bx.drawImage(src, sx, sy, s, s, 0, 0, 64, 64); }
			else { var g = bx.createLinearGradient(0, 0, 64, 64); g.addColorStop(0, "#f2b134"); g.addColorStop(0.5, "#4fb3bf"); g.addColorStop(1, "#3b5b92"); bx.fillStyle = g; bx.fillRect(0, 0, 64, 64); }
			var id0 = bx.getImageData(0, 0, 64, 64);
			Array.prototype.forEach.call(ui.filters.children, function (b) { var c = b.querySelector("canvas"), x = c.getContext("2d"), d = new ImageData(new Uint8ClampedArray(id0.data), 64, 64); if (b.dataset.f) P.quickAdjust(d.data, { filter: { id: b.dataset.f, amt: 100 } }); x.putImageData(d, 0, 0); });
		}, 120);
	}
	PE.showAdjust = function (on) {
		build(); if (on == null) on = box.hidden; box.hidden = !on; PE.quickAdjOpen = !!on; PE.invalidateOverlay(); var tb = $("pe-adjbtn"); if (tb) tb.setAttribute("aria-pressed", on ? "true" : "false");
		if (!on) setBefore(false); else { var sh = $("pe-sshow"); if (sh && !sh.hidden && !simple()) sh.click();   /* the panels were hidden: show them */ thumbsKey = ""; sync(); }
		sset({ adjOpen: !!on }); if (simple()) placeAdjust();
	};
	PE.on("layers", function () { sync(); }); PE.on("history", function () { sync(); }); PE.on("active", function () { sync(); });
	document.addEventListener("keydown", function (e) {   // \ = hold for a quick "before" look (like Lightroom), when no text field has the keys
		if (e.key !== "\\" || e.ctrlKey || e.metaKey || e.altKey || !box || box.hidden) return; var t = e.target; if (t && (t.isContentEditable || /^(input|textarea|select)$/i.test(t.tagName))) return; if (!before) setBefore(true); e.preventDefault();
	});
	document.addEventListener("keyup", function (e) { if (e.key === "\\" && before && box && !box.hidden) setBefore(false); });

	/* ---------- Adjust menu entry + top-bar button ---------- */
	if (PE.ADJUST) PE.ADJUST.unshift({ id: "quick", title: "Quick adjust & filters (sliders)…" });
	var run0 = PE.runAdjust; PE.runAdjust = function (id) { if (id === "quick") { PE.showAdjust(true); return; } return run0.apply(this, arguments); };

	/* ---------- Simple mode ---------- */
	var RAIL = [["uploads", "Uploads", "🖼"], ["sizes", "Sizes", "⤢"], ["text", "Text", "@text"], ["elements", "Elements", "@shape"], ["draw", "Draw", "@brush"], ["crop", "Crop", "@crop"], ["blur", "Blur / hide", "@blur"], ["erase", "Magic eraser", "@objerase"], ["adjust", "Adjust", "◐"]];
	function ico(g) { return g.charAt(0) === "@" && PE.toolIcon ? PE.toolIcon(g.slice(1), "") : esc(g); }
	/* small line drawings for the Elements tiles (no emoji font needed: Windows 7 has none) */
	var SV = function (b) { return '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + b + "</svg>"; };
	var EL_ICO = { arrow: SV('<path d="M4 18L19 5"/><path d="M11 5h8v8"/>'), rect: SV('<rect x="4" y="6" width="16" height="12"/>'), round: SV('<rect x="4" y="6" width="16" height="12" rx="4"/>'), ellipse: SV('<circle cx="12" cy="12" r="8"/>'), line: SV('<path d="M5 19L19 5"/>'),
		callout: SV('<path d="M4 6h16v10H11l-5 4v-4H4z"/>'), badge: SV('<circle cx="12" cy="12" r="9"/><path d="M11 9l2-1v8"/>'), highlight: SV('<path d="M3 15h18" stroke-width="7" stroke-opacity="0.45"/>'), redact: SV('<rect x="4" y="6" width="16" height="12"/><path d="M8 6v12M12 6v12M16 6v12M4 10h16M4 14h16" stroke-width="1"/>'), eq: SV('<path d="M17 5H7l6 7-6 7h10"/>') };
	var rail = null, drawer = null, railSel = "";
	function simple() { var r = $("pe"); return !!(r && r.classList.contains("pe-simple")); }
	function buildRail() {
		if (rail) return; var main = document.querySelector("#pe .pe-main"); if (!main) return;
		rail = el("nav", "pe-rail"); rail.setAttribute("aria-label", "Simple mode"); drawer = el("div", "pe-drawer"); drawer.hidden = true;
		RAIL.forEach(function (r) { var b = el("button", "pe-rail-b"); b.type = "button"; b.dataset.r = r[0]; b.setAttribute("aria-pressed", "false"); b.innerHTML = '<span class="pe-rail-i" aria-hidden="true">' + ico(r[2]) + '</span><span class="pe-rail-n">' + esc(r[1]) + "</span>"; b.addEventListener("click", function () { openDrawer(railSel === r[0] ? "" : r[0]); }); rail.appendChild(b); });
		var full = el("button", "pe-rail-b pe-rail-full"); full.type = "button"; full.innerHTML = '<span class="pe-rail-i" aria-hidden="true">⚙</span><span class="pe-rail-n">Full editor</span>'; full.title = "Switch to the full editor (all tools, History)"; full.addEventListener("click", function () { setSimple(false); }); rail.appendChild(full);
		main.insertBefore(drawer, main.firstChild); main.insertBefore(rail, main.firstChild);
	}
	function btn(label, cls, title, fn) { var b = el("button", "pe-btn " + (cls || ""), esc(label)); b.type = "button"; if (title) b.title = title; b.addEventListener("click", fn); return b; }
	function addText(preset, str, rel) {
		if (!PE.doc) { PE.newDoc(1080, 1080, "#ffffff", "Untitled"); }
		var d = PE.doc, o = JSON.parse(JSON.stringify(PE.opt.text)); o.pathOn = false; o.wrapW = 0; o.fit = false; o.boxH = 0; o.rich = null; o.rsz = null; o.bold = false; o.italic = false; o.underline = false; o.bgOn = false; o.strokeOn = false; o.shadowOn = false;
		for (var k in preset) o[k] = preset[k]; o.str = str; o.size = Math.max(12, Math.round(Math.min(d.w, d.h) * rel));
		var L = PE.makeLayer({ type: "text", name: str, text: o, w: 4, h: 4 }); PE.renderText(L); L.cx = d.w / 2; L.cy = d.h / 2; PE.addLayer(L); PE.setActive(L.id); PE.commit("Add text"); PE.setTool("move"); PE.invalidate();
		PE.toast("Double-click the text to type your own words; drag a corner to resize it");
	}
	function openDrawer(id) {
		railSel = id; Array.prototype.forEach.call(rail.querySelectorAll(".pe-rail-b"), function (b) { b.setAttribute("aria-pressed", b.dataset.r === id ? "true" : "false"); });
		drawer.innerHTML = ""; drawer.hidden = !id; if (id !== "adjust" && box && box.parentNode === drawer) { PE.showAdjust(false); placeAdjust(); }
		if (!id) { window.dispatchEvent(new Event("resize")); return; }
		var h = el("div", "pe-drawer-h", esc(RAIL.filter(function (r) { return r[0] === id; })[0][1])), x = btn("✕", "pe-btn--sm pe-drawer-x", "Close", function () { openDrawer(""); }); h.appendChild(x); drawer.appendChild(h);
		var body = el("div", "pe-drawer-b"); drawer.appendChild(body);
		if (id === "uploads") {
			body.appendChild(btn("Open picture(s)…", "pe-btn--primary pe-drawer-wide", "Open pictures from your computer (nothing is uploaded)", function () { PE.pickOpen(); }));
			body.appendChild(btn("Add a picture as a layer…", "pe-drawer-wide", "Put another picture on top of this one", function () { if (!PE.doc) { PE.pickOpen(); return; } var inp = $("pe-file"); inp.accept = "image/*"; inp.multiple = true; inp.onchange = function () { var fs = Array.prototype.slice.call(inp.files); inp.value = ""; if (fs.length) PE.openFiles(fs, { place: true }); }; inp.click(); }));
			body.appendChild(btn("Recent projects…", "pe-drawer-wide", null, function () { PE.dlgRecent(); }));
			body.appendChild(el("p", "pe-drawer-p", "Or drop pictures anywhere on the editor, or press Ctrl+V to paste one."));
		} else if (id === "sizes") {
			body.appendChild(el("p", "pe-drawer-p", "Start a blank design in a common size:"));
			[["Instagram post", 1080, 1080], ["Instagram story", 1080, 1920], ["YouTube thumbnail", 1280, 720], ["Facebook post", 1200, 630], ["X / Twitter post", 1600, 900], ["A4 (150 dpi)", 1240, 1754]].forEach(function (s) {
				body.appendChild(btn(s[0] + "  " + s[1] + " × " + s[2], "pe-drawer-wide", "New blank image, " + s[1] + " × " + s[2] + " px", function () { if (PE.confirmReplace && !PE.confirmReplace()) return; PE.newDoc(s[1], s[2], "#ffffff", s[0]); PE.fit && PE.fit(); }));
			});
			body.appendChild(btn("Other size…", "pe-drawer-wide", null, function () { PE.dlgNew(); }));
		} else if (id === "text") {
			body.appendChild(btn("Add a heading", "pe-drawer-wide pe-drawer-h1", null, function () { addText({ bold: true, font: "Arial, Helvetica, sans-serif", color: "#111111", align: "center" }, "Add a heading", 0.09); }));
			body.appendChild(btn("Add a subheading", "pe-drawer-wide pe-drawer-h2", null, function () { addText({ bold: true, font: "Arial, Helvetica, sans-serif", color: "#333333", align: "center" }, "Add a subheading", 0.055); }));
			body.appendChild(btn("Add a little body text", "pe-drawer-wide", null, function () { addText({ font: "Arial, Helvetica, sans-serif", color: "#333333", align: "left" }, "Add a little body text", 0.035); }));
			body.appendChild(el("div", "pe-adj-sub", "Styles"));
			[["Yellow label", { bgOn: true, bgColor: "#ffeb3b", color: "#111111", bold: true, bgPad: 14, bgRadius: 8 }], ["Red callout", { bgOn: true, bgColor: "#e53935", color: "#ffffff", bold: true, bgPad: 14, bgRadius: 10 }], ["Meme text", { color: "#ffffff", strokeOn: true, stroke: "#000000", strokeW: 6, bold: true, font: "Impact, 'Arial Black', sans-serif", align: "center" }], ["Glow title", { color: "#ffffff", shadowOn: true, shadow: "#7c3aed", shadowBlur: 18, shadowDx: 0, shadowDy: 0, bold: true, align: "center" }]].forEach(function (p) {
				body.appendChild(btn(p[0], "pe-drawer-wide", null, function () { addText(p[1], p[0], 0.06); }));
			});
			body.appendChild(el("p", "pe-drawer-p", "Tip: with the Text tool (T) you can click anywhere on the picture to type."));
		} else if (id === "elements") {
			var grid = el("div", "pe-drawer-g");
			[["arrow", "Arrow"], ["rect", "Box"], ["round", "Rounded box"], ["ellipse", "Circle"], ["line", "Line"], ["callout", "Speech bubble"], ["badge", "Step number"], ["highlight", "Highlighter"], ["redact", "Blur / hide"]].forEach(function (k) {
				var b = el("button", "pe-drawer-tile", EL_ICO[k[0]] + "<span>" + esc(k[1]) + "</span>"); b.type = "button"; b.title = "Draw a " + k[1].toLowerCase() + ": drag on the picture"; b.addEventListener("click", function () { PE.optSet("shape", "kind", k[0]); PE.setTool("shape"); PE.toast("Drag on the picture to draw the " + k[1].toLowerCase()); });
				grid.appendChild(b);
			});
			var eq = el("button", "pe-drawer-tile", EL_ICO.eq + "<span>Equation</span>"); eq.type = "button"; eq.addEventListener("click", function () { PE.dlgEquation && PE.dlgEquation(null, null); }); grid.appendChild(eq);
			body.appendChild(grid);
		} else if (id === "draw") {
			body.appendChild(btn("Brush", "pe-drawer-wide", null, function () { PE.setTool("brush"); })); body.appendChild(btn("Eraser", "pe-drawer-wide", null, function () { PE.setTool("eraser"); }));
			body.appendChild(btn("Highlighter", "pe-drawer-wide", null, function () { PE.optSet("shape", "kind", "highlight"); PE.setTool("shape"); }));
			body.appendChild(el("p", "pe-drawer-p", "Pick the colour in the Colour panel on the right; size and softness are in the bar above the picture."));
		} else if (id === "erase") {
			body.appendChild(btn("Paint over it", "pe-btn--primary pe-drawer-wide", "Paint over the watermark, date stamp or object you want gone", function () { PE.optSet("objerase", "mode", "brush"); PE.startMagicErase(); }));
			body.appendChild(btn("Drag a box round it", "pe-drawer-wide", "Drag a box over the watermark", function () { PE.optSet("objerase", "mode", "box"); PE.startMagicErase(); }));
			body.appendChild(btn("✨ Erase what I marked", "pe-drawer-wide", "Or press Enter", function () { if (PE.aiEraseRun) PE.aiEraseRun(); }));
			body.appendChild(btn("Make it bigger (AI upscale)…", "pe-drawer-wide", "2× or 4× bigger with AI detail", function () { PE.aiUpscale(); }));
			body.appendChild(btn("Watermark Remover page ↗", "pe-drawer-wide", "A simple page just for removing watermarks", function () { if (PE.doc) PE.sendPicture("/watermark-remover", "the Watermark Remover"); else window.open("/watermark-remover", "_blank"); }));
			body.appendChild(el("p", "pe-drawer-p", "AI fills the marked area from what is around it: best on skies, walls and other plain backgrounds. Only remove watermarks from your own pictures or ones you have permission to edit."));
		} else if (id === "crop") {
			body.appendChild(btn("Crop the picture", "pe-btn--primary pe-drawer-wide", null, function () { PE.setTool("crop"); }));
			body.appendChild(btn("Rotate / straighten…", "pe-drawer-wide", null, function () { if (PE.doc) PE.dlgStraighten(); }));
			body.appendChild(btn("Resize the picture…", "pe-drawer-wide", null, function () { if (PE.doc) PE.dlgImageSize(); }));
			body.appendChild(btn("Remove the background (AI)…", "pe-drawer-wide", null, function () { if (PE.aiRemoveBackground) PE.aiRemoveBackground(); }));
		} else if (id === "blur") {
			body.appendChild(el("p", "pe-drawer-p", "Hide text, a face, a name or a number: pick a style, then drag a box over it on the picture."));
			[["blur", "Blur it"], ["pixelate", "Pixelate (mosaic)"], ["solid", "Cover with a solid colour"]].forEach(function (m, i) { body.appendChild(btn(m[1], (i ? "" : "pe-btn--primary ") + "pe-drawer-wide", null, function () { PE.startBlur(m[0]); })); });
			body.appendChild(el("p", "pe-drawer-p", "Strength is in the bar above the picture. Each blurred area is its own layer: click it later to change it. Ctrl+Z undoes."));
		} else if (id === "adjust") { PE.showAdjust(true); }
		placeAdjust(); window.dispatchEvent(new Event("resize"));
	}
	/* in Simple mode the Adjust panel sits in the drawer, else at the top of the side panels */
	function placeAdjust() {
		if (!box) return; var side = $("pe-side"), sbar = side && side.querySelector(".pe-sbar");
		if (simple() && railSel === "adjust" && drawer) { var b = drawer.querySelector(".pe-drawer-b"); if (b && box.parentNode !== b) b.appendChild(box); }
		else if (side && box.parentNode !== side) side.insertBefore(box, sbar ? sbar.nextSibling : side.firstChild);
	}
	function setSimple(on) {
		var r = $("pe"); if (!r) return; buildRail(); r.classList.toggle("pe-simple", !!on); sset({ simple: !!on });
		var b = $("pe-simplebtn"); if (b) { b.setAttribute("aria-pressed", on ? "true" : "false"); b.innerHTML = on ? "⚙<span> Full editor</span>" : "✨<span> Simple</span>"; b.title = on ? "Show all tools (the full editor)" : "Simple mode: a big picture and a few easy tools (like Canva)"; }
		if (on && !railSel) openDrawer(PE.doc ? "adjust" : "uploads"); else if (!on) { if (railSel === "adjust") { railSel = ""; placeAdjust(); } else openDrawer(""); drawer.hidden = true; }
		placeAdjust(); setTimeout(function () { window.dispatchEvent(new Event("resize")); if (PE.doc && PE.fit) PE.fit(); }, 30);
	}
	PE.setSimple = setSimple; PE.isSimple = simple;

	/* ---------- top-bar buttons ---------- */
	function topButtons() {
		var tr = document.querySelector("#pe .pe-top-r"), save = $("pe-save"); if (!tr || $("pe-adjbtn")) return;
		var ab = el("button", "pe-ib pe-ib--txt", '◐<span> Adjust</span>'); ab.type = "button"; ab.id = "pe-adjbtn"; ab.setAttribute("aria-pressed", "false"); ab.title = "Quick adjust: brightness, contrast, colour sliders and one-click filters";
		ab.addEventListener("click", function () { if (simple()) { openDrawer(railSel === "adjust" ? "" : "adjust"); return; } PE.showAdjust(); });
		var sb = el("button", "pe-ib pe-ib--txt", "✨<span> Simple</span>"); sb.type = "button"; sb.id = "pe-simplebtn"; sb.setAttribute("aria-pressed", "false"); sb.title = "Simple mode: a big picture and a few easy tools (like Canva)"; sb.addEventListener("click", function () { setSimple(!simple()); });
		var bb = el("button", "pe-ib pe-ib--txt", '▦<span> Blur / hide</span>'); bb.type = "button"; bb.id = "pe-blurbtn"; bb.title = "Blur, pixelate or cover part of the picture (text, faces, names): drag a box over it";
		bb.addEventListener("click", function () { if (simple()) { openDrawer(railSel === "blur" ? "" : "blur"); return; } PE.startBlur(); });
		tr.insertBefore(sb, save || null); tr.insertBefore(ab, sb); tr.insertBefore(bb, ab);
	}

	/* ---------- hand-over to / from the Compressor and the Image Converter ---------- */
	PE.sendPicture = function (to, what) {
		if (!PE.doc) { PE.toast("Open or create an image first"); return; } if (!I || !I.handoffSend) { window.open(to, "_blank"); return; }
		var c = PE.flatten(), name = (I.cleanFileName ? I.cleanFileName(PE.doc.name || "picture") : "picture") + ".png";
		// the tab must open inside the click: start the hand-over now, give it the PNG when it is ready
		var blobP = new Promise(function (res) { c.toBlob(function (b) { res(b); }, "image/png"); });
		var w = null; try { w = window.open("about:blank", "_blank"); } catch (e) {}
		blobP.then(function (b) { return I.handoffPut([{ blob: b, name: name, type: "image/png" }]); }).then(function (id) {
			var url = to + "?handoff=" + encodeURIComponent(id); if (w && !w.closed) { try { w.opener = null; } catch (e) {} w.location.href = url; PE.toast("Opened " + what + " with your picture in a new tab"); }
			else PE.toast("Your browser blocked the new tab: allow pop-ups for mes.fm, or open " + url);
		}).catch(function () { if (w) w.close(); PE.toast("Could not hand the picture over (private window?): export it and open it there"); });
	};
	function receive() {
		if (!I || !I.handoffReceive || !/[?&]handoff=/.test(location.search)) return;
		I.handoffReceive().then(function (fs) { if (!fs.length) { PE.toast("That picture is no longer waiting here (hand-overs last an hour): open it again"); return; } PE.openFiles(fs, { place: !!PE.doc, how: "open" }); });
	}

	/* ---------- start (after app.js has built the editor) ---------- */
	function start() {
		if (!PE.openFiles) { setTimeout(start, 50); return; }
		topButtons(); build();
		var st = sget(); if (st.simple || /[?&]simple=1/.test(location.search) || ($("pe") && $("pe").dataset.start === "simple")) setSimple(true); else if (st.adjOpen) PE.showAdjust(true);
		receive();
	}
	if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { setTimeout(start, 0); }); else setTimeout(start, 0);
})();

/* ☁ Cloud for the Photo Editor: keep a project (.mesproj) saved to a synced folder, Dropbox, OneDrive or Google Drive
   (main_js/cloud-files.js, the same button and window as /excel, /docx, /text). While a project is linked to the cloud,
   Save project / Ctrl+S save it there and changes are saved by themselves; the local "linked file" saving (projects.js) is
   used when it is not. The cloud has its own "changed" mark (d.__cRev / d.__cSaved) because PE.dirty means "not in the
   project file". */
(function () {
	"use strict";
	var PE = window.PE; if (!PE || !window.MESCloud) return;
	var top = document.getElementById("pe-copy"); if (!top) return;
	function base() { return (PE.docBaseName ? PE.docBaseName() : (PE.doc && PE.doc.name) || "image").replace(/\.mesproj$/i, ""); }
	var cloud = window.MESCloud.attach({
		app: "photo", folder: "MES Apps/Photo", what: "project", title: "Photo", defExt: "mesproj", btnClass: "pe-btn", before: top,
		toast: function (m) { PE.toast(m); },
		exts: [".mesproj"],
		accept: [{ description: "MES Photo Editor project", accept: { "application/zip": [".mesproj"] } }],
		doc: function () { return PE.doc; },
		name: function () { return base() + ".mesproj"; },
		writeName: function (n) { return /\.mesproj$/i.test(n || "") ? n : String(n || "image").replace(/\.[A-Za-z0-9]{1,8}$/, "") + ".mesproj"; },
		bytes: function (d) {
			if (d !== PE.doc) return Promise.reject(new Error("That project was closed."));
			if (PE.flushPending) PE.flushPending();
			d.__cTry = d.__cRev || 0;
			return PE.projectBlob().then(function (b) { return b.arrayBuffer(); }).then(function (ab) { return new Uint8Array(ab); });
		},
		open: function (u8, name) {
			return PE.loadProject(u8.slice().buffer, name, { file: name }).then(function () { if (PE.setTool) PE.setTool("move"); PE.doc.__cRev = PE.doc.__cSaved = 0; return PE.doc; });
		},
		dirty: function (d) { return d.__mcl ? (d.__cRev || 0) !== (d.__cSaved || 0) : !!(PE.dirty && PE.hist.stack.length > 1); },
		markDirty: function (d) { d.__cRev = (d.__cRev || 0) + 1; PE.dirty = true; if (PE.saveState) PE.saveState(); },
		saved: function (d) { d.__cSaved = d.__cTry != null ? d.__cTry : d.__cRev || 0; if (!(PE.projectLink && PE.projectLink())) { PE.dirty = false; } if (PE.saveState) PE.saveState(); },
		replaces: true,
		// the AutoSave switch also covers the project's own linked file (projects.js): on = it is written there by itself
		otherLink: function () { var L = PE.projectLink && PE.projectLink(); return L ? { name: L.name } : null; },
		keep: function () { PE.saveProjectAs(); },
		autoChanged: function () { if (PE.kickAutoFile) PE.kickAutoFile(); if (PE.rebuildMenus) PE.rebuildMenus(); },
		busy: function () { return !!((PE.pointerBusy && PE.pointerBusy()) || (PE.textEditing && PE.textEditing()) || (PE.modalOpen && PE.modalOpen())); }
	});
	PE.cloud = cloud;
	// every undo step counts as a change for the cloud copy
	PE.on("history", function () { var d = PE.doc; if (!d || PE.showingTab) return; d.__cRev = (d.__cRev || 0) + 1; if (cloud.linked(d)) cloud.changed(d); });
	// Save project / Ctrl+S: to the cloud when this project is linked there, else the usual (linked file / Save as / download)
	var orig = PE.saveProject;
	PE.saveProject = function () { if (PE.doc && cloud.save(PE.doc)) return; return orig.apply(this, arguments); };
})();

/* MES Photo Editor round 13: several documents open at once (tabs) + a style / layer clipboard that works across tabs and reloads.
 * - Each tab keeps its own document, undo history, selection, linked project / PSD file, zoom and unsaved flag. The tab that is shown lives in the
 *   usual globals (PE.doc, PE.hist, PE.sel, PE.dirty, the links in projects.js / psd.js); the others are parked in their tab record. Switching = park + restore.
 * - core.js calls PE.beforeNewDoc(pid) whenever a document is about to replace PE.doc (New image, Open picture / PSD / GIMP / project, Recent...):
 *   the open document is parked in its tab and the new one gets a new tab, except an untouched "New image" (replaced, like a browser's empty tab) and
 *   the same project reloaded ("Open theirs"), which stay in their tab.
 * - Layer style clipboard = {fx, adj, opacity, blend} in localStorage, so it survives tab switches AND reloads (the subscriber's report: "I can only have one
 *   file open at a time, and the copied style is lost when I refresh to move to the other file").
 * - Layer clipboard = several layers / whole groups (transforms, text, masks, crops, styles kept; text stays editable), in memory + IndexedDB ("layerclip").
 *   Move / Copy layers to another tab. */
(function () {
	"use strict";
	var PE = window.PE, P = window.MESPixel; if (!PE || !P) return;
	var el = function (t, c, h) { return PE.el(t, c, h); }, esc = function (s) { return PE.esc(s); };
	var tabs = [], cur = null, seq = 0, strip = null;
	var isMac = /Mac|iPhone|iPad/.test(navigator.platform), MOD = isMac ? "⌘" : "Ctrl+", SK = isMac ? "⌃⌥" : "Ctrl+Alt+";   // ⌘⌥C opens the browser's inspector on a Mac: Control+Option there
	PE.styleKey = function (k) { return SK + k; };

	/* ---------- tab records ---------- */
	function mk() { return { id: ++seq }; }
	function liveDirty() { return !!(PE.doc && PE.dirty && PE.hist.stack.length > 1); }
	function tabDirty(t) { return t === cur ? liveDirty() : !!(t.doc && t.dirty && t.stack && t.stack.length > 1); }
	function tabDoc(t) { return t === cur ? PE.doc : t.doc; }
	function park(t) {
		if (!t) return; var v = PE.view;
		t.doc = PE.doc; t.stack = PE.hist.stack; t.idx = PE.hist.idx; t.sel = PE.sel; t.dirty = PE.dirty;
		t.link = PE.projectLink ? PE.projectLink() : null; t.psd = PE.psdLink ? PE.psdLink() : null; t.psdDirty = PE.psdDirty ? PE.psdDirty() : false;
		t.view = { zoom: v.zoom, px: v.px, py: v.py, w: v.w, h: v.h, fit: !!PE.autoFit, grow: !!PE.fitGrow };
	}
	function restore(t) {
		PE.doc = t.doc || null; PE.hist.stack = t.stack || []; PE.hist.idx = t.idx == null ? -1 : t.idx; PE.sel = t.sel || null; if (PE.sel) PE.sel.ver = ++PE.selSeq; PE.dirty = !!t.dirty;
		if (PE.setProjectLink) PE.setProjectLink(t.link || null); if (PE.setPsdLink) PE.setPsdLink(t.psd || null, t.psdDirty);
		if (PE.doc) PE.relink();
		if (PE.setMulti) PE.setMulti([]);
		PE.showingTab = true;   // these events only redraw: nothing was edited (cloud.js)
		try { PE.emit("sel"); PE.emit("history"); PE.emit("layers"); PE.emit("comps"); PE.emit("active"); PE.emit("docsize"); } finally { PE.showingTab = false; }
		var v = PE.view, s = t.view;
		if (PE.doc) { if (!s || s.fit || s.w !== v.w || s.h !== v.h) PE.fit(null, !!(s && s.fit && s.grow)); else { PE.autoFit = false; v.zoom = s.zoom; v.px = s.px; v.py = s.py; PE.emit("view"); } }
		if (PE.toolId && /^(crop|layercrop|text)$/.test(PE.toolId)) PE.setTool("move");
		PE.invalidate(); if (PE.invalidateOverlay) PE.invalidateOverlay(); if (PE.saveState) PE.saveState();
	}
	function canLeave() { if (PE.pointerBusy && PE.pointerBusy()) return false; if (PE.modalOpen && PE.modalOpen()) return false; return true; }
	function settle() {   // finish what is going on in the shown tab before it is parked
		PE.flushPending(); var tl = PE.tool && PE.tool(); if (tl && tl.cancel) { try { tl.cancel(); } catch (e) {} } if (PE.flushAutosave) PE.flushAutosave();
	}
	/* a "New image" nobody has touched yet: opening a file replaces it instead of keeping an empty tab around */
	function pristine() { var H = PE.hist; return !!PE.doc && H.stack.length === 1 && H.stack[0].label === "New document" && !PE.doc.file && !(PE.projectLink && PE.projectLink()) && !PE.dirty; }
	PE.beforeNewDoc = function (pid) {
		if (!PE.doc) { if (!cur) { cur = mk(); tabs.push(cur); } setTimeout(draw, 0); return; }
		if (pid && PE.doc.pid === pid) return;   // the same project read again (Open theirs, reopen): same tab
		var fresh = false;
		if (pid) tabs.slice().forEach(function (t) { if (t !== cur && t.doc && t.doc.pid === pid) { if (tabDirty(t)) fresh = true; else tabs.splice(tabs.indexOf(t), 1); } });
		if (pristine()) { setTimeout(draw, 0); return fresh ? "fresh" : undefined; }
		settle(); park(cur); var t = mk(); tabs.splice(tabs.indexOf(cur) + 1, 0, t); cur = t;
		if (PE.setProjectLink) PE.setProjectLink(null); if (PE.setPsdLink) PE.setPsdLink(null);   // the new document starts without a file link
		if (PE.setMulti) PE.setMulti([]);
		setTimeout(draw, 0); return fresh ? "fresh" : undefined;
	};
	PE.tabs = function () { return tabs.slice(); };
	PE.tabCurrent = function () { return cur; };
	PE.tabName = function (t) { var d = tabDoc(t); return d ? d.name || "Untitled" : "Empty"; };
	PE.switchTab = function (t) {
		if (!t || t === cur || tabs.indexOf(t) < 0) return true; if (!canLeave()) { PE.toast("Finish what you are doing first (close the dialog / let go of the mouse)"); return false; }
		settle(); park(cur); cur = t; restore(t); draw(); return true;
	};
	PE.closeTab = function (t) {
		t = t || cur; if (!t || tabs.indexOf(t) < 0) return;
		if (t === cur && !canLeave()) return;
		if (tabDirty(t) && !window.confirm("Close “" + PE.tabName(t) + "”?\n\nIt has changes that are not saved in a project file. The last autosave stays in File → Open recent.")) return;
		var i = tabs.indexOf(t);
		if (t !== cur) { tabs.splice(i, 1); draw(); return; }
		settle(); tabs.splice(i, 1); cur = null;
		var nx = tabs[i] || tabs[i - 1];
		if (nx) { cur = nx; restore(nx); } else restore({});
		draw();
	};
	PE.newTab = function () { PE.dlgNew(); };
	function step(d) { if (tabs.length < 2) return; var i = tabs.indexOf(cur); PE.switchTab(tabs[(i + d + tabs.length) % tabs.length]); }
	PE.stepTab = step;
	/* reopening a recent project that is already open just shows its tab */
	var _openRecent = PE.openRecent;
	if (_openRecent) PE.openRecent = function (e) {
		var t = e && tabs.filter(function (x) { var d = tabDoc(x); return d && d.pid === e.id; })[0];
		if (t) { PE.switchTab(t); PE.toast("“" + PE.tabName(t) + "” is already open in a tab"); return Promise.resolve(); }
		return _openRecent.apply(this, arguments);
	};
	window.addEventListener("beforeunload", function (e) { if (window.__mesCloudLeaving) return; if (tabs.some(function (t) { return t !== cur && tabDirty(t); })) { e.preventDefault(); e.returnValue = ""; } });

	/* ---------- the tab strip ---------- */
	function draw() {
		strip = strip || document.getElementById("pe-tabs"); if (!strip) return;
		var show = tabs.length > 0 && !!PE.doc; strip.hidden = !show; if (!show) { strip.innerHTML = ""; return; }
		var focused = strip.contains(document.activeElement) ? document.activeElement.getAttribute("data-tab") : null;
		strip.innerHTML = "";
		var list = el("div", "pe-tabl"); list.setAttribute("role", "tablist"); list.setAttribute("aria-label", "Open pictures and projects"); strip.appendChild(list);
		tabs.forEach(function (t) {
			var d = tabDoc(t), on = t === cur, dirty = tabDirty(t), w = el("div", "pe-tab" + (on ? " is-on" : "") + (dirty ? " is-dirty" : ""));
			var b = el("button", "pe-tab-b", '<span class="pe-tab-n">' + esc(PE.tabName(t)) + '</span><span class="pe-tab-dot" aria-hidden="true"></span>');
			b.type = "button"; b.setAttribute("role", "tab"); b.setAttribute("aria-selected", on ? "true" : "false"); b.tabIndex = on ? 0 : -1; b.setAttribute("data-tab", String(t.id));
			var lk = on ? (PE.projectLink && PE.projectLink()) : t.link;
			b.title = PE.tabName(t) + (d ? " · " + d.w + " × " + d.h : "") + (lk ? " · " + lk.name : "") + (dirty ? " · unsaved changes" : "") + "\nRight-click: move / copy layers here, rename, close";
			b.addEventListener("click", function () { PE.switchTab(t); });
			b.addEventListener("auxclick", function (e) { if (e.button === 1) { e.preventDefault(); PE.closeTab(t); } });
			b.addEventListener("dblclick", function () { if (t === cur) renameTab(); });
			b.addEventListener("contextmenu", function (e) { e.preventDefault(); tabMenu(t, e.clientX, e.clientY); });
			b.addEventListener("keydown", function (e) {
				var i = tabs.indexOf(t), j = -1;
				if (e.key === "ArrowRight") j = (i + 1) % tabs.length; else if (e.key === "ArrowLeft") j = (i - 1 + tabs.length) % tabs.length; else if (e.key === "Home") j = 0; else if (e.key === "End") j = tabs.length - 1;
				else if (e.key === "Delete") { e.preventDefault(); PE.closeTab(t); return; } else return;
				e.preventDefault(); e.stopPropagation(); if (PE.switchTab(tabs[j])) { var nb = strip.querySelector('[data-tab="' + tabs[j].id + '"]'); if (nb) nb.focus(); }
			});
			var x = el("button", "pe-tab-x", "✕"); x.type = "button"; x.tabIndex = -1; x.title = "Close " + PE.tabName(t); x.setAttribute("aria-label", "Close " + PE.tabName(t));
			x.addEventListener("click", function (e) { e.stopPropagation(); PE.closeTab(t); });
			w.appendChild(b); w.appendChild(x); list.appendChild(w);
		});
		var add = el("button", "pe-tab-add", "＋"); add.type = "button"; add.title = "New image or open another picture / project in a new tab"; add.setAttribute("aria-label", "New tab");
		add.addEventListener("click", function () { var r = add.getBoundingClientRect(); PE.popMenu([{ label: "New image…", act: function () { PE.dlgNew(); } }, { label: "Open picture / PSD / project…", act: function () { PE.pickOpen(); } }, { label: "Open recent…", act: function () { PE.dlgRecent(); } }, "-", { label: "New image from the copied layers", dis: !hasLayerClip(), act: pasteAsNewDoc }], r.left, r.bottom + 2); });
		strip.appendChild(add);
		var hide = el("button", "pe-tab-hide", "▴ Hide tabs"); hide.type = "button"; hide.title = "Hide this row of tabs. The tab button in the top row brings it back"; hide.setAttribute("data-noico", "");
		hide.addEventListener("click", function () { if (PE.setTabsRow) PE.setTabsRow(false); });
		strip.appendChild(hide);
		if (PE.onTabsDrawn) PE.onTabsDrawn();
		if (focused) { var fb = strip.querySelector('[data-tab="' + focused + '"]'); if (fb) fb.focus(); }
		var on = strip.querySelector(".pe-tab.is-on"); if (on && on.scrollIntoView && list.scrollWidth > list.clientWidth) { var lr = list.getBoundingClientRect(), orr = on.getBoundingClientRect(); if (orr.left < lr.left || orr.right > lr.right) list.scrollLeft += orr.left - lr.left - 20; }
	}
	PE.drawTabs = draw;
	var dq = 0; function soon() { if (dq) return; dq = setTimeout(function () { dq = 0; draw(); }, 30); }
	PE.on("history", soon); PE.on("docsize", soon); PE.on("psdlink", soon);
	function renameTab() {
		var d = PE.doc; if (!d) return; var v = window.prompt("Name of this picture / project:", d.name || "Untitled"); if (v == null) return; v = v.trim(); if (!v || v === d.name) return;
		d.name = v; PE.dirty = true; if (PE.saveState) PE.saveState(); if (PE.rememberProject) PE.rememberProject({}); draw();
	}
	function tabMenu(t, x, y) {
		var on = t === cur, others = tabs.filter(function (o) { return o !== cur; }), n = pickedRoots().length;
		var items = [];
		if (!on) {
			items.push({ label: "Show this tab", act: function () { PE.switchTab(t); } });
			items.push({ label: "Move " + (n > 1 ? n + " selected layers" : "the selected layer") + " here", dis: !n, act: function () { moveLayersTo(t, true); } });
			items.push({ label: "Copy " + (n > 1 ? n + " selected layers" : "the selected layer") + " here", dis: !n, act: function () { moveLayersTo(t, false); } });
			items.push("-");
		} else items.push({ label: "✎ Rename", act: renameTab });
		items.push({ label: "Close", act: function () { PE.closeTab(t); } });
		if (others.length && on) items.push({ label: "Close the other tabs", act: function () { closeOthers(); } });
		PE.popMenu(items, x, y);
	}
	function closeOthers() {
		var list = tabs.filter(function (o) { return o !== cur; }), dirty = list.filter(tabDirty);
		if (dirty.length && !window.confirm(dirty.length + " of the other tabs " + (dirty.length > 1 ? "have" : "has") + " changes that are not saved in a project file. Close them anyway? (Their last autosave stays in File → Open recent.)")) return;
		tabs = [cur]; draw();
	}
	/* drop files on the tab strip = open them in new tabs (a drop on the picture adds them as layers) */
	function wireStrip() {
		strip = document.getElementById("pe-tabs"); if (!strip) return;
		strip.addEventListener("dragover", function (e) { if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], "Files") >= 0) { e.preventDefault(); strip.classList.add("is-drop"); } });
		strip.addEventListener("dragleave", function () { strip.classList.remove("is-drop"); });
		strip.addEventListener("drop", function (e) { strip.classList.remove("is-drop"); if (!e.dataTransfer || !e.dataTransfer.files || !e.dataTransfer.files.length) return; e.preventDefault(); e.stopPropagation(); PE.openFiles(e.dataTransfer.files, { how: "drop" }); });
		strip.addEventListener("wheel", function (e) { var l = strip.querySelector(".pe-tabl"); if (l && Math.abs(e.deltaY) > Math.abs(e.deltaX) && l.scrollWidth > l.clientWidth) { l.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
	}
	if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", wireStrip); else wireStrip();

	/* ---------- layer style clipboard (survives tab switches and reloads) ---------- */
	var SKEY = "mes-photo-editor:style";
	function clone(o) { return o == null ? null : JSON.parse(JSON.stringify(o)); }
	function readStyle() { try { var s = JSON.parse(localStorage.getItem(SKEY) || "null"); return s && typeof s === "object" ? s : null; } catch (e) { return null; } }
	function styleText(s) { var a = []; if (s.fx && PE.hasFx({ fx: s.fx })) a.push("layer style"); if (s.adj && P.adjAny && P.adjAny(s.adj)) a.push("colour adjustments"); if (s.opacity != null && s.opacity < 1) a.push("opacity " + Math.round(s.opacity * 100) + "%"); if (s.blend && s.blend !== "source-over") a.push("blend mode"); return a.length ? a.join(", ") : "plain style (no effects)"; }
	PE.styleOf = function (L) { return { fx: clone(L.fx), adj: clone(L.adj), opacity: L.opacity == null ? 1 : L.opacity, blend: L.blend || "source-over" }; };
	PE.copyLayerStyle = function (L) {
		L = L || PE.active(); if (!L) { PE.toast("Select a layer first"); return; } if (PE.isGroup(L)) { PE.toast("Select a layer (not a group) to copy its style"); return; }
		var s = PE.styleOf(L); s.name = L.name; s.t = Date.now();
		try { localStorage.setItem(SKEY, JSON.stringify(s)); } catch (e) { PE.toast("Could not keep the style (browser storage is full)"); return; }
		PE.toast("Copied the style of “" + L.name + "” (" + styleText(s) + "). Paste it on any layer, in any tab, even after a reload: " + SK + "V");
	};
	PE.hasStyleClip = function () { return !!readStyle(); };
	PE.styleClipText = function () { var s = readStyle(); return s ? "“" + (s.name || "a layer") + "”: " + styleText(s) : ""; };
	PE.pasteLayerStyle = function (L) {
		var s = readStyle(); if (!s) { PE.toast("Copy a style first: right-click a layer → Copy layer style (" + SK + "C)"); return; }
		if (!PE.doc) { PE.toast("Open an image first"); return; }
		var picked = PE.multi && PE.multi().length > 1 ? PE.multi() : [L || PE.active()], set = [];
		picked.forEach(function (x) { if (!x) return; (PE.isGroup(x) ? PE.descendants(x) : [x]).forEach(function (y) { if (!PE.isGroup(y) && set.indexOf(y) < 0) set.push(y); }); });
		var locked = set.filter(function (y) { return y.locked; }).length; set = set.filter(function (y) { return !y.locked; });
		if (!set.length) { PE.toast(locked ? "That layer is locked" : "Select a layer first"); return; }
		set.forEach(function (y) { y.fx = clone(s.fx); y.adj = clone(s.adj); y.opacity = s.opacity == null ? 1 : +s.opacity; y.blend = s.blend || "source-over"; });
		PE.invalidate(); PE.commit("Paste layer style"); PE.emit("layers"); PE.emit("active");
		PE.toast("Pasted the style of “" + (s.name || "a layer") + "” on " + (set.length > 1 ? set.length + " layers" : "“" + set[0].name + "”") + (locked ? " (" + locked + " locked layer" + (locked > 1 ? "s" : "") + " left alone)" : ""));
	};

	/* ---------- layer clipboard (several layers / groups), in memory + IndexedDB ---------- */
	var KEYS = ["name", "type", "cx", "cy", "sx", "sy", "rot", "visible", "opacity", "blend", "locked", "collapsed", "_pad", "_amw", "_drawnFont", "maskOff"];
	var JKEYS = ["text", "eq", "shape", "crop", "fx", "adj", "src"];
	var LC = null, lcRec = null, lcLoaded = false;
	function idb(fn) { return new Promise(function (res, rej) { var r = indexedDB.open("mes-photo-editor", 1); r.onupgradeneeded = function () { r.result.createObjectStore("kv"); }; r.onsuccess = function () { var db = r.result; var st = db.transaction("kv", "readwrite").objectStore("kv"); Promise.resolve(fn(st)).then(res, rej); }; r.onerror = function () { rej(r.error); }; }); }
	function rq(r) { return new Promise(function (res, rej) { r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; }); }
	try { idb(function (st) { return rq(st.get("layerclip")); }).then(function (r) { lcLoaded = true; if (r && r.items && !LC) lcRec = r; }).catch(function () { lcLoaded = true; }); } catch (e) { lcLoaded = true; }
	function hasLayerClip() { return !!(LC || lcRec); }
	PE.hasLayerClip = hasLayerClip;
	/* the selected layers, groups counted once (a layer inside a picked group comes with its group) */
	function pickedRoots() {
		if (!PE.doc) return []; var m = PE.multi ? PE.multi() : [], list = m.length > 1 ? m : (PE.active() ? [PE.active()] : []);
		return list.filter(function (L) { for (var p = L._p; p; p = p._p) if (list.indexOf(p) >= 0) return false; return true; });
	}
	function blockList(roots) { var set = new Set(); roots.forEach(function (R) { PE.blockOf(R).forEach(function (x) { set.add(x); }); }); return PE.doc.layers.filter(function (x) { return set.has(x); }); }
	function snapItem(L) {
		var m = {}; KEYS.forEach(function (k) { if (L[k] !== undefined) m[k] = L[k]; }); JKEYS.forEach(function (k) { if (L[k]) m[k] = clone(L[k]); });
		var c = PE.mk(L.canvas.width, L.canvas.height); c.getContext("2d").drawImage(L.canvas, 0, 0); var mk2 = null; if (L.mask) { mk2 = PE.mk(L.mask.width, L.mask.height); mk2.getContext("2d").drawImage(L.mask, 0, 0); }
		return { id: L.id, group: L.group || null, meta: m, canvas: c, mask: mk2 };
	}
	function makeClip(roots) { var list = blockList(roots); return { t: Date.now(), w: PE.doc.w, h: PE.doc.h, from: PE.doc.name || "Untitled", n: roots.length, items: list.map(snapItem) }; }
	function toBlob(c) { return new Promise(function (res) { c.toBlob(function (b) { res(b); }, "image/png"); }); }
	function saveClip(clip) {
		var jobs = clip.items.map(function (it) { return Promise.all([toBlob(it.canvas), it.mask ? toBlob(it.mask) : null]).then(function (bs) { return { id: it.id, group: it.group, meta: it.meta, png: bs[0], mask: bs[1] }; }); });
		Promise.all(jobs).then(function (items) { if (LC !== clip) return; var rec = { t: clip.t, w: clip.w, h: clip.h, from: clip.from, n: clip.n, items: items }; return idb(function (st) { return rq(st.put(rec, "layerclip")); }); }).catch(function () {});
	}
	function loadClip() {
		if (LC) return Promise.resolve(LC); if (!lcRec) return Promise.resolve(null);
		var rec = lcRec;
		return Promise.all(rec.items.map(function (it) {
			var dec = function (b) { if (!b) return Promise.resolve(null); return createImageBitmap(b).then(function (bm) { var c = PE.mk(bm.width, bm.height); c.getContext("2d").drawImage(bm, 0, 0); return c; }); };
			return Promise.all([dec(it.png), dec(it.mask)]).then(function (cs) { return { id: it.id, group: it.group, meta: it.meta, canvas: cs[0], mask: cs[1] }; });
		})).then(function (items) { LC = { t: rec.t, w: rec.w, h: rec.h, from: rec.from, n: rec.n, items: items, newest: false }; return LC; });
	}
	PE.copyLayers = function (quiet, only) {   // only = these layers (right-click menu), else the picked ones
		if (!PE.doc) { PE.toast("Open an image first"); return null; } var roots = only && only.length ? only.slice() : pickedRoots(); if (!roots.length) { PE.toast("Select a layer first"); return null; }
		LC = makeClip(roots); LC.newest = true; lcRec = null; saveClip(LC); if (PE.ownCopy) PE.ownCopy();   // Ctrl+V now pastes these, not an older picture on the system clipboard
		if (!quiet) PE.toast("Copied " + (roots.length > 1 ? roots.length + " layers" : PE.isGroup(roots[0]) ? "the group “" + roots[0].name + "”" : "“" + roots[0].name + "”") + ". Paste in any tab: " + MOD + "V (or Layer → Paste layers)");
		return LC;
	};
	PE.layerClipNewest = function () { return !!(LC && LC.newest); };
	PE.layerClipOld = function () { if (LC) LC.newest = false; };   // a picture / single layer was copied since (app.js)
	/* put the clip's layers into the shown document, above the active layer, in its group. Same canvas size = same spot, else the same spot
	 * relative to the centre. Returns the new top-level layers. */
	function insertClip(clip, label) {
		var d = PE.doc; if (!d || !clip || !clip.items.length) return [];
		var dx = clip.w === d.w ? 0 : (d.w - clip.w) / 2, dy = clip.h === d.h ? 0 : (d.h - clip.h) / 2, map = {}, made = [];
		clip.items.forEach(function (it) {
			if (!it.canvas) return; var m = it.meta, L = PE.makeLayer({ canvas: it.canvas === null ? null : cloneC(it.canvas), type: m.type, name: m.name, text: m.text ? clone(m.text) : null });
			KEYS.forEach(function (k) { if (m[k] !== undefined) L[k] = m[k]; }); JKEYS.forEach(function (k) { if (m[k]) L[k] = clone(m[k]); });
			if (L.src) L.src = Object.assign({}, L.src, { copy: true }); L.mask = it.mask ? cloneC(it.mask) : null; L.cx += dx; L.cy += dy;
			map[it.id] = L; made.push({ L: L, g: it.group });
		});
		var A = PE.active(), at = A ? d.layers.indexOf(A) + 1 : d.layers.length, parent = A ? A.group || null : null;
		made.forEach(function (o) { o.L.group = o.g && map[o.g] ? map[o.g].id : parent; });
		var list = made.map(function (o) { return o.L; }); Array.prototype.splice.apply(d.layers, [at, 0].concat(list));
		var roots = list.filter(function (L) { return L.group === parent; }); d.activeId = roots[roots.length - 1].id; PE.relink();
		PE.commit(label || ("Paste " + (roots.length > 1 ? roots.length + " layers" : "layer"))); if (PE.setMulti) PE.setMulti(roots.length > 1 ? roots.map(function (L) { return L.id; }) : []);
		PE.emit("layers"); PE.invalidate(); if (PE.setTool) PE.setTool("move"); return roots;
	}
	function cloneC(c) { var n = PE.mk(c.width, c.height); n.getContext("2d").drawImage(c, 0, 0); return n; }
	PE.pasteLayers = function () {
		if (!PE.doc) { pasteAsNewDoc(); return; }
		if (!hasLayerClip()) { PE.toast("Copy layers first: select them and press " + MOD + "C (or Layer → Copy layers)"); return; }
		loadClip().then(function (clip) { if (!clip) { PE.toast("Nothing to paste"); return; } var r = insertClip(clip); if (r.length) PE.toast("Pasted " + (r.length > 1 ? r.length + " layers" : "“" + r[0].name + "”") + " from “" + clip.from + "”"); }).catch(function () { PE.toast("Could not read the copied layers"); });
	};
	/* a new tab the size of the copied layers' picture */
	function pasteAsNewDoc() {
		if (!hasLayerClip()) { PE.toast("Copy layers first (select them, " + MOD + "C)"); return; }
		loadClip().then(function (clip) { if (!clip) return; if (!PE.newDoc(clip.w, clip.h, null, (clip.from || "Untitled") + " (copy)")) return; var d = PE.doc, blank = d.layers[0]; insertClip(clip, "Paste layers"); d.layers = d.layers.filter(function (L) { return L !== blank; }); PE.relink(); PE.commit("New image from copied layers"); PE.historyStartHere(); PE.fit(); PE.emit("layers"); });
	}
	PE.pasteAsNewDoc = pasteAsNewDoc;
	/* Move / Copy the selected layers into another tab (the target tab is shown afterwards) */
	function moveLayersTo(t, move) {
		if (!t || t === cur) return; var roots = pickedRoots(); if (!roots.length) { PE.toast("Select the layers to " + (move ? "move" : "copy") + " first"); return; }
		var lockedRoot = move && roots.some(function (L) { return L.locked; }); if (lockedRoot) { PE.toast("A selected layer is locked: unlock it to move it (or copy it instead)"); return; }
		PE.flushPending(); var clip = makeClip(roots), name = PE.tabName(t), from = PE.doc.name || "Untitled";
		if (move) {
			var d = PE.doc, gone = new Set(blockList(roots)); d.layers = d.layers.filter(function (L) { return !gone.has(L); });
			if (!d.layers.length) d.layers.push(PE.makeLayer({ name: "Layer 1" })); d.activeId = d.layers[d.layers.length - 1].id; PE.relink(); if (PE.setMulti) PE.setMulti([]);
			PE.commit("Move " + (roots.length > 1 ? roots.length + " layers" : "layer") + " to “" + name + "”");
		}
		if (!PE.switchTab(t)) return;
		var r = insertClip(clip, (move ? "Move in " : "Copy in ") + (roots.length > 1 ? roots.length + " layers" : "layer") + " from “" + from + "”");
		PE.toast((move ? "Moved " : "Copied ") + (r.length > 1 ? r.length + " layers" : "“" + (r[0] && r[0].name) + "”") + " here from “" + from + "”" + (move ? " (Undo in each tab puts it back)" : ""));
	}
	PE.moveLayersTo = moveLayersTo;
	/* menu helpers for app.js */
	PE.tabTargets = function () { return tabs.filter(function (t) { return t !== cur; }).map(function (t) { return { t: t, name: PE.tabName(t) }; }); };
	PE.layerTabItems = function () {
		var o = PE.tabTargets(), items = [];
		o.forEach(function (x) { items.push({ label: "Move to “" + x.name + "”", act: function () { moveLayersTo(x.t, true); } }); });
		o.forEach(function (x) { items.push({ label: "Copy to “" + x.name + "”", act: function () { moveLayersTo(x.t, false); } }); });
		return items;
	};
	/* Layer → Move layers to… : a small chooser */
	PE.dlgMoveLayers = function (move) {
		var o = PE.tabTargets(); if (!o.length) { PE.toast("Open another picture or project first (File → Open, or ＋ next to the tabs): the layers move into that tab"); return; }
		if (!pickedRoots().length) { PE.toast("Select the layers first (Ctrl-click to pick several)"); return; }
		var w = el("div", "pe-fx"); w.appendChild(el("p", "pe-hint2", (move ? "Move" : "Copy") + " the selected layers into:"));
		var m; o.forEach(function (x) { var b = el("button", "pe-btn pe-tabpick", esc(x.name)); b.type = "button"; b.addEventListener("click", function () { m.close(); moveLayersTo(x.t, move); }); w.appendChild(b); });
		w.appendChild(el("p", "pe-hint2", "Their size, place, text, masks and styles come along. Text stays editable. Undo works in each tab."));
		m = PE.modal({ title: move ? "Move layers to another tab" : "Copy layers to another tab", body: w, buttons: [{ label: "Cancel", act: function (mm) { mm.close(); } }] });
	};
	if (window.PEdebug === undefined) window.PEtabs = { tabs: function () { return tabs; }, cur: function () { return cur; } };
})();

/* Compact header (2026-12-01): the header took four rows (menus + search, a row of buttons, the tab strip, the tool options). Compact (the default)
   puts the tab strip up in the menu row, makes the search box small until it is clicked, and moves the buttons people rarely press (Link,
   Cloud, Full screen, Simple, the file name already shown on the tab) into a ⋯ More menu. "Show all buttons" in that menu brings the old header back. */
(function () {
	"use strict";
	var PE = window.PE; if (!PE) return;
	var KEY = "mes-photo-editor:compact";
	function $(id) { return document.getElementById(id); }
	function on() { try { return localStorage.getItem(KEY) !== "0"; } catch (e) { return true; } }
	function apply(c) {
		var root = $("pe"), top = root && root.querySelector(".pe-top"), tabs = $("pe-tabs"), opts = $("pe-opts"), search = $("pe-searchw"); if (!top || !tabs) return;
		root.classList.toggle("pe-compact", c);
		if (tabs.parentNode === top) root.insertBefore(tabs, opts);   // 2026-12-05: the tabs always have their own row (hideable), the top row stays one line
		var b = $("pe-compactbtn"); if (b) { b.hidden = c; }
		if (PE.fitTop) setTimeout(PE.fitTop, 0);
		window.dispatchEvent(new Event("resize"));
	}
	function set(c) { try { if (c) localStorage.removeItem(KEY); else localStorage.setItem(KEY, "0"); } catch (e) {} apply(c); }
	PE.setCompactHeader = set; PE.isCompactHeader = on;
	/* tab row: shown / hidden (localStorage "0" = hidden); while hidden a "▾ <tab name>" button in the top row brings it back */
	var TKEY = "mes-photo-editor:tabsrow";
	function tabsOn() { try { return localStorage.getItem(TKEY) !== "0"; } catch (e) { return true; } }
	function applyTabs(v) { var root = $("pe"); if (root) root.classList.toggle("pe-notabs", !v); label(); if (PE.fitTop) PE.fitTop(); window.dispatchEvent(new Event("resize")); }
	PE.setTabsRow = function (v) { try { if (v) localStorage.removeItem(TKEY); else localStorage.setItem(TKEY, "0"); } catch (e) {} applyTabs(v); };
	function label() {
		var b = $("pe-tabsshow"), strip = $("pe-tabs"); if (!b || !strip) return;
		var n = strip.querySelectorAll(".pe-tab").length, cur = strip.querySelector(".pe-tab.is-on .pe-tab-n");
		b.hidden = strip.hidden || !n;
		b.textContent = "▾ " + (cur ? cur.textContent : "Tabs") + (n > 1 ? " (+" + (n - 1) + ")" : "");
		b.title = "Switch tab, open a new one, or show the row of tabs" + (n > 1 ? " (" + n + " open)" : "");
	}
	PE.onTabsDrawn = function () { label(); fitTop(); };
	/* keep the top row on ONE line when it can: if it wraps, try icons-only for Blur / hide, Adjust and Copy; if it still wraps, give the labels back
	   (a second row is better than squeezed buttons). Never sideways scrolling. */
	var fitting = false;
	function oneRow() { var mb = $("pe-menubar"), ex = $("pe-export"); return !mb || !ex || !ex.offsetWidth || Math.abs(ex.getBoundingClientRect().top - mb.getBoundingClientRect().top) < 12; }
	function fitTop() {
		var root = $("pe"); if (!root || fitting) return; fitting = true;
		root.classList.remove("pe-tight");
		if (root.classList.contains("pe-compact") && !oneRow()) { root.classList.add("pe-tight"); if (!oneRow()) root.classList.remove("pe-tight"); }
		fitting = false;
	}
	PE.fitTop = fitTop;
	var lastW = 0, fitT = 0;
	function watch() { var root = $("pe"); if (!root || !window.ResizeObserver) return; new ResizeObserver(function () { var w = root.clientWidth; if (w === lastW) return; lastW = w; later(); }).observe(root);
		var tr = root.querySelector(".pe-top-r"); if (tr && window.MutationObserver) new MutationObserver(function () { if (!fitting) later(); }).observe(tr, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["hidden"] }); }   // button labels change (Full window -> Exit full window, saved ...)
	function later() { clearTimeout(fitT); fitT = setTimeout(fitTop, 60); }
	function click(id) { var e = $(id); if (e) e.click(); }
	function menu(btn) {
		var r = btn.getBoundingClientRect(), simple = PE.isSimple && PE.isSimple(), cloud = $("mcl-btn-photo");
		var items = [
			{ label: "🔗 Get a link to this picture", act: function () { click("pe-share"); } }
		];
		if (cloud) items.push({ label: "☁ Cloud: save / open a project", act: function () { cloud.click(); } });
		items.push("-", { label: "⛶ Full screen", key: "Shift+F", act: function () { click("pe-fsbtn"); } });
		if ($("pe-simplebtn")) items.push({ label: simple ? "✨ Leave Simple mode" : "✨ Simple mode", act: function () { click("pe-simplebtn"); } });
		items.push("-", { label: "▾ Show all buttons (taller header)", act: function () { set(false); PE.toast("All buttons shown. The ▴ button at the right makes the header compact again"); } });
		PE.popMenu(items, Math.max(8, r.right - 260), r.bottom + 2);
	}
	function init() {
		var tr = document.querySelector("#pe .pe-top-r"), exp = $("pe-export"); if (!tr || $("pe-more")) return;
		var m = document.createElement("button"); m.type = "button"; m.className = "pe-ib pe-ib--txt"; m.id = "pe-more"; m.textContent = "⋯"; m.title = "More: Link, Cloud, Full screen, Simple mode"; m.setAttribute("aria-label", "More buttons"); m.setAttribute("data-noico", "");
		m.addEventListener("click", function () { menu(m); });
		var c = document.createElement("button"); c.type = "button"; c.className = "pe-ib"; c.id = "pe-compactbtn"; c.textContent = "▴"; c.title = "Compact header: tabs in the menu row, rarely used buttons in a ⋯ menu"; c.setAttribute("aria-label", "Compact header"); c.setAttribute("data-noico", "");
		c.addEventListener("click", function () { set(true); });
		tr.insertBefore(m, exp || null); tr.appendChild(c);
		var ts = document.createElement("button"); ts.type = "button"; ts.className = "pe-ib pe-ib--txt"; ts.id = "pe-tabsshow"; ts.hidden = true; ts.setAttribute("data-noico", "");
		ts.addEventListener("click", function () {   // a menu of the open tabs: pick one straight away, or bring the row back
			var r = ts.getBoundingClientRect(), list = PE.tabs ? PE.tabs() : [], cur = PE.tabCurrent ? PE.tabCurrent() : null;
			var items = list.map(function (t) { return { label: (t === cur ? "✓ " : "\u2003 ") + PE.tabName(t), act: function () { if (t !== cur) PE.switchTab(t); } }; });
			items.push("-", { label: "＋ New image…", act: function () { PE.dlgNew(); } }, { label: "Open picture / PSD / project…", act: function () { PE.pickOpen(); } }, "-", { label: "▾ Show the row of tabs", act: function () { PE.setTabsRow(true); } });
			PE.popMenu(items, r.left, r.bottom + 2);
		});
		var top = document.querySelector("#pe .pe-top"); if (top) top.insertBefore(ts, $("pe-searchw"));
		applyTabs(tabsOn()); watch(); setTimeout(fitTop, 300);
		var cp = $("pe-copy"); if (cp && exp) tr.insertBefore(cp, exp);   // Copy always sits right before Export (shown in both header styles)
		apply(on());
	}
	if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { setTimeout(init, 0); }); else setTimeout(init, 0);
})();

/* MES Photo Editor -- Effects menu: lightning, rain, snow, light rays, lens flare, sparkles and fire glow, drawn by /main_js/vfx.js (MESVfx) onto a
 * NEW layer the size of the image. The window shows the effect live on the picture; the small picture in it has dots to drag (where the bolt starts
 * and ends, where the light comes from); "New shape" draws another random bolt / pattern. Add = one undo step; Cancel / ✕ removes the layer again.
 * The settings are remembered per effect (PE.savedParams["fx:<kind>"]). */
(function () {
	"use strict";
	var PE = window.PE, X = window.MESVfx; if (!PE) return;
	var el = PE.el, esc = PE.esc;
	PE.EFFECTS = X ? X.KINDS.filter(function (K) { return !K.video; }) : [];
	var SCREEN = { lightning: 1, rays: 1, flare: 1, sparkles: 1, fire: 1 };
	PE.dlgEffect = function (kind) {
		if (!X) { PE.toast("The effects could not load: reload the page"); return; }
		var d = PE.doc; if (!d) { PE.toast("Open or create an image first"); return; }
		var K = X.kind(kind) || PE.EFFECTS[0], prevActive = d.activeId, L = null, st = {}, seed = Math.floor(Math.random() * 1e6), p, f, timer = 0;
		var wrap = el("div", "pe-fxdlg"), kinds = el("div", "pe-fx-kinds"), formBox = el("div"), pv = el("canvas", "pe-fx-pv"), tools = el("div", "pe-cs-chips");
		PE.EFFECTS.forEach(function (Q) { var b = el("button", "pe-btn pe-btn--sm", "<span aria-hidden=\"true\">" + Q.ico + "</span> " + esc(Q.name)); b.type = "button"; b.dataset.k = Q.k; b.title = Q.desc; b.addEventListener("click", function () { setKind(Q.k); }); kinds.appendChild(b); });
		var nb = el("button", "pe-btn pe-btn--sm", "🎲 New shape"); nb.type = "button"; nb.title = "Draw another random bolt / pattern with the same settings"; nb.addEventListener("click", function () { seed = Math.floor(Math.random() * 1e6); redraw(); });
		var rb = el("button", "pe-btn pe-btn--sm", "Reset settings"); rb.type = "button"; rb.addEventListener("click", function () { p = X.norm(K.k); build(); redraw(); });
		tools.appendChild(nb); tools.appendChild(rb);
		var hint = el("p", "pe-hint2", "");
		wrap.appendChild(kinds); wrap.appendChild(pv); wrap.appendChild(hint); wrap.appendChild(formBox); wrap.appendChild(tools);
		wrap.appendChild(el("p", "pe-hint2", "It goes on a new layer of its own: move it, scale it, lower its opacity, mask parts of it or delete it like any layer."));
		// the small picture with the draggable points
		var base = null, pw = 0, ph = 0;
		function snapBase() { var full = PE.flatten(), s = Math.min(1, 420 / Math.max(full.width, full.height)); pw = Math.max(1, Math.round(full.width * s)); ph = Math.max(1, Math.round(full.height * s)); base = PE.mk(pw, ph); base.getContext("2d").drawImage(full, 0, 0, pw, ph); }
		function drawPv() {
			if (!base) return; pv.width = pw; pv.height = ph; var x = pv.getContext("2d"); x.drawImage(base, 0, 0);
			X.draw(x, K.k, p, pw, ph, 0, seed, { anim: false });
			(K.pts || []).forEach(function (q) { var px = p[q[0]] * pw, py = p[q[1]] * ph; x.beginPath(); x.arc(px, py, 7, 0, Math.PI * 2); x.fillStyle = "#ffffff"; x.fill(); x.lineWidth = 2.5; x.strokeStyle = "#7c3aed"; x.stroke(); x.font = "600 11px Arial,sans-serif"; x.fillStyle = "#fff"; x.strokeStyle = "rgba(0,0,0,.7)"; x.lineWidth = 3; x.strokeText(q[2], px + 10, py + 4); x.fillText(q[2], px + 10, py + 4); });
		}
		var drag = null;
		function at(e) { var r = pv.getBoundingClientRect(); return { x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) }; }
		pv.addEventListener("pointerdown", function (e) {
			if (!K.pts) return; var q = at(e), best = null, bd = 1e9, r = pv.getBoundingClientRect();
			K.pts.forEach(function (P2) { var dd = Math.hypot((p[P2[0]] - q.x) * r.width, (p[P2[1]] - q.y) * r.height); if (dd < bd) { bd = dd; best = P2; } });
			if (!best) return; drag = best; e.preventDefault(); try { pv.setPointerCapture(e.pointerId); } catch (er) {} p[drag[0]] = q.x; p[drag[1]] = q.y; redraw();
		});
		pv.addEventListener("pointermove", function (e) { if (!drag) return; var q = at(e); p[drag[0]] = q.x; p[drag[1]] = q.y; redraw(); });
		pv.addEventListener("pointerup", function () { drag = null; }); pv.addEventListener("pointercancel", function () { drag = null; });
		function build() {
			var defs = (X.PARAMS[K.k] || []).map(function (q) { return q[2] === "color" ? { k: q[0], label: q[1], type: "color", val: p[q[0]] } : q[2] === "check" ? { k: q[0], label: q[1], type: "check", val: !!p[q[0]] } : { k: q[0], label: q[1], type: "range", min: q[3], max: q[4], step: q[5], val: p[q[0]] }; }).filter(function (q) { return !/\(video\)/.test(q.label); });
			f = PE.form(defs, function () { Object.assign(p, f.get()); redraw(); }); formBox.innerHTML = ""; formBox.appendChild(f.el);
			Array.prototype.forEach.call(kinds.children, function (b) { b.setAttribute("aria-pressed", b.dataset.k === K.k ? "true" : "false"); });
			hint.textContent = K.pts ? "Drag the " + (K.pts.length > 1 ? "dots" : "dot") + " on the small picture: " + K.pts.map(function (q) { return q[2].toLowerCase(); }).join(" and ") + "." : "";
		}
		function paintLayer() {
			timer = 0; if (!L) return; var x = L.canvas.getContext("2d"); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, L.canvas.width, L.canvas.height);
			X.draw(x, K.k, p, L.canvas.width, L.canvas.height, 0, seed, { anim: false }); PE.touch(L);
		}
		function redraw() { drawPv(); if (!timer) timer = setTimeout(paintLayer, 40); }
		function setKind(k) {
			K = X.kind(k) || K; p = X.norm(K.k, PE.savedParams["fx:" + K.k]);
			if (L) { L.name = K.name; L.blend = SCREEN[K.k] ? "screen" : "source-over"; PE.emit("layers"); }
			build(); redraw();
		}
		function removeLayer() { if (!L) return; d.layers = d.layers.filter(function (x) { return x !== L; }); L = null; d.activeId = prevActive; PE.relink(); PE.emit("layers"); PE.invalidate(); }
		snapBase(); p = X.norm(K.k, PE.savedParams["fx:" + K.k]);
		L = PE.makeLayer({ name: K.name }); L.blend = SCREEN[K.k] ? "screen" : "source-over"; L.src = PE.mkSrc({ how: "made" }, d.w, d.h);
		PE.addLayer(L); build(); drawPv(); paintLayer();
		PE.modal({ title: "Add an effect", body: wrap, noFocus: true, clear: true, cls: "pe-fx-modal", onClose: function () { if (!st.done) removeLayer(); }, buttons: [
			{ label: "Cancel", act: function (m) { m.close(); } },
			{ label: "Add layer", primary: true, act: function (m) { clearTimeout(timer); paintLayer(); st.done = true; PE.savedParams["fx:" + K.k] = Object.assign({}, p); m.close(); PE.setActive(L.id); PE.commit("Add " + K.name.toLowerCase()); PE.toast(K.name + " added as a new layer"); } }] });
	};
})();

/* MES Photo Editor -- mes.fm/photo-editor. UI: menus, tool + options bars, colour / layers / history panels, files (open, drop, paste, PSD, project),
 * shortcuts, autosave. Engine = core.js (layers, history, selection), tools.js / tools2.js, dialogs.js; pixel maths = lib.js (MESPixel, node-tested). */
(function () {
	"use strict";
	var $ = function (id) { return document.getElementById(id); };
	var root = $("pe"); if (!root) return;
	var PE = window.PE, P = window.MESPixel, I = window.MESImg, el = PE.el, esc = PE.esc;
	var KEY = "mes-photo-editor:v1";
	function sget() { try { return JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { return {}; } }
	function sset(o) { try { var c = sget(); for (var k in o) c[k] = o[k]; localStorage.setItem(KEY, JSON.stringify(c)); } catch (e) {} }
	PE.els = { root: root, main: $("pe-main"), over: $("pe-over"), textedit: $("pe-textedit"), stage: $("pe-stage") };
	PE.toast = function (t, ms) { var e = document.querySelector(".tu-toast"), host = document.fullscreenElement || document.webkitFullscreenElement || document.body; if (!e) { e = document.createElement("div"); e.className = "tu-toast"; } if (e.parentNode !== host) host.appendChild(e); e.textContent = t; e.classList.add("tu-toast--show"); clearTimeout(PE.toast.t); PE.toast.t = setTimeout(function () { e.classList.remove("tu-toast--show"); }, ms || 2600); };
	var S = sget();

	/* ---------- colours ---------- */
	PE.fg = S.fg || "#e53935"; PE.bg = S.bg || "#ffffff"; var recent = S.recent || [];
	PE.setFg = function (c) { PE.fg = c; pushRecent(c); PE.emit("color"); sset({ fg: c }); };
	PE.setBg = function (c) { PE.bg = c; PE.emit("color"); sset({ bg: c }); };
	function pushRecent(c) { recent = [c].concat(recent.filter(function (x) { return x !== c; })).slice(0, 12); sset({ recent: recent }); }
	var PALETTE = ["#e53935", "#fb8c00", "#ffeb3b", "#43a047", "#1e88e5", "#8e24aa", "#ffffff", "#9e9e9e", "#000000"];

	/* ---------- stage size ---------- */
	function resize() { var r = PE.els.stage.getBoundingClientRect(), v = PE.view; v.w = Math.max(10, Math.floor(r.width)); v.h = Math.max(10, Math.floor(r.height)); v.dpr = Math.min(3, window.devicePixelRatio || 1); [PE.els.main, PE.els.over].forEach(function (c) { c.style.width = v.w + "px"; c.style.height = v.h + "px"; }); if (PE.doc && PE.autoFit) PE.fit(null, PE.fitGrow); else PE.invalidate(); }
	new ResizeObserver(resize).observe(PE.els.stage);
	var _fit = PE.fit; PE.fit = function (p, grow) { PE.autoFit = true; PE.fitGrow = !!grow; _fit(p, PE.fitGrow); }; PE.fitScreen = function () { PE.fit(null, true); }; var _sz = PE.setZoom; PE.setZoom = function (z, x, y) { PE.autoFit = false; _sz(z, x, y); }; var _pb = PE.panBy; PE.panBy = function (dx, dy) { PE.autoFit = false; _pb(dx, dy); };

	/* ---------- tool bar ---------- */
	var ORDER = ["move", "marquee", "lasso", "wand", "crop", "layercrop", "brush", "smudge", "eraser", "clone", "retouch", "blur", "objerase", "bucket", "gradient", "eyedropper", "text", "equation", "shape", "hand", "zoom"];
	var HELP = {
		move: "Move, resize and rotate layers. Drag a layer to move it. Several at once: Ctrl / Cmd- or Shift-click layers on the picture (or in the Layers panel), or drag a box on empty canvas (or from outside the picture) to pick every layer it touches; Shift-drag a box adds to the selection. Then drag any of them to move them all, or drag the handles of the combined box to resize them together (rotating works on one layer at a time). While moving or resizing, the layer snaps to the canvas edges and centre (magenta guides) and to other layers' edges and centres (cyan guides); hold Ctrl (or Alt while moving) to place freely. Shift while moving keeps to one direction; on a handle, Shift switches between keeping and changing the proportions and Alt resizes from the centre. Drag just outside a corner to rotate. Arrow keys nudge the selection by 1 px (Shift = 10 px). Double-click a text to edit it.",
		marquee: "Draw a rectangle or ellipse selection. Anything you then do (fill, delete, adjust, copy) only touches the selection. Shift while dragging = square or circle, Shift-drag on an existing selection = add to it, Alt = subtract. Drag inside a selection to move it, click once to deselect. Feather softens the edge.",
		lasso: "Select any shape. Freehand: drag around the area. Polygon: click each corner, then double-click or press Enter to close. Use the Mode buttons to add to, subtract from or intersect an existing selection.",
		wand: "Click a colour to select every touching pixel of a similar colour. Raise Tolerance to include more shades. Click the background, press Delete, then export as PNG for a transparent background.",
		crop: "Cut the picture down to part of it. Drag the box or its handles, pick a ratio in the option bar if you want one, then press Enter or Apply. Everything outside the box is removed.",
		brush: "Paint with the foreground colour. [ and ] change the size, Shift-click draws a straight line from the last point. Opacity, hardness and size are in the option bar. On a layer mask the brush reveals the layer.",
		smudge: "Drag to smear colours along, like pulling a finger through wet paint. Strength decides how far the colour is carried; Size and Hardness work like the brush.",
		eraser: "Erase pixels on the active layer (they become transparent). Same size and hardness controls as the brush. On a layer mask the eraser hides parts of the layer without destroying them.",
		clone: "Copy one part of the picture over another. Alt-click to choose the source spot, then paint where the copy should go. Good for removing blemishes, dust and small objects.",
		retouch: "Paint to blur, sharpen, lighten, darken or change the saturation only where you drag. Choose the effect and its strength in the option bar.",
		objerase: "Magic eraser / watermark remover (AI). Paint over the watermark or thing you want gone (or choose Box and drag a box) (Alt un-paints), then press Enter or the Erase button. The AI fills the area from its surroundings. Works best on small objects against plain or repeating backgrounds. The model downloads once on first use.",
		bucket: "Click an area to fill it with the foreground colour. Tolerance decides how similar a colour must be to be filled. With a selection active, only the selection is filled.",
		gradient: "Drag from where the gradient should start to where it should end. It blends the foreground and background colours and respects any selection.",
		eyedropper: "Press and drag over the picture: a magnifier follows the pointer and shows the pixels, the colour and its hex code; let go to use it as the foreground colour (Alt = background). Sample = 1 pixel or the average of a 3 × 3 / 5 × 5 area; All layers = the colour you see, off = only the selected layer. With Confirm with a button, letting go leaves a Use this colour / Cancel bar and you can drag again to move the sample point. The 💉 buttons next to the colour wells and the option bar colours do the same for one pick.",
		text: "Click empty canvas to add a text; click an existing text to edit it right on the picture. The caret goes where you click; drag to select, double-click selects a word, triple-click a line, Shift-click extends. Enter starts a new line; Ctrl+Enter, Esc or a click outside finishes. The option bar (font, size, colour, outline, box...) changes the selected text layer live, also while you type, and the whole edit is one undo step. Drag the white pills on the sides of the blue box to change its width (the words re-wrap); with the Move tool the corners make the text bigger or smaller. Each text is its own layer, so you can move, scale and rotate it later.",
		equation: "Insert a maths equation. Click where it goes, type LaTeX (a live preview appears), then Insert. Click an existing equation to edit it. Equations stay sharp when enlarged.",
		shape: "Draw rectangles, rounded boxes, ellipses, lines, arrows, callouts, numbered step badges, highlights and blur / hide areas. Shift = square or straight line. Outline uses the foreground colour, fill uses the background colour. Each shape lands on its own layer.",
		hand: "Drag to pan around a zoomed-in picture. You can also hold Space with any tool, or use the middle mouse button.",
		zoom: "Click to zoom in, Alt-click to zoom out. Ctrl + mouse wheel also zooms, and Ctrl+0 fits the picture to the window.",
		blur: "Blur, pixelate (mosaic) or cover part of the picture, e.g. to hide text, a name, a face, a licence plate, an e-mail address or a password (censor / redact / anonymise). Drag a box over it: it is blurred at once. Choose Blur, Pixelate or Solid colour and the Strength in the bar above; each area is its own layer, so click it later to change it, move it with the Move tool, or delete it. Ctrl+Z undoes it. With a selection already made, choosing this tool blurs the selection.",
		layercrop: "Crops ONE layer without deleting anything (like Camtasia): drag the edges or corners of the purple box to hide the sides of the selected layer, drag inside the box to slide what shows. The hidden part is kept, so Show whole layer brings it back any time. Then use the Move tool to place the layer; the crop moves with it."
	};
	var UI = S.ui || { tw: true, sw: 17.5, side: "r", hide: false }; if (!UI.tws) UI.tws = 15.5; if (!UI.tside) UI.tside = "l";
	if (UI.twv !== 8) { UI.tw = true; UI.twv = 8; }   // round 8: the tool names show by default (people could not tell the icons apart); collapsing is still one click
	function saveUI() { sset({ ui: UI }); }
	function closeHelp() { var h = root.querySelector(".pe-help"); if (h) h.remove(); }
	function showHelp(id, anchor) {
		closeHelp(); var t = PE.tools[id]; if (!t) return; var h = el("div", "pe-help"), r = anchor.getBoundingClientRect(), rr = root.getBoundingClientRect();
		h.setAttribute("role", "dialog"); h.innerHTML = '<div class="pe-help-t">' + esc(t.icon) + " " + esc(t.name) + (t.key ? ' <kbd>' + esc(t.key.toUpperCase()) + "</kbd>" : "") + '</div><p>' + esc(HELP[id] || t.hint || "") + '</p><button type="button" class="pe-btn pe-btn--sm">Got it</button>';
		h.querySelector("button").addEventListener("click", closeHelp); root.appendChild(h);
		var top = Math.max(4, Math.min(r.top - rr.top - 8, rr.height - h.offsetHeight - 8)); h.style.top = top + "px"; h.style.left = (UI.side === "l" && !UI.hide ? 4 : (r.right - rr.left + 8)) + "px";
		if (UI.side === "l" && !UI.hide) h.style.left = (r.right - rr.left + 8) + "px";
	}
	document.addEventListener("mousedown", function (e) { if (!e.target.closest || (!e.target.closest(".pe-help") && !e.target.closest(".pe-thelp"))) closeHelp(); });
	document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeHelp(); });
	function applyUI() {
		var main = root.querySelector(".pe-main"), tools = $("pe-tools"), side = $("pe-side");
		tools.classList.toggle("pe-tools--wide", !!UI.tw); main.classList.toggle("pe-main--sl", UI.side === "l"); main.classList.toggle("pe-main--tr", UI.tside === "r"); main.classList.toggle("pe-main--shide", !!UI.hide);
		side.style.width = UI.sw + "em"; tools.style.width = UI.tw ? UI.tws + "em" : ""; var tg = $("pe-ttoggle"); if (tg) { tg.innerHTML = UI.tw ? "« Hide names" : '<span aria-hidden="true">»</span><small>Names</small>'; tg.title = UI.tw ? "Show only the icons (more room for the picture)" : "Show the tool names and help"; tg.setAttribute("aria-pressed", UI.tw ? "true" : "false"); }
		var ts = $("pe-tswap"); if (ts) ts.title = UI.tside === "r" ? "Move the toolbox to the left" : "Move the toolbox to the right";
		var sw = $("pe-sswap"); if (sw) sw.title = UI.side === "l" ? "Move the panels to the right" : "Move the panels to the left";
		var sh = $("pe-sshow"); if (sh) { sh.hidden = !UI.hide; sh.textContent = UI.side === "l" ? "Panels ›" : "‹ Panels"; }
		ariaSide(); setTimeout(function () { window.dispatchEvent(new Event("resize")); }, 0);
	}
	function ariaSide() { var g = $("pe-sgrip"), s = $("pe-side"); if (!g) return; var fs = parseFloat(getComputedStyle(s).fontSize) || 13, now = Math.round(s.getBoundingClientRect().width) || Math.round(UI.sw * fs); g.setAttribute("aria-valuemin", String(Math.round(12 * fs))); g.setAttribute("aria-valuemax", String(Math.round(48 * fs))); g.setAttribute("aria-valuenow", String(now)); g.setAttribute("aria-valuetext", "Panels " + now + " pixels wide"); }
	function initLayoutUI() {
		var tg = el("button", "pe-ttoggle", "»"); tg.type = "button"; tg.id = "pe-ttoggle"; tg.addEventListener("click", function () { UI.tw = !UI.tw; saveUI(); applyUI(); }); var th = el("div", "pe-thead"), tsw = el("button", "pe-tswap", "⇄"); tsw.type = "button"; tsw.id = "pe-tswap"; tsw.addEventListener("click", function () { UI.tside = UI.tside === "r" ? "l" : "r"; saveUI(); applyUI(); }); th.appendChild(tg); th.appendChild(tsw); $("pe-tools").insertBefore(th, $("pe-tools").firstChild);
		var bar = el("div", "pe-sbar"); bar.innerHTML = '<span>Panels</span><button type="button" id="pe-sswap" class="pe-mini">⇄</button><button type="button" id="pe-shide" class="pe-mini" title="Hide the panels (more room for the picture)">Hide ✕</button>'; $("pe-side").insertBefore(bar, $("pe-side").firstChild);
		/* the panels' grip is its own flex item between the picture and the panels (it used to sit inside the scrolling panel column, where the
		   search box's .pe-sres styles moved it to the bottom as an 8 px square: that is why the panels could not be resized) */
		var side = $("pe-side"), grip = el("div", "pe-sgrip"); grip.id = "pe-sgrip"; grip.tabIndex = 0; grip.setAttribute("role", "separator"); grip.setAttribute("aria-orientation", "vertical"); grip.setAttribute("aria-controls", "pe-side"); grip.setAttribute("aria-label", "Width of the panels");
		grip.title = "Drag to make the panels wider or narrower. Arrow keys work too when it is selected (Shift = bigger steps). Double-click: back to the normal width."; grip.innerHTML = "<i></i>"; side.parentNode.insertBefore(grip, side);
		var show = el("button", "pe-sshow", "‹ Panels"); show.type = "button"; show.id = "pe-sshow"; show.hidden = true; $("pe-stage").appendChild(show);
		$("pe-sswap").addEventListener("click", function () { UI.side = UI.side === "l" ? "r" : "l"; saveUI(); applyUI(); });
		$("pe-shide").addEventListener("click", function () { UI.hide = true; saveUI(); applyUI(); }); show.addEventListener("click", function () { UI.hide = false; saveUI(); applyUI(); });
		function fsOf() { return parseFloat(getComputedStyle(side).fontSize) || 13; }
		function otherW() { var w = 0; Array.prototype.forEach.call(root.querySelector(".pe-main").children, function (c) { if (c !== side && c !== grip && c !== PE.els.stage && c.offsetParent !== null) w += c.offsetWidth; }); return w; }
		function setSide(em, save) { UI.sw = P.panelClamp(em, root.querySelector(".pe-main").clientWidth, otherW() + grip.offsetWidth, fsOf()); side.style.width = UI.sw + "em"; ariaSide(); if (save) saveUI(); }
		PE.setPanelWidth = setSide;
		grip.addEventListener("dblclick", function () { setSide(17.5, true); });
		grip.addEventListener("keydown", function (e) { var r = P.panelKey(e.key, e.shiftKey, UI.side === "l"); if (!r) return; e.preventDefault(); e.stopPropagation(); setSide(r.to === "reset" ? 17.5 : r.to === "min" ? 0 : r.to === "max" ? 999 : UI.sw + r.d, true); });
		grip.addEventListener("pointerdown", function (e) {
			if (e.button > 0) return; e.preventDefault(); try { grip.setPointerCapture(e.pointerId); } catch (x) {} grip.classList.add("is-drag"); grip.focus({ preventScroll: true });
			var x0 = e.clientX, w0 = side.getBoundingClientRect().width, fs = fsOf(), dir = UI.side === "l" ? 1 : -1;
			function mv(ev) { setSide((w0 + (ev.clientX - x0) * dir) / fs, false); }
			function up() { grip.removeEventListener("pointermove", mv); grip.removeEventListener("pointerup", up); grip.removeEventListener("pointercancel", up); grip.classList.remove("is-drag"); saveUI(); window.dispatchEvent(new Event("resize")); }
			grip.addEventListener("pointermove", mv); grip.addEventListener("pointerup", up); grip.addEventListener("pointercancel", up);
		});
		var tg2 = el("div", "pe-tres"); tg2.title = "Drag to make the toolbox wider or narrower (double-click to reset)"; $("pe-tools").parentNode.insertBefore(tg2, $("pe-tools").nextSibling);
		tg2.addEventListener("dblclick", function () { UI.tws = 15.5; UI.tw = true; saveUI(); applyUI(); });
		tg2.addEventListener("pointerdown", function (e) { e.preventDefault(); tg2.setPointerCapture(e.pointerId); var x0 = e.clientX, w0 = $("pe-tools").getBoundingClientRect().width, fs = parseFloat(getComputedStyle($("pe-tools")).fontSize) || 16, dir = UI.tside === "r" ? -1 : 1;
			function mv(ev) { var w = (w0 + (ev.clientX - x0) * dir) / fs; if (w < 7) { UI.tw = false; } else { UI.tw = true; UI.tws = Math.max(9, Math.min(30, w)); } applyUI(); }
			function up() { tg2.removeEventListener("pointermove", mv); tg2.removeEventListener("pointerup", up); saveUI(); window.dispatchEvent(new Event("resize")); } tg2.addEventListener("pointermove", mv); tg2.addEventListener("pointerup", up); });
		applyUI();
	}
	/* the tool panel in groups (round 7): fold a group, Arrange mode = drag tools to reorder or into another group, new / rename / delete groups, hide
	   tools you never use (their keys still work), Reset. Saved as UI.tl {groups: [{id, name, open, tools}], hidden: [ids]} (MESPixel.normToolLayout). */
	var TL_DEF = [{ id: "sel", name: "Select & move", tools: ["move", "marquee", "lasso", "wand", "crop", "layercrop"] }, { id: "paint", name: "Paint & fix", tools: ["blur", "brush", "smudge", "eraser", "clone", "retouch", "objerase", "bucket", "gradient"] },
		{ id: "add", name: "Text & shapes", tools: ["text", "equation", "shape"] }, { id: "view", name: "Colour & view", tools: ["eyedropper", "hand", "zoom"] }];
	var arranging = false, tdrag = null;
	function toolLayout() { return P.normToolLayout(UI.tl, ORDER.filter(function (id) { return PE.tools[id]; }), TL_DEF); }
	function saveLayout(L) { UI.tl = L; saveUI(); drawTools(); }
	/* collapsed toolbox: the tool's name pops up at once beside the icon on hover or keyboard focus (a title tooltip takes a second and is easy to miss) */
	var ttip = null;
	function tipOff() { if (ttip) { ttip.remove(); ttip = null; } }
	function tipOn(b) {
		tipOff(); if (UI.tw || !b || !b.dataset.t || !PE.tools[b.dataset.t] || window.matchMedia("(max-width: 900px)").matches) return; var t = PE.tools[b.dataset.t], r = b.getBoundingClientRect(), rr = root.getBoundingClientRect();
		ttip = el("div", "pe-ttip", esc(t.name) + (t.key ? " <kbd>" + esc(t.key.toUpperCase()) + "</kbd>" : "")); ttip.setAttribute("role", "tooltip"); root.appendChild(ttip);
		var left = UI.tside === "r" ? r.left - rr.left - ttip.offsetWidth - 8 : r.right - rr.left + 8; ttip.style.left = Math.max(4, left) + "px"; ttip.style.top = (r.top - rr.top + r.height / 2 - ttip.offsetHeight / 2) + "px";
	}
	$("pe-tools").addEventListener("mouseover", function (e) { var b = e.target.closest && e.target.closest(".pe-tool"); if (b) tipOn(b); else tipOff(); });
	$("pe-tools").addEventListener("mouseleave", tipOff); $("pe-tools").addEventListener("focusin", function (e) { var b = e.target.closest && e.target.closest(".pe-tool"); if (b) tipOn(b); }); $("pe-tools").addEventListener("focusout", tipOff); $("pe-tools").addEventListener("scroll", tipOff);
	function toolRow(id) {
		var t = PE.tools[id], row = el("div", "pe-trow"), b = el("button", "pe-tool"); row.dataset.t = id; b.type = "button"; b.dataset.t = id; b.title = t.name + " (" + t.key.toUpperCase() + ")"; b.setAttribute("aria-label", t.name); b.setAttribute("aria-pressed", PE.toolId === id ? "true" : "false");
		b.innerHTML = '<span class="pe-ticon">' + (PE.toolIcon ? PE.toolIcon(id, t.icon) : esc(t.icon)) + '</span><span class="pe-tname">' + esc(t.name.replace(/ \(.*\)$/, "")) + '</span><kbd class="pe-tkey">' + esc(t.key.toUpperCase()) + "</kbd>"; b.addEventListener("click", function () { if (!arranging) PE.setTool(id); });
		row.appendChild(b);
		if (arranging) {
			row.draggable = true; row.classList.add("is-arr");
			var hb = el("button", "pe-thide", "✕"); hb.type = "button"; hb.title = "Hide this tool (its key still works; show it again from Hidden tools)"; hb.setAttribute("aria-label", "Hide " + t.name); hb.addEventListener("click", function () { saveLayout(P.moveTool(toolLayout(), id, "hidden")); }); row.appendChild(hb);
			row.addEventListener("dragstart", function (e) { tdrag = id; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/x-pe-tool", id); row.classList.add("is-dragging"); });
			row.addEventListener("dragend", function () { tdrag = null; row.classList.remove("is-dragging"); clearMarks(); });
			row.addEventListener("dragover", function (e) { if (!tdrag) return; e.preventDefault(); clearMarks(); var r = row.getBoundingClientRect(); row.classList.add(e.clientY < r.top + r.height / 2 ? "is-over-above" : "is-over-below"); });
			row.addEventListener("drop", function (e) { if (!tdrag) return; e.preventDefault(); e.stopPropagation(); var r = row.getBoundingClientRect(), below = e.clientY >= r.top + r.height / 2, L = toolLayout(), gid = row.closest(".pe-tgrp").dataset.g, g = L.groups.filter(function (x) { return x.id === gid; })[0], src = tdrag; tdrag = null; if (!g || src === id) { drawTools(); return; }
				var list = g.tools.filter(function (x) { return x !== src; }), at = list.indexOf(id) + (below ? 1 : 0); saveLayout(P.moveTool(L, src, gid, at)); });
			// keyboard: Alt+Up / Alt+Down move the tool inside its group
			b.addEventListener("keydown", function (e) { if (!e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return; e.preventDefault(); var L = toolLayout(), g = L.groups.filter(function (x) { return x.tools.indexOf(id) >= 0; })[0]; if (!g) return; var i = g.tools.indexOf(id) + (e.key === "ArrowUp" ? -1 : 1); if (i < 0 || i >= g.tools.length) return; saveLayout(P.moveTool(L, id, g.id, i)); setTimeout(function () { var nb = $("pe-tools").querySelector('.pe-tool[data-t="' + id + '"]'); if (nb) nb.focus(); }, 0); });
		} else {
			var q = el("button", "pe-thelp", "?"); q.type = "button"; q.title = "What is this tool and how do I use it?"; q.setAttribute("aria-label", "Help: " + t.name); q.addEventListener("click", function () { showHelp(id, row); }); row.appendChild(q);
		}
		return row;
	}
	function clearMarks() { Array.prototype.forEach.call($("pe-tools").querySelectorAll(".is-over-above,.is-over-below,.is-over-into"), function (r) { r.classList.remove("is-over-above", "is-over-below", "is-over-into"); }); }
	function drawTools() {
		var box = $("pe-tools"), head = box.querySelector(".pe-thead"); Array.prototype.slice.call(box.children).forEach(function (c) { if (c !== head) c.remove(); });
		var L = toolLayout(); box.classList.toggle("pe-tools--arr", arranging);
		var ab = $("pe-tarr"); if (ab) { ab.setAttribute("aria-pressed", arranging ? "true" : "false"); ab.textContent = arranging ? "✓ Done" : "⚙"; ab.title = arranging ? "Finish arranging" : "Arrange the tools: drag to reorder, group, hide"; }
		L.groups.forEach(function (g) {
			var gw = el("div", "pe-tgrp" + (g.open ? "" : " is-closed")); gw.dataset.g = g.id; gw.setAttribute("role", "group"); gw.setAttribute("aria-label", g.name);
			var gh = el("div", "pe-tgh"), fold = el("button", "pe-tgfold"); fold.type = "button"; fold.setAttribute("aria-expanded", g.open ? "true" : "false"); fold.title = (g.open ? "Fold " : "Open ") + g.name; fold.innerHTML = '<span class="pe-tgar" aria-hidden="true">' + (g.open ? "▾" : "▸") + '</span><span class="pe-tgn">' + esc(g.name) + "</span>" + (g.open ? "" : '<span class="pe-tgc">' + g.tools.length + "</span>");
			fold.addEventListener("click", function () { var L2 = toolLayout(); L2.groups.forEach(function (x) { if (x.id === g.id) x.open = !x.open; }); saveLayout(L2); }); gh.appendChild(fold);
			if (arranging) {
				var rn = el("button", "pe-tgbtn", "✎"); rn.type = "button"; rn.title = "Rename this group"; rn.setAttribute("aria-label", "Rename group " + g.name); rn.addEventListener("click", function () { var n = window.prompt("Group name", g.name); if (n == null || !n.trim()) return; var L2 = toolLayout(); L2.groups.forEach(function (x) { if (x.id === g.id) x.name = n.trim().slice(0, 40); }); saveLayout(L2); }); gh.appendChild(rn);
				if (L.groups.length > 1) { var dl = el("button", "pe-tgbtn", "🗑"); dl.type = "button"; dl.title = "Delete this group (its tools move to the group above)"; dl.setAttribute("aria-label", "Delete group " + g.name); dl.addEventListener("click", function () { var L2 = toolLayout(), i = L2.groups.map(function (x) { return x.id; }).indexOf(g.id), to = L2.groups[i > 0 ? i - 1 : 1]; to.tools = to.tools.concat(L2.groups[i].tools); L2.groups.splice(i, 1); saveLayout(L2); }); gh.appendChild(dl); }
				gh.addEventListener("dragover", function (e) { if (!tdrag) return; e.preventDefault(); clearMarks(); gh.classList.add("is-over-into"); });
				gh.addEventListener("drop", function (e) { if (!tdrag) return; e.preventDefault(); var src = tdrag; tdrag = null; saveLayout(P.moveTool(toolLayout(), src, g.id, -1)); });
			}
			gw.appendChild(gh);
			if (g.open || arranging) g.tools.forEach(function (id) { gw.appendChild(toolRow(id)); });
			if (arranging && !g.tools.length) { var em = el("div", "pe-tgempty", "Drop tools here"); em.addEventListener("dragover", function (e) { if (tdrag) e.preventDefault(); }); em.addEventListener("drop", function (e) { if (!tdrag) return; e.preventDefault(); var src = tdrag; tdrag = null; saveLayout(P.moveTool(toolLayout(), src, g.id, -1)); }); gw.appendChild(em); }
			box.appendChild(gw);
		});
		if (arranging) {
			var hw = el("div", "pe-tgrp pe-tgrp--hidden"); hw.dataset.g = "hidden"; hw.appendChild(el("div", "pe-tgh", '<span class="pe-tgn">Hidden tools (' + L.hidden.length + ")</span>"));
			L.hidden.forEach(function (id) { var t = PE.tools[id], r = el("div", "pe-trow is-arr"), sb = el("button", "pe-tool"); sb.type = "button"; sb.title = "Show " + t.name + " again"; sb.innerHTML = '<span class="pe-ticon">' + (PE.toolIcon ? PE.toolIcon(id, t.icon) : esc(t.icon)) + '</span><span class="pe-tname">' + esc(t.name.replace(/ \(.*\)$/, "")) + "</span>"; sb.addEventListener("click", function () { saveLayout(P.moveTool(toolLayout(), id, toolLayout().groups[0].id, -1)); }); var sh = el("button", "pe-thide", "＋"); sh.type = "button"; sh.title = "Show this tool again"; sh.setAttribute("aria-label", "Show " + t.name); sh.addEventListener("click", function () { sb.click(); }); r.appendChild(sb); r.appendChild(sh); hw.appendChild(r); });
			hw.addEventListener("dragover", function (e) { if (tdrag) e.preventDefault(); }); hw.addEventListener("drop", function (e) { if (!tdrag) return; e.preventDefault(); var src = tdrag; tdrag = null; saveLayout(P.moveTool(toolLayout(), src, "hidden")); });
			box.appendChild(hw);
			var acts = el("div", "pe-tacts"), ng = el("button", "pe-btn pe-btn--sm", "+ New group"), rs = el("button", "pe-btn pe-btn--sm", "Reset"); ng.type = rs.type = "button"; ng.title = "Add an empty group: drag tools into it"; rs.title = "Back to the standard tool groups, nothing hidden";
			ng.addEventListener("click", function () { var n = window.prompt("Name of the new group", "My tools"); if (n == null || !n.trim()) return; var L2 = toolLayout(); L2.groups.push({ id: "u" + Date.now().toString(36), name: n.trim().slice(0, 40), open: true, tools: [] }); saveLayout(L2); });
			rs.addEventListener("click", function () { if (!window.confirm("Put every tool back in the standard groups and show the hidden ones?")) return; UI.tl = null; saveUI(); drawTools(); });
			acts.appendChild(ng); acts.appendChild(rs); box.appendChild(acts); box.appendChild(el("p", "pe-thint", "Drag a tool up or down, onto a group's name or into another group. ✕ hides it (its keyboard key still works). On a keyboard: Alt+↑ / Alt+↓."));
		}
	}
	PE.drawTools = drawTools;
	function buildTools() {
		var box = $("pe-tools"); box.innerHTML = "";
		initLayoutUI();
		var ab = el("button", "pe-tarr", "⚙"); ab.type = "button"; ab.id = "pe-tarr"; ab.addEventListener("click", function () { arranging = !arranging; if (arranging && !UI.tw) { UI.tw = true; saveUI(); applyUI(); } drawTools(); }); box.querySelector(".pe-thead").appendChild(ab);
		drawTools();
	}
	PE.on("tool", function () { Array.prototype.forEach.call($("pe-tools").querySelectorAll(".pe-tool"), function (b) { b.setAttribute("aria-pressed", b.dataset.t === PE.toolId ? "true" : "false"); }); var t = PE.tool(); if (t.activate) t.activate(); buildOpts(); $("pe-hint").textContent = t.hint || ""; setCursor(); });
	function setCursor() { PE.els.over.style.cursor = PE.tool().cursorSize ? "none" : PE.toolId === "hand" ? "grab" : PE.toolId === "zoom" ? "zoom-in" : PE.toolId === "text" ? "text" : PE.toolId === "move" ? "default" : "crosshair"; }

	/* ---------- options bar ---------- */
	function buildOpts() {
		var box = $("pe-opts"), t = PE.tool(), id = t.id, kind = PE.opt[id] && PE.optGet(id, "kind"); box.innerHTML = ""; var name = el("span", "pe-opt-name", esc(t.name)); box.appendChild(name);
		(t.ui || []).forEach(function (u) {
			if (u.when && !u.when()) return;
			if (u.showFor && u.showFor.indexOf(kind) < 0) return; if (u.hideFor && u.hideFor.indexOf(kind) >= 0) return; if (u.show && !PE.optGet(id, u.show)) return; if (u.hide && PE.optGet(id, u.hide)) return;
			if (u.type === "note") { box.appendChild(el("span", "pe-opt-note", esc(u.label))); return; }
			if (u.type === "button") { var b = el("button", "pe-btn pe-btn--sm" + (u.cls ? " " + u.cls : ""), esc(u.label)); if (u.title) b.title = u.title; b.type = "button"; b.addEventListener("mousedown", function (e) { e.preventDefault(); }); b.addEventListener("click", u.act); box.appendChild(b); return; }
			var w = el("label", "pe-opt"), v = PE.optGet(id, u.k), inp; w.appendChild(el("span", "pe-opt-l", esc(u.label)));
			if (u.type === "check") { inp = el("input"); inp.type = "checkbox"; inp.checked = !!v; inp.addEventListener("change", function () { PE.optSet(id, u.k, inp.checked); rebuildOpts(); }); }
			else if (u.type === "select" && u.options === "fonts" && PE.fontButton) { inp = PE.fontButton(v, function (val) { PE.optSet(id, u.k, val); rebuildOpts(); }, { preview: id === "text" }); }
			else if (u.type === "select") { inp = el("select"); var opts = u.options === "fonts" ? PE.FONTS : u.options; opts.forEach(function (o) { var op = el("option", null, esc(o[1])); op.value = o[0]; inp.appendChild(op); }); inp.value = v; inp.addEventListener("change", function () { PE.optSet(id, u.k, u.num ? +inp.value : inp.value); rebuildOpts(); }); }
			else if (u.type === "seg") { inp = el("span", "pe-seg"); u.options.forEach(function (o) { var b = el("button", null, esc(o[1])); b.type = "button"; b.setAttribute("aria-pressed", String(v) === String(o[0]) ? "true" : "false"); b.addEventListener("mousedown", function (e) { e.preventDefault(); }); b.addEventListener("click", function () { PE.optSet(id, u.k, o[0]); rebuildOpts(); }); inp.appendChild(b); }); }
			else if (u.type === "color") { inp = el("input"); inp.type = "color"; inp.dataset.ck = "opt:" + id + ":" + u.k; inp.dataset.cname = u.label; inp.value = v; inp.addEventListener("input", function () { PE.optSet(id, u.k, inp.value); });
				// 💉 next to the well: pick this option's colour from the picture (drag with a magnifier, applied on release)
				var dp = el("button", "pe-mini pe-dropbtn", "💉"); dp.type = "button"; dp.title = "Pick " + u.label.toLowerCase() + " from the picture: press and drag over it, let go to use the colour"; dp.setAttribute("aria-label", dp.title);
				dp.addEventListener("mousedown", function (e) { e.preventDefault(); }); dp.addEventListener("click", function () { if (!needDoc()) return; PE.pickColorFromImage({ label: u.label, apply: function (hex) { PE.optSet(id, u.k, hex); rebuildOpts(); } }); });
				w.appendChild(inp); w.appendChild(dp); var hq3 = optHelp(u); if (hq3) w.appendChild(hq3); box.appendChild(w); return; }
			else if (u.type === "number") { inp = el("input", "pe-num"); inp.type = "number"; if (u.step != null) inp.step = u.step; if (u.min != null) inp.min = u.min; if (u.max != null) inp.max = u.max; inp.value = v; inp.addEventListener("input", function () { if (inp.value === "" || isNaN(+inp.value)) return; PE.optSet(id, u.k, +inp.value); }); inp.addEventListener("keydown", function (e) { e.stopPropagation(); if (e.key === "Enter") inp.blur(); });
				if (u.unit) { w.appendChild(inp); w.appendChild(el("span", "pe-opt-v", esc(u.unit))); var hq4 = optHelp(u); if (hq4) w.appendChild(hq4); box.appendChild(w); return; } }
			else {
				// text size can be shown in px or pt (cv = shown units per pixel); the layer always stores pixels
				var tsz = id === "text" && u.k === "size", tu = tsz ? textUnit() : null, cv = tu ? tu.f : 1, dec = tu && cv !== 1 ? 1 : (u.step < 1 ? 2 : 0);
				var fmt = function (x) { return dec === 1 ? String(Math.round(x * 10) / 10) : (+x).toFixed(dec); };
				inp = el("input"); inp.type = "range"; inp.min = u.min * cv; inp.max = u.max * cv; inp.step = cv === 1 ? u.step : 0.5; inp.value = v * cv;
				// sizes: a slider that is not linear, so 1-20 px keep their room although it goes to 2,000 (typed numbers may have decimals)
				var Z = u.log && window.MESSize, lo = u.min * cv, hi = u.max * cv, toR = function (x) { return Z ? Z.toPos(x, lo, hi) : Math.max(lo, Math.min(hi, x)); }, fromR = function (p) { return Z ? Z.fromPos(p, lo, hi) : p; };
				if (Z) { fmt = Z.fmt; inp.min = 0; inp.max = 1000; inp.step = 1; inp.value = toR(v * cv); inp.setAttribute("aria-valuetext", fmt(v * cv) + (u.unit ? " " + (tu ? tu.u : u.unit) : ""));
					inp.addEventListener("keydown", function (e) { var d = /^Arrow(Right|Up)$/.test(e.key) ? 1 : /^Arrow(Left|Down)$/.test(e.key) ? -1 : 0; if (!d || e.ctrlKey || e.metaKey || e.altKey) return; e.preventDefault(); e.stopPropagation(); var nv = Z.step(+num.value, d, lo, hi, e.shiftKey); put(nv); num.value = fmt(nv); inp.value = toR(nv); }); }
				var num = el("input", "pe-num pe-num--opt"); num.type = "number"; num.min = u.min * cv; num.max = u.max * cv; num.step = Z ? "any" : cv === 1 ? u.step : 0.5; num.value = fmt(v * cv); num.title = "Type an exact value" + (u.unit ? " (" + (tu ? tu.u : u.unit) + ")" : "");
				var put = function (dv) { PE.optSet(id, u.k, cv === 1 ? dv : Math.round(dv / cv * 100) / 100); };
				inp.addEventListener("input", function () { var rv = fromR(+inp.value); put(rv); num.value = fmt(rv); });
				num.addEventListener("input", function () { if (num.value === "" || isNaN(+num.value)) return; var nv = +num.value; if (Z) { if (nv < lo) return; nv = Math.min(hi, nv); } put(nv); inp.value = toR(nv); });
				num.addEventListener("keydown", function (e) { e.stopPropagation(); });
				w.appendChild(inp); w.appendChild(num);
				if (tu) { var us = el("select", "pe-unitsel"); us.title = "Show the text size in pixels or points"; us.setAttribute("aria-label", "Text size unit"); TEXT_UNITS.forEach(function (o) { var op = el("option", null, esc(o.l)); op.value = o.id; us.appendChild(op); }); us.value = tu.id;
					us.addEventListener("change", function () { UI.tunit = us.value; saveUI(); rebuildOpts(); }); w.appendChild(us); }
				else if (u.unit) w.appendChild(el("span", "pe-opt-v", esc(u.unit)));
				var hq = optHelp(u); if (hq) w.appendChild(hq); box.appendChild(w); return;
			}
			w.appendChild(inp); var hq2 = optHelp(u); if (hq2) w.appendChild(hq2); box.appendChild(w);
		});
		if (id === "text" || id === "shape") { }
	}
	/* text size units: px = pixels of the image; pt = points like Word / Google Docs / web pages (96 pixels per inch: 12 pt = 16 px);
	   "pt 72" = Photoshop / Photopea / GIMP points at 72 pixels per inch (1 pt = 1 px). The layer always stores pixels, so this is display only. */
	var TEXT_UNITS = [{ id: "pt", l: "pt", u: "pt", f: 0.75 }, { id: "px", l: "px", u: "px", f: 1 }, { id: "pt72", l: "pt (72/in)", u: "pt at 72 per inch", f: 1 }];
	function textUnit() { var id = UI.tunit || "pt"; for (var i = 0; i < TEXT_UNITS.length; i++) if (TEXT_UNITS[i].id === id) return TEXT_UNITS[i]; return TEXT_UNITS[0]; }
	PE.textUnit = textUnit;
	function rebuildOpts() { buildOpts(); if (PE.textEditing && PE.textEditing()) setTimeout(PE.focusText, 0); }   // a change in the option bar while typing: keep typing into the text
	var OPTHELP = { "Hardness": "How sharp the edge of the brush is. 100% is a crisp hard circle; lower values fade softly towards the edge, like an airbrush.", "Opacity": "How see-through the paint is. 100% covers fully; 30% lets what is underneath show through. Overlapping strokes in one drag do not stack.", "Smoothing": "Steadies a shaky hand: the brush lags a little behind the pointer and draws smoother curves. 0% = follows the pointer exactly.", "Pen pressure": "With a drawing tablet or pen, pressing harder makes the stroke bigger. Has no effect with a mouse.", "Tolerance": "How different a colour can be and still count as the same area. Low = only almost identical colours; high = spreads into similar colours.", "Strength": "How strong the effect is each time you paint over it.", "Aligned": "On: the copy source moves along with your brush. Off: every stroke starts again from the same source point.", "Contiguous": "On: only connected areas are filled. Off: every matching colour in the whole layer.", "Sample all layers": "Look at the merged picture instead of only the selected layer when deciding what is the same colour.", "Pick the layer under the click": "On: clicking a letter or shape picks the layer that is actually showing there, so the selection (and a following Delete) acts on that layer and not on the picture behind it. Off: always use the selected layer.", "Box width (0 = auto)": "How wide the text box is before words wrap onto the next line. 0 = as wide as the text needs (up to the image width). You can also drag the white pills on the left and right sides of the blue text box (Text tool or Move tool).", "Auto-fit text": "On: the font size changes by itself so the text fills the box. Drag the box's sides or corners and the words re-wrap and grow or shrink to fit. Off: dragging the box's sides only re-wraps the words, and the box is as tall as the text.", "Box height": "With Auto-fit text: how tall the text box is. The font size is the largest one that fits the box's width and height.", "Underline": "Underlines the text. While you are typing in a text, Ctrl/Cmd+U (and B, I) changes only the selected letters; with nothing selected, the whole text.", "Outline width": "How thick the outline around the letters is. 0 = no outline.", "Letter spacing": "Extra space between letters (negative = tighter).", };
	function optHelp(u) { var t = u.help || OPTHELP[u.label]; return t ? PE.helpBtn(u.label, esc(t)) : null; }
	function fmtV(v, u) { return (u.step < 1 ? (+v).toFixed(2) : Math.round(v)) + (u.unit || ""); }
	var optsTimer = 0; PE.on("opts", function (id) { if (id === PE.toolId) { clearTimeout(optsTimer); optsTimer = setTimeout(function () { var ae = document.activeElement; if (!ae || !(ae.type === "range" || ((ae.type === "number" || ae.type === "text") && $("pe-opts").contains(ae)))) buildOpts(); }, 10); } sset({ opt: PE.opt }); });
	PE.on("active", function () { if (PE.toolId === "text" || PE.toolId === "move" || PE.toolId === "shape") buildOpts(); });
	PE.on("history", function () { if (PE.toolId === "shape") buildOpts(); });
	PE.on("history", function () { if (PE.toolId === "move") { var ae = document.activeElement; if (!(ae && $("pe-opts").contains(ae) && ae.type === "number")) buildOpts(); } });   // round 9: the Angle field follows the layer after a rotate / undo
	PE.on("fonts", buildOpts);

	/* ---------- colour panel ---------- */
	function buildColor() {
		var box = $("pe-colors"); box.innerHTML = "";
		var sw = el("div", "pe-sw"), bgb = el("label", "pe-sw-bg"), fgb = el("label", "pe-sw-fg"); bgb.style.background = PE.bg; fgb.style.background = PE.fg; bgb.title = "Background colour"; fgb.title = "Foreground colour (brush, shapes, text outline)";
		var fi = el("input"); fi.type = "color"; fi.dataset.ck = "fg"; fi.dataset.cname = "Foreground colour"; fi.value = PE.fg; fi.addEventListener("input", function () { PE.fg = fi.value; fgb.style.background = fi.value; hexIn.value = fi.value; PE.emit("color-live"); }); fi.addEventListener("change", function () { PE.setFg(fi.value); });
		var bi = el("input"); bi.type = "color"; bi.dataset.ck = "bg"; bi.dataset.cname = "Background colour"; bi.value = PE.bg; bi.addEventListener("input", function () { PE.bg = bi.value; bgb.style.background = bi.value; }); bi.addEventListener("change", function () { PE.setBg(bi.value); });
		fgb.appendChild(fi); bgb.appendChild(bi); sw.appendChild(bgb); sw.appendChild(fgb);
		var swap = el("button", "pe-mini", "⇄"); swap.type = "button"; swap.title = "Swap colours (X)"; swap.addEventListener("click", swapColors); var def = el("button", "pe-mini", "◐"); def.type = "button"; def.title = "Default colours: black and white (D)"; def.addEventListener("click", function () { PE.fg = "#000000"; PE.bg = "#ffffff"; PE.emit("color"); });
		var hexIn = el("input", "pe-hex"); hexIn.value = PE.fg; hexIn.maxLength = 7; hexIn.title = "Foreground colour hex"; hexIn.addEventListener("change", function () { var h = hexIn.value.trim(); if (/^#?[0-9a-f]{3}([0-9a-f]{3})?$/i.test(h)) { if (h[0] !== "#") h = "#" + h; if (h.length === 4) h = "#" + h[1] + h[1] + h[2] + h[2] + h[3] + h[3]; PE.setFg(h.toLowerCase()); } else hexIn.value = PE.fg; });
		var drop = el("button", "pe-mini pe-dropbtn", "💉"); drop.type = "button"; drop.title = "Pick the foreground colour from the picture: press and drag over it (a magnifier shows the pixels), let go to use the colour. Alt = background colour. (I)"; drop.setAttribute("aria-label", "Pick a colour from the picture");
		drop.addEventListener("click", function (e) { if (!needDoc()) return; var bgPick = e.altKey; PE.pickColorFromImage({ label: bgPick ? "background colour" : "foreground colour", apply: function (hex, alt) { (bgPick || alt) ? PE.setBg(hex) : PE.setFg(hex); } }); });
		var top = el("div", "pe-col-top"); top.appendChild(sw); var bt = el("div", "pe-col-b"); bt.appendChild(swap); bt.appendChild(def); bt.appendChild(drop); bt.appendChild(hexIn); top.appendChild(bt); box.appendChild(top);
		var pal = el("div", "pe-pal"); PALETTE.concat(recent.filter(function (c) { return PALETTE.indexOf(c) < 0; }).slice(0, 6)).forEach(function (c) { var b = el("button", "pe-chip"); b.type = "button"; b.style.background = c; b.title = c + " (click: foreground, Shift-click: background)"; b.addEventListener("click", function (e) { e.shiftKey ? PE.setBg(c) : PE.setFg(c); }); pal.appendChild(b); }); box.appendChild(pal);
	}
	function swapColors() { var t = PE.fg; PE.fg = PE.bg; PE.bg = t; sset({ fg: PE.fg, bg: PE.bg }); PE.emit("color"); }
	PE.on("color", buildColor);

	/* ---------- layers panel ---------- */
	var thumbs = {};
	function thumbFor(L) {
		var k = L.id, t = thumbs[k]; if (t && t.rev === L.rev && t.w === L.canvas.width) return t.c;
		var c = PE.mk(36, 36), x = c.getContext("2d"); x.fillStyle = "#555"; x.fillRect(0, 0, 36, 36); x.fillStyle = "#777"; for (var i = 0; i < 36; i += 6) for (var j = 0; j < 36; j += 6) if (((i + j) / 6) % 2 === 0) x.fillRect(i, j, 6, 6);
		var s = Math.min(36 / L.canvas.width, 36 / L.canvas.height); x.drawImage(L.canvas, (36 - L.canvas.width * s) / 2, (36 - L.canvas.height * s) / 2, L.canvas.width * s, L.canvas.height * s); thumbs[k] = { c: c, rev: L.rev, w: L.canvas.width }; return c;
	}
	var dragId = null, multi = {}, lfilter = "";
	PE.multi = function () { return PE.doc ? PE.doc.layers.filter(function (L) { return multi[L.id]; }) : []; };
	/* the canvas side of a multi-selection (Move tool: rubber band, Shift / Ctrl-click): ids = every picked layer; fewer than two = back to just the active layer */
	PE.setMulti = function (ids) { multi = {}; if (ids && ids.length > 1) { ids.forEach(function (id) { multi[id] = true; }); var A = PE.active(); if (!A || !multi[A.id]) { PE.setActive(ids[ids.length - 1]); return; } } buildLayers(); PE.invalidateOverlay(); };
	/* add a layer to the Move tool's selection, or take it out; returns true when it is now picked */
	PE.toggleMove = function (L) {
		var cur = PE.moveSet ? PE.moveSet() : PE.multi(), ids = cur.map(function (x) { return x.id; }), i = ids.indexOf(L.id);
		if (i >= 0) { if (ids.length < 2) return true; ids.splice(i, 1); if (PE.active() === L) PE.doc.activeId = ids[ids.length - 1]; PE.setMulti(ids); if (ids.length === 1) PE.setActive(ids[0]); return false; }
		ids.push(L.id); PE.doc.activeId = L.id; PE.setMulti(ids); PE.emit("active"); return true;
	};
	function rowsTopDown() {
		var d = PE.doc, q = lfilter.trim().toLowerCase(), out = [];
		d.layers.slice().reverse().forEach(function (L) {
			var anc = PE.ancestorsOf(L); if (!q && anc.some(function (a) { return a.collapsed; })) return;
			if (q) { var hit = L.name.toLowerCase().indexOf(q) >= 0 || (PE.isGroup(L) && PE.descendants(L).some(function (k) { return k.name.toLowerCase().indexOf(q) >= 0; })); if (!hit) return; }
			out.push({ L: L, depth: anc.length });
		});
		return out;
	}
	function renameLayer(id) {
		var nm = $("pe-layers").querySelector('.pe-layer[data-id="' + id + '"] .pe-lname'); if (nm) nm.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
	}
	root.addEventListener("keydown", function (e) { if (e.key === "F2" && PE.doc && PE.active() && e.target.tagName !== "INPUT" && e.target.tagName !== "TEXTAREA") { e.preventDefault(); renameLayer(PE.active().id); } });
	/* The list is reconciled, not rebuilt: a row whose layer did not change (name, visibility, selection, depth, pixels...) keeps its DOM node, so moving a
	 * layer up / down only moves rows. Rebuilding every row on every step made the list flash, and fought with page-zoom / text-size extensions that
	 * restyle new elements a moment after they appear. Handlers look the layer up by id at click time (undo / redo replace the layer objects). */
	var rowCache = {};
	/* round 9: a layer inside a selected group (or picked with others) is tinted in the list too, so it is clear what a move / delete will take */
	function inSel(L) { var A = PE.active(); if (!A) return false; var set = PE.moveSet ? PE.moveSet() : [A]; return PE.ancestorsOf(L).some(function (g) { return set.indexOf(g) >= 0; }); }
	function rowSig(L, r, on) { return [L.name, L.type, L.visible, PE.effVisible(L), on ? 1 : 0, r.depth, L.collapsed, L.locked, L.mask ? 1 : 0, L.editMask ? 1 : 0, L.maskOff ? 1 : 0, L.viewMask ? 1 : 0, PE.hasFx(L) ? 1 : 0, L.crop ? 1 : 0, L.rev, L.canvas.width, L.canvas.height, PE.isGroup(L) ? PE.descendants(L).filter(function (k) { return !PE.isGroup(k); }).length : -1].join("|"); }
	function makeRow(id, depth, on) {
		var L0 = PE.layerById(id), grp = PE.isGroup(L0), hidden = !PE.effVisible(L0) && !grp ? true : !L0.visible, cur = function () { return PE.layerById(id); };
		var row = el("div", "pe-layer" + (on === 1 || on === 2 ? " is-active" : "") + (on === 2 ? " is-primary" : "") + (on === 3 ? " is-ingroup" : "") + (hidden ? " is-hidden" : "") + (grp ? " is-group" : "")); row.draggable = true; row.dataset.id = id; row.style.paddingLeft = (0.3 + depth * 1.1) + "em";
		var eye = el("button", "pe-eye", PE.icon ? PE.icon(L0.visible ? "eye" : "eyeoff") : (L0.visible ? "👁" : "—")); eye.setAttribute("aria-label", (L0.visible ? "Hide " : "Show ") + L0.name); eye.setAttribute("aria-pressed", L0.visible ? "true" : "false"); eye.type = "button"; eye.title = "Show / hide"; eye.addEventListener("click", function (e) { e.stopPropagation(); var L = cur(); if (!L) return; L.visible = !L.visible; PE.touch(L); PE.commit("Toggle visibility"); });
		row.appendChild(eye);
		if (grp) { var ar = el("button", "pe-arrow", L0.collapsed ? "▸" : "▾"); ar.type = "button"; ar.title = L0.collapsed ? "Expand group" : "Collapse group"; ar.addEventListener("click", function (e) { e.stopPropagation(); var L = cur(); if (!L) return; L.collapsed = !L.collapsed; buildLayers(); }); row.appendChild(ar); var th0 = el("span", "pe-th pe-th--grp", "📁"); row.appendChild(th0); }
		else { var th = el("span", "pe-th" + (L0.mask && !L0.editMask ? " is-paint" : "")); th.appendChild(thumbFor(L0)); if (L0.mask) th.title = L0.editMask ? "Click to paint on the picture again" : "You are painting on the picture"; row.appendChild(th); }
		var nm = el("span", "pe-lname", esc(L0.name) + (L0.type === "text" ? " ᵀ" : "") + (grp ? ' <small class="pe-cnt">' + PE.descendants(L0).filter(function (k) { return !PE.isGroup(k); }).length + "</small>" : "")); nm.title = L0.name + " (double-click to rename)";
		if (L0.mask) {
			var mt = el("span", "pe-th pe-th--mask" + (L0.editMask ? " is-on is-paint" : "") + (L0.maskOff ? " is-off" : "") + (L0.viewMask ? " is-view" : "")); mt.appendChild(PE.maskView ? (function () { var c = PE.mk(36, 36), x = c.getContext("2d"), v = PE.maskView(L0), sc = Math.min(36 / v.width, 36 / v.height); x.fillStyle = "#3a3a44"; x.fillRect(0, 0, 36, 36); x.drawImage(v, (36 - v.width * sc) / 2, (36 - v.height * sc) / 2, v.width * sc, v.height * sc); return c; })() : el("span"));
			mt.title = "Layer mask (white = shown, black = hidden). " + (L0.editMask ? "You are painting on the mask: black hides, white shows." : "Click to paint on the mask.") + " Shift-click: switch the mask " + (L0.maskOff ? "on again" : "off for a moment") + ". Alt-click: " + (L0.viewMask ? "back to the picture" : "see the mask itself") + ".";
			mt.setAttribute("role", "button"); mt.tabIndex = 0; mt.setAttribute("aria-label", "Layer mask of " + L0.name + (L0.editMask ? ", being painted" : ""));
			var mclick = function (e) { e.stopPropagation(); var L = cur(); if (!L) return; PE.setActive(id); if (e.shiftKey) { L.maskOff = !L.maskOff; L.rev++; PE.commit(L.maskOff ? "Switch mask off" : "Switch mask on"); return; } if (e.altKey) { L.viewMask = !L.viewMask; delete rowCache[id]; PE.invalidate(); buildLayers(); return; } L.editMask = true; delete rowCache[id]; buildLayers(); PE.emit("paintTarget"); };
			mt.addEventListener("click", mclick); mt.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); mclick(e); } });
			row.querySelector(".pe-th").addEventListener("click", function (e) { e.stopPropagation(); var L = cur(); if (!L) return; PE.setActive(id); L.editMask = false; L.viewMask = false; delete rowCache[id]; PE.invalidate(); buildLayers(); PE.emit("paintTarget"); }); row.appendChild(mt);
		}
		row.appendChild(nm);
		if (grp) { var xg = el("button", "pe-pen", "⬇"); xg.type = "button"; xg.title = "Export this group as its own image, on a canvas of any size"; xg.addEventListener("click", function (e) { e.stopPropagation(); var L = cur(); if (L) PE.dlgExportGroup(L); }); row.appendChild(xg); }
		if (!grp) { var fxb = el("button", "pe-pen pe-fxb" + (PE.hasFx(L0) ? " is-on" : ""), "fx"); fxb.type = "button"; fxb.title = PE.hasFx(L0) ? "Layer style is on (bevel, stroke, shadow, glow...): click to change it" : "Add a layer style: bevel and emboss, stroke, shadow, glow, overlay"; fxb.setAttribute("aria-label", "Layer style of " + L0.name); fxb.addEventListener("click", function (e) { e.stopPropagation(); PE.setActive(id); PE.dlgLayerStyle(cur()); }); row.appendChild(fxb);
			if (L0.crop) { var cb = el("button", "pe-pen pe-cropb is-on", "⛶"); cb.type = "button"; cb.title = "This layer is cropped (its edges are hidden, not deleted): click to change the crop"; cb.setAttribute("aria-label", "Change the crop of " + L0.name); cb.addEventListener("click", function (e) { e.stopPropagation(); PE.setActive(id); PE.setTool("layercrop"); }); row.appendChild(cb); } }
		var pen = el("button", "pe-pen", "✎"); pen.type = "button"; pen.title = "Rename"; pen.addEventListener("click", function (e) { e.stopPropagation(); renameLayer(id); }); row.appendChild(pen);
		if (L0.locked) row.appendChild(el("span", "pe-lock", "🔒"));
		row.addEventListener("click", function (e) {
			var L = cur(), act = PE.active(); if (!L) return;
			if (e.ctrlKey || e.metaKey) { multi[id] = !multi[id]; if (!Object.keys(multi).some(function (k) { return multi[k]; })) multi = {}; else multi[act ? act.id : id] = true; buildLayers(); PE.invalidateOverlay(); return; }
			if (e.shiftKey && act) { var order = rowsTopDown().map(function (x) { return x.L; }), i0 = order.indexOf(act), i1 = order.indexOf(L); if (i0 >= 0 && i1 >= 0) { multi = {}; order.slice(Math.min(i0, i1), Math.max(i0, i1) + 1).forEach(function (x) { multi[x.id] = true; }); buildLayers(); PE.invalidateOverlay(); return; } }
			multi = {}; PE.setActive(id); PE.invalidateOverlay();
		});
		nm.addEventListener("dblclick", function (e) {
			e.stopPropagation(); var L = cur(); if (!L) return; var inp = el("input", "pe-rename"), fin = false; inp.type = "text"; inp.value = L.name; inp.spellcheck = false; inp.setAttribute("aria-label", "New name for " + (grp ? "the group " : "the layer ") + L.name); row.draggable = false; row.classList.add("is-renaming"); nm.replaceWith(inp); inp.focus(); inp.select();
			var done = function (ok) { if (fin) return; fin = true; row.classList.remove("is-renaming"); var v = inp.value.trim(), L2 = cur(); delete rowCache[id]; if (ok && L2 && v && v !== L2.name) { L2.name = v; PE.commit(grp ? "Rename group" : "Rename layer"); } else buildLayers(); };
			// clicks inside the box must not reach the row: its click selects the layer, which rebuilds the list and threw the half-typed name away
			["click", "mousedown", "pointerdown", "dblclick", "dragstart"].forEach(function (t) { inp.addEventListener(t, function (ev) { ev.stopPropagation(); }); });
			inp.addEventListener("keydown", function (ev) { ev.stopPropagation(); if (ev.key === "Enter") { ev.preventDefault(); done(true); } if (ev.key === "Escape") { ev.preventDefault(); done(false); } }); inp.addEventListener("blur", function () { done(true); });
		});
		row.addEventListener("contextmenu", function (e) { e.preventDefault(); var L = cur(); if (!L) return; if (PE.active() !== L) PE.setActive(id); layerMenu(L, e.clientX, e.clientY); });
		row.addEventListener("dragstart", function (e) { dragId = id; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/x-pe-layer", String(id)); });
		function zoneOf(e) { var rc = row.getBoundingClientRect(), y = (e.clientY - rc.top) / rc.height; return grp ? (y < 0.25 ? "above" : "into") : (y < 0.5 ? "above" : "below"); }
		row.addEventListener("dragover", function (e) { if (dragId == null) return; e.preventDefault(); row.classList.remove("is-over-above", "is-over-below", "is-over-into"); row.classList.add("is-over-" + zoneOf(e)); });
		row.addEventListener("dragleave", function () { row.classList.remove("is-over-above", "is-over-below", "is-over-into"); });
		row.addEventListener("drop", function (e) { if (dragId == null) return; e.preventDefault(); e.stopPropagation(); row.classList.remove("is-over-above", "is-over-below", "is-over-into"); var src = PE.layerById(dragId), z = zoneOf(e), L = cur(); dragId = null; if (src && L && src !== L) PE.relocate(src, L, z); });
		return row;
	}
	/* a small menu at the pointer (right-click on a layer, the Mask button) */
	function popMenu(items, x, y) {
		var old = root.querySelector(".pe-cmenu"); if (old) old.remove(); var m = el("div", "pe-cmenu pe-pop"); m.setAttribute("role", "menu");
		items.forEach(function (it) { if (it === "-") { m.appendChild(el("div", "pe-sep")); return; } var b = el("button", "pe-item", "<span>" + esc(it.label) + "</span>" + (it.key ? "<kbd>" + esc(it.key) + "</kbd>" : "")); b.type = "button"; b.setAttribute("role", "menuitem"); if (it.title) b.title = it.title; if (it.dis) b.disabled = true; b.addEventListener("click", function () { m.remove(); it.act(); }); m.appendChild(b); });
		root.appendChild(m); var rr = root.getBoundingClientRect(), w = m.offsetWidth, h = m.offsetHeight; m.style.left = Math.max(4, Math.min(x - rr.left, rr.width - w - 4)) + "px"; m.style.top = Math.max(4, Math.min(y - rr.top, rr.height - h - 4)) + "px";
		var f = m.querySelector("button:not(:disabled)"); if (f) f.focus();
		var off = function (e) { if (!m.contains(e.target)) { m.remove(); document.removeEventListener("pointerdown", off, true); document.removeEventListener("keydown", esck, true); } }, esck = function (e) { if (e.key === "Escape") { e.stopPropagation(); m.remove(); document.removeEventListener("pointerdown", off, true); document.removeEventListener("keydown", esck, true); } };
		setTimeout(function () { document.addEventListener("pointerdown", off, true); document.addEventListener("keydown", esck, true); }, 0);
	}
	PE.popMenu = popMenu;
	function maskItems(L) {
		if (!L.mask) return [{ label: "◑ Add layer mask", act: function () { PE.addMask(L, true); } }, { label: "? How layer masks work", act: PE.maskHelp }];
		return [{ label: (L.editMask ? "✓ " : "") + "Paint on the mask", act: function () { L.editMask = true; L.viewMask = false; PE.invalidate(); buildLayers(); PE.emit("paintTarget"); } }, { label: (!L.editMask ? "✓ " : "") + "Paint on the picture", act: function () { L.editMask = false; L.viewMask = false; PE.invalidate(); buildLayers(); PE.emit("paintTarget"); } },
			{ label: (L.viewMask ? "✓ " : "") + "Show the mask itself (black and white)", act: function () { L.viewMask = !L.viewMask; PE.invalidate(); buildLayers(); } }, { label: L.maskOff ? "Switch the mask on again" : "Switch the mask off for now", act: function () { L.maskOff = !L.maskOff; L.rev++; PE.commit(L.maskOff ? "Switch mask off" : "Switch mask on"); } },
			"-", { label: "Apply mask (make the hiding permanent)", act: function () { PE.applyMask(L); } }, { label: "Delete mask (show the whole layer)", act: function () { PE.deleteMask(L); } }, "-", { label: "? How layer masks work", act: PE.maskHelp }];
	}
	function layerMenu(L, x, y) {
		var grp = PE.isGroup(L), items = [{ label: "✎ Rename", act: function () { renameLayer(L.id); } }, { label: "⧉ Duplicate", act: function () { PE.duplicateLayer(L); } }];
		if (!grp && !L.eq) items.push({ label: "1:1 Original size (100%)", dis: !PE.canOriginalSize(L), title: PE.canOriginalSize(L) ? "Now " + Math.round(Math.abs(L.sx) * 100) + "%: back to its real size, " + L.canvas.width + " × " + L.canvas.height + " px" : "Already at its original size", act: function () { PE.originalSize(L); } });
		var nm = PE.multi().length, tabsTo = PE.layerTabItems ? PE.layerTabItems() : [], setC = nm > 1 && PE.multi().indexOf(L) >= 0, G = !grp && L._p ? L._p : null;   // round 13: copy / paste / move layers between tabs
		/* Copy = exactly the clicked layer (or the picked set it belongs to); a layer inside a group also offers its group separately */
		items = items.concat([{ label: "Copy " + (setC ? nm + " layers" : grp ? "group" : "layer") + " (for any tab)", key: MOD + "C", act: function () { if (setC) PE.copyLayers(); else PE.copyLayers(false, [L]); } }], G && !setC ? [{ label: "Copy the whole group “" + G.name + "”", act: function () { PE.copyLayers(false, [G]); } }] : [], [{ label: "Paste layers", dis: !(PE.hasLayerClip && PE.hasLayerClip()), key: MOD + "V", act: function () { PE.pasteLayers(); } }], tabsTo.length ? ["-"].concat(tabsTo) : []);
		if (grp) items = items.concat(["-", { label: "Paste layer style on every layer in this group", dis: !(PE.hasStyleClip && PE.hasStyleClip()), key: PE.styleKey("V"), act: function () { PE.pasteLayerStyle(L); } }]);
		if (!grp) items = items.concat(["-", { label: "fx Layer style: bevel, stroke, shadow, glow…", act: function () { PE.dlgLayerStyle(L); } }, { label: "Copy layer style", key: PE.styleKey("C"), title: "Layer style + colour adjustments + opacity + blend mode. Stays copied when you switch tabs or reload", act: function () { PE.copyLayerStyle(L); } }, { label: "Paste layer style", key: PE.styleKey("V"), dis: !(PE.hasStyleClip && PE.hasStyleClip()), title: PE.styleClipText ? PE.styleClipText() : "", act: function () { PE.pasteLayerStyle(L); } }, { label: "Clear layer style", dis: !PE.hasFx(L), act: function () { L.fx = null; PE.commit("Remove layer style"); } }, { label: "⛶ Crop this layer (hide edges)", act: function () { PE.setTool("layercrop"); } }]);
		if (!grp && L.crop) items.push({ label: "Show the whole layer (uncrop)", act: function () { PE.clearLayerCrop(L); } });
		if (!grp) items = items.concat(["-"], maskItems(L));
		var inSet = nm > 1 && PE.multi().indexOf(L) >= 0, many = inSet ? " " + nm + " layers" : "";   // right-click on one of several picked layers = act on all of them
		items = items.concat(["-", { label: L.locked ? "🔓 Unlock" + many : "🔒 Lock" + many, act: function () { PE.setPickedFlag("locked", !L.locked, L); } }].concat(inSet ? [{ label: "👁 Hide" + many, act: function () { PE.setPickedFlag("visible", false, L); } }, { label: "⧉ Duplicate" + many, act: function () { PE.duplicateLayer(); } }] : []).concat([{ label: "🗑 Delete " + (inSet ? nm + " layers" : grp ? "group" : "layer"), act: function () { if (inSet) PE.deleteLayer(); else PE.deleteLayer(L); } }]));
		popMenu(items, x, y);
	}
	/* The list keeps where it is scrolled to. It scrolls only to show the active layer when that changed from outside the list (picked on the picture,
	 * a new layer, undo...) and is out of view: rows are replaced and moved while the list is reconciled, and the browser's scroll anchoring and the
	 * History list's scrollIntoView() scrolled the whole side column (and the page) down to the History panel after every change, which looked like the
	 * Layers list jumping back to its bottom (the background layer). */
	var lastActId = null, pickedInList = 0;
	/* scroll the nearest scrolling box (the list itself when it has a set height, else the side column) just enough to show el; never the page */
	function revealIn(el, boxes) {
		var sc = null; for (var i = 0; i < boxes.length; i++) { var b = boxes[i]; if (b && b.scrollHeight > b.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(b).overflowY)) { sc = b; break; } } if (!sc) return;
		var r = el.getBoundingClientRect(), c = sc.getBoundingClientRect(); if (r.top < c.top) sc.scrollTop -= c.top - r.top + 4; else if (r.bottom > c.bottom) sc.scrollTop += r.bottom - c.bottom + 4;
	}
	PE.revealIn = revealIn;
	function revealRow(list, row) { revealIn(row, [list, $("pe-side")]); }
	$("pe-layers").addEventListener("pointerdown", function () { pickedInList = Date.now(); }, true);
	$("pe-layers").addEventListener("keydown", function () { pickedInList = Date.now(); }, true);
	function buildLayers() {
		var list = $("pe-layers"), d = PE.doc; if (!d) { list.innerHTML = ""; rowCache = {}; return; } var act = PE.active(), rows = rowsTopDown(); PE.relink();
		if (list.querySelector(".is-renaming")) return;   // never pull a half-typed name out from under the keyboard
		var keep = {}, at = 0, st0 = list.scrollTop;
		rows.forEach(function (r) {
			var L = r.L, on = L === act ? 2 : multi[L.id] ? 1 : inSel(L) ? 3 : 0, sig = rowSig(L, r, on), c = rowCache[L.id];
			if (!c || c.sig !== sig) { c = rowCache[L.id] = { sig: sig, row: makeRow(L.id, r.depth, on) }; }
			keep[L.id] = 1; var node = list.children[at];
			if (node !== c.row) list.insertBefore(c.row, node || null);
			at++;
		});
		while (list.children.length > at) list.removeChild(list.lastChild);
		for (var k in rowCache) if (!keep[k]) delete rowCache[k];
		list.scrollTop = st0;
		var aid = act ? act.id : null; if (aid !== lastActId) { lastActId = aid; var ar = act && rowCache[aid] && rowCache[aid].row; if (ar && ar.parentNode === list && Date.now() - pickedInList > 600) revealRow(list, ar); }
		syncLayerProps();
	}
	$("pe-layers").addEventListener("dragover", function (e) { if (dragId != null) e.preventDefault(); });
	$("pe-layers").addEventListener("dragend", function () { dragId = null; Array.prototype.forEach.call($("pe-layers").querySelectorAll(".is-over-above,.is-over-below,.is-over-into"), function (r) { r.classList.remove("is-over-above", "is-over-below", "is-over-into"); }); });
	$("pe-layers").addEventListener("drop", function (e) { if (dragId == null || !PE.doc) return; e.preventDefault(); var src = PE.layerById(dragId); dragId = null; var tops = PE.doc.layers.filter(function (x) { return x.group == null; }); var top = tops[tops.length - 1]; if (src && top && top !== src) PE.relocate(src, top, "above"); });
	$("pe-lfilter").addEventListener("input", function () { lfilter = this.value; buildLayers(); });
	PE.on("layers", function () { if (!PE.doc) return; var ids = {}; PE.doc.layers.forEach(function (L) { ids[L.id] = 1; }); for (var k in multi) if (!ids[k]) delete multi[k]; });
	function groupSelected() { var m = PE.multi(), act = PE.active(); var list = m.length > 1 ? m : (act ? [act] : []); if (!list.length) { PE.toast("Select layers first (Ctrl-click to select several)"); return; } if (list.length === 1 && PE.isGroup(list[0])) { PE.ungroup(list[0]); return; } multi = {}; PE.groupLayers(list); }
	PE.groupSelected = groupSelected;
	function syncLayerProps() {
		var L = PE.active(); var bl = $("pe-blend"), op = $("pe-opacity"), ov = $("pe-opacity-v"); if (!L) return; bl.value = L.blend; bl.disabled = PE.isGroup(L); op.value = Math.round(L.opacity * 100); ov.textContent = Math.round(L.opacity * 100) + "%";
		$("pe-lock").setAttribute("aria-pressed", L.locked ? "true" : "false"); $("pe-mask-btn").title = L.mask ? "Delete layer mask" : "Add layer mask (reveal all; with a selection: reveal the selection)"; $("pe-mask-btn").setAttribute("aria-pressed", L.mask ? "true" : "false");
	}
	PE.on("layers", buildLayers); PE.on("active", buildLayers);
	var histRows = new WeakMap();   // one button per history step, kept between updates (only the new step is added, the rest just change class)
	function buildHistory() {
		var list = $("pe-history"), H = PE.hist, at = 0, act = null;
		H.stack.forEach(function (e, i) {
			var r = histRows.get(e); if (!r) { r = el("button", "pe-hrow", esc(e.label)); r.type = "button"; r.addEventListener("click", function () { var j = PE.hist.stack.indexOf(e); if (j >= 0) PE.gotoHistory(j); }); histRows.set(e, r); }
			var cls = "pe-hrow" + (i === H.idx ? " is-active" : "") + (i > H.idx ? " is-future" : ""); if (r.className !== cls) r.className = cls; if (i === H.idx) act = r;
			var node = list.children[at]; if (node !== r) list.insertBefore(r, node || null); at++;
		});
		while (list.children.length > at) list.removeChild(list.lastChild);
		if (act) revealIn(act, [list]);   // only the History list itself (scrollIntoView also scrolled the side column and the page: the "jumping" Layers list)
		$("pe-undo").disabled = H.idx <= 0; $("pe-redo").disabled = H.idx >= H.stack.length - 1;
	}
	PE.on("history", buildHistory);
	function askName(title, val, ok) { var w = el("div"), f = PE.form([{ k: "n", label: "Name", type: "text", val: val }], null); w.appendChild(f.el); PE.modal({ title: title, body: w, buttons: [{ label: "Cancel", act: function (m) { m.close(); } }, { label: "OK", primary: true, act: function (m) { var v = f.get().n.trim(); m.close(); if (v) ok(v); } }] }); }
	function buildComps() {
		var box = $("pe-comps"); box.innerHTML = ""; if (!PE.doc) return; var comps = PE.doc.comps || [];
		if (!comps.length) { box.appendChild(el("p", "pe-hint2", "A comp remembers which layers and groups are shown, and where they are. Set up one thumbnail, press + Save current view, change what is visible, save another... then Export all makes a picture of each.")); return; }
		comps.forEach(function (c, i) {
			var on = PE.compMatches(c), row = el("div", "pe-comp" + (on ? " is-active" : "")), nm = el("button", "pe-compname", esc(c.name)); nm.type = "button"; nm.title = on ? "This is what is showing now" : "Click to show this comp"; nm.addEventListener("click", function () { PE.compApply(c); });
			row.appendChild(nm);
			[["⟳", "Update this comp with what is showing now", function () { PE.compUpdate(c); }], ["✎", "Rename", function () { askName("Rename comp", c.name, function (v) { PE.compRename(c, v); }); }], ["▲", "Move up", function () { PE.compMove(c, -1); }], ["▼", "Move down", function () { PE.compMove(c, 1); }], ["🗑", "Delete comp", function () { PE.compDelete(c); }]].forEach(function (b) { var bt = el("button", "pe-mini pe-mini--s", b[0]); bt.type = "button"; bt.title = b[1]; bt.addEventListener("click", b[2]); row.appendChild(bt); });
			box.appendChild(row);
		});
	}
	PE.on("comps", buildComps); PE.on("history", buildComps);
	function showTab(t) { $("pe-history").hidden = t !== "hist"; $("pe-compspane").hidden = t !== "comps"; $("pe-tab-hist").setAttribute("aria-pressed", t === "hist" ? "true" : "false"); $("pe-tab-comps").setAttribute("aria-pressed", t === "comps" ? "true" : "false"); sset({ tab: t }); }
	$("pe-tab-hist").addEventListener("click", function () { showTab("hist"); }); $("pe-tab-comps").addEventListener("click", function () { showTab("comps"); });
	$("pe-comp-new").addEventListener("click", function () { if (!PE.doc) return; askName("Save comp", "Comp " + ((PE.doc.comps || []).length + 1), function (v) { PE.compSave(v); }); });
	$("pe-comp-exp").addEventListener("click", function () { PE.dlgExportComps(); });
	function stepComp(dir) { var d = PE.doc; if (!d || !(d.comps || []).length) return; var i = -1; d.comps.forEach(function (c, k) { if (PE.compMatches(c)) i = k; }); var j = i < 0 ? (dir > 0 ? 0 : d.comps.length - 1) : (i + dir + d.comps.length) % d.comps.length; PE.compApply(d.comps[j]); PE.toast(d.comps[j].name); }
	$("pe-blend").innerHTML = PE.BLENDS.map(function (b) { return '<option value="' + b[0] + '">' + b[1] + "</option>"; }).join("");
	$("pe-blend").addEventListener("change", function () { var L = PE.active(); if (L) { L.blend = this.value; PE.touch(L); PE.commit("Blend mode"); } });
	var opTimer = 0; $("pe-opacity").addEventListener("input", function () { var L = PE.active(); if (!L) return; L.opacity = this.value / 100; $("pe-opacity-v").textContent = this.value + "%"; PE.invalidate(); PE.later("opacity", function () { PE.commit("Layer opacity"); }, 400); });
	function lbtn(id, fn) { $(id).addEventListener("click", function () { if (PE.doc) fn(); }); }
	lbtn("pe-lrename", function () { var L = PE.active(); if (L) renameLayer(L.id); }); lbtn("pe-lnew", function () { PE.newRasterLayer(); }); lbtn("pe-lfill", function () { PE.dlgFillLayer(); }); lbtn("pe-lgroup", function () { groupSelected(); }); lbtn("pe-ldup", function () { PE.duplicateLayer(); }); lbtn("pe-ldel", function () { PE.deleteLayer(); }); lbtn("pe-lmerge", function () { PE.mergeDown(); });
	lbtn("pe-lock", function () { var L = PE.active(); if (L) PE.setPickedFlag("locked", !L.locked); });
	lbtn("pe-mask-btn", function () { var L = PE.active(); if (!L) return; if (!L.mask) { PE.addMask(L, true); return; } var r = $("pe-mask-btn").getBoundingClientRect(); popMenu(maskItems(L), r.left, r.bottom + 4); });
	$("pe-mask-help").addEventListener("click", function () { PE.maskHelp(); });
	lbtn("pe-lstyle", function () { PE.dlgLayerStyle(); }); lbtn("pe-lcrop", function () { var L = PE.active(); if (!L || PE.isGroup(L)) { PE.toast("Select a layer (not a group) to crop"); return; } PE.setTool("layercrop"); });
	/* the Layers list: Fill the side column (other panels fold away), a big floating Layers window over the picture, or drag the grip under the list for any height */
	(function () {
		var panel = root.querySelector(".pe-panel--layers"), home = panel.parentNode, next = panel.nextSibling, side = $("pe-side"), list = $("pe-layers"), grip = $("pe-lgrip"), fl = null;
		function apply() {
			side.classList.toggle("pe-side--lfill", UI.lmode === "fill"); list.style.height = UI.lmode === "fill" || UI.lmode === "big" ? "" : (UI.lh ? UI.lh + "px" : ""); panel.classList.toggle("pe-panel--lsized", !!UI.lh && !UI.lmode);
			$("pe-lfillbtn").setAttribute("aria-pressed", UI.lmode === "fill" ? "true" : "false"); $("pe-lbigbtn").setAttribute("aria-pressed", UI.lmode === "big" ? "true" : "false"); $("pe-lbigbtn").textContent = UI.lmode === "big" ? "✕ Close" : "⤢ Big";
			if (UI.lmode === "big" && !fl) { fl = el("div", "pe-lfloat"); fl.setAttribute("role", "dialog"); fl.setAttribute("aria-label", "Layers"); PE.els.stage.appendChild(fl); fl.appendChild(panel); }
			if (UI.lmode !== "big" && fl) { home.insertBefore(panel, next); fl.remove(); fl = null; }
		}
		$("pe-lfillbtn").addEventListener("click", function () { UI.lmode = UI.lmode === "fill" ? "" : "fill"; if (UI.lmode && UI.hide) { UI.hide = false; applyUI(); } saveUI(); apply(); });
		$("pe-lbigbtn").addEventListener("click", function () { UI.lmode = UI.lmode === "big" ? "" : "big"; saveUI(); apply(); });
		if (UI.lmode === "big") UI.lmode = "";   // the big Layers window is for now only: a reload starts with the normal list
		document.addEventListener("keydown", function (e) { if (e.key === "Escape" && UI.lmode === "big" && fl && fl.contains(document.activeElement) && document.activeElement.tagName !== "INPUT") { UI.lmode = ""; saveUI(); apply(); } });
		grip.addEventListener("pointerdown", function (e) { if (e.button > 0 || UI.lmode) return; e.preventDefault(); grip.setPointerCapture(e.pointerId); var y0 = e.clientY, h0 = list.getBoundingClientRect().height;
			var mv = function (ev) { UI.lh = Math.round(P.clamp(h0 + ev.clientY - y0, 80, 3000)); list.style.height = UI.lh + "px"; panel.classList.add("pe-panel--lsized"); }, up = function () { grip.removeEventListener("pointermove", mv); grip.removeEventListener("pointerup", up); saveUI(); }; grip.addEventListener("pointermove", mv); grip.addEventListener("pointerup", up); });
		grip.addEventListener("dblclick", function () { UI.lh = 0; saveUI(); apply(); });
		grip.addEventListener("keydown", function (e) { if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return; e.preventDefault(); UI.lh = Math.round(P.clamp((UI.lh || list.getBoundingClientRect().height) + (e.key === "ArrowDown" ? 40 : -40), 80, 3000)); saveUI(); apply(); });
		apply();
	})();

	/* ---------- status + zoom ---------- */
	function status() { var d = PE.doc; $("pe-st-doc").textContent = d ? d.w + " × " + d.h + " px" : "No image"; $("pe-zoom").textContent = Math.round(PE.view.zoom * 100) + "%"; var L = PE.active(); $("pe-st-layer").textContent = L ? L.name + " · " + L.canvas.width + "×" + L.canvas.height + (L.mask && !PE.isGroup(L) ? (L.editMask ? " · painting on the MASK" : " · painting on the picture") : "") + (L.crop ? " · cropped" : "") : ""; }
	PE.on("paintTarget", status); PE.on("active", status);
	PE.on("view", status); PE.on("docsize", status); PE.on("layers", status); PE.on("pointer", function (p) { $("pe-st-xy").textContent = Math.floor(p.x) + ", " + Math.floor(p.y); });
	PE.on("cropinfo", function (c) { $("pe-st-xy").textContent = "crop " + c.w + " × " + c.h; });
	PE.on("docsize", function () { $("pe-empty").hidden = !!PE.doc; });
	PE.on("sel", function () { var b = PE.sel && PE.selBounds(); $("pe-st-sel").textContent = b ? "Selection " + b.w + " × " + b.h : ""; });
	$("pe-zoom").addEventListener("click", function () { PE.view.zoom === 1 ? PE.fitScreen() : PE.setZoom(1); });
	$("pe-zin").addEventListener("click", function () { PE.setZoom(PE.view.zoom * 1.25); }); $("pe-zout").addEventListener("click", function () { PE.setZoom(PE.view.zoom / 1.25); });
	$("pe-fit").addEventListener("click", function () { PE.fitScreen(); }); $("pe-undo").addEventListener("click", function () { PE.undo(); }); $("pe-redo").addEventListener("click", function () { PE.redo(); }); $("pe-export").addEventListener("click", function () { PE.dlgExport(); }); $("pe-copy").addEventListener("click", function () { if (needDoc()) copyMerged(); });
$("pe-share").addEventListener("click", function () { if (needDoc()) PE.dlgShare(); }); $("pe-save").addEventListener("click", function () { saveProject(); });

	/* ---------- edit actions ---------- */
	PE.clipCanvas = null;
	/* copy / paste keep the spot: a pasted copy lands exactly where it was copied from (round 12). PE.clipXf = where + how the copy sat */
	PE.clipXf = null;
	/* PE.clipLayer = a whole-layer copy (size, turn, flip, text, mask, crop, style...) when nothing was selected.
	 * clipAway: the window lost focus since that copy. Until it does, whatever the system clipboard holds on Ctrl+V is our own copy (the
	 * browser's re-encoded PNG can differ by colour profile / scale, so comparing pixels alone sometimes missed it and the copy came back at its full size). */
	PE.clipLayer = null; var clipAway = true;
	window.addEventListener("blur", function () { clipAway = true; });
	PE.ownCopy = function () { clipAway = false; };
	PE.placeFull = !!S.pasteFull;
	function remember(c, xf, layer) { if (PE.layerClipOld) PE.layerClipOld(); PE.clipCanvas = c; PE.clipXf = xf; PE.clipSig = sig(c); PE.clipLayer = layer || null; clipAway = false; memoSave(c, xf, layer); }
	/* the copy also survives in localStorage (size, place, turn, crop, style, text; not the pixels: those are the PNG on the system clipboard), so a paste in another
	 * tab, after a reload or after reopening the project still lands with the copied size on the copied spot. The pasted picture is recognised by its fingerprint. */
	var MEMO = "mes-photo-editor:clip";
	function grey(g) { var o = []; for (var i = 0; i < g.d.length; i += 4) o.push(Math.round((g.d[i] + g.d[i + 1] + g.d[i + 2]) / 3 * g.d[i + 3] / 255)); return o; }
	function memoSave(c, xf, layer) {
		try { var g = PE.clipSig; if (!g) { localStorage.removeItem(MEMO); return; } var m = { t: Date.now(), w: c.width, h: c.height, g: grey(g), xf: xf };
			if (layer) { m.L = {}; ["name", "type", "opacity", "blend", "_pad", "_amw", "_drawnFont"].forEach(function (k) { if (layer[k] !== undefined) m.L[k] = layer[k]; }); ["text", "eq", "shape", "crop", "fx", "adj"].forEach(function (k) { if (layer[k]) m.L[k] = JSON.parse(JSON.stringify(layer[k])); }); }
			localStorage.setItem(MEMO, JSON.stringify(m)); } catch (e) {}
	}
	function memoFor(im) {
		var m; try { m = JSON.parse(localStorage.getItem(MEMO) || "null"); } catch (e) { return null; } if (!m || !m.g || Date.now() - m.t > 7 * 864e5) return null;
		var w = im.naturalWidth || im.width, h = im.naturalHeight || im.height, r = w / m.w; if (Math.abs(h / m.h - r) > 0.02 || !(Math.abs(r - 1) < 0.02 || Math.abs(r - 2) < 0.04 || Math.abs(r - 0.5) < 0.02)) return null;
		var b = sig(im); if (!b) return null; var gb = grey(b), diff = 0; for (var i = 0; i < m.g.length; i++) diff += Math.abs(m.g[i] - gb[i]); return diff / m.g.length < 14 ? m : null;
	}
	function pasteRemembered(im) {   // true when the picture is a copy made in this editor (another tab / before a reload): placed like the copied layer
		if (!PE.doc) return false; var m = memoFor(im); if (!m) return false; var c = PE.mk(m.w, m.h); c.getContext("2d").drawImage(im, 0, 0, m.w, m.h);
		var xf = m.xf || {}, info = m.L || {}, L = PE.makeLayer({ canvas: c, name: (info.name || "Pasted layer") + (info.name ? " copy" : ""), text: info.text || null, cx: xf.cx != null ? xf.cx : PE.doc.w / 2, cy: xf.cy != null ? xf.cy : PE.doc.h / 2, src: PE.mkSrc({ how: "paste", clip: "editor" }, m.w, m.h) });
		L.sx = xf.sx || 1; L.sy = xf.sy || 1; L.rot = xf.rot || 0; ["type", "opacity", "blend", "_pad", "_amw", "_drawnFont", "eq", "shape", "crop", "fx", "adj"].forEach(function (k) { if (info[k] !== undefined) L[k] = info[k]; });
		PE.addLayer(L); PE.commit("Paste layer"); PE.setTool("move"); return true;
	}
	function sig(c) { try { var t = PE.mk(12, 12), x = t.getContext("2d"); x.drawImage(c, 0, 0, 12, 12); return { w: c.width, h: c.height, d: x.getImageData(0, 0, 12, 12).data }; } catch (e) { return null; } }
	function sameAsClip(im) { var a = PE.clipSig, w = im.naturalWidth || im.width, h = im.naturalHeight || im.height; if (!PE.clipCanvas) return false; if (!clipAway) return true; if (!a) return false; var r = w / a.w; if (Math.abs(h / a.h - r) > 0.02 || !(Math.abs(r - 1) < 0.02 || Math.abs(r - 2) < 0.04 || Math.abs(r - 0.5) < 0.02)) return false; var b = sig(im); if (!b) return false; var diff = 0; for (var i = 0; i < a.d.length; i++) diff += Math.abs(a.d[i] - b.d[i]); return diff / a.d.length < 14; }
	function copySel(cut) {
		var L = PE.active(); if (!PE.doc || !L) return; var c, xf;
		if (!PE.sel && !cut && PE.copyLayers && (PE.multi().length > 1 || PE.isGroup(L))) { PE.copyLayers(); clipAway = false; return; }   // round 13: several layers / a group, for this or another tab
		/* a text / equation / shape layer is copied as itself (still editable when pasted, like Duplicate), even when a selection is left over from earlier:
		 * text and equations always, a shape when the selection holds all of it. A selection only cuts pixels out of picture layers. */
		var vec = !PE.isGroup(L) && (L.type === "text" && L.text || L.eq || L.shape), wholeVec = false;
		if (vec && PE.sel && !cut) { if (L.type === "text" || L.eq) wholeVec = true; else { var sb = PE.selBounds(), lb = PE.bounds(L); wholeVec = !!sb && sb.x <= lb.x + 1 && sb.y <= lb.y + 1 && sb.x + sb.w >= lb.x + lb.w - 1 && sb.y + sb.h >= lb.y + lb.h - 1; } }
		if (PE.sel && !wholeVec) { var b = PE.selBounds(); if (!b) return; c = PE.mk(b.w, b.h); var x = c.getContext("2d"); PE.drawLayer(x, L, [1, 0, 0, 1, -b.x, -b.y], "cp", b.w, b.h); x.globalCompositeOperation = "destination-in"; x.drawImage(PE.sel.c, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h); xf = { cx: b.x + b.w / 2, cy: b.y + b.h / 2, sx: 1, sy: 1, rot: 0 }; }
		else { c = PE.mk(L.canvas.width, L.canvas.height); c.getContext("2d").drawImage(L.canvas, 0, 0); xf = { cx: L.cx, cy: L.cy, sx: L.sx, sy: L.sy, rot: L.rot }; }
		remember(c, xf, (!PE.sel || wholeVec) && !PE.isGroup(L) ? PE.copyLayerObj(L, "") : null); c.toBlob(function (b) { try { navigator.clipboard.write([new ClipboardItem({ "image/png": b })]).catch(function () {}); } catch (e) {} });
		if (cut) clearSel(); PE.toast(cut ? "Cut" : wholeVec ? "Copied the whole " + (L.type === "text" ? "text" : L.eq ? "equation" : "shape") + " (it stays editable when pasted)" : "Copied");
	}
	function copyMerged() { if (!PE.doc) return; var c = PE.flatten(), b = PE.sel && PE.selBounds(), xf = { cx: PE.doc.w / 2, cy: PE.doc.h / 2, sx: 1, sy: 1, rot: 0 }; if (b) { var n = PE.mk(b.w, b.h), x = n.getContext("2d"); x.drawImage(c, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h); x.globalCompositeOperation = "destination-in"; x.drawImage(PE.sel.c, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h); c = n; xf = { cx: b.x + b.w / 2, cy: b.y + b.h / 2, sx: 1, sy: 1, rot: 0 }; } remember(c, xf); c.toBlob(function (bl) { try { navigator.clipboard.write([new ClipboardItem({ "image/png": bl })]).then(function () { PE.toast("Copied merged image"); }); } catch (e) { PE.toast("Copied"); } }); }
	PE.clearSelection = function () { clearSel(); };
	function clearSel() { var L = PE.active(); if (!L) return; if (!PE.sel) { PE.toast("Make a selection first (or delete the layer)"); return; } if (!PE.prepare(L, false, true)) return; var t = L.editMask && L.mask ? L.mask : L.canvas, o = PE.origin(L), x = t.getContext("2d"); x.save(); x.globalCompositeOperation = "destination-out"; x.drawImage(PE.sel.c, -o.x, -o.y); x.restore(); var cleaned = t === L.canvas ? cleanSpill(L, o) : 0; L.rev++; PE.commit(cleaned ? "Delete + clean edges" : "Clear selection"); }
	/* after deleting a wand-selected green / blue / red screen: take its tint out of the pixels within 3 px of the cut (on the layer the wand picked) */
	function cleanSpill(L, o) { var wl = PE.wandLast; if (!wl || !wl.rgb || wl.sel !== PE.sel || wl.layer !== L.id || P.spillChannel(wl.rgb) < 0) return 0;
		var dd = PE.doc, m = P.growShrinkMask(PE.selMask(), dd.w, dd.h, 3, true), c = L.canvas, cw = c.width, ch = c.height, reg = new Uint8Array(cw * ch);
		for (var y = 0; y < ch; y++) { var dy = y + o.y; if (dy < 0 || dy >= dd.h) continue; for (var xx = 0; xx < cw; xx++) { var dx = xx + o.x; if (dx >= 0 && dx < dd.w && m[dy * dd.w + dx]) reg[y * cw + xx] = 1; } }
		var cx = c.getContext("2d"), im = cx.getImageData(0, 0, cw, ch), n = P.despill(im.data, cw, ch, wl.rgb, reg); if (n) cx.putImageData(im, 0, 0); return n; }
	function fillSel(color) {
		var L = PE.active(); if (!PE.doc || !PE.prepare(L)) return; var o = PE.origin(L), c = PE.mk(L.canvas.width, L.canvas.height), x = c.getContext("2d"); x.fillStyle = color; x.fillRect(0, 0, c.width, c.height);
		PE.paintInto(L, c, o.x, o.y, { target: L.editMask && L.mask ? "mask" : "pixel" }); PE.commit("Fill");
	}
	function paintClipboardImage(src, name, at, clip) { var meta = { how: "paste", clip: clip || "clipboard" }; if (!PE.doc) { PE.openImageSource(src, name || "Pasted image", meta); PE.setTool("move"); return; } PE.placeSource(src, name || "Pasted", at, meta); PE.setTool("move"); }
	function pasteOwn() {   // our own copy: back on the spot it came from (same size, turn and flip as the layer it was copied from)
		if (PE.clipLayer && PE.doc) { var n = PE.copyLayerObj(PE.clipLayer, " copy"); n.locked = false; PE.addLayer(n); PE.commit("Paste layer"); PE.setTool("move"); return; }
		var xf = PE.clipXf, L = PE.placeSource(PE.clipCanvas, "Pasted layer", xf ? { x: xf.cx, y: xf.cy } : null, { how: "paste", clip: "editor" });
		if (L && xf && (xf.sx !== 1 || xf.sy !== 1 || xf.rot)) { L.sx = xf.sx; L.sy = xf.sy; L.rot = xf.rot; PE.invalidate(); PE.commit("Paste in place"); }
		PE.setTool("move");
	}
	function pasteInternal() { if (PE.layerClipNewest && PE.layerClipNewest()) { PE.pasteLayers(); return; } if (PE.clipCanvas) pasteOwn(); else if (navigator.clipboard && navigator.clipboard.read) { navigator.clipboard.read().then(function (items) { for (var i = 0; i < items.length; i++) { var t = items[i].types.filter(function (t) { return /^image\//.test(t); })[0]; if (t) { items[i].getType(t).then(function (b) { return PE.decodeFile(b); }).then(function (im) { if (!pasteRemembered(im)) paintClipboardImage(im, "Pasted image"); }); return; } } PE.toast("Nothing to paste"); }).catch(function () { PE.toast("Use Ctrl+V to paste an image"); }); } else PE.toast("Use Ctrl+V to paste an image"); }
	document.addEventListener("paste", function (e) {
		if (/INPUT|TEXTAREA|SELECT/.test((e.target || {}).tagName || "") || PE.modalOpen()) return; var items = (e.clipboardData && e.clipboardData.items) || [];
		if (PE.layerClipNewest && PE.layerClipNewest()) { var ext = clipAway && Array.prototype.some.call(items, function (it) { return it.kind === "file" && /^image\//.test(it.type); }); if (!ext) { e.preventDefault(); PE.pasteLayers(); return; } }   // round 13: layers copied with Ctrl+C (several / a group)
		var gf = []; for (var j = 0; j < items.length; j++) if (items[j].kind === "file") { var ff = items[j].getAsFile(); if (ff && /\.xcf$/i.test(ff.name)) gf.push(ff); }
		if (gf.length) { e.preventDefault(); openFiles(gf, { place: !!PE.doc, how: "paste" }); return; }   // a GIMP file copied in the file manager
		for (var i = 0; i < items.length; i++) if (items[i].kind === "file" && /^image\//.test(items[i].type)) { var f = items[i].getAsFile(); e.preventDefault(); PE.decodeFile(f).then(function (im) { if (PE.doc && sameAsClip(im)) pasteOwn(); else if (!pasteRemembered(im)) paintClipboardImage(im, "Pasted image"); }).catch(function () { PE.toast("Can't read that image"); }); return; }
		var tx = e.clipboardData && e.clipboardData.getData("text/plain"); if (tx && PE.looksLikeLatex(tx)) { e.preventDefault(); PE.dlgEquation(null, null, tx.trim().replace(/^\$+|\$+$/g, "")); return; }
		if (PE.clipCanvas) { e.preventDefault(); pasteOwn(); }
	});
	function align(how) {
		var L = PE.active(), d = PE.doc; if (!L) return; var b = PE.bounds(L), dx = 0, dy = 0;
		if (how === "left") dx = -b.x; if (how === "hcenter") dx = d.w / 2 - (b.x + b.w / 2); if (how === "right") dx = d.w - (b.x + b.w); if (how === "top") dy = -b.y; if (how === "vcenter") dy = d.h / 2 - (b.y + b.h / 2); if (how === "bottom") dy = d.h - (b.y + b.h);
		PE.translate(L, Math.round(dx), Math.round(dy)); PE.touch(L); PE.commit("Align " + (PE.isGroup(L) ? "group" : "layer"));
	}
	function fitLayer(cover) { var L = PE.active(), d = PE.doc; if (!L) return; if (PE.isGroup(L)) { PE.toast("Select a normal layer"); return; } var w = L.canvas.width, h = L.canvas.height, s = cover ? Math.max(d.w / w, d.h / h) : Math.min(d.w / w, d.h / h); L.sx = Math.sign(L.sx || 1) * s; L.sy = Math.sign(L.sy || 1) * s; L.rot = 0; L.cx = d.w / 2; L.cy = d.h / 2; PE.touch(L); PE.commit(cover ? "Fill canvas" : "Fit to canvas"); }
	function resetTransform() { var L = PE.active(); if (!L) return; if (PE.isGroup(L)) { PE.toast("Select a normal layer"); return; } L.sx = L.sy = 1; L.rot = 0; PE.touch(L); PE.commit("Reset transform"); }
	function promptNum(title, label, val, min, max, fn) { var wrap = el("div"), f = PE.form([{ k: "v", label: label, type: "range", min: min, max: max, step: 1, val: val, unit: "px" }], null); wrap.appendChild(f.el); PE.modal({ title: title, body: wrap, buttons: [{ label: "Cancel", act: function (m) { m.close(); } }, { label: "OK", primary: true, act: function (m) { var v = f.get().v; m.close(); fn(v); } }] }); }
	function needSel() { if (!PE.sel) { PE.toast("Make a selection first"); return false; } return true; }
	function needDoc() { if (!PE.doc) { PE.toast("Open or create an image first"); return false; } return true; }

	/* ---------- files ---------- */
	/* ---------- PSD (ag-psd): layers with their groups, masks, opacity, blend modes, fill opacity and layer effects (bevel and emboss, stroke, shadows,
	   glows, satin, overlays: L.fx, drawn live here and written back as real Photoshop effects). What cannot be drawn is listed after opening. ---------- */
	var PSD_LIB = "https://cdn.jsdelivr.net/npm/ag-psd@30.1.1/dist/bundle.js";
	var PSD_BLEND = { "normal": "source-over", "multiply": "multiply", "screen": "screen", "overlay": "overlay", "darken": "darken", "lighten": "lighten", "color dodge": "color-dodge", "color burn": "color-burn", "hard light": "hard-light", "soft light": "soft-light", "difference": "difference", "exclusion": "exclusion", "hue": "hue", "saturation": "saturation", "color": "color", "luminosity": "luminosity", "linear dodge": "lighter" };
	function psdMask(n, c) {
		var mk0 = n.mask; if (!mk0 || !mk0.canvas || mk0.disabled) return null;
		var w = c.width, h = c.height, m = PE.mk(w, h), x = m.getContext("2d"), dflt = mk0.defaultColor == null ? 255 : mk0.defaultColor;
		if (dflt > 0) { x.fillStyle = "rgba(0,0,0," + (dflt / 255) + ")"; x.fillRect(0, 0, w, h); }
		var mc = mk0.canvas, mw = mc.width, mh = mc.height, src = mc.getContext("2d").getImageData(0, 0, mw, mh), out = x.createImageData(mw, mh);
		for (var i = 0; i < mw * mh; i++) out.data[i * 4 + 3] = src.data[i * 4];   // grey value = how much shows
		var ox = (mk0.left || 0) - (n.left || 0), oy = (mk0.top || 0) - (n.top || 0), t = PE.mk(mw, mh); t.getContext("2d").putImageData(out, 0, 0);
		x.clearRect(ox, oy, mw, mh); x.drawImage(t, ox, oy); return m;
	}
	function loadPsd(buf, name, meta) {
		return loadScript(PSD_LIB, function () { return window.agPsd; }).then(function (ag) {
			var psd = ag.readPsd(new Uint8Array(buf), { skipThumbnail: true }), out = [], notes = [], seen = {}, nFx = 0, ir = psd.imageResources || {};
			var note = function (t) { if (!seen[t]) { seen[t] = 1; notes.push(t); } };
			if (!PE.newDoc(psd.width, psd.height, null, I.baseName(name))) return; var d = PE.doc; d.layers = []; d.file = PE.mkSrc(Object.assign({ file: name }, meta || {}, { how: "psd" }));
			if (ir.globalAngle != null || ir.globalAltitude != null) d.light = { angle: ir.globalAngle == null ? 120 : ir.globalAngle, alt: ir.globalAltitude == null ? 30 : ir.globalAltitude };
			var lt = PE.light(), tmeta = PE.psdTextMeta ? PE.psdTextMeta(psd) : {}, li = -1, nText = 0;
			(function walk(list, gid) {   // ag-psd lists layers bottom first, like the editor; a group's header goes after its members
				(list || []).forEach(function (n) {
					if (n.children) {
						var G = PE.makeGroup(n.name || "Group"); G.collapsed = !n.opened; G.visible = !n.hidden; G.opacity = n.opacity == null ? 1 : n.opacity; G.group = gid; walk(n.children, G.id); out.push(G);
						if (n.effects && !n.effects.disabled && Object.keys(n.effects).some(function (k) { return k !== "scale" && k !== "disabled"; })) note("Effects on a group (“" + (n.name || "Group") + "”) are left out: put them on its layers");
						if (n.blendMode && n.blendMode !== "pass through" && n.blendMode !== "normal") note("A group's blend mode (“" + n.name + "”: " + n.blendMode + ") is not used: groups mix their layers one by one");
						return;
					}
					li++;
					if (n.adjustment) { note("Adjustment layers (“" + (n.name || "") + "”, " + (n.adjustment.type || "adjustment") + ") are left out"); return; }
					if (!n.canvas) return;
					var TL = tmeta[li] && PE.psdTextLayer(tmeta[li], n), c = PE.clone(n.canvas), L = TL || PE.makeLayer({ canvas: c, name: n.name || "Layer", x: n.left || 0, y: n.top || 0 }); L.src = PE.mkSrc({ how: "psd", file: name }, c.width, c.height); if (TL) nText++;
					L.visible = !n.hidden; L.opacity = n.opacity == null ? 1 : n.opacity; L.group = gid; L.blend = PSD_BLEND[n.blendMode] || "source-over";
					if (n.blendMode && !PSD_BLEND[n.blendMode]) note("Blend mode “" + n.blendMode + "” is drawn as Normal");
					var mm = psdMask(n, c); if (mm) L.mask = mm;
					if (n.text && !TL) note("Text layers open as pixels (the look of the text, with its effects still live)");
					if (!n.text && !TL && tmeta[li]) note("A text layer (“" + (n.name || "") + "”) was changed in another program, so it opens as pixels");
					if (n.placedLayer) note("Smart objects open as pixels");
					if (n.clipping) note("Clipping masks (“" + (n.name || "") + "”) are drawn as normal layers");
					var r = P.fxFromPsd(n.effects, n.fillOpacity, lt.angle, lt.alt); if (r.fx) { L.fx = r.fx; nFx++; } r.notes.forEach(function (t) { note("“" + (n.name || "Layer") + "”: " + t); });
					out.push(L);
				});
			})(psd.children, null);
			if (!out.length && psd.canvas) out.push(PE.makeLayer({ name: "Background", canvas: PE.clone(psd.canvas) }));
			d.layers = out; if (!d.layers.some(function (L) { return !PE.isGroup(L); })) d.layers.push(PE.makeLayer({ name: "Layer 1" }));
			d.activeId = d.layers[d.layers.length - 1].id; PE.relink(); PE.commit("Open PSD"); PE.historyStartHere(); PE.dirty = false; PE.fit(); PE.emit("docsize"); PE.emit("layers"); PE.setTool("move");
			var nl = d.layers.filter(function (L) { return !PE.isGroup(L); }).length, ng = d.layers.length - nl, msg = "Opened " + nl + " layer" + (nl === 1 ? "" : "s") + (ng ? " in " + ng + " group" + (ng === 1 ? "" : "s") : "") + " from the PSD" + (nText ? ", " + nText + " text" + (nText === 1 ? "" : "s") + " still editable" : "") + (nFx ? ", " + nFx + " with layer effects (live: Layer → Layer style to change them)" : "");
			if (!notes.length) { PE.toast(msg); return; }
			var w = el("div", "pe-xcf-notes"); w.innerHTML = "<p>" + esc(msg) + ". A few things in it are drawn differently here:</p><ul>" + notes.map(function (t) { return "<li>" + esc(t) + "</li>"; }).join("") + "</ul>";
			PE.modal({ title: "Opened “" + name + "”", body: w, buttons: [{ label: "OK", primary: true, act: function (m) { m.close(); } }] });
		});
	}
	function loadScript(url, get) { return new Promise(function (res, rej) { if (get()) return res(get()); PE.toast("Loading PSD support…"); var s = document.createElement("script"); s.src = url; s.onload = function () { get() ? res(get()) : rej(new Error("PSD library failed")); }; s.onerror = function () { rej(new Error("Could not load the PSD library (offline?)")); }; document.head.appendChild(s); }); }
	PE.psdTree = function () {   // the layers as ag-psd children (bottom first, groups nested); a layer with a style is written without it, plus the style as Photoshop effects
		var d = PE.doc, MAP = {}, lt = PE.light(), nFx = 0, nodes = []; for (var k in PSD_BLEND) MAP[PSD_BLEND[k]] = k; PE.relink();
		function node(L) {
			if (PE.isGroup(L)) return { name: L.name, opened: !L.collapsed, hidden: !L.visible, opacity: L.opacity, blendMode: "pass through", children: d.layers.filter(function (x) { return x.group === L.id; }).map(node) };
			var fx = PE.hasFx(L) ? P.fxToPsd(L.fx, lt.angle) : null, c = PE.mk(d.w, d.h), x = c.getContext("2d");
			PE.drawLayer(x, Object.assign({}, L, { _p: null, opacity: 1, blend: "source-over", visible: true, noFx: !!fx, _fxc: null }), [1, 0, 0, 1, 0, 0], "psd", d.w, d.h);
			var o = { name: L.name, canvas: c, left: 0, top: 0, opacity: L.opacity, hidden: !L.visible, blendMode: MAP[L.blend] || "normal" }; nodes.push([L, o]);
			if (fx) { if (fx.effects) { o.effects = fx.effects; nFx++; } if (fx.fillOpacity < 1) o.fillOpacity = fx.fillOpacity; }
			return o;
		}
		var kids = d.layers.filter(function (L) { return L.group == null; }).map(node);
		return { width: d.w, height: d.h, children: kids, imageResources: { globalAngle: Math.round(lt.angle), globalAltitude: Math.round(lt.alt) }, nFx: nFx, nodes: nodes };
	};
	function savePsd() { if (needDoc()) PE.savePsdNow(); }   // round 9: psd.js (linked PSD file / numbered downloads)
	PE.loadPsdBuffer = loadPsd; PE.savePsd = savePsd;
	function openFiles(files, opts) {
		opts = opts || {}; files = Array.prototype.slice.call(files); if (!files.length) return;
		var proj = files.filter(function (f) { return /\.(mesproj|zip)$/i.test(f.name); })[0], psd = files.filter(function (f) { return /\.psd$/i.test(f.name); })[0], xcfs = files.filter(function (f) { return /\.xcf$/i.test(f.name); }), imgs = files.filter(function (f) { return /^image\//.test(f.type) || /\.(png|jpe?g|jfif|webp|gif|bmp|avif|svg|ico|heic|heif)$/i.test(f.name); });
		var meta = function (f) { return { how: opts.how || "open", file: f.name, path: f.webkitRelativePath || "", bytes: f.size || 0, dir: opts.dir || "", hk: opts.hk || "" }; };
		if (proj) { openProjectFile(proj, opts, meta(proj)); return; }
		if (psd) {   // a PSD is opened as the image (also when dropped on an open one: you are asked first); with a file handle, Save writes back into it
			if (!confirmReplace()) return; var hpp = opts.fh ? Promise.resolve(opts.fh) : opts.handles ? Promise.resolve(opts.handles).then(function (hs) { return (hs || []).filter(function (h) { return h && h.kind === "file" && h.name === psd.name; })[0] || null; }, function () { return null; }) : Promise.resolve(null);
			psd.arrayBuffer().then(function (b) { return loadPsd(b, psd.name, meta(psd)); }).then(function () { return hpp; }).then(function (h) {
				if (!PE.doc || !PE.linkPsd) return; PE.linkPsd(h, psd.name, { lm: psd.lastModified, opened: true });
				if (h) PE.toast("Opened " + psd.name + ": " + MOD + "S saves back into this PSD");
			}).catch(function (e) { PE.toast(e && e.message || String(e)); }); return;
		}
		imgs = imgs.filter(function (f) { return !/\.(psd|xcf)$/i.test(f.name); });
		if (xcfs.length) {   // GIMP files: open the first as the image (or, when placing into an open image, add each as a group of layers), then any pictures as layers
			var place = !!(opts.place && PE.doc); if (!place && !confirmReplace()) return;
			var xc = Promise.resolve(); xcfs.forEach(function (f, i) { xc = xc.then(function () { return f.arrayBuffer(); }).then(function (b) { PE.loadXcf(b, f.name, meta(f), place || i > 0); }).catch(function (e) { PE.toast("Can't read " + f.name + ": " + (e && e.message || e)); }); });
			if (imgs.length) xc.then(function () { if (PE.doc) openFiles(imgs, Object.assign({}, opts, { place: true })); });
			return;
		}
		if (!imgs.length) { PE.toast("That file type is not supported (use PNG, JPG, WebP, GIF, BMP, AVIF, SVG, PSD, GIMP .xcf)"); return; }
		var first = !PE.doc || (!opts.place && confirmReplace()); if (!PE.doc) first = true; else if (!opts.place && !first) return;
		var chain = Promise.resolve(); imgs.forEach(function (f, i) { chain = chain.then(function () { return PE.decodeFile(f).then(function (im) { if (first && i === 0 && (!PE.doc || !opts.place)) { PE.openImageSource(im, f.name, meta(f)); } else PE.placeSource(im, I.baseName(f.name), opts.at, meta(f)); }).catch(function () { PE.toast("Can't read " + f.name); }); }); });
		chain.then(function () { PE.setTool("move"); if (imgs.length > 1) PE.toast(imgs.length + " images added as layers"); });
	}
	/* a .mesproj, or a .zip with a project.json in it. With a file handle (File -> Open picker, a drop in Chrome / Edge / Brave, the connected folder) the
	 * project is linked to the file, so Save writes back to it */
	function openProjectFile(f, opts, m) {
		var hp = opts.fh ? Promise.resolve(opts.fh) : opts.handles ? Promise.resolve(opts.handles).then(function (hs) { return (hs || []).filter(function (h) { return h && h.kind === "file" && h.name === f.name; })[0] || null; }, function () { return null; }) : Promise.resolve(null);
		f.arrayBuffer().then(function (b) {
			var u = new Uint8Array(b); if (!PE.isProjectZip(u)) { PE.toast(/\.zip$/i.test(f.name) ? "“" + f.name + "” is a ZIP without a MES project in it (no project.json). To use its pictures, unzip it and drop them here" : "“" + f.name + "” is not a MES project file"); return; }
			if (!confirmReplace()) return;
			return PE.loadProject(b, f.name, m).then(function () { return hp; }).then(function (h) {
				if (h) PE.linkProject(h, { dir: opts.dir || "", lm: f.lastModified }); else PE.rememberProject({});
				PE.setTool("move"); PE.toast(h ? "Opened " + f.name + ": " + MOD + "S saves back to this file" : "Project opened" + (PE.canOpenPicker() ? " (use File → Open project… so " + MOD + "S can save back to the same file)" : ""));
			});
		}).catch(function (e) {   // a file that cannot be read: an online-only OneDrive / iCloud placeholder, or a folder the browser handed over as a file
			if (e && (e.name === "NotReadableError" || e.name === "NotFoundError")) { PE.toast("Could not read “" + f.name + "”. If it is in OneDrive or iCloud, make it available on this computer first (right-click → Always keep on this device), then drop it again. If it is a folder (an unzipped project), use File → Open project folder…"); return; }
			PE.toast(e && e.message || String(e)); });
	}
	function confirmReplace() { return true; }   // round 13: an opened file goes into a new tab (tabs.js), nothing is replaced
	PE.openFiles = openFiles; PE.confirmReplace = confirmReplace;
	/* File -> Open: the browser's file picker that returns file handles (so a project opened this way can be saved back in place), else the plain file input */
	var OPEN_ACCEPT = "image/*,.psd,.xcf,.mesproj,.zip";
	function pickOpen() {
		if (PE.canOpenPicker()) {
			var dh = PE.folderHandle && PE.folderHandle(), o = { id: "mes-photo-open", multiple: true, types: [{ description: "Pictures, projects, PSD and GIMP files", accept: { "image/png": [".png"], "image/jpeg": [".jpg", ".jpeg"], "image/webp": [".webp"], "image/gif": [".gif"], "image/bmp": [".bmp"], "image/avif": [".avif"], "image/svg+xml": [".svg"], "application/zip": [".mesproj", ".zip"], "application/octet-stream": [".psd", ".xcf"] } }] }; if (dh) o.startIn = dh;
			window.showOpenFilePicker(o).then(function (hs) { return Promise.all(hs.map(function (h) { return h.getFile(); })).then(function (fs) { openFiles(fs, { handles: hs }); }); }).catch(function (x) { if (x && x.name === "AbortError") return; pickFiles(OPEN_ACCEPT, true, function (fs) { openFiles(fs); }); });
			return;
		}
		pickFiles(OPEN_ACCEPT, true, function (fs) { openFiles(fs); });
	}
	PE.pickOpen = pickOpen;
	function pickFiles(accept, multiple, cb) { var inp = $("pe-file"); inp.accept = accept; inp.multiple = !!multiple; inp.onchange = function () { var fs = Array.prototype.slice.call(inp.files); inp.value = ""; if (fs.length) cb(fs); }; inp.click(); }
	PE.pickFontFile = function () { pickFiles(".ttf,.otf,.woff,.woff2", false, function (fs) { PE.loadFontFile(fs[0]).then(function () { PE.toast("Font loaded"); }).catch(function () { PE.toast("Could not load that font"); }); }); };
	var stage = PE.els.stage;
	["dragenter", "dragover"].forEach(function (ev) { stage.addEventListener(ev, function (e) { if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], "Files") >= 0) { e.preventDefault(); stage.classList.add("is-drop"); } }); });
	["dragleave", "drop"].forEach(function (ev) { stage.addEventListener(ev, function () { stage.classList.remove("is-drop"); }); });
	stage.addEventListener("drop", function (e) {
		/* a dropped FOLDER (an unzipped .mesproj, or a folder of pictures): read it with the entry / handle API, which must be asked during the drop event itself */
		try { var its = Array.prototype.slice.call((e.dataTransfer && e.dataTransfer.items) || []).filter(function (it) { return it.kind === "file"; }), ents = its.map(function (it) { try { return it.webkitGetAsEntry ? it.webkitGetAsEntry() : null; } catch (x) { return null; } }), di = -1;
			ents.forEach(function (en, i) { if (di < 0 && en && en.isDirectory) di = i; });
			if (di >= 0 && PE.openDroppedFolder) { e.preventDefault(); var hp = null; try { hp = its[di].getAsFileSystemHandle ? its[di].getAsFileSystemHandle() : null; } catch (x) { hp = null; } PE.openDroppedFolder(ents[di], hp); return; }
		} catch (x) { }
		if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) { e.preventDefault(); var at = PE.doc ? PE.toDoc(e.clientX, e.clientY) : null; var hs = null; try { var items = Array.prototype.slice.call(e.dataTransfer.items || []); if (items.length && items[0].getAsFileSystemHandle) hs = Promise.all(items.map(function (it) { return it.kind === "file" ? it.getAsFileSystemHandle().catch(function () { return null; }) : null; })); } catch (x) { hs = null; }
		openFiles(e.dataTransfer.files, { place: !!PE.doc, at: null, how: "drop", handles: hs }); } });
	function saveProject() { PE.saveProject(); }   // Save / Save as / download: projects.js
	/* the top-bar Save button shows a dot while there are changes that are not in a saved project file */
	function saveState() { setTimeout(function () { var b = $("pe-save"), on = !!(PE.doc && PE.dirty && PE.hist.stack.length > 1); if (!b) return; b.classList.toggle("is-dirty", on); var L = PE.projectLink && PE.projectLink(); b.title = (L ? "Save project to " + PE.projectWhere() : "Save project: a .mesproj file that keeps every layer, group and comp") + " (" + MOD + "S)" + (on ? ". You have changes that are not saved in a project file yet." : ""); if (PE.drawProjectBar) PE.drawProjectBar(); }, 0); }
	PE.saveState = saveState; PE.on("history", saveState); PE.on("docsize", saveState);

	/* ---------- autosave (IndexedDB, per project, with Recent projects): projects.js ---------- */
	window.addEventListener("beforeunload", function (e) { if (!window.__mesCloudLeaving && PE.doc && PE.dirty && PE.hist.stack.length > 1) { e.preventDefault(); e.returnValue = ""; } });

	function toggleSelEdges() { PE.selHidden = !PE.selHidden; PE.invalidateOverlay(); if (PE.rebuildMenus) PE.rebuildMenus(); PE.toast(PE.selHidden ? "Selection edges hidden (the selection still works). " + (isMac ? "⌘" : "Ctrl+") + "H shows them" : "Selection edges shown"); }
	/* ---------- menus ---------- */
	var isMac = /Mac|iPhone|iPad/.test(navigator.platform), MOD = isMac ? "⌘" : "Ctrl+";
	function adj(list) { return list.map(function (a) { return { label: a.title, act: function () { if (needDoc()) PE.runAdjust(a.id); } }; }); }
	var MENUS = [
		{ label: "File", items: [{ label: "New image…", title: "Opens in a new tab: the pictures already open stay open", act: function () { PE.dlgNew(); } }, { label: "Open image / PSD / GIMP / project…", key: MOD + "O", act: pickOpen }, { label: "Open project file…", icon: "📂", title: "Open a .mesproj (or a .zip with a project in it) so that Save writes back to the same file", act: function () { PE.openProjectPicker(); } }, { label: "Open project folder…", icon: "📁", title: "Open an unzipped project: a folder with project.json and the layer PNGs in it (Chrome / Edge: Save then writes back into that folder)", act: function () { PE.openProjectFolderPicker(); } }, { label: "Close this tab", act: function () { if (PE.closeTab) PE.closeTab(); }, title: "Close the picture / project in this tab (the others stay open)" }, { label: "Open recent…", act: function () { PE.dlgRecent(); }, title: "Projects autosaved in this browser and project files opened or saved here" }, { label: "Insert equation (LaTeX)…", act: function () { PE.dlgEquation(null, null); } }, { label: "Place image(s) as layers…", act: function () { if (!needDoc()) return; pickFiles("image/*,.xcf", true, function (fs) { openFiles(fs, { place: true }); }); } }, "-",
			{ label: function () { var L = PE.psdHome && PE.psdHome() && PE.psdLink(); return L ? "Save " + (L.handle ? L.name : "PSD") : "Save project"; }, tag: "keeps layers", icon: "💾", hi: true, key: MOD + "S", act: saveProject, title: "Saves every layer, group, mask and text. A picture opened from a PSD (or saved as one) saves to that PSD; otherwise a .mesproj project file. Once it is in a file, this writes to that same file" }, { label: "Save project as…", key: MOD + "Alt+Shift+S", act: function () { PE.saveProjectAs(); }, title: "Save the project under a new name or in another folder" }, { label: function () { return (PE.autoFileOn() ? "✓ " : "") + "Auto-save to the project file"; }, act: function () { PE.setAutoFile(!PE.autoFileOn()); }, title: "Write changes into the linked project file 20 s after you stop editing, so a synced folder (OneDrive…) always has the latest" }, { label: "Download project as .zip", act: function () { PE.downloadProjectZip(); }, title: "The same project as a normal .zip file (project.json + one PNG per layer): drop it on the editor to keep working" }, "-", { label: "Export as PNG / JPEG / WebP…", key: MOD + "Shift+E", act: function () { if (needDoc()) PE.dlgExport(); } }, { label: "Export the selected group as its own image…", act: function () { if (needDoc()) PE.dlgExportGroup(); } }, { label: "Export all comps as pictures (ZIP)…", act: function () { if (needDoc()) PE.dlgExportComps(); } }, { label: "Export every layer as PNG (ZIP)…", act: function () { PE.dlgExportLayers(); }, title: "One PNG per layer plus layers.json with the positions, for other apps" }, { label: function () { var L = PE.psdLink && PE.psdLink(); return L && L.handle ? "Save to " + L.name : "Save as PSD (Photoshop)"; }, act: savePsd, title: "A Photoshop file with the layers. Once saved (or opened from a PSD), this writes to the same PSD again" }, { label: "Save as a new PSD…", act: function () { if (needDoc()) PE.savePsdAs(); }, title: "Pick a new name or folder for the PSD; later saves go there" }, { label: "Save as GIMP file (.xcf)", act: function () { PE.saveXcf(); } }, "-",
			{ label: "Where are my images? (files, folder, autosave)…", act: function () { PE.dlgFolder("where"); } }, { label: "Keep working on another computer…", act: function () { PE.dlgFolder("move"); } }, { label: "Connect a folder on this computer…", act: function () { PE.dlgFolder("folder"); } }, "-", { label: "Copy merged image to clipboard", act: function () { if (needDoc()) copyMerged(); } }, { label: "Share as a link (temporary upload)…", act: function () { if (needDoc()) PE.dlgShare(); } }, "-", { label: "Open in the Watermark Remover…", title: "Opens mes.fm/watermark-remover in a new tab with this picture: remove a watermark or object, then upscale it. Nothing is uploaded.", act: function () { PE.sendPicture("/watermark-remover", "the Watermark Remover"); } }, { label: "Compress this picture (MES Compressor)…", title: "Opens mes.fm/compress in a new tab with this picture already in it: make the file smaller, aim for a size in KB. Nothing is uploaded.", act: function () { PE.sendPicture("/compress", "the Compressor"); } }, { label: "Convert this picture (PNG / JPG / WebP)…", title: "Opens the Bulk Image Converter in a new tab with this picture in it. Nothing is uploaded.", act: function () { PE.sendPicture("/image-converter", "the Image Converter"); } }, { label: "Bulk convert many images…", act: function () { window.open("/image-converter", "_blank"); } }, "-", { label: "Develop this photo in MES Darkroom…", title: "Opens MES Darkroom (a free Lightroom-style photo library and RAW developer) in a new tab with this picture in it. Nothing is uploaded.", act: function () { PE.sendPicture("/darkroom", "MES Darkroom"); } }, { label: "Organise and develop RAW photos (MES Darkroom)…", act: function () { window.open("/darkroom", "_blank"); } }] },
		{ label: "Edit", items: [{ label: "Undo", key: MOD + "Z", act: function () { PE.undo(); } }, { label: "Redo", key: MOD + "Shift+Z", act: function () { PE.redo(); } }, "-", { label: "Cut", key: MOD + "X", act: function () { copySel(true); } }, { label: "Copy", key: MOD + "C", act: function () { copySel(false); } }, { label: "Copy merged", act: function () { if (needDoc()) copyMerged(); } }, { label: "Paste as new layer", key: MOD + "V", act: pasteInternal }, { label: function () { return (PE.placeFull ? "✓ " : "") + "Paste big pictures at their original size"; }, title: "Off: a pasted or dropped picture bigger than the canvas is shrunk to fit. On: it keeps its real size (part of it may hang off the canvas)", act: function () { PE.placeFull = !PE.placeFull; sset({ pasteFull: PE.placeFull }); if (PE.rebuildMenus) PE.rebuildMenus(); PE.toast(PE.placeFull ? "Big pictures are now pasted at their original size" : "Big pictures are now shrunk to fit the canvas when pasted"); } }, "-", { label: "Blur / hide part of the picture…", icon: "▦", hi: true, title: "Blur, pixelate or cover text, faces, names or numbers: drag a box over them (censor / redact / mosaic / anonymise)", act: function () { PE.startBlur(); } }, "-", { label: "Copy layers (for any tab)", title: "Copies the selected layers or groups with their size, place, text, masks and styles, to paste in this or another tab (also after a reload)", act: function () { if (needDoc()) PE.copyLayers(); } }, { label: "Paste layers", act: function () { PE.pasteLayers(); } }, { label: "Copy layer style", key: PE.styleKey("C"), act: function () { if (needDoc()) PE.copyLayerStyle(); } }, { label: "Paste layer style", key: PE.styleKey("V"), act: function () { if (needDoc()) PE.pasteLayerStyle(); } }, "-",
			{ label: "Remove watermark / Magic eraser (AI)…", icon: "🧽", hi: true, key: "J", title: "Paint over a watermark, date stamp or small object (or drag a box) and AI fills it in from its surroundings. Only for your own pictures or ones you have permission to edit", act: function () { PE.startMagicErase(); } }, { label: "Erase selection with AI (remove object)", act: function () { if (needSel()) PE.aiEraseRun(); } }, { label: "Clear selection (transparent)", key: "Del", act: clearSel }, { label: "Remove a colour (make it see-through)…", act: function () { if (needDoc()) PE.removeColorDialog(PE.wandColor); } }, { label: "Fill with foreground colour", key: "Alt+Backspace", act: function () { if (needDoc()) fillSel(PE.fg); } }, { label: "Fill with background colour", key: MOD + "Backspace", act: function () { if (needDoc()) fillSel(PE.bg); } }, "-",
			{ label: "Select all", key: MOD + "A", act: function () { if (needDoc()) { PE.selAll(); PE.commit("Select all"); } } }, { label: "Deselect", key: MOD + "D", act: function () { if (PE.sel) { PE.selClear(); PE.commit("Deselect"); } } }, { label: "Reselect", key: MOD + "Shift+D", title: "Bring back the selection you last deselected", act: function () { if (needDoc()) PE.selReselect(); } }, { label: function () { return (PE.selHidden ? "" : "✓ ") + "Show selection edges"; }, key: MOD + "H", title: "Hide the dotted edge and the blue tint to see the real colours. The selection is still there", act: toggleSelEdges }, { label: "Invert selection", key: MOD + "Shift+I", act: function () { if (needDoc()) { PE.selInvert(); PE.commit("Invert selection"); } } },
			{ label: "Feather selection…", act: function () { if (needSel()) promptNum("Feather selection", "Radius", 8, 1, 200, function (v) { PE.selFeather(v); PE.commit("Feather"); }); } }, { label: "Grow selection…", act: function () { if (needSel()) promptNum("Grow selection", "By", 4, 1, 100, function (v) { PE.selGrow(v, true); PE.commit("Grow selection"); }); } }, { label: "Shrink selection…", act: function () { if (needSel()) promptNum("Shrink selection", "By", 4, 1, 100, function (v) { PE.selGrow(v, false); PE.commit("Shrink selection"); }); } }] },
		{ label: "Image", items: [{ label: "Image size…", act: function () { PE.dlgImageSize(); } }, { label: "Canvas size…", act: function () { PE.dlgCanvasSize(); } }, { label: "Fit to visible layers", title: "Make the canvas exactly the box around every visible layer (grows or crops it). Undo puts it back", act: function () { if (needDoc()) PE.fitCanvasToVisible(); } }, { label: "Upscale with AI (2× / 4×)…", act: function () { PE.aiUpscale(); } }, { label: "Crop to selection", act: function () { if (!needDoc()) return; var b = PE.selBounds(); if (!b) { PE.toast("Make a selection first, or use the Crop tool"); return; } PE.cropTo(b.x, b.y, b.w, b.h); } }, { label: "Trim transparent edges", act: function () { if (needDoc()) PE.trim(); } }, "-",
			{ label: "Rotate / straighten…", act: function () { PE.dlgStraighten(); } }, { label: "Rotate 90° clockwise", act: function () { if (needDoc()) PE.rotateImage(90); } }, { label: "Rotate 90° counter-clockwise", act: function () { if (needDoc()) PE.rotateImage(270); } }, { label: "Rotate 180°", act: function () { if (needDoc()) PE.rotateImage(180); } }, { label: "Flip horizontal", act: function () { if (needDoc()) PE.flipImage(true); } }, { label: "Flip vertical", act: function () { if (needDoc()) PE.flipImage(false); } }, "-", { label: "Flatten image", act: function () { if (needDoc()) PE.flattenImage(); } }] },
		{ label: "Layer", items: [{ label: "Original size (100%)", title: "Set the selected layer back to 100%: its pixels at their real size", act: function () { if (needDoc()) PE.originalSize(); } }, "-", { label: "Group layers", key: MOD + "G", act: function () { if (needDoc()) groupSelected(); } }, { label: "Ungroup", key: MOD + "Shift+G", act: function () { if (needDoc()) PE.ungroup(); } }, "-", { label: "New layer (empty)", key: MOD + "Shift+N", act: function () { if (needDoc()) PE.newRasterLayer(); } }, { label: "New solid colour layer… (white, black, any colour)", act: function () { PE.dlgFillLayer(); } }, { label: "Duplicate layer", key: MOD + "J", act: function () { if (needDoc()) PE.duplicateLayer(); } }, { label: "Delete layer", act: function () { if (needDoc()) PE.deleteLayer(); } }, { label: "Layer via copy (selection)", act: function () { if (needDoc()) PE.layerFromSelection(false); } }, { label: "Layer via cut (selection)", act: function () { if (needDoc()) PE.layerFromSelection(true); } }, "-",
			{ label: "Merge down", key: MOD + "E", act: function () { if (needDoc()) PE.mergeDown(); } }, { label: "Merge visible", act: function () { if (needDoc()) PE.mergeVisible(); } }, "-", { label: "Remove background (AI)…", act: function () { PE.aiRemoveBackground(); } }, { label: "Add layer mask", act: function () { if (needDoc()) PE.addMask(PE.active(), true); } }, { label: "Apply layer mask", act: function () { if (needDoc()) PE.applyMask(); } }, { label: "Delete layer mask", act: function () { if (needDoc()) PE.deleteMask(); } }, { label: "How layer masks work", act: function () { PE.maskHelp(); } }, { label: "Rasterize text layer", act: function () { var L = PE.active(); if (L && L.type === "text") { PE.rasterize(L); PE.commit("Rasterize"); } } }, "-",
			{ label: "Align: left", act: function () { align("left"); } }, { label: "Align: centre horizontally", act: function () { align("hcenter"); } }, { label: "Align: right", act: function () { align("right"); } }, { label: "Align: top", act: function () { align("top"); } }, { label: "Align: centre vertically", act: function () { align("vcenter"); } }, { label: "Align: bottom", act: function () { align("bottom"); } }, "-",
			{ label: "Copy layer style", key: PE.styleKey("C"), title: "Layer style + colour adjustments + opacity + blend mode. Stays copied when you switch tabs or reload", act: function () { if (needDoc()) PE.copyLayerStyle(); } }, { label: "Paste layer style", key: PE.styleKey("V"), title: "On the selected layer(s); on a group: on every layer in it", act: function () { if (needDoc()) PE.pasteLayerStyle(); } }, { label: "Move layers to another tab…", act: function () { if (needDoc()) PE.dlgMoveLayers(true); } }, { label: "Copy layers to another tab…", act: function () { if (needDoc()) PE.dlgMoveLayers(false); } }, "-",
			{ label: "Layer style…", act: function () { PE.dlgLayerStyle(); }, title: "Bevel and emboss, stroke, inner / drop shadow, inner / outer glow, satin, colour and gradient overlay: live, change or remove them any time" }, { label: "Layer style: bevel and emboss…", act: function () { PE.dlgLayerStyle(null, "bevel"); } }, { label: "Layer style: stroke (outline)…", act: function () { PE.dlgLayerStyle(null, "outline"); } }, { label: "Layer style: drop shadow…", act: function () { PE.dlgLayerStyle(null, "shadow"); } }, { label: "Layer style: glow…", act: function () { PE.dlgLayerStyle(null, "glow"); } }, { label: "Outline / shadow as a new layer (pixels)…", act: function () { PE.dlgEffect("outline"); } }, { label: "Crop layer (hide its edges)", key: "Y", act: function () { var L = PE.active(); if (needDoc() && L && !PE.isGroup(L)) PE.setTool("layercrop"); } }, { label: "Show the whole layer (uncrop)", act: function () { if (needDoc()) PE.clearLayerCrop(); } }, { label: "Round corners…", act: function () { PE.dlgRoundCorners(); } }, "-", { label: "Fit layer inside canvas", act: function () { fitLayer(false); } }, { label: "Fill canvas with layer", act: function () { fitLayer(true); } }, { label: "Reset layer scale / rotation", act: resetTransform }, { label: "Flip layer horizontally", act: function () { if (needDoc()) PE.flipLayer(true); } }, { label: "Flip layer vertically", act: function () { if (needDoc()) PE.flipLayer(false); } }, "-", { label: "Move layer up", act: function () { var L = PE.active(); if (L) PE.stepLayer(L, 1); } }, { label: "Move layer down", act: function () { var L = PE.active(); if (L) PE.stepLayer(L, -1); } }, { label: "Bring to front", act: function () { var L = PE.active(); if (L) PE.stepLayer(L, 999); } }, { label: "Send to back", act: function () { var L = PE.active(); if (L) PE.stepLayer(L, -999); } }] },
		{ label: "Adjust", items: adj(PE.ADJUST) }, { label: "Filter", items: [{ label: "Blur / hide part of the picture…", icon: "▦", hi: true, title: "Blur, pixelate or cover text, faces, names or numbers: drag a box over them (censor / redact / mosaic / anonymise)", act: function () { PE.startBlur(); } }, "-"].concat(adj(PE.FILTERS)).concat(["-", { label: "Copy layer as ASCII text", title: "The active layer as letters, with the settings last used in Filter > ASCII art", act: function () { if (needDoc()) PE.copyAsciiText(); } }]) },
		{ label: "Effects", items: [{ label: "Add an effect…", icon: "⚡", hi: true, title: "Lightning, rain, snow, light rays, lens flare, sparkles or fire glow on a new layer", act: function () { PE.dlgEffect(); } }, "-"].concat((PE.EFFECTS || []).map(function (K) { return { label: K.name + "…", title: K.desc + " (on a new layer)", act: function () { PE.dlgEffect(K.k); } }; })) },
		{ label: "View", items: [{ label: "Zoom in", key: MOD + "+", act: function () { PE.setZoom(PE.view.zoom * 1.25); } }, { label: "Zoom out", key: MOD + "−", act: function () { PE.setZoom(PE.view.zoom / 1.25); } }, { label: "Fit on screen", key: MOD + "0", act: function () { PE.fitScreen(); } }, { label: "Actual pixels (100%)", key: MOD + "1", act: function () { PE.setZoom(1); } }, "-", { label: "Pixel grid (when zoomed in)", act: function () { PE.showGrid = !PE.showGrid; PE.invalidate(); } }, { label: "Full window mode", key: "F", act: function () { toggleWin(); } }] },
		{ label: "Help", items: [{ label: "Keyboard shortcuts", act: shortcuts }, { label: "Tips for labels, arrows and callouts", act: tips }] }
	];
	var openMenu = null;
	PE.menus = MENUS; PE.copySel = copySel; PE.pasteInternal = pasteInternal; PE.clearSelected = clearSel;   // for the apps (desktop-shell/apps/photo, photo-app)
	function lab(it) { return typeof it.label === "function" ? it.label() : it.label; }
	PE.rebuildMenus = function () { buildMenus(); };
	function buildMenus() {
		var bar = $("pe-menubar"); bar.innerHTML = "";
		MENUS.forEach(function (m) {
			var b = el("button", "pe-menu", esc(m.label)); b.type = "button"; b.setAttribute("aria-haspopup", "true"); b.setAttribute("aria-expanded", "false");
			var pop = el("div", "pe-pop"); pop.hidden = true; pop.setAttribute("role", "menu");
			m.items.forEach(function (it) { if (it === "-") { pop.appendChild(el("div", "pe-sep")); return; } var r = el("button", "pe-item" + (it.hi ? " pe-item--hi" : ""), "<span>" + (it.icon ? '<span class="pe-iic" aria-hidden="true">' + esc(it.icon) + "</span>" : "") + esc(lab(it)) + (it.tag ? ' <small class="pe-itag">' + esc(it.tag) + "</small>" : "") + "</span>" + (it.key ? "<kbd>" + esc(it.key) + "</kbd>" : "")); r.type = "button"; r.setAttribute("role", "menuitem"); if (it.title) r.title = it.title; r.addEventListener("click", function () { closeMenu(); it.act(); }); pop.appendChild(r); });
			var wrap = el("div", "pe-mwrap"); wrap.appendChild(b); wrap.appendChild(pop); bar.appendChild(wrap);
			b.addEventListener("click", function (e) { e.stopPropagation(); if (openMenu && openMenu.b === b) closeMenu(); else showMenu(b, pop, wrap); }); b.addEventListener("mouseenter", function () { if (openMenu && openMenu.b !== b) showMenu(b, pop, wrap); });
		});
	}
	function showMenu(b, pop, wrap) { closeMenu(); pop.hidden = false; b.setAttribute("aria-expanded", "true"); openMenu = { b: b, pop: pop }; var r = pop.getBoundingClientRect(); if (r.right > window.innerWidth - 8) pop.style.left = (window.innerWidth - 8 - r.right) + "px"; if (r.bottom > window.innerHeight - 8) pop.style.maxHeight = (window.innerHeight - r.top - 12) + "px"; }
	function closeMenu() { if (openMenu) { openMenu.pop.hidden = true; openMenu.pop.style.left = ""; openMenu.b.setAttribute("aria-expanded", "false"); openMenu = null; } }
	document.addEventListener("click", closeMenu); document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeMenu(); });
	function shortcuts() {
		var rows = [["V M L W C", "Move, Marquee, Lasso, Magic wand, Crop"], ["B E S R", "Brush, Eraser, Clone stamp, Retouch"], ["K G I", "Paint bucket, Gradient, Eyedropper"], ["T U", "Text, Shapes & annotations"], ["H / Space", "Pan (hold Space with any tool)"], ["Z, Ctrl + wheel", "Zoom"], ["[ and ]", "Smaller / larger brush"], ["X / D", "Swap / reset colours"], [MOD + "Z, " + MOD + "Shift+Z", "Undo, redo"], [MOD + "A, " + MOD + "D, " + MOD + "Shift+D, " + MOD + "Shift+I", "Select all, deselect, reselect, invert selection"], [MOD + "H", "Hide / show the selection edges"], [MOD + "C X V", "Copy, cut, paste as layer"], [MOD + "J, " + MOD + "E", "Duplicate layer, merge down"], ["Delete", "Clear selection (or delete the layer)"], ["Arrow keys", "Nudge the layer (Shift = 10 px)"], ["Enter / Esc", "Apply crop, close polygon / cancel"], [MOD + "0 / " + MOD + "1", "Fit on screen / 100%"], [MOD + "S", "Save project (keeps layers)"], [MOD + "Shift+S", "Export PNG / JPEG / WebP"]];
		var w = el("div"); w.innerHTML = (window.MESKeys ? MESKeys.tick() : "") + '<table class="pe-keys">' + rows.map(function (r) { return "<tr><td><kbd>" + esc(r[0]) + "</kbd></td><td>" + esc(r[1]) + "</td></tr>"; }).join("") + "</table>"; PE.modal({ title: "Keyboard shortcuts", body: w, buttons: [{ label: "Close", primary: true, act: function (m) { m.close(); } }] });
	}
	function tips() {
		var w = el("div", "pe-tips"); w.innerHTML = "<ul><li><b>Label an image:</b> Text tool, click, type. Turn on <i>Background box</i> (or press <i>Yellow label</i>) for a callout look.</li><li><b>Arrows, boxes, numbers:</b> Shapes tool. Each shape lands on its own layer: move it with the Move tool, delete it from the Layers panel.</li><li><b>Combine images:</b> drag several files onto the canvas (each becomes a layer) or paste with Ctrl+V. Move, resize and rotate with the Move tool.</li><li><b>Transparent background:</b> Magic wand the background, press Delete, then Export as PNG. Or Adjust → Make a colour transparent.</li><li><b>Remove an object or person:</b> Object Erase tool (J): paint over it, press Enter. Or make a selection and use Edit → Erase selection with AI. <b>Cut out a subject:</b> Layer → Remove background (AI).</li><li><b>Many thumbnails from one project:</b> put each design in a group (select layers with Ctrl-click, Ctrl+G), then use the Comps tab: set up what is visible, + Save current view, repeat, then Export all. Press , and . to flip between comps.</li><li><b>Make a small picture bigger:</b> Image → Upscale with AI.</li><li><b>Equations:</b> Equation tool (Q) or File → Insert equation: type LaTeX (or paste LaTeX text with Ctrl+V), see the preview, Insert. Click it again to edit; it stays sharp when enlarged.</li><li><b>Hide private info:</b> Shapes → Blur / hide area, then drag over it.</li><li><b>Large file?</b> Export as WebP or JPEG and lower the quality.</li></ul>"; PE.modal({ title: "Tips", body: w, buttons: [{ label: "Close", primary: true, act: function (m) { m.close(); } }] });
	}

	/* ---------- search: tools, menu commands, layers (Ctrl+K) ---------- */
	(function () {
		var inp = $("pe-search"), box = $("pe-sres"), items = [], sel = 0, list = el("div", "pe-sres-list"), grip = el("div", "pe-sres-grip"), BASE = 420, LEAST = 260;
		box.appendChild(list); box.appendChild(grip); grip.tabIndex = 0; grip.title = "Drag to make the results wider or narrower (double-click: normal width)";
		grip.setAttribute("role", "separator"); grip.setAttribute("aria-orientation", "vertical"); grip.setAttribute("aria-label", "Width of the search results");
		/* under the search box, as wide as the visitor made it (UI.srw), never past the editor's frame (which cuts off what hangs over it). Where the
		   search box sits too far right for a wide list, the list keeps to the right edge and grows to the left: the handle is then on that side */
		function fit() {
			var at = $("pe-searchw").getBoundingClientRect(), r = root.getBoundingClientRect(), L = Math.max(8, r.left + 4), R = Math.min(document.documentElement.clientWidth - 8, r.right - 4), left = R - at.left < 560;
			return { at: at, L: L, R: R, left: left, max: left ? R - L : R - at.left };
		}
		function place() {
			if (box.hidden) return; var f = fit(), w = Math.min(f.max, Math.max(LEAST, UI.srw || BASE));
			box.style.width = w + "px"; box.style.left = (f.left ? f.R - w : f.at.left) - f.at.left + "px"; box.classList.toggle("is-left", f.left); grip.hidden = f.max < LEAST + 100; grip.setAttribute("aria-valuenow", Math.round(w));
		}
		function setW(w) { UI.srw = Math.round(Math.min(fit().max, Math.max(LEAST, w))); place(); }
		grip.addEventListener("dblclick", function () { UI.srw = 0; saveUI(); place(); });
		grip.addEventListener("keydown", function (e) { var d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (!d) return; e.preventDefault(); e.stopPropagation(); setW(box.offsetWidth + d * (box.classList.contains("is-left") ? -1 : 1) * (e.shiftKey ? 60 : 20)); saveUI(); });
		grip.addEventListener("pointerdown", function (e) {
			if (e.button > 0) return; e.preventDefault(); try { grip.setPointerCapture(e.pointerId); } catch (x) {} grip.classList.add("is-drag"); var x0 = e.clientX, w0 = box.offsetWidth, dir = box.classList.contains("is-left") ? -1 : 1;
			function mv(ev) { setW(w0 + (ev.clientX - x0) * dir); }
			function up() { grip.removeEventListener("pointermove", mv); grip.removeEventListener("pointerup", up); grip.removeEventListener("pointercancel", up); grip.classList.remove("is-drag"); saveUI(); }
			grip.addEventListener("pointermove", mv); grip.addEventListener("pointerup", up); grip.addEventListener("pointercancel", up);
		});
		window.addEventListener("resize", place);
		function build() {
			var list = [];
			PE.toolOrder.forEach(function (id) { var t = PE.tools[id]; if (t) list.push({ k: "Tool", l: t.name, sub: t.key ? "key " + t.key.toUpperCase() : "", hay: (t.name + " " + (HELP[id] || t.hint || "")).toLowerCase(), run: function () { PE.setTool(id); } }); });
			MENUS.forEach(function (m) { m.items.forEach(function (it) { if (it !== "-") list.push({ k: m.label, l: lab(it).replace(/…$/, "") + (it.tag ? " (" + it.tag + ")" : ""), sub: it.key || "", hay: (lab(it) + " " + (it.tag || "") + " " + (it.title || "") + " " + m.label).toLowerCase(), run: function () { it.act(); } }); }); });
			if (PE.doc) PE.doc.layers.slice().reverse().forEach(function (L) { if (!PE.isGroup(L) || true) list.push({ k: PE.isGroup(L) ? "Group" : "Layer", l: L.name, sub: PE.isGroup(L) ? "group" : (L.type === "text" ? "text layer" : "layer"), hay: L.name.toLowerCase(), run: function () { PE.setActive(L.id); PE.emit("layers"); } }); });
			return list;
		}
		function run() {
			var q = inp.value.trim().toLowerCase(); if (!q) { box.hidden = true; return; } var toks = q.split(/\s+/), all = build();
			items = all.map(function (x) { var inTitle = toks.every(function (t) { return x.l.toLowerCase().indexOf(t) >= 0; }), inHay = toks.every(function (t) { return x.hay.indexOf(t) >= 0; }); return inTitle ? { x: x, s: x.l.toLowerCase().indexOf(toks[0]) === 0 ? 3 : 2 } : inHay ? { x: x, s: 1 } : null; }).filter(Boolean).sort(function (a, b) { return b.s - a.s; }).slice(0, 14).map(function (o) { return o.x; });
			sel = 0; draw();
		}
		function draw() {
			box.hidden = false; list.innerHTML = items.length ? "" : '<div class="pe-sres-none">Nothing matches. Try “crop”, “blur”, “export”, “white” or a layer name.</div>';
			items.forEach(function (x, i) { var r = el("button", "pe-sres-i", "<span class=\"pe-sres-k\">" + esc(x.k) + "</span><span class=\"pe-sres-l\">" + esc(x.l) + "</span>" + (x.sub ? "<kbd>" + esc(x.sub) + "</kbd>" : "")); r.type = "button"; r.setAttribute("aria-selected", i === sel ? "true" : "false"); r.addEventListener("mousedown", function (e) { e.preventDefault(); pick(i); }); list.appendChild(r); if (i === sel) r.scrollIntoView({ block: "nearest" }); });
			place();
		}
		function pick(i) { var x = items[i]; if (!x) return; box.hidden = true; inp.value = ""; inp.blur(); x.run(); }
		inp.addEventListener("input", run); inp.addEventListener("focus", run);
		inp.addEventListener("keydown", function (e) { e.stopPropagation(); if (e.key === "ArrowDown") { e.preventDefault(); sel = Math.min(items.length - 1, sel + 1); draw(); } else if (e.key === "ArrowUp") { e.preventDefault(); sel = Math.max(0, sel - 1); draw(); } else if (e.key === "Enter") { e.preventDefault(); pick(sel); } else if (e.key === "Escape") { inp.value = ""; box.hidden = true; inp.blur(); } });
		document.addEventListener("click", function (e) { if (!e.target.closest || !e.target.closest("#pe-searchw")) box.hidden = true; });
		document.addEventListener("keydown", function (e) { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k" && root.offsetParent) { e.preventDefault(); e.stopPropagation(); inp.focus(); inp.select(); } }, true);
	})();
	/* "?" on the panel headings */
	(function () {
		var T = { "Colour": "The two colours you paint with. The big square on top is the foreground (brushes, text, shapes), the one behind it is the background. Click either to change it, press X to swap them, D to reset to black and white.", "Layers": "Layers are transparent sheets stacked on top of each other: each picture, text or drawing lives on its own so you can move or delete it without touching the rest. The one at the top of the list is in front. Click a layer to select it; the eye hides it. Use the buttons: New adds an empty layer, Colour fill adds a layer of one solid colour (a white background, say), Merge down joins it with the layer below.", "History": "Every change you make is listed here. Click an earlier step to go back to it, or press Ctrl+Z. Steps after it stay until you make a new change.", "Comps": "Comps are saved scenes: which layers are shown and where they sit. Make a few versions of a design (different headlines, say) and switch between them, or export them all as pictures at once." };
		Array.prototype.forEach.call(root.querySelectorAll(".pe-ph"), function (h) { var k = h.textContent.trim(); if (T[k] && !h.querySelector(".pe-qh")) h.appendChild(PE.helpBtn(k, esc(T[k]))); });
		var tabs = $("pe-tab-hist"), tc = $("pe-tab-comps"); if (tabs && tc && tabs.parentNode) { tabs.title = T["History"]; tc.title = T["Comps"]; }
	})();

	/* ---------- window mode ---------- */
	var autoWin = false;
	function toggleWin(auto) { var on = !root.classList.contains("pe-win"); root.classList.toggle("pe-win", on); document.documentElement.classList.toggle("pe-win-on", on); $("pe-winbtn").setAttribute("aria-pressed", on ? "true" : "false"); $("pe-winbtn").textContent = on ? "⤡ Exit full window" : "⤢ Full window"; if (auto !== true) sset({ win: on }); setTimeout(function () { resize(); if (PE.doc) PE.fit(null, PE.fitGrow); }, 30); }
	$("pe-winbtn").addEventListener("click", function () { toggleWin(); });
	/* real full screen (round 8): the editor alone on the whole screen (no browser bars). It uses the Full window layout while it is on, and puts the
	   window back the way it was when you leave (Esc, the button, or Shift+F). */
	var fsAddedWin = false;
	function fsEl() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
	function toggleFs() {
		if (fsEl()) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
		var rq = root.requestFullscreen || root.webkitRequestFullscreen; if (!rq) { PE.toast("This browser has no full screen mode: use Full window (F) instead"); return; }
		try { var pr = rq.call(root); if (pr && pr.catch) pr.catch(function () { PE.toast("The browser did not allow full screen here"); }); } catch (x) { PE.toast("The browser did not allow full screen here"); }
	}
	function onFs() {
		var on = fsEl() === root; root.classList.toggle("pe-fs", on); var b = $("pe-fsbtn"); if (b) { b.setAttribute("aria-pressed", on ? "true" : "false"); b.lastChild.textContent = on ? " Exit full screen" : " Full screen"; b.title = on ? "Leave full screen (Esc or Shift+F)" : "Full screen: the editor fills the whole screen (Shift+F)"; }
		if (on && !root.classList.contains("pe-win")) { fsAddedWin = true; toggleWin(true); } else if (!on && fsAddedWin) { fsAddedWin = false; if (root.classList.contains("pe-win")) toggleWin(true); }
		setTimeout(function () { resize(); if (PE.doc) PE.fit(); }, 60);
	}
	document.addEventListener("fullscreenchange", onFs); document.addEventListener("webkitfullscreenchange", onFs);
	if ($("pe-fsbtn")) $("pe-fsbtn").addEventListener("click", toggleFs);
	PE.toggleFullscreen = toggleFs;
	// no automatic Full window when a picture is opened (it hid the sidebar and the Standard | Wide | Theatre switch): Full window stays one click away (key F) and a manual choice is remembered

	/* ---------- keyboard ---------- */
	document.addEventListener("keydown", function (e) {
		var t = e.target, typing = t && (/INPUT|TEXTAREA|SELECT/.test(t.tagName) && t.type !== "range" && t.type !== "checkbox" && t.type !== "button") || (t && t.isContentEditable);
		if (typing || PE.modalOpen()) return; var k = e.key, low = k.toLowerCase(), mod = e.ctrlKey || e.metaKey, has = !!PE.doc;
		if (PE.textKey && PE.textKey(e)) { e.preventDefault(); return; }   // a text is open but its key catcher lost focus: the key goes into the text, not to a tool shortcut
		if (k === " " ) { if (!e.repeat) { PE.setSpace(true); PE.spaceHeld = true; PE.els.over.style.cursor = "grab"; } if (document.activeElement === document.body || root.contains(document.activeElement)) e.preventDefault(); return; }
		if (mod) {
			if (low === "z") { e.preventDefault(); e.shiftKey ? PE.redo() : PE.undo(); return; } if (low === "y") { e.preventDefault(); PE.redo(); return; }
			if (!has && low !== "v" && low !== "o") return;
			if (e.altKey && !e.shiftKey && (e.code === "KeyC" || e.code === "KeyV")) { e.preventDefault(); if (e.code === "KeyC") PE.copyLayerStyle(); else PE.pasteLayerStyle(); return; }   // round 13: layer style clipboard
			if ((low === "b" || low === "u" || (low === "i" && !e.shiftKey)) && !e.altKey) { var AL = PE.active(); if (AL && AL.type === "text" && AL.text && PE.textToggleStyle) { e.preventDefault(); PE.textToggleStyle(low === "b" ? 1 : low === "i" ? 2 : 4); return; } }   // bold / italic / underline the whole active text layer
			if (low === "a") { e.preventDefault(); PE.selAll(); PE.commit("Select all"); } else if (low === "d") { e.preventDefault(); if (e.shiftKey) PE.selReselect(); else if (PE.sel) { PE.selClear(); PE.commit("Deselect"); } } else if (low === "h") { e.preventDefault(); toggleSelEdges(); } else if (low === "i" && e.shiftKey) { e.preventDefault(); PE.selInvert(); PE.commit("Invert selection"); }
			else if (low === "c") { e.preventDefault(); e.shiftKey ? copyMerged() : copySel(false); } else if (low === "x") { e.preventDefault(); copySel(true); } else if (low === "j") { e.preventDefault(); PE.duplicateLayer(); } else if (low === "g") { e.preventDefault(); e.shiftKey ? PE.ungroup() : groupSelected(); } else if (low === "e") { e.preventDefault(); e.shiftKey ? PE.dlgExport() : PE.mergeDown(); }
			else if (low === "n" && e.shiftKey) { e.preventDefault(); PE.newRasterLayer(); } else if (low === "s" || e.code === "KeyS") { if (e.shiftKey !== e.altKey) return; e.preventDefault(); e.shiftKey ? PE.saveProjectAs() : saveProject(); }   // only Shift or only Alt: MES Screenshot's keys
			 else if (k === "0") { e.preventDefault(); PE.fitScreen(); } else if (k === "1") { e.preventDefault(); PE.setZoom(1); } else if (k === "=" || k === "+") { e.preventDefault(); PE.setZoom(PE.view.zoom * 1.25); } else if (k === "-") { e.preventDefault(); PE.setZoom(PE.view.zoom / 1.25); }
			else if (low === "t") { e.preventDefault(); PE.setTool("move"); PE.opt.move.handles = true; buildOpts(); } else if (low === "o") { e.preventDefault(); pickOpen(); } else if (k === "Backspace") { e.preventDefault(); fillSel(PE.bg); }
			return;
		}
		if (e.altKey && k === "Backspace") { e.preventDefault(); if (has) fillSel(PE.fg); return; }
		if (!has) return;
		if (k === "Enter") { var tl = PE.tool(); if (tl.enter) { e.preventDefault(); tl.enter(); } return; }
		if (k === "Escape") { var tl2 = PE.tool(); if (tl2.cancel) tl2.cancel(); if (PE.sel) { PE.selClear(); PE.commit("Deselect"); } if (root.classList.contains("pe-win")) { } PE.invalidateOverlay(); return; }
		if (k === "Delete" || k === "Backspace") { e.preventDefault(); if (PE.sel) clearSel(); else PE.deleteLayer(); return; }
		if (k.indexOf("Arrow") === 0 && PE.toolId === "move") { e.preventDefault(); var n = e.shiftKey ? 10 : 1; PE.nudge(k === "ArrowLeft" ? -n : k === "ArrowRight" ? n : 0, k === "ArrowUp" ? -n : k === "ArrowDown" ? n : 0); return; }
		if (k === "[") { PE.stepBrushSize(-1); return; } if (k === "]") { PE.stepBrushSize(1); return; }
		if (k === ",") { stepComp(-1); return; } if (k === ".") { stepComp(1); return; } if (low === "x") { swapColors(); return; } if (low === "d") { PE.fg = "#000000"; PE.bg = "#ffffff"; PE.emit("color"); return; } if (low === "f") { if (e.shiftKey) toggleFs(); else toggleWin(); return; }
		for (var id in PE.tools) if (PE.tools[id].key === low) { PE.setTool(id); return; }
	});
	document.addEventListener("keyup", function (e) { if (e.key === " ") { PE.setSpace(false); PE.spaceHeld = false; setCursor(); PE.invalidateOverlay(); } });
	root.addEventListener("dblclick", function (e) { if (e.target === PE.els.over && PE.toolId !== "text") { var L = PE.active(); if (L && L.type === "text" && PE.toolId === "move") PE.editActiveText(PE.toDoc(e.clientX, e.clientY)); else if (L && L.eq && PE.toolId === "move") PE.dlgEquation(L); else if (L && L.shape && PE.toolId === "move") { PE.setTool("shape"); PE.toast("Change the shape\u2019s line width, colours and corners in the bar above"); } } });

	/* ---------- empty state + init ---------- */
	$("pe-e-open").addEventListener("click", pickOpen);
	$("pe-e-new").addEventListener("click", function () { PE.dlgNew(); }); $("pe-e-paste").addEventListener("click", pasteInternal);
	var recBox = $("pe-recent"); if (recBox && PE.recentEl) { var rl = PE.recentEl({ title: "Recent projects", compact: true, keep: true, limit: 6 }); recBox.appendChild(rl); }
	if (S.opt) for (var k in S.opt) if (PE.opt[k]) for (var kk in S.opt[k]) if (kk in PE.opt[k]) PE.opt[k][kk] = S.opt[k][kk];
	if (PE.opt.text && /^\s*['"]?MESfile/.test(String(PE.opt.text.font || ""))) PE.opt.text.font = PE.TEXTDEF.font;   // round 10: a font file loaded in an earlier visit is gone after a reload: new texts use the standard font instead of an invisible fallback
	if (!S.wand2) { PE.opt.wand.merged = true; PE.opt.wand.what = "color"; sset({ wand2: 1 }); }   // 2026-11-11: the wand reads what you see by default (it used to read only the selected layer, which looked like it selected the wrong part)
	PE.opt.wand.what = "color"; PE.opt.wand.mode = "new";   // 2026-11-14: never carry "Everything else" / "Add" over to a new visit (a remembered "Everything else + Add" made the wand look broken)
	if (!S.wand3) { PE.opt.wand.pro = false; PE.opt.wand.merged = false; PE.opt.wand.pick = true; PE.opt.wand.contiguous = true; sset({ wand3: 1 }); }   // simple wand for everyone once
	PE.opt.shape.next = 1; PE.opt.text.str = "Text";
	showTab(S.tab === "comps" ? "comps" : "hist"); buildMenus(); buildTools(); PE.initPointer(); PE.initTextEditor(); buildColor(); resize(); PE.setTool("move"); status(); if (PE.recentReady) PE.recentReady(); saveState();
	if (S.win) { autoWin = true; toggleWin(true); }
	var q = new URLSearchParams(location.search); if (q.get("new")) { var wh = (q.get("new") || "").split("x"); if (wh.length === 2) PE.newDoc(+wh[0], +wh[1], "#ffffff"); }
	window.PEdebug = PE;
})();
