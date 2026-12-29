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

/* MES Screen Recorder: pure helpers (no DOM). Layout of the captures on the output picture, dragging / resizing them, crop boxes, the
 * pause-aware timer, recorder format choice and file names. Node: require('./tool_apps_src/screen-recorder/lib.js'); tests in
 * tool_apps_src/screen-recorder-tests.js. Rectangles are {x, y, w, h} in output pixels unless said otherwise. */
var MESRec = (function () {
	"use strict";
	var R = {};
	function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
	R.clamp = clamp;

	/* ---------- output sizes ---------- */
	R.SIZES = [
		["auto", "Match the first screen"], ["1920x1080", "1080p (1920 × 1080)"], ["1280x720", "720p (1280 × 720)"], ["2560x1440", "1440p (2560 × 1440)"],
		["3840x2160", "4K (3840 × 2160)"], ["1080x1920", "Phone, upright (1080 × 1920)"], ["1080x1080", "Square (1080 × 1080)"]
	];
	/* "1920x1080" -> {w, h}; "auto" -> the first video source's own size (even numbers, at most 3840 wide), else 1920x1080 */
	R.outSize = function (pref, first) {
		var m = /^(\d+)x(\d+)$/.exec(pref || "");
		if (m) return { w: +m[1], h: +m[2] };
		if (first && first.w > 0 && first.h > 0) {
			var k = Math.min(1, 3840 / Math.max(first.w, first.h));
			return { w: Math.max(2, Math.round(first.w * k / 2) * 2), h: Math.max(2, Math.round(first.h * k / 2) * 2) };
		}
		return { w: 1920, h: 1080 };
	};

	/* box of size (sw, sh) fitted into r: contain = whole picture shows (bars), cover = fills r (edges cut). Returns {x, y, w, h} of the drawn picture. */
	R.fit = function (sw, sh, r, mode) {
		if (!(sw > 0 && sh > 0)) return { x: r.x, y: r.y, w: r.w, h: r.h };
		var k = mode === "cover" ? Math.max(r.w / sw, r.h / sh) : Math.min(r.w / sw, r.h / sh), w = sw * k, h = sh * k;
		return { x: r.x + (r.w - w) / 2, y: r.y + (r.h - h) / 2, w: w, h: h };
	};

	/* ---------- layouts ----------
	 * srcs = [{kind: "screen"|"camera"|"image", w, h}] in drawing order (first = bottom). Returns one rect per source.
	 * pip: first screen fills the picture, other screens / cameras are small boxes along the bottom right, cameras round.
	 * side: all video sources side by side in one row (or column on an upright picture). grid: a square-ish grid. full: first fills, others hidden. */
	R.LAYOUTS = [["pip", "Screen + small boxes"], ["side", "Side by side"], ["grid", "Grid"], ["full", "First one only"]];
	R.layout = function (srcs, W, H, mode) {
		var n = srcs.length, out = [], i;
		if (!n) return out;
		var main = 0; for (i = 0; i < n; i++) if (srcs[i].kind === "screen") { main = i; break; }
		if (mode === "full") {
			for (i = 0; i < n; i++) out.push(i === main ? { x: 0, y: 0, w: W, h: H, hide: false } : { x: 0, y: 0, w: W / 4, h: H / 4, hide: true });
			return out;
		}
		if (mode === "side" || mode === "grid") {
			var cols, rows;
			if (mode === "side") { if (W >= H) { cols = n; rows = 1; } else { cols = 1; rows = n; } }
			else { cols = Math.ceil(Math.sqrt(n * W / H / (16 / 9))); cols = clamp(cols, 1, n); rows = Math.ceil(n / cols); }
			var cw = W / cols, ch = H / rows;
			for (i = 0; i < n; i++) {
				var c = i % cols, rw = Math.floor(i / cols), cell = { x: c * cw, y: rw * ch, w: cw, h: ch }, f = R.fit(srcs[i].w || 16, srcs[i].h || 9, cell, "contain");
				out.push({ x: f.x, y: f.y, w: f.w, h: f.h, hide: false });
			}
			return out;
		}
		// pip
		var small = Math.round(Math.min(W, H) * 0.28), pad = Math.round(Math.min(W, H) * 0.03), x = W - pad;
		for (i = n - 1; i >= 0; i--) {
			if (i === main) continue;
			var s = srcs[i], bw, bh;
			if (s.kind === "camera") { bw = bh = small; }
			else { var ar = (s.w || 16) / (s.h || 9); bh = small; bw = Math.round(bh * ar); if (bw > W * 0.4) { bw = Math.round(W * 0.4); bh = Math.round(bw / ar); } }
			x -= bw; out[i] = { x: x, y: H - pad - bh, w: bw, h: bh, hide: false }; x -= pad;
			if (x < W * 0.15) x = W - pad;   // wrap back: never runs off the left edge
		}
		var m = srcs[main], mf = R.fit(m.w || W, m.h || H, { x: 0, y: 0, w: W, h: H }, "contain");
		out[main] = { x: mf.x, y: mf.y, w: mf.w, h: mf.h, hide: false };
		return out;
	};

	/* ---------- picking, moving, resizing on the preview ---------- */
	/* topmost visible rect containing (px, py); rects in drawing order. -1 = none */
	R.hit = function (rects, px, py) {
		for (var i = rects.length - 1; i >= 0; i--) { var r = rects[i]; if (r && !r.hide && px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) return i; }
		return -1;
	};
	/* which corner handle of r is under (px, py) within tol: "nw" | "ne" | "sw" | "se" | null */
	R.handleAt = function (r, px, py, tol) {
		var cs = { nw: [r.x, r.y], ne: [r.x + r.w, r.y], sw: [r.x, r.y + r.h], se: [r.x + r.w, r.y + r.h] };
		for (var k in cs) if (Math.abs(px - cs[k][0]) <= tol && Math.abs(py - cs[k][1]) <= tol) return k;
		return null;
	};
	/* moved by (dx, dy), kept at least `keep` px inside the picture */
	R.move = function (r, dx, dy, W, H, keep) {
		keep = keep == null ? 24 : keep;
		return { x: clamp(r.x + dx, keep - r.w, W - keep), y: clamp(r.y + dy, keep - r.h, H - keep), w: r.w, h: r.h, hide: r.hide };
	};
	/* resized by dragging corner `h` by (dx, dy), the opposite corner stays put; aspect kept unless free; min size `min` px */
	R.resize = function (r, h, dx, dy, opt) {
		opt = opt || {}; var min = opt.min || 40, ar = r.w / r.h;
		var x0 = r.x, y0 = r.y, x1 = r.x + r.w, y1 = r.y + r.h;
		if (h.indexOf("w") >= 0) x0 += dx; else x1 += dx;
		if (h.indexOf("n") >= 0) y0 += dy; else y1 += dy;
		var w = Math.max(min, x1 - x0), hh = Math.max(min, y1 - y0);
		if (!opt.free) { if (Math.abs(dx) * r.h >= Math.abs(dy) * r.w) hh = w / ar; else w = hh * ar; if (w < min) { w = min; hh = w / ar; } if (hh < min) { hh = min; w = hh * ar; } }
		var nx = h.indexOf("w") >= 0 ? r.x + r.w - w : r.x, ny = h.indexOf("n") >= 0 ? r.y + r.h - hh : r.y;
		return { x: nx, y: ny, w: w, h: hh, hide: r.hide };
	};
	/* snap a rect's edges to the picture edges / centre lines within tol; returns the snapped rect and the lines it used */
	R.snap = function (r, W, H, tol) {
		var o = { x: r.x, y: r.y, w: r.w, h: r.h, hide: r.hide }, lines = [];
		var xs = [[0, 0], [W - r.w, W], [(W - r.w) / 2, W / 2]], ys = [[0, 0], [H - r.h, H], [(H - r.h) / 2, H / 2]], i;
		for (i = 0; i < 3; i++) if (Math.abs(r.x - xs[i][0]) <= tol) { o.x = xs[i][0]; lines.push(["v", xs[i][1]]); break; }
		for (i = 0; i < 3; i++) if (Math.abs(r.y - ys[i][0]) <= tol) { o.y = ys[i][0]; lines.push(["h", ys[i][1]]); break; }
		return { r: o, lines: lines };
	};

	/* ---------- crop boxes ---------- */
	/* a crop is stored in source fractions {x, y, w, h} (0..1). From a drag between two points given in fractions; tiny drags = null (no crop) */
	R.cropFromDrag = function (ax, ay, bx, by, minFrac) {
		minFrac = minFrac || 0.02;
		var x0 = clamp(Math.min(ax, bx), 0, 1), y0 = clamp(Math.min(ay, by), 0, 1), x1 = clamp(Math.max(ax, bx), 0, 1), y1 = clamp(Math.max(ay, by), 0, 1);
		if (x1 - x0 < minFrac || y1 - y0 < minFrac) return null;
		return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
	};
	/* source pixel rect for a crop (whole source when none); even sizes so encoders are happy */
	R.cropPx = function (crop, sw, sh) {
		if (!crop) return { x: 0, y: 0, w: sw, h: sh };
		var x = Math.round(crop.x * sw), y = Math.round(crop.y * sh), w = Math.max(2, Math.round(crop.w * sw / 2) * 2), h = Math.max(2, Math.round(crop.h * sh / 2) * 2);
		if (x + w > sw) x = Math.max(0, sw - w); if (y + h > sh) y = Math.max(0, sh - h);
		return { x: x, y: y, w: Math.min(w, sw), h: Math.min(h, sh) };
	};
	/* the crop moved / resized by a drag inside the crop editor ("move" or a corner), kept inside 0..1 */
	R.cropEdit = function (c, mode, dx, dy) {
		var x0 = c.x, y0 = c.y, x1 = c.x + c.w, y1 = c.y + c.h, m = 0.02;
		if (mode === "move") { var nx = clamp(x0 + dx, 0, 1 - c.w), ny = clamp(y0 + dy, 0, 1 - c.h); return { x: nx, y: ny, w: c.w, h: c.h }; }
		if (mode.indexOf("w") >= 0) x0 = clamp(x0 + dx, 0, x1 - m); else x1 = clamp(x1 + dx, x0 + m, 1);
		if (mode.indexOf("n") >= 0) y0 = clamp(y0 + dy, 0, y1 - m); else y1 = clamp(y1 + dy, y0 + m, 1);
		return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
	};

	/* ---------- part of the screen (region) ----------
	 * Regions are {x, y, w, h} in the capture's own pixels (sw x sh). Presets lock the shape; "custom" is free; "full" = the whole capture. */
	R.REGIONS = [
		{ id: "full", label: "Whole screen" }, { id: "1080", label: "1080p", w: 1920, h: 1080 }, { id: "720", label: "720p", w: 1280, h: 720 },
		{ id: "1440", label: "1440p", w: 2560, h: 1440 }, { id: "4k", label: "4K", w: 3840, h: 2160 }, { id: "sq", label: "Square", w: 1080, h: 1080 },
		{ id: "vert", label: "Vertical 9:16", w: 1080, h: 1920 }, { id: "custom", label: "Custom" }
	];
	R.region = function (id) { for (var i = 0; i < R.REGIONS.length; i++) if (R.REGIONS[i].id === id) return R.REGIONS[i]; return null; };
	/* width / height of a preset (0 = free shape) */
	R.regionRatio = function (id) { var p = R.region(id); return p && p.w ? p.w / p.h : 0; };
	/* a box of the preset's size (pw x ph) inside the capture, shrunk (same shape) when the capture is smaller, centred on (cx, cy) (default: middle) */
	R.presetRect = function (sw, sh, pw, ph, cx, cy) {
		var k = Math.min(1, sw / pw, sh / ph), w = Math.max(2, Math.floor(pw * k / 2) * 2), h = Math.max(2, Math.floor(ph * k / 2) * 2);
		if (k < 1) { if (pw / ph >= sw / sh) h = Math.max(2, Math.min(sh, Math.round(w * ph / pw / 2) * 2)); else w = Math.max(2, Math.min(sw, Math.round(h * pw / ph / 2) * 2)); }
		cx = cx == null ? sw / 2 : cx; cy = cy == null ? sh / 2 : cy;
		return { x: Math.round(clamp(cx - w / 2, 0, sw - w)), y: Math.round(clamp(cy - h / 2, 0, sh - h)), w: w, h: h };
	};
	/* the region after dragging handle `mode` ("move", "n" "s" "e" "w", "nw" "ne" "sw" "se") by (dx, dy) capture pixels. ratio > 0 keeps the shape
	 * (edge handles grow about the middle of the other side). Always stays inside the capture, at least `min` px on each side where it fits. */
	R.regionEdit = function (r, mode, dx, dy, sw, sh, ratio, min) {
		min = min || 32;
		if (mode === "move") return { x: clamp(r.x + dx, 0, Math.max(0, sw - r.w)), y: clamp(r.y + dy, 0, Math.max(0, sh - r.h)), w: r.w, h: r.h };
		var x0 = r.x, y0 = r.y, x1 = r.x + r.w, y1 = r.y + r.h;
		var W_ = mode.indexOf("w") >= 0, E_ = mode.indexOf("e") >= 0, N_ = mode.indexOf("n") >= 0, S_ = mode.indexOf("s") >= 0;
		if (!(ratio > 0)) {
			if (W_) x0 = clamp(x0 + dx, 0, Math.max(0, x1 - min)); if (E_) x1 = clamp(x1 + dx, Math.min(sw, x0 + min), sw);
			if (N_) y0 = clamp(y0 + dy, 0, Math.max(0, y1 - min)); if (S_) y1 = clamp(y1 + dy, Math.min(sh, y0 + min), sh);
			return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
		}
		var hz = W_ || E_, vt = N_ || S_, ax = W_ ? x1 : x0, ay = N_ ? y1 : y0, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
		var maxW = hz ? (W_ ? ax : sw - ax) : 2 * Math.min(cx, sw - cx), maxH = vt ? (N_ ? ay : sh - ay) : 2 * Math.min(cy, sh - cy);
		var cw = hz ? (W_ ? x1 - (x0 + dx) : x1 + dx - x0) : 0, ch = vt ? (N_ ? y1 - (y0 + dy) : y1 + dy - y0) : 0, w;
		w = hz && vt ? Math.max(cw, ch * ratio) : hz ? cw : ch * ratio;
		var top = Math.min(maxW, maxH * ratio);
		w = Math.max(Math.min(w, top), Math.min(Math.max(min, min * ratio), top));
		var h = w / ratio;
		return { x: hz ? (W_ ? ax - w : ax) : cx - w / 2, y: vt ? (N_ ? ay - h : ay) : cy - h / 2, w: w, h: h };
	};
	/* a new region drawn by dragging from (ax, ay) to (bx, by) */
	R.regionFromDrag = function (ax, ay, bx, by, sw, sh, ratio, min) {
		var m = (by < ay ? "n" : "s") + (bx < ax ? "w" : "e");
		return R.regionEdit({ x: ax, y: ay, w: 0, h: 0 }, m, bx - ax, by - ay, sw, sh, ratio, min);
	};
	/* whole pixels, even sizes, inside the capture */
	R.regionRound = function (r, sw, sh) {
		var w = clamp(Math.round(r.w / 2) * 2, 2, sw - sw % 2 || sw), h = clamp(Math.round(r.h / 2) * 2, 2, sh - sh % 2 || sh);
		return { x: clamp(Math.round(r.x), 0, sw - w), y: clamp(Math.round(r.y), 0, sh - h), w: w, h: h };
	};
	/* region <-> crop fractions (what the drawing code uses) */
	R.regionToCrop = function (r, sw, sh) { if (!r || (r.x <= 0 && r.y <= 0 && r.w >= sw && r.h >= sh)) return null; return { x: r.x / sw, y: r.y / sh, w: r.w / sw, h: r.h / sh }; };
	R.cropToRegion = function (c, sw, sh) { return c ? R.cropPx(c, sw, sh) : { x: 0, y: 0, w: sw, h: sh }; };
	/* a point on the preview (client px) -> capture px; box = the preview's bounding rect */
	R.toSrc = function (cx, cy, box, sw, sh) { return { x: clamp((cx - box.left) * sw / box.width, 0, sw), y: clamp((cy - box.top) * sh / box.height, 0, sh) }; };
	/* the remembered region {p, r, sw, sh} for a capture of sw x sh: same size = same box; a preset = that preset at the same relative place;
	 * custom = scaled; "full" or nothing = null (whole capture) */
	R.regionFor = function (saved, sw, sh) {
		if (!saved || !saved.r || saved.p === "full" || !(sw > 0 && sh > 0)) return null;
		var r = saved.r, same = saved.sw === sw && saved.sh === sh;
		if (same && r.x >= 0 && r.y >= 0 && r.x + r.w <= sw && r.y + r.h <= sh) return R.regionRound(r, sw, sh);
		var fx = (r.x + r.w / 2) / (saved.sw || sw), fy = (r.y + r.h / 2) / (saved.sh || sh), p = R.region(saved.p);
		if (p && p.w) return R.presetRect(sw, sh, p.w, p.h, fx * sw, fy * sh);
		var kx = sw / (saved.sw || sw), ky = sh / (saved.sh || sh);
		return R.regionRound({ x: r.x * kx, y: r.y * ky, w: r.w * kx, h: r.h * ky }, sw, sh);
	};
	/* which preset a region matches exactly (for the buttons), else "custom"; whole capture = "full" */
	R.regionMatch = function (r, sw, sh) {
		if (!r || (r.w >= sw && r.h >= sh)) return "full";
		for (var i = 0; i < R.REGIONS.length; i++) { var p = R.REGIONS[i]; if (p.w && Math.abs(r.w - p.w) <= 2 && Math.abs(r.h - p.h) <= 2) return p.id; }
		return "custom";
	};

	/* ---------- timer that knows about pauses ---------- */
	R.Timer = function () { this.acc = 0; this.t0 = 0; this.state = "idle"; };
	R.Timer.prototype.start = function (now) { this.acc = 0; this.t0 = now; this.state = "rec"; };
	R.Timer.prototype.pause = function (now) { if (this.state === "rec") { this.acc += now - this.t0; this.state = "paused"; } };
	R.Timer.prototype.resume = function (now) { if (this.state === "paused") { this.t0 = now; this.state = "rec"; } };
	R.Timer.prototype.stop = function (now) { if (this.state === "rec") this.acc += now - this.t0; this.state = "idle"; return this.acc; };
	R.Timer.prototype.elapsed = function (now) { return this.state === "rec" ? this.acc + (now - this.t0) : this.acc; };

	/* 83500 -> "1:23", 3723000 -> "1:02:03" */
	R.fmtTime = function (ms) {
		var s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, ss = s % 60;
		return (h ? h + ":" + (m < 10 ? "0" : "") : "") + m + ":" + (ss < 10 ? "0" : "") + ss;
	};

	/* ---------- recorder format ----------
	 * pref "mp4" | "webm"; video false = sound only. Returns the first type the browser can record, with its file ending, or null. */
	var VID = {
		mp4: ["video/mp4;codecs=avc1.640028,mp4a.40.2", "video/mp4;codecs=avc1,mp4a.40.2", "video/mp4;codecs=avc1,opus", "video/mp4"],
		webm: ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm;codecs=h264,opus", "video/webm"]
	};
	var AUD = { mp4: ["audio/mp4;codecs=mp4a.40.2", "audio/mp4"], webm: ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"] };
	R.pickType = function (pref, video, ok) {
		var t = video ? VID : AUD, order = pref === "webm" ? ["webm", "mp4"] : ["mp4", "webm"];
		for (var o = 0; o < order.length; o++) { var list = t[order[o]]; for (var i = 0; i < list.length; i++) if (ok(list[i])) return { type: list[i], ext: R.extOf(list[i]), fallback: o > 0 }; }
		return null;
	};
	R.extOf = function (type) { type = String(type || "").toLowerCase(); if (type.indexOf("video/mp4") === 0) return "mp4"; if (type.indexOf("audio/mp4") === 0) return "m4a"; if (type.indexOf("audio/ogg") === 0) return "ogg"; if (type.indexOf("audio/") === 0) return "webm"; return "webm"; };
	/* bits per second for a picture of w x h at fps: ~0.1 bit per pixel per frame (screen text stays sharp), 2-40 Mbps; quality 0.5 / 1 / 2 */
	R.bitrate = function (w, h, fps, q) { return Math.round(clamp(w * h * (fps || 30) * 0.1 * (q || 1), 1.5e6, 40e6)); };

	/* ---------- names ---------- */
	function two(n) { return (n < 10 ? "0" : "") + n; }
	/* "Screen recording 2026-11-20 at 14.05.09.mp4" */
	R.fileName = function (what, d, ext) {
		return what + " " + d.getFullYear() + "-" + two(d.getMonth() + 1) + "-" + two(d.getDate()) + " at " + two(d.getHours()) + "." + two(d.getMinutes()) + "." + two(d.getSeconds()) + "." + ext;
	};
	/* a name that is not in `used` (array of names): "x.mp4" -> "x (2).mp4" */
	R.unique = function (name, used) {
		if (used.indexOf(name) < 0) return name;
		var dot = name.lastIndexOf("."), b = dot > 0 ? name.slice(0, dot) : name, e = dot > 0 ? name.slice(dot) : "";
		for (var i = 2; i < 1e4; i++) { var n = b + " (" + i + ")" + e; if (used.indexOf(n) < 0) return n; }
		return name;
	};

	/* ---------- meter ---------- */
	/* rms 0..1 -> fraction of the meter (-60 dB .. 0 dB) */
	R.meter = function (rms) { if (!(rms > 0)) return 0; var db = 20 * Math.log10(rms); return clamp((db + 60) / 60, 0, 1); };
	/* slider 0..200 (%) -> gain; 100 = 1 */
	R.gain = function (pct) { return clamp(+pct || 0, 0, 400) / 100; };

	/* ---------- a picture that keeps its size (browser only; /record's direct mode and /notes) ----------
	 * An MP4 whose picture changes size half way (the shared window resized, Fill window, a toolbar that wraps) can't be played: one odd frame
	 * spoils the whole file. So the captured frames go through here: same size = handed on untouched, another size = drawn into the first size
	 * with margins. hold() fixes the size to what is being filmed now; ready(ms) = {w, h} once a real frame came, else null; stop() ends only
	 * the copy, not the capture. R.canSteady() false (no frame API) = the track itself comes back. */
	R.canSteady = function () { return typeof window !== "undefined" && !!(window.MediaStreamTrackProcessor && window.MediaStreamTrackGenerator && window.VideoFrame && window.OffscreenCanvas); };
	R.steady = function (track, bg) {
		if (!R.canSteady()) return { track: track, hold: function () { /* nothing to hold */ }, ready: function () { return Promise.resolve(null); }, flush: function () { /* no copy to send */ }, stop: function () { /* the capture's own track */ } };
		var W = 0, H = 0, lw = 0, lh = 0, cv = null, cx = null, last = null, sent = -1, at = 0, over = false, wait = null, out = new window.MediaStreamTrackGenerator({ kind: "video" });
		var rd = new window.MediaStreamTrackProcessor({ track: track }).readable.getReader(), wr = out.writable.getWriter(), timer1 = 0;
		function fit(f, ts) {
			var w0 = f.displayWidth, h0 = f.displayHeight;
			if (!W || w0 === W && h0 === H) { if (f.timestamp === ts) return f; var same = new window.VideoFrame(f, { timestamp: ts }); f.close(); return same; }
			if (!cv) { cv = new OffscreenCanvas(W, H); cx = cv.getContext("2d", { alpha: false }); }
			if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
			var k = Math.min(W / w0, H / h0), w = w0 * k, h = h0 * k; cx.fillStyle = bg ? bg() : "#000"; cx.fillRect(0, 0, W, H); cx.drawImage(f, (W - w) / 2, (H - h) / 2, w, h);
			f.close(); return new window.VideoFrame(cv, { timestamp: ts, alpha: "discard" });
		}
		function put(f, ts) { ts = Math.max(Math.round(ts), sent + 1); sent = ts; at = performance.now(); return wr.write(fit(f, ts)); }
		function end() { if (over) return; over = true; clearInterval(timer1); if (last) { last.close(); last = null; } wr.close().catch(function () { /* ignore */ }); }
		(function next() {
			rd.read().then(function (x) {
				if (x.done) throw 0;
				if (over) { x.value.close(); throw 0; }
				if (x.value.displayWidth < 16 || x.value.displayHeight < 16) { x.value.close(); return; }   // Chrome's 2 x 2 placeholder
				lw = x.value.displayWidth; lh = x.value.displayHeight; if (last) last.close(); last = x.value.clone();
				if (wait) { wait(); wait = null; }
				return put(x.value, x.value.timestamp);
			}).then(next).catch(end);   // the capture ended
		})();
		/* a page nobody touches sends no pictures at all, and an MP4 is only written out when one comes: send the last one again every second */
		timer1 = setInterval(function () { var gap = performance.now() - at; if (last && gap > 900) put(last.clone(), sent + gap * 1000).catch(function () { /* ending */ }); }, 1000);
		return {
			track: out, hold: function () { W = lw; H = lh; },
			ready: function (ms) { return new Promise(function (res) { var f = function () { clearTimeout(t); res(lw ? { w: lw, h: lh } : null); }, t = setTimeout(f, ms); if (lw) f(); else wait = f; }); },
			/* the picture that is showing now, sent once more: without it the file's last picture can be a second older than its last sound */
			flush: function () { if (last && !over) put(last.clone(), sent + (performance.now() - at) * 1000).catch(function () { /* ending */ }); },
			stop: function () { end(); rd.cancel().catch(function () { /* ignore */ }); }
		};
	};

	/* Right after MediaRecorder.start(): the browser counts the first picture as time 0, and on a still screen the next one came up to a second
	 * later, so the picture ran that much ahead of the voice in the whole file. Twice, in case the first is too early for the recorder. */
	R.head = function (pic) { if (!pic || !pic.flush) return; pic.flush(); setTimeout(pic.flush, 33); };

	/* Before a pause or a stop: sound reaches the recorder about 0.1 to 0.2 s after it was made, so what was said up to the click is still on
	 * its way, and on a still screen the last picture can be up to a second old. Wait for the sound, send the picture of now, then call fn. */
	R.TAIL = 250;
	R.tail = function (pic, fn) { setTimeout(function () { if (pic && pic.flush) pic.flush(); setTimeout(fn, 50); }, R.TAIL); };

	/* ---------- what can this browser do ---------- */
	R.caps = function (nav, win) {
		var md = nav && nav.mediaDevices, ua = (nav && nav.userAgent) || "";
		var mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua), firefox = /Firefox\//.test(ua), safari = /Safari\//.test(ua) && !/Chrome|Chromium|Edg\//.test(ua);
		var chromium = /Chrome|Chromium|Edg\//.test(ua) && !firefox, win32 = /Windows/.test(ua);
		return {
			screen: !!(md && md.getDisplayMedia) && !mobile, cam: !!(md && md.getUserMedia), rec: !!(win && win.MediaRecorder),
			tabAudio: chromium && !mobile, systemAudio: chromium && win32, folder: !!(win && win.showDirectoryPicker), pip: !!(win && win.documentPictureInPicture),
			firefox: firefox, safari: safari, chromium: chromium, mobile: mobile
		};
	};

	/* a saved key ("p", "Ctrl+p", "Cmd+Shift+F5") as shown: mode "mac" = Mac names, "pc" = a PC keyboard plugged into a Mac (its Windows key is Cmd) */
	R.keyName = function (k, mode) {
		k = String(k || "").replace(/(^|\+)([a-z])$/, function (m, a, b) { return a + b.toUpperCase(); });
		if (mode === "mac") return k.replace(/(^|\+)Alt\+/, "$1Option+");
		return mode === "pc" && /(^|\+)Cmd\+/.test(k) ? "Windows+" + k.replace(/(^|\+)Cmd\+/, "$1") : k;
	};

	if (typeof module !== "undefined" && module.exports) module.exports = R;
	return R;
})();

