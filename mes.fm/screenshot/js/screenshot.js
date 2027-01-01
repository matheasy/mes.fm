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

/* MES Screenshot: capture a screen / window / tab (getDisplayMedia, one frame), or paste / open a picture, then crop and mark it up (pen, highlighter,
 * arrows, lines, boxes, circles, text, numbered steps, blur, pixelate) and copy / download / hand it to /photo or /draw. Marks are kept as a list over the
 * untouched picture (undo, move, delete) and drawn into a cached full-size canvas; the output is that canvas cut to the crop. Nothing is uploaded:
 * screenshots are kept in IndexedDB "mes-screenshot" (if ticked). Pure maths in lib.js (MESShot). */
(function () {
	"use strict";
	var M = window.MESShot, I = window.MESImg, Z = window.MESSize, $ = function (id) { return document.getElementById(id); };
	if (!M || !$("ss")) return;
	var KEY = "mes-screenshot:v1";
	var S = { delay: "0", cursor: false, keep: false, snd: true, store: true, tool: "arrow", color: "#e11d48", size: "m", sz: null, fill: false, tbg: false, blur: "m", fmt: "image/png", ratio: "free", saveTo: "ask", tabs: [], cur: "" };
	try { var sv = JSON.parse(localStorage.getItem(KEY) || "{}"); for (var k in sv) if (k in S) S[k] = sv[k]; } catch (e) {}
	S.sz = M.sizesFrom(S.sz, S.size, S.blur); /* each kind of tool has its own size: "s", "m"... (grows with the picture) or a number of px */
	function saveS() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
	var shots = [], cur = null, live = null, cdTimer = null, cdCancel = null;
	function toast(t, ms) { var el = document.querySelector(".ss-toast"); if (!el) { el = document.createElement("div"); el.className = "ss-toast"; el.setAttribute("role", "status"); document.body.appendChild(el); } el.innerHTML = ""; if (typeof t === "string") el.textContent = t; else el.appendChild(t); el.classList.add("is-on"); clearTimeout(el._t); el._t = setTimeout(function () { el.classList.remove("is-on"); }, ms || 3200); }
	function mkCanvas(w, h) { var c = document.createElement("canvas"); c.width = Math.max(1, w); c.height = Math.max(1, h); return c; }
	function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

	/* ---------- capture ---------- */
	var D = window.MESDesktop || null; /* the MES Screenshot desktop app (Mac / Windows): native capture, save folder, pins */
	var canCap = !!D || !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia);
	if (!canCap) { $("ss-nocap").hidden = false; Array.prototype.forEach.call(document.querySelectorAll(".ss-bigb"), function (b) { b.disabled = true; }); }
	function segInit(id, list, val, fn) { var el = $(id); el.innerHTML = list.map(function (d) { return '<button type="button" data-v="' + d[0] + '" aria-pressed="' + (d[0] === val) + '">' + d[1] + "</button>"; }).join(""); el.onclick = function (e) { var b = e.target.closest("button[data-v]"); if (!b) return; Array.prototype.forEach.call(el.children, function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); }); fn(b.getAttribute("data-v")); }; }
	function delayNote() { if (D) { $("ss-delaynote").textContent = S.delay === "0" ? "Tip: the shortcuts work in every app, even when this window is closed. Look for MES Screenshot in the menu bar / tray." : "After you press a button you have " + S.delay + " seconds to open a menu or switch windows."; return; } $("ss-delaynote").textContent = S.delay === "0" ? "Your browser asks which screen, window or tab to share; the picture is taken from it right away." : S.delay === "leave" ? "After you pick what to share, switch to that window: the picture is taken the moment you leave this page, so this page is not in it." : "After you pick what to share, you have " + S.delay + " seconds to open a menu or switch windows before the picture is taken."; }
	if (D && S.delay === "leave") S.delay = "0";
	segInit("ss-delay", D ? M.DELAYS.filter(function (d) { return d[0] !== "leave"; }) : M.DELAYS, S.delay, function (v) { S.delay = v; saveS(); delayNote(); });
	delayNote();
	[["ss-cursor", "cursor"], ["ss-keep", "keep"], ["ss-snd", "snd"]].forEach(function (p) { $(p[0]).checked = !!S[p[1]]; $(p[0]).onchange = function () { S[p[1]] = this.checked; saveS(); }; });
	if (D && D.setHide) { $("ss-hidew").hidden = false; D.info().then(function (i) { $("ss-hide").checked = i.hideSelf !== false; }); $("ss-hide").onchange = function () { D.setHide(this.checked); }; if (D.onHide) D.onHide(function (v) { $("ss-hide").checked = v; }); }
	Array.prototype.forEach.call(document.querySelectorAll(".ss-bigb"), function (b) { b.onclick = function () { capture(b.getAttribute("data-surf")); }; });
	function capture(surf) {
		if (!canCap) return;
		if (D) { D.capture(surf === "monitor" ? "screen" : surf === "window" ? "window" : "area", S.delay === "leave" ? 0 : +S.delay || 0); return; }
		if (live) stopLive();
		var cc = null; try { if (window.CaptureController) cc = new CaptureController(); } catch (e) {}
		var o = { video: { displaySurface: surf, cursor: S.cursor ? "always" : "never", frameRate: { ideal: 30 } }, audio: false, selfBrowserSurface: "exclude", surfaceSwitching: "exclude", monitorTypeSurfaces: "include" };
		if (cc) o.controller = cc;
		navigator.mediaDevices.getDisplayMedia(o).then(function (st) {
			var vt = st.getVideoTracks()[0], set = vt && vt.getSettings ? vt.getSettings() : {};
			/* must run in the same task: stay on this page for "Now", jump to the shared window when there is a wait */
			if (cc && cc.setFocusBehavior && set.displaySurface && set.displaySurface !== "monitor") { try { cc.setFocusBehavior(S.delay === "0" ? "no-focus-change" : "focus-captured-surface"); } catch (e) {} }
			if (vt && "contentHint" in vt) vt.contentHint = "detail";
			var kind = set.displaySurface === "browser" ? "Tab" : set.displaySurface === "window" ? "Window" : "Screen";
			live = { st: st, vt: vt, kind: kind, label: vt && vt.label && /\s/.test(vt.label) && vt.label.length < 120 && !/^(screen|window|web-contents-media-stream):/.test(vt.label) ? vt.label : "" };
			vt.addEventListener("ended", function () { stopLive(); });
			startFeed(live);
			shootAfterDelay();
		}).catch(function (e) { if (e && e.name !== "NotAllowedError" && e.name !== "AbortError") toast("Could not share the screen: " + (e.message || e.name)); });
	}
	/* keep the newest frame of the shared surface (MediaStreamTrackProcessor keeps working in a hidden tab; a <video> elsewhere) */
	function startFeed(L) {
		if (window.MediaStreamTrackProcessor) {
			try {
				var tp = new MediaStreamTrackProcessor({ track: L.vt }); L.reader = tp.readable.getReader();
				(function pump() { L.reader.read().then(function (r) { if (r.done) return; if (L.frame) try { L.frame.close(); } catch (e) {} if (L.dead) { r.value.close(); return; } L.frame = r.value; pump(); }).catch(function () {}); })();
				return;
			} catch (e) { L.reader = null; }
		}
		var v = document.createElement("video"); v.muted = true; v.playsInline = true; v.srcObject = L.st; v.className = "ss-hidvid"; document.body.appendChild(v); var p = v.play(); if (p && p.catch) p.catch(function () {}); L.video = v;
	}
	function grab(L) {
		return new Promise(function (res, rej) {
			var t0 = Date.now();
			(function wait() {
				if (L.dead) { rej(new Error("stopped")); return; }
				var f = L.frame, v = L.video, w = 0, h = 0;
				if (f) { w = f.displayWidth; h = f.displayHeight; } else if (v && v.readyState >= 2) { w = v.videoWidth; h = v.videoHeight; }
				if (!w || !h) { if (Date.now() - t0 > 4000) { rej(new Error("no picture came from the shared screen")); return; } setTimeout(wait, 60); return; }
				var g = M.grabSize(w, h, 8192), c = mkCanvas(g.w, g.h); c.getContext("2d").drawImage(f || v, 0, 0, g.w, g.h); res(c);
			})();
		});
	}
	function stopLive() {
		var L = live; live = null; if (!L) return; L.dead = true;
		try { if (L.reader) L.reader.cancel(); } catch (e) {}
		try { if (L.frame) L.frame.close(); } catch (e) {}
		if (L.video) { L.video.srcObject = null; L.video.remove(); }
		L.st.getTracks().forEach(function (t) { t.stop(); });
		$("ss-live").hidden = true; cdStop();
	}
	function showLive() { if (!live) return; $("ss-live").hidden = false; $("ss-livel").textContent = "Sharing " + (live.kind === "Tab" ? "a tab" : live.kind === "Window" ? "a window" : "your screen") + (live.label ? ": " + live.label : ""); }
	$("ss-again").onclick = function () { shootAfterDelay(); };
	$("ss-stop").onclick = stopLive;
	function cdStop() { clearTimeout(cdTimer); cdTimer = null; if (cdCancel) cdCancel(); cdCancel = null; $("ss-cd").hidden = true; titleRestore(); }
	$("ss-cdx").onclick = function () { cdStop(); if (!S.keep) stopLive(); else showLive(); };
	var oldTitle = document.title, titleHold = false;
	function titleRestore() { if (!titleHold) document.title = oldTitle; }
	document.addEventListener("visibilitychange", function () { if (!document.hidden && titleHold) { titleHold = false; document.title = oldTitle; } });
	function shootAfterDelay() {
		if (!live) return;
		var L = live;
		if (S.delay === "0") { setTimeout(function () { shoot(L); }, 250); return; }
		$("ss-cd").hidden = false;
		if (S.delay === "leave") {
			$("ss-cdn").textContent = "👋"; $("ss-cdt").textContent = "Switch to the window you want: the picture is taken when you leave this page.";
			var done = false, go = function () { if (done) return; done = true; cleanup(); cdTimer = setTimeout(function () { $("ss-cd").hidden = true; shoot(L); }, 650); };
			var cleanup = function () { document.removeEventListener("visibilitychange", onVis); window.removeEventListener("blur", go); };
			var onVis = function () { if (document.hidden) go(); };
			document.addEventListener("visibilitychange", onVis); window.addEventListener("blur", go);
			cdCancel = function () { done = true; cleanup(); };
			if (document.hidden || !document.hasFocus()) setTimeout(go, 300);
			return;
		}
		var n = +S.delay;
		(function tick() {
			if (n <= 0) { $("ss-cd").hidden = true; titleRestore(); shoot(L); return; }
			$("ss-cdn").textContent = n; $("ss-cdt").textContent = "Picture in " + n + " s"; document.title = "📸 " + n + "… " + oldTitle; if (S.snd) beep(880, 0.06);
			n--; cdTimer = setTimeout(tick, 1000);
		})();
	}
	function shoot(L) {
		grab(L).then(function (c) {
			if (S.snd) shutter();
			if (document.hidden) { titleHold = true; document.title = "✓ Screenshot taken · " + oldTitle; }
			addShot(c, null, true);
		}, function (e) { toast("No picture: " + (e.message || e)); }).then(function () { if (!S.keep) stopLive(); else showLive(); });
	}
	var ac = null; function actx() { try { if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === "suspended") ac.resume(); } catch (e) { ac = null; } return ac; }
	function beep(f, d) { var a = actx(); if (!a) return; var o = a.createOscillator(), g = a.createGain(); o.frequency.value = f; g.gain.setValueAtTime(0.12, a.currentTime); g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + d); o.connect(g).connect(a.destination); o.start(); o.stop(a.currentTime + d + 0.02); }
	function shutter() { var a = actx(); if (!a) return; var len = Math.floor(a.sampleRate * 0.09), b = a.createBuffer(1, len, a.sampleRate), d = b.getChannelData(0); for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); [0, 0.11].forEach(function (t) { var s = a.createBufferSource(), g = a.createGain(), f = a.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 2600; s.buffer = b; g.gain.value = 0.5; s.connect(f).connect(g).connect(a.destination); s.start(a.currentTime + t); }); }

	/* ---------- pictures in ---------- */
	function fromBlob(blob, name) { return (window.createImageBitmap ? createImageBitmap(blob) : new Promise(function (res, rej) { var u = URL.createObjectURL(blob), im = new Image(); im.onload = function () { res(im); }; im.onerror = rej; im.src = u; })).then(function (bm) { var w = bm.width || bm.naturalWidth, h = bm.height || bm.naturalHeight, c = mkCanvas(w, h); c.getContext("2d").drawImage(bm, 0, 0); if (bm.close) bm.close(); return c; }); }
	function addFiles(files) { var list = Array.prototype.filter.call(files || [], function (f) { return f && (M.isImageType(f.type) || /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(f.name || "")); }); if (!list.length) return false; list.reduce(function (p, f) { return p.then(function () { return fromBlob(f).then(function (c) { addShot(c, f.name ? f.name.replace(/\.[^.]+$/, "") : null, true); }, function () { toast("Could not open " + (f.name || "that picture")); }); }); }, Promise.resolve()); return true; }
	$("ss-open").onclick = function () { $("ss-file").click(); };
	$("ss-file").onchange = function () { addFiles(this.files); this.value = ""; };
	document.addEventListener("paste", function (e) {
		var t = e.target, typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
		var files = []; var cd = e.clipboardData; if (cd) { Array.prototype.forEach.call(cd.items || [], function (it) { if (it.kind === "file") { var f = it.getAsFile(); if (f) files.push(f); } }); if (!files.length && cd.files) files = Array.prototype.slice.call(cd.files); }
		if (!files.length) { if (!typing) toast("No picture on the clipboard: take a screenshot first (PrtSc / Win+Shift+S / Cmd+Ctrl+Shift+4)"); return; }
		if (addFiles(files)) e.preventDefault();
	});
	document.addEventListener("dragover", function (e) { if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], "Files") >= 0) { e.preventDefault(); document.body.classList.add("ss-dropping"); } });
	document.addEventListener("dragleave", function (e) { if (!e.relatedTarget) document.body.classList.remove("ss-dropping"); });
	document.addEventListener("drop", function (e) { document.body.classList.remove("ss-dropping"); if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) { if (addFiles(e.dataTransfer.files)) e.preventDefault(); } });

	/* ---------- shots ---------- */
	function addShot(img, name, open) {
		var d = new Date(), s = { id: uid(), t: d.getTime(), name: name || M.fileName(d, "x").replace(/\.x$/, ""), img: img, anns: [], crop: null, hist: [], hi: -1, dirty: true };
		pushHist(s); try { makeThumb(s); } catch (e) {} shots.unshift(s); if (open) openShot(s, true, cur ? cur.id : null); else renderStrip(); persist(s); if (window.MESDesktop && MESDesktop.shotAdded) try { MESDesktop.shotAdded(s.id); } catch (e) {}
		return s;
	}
	function snapOf(s) { return { anns: JSON.stringify(s.anns), crop: s.crop ? JSON.stringify(s.crop) : "", img: s.img }; }
	function pushHist(s) { s.hist = s.hist.slice(0, s.hi + 1); s.hist.push(snapOf(s)); if (s.hist.length > 80) s.hist.shift(); s.hi = s.hist.length - 1; }
	function applySnap(s, h) { s.anns = JSON.parse(h.anns); s.crop = h.crop ? JSON.parse(h.crop) : null; var imgChanged = s.img !== h.img; s.img = h.img; if (imgChanged) s.dirty = true; }
	function commit(s) { s = s || cur; if (!s) return; pushHist(s); changed(s); }
	function changed(s) { sel = -1; hot = -1; rebuild(); draw(); updUndo(); thumbSoon(s); persist(s); sizeNote(); }
	function undo() { if (!cur || cur.hi <= 0) return; cur.hi--; applySnap(cur, cur.hist[cur.hi]); changed(cur); }
	function redo() { if (!cur || cur.hi >= cur.hist.length - 1) return; cur.hi++; applySnap(cur, cur.hist[cur.hi]); changed(cur); }
	$("ss-u").onclick = undo; $("ss-r").onclick = redo;
	function updUndo() { $("ss-u").disabled = !cur || cur.hi <= 0; $("ss-r").disabled = !cur || cur.hi >= cur.hist.length - 1; }
	function renderStrip() {
		$("ss-strip").hidden = !shots.length; $("ss-count").textContent = shots.length ? "(" + shots.length + ")" : "";
		var ul = $("ss-shots"); ul.innerHTML = "";
		shots.forEach(function (s) {
			var li = document.createElement("li"); li.className = "ss-shot" + (s === cur ? " is-cur" : "") + (S.tabs.indexOf(s.id) >= 0 ? " is-open" : "");
			var b = document.createElement("button"); b.type = "button"; b.className = "ss-shotb"; b.title = "Open " + s.name;
			var im = document.createElement("img"); im.alt = ""; im.src = s.thumb || ""; b.appendChild(im);
			var cap = document.createElement("span"); cap.textContent = s.name; b.appendChild(cap);
			b.onclick = function () { openShot(s, true); };
			var x = document.createElement("button"); x.type = "button"; x.className = "ss-shotx"; x.textContent = "✕"; x.setAttribute("aria-label", "Delete " + s.name);
			x.onclick = function () { removeShot(s); };
			li.appendChild(b); li.appendChild(x); ul.appendChild(li);
		});
		renderTabs();
	}
	/* ---------- tabs: the screenshots open in the editor (closing a tab keeps the screenshot in "Your screenshots") ---------- */
	function byId(id) { for (var i = 0; i < shots.length; i++) if (shots[i].id === id) return shots[i]; return null; }
	var tabDrag = null;
	function renderTabs() {
		var bar = $("ss-tabs"); if (!bar) return; bar.innerHTML = "";
		S.tabs.forEach(function (id, ix) {
			var s = byId(id); if (!s) return;
			var w = document.createElement("div"); w.className = "ss-tabw" + (s === cur ? " is-cur" : ""); w.draggable = true; w.setAttribute("data-id", id);
			var b = document.createElement("button"); b.type = "button"; b.className = "ss-tab"; b.setAttribute("role", "tab"); b.setAttribute("aria-selected", s === cur ? "true" : "false"); b.title = s.name + (ix < 9 ? " (" + (ix + 1) + ")" : "");
			if (s.thumb) { var im = document.createElement("img"); im.alt = ""; im.src = s.thumb; b.appendChild(im); }
			var nm = document.createElement("span"); nm.textContent = s.name; b.appendChild(nm);
			b.onclick = function () { if (cur !== s) openShot(s); };
			var x = document.createElement("button"); x.type = "button"; x.className = "ss-tabx"; x.textContent = "✕"; x.title = "Close this tab (the screenshot stays in Your screenshots)"; x.setAttribute("aria-label", "Close tab " + s.name);
			x.onclick = function (e) { e.stopPropagation(); closeTab(s); };
			w.addEventListener("auxclick", function (e) { if (e.button === 1) { e.preventDefault(); closeTab(s); } });
			w.addEventListener("dragstart", function (e) { tabDrag = id; try { e.dataTransfer.setData("text/plain", s.name); e.dataTransfer.effectAllowed = "move"; } catch (er) {} });
			w.addEventListener("dragover", function (e) { if (!tabDrag) return; e.preventDefault(); var r = w.getBoundingClientRect(); w.classList.toggle("is-dropl", e.clientX < r.left + r.width / 2); w.classList.toggle("is-dropr", e.clientX >= r.left + r.width / 2); });
			w.addEventListener("dragleave", function () { w.classList.remove("is-dropl", "is-dropr"); });
			w.addEventListener("drop", function (e) { if (!tabDrag) return; e.preventDefault(); e.stopPropagation(); var r = w.getBoundingClientRect(), after = e.clientX >= r.left + r.width / 2, rest = S.tabs.filter(function (t) { return t !== tabDrag; }), to = rest.indexOf(id) + (after ? 1 : 0); S.tabs = M.tabsMove(S.tabs, tabDrag, to); tabDrag = null; saveS(); renderTabs(); });
			w.addEventListener("dragend", function () { tabDrag = null; Array.prototype.forEach.call(bar.querySelectorAll(".is-dropl,.is-dropr"), function (el) { el.classList.remove("is-dropl", "is-dropr"); }); });
			w.appendChild(b); w.appendChild(x); bar.appendChild(w);
		});
		var add = document.createElement("button"); add.type = "button"; add.className = "ss-tabadd"; add.textContent = "＋"; add.title = "New screenshot"; add.setAttribute("aria-label", "New screenshot");
		add.onclick = function (e) { e.stopPropagation(); newMenu(add); };
		bar.appendChild(add);
		var on = bar.querySelector(".is-cur"); if (on && on.scrollIntoView && bar.scrollWidth > bar.clientWidth) { var br = bar.getBoundingClientRect(), r = on.getBoundingClientRect(); if (r.left < br.left || r.right > br.right) bar.scrollLeft += r.left < br.left ? r.left - br.left - 20 : r.right - br.right + 20; }
	}
	function closeTab(s) {
		var tc = M.tabsClose(S.tabs, s.id, cur && cur.id); S.tabs = tc.tabs; saveS();
		if (cur === s) { cur = null; var nx = byId(tc.next); if (nx) openShot(nx); else { textCommit(); $("ss-ed").hidden = true; S.cur = ""; saveS(); renderStrip(); } } else renderStrip();
	}
	function stepTab(d) { var id = M.tabsStep(S.tabs, cur && cur.id, d), s = byId(id); if (s && s !== cur) openShot(s); }
	/* the ＋ menu: what a new tab can come from (the desktop app adds its own items) */
	function newMenu(anchor) {
		var old = document.getElementById("ss-newm"); if (old) { old.remove(); return; }
		var m = document.createElement("div"); m.id = "ss-newm"; m.className = "ss-newm"; m.setAttribute("role", "menu");
		var items = [];
		if (D) items = [["✂️ Drag over an area", function () { capture("browser"); }], ["🖥️ Whole screen", function () { capture("monitor"); }], ["🪟 Pick a window", function () { capture("window"); }]];
		else if (canCap) items = [["🖥️ Whole screen", function () { capture("monitor"); }], ["🪟 A window", function () { capture("window"); }], ["🗂️ A browser tab", function () { capture("browser"); }]];
		items = items.concat([["📂 Open a picture…", function () { $("ss-file").click(); }], ["📋 Paste (Ctrl+V)", function () { pasteNow(); }]]);
		items.forEach(function (it) { var b = document.createElement("button"); b.type = "button"; b.setAttribute("role", "menuitem"); b.textContent = it[0]; b.onclick = function () { m.remove(); it[1](); }; m.appendChild(b); });
		document.body.appendChild(m); var r = anchor.getBoundingClientRect(); m.style.left = Math.max(6, Math.min(innerWidth - m.offsetWidth - 6, r.left)) + "px"; m.style.top = (r.bottom + 4) + "px";
		setTimeout(function () { document.addEventListener("click", function off(e) { if (!m.contains(e.target)) { m.remove(); document.removeEventListener("click", off); } }); }, 0);
	}
	function pasteNow() {
		if (!navigator.clipboard || !navigator.clipboard.read) { toast("Press Ctrl+V (Cmd+V on a Mac) to paste"); return; }
		navigator.clipboard.read().then(function (items) { var ps = []; items.forEach(function (it) { var tp = it.types.filter(function (t) { return /^image\//.test(t); })[0]; if (tp) ps.push(it.getType(tp)); }); if (!ps.length) { toast("No picture on the clipboard"); return; } Promise.all(ps).then(function (bs) { addFiles(bs.map(function (b, i) { try { return new File([b], "Pasted" + (i ? " " + (i + 1) : "") + ".png", { type: b.type }); } catch (e) { return b; } })); }); }, function () { toast("Press Ctrl+V (Cmd+V on a Mac) to paste"); });
	}
	function removeShot(s) {
		var i = shots.indexOf(s); if (i < 0) return; var tc = M.tabsClose(S.tabs, s.id, cur && cur.id); shots.splice(i, 1); unpersist(s); S.tabs = tc.tabs; saveS();
		if (cur === s) { cur = null; var nx = byId(tc.next); if (nx) openShot(nx); else { $("ss-ed").hidden = true; renderStrip(); } } else renderStrip();
		renderStrip();
		var u = document.createElement("span"); u.textContent = "Deleted " + s.name + " "; var ub = document.createElement("button"); ub.type = "button"; ub.className = "ss-tlink"; ub.textContent = "Undo"; ub.onclick = function () { shots.splice(Math.min(i, shots.length), 0, s); s.dirty = true; persist(s); renderStrip(); openShot(s); toast("Back again"); }; u.appendChild(ub); toast(u, 6000);
	}
	$("ss-clear").onclick = function () { if (!shots.length || !confirm("Delete all " + shots.length + " screenshots from this page?")) return; shots.forEach(unpersist); shots = []; cur = null; S.tabs = []; saveS(); $("ss-ed").hidden = true; renderStrip(); };
	$("ss-zip").onclick = function () {
		if (!I || !I.zipStore) { toast("ZIP is not available"); return; }
		var used = {}; Promise.all(shots.map(function (s) { return outBlob(s, S.fmt).then(function (b) { return b.arrayBuffer().then(function (ab) { var nm = I.uniqueName ? I.uniqueName(s.name + "." + M.extFor(S.fmt), used) : s.name + "." + M.extFor(S.fmt); used[nm] = 1; return { name: nm, data: new Uint8Array(ab), date: new Date(s.t) }; }); }); })).then(function (files) { var z = I.zipStore(files); dl(z instanceof Blob ? z : new Blob([z], { type: "application/zip" }), "screenshots.zip"); }, function (e) { toast("Could not make the ZIP: " + (e.message || e)); });
	};
	var thumbT = {}; function thumbSoon(s) { clearTimeout(thumbT[s.id]); thumbT[s.id] = setTimeout(function () { makeThumb(s); renderStrip(); }, 400); }
	function makeThumb(s) { var o = outCanvas(s), k = Math.min(1, 240 / Math.max(o.width, o.height)), c = mkCanvas(Math.round(o.width * k), Math.round(o.height * k)), x = c.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(o, 0, 0, c.width, c.height); s.thumb = c.toDataURL("image/jpeg", 0.8); }

	/* ---------- storage (IndexedDB, this device only) ---------- */
	var DB = "mes-screenshot", dbp = null;
	function db() { if (dbp) return dbp; dbp = new Promise(function (res, rej) { if (!window.indexedDB) { rej(new Error("no IndexedDB")); return; } var r = indexedDB.open(DB, 1); r.onupgradeneeded = function () { r.result.createObjectStore("shots", { keyPath: "id" }); }; r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; }); return dbp; }
	function tx(mode, fn) { return db().then(function (d) { return new Promise(function (res, rej) { var t = d.transaction("shots", mode), st = t.objectStore("shots"), out = fn(st); t.oncomplete = function () { res(out && out.result); }; t.onerror = function () { rej(t.error); }; }); }); }
	var perT = {};
	function persist(s) {
		if (!S.store) return; clearTimeout(perT[s.id]);
		perT[s.id] = setTimeout(function () {
			if (shots.indexOf(s) < 0) return;
			var p = s.dirty || !s.blob ? new Promise(function (res) { s.img.toBlob(res, "image/png"); }).then(function (b) { s.blob = b; s.dirty = false; }) : Promise.resolve();
			p.then(function () { return tx("readwrite", function (st) { st.put({ id: s.id, t: s.t, name: s.name, blob: s.blob, anns: s.anns, crop: s.crop }); }); }).catch(function () {});
		}, 700);
	}
	function unpersist(s) { tx("readwrite", function (st) { st.delete(s.id); }).catch(function () {}); }
	$("ss-store").checked = S.store;
	$("ss-store").onchange = function () { S.store = this.checked; saveS(); if (S.store) shots.forEach(function (s) { s.dirty = true; persist(s); }); else tx("readwrite", function (st) { st.clear(); }).catch(function () {}); toast(S.store ? "Screenshots are kept on this device" : "Screenshots are forgotten when you close the page"); };
	function loadStored() {
		if (!S.store) return Promise.resolve();
		return tx("readonly", function (st) { return st.getAll(); }).then(function (rows) {
			rows = (rows || []).sort(function (a, b) { return b.t - a.t; }).slice(0, 60);
			return rows.reduce(function (p, r) { return p.then(function () { return fromBlob(r.blob).then(function (c) { var s = { id: r.id, t: r.t, name: r.name, img: c, blob: r.blob, anns: r.anns || [], crop: r.crop || null, hist: [], hi: -1 }; pushHist(s); makeThumb(s); shots.push(s); }, function () {}); }); }, Promise.resolve());
		}).then(function () { S.tabs = M.tabsClean(S.tabs, shots.map(function (s) { return s.id; }), 30); var c = byId(S.cur) || byId(S.tabs[S.tabs.length - 1]) || shots[0]; if (c && !cur) openShot(c); else renderStrip(); }).catch(function () {});
	}

	/* ---------- editor ---------- */
	var cv = $("ss-cv"), stage = $("ss-stage"), ctx = cv.getContext("2d"), base = null, view = { s: 1, ox: 0, oy: 0, area: null, dpr: 1 }, sel = -1, drag = null, temp = null;
	var TOOLS = [["select", "↖", "Select / move", "v"], ["crop", "⛶", "Crop", "c"], ["pen", "✎", "Pen", "p"], ["hl", "🖍", "Highlighter", "h"], ["arrow", "➚", "Arrow", "a"], ["line", "╱", "Line", "l"], ["rect", "▭", "Box", "r"], ["ellipse", "◯", "Circle", "o"], ["text", "T", "Text", "t"], ["step", "①", "Numbered step", "n"], ["blur", "◌", "Blur", "b"], ["pix", "▦", "Pixelate", "x"], ["hand", "✋", "Move the view", "g"]];
	var HINTS = { select: "Drag a mark to move it, pull a white square to resize it, Delete removes it. Double-click text to change it.", crop: "Drag a box over the part to keep. Drag inside it to move it, pull its sides or corners to resize.", pen: "Draw freely.", hl: "Drag over text to highlight it.", arrow: "Drag from where the arrow starts to what it points at. Shift = straight angles.", line: "Drag to draw a line. Shift = straight angles.", rect: "Drag to draw a box. Shift = square.", ellipse: "Drag to draw a circle round something. Shift = round.", text: "Click where the text goes, type, then click outside (or Ctrl+Enter).", step: "Click to drop the next number: 1, 2, 3…", blur: "Drag over anything private to blur it.", pix: "Drag over anything private to pixelate it.", hand: "Drag the picture around when it is zoomed in. With any other tool: hold Space and drag, or drag with the middle mouse button." };
	var GRAB = " Point at a mark to move or resize it (hold Alt to draw over it)."; ["arrow", "line", "rect", "ellipse", "text", "step"].forEach(function (t) { HINTS[t] += GRAB; });
	$("ss-tools").innerHTML = TOOLS.map(function (t) { return '<button type="button" class="ss-tool" data-t="' + t[0] + '" title="' + t[2] + " (" + t[3].toUpperCase() + ')" aria-label="' + t[2] + '"><span aria-hidden="true">' + t[1] + "</span><small>" + t[2].replace(" / move", "").replace("Move the view", "Hand") + "</small></button>"; }).join("");
	$("ss-tools").onclick = function (e) { var b = e.target.closest(".ss-tool"); if (b) setTool(b.getAttribute("data-t")); };
	function setTool(t) {
		textCommit(); S.tool = t; saveS();
		Array.prototype.forEach.call($("ss-tools").children, function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-t") === t ? "true" : "false"); });
		if (t !== "select" && t !== "hand") sel = -1; hot = -1;
		$("ss-hint").textContent = HINTS[t] || ""; stage.setAttribute("data-tool", t); optRow(); layout();
	}
	function optRow() {
		var t = S.tool, h = "", A = selAnn();
		var kind = A ? A.t : t;
		if (t === "crop") {
			h += '<span class="tu-label">Shape</span><span class="tu-seg" id="ss-ratio">' + M.RATIOS.map(function (r) { return '<button type="button" data-v="' + r[0] + '" aria-pressed="' + (r[0] === S.ratio) + '">' + r[1] + "</button>"; }).join("") + "</span>";
			h += '<button type="button" class="tu-btn tu-btn--ghost" id="ss-nocrop">Keep the whole picture</button><button type="button" class="tu-btn tu-btn--primary" id="ss-cropok">✓ Done</button>';
		} else {
			var colorable = ["pen", "hl", "arrow", "line", "rect", "ellipse", "text", "step"].indexOf(kind) >= 0;
			if (colorable) h += '<span class="ss-sw" id="ss-sw">' + M.COLORS.map(function (c) { return '<button type="button" data-c="' + c + '" style="background:' + c + '" aria-label="Colour ' + c + '" aria-pressed="' + (c === S.color) + '"></button>'; }).join("") + '<input type="color" id="ss-cc" value="' + S.color + '" aria-label="Any colour"></span>';
			if (M.FAM[kind]) h += '<span id="ss-szh" class="ss-szh"></span>';
			if (kind === "rect" || kind === "ellipse") h += '<label class="ss-ck"><input type="checkbox" id="ss-fill"' + (S.fill ? " checked" : "") + "> Filled</label>";
			if (kind === "text") h += '<label class="ss-ck"><input type="checkbox" id="ss-tbg"' + (S.tbg ? " checked" : "") + "> Box behind the text</label>";
			if (A) h += '<button type="button" class="tu-btn tu-btn--ghost" id="ss-del">🗑 Delete this mark</button>';
			if ((t === "select" || t === "hand") && !A) h += '<span class="tu-note">Pick a tool above, or click a mark to change it.</span>';
		}
		$("ss-optrow").innerHTML = h;
		var r = $("ss-ratio"); if (r) r.onclick = function (e) { var b = e.target.closest("button[data-v]"); if (!b || !cur) return; S.ratio = b.getAttribute("data-v"); saveS(); var q = M.ratioOf(S.ratio); if (q) { cur.crop = M.centerRatio(q, cur.img.width, cur.img.height); commit(); } optRow(); draw(); };
		if ($("ss-nocrop")) $("ss-nocrop").onclick = function () { if (cur && cur.crop) { cur.crop = null; commit(); } setTool("select"); };
		if ($("ss-cropok")) $("ss-cropok").onclick = function () { setTool("select"); };
		var sw = $("ss-sw"); if (sw) sw.onclick = function (e) { var b = e.target.closest("button[data-c]"); if (b) setColor(b.getAttribute("data-c")); };
		if ($("ss-cc")) $("ss-cc").oninput = function () { setColor(this.value); };
		if ($("ss-szh")) sizeCtl(kind, A);
		if ($("ss-fill")) $("ss-fill").onchange = function () { S.fill = this.checked; saveS(); var A = selAnn(); if (A && (A.t === "rect" || A.t === "ellipse")) { A.fill = S.fill; keepSel(); } };
		if ($("ss-tbg")) $("ss-tbg").onchange = function () { S.tbg = this.checked; saveS(); if (tEd) { tEd.a.bg = S.tbg; textPlace(); ta.focus(); return; } var A = selAnn(); if (A && A.t === "text") { A.bg = S.tbg; keepSel(); } };
		if ($("ss-del")) $("ss-del").onclick = delSel;
	}
	function selAnn() { return cur && sel >= 0 ? cur.anns[sel] : null; }
	function keepSel() { var i = sel; commit(); sel = i; optRow(); draw(); }
	function setColor(c) { S.color = c; saveS(); if (tEd) { tEd.a.c = c; textPlace(); setTimeout(function () { if (tEd) ta.focus(); }, 0); } var A = selAnn(); if (A && A.c != null && !tEd) { A.c = c; keepSel(); } else optRow(); }
	/* the size control in the option row: presets, slider and a typed number. It works on the picked mark (or the text being typed), else on the tool */
	function picWH() { return cur ? [cur.img.width, cur.img.height] : [1600, 900]; }
	function toolPx(kind) { var q = picWH(), f = M.FAM[kind]; return M.sizePx(f, S.sz[f], q[0], q[1]); }
	function sizeCtl(kind, A) {
		var f = M.FAM[kind], q = picWH(), L = M.LIM[f], names = { xs: "XS", s: "S", m: "M", l: "L", xl: "XL", xxl: "XXL" }, blurry = f === "blur" || f === "pix";
		var pre = M.PRE.map(function (p) { return [names[p], M.presetPx(f, p, q[0], q[1])]; });
		if (f === "pen" || f === "line") pre.unshift(["Hair", 0.5]);
		pre = pre.filter(function (x, i) { return !i || x[1] !== pre[i - 1][1]; });
		var c = Z.create({ lo: L[0], hi: L[1], unit: "px", label: blurry ? "Strength" : "Size", presets: pre, value: A ? M.annSize(A, q[0], q[1]) : toolPx(kind),
			onInput: function (v, src) {
				var key = src === "preset" ? M.PRE.filter(function (p) { return M.presetPx(f, p, q[0], q[1]) === v; })[0] : null; S.sz[f] = key || v; saveS();
				if (tEd && f === "text") { tEd.a.s = v; textPlace(); return; }
				var a = selAnn(); if (a && M.FAM[a.t] === f) { M.setAnnSize(a, v); sizeSoon(); return; }
				Z.ghost(stage, v * view.s, { kind: blurry ? "blocks" : f === "text" ? "text" : "dot", alpha: f === "hl" ? 0.45 : 0, color: S.color, label: Z.fmt(v) + " px" });
			},
			onChange: function (v, src) { if (tEd && src !== "type" && src !== "step") ta.focus(); var a = selAnn(); if (!tEd && a && M.FAM[a.t] === f) { var i = sel; commit(); sel = i; draw(); } } });
		$("ss-szh").appendChild(c.el);
	}
	/* a mark being resized: redraw at most once a frame, undo step when the slider is let go */
	var szRaf = 0; function sizeSoon() { if (!szRaf) szRaf = requestAnimationFrame(function () { szRaf = 0; rebuild(); draw(); }); }
	function delSel() { if (!cur || sel < 0) return; cur.anns.splice(sel, 1); commit(); optRow(); }
	function openShot(s, scroll, after) {
		hot = -1;
		if (S.tabs.indexOf(s.id) < 0) S.tabs = M.tabsOpen(S.tabs, s.id, after, 30);
		S.cur = s.id; saveS();
		textCommit(); cur = s; sel = -1; $("ss-ed").hidden = false; $("ss-name").value = s.name; renderStrip(); setTool(S.tool); rebuild(); layout(); updUndo(); sizeNote();
		if (scroll) { var r = $("ss-ed").getBoundingClientRect(); if (r.top > innerHeight * 0.6 || r.top < 0) $("ss-ed").scrollIntoView({ behavior: "smooth", block: "start" }); }
	}
	$("ss-name").onchange = function () { if (!cur) return; cur.name = this.value.trim().replace(/[\\/:*?"<>|]+/g, "-") || cur.name; this.value = cur.name; renderStrip(); persist(cur); };
	function sizeNote() { if (!cur) return; var a = cur.crop || { w: cur.img.width, h: cur.img.height }; $("ss-size").textContent = Math.round(a.w) + " × " + Math.round(a.h) + " px" + (cur.crop ? " (cropped from " + cur.img.width + " × " + cur.img.height + ")" : ""); }

	/* drawing a mark; src = a canvas holding what is under it (for blur / pixelate) */
	var tmpA = mkCanvas(1, 1), tmpB = mkCanvas(1, 1);
	function drawAnn(x, a, src) {
		x.save(); x.lineCap = "round"; x.lineJoin = "round";
		var sh = function (w) { x.shadowColor = "rgba(0,0,0,0.35)"; x.shadowBlur = Math.min(30, Math.max(Math.min(2, w), w * 0.9)); x.shadowOffsetY = Math.min(8, Math.max(Math.min(1, w / 2), w * 0.25)); };
		if (a.t === "pen" || a.t === "hl") {
			if (a.t === "hl") { x.globalAlpha = 0.42; x.globalCompositeOperation = "multiply"; x.lineCap = "butt"; }
			x.strokeStyle = a.c; x.lineWidth = a.w; x.beginPath(); var p = a.pts; x.moveTo(p[0], p[1]); if (p.length === 2) x.lineTo(p[0] + 0.01, p[1]); for (var i = 2; i < p.length; i += 2) x.lineTo(p[i], p[i + 1]); x.stroke();
		} else if (a.t === "arrow" || a.t === "line") {
			sh(a.w); x.strokeStyle = a.c; x.fillStyle = a.c; x.lineWidth = a.w;
			if (a.t === "arrow") { var g = M.arrowGeom(a.x0, a.y0, a.x1, a.y1, a.w); x.lineWidth = g.w; x.beginPath(); x.moveTo(g.shaft[0], g.shaft[1]); x.lineTo(g.shaft[2], g.shaft[3]); x.stroke(); x.beginPath(); x.moveTo(g.head[0], g.head[1]); x.lineTo(g.head[2], g.head[3]); x.lineTo(g.head[4], g.head[5]); x.closePath(); x.fill(); }
			else { x.beginPath(); x.moveTo(a.x0, a.y0); x.lineTo(a.x1, a.y1); x.stroke(); }
		} else if (a.t === "rect" || a.t === "ellipse") {
			sh(a.w); x.strokeStyle = a.c; x.fillStyle = a.c; x.lineWidth = a.w; x.beginPath();
			if (a.t === "rect") { var rr = Math.min(a.w * 1.2, a.ww / 4, a.hh / 4); if (x.roundRect) x.roundRect(a.x, a.y, a.ww, a.hh, Math.max(0, rr)); else x.rect(a.x, a.y, a.ww, a.hh); }
			else x.ellipse(a.x + a.ww / 2, a.y + a.hh / 2, Math.max(0.5, a.ww / 2), Math.max(0.5, a.hh / 2), 0, 0, Math.PI * 2);
			if (a.fill) x.fill(); else x.stroke();
		} else if (a.t === "step") {
			sh(a.r / 5); x.fillStyle = a.c; x.beginPath(); x.arc(a.x, a.y, a.r, 0, Math.PI * 2); x.fill(); x.shadowColor = "transparent";
			x.lineWidth = Math.max(Math.min(1.5, a.r / 5), a.r / 9); x.strokeStyle = "#fff"; x.stroke();
			x.fillStyle = light(a.c) ? "#111" : "#fff"; x.font = "700 " + Math.round(a.r * (a.n > 9 ? 1 : 1.2)) + "px system-ui, -apple-system, Segoe UI, Arial, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(String(a.n), a.x, a.y + a.r * 0.06);
		} else if (a.t === "text") {
			var s = a.s, lines = String(a.text || "").split("\n"), b = M.textBox(a); x.font = "700 " + s + "px system-ui, -apple-system, Segoe UI, Arial, sans-serif"; x.textBaseline = "top";
			if (a.bg) { x.fillStyle = a.c; x.beginPath(); if (x.roundRect) x.roundRect(b.x, b.y, b.w, b.h, s * 0.25); else x.rect(b.x, b.y, b.w, b.h); x.fill(); x.fillStyle = light(a.c) ? "#111" : "#fff"; lines.forEach(function (l, i) { x.fillText(l, a.x, a.y + i * s * 1.25 + s * 0.1); }); }
			else { x.lineWidth = Math.max(Math.min(2, s / 5.5), s / 7); x.strokeStyle = light(a.c) ? "rgba(0,0,0,0.85)" : "rgba(255,255,255,0.92)"; x.fillStyle = a.c; lines.forEach(function (l, i) { x.strokeText(l, a.x, a.y + i * s * 1.25 + s * 0.1); x.fillText(l, a.x, a.y + i * s * 1.25 + s * 0.1); }); }
		} else if ((a.t === "blur" || a.t === "pix") && src) {
			var r0 = M.clampRect({ x: a.x, y: a.y, w: Math.max(1, a.ww), h: Math.max(1, a.hh) }, src.width, src.height), amt = M.annSize(a, src.width, src.height);
			if (a.t === "pix") {
				var bs = amt; tmpA.width = Math.max(1, Math.ceil(r0.w / bs)); tmpA.height = Math.max(1, Math.ceil(r0.h / bs));
				var t = tmpA.getContext("2d"); t.imageSmoothingEnabled = true; t.drawImage(src, r0.x, r0.y, r0.w, r0.h, 0, 0, tmpA.width, tmpA.height);
				x.imageSmoothingEnabled = false; x.drawImage(tmpA, 0, 0, tmpA.width, tmpA.height, r0.x, r0.y, r0.w, r0.h);
			} else {
				var f = amt, sw = Math.max(1, Math.round(r0.w / f)), shh = Math.max(1, Math.round(r0.h / f));
				tmpA.width = r0.w; tmpA.height = r0.h; var ta = tmpA.getContext("2d"); ta.drawImage(src, r0.x, r0.y, r0.w, r0.h, 0, 0, r0.w, r0.h);
				for (var pass = 0; pass < 2; pass++) { tmpB.width = sw; tmpB.height = shh; var tb = tmpB.getContext("2d"); tb.imageSmoothingEnabled = true; tb.imageSmoothingQuality = "high"; tb.drawImage(tmpA, 0, 0, sw, shh); ta.clearRect(0, 0, r0.w, r0.h); ta.imageSmoothingEnabled = true; ta.imageSmoothingQuality = "high"; ta.drawImage(tmpB, 0, 0, r0.w, r0.h); }
				x.drawImage(tmpA, r0.x, r0.y);
			}
		}
		x.restore();
	}
	var emC = mkCanvas(1, 1).getContext("2d"); emC.font = "700 100px system-ui, -apple-system, Segoe UI, Arial, sans-serif"; M.textEm = function (l) { return emC.measureText(l).width / 100; };
	function light(c) { var m = /^#?([0-9a-f]{6})$/i.exec(c || ""); if (!m) return false; var n = parseInt(m[1], 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255; return 0.299 * r + 0.587 * g + 0.114 * b > 170; }
	/* the full-size picture with every mark except `skip` */
	function rebuild(skip) {
		if (!cur) return; var W = cur.img.width, H = cur.img.height;
		if (!base || base.width !== W || base.height !== H) base = mkCanvas(W, H);
		var x = base.getContext("2d"); x.clearRect(0, 0, W, H); x.drawImage(cur.img, 0, 0);
		cur.anns.forEach(function (a, i) { if (i !== skip) drawAnn(x, a, base); });
	}
	function outCanvas(s) {
		var keep = cur, keepBase = base; if (s !== cur) { cur = s; base = null; rebuild(); }
		var src = base, c = s.crop ? M.clampRect(s.crop, src.width, src.height) : { x: 0, y: 0, w: src.width, h: src.height }, o = mkCanvas(c.w, c.h);
		o.getContext("2d").drawImage(src, c.x, c.y, c.w, c.h, 0, 0, c.w, c.h);
		if (s !== keep) { cur = keep; base = keepBase; }
		return o;
	}
	function outBlob(s, mime) {
		var o = outCanvas(s);
		if (mime === "image/jpeg") { var j = mkCanvas(o.width, o.height), jx = j.getContext("2d"); jx.fillStyle = "#fff"; jx.fillRect(0, 0, j.width, j.height); jx.drawImage(o, 0, 0); o = j; }
		return new Promise(function (res, rej) { o.toBlob(function (b) { if (b) res(b); else rej(new Error("could not make the file")); }, mime || "image/png", 0.92); });
	}
	function layout() {
		if (!cur) return; var dpr = window.devicePixelRatio || 1, bw = stage.clientWidth, bh = stage.clientHeight; if (!bw || !bh) return;
		cv.width = Math.round(bw * dpr); cv.height = Math.round(bh * dpr); cv.style.width = bw + "px"; cv.style.height = bh + "px";
		var W = cur.img.width, H = cur.img.height, area = S.tool === "crop" || !cur.crop ? { x: 0, y: 0, w: W, h: H } : M.clampRect(cur.crop, W, H), pad = S.tool === "crop" ? 16 : 8;
		var v = M.viewOf(area, bw, bh, pad, cur.zm); cur.zm = v.z;
		view = { s: v.s, ox: v.ox, oy: v.oy, fit: v.fit, area: area, dpr: dpr }; $("ss-zv").textContent = (v.s >= 0.1 ? Math.round(v.s * 100) : Math.round(v.s * 1000) / 10) + "%";
		if (tEd) textPlace();
		draw();
	}
	/* ---------- zoom and moving the view: the picture's own, nothing in the picture changes. cur.zm = null (fitted) or { s, cx, cy } ---------- */
	function zoomTo(s, px, py) { if (!cur) return; var bw = stage.clientWidth, bh = stage.clientHeight; if (px == null) { px = bw / 2; py = bh / 2; } cur.zm = M.zoomAt(view, view.area, s, px, py, bw, bh); hover = null; layout(); }
	function zoomFit() { if (cur) { cur.zm = null; layout(); } }
	function panBy(dx, dy) { if (!cur) return; var z = cur.zm || { s: view.s, cx: view.area.x + (stage.clientWidth / 2 - view.ox) / view.s, cy: view.area.y + (stage.clientHeight / 2 - view.oy) / view.s }; cur.zm = { s: z.s, cx: z.cx - dx / view.s, cy: z.cy - dy / view.s }; layout(); }
	function bigger() { return view.s > view.fit * 1.005; }
	$("ss-zo").onclick = function () { zoomTo(M.zoomStep(view.s, -1)); }; $("ss-zi").onclick = function () { zoomTo(M.zoomStep(view.s, 1)); };
	$("ss-zv").onclick = function () { if (Math.abs(view.s - view.fit) > view.fit * 0.005) zoomFit(); else zoomTo(1); };
	/* The wheel zooms at the pointer. On the web page that starts with a press on the picture (or Ctrl / Cmd, or Fill window), so scrolling past the editor still scrolls the page */
	var wheelOn = false;
	function wheelMine() { return !!D || wheelOn || $("ss-ed").classList.contains("mes-pfill") || !!document.fullscreenElement; }
	stage.addEventListener("wheel", function (e) {
		if (!cur) return; var pinch = e.ctrlKey || e.metaKey; if (!pinch && !wheelMine()) return;
		if (!pinch && (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY))) { if (bigger()) { e.preventDefault(); panBy(-(e.deltaX || e.deltaY), e.deltaX ? -e.deltaY : 0); } return; }
		var k = M.wheelZoom(e.deltaY, e.deltaMode, pinch, e.wheelDeltaY); if (k === 1) return;
		if (!pinch && k < 1 && !bigger()) return; /* already the whole picture: the page scrolls on */
		e.preventDefault(); if (drag) return; var r = stage.getBoundingClientRect(), t = view.s * k;
		if (k < 1 && !pinch && t <= view.fit) zoomFit(); else zoomTo(t, e.clientX - r.left, e.clientY - r.top);
	}, { passive: false });
	stage.addEventListener("pointerleave", function () { if (!drag) wheelOn = false; });
	function draw() {
		if (!cur || !base) return; var v = view, d = v.dpr;
		ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
		ctx.setTransform(d * v.s, 0, 0, d * v.s, d * (v.ox - v.area.x * v.s), d * (v.oy - v.area.y * v.s));
		ctx.save(); ctx.beginPath(); ctx.rect(v.area.x, v.area.y, v.area.w, v.area.h); ctx.clip();
		ctx.imageSmoothingEnabled = v.s < 3; ctx.imageSmoothingQuality = "high"; ctx.drawImage(base, 0, 0); /* zoomed in far: real pixels, not a blur */
		if (temp) drawAnn(ctx, temp, base);
		ctx.restore();
		if (hover && !drag && (S.tool === "pen" || S.tool === "hl")) { ctx.save(); ctx.beginPath(); ctx.arc(hover.x, hover.y, toolPx(S.tool) / 2, 0, Math.PI * 2); ctx.lineWidth = 3 / v.s; ctx.strokeStyle = "rgba(255,255,255,0.8)"; ctx.stroke(); ctx.lineWidth = 1.2 / v.s; ctx.strokeStyle = "rgba(0,0,0,0.8)"; ctx.stroke(); ctx.restore(); }
		var A = selAnn(), hA = drag ? (drag.mode === "resize" ? temp : null) : hot >= 0 ? cur.anns[hot] : A; if (drag && drag.mode === "resize") A = null;
		if (A && !(drag && drag.mode === "move")) { var b = M.annBox(A); ctx.save(); ctx.lineWidth = 1.5 / v.s; ctx.setLineDash([6 / v.s, 4 / v.s]); ctx.strokeStyle = "#fff"; ctx.strokeRect(b.x - 4 / v.s, b.y - 4 / v.s, b.w + 8 / v.s, b.h + 8 / v.s); ctx.lineDashOffset = 5 / v.s; ctx.strokeStyle = "#2563eb"; ctx.strokeRect(b.x - 4 / v.s, b.y - 4 / v.s, b.w + 8 / v.s, b.h + 8 / v.s); ctx.restore(); }
		if (hA && !tEd) markHandles(hA);
		if (S.tool === "crop") {
			var W = cur.img.width, H = cur.img.height, c = cur.crop ? M.clampRect(cur.crop, W, H) : null;
			if (c) {
				ctx.save(); ctx.fillStyle = "rgba(0,0,0,0.55)"; ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.rect(c.x, c.y, c.w, c.h); ctx.fill("evenodd");
				ctx.lineWidth = 2 / v.s; ctx.strokeStyle = "#fff"; ctx.strokeRect(c.x, c.y, c.w, c.h);
				ctx.lineWidth = 1 / v.s; ctx.strokeStyle = "rgba(255,255,255,0.45)"; ctx.beginPath(); for (var i = 1; i < 3; i++) { ctx.moveTo(c.x + c.w * i / 3, c.y); ctx.lineTo(c.x + c.w * i / 3, c.y + c.h); ctx.moveTo(c.x, c.y + c.h * i / 3); ctx.lineTo(c.x + c.w, c.y + c.h * i / 3); } ctx.stroke();
				var hs = 9 / v.s; ctx.fillStyle = "#fff"; ctx.strokeStyle = "#2563eb"; ctx.lineWidth = 1.5 / v.s;
				handles(c).forEach(function (h) { ctx.fillRect(h.x - hs / 2, h.y - hs / 2, hs, hs); ctx.strokeRect(h.x - hs / 2, h.y - hs / 2, hs, hs); });
				ctx.restore();
			}
		}
	}
	/* the white squares to pull (and a thin frame for a mark that is only pointed at) */
	function markHandles(a) {
		var v = view, b = M.annBox(a), line = a.t === "arrow" || a.t === "line", hs = 9 / v.s, small = Math.min(b.w, b.h) * v.s < 34; ctx.save();
		if (!line && a !== selAnn()) { ctx.lineWidth = 1 / v.s; ctx.strokeStyle = "rgba(37,99,235,0.9)"; ctx.strokeRect(b.x, b.y, b.w, b.h); }
		ctx.fillStyle = "#fff"; ctx.strokeStyle = "#2563eb"; ctx.lineWidth = 1.5 / v.s;
		M.annHandles(a).forEach(function (h) { if (small && h.h.length === 1) return; ctx.beginPath(); if (line) ctx.arc(h.x, h.y, hs * 0.6, 0, Math.PI * 2); else ctx.rect(h.x - hs / 2, h.y - hs / 2, hs, hs); ctx.fill(); ctx.stroke(); });
		ctx.restore();
	}
	/* what a press at p takes hold of: { i, h } (h = a handle, or "" = the mark itself), or null = the tool draws there */
	var hot = -1; /* the mark under the pointer, or the one just drawn: it shows its handles */
	var LOOSE = { select: 1, arrow: 1, line: 1, rect: 1, ellipse: 1, text: 1, step: 1, blur: 2, pix: 2 }; /* 1 = every mark can be taken, 2 = only blurred and pixelated areas */
	function grabAt(p, e) {
		var t = S.tool; if (!cur || t === "crop" || t === "hand" || (e && e.altKey)) return null; var touch = e && e.pointerType === "touch", tol = (touch ? 20 : 10) / view.s, tries = [sel, hot], k, h;
		for (k = 0; k < 2; k++) if (tries[k] >= 0 && cur.anns[tries[k]] && (h = M.hitHandle(cur.anns[tries[k]], p.x, p.y, tol))) return { i: tries[k], h: h };
		if (!LOOSE[t]) return null; tol = (touch ? 12 : t === "select" ? 8 : 5) / view.s;
		var i = t === "select" ? M.hitTop(cur.anns, p.x, p.y, tol) : M.edgeTop(cur.anns, p.x, p.y, tol, LOOSE[t] === 2 ? function (a) { return a.t === "blur" || a.t === "pix"; } : null);
		if (i < 0) return null; return { i: i, h: M.hitHandle(cur.anns[i], p.x, p.y, tol * 1.2) || "" };
	}
	var CUR = { n: "ns", s: "ns", e: "ew", w: "ew", ne: "nesw", sw: "nesw", nw: "nwse", se: "nwse" };
	function handles(c) { return [["nw", c.x, c.y], ["n", c.x + c.w / 2, c.y], ["ne", c.x + c.w, c.y], ["e", c.x + c.w, c.y + c.h / 2], ["se", c.x + c.w, c.y + c.h], ["s", c.x + c.w / 2, c.y + c.h], ["sw", c.x, c.y + c.h], ["w", c.x, c.y + c.h / 2]].map(function (h) { return { h: h[0], x: h[1], y: h[2] }; }); }
	function toImg(e) { var r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left - view.ox) / view.s + view.area.x, y: (e.clientY - r.top - view.oy) / view.s + view.area.y }; }
	function snapAngle(x0, y0, x1, y1) { var dx = x1 - x0, dy = y1 - y0, L = Math.sqrt(dx * dx + dy * dy), a = Math.round(Math.atan2(dy, dx) / (Math.PI / 12)) * (Math.PI / 12); return { x: x0 + Math.cos(a) * L, y: y0 + Math.sin(a) * L }; }
	if (window.ResizeObserver) new ResizeObserver(function () { layout(); }).observe(stage); else window.addEventListener("resize", layout);
	var hover = null, hovRaf = 0, space = false, fingers = {}, pinch = null; /* a ring as big as the pen / highlighter under the pointer */
	cv.addEventListener("pointerdown", function (e) {
		if (!cur || e.button > 1) return; wheelOn = true;
		if (e.pointerType === "touch") {
			fingers[e.pointerId] = { x: e.clientX, y: e.clientY }; var ids = Object.keys(fingers);
			if (ids.length === 2) { e.preventDefault(); cv.setPointerCapture(e.pointerId); dropDrag(); pinch = pinchOf(); return; } if (ids.length > 2) return;
		}
		if (e.button === 1 || space || S.tool === "hand") { e.preventDefault(); cv.setPointerCapture(e.pointerId); drag = { mode: "pan", x: e.clientX, y: e.clientY }; cv.style.cursor = "grabbing"; return; }
		textCommit(); var p = toImg(e), t = S.tool, W = cur.img.width, H = cur.img.height, tol = 8 / view.s, g = grabAt(p, e);
		cv.setPointerCapture(e.pointerId); e.preventDefault();
		if (g) {
			sel = g.i; hot = -1; optRow(); drag = { mode: g.h ? "resize" : "move", h: g.h, i: g.i, p0: p, orig: cur.anns[g.i], moved: false }; rebuild(g.i); temp = cur.anns[g.i]; draw(); return;
		}
		if (sel >= 0) { sel = -1; optRow(); } hot = -1;
		if (t === "select") { if (bigger()) { drag = { mode: "pan", x: e.clientX, y: e.clientY }; cv.style.cursor = "grabbing"; } draw(); return; }
		if (t === "crop") {
			var c = cur.crop ? M.clampRect(cur.crop, W, H) : null, hh = null;
			if (c) { handles(c).forEach(function (h) { if (Math.abs(h.x - p.x) <= 12 / view.s && Math.abs(h.y - p.y) <= 12 / view.s) hh = h.h; }); if (!hh && p.x > c.x && p.x < c.x + c.w && p.y > c.y && p.y < c.y + c.h) hh = "move"; }
			drag = hh ? { mode: "crop", h: hh, p0: p, c0: c } : { mode: "cropnew", p0: { x: M.clamp(p.x, 0, W), y: M.clamp(p.y, 0, H) } }; return;
		}
		if (t === "text") { textNew(p); return; }
		if (t === "step") { cur.anns.push({ t: "step", x: p.x, y: p.y, n: M.nextStep(cur.anns), r: toolPx("step") / 2, c: S.color }); commit(); hot = cur.anns.length - 1; draw(); return; }
		if (t === "pen" || t === "hl") { temp = { t: t, pts: [p.x, p.y], c: S.color, w: toolPx(t) }; drag = { mode: "draw" }; draw(); return; }
		drag = { mode: "shape", p0: p }; temp = null;
	});
	cv.addEventListener("pointermove", function (e) {
		if (!cur) return;
		if (fingers[e.pointerId]) { fingers[e.pointerId] = { x: e.clientX, y: e.clientY }; if (pinch) { var q2 = pinchOf(), sr = stage.getBoundingClientRect(); if (!q2) return; panBy(q2.x - pinch.x, q2.y - pinch.y); zoomTo(view.s * q2.d / pinch.d, q2.x - sr.left, q2.y - sr.top); pinch = q2; return; } }
		if (drag && drag.mode === "pan") { panBy(e.clientX - drag.x, e.clientY - drag.y); drag.x = e.clientX; drag.y = e.clientY; return; }
		var p = toImg(e);
		if (!drag && (S.tool === "pen" || S.tool === "hl") && e.pointerType !== "touch") { hover = p; if (!hovRaf) hovRaf = requestAnimationFrame(function () { hovRaf = 0; draw(); }); }
		if (!drag) { var g = e.pointerType === "touch" ? null : space ? null : grabAt(p, e), h0 = hot; if (S.tool !== "crop" && e.pointerType !== "touch") { hot = g ? g.i : -1; if (hot !== h0) draw(); } if (space || S.tool === "hand") cv.style.cursor = "grab"; else if (g) cv.style.cursor = !g.h ? "move" : CUR[g.h] ? CUR[g.h] + "-resize" : "pointer"; else if (S.tool === "select") cv.style.cursor = bigger() ? "grab" : "default"; else if (S.tool === "crop" && cur.crop) { var c = M.clampRect(cur.crop, cur.img.width, cur.img.height), hc = null; handles(c).forEach(function (h) { if (Math.abs(h.x - p.x) <= 12 / view.s && Math.abs(h.y - p.y) <= 12 / view.s) hc = h.h; }); cv.style.cursor = hc ? hc + "-resize" : p.x > c.x && p.x < c.x + c.w && p.y > c.y && p.y < c.y + c.h ? "move" : "crosshair"; } else cv.style.cursor = S.tool === "text" ? "text" : "crosshair"; return; }
		var W = cur.img.width, H = cur.img.height, sw = toolPx("line");
		if (drag.mode === "move") { var dx = p.x - drag.p0.x, dy = p.y - drag.p0.y; if (Math.abs(dx) + Math.abs(dy) > 1 / view.s) drag.moved = true; temp = M.moved(drag.orig, dx, dy); draw(); return; }
		if (drag.mode === "resize") {
			var rx = p.x - drag.p0.x, ry = p.y - drag.p0.y, o = drag.orig; if (Math.abs(rx) + Math.abs(ry) > 1 / view.s) drag.moved = true;
			if (e.shiftKey && /^p/.test(drag.h)) { var far = drag.h === "p0" ? [o.x1, o.y1, o.x0, o.y0] : [o.x0, o.y0, o.x1, o.y1], sn = snapAngle(far[0], far[1], far[2] + rx, far[3] + ry); rx = sn.x - far[2]; ry = sn.y - far[3]; }
			temp = M.resizeAnn(o, drag.h, rx, ry, e.shiftKey); draw(); return;
		}
		if (drag.mode === "draw") { var ev = e.getCoalescedEvents ? e.getCoalescedEvents() : [e]; ev.forEach(function (q) { var pp = toImg(q); temp.pts.push(pp.x, pp.y); }); draw(); return; }
		if (drag.mode === "cropnew") { var r = M.dragRect(drag.p0.x, drag.p0.y, p.x, p.y, M.ratioOf(S.ratio), W, H); if (r.w > 3 && r.h > 3) cur.crop = r; draw(); return; }
		if (drag.mode === "crop") { cur.crop = M.resizeRect(drag.c0, drag.h, p.x - drag.p0.x, p.y - drag.p0.y, W, H, M.ratioOf(S.ratio), 16); draw(); return; }
		if (drag.mode === "shape") {
			var t = S.tool, x0 = drag.p0.x, y0 = drag.p0.y, x1 = p.x, y1 = p.y;
			if (t === "arrow" || t === "line") { if (e.shiftKey) { var q = snapAngle(x0, y0, x1, y1); x1 = q.x; y1 = q.y; } temp = { t: t, x0: x0, y0: y0, x1: x1, y1: y1, c: S.color, w: sw }; }
			else { if (e.shiftKey && (t === "rect" || t === "ellipse")) { var m = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)); x1 = x0 + (x1 < x0 ? -m : m); y1 = y0 + (y1 < y0 ? -m : m); } var rr = M.normRect(x0, y0, x1, y1); temp = { t: t, x: rr.x, y: rr.y, ww: rr.w, hh: rr.h }; if (t === "blur" || t === "pix") temp.amt = toolPx(t); else { temp.c = S.color; temp.w = sw; temp.fill = S.fill; } }
			draw();
		}
	});
	function endDrag() {
		if (!drag || !cur) { drag = null; return; } var d = drag; drag = null;
		if (d.mode === "pan") { cv.style.cursor = S.tool === "hand" || space ? "grab" : ""; return; }
		if (d.mode === "move" || d.mode === "resize") { var t = temp, i = d.i; temp = null; if (d.moved) { cur.anns[i] = t; commit(); sel = i; optRow(); draw(); } else { rebuild(); draw(); if (S.tool === "text" && d.mode === "move" && d.orig.t === "text") textEdit(i); } return; }
		if (d.mode === "draw") { var a = temp; temp = null; a.pts = M.thin(a.pts, 1.2 / view.s); cur.anns.push(a); commit(); return; }
		if (d.mode === "crop" || d.mode === "cropnew") { if (cur.crop && (cur.crop.w < 8 || cur.crop.h < 8)) cur.crop = null; commit(); layout(); return; }
		if (d.mode === "shape") { var s = temp; temp = null; if (!s) { draw(); return; } var big = s.x0 != null ? Math.hypot(s.x1 - s.x0, s.y1 - s.y0) > 6 / view.s : s.ww > 4 / view.s && s.hh > 4 / view.s; if (big) { cur.anns.push(s); commit(); hot = cur.anns.length - 1; draw(); } else draw(); }
	}
	/* a stroke the first finger had started is dropped when a second finger lands */
	function dropDrag() { var d = drag; drag = null; temp = null; if (d && /^crop/.test(d.mode)) applySnap(cur, cur.hist[cur.hi]); if (d) { rebuild(); draw(); } }
	function pinchOf() { var k = Object.keys(fingers); if (k.length < 2) return null; var a = fingers[k[0]], b = fingers[k[1]]; return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }
	function up(e) { var two = !!pinch; delete fingers[e.pointerId]; if (two) { pinch = null; return; } endDrag(); }
	cv.addEventListener("pointerleave", function () { if (hover || hot >= 0) { hover = null; if (!drag) hot = -1; draw(); } });
	cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
	/* Space held = the hand, with every tool */
	function setSpace(on) { if (space === on) return; space = on; cv.style.cursor = on ? "grab" : ""; }
	document.addEventListener("keyup", function (e) { if (e.key === " ") setSpace(false); }); window.addEventListener("blur", function () { setSpace(false); });
	cv.addEventListener("dblclick", function (e) { if (!cur || tEd || S.tool === "hand" || S.tool === "crop") return; var p = toImg(e), i = M.hitTop(cur.anns, p.x, p.y, 8 / view.s); if (i >= 0 && cur.anns[i].t === "text") textEdit(i); });

	/* text: a textarea over the picture while typing */
	var tEd = null, ta = $("ss-txt");
	function textNew(p) { tEd = { i: -1, a: { t: "text", x: p.x, y: p.y, s: toolPx("text"), c: S.color, bg: S.tbg, text: "" } }; textShow(); }
	function textEdit(i) { hot = -1; tEd = { i: i, a: JSON.parse(JSON.stringify(cur.anns[i])) }; sel = i; textShow(); }
	function textShow() {
		ta.hidden = false; ta.value = tEd.a.text; textPlace();
		if (tEd.i >= 0) { rebuild(tEd.i); draw(); }
		setTimeout(function () { ta.focus(); }, 0);
	}
	function textPlace() {
		var a = tEd.a, fs = a.s * view.s;
		ta.style.left = (view.ox + (a.x - view.area.x) * view.s) + "px"; ta.style.top = (view.oy + (a.y - view.area.y) * view.s) + "px"; ta.style.fontSize = Math.max(10, fs) + "px"; ta.style.color = a.bg ? (light(a.c) ? "#111" : "#fff") : a.c; ta.style.background = a.bg ? a.c : "rgba(255,255,255,0.12)";
		autoSize();
	}
	function autoSize() { ta.style.width = "1px"; ta.style.height = "1px"; ta.style.width = Math.min(stage.clientWidth - parseFloat(ta.style.left) - 4, ta.scrollWidth + 24) + "px"; ta.style.height = ta.scrollHeight + "px"; }
	ta.addEventListener("input", autoSize);
	ta.addEventListener("keydown", function (e) { if (e.key === "Escape") { e.preventDefault(); var i = tEd && tEd.i; tEd = null; ta.hidden = true; rebuild(); draw(); } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); textCommit(); } e.stopPropagation(); });
	/* using the size / colour row while typing keeps the text open, so the change goes to the words being typed */
	ta.addEventListener("blur", function (e) { if (e.relatedTarget && $("ss-optrow").contains(e.relatedTarget)) return; setTimeout(textCommit, 0); });
	function textCommit() {
		if (!tEd || !cur) { tEd = null; ta.hidden = true; return; } var t = tEd; tEd = null; ta.hidden = true; t.a.text = ta.value.replace(/\s+$/, "");
		if (t.i >= 0) { if (t.a.text) cur.anns[t.i] = t.a; else cur.anns.splice(t.i, 1); commit(); } else if (t.a.text) { cur.anns.push(t.a); commit(); } else { rebuild(); draw(); }
	}

	/* ---------- out ---------- */
	function dl(blob, name) { var u = URL.createObjectURL(blob), a = document.createElement("a"); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 4000); }
	segInit("ss-fmt", [["image/png", "PNG"], ["image/jpeg", "JPG"], ["image/webp", "WebP"]], S.fmt, function (v) { S.fmt = v; saveS(); });
	function doCopy() {
		if (!cur) return; textCommit();
		if (D && D.copyImage) { outBlob(cur, "image/png").then(function (b) { return b.arrayBuffer(); }).then(function (ab) { return D.copyImage(ab); }).then(function () { toast("✓ Copied: paste it anywhere"); }, function (e) { toast("Could not copy: " + (e.message || e)); }); return; }
		if (!navigator.clipboard || !window.ClipboardItem) { toast("This browser can't copy pictures: use Download"); return; }
		var p = outBlob(cur, "image/png");
		navigator.clipboard.write([new ClipboardItem({ "image/png": p })]).then(function () { toast("✓ Copied: paste it anywhere with Ctrl+V"); }, function (e) { toast("Could not copy: " + (e.message || e)); });
	}
	/* Save asks where to put the file, unless "always to a folder" is chosen (S.saveTo; the folder's handle is kept in its own small database).
	   In the desktop app the choice is one of its settings. Browsers without a save window (Safari, Firefox, Brave) download, as their own settings say. */
	var FS = !D && !!window.showSaveFilePicker && !!window.showDirectoryPicker, dirH = null, appSave = { ask: true, dir: "" };
	function cfg(mode, fn) { return new Promise(function (ok, no) { var q = indexedDB.open("mes-screenshot-cfg", 1); q.onupgradeneeded = function () { q.result.createObjectStore("kv"); }; q.onerror = function () { no(q.error); }; q.onsuccess = function () { var db = q.result, r = fn(db.transaction("kv", mode).objectStore("kv")); r.onsuccess = function () { db.close(); ok(r.result); }; r.onerror = function () { db.close(); no(r.error); }; }; }); }
	function saveUi() {
		var sel = $("ss-saveto"), b = $("ss-save"), note = $("ss-savenote"), on = D ? !!D.setSave : FS; b.textContent = on ? "💾 Save" : "⬇ Download"; sel.hidden = !on;
		var dir = D ? appSave.dir.split(/[\\/]/).pop() : dirH && dirH.name, ask = D ? appSave.ask : S.saveTo !== "folder" || !dirH;
		sel.innerHTML = ""; [["ask", "Ask me where to save"]].concat(dir ? [["folder", "Always save to “" + dir + "”"]] : [], [["pick", dir ? "Choose another folder…" : "Always save to a folder…"]]).forEach(function (o) { var x = document.createElement("option"); x.value = o[0]; x.textContent = o[1]; sel.appendChild(x); }); sel.value = ask ? "ask" : "folder";
		b.title = !on ? "Download it (Ctrl+S)" : ask ? "Choose where to save it (Ctrl+S)" : "Save it into “" + dir + "” (Ctrl+S). Somewhere else: Ctrl+Alt+Shift+S"; note.hidden = on;
	}
	$("ss-saveto").onchange = function () {
		var v = this.value, bad = function (e) { saveUi(); if (e && e.name !== "AbortError") toast("Could not use that folder: " + (e.message || e)); };
		if (D) { D.setSave(v).then(function (r) { appSave = r; saveUi(); }, bad); return; }
		if (v !== "pick") { S.saveTo = v; saveS(); saveUi(); return; }
		window.showDirectoryPicker({ id: "mes-screenshot", mode: "readwrite", startIn: "pictures" }).then(function (h) { dirH = h; S.saveTo = "folder"; saveS(); saveUi(); toast("Save now puts screenshots straight into “" + h.name + "”"); return cfg("readwrite", function (st) { return st.put(h, "dir"); }); }).catch(bad);
	};
	if (D) { if (D.setSave) D.info().then(function (i) { appSave = { ask: i.askSave !== false, dir: i.saveDir || "" }; saveUi(); }); if (D.onSave) D.onSave(function (r) { appSave = r; saveUi(); }); }
	else if (FS) cfg("readonly", function (st) { return st.get("dir"); }).then(function (h) { dirH = h || null; saveUi(); }).catch(function () {});
	saveUi();
	async function writeTo(h, blob) { var w = await h.createWritable(); await w.write(blob); await w.close(); }
	async function toFolder(name, blob) {
		if ((await dirH.queryPermission({ mode: "readwrite" })) !== "granted" && (await dirH.requestPermission({ mode: "readwrite" })) !== "granted") throw new Error("the browser was not allowed to write into “" + dirH.name + "”");
		var have = []; for await (var n of dirH.keys()) have.push(n); var f = M.freeName(name, have); await writeTo(await dirH.getFileHandle(f, { create: true }), await blob); toast("✓ Saved " + f + " in “" + dirH.name + "”");
	}
	async function toPicked(name, blob) {
		var types = {}; types[S.fmt] = ["." + M.extFor(S.fmt)]; var h = await window.showSaveFilePicker({ id: "mes-screenshot", startIn: "pictures", suggestedName: name, types: [{ description: "Picture", accept: types }] });
		await writeTo(h, await blob); toast("✓ Saved " + h.name);
	}
	function doSave(ask) {
		if (cur && D && D.saveImage) { textCommit(); var s0 = cur, ext = M.extFor(S.fmt); outBlob(s0, S.fmt).then(function (b) { return b.arrayBuffer(); }).then(function (ab) { return D.saveImage(s0.name + "." + ext, ab, ask ? { ask: true } : {}); }).then(function (r) { if (!r || !r.path) return; var u = document.createElement("span"); u.textContent = "✓ Saved " + r.file + " "; var ub = document.createElement("button"); ub.type = "button"; ub.className = "ss-tlink"; ub.textContent = "Show in folder"; ub.onclick = function () { D.reveal(r.path); }; u.appendChild(ub); toast(u, 5000); }, function (e) { toast("Could not save: " + (e.message || e)); }); return; }
		if (!cur) return; textCommit(); var s = cur, name = s.name + "." + M.extFor(S.fmt), blob = outBlob(s, S.fmt);
		if (FS) { blob.catch(function () {}); (!ask && S.saveTo === "folder" && dirH ? toFolder(name, blob) : toPicked(name, blob)).catch(function (e) { if (e && e.name === "AbortError") return; toast(e && e.name === "NotFoundError" ? "That folder is gone. Choose another one next to Save." : "Could not save: " + ((e && e.message) || e), 6000); }); return; }
		blob.then(function (b) { dl(b, name); toast("⬇ Downloaded " + name); }, function (e) { toast(e.message || String(e)); }); }
	$("ss-copy").onclick = doCopy; $("ss-save").onclick = function () { doSave(); };
	/* handoffSend wants the blob ready: open the tab inside the click, fill it when the picture is made */
	function sendTo(page) {
		if (!cur) return; textCommit(); var s = cur;
		if (!I || !I.handoffPut) { toast("Download it, then open it there."); return; }
		var w = null; try { w = window.open("about:blank", "_blank"); } catch (e) {}
		outBlob(s, "image/png").then(function (b) { return I.handoffPut([{ blob: b, name: s.name + ".png", type: "image/png" }]); }).then(function (id) { var url = page + "?handoff=" + encodeURIComponent(id); if (w && !w.closed) { try { w.opener = null; } catch (e) {} w.location.href = url; } else location.href = url; }, function (e) { if (w) w.close(); toast("Could not hand it over: " + (e.message || e)); });
	}
	$("ss-photo").onclick = function () { sendTo("/photo"); }; $("ss-draw").onclick = function () { sendTo("/draw"); };
	$("ss-more").onclick = function () {
		if (!cur) return; textCommit(); var s = cur;
		var go = function () { outBlob(s, "image/png").then(function (b) { return window.MESPhotoPrep.open(b, { title: "Turn, straighten or brighten", done: "Use this picture", mime: "image/png", maxSide: 8192 }); }).then(function (r) { if (!r || !r.canvas || !r.edited) return; s.img = r.canvas; s.anns = []; s.crop = null; s.dirty = true; commit(s); layout(); toast("Done. The marks are now part of the picture (Undo brings them back)."); }); };
		if (window.MESPhotoPrep) go(); else { var sc = document.createElement("script"); sc.src = "/main_js/photo-prep.js?v=3"; sc.onload = go; sc.onerror = function () { toast("Could not load the editor"); }; document.head.appendChild(sc); }
	};
	$("ss-reset").onclick = function () { if (!cur || (!cur.anns.length && !cur.crop)) return; cur.anns = []; cur.crop = null; commit(); layout(); toast("Marks removed (Undo brings them back)"); };

	function hovering() { try { return stage.matches(":hover"); } catch (e) { return false; } }
	document.addEventListener("keydown", function (e) {
		var t = e.target; if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
		if (!cur || $("ss-ed").hidden || document.getElementById("mes-pp")) return;
		var k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
		if (mod && k === "z" && !e.shiftKey) { e.preventDefault(); undo(); return; }
		if (mod && (k === "y" || (k === "z" && e.shiftKey))) { e.preventDefault(); redo(); return; }
		if (mod && k === "c") { var sl = window.getSelection && String(window.getSelection()); if (!sl) { e.preventDefault(); doCopy(); } return; }
		if (mod && e.code === "KeyS" && e.altKey === e.shiftKey) { e.preventDefault(); doSave(e.shiftKey); return; } /* Save as = Ctrl / Cmd + Alt + Shift + S; Cmd + Shift + S is the key that takes a picture */
		if (mod || e.altKey) return;
		if (k === "[" || k === "]") { e.preventDefault(); stepTab(k === "]" ? 1 : -1); return; }
		if ((k === "delete" || k === "backspace") && sel >= 0) { e.preventDefault(); delSel(); return; }
		if (k === "escape") { if (sel >= 0) { sel = -1; optRow(); draw(); } else if (S.tool === "crop") setTool("select"); return; }
		if (k === " " && !/^(BUTTON|A|SUMMARY)$/.test(t && t.tagName || "") && (hovering() || bigger())) { e.preventDefault(); setSpace(true); return; }
		if (k === "+" || k === "=") { e.preventDefault(); $("ss-zi").click(); return; } if (k === "-" || k === "_") { e.preventDefault(); $("ss-zo").click(); return; } if (k === "0") { e.preventDefault(); zoomFit(); return; } if (k === "1") { e.preventDefault(); zoomTo(1); return; }
		if (sel >= 0 && /^arrow/.test(k)) { e.preventDefault(); var st = e.shiftKey ? 10 : 1, dx = k === "arrowleft" ? -st : k === "arrowright" ? st : 0, dy = k === "arrowup" ? -st : k === "arrowdown" ? st : 0; cur.anns[sel] = M.moved(cur.anns[sel], dx / view.s, dy / view.s); keepSel(); return; }
		for (var i = 0; i < TOOLS.length; i++) if (TOOLS[i][3] === k) { setTool(TOOLS[i][0]); e.preventDefault(); return; }
	});

	/* Fill window / Full screen for the editor */
	(function panelInit(n) { if (window.MESPanel) { MESPanel.add($("ss-ed"), { bar: $("ss-edtop"), title: "Screenshot", onChange: function () { setTimeout(layout, 30); } }); return; } if (n < 50) setTimeout(function () { panelInit(n + 1); }, 150); })(0);

	$("ss-pin").onclick = function () { if (cur && D && D.pin) outBlob(cur, "image/png").then(function (b) { return b.arrayBuffer(); }).then(function (ab) { D.pin(ab, cur.name); }); };
	/* desktop downloads (filled in desktop.json once the builds are uploaded) */
	if (!D) fetch("/screenshot/desktop.json", { cache: "no-cache" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
		if (!j) return; var row = $("ss-dlrow"), list = [["mac", "⬇ Mac (Apple chip)"], ["macIntel", "⬇ Mac (Intel)"], ["msstore", "Microsoft Store"], ["win", "⬇ Windows"]].filter(function (x) { return j[x[0]]; });
		if (!list.length) return; row.innerHTML = list.map(function (x) { return '<a class="tu-btn tu-btn--primary" data-os="' + x[0] + '" href="' + String(j[x[0]]).replace(/"/g, "") + '" rel="nofollow">' + x[1] + "</a>"; }).join("") + (j.version ? '<span class="tu-note">Version ' + String(j.version).replace(/[<>&]/g, "") + "</span>" : "");
		markMine(row);
	}).catch(function () {});
	/* which download fits this computer: Apple chip or Intel Mac (main_js/mac-chip.js), else the "Which Mac do I have?" help */
	function markMine(row) {
		function go() {
			MESMacChip.detect().then(function (r) {
				var note = $("ss-macnote"), key = r.os === "win" ? "win" : r.os === "mac" && r.chip ? (r.chip === "arm" ? "mac" : "macIntel") : "";
				if (key) { var b = row.querySelector('[data-os="' + key + '"]'); if (b) { b.classList.add("ss-mine"); b.title = "This one fits your computer"; b.insertAdjacentHTML("beforeend", ' <small class="ss-minetag">your ' + (r.os === "win" ? "PC" : "Mac") + "</small>"); } }
				if (note && r.os === "mac") { note.hidden = false; note.innerHTML = r.chip ? "✓ This looks like " + (r.chip === "arm" ? "an <b>Apple-chip Mac</b> (M1, M2, M3, M4…): use <b>Mac (Apple chip)</b>." : "an <b>Intel Mac</b>: use <b>Mac (Intel)</b>.") + " Not sure? See below." : "Your browser doesn't say which kind of Mac this is (Safari hides it). See <b>Which Mac do I have?</b> below."; if (!r.chip) { var h = $("ss-machelp"); if (h) h.open = true; } }
			});
		}
		if (window.MESMacChip) return go(); var sc = document.createElement("script"); sc.src = "/main_js/mac-chip.js?v=1"; sc.onload = go; document.head.appendChild(sc);
	}
	if (D) {
		document.documentElement.classList.add("ss-desktop");
		var bb = document.querySelector('.ss-bigb[data-surf="browser"]'); if (bb) { bb.querySelector("span").textContent = "✂️"; bb.querySelector("b").textContent = "Drag over an area"; var big = bb.parentNode; big.insertBefore(bb, big.firstChild); }
		var hkLabels = function (labels) { [["browser", "area"], ["monitor", "screen"], ["window", "window"]].forEach(function (p) { var b = document.querySelector('.ss-bigb[data-surf="' + p[0] + '"] b'); if (!b) return; var s = b.querySelector("small.ss-hk"), l = labels[p[1]]; if (!l || l === "none") { if (s) s.remove(); return; } if (!s) { s = document.createElement("small"); s.className = "ss-hk"; b.appendChild(s); } s.textContent = l; }); };
		if (D.info) D.info().then(function (i) { hkLabels(i.labels || {}); });
		if (D.onHotkeys) D.onHotkeys(hkLabels);   /* changed in the desktop app's Settings: update at once */
		if (D.onShot) D.onShot(function (ab, name, opts) { fromBlob(new Blob([ab], { type: "image/png" })).then(function (c) { var s = addShot(c, name || null, !(opts && opts.background)); if (S.snd && !(opts && opts.quiet)) shutter(); if (opts && opts.tool) setTool(opts.tool); }); });
		if (D.onCommand) D.onCommand(function (c) { if (c === "close-tab") { if (cur) closeTab(cur); } else if (c === "next-tab") stepTab(1); else if (c === "prev-tab") stepTab(-1); else if (c === "copy") doCopy(); else if (c === "save") doSave(); else if (c === "save-as") doSave(true); else if (c === "undo") undo(); else if (c === "redo") redo(); else if (c === "pin") $("ss-pin").click(); else if (c === "zoom-in") $("ss-zi").click(); else if (c === "zoom-out") $("ss-zo").click(); else if (c === "zoom-fit") zoomFit(); else if (c === "zoom-100") zoomTo(1); else if (c === "noop" && cur) outBlob(cur, "image/png").then(function (b) { return b.arrayBuffer(); }).then(function (ab) { D.pin(ab, cur.name); }); });
	}
	setTool(S.tool);
	loadStored().then(function () {
		if (I && I.handoffReceive && /[?&]handoff=/.test(location.search)) I.handoffReceive().then(function (files) { addFiles(files); });
		if (/[?&]take=(screen|window|tab)/.test(location.search)) toast("Press a button to choose what to capture");
	});
	/* for the MES Screenshot desktop app (and tests): add pictures, switch / close tabs, save / copy the current one */
	window.MESScreenshot = { add: function (src, name) { var p = src instanceof Blob ? fromBlob(src) : typeof src === "string" ? fetch(src).then(function (r) { return r.blob(); }).then(fromBlob) : Promise.resolve(src); return p.then(function (c) { return addShot(c, name || null, true).id; }); },
		current: function () { return cur ? cur.id : null; }, tabs: function () { return S.tabs.slice(); }, open: function (id) { var s = byId(id); if (s) openShot(s); }, close: function (id) { var s = id ? byId(id) : cur; if (s) closeTab(s); }, step: stepTab,
		blob: function (fmt) { return cur ? outBlob(cur, fmt || S.fmt) : Promise.resolve(null); }, name: function () { return cur ? cur.name : ""; }, fmt: function () { return S.fmt; }, copy: function () { doCopy(); }, save: function () { doSave(); }, undo: function () { undo(); }, redo: function () { redo(); } };
	window.MESScreenshotDebug = { refresh: function () { commit(cur); layout(); }, shots: function () { return shots; }, cur: function () { return cur; }, add: function (c, n) { return addShot(c, n, true); }, setTool: setTool, draw: draw, layout: layout, view: function () { return view; }, zoomTo: zoomTo, zoomFit: zoomFit, state: function () { return { sel: sel, hot: hot, drag: drag && drag.mode }; }, outCanvas: function () { return cur && outCanvas(cur); } };
})();