/* MES Notes recordings (window.MESNotesRecs): one shared store for /notes (its recorder), /notes-record (the library page), /video (takes
 * recordings by id) and, for the section rules, /record. IndexedDB "mes-notes": kv "recs" = the list, blobs "rec<id>" (one piece, older
 * recordings) or "rec<id>.00000", ".00001"... (pieces written WHILE recording, `parts` of them), "rect<id>" = a small picture.
 *  - The list is only ever changed by apply(op) inside one IndexedDB transaction, so two open tabs never overwrite each other's list.
 *  - take() writes every few seconds of video to disk as it arrives, with a journal in kv "rectake:<id>". A refresh, crash or full disk loses
 *    at most the last few seconds: recover() turns what was written into a normal recording. A Web Lock says whether a take is still running.
 *  - A video is never read into memory: blob() glues the stored pieces together by reference.
 *  - Deleted = marked (r.del) and gone from the lists; the video itself is removed a day later or by empty().
 * Recording r = {id, name, file, size, ms, type, at, page, sec, book, pt, parts, pz: [ms...], sc: [{t: ms, n}], s1: name of section 1, del}.
 * Sections: section 1 starts at 0; every mark in sc starts the next one. An empty name shows as "Section <number>".
 * Pure parts in .pure (node: require('./tool_apps_src/notes/recs.js'); tests tool_apps_src/notes-recs-tests.js). */
var MESNotesRecs = (function () {
	"use strict";
	var P = {}, DAY = 86400e3;

	/* ---------- sections ---------- */
	var NEAR = 400;   // two marks closer than this are one
	P.secClean = function (a, ms) {
		var out = [];
		(Array.isArray(a) ? a : []).map(function (x) { return x && typeof x === "object" ? { t: Math.round(+x.t), n: String(x.n || "").trim().slice(0, 80) } : { t: Math.round(+x), n: "" }; })
			.filter(function (x) { return isFinite(x.t) && x.t >= NEAR && !(ms > 0 && x.t > ms); }).sort(function (x, y) { return x.t - y.t; })
			.forEach(function (x) { var l = out[out.length - 1]; if (l && x.t - l.t < NEAR) { if (!l.n) l.n = x.n; return; } out.push(x); });
		return out.slice(0, 2000);
	};
	/* a new section starting at t ms: {list, i} (i = its place in list, 0 = section 2), or null when a section already starts there */
	P.secAdd = function (list, t, name) {
		t = Math.round(t); if (!(t >= NEAR) || (list || []).some(function (x) { return Math.abs(x.t - t) < NEAR; })) return null;
		var l = P.secClean((list || []).concat([{ t: t, n: name || "" }]));
		return { list: l, i: l.map(function (x) { return x.t; }).indexOf(t) };
	};
	P.secName = function (n, i) { return n || "Section " + (i + 1); };
	/* every section of a recording, first one included: [{i, t, end, ms, n (name shown), own (has its own name)}] */
	P.spans = function (r) {
		var sc = P.secClean(r.sc, r.ms), ms = Math.max(r.ms || 0, sc.length ? sc[sc.length - 1].t : 0);
		return [{ t: 0, n: r.s1 || "" }].concat(sc).map(function (x, i, all) { var e = i + 1 < all.length ? all[i + 1].t : ms; return { i: i, t: x.t, end: e, ms: e - x.t, n: P.secName(x.n, i), own: !!x.n }; });
	};
	/* the section playing at t ms (index into spans) */
	P.spanAt = function (sp, t) { var k = 0; sp.forEach(function (s, i) { if (t >= s.t - 1) k = i; }); return k; };
	/* what the Video Editor gets, by file size: {pz: [ms], sc: [{t, n}], s1} or null when there is nothing to tell */
	P.info = function (r) {
		var sc = P.secClean(r.sc, r.ms), pz = (r.pz || []).filter(function (x) { return x > 0; }).slice(0, 2000);
		return sc.length || pz.length ? { pz: pz, sc: sc, s1: r.s1 || "" } : null;
	};

	/* ---------- the sections inside the video file itself, so they go wherever the file goes ----------
	 * One last box that players skip: MP4 a "uuid" box, WebM a Void element. It holds MARKID, JSON {v, z: size of the video before it, ms, pz, sc, s1},
	 * its own whole length (4 bytes) and "MESm", so it is found from the file's end without reading the video. */
	var MARKID = "MES-recording-v1", MAGIC = "MESm";
	P.markBox = function (r, size, ext) {
		var i = P.info(r); if (!i || !/^(mp4|m4v|mov|webm)$/.test(ext)) return null;
		var enc = new TextEncoder(), web = ext === "webm", js = enc.encode(JSON.stringify({ v: 1, z: size, ms: Math.round(r.ms || 0), pz: i.pz.map(Math.round), sc: i.sc, s1: i.s1 }));
		var head = web ? 9 : 8, len = head + 16 + js.length + 8, u = new Uint8Array(len), d = new DataView(u.buffer);
		if (web) { u[0] = 0xEC; u[1] = 1; d.setUint32(5, len - head); } else { d.setUint32(0, len); u.set(enc.encode("uuid"), 4); }
		u.set(enc.encode(MARKID), head); u.set(js, head + 16); d.setUint32(len - 8, len); u.set(enc.encode(MAGIC), len - 4); return u;
	};
	/* the length of that box from the last 8 bytes of a file (0 = none), and what the box says: {z, ms, pz, sc, s1} or null */
	P.markLen = function (u) { if (!u || u.length < 8) return 0; u = u.slice(u.length - 8); return String.fromCharCode(u[4], u[5], u[6], u[7]) === MAGIC ? new DataView(u.buffer).getUint32(0) : 0; };
	P.markRead = function (u) {
		try {
			var dec = new TextDecoder(), head = [8, 9].filter(function (h) { return dec.decode(u.slice(h, h + 16)) === MARKID; })[0]; if (!head || P.markLen(u) !== u.length) return null;
			var j = JSON.parse(dec.decode(u.slice(head + 16, u.length - 8))), i = P.info({ sc: j.sc, pz: Array.isArray(j.pz) ? j.pz : [], ms: +j.ms || 0, s1: String(j.s1 || "").slice(0, 80) }); return i ? Object.assign({ z: +j.z || 0, ms: +j.ms || 0 }, i) : null;
		} catch (e) { return null; }
	};

	/* ---------- the list ---------- */
	P.alive = function (list) { return (Array.isArray(list) ? list : []).filter(function (r) { return r && r.id && !r.del; }); };
	/* op -> a new list. add {rec} (top; a known id is replaced in place) · patch {id, set} · order {ids} (these take the places they already hold,
	 * in this order) · trash {ids, at} · restore {ids} · drop {ids} */
	P.apply = function (list, op) {
		list = (Array.isArray(list) ? list : []).filter(function (r) { return r && r.id; });
		var has = function (r) { return op.ids.indexOf(r.id) >= 0; };
		if (op.k === "add") { var i = list.map(function (r) { return r.id; }).indexOf(op.rec.id); if (i >= 0) return list.map(function (r, j) { return j === i ? op.rec : r; }); return [op.rec].concat(list); }
		if (op.k === "patch") return list.map(function (r) { if (r.id !== op.id) return r; var q = Object.assign({}, r, op.set); Object.keys(q).forEach(function (k) { if (q[k] === undefined) delete q[k]; }); return q; });
		if (op.k === "trash") return list.map(function (r) { return has(r) ? Object.assign({}, r, { del: op.at }) : r; });
		if (op.k === "restore") return list.map(function (r) { if (!has(r)) return r; r = Object.assign({}, r); delete r.del; return r; });
		if (op.k === "drop") return list.filter(function (r) { return !has(r); });
		if (op.k === "order") {
			var by = {}; list.forEach(function (r) { by[r.id] = r; });
			var ids = op.ids.filter(function (id, i) { return by[id] && op.ids.indexOf(id) === i; }), k = 0;
			return list.map(function (r) { return ids.indexOf(r.id) >= 0 ? by[ids[k++]] : r; });
		}
		return list;
	};
	/* ids after moving some of them (kept in their order) to just before / after `to` */
	P.moveIds = function (ids, some, to, after) {
		if (some.indexOf(to) >= 0) return ids.slice();
		var mv = ids.filter(function (x) { return some.indexOf(x) >= 0; }), rest = ids.filter(function (x) { return some.indexOf(x) < 0; }), i = rest.indexOf(to);
		if (i < 0) return ids.slice();
		return rest.slice(0, i + (after ? 1 : 0)).concat(mv, rest.slice(i + (after ? 1 : 0)));
	};
	P.total = function (list) { return list.reduce(function (s, r) { return { n: s.n + 1, ms: s.ms + (r.ms || 0), size: s.size + (r.size || 0) }; }, { n: 0, ms: 0, size: 0 }); };
	/* names of where a recording belongs, from the notes library (may be gone: page title kept in r.pt) */
	P.place = function (r, L) {
		function f(a, id) { return id && (a || []).filter(function (x) { return x.id === id; })[0]; }
		L = L || {}; var pg = f(L.pages, r.page), sec = f(L.secs, pg ? pg.sec : r.sec), book = f(L.books, sec ? sec.book : r.book);
		var t = function (p) { return p.title && p.title.trim() ? p.title.trim() : "Untitled page"; };
		return { page: pg ? t(pg) : r.pt ? r.pt + " (page deleted)" : "No page", sec: sec ? sec.name : "No section", book: book ? book.name : "No notebook",
			pageId: pg ? pg.id : r.page || "", secId: sec ? sec.id : r.sec || "", bookId: book ? book.id : r.book || "", live: !!pg };
	};
	/* the library page's view. o = {q, book, sec, page (ids, "" = all), sort: mine|new|old|long|short|big|name, group: none|book|sec|page}.
	 * -> {items: [r...] in the order shown, groups: [{key, name, items}]}. Every word of q must be in the name, a section name or the place; -word leaves out. */
	P.view = function (list, L, o) {
		o = o || {};
		var words = String(o.q || "").toLowerCase().split(/\s+/).filter(Boolean), pl = {};
		var items = P.alive(list).filter(function (r) {
			var p = pl[r.id] = P.place(r, L);
			if (o.book && p.bookId !== o.book || o.sec && p.secId !== o.sec || o.page && p.pageId !== o.page) return false;
			var hay = [r.name, r.s1 || "", p.page, p.sec, p.book].concat((r.sc || []).map(function (s) { return s.n; })).join(" ").toLowerCase();
			return words.every(function (w) { return w.length > 1 && w[0] === "-" ? hay.indexOf(w.slice(1)) < 0 : hay.indexOf(w) >= 0; });
		});
		var C = { "new": function (a, b) { return b.at - a.at; }, old: function (a, b) { return a.at - b.at; }, "long": function (a, b) { return (b.ms || 0) - (a.ms || 0); }, "short": function (a, b) { return (a.ms || 0) - (b.ms || 0); }, big: function (a, b) { return (b.size || 0) - (a.size || 0); }, name: function (a, b) { return String(a.name).localeCompare(String(b.name), undefined, { numeric: true, sensitivity: "base" }); } }[o.sort];
		if (C) items = items.map(function (r, i) { return [r, i]; }).sort(function (a, b) { return C(a[0], b[0]) || a[1] - b[1]; }).map(function (x) { return x[0]; });
		if (!o.group || o.group === "none") return { items: items, groups: [{ key: "", name: "", items: items }] };
		var gs = [], by = {};
		items.forEach(function (r) {
			var p = pl[r.id], key = (o.group === "book" ? p.bookId : o.group === "sec" ? p.secId : p.pageId) || "-", name = o.group === "book" ? p.book : o.group === "sec" ? p.book + " › " + p.sec : p.sec + " › " + p.page;
			if (!by[key]) gs.push(by[key] = { key: key, name: name, items: [] });
			by[key].items.push(r);
		});
		return { items: [].concat.apply([], gs.map(function (g) { return g.items; })), groups: gs };
	};

	/* ---------- files, room ---------- */
	P.ext = function (r) { var m = /\.([a-z0-9]{2,5})$/i.exec(r.file || ""); return m ? m[1].toLowerCase() : /mp4/.test(r.type || "") ? "mp4" : "webm"; };
	P.fileName = function (r) { return (String(r.name || "").replace(/[\\/:*?"<>|\x00-\x1f]+/g, "-").replace(/^[.\s]+|[.\s]+$/g, "").slice(0, 120) || "Notes recording") + "." + P.ext(r); };
	/* a name not in `taken` (compared without case, as Windows and macOS do): "a.mp4" -> "a (2).mp4" */
	P.freeName = function (name, taken) {
		var low = taken.map(function (x) { return x.toLowerCase(); }), d = name.lastIndexOf("."), b = name.slice(0, d), e = name.slice(d), n = name, i = 2;
		while (low.indexOf(n.toLowerCase()) >= 0) n = b + " (" + i++ + ")" + e;
		return n;
	};
	/* how much more fits. est = navigator.storage.estimate(), bps = bytes a second. level: "" fine | "low" under 30 min or 2 GB | "bad" under 5 min or 300 MB */
	P.room = function (est, bps) {
		if (!est || !(est.quota > 0) || est.usage > est.quota) return null;   // more kept than allowed: the browser's number is made up
		var left = Math.max(0, est.quota - (est.usage || 0)), min = bps > 0 ? left / bps / 60 : null, G = 1073741824;
		return { left: left, min: min, level: left < 0.3 * G || min != null && min < 5 ? "bad" : left < 2 * G && min != null && min < 60 || min != null && min < 30 ? "low" : "" };
	};
	P.bytes = function (b) { return b >= 1073741824 ? (b / 1073741824).toFixed(b >= 1.0737e10 ? 0 : 1) + " GB" : b >= 1048576 ? (b / 1048576).toFixed(b >= 1.048e8 ? 0 : 1) + " MB" : Math.max(b > 0 ? 1 : 0, Math.round(b / 1024)) + " KB"; };
	P.mins = function (m) { if (m == null) return ""; m = Math.floor(m); return m < 1 ? "under a minute" : m < 90 ? m + " min" : Math.floor(m / 60) + " h" + (m % 60 >= 1 && m < 600 ? " " + m % 60 + " min" : ""); };
	/* the bytes a second of earlier recordings (for "room for about ..."), else a guess for 1080p */
	P.rate = function (list) { var t = P.total(P.alive(list).filter(function (r) { return r.ms > 20000 && r.size > 0; }).slice(0, 10)); return t.ms > 0 ? t.size / t.ms * 1000 : 8e5; };

	var A = { pure: P };
	if (typeof module !== "undefined" && module.exports) module.exports = A;
	if (typeof window === "undefined" || !window.indexedDB) return A;

	/* ---------- IndexedDB ---------- */
	var dbp = null, chan = null, subs = [];
	try { chan = new BroadcastChannel("mes-notes-recs"); chan.onmessage = function () { fire(); }; } catch (e) { /* one tab only */ }
	function fire() { subs.forEach(function (f) { try { f(); } catch (e) { /* ignore */ } }); }
	function tell() { fire(); if (chan) chan.postMessage(1); }
	A.onChange = function (f) { subs.push(f); };
	function db() {
		if (!dbp) dbp = new Promise(function (res, rej) {
			var r = indexedDB.open("mes-notes", 1);
			r.onupgradeneeded = function () { ["kv", "pages", "blobs"].forEach(function (n) { if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n); }); };
			r.onsuccess = function () { r.result.onclose = r.result.onversionchange = function () { try { r.result.close(); } catch (e) { /* ignore */ } dbp = null; }; res(r.result); };
			r.onerror = function () { dbp = null; rej(r.error); };
		});
		return dbp;
	}
	/* fn(tx, set): set(x) = what the promise gives when the transaction has really been written */
	function tx(stores, mode, fn) {
		return db().then(function (d) {
			return new Promise(function (res, rej) {
				var t = d.transaction(stores, mode), out; t.oncomplete = function () { res(out); }; t.onerror = t.onabort = function () { rej(t.error || new Error("the browser stopped the write")); };
				fn(t, function (x) { out = x; });
			});
		});
	}
	function pieces(id) { return IDBKeyRange.bound("rec" + id + ".", "rec" + id + "/", false, true); }
	function pkey(id, n) { return "rec" + id + "." + ("0000" + n).slice(-5); }
	A.get = function (k) { return tx(["kv"], "readonly", function (t, set) { var g = t.objectStore("kv").get(k); g.onsuccess = function () { set(g.result); }; }); };
	A.setKv = function (k, v) { return tx(["kv"], "readwrite", function (t) { t.objectStore("kv").put(v, k); }); };
	A.all = function () { return A.get("recs").then(function (l) { return Array.isArray(l) ? l.filter(function (r) { return r && r.id; }) : []; }); };
	A.list = function () { return A.all().then(P.alive); };
	/* change the stored list; gives back the new list */
	A.apply = function (op) {
		return tx(["kv"], "readwrite", function (t, set) { var s = t.objectStore("kv"), g = s.get("recs"); g.onsuccess = function () { var l = P.apply(g.result, op); s.put(l, "recs"); set(l); }; }).then(function (l) { tell(); return l; });
	};
	/* the video, glued together from its pieces (still on disk) */
	A.blob = function (r) {
		return tx(["blobs"], "readonly", function (t, set) {
			var s = t.objectStore("blobs");
			if (r.parts) { var g = s.getAll(pieces(r.id)); g.onsuccess = function () { set(g.result); }; }
			else { var o = s.get("rec" + r.id); o.onsuccess = function () { set(o.result ? [o.result] : []); }; }
		}).then(function (a) {
			if (!a.length) throw new Error("The video of “" + r.name + "” is no longer in this browser.");
			return r.parts ? new Blob(a, { type: r.type || a[0].type }) : a[0];
		});
	};
	function wipe(ids) {
		return tx(["kv", "blobs"], "readwrite", function (t) {
			var s = t.objectStore("kv"), b = t.objectStore("blobs"), g = s.get("recs");
			g.onsuccess = function () { s.put(P.apply(g.result, { k: "drop", ids: ids }), "recs"); };
			ids.forEach(function (id) { b.delete("rec" + id); b.delete("rect" + id); b.delete(pieces(id)); });
		}).then(tell);
	}
	A.trash = function (ids) { return A.apply({ k: "trash", ids: ids, at: Date.now() }); };
	A.restore = function (ids) { return A.apply({ k: "restore", ids: ids }); };
	/* really remove deleted recordings: older than a day, or all of them now */
	A.empty = function (all) { return A.all().then(function (l) { var ids = l.filter(function (r) { return r.del && (all || Date.now() - r.del > DAY); }).map(function (r) { return r.id; }); return ids.length ? wipe(ids).then(function () { return ids.length; }) : 0; }); };
	A.thumb = function (id) { return tx(["blobs"], "readonly", function (t, set) { var g = t.objectStore("blobs").get("rect" + id); g.onsuccess = function () { set(g.result || null); }; }); };
	A.setThumb = function (id, b) { return tx(["blobs"], "readwrite", function (t) { t.objectStore("blobs").put(b, "rect" + id); }); };
	/* Brave tells every site "2 GB", whatever the real limit is (against tracking), so with 2 GB kept on mes.fm it looked full. null = not known */
	A.estimate = function () { if (navigator.brave) return Promise.resolve(null); return navigator.storage && navigator.storage.estimate ? navigator.storage.estimate().catch(function () { return null; }) : Promise.resolve(null); };
	/* ask the browser not to clear this site's storage by itself when the disk runs low */
	A.persist = function () { try { if (navigator.storage && navigator.storage.persist) return navigator.storage.persist().catch(function () { return false; }); } catch (e) { /* ignore */ } return Promise.resolve(false); };

	/* ---------- a take being recorded ---------- */
	function lockName(id) { return "mes-notes-take:" + id; }
	/* meta = {name, file, type, at, page, sec, book, pt}. keep false = memory only.
	 * push(data) as it arrives · note({sc, pz, ms}) after a mark · peek() -> Promise of the file so far · finish({ms, ...}) -> {rec, blob} · drop() = throw it away. onFail(e) once, when the disk refuses. */
	A.take = function (id, meta, keep, onFail) {
		var pend = [], bytes = 0, last = Date.now(), n = 0, size = 0, mem = [], failed = false, over = false, chain = Promise.resolve(), info = {}, free = null;
		if (keep && navigator.locks) navigator.locks.request(lockName(id), function () { return new Promise(function (r) { if (over) r(); else free = r; }); }).catch(function () { /* ignore */ });
		function release() { over = true; if (free) free(); }
		function journal() { return Object.assign({}, meta, info, { id: id, parts: n, size: size, beat: Date.now() }); }
		function store(part) {
			return tx(["kv", "blobs"], "readwrite", function (t) {
				t.objectStore("blobs").put(part, pkey(id, n)); n++; size += part.size; t.objectStore("kv").put(journal(), "rectake:" + id);
			}).catch(function (e) { n--; size -= part.size; throw e; });
		}
		function flush() {
			if (!pend.length) return chain; var part = new Blob(pend, { type: meta.type }); pend = []; bytes = 0; last = Date.now();
			if (!keep) { mem.push(part); return chain; }
			// after a refused write everything stays in memory, in order, until finish() tries again
			chain = chain.then(function () { if (failed) { mem.push(part); return; } return store(part).catch(function (e) { failed = true; mem.push(part); if (onFail) onFail(e); }); });
			return chain;
		}
		return {
			id: id,
			push: function (b) { if (over) return; pend.push(b); bytes += b.size; if (bytes > 8388608 || Date.now() - last > 4000) flush(); },
			set: function (x) { info = x; },   // how far it is, for the journal's next write
			note: function (x) { info = x; if (keep && !over) flush(); },
			bytes: function () { return size + mem.reduce(function (s, b) { return s + b.size; }, 0) + bytes; },
			failed: function () { return failed; },
			/* the file as far as it is written, while it goes on (rec-check/check.js) */
			peek: function () { flush(); return chain.then(function () { return n ? A.blob({ id: id, parts: n, name: meta.name, type: meta.type }) : null; }).then(function (b) { return new Blob((b ? [b] : []).concat(mem), { type: meta.type }); }); },
			finish: function (x) {
				info = x; flush();
				return chain.then(function () {
					if (!keep || !failed) return;
					var again = mem; mem = [];   // the disk refused earlier: maybe there is room now
					return again.reduce(function (p, part) { return p.then(function () { if (mem.length) { mem.push(part); return; } return store(part).catch(function () { mem.push(part); }); }); }, Promise.resolve());
				}).then(function () {
					var whole = keep && !mem.length, rec = Object.assign({}, meta, info, { id: id }); delete rec.beat;
					if (whole) {
						rec.parts = n; rec.size = size;
						return tx(["kv"], "readwrite", function (t) { var s = t.objectStore("kv"), g = s.get("recs"); g.onsuccess = function () { s.put(P.apply(g.result, { k: "add", rec: rec }), "recs"); s.delete("rectake:" + id); }; })
							.then(function () { release(); tell(); return A.blob(rec); }).then(function (b) { return { rec: rec, blob: b }; });
					}
					// memory only, or the disk is full: the pieces that were written stay as they are (recover() can still use them)
					return (n ? A.blob({ id: id, parts: n, name: meta.name, type: meta.type }) : Promise.resolve(null)).then(function (b) { var bl = new Blob((b ? [b] : []).concat(mem), { type: meta.type }); rec.size = bl.size; rec.mem = true; if (!n) release(); return { rec: rec, blob: bl }; });
				});
			},
			drop: function () { over = true; pend = []; mem = []; return chain.then(function () { release(); if (!keep) return; return tx(["kv", "blobs"], "readwrite", function (t) { t.objectStore("kv").delete("rectake:" + id); t.objectStore("blobs").delete(pieces(id)); }); }); }
		};
	};
	/* a whole video put into the store (a "this visit only" recording kept after all) */
	A.put = function (rec, blob) {
		rec = Object.assign({}, rec, { parts: 1, size: blob.size }); delete rec.mem;
		return tx(["kv", "blobs"], "readwrite", function (t) { var s = t.objectStore("kv"), g = s.get("recs"); t.objectStore("blobs").delete(pieces(rec.id)); t.objectStore("blobs").put(blob, pkey(rec.id, 0)); g.onsuccess = function () { s.put(P.apply(g.result, { k: "add", rec: rec }), "recs"); s.delete("rectake:" + rec.id); }; }).then(function () { tell(); return rec; });
	};
	/* takes cut short by a refresh, a crash or a closed tab become normal recordings; gives them back */
	A.recover = function () {
		return tx(["kv"], "readonly", function (t, set) { var g = t.objectStore("kv").getAll(IDBKeyRange.bound("rectake:", "rectake;")); g.onsuccess = function () { set(g.result); }; }).then(function (js) {
			return Promise.all(js.map(function (j) {
				function go() {
					return tx(["kv", "blobs"], "readwrite", function (t, set) {
						var s = t.objectStore("kv"), jg = s.get("rectake:" + j.id);
						jg.onsuccess = function () {
							var x = jg.result; if (!x) return;   // another tab was first
							var c = t.objectStore("blobs").count(pieces(x.id));
							c.onsuccess = function () {
								s.delete("rectake:" + x.id); if (!c.result) return;
								var r = Object.assign({}, x, { parts: c.result, name: x.name + " (recovered)", cut: true }); delete r.beat;
								var g = s.get("recs"); g.onsuccess = function () { s.put(P.apply(g.result, { k: "add", rec: r }), "recs"); set(r); };
							};
						};
					});
				}
				if (navigator.locks) return navigator.locks.request(lockName(j.id), { ifAvailable: true }, function (l) { return l ? go() : null; });
				return Date.now() - (j.beat || 0) > 60000 ? go() : null;
			}));
		}).then(function (rs) { rs = rs.filter(Boolean); if (rs.length) tell(); return rs; });
	};

	/* ---------- marks for the Video Editor: IndexedDB "mes-recinfo", under the video file's size in bytes ---------- */
	function idb2(mode, fn) {
		return new Promise(function (res, rej) {
			var o = indexedDB.open("mes-recinfo", 1); o.onupgradeneeded = function () { o.result.createObjectStore("r"); }; o.onerror = function () { rej(o.error); };
			o.onsuccess = function () { var d = o.result, out, t = d.transaction("r", mode); t.oncomplete = function () { d.close(); res(out); }; t.onerror = t.onabort = function () { d.close(); rej(t.error); }; fn(t.objectStore("r"), function (x) { out = x; }); };
		});
	}
	/* r without pz / sc (made before 2026-12-21) keeps what was stored for its size */
	A.saveInfo = function (size, r, src) {
		if (!size) return Promise.resolve();
		return idb2("readwrite", function (s) {
			var now = Date.now(), key = String(size), c = s.openCursor(), old = null;
			c.onsuccess = function () {
				var q = c.result;
				if (q) { if (q.key === key) old = q.value; else if (!q.value || now - q.value.at > 180 * DAY) q.delete(); q.continue(); return; }
				var i = P.info(Object.assign({ pz: old && old.pz }, r)); if (!i) return;
				s.put({ v: 2, at: now, src: src || "notes", pz: i.pz, sc: i.sc, s1: i.s1 }, key);
			};
		}).catch(function () { /* only a help */ });
	};
	/* throw away a take whose pieces are on disk but which never made the list (a full disk) */
	A.forget = function (id) { return tx(["kv", "blobs"], "readwrite", function (t) { t.objectStore("kv").delete("rectake:" + id); t.objectStore("blobs").delete(pieces(id)); }); };
	A.readInfo = function (size) { return idb2("readonly", function (s, set) { var g = s.get(String(size)); g.onsuccess = function () { set(g.result || null); }; }).catch(function () { return null; }); };
	/* the marks a video file carries (see P.markBox), or null; reads only its last bytes */
	function bytes(b) { return new Response(b).arrayBuffer().then(function (a) { return new Uint8Array(a); }); }
	A.readMarks = function (f) {
		if (!f || f.size < 64) return Promise.resolve(null);
		return bytes(f.slice(f.size - 8)).then(function (u) { var n = P.markLen(u); return n < 32 || n > 4194304 || n > f.size ? null : bytes(f.slice(f.size - n)).then(P.markRead); }).catch(function () { return null; });
	};
	/* the video with its sections in it, for a copy that leaves this browser (nothing is read, the box is only put behind it) */
	A.marked = function (b, r) { var x = P.markBox(r, b.size, P.ext(r)); return x ? new Blob([b, x], { type: b.type || r.type }) : b; };
	/* put them into a file that is on the disk already: true when done, false when the file is not that very video (its size tells) */
	A.markFile = function (h, r, size) {
		var x = P.markBox(r, size, P.ext(r)); if (!x) return Promise.resolve(false);
		if (window.MESDesk && h.deskPath) return MESDesk.call("append", h.deskPath, size, x);
		return h.getFile().then(function (f) {
			if (f.size !== size) return false;
			return h.createWritable({ keepExistingData: true }).then(function (w) { return w.write({ type: "write", position: size, data: x }).then(function () { return w.close(); }, function (e) { return w.abort().catch(function () { /* ignore */ }).then(function () { throw e; }); }); }).then(function () { return true; });
		});
	};
	/* open recordings in the Video Editor, in this order: only their ids travel, /video takes the videos from here one at a time.
	 * Call it inside the click. onBlocked(url) when the browser refuses the new tab. */
	A.openInVideo = function (list, onBlocked) {
		var url = "/video?notesrec=" + list.map(function (r) { return encodeURIComponent(r.id); }).join(","), w = null;
		try { w = window.open(url, "_blank"); } catch (e) { /* ignore */ }
		if (!w && onBlocked) onBlocked(url);
		return !!w;
	};
	return A;
})();
if (typeof window !== "undefined") window.MESNotesRecs = MESNotesRecs;

/* "Check": look at and listen to a recording that is still running (window.MESRecCheck). A js_parts file of /notes and /record.
 * The page pauses its recorder, this plays what is really in the file so far, then the same recording goes on.
 *  - ring(ms)      for a recording written straight to the disk: keeps the start of the file and its last ms, enough to play the end
 *  - watch(list)   listens to each source while it records: [{name, stream | node, off}] -> {read() -> [{name, peak, off}], stop()}
 *  - open(o)       the window: {host, get() -> Promise of Blob, video, ms, heard, onGo, onStop, onClose} -> {close(), go()}
 * Tests: node tool_apps_src/rec-check-tests.js, desktop-shell/test/rec-check.js. Notes: claude-notes/rec-sections.md. */
(function (root) {
	"use strict";
	/* ---------- the pure part: where a file that has only its start and its end can go on ---------- */
	function u32(b, i) { return ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0; }
	function name4(b, i) { return String.fromCharCode(b[i + 4], b[i + 5], b[i + 6], b[i + 7]); }
	function isMp4(b) { return b.length > 8 && name4(b, 0) === "ftyp"; }
	function cluster(b, from) { for (var i = from || 0; i + 4 <= b.length; i++) if (b[i] === 0x1f && b[i + 1] === 0x43 && b[i + 2] === 0xb6 && b[i + 3] === 0x75) return i; return -1; }
	/* length of the header: everything before the first piece of picture and sound; -1 = not all here yet */
	function headLen(b) {
		if (!isMp4(b)) return cluster(b);
		for (var i = 0; i + 8 <= b.length;) { if (name4(b, i) === "moof") return i; var n = u32(b, i); if (n < 8) return -1; i += n; }
		return -1;
	}
	/* where the first whole piece starts in a stretch from the middle of the file; -1 = none. MP4 stretches start at a box (the recorder writes whole ones) */
	function cutAt(b, mp4) {
		if (!mp4) return cluster(b);
		for (var i = 0; i + 8 <= b.length;) { var t = name4(b, i), n = u32(b, i); if (t === "moof") return i; if (n < 8 || !/^[a-z0-9 ]{4}$/i.test(t)) return -1; i += n; }
		return -1;
	}
	function bytes(b) { return b.arrayBuffer().then(function (a) { return new Uint8Array(a); }); }
	function ring(ms) {
		var head = [], tail = [], cut = false;
		return {
			push: function (b, t) {
				if (head.length < 3) head.push(b);
				tail.push({ b: b, t: t }); while (tail.length > 2 && tail[1].t < t - ms) { tail.shift(); cut = true; }
			},
			blob: function () {
				var type = head[0] ? head[0].type : "", all = tail.map(function (x) { return x.b; });
				if (!cut) return Promise.resolve(new Blob(all, { type: type }));
				return Promise.all([bytes(new Blob(head)), bytes(new Blob(all))]).then(function (x) {
					var h = headLen(x[0]), c = cutAt(x[1], isMp4(x[0])); if (h < 0 || c < 0) throw new Error("the end of the file can't be shown yet");
					return new Blob([x[0].subarray(0, h), x[1].subarray(c)], { type: type });
				});
			}
		};
	}
	/* how loud something was at its loudest (0..1) -> "ok" | "low" | "none" */
	function verdict(peak) { return peak > 0.02 ? "ok" : peak > 0.002 ? "low" : "none"; }
	function clock(s) { s = Math.max(0, Math.floor(s + 0.05)); return Math.floor(s / 60) + ":" + ("0" + s % 60).slice(-2); }
	/* the lines about the sound: heard = [{name, peak, off}], off = why it is not in the recording */
	function lines(heard) {
		return (heard || []).map(function (h) {
			if (h.off) return { k: "info", t: h.name + ": " + h.off };
			var v = verdict(h.peak), sys = /computer|page|shared/i.test(h.name);
			return { k: v === "none" && sys ? "info" : v, t: h.name + ": " + (v === "ok" ? "sound is coming in" : v === "low" ? "only very quiet sound so far" : sys ? "silent so far. That is normal when nothing was playing" : "nothing heard so far. Go on, say a few words and check again") };
		});
	}

	/* ---------- in the browser ---------- */
	function watch(list) {
		var ac = null, L = [];
		function add(x) {
			var y = { name: x.name, off: x.off || "", peak: 0, an: null };
			if (x.stream && !y.off) try { var AC = root.AudioContext || root.webkitAudioContext; ac = ac || new AC(); y.an = ac.createAnalyser(); y.an.fftSize = 32768; y.src = ac.createMediaStreamSource(x.stream); y.src.connect(y.an); } catch (e) { y.an = null; }
			if (x.node && !y.off) { y.an = x.node.context.createAnalyser(); y.an.fftSize = 32768; x.node.connect(y.an); y.node = x.node; }
			L.push(y);
		}
		(list || []).forEach(add);
		if (ac && ac.state === "suspended") ac.resume().catch(function () { /* the next press */ });
		function look() { L.forEach(function (y) { if (!y.an) return; if (!y.buf) y.buf = new Float32Array(y.an.fftSize); y.an.getFloatTimeDomainData(y.buf); for (var i = 0; i < y.buf.length; i++) { var v = Math.abs(y.buf[i]); if (v > y.peak) y.peak = v; } }); }
		var iv = setInterval(look, 400);   // the buffer holds 0.7 s, so nothing falls between two looks (a hidden tab looks once a second)
		return { add: add, read: function () { look(); return L.map(function (y) { return { name: y.name, peak: y.peak, off: y.off }; }); }, reset: function () { L.forEach(function (y) { y.peak = 0; }); }, stop: function () { clearInterval(iv); L.forEach(function (y) { if (y.node) try { y.node.disconnect(y.an); } catch (e) { /* gone */ } }); if (ac) ac.close(); } };
	}
	var CSS = ".rck.rck.rck{position:fixed;inset:0;z-index:2147483000;background:rgba(8,10,14,.72);display:flex;align-items:center;justify-content:center;padding:10px;box-sizing:border-box}" +
		".rck.rck.rck .rck-w{background:#1b1e25;color:#f1f3f6;border-radius:14px;padding:14px 16px;box-sizing:border-box;width:min(900px,100%);max-height:100%;overflow:auto;display:flex;flex-direction:column;gap:10px;font:15px/1.4 system-ui,sans-serif;text-align:left;box-shadow:0 12px 50px rgba(0,0,0,.6)}" +
		".rck.rck.rck :is(div,span,b,p,li,ul){color:inherit;margin:0;padding:0;background:none}.rck.rck.rck .rck-h{display:flex;align-items:center;gap:10px}.rck.rck.rck .rck-h b{font-size:18px;flex:1}" +
		".rck.rck.rck :is(video,audio){width:100%;display:block;margin:0}.rck.rck.rck video{background:#000;border-radius:8px;min-height:120px;max-height:min(54vh,520px);object-fit:contain}" +
		".rck.rck.rck .rck-m{height:10px;border-radius:5px;background:#343945;overflow:hidden}.rck.rck.rck .rck-m i{display:block;height:100%;width:0;background:#35c25e}" +
		".rck.rck.rck ul{list-style:none;display:grid;gap:4px}.rck.rck.rck li{display:flex;gap:8px}.rck.rck.rck li::before{content:'✓';color:#4ade80;font-weight:700;flex:0 0 1em}.rck.rck.rck li.none::before,.rck.rck.rck li.low::before{content:'!';color:#fbbf24;text-align:center}.rck.rck.rck li.info::before{content:'i';color:#9db4ff;text-align:center}.rck.rck.rck li.bad{color:#ffb4b4}.rck.rck.rck li.bad::before{content:'✕';color:#ff7b7b}" +
		".rck.rck.rck .rck-b{display:flex;flex-wrap:wrap;gap:8px}.rck.rck.rck button{font:inherit;font-weight:600;min-height:42px;padding:6px 14px;border-radius:9px;border:1px solid #59606f;background:#2b303b;color:#fff;cursor:pointer}.rck.rck.rck button:hover{border-color:#fff}.rck.rck.rck button.go{background:#c62828;border-color:#c62828}.rck.rck.rck .rck-h button{min-height:36px;min-width:36px;padding:0}.rck.rck.rck .sp{flex:1}" +
		"@media (max-height:480px){.rck.rck.rck .rck-w{display:grid;grid-template-columns:1.1fr 1fr;width:100%;gap:8px 14px;padding:10px 12px}.rck.rck.rck .rck-h{grid-column:1/-1}.rck.rck.rck .rck-v{grid-row:2/5}.rck.rck.rck video{max-height:calc(100vh - 90px);min-height:0}.rck.rck.rck .rck-w{font-size:13px;line-height:1.3}.rck.rck.rck ul{gap:2px}.rck.rck.rck .rck-b{gap:6px}.rck.rck.rck .rck-b button{min-height:36px;padding:4px 10px}.rck.rck.rck .sp{display:none}}";
	var cur = null;
	function open(o) {
		if (cur) cur.close(); var doc = root.document, over = false, url = "", ac = null, raf = 0, best = 0, end = 0;
		if (!doc.getElementById("rck-css")) { var st = doc.createElement("style"); st.id = "rck-css"; st.textContent = CSS; doc.head.appendChild(st); }
		var box = doc.createElement("div"); box.className = "rck"; box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-label", "Check the recording");
		box.innerHTML = '<div class="rck-w"><div class="rck-h"><b>Check the recording (paused)</b><button type="button" data-r="close" title="Close, the recording stays paused (Esc)" aria-label="Close, stay paused">✕</button></div>' +
			'<div class="rck-v">' + (o.video ? "<video playsinline controls></video>" : "<audio controls></audio>") + '</div><div><span class="rck-l">Sound in the file</span><div class="rck-m"><i></i></div></div><ul></ul>' +
			'<div class="rck-b"><button type="button" class="go" data-r="go">● Go on recording</button><button type="button" data-r="last">↺ Last 10 seconds</button><button type="button" data-r="first">From the start</button><span class="sp"></span><button type="button" data-r="stop">■ Stop and keep it</button></div></div>';
		var v = box.querySelector("video,audio"), ul = box.querySelector("ul"), bar = box.querySelector(".rck-m i"), $ = function (r) { return box.querySelector('[data-r="' + r + '"]'); };
		function li(k, t) { var e = doc.createElement("li"); e.className = k; e.textContent = t; ul.appendChild(e); return e; }
		function fail(t) { v.hidden = true; $("last").disabled = $("first").disabled = true; ul.insertBefore(li("bad", t), ul.firstChild); }
		function seek(t) { return new Promise(function (r) { var tm = setTimeout(done, 2500); function done() { clearTimeout(tm); v.removeEventListener("seeked", done); r(); } v.addEventListener("seeked", done); v.currentTime = t; }); }
		function play(from) { return seek(from).then(function () { if (over) return; hear(); return v.play().catch(function () { /* the play button is there */ }); }); }
		/* the bar shows the sound of the file itself while it plays; a copy of the sound, so what you hear can't be lost by it */
		function hear() {
			if (ac || !v.captureStream) return;
			try {
				var s = v.captureStream(), at = s.getAudioTracks()[0]; if (!at) return; var AC = root.AudioContext || root.webkitAudioContext; ac = new AC(); if (ac.state === "suspended") ac.resume().catch(function () { /* stays empty */ });
				var an = ac.createAnalyser(), d = new Float32Array(2048); an.fftSize = 2048; ac.createMediaStreamSource(new root.MediaStream([at])).connect(an);
				(function f() { if (over) return; an.getFloatTimeDomainData(d); var m = 0; for (var i = 0; i < d.length; i++) m = Math.max(m, Math.abs(d[i])); if (m > best) best = m; bar.style.width = (m > 0 ? Math.max(0, Math.min(100, (20 * Math.log10(m) + 60) / 60 * 100)) : 0) + "%"; raf = root.requestAnimationFrame(f); })();
			} catch (e) { ac = null; }
		}
		function black() { try { var c = doc.createElement("canvas"); c.width = 48; c.height = 27; var g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(v, 0, 0, 48, 27); var d = g.getImageData(0, 0, 48, 27).data; for (var i = 0; i < d.length; i++) if (i % 4 < 3 && d[i] > 14) return false; return true; } catch (e) { return false; } }
		function close(how) {
			if (over) return; over = true; cur = null; root.removeEventListener("keydown", esc, true); root.cancelAnimationFrame(raf); v.pause(); v.removeAttribute("src"); v.load(); if (url) URL.revokeObjectURL(url); if (ac) ac.close(); box.remove();
			if (o.onClose) o.onClose();
			/* the screen must show the page without this window again before a picture is recorded */
			if (how === "go") setTimeout(o.onGo, 350); else if (how === "stop") o.onStop();
		}
		function esc(e) { if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); close(); } }
		root.addEventListener("keydown", esc, true);
		box.addEventListener("keydown", function (e) { if (!/^F\d/.test(e.key)) e.stopPropagation(); });
		box.addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; e.stopPropagation(); var r = b.dataset.r; if (r === "last") play(Math.max(start, end - 10)); else if (r === "first") play(start); else close(r); });
		o.host.appendChild(box); $("go").focus({ preventScroll: true });
		lines(o.heard).forEach(function (x) { li(x.k, x.t); });
		var start = 0;
		o.get().then(function (b) {
			if (over) return; if (!b || !b.size) throw new Error("early");
			url = URL.createObjectURL(b); return new Promise(function (r, j) { v.onloadedmetadata = r; v.onerror = function () { j(new Error("early")); }; v.src = url; });
		}).then(function () {
			if (over || !url) return; return seek(1e7).then(function () {   // a file without a length: jump to its end to learn it
				if (over) return; end = v.currentTime; if (!isFinite(end) || end > 9e6) end = 0; if (v.seekable.length) start = v.seekable.start(0); if (v.buffered.length && v.buffered.start(0) > start + 1 && o.part) start = v.buffered.start(0);
				var to = Math.min(end, o.ms / 1000), miss = o.ms / 1000 - end;
				if (o.video) { if (!v.videoWidth) li("bad", "Picture: there is none in the file"); else if (black()) li("none", "Picture: " + v.videoWidth + " × " + v.videoHeight + ", but it is all black"); else ul.insertBefore(li("ok", "Picture: " + v.videoWidth + " × " + v.videoHeight), ul.firstChild); }
				li("info", "Recorded so far: " + clock(o.ms / 1000) + (o.part ? ". This shows the end of it, up to " + clock(to) : ". You can play it up to " + clock(to)) + (miss > 0.7 ? ". The newest " + Math.max(1, Math.round(miss)) + " s are safe and follow when you go on." : "."));
				$("first").hidden = !!o.part || end <= 10; return play(Math.max(start, end - 10));
			});
		}).catch(function (e) { if (!over) fail(e && e.message === "early" ? "There is nothing to play yet: record for about 5 seconds, then check again." : "This can't be played yet: " + (e && e.message || e)); });
		return (cur = { close: function () { close(); }, go: function () { close("go"); }, el: box, media: v, end: function () { return end; }, best: function () { return best; } });
	}
	var api = { ring: ring, watch: watch, open: open, lines: lines, verdict: verdict, headLen: headLen, cutAt: cutAt };
	if (typeof module !== "undefined" && module.exports) module.exports = api; else root.MESRecCheck = api;
})(typeof window !== "undefined" ? window : globalThis);

/* MES Screen Recorder: screens / windows / tabs (getDisplayMedia), cameras and microphones (getUserMedia) on one picture. Video captures are drawn on a
 * canvas (the output, recorded with canvas.captureStream) at their boxes, which you drag / resize on the preview (an overlay of DOM boxes, so the handles
 * are never recorded). Ticks come from a Web Worker timer, so a hidden tab keeps drawing. Sound: every capture with sound goes through its own GainNode
 * into one MediaStreamDestination. MediaRecorder writes MP4 or WebM, into memory or straight into a chosen folder (File System Access). Nothing is uploaded.
 * Pure maths in lib.js (MESRec). */
(function () {
	"use strict";
	var R = window.MESRec, I = window.MESImg, $ = function (id) { return document.getElementById(id); };
	if (!R || !$("sr")) return;
	var KEY = "mes-screen-recorder:v1";
	var S = { size: "auto", layout: "pip", bg: "#111111", fmt: "mp4", q: "1", fps: "30", cd: "3", to: "mem", sys: true, clean: true, direct: true, part: false, reg: null, mic: "on", beep: true, kp: "std", kc: { rec: "r", pause: "p", shot: "s", stop: "", sec: "F3" }, mkey: true, mk2: 0 };
	try { var sv = JSON.parse(localStorage.getItem(KEY) || "{}"); for (var k in sv) if (k in S) S[k] = sv[k]; } catch (e) {}
	if (!S.mk2) { S.mkey = true; S.mk2 = 1; }   /* 2026-12-07: the media key is on by default (it works while OneNote etc. is in front) */
	function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} if (typeof pubKeys === "function") pubKeys(); }
	function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function fmtB(n) { return I && I.formatBytes ? I.formatBytes(n) : Math.round(n / 1048576) + " MB"; }
	function toast(msg, ms) { var t = document.createElement("div"); t.className = "tu-toast tu-toast--show"; t.textContent = msg; document.body.appendChild(t); setTimeout(function () { t.remove(); }, ms || 3600); }
	var caps = R.caps(navigator, window);
	var cv = $("sr-cv"), ctx = cv.getContext("2d"), W = 1920, H = 1080;
	var srcs = [], seq = 0, sel = -1, manual = false;
	var ac = null, dest = null;
	var rec = null, recInfo = null, timer = new R.Timer(), counting = false, results = [], usedNames = [];
	var dirHandle = null, pip = null;

	/* ---------- small IndexedDB for the chosen folder ---------- */
	function kv(mode, fn) { return new Promise(function (res, rej) { if (!window.indexedDB) return rej(new Error("no IndexedDB")); var r = indexedDB.open("mes-screen-recorder", 1); r.onupgradeneeded = function () { r.result.createObjectStore("kv"); }; r.onsuccess = function () { var db = r.result, t = db.transaction("kv", mode), out = fn(t.objectStore("kv")); t.oncomplete = function () { db.close(); res(out && out.result); }; t.onerror = function () { db.close(); rej(t.error); }; }; r.onerror = function () { rej(r.error); }; }); }
	kv("readonly", function (st) { return st.get("dir"); }).then(function (h) { if (h) { dirHandle = h; showDir(); } }).catch(function () {});

	/* ---------- what this browser can do ---------- */
	(function () {
		var t = [];
		if (!caps.rec) t.push("This browser cannot record (no MediaRecorder).");
		if (!caps.screen) { $("sr-add-screen").disabled = true; t.push(caps.mobile ? "Phones and tablets don't let web pages record the screen: you can record the camera and the microphone." : "This browser can't share the screen."); }
		else if (!caps.tabAudio) t.push("This browser records no tab or computer sound: add a microphone for your voice.");
		else if (!caps.systemAudio) t.push("Sound: share a tab and tick \"Also share tab audio\" to record its sound. Other apps' sound can only be recorded on Windows.");
		else t.push("Sound: share a screen and tick \"Also share system audio\", or a tab with \"Also share tab audio\".");
		if (!caps.cam) { $("sr-add-cam").disabled = $("sr-add-mic").disabled = true; }
		$("sr-caps").textContent = t.join(" ");
		if (caps.pip) $("sr-pop").hidden = false;
	})();

	/* ---------- options ---------- */
	function seg(id, key, after) {
		var box = $(id);
		function paint() { [].forEach.call(box.querySelectorAll("button"), function (b) { b.setAttribute("aria-pressed", String(b.dataset.v === String(S[key]))); }); }
		box.addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b || b.disabled) return; S[key] = b.dataset.v; save(); paint(); if (after) after(); });
		paint();
	}
	function fmtNote() {
		var p = R.pickType(S.fmt, true, function (t) { return window.MediaRecorder && MediaRecorder.isTypeSupported(t); });
		$("sr-fmt-n").textContent = !p ? "" : p.fallback ? "This browser can't record " + S.fmt.toUpperCase() + ": it will record " + p.ext.toUpperCase() + "." : "Records " + p.type.split(";")[0] + ".";
	}
	seg("sr-fmt", "fmt", fmtNote); seg("sr-q", "q"); seg("sr-fps", "fps", restartTick); seg("sr-cd", "cd");
	seg("sr-to", "to", showDir); fmtNote();
	$("sr-o-part").checked = !!S.part; $("sr-o-part").onchange = function () { S.part = this.checked; save(); };
	$("sr-o-sys").checked = !!S.sys; $("sr-o-clean").checked = !!S.clean; $("sr-o-direct").checked = !!S.direct;
	$("sr-o-sys").onchange = function () { S.sys = this.checked; save(); };
	$("sr-o-clean").onchange = function () { S.clean = this.checked; save(); };
	$("sr-o-direct").onchange = function () { S.direct = this.checked; save(); };
	R.LAYOUTS.forEach(function (l) { $("sr-layout").add(new Option(l[1], l[0])); });
	R.SIZES.forEach(function (l) { $("sr-size").add(new Option(l[1], l[0])); });
	$("sr-layout").value = S.layout; $("sr-size").value = S.size; $("sr-bg").value = S.bg;
	$("sr-layout").onchange = function () { S.layout = this.value; save(); manual = false; relayout(true); };
	$("sr-size").onchange = function () { if (rec) { this.value = S.size; toast("The size can't change while recording."); return; } S.size = this.value; save(); relayout(true); };
	$("sr-bg").oninput = function () { S.bg = this.value; save(); };
	function showDir() {
		$("sr-dirbox").hidden = S.to !== "dir";
		$("sr-dirname").textContent = dirHandle ? "Saving into “" + dirHandle.name + "”" : "No folder chosen yet";
		if (S.to === "dir" && !caps.folder) $("sr-to-n").textContent = "This browser can't write into a folder (Brave: turn on brave://flags/#file-system-access-api; Firefox and Safari can't), so recordings are kept here for you to download.";
	}
	$("sr-dirbtn").onclick = function () { pickDir().catch(function () {}); };
	function pickDir() {
		if (!caps.folder) { toast("This browser can't write into a folder."); return Promise.reject(new Error("no folder")); }
		return window.showDirectoryPicker({ id: "mes-screen-recorder", mode: "readwrite" }).then(function (h) { dirHandle = h; kv("readwrite", function (st) { st.put(h, "dir"); }).catch(function () {}); showDir(); return h; });
	}
	/* make sure we may write into the folder; must run inside the click */
	function readyDir() {
		if (S.to !== "dir" || !caps.folder) return Promise.resolve(null);
		if (!dirHandle) return pickDir().catch(function () { return null; });
		return dirHandle.queryPermission({ mode: "readwrite" }).then(function (p) { return p === "granted" ? p : dirHandle.requestPermission({ mode: "readwrite" }); })
			.then(function (p) { return p === "granted" ? dirHandle : null; }).catch(function () { return null; });
	}

	/* ---------- adding captures ---------- */
	function vidEl(stream) { var v = document.createElement("video"); v.muted = true; v.playsInline = true; v.autoplay = true; v.srcObject = stream; var p = v.play(); if (p && p.catch) p.catch(function () {}); return v; }
	function audioCtx() {
		if (!ac) { var C = window.AudioContext || window.webkitAudioContext; ac = new C({ latencyHint: "interactive" }); dest = ac.createMediaStreamDestination(); }
		if (ac.state === "suspended") ac.resume().catch(function () {});
		return ac;
	}
	/* the mixed sound track; if it ever ended, make a new destination and plug every capture into it again */
	function mixTrack() {
		audioCtx(); var t = dest.stream.getAudioTracks()[0];
		if (!t || t.readyState === "ended") { dest = ac.createMediaStreamDestination(); srcs.forEach(function (s) { if (s.gain) s.gain.connect(dest); }); t = dest.stream.getAudioTracks()[0]; }
		return t;
	}
	function hookAudio(s, track) {
		if (!track) return;
		audioCtx(); s.atrack = track;
		s.node = ac.createMediaStreamSource(new MediaStream([track])); s.gain = ac.createGain(); s.an = ac.createAnalyser(); s.an.fftSize = 1024;
		s.node.connect(s.gain); s.gain.connect(s.an); s.gain.connect(dest); setGain(s); hearSrc(s);
		track.addEventListener("ended", function () { if (s.kind === "mic") removeSrc(s.id); else { unhookAudio(s); renderList(); } });
	}
	function unhookAudio(s) { try { s.node.disconnect(); s.gain.disconnect(); } catch (e) {} s.node = s.gain = s.an = s.atrack = null; }
	function setGain(s) { if (s.gain) s.gain.gain.value = s.muted ? 0 : R.gain(s.vol); }
	function addSrc(s) {
		s.id = ++seq; s.vol = s.vol == null ? 100 : s.vol; s.hide = false; s.crop = null;
		srcs.push(s);
		if (s.vtrack) {
			s.video = vidEl(new MediaStream([s.vtrack]));
			s.video.addEventListener("loadedmetadata", function () { relayout(false, s); });
			s.video.addEventListener("resize", function () { if (!real(s.video)) return; var was = s.nat; s.nat = s.video.videoWidth + "x" + s.video.videoHeight; if (was === s.nat) return; relayout(!was || !manual, s); renderList(); paintPart(); if (rg && rg.s === s && rg.sw < 16) openCrop(s); });
			s.vtrack.addEventListener("ended", function () { removeSrc(s.id); });
		}
		relayout(false, s); renderList(); state(); ensureTick();
		return s;
	}
	$("sr-add-screen").onclick = function () {
		var o = { video: { frameRate: { ideal: +S.fps, max: 60 } }, audio: S.sys && caps.tabAudio ? { suppressLocalAudioPlayback: false, echoCancellation: false, noiseSuppression: false, autoGainControl: false } : false,
			systemAudio: S.sys ? "include" : "exclude", surfaceSwitching: "include", selfBrowserSurface: "exclude", monitorTypeSurfaces: "include" };
		if (S.sys) audioCtx();
		navigator.mediaDevices.getDisplayMedia(o).then(function (st) {
			var vt = st.getVideoTracks()[0], at = st.getAudioTracks()[0], set = vt && vt.getSettings ? vt.getSettings() : {};
			var surf = set.displaySurface, label = surf === "browser" ? "Tab" : surf === "window" ? "Window" : "Screen";
			if (vt && "contentHint" in vt) vt.contentHint = "detail";
			var s = addSrc({ kind: "screen", label: label + (vt && vt.label && !/^(screen|window):/.test(vt.label) ? ": " + vt.label : ""), stream: st, vtrack: vt });
			if (S.part) whenPicture(s, function () { applySaved(s); openCrop(s); });
			if (at) hookAudio(s, at); else if (S.sys && caps.tabAudio) toast(surf === "browser" ? "No sound: tick \"Also share tab audio\" in the share box next time." : caps.systemAudio ? "No sound: tick \"Also share system audio\" in the share box next time." : "Only tabs can share their sound on this computer.", 5200);
			renderList();
		}).catch(function (e) { if (e && e.name !== "NotAllowedError" && e.name !== "AbortError") toast("Could not share the screen: " + (e.message || e.name)); });
	};
	function camConstraints(id) { var v = { width: { ideal: 1280 }, height: { ideal: 720 } }; if (id) v.deviceId = { exact: id }; return { video: v, audio: false }; }
	function micConstraints(id) { var a = { echoCancellation: S.clean, noiseSuppression: S.clean, autoGainControl: S.clean }; if (id) a.deviceId = { exact: id }; return { audio: a, video: false }; }
	$("sr-add-cam").onclick = function () {
		navigator.mediaDevices.getUserMedia(camConstraints()).then(function (st) {
			var vt = st.getVideoTracks()[0];
			addSrc({ kind: "camera", label: "Camera", stream: st, vtrack: vt, shape: "circle", mirror: true, dev: vt.getSettings ? vt.getSettings().deviceId : "" });
			listDevices();
		}).catch(function (e) { toast("Could not use the camera: " + (e.name === "NotAllowedError" ? "permission was refused (allow the camera in the address bar)." : e.message || e.name), 5200); });
	};
	function addMic(id, main) {
		return navigator.mediaDevices.getUserMedia(micConstraints(id)).then(function (st) {
			var at = st.getAudioTracks()[0], n = srcs.filter(function (x) { return x.kind === "mic"; }).length;
			var s = addSrc({ kind: "mic", label: n ? "Microphone " + (n + 1) : "Microphone", stream: st, dev: at.getSettings ? at.getSettings().deviceId : "", main: !!main });
			hookAudio(s, at); listDevices(); renderList(); paintMic();
			if (rec) toast("Microphone added: it is in the recording from now.");
			return s;
		}).catch(function (e) { toast("Could not use the microphone: " + (e.name === "NotAllowedError" ? "permission was refused (allow the microphone in the address bar)." : e.message || e.name), 5200); paintMic(); throw e; });
	}
	$("sr-add-mic").onclick = function () { addMic(null, !mainMic()).catch(function () {}); };
	/* the main microphone: the "Microphone" box at the top (and in the pop-out). S.mic = "off", "on" (the default device) or a deviceId */
	function mainMic() { return srcs.find(function (x) { return x.kind === "mic" && x.main; }) || null; }
	function micWanted() { return S.mic !== "off" && caps.cam; }
	function micId() { return S.mic === "on" || S.mic === "off" ? null : S.mic; }
	function ensureMic() {
		if (!micWanted() || mainMic()) return Promise.resolve(mainMic());
		return addMic(micId(), true).catch(function () { return null; });
	}
	function setMic(v) {
		S.mic = v; save();
		var m = mainMic();
		if (v === "off") { if (m) removeSrc(m.id); paintMic(); return; }
		if (m) { var want = micId() || "default"; if (m.dev !== want) switchDevice(m, want); paintMic(); }
		else addMic(micId(), true).catch(function () {});
	}
	function micOpts() {
		var list = devices.filter(function (d) { return d.kind === "audioinput" && d.deviceId; }), m = mainMic(), cur = S.mic === "off" ? "off" : m && m.dev ? m.dev : S.mic;
		var o = [["off", "No microphone"]];
		if (!list.length || !list.some(function (d) { return d.deviceId === cur; })) o.push(["on", list.length ? "Default microphone" : "Microphone (allow it when asked)"]);
		list.forEach(function (d, i) { o.push([d.deviceId, d.label || "Microphone " + (i + 1)]); });
		if (cur !== "off" && !o.some(function (x) { return x[0] === cur; })) cur = "on";
		return { html: o.map(function (x) { return '<option value="' + esc(x[0]) + '"' + (x[0] === cur ? " selected" : "") + ">" + esc(x[1]) + "</option>"; }).join(""), sig: o.map(function (x) { return x[0] + x[1]; }).join("|") + "#" + cur };
	}
	function micNote() {
		var m = mainMic();
		if (!caps.cam) return ["This browser can't use a microphone.", true];
		if (S.mic === "off") return ["No microphone: your voice won't be recorded.", true];
		if (!m) return ["The microphone starts when you press Record (or choose it here now).", false];
		if (m.muted) return ["Muted in the list below.", true];
		return ["Speak: the bar should move. It is in the recording.", false];
	}
	function fillMicSel(sel) { var o = micOpts(); if (sel.__sig !== o.sig) { sel.innerHTML = o.html; sel.__sig = o.sig; } }
	function paintMic() {
		fillMicSel($("sr-mic")); var n = micNote(), e = $("sr-micnote"); e.textContent = n[0]; e.classList.toggle("is-warn", n[1]);
		if (pip) paintPip();
		state();
	}
	$("sr-mic").onchange = function () { setMic(this.value); };
	function meterDraw(c, an, buf) {
		var x = c.getContext("2d"), w = c.width, h = c.height, m = 0, pk = 0;
		if (an) { an.getFloatTimeDomainData(buf); var sum = 0; for (var i = 0; i < buf.length; i++) { sum += buf[i] * buf[i]; if (Math.abs(buf[i]) > pk) pk = Math.abs(buf[i]); } m = R.meter(Math.sqrt(sum / buf.length)); }
		x.clearRect(0, 0, w, h); x.fillStyle = "rgba(128,128,128,0.28)"; x.fillRect(0, 0, w, h);
		x.fillStyle = pk > 0.98 ? "#dc2626" : m > 0.85 ? "#eab308" : "#16a34a"; x.fillRect(0, 0, Math.round(w * m), h);
	}
	var devices = [];
	function listDevices() { if (!navigator.mediaDevices.enumerateDevices) return; navigator.mediaDevices.enumerateDevices().then(function (d) { devices = d; renderList(); paintMic(); }).catch(function () {}); }
	if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) navigator.mediaDevices.addEventListener("devicechange", listDevices);
	function switchDevice(s, id) {
		var c = s.kind === "camera" ? camConstraints(id) : micConstraints(id === "default" ? null : id);
		navigator.mediaDevices.getUserMedia(c).then(function (st) {
			s.stream.getTracks().forEach(function (t) { t.onended = null; t.stop(); });
			s.stream = st; s.dev = id;
			if (s.kind === "camera") { s.vtrack = st.getVideoTracks()[0]; s.video.srcObject = new MediaStream([s.vtrack]); s.video.play().catch(function () {}); s.vtrack.addEventListener("ended", function () { removeSrc(s.id); }); }
			else { unhookAudio(s); hookAudio(s, st.getAudioTracks()[0]); var a0 = s.atrack.getSettings ? s.atrack.getSettings().deviceId : ""; if (a0) s.dev = a0; if (rec) toast("Switched. The new microphone is in the recording from now."); }
			renderList(); paintMic();
		}).catch(function (e) { toast("Could not switch: " + (e.message || e.name)); renderList(); });
	}
	function removeSrc(id) {
		var i = srcs.findIndex(function (x) { return x.id === id; }); if (i < 0) return;
		var s = srcs[i]; srcs.splice(i, 1);
		unhookAudio(s);
		if (s.stream) s.stream.getTracks().forEach(function (t) { t.stop(); });
		if (s.video) s.video.srcObject = null;
		if (sel === i) sel = -1; else if (sel > i) sel--;
		if (recInfo && recInfo.direct && recInfo.direct === s.vtrack) stopRec();
		else if (rec && !srcs.length) stopRec();
		renderList(); state(); paintOv(); ensureTick();
		if (rg && rg.s === s) closeModals();
		if (s.kind === "mic") setTimeout(paintMic, 0);
	}

	/* ---------- layout ---------- */
	function vids() { return srcs.filter(function (s) { return s.vtrack; }); }
	/* Chrome sends a 2 x 2 placeholder frame first when a window (or a screen) is shared; the real size comes a moment later
	   (a "resize" event on the video). Anything that sizes the picture from the capture waits for a real size. */
	function real(v) { return !!(v && v.videoWidth >= 16 && v.videoHeight >= 16); }
	function natSize(s) { var ok = real(s.video), w = ok ? s.video.videoWidth : 1280, h = ok ? s.video.videoHeight : 720, c = R.cropPx(s.crop, w, h); return { w: c.w, h: c.h }; }
	function relayout(all, only) {
		var vs = vids(), first = vs.filter(function (s) { return s.kind === "screen"; })[0] || vs[0];
		if (!rec) { var o = R.outSize(S.size, first ? natSize(first) : null); if (o.w !== W || o.h !== H) { W = cv.width = o.w; H = cv.height = o.h; all = true; } }
		var L = R.layout(vs.map(function (s) { var n = natSize(s); return { kind: s.kind, w: n.w, h: n.h }; }), W, H, S.layout);
		vs.forEach(function (s, i) { if (all || !manual || !s.r || s === only) s.r = L[i]; });
		fitStage(); paintOv();
	}
	/* when a crop changes, keep the box's width and centre, change its height to the new shape */
	function reshape(s) { var n = natSize(s); if (!s.r) return; var cx = s.r.x + s.r.w / 2, cy = s.r.y + s.r.h / 2, h = s.r.w * n.h / n.w; s.r = { x: s.r.x, y: cy - h / 2, w: s.r.w, h: h, hide: s.r.hide }; if (s.kind === "camera" && s.shape === "circle") s.r.h = s.r.w; void cx; }

	/* ---------- drawing (worker ticks keep going in a hidden tab) ---------- */
	var tickW = null, tickOn = 0;
	function tick() { draw(); if (rec) tickRec(); if (rg) drawRg(); }
	function restartTick() { tickOn = 0; ensureTick(); }
	function ensureTick() {
		var want = vids().length || rec ? Math.round(1000 / (+S.fps || 30)) : 0;
		if (want === tickOn) return; tickOn = want;
		if (!tickW) {
			try { tickW = new Worker(URL.createObjectURL(new Blob(["var t=null;onmessage=function(e){clearInterval(t);t=null;if(e.data>0)t=setInterval(function(){postMessage(0)},e.data)}"], { type: "text/javascript" }))); tickW.onmessage = tick; }
			catch (e) { tickW = { iv: null, postMessage: function (ms) { clearInterval(this.iv); if (ms > 0) this.iv = setInterval(tick, ms); } }; }
		}
		tickW.postMessage(want);
		if (!want) draw();
	}
	function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
	function drawSrc(c, s) {
		var v = s.video, r = s.r; if (!r || r.hide || !real(v)) return;
		var cp = R.cropPx(s.crop, v.videoWidth, v.videoHeight), f = R.fit(cp.w, cp.h, r, s.kind === "camera" ? "cover" : "contain");
		c.save();
		if (s.kind === "camera" && vids().length === 1) {   // camera alone = a plain webcam video, no bubble
			c.beginPath(); c.rect(r.x, r.y, r.w, r.h); c.clip();
			if (s.mirror) { c.translate(f.x * 2 + f.w, 0); c.scale(-1, 1); }
		} else if (s.kind === "camera") {
			var rad = s.shape === "circle" ? Math.min(r.w, r.h) / 2 : s.shape === "round" ? Math.min(r.w, r.h) * 0.12 : 0;
			if (s.shape === "circle") { c.beginPath(); c.arc(r.x + r.w / 2, r.y + r.h / 2, rad, 0, Math.PI * 2); } else rr(c, r.x, r.y, r.w, r.h, rad);
			c.save(); c.shadowColor = "rgba(0,0,0,0.45)"; c.shadowBlur = Math.min(r.w, r.h) * 0.06; c.fillStyle = "#000"; c.fill(); c.restore();
			c.clip();
			if (s.mirror) { c.translate(f.x * 2 + f.w, 0); c.scale(-1, 1); }
		} else { c.beginPath(); c.rect(r.x, r.y, r.w, r.h); c.clip(); }
		c.drawImage(v, cp.x, cp.y, cp.w, cp.h, f.x, f.y, f.w, f.h);
		c.restore();
	}
	function draw() {
		ctx.fillStyle = S.bg; ctx.fillRect(0, 0, W, H);
		srcs.forEach(function (s) { drawSrc(ctx, s); });
		$("sr-empty").hidden = srcs.length > 0;
		if (pip) paintPip();
	}

	/* ---------- preview sizing + overlay boxes ---------- */
	function fitStage() {
		var st = $("sr-stage"), fill = $("sr-view").classList.contains("mes-pfill");
		var aw = st.clientWidth - 2, ah = fill ? Math.max(120, st.clientHeight - 2) : Math.min(window.innerHeight * 0.7, 900);
		var k = Math.min(aw / W, ah / H), w = Math.max(80, Math.floor(W * k)), h = Math.max(45, Math.floor(H * k));
		cv.style.width = w + "px"; cv.style.height = h + "px";
		paintOv();
	}
	if (window.ResizeObserver) new ResizeObserver(fitStage).observe($("sr-stage")); else window.addEventListener("resize", fitStage);
	function scale() { return cv.getBoundingClientRect().width / W || 1; }
	function paintOv() {
		var ov = $("sr-ov"), k = scale(), vs = vids(), html = "";
		vs.forEach(function (s, i) {
			if (!s.r || s.r.hide) return;
			var on = srcs.indexOf(s) === sel, r = s.r, round = s.kind === "camera" && s.shape === "circle" && vs.length > 1;
			html += '<div class="sr-box' + (on ? " is-on" : "") + (round ? " is-round" : "") + '" style="left:' + (r.x * k) + "px;top:" + (r.y * k) + "px;width:" + (r.w * k) + "px;height:" + (r.h * k) + 'px">' +
				(on ? '<i data-h="nw"></i><i data-h="ne"></i><i data-h="sw"></i><i data-h="se"></i><span class="sr-boxl">' + esc(s.label) + "</span>" : "") + "</div>";
			void i;
		});
		ov.innerHTML = html + '<div class="sr-guide" id="sr-gv" hidden></div><div class="sr-guide sr-gh" id="sr-gh" hidden></div>';
	}
	(function () {
		var wrap = $("sr-cvwrap"), drag = null;
		function pt(e) { var b = cv.getBoundingClientRect(); return { x: (e.clientX - b.left) * W / b.width, y: (e.clientY - b.top) * H / b.height }; }
		wrap.addEventListener("pointerdown", function (e) {
			if (e.button > 0) return;
			var p = pt(e), vs = vids(), rects = vs.map(function (s) { return s.r; }), cur = sel >= 0 ? srcs[sel] : null, h = null, i;
			if (cur && cur.r && cur.vtrack) h = R.handleAt(cur.r, p.x, p.y, 14 / scale());
			if (h) i = vs.indexOf(cur); else i = R.hit(rects, p.x, p.y);
			if (i < 0) { sel = -1; paintOv(); renderList(); return; }
			sel = srcs.indexOf(vs[i]); e.preventDefault();
			drag = { s: vs[i], h: h, p0: p, r0: vs[i].r, id: e.pointerId };
			try { wrap.setPointerCapture(e.pointerId); } catch (er) {}
			paintOv(); renderList();
		});
		wrap.addEventListener("pointermove", function (e) {
			if (!drag || e.pointerId !== drag.id) { if (!drag) { var p0 = pt(e), cur = sel >= 0 ? srcs[sel] : null; wrap.style.cursor = cur && cur.r && cur.vtrack && R.handleAt(cur.r, p0.x, p0.y, 14 / scale()) ? "nwse-resize" : R.hit(vids().map(function (s) { return s.r; }), p0.x, p0.y) >= 0 ? "move" : ""; } return; }
			var p = pt(e), dx = p.x - drag.p0.x, dy = p.y - drag.p0.y, s = drag.s, gv = $("sr-gv"), gh = $("sr-gh");
			if (drag.h) { s.r = R.resize(drag.r0, drag.h, dx, dy, { free: e.shiftKey && !(s.kind === "camera" && s.shape === "circle"), min: Math.min(W, H) * 0.06 }); gv.hidden = gh.hidden = true; }
			else {
				var m = R.move(drag.r0, dx, dy, W, H, 24), sn = e.altKey ? { r: m, lines: [] } : R.snap(m, W, H, Math.min(W, H) * 0.015);
				s.r = sn.r; var k = scale(); gv.hidden = gh.hidden = true;
				sn.lines.forEach(function (l) { var g = l[0] === "v" ? gv : gh; g.hidden = false; if (l[0] === "v") g.style.left = (l[1] * k) + "px"; else g.style.top = (l[1] * k) + "px"; });
			}
			manual = true; positionSel();
		});
		function end() { if (!drag) return; drag = null; var g1 = $("sr-gv"), g2 = $("sr-gh"); if (g1) g1.hidden = true; if (g2) g2.hidden = true; paintOv(); }
		wrap.addEventListener("pointerup", end); wrap.addEventListener("pointercancel", end);
		function positionSel() { var b = $("sr-ov").querySelector(".sr-box.is-on"), s = srcs[sel], k = scale(); if (!b || !s || !s.r) return paintOv(); b.style.left = s.r.x * k + "px"; b.style.top = s.r.y * k + "px"; b.style.width = s.r.w * k + "px"; b.style.height = s.r.h * k + "px"; }
	})();

	/* ---------- list of captures ---------- */
	var ICON = { screen: "🖥", camera: "📷", mic: "🎤" };
	function devOptions(s) {
		var kind = s.kind === "camera" ? "videoinput" : "audioinput", list = devices.filter(function (d) { return d.kind === kind && d.deviceId; });
		if (list.length < 2) return "";
		return '<label class="sr-dev">Device <select data-a="dev">' + list.map(function (d, i) { return '<option value="' + esc(d.deviceId) + '"' + (d.deviceId === s.dev ? " selected" : "") + ">" + esc(d.label || (kind === "videoinput" ? "Camera " : "Microphone ") + (i + 1)) + "</option>"; }).join("") + "</select></label>";
	}
	function renderList() {
		var ul = $("sr-list"); $("sr-none").hidden = srcs.length > 0;
		ul.innerHTML = srcs.map(function (s, i) {
			var v = !!s.vtrack, a = !!s.gain;
			return '<li class="sr-it' + (i === sel ? " is-on" : "") + '" data-id="' + s.id + '">' +
				'<div class="sr-ith"><span class="sr-ico" aria-hidden="true">' + ICON[s.kind] + '</span><b class="sr-name">' + esc(s.label) + "</b>" +
				(v ? '<span class="sr-dim">' + (real(s.video) ? natSize(s).w + " × " + natSize(s).h : "") + "</span>" : "") +
				'<span class="sr-sp"></span>' +
				(v ? '<button type="button" class="sr-mini" data-a="hide" aria-pressed="' + !(s.r && s.r.hide) + '" title="Show or hide on the picture">' + (s.r && s.r.hide ? "Hidden" : "Shown") + "</button>" : "") +
				(v ? '<button type="button" class="sr-mini" data-a="front" title="Bring to the front">Front</button><button type="button" class="sr-mini" data-a="back" title="Send to the back">Back</button>' : "") +
				(v ? '<button type="button" class="sr-mini" data-a="shot" title="Screenshot of this capture at full size">📸</button>' : "") +
				(s.kind === "screen" ? '<button type="button" class="sr-mini" data-a="crop" title="Record only a box of it">▭ ' + (s.crop && real(s.video) ? R.cropPx(s.crop, s.video.videoWidth, s.video.videoHeight).w + " × " + R.cropPx(s.crop, s.video.videoWidth, s.video.videoHeight).h : "Part of it") + "</button>" : "") +
				'<button type="button" class="sr-mini sr-del" data-a="del" title="Stop and remove">✕</button></div>' +
				'<div class="sr-itb">' +
				(s.kind === "camera" ? '<label class="sr-dev">Shape <select data-a="shape"><option value="circle"' + (s.shape === "circle" ? " selected" : "") + '>Round</option><option value="round"' + (s.shape === "round" ? " selected" : "") + '>Rounded box</option><option value="rect"' + (s.shape === "rect" ? " selected" : "") + '>Box</option></select></label><label class="sr-chk"><input type="checkbox" data-a="mirror"' + (s.mirror ? " checked" : "") + "> Mirror</label>" : "") +
				(s.kind !== "screen" ? devOptions(s) : "") +
				(a ? '<span class="sr-vol"><button type="button" class="sr-mini" data-a="mute" aria-pressed="' + !!s.muted + '">' + (s.muted ? "🔇 Muted" : "🔊") + '</button><input type="range" min="0" max="200" step="5" value="' + s.vol + '" data-a="vol" aria-label="Volume of ' + esc(s.label) + '"><b class="sr-volv">' + s.vol + '%</b><canvas class="sr-meter" width="160" height="10" aria-hidden="true"></canvas></span>' : (s.kind === "screen" ? '<span class="sr-dim">No sound from this one</span>' : "")) +
				"</div></li>";
		}).join("");
	}
	$("sr-list").addEventListener("click", function (e) {
		var b = e.target.closest("[data-a]"), li = e.target.closest(".sr-it"); if (!li) return;
		var s = srcs.find(function (x) { return x.id === +li.dataset.id; }); if (!s) return;
		if (!b) { sel = srcs.indexOf(s); paintOv(); renderList(); return; }
		var a = b.dataset.a, i = srcs.indexOf(s);
		if (a === "del") removeSrc(s.id);
		else if (a === "hide" && s.r) { s.r.hide = !s.r.hide; paintOv(); renderList(); }
		else if (a === "front" || a === "back") { srcs.splice(i, 1); if (a === "front") srcs.push(s); else srcs.unshift(s); sel = srcs.indexOf(s); paintOv(); renderList(); }
		else if (a === "mute") { s.muted = !s.muted; setGain(s); renderList(); }
		else if (a === "crop") openCrop(s);
		else if (a === "shot") shotOf(s);
	});
	$("sr-list").addEventListener("input", function (e) {
		var t = e.target, li = t.closest(".sr-it"); if (!li || t.dataset.a !== "vol") return;
		var s = srcs.find(function (x) { return x.id === +li.dataset.id; }); if (!s) return;
		s.vol = +t.value; setGain(s); li.querySelector(".sr-volv").textContent = s.vol + "%";
	});
	$("sr-list").addEventListener("change", function (e) {
		var t = e.target, li = t.closest(".sr-it"); if (!li) return;
		var s = srcs.find(function (x) { return x.id === +li.dataset.id; }); if (!s) return;
		if (t.dataset.a === "shape") { s.shape = t.value; if (s.r && s.shape === "circle") { var m = Math.min(s.r.w, s.r.h); s.r.w = s.r.h = m; } paintOv(); }
		else if (t.dataset.a === "mirror") s.mirror = t.checked;
		else if (t.dataset.a === "dev") { switchDevice(s, t.value); if (s.main) { S.mic = t.value; save(); } }
	});
	/* level meters (UI only, animation frames) */
	(function meters() {
		var buf = new Float32Array(1024);
		function f() {
			[].forEach.call($("sr-list").querySelectorAll(".sr-it"), function (li) {
				var s = srcs.find(function (x) { return x.id === +li.dataset.id; }), c = li.querySelector(".sr-meter"); if (!s || !s.an || !c) return;
				s.an.getFloatTimeDomainData(buf); var sum = 0, pk = 0; for (var i = 0; i < buf.length; i++) { sum += buf[i] * buf[i]; if (Math.abs(buf[i]) > pk) pk = Math.abs(buf[i]); }
				var m = R.meter(Math.sqrt(sum / buf.length)), x = c.getContext("2d"), w = c.width, h = c.height;
				x.clearRect(0, 0, w, h); x.fillStyle = "rgba(128,128,128,0.25)"; x.fillRect(0, 0, w, h);
				x.fillStyle = pk > 0.98 ? "#dc2626" : m > 0.85 ? "#eab308" : "#16a34a"; x.fillRect(0, 0, Math.round(w * m), h);
			});
			var mm = mainMic(); meterDraw($("sr-micmeter"), mm && !mm.muted ? mm.an : null, buf);
			requestAnimationFrame(f);
		}
		requestAnimationFrame(f);
	})();

	/* ---------- recording ---------- */
	function state() {
		var any = srcs.length > 0 || micWanted(), r = !!rec;
		$("sr-rec").disabled = !caps.rec || (!any && !r) || counting; $("sr-rec").textContent = r ? "■ Stop" : "● Record"; $("sr-rec").classList.toggle("is-on", r);
		$("sr-pause").disabled = !r; $("sr-pause").textContent = rec && rec.state === "paused" ? "▶ Resume" : "❚❚ Pause";
		$("sr-sec").disabled = $("sr-fsec").disabled = !secText(); $("sr-sec").textContent = "⚑ " + (secText() && (recInfo.sc || []).length ? "New section (now " + (recInfo.sc.length + 1) + ")" : "New section");
		$("sr-check").disabled = $("sr-fcheck").disabled = !r || !!chk; $("sr-stop").disabled = !r; $("sr-shot").disabled = !vids().length;
		$("sr-recdot").hidden = !r; $("sr-recdot").classList.toggle("is-paused", !!(rec && rec.state === "paused"));
		$("sr-view").classList.toggle("is-rec", r);
		var fr = $("sr-frec"); fr.disabled = $("sr-rec").disabled; fr.textContent = r ? "■ Stop" : "● Record"; fr.classList.toggle("is-on", r);
		$("sr-fpause").disabled = !r; $("sr-fpause").textContent = rec && rec.state === "paused" ? "▶" : "❚❚";
		if (!r) $("sr-ftime").textContent = "0:00";
		paintPart(); paintF();
		if (pip) paintPip();
		if (S.mkey || mAudio) mediaKey();
		document.documentElement.dataset.mesRec = r ? (rec.state === "paused" ? "paused" : "rec") : "";
	}
	/* keys from other apps: the MES Recorder Keys extension (global Ctrl+Shift+7/8/9) sends "mes-rec-cmd" events to this tab */
	window.addEventListener("mes-rec-cmd", function (e) {
		var c = e.detail;
		if (c === "pause") { if (rec) pauseRec(); }
		else if (c === "section") newSec();
		else if (c === "stop") { if (rec || counting) stopRec(); else if (!$("sr-rec").disabled) startRec(); }
		else if (c === "shot") { if (vids().length) shotAll(); }
		else if (c === "end") { if (rec || counting) stopRec(); }
	});
	pubKeys();
	var baseTitle = document.title;
	function tickRec() {
		var t = R.fmtTime(timer.elapsed(performance.now()));
		if ($("sr-time").textContent !== t) { $("sr-time").textContent = $("sr-ftime").textContent = t; document.title = (rec.state === "paused" ? "❚❚ " : "● ") + t + " · " + baseTitle; }
	}
	setInterval(function () { if (rec) tickRec(); }, 500);
	$("sr-rec").onclick = function () { if (rec) stopRec(); else startRec(); };
	$("sr-stop").onclick = function () { stopRec(); };
	$("sr-pause").onclick = pauseRec;
	/* a new section: a mark the Video Editor shows and splits at (pauses are only kept in the background). Works while paused too, without going on */
	var RL = window.MESNotesRecs;
	function newSec() {
		if (!rec || !recInfo || !recInfo.video) return;
		var t = Math.round(timer.elapsed(performance.now())), a = RL.pure.secAdd(recInfo.sc, t, ""); if (a) recInfo.sc = a.list;
		var n = (recInfo.sc || []).length + 1;
		state(); toast(a ? "Section " + n + " starts here (" + R.fmtTime(t) + ")." + (rec.state === "paused" ? " Still paused." : "") : "Section " + n + " already starts here.");
	}
	function secText() { return rec && recInfo && recInfo.video ? "Section " + ((recInfo.sc || []).length + 1) : ""; }
	$("sr-sec").onclick = $("sr-fsec").onclick = newSec;
	/* the last words and the last picture get in before a pause or a stop (R.tail); a Stop pressed meanwhile follows at once */
	var tailing = false, thenStop = false;
	function ending(fn) { tailing = true; thenStop = false; R.tail(recInfo && recInfo.pic, function () { tailing = false; fn(); if (thenStop) { thenStop = false; stopRec(); } }); }
	/* "Check" (rec-check/check.js): pause, play what is in the file so far with its sound, go on in the same file */
	var chk = null, ears = null;
	function hearSrc(s) { if (ears && s.gain) ears.add({ name: s.kind === "mic" ? "Microphone" + (s.main || !s.label ? "" : " (" + s.label + ")") : "Computer sound" + (s.label ? " (" + s.label + ")" : ""), node: s.gain }); }
	function checkRec() {
		if (!rec || tailing || chk) return;
		if (rec.state === "recording") { var r0 = rec; pauseRec(); return void setTimeout(function w() { if (rec !== r0) return; if (tailing) return void setTimeout(w, 40); if (rec.state === "paused") checkRec(); }, 40); }
		if (window.MESRecHost && MESRecHost.check) MESRecHost.check();
		var r = rec, i = recInfo, heard = ears ? ears.read() : [];
		if (!heard.some(function (x) { return /^Micro/.test(x.name); })) heard.push({ name: "Microphone", off: "not in the recording" });
		if (i.video && !heard.some(function (x) { return /^Comp/.test(x.name); })) heard.push({ name: "Computer sound", off: "not in the recording" });
		chk = window.MESRecCheck.open({
			host: document.fullscreenElement && document.fullscreenElement !== document.documentElement ? document.fullscreenElement : /fill|pfull/.test($("sr-view").className) ? $("sr-view") : $("sr"), video: i.video, ms: timer.elapsed(performance.now()), heard: heard, part: !!i.ring && timer.elapsed(performance.now()) > 40000,
			get: function () { return new Promise(function (res) { var t = setTimeout(res, 500); r.addEventListener("dataavailable", function () { clearTimeout(t); setTimeout(res, 0); }, { once: true }); try { r.requestData(); } catch (e) { /* what is there */ } }).then(function () { return i.ring ? i.ring.blob() : new Blob(i.chunks, { type: i.type.split(";")[0] }); }); },
			onClose: function () { chk = null; state(); }, onGo: function () { if (rec === r && r.state === "paused") pauseRec(); }, onStop: function () { stopRec(); }
		}); state();
	}
	$("sr-check").onclick = $("sr-fcheck").onclick = checkRec;
	function pauseRec() {
		if (!rec || tailing) return; if (chk) { chk.go(); return; }   // its sound must not get into the recording
		if (rec.state === "recording") return ending(function () {
			if (!rec || rec.state !== "recording") return; var now = performance.now();
			if (recInfo) (recInfo.pz = recInfo.pz || []).push(Math.round(timer.elapsed(now))); rec.pause(); timer.pause(now); tickRec(); state();
		});
		var r = rec, H = window.MESRecHost, go = function () { if (rec !== r || r.state !== "paused") return; r.resume(); R.head(recInfo && recInfo.pic); timer.resume(performance.now()); tickRec(); state(); };
		if (H && H.again) H.again().then(go); else go();   // the program: its window, shown for the check, goes out of the picture first
	}
	var cdLeft = 0, bctx = null;
	/* beeps go to the speakers only (not into the recording), and end before the recording starts */
	function beep(f, d) {
		if (!S.beep) return;
		try {
			if (!bctx) { var C = window.AudioContext || window.webkitAudioContext; bctx = new C(); }
			if (bctx.state === "suspended") bctx.resume().catch(function () {});
			var o = bctx.createOscillator(), g = bctx.createGain(), t = bctx.currentTime;
			o.frequency.value = f; o.type = "sine"; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
			o.connect(g); g.connect(bctx.destination); o.start(t); o.stop(t + d + 0.02);
		} catch (e) {}
	}
	function startRec() {
		if (rec || counting || (!srcs.length && !micWanted())) return;
		audioCtx();
		if (S.beep && !bctx) beep(10, 0.01);
		readyDir().then(function (dir) {
			if (S.to === "dir" && caps.folder && !dir) toast("No folder: the recording is kept here for you to download.");
			return ensureMic().then(function () { return dir; });
		}).then(function (dir) {
			if (!srcs.length) { toast("Nothing to record: add a screen, the camera or a microphone."); state(); return; }
			var n = +S.cd || 0, box = $("sr-count");
			var begin = function () { box.hidden = true; counting = false; cdLeft = 0; beep(1175, 0.22); if (pip) paintPip(); setTimeout(function () { go(dir); }, 260); };
			if (!n) { counting = true; state(); return begin(); }
			counting = true; state(); box.hidden = false;
			(function step() {
				if (!counting) { box.hidden = true; cdLeft = 0; if (pip) paintPip(); return; }
				if (n <= 0) return begin();
				cdLeft = n; box.textContent = n--; box.classList.remove("is-pop"); void box.offsetWidth; box.classList.add("is-pop"); beep(740, 0.09); if (pip) paintPip(); setTimeout(step, 1000);
			})();
		});
	}
	/* one screen recorded directly goes through R.steady, so resizing the shared window can't spoil the file; when no frame comes (or the
	   browser has no frame API) the canvas is recorded instead, which keeps its size too */
	function go(dir) {
		var vs = vids(), s = vs[0], pic;
		if (!(S.direct && vs.length === 1 && s.kind === "screen" && !s.crop && R.canSteady())) return go2(dir, null);
		try { pic = R.steady(s.vtrack, function () { return S.bg; }); } catch (e) { return go2(dir, null); }
		counting = true; state();   // Record can't be pressed twice while the first picture comes; Stop cancels
		pic.ready(1500).then(function (z) {
			if (!counting) { pic.stop(); return; }
			counting = false;
			var now = vids(), same = z && now.length === 1 && now[0] === s && !s.crop;   // a camera or a crop may have been added meanwhile
			if (!same) { pic.stop(); return go2(dir, null); }
			pic.hold(); pic.src = s.vtrack; pic.w = z.w; pic.h = z.h; go2(dir, pic);
		});
	}
	function go2(dir, pic) {
		if (!srcs.length) { if (pic) pic.stop(); counting = false; state(); return; }
		/* the mixed sound track is always in the recording, so a microphone added (or switched on) after Record still gets in */
		var vs = vids(), audio = !!audioCtx(), direct = pic ? pic.src : null;
		var tracks = [];
		if (vs.length) tracks.push(pic ? pic.track : cv.captureStream(+S.fps || 30).getVideoTracks()[0]);
		if (audio) tracks.push(mixTrack());
		if (!tracks.length) { toast("Nothing to record."); return; }
		var video = vs.length > 0, p = R.pickType(S.fmt, video, function (t) { return MediaRecorder.isTypeSupported(t); });
		var ow = pic ? pic.w : W, oh = pic ? pic.h : H;
		var opt = { audioBitsPerSecond: 160000, videoKeyFrameIntervalDuration: 2000 }; if (p) opt.mimeType = p.type; if (video) opt.videoBitsPerSecond = R.bitrate(ow, oh, +S.fps, +S.q);
		var stream = new MediaStream(tracks), r;
		try { r = new MediaRecorder(stream, opt); } catch (e) { try { r = new MediaRecorder(stream); } catch (e2) { if (pic) pic.stop(); toast("This browser could not start recording: " + (e2.message || e2.name)); return; } }
		var type = (r.mimeType || (p && p.type) || (video ? "video/webm" : "audio/webm")), ext = R.extOf(type);
		var what = !video ? "Voice recording" : vs.every(function (s) { return s.kind === "camera"; }) ? "Camera recording" : "Screen recording";
		var name = R.unique(R.fileName(what, new Date(), ext), usedNames); usedNames.push(name);
		recInfo = { name: name, type: type, chunks: [], size: 0, video: video, direct: direct, pic: pic, w: ow, h: oh, writer: null, fh: null, wq: Promise.resolve(), canvasTrack: vs.length && !direct ? tracks[0] : null };
		var start = function () {
			r.ondataavailable = function (e) {
				if (!e.data || !e.data.size) return; recInfo.size += e.data.size;
				if (recInfo.ring) recInfo.ring.push(e.data, performance.now());
				if (recInfo.writer) { var d = e.data, w = recInfo.writer; recInfo.wq = recInfo.wq.then(function () { return w.write(d); }).catch(function (er) { recInfo.werr = er; }); }
				else recInfo.chunks.push(e.data);
			};
			r.onstop = function () { finish(r, recInfo); };
			r.onerror = function (e) { toast("Recording error: " + (e.error && e.error.message || "unknown")); };
			ears = window.MESRecCheck.watch(); srcs.forEach(hearSrc);
			rec = r; r.start(1000); R.head(pic); timer.start(performance.now()); $("sr-time").textContent = "0:00"; state(); ensureTick();
		};
		if (dir) dir.getFileHandle(name, { create: true }).then(function (fh) { recInfo.fh = fh; return fh.createWritable(); }).then(function (w) { recInfo.writer = w; recInfo.dir = dir.name; recInfo.ring = window.MESRecCheck.ring(40000); start(); }, function (e) { toast("Could not write into the folder (" + (e.message || e.name) + "): keeping it here."); start(); });
		else start();
	}
	function stopRec() {
		if (counting) { counting = false; cdLeft = 0; state(); if (pip) paintPip(); return; }
		if (!rec) return; if (chk) chk.close();
		if (tailing) { thenStop = true; return; }
		if (rec.state === "recording") ending(stopNow); else stopNow();
	}
	function stopNow() {
		if (!rec) return;
		var r = rec; timer.stop(performance.now()); try { r.stop(); } catch (e) { finish(r, recInfo); }
	}
	function finish(r, info) {
		if (info.done) return; info.done = true; if (ears) { ears.stop(); ears = null; }
		if (rec === r) rec = null;
		if (info.canvasTrack) info.canvasTrack.stop();
		if (info.pic) info.pic.stop();
		document.title = baseTitle; state(); ensureTick();
		var dur = timer.acc;
		var out = { kind: info.video ? "video" : "audio", name: info.name, type: info.type, dur: dur, w: info.w, h: info.h, dir: null };
		var p = info.writer ? info.wq.then(function () { return info.writer.close(); }).then(function () { out.dir = info.dir; out.fh = info.fh; return info.fh.getFile(); })
			: Promise.resolve(new File(info.chunks, info.name, { type: info.type.split(";")[0] }));
		p = p.then(function (file) { return /mp4/.test(info.type) ? fixMp4(file, info, out) : file; });
		/* the sections go into the file itself, so they stay with it (recs.js markBox) */
		if (info.video) p = p.then(function (file) {
			var m = { file: info.name, type: info.type, pz: info.pz || [], sc: info.sc || [], ms: dur }; if (!RL.pure.info(m)) return file;
			if (!info.fh) return new File([RL.marked(file, m)], info.name, { type: file.type });
			return RL.markFile(info.fh, m, file.size).then(function () { return info.fh.getFile(); }).catch(function () { return file; });
		});
		p.then(function (file) { out.file = file; out.size = file.size; if (info.video) RL.saveInfo(file.size, { pz: info.pz || [], sc: info.sc || [], ms: dur }, "record"); addResult(out); toast(out.dir ? "Saved “" + info.name + "” in " + out.dir + "." : "Recording ready below: " + fmtB(file.size) + "."); })
			.catch(function (e) { toast("Could not finish the file: " + (e.message || e.name)); if (info.chunks.length) { out.file = new File(info.chunks, info.name, { type: info.type.split(";")[0] }); out.size = out.file.size; addResult(out); } });
	}
	// Chrome's MediaRecorder writes fragmented MP4 (no length in the header, frames in small pieces): many players and
	// editors then show the wrong length or can't seek. Rewrite it as a normal MP4 (same frames, no re-encoding).
	function loadFix() { return window.MESMp4Fix ? Promise.resolve() : new Promise(function (res, rej) { var s = document.createElement("script"); s.src = "/main_js/mp4-fix.js?v=2"; s.onload = res; s.onerror = rej; document.head.appendChild(s); }); }
	function fixMp4(file, info, out) {
		var last = 0;
		return loadFix().then(function () { return MESMp4Fix.isFragmented(file); }).then(function (frag) {
			if (!frag) return file;
			toast("Finishing the MP4 so every player sees its length...");
			var prog = function (f) { var pc = Math.round(f * 100); if (pc >= last + 20) { last = pc; toast("Finishing the MP4... " + pc + "%"); } };
			if (info.fh) return info.fh.createWritable().then(function (w) {
				return MESMp4Fix.fix(file, { writable: w, onProgress: prog }).then(function () { return w.close(); }, function (e) { return w.abort().then(function () { throw e; }); });
			}).then(function () { return info.fh.getFile(); });
			return MESMp4Fix.fix(file, { onProgress: prog }).then(function (b) { return new File([b], info.name, { type: info.type.split(";")[0] }); });
		}).catch(function (e) { if (window.console) console.warn("[screen recorder] MP4 fix", e); toast("Kept the file as recorded (" + (e.message || e) + ")."); return file; });
	}
	window.addEventListener("beforeunload", function (e) { if (rec || results.some(function (x) { return !x.dir && !x.saved; })) { e.preventDefault(); e.returnValue = ""; } });

	/* Esc closes a dialog first (and not the Fill window behind it) */
	window.addEventListener("keydown", function (e) { if (e.key === "Escape" && (!$("sr-shotm").hidden || !$("sr-cropm").hidden)) { e.preventDefault(); e.stopPropagation(); closeModals(); } }, true);
	/* keys */
	/* ---------- keyboard shortcuts: presets "mes" (F4 pause / resume, F3 new section, nothing else), "std", "custom" (S.kc), "off" ---------- */
	var KACT = [["rec", "Start / stop recording"], ["pause", "Pause / resume"], ["sec", "New section"], ["shot", "Screenshot"], ["stop", "Stop recording"]];
	if (S.kc.sec == null) S.kc.sec = Object.keys(S.kc).some(function (a) { return S.kc[a] === "F3"; }) ? "" : "F3";   // own keys saved before sections existed
	/* the record keys, on <html> for the MES Recorder Keys extension, which passes them on from other tabs while recording */
	function pubKeys() { var C = { rec: "stop", pause: "pause", sec: "section", shot: "shot", stop: "end" }, m = keymap(); document.documentElement.dataset.mesRecKeys = JSON.stringify(Object.keys(m).filter(function (a) { return m[a] && C[a]; }).map(function (a) { return { k: m[a], c: C[a] }; })); }
	function keymap() { return S.kp === "mes" ? { pause: "F4", sec: "F3" } : S.kp === "off" ? {} : S.kp === "custom" ? S.kc : { rec: "r", pause: "p", shot: "s", sec: "F3" }; }
	function keyName(e) {
		var k = e.key; if (!k || /^(Control|Shift|Alt|Meta|OS|Dead|Unidentified)$/.test(k)) return "";
		if (k === " ") k = "Space"; else if (k.length === 1) k = k.toLowerCase();
		return (e.ctrlKey ? "Ctrl+" : "") + (e.altKey ? "Alt+" : "") + (e.metaKey ? "Cmd+" : "") + (e.shiftKey && k.length > 1 ? "Shift+" : "") + k;
	}
	/* on a Mac the page names Mac keys; ticked, the names printed on a PC (Windows) keyboard plugged into it (S.pckb) */
	var MAC = /Mac/.test(navigator.platform || "");
	function keyMode() { return !MAC ? "" : S.pckb ? "pc" : "mac"; }
	function keyLabel(k) { return !k ? "none" : R.keyName(k, keyMode()); }
	function keyNames() {
		if (!MAC) return; var box = $("sr-kp").closest(".sr-keys"), w = S.pckb ? "Windows" : "Cmd";
		box.querySelectorAll("kbd").forEach(function (el) { if (/^(Ctrl|Cmd|Windows)$/.test(el.textContent)) el.textContent = w; });
		box.querySelectorAll("[data-nomac]").forEach(function (el) { el.hidden = true; });
		$("sr-pckl").hidden = false; $("sr-o-pckb").checked = !!S.pckb;
	}
	$("sr-o-pckb").onchange = function () { S.pckb = this.checked; save(); keyNames(); paintKeys(); };
	function doAct(a) {
		if (a === "rec") { if (rec) stopRec(); else if (counting) stopRec(); else startRec(); }
		else if (a === "pause") { if (rec) pauseRec(); }
		else if (a === "sec") newSec();
		else if (a === "check") checkRec();
		else if (a === "shot") { if (vids().length) shotAll(); }
		else if (a === "stop") stopRec();
	}
	var kwait = null;
	function onKey(e) {
		if (kwait) {
			e.preventDefault(); e.stopPropagation();
			if (e.key !== "Escape") { var nm = keyName(e); if (!nm) return; KACT.forEach(function (x) { if (S.kc[x[0]] === nm) S.kc[x[0]] = ""; }); S.kc[kwait] = nm; save(); }
			kwait = null; paintKeys(); return;
		}
		var t = e.target, typing = t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable);
		if (!$("sr-shotm").hidden || !$("sr-cropm").hidden) { if (e.key === "Escape") closeModals(); return; }
		var nm = keyName(e); if (!nm) return;
		var plain = nm.length === 1 || nm === "Space" || nm === "Backspace" || nm === "Delete";
		if (typing && plain) return;
		var map = keymap(), hit = null; KACT.forEach(function (x) { if (map[x[0]] && map[x[0]] === nm) hit = x[0]; });
		if (hit) { e.preventDefault(); e.stopPropagation(); doAct(hit); return; }
		if (!typing && (S.kp === "std" || S.kp === "custom") && (nm === "Delete" || nm === "Backspace") && sel >= 0 && srcs[sel] && srcs[sel].r) { e.preventDefault(); srcs[sel].r.hide = true; paintOv(); renderList(); }
	}
	document.addEventListener("keydown", onKey);
	function paintKeys() {
		var map = keymap(), ed = $("sr-kedit");
		ed.innerHTML = S.kp !== "custom" ? "" : KACT.map(function (x) { return '<span class="sr-krow">' + x[1] + ' <button type="button" class="sr-kbtn' + (kwait === x[0] ? " is-wait" : "") + '" data-k="' + x[0] + '" title="Click, then press the key you want (Esc = cancel)">' + (kwait === x[0] ? "Press a key…" : esc(keyLabel(S.kc[x[0]]))) + '</button>' + (S.kc[x[0]] ? '<button type="button" class="sr-mini" data-kc="' + x[0] + '" title="No key for this">✕</button>' : "") + "</span>"; }).join("");
		var t = KACT.filter(function (x) { return map[x[0]]; }).map(function (x) { return keyLabel(map[x[0]]) + " " + x[1].toLowerCase(); });
		$("sr-kbd").textContent = t.length ? "Keys: " + t.join(" · ") : "Keyboard shortcuts are off";
		if (pip) paintPip();
	}
	seg("sr-kp", "kp", function () { kwait = null; paintKeys(); });
	$("sr-kedit").addEventListener("click", function (e) {
		var b = e.target.closest("[data-k]"), c = e.target.closest("[data-kc]");
		if (b) { kwait = kwait === b.dataset.k ? null : b.dataset.k; paintKeys(); }
		else if (c) { S.kc[c.dataset.kc] = ""; save(); paintKeys(); }
	});
	keyNames(); paintKeys();
	/* the ▶❚❚ media key: works from other apps while this tab holds the browser's media session (a silent sound plays while recording) */
	var mAudio = null;
	function silentWav() { var n = 8000, b = new ArrayBuffer(44 + n * 2), v = new DataView(b), w = function (o, s) { for (var i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); }; w(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); w(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 16000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, n * 2, true); for (var i = 0; i < n; i++) v.setInt16(44 + i * 2, (i % 2) ? 1 : -1, true); return URL.createObjectURL(new Blob([b], { type: "audio/wav" })); }
	function mediaKey() {
		var ms = navigator.mediaSession, on = S.mkey && !!rec && !!ms;
		if (!ms) return;
		if (on) {
			if (!mAudio) { mAudio = new Audio(silentWav()); mAudio.loop = true; mAudio.volume = 0.01; }
			if (mAudio.paused) mAudio.play().catch(function () {});
			try { ms.metadata = new MediaMetadata({ title: "MES Screen Recorder", artist: rec.state === "paused" ? "Paused: press ▶❚❚ to resume" : "Recording: press ▶❚❚ to pause" }); } catch (e) {}
			var tog = function () { if (rec) pauseRec(); };
			["play", "pause"].forEach(function (a) { try { ms.setActionHandler(a, tog); } catch (e) {} });
			try { ms.setActionHandler("stop", function () { if (rec) stopRec(); }); } catch (e) {}
			try { ms.playbackState = "playing"; } catch (e) {}
		} else {
			if (mAudio && !mAudio.paused) mAudio.pause();
			["play", "pause", "stop"].forEach(function (a) { try { ms.setActionHandler(a, null); } catch (e) {} });
		}
	}
	$("sr-o-mkey").checked = !!S.mkey; $("sr-o-mkey").onchange = function () { S.mkey = this.checked; save(); mediaKey(); };
	$("sr-o-beep").checked = !!S.beep; $("sr-o-beep").onchange = function () { S.beep = this.checked; save(); };

	/* ---------- results ---------- */
	function addResult(o) {
		o.id = ++seq; o.url = URL.createObjectURL(o.file); results.unshift(o); renderResults();
	}
	function renderResults() {
		$("sr-out").hidden = !results.length;
		$("sr-res").innerHTML = results.map(function (o) {
			var media = o.kind === "video" ? '<video src="' + o.url + '" controls preload="metadata" playsinline></video>' : o.kind === "audio" ? '<audio src="' + o.url + '" controls preload="metadata"></audio>' : '<img src="' + o.url + '" alt="Screenshot">';
			var info = [o.kind === "shot" ? o.w + " × " + o.h : (o.kind === "video" ? o.w + " × " + o.h + " · " : "") + R.fmtTime(o.dur), fmtB(o.size)];
			return '<li class="sr-r sr-r--' + o.kind + '" data-id="' + o.id + '"><div class="sr-rm">' + media + '</div><div class="sr-ri"><b class="sr-rn">' + esc(o.name) + '</b><span class="sr-dim">' + esc(info.join(" · ")) + (o.dir ? " · saved in “" + esc(o.dir) + "”" : o.saved ? " · downloaded" : "") + "</span>" +
				'<div class="sr-ra">' + (o.dir ? "" : '<button type="button" class="tu-btn tu-btn--primary" data-a="dl">⬇ Download</button>') +
				(o.kind === "shot" ? '<button type="button" class="tu-btn" data-a="copy">Copy</button><button type="button" class="tu-btn" data-a="open">Open / crop</button><button type="button" class="tu-btn" data-a="photo">Edit in Photo Editor</button>'
					: (o.kind === "video" ? '<button type="button" class="tu-btn" data-a="video">Open in Video Editor</button>' : "") + '<button type="button" class="tu-btn" data-a="audio">Open in Audio Editor</button>' + (o.kind === "video" && /webm/.test(o.type) ? '<a class="tu-btn tu-btn--ghost" href="/convert-video" target="_blank" rel="noopener">Make it MP4</a>' : "")) +
				'<button type="button" class="tu-btn tu-btn--ghost" data-a="del">Remove</button></div></div></li>';
		}).join("");
		if (window.MESPlayer) $("sr-res").querySelectorAll("video").forEach(function (v) { window.MESPlayer.add(v, { host: v.closest(".sr-r") }); });
	}
	function download(file, name) { var a = document.createElement("a"), u = URL.createObjectURL(file); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 60000); }
	function handTo(page, o) {
		if (!I || !I.handoffSend) { toast("Download it, then open it in the editor."); return; }
		I.handoffSend(page, [{ blob: o.file, name: o.name, type: o.file.type }], function (url) { toast("Your browser blocked the new tab: allow pop-ups, or open " + url); }).catch(function (e) { toast("Could not hand it over: " + (e.message || e)); });
	}
	$("sr-res").addEventListener("click", function (e) {
		var b = e.target.closest("[data-a]"), li = e.target.closest(".sr-r"); if (!b || !li) return;
		var o = results.find(function (x) { return x.id === +li.dataset.id; }); if (!o) return;
		var a = b.dataset.a;
		if (a === "dl") { download(o.file, o.name); o.saved = true; renderResults(); }
		else if (a === "video") handTo("/video", o);
		else if (a === "audio") handTo("/audio", o);
		else if (a === "photo") handTo("/photo", o);
		else if (a === "copy") copyPng(o.file);
		else if (a === "open") { var im = new Image(); im.onload = function () { var c = document.createElement("canvas"); c.width = im.naturalWidth; c.height = im.naturalHeight; c.getContext("2d").drawImage(im, 0, 0); openShot(c, o); }; im.src = o.url; }
		else if (a === "del") { if (!o.dir && !o.saved && o.kind !== "shot" && !confirm("Remove “" + o.name + "”? It was not downloaded.")) return; URL.revokeObjectURL(o.url); results.splice(results.indexOf(o), 1); renderResults(); }
	});

	/* ---------- screenshots ---------- */
	function copyPng(blobOrCanvas) {
		if (!navigator.clipboard || !window.ClipboardItem) { toast("This browser can't copy pictures: use Save PNG."); return; }
		var p = blobOrCanvas instanceof Blob ? Promise.resolve(blobOrCanvas) : new Promise(function (res) { blobOrCanvas.toBlob(res, "image/png"); });
		navigator.clipboard.write([new ClipboardItem({ "image/png": p })]).then(function () { toast("Copied. Paste it anywhere with " + R.keyName(MAC ? "Cmd+V" : "Ctrl+V", keyMode()) + "."); }, function (e) { toast("Could not copy: " + (e.message || e.name)); });
	}
	function shotAll() { draw(); var c = document.createElement("canvas"); c.width = W; c.height = H; c.getContext("2d").drawImage(cv, 0, 0); openShot(c); }
	function shotOf(s) {
		var v = s.video; if (!real(v)) return;
		var cp = R.cropPx(s.crop, v.videoWidth, v.videoHeight), c = document.createElement("canvas"); c.width = cp.w; c.height = cp.h;
		var x = c.getContext("2d"); if (s.kind === "camera" && s.mirror) { x.translate(cp.w, 0); x.scale(-1, 1); } x.drawImage(v, cp.x, cp.y, cp.w, cp.h, 0, 0, cp.w, cp.h); openShot(c);
	}
	$("sr-shot").onclick = shotAll;
	var shot = null;
	function openShot(c, existing) {
		shot = { c: c, box: null, res: existing || null };
		var sc = $("sr-shotcv"); sc.width = c.width; sc.height = c.height; sc.getContext("2d").drawImage(c, 0, 0);
		$("sr-shotbox").hidden = true; $("sr-shotcrop").disabled = true; $("sr-shotsize").textContent = c.width + " × " + c.height + " px";
		$("sr-shotm").hidden = false; document.documentElement.classList.add("sr-modal-on");
		if (!existing) keepShot();
	}
	function shotName() { return R.unique(R.fileName("Screenshot", new Date(), "png"), usedNames); }
	function keepShot() {
		var c = shot.c, s = shot;
		c.toBlob(function (b) {
			if (!b) return;
			if (s.res) { URL.revokeObjectURL(s.res.url); s.res.file = new File([b], s.res.name, { type: "image/png" }); s.res.size = b.size; s.res.url = URL.createObjectURL(b); s.res.w = c.width; s.res.h = c.height; s.res.saved = false; s.res.dir = null; renderResults(); saveShotToDir(s.res); return; }
			var name = shotName(); usedNames.push(name);
			var o = { kind: "shot", name: name, type: "image/png", file: new File([b], name, { type: "image/png" }), size: b.size, w: c.width, h: c.height };
			addResult(o); s.res = o; saveShotToDir(o);
		}, "image/png");
	}
	function saveShotToDir(o) {
		if (S.to !== "dir" || !dirHandle || !caps.folder) return;
		dirHandle.queryPermission({ mode: "readwrite" }).then(function (p) {
			if (p !== "granted") return;
			return dirHandle.getFileHandle(o.name, { create: true }).then(function (fh) { return fh.createWritable(); }).then(function (w) { return w.write(o.file).then(function () { return w.close(); }); }).then(function () { o.dir = dirHandle.name; renderResults(); });
		}).catch(function () {});
	}
	function boxDrag(wrapId, boxId, getC, setC, onChange) {
		var wrap = $(wrapId), box = $(boxId), d = null;
		function fr(e) { var b = wrap.querySelector("canvas").getBoundingClientRect(); return { x: R.clamp((e.clientX - b.left) / b.width, 0, 1), y: R.clamp((e.clientY - b.top) / b.height, 0, 1) }; }
		wrap.addEventListener("pointerdown", function (e) {
			if (e.button > 0) return; e.preventDefault(); var p = fr(e), c = getC(), h = e.target.dataset && e.target.dataset.h;
			if (h && c) d = { m: h, p: p, c: c }; else if (c && e.target === box) d = { m: "move", p: p, c: c }; else d = { m: "new", p: p };
			try { wrap.setPointerCapture(e.pointerId); } catch (er) {}
		});
		wrap.addEventListener("pointermove", function (e) {
			if (!d) return; var p = fr(e);
			if (d.m === "new") setC(R.cropFromDrag(d.p.x, d.p.y, p.x, p.y, 0.005)); else setC(R.cropEdit(d.c, d.m, p.x - d.p.x, p.y - d.p.y));
			paint();
		});
		function up() { if (d) { d = null; onChange(); } }
		wrap.addEventListener("pointerup", up); wrap.addEventListener("pointercancel", up);
		function paint() { var c = getC(); box.hidden = !c; if (!c) return; box.style.left = c.x * 100 + "%"; box.style.top = c.y * 100 + "%"; box.style.width = c.w * 100 + "%"; box.style.height = c.h * 100 + "%"; onChange(true); }
		return paint;
	}
	var paintShotBox = boxDrag("sr-shotwrap", "sr-shotbox", function () { return shot && shot.box; }, function (c) { if (shot) shot.box = c; }, function () {
		var b = shot && shot.box; $("sr-shotcrop").disabled = !b;
		$("sr-shotsize").textContent = b ? Math.round(b.w * shot.c.width) + " × " + Math.round(b.h * shot.c.height) + " px selected" : shot ? shot.c.width + " × " + shot.c.height + " px" : "";
	});
	$("sr-shotcrop").onclick = function () {
		if (!shot || !shot.box) return; var px = R.cropPx(shot.box, shot.c.width, shot.c.height), c = document.createElement("canvas"); c.width = px.w; c.height = px.h;
		c.getContext("2d").drawImage(shot.c, px.x, px.y, px.w, px.h, 0, 0, px.w, px.h); var res = shot.res; openShot(c, res); keepShot(); paintShotBox();
	};
	$("sr-shotcopy").onclick = function () { if (shot) copyPng(shot.c); };
	$("sr-shotsave").onclick = function () { if (!shot || !shot.res) return; download(shot.res.file, shot.res.name); shot.res.saved = true; renderResults(); };
	$("sr-shotedit").onclick = function () { if (shot && shot.res) handTo("/photo", shot.res); };

	/* ---------- part of the screen (region editor) ----------
	 * A live picture of the capture with a box on it (8 handles, drag inside = move, drag outside = new box). Presets keep their shape. The box is
	 * stored as the capture's crop (fractions), so drawing / layout / screenshots all use it. While recording it can still be moved / resized
	 * (same shape: the video size can't change), and every change shows in the recording at once. */
	var rg = null;
	function screens() { return srcs.filter(function (x) { return x.kind === "screen" && x.vtrack; }); }
	function partTarget() { var c = sel >= 0 ? srcs[sel] : null; return c && c.kind === "screen" && c.vtrack ? c : screens()[0]; }
	function whenPicture(s, fn) { var n = 0; (function w() { if (real(s.video)) return fn(); if (++n < 100 && srcs.indexOf(s) >= 0) setTimeout(w, 100); })(); }
	/* the last box chosen, used again on the next screen */
	function applySaved(s) {
		var v = s.video, r = R.regionFor(S.reg, v.videoWidth, v.videoHeight); if (!r) return;
		s.crop = R.regionToCrop(r, v.videoWidth, v.videoHeight); s.rgp = S.reg.p; reshape(s); relayout(!manual); renderList();
	}
	function paintPart() {
		var t = partTarget(), b = $("sr-partbtn"), f = $("sr-fpart");
		b.hidden = f.hidden = !t;
		if (!t) return;
		var c = t.crop && real(t.video) ? R.cropPx(t.crop, t.video.videoWidth, t.video.videoHeight) : null;
		b.textContent = c ? "▭ Part: " + c.w + " × " + c.h : "▭ Part of the screen"; b.classList.toggle("is-on", !!c);
		f.textContent = c ? "▭ " + c.w + " × " + c.h : "▭ Part";
	}
	$("sr-partbtn").onclick = function () { var t = partTarget(); if (t) openCrop(t); };
	$("sr-fpart").onclick = $("sr-partbtn").onclick;
	(function presets() {
		$("sr-rgp").innerHTML = R.REGIONS.map(function (p) { return '<button type="button" data-v="' + p.id + '" aria-pressed="false" title="' + (p.w ? p.w + " × " + p.h + " screen pixels" : p.id === "full" ? "Record the whole capture" : "Any size: drag the box") + '">' + esc(p.label) + "</button>"; }).join("");
	})();
	function openCrop(s) {
		var v = s.video; if (!real(v)) { toast("Wait until the capture shows a picture."); return; }
		var sw = v.videoWidth, sh = v.videoHeight, r, p;
		if (s.crop) { r = R.cropToRegion(s.crop, sw, sh); p = s.rgp || R.regionMatch(r, sw, sh); }
		else {
			p = S.reg && S.reg.p && S.reg.p !== "full" ? S.reg.p : "1080";
			r = R.regionFor(S.reg, sw, sh); var pp = R.region(p);
			if (!r) r = pp && pp.w ? R.presetRect(sw, sh, pp.w, pp.h) : R.presetRect(sw, sh, Math.round(sw * 0.6), Math.round(sh * 0.6));
		}
		rg = { s: s, sw: sw, sh: sh, r: r, p: p, at: (S.reg && S.reg.at) || "own", old: s.crop };
		sizeRgCanvas(); drawRg();
		var m = $("sr-cropm"), fe = document.fullscreenElement || document.webkitFullscreenElement;
		if (fe && !fe.contains(m)) { m.__home = m.parentNode; fe.appendChild(m); }   // a dialog outside the full-screen element would not show
		m.hidden = false; document.documentElement.classList.add("sr-modal-on");
		$("sr-rgp").classList.toggle("is-rec", !!rec);
		$("sr-rgnote").textContent = rec ? "Recording: moves and resizes show in the video at once. The shape stays the same while recording (the video size can't change)." :
			"This preview is live. Your browser can't draw the box on your real screen, so keep this window where you can see it and move your other windows into the box.";
		$("sr-cropok").textContent = rec ? "Done" : "Use this part";
		paintRg();
	}
	function sizeRgCanvas() { var c = $("sr-cropcv"), k = Math.min(1, 1600 / rg.sw, 1000 / rg.sh); c.width = Math.max(2, Math.round(rg.sw * k)); c.height = Math.max(2, Math.round(rg.sh * k)); }
	function drawRg() {
		if (!rg) return; var v = rg.s.video; if (!real(v)) return;
		if (v.videoWidth !== rg.sw || v.videoHeight !== rg.sh) {   // the shared window changed size: keep the box inside
			var kx = v.videoWidth / rg.sw, ky = v.videoHeight / rg.sh; rg.sw = v.videoWidth; rg.sh = v.videoHeight;
			rg.r = R.regionEdit({ x: rg.r.x * kx, y: rg.r.y * ky, w: Math.min(rg.r.w, rg.sw), h: Math.min(rg.r.h, rg.sh) }, "move", 0, 0, rg.sw, rg.sh);
			sizeRgCanvas(); paintRg();
		}
		var c = $("sr-cropcv"); c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
	}
	function rgRatio() { return rec ? rg.r.w / rg.r.h : R.regionRatio(rg.p); }
	function paintRg() {
		if (!rg) return; var r = rg.r, box = $("sr-cropbox"), rr = R.regionRound(r, rg.sw, rg.sh), full = rg.p === "full", pp = R.region(rg.p);
		box.hidden = full;
		box.style.left = r.x / rg.sw * 100 + "%"; box.style.top = r.y / rg.sh * 100 + "%"; box.style.width = r.w / rg.sw * 100 + "%"; box.style.height = r.h / rg.sh * 100 + "%";
		$("sr-rglab").textContent = rr.w + " × " + rr.h;
		[].forEach.call($("sr-rgp").querySelectorAll("button"), function (b) { b.setAttribute("aria-pressed", String(b.dataset.v === rg.p)); b.disabled = !!rec; });
		var wi = $("sr-rgw"), hi = $("sr-rgh"); if (document.activeElement !== wi) wi.value = full ? rg.sw : rr.w; if (document.activeElement !== hi) hi.value = full ? rg.sh : rr.h; wi.disabled = hi.disabled = full || !!rec;
		var showAt = !rec && pp && pp.w && (rr.w !== pp.w || rr.h !== pp.h);
		$("sr-rgat").hidden = !showAt;
		[].forEach.call($("sr-rgat").querySelectorAll("button"), function (b) { b.setAttribute("aria-pressed", String(b.dataset.v === rg.at)); if (b.dataset.v === "preset" && pp && pp.w) b.textContent = "Video = " + pp.w + " × " + pp.h; if (b.dataset.v === "own") b.textContent = "Video = " + rr.w + " × " + rr.h + " (sharpest)"; });
		$("sr-cropsize").textContent = full ? "Whole capture: " + rg.sw + " × " + rg.sh + " px" : "Box: " + rr.w + " × " + rr.h + " of " + rg.sw + " × " + rg.sh + " screen pixels";
		if (rec) { rg.s.crop = R.regionToCrop(rr, rg.sw, rg.sh); paintPart(); }   // live while recording
	}
	$("sr-rgp").addEventListener("click", function (e) {
		var b = e.target.closest("button"); if (!b || !rg || rec) return;
		var p = R.region(b.dataset.v); rg.p = p.id;
		if (p.id === "full") rg.r = { x: 0, y: 0, w: rg.sw, h: rg.sh };
		else if (p.w) rg.r = R.presetRect(rg.sw, rg.sh, p.w, p.h, rg.r.x + rg.r.w / 2, rg.r.y + rg.r.h / 2);
		else if (rg.r.w >= rg.sw && rg.r.h >= rg.sh) rg.r = R.presetRect(rg.sw, rg.sh, Math.round(rg.sw * 0.6), Math.round(rg.sh * 0.6));
		paintRg();
	});
	$("sr-rgat").addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b || !rg) return; rg.at = b.dataset.v; paintRg(); });
	function typed(which) {
		if (!rg || rec) return; var v = Math.round(+$(which === "w" ? "sr-rgw" : "sr-rgh").value); if (!(v >= 32)) return;
		var ratio = R.regionRatio(rg.p), r = rg.r, cx = r.x + r.w / 2, cy = r.y + r.h / 2, w = r.w, h = r.h;
		if (which === "w") { w = Math.min(v, rg.sw); if (ratio) h = w / ratio; } else { h = Math.min(v, rg.sh); if (ratio) w = h * ratio; }
		if (w > rg.sw) { w = rg.sw; if (ratio) h = w / ratio; } if (h > rg.sh) { h = rg.sh; if (ratio) w = h * ratio; }
		if (!ratio) rg.p = "custom";
		rg.r = R.regionEdit({ x: cx - w / 2, y: cy - h / 2, w: w, h: h }, "move", 0, 0, rg.sw, rg.sh); paintRg();
	}
	$("sr-rgw").addEventListener("change", function () { typed("w"); }); $("sr-rgh").addEventListener("change", function () { typed("h"); });
	(function () {
		var wrap = $("sr-cropwrap"), d = null;
		function pt(e) { return R.toSrc(e.clientX, e.clientY, $("sr-cropcv").getBoundingClientRect(), rg.sw, rg.sh); }
		wrap.addEventListener("pointerdown", function (e) {
			if (e.button > 0 || !rg) return; e.preventDefault();
			var h = e.target.dataset && e.target.dataset.h, inBox = e.target.closest && e.target.closest(".sr-rgbox");
			d = { m: h || (inBox && rg.p !== "full" ? "move" : "new"), p: pt(e), r: rg.r, cx: e.clientX, cy: e.clientY, id: e.pointerId };
			try { wrap.setPointerCapture(e.pointerId); } catch (er) {}
		});
		wrap.addEventListener("pointermove", function (e) {
			if (!d || e.pointerId !== d.id) return; var p = pt(e), ratio = rgRatio(), min = Math.max(32, Math.round(Math.min(rg.sw, rg.sh) * 0.02));
			if (d.m === "new") {
				if (Math.abs(e.clientX - d.cx) < 6 && Math.abs(e.clientY - d.cy) < 6) return;
				if (rg.p === "full") rg.p = "custom";
				rg.r = R.regionFromDrag(d.p.x, d.p.y, p.x, p.y, rg.sw, rg.sh, ratio, min);
			} else rg.r = R.regionEdit(d.r, d.m, p.x - d.p.x, p.y - d.p.y, rg.sw, rg.sh, ratio, min);
			paintRg();
		});
		function up() { d = null; }
		wrap.addEventListener("pointerup", up); wrap.addEventListener("pointercancel", up);
	})();
	$("sr-cropok").onclick = function () {
		if (!rg) return closeModals();
		var s = rg.s, rr = rg.p === "full" ? { x: 0, y: 0, w: rg.sw, h: rg.sh } : R.regionRound(rg.r, rg.sw, rg.sh), pp = R.region(rg.p);
		s.crop = R.regionToCrop(rr, rg.sw, rg.sh); s.rgp = rg.p;
		S.reg = { p: rg.p, r: rr, sw: rg.sw, sh: rg.sh, at: rg.at };
		if (!rec) {
			if (s.crop) { S.size = pp && pp.w && rg.at === "preset" ? pp.w + "x" + pp.h : "auto"; $("sr-size").value = S.size; }
			reshape(s); relayout(!manual);
		}
		save(); rg.old = s.crop; paintOv(); renderList(); paintPart(); closeModals();
	};
	function closeModals() {
		$("sr-shotm").hidden = $("sr-cropm").hidden = true; document.documentElement.classList.remove("sr-modal-on"); shot = null; rg = null;
		var m = $("sr-cropm"); if (m.__home) { m.__home.appendChild(m); m.__home = null; }
	}
	[].forEach.call(document.querySelectorAll(".sr-modal [data-close]"), function (b) { b.addEventListener("click", closeModals); });
	[].forEach.call(document.querySelectorAll(".sr-modal"), function (m) { m.addEventListener("click", function (e) { if (e.target === m) closeModals(); }); });

	/* ---------- pop-out controls (Document Picture-in-Picture, Chrome / Edge / Brave): buttons, timer, countdown, microphone + level bar, shortcuts ---------- */
	$("sr-pop").onclick = function () {
		if (pip) { pip.close(); return; }
		window.documentPictureInPicture.requestWindow({ width: 400, height: 210 }).then(function (w) {
			pip = w; var d = w.document;
			d.body.innerHTML = '<style>html,body{height:100%}body{margin:0;font:14px/1.2 system-ui,sans-serif;background:#16181d;color:#eee;padding:8px;box-sizing:border-box;display:flex;flex-direction:column;gap:7px;position:relative;overflow:hidden}' +
				'.row{display:flex;align-items:center;gap:6px}button{font:inherit;border:0;border-radius:8px;padding:8px 10px;cursor:pointer;background:#2c313a;color:#fff}button:disabled{opacity:.4}#r{font-weight:700}#r.on{background:#dc2626}#t{font-variant-numeric:tabular-nums;font-weight:700;min-width:3.6em;text-align:center;font-size:1.15em}#t.rec{color:#f87171}#t.pz{color:#fbbf24}' +
				'select{font:inherit;flex:1;min-width:0;background:#2c313a;color:#eee;border:1px solid #444b57;border-radius:6px;padding:4px}canvas{width:100%;height:12px;border-radius:3px;display:block}#k{font-size:12px;color:#9aa3ae}' +
				'#cd{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;background:rgba(185,28,28,.94);font-weight:800;font-size:64px;line-height:1}#cd small{font-size:14px;font-weight:600;margin-top:6px}#cd[hidden]{display:none}</style>' +
				'<div class="row"><button id="r">● Rec</button><button id="p" title="Pause / resume">❚❚</button><span id="t">0:00</span><button id="s" title="Screenshot">📸</button></div><div class="row"><button id="c" title="Check the recording so far: it pauses and plays in the main window">👁 Check</button><button id="n" style="flex:1;background:#5b34ad;font-weight:700">⚑ New section</button></div>' +
				'<div class="row"><span title="Microphone">🎤</span><select id="m" aria-label="Microphone"></select></div><canvas id="lv" width="340" height="12"></canvas><div id="k"></div>' +
				'<div id="cd" hidden><span id="cdn">3</span><small>Recording starts…</small></div>';
			d.getElementById("r").onclick = function () { if (rec || counting) stopRec(); else startRec(); };
			d.getElementById("p").onclick = pauseRec; d.getElementById("n").onclick = newSec; d.getElementById("c").onclick = function () { window.focus(); checkRec(); };
			d.getElementById("s").onclick = function () { if (vids().length) shotAll(); };
			d.getElementById("m").onchange = function () { setMic(this.value); };
			d.addEventListener("keydown", onKey);
			var buf = new Float32Array(1024);
			(function lv() { if (pip !== w) return; var mm = mainMic(); meterDraw(d.getElementById("lv"), mm && !mm.muted ? mm.an : null, buf); w.requestAnimationFrame(lv); })();
			w.addEventListener("pagehide", function () { pip = null; $("sr-pop").textContent = "⧉ Pop out the controls"; });
			$("sr-pop").textContent = "Close the pop-out"; paintPip();
		}).catch(function (e) { toast("Could not pop out: " + (e.message || e.name)); });
	};
	function paintPip() {
		if (!pip) return; var d = pip.document, r = d.getElementById("r"); if (!r) return;
		r.textContent = rec ? "■ Stop" : counting ? "✕ Cancel" : "● Rec"; r.className = rec ? "on" : ""; r.disabled = !rec && !counting && !srcs.length && !micWanted();
		d.getElementById("p").disabled = !rec; d.getElementById("p").textContent = rec && rec.state === "paused" ? "▶" : "❚❚";
		var t = d.getElementById("t"); t.textContent = rec ? R.fmtTime(timer.elapsed(performance.now())) : "0:00"; t.className = rec ? (rec.state === "paused" ? "pz" : "rec") : "";
		d.getElementById("s").disabled = !vids().length; d.getElementById("c").disabled = !rec;
		var nb = d.getElementById("n"); nb.disabled = !secText(); nb.textContent = "⚑ New section" + (secText() ? " (now " + ((recInfo.sc || []).length + 1) + ")" : "");
		fillMicSel(d.getElementById("m"));
		var cd = d.getElementById("cd"); cd.hidden = !(counting && cdLeft > 0); d.getElementById("cdn").textContent = cdLeft;
		var map = keymap(), k = KACT.filter(function (x) { return map[x[0]]; }).map(function (x) { return keyLabel(map[x[0]]) + " = " + x[1].toLowerCase(); });
		d.getElementById("k").textContent = (k.length ? k.join(" · ") + " (click this window first)" : "Keyboard shortcuts are off") + (rec && rec.state === "paused" ? " · PAUSED" : "");
	}
	setInterval(function () { if (pip) paintPip(); }, 500);

	/* Fill window / Full screen of the picture card. There a big Record bar floats on the picture (always on screen, even with the controls
	 * hidden), with a labelled "Show controls" button instead of the small edge tab. */
	(function panel() {
		if (!window.MESPanel) return setTimeout(panel, 300);
		window.MESPanel.add($("sr-view"), { bar: $("sr-vbar").querySelector(".sr-vbtns"), stage: $("sr-stage"), onChange: function () { setTimeout(fitStage, 40); paintF(); } });
		if (window.MutationObserver) new MutationObserver(paintF).observe($("sr-view"), { attributes: true, attributeFilter: ["class"] });
		paintF();
	})();
	function paintF() {
		var v = $("sr-view"), side = v.classList.contains("mes-pside"), mini = v.classList.contains("mes-pmini"), b = $("sr-fpanel");
		b.hidden = !side; b.textContent = mini ? "☰ Show controls" : "Hide controls";
		b.setAttribute("aria-pressed", String(!mini));
	}
	$("sr-frec").onclick = function () { $("sr-rec").click(); };
	$("sr-fpause").onclick = pauseRec;
	$("sr-fpanel").onclick = function () { var h = $("sr-view").querySelector(".mes-phide"); if (h) h.click(); setTimeout(paintF, 30); };
	$("sr-fclose").onclick = function () {
		var bs = $("sr-vbar").querySelectorAll(".sr-vbtns .mes-pbtn"), fs = document.fullscreenElement || document.webkitFullscreenElement;
		if (fs && bs[1]) bs[1].click(); else if (bs[0]) bs[0].click();
	};

	relayout(true); renderList(); state(); draw(); listDevices(); paintMic();
	if (micWanted() && navigator.permissions && navigator.permissions.query) navigator.permissions.query({ name: "microphone" }).then(function (p) { if (p.state === "granted" && !mainMic()) addMic(micId(), true).catch(function () {}); }).catch(function () {});
	/* testing: MESRecDebug.addStream(stream, "screen"|"camera"|"mic") adds a capture without the browser's picker */
	window.MESRecDebug = {
		addStream: function (st, kind) { var vt = st.getVideoTracks()[0], at = st.getAudioTracks()[0]; var s = addSrc({ kind: kind || "screen", label: kind === "camera" ? "Camera" : kind === "mic" ? "Microphone" : "Screen: test", stream: st, vtrack: vt, shape: "circle", mirror: true }); if (at) hookAudio(s, at); renderList(); return s; },
		srcs: srcs, results: results, region: function (s) { openCrop(s || partTarget()); return rg; }, rg: function () { return rg; }, start: function () { S.cd = "0"; go(null); }, stop: stopRec, state: function () { return { W: W, H: H, rec: rec && rec.state, sel: sel }; }
	};
})();
