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
	 * pref "mp4" | "webm"; video false = sound only. Returns the first type the device can record, with its file ending, or null. */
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

	/* Right after MediaRecorder.start(): the device counts the first picture as time 0, and on a still screen the next one came up to a second
	 * later, so the picture ran that much ahead of the voice in the whole file. Twice, in case the first is too early for the recorder. */
	R.head = function (pic) { if (!pic || !pic.flush) return; pic.flush(); setTimeout(pic.flush, 33); };

	/* Before a pause or a stop: sound reaches the recorder about 0.1 to 0.2 s after it was made, so what was said up to the click is still on
	 * its way, and on a still screen the last picture can be up to a second old. Wait for the sound, send the picture of now, then call fn. */
	R.TAIL = 250;
	R.tail = function (pic, fn) { setTimeout(function () { if (pic && pic.flush) pic.flush(); setTimeout(fn, 50); }, R.TAIL); };

	/* ---------- what can this device do ---------- */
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

/* MES Calculator -- pure maths (no DOM), prepended to app.js by build_tool_apps.py. Also runs in node: require() it to test. */
var MC = (function () {
	'use strict';

	/* ---------- number formatting ---------- */
	// 12 significant digits hides binary noise (0.1+0.2 -> 0.3) while keeping everything a person would read
	function fmt(n) {
		if (typeof n === 'bigint') return n.toString();
		if (n !== n) return 'Error';
		if (n === Infinity) return '∞';
		if (n === -Infinity) return '-∞';
		if (n === 0) return '0';
		return parseFloat(n.toPrecision(12)).toString().replace('e+', 'e');
	}
	function group(s) {                       // 1234567.891 -> 1,234,567.891 (leaves exponent / ∞ / Error strings alone)
		s = String(s);
		if (/[e∞A-Za-z]/.test(s)) return s;
		var m = /^(-?)(\d+)(\.\d+)?$/.exec(s);
		if (!m) return s;
		return m[1] + m[2].replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (m[3] || '');
	}
	function gfmt(n) { return group(fmt(n)); }

	/* ---------- integer helpers ---------- */
	function gcd(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) { var t = a % b; a = b; b = t; } return a; }
	function lcm(a, b) { return a === 0 || b === 0 ? 0 : Math.abs(a / gcd(a, b) * b); }
	function bgcd(a, b) { if (a < 0n) a = -a; if (b < 0n) b = -b; while (b) { var t = a % b; a = b; b = t; } return a; }
	function fact(n) {
		if (n < 0 || n !== Math.floor(n)) throw new Error('Factorial needs a whole number ≥ 0');
		if (n > 170) return Infinity;
		var r = 1; for (var i = 2; i <= n; i++) r *= i; return r;
	}
	function nCr(n, r) { if (r < 0 || r > n) return 0; r = Math.min(r, n - r); var v = 1; for (var i = 1; i <= r; i++) v = v * (n - r + i) / i; return Math.round(v); }
	function nPr(n, r) { if (r < 0 || r > n) return 0; var v = 1; for (var i = 0; i < r; i++) v *= (n - i); return v; }

	/* ---------- expression parser (no eval) ---------- */
	var CONST = { pi: Math.PI, e: Math.E, tau: 2 * Math.PI, phi: (1 + Math.sqrt(5)) / 2 };
	var FN1 = {
		sqrt: function (x) { if (x < 0) throw new Error('√ of a negative number is not real'); return Math.sqrt(x); },
		cbrt: Math.cbrt, abs: Math.abs, floor: Math.floor, ceil: Math.ceil, trunc: Math.trunc, sign: Math.sign,
		exp: Math.exp, ln: function (x) { if (x <= 0) throw new Error('ln needs a positive number'); return Math.log(x); },
		log2: function (x) { if (x <= 0) throw new Error('log needs a positive number'); return Math.log2(x); },
		sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh, fact: fact, sq: function (x) { return x * x; }, inv: function (x) { return 1 / x; }
	};
	var FNX = {                                   // multi-argument / optional-argument functions
		log: function (a) { if (a[0] <= 0) throw new Error('log needs a positive number'); return a.length > 1 ? Math.log(a[0]) / Math.log(a[1]) : Math.log10(a[0]); },
		round: function (a) { var p = Math.pow(10, a[1] || 0); return Math.round(a[0] * p) / p; },
		pow: function (a) { return Math.pow(a[0], a[1]); },
		root: function (a) { var n = a[0], x = a[1]; if (x < 0 && n % 2 !== 0) return -Math.pow(-x, 1 / n); return Math.pow(x, 1 / n); },
		mod: function (a) { return a[0] - a[1] * Math.floor(a[0] / a[1]); },
		gcd: function (a) { return a.reduce(gcd); }, lcm: function (a) { return a.reduce(lcm); },
		min: function (a) { return Math.min.apply(null, a); }, max: function (a) { return Math.max.apply(null, a); },
		ncr: function (a) { return nCr(a[0], a[1]); }, npr: function (a) { return nPr(a[0], a[1]); },
		hypot: function (a) { return Math.hypot.apply(null, a); }, avg: function (a) { return a.reduce(function (s, v) { return s + v; }, 0) / a.length; }
	};
	var ALIAS = { arcsin: 'asin', arccos: 'acos', arctan: 'atan', squareroot: 'sqrt', factorial: 'fact', ln: 'ln', lg: 'log', mean: 'avg', cuberoot: 'cbrt' };

	/* ---------- engineering (SI) prefixes ---------- */
	var PREFIX = { Q: 1e30, R: 1e27, Y: 1e24, Z: 1e21, E: 1e18, P: 1e15, T: 1e12, G: 1e9, M: 1e6, k: 1e3, K: 1e3, m: 1e-3, u: 1e-6, 'µ': 1e-6, 'μ': 1e-6, n: 1e-9, p: 1e-12, f: 1e-15, a: 1e-18, z: 1e-21, y: 1e-24 };
	// a prefix letter is only read as a prefix when it is NOT followed by more letters (so 2pi, 3sin(30), 2mod 3 keep working);
	// a unit symbol may follow (Ω, ohm, V, A, F, H, Hz, W, J, C, S, s, g, B, b, Wh, eV, m for metres after a prefix: 5km)
	var PREFIX_RE = /^(?:([QRYZEPTGMkKmuµμnpfazy])(?![A-Za-z(]|[ΩµμÅ])|([QRYZEPTGMkKmuµμnpfazy])?(Ω|ohms?|Hz|Wh|eV|V|A|F|H|W|J|C|S|s|g|B|b|m)(?![A-Za-z(]))/;
	(function () {                                    // second alternative: prefix + unit, shift the captures so [1] = prefix, [2] = unit
		var inner = PREFIX_RE;
		PREFIX_RE = { exec: function (str) { var r = inner.exec(str); if (!r) return null; if (r[1]) return [r[0], r[1], null]; if (r[3] && !r[2] && r[3] === 'm' ) return [r[0], null, 'm']; return [r[0], r[2] || null, r[3]]; } };
	})();
	var ENG = [[1e24, 'Y'], [1e21, 'Z'], [1e18, 'E'], [1e15, 'P'], [1e12, 'T'], [1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p'], [1e-15, 'f'], [1e-18, 'a'], [1e-21, 'z'], [1e-24, 'y']];
	function engFmt(x, digits) {                       // 4700 -> "4.7k", 0.000047 -> "47µ"; null when no prefix applies (0, huge, NaN)
		if (typeof x !== 'number' || !isFinite(x) || x === 0) return null;
		var ax = Math.abs(x);
		for (var i = 0; i < ENG.length; i++) {
			if (ax >= ENG[i][0] * 0.9999999999) {
				var m = x / ENG[i][0], t = parseFloat(m.toPrecision(digits || 6));
				if (Math.abs(t) >= 1000 && i > 0) { i--; m = x / ENG[i][0]; t = parseFloat(m.toPrecision(digits || 6)); }
				return String(t) + ENG[i][1];
			}
		}
		return null;
	}

	function tokenize(src) {
		var s = String(src).replace(/[×·⋅]/g, '*').replace(/÷/g, '/').replace(/[−–—]/g, '-').replace(/π/g, 'pi').replace(/√/g, 'sqrt ').replace(/∛/g, 'cbrt ')
			.replace(/\bof\b/gi, '*').replace(/\*\*/g, '^').replace(/²/g, '^2').replace(/³/g, '^3').replace(/\s+/g, ' ');
		var out = [], i = 0, m, fn = [];               // fn: one entry per open "(": true when it is a multi-argument function's list (FNX)
		while (i < s.length) {
			var c = s[i];
			if (c === ' ') { i++; continue; }
			// thousands commas (84,546.44): not inside a multi-argument function's ( ), where a comma separates arguments (gcd(12,180) stays two numbers)
			if (fn.indexOf(true) < 0 && (m = /^\d{1,3}(?:,\d{3})+(?:\.\d*)?(?:e[+-]?\d+)?(?![\d,])/i.exec(s.slice(i)))) {
				out.push({ k: 'num', v: parseFloat(m[0].replace(/,/g, '')) }); out.grouped = true; i += m[0].length; continue;
			}
			if ((m = /^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/i.exec(s.slice(i)))) {
				var nv = parseFloat(m[0]); i += m[0].length;
				// engineering prefix straight after a number: 4.7k, 10u / 10µ, 3n, 2M, 5m (milli), optionally followed by a unit symbol (4.7kΩ, 10uF, 5ms)
				var pm = PREFIX_RE.exec(s.slice(i));
				if (pm && (pm[1] || pm[2])) { if (pm[1]) nv *= PREFIX[pm[1]]; if (pm[2]) out.units = (out.units || []).concat(pm[2]); i += pm[0].length; }
				out.push({ k: 'num', v: nv }); continue;
			}
			if ((m = /^[a-z_][a-z0-9_]*/i.exec(s.slice(i)))) { out.push({ k: 'id', v: m[0].toLowerCase() }); i += m[0].length; continue; }
			if (c === '(') { var pv = out[out.length - 1]; fn.push(!!(pv && pv.k === 'id' && FNX[ALIAS[pv.v] || pv.v])); }
			else if (c === ')') fn.pop();
			else if (c === ',' && fn.indexOf(true) < 0) throw new Error('Use a point for decimals (12.5); a comma only groups thousands (1,234.5)');
			if ('+-*/^!%(),'.indexOf(c) >= 0) { out.push({ k: 'op', v: c }); i++; continue; }
			throw new Error('Unexpected “' + c + '”');
		}
		return out;
	}

	// evaluate("2(3+4)^2 + 10%", {deg:true, ans:0}) -> number.  Throws Error with a readable message.
	function evaluate(src, opt) {
		opt = opt || {};
		var t = tokenize(src), i = 0;
		if (!t.length) throw new Error('Type an expression');
		function isOp(v) { return t[i] && t[i].k === 'op' && t[i].v === v; }
		function eat(v) { if (isOp(v)) { i++; return true; } return false; }
		function toRad(x) { return opt.deg ? x * Math.PI / 180 : x; }
		function fromRad(x) { return opt.deg ? x * 180 / Math.PI : x; }
		function snap(x) { return Math.abs(x) < 1e-14 ? 0 : x; }
		var TRIG = {
			sin: function (x) { return snap(Math.sin(toRad(x))); }, cos: function (x) { return snap(Math.cos(toRad(x))); },
			tan: function (x) { var r = toRad(x); if (Math.abs(Math.cos(r)) < 1e-14) throw new Error('tan is undefined here'); return snap(Math.tan(r)); },
			asin: function (x) { if (Math.abs(x) > 1) throw new Error('asin needs a value from -1 to 1'); return fromRad(Math.asin(x)); },
			acos: function (x) { if (Math.abs(x) > 1) throw new Error('acos needs a value from -1 to 1'); return fromRad(Math.acos(x)); },
			atan: function (x) { return fromRad(Math.atan(x)); }
		};
		function expr() {
			var l = term();
			for (;;) {
				if (isOp('+') || isOp('-')) {
					var sign = t[i].v === '+' ? 1 : -1, start = ++i, r = term();
					var pct = (i - start === 2 && t[start].k === 'num' && t[i - 1].v === '%');   // 200 + 10%  ->  200 + 10% of 200
					l = l + sign * (pct ? l * r : r);
				} else return l;
			}
		}
		function startsFactor() { var x = t[i]; return x && (x.k === 'num' || (x.k === 'id' && x.v !== 'mod') || (x.k === 'op' && x.v === '(')); }
		function term() {
			var l = unary();
			for (;;) {
				if (eat('*')) l *= unary();
				else if (eat('/')) { var d = unary(); if (d === 0) throw new Error('Cannot divide by zero'); l /= d; }
				else if (t[i] && t[i].k === 'id' && t[i].v === 'mod') { i++; var m = unary(); if (m === 0) throw new Error('Cannot divide by zero'); l = l - m * Math.floor(l / m); }
				else if (startsFactor()) l *= unary();                      // 2(3+4), 2pi, 3sin(30)
				else return l;
			}
		}
		function unary() { if (eat('-')) return -unary(); if (eat('+')) return unary(); return power(); }
		function power() { var b = postfix(); if (eat('^')) return Math.pow(b, unary()); return b; }   // right-associative; -2^2 = -4
		function postfix() {
			var v = primary();
			for (;;) {
				if (eat('!')) v = fact(v);
				else if (eat('%')) v = v / 100;
				else return v;
			}
		}
		function args() {
			var a = [];
			if (eat('(')) {
				if (!isOp(')')) { do { a.push(expr()); } while (eat(',')); }
				if (!eat(')') && i < t.length) throw new Error('Missing )');   // a missing ) at the very end is closed for you
			} else a.push(unary());                                          // sqrt 16, sin 30
			return a;
		}
		function primary() {
			var x = t[i];
			if (!x) throw new Error('Unfinished expression');
			if (x.k === 'num') { i++; return x.v; }
			if (x.k === 'op' && x.v === '(') {
				i++; var v = expr();
				if (!eat(')') && i < t.length) throw new Error('Missing )');
				return v;
			}
			if (x.k === 'id') {
				var name = ALIAS[x.v] || x.v; i++;
				if (name === 'ans') return opt.ans || 0;
				if (CONST.hasOwnProperty(name)) return CONST[name];
				var a;
				if (TRIG.hasOwnProperty(name)) { a = args(); return TRIG[name](a[0]); }
				if (FN1.hasOwnProperty(name)) { a = args(); return FN1[name](a[0]); }
				if (FNX.hasOwnProperty(name)) { a = args(); return FNX[name](a); }
				throw new Error('Unknown “' + x.v + '”');
			}
			throw new Error('Unexpected “' + x.v + '”');
		}
		var r = expr();
		if (i < t.length) throw new Error(t[i].v === ')' ? 'Extra )' : 'Unexpected “' + t[i].v + '”');
		if (r !== r) throw new Error('Not a number');
		return r;
	}

	/* ---------- exact decimal arithmetic with BigInt ---------- */
	function parseDec(str) {                    // "-12,345.60" -> {m: -1234560n, s: 2} ; null if not a plain decimal
		var m = /^([+-]?)(\d*)\.?(\d*)$/.exec(String(str).replace(/[,\s_]/g, ''));
		if (!m || (m[2] === '' && m[3] === '')) return null;
		var v = BigInt((m[2] || '0') + m[3]);
		return { m: m[1] === '-' ? -v : v, s: m[3].length };
	}
	function decToString(m, s) {                // bigint mantissa + scale -> plain string, trailing zeros trimmed
		var neg = m < 0n; if (neg) m = -m;
		var d = m.toString();
		if (s > 0) { d = d.padStart(s + 1, '0'); d = d.slice(0, d.length - s) + '.' + d.slice(d.length - s); d = d.replace(/\.?0+$/, ''); }
		return (neg && d !== '0' ? '-' : '') + d;
	}
	function mulExact(a, b) { return decToString(a.m * b.m, a.s + b.s); }
	function addExact(a, b) { var s = Math.max(a.s, b.s); return decToString(a.m * 10n ** BigInt(s - a.s) + b.m * 10n ** BigInt(s - b.s), s); }
	// long division a / b -> {text, repeating, exact}. Detects repeating cycles (1/7 = 0.(142857)); caps the digits shown.
	function divExact(a, b, maxDigits) {
		maxDigits = maxDigits || 30;
		if (b.m === 0n) throw new Error('Cannot divide by zero');
		var num = a.m * 10n ** BigInt(b.s), den = b.m * 10n ** BigInt(a.s);
		var neg = (num < 0n) !== (den < 0n);
		if (num < 0n) num = -num; if (den < 0n) den = -den;
		var ip = num / den, rem = num % den, digits = '', seen = {}, repeatAt = -1, k = 0;
		while (rem !== 0n && k < 2000) {
			var key = rem.toString();
			if (seen[key] !== undefined) { repeatAt = seen[key]; break; }
			seen[key] = k;
			rem *= 10n; digits += (rem / den).toString(); rem %= den; k++;
		}
		var sign = neg && (ip !== 0n || digits.replace(/0/g, '')) ? '-' : '';
		if (rem === 0n) return { text: sign + ip.toString() + (digits ? '.' + digits : ''), repeating: false, exact: true };
		if (repeatAt >= 0) {
			var pre = digits.slice(0, repeatAt), cyc = digits.slice(repeatAt);
			var full = sign + ip + '.' + pre + '(' + cyc + ')';
			if (full.length > maxDigits + 12) return { text: sign + ip + '.' + (pre + cyc + cyc).slice(0, maxDigits) + '…', repeating: true, exact: false, cycle: cyc.length, full: full };
			return { text: full, repeating: true, exact: true, cycle: cyc.length, full: full };
		}
		return { text: sign + ip + '.' + digits.slice(0, maxDigits) + '…', repeating: false, exact: false };
	}

	/* ---------- primes, factors, roots ---------- */
	function factorize(n) {                      // n: integer 2..2^53 -> [[p, e], ...]
		var out = [], e;
		for (var p = 2; p <= 3; p++) { e = 0; while (n % p === 0) { n /= p; e++; } if (e) out.push([p, e]); }
		for (var f = 5; f * f <= n; f += 6) {
			for (var q = f; q <= f + 2; q += 2) { e = 0; while (n % q === 0) { n /= q; e++; } if (e) out.push([q, e]); }
		}
		if (n > 1) out.push([n, 1]);
		return out;
	}
	function divisors(n) {
		var f = factorize(n), d = [1];
		f.forEach(function (pe) { var cur = d.slice(), pw = 1; for (var k = 1; k <= pe[1]; k++) { pw *= pe[0]; cur.forEach(function (x) { d.push(x * pw); }); } });
		return d.sort(function (a, b) { return a - b; });
	}
	function radical(n) {                         // sqrt(n) = outside * sqrt(inside)
		var out = 1, inn = 1;
		factorize(n).forEach(function (pe) { out *= Math.pow(pe[0], Math.floor(pe[1] / 2)); if (pe[1] % 2) inn *= pe[0]; });
		return { out: out, inside: inn };
	}

	/* ---------- fractions (BigInt) ---------- */
	function frac(n, d) {
		if (d === 0n) throw new Error('A denominator cannot be 0');
		if (d < 0n) { n = -n; d = -d; }
		var g = bgcd(n, d); return { n: n / g, d: d / g };
	}
	function fracToString(f) { return f.d === 1n ? f.n.toString() : f.n + '/' + f.d; }
	function fracMixed(f) {
		var w = f.n / f.d, r = f.n % f.d; if (r < 0n) r = -r;
		if (f.d === 1n || w === 0n) return null;
		return w + ' ' + r + '/' + f.d;
	}
	function decToFrac(str) { var p = parseDec(str); return p ? frac(p.m, 10n ** BigInt(p.s)) : null; }
	function approxFrac(x, maxDen) {              // best rational approximation by continued fractions
		var neg = x < 0; x = Math.abs(x);
		var h0 = 0, h1 = 1, k0 = 1, k1 = 0, b = x, a;
		for (var i = 0; i < 40; i++) {
			a = Math.floor(b);
			var h2 = a * h1 + h0, k2 = a * k1 + k0;
			if (k2 > maxDen) break;
			h0 = h1; h1 = h2; k0 = k1; k1 = k2;
			if (Math.abs(x - h1 / k1) < 1e-12 * Math.max(1, x)) break;
			var fr = b - a; if (fr < 1e-12) break; b = 1 / fr;
		}
		return k1 ? { n: BigInt((neg ? -1 : 1) * h1), d: BigInt(k1) } : null;
	}

	/* ---------- bases and roman numerals ---------- */
	var DIG = '0123456789abcdefghijklmnopqrstuvwxyz';
	function parseBase(str, base) {
		str = String(str).trim().toLowerCase().replace(/[\s_,]/g, '').replace(/^0[xbo]/, '');
		var neg = false; if (str[0] === '-') { neg = true; str = str.slice(1); }
		if (!str) return null;
		var v = 0n, B = BigInt(base);
		for (var i = 0; i < str.length; i++) { var d = DIG.indexOf(str[i]); if (d < 0 || d >= base) return null; v = v * B + BigInt(d); }
		return neg ? -v : v;
	}
	function toBase(v, base) {
		var neg = v < 0n; if (neg) v = -v;
		if (v === 0n) return '0';
		var B = BigInt(base), s = '';
		while (v > 0n) { s = DIG[Number(v % B)] + s; v /= B; }
		return (neg ? '-' : '') + s;
	}
	var ROMAN = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
	function toRoman(n) { if (n < 1 || n > 3999 || n !== Math.floor(n)) return null; var s = ''; ROMAN.forEach(function (p) { while (n >= p[0]) { s += p[1]; n -= p[0]; } }); return s; }
	function fromRoman(s) {
		s = String(s).toUpperCase().replace(/\s/g, ''); if (!/^[MDCLXVI]+$/.test(s)) return null;
		var v = 0, vals = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
		for (var i = 0; i < s.length; i++) { var c = vals[s[i]], nx = vals[s[i + 1]] || 0; v += c < nx ? -c : c; }
		return toRoman(v) === s ? v : null;          // reject non-canonical forms like IIII or VX
	}

	/* ---------- list statistics ---------- */
	function parseList(text) { return (String(text).match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/gi) || []).map(parseFloat); }
	function stats(a) {
		var n = a.length, sum = a.reduce(function (s, v) { return s + v; }, 0), mean = sum / n;
		var s = a.slice().sort(function (x, y) { return x - y; });
		var median = n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
		var cnt = {}, best = 0; a.forEach(function (v) { cnt[v] = (cnt[v] || 0) + 1; if (cnt[v] > best) best = cnt[v]; });
		var mode = best > 1 ? Object.keys(cnt).filter(function (k) { return cnt[k] === best; }).map(Number).sort(function (x, y) { return x - y; }) : [];
		var ss = a.reduce(function (acc, v) { return acc + (v - mean) * (v - mean); }, 0);
		return { n: n, sum: sum, mean: mean, median: median, mode: mode, min: s[0], max: s[n - 1], range: s[n - 1] - s[0],
			product: a.reduce(function (p, v) { return p * v; }, 1), varPop: ss / n, sdPop: Math.sqrt(ss / n),
			varSample: n > 1 ? ss / (n - 1) : NaN, sdSample: n > 1 ? Math.sqrt(ss / (n - 1)) : NaN, sorted: s };
	}

	return { fmt: fmt, group: group, gfmt: gfmt, evaluate: evaluate, gcd: gcd, lcm: lcm, bgcd: bgcd, fact: fact, nCr: nCr, nPr: nPr,
		parseDec: parseDec, decToString: decToString, mulExact: mulExact, addExact: addExact, divExact: divExact,
		factorize: factorize, divisors: divisors, radical: radical, frac: frac, fracToString: fracToString, fracMixed: fracMixed,
		decToFrac: decToFrac, approxFrac: approxFrac, parseBase: parseBase, toBase: toBase, toRoman: toRoman, fromRoman: fromRoman,
		parseList: parseList, stats: stats, engFmt: engFmt, PREFIX: PREFIX, units: function (src) { try { return tokenize(src).units || []; } catch (e) { return []; } } };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = MC;

/* MES Notes: pure helpers (window.MESNotes; node: require('./tool_apps_src/notes/lib.js'); tests tool_apps_src/notes-tests.js).
 * Library  = {v, books:[{id,name,color,c,u}], secs:[{id,book,name,color,o,c,u}], pages:[{id,sec,title,lv,o,c,u}], tomb:{id:ms}, trash:[page meta + where it was, del, g, x]}
 * Page     = {id, u, bg, blocks:[{id,t,x,y,w,h,...}], ink:[{id,k:"pen"|"hl",c,s,p:[x,y,pressure,...]}]}
 *   block t: "text" (html), "img" (blob key or src, w/h), "video" (blob key), "embed" (url -> iframe or link card), "math" (tex)
 * Coordinates are CSS px at zoom 100%, from the page's top-left. Everything here runs in node too. */
(function (root) {
	"use strict";
	var N = {};
	N.COLORS = ["#4f8a10", "#c4a35a", "#1e6fd9", "#e0612c", "#9b59d0", "#1f7a78", "#7cb518", "#8a8f98", "#e0218a", "#d62828", "#2b9bd8", "#f2a900"];
	N.PENS = [{ c: "auto", s: 2.2 }, { c: "#d62828", s: 2.2 }, { c: "#1e6fd9", s: 2.2 }, { c: "#2e9d3b", s: 2.2 }, { c: "#ffd400", s: 14, k: "hl" }];
	N.PX_PER_HIMETRIC = 96 / 2540;
	N.uid = function (n) {
		var s = "", a = "abcdefghijklmnopqrstuvwxyz0123456789", r;
		for (var i = 0; i < (n || 10); i++) { r = Math.random(); s += a[Math.floor(r * a.length)]; }
		return s;
	};
	function num(v, d) { v = +v; return isFinite(v) ? v : d; }
	function str(v, max) { return String(v == null ? "" : v).slice(0, max || 500); }

	/* ---------- library ---------- */
	N.empty = function (now) {
		now = now || Date.now();
		var b = { id: N.uid(), name: "My Notebook", color: N.COLORS[2], c: now, u: now };
		var s = { id: N.uid(), book: b.id, name: "Quick Notes", color: N.COLORS[0], o: 1, c: now, u: now };
		return { v: 1, books: [b], secs: [s], pages: [], tomb: {}, trash: [] };
	};
	N.normalize = function (L) {
		if (!L || typeof L !== "object") return N.empty();
		var out = { v: 1, books: [], secs: [], pages: [], tomb: {}, trash: [] }, now = Date.now(), seen = {};
		(L.books || []).forEach(function (b) { if (b && b.id && !seen[b.id]) { seen[b.id] = 1; out.books.push({ id: str(b.id, 40), name: str(b.name, 120) || "Notebook", color: str(b.color, 20) || N.COLORS[2], c: num(b.c, now), u: num(b.u, now) }); } });
		(L.secs || []).forEach(function (s, i) { if (s && s.id && !seen[s.id]) { seen[s.id] = 1; var so = { id: str(s.id, 40), book: str(s.book, 40), name: str(s.name, 120) || "Section", color: str(s.color, 20) || N.COLORS[0], o: num(s.o, i + 1), c: num(s.c, now), u: num(s.u, now) }; if (s.tpl) so.tpl = str(s.tpl, 40); out.secs.push(so); } });
		(L.pages || []).forEach(function (p, i) { if (p && p.id && !seen[p.id]) { seen[p.id] = 1; var po = { id: str(p.id, 40), sec: str(p.sec, 40), title: str(p.title, 300), lv: Math.max(0, Math.min(2, num(p.lv, 0) | 0)), o: num(p.o, i + 1), c: num(p.c, now), u: num(p.u, now) }; if (p.ext) po.ext = str(p.ext, 200); out.pages.push(po); } });
		var t = L.tomb || {}; Object.keys(t).forEach(function (k) { if (isFinite(+t[k])) out.tomb[k] = +t[k]; });
		(L.trash || []).forEach(function (e) {
			if (!e || !e.id || !isFinite(+e.del) || seen[e.id]) return; seen[e.id] = 1;
			var o = { id: str(e.id, 40), sec: str(e.sec, 40), title: str(e.title, 300), lv: Math.max(0, Math.min(2, num(e.lv, 0) | 0)), o: num(e.o, 1), c: num(e.c, now), u: num(e.u, now), sn: str(e.sn, 120), sc: str(e.sc, 20), so: num(e.so, 1), bk: str(e.bk, 40), bn: str(e.bn, 120), bc: str(e.bc, 20), del: +e.del, g: str(e.g, 40), gl: str(e.gl, 200) };
			if (e.ext) o.ext = str(e.ext, 200); if (e.x) o.x = num(e.x, now); out.trash.push(o);
		});
		if (!out.books.length) { var e = N.empty(now); out.books = e.books; if (!out.secs.length) out.secs = e.secs; }
		// orphans go to the first notebook / section
		var bid = {}; out.books.forEach(function (b) { bid[b.id] = 1; });
		out.secs.forEach(function (s) { if (!bid[s.book]) s.book = out.books[0].id; });
		if (!out.secs.length) out.secs.push({ id: N.uid(), book: out.books[0].id, name: "Quick Notes", color: N.COLORS[0], o: 1, c: now, u: now });
		var sid = {}; out.secs.forEach(function (s) { sid[s.id] = 1; });
		out.pages.forEach(function (p) { if (!sid[p.sec]) p.sec = out.secs[0].id; });
		return out;
	};
	function byO(a, b) { return a.o - b.o || a.c - b.c; }
	N.secsOf = function (L, book) { return L.secs.filter(function (s) { return s.book === book; }).sort(byO); };
	N.pagesOf = function (L, sec) { return L.pages.filter(function (p) { return p.sec === sec; }).sort(byO); };
	N.find = function (list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; };
	/* move `id` within the ordered list `items` to position `to` (0-based), renumbering o = 1..n; returns the items changed */
	N.reorder = function (items, id, to, now) {
		var arr = items.slice().sort(byO), from = -1;
		for (var i = 0; i < arr.length; i++) if (arr[i].id === id) from = i;
		if (from < 0) return [];
		var it = arr.splice(from, 1)[0]; to = Math.max(0, Math.min(arr.length, to)); arr.splice(to, 0, it);
		var ch = [];
		arr.forEach(function (x, k) { if (x.o !== k + 1) { x.o = k + 1; x.u = now || Date.now(); ch.push(x); } });
		return ch;
	};
	/* a page and the subpages right under it (lv deeper than it) */
	N.withSubpages = function (pages, id) {
		var out = [], start = -1;
		for (var i = 0; i < pages.length; i++) {
			if (start < 0) { if (pages[i].id === id) { start = i; out.push(pages[i]); } }
			else if (pages[i].lv > pages[start].lv) out.push(pages[i]); else break;
		}
		return out;
	};
	N.nextOrder = function (list) { var m = 0; list.forEach(function (x) { if (x.o > m) m = x.o; }); return m + 1; };
	N.untitled = function (p) { return p && p.title && p.title.trim() ? p.title : "Untitled page"; };

	/* ---------- page ---------- */
	N.emptyPage = function (id, now) { return { id: id, u: now || Date.now(), bg: "none", blocks: [], ink: [] }; };
	N.normPage = function (p, id) {
		p = p && typeof p === "object" ? p : {};
		var out = { id: str(p.id || id, 40), u: num(p.u, 0), bg: /^(none|lines|grid|dots)$/.test(p.bg) ? p.bg : "none", blocks: [], ink: [] };
		(p.blocks || []).forEach(function (b) {
			if (!b || !/^(text|img|video|embed|math)$/.test(b.t)) return;
			var o = { id: str(b.id, 40) || N.uid(), t: b.t, x: num(b.x, 40), y: num(b.y, 80), w: Math.max(20, num(b.w, b.t === "text" ? 600 : 320)) };
			if (b.h != null) o.h = Math.max(10, num(b.h, 200));
			["html", "src", "key", "okey", "ekey", "url", "tex", "name", "type"].forEach(function (k) { if (b[k] != null) o[k] = String(b[k]); });
			if (b.fs) o.fs = num(b.fs, 16);
			if (num(b.r, 0)) o.r = num(b.r, 0);
			out.blocks.push(o);
		});
		(p.ink || []).forEach(function (s) {
			if (!s || !s.p || s.p.length < 3) return;
			var pts = []; for (var i = 0; i + 2 < s.p.length; i += 3) pts.push(num(s.p[i], 0), num(s.p[i + 1], 0), Math.max(0, Math.min(1, num(s.p[i + 2], 0.5))));
			if (pts.length) out.ink.push({ id: str(s.id, 40) || N.uid(), k: s.k === "hl" ? "hl" : "pen", c: str(s.c, 20) || "auto", s: Math.max(0.1, Math.min(800, num(s.s, 2))), p: pts });
		});
		return out;
	};
	N.strokeBox = function (s) {
		var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, p = s.p;
		for (var i = 0; i < p.length; i += 3) { if (p[i] < x0) x0 = p[i]; if (p[i] > x1) x1 = p[i]; if (p[i + 1] < y0) y0 = p[i + 1]; if (p[i + 1] > y1) y1 = p[i + 1]; }
		var h = s.s / 2 + 1; return { x: x0 - h, y: y0 - h, w: x1 - x0 + 2 * h, h: y1 - y0 + 2 * h };
	};
	/* the space a box takes on the page; b.r = turned by that many degrees about its middle */
	N.blockBox = function (b, h) {
		var a = (b.r || 0) * Math.PI / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)), f = function (v) { return Math.round(v * 1000) / 1000; }, w = b.r ? f(b.w * c + h * s) : b.w, t = b.r ? f(b.w * s + h * c) : h;
		return { x: b.x + (b.w - w) / 2, y: b.y + (h - t) / 2, w: w, h: t };
	};
	/* points [x, y, pressure, ...] turned about (cx, cy); clockwise, as the page's y goes down. Quarter turns are exact */
	/* ---------- writing on pictures in dark mode ---------- */
	/* most of a small copy of a picture (RGBA bytes) is light: black is easier to read on it than white */
	N.isLight = function (d) { var n = 0, l = 0; for (var i = 0; i + 3 < d.length; i += 4) { n++; if (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2] > 118) l++; } return !n || l * 2 >= n; };
	/* a box turned by a (radians) about cx, cy: its corners q and the upright space it takes */
	N.turnedBox = function (x, y, w, h, a, cx, cy, light) {
		var q = [], c = Math.cos(a), s = Math.sin(a), r = function (v) { return Math.round(v * 100) / 100; };
		[[x, y], [x + w, y], [x + w, y + h], [x, y + h]].forEach(function (p) { var dx = p[0] - cx, dy = p[1] - cy; q.push(r(cx + dx * c - dy * s), r(cy + dx * s + dy * c)); });
		var xs = [q[0], q[2], q[4], q[6]], ys = [q[1], q[3], q[5], q[7]], x0 = Math.min.apply(null, xs), y0 = Math.min.apply(null, ys);
		return { q: q, x: x0, y: y0, w: r(Math.max.apply(null, xs) - x0), h: r(Math.max.apply(null, ys) - y0), light: !!light };
	};
	/* is the point on a light picture (the last of the list lies on top) */
	N.lightAt = function (pics, x, y) {
		for (var i = pics.length - 1; i >= 0; i--) {
			var p = pics[i], q = p.q, side = 0, inside = true; if (x < p.x || y < p.y || x > p.x + p.w || y > p.y + p.h) continue;
			for (var k = 0; k < 8 && inside; k += 2) { var n = (k + 2) % 8, v = (q[n] - q[k]) * (y - q[k + 1]) - (q[n + 1] - q[k + 1]) * (x - q[k]); if (v && side && v > 0 !== side > 0) inside = false; else if (v) side = v; }
			if (inside) return p.light;
		}
		return false;
	};
	N.turnPts = function (p, cx, cy, deg) {
		var q = ((deg % 360) + 360) % 360, a = q * Math.PI / 180, c = q % 90 ? Math.cos(a) : [1, 0, -1, 0][q / 90], s = q % 90 ? Math.sin(a) : [0, 1, 0, -1][q / 90], out = p.slice();
		for (var i = 0; i < p.length; i += 3) { var x = p[i] - cx, y = p[i + 1] - cy; out[i] = cx + x * c - y * s; out[i + 1] = cy + x * s + y * c; }
		return out;
	};
	/* the angle a drag means: whole degrees in -179..180, held at every 45; step = only multiples of it (Shift) */
	N.turnSnap = function (deg, step) {
		deg = ((deg % 360) + 540) % 360 - 180; step = step || 1; deg = Math.round(deg / step) * step;
		return deg === -180 ? 180 : deg || 0;
	};
	/* the size the page has to be: its content plus room to keep writing */
	N.bounds = function (page, heights) {
		var w = 0, h = 0;
		page.blocks.forEach(function (b) { var r = N.blockBox(b, (heights && heights[b.id]) || b.h || 40); w = Math.max(w, r.x + r.w); h = Math.max(h, r.y + r.h); });
		page.ink.forEach(function (s) { var r = N.strokeBox(s); w = Math.max(w, r.x + r.w); h = Math.max(h, r.y + r.h); });
		return { w: w, h: h };
	};
	function segDist(px, py, ax, ay, bx, by) {
		var dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, t = l ? ((px - ax) * dx + (py - ay) * dy) / l : 0;
		t = t < 0 ? 0 : t > 1 ? 1 : t; var x = ax + t * dx - px, y = ay + t * dy - py; return Math.sqrt(x * x + y * y);
	}
	N.strokeDist = function (s, x, y) {
		var p = s.p, best = Infinity;
		if (p.length < 6) return Math.hypot(p[0] - x, p[1] - y);
		for (var i = 0; i + 3 < p.length; i += 3) { var d = segDist(x, y, p[i], p[i + 1], p[i + 3], p[i + 4]); if (d < best) best = d; }
		return best;
	};
	/* ids of strokes the eraser (a circle of radius r at x, y) touches */
	N.eraseHits = function (ink, x, y, r) {
		var out = [];
		ink.forEach(function (s) {
			var b = N.strokeBox(s);
			if (x < b.x - r || x > b.x + b.w + r || y < b.y - r || y > b.y + b.h + r) return;
			if (N.strokeDist(s, x, y) <= r + s.s / 2) out.push(s.id);
		});
		return out;
	};
	N.inPoly = function (poly, x, y) {
		var c = false;
		for (var i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
			var xi = poly[i], yi = poly[i + 1], xj = poly[j], yj = poly[j + 1];
			if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
		}
		return c;
	};
	/* lasso: strokes with at least 60% of their points inside, blocks whose centre is inside */
	N.lassoPick = function (page, poly, heights) {
		var st = [], bl = [];
		page.ink.forEach(function (s) {
			var n = 0, k = 0; for (var i = 0; i < s.p.length; i += 3) { n++; if (N.inPoly(poly, s.p[i], s.p[i + 1])) k++; }
			if (n && k / n >= 0.6) st.push(s.id);
		});
		page.blocks.forEach(function (b) { var h = (heights && heights[b.id]) || b.h || 40; if (N.inPoly(poly, b.x + b.w / 2, b.y + h / 2)) bl.push(b.id); });
		return { ink: st, blocks: bl };
	};
	/* drop points closer than `min` px to the last kept one (keeps the first and last) */
	N.thin = function (p, min) {
		if (p.length <= 6) return p.slice();
		var out = [p[0], p[1], p[2]], lx = p[0], ly = p[1];
		for (var i = 3; i < p.length - 3; i += 3) if (Math.hypot(p[i] - lx, p[i + 1] - ly) >= min) { out.push(p[i], p[i + 1], p[i + 2]); lx = p[i]; ly = p[i + 1]; }
		out.push(p[p.length - 3], p[p.length - 2], p[p.length - 1]);
		return out;
	};
	/* line width for a pressure (0..1); mouse / no pressure = the pen size itself */
	N.widthAt = function (size, pr, usePressure) {
		if (!usePressure || !(pr > 0)) return size;
		return size * (0.35 + 1.15 * Math.min(1, pr));
	};
	N.round = function (p) { return p.map(function (v, i) { return i % 3 === 2 ? Math.round(v * 100) / 100 : Math.round(v * 10) / 10; }); };
	N.moveItems = function (page, sel, dx, dy) {
		page.ink.forEach(function (s) { if (sel.ink.indexOf(s.id) >= 0) for (var i = 0; i < s.p.length; i += 3) { s.p[i] += dx; s.p[i + 1] += dy; } });
		page.blocks.forEach(function (b) { if (sel.blocks.indexOf(b.id) >= 0) { b.x += dx; b.y += dy; } });
	};

	/* ---------- text ---------- */
	N.htmlText = function (html) {
		return String(html || "").replace(/<(br|\/p|\/div|\/li|\/h\d)[^>]*>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
	};
	N.pageText = function (page) {
		return (page && page.blocks || []).map(function (b) { return b.t === "text" ? N.htmlText(b.html) : b.t === "math" ? b.tex || "" : b.t === "embed" ? b.url || "" : b.name || ""; }).filter(Boolean).join("\n");
	};
	/* table of contents: blocks top to bottom (same row = left first); headings (h1-h3) inside text boxes,
	   and with all=true (or a page with no headings) every other box as a muted line too.
	   [{id, n (heading number inside the box, -1 = the box itself), lv 1-4, t, kind, y}] */
	N.tocItems = function (page, all) {
		var blocks = (page && page.blocks || []).slice().sort(function (a, b) { return Math.abs(a.y - b.y) < 16 ? a.x - b.x : a.y - b.y; });
		function heads(b) {
			var out = [], re = /<h([1-3])[^>]*>([\s\S]*?)<\/h\1>/gi, m;
			while ((m = re.exec(b.html || ""))) { var t = N.htmlText(m[2]).replace(/\s+/g, " ").trim(); if (t) out.push({ lv: +m[1], t: t }); }
			return out;
		}
		var any = blocks.some(function (b) { return b.t === "text" && heads(b).length; }), items = [];
		if (!any) all = true;
		blocks.forEach(function (b) {
			var hs = b.t === "text" ? heads(b) : [];
			hs.forEach(function (h, i) { items.push({ id: b.id, n: i, lv: h.lv, t: h.t.slice(0, 120), kind: "h", y: b.y }); });
			if (hs.length || !all) return;
			var t = "", kind = b.t;
			if (b.t === "text") t = N.htmlText(b.html).split("\n")[0];
			else if (b.t === "math") t = b.tex || "Equation";
			else if (b.t === "img") t = b.name || "Picture";
			else if (b.t === "video") t = b.name || "Video";
			else if (b.t === "embed") t = b.name || b.url || "Link";
			t = String(t).replace(/\s+/g, " ").trim(); if (!t) return;
			items.push({ id: b.id, n: -1, lv: 4, t: t.length > 70 ? t.slice(0, 68) + "\u2026" : t, kind: kind, y: b.y });
		});
		return items;
	};
	function fold(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); }
	/* every word must be in the title or the text; results: [{id, title, snip, inTitle}] (titles first) */
	N.search = function (L, texts, q) {
		var words = fold(q).split(/\s+/).filter(Boolean);
		if (!words.length) return [];
		var out = [];
		L.pages.forEach(function (p) {
			var t = fold(p.title), body = texts[p.id] || "", fb = fold(body), all = t + "\n" + fb;
			if (!words.every(function (w) { return all.indexOf(w) >= 0; })) return;
			var at = fb.indexOf(words[0]), snip = "";
			if (at >= 0) { var a = Math.max(0, at - 40); snip = (a ? "…" : "") + body.slice(a, at + 80).replace(/\s+/g, " ") + (at + 80 < body.length ? "…" : ""); }
			out.push({ id: p.id, title: N.untitled(p), snip: snip, inTitle: words.some(function (w) { return t.indexOf(w) >= 0; }) });
		});
		out.sort(function (a, b) { return (b.inTitle - a.inTitle) || a.title.localeCompare(b.title); });
		return out;
	};
	N.dateText = function (ms) {
		var d = new Date(ms), M = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
		var h = d.getHours(), m = d.getMinutes();
		return { date: M[d.getMonth()] + " " + d.getDate() + ", " + d.getFullYear(), time: ((h + 11) % 12 + 1) + ":" + (m < 10 ? "0" : "") + m + " " + (h < 12 ? "AM" : "PM") };
	};

	/* ---------- embeds ---------- */
	function tsec(t) {
		if (!t) return 0;
		if (/^\d+$/.test(t)) return +t;
		var m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(t); return m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0;
	}
	/* a pasted link -> {kind, url, src (iframe address, only for players we trust), start, host} */
	N.embedFor = function (raw) {
		var s = String(raw || "").trim(), u;
		if (!/^https?:\/\//i.test(s)) s = "https://" + s;
		try { u = new URL(s); } catch (e) { return null; }
		if (!/^https?:$/.test(u.protocol)) return null;
		var h = u.hostname.replace(/^(www|m|music)\./, ""), id = "", start = 0, src = "", kind = "link";
		if (h === "youtube.com" || h === "youtube-nocookie.com") {
			var mm = /^\/(?:shorts|live|embed)\/([\w-]{11})/.exec(u.pathname);
			id = mm ? mm[1] : (u.searchParams.get("v") || "");
			start = tsec(u.searchParams.get("t") || u.searchParams.get("start"));
		} else if (h === "youtu.be") { id = u.pathname.slice(1, 12); start = tsec(u.searchParams.get("t")); }
		if (/^[\w-]{11}$/.test(id)) { kind = "youtube"; src = "https://www.youtube-nocookie.com/embed/" + id + "?rel=0" + (start ? "&start=" + start : ""); }
		else if (h === "vimeo.com" || h === "player.vimeo.com") {
			var vm = /\/(?:video\/)?(\d{5,})(?:\/([0-9a-f]{6,}))?/.exec(u.pathname);
			if (vm) { kind = "vimeo"; src = "https://player.vimeo.com/video/" + vm[1] + (vm[2] || u.searchParams.get("h") ? "?h=" + (vm[2] || u.searchParams.get("h")) : ""); }
		} else if (h === "odysee.com") {
			var op = u.pathname.replace(/^\/\$\/embed/, "");
			if (/^\/@[^/]+\/[^/]+/.test(op)) { kind = "odysee"; src = "https://odysee.com/$/embed" + op.split("?")[0]; }
		} else if (h === "rumble.com" && /^\/embed\/[\w-]+/.test(u.pathname)) { kind = "rumble"; src = "https://rumble.com" + u.pathname.match(/^\/embed\/[\w-]+\/?/)[0]; }
		return { kind: kind, url: u.href, src: src, start: start, host: h };
	};

	/* ---------- OneNote import (Microsoft Graph) ---------- */
	/* split a multipart/mixed answer into [{type, headers, body}] */
	N.parseMultipart = function (body, ctype) {
		var m = /boundary="?([^";]+)"?/i.exec(ctype || "");
		if (!m) return [{ type: (ctype || "").split(";")[0], body: body }];
		var parts = String(body).split("--" + m[1]), out = [];
		parts.forEach(function (p) {
			if (!p || /^--\s*$/.test(p) || !p.trim()) return;
			p = p.replace(/^\r?\n/, "");
			var cut = p.search(/\r?\n\r?\n/); if (cut < 0) return;
			var head = p.slice(0, cut), rest = p.slice(cut).replace(/^\r?\n\r?\n/, "").replace(/\r?\n$/, "");
			var ty = /content-type:\s*([^;\r\n]+)/i.exec(head);
			out.push({ type: ty ? ty[1].trim().toLowerCase() : "", headers: head, body: rest });
		});
		return out;
	};
	function attr(tag, name) { var m = new RegExp("\\b" + name + "\\s*=\\s*\"([^\"]*)\"", "i").exec(tag) || new RegExp("\\b" + name + "\\s*=\\s*'([^']*)'", "i").exec(tag); return m ? m[1] : null; }
	/* InkML (OneNote's handwriting) -> strokes in px. Handles !, ' and " value qualifiers (explicit, first and second difference). */
	N.parseInkML = function (xml) {
		xml = String(xml || "");
		var brushes = {}, formats = {}, ctxFmt = {}, out = [];
		var brRe = /<(?:\w+:)?brush\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?brush>/g, b;
		while ((b = brRe.exec(xml))) {
			var bid = attr(b[1], "xml:id"), props = {}, pr, prRe = /<(?:\w+:)?brushProperty\b([^>]*)\/?>/g;
			while ((pr = prRe.exec(b[2]))) props[(attr(pr[1], "name") || "").toLowerCase()] = { v: attr(pr[1], "value"), u: (attr(pr[1], "units") || "").toLowerCase() };
			brushes[bid] = props;
		}
		var fmRe = /<(?:\w+:)?traceFormat\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?traceFormat>/g, f;
		function chans(body) {
			var ch = [], c, cRe = /<(?:\w+:)?channel\b([^>]*)\/?>/g;
			while ((c = cRe.exec(body))) ch.push({ name: (attr(c[1], "name") || "").toUpperCase(), max: +attr(c[1], "max") || 0, units: (attr(c[1], "units") || "").toLowerCase() });
			return ch;
		}
		while ((f = fmRe.exec(xml))) formats[attr(f[1], "xml:id") || "_"] = chans(f[2]);
		var cxRe = /<(?:\w+:)?context\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?context>/g, cx;
		while ((cx = cxRe.exec(xml))) {
			var tf = /<(?:\w+:)?traceFormat\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?traceFormat>/.exec(cx[2]);
			ctxFmt[attr(cx[1], "xml:id")] = tf ? chans(tf[2]) : null;
		}
		var defFmt = formats[Object.keys(formats)[0]] || [{ name: "X", units: "himetric" }, { name: "Y", units: "himetric" }];
		var trRe = /<(?:\w+:)?trace\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?trace>/g, t;
		while ((t = trRe.exec(xml))) {
			var cref = (attr(t[1], "contextRef") || "").replace(/^#/, ""), bref = (attr(t[1], "brushRef") || "").replace(/^#/, "");
			var fmt = (cref && ctxFmt[cref]) || defFmt, n = fmt.length, ix = -1, iy = -1, iff = -1;
			fmt.forEach(function (c, k) { if (c.name === "X") ix = k; else if (c.name === "Y") iy = k; else if (c.name === "F") iff = k; });
			if (ix < 0 || iy < 0) continue;
			var scale = /himetric/.test(fmt[ix].units || "himetric") || !fmt[ix].units ? N.PX_PER_HIMETRIC : /cm/.test(fmt[ix].units) ? 96 / 2.54 : /mm/.test(fmt[ix].units) ? 96 / 25.4 : /in/.test(fmt[ix].units) ? 96 : 1;
			var fmax = iff >= 0 ? (fmt[iff].max || 32767) : 1;
			var mode = [], last = [], d1 = [], pts = [];
			for (var k0 = 0; k0 < n; k0++) { mode[k0] = "!"; last[k0] = 0; d1[k0] = 0; }
			String(t[2]).split(",").forEach(function (pt) {
				var toks = pt.match(/[!'"]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) || [], vals = [], k = 0, q = null;
				for (var j = 0; j < toks.length && k < n; j++) {
					var tk = toks[j];
					if (tk === "!" || tk === "'" || tk === '"') { q = tk; continue; }
					if (q) { mode[k] = q; q = null; }
					var v = +tk, val;
					if (mode[k] === "'") { d1[k] = v; val = last[k] + v; }
					else if (mode[k] === '"') { d1[k] = d1[k] + v; val = last[k] + d1[k]; }
					else { d1[k] = v - last[k]; val = v; }
					last[k] = val; vals[k] = val; k++;
				}
				if (k > Math.max(ix, iy)) pts.push(vals[ix] * scale, vals[iy] * scale, iff >= 0 && vals[iff] != null ? Math.max(0, Math.min(1, vals[iff] / fmax)) : 0.5);
			});
			if (!pts.length) continue;
			var br = brushes[bref] || {}, w = br.width ? +br.width.v : 0.05, wu = br.width ? br.width.u : "cm";
			var wpx = wu === "himetric" ? w * N.PX_PER_HIMETRIC : wu === "mm" ? w * 96 / 25.4 : wu === "in" ? w * 96 : w * 96 / 2.54;
			var col = br.color && br.color.v ? br.color.v : "#000000", tr = br.transparency ? +br.transparency.v : 0;
			var hl = tr > 0 || (br.tip && /rect/i.test(br.tip.v || ""));
			out.push({ id: N.uid(), k: hl ? "hl" : "pen", c: /^#[0-9a-f]{6}$/i.test(col) ? (/^#000000$/.test(col) ? "auto" : col.toLowerCase()) : "auto", s: Math.max(0.5, Math.min(60, wpx || 2)), p: N.round(pts) });
		}
		return out;
	};
	/* "position:absolute;left:48px;top:120px;width:624px" -> {x, y, w} */
	N.absPos = function (style) {
		var s = String(style || ""), g = function (k) { var m = new RegExp("(?:^|;)\\s*" + k + "\\s*:\\s*(-?[\\d.]+)px", "i").exec(s); return m ? +m[1] : null; };
		return { x: g("left"), y: g("top"), w: g("width"), h: g("height") };
	};

	/* ---------- backup / merge ---------- */
	/* the .mesnotes payload: every page of the library plus the trash's pages (a page purged from the trash is left out) */
	N.backup = function (L, pages) { var want = N.wanted(L), out = {}; Object.keys(pages).forEach(function (k) { if (want[k]) out[k] = pages[k]; }); return { app: "mes-notes", v: 1, saved: Date.now(), lib: L, pages: out }; };
	/* want(id, u) (optional): read only the pages it says yes to (a big notes file is not normalised in full on every look) */
	N.readBackup = function (o, want) {
		if (typeof o === "string") o = JSON.parse(o);
		if (!o || o.app !== "mes-notes") throw new Error("This is not a MES Notes file.");
		var pages = {}, us = {}; Object.keys(o.pages || {}).forEach(function (k) { us[k] = +(o.pages[k] || {}).u || 0; if (!want || want(k, us[k])) pages[k] = N.normPage(o.pages[k], k); });
		return { lib: N.normalize(o.lib), pages: pages, us: us };
	};
	/* library B into library A, in place (the page holds on to A's objects): newest u wins per item, a deletion wins over older edits.
	   A page that goes away without a trash entry (deleted by an older copy of the app) gets one here. -> true when A changed */
	N.mergeInto = function (A, B, now) {
		var ch = false; now = now || Date.now();
		Object.keys(B.tomb || {}).forEach(function (k) { if (!(A.tomb[k] >= B.tomb[k])) { A.tomb[k] = B.tomb[k]; ch = true; } });
		var tr = {}; A.trash.forEach(function (t) { tr[t.id] = t; });
		(B.trash || []).forEach(function (t) {
			var m = tr[t.id];
			if (!m) { m = Object.assign({}, t); tr[t.id] = m; A.trash.push(m); ch = true; }
			else if (t.del > m.del || (t.del === m.del && (t.x || 0) > (m.x || 0))) { Object.keys(m).forEach(function (k) { delete m[k]; }); Object.assign(m, t); ch = true; }
		});
		["pages", "secs", "books"].forEach(function (kind) {   // pages first: a trash entry needs their section's name
			var map = {}, list = A[kind]; list.forEach(function (x) { map[x.id] = x; });
			(B[kind] || []).forEach(function (y) {
				if (A.tomb[y.id] >= y.u) return;
				var x = map[y.id];
				if (!x) { x = Object.assign({}, y); map[y.id] = x; list.push(x); ch = true; }
				else if (y.u > x.u) { Object.keys(x).forEach(function (k) { delete x[k]; }); Object.assign(x, y); ch = true; }
			});
			var gone = list.filter(function (x) { return A.tomb[x.id] >= x.u; });
			if (gone.length) {
				if (kind === "pages") gone.forEach(function (p) { if (!tr[p.id]) { var e = N.trashEntry(A, p, A.tomb[p.id], "d" + A.tomb[p.id], ""); tr[p.id] = e; A.trash.push(e); } });
				A[kind] = list.filter(function (x) { return gone.indexOf(x) < 0; }); ch = true;
			}
		});
		/* a page that is back (undo, restore, edited after the deletion) is not in the trash */
		var live = {}; A.pages.forEach(function (p) { live[p.id] = 1; });
		var n = A.trash.length; A.trash = A.trash.filter(function (t) { return !live[t.id]; }); if (A.trash.length !== n) ch = true;
		var cut = now - 400 * 864e5; Object.keys(A.tomb).forEach(function (k) { if (A.tomb[k] < cut) delete A.tomb[k]; });
		/* never without a notebook or a section; pages of a section that is gone go to the first one */
		var F = N.normalize(A); if (!A.books.length) A.books = F.books; if (!A.secs.length) A.secs = F.secs;
		A.secs.forEach(function (s) { if (!N.find(A.books, s.book)) s.book = A.books[0].id; });
		A.pages.forEach(function (p) { if (!N.find(A.secs, p.sec)) p.sec = A.secs[0].id; });
		return ch;
	};
	/* two libraries -> a new one, with their pages (newer u) */
	N.merge = function (A, B, pa, pb) {
		var L = N.normalize(JSON.parse(JSON.stringify(A))), pages = {}; N.mergeInto(L, N.normalize(B));
		var keep = N.wanted(L);
		[pa || {}, pb || {}].forEach(function (src) { Object.keys(src).forEach(function (k) { if (keep[k] && (!pages[k] || (src[k].u || 0) > (pages[k].u || 0))) pages[k] = src[k]; }); });
		return { lib: L, pages: pages };
	};
	N.wanted = function (L) { var o = {}; L.pages.forEach(function (p) { o[p.id] = 1; }); L.trash.forEach(function (t) { if (!t.x) o[t.id] = 1; }); return o; };
	/* key = the picture shown; okey / ekey = the untouched original and the edits made to it (data-okey / data-ekey inside a text) */
	N.blobKeys = function (pages) {
		var out = {};
		Object.keys(pages).forEach(function (k) {
			(pages[k].blocks || []).forEach(function (b) { [b.key, b.okey, b.ekey].forEach(function (x) { if (x) out[x] = 1; }); var re = /data-[oe]?key="([\w-]+)"/g, m; while ((m = re.exec(b.html || ""))) out[m[1]] = 1; });
		});
		return Object.keys(out);
	};
	function hash(h, s) { for (var i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }
	/* a fingerprint of the library: the same whatever order the lists are in (two browsers keep them in different orders) */
	N.sig = function (L) {
		var a = []; ["books", "secs", "pages"].forEach(function (k) { L[k].forEach(function (x) { a.push(x.id + ":" + x.u); }); });
		L.trash.forEach(function (t) { a.push("t" + t.id + ":" + t.del + ":" + (t.x || 0)); }); Object.keys(L.tomb).forEach(function (k) { a.push("d" + k + ":" + L.tomb[k]); });
		a.sort(); var s = a.join("|"); return a.length + ":" + hash(2166136261, s) + ":" + hash(5381, s);
	};

	/* ---------- two copies of one page (two tabs, two browsers) ---------- */
	N.cleanHtml = function (h) { return String(h || "").replace(/\u200B/g, "").replace(/<img\b[^>]*>/gi, function (t) { return /\bdata-key=/.test(t) ? t.replace(/\ssrc="blob:[^"]*"/, "") : t; })
		/* an equation: only its LaTeX is kept, not the drawing */
		.replace(/<span\b[^>]*\bdata-tex="([^"]*)"[^>]*>[\s\S]*?<\/span>/gi, function (m, t) { return '<span class="nt-eq" contenteditable="false" data-tex="' + t + '">' + t.replace(/&quot;/g, '"') + "</span>"; }); };
	N.itemSig = function (o) {
		if (o.p) { var h = hash(2166136261, o.k + o.c + o.s), p = o.p; for (var i = 0; i < p.length; i++) h = Math.imul(h ^ Math.round(p[i] * 100), 16777619); return "s" + p.length + ":" + (h >>> 0); }
		var k = Object.keys(o).filter(function (x) { return x[0] !== "_"; }).sort(), t = k.map(function (x) { return x + "=" + o[x]; }).join("\u0001"); return "b" + t.length + ":" + hash(2166136261, t) + ":" + hash(5381, t);
	};
	N.pageSigs = function (page) { var m = {}; page.blocks.concat(page.ink).forEach(function (o) { m[o.id] = N.itemSig(o); }); return { bg: page.bg, m: m }; };
	/* base = pageSigs of the copy both started from; -> {blocks, ink, bg, took: ids that now show the other copy's version (or came from
	   it), gone: ids the other copy removed, mine: true when the result still differs from theirs}. Changed on both sides = the newer page
	   (always mine with keepMine). */
	N.mergePage = function (base, mine, theirs, keepMine) {
		var took = [], gone = [], differ = false, newer = keepMine || !(theirs.u > mine.u);
		function lists(a, b) {
			var bm = {}, am = {}, out = []; b.forEach(function (o) { bm[o.id] = o; });
			a.forEach(function (o) {
				am[o.id] = 1; var t = bm[o.id], s = N.itemSig(o), b0 = base.m[o.id];
				if (!t) { if (b0 && b0 === s) gone.push(o.id); else { out.push(o); differ = true; } return; }
				var ts = N.itemSig(t);
				if (ts === s) { out.push(o); return; }
				if (s === b0 || (ts !== b0 && !newer)) { out.push(t); took.push(t.id); } else { out.push(o); differ = true; }
			});
			b.forEach(function (o) { if (am[o.id]) return; var b0 = base.m[o.id]; if (b0 && b0 === N.itemSig(o)) { differ = true; return; } out.push(o); took.push(o.id); });
			return out;
		}
		var bl = lists(mine.blocks, theirs.blocks), ink = lists(mine.ink, theirs.ink), bg = mine.bg;
		if (mine.bg !== theirs.bg) { if (mine.bg === base.bg) bg = theirs.bg; else differ = true; }
		return { blocks: bl, ink: ink, bg: bg, took: took, gone: gone, mine: differ };
	};

	/* ---------- trash (30 days) ---------- */
	N.TRASH_DAYS = 30;
	/* an entry = the page's own meta + the names it needs to go back where it was: sn / sc / so section name, colour, order; bk / bn / bc
	   notebook; del = when, g = deleted together, gl = what was deleted ("Section "Limits""), x = removed for good (kept as a stub so another
	   computer's copy does not bring it back) */
	N.trashEntry = function (L, p, del, g, gl) {
		var s = N.find(L.secs, p.sec) || {}, b = N.find(L.books, s.book) || {}, e = Object.assign({}, p, { sn: s.name || "", sc: s.color || "", so: s.o || 1, bk: s.book || "", bn: b.name || "", bc: b.color || "", del: del, g: g, gl: gl || "" });
		return e;
	};
	/* delete pages (metas) from the library: into the trash */
	N.trashPages = function (L, metas, label, now) {
		var g = "g" + now + N.uid(4), ids = {}, es = metas.map(function (p) { ids[p.id] = 1; L.tomb[p.id] = now; return N.trashEntry(L, p, now, g, label); });
		L.trash = L.trash.filter(function (t) { return !ids[t.id]; }).concat(es);
		L.pages = L.pages.filter(function (p) { return !ids[p.id]; });
		return g;
	};
	/* put pages back; their section / notebook is made again when it is gone. -> the metas */
	N.trashRestore = function (L, ids, now) {
		var out = [];
		L.trash.filter(function (t) { return ids.indexOf(t.id) >= 0 && !t.x; }).sort(byO).forEach(function (t) {
			var b = N.find(L.books, t.bk);
			if (!N.find(L.secs, t.sec)) {
				if (!b) { b = { id: t.bk || N.uid(), name: t.bn || "Notebook", color: t.bc || N.COLORS[2], c: now, u: now }; L.books.push(b); delete L.tomb[b.id]; }
				L.secs.push({ id: t.sec || N.uid(), book: b.id, name: t.sn || "Restored pages", color: t.sc || N.COLORS[0], o: t.so || 1, c: now, u: now }); delete L.tomb[t.sec];
			}
			var p = { id: t.id, sec: t.sec, title: t.title, lv: t.lv, o: t.o, c: t.c, u: now }; if (t.ext) p.ext = t.ext;
			delete L.tomb[t.id]; L.pages.push(p); out.push(p);
		});
		L.trash = L.trash.filter(function (t) { return !out.some(function (p) { return p.id === t.id; }); });
		return out;
	};
	/* for good: the ids given, or (ids null) everything older than 30 days. -> the ids whose content can go */
	N.trashPurge = function (L, ids, now) {
		var out = [], cut = now - N.TRASH_DAYS * 864e5;
		L.trash.forEach(function (t) { if (!t.x && (ids ? ids.indexOf(t.id) >= 0 : t.del < cut)) { t.x = now; t.title = ""; out.push(t.id); } });
		L.trash = L.trash.filter(function (t) { return !(t.x && t.del < cut - 5 * 864e5); });
		return out;
	};
	N.trashList = function (L) { return L.trash.filter(function (t) { return !t.x; }).sort(function (a, b) { return b.del - a.del || byO(a, b); }); };
	N.daysLeft = function (del, now) { return Math.max(0, Math.ceil((del + N.TRASH_DAYS * 864e5 - now) / 864e5)); };

	/* ---------- page versions ---------- */
	/* how long versions stay: every one of the last day, then one an hour (a week), one a day (90 days), one a week; at most max. The newest
	   of each slot is kept; starred ones always. list = [{k, t, star}] of ONE page -> the keys to drop */
	N.thinVersions = function (list, now, max) {
		var a = list.slice().sort(function (x, y) { return y.t - x.t; }), slot = {}, kept = 0, drop = [];
		a.forEach(function (v) {
			if (v.star) return; var age = now - v.t, w = age < 864e5 ? "" : age < 7 * 864e5 ? "h" + Math.floor(v.t / 36e5) : age < 90 * 864e5 ? "d" + Math.floor(v.t / 864e5) : "w" + Math.floor(v.t / (7 * 864e5));
			if ((w && slot[w]) || kept >= (max || 60)) { drop.push(v.k); return; } if (w) slot[w] = 1; kept++;
		});
		return drop;
	};
	N.pageSize = function (p) { var n = 0; p.blocks.forEach(function (b) { n += b.t === "text" ? N.htmlText(b.html).length : 60; }); return { ink: p.ink.length, text: n }; };
	/* a lot was removed in one go: keep what was there, whatever the clock says */
	N.bigLoss = function (a, b) { var x = N.pageSize(a), y = N.pageSize(b); return (x.ink >= 15 && y.ink < x.ink * 0.75) || (x.text >= 200 && y.text < x.text * 0.75); };
	N.VER_EVERY = 10 * 6e4;

	/* ---------- handwriting that moves with the text ---------- */
	/* The text box `id` grew by d (px, < 0 = shrank) at the line whose edge is thr. Ink is taken in groups (strokes that touch or nearly touch
	   vertically, and the pictures they are written on, stay together): a group whose middle is below thr moves by d. When text went away
	   (d < 0), thr is where the removed part ended and from is where it began: what sat inside it closes up to `from`. Ink over another
	   text box belongs to that box. Text boxes right under this one move too, with their own ink.
	   h = {blockId: height before}; -> {ink: {id: dy}, blocks: {id: dy}} */
	N.followMoves = function (page, h, id, thr, from, d) {
		var out = { ink: {}, blocks: {}, n: 0 }, me = N.find(page.blocks, id); if (!me || !d) return out;
		var texts = page.blocks.filter(function (b) { return b.t === "text" && b.id !== id; }), hh = function (b) { return h[b.id] || b.h || 40; }, bot = me.y + hh(me), carried = {};
		texts.forEach(function (b) { if (b.y >= bot - 4 && b.x < me.x + me.w && b.x + b.w > me.x) { carried[b.id] = 1; out.blocks[b.id] = d; out.n++; } });
		function owner(x, y) { for (var i = 0; i < texts.length; i++) { var b = texts[i]; if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + hh(b)) return b.id; } return ""; }
		var items = [];
		page.ink.forEach(function (s) { var r = N.strokeBox(s); items.push({ k: "ink", id: s.id, a: r.y, b: r.y + r.h, o: owner(r.x + r.w / 2, r.y + r.h / 2) }); });
		page.blocks.forEach(function (b) { if (b.t !== "text") items.push({ k: "blocks", id: b.id, a: b.y, b: b.y + hh(b), o: owner(b.x + b.w / 2, b.y + hh(b) / 2) }); });
		items.forEach(function (it) { if (carried[it.o]) { out[it.k][it.id] = d; out.n++; } });
		items = items.filter(function (it) { return !it.o; }).sort(function (x, y) { return x.a - y.a; });
		var groups = [], g = null;
		items.forEach(function (it) { if (!g || it.a > g.b + 6) { g = { a: it.a, b: it.b, l: [] }; groups.push(g); } g.l.push(it); g.b = Math.max(g.b, it.b); });
		groups.forEach(function (q) {
			var mid = (q.a + q.b) / 2, dy = 0;
			if (mid >= thr) dy = d; else if (d < 0 && mid > from) dy = Math.min(0, Math.max(d, from - q.a));
			if (dy) q.l.forEach(function (it) { out[it.k][it.id] = dy; out.n++; });
		});
		return out;
	};

	/* Type maths, then "=" and a space (or Enter): like OneNote, the sum before the "=" is worked out.
	 * line = the text of the line up to the caret (it must end with "=", spaces allowed before it);
	 * evaluate = a safe expression evaluator (the MES Calculator's MC.evaluate, radians like OneNote); fmt formats the number.
	 * Returns {expr, value, text} or null when there is nothing to work out. */
	N.CALC_MAX = 200;
	N.autoCalc = function (line, evaluate, fmt) {
		if (typeof line !== "string" || typeof evaluate !== "function") return null;
		line = line.replace(/\u00a0/g, " ");
		var m = /^([\s\S]*?)\s*=\s*$/.exec(line);
		if (!m) return null;
		var s = m[1];
		if (!s || /[=<>≠≤≥]$/.test(s) || /!=\s*$/.test(line)) return null;   // ==, <=, >=, != are not sums (but "5! =" is)
		if (s.length > N.CALC_MAX) s = s.slice(s.length - N.CALC_MAX);
		for (var i = 0; i < s.length; i++) {
			if (i > 0 && !/[\s:;=?"“”'‘’]/.test(s[i - 1])) continue;    // a sum starts at the line start or after a space / colon / "="
			var ex = s.slice(i).trim();
			if (!ex || !/^[-+(\d.√π]|^[a-z]/i.test(ex)) continue;
			// a sum needs an operator or a function call; a bare number or word is not worked out ("Year 2026 =", "x =")
			if (!/[\d)πe.]\s*[-+*/^×÷·%!]|[-+*/^×÷·]\s*[\d(.a-zπ√]|[a-z]\s*\(|√|^-\s*[\d(]/i.test(ex)) continue;
			if (/[=<>]/.test(ex)) continue;
			var v;
			try { v = evaluate(ex, { deg: false }); } catch (e) { continue; }
			if (typeof v === "bigint") v = Number(v);
			if (typeof v !== "number" || !isFinite(v)) return null;
			var txt = fmt ? fmt(v) : String(+v.toPrecision(12));
			return { expr: ex, value: v, text: txt };
		}
		return null;
	};
	/* what to put after the "=": "4*5=" -> "20", "4*5 =" -> " 20" (copies the space before the "=") */
	N.calcInsert = function (line, text) {
		line = line.replace(/\u00a0/g, " ");
		var m = /(\s?)=\s*$/.exec(line), spaced = !!(m && m[1]), after = /=\s+$/.test(line);
		return (spaced && !after ? " " : "") + text;
	};

	root.MESNotes = N;
	/* how strongly a laser line still glows ms after it was drawn, when it stays for total ms: full, then fading out at the end */
	N.laserAlpha = function (ms, total) { var f = Math.min(700, total * 0.5); return ms >= total ? 0 : ms <= total - f ? 1 : (total - ms) / f; };
	/* names of keys. mode "" = as written, "mac" = Mac keyboard, "pc" = a PC (Windows) keyboard plugged into a Mac: its Windows key is Cmd.
	   keyText: words of the page, where "Ctrl" stands for the main key (Cmd on a Mac). keyName: a key someone pressed, where Ctrl is Ctrl. */
	N.keyText = function (s, mode) {
		if (!mode) return s;
		return String(s).replace(/\bCtrl\b/g, mode === "pc" ? "Windows" : "Cmd").replace(/\bAlt\b/g, mode === "pc" ? "Alt" : "Option");
	};
	N.keyName = function (k, mode) {
		k = String(k || ""); if (!mode) return k;
		if (mode === "mac") return k.replace(/^((?:Ctrl\+)?)Alt\+/, "$1Option+");
		return /(^|\+)Cmd\+/.test(k) ? "Windows+" + k.replace(/(^|\+)Cmd\+/, "$1") : k;
	};
	if (typeof module === "object" && module.exports) module.exports = N;
})(typeof window !== "undefined" ? window : globalThis);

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
		if (!est || !(est.quota > 0) || est.usage > est.quota) return null;   // more kept than allowed: the device's number is made up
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
				var t = d.transaction(stores, mode), out; t.oncomplete = function () { res(out); }; t.onerror = t.onabort = function () { rej(t.error || new Error("the device stopped the write")); };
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
			if (!a.length) throw new Error("The video of “" + r.name + "” is no longer in this device.");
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
	/* ask the device not to clear this site's storage by itself when the disk runs low */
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
	/* the video with its sections in it, for a copy that leaves this device (nothing is read, the box is only put behind it) */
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
	 * Call it inside the click. onBlocked(url) when the device refuses the new tab. */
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

	/* ---------- in the device ---------- */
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

/* MES Notes: record a video (window.NTRecord(api)).
 * "This notes page" = share this tab (getDisplayMedia, preferCurrentTab) cropped to the page area with Region Capture where the device
 * has it (Chrome / Edge / Brave on a computer), so only the page, the pen dot and the camera circle are filmed.
 * "A screen or window" = any screen / window, with the computer's sound where the device offers it (systemAudio).
 * Sound: microphone + the shared sound, mixed with Web Audio. MediaRecorder writes MP4 where it can, else WebM. Uses MESRec (screen-recorder lib). */
(function () {
	"use strict";
	window.NTRecord = function (api) {
		var $ = api.$, R = window.MESRec, ui = api.ui, RL = window.MESNotesRecs, RP = RL && RL.pure;
		if (!R || !RL || !RL.take) return;
		var KEY = "mes-notes:rec", o = { what: "page", mic: "default", sys: true, cam: false, hide: true, count: true, fmt: "mp4", keys: null, secgo: false, pw: 0, ph: 0, max: false, dest: "", free: false, stay: true };
		try { Object.assign(o, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) { /* ignore */ }
		/* keyboard shortcuts for recording: MES's own default is F4 = pause / resume and F3 = new section, everything else off */
		var KEYACTS = [["pause", "Pause / resume"], ["section", "New section (a named mark, see below)"], ["check", "Check the recording so far (pauses it)"], ["start", "Start / stop recording"], ["restart", "Start the take again (throw this one away)"], ["shot", "Screenshot of the page (PNG)"]];
		function mesKeys() { return { pause: "F4", section: "F3", check: "", start: "", restart: "", shot: "" }; }
		if (!o.keys || typeof o.keys !== "object") o.keys = mesKeys();
		if (o.keys.section == null) o.keys.section = Object.keys(o.keys).some(function (a) { return o.keys[a] === "F3"; }) ? "" : "F3";   // settings saved before sections existed
		function keyName(e) {
			var k = e.key; if (!k || /^(Control|Shift|Alt|Meta|OS|Dead|Unidentified|Process)$/.test(k)) return "";
			if (k === " ") k = "Space"; else if (k.length === 1) k = k.toUpperCase();
			return (e.ctrlKey ? "Ctrl+" : "") + (e.altKey ? "Alt+" : "") + (e.shiftKey ? "Shift+" : "") + (e.metaKey ? "Cmd+" : "") + k;
		}
		var capturing = "";
		function paintKeys() {
			var box = $("nt-rkeys"); if (!box) return;
			box.innerHTML = KEYACTS.map(function (a) { var k = o.keys[a[0]] || ""; return '<div class="nt-keyrow"><span>' + api.esc(a[1]) + '</span><kbd class="nt-kname' + (k ? "" : " is-off") + '">' + (capturing === a[0] ? "Press a key…" : api.esc(k ? api.keyName(k) : "Off")) + '</kbd><button type="button" class="nt-b" data-kset="' + a[0] + '">' + (capturing === a[0] ? "Cancel" : "Change") + '</button>' + (k ? '<button type="button" class="nt-b" data-koff="' + a[0] + '" title="Turn this shortcut off">Off</button>' : "") + "</div>"; }).join("") +
				'<div class="nt-keyrow"><button type="button" class="nt-b" data-kdef="1">Back to MES settings (F4 = pause, F3 = new section, the rest off)</button></div>';
		}
		api.recKeys = paintKeys;
		$("nt-rkeys").addEventListener("click", function (e) {
			var b = e.target.closest("button"); if (!b) return;
			if (b.dataset.kset) capturing = capturing === b.dataset.kset ? "" : b.dataset.kset;
			else if (b.dataset.koff) { o.keys[b.dataset.koff] = ""; save(); }
			else if (b.dataset.kdef) { o.keys = mesKeys(); capturing = ""; save(); }
			paintKeys();
		});
		/* one listener, before the page's own keys: catches a new shortcut while "Press a key…" shows, then runs the shortcuts */
		window.addEventListener("keydown", onKey, true);
		function onKey(e) {
			if (capturing) {
				if (e.key === "Escape") { capturing = ""; paintKeys(); e.preventDefault(); e.stopPropagation(); return; }
				var n = keyName(e); if (!n) return;
				e.preventDefault(); e.stopPropagation();
				Object.keys(o.keys).forEach(function (a) { if (o.keys[a] === n) o.keys[a] = ""; });
				o.keys[capturing] = n; capturing = ""; save(); paintKeys(); return;
			}
			if (e.key === "Escape" && popEl.classList.contains("nt-pop--max")) { e.preventDefault(); e.stopPropagation(); setMax(false); return; }   // first Esc: back to the window, not closed
			var name = keyName(e); if (!name || e.repeat) return;
			var act = Object.keys(o.keys).filter(function (a) { return o.keys[a] === name; })[0]; if (!act) return;
			var t = e.target, typing = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
			/* plain letters, digits and Space stay typing keys while you type in a box */
			if (typing && !/^F\d+$/.test(name) && !/^(Ctrl|Alt|Cmd)\+/.test(name)) return;
			if (!rec && act !== "start") return;
			e.preventDefault(); e.stopPropagation();
			if (act === "pause") pause(); else if (act === "section") section(); else if (act === "check") check(); else if (act === "start") { if (rec) stop(); else start(); } else if (act === "restart") restart(); else if (act === "shot") shot();
		}
		/* the record keys, on <html> for the MES Recorder Keys extension, which passes them on from other tabs while recording */
		function pubKeys() { var C = { pause: "pause", section: "section", start: "stop", restart: "restart", shot: "shot" }; document.documentElement.dataset.mesRecKeys = JSON.stringify(Object.keys(o.keys).filter(function (a) { return o.keys[a] && C[a]; }).map(function (a) { return { k: o.keys[a], c: C[a] }; })); }
		function save() { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { /* ignore */ } pubKeys(); }
		pubKeys();
		var canShare = !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia);
		var rec = null, timer = new R.Timer(), tick = 0, camStream = null, meterStop = null, panesBefore = true;

		function paint() {
			$("nt-rwhat").querySelectorAll("button").forEach(function (b) { b.classList.toggle("is-on", b.dataset.v === o.what); });
			$("nt-rwhatnote").textContent = o.what === "page"
				? "Your device asks what to share: pick this tab (" + (window.CropTarget ? "only the page is kept, without the lists and buttons" : "your device films the whole tab") + "). Videos playing on the page are recorded with their sound."
				: "Your device asks which screen or window to share. To record the computer's sound, share a whole screen and tick “Also share system audio” (Windows, ChromeOS and newer Macs; if there is no such switch, only a browser tab's sound can be shared)." +
				/* Chrome on a Mac hands the choice to macOS's own picker (a tinted screen with "Share Entire Screen" and Cancel). When that one offers no way to say yes, the page can't help: only Chrome's own picker can */
				(/Macintosh/.test(navigator.userAgent) && !navigator.brave && /Chrome\//.test(navigator.userAgent) ? " Chrome on a Mac: if the screen turns blue with only a Cancel button, click the middle of the screen you want. If nothing happens, open chrome://flags/#use-sc-content-sharing-picker, choose Disabled and relaunch Chrome." : "");
			$("nt-rsyslab").textContent = o.what === "page" ? "Record the sound of videos playing on the page" : "Record the computer's sound (if your device offers it)";
			$("nt-rsys").checked = o.sys; $("nt-rcam").checked = o.cam; $("nt-rhide").checked = o.hide; $("nt-rcount").checked = o.count; $("nt-rsecgo").checked = o.secgo; $("nt-rstay").checked = o.stay !== false; $("nt-rfmt").value = o.fmt;
			$("nt-rhide").closest("label").hidden = o.what !== "page";
			paintKeys(); paintDest(); paintShare();
		}
		$("nt-rwhat").onclick = function (e) { var b = e.target.closest("button"); if (b) { o.what = b.dataset.v; save(); paint(); } };
		[["nt-rsys", "sys"], ["nt-rcam", "cam"], ["nt-rhide", "hide"], ["nt-rcount", "count"], ["nt-rsecgo", "secgo"], ["nt-rstay", "stay"]].forEach(function (x) { $(x[0]).onchange = function () { o[x[1]] = this.checked; save(); if (x[1] === "stay" && !o.stay && !rec) unshare(); paintShare(); if (x[1] === "cam") camera(o.cam); }; });
		$("nt-rfmt").onchange = function () { o.fmt = this.value; save(); };
		$("nt-rmic").onchange = function () { o.mic = this.value; save(); meter(); };

		function listMics() {
			if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
			navigator.mediaDevices.enumerateDevices().then(function (ds) {
				var mics = ds.filter(function (d) { return d.kind === "audioinput"; }), sel = $("nt-rmic");
				sel.innerHTML = '<option value="">No microphone</option><option value="default">Default microphone</option>' + mics.filter(function (d) { return d.deviceId && d.deviceId !== "default"; }).map(function (d, i) { return '<option value="' + api.esc(d.deviceId) + '">' + api.esc(d.label || "Microphone " + (i + 1)) + "</option>"; }).join("");
				sel.value = Array.prototype.some.call(sel.options, function (x) { return x.value === o.mic; }) ? o.mic : "default";
				if (window.MESSelect && sel.options.length >= 10 && !sel.__mss) { sel.__mss = 1; window.MESSelect.enhance(sel); }
			});
		}
		function micStream() {
			if (!o.mic) return Promise.resolve(null);
			var c = { echoCancellation: true, noiseSuppression: true, autoGainControl: true }; if (o.mic !== "default") c.deviceId = { exact: o.mic };
			return navigator.mediaDevices.getUserMedia({ audio: c }).then(function (s) { listMics(); return s; });
		}
		/* a small live level bar while the panel is open */
		function meter() {
			if (meterStop) meterStop();
			if (!o.mic || $("nt-recp").hidden || rec) return;
			micStream().then(function (s) {
				if (!s) return; var ac = new AudioContext(), an = ac.createAnalyser(); an.fftSize = 512; ac.createMediaStreamSource(s).connect(an);
				var d = new Float32Array(an.fftSize), cv = $("nt-rmeter"), x = cv.getContext("2d"), on = true;
				(function draw() { if (!on) return; an.getFloatTimeDomainData(d); var sum = 0; for (var i = 0; i < d.length; i++) sum += d[i] * d[i]; var v = R.meter(Math.sqrt(sum / d.length)); x.clearRect(0, 0, cv.width, cv.height); x.fillStyle = v > 0.92 ? "#e11" : v > 0.7 ? "#e8a400" : "#2e9d3b"; x.fillRect(0, 0, cv.width * v, cv.height); requestAnimationFrame(draw); })();
				meterStop = function () { on = false; s.getTracks().forEach(function (t) { t.stop(); }); ac.close(); meterStop = null; };
			}).catch(function () { /* no permission yet */ });
		}
		/* camera circle inside the page area (so it is in the recording); drag to move */
		function camera(on) {
			var box = $("nt-cam"), v = box.querySelector("video");
			if (!on) { if (camStream) camStream.getTracks().forEach(function (t) { t.stop(); }); camStream = null; box.hidden = true; return; }
			navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 640 } } }).then(function (s) { camStream = s; v.srcObject = s; box.hidden = false; }).catch(function (e) { o.cam = false; save(); paint(); api.toast("No camera: " + (e.message || e)); });
		}
		(function camDrag() {
			var box = $("nt-cam");
			box.addEventListener("pointerdown", function (e) {
				e.preventDefault(); box.setPointerCapture(e.pointerId); var sr = api.stage.getBoundingClientRect(), b = box.getBoundingClientRect(), dx = e.clientX - b.left, dy = e.clientY - b.top;
				function mv(ev) { box.style.left = Math.max(0, Math.min(sr.width - b.width, ev.clientX - sr.left - dx)) + "px"; box.style.top = Math.max(0, Math.min(sr.height - b.height, ev.clientY - sr.top - dy)) + "px"; box.style.right = box.style.bottom = "auto"; }
				function up() { box.removeEventListener("pointermove", mv); box.removeEventListener("pointerup", up); }
				box.addEventListener("pointermove", mv); box.addEventListener("pointerup", up);
			});
			box.addEventListener("wheel", function (e) { e.preventDefault(); var w = Math.max(90, Math.min(420, box.offsetWidth * (e.deltaY < 0 ? 1.1 : 0.9))); box.style.width = box.style.height = w + "px"; }, { passive: false });
		})();

		$("nt-recbtn").onclick = function () {
			if (rec) { stop(); return; } if (starting) return;
			if (!canShare) { api.toast("This device can't record the screen. Use Chrome, Edge or Brave on a computer."); return; }
			api.openPop("nt-recp"); paint(); paintRecs(); listMics(); meter(); paintRoom();
		};
		$("nt-recp").querySelector("[data-close]").addEventListener("click", function () { setMax(false); if (meterStop) meterStop(); });
		$("nt-rgo").onclick = start;
		$("nt-recstop").onclick = function () { stop(); };
		$("nt-recpause").onclick = function () { pause(); };
		$("nt-recsec").onclick = function () { section(); }; $("nt-reccheck").onclick = check;
		$("nt-recpip").onclick = popOut;
		api.recKey = function () { return false; };

		/* ---------- the share kept open after Stop (option "stay"). A page can't tell the device which screen to pick, and the device leaves
		   full screen to ask; so the picked one stays shared (paused: no pictures are taken) and the next recording uses it straight away. ---------- */
		var held = null;   // {s: the MediaStream, what, sys, box}
		function heldLive() { return !!held && held.s.getVideoTracks()[0].readyState === "live"; }
		function canReuse() { return heldLive() && held.what === o.what && (held.sys || !o.sys); }
		function unshare() { if (held) held.s.getTracks().forEach(function (t) { t.stop(); }); held = null; paintShare(); }
		function heldName() { var d = held.s.getVideoTracks()[0].getSettings().displaySurface; return held.what === "page" ? "This notes page" : d === "window" ? "The window you picked" : d === "browser" ? "The tab you picked" : "The screen you picked"; }
		function paintShare() {
			var live = heldLive() && !rec && !starting, re = live && canReuse(); $("nt-recquick").hidden = !re; $("nt-rother").hidden = !re;
			$("nt-rshared").textContent = re ? heldName() + " is still shared (paused, nothing is filmed): ● Start recording begins at once." : "";
		}
		$("nt-recnow").onclick = function () { start(); };
		$("nt-recunshare").onclick = function () { unshare(); api.toast("The screen is no longer shared. The next recording asks what to share again."); };
		$("nt-rother").onclick = function () { unshare(); start(); };

		function start() {
			if (rec) return; if (meterStop) meterStop();
			var page = o.what === "page", vopt = { frameRate: { ideal: 30 } };
			var dopt = { video: vopt, audio: o.sys ? { echoCancellation: false, noiseSuppression: false, autoGainControl: false } : false };
			if (page) { dopt.preferCurrentTab = true; dopt.selfBrowserSurface = "include"; dopt.video.displaySurface = "browser"; }
			else { dopt.selfBrowserSurface = "exclude"; dopt.systemAudio = o.sys ? "include" : "exclude"; dopt.monitorTypeSurfaces = "include"; dopt.surfaceSwitching = "include"; dopt.video.displaySurface = "monitor"; }
			if (o.sys) dopt.audio.suppressLocalAudioPlayback = false;
			var disp, mic, pic, shown = false, reuse = canReuse(); if (starting) return; curBox = null; starting = true;
			if (!reuse) unshare(); paintShare();
			var full = !!document.fullscreenElement && window.MESPanel && window.MESPanel.keepFull; if (full && !reuse) window.MESPanel.keepFull();
			(reuse ? Promise.resolve(held.s) : navigator.mediaDevices.getDisplayMedia(dopt)).then(function (s) {
				disp = s; var vt = s.getVideoTracks()[0];
				if (reuse) { s.getTracks().forEach(function (t) { t.enabled = true; }); curBox = held.box; return; }
				vt.addEventListener("ended", function () { if (held && held.s === s) held = null; if (rec && rec.disp === s) stop(); else paintShare(); });
				var settings = vt.getSettings ? vt.getSettings() : {};
				if (page && (!settings.displaySurface || settings.displaySurface === "browser")) {
					/* Element Capture (restrictTo) films only the page and what is inside it: toolbars, menus, toasts and the
					   record strip above or over it are left out even when they overlap. Region Capture (cropTo) only cuts the
					   picture to the page's box, so anything drawn over it would still show. */
					var cropIt = function () { return window.CropTarget && vt.cropTo ? window.CropTarget.fromElement(api.stage).then(function (t) { return vt.cropTo(t); }) : Promise.reject(new Error("no crop")); };
					var job = window.RestrictionTarget && vt.restrictTo ? window.RestrictionTarget.fromElement(api.stage).then(function (t) { return vt.restrictTo(t); }).catch(cropIt) : cropIt();
					return job.then(function () { curBox = "stage"; }, function () { curBox = "tab"; api.toast("Your device films the whole tab (it can't keep only the page). Chrome, Edge or Brave on a computer can."); });
				}
			}).then(function () { return full && !reuse ? window.MESPanel.backFull() : null; }).then(function () { pic = R.steady(disp.getVideoTracks()[0], function () { return document.body.classList.contains("dark-mode") ? "#1e1f22" : "#fff"; }); return micStream().catch(function (e) { api.toast("No microphone: " + (e.message || e)); return null; }); }).then(function (m) {
				mic = m;
				setMax(false); api.closePop("nt-recp"); RL.persist();
				if (page && o.hide) { panesBefore = ui.panes; api.setPanes(false); }
				/* the bar with the time and buttons comes up before the first frame: it can make the page a little lower */
				$("nt-recbtn").hidden = true; $("nt-recbar").hidden = false; $("nt-recbar").classList.remove("is-paused"); $("nt-recpause").textContent = "❚❚"; $("nt-rectime").textContent = "0:00"; $("nt-recsecn").textContent = "Section 1"; api.recOn(true); shown = true;
				return o.count ? countdown() : null;
			}).then(function () { return new Promise(function (res) { setTimeout(res, 350); }); }).then(function () { return pic.ready(1500); }).then(function () {
				if (disp.getVideoTracks()[0].readyState === "ended") throw new Error("the sharing was stopped before it began.");
				begin(disp, mic, pic);
			}).catch(function (e) {
				if (full) window.MESPanel.backFull(); held = null; if (pic) pic.stop();
				if (disp) disp.getTracks().forEach(function (t) { t.stop(); }); if (mic) mic.getTracks().forEach(function (t) { t.stop(); });
				if (shown) after();
				if (e && e.name === "NotAllowedError") return;
				api.toast("Could not start recording: " + (e && e.message || e));
			}).then(function () { starting = false; paintShare(); });
		}
		var starting = false;
		function countdown() {
			var el = $("nt-count"); el.hidden = false; var n = 3;
			return new Promise(function (res) { (function step() { if (n === 0) { el.hidden = true; return res(); } el.textContent = n--; setTimeout(step, 800); })(); });
		}
		function begin(disp, mic, pic) {
			var vt0 = disp.getVideoTracks()[0]; pic.hold();
			var tracks = [pic.track], ac = null, audio = [];
			var da = o.sys ? disp.getAudioTracks()[0] : null, box = curBox, what = o.what;
			if (da && mic) {
				ac = new AudioContext(); var dest = ac.createMediaStreamDestination();
				ac.createMediaStreamSource(new MediaStream([da])).connect(dest);
				ac.createMediaStreamSource(mic).connect(dest);
				audio = dest.stream.getAudioTracks();
			} else if (da) audio = [da]; else if (mic) audio = mic.getAudioTracks();
			tracks = tracks.concat(audio);
			var stream = new MediaStream(tracks), pick = R.pickType(o.fmt, true, function (t) { return window.MediaRecorder && MediaRecorder.isTypeSupported(t); });
			var st = vt0.getSettings ? vt0.getSettings() : {}, w = st.width || 1920, h = st.height || 1080;
			/* a key frame every 2 s: the MP4 is written out piece by piece at key frames (so a crash loses little, and "Check" can show nearly everything) and jumping around in it is quick */
			var mr, mopt = pick ? { mimeType: pick.type, videoBitsPerSecond: R.bitrate(w, h, 30, 1), audioBitsPerSecond: 160000, videoKeyFrameIntervalDuration: 2000 } : {};
			try { mr = new MediaRecorder(stream, mopt); }
			catch (e) { if (ac) ac.close(); throw e; }
			var type = (pick && pick.type) || mr.mimeType || "video/webm", bps = R.bitrate(w, h, 30, 1) + 160000, again = false, self = null, take = null;
			/* the video goes to the device's storage every few seconds while it is recorded (recs.js), so a refresh or a crash keeps it */
			function newTake() {
				var at = new Date(), name = R.fileName("Notes recording", at, R.extOf(type)), p = where();
				take = RL.take(api.N.uid(10), { name: name.replace(/\.[a-z0-9]+$/i, ""), file: name, type: type.split(";")[0], at: at.getTime(), page: p.page, sec: p.sec, book: p.book, pt: p.pt }, o.keep !== false, function () {
					paintRoom(); api.toast("This device has no more room: the rest of this take is only in memory. Press Stop and save it to a file soon.");
				});
				if (self) self.take = take;
			}
			newTake();
			function hook(m) {
				m.ondataavailable = function (e) { if (e.data && e.data.size && !again) { take.set({ ms: Math.round(timer.elapsed(performance.now())), pz: self.pz, sc: self.sc }); take.push(e.data); } };
				m.onstop = function () {
					if (again) {
						/* "start again": same screen, microphone and sound, a fresh recorder; the old take is thrown away */
						again = false; take.drop(); newTake();
						try { var m2 = new MediaRecorder(stream, mopt); } catch (x) { api.toast("Could not start again: " + x.message); finish(); return; }
						hook(m2); if (rec) rec.mr = m2; m2.start(1000); R.head(pic); timer.start(performance.now()); $("nt-recbar").classList.remove("is-paused"); $("nt-recpause").textContent = "❚❚"; mark(); paintBar(); api.toast("Started again: the last take was thrown away.");
						return;
					}
					finish();
				};
			}
			hook(mr);
			var ears = window.MESRecCheck.watch([mic ? { name: "Microphone", stream: mic } : { name: "Microphone", off: o.mic ? "not in the recording, it could not be opened" : "not in the recording (none is chosen)" },
				da ? { name: what === "page" ? "Sound of the page" : "Computer sound", stream: new MediaStream([da]) } : { name: what === "page" ? "Sound of the page" : "Computer sound", off: o.sys ? "not in the recording, the device did not share it" : "not in the recording (switched off)" }]);
			function finish() {
				ears.stop(); after();
				/* keep the share for the next one: its tracks are only switched off (no pictures, no sound) */
				if (o.stay !== false && vt0.readyState === "live") { pic.stop(); pic.track !== vt0 && pic.track.stop(); disp.getTracks().forEach(function (t) { t.enabled = false; }); held = { s: disp, what: what, sys: disp.getAudioTracks().length > 0 || o.sys, box: box }; }
				else disp.getTracks().forEach(function (t) { t.stop(); });
				paintShare(); if (mic) mic.getTracks().forEach(function (t) { t.stop(); }); if (ac) ac.close();
				var rec0 = self, log = curStop(), ms = Math.round(timer.elapsed(performance.now()));
				saving++; take.finish({ ms: ms, pz: rec0.pz, sc: RP.secClean(rec0.sc, ms), s1: "" }).then(function (x) {
					if (log) curSave(x.rec.size, log);
					RL.saveInfo(x.rec.size, x.rec, "notes");
					done(x.rec, x.blob);
				}).catch(function (e) { api.toast("Could not finish the recording: " + (e && e.message || e) + ". What was saved comes back when you reload this page."); }).then(function () { saving--; });
			}
			rec = self = { ears: ears, mr: mr, pic: pic, disp: disp, mic: mic, pz: [], sc: [], take: take, bps: bps, again: function () { again = true; ears.reset(); self.pz = []; self.sc = []; curLog = curBox ? { p: [], k: [] } : null; try { rec.mr.stop(); } catch (x) { again = false; } } };
			mr.start(1000); R.head(pic); timer.start(performance.now()); curStart();
			clearInterval(tick); tick = setInterval(paintBar, 250); roomAt = 0; roomNow = null;
			paintBar(); mark();
			if (pick && pick.fallback) api.toast("Recording as WebM (this device can't make MP4).");
		}
		/* cursor and clicks of a "This notes page" recording, for the Video Editor's cursor effects and auto zoom (mes.fm/video): positions in
		   0..10000 over what is filmed (the page box when the device keeps only the page, else the whole tab), times in ms of the recording
		   (pauses left out). Kept in IndexedDB "mes-cursor" under the file's size in bytes, so the editor finds it when the file is handed
		   over or opened later from a folder. Nothing is uploaded. */
		var curBox = null, curLog = null, curLast = null;
		function curPt(e) {
			var b = curBox === "stage" ? api.stage.getBoundingClientRect() : { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
			if (b.width < 2 || b.height < 2) return null;
			return [Math.round((e.clientX - b.left) / b.width * 10000), Math.round((e.clientY - b.top) / b.height * 10000)];
		}
		function curOn(e) {
			if (!curLog || !rec || rec.mr.state !== "recording") return;
			var q = curPt(e); if (!q) return; var t = Math.round(timer.elapsed(performance.now()));
			if (e.type === "pointerdown") { curLog.k.push(t, q[0], q[1], e.button === 2 ? 2 : e.button === 1 ? 1 : 0); curLog.p.push(t, q[0], q[1]); curLast = [t, q[0], q[1]]; return; }
			if (curLast && t - curLast[0] < 33) return;   // ~30 positions a second, only while it moves
			if (curLast && Math.abs(q[0] - curLast[1]) < 4 && Math.abs(q[1] - curLast[2]) < 4) return;
			curLog.p.push(t, q[0], q[1]); curLast = [t, q[0], q[1]];
		}
		function curStart() { curLog = curBox ? { p: [], k: [] } : null; curLast = null; if (!curLog) return; document.addEventListener("pointermove", curOn, { capture: true, passive: true }); document.addEventListener("pointerdown", curOn, { capture: true, passive: true }); }
		function curStop() { document.removeEventListener("pointermove", curOn, true); document.removeEventListener("pointerdown", curOn, true); var l = curLog; curLog = null; return l && (l.p.length || l.k.length) ? l : null; }
		/* ---------- sections: a named, numbered mark where a new part (or a re-recorded one) starts. They are what the Video Editor shows and
		   splits at; pauses are kept too but stay in the background. Pressed while paused it marks the spot and stays paused (option: go on). ---------- */
		function section() {
			if (!rec) return;
			var t = Math.round(timer.elapsed(performance.now())), a = RP.secAdd(rec.sc, t, "");
			if (a) { rec.sc = a.list; rec.take.note({ ms: t, pz: rec.pz, sc: rec.sc }); }
			var n = rec.sc.length + 1;
			if (rec.mr.state === "paused" && o.secgo) pause();
			paintBar(); $("nt-recbar").classList.remove("is-new"); void $("nt-recbar").offsetWidth; $("nt-recbar").classList.add("is-new");
			api.toast(a ? "Section " + n + " starts here (" + R.fmtTime(t) + ")." + (rec.mr.state === "paused" ? " Still paused." : "") : "Section " + n + " already starts here.");
		}
		var roomAt = 0, roomNow = null, roomTold = 0, saving = 0;
		function paintBar() {
			if (!rec) return; var t = timer.elapsed(performance.now()), n = rec.sc.length, from = n ? rec.sc[n - 1].t : 0;
			$("nt-rectime").textContent = R.fmtTime(t);
			$("nt-recsecn").textContent = "Section " + (n + 1) + (n ? " · " + R.fmtTime(t - from) : "");
			if (performance.now() - roomAt > 20000 || !roomAt) { roomAt = performance.now(); checkRoom(t); }
			paintPip(t, n, from);
		}
		/* how long the device can still go on keeping this recording */
		function checkRoom(t) {
			var r0 = rec; if (o.keep === false) return;
			RL.estimate().then(function (est) {
				if (!rec || rec !== r0) return;
				/* the first 15 s say little: until then what earlier recordings took, at most what was asked for (rec.bps is BITS a second, room() wants bytes) */
				roomNow = RP.room(est, t > 15000 ? rec.take.bytes() / t * 1000 : Math.min(rec.bps / 8, RP.rate(recs))); paintRoom();
				var step = !roomNow || roomNow.min == null ? 0 : roomNow.min < 3 ? 3 : roomNow.min < 10 ? 2 : roomNow.min < 30 ? 1 : 0;
				if (step > roomTold) { roomTold = step; api.toast("This device has room for about " + RP.mins(roomNow.min) + " more of this recording. Finish the section, stop, and download or delete older recordings."); }
				if (!step) roomTold = 0;
			});
		}
		function roomText() { return rec && rec.take.failed() ? "⚠ Storage full: stop and save" : roomNow && roomNow.level ? "⚠ Room for " + (roomNow.min != null ? RP.mins(roomNow.min) : RP.bytes(roomNow.left)) : ""; }
		function paintRoom() {
			var w = $("nt-recwarn"), t = roomText(); w.textContent = t; w.hidden = !t;
			if ($("nt-recp").hidden) return;
			RL.estimate().then(function (est) {
				var m = RP.room(est, RP.rate(recs)), el = $("nt-rroom"); if (!m) { el.textContent = ""; return; }
				el.textContent = "Room in this device for about " + RP.mins(m.min) + " more video" + (m.level ? ". Download and delete older recordings first." : ".") + (o.keep === false ? " (You chose not to keep recordings here.)" : "");
				el.classList.toggle("is-low", !!m.level);
			});
		}
		/* a small always-on-top window with the time, section and buttons, for recording other windows (Chrome, Edge, Brave on a computer) */
		var pip = null;
		function popOut() {
			if (pip) { pip.close(); return; }
			window.documentPictureInPicture.requestWindow({ width: 350, height: 128 }).then(function (w) {
				pip = w; var d = w.document;
				d.body.innerHTML = '<style>html,body{height:100%}body{margin:0;font:14px/1.2 system-ui,sans-serif;background:#16181d;color:#eee;padding:9px;box-sizing:border-box;display:flex;flex-direction:column;gap:8px;overflow:hidden}.row{display:flex;align-items:center;gap:6px}button{font:inherit;border:0;border-radius:8px;padding:9px 11px;cursor:pointer;background:#2c313a;color:#fff}#n{flex:1;font-weight:700;background:#5b34ad}#x{background:#dc2626;font-weight:700}#t{font-size:1.3em;font-weight:700;font-variant-numeric:tabular-nums;color:#f87171}#t.p{color:#fbbf24}#s{color:#cbbcf5}#w{color:#fbbf24;font-size:12px;margin-left:auto}#k{font-size:12px;color:#9aa3ae}</style>' +
					'<div class="row"><span id="t">0:00</span><span id="s"></span><span id="w"></span></div><div class="row"><button id="p" title="Pause / resume">❚❚</button><button id="c" title="Check the recording so far">👁</button><button id="n">⚑ New section</button><button id="x">■ Stop</button></div><div id="k"></div>';
				d.title = "MES Notes recording";
				d.getElementById("p").onclick = function () { pause(); }; d.getElementById("n").onclick = function () { section(); }; d.getElementById("c").onclick = function () { window.focus(); check(); }; d.getElementById("x").onclick = function () { stop(); };
				d.addEventListener("keydown", onKey, true);
				w.addEventListener("pagehide", function () { pip = null; $("nt-recpip").setAttribute("aria-pressed", "false"); });
				$("nt-recpip").setAttribute("aria-pressed", "true"); paintBar();
			}).catch(function (e) { api.toast("Could not open the small window: " + (e.message || e)); });
		}
		function paintPip(t, n, from) {
			if (!pip || !rec) return; var d = pip.document, p = rec.mr.state === "paused", k = [["pause", "pause"], ["section", "new section"]].filter(function (x) { return o.keys[x[0]]; }).map(function (x) { return o.keys[x[0]] + " = " + x[1]; });
			d.getElementById("t").textContent = R.fmtTime(t); d.getElementById("t").className = p ? "p" : ""; d.getElementById("p").textContent = p ? "▶" : "❚❚";
			d.getElementById("s").textContent = "Section " + (n + 1) + (n ? " · " + R.fmtTime(t - from) : "") + (p ? " · paused" : ""); d.getElementById("w").textContent = roomText();
			d.getElementById("k").textContent = k.length ? k.join(" · ") + " (click this window first)" : "";
		}
		if (!window.documentPictureInPicture) $("nt-recpip").hidden = true;
		function curSave(size, log) {
			if (!window.indexedDB) return;
			var r = indexedDB.open("mes-cursor", 1); r.onupgradeneeded = function () { r.result.createObjectStore("c"); };
			r.onsuccess = function () {
				var db = r.result, tx = db.transaction("c", "readwrite"), st = tx.objectStore("c"), now = Date.now(), cr = st.openCursor();
				cr.onsuccess = function () { var c = cr.result; if (!c) return; if (!c.value || now - c.value.at > 90 * 86400e3) c.delete(); c.continue(); };
				st.put({ v: 1, at: now, src: "notes", p: log.p, k: log.k, hid: false }, String(size));
				tx.oncomplete = function () { db.close(); }; tx.onerror = function () { db.close(); };
			};
		}
		function restart() { if (!rec || !rec.again || tailing) return; if (chk) chk.close(); if (rec.mr.state === "paused") { try { rec.mr.resume(); } catch (e) { /* ignore */ } } rec.again(); }
		/* a picture of what is being recorded (the cropped page, or the shared screen), saved as a PNG */
		function shot() {
			if (!rec) return; var vt = rec.disp.getVideoTracks()[0]; if (!vt) return;
			var grab = window.ImageCapture ? new window.ImageCapture(vt).grabFrame() : new Promise(function (res, rej) { var v = document.createElement("video"); v.muted = true; v.playsInline = true; v.srcObject = new MediaStream([vt]); v.onloadeddata = function () { createImageBitmap(v).then(function (b) { v.srcObject = null; res(b); }, rej); }; v.play().catch(rej); });
			grab.then(function (bm) {
				var c = document.createElement("canvas"); c.width = bm.width; c.height = bm.height; c.getContext("2d").drawImage(bm, 0, 0);
				c.toBlob(function (b) { if (!b) return; var d = new Date(), p = function (x) { return (x < 10 ? "0" : "") + x; }; api.download(b, "Notes screenshot " + d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + "." + p(d.getMinutes()) + "." + p(d.getSeconds()) + ".png"); api.toast("Screenshot saved."); }, "image/png");
			}).catch(function (e) { api.toast("Could not take the screenshot: " + (e.message || e)); });
		}
		/* the last words and the last picture get in before a pause or a stop (R.tail); a Stop pressed meanwhile follows at once */
		var tailing = false, thenStop = false;
		function ending(fn) { var r = rec; tailing = true; thenStop = false; R.tail(r.pic, function () { tailing = false; if (rec !== r) return; fn(); if (thenStop) { thenStop = false; stop(); } }); }
		/* "Check" (rec-check/check.js): pause, play what is in the file so far with its sound, go on in the same file */
		var chk = null;
		function check() {
			if (!rec || tailing || chk) return;
			if (rec.mr.state === "recording") return ending(function () { pause(true); check(); });
			var r = rec, ms = timer.elapsed(performance.now()); $("nt-reccheck").disabled = true;
			chk = window.MESRecCheck.open({
				host: $("nt"), video: true, ms: ms, heard: r.ears.read(),
				/* what the recorder still holds is asked for first; it comes as an ordinary piece */
				get: function () { return new Promise(function (res) { var t = setTimeout(res, 500); r.mr.addEventListener("dataavailable", function () { clearTimeout(t); setTimeout(res, 0); }, { once: true }); try { r.mr.requestData(); } catch (e) { /* what is there */ } }).then(function () { return r.take.peek(); }); },
				onClose: function () { chk = null; $("nt-reccheck").disabled = false; },
				onGo: function () { if (rec === r && r.mr.state === "paused") pause(); }, onStop: function () { stop(); }
			});
		}
		function pause(now) {
			if (!rec || tailing) return; if (chk) { chk.go(); return; }   // its sound must not get into the recording
			if (rec.mr.state === "recording" && now !== true) return ending(function () { pause(true); });
			if (rec.mr.state === "recording") { (rec.pz = rec.pz || []).push(Math.round(timer.elapsed(performance.now()))); rec.mr.pause(); timer.pause(performance.now()); $("nt-recbar").classList.add("is-paused"); $("nt-recpause").textContent = "▶"; }
			else if (rec.mr.state === "paused") { rec.mr.resume(); R.head(rec.pic); timer.resume(performance.now()); $("nt-recbar").classList.remove("is-paused"); $("nt-recpause").textContent = "❚❚"; }
			rec.take.note({ ms: Math.round(timer.elapsed(performance.now())), pz: rec.pz, sc: rec.sc });
			mark(); paintBar();
		}
		/* the page comes back only once the recorder has really stopped: the lists reappearing would change the size of the last frames */
		function after() {
			$("nt-recbtn").hidden = false; $("nt-recbar").hidden = true; api.recOn(false);
			if (o.what === "page" && o.hide) api.setPanes(panesBefore);
			mark();
		}
		function stop() {
			if (!rec) return; if (chk) chk.close(); if (tailing) { thenStop = true; return; }
			if (rec.mr.state === "recording") ending(stopNow); else stopNow();
		}
		function stopNow() {
			if (!rec) return; if (chk) chk.close(); var r = rec; rec = null;
			timer.stop(performance.now()); clearInterval(tick); if (pip) pip.close(); roomNow = null; $("nt-recwarn").hidden = true;
			try { if (r.mr.state !== "inactive") r.mr.stop(); } catch (e) { /* ignore */ }
			mark();
		}
		/* ---------- the recordings: kept in this device (recs.js: one shared store with mes.fm/notes-record), named, ordered, shown by page /
		   section / notebook. A recording is tied to the page that was open when it was made. `recs` = the stored list + the ones of this visit only. ---------- */
		if (o.keep == null) o.keep = true;
		if (!o.show) o.show = "page";
		var recs = [], sess = {}, curRec = "", dragRec = null;
		function load() { return RL.list().then(function (l) { recs = recs.filter(function (r) { return r.mem; }).concat(l); paintRecs(); }).catch(function (e) { api.toast("Could not read the recordings: " + (e.message || e)); }); }
		RL.onChange(load);
		RL.recover().then(function (rs) {
			if (rs.length) { o.show = "all"; api.toast((rs.length > 1 ? rs.length + " recordings were" : "A recording was") + " cut short last time. What was filmed is saved: press ● Record to see it."); }
			return RL.empty(false);
		}).catch(function () { /* ignore */ }).then(load).then(function () { return RL.get("recdir").then(function (h) { dirH = dirH || h || null; }).then(mendOld); }).catch(function () { /* the button is still there */ });
		function apply(op) { return RL.apply(op).catch(function (e) { api.toast("Could not save the list of recordings: " + (e.message || e)); load(); }); }
		function where() {
			var L = api.lib(), pg = api.page(), m = pg && L && api.N.find(L.pages, pg.id), sec = m ? m.sec : api.cur.sec, sm = L && api.N.find(L.secs, sec);
			return { page: pg ? pg.id : "", sec: sec || "", book: (sm && sm.book) || api.cur.book || "", pt: m ? api.N.untitled(m) : "" };
		}
		function pageName(r) {
			var L = api.lib(), m = L && r.page && api.N.find(L.pages, r.page);
			if (m) return api.N.untitled(m);
			return r.pt ? r.pt + " (page deleted)" : "No page";
		}
		function shown() {
			var w = where(), q = ($("nt-rq").value || "").trim().toLowerCase();
			return recs.filter(function (r) {
				if (o.show === "page" && r.page !== w.page) return false;
				if (o.show === "sec" && r.sec !== w.sec) return false;
				if (o.show === "book" && r.book !== w.book) return false;
				return !q || [r.name, pageName(r)].concat((r.sc || []).map(function (x) { return x.n; })).join(" ").toLowerCase().indexOf(q) >= 0;
			});
		}
		function fmtDate(ms) { var d = api.N.dateText(ms); return d.date + " " + d.time; }
		function paintRecs() {
			var box = $("nt-rdone"); if (!box) return;
			box.hidden = !recs.length; if (!recs.length) return;
			$("nt-rshow").value = o.show; $("nt-rkeep").checked = o.keep !== false;
			$("nt-rq").hidden = recs.length < 6;
			var list = shown(), html = "", lastGrp = null, grp = o.show !== "page";
			list.forEach(function (r) {
				if (grp) { var g = r.page || "-"; if (g !== lastGrp) { lastGrp = g; var L = api.lib(), live = L && r.page && api.N.find(L.pages, r.page); html += '<div class="nt-rgrp"><span>' + api.esc(pageName(r)) + "</span>" + (live ? '<button type="button" data-ropen="' + api.esc(r.page) + '">Open page</button>' : "") + "</div>"; } }
				html += '<div class="nt-ritem' + (r.id === curRec ? " is-on" : "") + '" role="listitem" data-rid="' + api.esc(r.id) + '"><span class="nt-rgrip" title="Drag to change the order" aria-hidden="true">⠿</span>' +
					'<div class="nt-rmain"><input class="nt-rname" value="' + api.esc(r.name) + '" aria-label="Name of this recording" spellcheck="false"><span class="nt-rmeta">' + api.esc(R.fmtTime(r.ms || 0) + " · " + ((r.size || 0) / 1048576).toFixed(1) + " MB · " + fmtDate(r.at) + ((r.sc || []).length ? " · " + (r.sc.length + 1) + " sections" : "") + (r.mem ? " · this visit only" : "")) + toHtml(r) + "</span></div>" +
					'<button type="button" class="nt-b" data-ract="play" title="Play">▶</button><button type="button" class="nt-b" data-ract="up" title="Move up" aria-label="Move up">↑</button><button type="button" class="nt-b" data-ract="down" title="Move down" aria-label="Move down">↓</button><button type="button" class="nt-b" data-ract="del" title="Delete" aria-label="Delete">🗑</button></div>';
			});
			if (!list.length) html = '<p class="nt-rempty">No recordings ' + ({ page: "of this page", sec: "in this section", book: "in this notebook", all: "" }[o.show] || "") + ' match. <button type="button" class="nt-b" data-rall="1">Show all ' + recs.length + "</button></p>";
			$("nt-rlist").innerHTML = html;
			paintSend();
			var pl = $("nt-rplayer"), mn = !!o.minp; pl.hidden = mn || !curRec; $("nt-rmin").hidden = !curRec; $("nt-rmin").textContent = mn ? "▸ Show player" : "▾ Hide player"; $("nt-rmin").setAttribute("aria-expanded", mn ? "false" : "true");
		}
		function recById(id) { return recs.filter(function (r) { return r.id === id; })[0]; }
		function blobOf(r) { return sess[r.id] ? Promise.resolve(sess[r.id]) : RL.blob(r); }
		function show(id, play) {
			var r = recById(id); if (!r) return;
			blobOf(r).then(function (b) {
				curRec = id; var v = $("nt-rvideo"); if (v.src) URL.revokeObjectURL(v.src); v.src = URL.createObjectURL(b);
				$("nt-rnow").textContent = r.name; $("nt-rinfo").textContent = R.fmtTime(r.ms || 0) + " · " + (b.size / 1048576).toFixed(1) + " MB";
				if (window.MESPlayer && !v.__mp) { v.__mp = 1; window.MESPlayer.add(v, { host: null, wide: function (on) { $("nt-recp").classList.toggle("nt-pop--full", on); } }); }
				if (play) { o.minp = false; save(); }
				paintRecs(); paintSend(); if (play) v.play().catch(function () { /* ignore */ });
			}).catch(function (e) { api.toast(e.message || String(e)); });
		}
		function done(r, blob) {
			curRec = r.id;
			if (r.mem) { sess[r.id] = blob; recs.unshift(r); if (o.keep !== false) api.toast("The device has no room to keep this recording: save it to a file now (⬇ Save the video)."); }
			if (o.show !== "all" && o.show !== "page") o.show = "page";
			(r.mem ? Promise.resolve() : load()).then(function () { if (o.dest) send(r.id); if (rec) return; api.openPop("nt-recp"); paint(); paintRecs(); paintRoom(); show(r.id, false); setTimeout(function () { var b = $("nt-recp").querySelector(".nt-recscroll"); b.scrollTop += $("nt-rdone").getBoundingClientRect().top - b.getBoundingClientRect().top - 8; }, 30); });
		}
		function fileName(r) { return RP.fileName(r); }

		/* ---------- where recordings go: every finished one is copied to a folder on this computer or to the person's own OneDrive, Dropbox or
		   Google Drive (straight from this device, in pieces; cloud-files.js writeBlob). It is always written to the device's own storage while
		   it runs, so a crash or a lost connection never costs the recording: a copy that failed can be sent again. ---------- */
		var CLOUDDIR = "MES Apps/Notes recordings", dirH = null, dirOk = "", sends = {}, sendQ = Promise.resolve();
		function prov(p) { return window.MESCloud && window.MESCloud.providers[p]; }
		function destName(p) { return p === "folder" ? (dirH ? "“" + dirH.name + "”" : "your folder") : prov(p) ? prov(p).name : p; }
		var canDir = !!window.showDirectoryPicker;
		if (!canDir) { var fo = $("nt-rdest").querySelector('[value="folder"]'); fo.disabled = true; fo.textContent += navigator.brave ? " (turn on brave://flags/#file-system-access-api)" : " (Chrome, Edge or Brave on a computer)"; if (o.dest === "folder") o.dest = ""; }
		function dirState() { return !dirH ? Promise.resolve("") : dirH.queryPermission ? dirH.queryPermission({ mode: "readwrite" }) : Promise.resolve("granted"); }
		RL.get("recdir").then(function (h) { dirH = h || null; paintDest(); }).catch(function () { /* none kept */ });
		function paintDest() {
			var b = $("nt-rdestb"), n = $("nt-rdestn"), p = o.dest; $("nt-rdest").value = p; $("nt-rfree").checked = !!o.free; $("nt-rfreel").hidden = !p; paintSend();
			paintDir("");
			function set(t, btn) { n.textContent = t; b.textContent = btn; b.hidden = !btn; }
			if (!p) return set("Kept in this device. Save any of them to a file with ⬇.", "");
			if (p !== "folder") return prov(p) && window.MESCloud.signedIn(p) ? set("When you press Stop, the video is copied to " + destName(p) + " › " + CLOUDDIR.split("/").join(" › ") + ".", "") : set("Sign in once, and each recording is copied there when you press Stop.", "Sign in to " + destName(p));
			dirState().then(function (s) {
				if (o.dest !== "folder") return; dirOk = s;
				if (!dirH) set("Pick a folder. One inside your OneDrive, Dropbox or iCloud folder also puts them in the cloud.", "Choose folder…");
				else if (s === "granted") set("When you press Stop, the video is copied into this folder.", "Change folder…");
				else set("The device needs your OK again to write into “" + dirH.name + "”.", "Allow");
				paintDir(s);
			});
		}
		/* the chosen folder, by name. A page is never told where a folder is on the disk, so a few of the files in it are listed too:
		   that tells two folders called "Recordings" apart. */
		function paintDir(s) {
			var box = $("nt-rdir"), fo = $("nt-rdest").querySelector('[value="folder"]'), h = dirH, tick = paintDir.n = (paintDir.n || 0) + 1;
			if (canDir) fo.textContent = h ? "📁 Folder: " + h.name : "📁 A folder on this computer";
			box.hidden = o.dest !== "folder" || !h; if (box.hidden) return;
			$("nt-rdirn").textContent = h.name;
			if (s !== "granted" || !h.values) { $("nt-rdirl").textContent = ""; return; }
			var names = [], more = false, it = h.values();
			(function next() {
				return it.next().then(function (x) {
					if (x.done) return;
					if (names.length >= 500) { more = true; return; }
					if (x.value.name[0] !== ".") names.push((x.value.kind === "directory" ? "📁 " : "") + x.value.name);
					return next();
				});
			})().then(function () {
				if (tick !== paintDir.n) return;
				var k = names.length;
				$("nt-rdirl").textContent = (k ? "Now in it: " + names.slice(0, 3).join(", ") + (k > 3 ? " and " + (more ? "over " : "") + (k - 3) + " more" : "") + "." : "It is empty now.") + " The device shows only a folder's name, not where it is on the disk.";
			}, function () { if (tick === paintDir.n) $("nt-rdirl").textContent = "⚠ This folder can't be read. It may have been moved or deleted: choose it again."; });
		}
		function pickDir() { return window.showDirectoryPicker({ id: "mes-notes-recs", mode: "readwrite", startIn: "videos" }).then(function (h) { dirH = h; return RL.setKv("recdir", h).catch(function () { /* this visit only */ }); }); }
		/* make the place usable; must run inside a click (the device's own windows need one) */
		function ready(p) {
			if (p !== "folder") return prov(p).connect();
			if (!dirH) return pickDir();
			return dirH.requestPermission({ mode: "readwrite" }).then(function (s) { if (s !== "granted") throw new Error("the device did not get your OK."); });
		}
		function sorry(e) { if (e && (e.name === "AbortError" || e.code === "abort")) return; api.toast("Not connected: " + (e && e.message || e)); }
		$("nt-rdest").onchange = function () { o.dest = this.value; save(); paintDest(); paintRecs(); };
		$("nt-rfree").onchange = function () { o.free = this.checked; save(); };
		$("nt-rdestb").onclick = function () { (o.dest === "folder" && dirH && dirOk === "granted" ? pickDir() : ready(o.dest)).then(null, sorry).then(paintDest); };
		function sizeOf(h) { return window.MESDesk && h.deskPath ? MESDesk.call("info", h.deskPath).then(function (i) { return i.size; }) : h.getFile().then(function (f) { return f.size; }); }
		/* the copy already in the folder: "" = not there (or changed), else {h, name} with the sections in it. Copies made before 2026-12-27 get them
		   added at their end, the video itself is not touched */
		function inFolder(r) {
			if (!dirH || !r.to || r.to.p !== "folder" || !r.to.name || r.to.dir !== dirH.name) return Promise.resolve(null);
			return dirState().then(function (s) { return s === "granted" ? dirH.getFileHandle(r.to.name) : null; }).then(function (h) {
				if (!h) return null; var box = RP.markBox(r, r.size, RP.ext(r));
				return sizeOf(h).then(function (n) {
					if (n === r.size + (box ? box.length : 0)) return { h: h, name: r.to.name };
					return n === r.size && box ? RL.markFile(h, r, r.size).then(function (ok) { return ok ? { h: h, name: r.to.name, added: true } : null; }) : null;
				});
			}).catch(function (e) { if (e && e.name === "NotFoundError") return null; throw e; });
		}
		function noMarks(r) { return !!(r && r.to && r.to.p === "folder" && !r.to.mk && RP.info(r)); }
		/* the program for the computer does that by itself when it starts (a few bytes at the end of each file); in a browser it would write the whole video again, so there it is the button */
		function mendOld() {
			if (!window.MESDesk || !dirH) return; var done = 0;
			recs.filter(function (r) { return !r.mem && noMarks(r) && r.to.dir === dirH.name; }).forEach(function (r) {
				sendQ = sendQ.then(function () { return inFolder(r); }).then(function (x) {
					if (!x) return; var c = recById(r.id); if (!c || !c.to || c.to.name !== x.name) return;
					c.to = Object.assign({}, c.to, { mk: 1 }); if (x.added) done++; return apply({ k: "patch", id: c.id, set: { to: c.to } });
				}).catch(function () { /* moved, or the disk is not there: the button is still there */ });
			});
			sendQ = sendQ.then(function () { if (done) { paintRecs(); api.toast("The sections of " + (done > 1 ? done + " older recordings are" : "an older recording are") + " now inside the video file" + (done > 1 ? "s" : "") + " in “" + dirH.name + "”."); } });
		}
		function toFolder(name, blob) {
			return dirState().then(function (s) {
				if (!dirH || s !== "granted") { var e = new Error(dirH ? "the device needs your OK again." : "no folder is chosen."); e.code = "perm"; throw e; }
				/* a name nobody uses yet: an existing file is never written over */
				var dot = name.lastIndexOf("."), n = 1;
				function free(nm) { return dirH.getFileHandle(nm).then(function () { n++; return free(name.slice(0, dot) + " (" + n + ")" + name.slice(dot)); }, function (e) { if (e.name === "NotFoundError") return nm; if (e.name === "TypeMismatchError") { n++; return free(name.slice(0, dot) + " (" + n + ")" + name.slice(dot)); } throw e; }); }
				return free(name);
			}).then(function (nm) {
				return dirH.getFileHandle(nm, { create: true }).then(function (h) {
					return h.createWritable().then(function (w) { return w.write(blob).then(function () { return w.close(); }, function (e) { return w.abort().catch(function () { /* ignore */ }).then(function () { throw e; }); }); })
						.then(function () { return sizeOf(h); }).then(function (n) { if (n !== blob.size) throw new Error("only part of the video was written."); return { name: nm, h: h }; })
						.catch(function (e) { return dirH.removeEntry(nm).catch(function () { /* ignore */ }).then(function () { throw e; }); });   // our own empty file, just made
				});
			});
		}
		function toText(r) {
			var s = sends[r.id];
			if (s && s.run) return ["", s.f > 0 ? "copying to " + destName(s.p) + " " + Math.floor(s.f * 100) + "%" : "copying to " + destName(s.p) + "…"];
			if (s && s.e) return ["is-bad", "⚠ not in " + destName(s.p) + " yet"];
			return r.to ? ["is-ok", "✓ in " + (r.to.p === "folder" ? "“" + (r.to.dir || "your folder") + "”" : destName(r.to.p))] : null;
		}
		function toHtml(r) { var t = toText(r); return '<span class="nt-rto ' + (t ? t[0] : "") + '">' + (t ? " · " + api.esc(t[1]) : "") + "</span>"; }
		/* only this line changes while a copy runs, so a name being typed is left alone */
		function paintTo(id) { var r = recById(id), el = $("nt-rlist").querySelector('[data-rid="' + id + '"] .nt-rto'); if (r && el) el.outerHTML = toHtml(r); paintSend(); }
		function paintSend() {
			var b = $("nt-rsend"), r = recById(curRec), s = r && sends[r.id]; b.hidden = !o.dest || !r; if (b.hidden) return;
			b.disabled = !!(s && s.run); b.textContent = s && s.run ? "Copying… " + Math.floor((s.f || 0) * 100) + "%" : (o.dest === "folder" ? "📁 " : "☁ ") + (r.to && r.to.p === o.dest && !(s && s.e) ? "Copy again to " : "Copy to ") + destName(o.dest);
			if (!b.disabled && o.dest === "folder" && noMarks(r) && dirH && r.to.dir === dirH.name) b.textContent = "⚑ Put the sections into the file in " + destName("folder");
		}
		/* only = for the Video Editor: a copy that is there already is enough. Gives {name, h} or null */
		function send(id, only) {
			var p = only ? "folder" : o.dest, got = null; if (p && only && sends[id] && sends[id].run) return sendQ.then(function () { return send(id, true); }); if (!p || sends[id] && sends[id].run) return sendQ;
			var s = sends[id] = { p: p, run: true, f: 0 }; paintTo(id);
			sendQ = sendQ.then(function () {
				var r = recById(id); if (!r) throw new Error("the recording was deleted.");
				return (p === "folder" && (noMarks(r) || only) ? inFolder(r) : Promise.resolve(null)).then(function (have) { return have || blobOf(r).then(function (b) { b = RL.marked(b, r);
					if (p === "folder") return toFolder(fileName(r), b);
					if (!window.MESCloud.signedIn(p)) { var e = new Error("you are not signed in."); e.code = "auth"; throw e; }
					return prov(p).writeBlob(CLOUDDIR, fileName(r), b, function (f) { s.f = f; paintTo(id); });
				}); }).then(function (x) {
					var to = { p: p, name: x.name, at: Date.now(), mk: 1 }; got = x; if (p === "folder") to.dir = dirH.name;
					r = recById(id) || r; r.to = to; delete sends[id];
					return (r.mem ? Promise.resolve() : apply({ k: "patch", id: id, set: { to: to } })).then(function () {
						var where = p === "folder" ? "“" + dirH.name + "”" : destName(p) + " › " + CLOUDDIR.split("/").join(" › ");
						if (x.added) { api.toast("The sections are now inside “" + x.name + "”: they stay with the file wherever you move it."); return; }
						if (only) return;
						if (o.free && !r.mem) { return RL.trash([id]).then(function () { if (curRec === id) { curRec = ""; $("nt-rvideo").pause(); } api.toast("“" + x.name + "” is in " + where + " and was removed from this device.", function () { RL.restore([id]); }); }); }
						api.toast("“" + x.name + "” is in " + where + ".");
					});
				});
			}).catch(function (e) {
				sends[id] = { p: p, e: e && e.message || String(e), code: e && e.code }; if (!recById(id)) { delete sends[id]; return; }
				api.toast("Not copied to " + destName(p) + ": " + sends[id].e + " The recording is safe in this device: press “Copy to " + destName(p) + "” to try again.");
			}).then(function () { paintTo(id); paintDest(); return got; });
			return sendQ;
		}
		$("nt-rsend").onclick = function () {
			var id = curRec, s = sends[id], p = o.dest; if (!id || !p) return;
			var need = p === "folder" ? !dirH || dirOk !== "granted" : !window.MESCloud.signedIn(p) || s && s.code === "auth";
			(need ? ready(p) : Promise.resolve()).then(function () { send(id); }, sorry).then(paintDest);
		};
		function setOrder(ids) { recs = RP.apply(recs, { k: "order", ids: ids }); paintRecs(); return apply({ k: "order", ids: ids.filter(function (id) { var r = recById(id); return r && !r.mem; }) }); }
		function moveRec(id, by) {
			var vis = shown().map(function (r) { return r.id; }), i = vis.indexOf(id), j = i + by; if (i < 0 || j < 0 || j >= vis.length) return;
			var t = vis[i]; vis[i] = vis[j]; vis[j] = t; setOrder(vis);
			var el = $("nt-rlist").querySelector('[data-rid="' + id + '"] [data-ract="' + (by < 0 ? "up" : "down") + '"]'); if (el) el.focus();
		}
		function delRec(id) {
			var r = recById(id); if (!r) return; var at = recs.indexOf(r);
			recs.splice(at, 1); if (curRec === id) { curRec = ""; var v = $("nt-rvideo"); v.pause(); if (v.src) URL.revokeObjectURL(v.src); v.removeAttribute("src"); v.load(); } paintRecs();
			if (r.mem) { api.toast("Deleted “" + r.name + "”.", function () { recs.splice(Math.min(at, recs.length), 0, r); paintRecs(); }); return; }
			RL.trash([id]).then(function () { api.toast("Deleted “" + r.name + "”. It can be put back for a day on the recordings page.", function () { RL.restore([id]); }); }).catch(function (e) { api.toast("Could not delete it: " + (e.message || e)); load(); });
		}
		$("nt-rlist").addEventListener("click", function (e) {
			var ro = e.target.closest("[data-ropen]"); if (ro) { api.openPage(ro.dataset.ropen); return; }
			if (e.target.closest("[data-rall]")) { o.show = "all"; save(); paintRecs(); return; }
			var b = e.target.closest("[data-ract]"), it = e.target.closest("[data-rid]"); if (!it) return;
			var id = it.dataset.rid;
			if (!b) { if (!e.target.closest("input, .nt-rgrip")) show(id, false); return; }
			var a = b.dataset.ract;
			if (a === "play") show(id, true); else if (a === "up") moveRec(id, -1); else if (a === "down") moveRec(id, 1); else if (a === "del") delRec(id);
		});
		$("nt-rlist").addEventListener("change", function (e) {
			var inp = e.target.closest(".nt-rname"), it = e.target.closest("[data-rid]"); if (!inp || !it) return;
			var r = recById(it.dataset.rid); if (!r) return; var n = inp.value.trim().slice(0, 120);
			if (!n) { inp.value = r.name; return; }
			r.name = n; if (!r.mem) apply({ k: "patch", id: r.id, set: { name: n } }); if (r.id === curRec) $("nt-rnow").textContent = n;
		});
		$("nt-rlist").addEventListener("keydown", function (e) {
			e.stopPropagation();
			if (e.target.classList.contains("nt-rname") && (e.key === "Enter" || e.key === "Escape")) { if (e.key === "Escape") { var r = recById(e.target.closest("[data-rid]").dataset.rid); if (r) e.target.value = r.name; } e.preventDefault(); e.target.blur(); }
			if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) { var it = e.target.closest("[data-rid]"); if (it) { e.preventDefault(); moveRec(it.dataset.rid, e.key === "ArrowUp" ? -1 : 1); } }
		});
		/* drag the ⠿ grip to change the order (mouse, pen or finger) */
		$("nt-rlist").addEventListener("pointerdown", function (e) {
			var g = e.target.closest(".nt-rgrip"); if (!g) return; e.preventDefault();
			var it = g.closest(".nt-ritem"), list = $("nt-rlist"); it.classList.add("is-drag"); g.setPointerCapture(e.pointerId); dragRec = it.dataset.rid;
			function mv(ev) {
				var over = document.elementFromPoint(ev.clientX, ev.clientY), t = over && over.closest && over.closest(".nt-ritem"); if (!t || t === it || t.parentNode !== list) return;
				var r = t.getBoundingClientRect(); list.insertBefore(it, ev.clientY > r.top + r.height / 2 ? t.nextSibling : t);
			}
			function up() {
				g.removeEventListener("pointermove", mv); g.removeEventListener("pointerup", up); g.removeEventListener("pointercancel", up); it.classList.remove("is-drag"); dragRec = null;
				setOrder(Array.prototype.map.call(list.querySelectorAll(".nt-ritem"), function (x) { return x.dataset.rid; }));
			}
			g.addEventListener("pointermove", mv); g.addEventListener("pointerup", up); g.addEventListener("pointercancel", up);
		});
		$("nt-rshow").onchange = function () { o.show = this.value; save(); paintRecs(); };
		$("nt-rq").addEventListener("input", paintRecs);
		$("nt-rq").addEventListener("keydown", function (e) { e.stopPropagation(); });
		$("nt-rkeep").onchange = function () {
			o.keep = this.checked; save();
			if (o.keep) recs.filter(function (r) { return r.mem && sess[r.id]; }).reverse().reduce(function (p, r) { return p.then(function () { return RL.put(r, sess[r.id]).then(function () { recs.splice(recs.indexOf(r), 1); delete sess[r.id]; }); }); }, Promise.resolve()).then(load).catch(function (e) { api.toast("Could not keep them: " + (e.message || e)); });
			else api.toast("New recordings will be kept for this visit only. Delete the ones you don't want with 🗑.");
		};
		$("nt-rmin").onclick = function () { o.minp = !o.minp; save(); if (o.minp) $("nt-rvideo").pause(); paintRecs(); };
		function current() { var r = recById(curRec); return r ? blobOf(r).then(function (b) { return { blob: b, name: fileName(r), r: r }; }) : Promise.reject(new Error("Pick a recording first.")); }
		$("nt-rsave").onclick = function () {
			current().then(function (last) {
				last.blob = RL.marked(last.blob, last.r); RL.saveInfo(last.blob.size, last.r, "notes");
				if (window.showSaveFilePicker && window.MESCloud && window.MESCloud.saveNewFile) {
					var ext = last.name.split(".").pop();
					/* saveNewFile: the video is there before the window opens, and what was written is checked (picking an existing file empties it at once) */
					return window.MESCloud.saveNewFile({ make: function () { return last.blob; }, remake: function () { return last.blob; }, opts: { suggestedName: last.name, id: "mes-notes-rec", types: [{ description: "Video", accept: ext === "mp4" ? { "video/mp4": [".mp4"] } : { "video/webm": [".webm"] } }] } })
						.then(function (x) { api.toast("Saved " + x.h.name + "."); }, function (e) { if (e && e.name === "AbortError") return; if (e && e.name) api.toast(e.message || String(e)); api.download(last.blob, last.name); });
				}
				api.download(last.blob, last.name);
			}).catch(function (e) { api.toast(e.message || String(e)); });
		};
		$("nt-rvideoed").onclick = function () {
			var r = recById(curRec); if (!r) { api.toast("Pick a recording first."); return; }
			if (window.MESDesk) {   /* a program of its own can't look into this one's storage: it opens the file in the folder, which carries the sections */
				(dirH && dirOk === "granted" ? Promise.resolve() : ready("folder")).then(function () { paintDest(); return send(r.id, true); }).then(function (x) {
					if (!x) return; if (x.h && x.h.deskPath) return MESDesk.call("video", x.h.deskPath).then(function (how) { api.toast(how === "app" ? "Opening “" + x.name + "” in MES Video Editor…" : "MES Video Editor is not on this computer. Its page opened: get it there, then open “" + x.name + "” with it.", null, 8000); });
				}).catch(sorry); return;
			}
			if (!r.mem) { RL.openInVideo([r], function (u) { api.toast("Allow pop-ups, or open " + u); }); return; }
			var I = window.MESImg; if (!I || !I.handoffSend) { api.download(sess[r.id], fileName(r)); return; }
			RL.saveInfo(sess[r.id].size, r, "notes"); I.handoffSend("/video", [{ blob: sess[r.id], name: fileName(r), type: sess[r.id].type }], function (u) { api.toast("Allow pop-ups, or open " + u); }).catch(function (e) { api.toast("Could not hand it over: " + (e.message || e)); });
		};
		/* the recording window: drag its left edge, bottom edge or bottom left corner (saved), double-click = normal size, ⤢ Fill window (Esc closes) */
		var popEl = $("nt-recp"), scr = null;
		function sizePop() { popEl.style.setProperty("--nt-rw", o.pw ? o.pw + "px" : "30em"); popEl.style.setProperty("--nt-rh", o.ph ? o.ph + "px" : "auto"); }
		function wideNow() { popEl.classList.toggle("is-wide", popEl.clientWidth >= 720); }
		function setMax(on) {
			popEl.classList.toggle("nt-pop--max", !!on); $("nt-rmax").textContent = on ? "✕ Close Fill window" : "⤢ Fill window"; $("nt-rmax").setAttribute("aria-pressed", on ? "true" : "false");
			if (on && scr == null) { scr = document.documentElement.classList.contains("mes-pfill-on"); document.documentElement.classList.add("mes-pfill-on"); }
			else if (!on && scr != null) { if (!scr) document.documentElement.classList.remove("mes-pfill-on"); scr = null; }
			wideNow();
		}
		sizePop();
		if (window.ResizeObserver) new ResizeObserver(wideNow).observe(popEl);
		$("nt-rmax").onclick = function () { setMax(!popEl.classList.contains("nt-pop--max")); };
		/* the edges sit in a strip that does not scroll with the window's content */
		popEl.querySelectorAll("[data-rz]").forEach(function (g) {
			var m = g.dataset.rz;
			function size(w, h) { var R0 = api.root.getBoundingClientRect(); if (m !== "b") o.pw = Math.round(Math.max(300, Math.min(R0.width - 20, w))); if (m !== "l") o.ph = Math.round(Math.max(240, Math.min(R0.height - 70, h))); sizePop(); }
			g.addEventListener("pointerdown", function (e) {
				e.preventDefault(); g.setPointerCapture(e.pointerId); var b = popEl.getBoundingClientRect(), x = e.clientX, y = e.clientY;
				function mv(ev) { size(b.width + x - ev.clientX, b.height + ev.clientY - y); }
				function up() { g.removeEventListener("pointermove", mv); g.removeEventListener("pointerup", up); g.removeEventListener("pointercancel", up); save(); }
				g.addEventListener("pointermove", mv); g.addEventListener("pointerup", up); g.addEventListener("pointercancel", up);
			});
			g.addEventListener("dblclick", function () { if (m !== "b") o.pw = 0; if (m !== "l") o.ph = 0; sizePop(); save(); });
			g.addEventListener("keydown", function (e) {
				var d = { ArrowLeft: [30, 0], ArrowRight: [-30, 0], ArrowUp: [0, -30], ArrowDown: [0, 30] }[e.key]; if (!d) return;
				e.preventDefault(); e.stopPropagation(); size(popEl.offsetWidth + d[0], popEl.offsetHeight + d[1]); save();
			});
		});
		/* keys from other apps: MES Recorder Keys (global Ctrl+Shift+8 / 9) and the keyboard's ▶❚❚ media key (a silent sound keeps this tab's media session) */
		function mark() {
			var s = rec ? (rec.mr.state === "paused" ? "paused" : "rec") : ""; document.documentElement.dataset.mesRec = s; mediaKey();
			/* the whole toolbar shows it, never the page: that is what is being filmed */
			$("nt").classList.toggle("nt-recpaused", s === "paused"); $("nt-recstate").textContent = s === "paused" ? "PAUSED" : "REC";
		}
		window.addEventListener("mes-rec-cmd", function (e) { if (e.detail === "pause") pause(); else if (e.detail === "section") section(); else if (e.detail === "restart") restart(); else if (e.detail === "shot") { if (rec) shot(); } else if (e.detail === "stop") { if (rec) stop(); else if (canReuse()) start(); else api.toast("Press ● Record on the page to start: the device asks what to share, so the first start needs a click."); } });
		var mAudio = null;
		function mediaKey() {
			var ms = navigator.mediaSession; if (!ms) return;
			if (rec) {
				if (!mAudio) { var n = 8000, b = new ArrayBuffer(44 + n * 2), v = new DataView(b), w = function (q, t) { for (var i = 0; i < t.length; i++) v.setUint8(q + i, t.charCodeAt(i)); }; w(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); w(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 16000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, n * 2, true); mAudio = new Audio(URL.createObjectURL(new Blob([b], { type: "audio/wav" }))); mAudio.loop = true; mAudio.volume = 0.01; }
				if (mAudio.paused) mAudio.play().catch(function () { });
				try { ms.metadata = new MediaMetadata({ title: "MES Notes recording", artist: rec.mr.state === "paused" ? "Paused: press ▶❚❚ to resume" : "Recording: press ▶❚❚ to pause" }); } catch (e) { /* ignore */ }
				["play", "pause"].forEach(function (a) { try { ms.setActionHandler(a, pause); } catch (e) { /* ignore */ } });
				try { ms.setActionHandler("stop", function () { stop(); }); } catch (e) { /* ignore */ }
			} else {
				if (mAudio && !mAudio.paused) mAudio.pause();
				["play", "pause", "stop"].forEach(function (a) { try { ms.setActionHandler(a, null); } catch (e) { /* ignore */ } });
			}
		}
		window.addEventListener("beforeunload", function (e) { if (rec || saving || Object.keys(sends).some(function (k) { return sends[k].run; }) || recs.some(function (r) { return r.mem; })) { e.preventDefault(); e.returnValue = ""; } });
		/* while a tab is being shared, Chrome / Edge / Brave keep a page's full screen inside the tab (the address bar stays).
		   The device's own full screen (F11, or Fn+F11 / Ctrl+Cmd+F on a Mac) still fills the screen. */
		var fsTold = false;
		document.addEventListener("fullscreenchange", function () {
			if (!rec || !document.fullscreenElement || fsTold) return; fsTold = true;
			api.toast("While this tab is shared, the device keeps full screen inside the tab. For the whole screen press F11 (" + api.keyName("Ctrl+Cmd+F") + " on a Mac).");
		});
	};
})();

/* MES Notes: page versions and the trash (window.NTHistory(api)).
 *  - Versions live in their own IndexedDB "mes-notes-ver" ("mes-notes" stays at version 1: other pages open it too): store meta (k -> {k, id,
 *    t (the page's own time), title, sec, sn, ink, text, star, name, bytes}) and data (k -> the page as deflated JSON). app.js calls
 *    before(old, new) at every save: the copy from before the change is kept at the first change after opening a page, then every 10 minutes
 *    of work, and at once when a lot was removed (MESNotes.bigLoss). MESNotes.thinVersions decides how long they stay.
 *  - They travel in the .mesnotes file too (forFile / addFile), newest first up to 20 MB, so they are on every computer the file is on.
 *  - The trash is part of the library (L.trash, see lib.js); the pages' content stays in "pages" until they are purged after 30 days. */
(function () {
	"use strict";
	window.NTHistory = function (api) {
		var $ = api.$, N = api.N, esc = api.esc, root = api.root, L = api.lib, metas = [], loaded = null, FILE_MAX = 20 * 1048576, ALL_MAX = 250 * 1048576;
		var dbp = null;
		function db() {
			if (!dbp) dbp = new Promise(function (res, rej) {
				var r = indexedDB.open("mes-notes-ver", 1);
				r.onupgradeneeded = function () { r.result.createObjectStore("meta"); r.result.createObjectStore("data"); };
				r.onsuccess = function () { res(r.result); }; r.onerror = function () { dbp = null; rej(r.error); };
			});
			return dbp;
		}
		function tx(mode, fn) { return db().then(function (d) { return new Promise(function (res, rej) { var t = d.transaction(["meta", "data"], mode), out = fn(t.objectStore("meta"), t.objectStore("data")); t.oncomplete = function () { res(out && "result" in out ? out.result : out); }; t.onerror = t.onabort = function () { rej(t.error); }; }); }); }
		function load() { return tx("readonly", function (m) { return m.getAll(); }).then(function (a) { metas = a.sort(function (x, y) { return y.t - x.t; }); return metas; }); }
		function ready() { return loaded || (loaded = load().catch(function () { loaded = null; return []; })); }
		function pump(u8, S) { return new Response(new Blob([u8]).stream().pipeThrough(new S("deflate-raw"))).arrayBuffer().then(function (b) { return new Uint8Array(b); }); }
		function pack(p) { var j = JSON.stringify(p, function (k, v) { return k === "_b" ? undefined : v; }); if (!window.CompressionStream) return Promise.resolve(new TextEncoder().encode(j)); return pump(new TextEncoder().encode(j), CompressionStream); }
		function unpack(u8) { return (u8[0] === 123 ? Promise.resolve(u8) : pump(u8, DecompressionStream)).then(function (b) { return JSON.parse(new TextDecoder().decode(b)); }); }
		function of(id) { return metas.filter(function (m) { return m.id === id; }); }
		function drop(keys) { if (!keys.length) return Promise.resolve(); metas = metas.filter(function (m) { return keys.indexOf(m.k) < 0; }); return tx("readwrite", function (m, d) { keys.forEach(function (k) { m.delete(k); d.delete(k); }); return null; }); }
		function put(m, data) { metas = metas.filter(function (x) { return x.k !== m.k; }).concat(m).sort(function (x, y) { return y.t - x.t; }); return tx("readwrite", function (a, b) { a.put(m, m.k); if (data) b.put(data, m.k); return null; }); }

		/* ---------- keeping them ---------- */
		var first = {}, chain = Promise.resolve();
		function empty(p) { return !p.ink.length && !p.blocks.some(function (b) { return b.t !== "text" || N.htmlText(b.html); }); }
		function take(p, o) {
			o = o || {}; p = N.normPage(p, p.id); if (empty(p)) return Promise.resolve(null);
			var pm = N.find(L().pages, p.id) || N.find(L().trash, p.id) || {}, s = N.find(L().secs, pm.sec) || {}, z = N.pageSize(p), k = p.id + "-" + Math.round(p.u);
			chain = chain.then(ready).then(function () {
				var had = N.find(metas.map(function (m) { return { id: m.k, m: m }; }), k);
				if (had) { if (!o.star) return null; had.m.star = 1; if (o.name) had.m.name = o.name; return put(had.m).then(done); }
				return pack(p).then(function (u8) { return put({ k: k, id: p.id, t: Math.round(p.u), title: pm.title || "", sec: pm.sec || "", sn: s.name || pm.sn || "", ink: z.ink, text: z.text, star: o.star ? 1 : 0, name: o.name || "", bytes: u8.length }, u8); }).then(function () {
					var dead = N.thinVersions(of(p.id), Date.now()).filter(function (x) { return x !== k; }), sum = 0;
					metas.forEach(function (m) { sum += m.bytes || 0; if (sum > ALL_MAX && !m.star && dead.indexOf(m.k) < 0) dead.push(m.k); });
					return drop(dead);
				}).then(done);
				function done() { api.tell({ t: "ver" }); paint(); return k; }
			}).catch(function (e) { if (o.star) api.toast("Could not keep this version: " + (e.message || e)); return null; });
			return chain;
		}
		api.history = {
			opened: function (p) { first[p.id] = 1; },
			before: function (old, p) {
				ready().then(function () {
					var last = of(p.id)[0], big = N.bigLoss(N.normPage(old, p.id), p);
					if (last && last.t >= old.u) return; var gap = old.u - (last ? last.t : 0);
					if (big || (first[p.id] && gap > 2 * 6e4) || gap >= N.VER_EVERY) { first[p.id] = 0; take(Object.assign({}, old, { id: p.id })); }
				});
			},
			take: take,
			changed: function () { loaded = null; ready().then(paint); },
			open: open,
			forFile: function () {
				return chain.then(ready).then(function () {
					var want = N.wanted(L()), sum = 0, list = metas.filter(function (m) { return want[m.id]; }).sort(function (a, b) { return b.star - a.star || b.t - a.t; }).filter(function (m) { sum += m.bytes || 0; return sum <= FILE_MAX; });
					if (!list.length) return [];
					return tx("readonly", function (m, d) { var o = []; list.forEach(function (x, i) { d.get(x.k).onsuccess = function (e) { o[i] = e.target.result; }; }); return { result: o }; }).then(function (datas) {
						var out = []; list = list.filter(function (m, i) { if (!datas[i]) return false; out.push({ name: "ver/" + m.k, data: datas[i] }); return true; });
						return [{ name: "versions.json", data: new TextEncoder().encode(JSON.stringify(list)) }].concat(out);
					});
				}).catch(function () { return []; });
			},
			addFile: function (index, get) {
				return ready().then(function () {
					var have = {}, want = N.wanted(L()), ids = {}; metas.forEach(function (m) { have[m.k] = m; });
					var add = (Array.isArray(index) ? index : []).filter(function (m) { return m && /^[\w-]{3,80}$/.test(m.k) && want[m.id] && m.k === m.id + "-" + m.t && (!have[m.k] || (m.star && !have[m.k].star)) && get(m.k); });
					if (!add.length) return;
					add = add.map(function (m) { ids[m.id] = 1; return { k: m.k, id: m.id, t: +m.t, title: String(m.title || "").slice(0, 300), sec: String(m.sec || ""), sn: String(m.sn || "").slice(0, 120), ink: +m.ink || 0, text: +m.text || 0, star: m.star ? 1 : 0, name: String(m.name || "").slice(0, 120), bytes: get(m.k).length }; });
					return tx("readwrite", function (a, b) { add.forEach(function (m) { a.put(m, m.k); b.put(new Uint8Array(get(m.k)), m.k); }); return null; }).then(load).then(function () {
						var dead = []; Object.keys(ids).forEach(function (id) { dead = dead.concat(N.thinVersions(of(id), Date.now())); }); return drop(dead);
					}).then(paint);
				}).catch(function () { /* the notes themselves are in */ });
			}
		};
		function read(k) { return tx("readonly", function (m, d) { return d.get(k); }).then(function (u8) { if (!u8) throw new Error("That version is no longer here."); return unpack(u8); }).then(function (o) { return N.normPage(o, o.id); }); }

		/* ---------- the trash: old pages go after 30 days ---------- */
		function forget(ids) { return Promise.all(ids.map(function (id) { return api.pageDel(id); })).then(ready).then(function () { return drop(metas.filter(function (m) { return ids.indexOf(m.id) >= 0; }).map(function (m) { return m.k; })); }).catch(function () { /* tried again next time */ }); }
		function purge(ids) { var g = N.trashPurge(L(), ids, Date.now()); if (g.length) { api.touchLib(); forget(g); } paint(); return g.length; }
		function sweep() {
			purge(null);
			return Promise.all([api.pagesAll(), api.kvGet("trashfix")]).then(function (r) {
				var all = r[0], lib = L(), want = N.wanted(lib), known = {}, stub = [], add = 0, cut = Date.now() - N.TRASH_DAYS * 864e5;
				lib.trash.forEach(function (t) { known[t.id] = 1; if (t.x && all[t.id]) stub.push(t.id); }); if (stub.length) forget(stub);
				if (r[1]) return;
				/* pages deleted before there was a trash: their content is still here, so they can come back too */
				Object.keys(all).forEach(function (id) {
					var d = lib.tomb[id], p = N.normPage(all[id], id); if (want[id] || known[id] || !(d > cut) || empty(p)) return;
					lib.trash.push(N.trashEntry(lib, { id: id, sec: "", title: (N.pageText(p).split("\n")[0] || "Deleted page").slice(0, 80), lv: 0, o: 1, c: p.u || d, u: p.u || d }, d, "old" + id, "")); add++;
				});
				api.kvPut("trashfix", 1); if (add) { api.touchLib(); paint(); }
			}).catch(function () { /* next time */ });
		}
		setTimeout(sweep, 4000); setInterval(function () { purge(null); }, 6 * 36e5);

		/* ---------- the window ---------- */
		var pop = document.createElement("div"); pop.className = "nt-pop nt-histp"; pop.id = "nt-histp"; pop.hidden = true; pop.setAttribute("role", "dialog"); pop.setAttribute("aria-labelledby", "nt-hh");
		pop.innerHTML = '<div class="nt-pophead"><h2 id="nt-hh">Versions and trash</h2><span><button type="button" class="nt-b" data-max aria-pressed="false">⤢ Fill window</button><button type="button" class="nt-b" data-close aria-label="Close">✕</button></span></div>' +
			'<div class="nt-htabs"><div class="nt-seg" role="tablist"><button type="button" role="tab" data-tab="ver">🕘 Versions</button><button type="button" role="tab" data-tab="trash">🗑 Trash</button></div><div class="nt-seg" id="nt-hscope"><button type="button" data-scope="page">This page</button><button type="button" data-scope="sec">This section</button></div><button type="button" class="nt-b nt-hkeep" id="nt-hkeep">★ Keep a version now</button></div>' +
			'<p class="tu-note" id="nt-hnote"></p><div class="nt-hbody"><div class="nt-hlist" id="nt-hlist"></div><div class="nt-hview"><div class="nt-hacts" id="nt-hacts"></div><div class="nt-hprev" id="nt-hprev"></div></div></div>';
		root.appendChild(pop);
		var st = { tab: "ver", scope: "page", page: "", sec: "", pick: "" }, shown = null;
		pop.querySelector("[data-close]").onclick = close;
		var maxB = pop.querySelector("[data-max]"); maxB.onclick = function () { var on = pop.classList.toggle("nt-pop--max"); maxB.setAttribute("aria-pressed", String(on)); maxB.textContent = on ? "⤡ Smaller" : "⤢ Fill window"; if (shown) preview(shown); };
		pop.addEventListener("keydown", function (e) { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); if (pop.classList.contains("nt-pop--max")) maxB.click(); else close(); } });
		function close() { pop.hidden = true; shown = null; $("nt-hprev").innerHTML = ""; }
		function open(tab, at) {
			st.tab = tab; st.pick = ""; at = at || {};
			if (at.page) { st.scope = "page"; st.page = at.page; st.sec = (N.find(L().pages, at.page) || {}).sec || api.cur.sec; } else if (at.sec) { st.scope = "sec"; st.sec = at.sec; st.page = api.cur.page; }
			api.openPop("nt-histp"); pop.querySelector("[data-tab=" + tab + "]").focus(); api.flushAll().then(ready).then(paint);
		}
		pop.querySelector(".nt-htabs").addEventListener("click", function (e) {
			var b = e.target.closest("button"); if (!b) return;
			if (b.dataset.tab) { st.tab = b.dataset.tab; st.pick = ""; if (!st.sec) { st.sec = api.cur.sec; st.page = api.cur.page; } }
			else if (b.dataset.scope) { st.scope = b.dataset.scope; st.pick = ""; }
			else if (b.id === "nt-hkeep") {
				var pg = api.page(); if (!pg) return;
				api.ask({ title: "Keep this version", text: "A name for it (you can leave it empty). Kept versions stay until you delete them.", value: "", ok: "Keep" }).then(function (n) { if (n == null) return; api.flushAll().then(function () { return take(api.page(), { star: 1, name: n.trim().slice(0, 120) }); }).then(function (k) { if (k) api.toast("Version kept."); }); });
				return;
			}
			paint();
		});
		function when(t) { var d = N.dateText(t), a = new Date(t), b = new Date(), same = a.toDateString() === b.toDateString(), y = new Date(b - 864e5).toDateString() === a.toDateString(); return (same ? "Today" : y ? "Yesterday" : d.date) + ", " + d.time; }
		function amount(m) { var a = []; if (m.text) a.push(m.text + " characters"); if (m.ink) a.push(m.ink + (m.ink === 1 ? " pen stroke" : " pen strokes")); return a.join(" · ") || "Pictures only"; }
		function rows() {
			if (st.tab === "trash") return N.trashList(L()).map(function (t) { return { k: "t" + t.id, t: t }; });
			var inSec = {}; L().pages.forEach(function (p) { if (p.sec === st.sec) inSec[p.id] = 1; });
			return metas.filter(function (m) { return st.scope === "page" ? m.id === st.page : inSec[m.id]; }).map(function (m) { return { k: m.k, m: m }; });
		}
		function count() { var n = N.trashList(L()).length, b = $("nt-trashbtn"); if (b) b.innerHTML = "🗑 Trash" + (n ? " (" + n + ")" : ""); return n; }
		function paint() {
			count(); if (pop.hidden) return;
			pop.querySelectorAll("[data-tab]").forEach(function (b) { var on = b.dataset.tab === st.tab; b.classList.toggle("is-on", on); b.setAttribute("aria-selected", String(on)); });
			pop.querySelectorAll("[data-scope]").forEach(function (b) { b.classList.toggle("is-on", b.dataset.scope === st.scope); });
			$("nt-hscope").hidden = $("nt-hkeep").hidden = st.tab !== "ver"; if (st.scope !== "page" || st.page !== api.cur.page) $("nt-hkeep").hidden = true;
			var list = rows(), box = $("nt-hlist"), h = "", pm = N.find(L().pages, st.page), sm = N.find(L().secs, st.sec);
			$("nt-hnote").textContent = st.tab === "trash" ? "Deleted pages stay here for 30 days, then they are removed for good." :
				(st.scope === "page" ? "“" + N.untitled(pm) + "”" : "Section “" + (sm ? sm.name : "") + "”") + ": a version is kept every 10 minutes of work, and when a lot is removed at once.";
			if (!list.length) h = '<p class="tu-note">' + (st.tab === "trash" ? "The trash is empty." : "No earlier versions yet. The first one is kept when you change " + (st.scope === "page" ? "this page." : "a page in this section.")) + "</p>";
			else if (st.tab === "trash") {
				var g = null; h = '<button type="button" class="nt-b nt-hempty" data-empty>🗑 Empty the trash</button>';
				list.forEach(function (r) {
					var t = r.t, nx = t.g || t.id;
					if (nx !== g) { g = nx; var all = list.filter(function (x) { return (x.t.g || x.t.id) === nx; }); if (t.gl) h += '<div class="nt-hgrp"><b>' + esc(t.gl) + "</b> <small>" + all.length + (all.length > 1 ? " pages" : " page") + '</small><button type="button" class="nt-b" data-backg="' + esc(nx) + '">↩ Put all back</button></div>'; }
					h += row(r.k, N.untitled(t), "Deleted " + when(t.del) + " · " + N.daysLeft(t.del, Date.now()) + " days left" + (t.sn ? " · " + t.sn : ""), "");
				});
			} else {
				var day = "";
				list.forEach(function (r) { var m = r.m, d = when(m.t).replace(/, [^,]*$/, ""); if (d !== day) { day = d; h += '<div class="nt-hday">' + esc(d) + "</div>"; }
					h += row(r.k, (m.star ? "★ " : "") + N.dateText(m.t).time + (m.name ? " · " + m.name : ""), (st.scope === "sec" ? N.untitled(N.find(L().pages, m.id) || m) + " · " : "") + amount(m), ""); });
			}
			box.innerHTML = h;
			var cur = list.filter(function (r) { return r.k === st.pick; })[0]; if (!cur && list.length) { cur = list[0]; st.pick = cur.k; var b0 = box.querySelector('[data-k="' + cur.k + '"]'); if (b0) b0.classList.add("is-on"); }
			show(cur);
		}
		function row(k, a, b) { return '<button type="button" class="nt-hrow' + (k === st.pick ? " is-on" : "") + '" data-k="' + esc(k) + '"><b>' + esc(a) + "</b><small>" + esc(b) + "</small></button>"; }
		$("nt-hlist").addEventListener("click", function (e) {
			var b = e.target.closest("button"); if (!b) return;
			if (b.dataset.k) { st.pick = b.dataset.k; $("nt-hlist").querySelectorAll(".nt-hrow").forEach(function (x) { x.classList.toggle("is-on", x === b); }); show(rows().filter(function (r) { return r.k === st.pick; })[0]); }
			else if (b.dataset.backg) back(N.trashList(L()).filter(function (t) { return (t.g || t.id) === b.dataset.backg; }).map(function (t) { return t.id; }));
			else if (b.hasAttribute("data-empty")) { var n = N.trashList(L()).length; api.ask({ confirm: true, danger: true, title: "Empty the trash?", text: n + (n > 1 ? " pages" : " page") + " and their versions are removed for good, on every computer these notes are on. This can't be undone.", ok: "Remove for good" }).then(function (y) { if (y) purge(N.trashList(L()).map(function (t) { return t.id; })); }); }
		});
		function back(ids) {
			var ps = N.trashRestore(L(), ids, Date.now()); if (!ps.length) return;
			api.touchLib(); st.pick = ""; paint(); api.repaintLib();
			api.toast(ps.length > 1 ? ps.length + " pages put back." : "“" + N.untitled(ps[0]) + "” put back.");
			goTo(ps[0]);
		}
		function goTo(m) { var s = N.find(L().secs, m.sec); if (!s) return; api.cur.book = s.book; api.cur.page = m.id; api.repaintLib(); api.openSec(m.sec).then(function () { if (api.cur.page !== m.id) api.openPage(m.id); }); }
		function show(r) {
			var acts = $("nt-hacts"), prev = $("nt-hprev"); shown = null; if (!r) { acts.innerHTML = ""; prev.innerHTML = ""; return; }
			acts.innerHTML = r.t ? '<button type="button" class="tu-btn tu-btn--primary" data-a="back">↩ Put this page back</button><button type="button" class="tu-btn tu-btn--ghost" data-a="gone">Remove for good</button>' :
				'<button type="button" class="tu-btn tu-btn--primary" data-a="use">↩ Go back to this version</button><button type="button" class="tu-btn tu-btn--ghost" data-a="copy">Open as a new page</button>' + (st.scope === "sec" ? '<button type="button" class="tu-btn tu-btn--ghost" data-a="sec">↩ Whole section as it was then</button>' : "") + '<button type="button" class="tu-btn tu-btn--ghost" data-a="star">' + (r.m.star ? "★ Kept: let it go" : "☆ Keep") + "</button>";
			(r.t ? api.pageGet(r.t.id).then(function (p) { return N.normPage(p || N.emptyPage(r.t.id), r.t.id); }) : read(r.k)).then(function (p) { if (st.pick !== r.k) return; shown = { r: r, p: p }; preview(shown); }).catch(function (e) { prev.innerHTML = '<p class="tu-note">' + esc(e.message || e) + "</p>"; });
		}
		$("nt-hacts").addEventListener("click", function (e) {
			var b = e.target.closest("[data-a]"), a = b && b.dataset.a, r = rows().filter(function (x) { return x.k === st.pick; })[0]; if (!b || !r) return;
			if (a === "back") back([r.t.id]);
			else if (a === "gone") api.ask({ confirm: true, danger: true, title: "Remove this page for good?", text: "“" + N.untitled(r.t) + "” and its versions. This can't be undone.", ok: "Remove for good" }).then(function (y) { if (y) { st.pick = ""; purge([r.t.id]); } });
			else if (a === "star") { r.m.star = r.m.star ? 0 : 1; put(r.m).then(function () { api.tell({ t: "ver" }); api.changed(); paint(); }); }
			else if (a === "use") read(r.k).then(function (p) { return setPage(r.m.id, p); }).then(function () { goTo(N.find(L().pages, r.m.id)); close(); api.toast("This is the version from " + when(r.m.t) + ". What was there before is kept as a version too."); }).catch(function (x) { api.toast(x.message || x); });
			else if (a === "copy") read(r.k).then(function (p) {
				var m = N.find(L().pages, r.m.id), t = Date.now(), n = Object.assign({}, m, { id: N.uid(), title: N.untitled(m) + " (" + when(r.m.t) + ")", o: m.o + 0.5, c: t, u: t }); delete n.ext;
				p.id = n.id; p.u = t; L().pages.push(n); N.reorder(N.pagesOf(L(), n.sec), n.id, N.pagesOf(L(), n.sec).indexOf(n), t); return api.pagePut(p).then(function () { api.touchLib(); goTo(n); close(); });
			}).catch(function (x) { api.toast(x.message || x); });
			else if (a === "sec") wholeSec(r.m.t);
		});
		/* the page's content becomes p; what was there is kept as a version first */
		function setPage(id, p) {
			return api.flushAll().then(function () { return api.pageGet(id); }).then(function (now) {
				return (now ? take(now) : Promise.resolve()).then(function () {
					var t = Date.now(), m = N.find(L().pages, id); p = JSON.parse(JSON.stringify(p)); p.id = id; p.u = Math.max(t, now ? now.u + 1 : 0); if (m) m.u = p.u;
					if (api.page() && api.page().id === id) api.snap();
					return api.pagePut(p).then(function () { api.touchLib(); api.tell({ t: "page", id: id }); return api.pullPage(); });
				});
			});
		}
		/* every page of the section as it was at time t: pages changed since go back to their newest version from before, pages deleted since
		   come back; pages made since stay */
		function wholeSec(t) {
			var sec = st.sec, ps = N.pagesOf(L(), sec), todo = ps.map(function (p) { return { p: p, v: of(p.id).filter(function (m) { return m.t <= t; })[0] }; }).filter(function (x) { return x.v && x.p.u > x.v.t; });
			var gone = L().trash.filter(function (e) { return !e.x && e.sec === sec && e.del > t && e.c <= t; }).map(function (e) { return e.id; });
			api.ask({ confirm: true, title: "Put the section back?", text: todo.length + (todo.length === 1 ? " page goes" : " pages go") + " back to how they were " + when(t) + (gone.length ? ", and " + gone.length + " deleted since " + (gone.length > 1 ? "come" : "comes") + " back" : "") + ". What is there now is kept as versions.", ok: "Put it back" }).then(function (y) {
				if (!y) return;
				todo.reduce(function (pr, x) { return pr.then(function () { return read(x.v.k).then(function (p) { return setPage(x.p.id, p); }); }); }, Promise.resolve()).then(function () {
					if (gone.length) N.trashRestore(L(), gone, Date.now()); api.touchLib(); api.repaintLib(); close(); api.toast("The section is as it was " + when(t) + ".");
				}).catch(function (x) { api.toast(x.message || x); });
			});
		}

		/* ---------- a page drawn to look at ---------- */
		function preview(s) {
			var box = $("nt-hprev"), p = s.p, w = Math.max(200, box.clientWidth - 4); box.innerHTML = ""; box.scrollTop = 0;
			var sh = document.createElement("div"); sh.className = "nt-hsheet"; var pg = document.createElement("div"); pg.className = "nt-hpage"; sh.appendChild(pg); box.appendChild(sh);
			var top = document.createElement("div"); top.className = "nt-htitle"; var mt = s.r.t || N.find(L().pages, s.r.m.id) || s.r.m; top.textContent = N.untitled(s.r.m && s.r.m.title ? s.r.m : mt); pg.appendChild(top);
			var hs = {};
			p.blocks.forEach(function (b) {
				var el = document.createElement("div"); el.className = "nt-blk nt-t-" + b.t; el.innerHTML = api.blockHtml(b); api.placeBlock(el, b); el.querySelectorAll(".nt-bh,.nt-bw,.nt-bc").forEach(function (x) { x.remove(); });
				el.querySelectorAll("[contenteditable]").forEach(function (x) { x.setAttribute("contenteditable", "false"); }); el.querySelectorAll("iframe").forEach(function (x) { var d = document.createElement("div"); d.className = "nt-card"; d.textContent = "▶ " + (b.url || "Video"); x.replaceWith(d); });
				pg.appendChild(el); hs[b.id] = el.offsetHeight;
				if (b.t === "img" || b.t === "video") { var im = el.querySelector("img,video"); if (b.key) api.blobUrl(b.key).then(function (u) { if (u) im.src = u; }); else if (b.src) im.src = b.src; }
				if (b.t === "text") el.querySelectorAll("img[data-key]").forEach(function (im2) { api.blobUrl(im2.getAttribute("data-key")).then(function (u) { if (u) im2.src = u; }); });
				if (b.t === "math") api.typeset(el.querySelector(".nt-math"), b.tex);
			});
			var z = N.bounds(p, hs), W = Math.max(900, z.w + 30), H = Math.max(300, z.h + 40), k = Math.min(1, w / W), q = Math.min(k * Math.min(2, window.devicePixelRatio || 1), Math.sqrt(16e6 / (W * H)), 16000 / H);
			pg.style.width = W + "px"; pg.style.height = H + "px"; pg.style.transform = "scale(" + k + ")"; sh.style.width = W * k + "px"; sh.style.height = H * k + "px";
			var c = document.createElement("canvas"); c.width = Math.round(W * q); c.height = Math.round(H * q); c.style.cssText = "position:absolute;left:0;top:0;pointer-events:none;width:" + W + "px;height:" + H + "px"; pg.appendChild(c);
			var x = c.getContext("2d"); x.setTransform(q, 0, 0, q, 0, 0); var ink = function () { var on = api.picsUnder(pg); x.clearRect(0, 0, W, H); p.ink.forEach(function (i) { if (i.k === "hl") api.strokeOn(x, i, null, null, on); }); p.ink.forEach(function (i) { if (i.k !== "hl") api.strokeOn(x, i, null, null, on); }); };
			ink(); pg.addEventListener("load", ink, true);
		}

		var tb = $("nt-trashbtn"); if (tb) tb.onclick = function () { open("trash"); };
		api.onChange(count); ready().then(count);
	};
})();

/* MES Notes: bringing notes in and keeping them saved (window.NTImport(api)).
 *  - backup file .mesnotes = a stored zip: notes.json (MESNotes.backup) + blobs/<key> for every picture / video
 *  - cloud: MESCloud.attach (one file "MES Notes.mesnotes" in MES Apps/Notes), merged with MESNotes.merge on open
 *  - OneNote: Microsoft Graph with the same Entra app as cloud-files.js (scope Notes.Read), signed in through the /copy-text relay pop-up;
 *    pages come as multipart HTML + InkML (includeInkML=true) and become text / picture / link boxes + strokes
 *  - files: .docx (mammoth), PDF (pdf.js: each page a picture to write on), pictures, text / Markdown / HTML */
(function () {
	"use strict";
	window.NTImport = function (api) {
		var $ = api.$, N = api.N, esc = api.esc, I = window.MESImg;
		var PDFJS = "vendor/", MAMMOTH = "vendor/mammoth.js";
		function script(src) { return new Promise(function (res, rej) { var s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = function () { rej(new Error("Could not load " + src.split("/").pop())); }; document.head.appendChild(s); }); }
		function stat(t) { $("nt-impstat").textContent = t; }

		/* ---------- backup zip ---------- */
		var warnedLinks = 0;
		function makeBackup() {
			return (api.localizeAll ? api.localizeAll().catch(function () { return 0; }) : Promise.resolve(0)).then(function (fails) {
				if (fails && fails !== warnedLinks) { warnedLinks = fails; api.toast(fails + (fails > 1 ? " pictures are" : " picture is") + " only a link to another website (it could not be copied in), so on other computers it shows only if that site lets it."); }
				return api.flushAll();
			}).then(api.pagesAll).then(function (pages) {
				var L = api.lib(), keys = N.blobKeys(pages);
				Object.keys(pages).forEach(function (k) { pages[k].ink.forEach(function (s) { delete s._b; }); });
				/* what the file will hold, taken now: a change made while it is being written still counts as unsaved */
				var bk = N.backup(L, pages); keys = N.blobKeys(bk.pages); made = { sig: N.sig(L), us: {} }; Object.keys(bk.pages).forEach(function (k) { made.us[k] = bk.pages[k].u; });
				var files = [{ name: "notes.json", data: new TextEncoder().encode(JSON.stringify(bk)) }];
				return keys.reduce(function (pr, k) { return pr.then(function () { return api.blobGet(k).then(function (b) { if (!b) return; if (b.size > 80 * 1048576) { api.toast("A video over 80 MB is kept only in this device (too big for the notes file)."); return; } return b.arrayBuffer().then(function (ab) { files.push({ name: "blobs/" + k + "|" + (b.type || "application/octet-stream").replace(/[^\w.+\/-]/g, ""), data: new Uint8Array(ab) }); }); }); }); }, Promise.resolve()).then(function () { return api.history ? api.history.forFile() : []; }).then(function (v) { return I.zipStore(files.concat(v)); });
			});
		}
		var made = null;
		function readBackup(u8, want) {
			var ents = I.zipRead(u8); if (!ents) throw new Error("This is not a MES Notes file.");
			var main = ents.filter(function (e) { return e.name === "notes.json"; })[0]; if (!main) throw new Error("This is not a MES Notes file.");
			var o = N.readBackup(new TextDecoder().decode(main.data), want), blobs = [], ver = {}, vi = null;
			ents.forEach(function (e) {
				var m = /^blobs\/([\w-]+)\|(.*)$/.exec(e.name); if (m) { blobs.push({ key: m[1], type: m[2], data: e.data }); return; }
				m = /^ver\/([\w-]+)$/.exec(e.name); if (m) ver[m[1]] = e.data; else if (e.name === "versions.json") { try { vi = JSON.parse(new TextDecoder().decode(e.data)); } catch (x) { /* the notes are fine without them */ } }
			});
			o.blobs = blobs; o.versions = vi; o.verData = ver; return o;
		}
		/* the notes of a file join the ones here (nothing here is written over): the library with N.mergeInto, each page's newer copy wins. A page
		   changed both here and there since the last look (syncU) keeps its older copy as a version. sync = the linked file itself. */
		var syncU = null, uT = 0;
		function getSync() { return syncU ? Promise.resolve(syncU) : api.kvGet("cloudsync").then(function (x) { return (syncU = x || {}); }, function () { return (syncU = {}); }); }
		function setSync(us) { syncU = us; clearTimeout(uT); uT = setTimeout(function () { api.kvPut("cloudsync", syncU).catch(function () { }); }, 300); }
		function mergeIn(u8, label, sync) {
			var both = [], n = 0, o, had = {}; api.lib().books.forEach(function (b) { had[b.id] = 1; });
			return api.flushAll().then(getSync).then(function (su) {
				var here = {}; api.lib().pages.concat(api.lib().trash).forEach(function (p) { here[p.id] = p.u; });
				o = readBackup(u8, function (id, u) { return !(sync && su[id] === u && here[id] != null); });
				return api.blobKeys();
			}).then(function (have) {
				var h = {}; have.forEach(function (k) { h[k] = 1; });
				return o.blobs.filter(function (b) { return !h[b.key]; }).reduce(function (pr, b) { return pr.then(function () { return api.blobPut(b.key, new Blob([b.data], { type: b.type })); }); }, Promise.resolve());
			}).then(function () {
				var ch = N.mergeInto(api.lib(), o.lib), want = N.wanted(api.lib());
				return Object.keys(o.pages).filter(function (k) { return want[k]; }).reduce(function (pr, k) {
					return pr.then(function () { return api.pageGet(k); }).then(function (mine) {
						var t = o.pages[k], su = sync ? syncU[k] : undefined;
						if (mine && mine.u === t.u) return;
						var clash = mine && (!sync || su == null || (mine.u !== su && t.u !== su)), lose = mine && (t.u > mine.u ? mine : t);
						if (clash && su != null) both.push(k);
						return (clash && api.history ? api.history.take(Object.assign({}, lose, { id: k })) : Promise.resolve()).then(function () {
							if (mine && t.u <= mine.u) return; n++;
							return api.pagePut(t).then(function () { api.tell({ t: "page", id: k }); if (api.page() && api.page().id === k) return api.pullPage(); });
						});
					});
				}, Promise.resolve()).then(function () {
					if (sync) setSync(o.us);
					if (o.versions && api.history) api.history.addFile(o.versions, function (k) { return o.verData[k]; });
					if (ch) { api.touchLibQuiet(); api.repaintLib(); }
					/* a file that was opened: its notebook is shown (the new one; else the one with its latest page) */
					if (label) {
						var bs = api.lib().books.filter(function (b) { return N.find(o.lib.books, b.id); }), nw = bs.filter(function (b) { return !had[b.id]; })[0];
						if (!nw && !bs.some(function (b) { return b.id === api.cur.book; })) { var lp = o.lib.pages.slice().sort(function (a, b) { return b.u - a.u; })[0], ls = lp && N.find(api.lib().secs, lp.sec); nw = ls && N.find(api.lib().books, ls.book) || bs[0]; }
						if (nw) api.openBook(nw.id);
						api.toast(label);
					}
					else if (both.length) { var m = N.find(api.lib().pages, both[0]); api.toast("“" + N.untitled(m) + "” was changed in two places. The newer one is shown; the other is in 🕘 Versions."); }
					return o;
				});
			});
		}
		api.downloadBackup = function () { makeBackup().then(function (u8) { var d = new Date(), p = function (x) { return (x < 10 ? "0" : "") + x; }; api.download(new Blob([u8], { type: "application/zip" }), "MES Notes " + d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + ".mesnotes"); }).catch(function (e) { api.toast("Could not make the file: " + (e.message || e)); }); };

		/* ---------- cloud ---------- */
		var cdoc = { name: "MES Notes.mesnotes" }, cloudSig = null, CKEY = "mes-notes:cloud";
		var cloud = window.MESCloud ? window.MESCloud.attach({
			app: "notes", folder: "MES Apps/Notes", what: "notes file", title: "MES Notes", defExt: "mesnotes", btnClass: "tu-btn tu-btn--ghost", mount: $("nt-cloudrow"), statusBefore: $("nt-filebtn"),
			toast: function (t) { api.toast(t); },
			exts: [".mesnotes"], accept: [{ description: "MES Notes", accept: { "application/zip": [".mesnotes"] } }],
			doc: function () { return cdoc; }, name: function (d) { return d.name || "MES Notes.mesnotes"; },
			bytes: function () { return makeBackup(); },
			open: function (u8, name) { cdoc = { name: name }; cloudSig = null; setTimeout(function () { mergeIn(u8, "Opened " + name + ".", true).then(function (o) { cloudSig = N.sig(o.lib); keep(); if (cloud) { cloud.refresh(); if (api.cloudDirty()) cloud.changed(cdoc); } if (api.paintState) api.paintState(); }).catch(function (e) { api.toast(e.message || String(e)); }); }, 0); return cdoc; },
			/* the file was changed by another browser or computer: its notes join these (no "which one do you keep?"), then the result is saved */
			merge: function (u8) { return mergeIn(u8, "", true).then(function (o) { cloudSig = N.sig(o.lib); keep(); if (api.paintState) api.paintState(); }); },
			busy: function () { return api.busy(); },
			dirty: function () { return cloudSig !== N.sig(api.lib()); },
			markDirty: function () { cloudSig = null; },
			saved: function (d, name) { d.name = name; cloudSig = made ? made.sig : N.sig(api.lib()); if (made) setSync(made.us); keep(); var l = cloud && cloud.link(d); if (l) api.tell({ t: "cloud", p: l.p, name: l.name, ref: l.p === "file" ? "" : l.ref, ver: l.ver, sig: cloudSig, us: syncU }); if (api.paintState) api.paintState(); setTimeout(daily, 1500); }
		}) : null;
		function keep() { var l = cloud && cloud.link(cdoc); try { if (l) localStorage.setItem(CKEY, JSON.stringify({ p: l.p, ref: l.ref, name: l.name, ver: l.ver, hid: l.hid || cdoc.__mclId, dir: l.dir, sig: cloudSig })); } catch (e) { /* ignore */ } }
		api.cloud = cloud; api.cloudDoc = function () { return cdoc; }; api.cloudDirty = function () { return cloudSig !== N.sig(api.lib()); };
		(function relink() {
			var k = null; try { k = JSON.parse(localStorage.getItem(CKEY) || "null"); } catch (e) { /* ignore */ }
			if (!k || !cloud) return;
			function put(ref) { cdoc = { name: k.name, __mcl: { p: k.p, ref: ref, name: k.name, ver: k.ver, at: Date.now(), hid: k.hid || undefined, dir: k.dir } }; cloudSig = k.sig || N.sig(api.lib()); cloud.refresh(); if (api.paintState) api.paintState(); setTimeout(function () { cloud.check(cdoc); if (api.cloudDirty()) cloud.changed(cdoc); }, 800); }
			/* another tab saved the same file: nothing left to do here */
			api.cloudSaved = function (m) { var l = cloud.link(cdoc); if (!l || l.p !== m.p || l.name !== m.name || (m.ref && m.ref !== l.ref)) return; l.ver = m.ver; l.remote = null; l.at = Date.now(); cloudSig = m.sig; if (m.us) syncU = m.us; cloud.refresh(); if (api.paintState) api.paintState(); };
			/* notes that came from another tab: that tab saves them; look again later in case it was closed first */
			var fT = 0; api.foreign = function () { cloud.refresh(); clearTimeout(fT); fT = setTimeout(function () { if (cloud.linked(cdoc) && api.cloudDirty()) cloud.changed(cdoc); }, 15000); };
			if (k.p !== "file") return put(k.ref);
			if (!k.hid || !window.indexedDB) return;
			var rq = indexedDB.open("mes-cloud", 1); rq.onupgradeneeded = function () { rq.result.createObjectStore("h"); };
			rq.onsuccess = function () { try { var g = rq.result.transaction("h").objectStore("h").get(k.hid); g.onsuccess = function () { if (g.result) { g.result.__mclId = k.hid; put(g.result); } }; } catch (e) { /* ignore */ } };
		})();
		if (!cloud) $("nt-cloudrow").innerHTML = '<p class="tu-note">The cloud script did not load. Reload the page to try again.</p>';
		var cT = 0; api.onChange(function () { if (!cloud || !cloud.linked(cdoc)) return; clearTimeout(cT); cT = setTimeout(function () { cloud.changed(cdoc); }, 2500); });

		/* ---------- a folder with a copy for each day of the week ---------- */
		/* "MES Notes backups" in a folder the person picks, or "Backups" beside the notes file in the cloud account: MES Notes Monday.mesnotes ...
		   Sunday, so at most seven files, each written over a week later (only ever these names, in that folder). One copy a day, after a save. */
		var DKEY = "mes-notes:daily", dBusy = false;
		function dget() { try { return JSON.parse(localStorage.getItem(DKEY) || "null") || {}; } catch (e) { return {}; } }
		function dset(o) { try { localStorage.setItem(DKEY, JSON.stringify(o)); } catch (e) { /* ignore */ } dpaint(o); }
		function dpaint(o) { var b = $("nt-dailybtn"); if (b) b.textContent = o.mode ? "📁 Daily backups: on, in " + (o.where || "your folder") + (o.need ? " (click to allow again)" : "") : "📁 Keep a backup folder (one copy for each day)"; }
		function dname(d) { return "MES Notes " + ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][d.getDay()] + ".mesnotes"; }
		function daily(force) {
			var o = dget(), d = new Date(), day = d.toDateString(); if (!o.mode || dBusy || (!force && (o.day === day || o.need))) return Promise.resolve();
			dBusy = true; var nm = dname(d), job;
			if (o.mode === "app") job = window.MESAppKeep ? makeBackup().then(function (u8) { return window.MESAppKeep(new Blob([u8]), nm); }).then(function () { return 1; }) : Promise.resolve(0); else if (o.mode === "dir") job = api.kvGet("dailydir").then(function (h) {
				if (!h) throw new Error("Pick the backup folder again.");
				return h.queryPermission({ mode: "readwrite" }).then(function (p) { if (p !== "granted") { o.need = 1; dset(o); return null; }
					return makeBackup().then(function (u8) { return h.getDirectoryHandle("MES Notes backups", { create: true }).then(function (b) { return b.getFileHandle(nm, { create: true }); }).then(function (f) { return f.createWritable(); }).then(function (w) { return w.write(u8).then(function () { return w.close(); }); }); }).then(function () { return 1; }); });
			});
			else { var l = cloud && cloud.link(cdoc); if (!l || l.p !== o.mode) { dBusy = false; return Promise.resolve(); }
				var P = cloud.providers[l.p], dir = (l.dir || "") + "/Backups"; job = makeBackup().then(function (u8) { return P.list(dir).then(function (a) { var x = a.filter(function (f) { return f.name === nm; })[0]; return P.write(x ? x.ref : null, nm, u8, x ? x.ver : null, false, dir); }); }).then(function () { return 1; }); }
			return job.then(function (ok) { dBusy = false; if (ok) { o.day = day; o.need = 0; dset(o); if (force) api.toast("Backup saved: " + nm + ". A new one is made each day you change your notes."); } }).catch(function (e) { dBusy = false; api.toast("The daily backup was not saved: " + (e.message || e)); });
		}
		api.dailyFolder = function () {
			var o = dget(), l = cloud && cloud.link(cdoc);
			if (o.need && o.mode === "dir") { api.kvGet("dailydir").then(function (h) { return h.requestPermission({ mode: "readwrite" }); }).then(function (p) { if (p === "granted") { o.need = 0; dset(o); daily(true); } }).catch(function (e) { api.toast(e.message || e); }); return; }
			if (o.mode) { api.ask({ confirm: true, title: "Stop the daily backups?", text: "The copies already made stay where they are.", ok: "Stop them" }).then(function (y) { if (y) dset({}); }); return; }
			if (l && l.p !== "file") { dset({ mode: l.p, where: cloud.providers[l.p].name + " › Backups" }); daily(true); return; }
			if (!window.showDirectoryPicker) { api.toast("This device can't write into a folder (Brave: turn on brave://flags/#file-system-access-api). With your notes in OneDrive, Dropbox or Google Drive the backups go there."); return; }
			window.showDirectoryPicker({ id: "mes-notes-backup", mode: "readwrite", startIn: "documents" }).then(function (h) { return api.kvPut("dailydir", h).then(function () { dset({ mode: "dir", where: h.name + " › MES Notes backups" }); return daily(true); }); }).catch(function (e) { if (e && e.name !== "AbortError") api.toast(e.message || String(e)); });
		};
		dpaint(dget()); var dT = 0; api.onChange(function () { clearTimeout(dT); dT = setTimeout(daily, 10000); }); setTimeout(daily, 8000);

		/* ---------- files ---------- */
		var fany = $("nt-fany");
		fany.onchange = function () { var only = fany.dataset.only; fany.dataset.only = ""; var fs = Array.prototype.slice.call(fany.files); fany.value = ""; importFiles(fs, only); };
		$("nt-imppick").onclick = function () { fany.click(); };
		var drop = $("nt-impdrop");
		drop.addEventListener("dragover", function (e) { e.preventDefault(); drop.classList.add("is-over"); });
		drop.addEventListener("dragleave", function () { drop.classList.remove("is-over"); });
		drop.addEventListener("drop", function (e) { e.preventDefault(); e.stopPropagation(); drop.classList.remove("is-over"); importFiles(Array.prototype.slice.call(e.dataTransfer.files || [])); });
		window.NTImportFiles = importFiles;
		function base(n) { return String(n || "").replace(/\.[^.]+$/, ""); }
		function importFiles(fs, only) {
			if (!fs.length) return;
			stat("Reading " + fs.length + " file" + (fs.length > 1 ? "s" : "") + "…");
			fs.reduce(function (pr, f) {
				return pr.then(function () {
					var n = f.name.toLowerCase();
					if (/\.mesnotes$/.test(n) || only === "mesnotes") return f.arrayBuffer().then(function (ab) { return mergeIn(new Uint8Array(ab), "Added the notes from " + f.name + "."); });
					if (/\.one(pkg)?$/.test(n)) { api.toast("OneNote's .one files can't be read in a browser: use “Sign in with Microsoft”, or export from OneNote as Word or PDF."); return; }
					if (/\.docx$/.test(n)) return docx(f);
					if (/\.pdf$/.test(n) || f.type === "application/pdf") return api.newPage(base(f.name)).then(function () { return api.pdfToPage(f, api.page(), { x: 48, y: 110 }); });
					if (/^image\//.test(f.type)) return api.newPage(base(f.name)).then(function () { return imgPage([f]); });
					if (/\.(txt|md|markdown|html?)$/.test(n) || /^text\//.test(f.type)) return f.text().then(function (t) { return api.newPage(base(f.name)).then(function () { var html = /\.html?$/.test(n) ? api.sanitize(t.replace(/^[\s\S]*<body[^>]*>|<\/body>[\s\S]*$/gi, "")) : mdish(t); api.addBlock({ t: "text", x: innerWidth <= 760 ? 16 : 48, y: 110, w: innerWidth <= 760 ? innerWidth - 40 : 720, html: html }); }); });
					api.toast("Skipped " + f.name + " (not a type MES Notes reads).");
				}).catch(function (e) { api.toast(f.name + ": " + (e.message || e)); });
			}, Promise.resolve()).then(function () { stat("Done."); });
		}
		function mdish(t) {
			return esc(t).split(/\n/).map(function (l) {
				var h = /^(#{1,3})\s+(.*)$/.exec(l); if (h) return "<h" + h[1].length + ">" + h[2] + "</h" + h[1].length + ">";
				return (l.replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/\*([^*]+)\*/g, "<i>$1</i>").replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>') || "<br>") ;
			}).join("<br>");
		}
		function imgPage(files) { var y = 110; return files.reduce(function (pr, f) { return pr.then(function () { return Promise.all([api.addBlob(f), api.imgSize(f)]).then(function (r) { var w = Math.min(r[1].w, 900, innerWidth <= 760 ? innerWidth - 32 : 900), h = Math.round(w * r[1].h / r[1].w); api.addBlock({ t: "img", key: r[0], name: f.name, x: innerWidth <= 760 ? 14 : 48, y: y, w: w, h: h }); y += h + 20; }); }); }, Promise.resolve()); }
		function docx(f) {
			return (window.mammoth ? Promise.resolve() : script(MAMMOTH)).then(function () { return f.arrayBuffer(); }).then(function (ab) { return window.mammoth.convertToHtml({ arrayBuffer: ab }); }).then(function (r) {
				return api.newPage(base(f.name)).then(function () { api.addBlock({ t: "text", x: innerWidth <= 760 ? 16 : 48, y: 110, w: innerWidth <= 760 ? innerWidth - 40 : 760, html: api.sanitize(r.value) }); });
			});
		}
		/* PDF pages as pictures, one under the other, to write on (OneNote's "printout") */
		api.pdfToPage = function (f, page, at) {
			if (!page) return Promise.resolve();
			api.toast("Reading the PDF…");
			return (window.pdfjsLib ? Promise.resolve() : script(PDFJS + "pdf.min.js")).then(function () {
				window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + "pdf.worker.min.js";
				return f.arrayBuffer();
			}).then(function (ab) { return window.pdfjsLib.getDocument({ data: ab }).promise; }).then(function (doc) {
				var n = Math.min(doc.numPages, 200), y = at.y, x = innerWidth <= 760 ? 14 : at.x || 48;
				if (doc.numPages > 200) api.toast("Only the first 200 pages were added.");
				var i = 1;
				function one() {
					if (i > n) return Promise.resolve();
					return doc.getPage(i).then(function (pgx) {
						var vp1 = pgx.getViewport({ scale: 1 }), k = Math.min(2.2, 1800 / vp1.width), vp = pgx.getViewport({ scale: k }), c = document.createElement("canvas"); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
						var cx = c.getContext("2d"); cx.fillStyle = "#fff"; cx.fillRect(0, 0, c.width, c.height);
						return pgx.render({ canvasContext: cx, viewport: vp }).promise.then(function () { return new Promise(function (res) { c.toBlob(res, "image/jpeg", 0.88); }); }).then(function (b) {
							return api.addBlob(b).then(function (key) { var w = Math.round(vp1.width * 96 / 72), h = Math.round(vp1.height * 96 / 72); if (innerWidth <= 760 && w > innerWidth - 32) { h = Math.round(h * (innerWidth - 32) / w); w = innerWidth - 32; } api.addBlock({ t: "img", key: key, name: f.name + " p" + i, x: x, y: y, w: w, h: h }); y += h + 20; i++; return one(); });
						});
					});
				}
				return one().then(function () { api.toast("Added " + n + " PDF page" + (n > 1 ? "s" : "") + ": write on them with a pen."); });
			}).catch(function (e) { api.toast("Could not read the PDF: " + (e.message || e)); });
		};

		/* ---------- OneNote (Microsoft Graph) ---------- */
		var MS = "https://login.microsoftonline.com/common/oauth2/v2.0/", CID = "294df2de-6d61-4c56-a0c1-c79cd09a2e8e", RELAY = "https://mes.fm/copy-text", SCOPE = "Notes.Read offline_access", G = "https://graph.microsoft.com/v1.0/me/onenote/", TOK = "mes-notes:ms";
		var mock = /[?&]onenotemock=1\b/.test(location.search);
		function ls(k, v) { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || "null"); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { return null; } }
		function b64url(buf) { return btoa(String.fromCharCode.apply(null, new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
		function rnd(n) { var a = new Uint8Array(n); crypto.getRandomValues(a); return b64url(a); }
		function form(o) { return Object.keys(o).map(function (k) { return encodeURIComponent(k) + "=" + encodeURIComponent(o[k]); }).join("&"); }
		function tokenCall(body) { return fetch(MS + "token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: form(body) }).then(function (r) { return r.json().then(function (j) { if (!r.ok || !j.access_token) throw new Error(j.error_description || j.error || "Microsoft sign-in failed"); return j; }); }); }
		function saveTok(j) { var t = { a: j.access_token, r: j.refresh_token || (ls(TOK) || {}).r, e: Date.now() + (j.expires_in || 3600) * 1000 - 60000 }; ls(TOK, t); return t; }
		function signIn() {
			var w = window.open("", "mesms", "width=520,height=700");
			if (!w) return Promise.reject(new Error("The sign-in window was blocked. Allow pop-ups for mes.fm and try again."));
			try { w.document.body.innerHTML = '<p style="font:16px system-ui;padding:2em">Opening Microsoft…</p>'; } catch (e) { /* ignore */ }
			var verifier = rnd(48), state = rnd(16);
			return crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)).then(function (h) {
				ls("mes-cloud:oauth:" + state, { p: "onenote", t: Date.now() });
				w.location.href = MS + "authorize?" + form({ client_id: CID, response_type: "code", redirect_uri: RELAY, response_mode: "query", scope: SCOPE, code_challenge: b64url(h), code_challenge_method: "S256", state: state, prompt: "select_account" });
				return new Promise(function (res, rej) {
					var t0 = Date.now(), timer = setInterval(look, 600);
					function look() {
						var got = ls("mes-cloud:code:" + state);
						if (got) { clearInterval(timer); ls("mes-cloud:code:" + state, null); ls("mes-cloud:oauth:" + state, null); if (got.error || !got.code) return rej(new Error(got.desc || got.error || "Sign-in was cancelled")); return res(got.code); }
						if (Date.now() - t0 > 300000 || (w.closed && Date.now() - t0 > 3000 && !ls("mes-cloud:code:" + state))) { clearInterval(timer); ls("mes-cloud:oauth:" + state, null); rej(new Error(w.closed ? "The sign-in window was closed." : "The sign-in took too long.")); }
					}
				});
			}).then(function (code) { return tokenCall({ client_id: CID, grant_type: "authorization_code", code: code, redirect_uri: RELAY, code_verifier: verifier, scope: SCOPE }); }).then(saveTok);
		}
		function token() {
			var t = ls(TOK); if (!t) return Promise.reject(new Error("signin"));
			if (t.e > Date.now()) return Promise.resolve(t.a);
			if (!t.r) return Promise.reject(new Error("signin"));
			return tokenCall({ client_id: CID, grant_type: "refresh_token", refresh_token: t.r, scope: SCOPE }).then(function (j) { return saveTok(j).a; }).catch(function () { ls(TOK, null); throw new Error("signin"); });
		}
		function graph(url, raw, tries) {
			if (mock) return mockGraph(url, raw);
			return token().then(function (a) { return fetch(/^https:/.test(url) ? url : G + url, { headers: { Authorization: "Bearer " + a } }); }).then(function (r) {
				if (r.status === 429 && (tries || 0) < 4) { var w = (+r.headers.get("Retry-After") || 5) * 1000; stat("Microsoft asks us to slow down: waiting " + Math.round(w / 1000) + " s…"); return new Promise(function (res) { setTimeout(res, w); }).then(function () { return graph(url, raw, (tries || 0) + 1); }); }
				if (r.status === 401) { ls(TOK, null); throw new Error("signin"); }
				if (!r.ok) return r.text().then(function (t) { var m = ""; try { m = JSON.parse(t).error.message; } catch (e) { m = t.slice(0, 160); } throw new Error("Microsoft said: " + (m || r.status)); });
				return raw ? r : r.json();
			});
		}
		function all(url) { var out = []; function next(u) { return graph(u).then(function (j) { out = out.concat(j.value || []); return j["@odata.nextLink"] ? next(j["@odata.nextLink"]) : out; }); } return next(url); }
		function paintMs() {
			var signed = !!ls(TOK) || mock;
			$("nt-msrow").innerHTML = signed ? '<button type="button" class="tu-btn tu-btn--primary" id="nt-mslist">Show my OneNote notebooks</button> <button type="button" class="tu-btn tu-btn--ghost" id="nt-msout">Sign out</button>' : '<button type="button" class="tu-btn tu-btn--primary" id="nt-mssign">Sign in with Microsoft</button>';
			if ($("nt-mssign")) $("nt-mssign").onclick = function () { stat("Waiting for Microsoft…"); signIn().then(function () { paintMs(); listBooks(); }).catch(function (e) { stat(e.message); }); };
			if ($("nt-mslist")) $("nt-mslist").onclick = listBooks;
			if ($("nt-msout")) $("nt-msout").onclick = function () { ls(TOK, null); $("nt-onlist").innerHTML = ""; paintMs(); stat("Signed out."); };
		}
		paintMs();
		var secsFound = [];
		function listBooks() {
			stat("Reading your notebooks…");
			all("sections?$select=id,displayName,lastModifiedDateTime&$expand=parentNotebook($select=id,displayName)&$top=100").then(function (secs) {
				secsFound = secs; var byBook = {};
				secs.forEach(function (s) { var b = s.parentNotebook || { id: "?", displayName: "Notebook" }; (byBook[b.id] = byBook[b.id] || { b: b, s: [] }).s.push(s); });
				var html = Object.keys(byBook).map(function (k) { var g = byBook[k]; return '<div class="nt-onbook"><b>📓 ' + esc(g.b.displayName) + '</b>' + g.s.map(function (s) { return '<label class="nt-onsec"><input type="checkbox" value="' + esc(s.id) + '"> ' + esc(s.displayName) + "</label>"; }).join("") + "</div>"; }).join("");
				$("nt-onlist").innerHTML = (html || "<p>No sections found.</p>") + (html ? '<div class="nt-popacts"><button type="button" class="tu-btn tu-btn--primary" id="nt-ongo">Import the ticked sections</button><span class="tu-note">Each becomes a section here, in a notebook of the same name. Importing again updates pages you brought in before.</span></div>' : "");
				stat(secs.length + " sections found.");
				if ($("nt-ongo")) $("nt-ongo").onclick = function () { var ids = Array.prototype.map.call($("nt-onlist").querySelectorAll("input:checked"), function (x) { return x.value; }); if (!ids.length) { stat("Tick one or more sections first."); return; } importSections(ids); };
			}).catch(function (e) { if (e.message === "signin") { paintMs(); stat("Please sign in again."); } else stat(e.message); });
		}
		function importSections(ids) {
			var L = api.lib(), done = 0, total = 0;
			return ids.reduce(function (pr, sid) {
				return pr.then(function () {
					var s = secsFound.filter(function (x) { return x.id === sid; })[0], bn = (s.parentNotebook || {}).displayName || "OneNote";
					var bk = L.books.filter(function (b) { return b.name === bn; })[0], t = Date.now();
					if (!bk) { bk = { id: N.uid(), name: bn, color: N.COLORS[L.books.length % N.COLORS.length], c: t, u: t }; L.books.push(bk); }
					var sec = L.secs.filter(function (x) { return x.book === bk.id && x.name === s.displayName; })[0];
					if (!sec) { sec = { id: N.uid(), book: bk.id, name: s.displayName, color: N.COLORS[(L.secs.length + 3) % N.COLORS.length], o: N.nextOrder(N.secsOf(L, bk.id)), c: t, u: t }; L.secs.push(sec); }
					api.touchLib();
					stat("Reading the pages of " + s.displayName + "…");
					return all("sections/" + sid + "/pages?$select=id,title,level,order,createdDateTime,lastModifiedDateTime&pagelevel=true&$top=100").then(function (pages) {
						pages.sort(function (a, b) { return (a.order || 0) - (b.order || 0); }); total += pages.length;
						return pages.reduce(function (p2, gp, i) { return p2.then(function () { stat("Importing " + (++done) + " of " + total + ": " + (gp.title || "Untitled")); return onePage(gp, sec, i + 1); }).catch(function (e) { if (e.message === "signin") throw e; api.toast((gp.title || "A page") + ": " + e.message); }); }, Promise.resolve());
					});
				});
			}, Promise.resolve()).then(function () { api.touchLib(); stat("Done: " + done + " pages imported."); var s0 = L.secs.filter(function (x) { return x.name === (secsFound.filter(function (y) { return y.id === ids[0]; })[0] || {}).displayName; })[0]; if (s0) { api.openBook(s0.book); api.openSec(s0.id); } })
				.catch(function (e) { if (e.message === "signin") { paintMs(); stat("Microsoft signed you out: sign in again and import the rest."); } else stat(e.message); });
		}
		function onePage(gp, sec, order) {
			var L = api.lib();
			return graph("pages/" + gp.id + "/content?includeInkML=true", true).then(function (r) {
				var ct = r.headers.get("Content-Type") || "";
				return r.text().then(function (body) { return { parts: N.parseMultipart(body, ct) }; });
			}).then(function (o) {
				var htmlPart = o.parts.filter(function (p) { return /html/.test(p.type); })[0] || o.parts[0], inkPart = o.parts.filter(function (p) { return /inkml|xml/.test(p.type); })[0];
				var page = { id: "", u: Date.now(), bg: "none", blocks: [], ink: inkPart ? N.parseInkML(inkPart.body) : [] };
				return pageFromHtml(htmlPart ? htmlPart.body : "", page).then(function () {
					var m = L.pages.filter(function (p) { return p.ext === "onenote:" + gp.id; })[0], t = Date.now(), c = Date.parse(gp.createdDateTime) || t;
					if (!m) { m = { id: N.uid(), sec: sec.id, title: gp.title || "", lv: Math.max(0, Math.min(2, gp.level || 0)), o: order, c: c, u: t, ext: "onenote:" + gp.id }; L.pages.push(m); }
					else { m.title = gp.title || m.title; m.u = t; m.sec = sec.id; m.lv = Math.max(0, Math.min(2, gp.level || 0)); m.o = order; }
					page.id = m.id; page.u = t;
					api.touchLib(); return api.pagePut(N.normPage(page, m.id));
				});
			});
		}
		/* OneNote page HTML: absolutely placed <div>s of text, <img>s, <iframe> videos, <object> files */
		function pageFromHtml(html, page) {
			var doc = new DOMParser().parseFromString(html, "text/html"), jobs = [], y0 = 110, top = 0;
			function pos(el, w) { var p = N.absPos(el.getAttribute("style")); if (p.x == null) { p.x = 48; p.y = y0; } p.y = (p.y || 0) + 40; top = Math.max(top, p.y); return p; }
			function addImg(im, p) {
				var src = im.getAttribute("data-fullres-src") || im.getAttribute("src") || "", w = +im.getAttribute("width") || p.w || 400, h = +im.getAttribute("height") || Math.round(w * 0.6);
				var b = { id: N.uid(), t: "img", x: p.x, y: p.y, w: w, h: h, name: im.getAttribute("alt") || "picture" }; page.blocks.push(b);
				if (/^data:/.test(src)) { b.src = src; return; }
				if (!/^https:\/\/graph\.microsoft\.com\//.test(src) && !mock) { b.src = src; return; }
				jobs.push(graph(src, true).then(function (r) { return r.blob(); }).then(api.addBlob).then(function (key) { b.key = key; }).catch(function () { b.t = "embed"; b.url = "https://www.onenote.com"; b.name = "A picture could not be copied"; b.h = 60; }));
			}
			Array.prototype.forEach.call(doc.body.children, function (el) {
				var tag = el.tagName;
				if (tag === "IMG") { addImg(el, pos(el)); return; }
				if (tag === "IFRAME") { var u = el.getAttribute("data-original-src") || el.getAttribute("src") || ""; var p = pos(el); page.blocks.push({ id: N.uid(), t: "embed", url: u, x: p.x, y: p.y, w: +el.getAttribute("width") || 560, h: +el.getAttribute("height") || 315 }); return; }
				if (tag === "OBJECT") { var p2 = pos(el); page.blocks.push({ id: N.uid(), t: "embed", url: "https://www.onenote.com", name: "Attached file: " + (el.getAttribute("data-attachment") || "file") + " (open it in OneNote)", x: p2.x, y: p2.y, w: 420, h: 66 }); return; }
				var p3 = pos(el), imgs = el.querySelectorAll("img"), dy = 0;
				el.querySelectorAll("iframe, object").forEach(function (x) { x.remove(); });
				/* a box of only pictures: each picture becomes its own block; text with pictures in it: the pictures stay in their place in the text */
				if (!N.htmlText(el.innerHTML || "").trim()) {
					Array.prototype.forEach.call(imgs, function (im) { var w = +im.getAttribute("width") || 400; addImg(im, { x: p3.x, y: p3.y + dy, w: w }); dy += (+im.getAttribute("height") || w * 0.6) + 10; im.remove(); });
					return;
				}
				var tb = { id: N.uid(), t: "text", x: p3.x, y: p3.y, w: p3.w || 624, html: "" }, pics = [];
				Array.prototype.forEach.call(imgs, function (im) {
					var src = im.getAttribute("data-fullres-src") || im.getAttribute("src") || "";
					if (/^data:image\//.test(src)) return;
					if (!/^https:\/\/graph\.microsoft\.com\//.test(src) && !mock) { if (!/^https:/.test(src)) im.remove(); return; }
					pics.push(graph(src, true).then(function (r) { return r.blob(); }).then(function (bl) { return api.addBlob(bl).then(function (key) { im.setAttribute("data-key", key); im.setAttribute("src", URL.createObjectURL(bl)); }); }).catch(function () { im.replaceWith(doc.createTextNode("[a picture could not be copied]")); }));
				});
				page.blocks.push(tb);
				jobs.push(Promise.all(pics).then(function () { tb.html = api.sanitize(el.innerHTML || ""); }));
				y0 = Math.max(y0, top + 60);
			});
			page.ink.forEach(function (s) { for (var i = 1; i < s.p.length; i += 3) s.p[i] += 40; });
			return Promise.all(jobs);
		}
		/* ?onenotemock=1: a made-up notebook so the import can be tried without a Microsoft account */
		function mockGraph(url, raw) {
			var resp = function (body, ct) { return { headers: { get: function () { return ct; } }, text: function () { return Promise.resolve(body); }, blob: function () { var c = document.createElement("canvas"); c.width = 320; c.height = 180; var x = c.getContext("2d"); x.fillStyle = "#cfe3ff"; x.fillRect(0, 0, 320, 180); x.fillStyle = "#123"; x.font = "28px sans-serif"; x.fillText("OneNote picture", 40, 100); return new Promise(function (res) { c.toBlob(res); }); }, json: function () { return Promise.resolve(JSON.parse(body)); } }; };
			if (/^sections\?/.test(url)) return Promise.resolve({ value: [{ id: "s1", displayName: "MES Solutions", parentNotebook: { id: "b1", displayName: "MES Notes" } }, { id: "s2", displayName: "Math Q-A", parentNotebook: { id: "b1", displayName: "MES Notes" } }] });
			if (/^sections\/\w+\/pages/.test(url)) return Promise.resolve({ value: [{ id: "p1", title: "1061 Partial Derivatives", level: 0, order: 0, createdDateTime: "2026-12-06T19:19:00Z" }, { id: "p2", title: "1061 COPY", level: 1, order: 1, createdDateTime: "2026-12-06T19:20:00Z" }] });
			if (/content/.test(url)) {
				var h = '<html><head><title>x</title></head><body><div style="position:absolute;left:48px;top:120px;width:624px"><p><b>MES:</b> <a href="https://mes.fm/math">https://mes.fm/math</a></p><ul><li>Donate: <a href="https://mes.fm/donate">https://mes.fm/donate</a></li></ul></div><img style="position:absolute;left:48px;top:260px" width="320" height="180" src="https://graph.microsoft.com/v1.0/me/onenote/resources/1/$value"></body></html>';
				var ink = '<inkml:ink xmlns:inkml="http://www.w3.org/2003/InkML"><inkml:definitions><inkml:context xml:id="ctx0"><inkml:inkSource xml:id="s"><inkml:traceFormat><inkml:channel name="X" type="integer" units="himetric"/><inkml:channel name="Y" type="integer" units="himetric"/></inkml:traceFormat></inkml:inkSource></inkml:context><inkml:brush xml:id="br0"><inkml:brushProperty name="width" value="0.05" units="cm"/><inkml:brushProperty name="color" value="#1E6FD9"/></inkml:brush></inkml:definitions><inkml:trace contextRef="#ctx0" brushRef="#br0">12700 6000, \'500\'300, 500 300, 500 -200, 500 -400</inkml:trace></inkml:ink>';
				var b = "--MOCK\r\nContent-Type: text/html\r\n\r\n" + h + "\r\n--MOCK\r\nContent-Type: application/inkml+xml\r\n\r\n" + ink + "\r\n--MOCK--";
				return Promise.resolve(resp(b, 'multipart/mixed; boundary="MOCK"'));
			}
			return Promise.resolve(resp("", "image/png"));
		}
	};
})();

/* MES Notes (mes.fm/notes): notebooks > sections > pages; each page = text boxes, pictures, videos, embeds, equations and pen ink.
 * Storage: IndexedDB "mes-notes" (kv: library + current place, pages: one record per page, blobs: pictures / videos).
 * Ink is drawn on two canvases over the page (committed strokes + the one being drawn); the pen hover dot is a DOM element,
 * so it shows in recordings of the page. record.js (window.NTRecord) and import.js (window.NTImport) get the `api` below. */
(function () {
	"use strict";
	var N = window.MESNotes, root = document.getElementById("nt");
	if (!N || !root) return;
	function $(id) { return document.getElementById(id); }
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
	var UKEY = "mes-notes:ui";
	var ui = { tool: "type", pen: 0, pens: N.PENS.map(function (p) { return Object.assign({ k: "pen" }, p); }), press: true, finger: false, cur: true, mcur: false, light: false, panes: true, sw: 0, pw: 0, z: 1, right: false, toc: false, tocm: "", tw: 0, hs: false, hp: false, nobar: false, popt: true, autopen: true, es: 16, lz: 2.5 };
	try { var u0 = JSON.parse(localStorage.getItem(UKEY) || "null"); if (u0) { ui = Object.assign(ui, u0); if (!Array.isArray(ui.pens) || !ui.pens.length) ui.pens = N.PENS.slice(); if (ui.tool === "lasso") ui.tool = ui.haspen ? "pen" : "type"; } } catch (e) { /* ignore */ }
	function saveUi() { try { localStorage.setItem(UKEY, JSON.stringify(ui)); } catch (e) { /* ignore */ } }

	/* ---------- IndexedDB ---------- */
	var dbp = null;
	function idb() {
		if (dbp) return dbp;
		dbp = new Promise(function (res, rej) {
			if (!window.indexedDB) return rej(new Error("This device can't keep notes (no IndexedDB)."));
			var r = indexedDB.open("mes-notes", 1);
			r.onupgradeneeded = function () { var d = r.result; ["kv", "pages", "blobs"].forEach(function (n) { if (!d.objectStoreNames.contains(n)) d.createObjectStore(n); }); };
			r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); };
		});
		return dbp;
	}
	function tx(store, mode, fn) {
		return idb().then(function (d) {
			return new Promise(function (res, rej) {
				var t = d.transaction(store, mode), st = t.objectStore(store), out = fn(st);
				t.oncomplete = function () { res(out && "result" in out ? out.result : out); }; t.onerror = function () { rej(t.error); }; t.onabort = function () { rej(t.error); };
			});
		});
	}
	function kvGet(k) { return tx("kv", "readonly", function (s) { return s.get(k); }); }
	function kvPut(k, v) { return tx("kv", "readwrite", function (s) { s.put(v, k); }); }
	function pageGet(id) { return tx("pages", "readonly", function (s) { return s.get(id); }); }
	function pagePut(p) { return tx("pages", "readwrite", function (s) { s.put(p, p.id); }); }
	function pageDel(id) { return tx("pages", "readwrite", function (s) { s.delete(id); }); }
	function pagesAll() { return idb().then(function (d) { return new Promise(function (res, rej) { var out = {}, r = d.transaction("pages").objectStore("pages").openCursor(); r.onsuccess = function () { var c = r.result; if (c) { out[c.key] = c.value; c.continue(); } else res(out); }; r.onerror = function () { rej(r.error); }; }); }); }
	function blobPut(key, b) { return tx("blobs", "readwrite", function (s) { s.put(b, key); }); }
	function blobGet(key) { return tx("blobs", "readonly", function (s) { return s.get(key); }); }
	function blobKeys() { return tx("blobs", "readonly", function (s) { return s.getAllKeys(); }); }
	function blobDel(key) { return tx("blobs", "readwrite", function (s) { s.delete(key); }); }
	var urls = {};
	function blobUrl(key) {
		if (urls[key]) return Promise.resolve(urls[key]);
		return blobGet(key).then(function (b) { if (!b) return ""; urls[key] = URL.createObjectURL(b); return urls[key]; });
	}
	function addBlob(b) { var key = "b" + N.uid(12); return blobPut(key, b).then(function () { urls[key] = URL.createObjectURL(b); return key; }); }

	/* ---------- state ---------- */
	var L = null, cur = { book: "", sec: "", page: "" }, page = null, dirtyLib = false, libTimer = 0, pageTimer = 0, changeHooks = [];
	function now() { return Date.now(); }
	function touchLib() { dirtyLib = true; clearTimeout(libTimer); libTimer = setTimeout(flushLib, 400); changed(); }
	/* Several tabs can have the notes open (one on the pen display, one with the finished copy). Each keeps the library in memory, so a save
	   reads what is stored first and joins the two (N.mergeInto: newest wins, nothing of the other tab is written over), then tells the
	   others. fast = the tab is closing: no time to read first. */
	var chan = null; try { chan = new BroadcastChannel("mes-notes-sync"); } catch (e) { /* one tab only */ }
	function tell(m) { if (chan) try { chan.postMessage(m); } catch (e) { /* ignore */ } }
	function flushLib(fast) {
		clearTimeout(libTimer); if (!dirtyLib) return Promise.resolve(); dirtyLib = false;
		if (fast === true) return kvPut("lib", L).then(function () { tell({ t: "lib" }); }).catch(function () { /* closing */ });
		var ch = false;
		return tx("kv", "readwrite", function (st) { var g = st.get("lib"); g.onsuccess = function () { if (g.result) ch = N.mergeInto(L, N.normalize(g.result)); st.put(L, "lib"); }; return null; })
			.then(function () { tell({ t: "lib" }); if (ch) repaintLib(); }).catch(function (e) { dirtyLib = true; toast("Could not save: " + (e.message || e)); });
	}
	function touchPage(noTitle) {
		if (!page) return;
		page.u = Math.max(now(), page.u + 1);
		var m = N.find(L.pages, page.id); if (m) { m.u = Math.max(page.u, m.u); touchLib(); }
		clearTimeout(pageTimer); pageTimer = setTimeout(flushPage, 500);
		if (!noTitle) paintPages();
		changed();
	}
	/* baseU / baseSig = the stored copy of the open page this tab started from (N.pageSigs), so a change another tab made can be told apart
	   from ours and both kept (N.mergePage) */
	var baseU = -1, baseSig = { bg: "none", m: {} }, foreign = [];
	function setBase(p, theirs) {
		var g = N.pageSigs(p);
		if (theirs) { var t = N.pageSigs(theirs.page), took = {}; theirs.took.forEach(function (id) { took[id] = 1; }); Object.keys(t.m).forEach(function (id) { if (!took[id]) t.m[id] = theirs.same[id] ? g.m[id] || t.m[id] : t.m[id]; else t.m[id] = g.m[id] || t.m[id]; }); g = { bg: theirs.page.bg, m: t.m }; }
		baseU = theirs ? theirs.page.u : p.u; baseSig = g;
	}
	function flushPage(fast) {
		clearTimeout(pageTimer); if (!page || page.u === baseU) return Promise.resolve();
		var p = page, old = null;
		if (fast === true) { baseU = p.u; return pagePut(p).then(function () { tell({ t: "page", id: p.id }); }).catch(function () { /* closing */ }); }
		return tx("pages", "readwrite", function (st) {
			var g = st.get(p.id);
			g.onsuccess = function () {
				old = g.result || null;
				if (old && page === p && baseU >= 0 && old.u !== baseU) { old = N.normPage(old, p.id); joinPage(old); if (p.u === baseU) return; }
				st.put(p, p.id); if (page === p) setBase(p);
			};
			return null;
		}).then(function () { tell({ t: "page", id: p.id }); if (old && api.history) api.history.before(old, p); }).catch(function (e) { baseU = -2; toast("Could not save the page: " + (e.message || e)); });
	}
	/* another tab saved this page: take what it changed, keep what this tab changed */
	function joinPage(theirs) {
		syncAllText();
		var before = page.u, r = N.mergePage(baseSig, page, theirs), same = {};
		page.blocks.concat(page.ink).forEach(function (o) { same[o.id] = N.itemSig(o); }); theirs.blocks.concat(theirs.ink).forEach(function (o) { same[o.id] = same[o.id] === N.itemSig(o); });
		if (hist.length || redo.length) { foreign.push({ b: baseSig, t: theirs }); if (foreign.length > 40) { hist = []; redo = []; foreign = []; histCut = true; histUi(); } }
		page.blocks = r.blocks; page.ink = r.ink; if (page.bg !== r.bg) { page.bg = r.bg; pg.className = "nt-page bg-" + page.bg; paintBg(); }
		var took = {}; r.took.forEach(function (id) { took[id] = 1; });
		r.gone.forEach(function (id) { var el = blockEl(id); if (el) offScreen(function () { el.remove(); }); });
		page.blocks.forEach(function (b) { var el = blockEl(b.id); if (el && took[b.id]) { offScreen(function () { el.remove(); }); el = null; } if (!el) mountBlock(b); });
		if (sel) { sel = null; paintSel(); }
		layout(); if (ui.toc) paintToc();
		setBase(page, { page: theirs, took: r.took, same: same });
		page.u = r.mine ? Math.max(before, theirs.u + 1, now()) : theirs.u;
		var m = N.find(L.pages, page.id); if (m && m.u < page.u) { m.u = page.u; dirtyLib = true; clearTimeout(libTimer); libTimer = setTimeout(flushLib, 400); }
		drawInkNow();
	}
	/* look at the stored copy of the open page (a message from another tab, or the notes file brought a newer one) */
	var pullT = 0;
	function pullPage() {
		clearTimeout(pullT); if (!page) return Promise.resolve();
		if (live || panning) { pullT = setTimeout(pullPage, 300); return Promise.resolve(); }
		var p = page;
		return pageGet(p.id).then(function (o) {
			if (!o || page !== p || o.u === baseU) return;
			if (live) { pullT = setTimeout(pullPage, 300); return; }
			joinPage(N.normPage(o, p.id)); if (p.u !== baseU) { clearTimeout(pageTimer); pageTimer = setTimeout(flushPage, 500); }
			paintState();
		}).catch(function () { /* the next save joins them */ });
	}
	function repaintLib() {
		var b = N.find(L.books, cur.book), sc = N.find(L.secs, cur.sec);
		if (!b) { cur.book = L.books[0].id; }
		paintBook();
		if (!sc || sc.book !== cur.book) { sc = N.secsOf(L, cur.book)[0]; if (page) flushPage(); page = null; openSec(sc ? sc.id : ""); }
		else if (page && !N.find(L.pages, page.id)) { page = null; openSec(cur.sec); toast("This page was deleted in another tab or on another computer. It is in the trash."); }
		else {
			paintSecs(); paintPages();
			var m = page && N.find(L.pages, page.id), ti = $("nt-title"); if (m && document.activeElement !== ti && ti.value !== (m.title || "")) ti.value = m.title || "";
			if (!page && !cur.page && N.pagesOf(L, cur.sec).length) openSec(cur.sec);
		}
		paintState();
	}
	function pullLib() { return kvGet("lib").then(function (o) { if (o && N.mergeInto(L, N.normalize(o))) { repaintLib(); return true; } return false; }).catch(function () { return false; }); }
	if (chan) chan.onmessage = function (e) {
		var m = e.data || {}; if (!L) return;
		if (m.t === "lib") pullLib().then(function (ch) { if (ch && api.foreign) api.foreign(); });
		else if (m.t === "page" && page && m.id === page.id) pullPage();
		else if (m.t === "cloud" && api.cloudSaved) api.cloudSaved(m);
		else if (m.t === "ver" && api.history) api.history.changed();
	};
	function flushAll() { syncAllText(); return Promise.all([flushPage(), flushLib()]); }
	function changed() { changeHooks.forEach(function (f) { try { f(); } catch (e) { /* ignore */ } }); paintState(); }
	window.addEventListener("pagehide", function () { syncAllText(); flushPage(true); flushLib(true); });
	document.addEventListener("visibilitychange", function () { if (document.hidden) { syncAllText(); flushPage(); flushLib(); } });
	function saveCur() { var j = JSON.stringify(cur); try { localStorage.setItem("mes-notes:cur", j); sessionStorage.setItem("mes-notes:cur", j); } catch (e) { /* ignore */ } }   // each tab comes back to its own page

	/* ---------- toast ---------- */
	/* o = {ms, url, label}: how long it stays, a link in it */
	function toast(msg, undo, o) {
		var t = $("nt-toast");
		if (!t) { t = document.createElement("div"); t.id = "nt-toast"; t.className = "nt-toast"; t.setAttribute("role", "status"); root.appendChild(t); }
		t.innerHTML = esc(msg) + (undo ? ' <button type="button">Undo</button>' : "") + (o && o.url ? ' <a href="' + esc(o.url) + '" target="_blank" rel="noopener" style="color:#fff;text-decoration:underline;margin-left:.5em;white-space:nowrap">' + esc(o.label) + "</a>" : ""); t.hidden = false;
		if (undo) t.querySelector("button").onclick = function () { undo(); t.hidden = true; };
		clearTimeout(toast._t); toast._t = setTimeout(function () { t.hidden = true; }, o && o.ms || (undo ? 7000 : 2600));
	}

	/* ---------- in-page questions (window.prompt / confirm leave full screen and Fill window, so the page asks itself) ---------- */
	function ask(o) {
		return new Promise(function (res) {
			var prevFocus = document.activeElement, d = document.createElement("div");
			d.className = "nt-pop nt-ask"; d.setAttribute("role", "dialog"); d.setAttribute("aria-modal", "true");
			d.innerHTML = '<div class="nt-pophead"><h2>' + esc(o.title || "") + '</h2><button type="button" class="nt-b" data-x aria-label="Cancel">✕</button></div>' + (o.text ? '<p class="nt-asktext">' + esc(o.text) + "</p>" : "") +
				(o.words != null ? '<label class="nt-asklab">Words<input type="text" class="nt-askin" data-w autocomplete="off"></label><label class="nt-asklab">Address' : "") +
				(o.confirm ? "" : '<input type="text" class="nt-askin" data-v autocomplete="off" spellcheck="false">') + (o.words != null ? "</label>" : "") +
				'<div class="nt-popacts"><button type="button" class="tu-btn ' + (o.danger ? "nt-dangerbtn" : "tu-btn--primary") + '" data-ok>' + esc(o.ok || "OK") + '</button><button type="button" class="tu-btn tu-btn--ghost" data-x>Cancel</button></div>';
			/* open where the person is looking (not at the top of the notes, which made the page jump up when scrolled down) */
			var wy = window.scrollY, wx = window.scrollX, st = scroll.scrollTop, sl0 = scroll.scrollLeft, rr = root.getBoundingClientRect();
			root.appendChild(d);
			d.style.top = Math.max(60, Math.min(rr.height - d.offsetHeight - 10, window.innerHeight * 0.25 - rr.top)) + "px";
			var inp = d.querySelector("[data-v]"), wi = d.querySelector("[data-w]"); if (wi) wi.value = o.words;
			function val() { return wi ? { url: inp.value, words: wi.value } : inp.value; }
			function keep() { window.scrollTo(wx, wy); scroll.scrollTop = st; scroll.scrollLeft = sl0; }
			if (inp) { inp.value = o.value || ""; if (o.placeholder) inp.placeholder = o.placeholder; setTimeout(function () { inp.focus({ preventScroll: true }); inp.select(); }, 0); } else setTimeout(function () { d.querySelector("[data-ok]").focus({ preventScroll: true }); }, 0);
			function end(v) { d.remove(); if (prevFocus && prevFocus.focus && o.refocus !== false) { try { prevFocus.focus({ preventScroll: true }); } catch (e) { /* ignore */ } } keep(); res(v); setTimeout(keep, 0); }
			d.addEventListener("click", function (e) { if (e.target.closest("[data-ok]")) end(inp ? val() : true); else if (e.target.closest("[data-x]")) end(inp ? null : false); });
			d.addEventListener("keydown", function (e) { e.stopPropagation(); if (e.key === "Escape") { e.preventDefault(); end(inp ? null : false); } else if (e.key === "Enter" && (inp || e.target.closest("[data-ok]"))) { e.preventDefault(); end(inp ? val() : true); } });
		});
	}

	/* ---------- panes ---------- */
	function book() { return N.find(L.books, cur.book) || L.books[0]; }
	function paintBook() {
		var b = book(); $("nt-bookname").textContent = b.name; $("nt-bookdot").style.background = b.color;
	}
	function menuAt(btn, items) {
		closeMenus();
		var m = document.createElement("div"); m.className = "nt-menu nt-ctx"; m.setAttribute("role", "menu");
		items.forEach(function (it) {
			if (it === "-") { var h = document.createElement("div"); h.className = "nt-mh"; h.textContent = ""; m.appendChild(h); return; }
			if (it.head) { var hh = document.createElement("div"); hh.className = "nt-mh"; hh.textContent = it.head; m.appendChild(hh); return; }
			if (it.note) { var nt = document.createElement("div"); nt.className = "nt-mnote"; nt.textContent = it.note; m.appendChild(nt); return; }
			var b = document.createElement("button"); b.type = "button"; b.textContent = it.t; if (it.danger) b.className = "nt-danger";
			if (it.html) b.innerHTML = it.html;
			b.onclick = function () { closeMenus(); it.f(); }; m.appendChild(b);
		});
		root.appendChild(m);
		var r = root.getBoundingClientRect(), br = btn.getBoundingClientRect ? btn.getBoundingClientRect() : { left: btn.x, bottom: btn.y, top: btn.y };
		m.style.position = "absolute"; var mw = m.offsetWidth || 260, mh = m.offsetHeight || 120; m.style.left = Math.max(4, Math.min(r.width - mw - 4, br.left - r.left)) + "px"; m.style.top = Math.max(4, Math.min(r.height - Math.min(mh, r.height - 8) - 4, br.bottom - r.top + 2)) + "px";
		var b0 = m.querySelector("button"); if (b0) b0.focus();
		return m;
	}
	function closeMenus() {
		root.querySelectorAll(".nt-ctx").forEach(function (m) { m.remove(); });
		root.querySelectorAll(".nt-dd > .nt-menu").forEach(function (m) { if (!m.hidden) { m.hidden = true; var b = m.parentNode.querySelector("[aria-expanded]"); if (b) b.setAttribute("aria-expanded", "false"); } });
	}
	document.addEventListener("pointerdown", function (e) { if (!e.target.closest(".nt-menu, .nt-dd > button, .nt-bookbtn")) closeMenus(); });
	root.querySelectorAll(".nt-dd > button").forEach(function (b) {
		b.addEventListener("click", function () { var m = b.parentNode.querySelector(".nt-menu"), open = m.hidden; closeMenus(); m.hidden = !open; b.setAttribute("aria-expanded", open ? "true" : "false"); if (open && m.id === "nt-filemenu") paintState(); if (open) fitMenu(m, b); });
	});
	/* a toolbar menu opens under its button but never past the edges of the window (the toolbar wraps, so a
	   right-aligned menu could run off the left side) */
	/* iPhone / iPad: Safari cuts everything off at the edge of a toolbar that scrolls sideways, position:fixed too, so the menus
	   opened but could not be seen. The device's top layer (popover) is outside all that; the pen settings move out of the toolbar below. */
	function liftMenu(m) {
		if (!m.showPopover || getComputedStyle($("nt-bar")).overflowX === "visible") return;
		try { m.setAttribute("popover", "manual"); if (!m.matches(":popover-open")) m.showPopover(); } catch (e) { /* an older browser: as before */ }
	}
	function fitMenu(m, btn) {
		liftMenu(m);
		m.classList.add("nt-fixed"); m.style.maxHeight = ""; m.style.left = "0px"; m.style.top = "0px";
		var br = btn.getBoundingClientRect(), vw = document.documentElement.clientWidth, vh = window.innerHeight, w = m.offsetWidth, h = m.offsetHeight;
		var left = m.classList.contains("nt-menu--r") ? br.right - w : br.left;
		left = Math.max(6, Math.min(vw - w - 6, left));
		var below = vh - br.bottom - 10, above = br.top - 10, top;
		if (h <= below || below >= above) { top = br.bottom + 4; if (h > below) m.style.maxHeight = Math.max(120, below) + "px"; }
		else { if (h > above) m.style.maxHeight = above + "px"; top = br.top - 4 - Math.min(h, above); }
		m.style.left = left + "px"; m.style.top = top + "px";
	}
	window.addEventListener("resize", function () { root.querySelectorAll(".nt-dd > .nt-menu").forEach(function (m) { if (!m.hidden) fitMenu(m, m.parentNode.querySelector("button")); }); });
	window.addEventListener("scroll", function () { root.querySelectorAll(".nt-dd > .nt-menu").forEach(function (m) { if (!m.hidden) fitMenu(m, m.parentNode.querySelector("button")); }); }, { passive: true });
	function colorMenu(btn, set) { menuAt(btn, N.COLORS.map(function (c) { return { html: '<span style="display:inline-block;width:1em;height:1em;border-radius:3px;vertical-align:-2px;margin-right:0.6em;background:' + c + '"></span>' + c, f: function () { set(c); } }; })); }
	$("nt-bookbtn").onclick = function () {
		var items = [{ head: "Notebooks" }];
		L.books.forEach(function (b) { items.push({ html: '<span style="display:inline-block;width:0.8em;height:1em;border-radius:2px;vertical-align:-2px;margin-right:0.6em;background:' + esc(b.color) + '"></span>' + esc(b.name) + (b.id === cur.book ? " ✓" : ""), f: function () { openBook(b.id); } }); });
		items.push("-");
		items.push({ t: "＋ New notebook", f: function () { ask({ title: "New notebook", value: "New notebook", ok: "Make it" }).then(function (n) { if (!n || !n.trim()) return; var t = now(), b = { id: N.uid(), name: n.trim().slice(0, 120) || "Notebook", color: N.COLORS[L.books.length % N.COLORS.length], c: t, u: t }; L.books.push(b); var s = { id: N.uid(), book: b.id, name: "New section", color: N.COLORS[0], o: 1, c: t, u: t }; L.secs.push(s); touchLib(); openBook(b.id); }); } });
		items.push({ t: "✎ Rename this notebook", f: function () { var b = book(); ask({ title: "Notebook name", value: b.name, ok: "Rename" }).then(function (n) { if (n && n.trim()) { b.name = n.trim().slice(0, 120); b.u = now(); touchLib(); paintBook(); } }); } });
		items.push({ t: "🎨 Notebook colour", f: function () { colorMenu($("nt-bookbtn"), function (c) { var b = book(); b.color = c; b.u = now(); touchLib(); paintBook(); }); } });
		if (L.books.length > 1) items.push({ t: "🗑 Delete this notebook", danger: true, f: function () { delBook(book().id); } });
		menuAt($("nt-bookbtn"), items);
	};
	function delBook(id) {
		var b = N.find(L.books, id); if (!b || L.books.length < 2) return;
		var secs = L.secs.filter(function (s) { return s.book === id; }), pages = L.pages.filter(function (p) { return secs.some(function (s) { return s.id === p.sec; }); });
		ask({ confirm: true, danger: true, title: "Delete this notebook?", text: 'The notebook "' + b.name + '" with its ' + secs.length + " sections and " + pages.length + " pages. The pages stay in the trash for 30 days.", ok: "Delete" }).then(function (yes) { if (yes) delBook2(b, secs, pages); });
	}
	function delBook2(b, secs, pages) {
		var snap = JSON.stringify({ b: b, secs: secs }), t = now(), ids = pages.map(function (p) { return p.id; });
		flushAll().then(function () {
			N.trashPages(L, pages, "Notebook “" + b.name + "”", t);
			L.books = L.books.filter(function (x) { return x.id !== b.id; }); L.secs = L.secs.filter(function (s) { return s.book !== b.id; });
			[b].concat(secs).forEach(function (x) { L.tomb[x.id] = t; });
			page = null; touchLib(); openBook(L.books[0].id);
			toast("Notebook deleted." + (ids.length ? " Its pages are in the trash for 30 days." : ""), function () { var o = JSON.parse(snap), n = now(); delete L.tomb[o.b.id]; o.b.u = n; L.books.push(o.b); o.secs.forEach(function (s) { delete L.tomb[s.id]; s.u = n; L.secs.push(s); }); N.trashRestore(L, ids, n); touchLib(); openBook(o.b.id); });
		});
	}
	function openBook(id) { cur.book = id; var s = N.secsOf(L, id)[0]; saveCur(); paintBook(); openSec(s ? s.id : ""); }
	var dragItem = null;
	function paintSecs() {
		var box = $("nt-secs"), list = N.secsOf(L, cur.book);
		box.innerHTML = list.map(function (s) { return '<button type="button" class="nt-sec' + (s.id === cur.sec ? " is-on" : "") + '" data-id="' + s.id + '" role="option" aria-selected="' + (s.id === cur.sec) + '" draggable="true"><i style="background:' + esc(s.color) + '"></i><span>' + esc(s.name) + "</span></button>"; }).join("");
		$("nt-sechead").textContent = (N.find(L.secs, cur.sec) || { name: "Pages" }).name;
	}
	$("nt-secs").addEventListener("click", function (e) { var b = e.target.closest(".nt-sec"); if (b) openSec(b.dataset.id); });
	$("nt-secs").addEventListener("dblclick", function (e) { var b = e.target.closest(".nt-sec"); if (b) renameSec(b.dataset.id); });
	$("nt-secs").addEventListener("contextmenu", function (e) {
		var b = e.target.closest(".nt-sec"); if (!b) return; e.preventDefault(); var id = b.dataset.id, s = N.find(L.secs, id);
		var items = [{ t: "✎ Rename", f: function () { renameSec(id); } }, { t: "🎨 Colour", f: function () { colorMenu({ x: e.clientX, y: e.clientY, getBoundingClientRect: function () { return { left: e.clientX, bottom: e.clientY, top: e.clientY }; } }, function (c) { s.color = c; s.u = now(); touchLib(); paintSecs(); }); } }];
		items.push({ t: "🕘 Versions of this section", f: function () { if (api.history) api.history.open("ver", { sec: id }); } });
		if (s.tpl) items.push({ t: "Stop using a template page", f: function () { delete s.tpl; s.u = now(); touchLib(); toast("New pages here start empty again."); } });
		L.books.forEach(function (bk) { if (bk.id !== s.book) items.push({ t: "Move to notebook: " + bk.name, f: function () { s.book = bk.id; s.o = N.nextOrder(N.secsOf(L, bk.id)); s.u = now(); touchLib(); openBook(cur.book); } }); });
		if (N.secsOf(L, cur.book).length > 1) items.push({ t: "🗑 Delete section", danger: true, f: function () { delSec(id); } });
		menuAt({ getBoundingClientRect: function () { return { left: e.clientX, bottom: e.clientY, top: e.clientY }; } }, items);
	});
	function renameSec(id) { var s = N.find(L.secs, id); if (!s) return; ask({ title: "Section name", value: s.name, ok: "Rename" }).then(function (n) { if (n && n.trim()) { s.name = n.trim().slice(0, 120); s.u = now(); touchLib(); paintSecs(); } }); }
	function delSec(id) {
		var s = N.find(L.secs, id); if (!s) return;
		var pages = L.pages.filter(function (p) { return p.sec === id; });
		if (pages.length) { ask({ confirm: true, danger: true, title: "Delete this section?", text: 'The section "' + s.name + '" and its ' + pages.length + " pages. The pages stay in the trash for 30 days.", ok: "Delete" }).then(function (yes) { if (yes) delSec2(s, pages); }); return; }
		delSec2(s, pages);
	}
	function delSec2(s, pages) {
		var id = s.id, t = now(), snap = JSON.stringify(s), ids = pages.map(function (p) { return p.id; });
		flushAll().then(function () {
			N.trashPages(L, pages, "Section “" + s.name + "”", t);
			L.secs = L.secs.filter(function (x) { return x.id !== id; }); L.tomb[id] = t;
			if (cur.sec === id) page = null;
			touchLib(); if (cur.sec === id) { var first = N.secsOf(L, cur.book)[0]; openSec(first ? first.id : ""); } else paintSecs();
			toast("Section deleted." + (ids.length ? " Its pages are in the trash for 30 days." : ""), function () { var o = JSON.parse(snap), n = now(); delete L.tomb[o.id]; o.u = n; L.secs.push(o); N.trashRestore(L, ids, n); touchLib(); openSec(o.id); });
		});
	}
	$("nt-addsec").onclick = function () {
		ask({ title: "New section", value: "New section", ok: "Make it" }).then(function (n) {
			if (!n) return;
			var t = now(), list = N.secsOf(L, cur.book), s = { id: N.uid(), book: cur.book, name: n.trim().slice(0, 120) || "Section", color: N.COLORS[(list.length + 1) % N.COLORS.length], o: N.nextOrder(list), c: t, u: t };
			L.secs.push(s); touchLib(); openSec(s.id);
		});
	};
	function dnd(box, sel, kind) {
		box.addEventListener("dragstart", function (e) { var b = e.target.closest(sel); if (!b) return; dragItem = { kind: kind, id: b.dataset.id }; e.dataTransfer.effectAllowed = "move"; try { e.dataTransfer.setData("text/plain", b.textContent); } catch (x) { /* ignore */ } });
		box.addEventListener("dragover", function (e) { if (!dragItem) return; var b = e.target.closest(sel); if (!b && !(dragItem.kind === "page" && kind === "sec")) return; e.preventDefault(); box.querySelectorAll(".nt-drag-over").forEach(function (x) { x.classList.remove("nt-drag-over"); }); if (b) b.classList.add("nt-drag-over"); });
		box.addEventListener("dragleave", function (e) { var b = e.target.closest(sel); if (b) b.classList.remove("nt-drag-over"); });
		box.addEventListener("drop", function (e) {
			if (!dragItem) return; e.preventDefault(); var b = e.target.closest(sel); box.querySelectorAll(".nt-drag-over").forEach(function (x) { x.classList.remove("nt-drag-over"); });
			var d = dragItem; dragItem = null; if (!b) return;
			if (d.kind === "page" && kind === "sec") { movePages(d.id, b.dataset.id); return; }
			if (d.kind !== kind || d.id === b.dataset.id) return;
			if (kind === "sec") { var list = N.secsOf(L, cur.book), to = list.map(function (x) { return x.id; }).indexOf(b.dataset.id); N.reorder(list, d.id, to, now()); touchLib(); paintSecs(); }
			else { reorderPage(d.id, b.dataset.id); }
		});
		box.addEventListener("dragend", function () { dragItem = null; });
	}
	dnd($("nt-secs"), ".nt-sec", "sec");
	dnd($("nt-plist"), ".nt-pg", "page");
	function reorderPage(id, beforeId) {
		var list = N.pagesOf(L, cur.sec), group = N.withSubpages(list, id), rest = list.filter(function (p) { return group.indexOf(p) < 0; });
		var at = rest.map(function (p) { return p.id; }).indexOf(beforeId); if (at < 0) return;
		var order = rest.slice(0, at).concat(group, rest.slice(at)), t = now();
		order.forEach(function (p, i) { if (p.o !== i + 1) { p.o = i + 1; p.u = t; } });
		touchLib(); paintPages();
	}
	function movePages(id, secId) {
		if (secId === cur.sec) return;
		var group = N.withSubpages(N.pagesOf(L, cur.sec), id), dest = N.pagesOf(L, secId), o = N.nextOrder(dest), t = now();
		group.forEach(function (p, i) { p.sec = secId; p.o = o + i; p.u = t; });
		touchLib(); paintPages(); toast("Moved to " + N.find(L.secs, secId).name + ".");
		if (group.some(function (p) { return p.id === cur.page; })) { var first = N.pagesOf(L, cur.sec)[0]; openPage(first ? first.id : ""); }
	}
	var results = null;
	function paintPages() {
		var box = $("nt-plist");
		if (results) {
			box.innerHTML = results.length ? results.map(function (r) { var p = N.find(L.pages, r.id), s = p && N.find(L.secs, p.sec); return '<button type="button" class="nt-pg nt-res' + (r.id === cur.page ? " is-on" : "") + '" data-id="' + r.id + '"><span>' + esc(r.title) + "</span><small>" + esc((s ? s.name + " · " : "") + r.snip) + "</small></button>"; }).join("") : '<p class="tu-note" style="padding:0 0.8em">Nothing found.</p>';
			$("nt-sechead").textContent = results.length + " found";
			return;
		}
		var list = N.pagesOf(L, cur.sec);
		box.innerHTML = list.map(function (p) { return '<button type="button" class="nt-pg' + (p.id === cur.page ? " is-on" : "") + '" data-id="' + p.id + '" data-lv="' + p.lv + '" role="option" aria-selected="' + (p.id === cur.page) + '" draggable="true"><span>' + esc(N.untitled(p)) + "</span></button>"; }).join("") || '<p class="tu-note" style="padding:0 0.8em">No pages yet.</p>';
		$("nt-sechead").textContent = (N.find(L.secs, cur.sec) || { name: "Pages" }).name;
	}
	$("nt-plist").addEventListener("click", function (e) { var b = e.target.closest(".nt-pg"); if (b) { if (results) { var p = N.find(L.pages, b.dataset.id); if (p && p.sec !== cur.sec) { var s = N.find(L.secs, p.sec); if (s && s.book !== cur.book) { cur.book = s.book; paintBook(); } cur.sec = p.sec; paintSecs(); } } openPage(b.dataset.id, results ? $("nt-q").value : ""); if (narrow()) setPanes(false); } });
	$("nt-plist").addEventListener("contextmenu", function (e) {
		var b = e.target.closest(".nt-pg"); if (!b || results) return; e.preventDefault(); var id = b.dataset.id, p = N.find(L.pages, id), s = N.find(L.secs, p.sec);
		var items = [];
		if (window.MESDesk) items.push({ t: "🗗 Open in a new window", f: function () { openIn(id, "win"); } });
		else if (!window.MESAPP) items.push({ t: "↗ Open in a new tab", f: function () { openIn(id, "tab"); } }, { t: "🗗 Open in a new window", f: function () { openIn(id, "win"); } });
		items.push({ t: "⧉ Duplicate page", f: function () { dupPage(id); } });
		items.push({ t: "🕘 Versions of this page", f: function () { if (api.history) api.history.open("ver", { page: id }); } });
		if (p.lv < 2) items.push({ t: "→ Make subpage", f: function () { p.lv++; p.u = now(); touchLib(); paintPages(); } });
		if (p.lv > 0) items.push({ t: "← Promote", f: function () { p.lv--; p.u = now(); touchLib(); paintPages(); } });
		items.push({ t: s.tpl === id ? "✓ New pages here copy this page" : "★ New pages in this section copy this page", f: function () { s.tpl = s.tpl === id ? undefined : id; if (!s.tpl) delete s.tpl; s.u = now(); touchLib(); toast(s.tpl ? "New pages in " + s.name + " will start as a copy of this page." : "New pages start empty again."); } });
		N.secsOf(L, cur.book).forEach(function (x) { if (x.id !== cur.sec) items.push({ t: "Move to " + x.name, f: function () { movePages(id, x.id); } }); });
		items.push({ t: "🗑 Delete page", danger: true, f: function () { delPage(id); } });
		menuAt({ getBoundingClientRect: function () { return { left: e.clientX, bottom: e.clientY, top: e.clientY }; } }, items);
	});
	/* a second page next to this one: tabs and windows stay in step (flushPage / pullPage) */
	function openIn(id, how) {
		Promise.resolve(flushAll()).then(function () { if (window.MESDesk) MESDesk.call("newPage", id).catch(function (e) { toast(e.message || String(e)); }); });
		if (window.MESDesk) return;
		var u = location.pathname + "?page=" + encodeURIComponent(id), w = how === "win" ? window.open(u, "_blank", "popup=yes,width=" + Math.round(Math.min(1100, screen.availWidth * 0.6)) + ",height=" + Math.round(screen.availHeight * 0.85)) : window.open(u, "_blank"); if (!w) toast("The device blocked the new window. Allow pop-ups for mes.fm and try again.");
	}
	/* Ctrl / Cmd + click or a middle click on a page, as on any link */
	$("nt-plist").addEventListener("auxclick", function (e) { var b = e.target.closest(".nt-pg"); if (b && e.button === 1 && !window.MESAPP) { e.preventDefault(); openIn(b.dataset.id, "tab"); } });
	$("nt-plist").addEventListener("click", function (e) { var b = e.target.closest(".nt-pg"); if (b && (e.ctrlKey || e.metaKey) && !window.MESAPP) { e.stopImmediatePropagation(); e.preventDefault(); openIn(b.dataset.id, "tab"); } }, true);
	$("nt-addpage").onclick = function () { newPage(); };
	function newPage(title, after) {
		if (!cur.sec) return null;
		var t = now(), list = N.pagesOf(L, cur.sec), s = N.find(L.secs, cur.sec), m = { id: N.uid(), sec: cur.sec, title: title || "", lv: 0, o: N.nextOrder(list), c: t, u: t };
		L.pages.push(m); touchLib();
		var p = N.emptyPage(m.id, t);
		var go = s && s.tpl && N.find(L.pages, s.tpl) ? pageGet(s.tpl).then(function (tp) { if (tp) { var c = JSON.parse(JSON.stringify(tp)); c.id = m.id; c.u = t; c.blocks.forEach(function (b) { b.id = N.uid(); }); c.ink.forEach(function (k) { k.id = N.uid(); }); p = c; } }) : Promise.resolve();
		return go.then(function () { return pagePut(p); }).then(function () { return openPage(m.id).then(function () { if (!title) $("nt-title").focus(); return m; }); });
	}
	function dupPage(id) {
		var m = N.find(L.pages, id); if (!m) return;
		flushPage().then(function () { return pageGet(id); }).then(function (p) {
			var t = now(), n = Object.assign({}, m, { id: N.uid(), title: (m.title || "Untitled") + " copy", o: m.o + 0.5, c: t, u: t });
			L.pages.push(n); N.reorder(N.pagesOf(L, cur.sec), n.id, N.pagesOf(L, cur.sec).indexOf(n), t);
			var c = JSON.parse(JSON.stringify(p || N.emptyPage(n.id))); c.id = n.id; c.u = t; c.blocks.forEach(function (b) { b.id = N.uid(); });
			touchLib(); return pagePut(c).then(function () { openPage(n.id); });
		});
	}
	function delPage(id) {
		var m = N.find(L.pages, id); if (!m) return;
		var ids = N.withSubpages(N.pagesOf(L, m.sec), id).map(function (p) { return p.id; });
		flushAll().then(function () {
			N.trashPages(L, L.pages.filter(function (p) { return ids.indexOf(p.id) >= 0; }), ids.length > 1 ? "“" + N.untitled(m) + "” and its subpages" : "", now());
			touchLib();
			if (ids.indexOf(cur.page) >= 0) { page = null; var first = N.pagesOf(L, cur.sec)[0]; openPage(first ? first.id : ""); } else paintPages();
			toast((ids.length > 1 ? "Page and subpages" : "Page") + " moved to the trash for 30 days.", function () { N.trashRestore(L, ids, now()); touchLib(); openPage(id); });
		});
	}
	function openSec(id) {
		results = null; $("nt-q").value = "";
		cur.sec = id; saveCur(); paintSecs();
		var list = N.pagesOf(L, id), want = list.filter(function (p) { return p.id === cur.page; })[0] || list[0];
		if (want) return openPage(want.id);
		page = null; cur.page = ""; paintPages(); renderPage(); return Promise.resolve();
	}

	/* ---------- search ---------- */
	var qTimer = 0;
	$("nt-q").addEventListener("input", function () {
		clearTimeout(qTimer); var q = this.value.trim();
		if (!q) { results = null; paintPages(); return; }
		qTimer = setTimeout(function () {
			syncAllText(); flushPage().then(pagesAll).then(function (all) {
				var texts = {}; Object.keys(all).forEach(function (k) { texts[k] = N.pageText(all[k]); });
				results = N.search(L, texts, q); paintPages();
			});
		}, 220);
	});
	$("nt-q").addEventListener("keydown", function (e) { if (e.key === "Escape") { this.value = ""; results = null; paintPages(); } if (e.key === "Enter") { var b = $("nt-plist").querySelector(".nt-pg"); if (b) b.click(); } });

	/* ---------- page view ---------- */
	var stage = $("nt-stage"), scroll = $("nt-scroll"), sizer = $("nt-sizer"), pg = $("nt-page"), blocksEl = $("nt-blocks"), inkCv = $("nt-ink"), liveCv = $("nt-live");
	/* "desynchronized" draws the live stroke straight to the screen (less delay under the pen), but browsers built into
	   other apps (Electron apps such as the Claude app, WebView2) can show it as a black rectangle. Off there, and off with
	   localStorage "mes-notes:nodesync" = "1" if a browser ever shows the same. */
	var noDesync = /Electron|Claude\//.test(navigator.userAgent) || !!(window.chrome && window.chrome.webview);
	try { if (localStorage.getItem("mes-notes:nodesync") === "1") noDesync = true; } catch (e) { /* ignore */ }
	var ictx = inkCv.getContext("2d"), lctx = (!noDesync && liveCv.getContext("2d", { desynchronized: true })) || liveCv.getContext("2d");
	var MINW = 1100, MINH = 1400;
	function openPage(id, highlight) {
		syncAllText();
		var save = page ? flushPage() : Promise.resolve();
		sel = null; paintSel(); foreign = [];
		cur.page = id; saveCur();
		return save.then(function () { return id ? pageGet(id) : null; }).then(function (p) {
			if (cur.page !== id) return;   // another page was opened meanwhile
			hist = []; redo = []; foreign = []; histCut = false; histUi();
			if (!page || page.id !== id) scroll.scrollTop = scroll.scrollLeft = 0;   // another page starts at its top, not where the last one was
			page = id ? N.normPage(p || N.emptyPage(id), id) : null; if (page) cap = null;
			renderPage(); if (page) setBase(page); paintPages();
			if (page && api.history) api.history.opened(page);
			if (highlight && window.find) setTimeout(function () { try { window.find(highlight.split(/\s+/)[0]); } catch (e) { /* ignore */ } }, 50);
		});
	}
	function blockHtml(b) {
		var inner = "";
		if (b.t === "text") inner = '<div class="nt-tx" contenteditable="true" spellcheck="true"' + (b.fs ? ' style="font-size:' + b.fs + 'px"' : "") + ">" + (b.html || "") + "</div>";
		else if (b.t === "img") inner = '<img class="nt-im" alt="' + esc(b.name || "picture") + '" draggable="false">';
		else if (b.t === "video") inner = '<video controls playsinline preload="metadata"></video>';
		else if (b.t === "math") inner = '<div class="nt-math" title="Double-click to edit"></div>';
		else if (b.t === "embed") {
			var e = N.embedFor(b.url);
			inner = e && e.src ? '<div class="nt-emb" style="height:100%"><iframe src="' + esc(e.src) + '" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen loading="lazy" referrerpolicy="strict-origin-when-cross-origin" title="Video"></iframe></div>'
				: '<a class="nt-card" href="' + esc(b.url) + '" target="_blank" rel="noopener"><span class="nt-cico">🔗</span><span><b>' + esc(b.name || (e ? e.host : b.url)) + "</b><small>" + esc(b.url) + "</small></span></a>";
		}
		var label = b.t === "text" ? "" : b.t === "img" ? "Picture" : b.t === "video" ? "Video" : b.t === "math" ? "Equation" : "Link";
		var corner = b.t === "text" ? '<div class="nt-bw" data-h="w"></div>' : '<div class="nt-bc" data-h="c"></div>';
		return '<div class="nt-bh"><span class="nt-mv" data-h="m" title="Drag to move">⠿ ' + label + '</span>' + (b.t === "embed" ? '<button type="button" data-a="open" title="Open the link">↗</button>' : "") + (b.t === "math" ? '<button type="button" data-a="edit" title="Edit">✎</button><button type="button" data-a="latex" title="Open in MES LaTeX Render">TeX ↗</button>' : "") + (b.t === "img" ? '<button type="button" data-a="pedit" title="Crop, rotate, straighten, draw or white-out">✎ Edit</button><button type="button" data-a="ocr" title="Copy the words in this picture into a text box">Copy text</button><button type="button" data-a="photo" title="Open in the MES Photo Editor (layers, effects)">Photo Editor ↗</button><button type="button" data-a="more" title="Size, copy, save and more (also: right-click the picture)">⋯</button>' : "") + '<button type="button" data-a="del" title="Delete">✕</button></div>' + inner + corner;
	}
	function placeBlock(el, b) { el.style.left = b.x + "px"; el.style.top = b.y + "px"; el.style.width = b.w + "px"; el.style.height = b.t === "text" || (b.t === "math" && !b.h) ? "" : (b.h || Math.round(b.w * 0.5625)) + "px"; el.style.transform = b.r ? "rotate(" + b.r + "deg)" : ""; }
	/* a text box's html is kept as the device writes it back (N.cleanHtml), so only looking at a page never counts as a change */
	function mountBlock(b) {
		var el = document.createElement("div"); el.className = "nt-blk nt-t-" + b.t; el.dataset.id = b.id; el.innerHTML = blockHtml(b); placeBlock(el, b);
		blocksEl.appendChild(el);
		if (b.t === "img") { var im = el.querySelector("img"); if (b.key) blobUrl(b.key).then(function (u) { if (u) im.src = u; }); else if (b.src) im.src = b.src; }
		if (b.t === "video" && b.key) blobUrl(b.key).then(function (u) { if (u) el.querySelector("video").src = u + "#t=0.001"; }); /* the time: iPhones show no picture before Play without it */
		if (b.t === "math") typeset(el.querySelector(".nt-math"), b.tex);
		if (b.t === "text") { inlinePics(el); var tx0 = el.querySelector(".nt-tx"); if (tx0) { cleanStyles(tx0); drawEqs(tx0); b.html = N.cleanHtml(tx0.innerHTML); loadUsedFonts(tx0); } }
		return el;
	}
	/* pictures inside a text box keep their file in the blob store (data-key); blob: links die with the tab */
	function inlinePics(el) { el.querySelectorAll(".nt-tx img[data-key]").forEach(function (im) { blobUrl(im.getAttribute("data-key")).then(function (u) { if (u) im.src = u; }); }); }
	/* pictures must live in the blob store (and so in the .mesnotes file), not only as a link: a picture pasted from OneNote on the
	   web or another site points at an address that may need that site's sign-in, and a blob: address dies with the tab. These copy
	   such pictures in (straight, or through mes.fm/api/image-fetch when the site blocks it) and give them a data-key. */
	var picFail = {};
	function grabPic(src) {
		if (!src || picFail[src]) return Promise.resolve("");
		var direct = /^(data:image\/|blob:)/i.test(src) ? fetch(src) : /^https:/i.test(src) ? fetch(src, { mode: "cors", credentials: "omit" }) : Promise.reject(new Error("no"));
		function ok(r) { if (!r.ok) throw new Error(r.status); return r.blob().then(function (b) { if (!/^image\//.test(b.type) && b.type) throw new Error("not a picture"); return b; }); }
		return direct.then(ok).catch(function () { if (!/^https:/i.test(src)) throw new Error("gone"); return fetch("https://mes.fm/api/image-fetch?url=" + encodeURIComponent(src)).then(ok); })
			.then(function (b) { return addBlob(b); }).catch(function () { picFail[src] = 1; return ""; });
	}
	function fixHtml(html) {
		if (!/<img/i.test(html || "")) return Promise.resolve(null);
		var box = document.createElement("div"); box.innerHTML = html; var fail = 0, todo = [];
		box.querySelectorAll("img").forEach(function (im) { if (!im.getAttribute("data-key")) todo.push(im); });
		if (!todo.length) return Promise.resolve(null);
		return Promise.all(todo.map(function (im) { return grabPic(im.getAttribute("src")).then(function (k) { if (k) { im.setAttribute("data-key", k); im.setAttribute("src", urls[k]); } else fail++; }); })).then(function () { return { html: box.innerHTML, fail: fail, changed: todo.length > fail }; });
	}
	/* the pictures in one text box on screen (right after a paste) */
	function fixInline(tx) {
		var todo = Array.prototype.filter.call(tx.querySelectorAll("img"), function (im) { return !im.getAttribute("data-key"); });
		if (!todo.length) return;
		Promise.all(todo.map(function (im) { return grabPic(im.getAttribute("src")).then(function (k) { if (k && im.isConnected) { im.setAttribute("data-key", k); im.setAttribute("src", urls[k]); return 1; } return 0; }); })).then(function (r) {
			var el = tx.closest(".nt-blk"); if (el && syncText(el)) touchPage(true);
			if (r.indexOf(0) >= 0) toast("A picture is only a link to another website and could not be copied in: it may not show on other computers.");
		});
	}
	/* every page: run before the notes file is made, so all pictures travel with it */
	function localizeAll() {
		syncAllText();
		return flushPage().then(pagesAll).then(function (all) {
			var fails = 0;
			return Object.keys(all).reduce(function (pr, id) {
				return pr.then(function () {
					var p = all[id], ch = false;
					return Promise.all((p.blocks || []).map(function (b) {
						if (b.t === "img" && !b.key && b.src) return grabPic(b.src).then(function (k) { if (k) { b.key = k; delete b.src; ch = true; } else fails++; });
						if (b.t === "text") return fixHtml(b.html).then(function (r) { if (!r) return; fails += r.fail; if (r.changed) { b.html = N.cleanHtml(r.html); ch = true; } });
					})).then(function () { if (!ch) return; return pagePut(p).then(function () { if (page && page.id === id) { page.blocks = p.blocks; var st = scroll.scrollTop, sl = scroll.scrollLeft; renderPage(); scroll.scrollTop = st; scroll.scrollLeft = sl; } }); });
				});
			}, Promise.resolve()).then(function () { return fails; });
		});
	}
	/* "#id" links inside text boxes jump to that place on the page (a table of contents) */
	function jumpTo(id) {
		var t = null; try { t = blocksEl.querySelector('.nt-tx [id="' + id.replace(/["\\]/g, "") + '"]'); } catch (e) { t = null; }
		if (!t) { toast("That part of the page isn't here any more."); return; }
		var r = t.getBoundingClientRect(), sr = scroll.getBoundingClientRect();
		scroll.scrollTo({ top: scroll.scrollTop + r.top - sr.top - 24, left: Math.max(0, scroll.scrollLeft + r.left - sr.left - 60), behavior: "smooth" });
		t.classList.remove("nt-flash"); void t.offsetWidth; t.classList.add("nt-flash"); setTimeout(function () { t.classList.remove("nt-flash"); }, 1800);
	}
	function blockEl(id) { return blocksEl.querySelector('.nt-blk[data-id="' + id + '"]'); }
	/* the page's date and time (under the title): click it to change it; saved with the page (its "made" time) */
	function p2(x) { return (x < 10 ? "0" : "") + x; }
	function paintDate(m, edit) {
		var box = $("nt-date"), d = N.dateText(m.c);
		if (!edit) { box.innerHTML = '<button type="button" class="nt-dt nt-dtbtn" title="Change the date and time of this page"><span>' + esc(d.date) + "</span><span>" + esc(d.time) + "</span></button>"; return; }
		var t = new Date(m.c);
		box.innerHTML = '<span class="nt-dt nt-dted"><input type="date" class="nt-dtd" aria-label="Date" value="' + t.getFullYear() + "-" + p2(t.getMonth() + 1) + "-" + p2(t.getDate()) + '"><input type="time" class="nt-dtt" aria-label="Time" value="' + p2(t.getHours()) + ":" + p2(t.getMinutes()) + '">' +
			'<button type="button" class="nt-b" data-dt="now" title="Today\'s date and the time now">Now</button><button type="button" class="nt-b" data-dt="today" title="Today\'s date, keep the time">Today</button><button type="button" class="nt-b" data-dt="done">✓ Done</button></span>';
		var di = box.querySelector(".nt-dtd"); setTimeout(function () { di.focus(); }, 0);
	}
	function setPageTime(ms) { var m = page && N.find(L.pages, page.id); if (!m || !isFinite(ms)) return; m.c = ms; m.u = now(); touchLib(); }
	$("nt-date").addEventListener("click", function (e) {
		var m = page && N.find(L.pages, page.id); if (!m) return;
		if (e.target.closest(".nt-dtbtn")) { paintDate(m, true); return; }
		var b = e.target.closest("[data-dt]"); if (!b) return;
		var t = new Date(m.c), n = new Date();
		if (b.dataset.dt === "now") setPageTime(n.getTime());
		else if (b.dataset.dt === "today") setPageTime(new Date(n.getFullYear(), n.getMonth(), n.getDate(), t.getHours(), t.getMinutes()).getTime());
		paintDate(m, b.dataset.dt !== "done");
		if (b.dataset.dt === "done") $("nt-date").querySelector(".nt-dtbtn").focus();
	});
	$("nt-date").addEventListener("change", function () {
		var m = page && N.find(L.pages, page.id), box = $("nt-date"); if (!m) return;
		var dv = (box.querySelector(".nt-dtd") || {}).value, tv = (box.querySelector(".nt-dtt") || {}).value || "00:00";
		var dm = /^(\d{4})-(\d\d)-(\d\d)$/.exec(dv || ""), tm = /^(\d\d):(\d\d)/.exec(tv); if (!dm) return;
		setPageTime(new Date(+dm[1], +dm[2] - 1, +dm[3], tm ? +tm[1] : 0, tm ? +tm[2] : 0).getTime());
	});
	$("nt-date").addEventListener("keydown", function (e) {
		e.stopPropagation();
		if (e.key === "Enter" || e.key === "Escape") { var m = page && N.find(L.pages, page.id); if (m && e.target.closest(".nt-dted")) { e.preventDefault(); paintDate(m); $("nt-date").querySelector(".nt-dtbtn").focus(); } }
	});
	$("nt-date").addEventListener("focusout", function () { setTimeout(function () { var box = $("nt-date"), m = page && N.find(L.pages, page.id); if (m && box.querySelector(".nt-dted") && !box.contains(document.activeElement)) paintDate(m); }, 150); });
	/* boxes taken off the screen by a redraw: the device reports "focus left" for the one being typed in, and its old text must not be
	   written over the page that was just put in place (Undo undid itself that way) */
	var redrawing = false;
	function offScreen(f) { redrawing = true; try { f(); } finally { redrawing = false; } }
	function renderPage() {
		laser = [];   // lines still glowing belong to the page they were drawn on
		offScreen(function () { blocksEl.innerHTML = ""; });
		var has = !!page;
		$("nt-head").hidden = !has;
		if (!has) { if (ui.toc) setTimeout(paintToc, 0); blocksEl.innerHTML = '<div style="position:absolute;left:48px;top:40px;color:var(--nt-muted)">' + (cur.sec ? "This section has no pages yet. Press <b>＋ Page</b>." : "Make a section first.") + "</div>"; layout(); drawInk(); return; }
		var m = N.find(L.pages, page.id) || { title: "", c: now() };
		$("nt-title").value = m.title || "";
		paintDate(m);
		pg.className = "nt-page bg-" + page.bg;
		page.blocks.forEach(mountBlock);
		paintBg(); layout(); drawInk(); if (ui.toc) paintToc();
	}
	function heights() { var h = {}; blocksEl.querySelectorAll(".nt-blk").forEach(function (el) { h[el.dataset.id] = el.offsetHeight; }); return h; }
	var size = { w: MINW, h: MINH };
	function layout() {
		var b = page ? N.bounds(page, heights()) : { w: 0, h: 0 }, vw = scroll.clientWidth / ui.z, vh = scroll.clientHeight / ui.z;
		size.w = Math.max(MINW, vw, b.w + 500); size.h = Math.max(MINH, vh, b.h + 700);
		pg.style.width = size.w + "px"; pg.style.height = size.h + "px"; pg.style.transform = ui.z === 1 ? "" : "scale(" + ui.z + ")";
		sizer.style.width = size.w * ui.z + "px"; sizer.style.height = size.h * ui.z + "px";
		var zv = $("nt-zv"); if (document.activeElement !== zv) zv.value = Math.round(ui.z * 100) + "%";
		if (picSel) placePic();
	}
	/* ---------- ink drawing ---------- */
	var dpr = 1;
	function sizeCanvases() {
		dpr = Math.min(2, window.devicePixelRatio || 1);
		var w = stage.clientWidth, h = stage.clientHeight;
		[inkCv, liveCv].forEach(function (c) { if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); c.style.width = w + "px"; c.style.height = h + "px"; } });
	}
	function view(ctx) { ctx.setTransform(dpr * ui.z, 0, 0, dpr * ui.z, -scroll.scrollLeft * dpr, -scroll.scrollTop * dpr); }
	function isDark() { return document.body.classList.contains("dark-mode") && !ui.light; }
	function inkColor(c) { return c === "auto" ? (isDark() ? "#f2f2f2" : "#111111") : c; }
	/* Dark mode: the automatic pen is white, but on a light picture (a page of a book, a scan) white can't be read. So the part of a
	   line that lies on a light picture is drawn black, the rest white. Only how it is drawn: the notes keep "auto". The places of the
	   pictures are measured when the page is drawn or changes, never while the pen moves. */
	var pics = [], picSig = "", picLook = new WeakMap(), picRaf = 0, lookCv = null;
	function lightPic(im) {
		var k = picLook.get(im); if (k && k.src === im.src) return k.light;
		var light = true;   /* a picture of another site can't be looked into: most are light */
		try {
			if (!lookCv) { lookCv = document.createElement("canvas"); lookCv.width = lookCv.height = 24; }
			var x = lookCv.getContext("2d", { willReadFrequently: true }); x.fillStyle = "#1e1f22"; x.fillRect(0, 0, 24, 24); x.drawImage(im, 0, 0, 24, 24);   /* see-through parts show the dark page */
			light = N.isLight(x.getImageData(0, 0, 24, 24).data);
		} catch (e) { lookCv = null; }
		picLook.set(im, { src: im.src, light: light }); return light;
	}
	/* the pictures in a page's boxes, in the order they lie on each other: corners in page px, turned boxes too */
	function picsUnder(box) {
		var out = [];
		box.querySelectorAll(".nt-blk img").forEach(function (im) {
			if (!im.complete || !im.naturalWidth || !im.offsetWidth) return;
			var bl = im.closest(".nt-blk"), x = 0, y = 0, w = im.offsetWidth, h = im.offsetHeight, e = im;
			while (e && e !== bl) { x += e.offsetLeft + (e === im ? 0 : e.clientLeft); y += e.offsetTop + (e === im ? 0 : e.clientTop); e = e.offsetParent; }
			if (!e) return;
			if (im.classList.contains("nt-im")) { var f = Math.min(w / im.naturalWidth, h / im.naturalHeight), iw = im.naturalWidth * f, ih = im.naturalHeight * f; x += (w - iw) / 2; y += (h - ih) / 2; w = iw; h = ih; }
			x += bl.offsetLeft + bl.clientLeft; y += bl.offsetTop + bl.clientTop;
			var r = /rotate\((-?[\d.]+)deg/.exec(bl.style.transform), a = r ? r[1] * Math.PI / 180 : 0;
			out.push(N.turnedBox(x, y, w, h, a, bl.offsetLeft + bl.offsetWidth / 2, bl.offsetTop + bl.offsetHeight / 2, lightPic(im)));
		});
		return out.some(function (p) { return p.light; }) ? out : [];
	}
	/* measured again; true = something is somewhere else now */
	function findPics() {
		pics = page && isDark() ? picsUnder(blocksEl) : [];
		var k = JSON.stringify(pics), ch = k !== picSig; picSig = k; return ch;
	}
	function picsMoved() {
		if (picRaf || !isDark()) return;
		picRaf = requestAnimationFrame(function () { picRaf = 0; if (live) { setTimeout(picsMoved, 250); return; } if (findPics()) drawInkNow(); });
	}
	new MutationObserver(picsMoved).observe(blocksEl, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["style", "src", "width", "height"] });
	blocksEl.addEventListener("load", picsMoved, true);
	function corners(ctx, q) { ctx.moveTo(q[0], q[1]); ctx.lineTo(q[2], q[3]); ctx.lineTo(q[4], q[5]); ctx.lineTo(q[6], q[7]); ctx.closePath(); }
	function without(ctx, q) { ctx.beginPath(); ctx.rect(-1e6, -1e6, 3e6, 3e6); corners(ctx, q); ctx.clip("evenodd"); }
	/* paint(colour) for the page, then for each picture under the line (b = the line's box) */
	function inkOver(ctx, s, b, over, paint) {
		var near = s.c === "auto" && over.length && isDark() ? over.filter(function (p) { return p.x <= b.x + b.w && p.y <= b.y + b.h && p.x + p.w >= b.x && p.y + p.h >= b.y; }) : over, col = inkColor(s.c);
		if (!near.length || s.c !== "auto" || !isDark() || !near.some(function (p) { return p.light; })) { paint(col); return; }
		ctx.save(); near.forEach(function (p) { without(ctx, p.q); }); paint(col); ctx.restore();
		near.forEach(function (p, i) { ctx.save(); ctx.beginPath(); corners(ctx, p.q); ctx.clip(); near.slice(i + 1).forEach(function (o) { without(ctx, o.q); }); paint(p.light ? "#111111" : col); ctx.restore(); });
	}
	function colorAt(c, x, y) { return c === "auto" && pics.length && isDark() && N.lightAt(pics, x, y) ? "#111111" : inkColor(c); }
	function ptsBox(all, i0, i1, pad) { var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (var i = i0 * 3; i < i1 * 3; i += 3) { x0 = Math.min(x0, all[i]); y0 = Math.min(y0, all[i + 1]); x1 = Math.max(x1, all[i]); y1 = Math.max(y1, all[i + 1]); } return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad }; }
	function strokeOn(ctx, s, pts, extra, over) {
		over = over || pics;
		if (s.c !== "auto" || !over.length) { strokeIn(ctx, s, pts, extra, inkColor(s.c)); return; }
		var all = extra ? (pts || s.p).concat(extra) : pts || s.p;
		inkOver(ctx, s, ptsBox(all, 0, all.length / 3, s.s * 2), over, function (col) { strokeIn(ctx, s, pts, extra, col); });
	}
	function strokeIn(ctx, s, pts, extra, col) {
		var p = pts || s.p, n = p.length / 3;
		ctx.save();
		if (s.k === "hl") { ctx.globalAlpha = 0.38; if (!isDark()) ctx.globalCompositeOperation = "multiply"; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = col; ctx.lineWidth = s.s; ctx.beginPath(); ctx.moveTo(p[0], p[1]); for (var j = 3; j < p.length; j += 3) ctx.lineTo(p[j], p[j + 1]); if (extra) for (var q = 0; q < extra.length; q += 3) ctx.lineTo(extra[q], extra[q + 1]); if (n === 1) ctx.lineTo(p[0] + 0.1, p[1]); ctx.stroke(); ctx.restore(); return; }
		if (s.k === "laser") { ctx.shadowColor = "#ff2a2a"; ctx.shadowBlur = 10; }
		ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineCap = "round"; ctx.lineJoin = "round";
		if (n === 1) { ctx.beginPath(); ctx.arc(p[0], p[1], N.widthAt(s.s, p[2], ui.press) / 2, 0, Math.PI * 2); ctx.fill(); ctx.restore(); return; }
		var all = extra ? p.concat(extra) : p;
		segs(ctx, s, all, 1, all.length / 3);
		ctx.restore();
	}
	/* segments i0 .. i1-1 of a pen stroke (segment i ends half-way between points i-1 and i, the last one at the last point).
	   A segment before the last only depends on the points up to its own, so the live stroke keeps those drawn in a cache
	   and only draws its newest end each frame. */
	function segs(ctx, s, all, i0, i1) {
		var m = all.length / 3, press = ui.press && s.k !== "laser";
		for (var i = Math.max(1, i0); i < i1; i++) {
			var a = (i - 1) * 3, b = i * 3;
			var x0 = i === 1 ? all[0] : (all[a - 3] + all[a]) / 2, y0 = i === 1 ? all[1] : (all[a - 2] + all[a + 1]) / 2;
			var x1 = i === m - 1 ? all[b] : (all[a] + all[b]) / 2, y1 = i === m - 1 ? all[b + 1] : (all[a + 1] + all[b + 1]) / 2;
			ctx.lineWidth = N.widthAt(s.s, (all[a + 2] + all[b + 2]) / 2, press);
			ctx.beginPath(); ctx.moveTo(x0, y0);
			if (i === 1) ctx.lineTo(x1, y1); else ctx.quadraticCurveTo(all[a], all[a + 1], x1, y1);
			ctx.stroke();
		}
	}
	/* a piece of the line being written */
	function segsOn(ctx, s, all, i0, i1) {
		ctx.lineCap = "round"; ctx.lineJoin = "round";
		function paint(col) { ctx.strokeStyle = col; segs(ctx, s, all, i0, i1); }
		if (s.c !== "auto" || !pics.length) paint(inkColor(s.c)); else inkOver(ctx, s, ptsBox(all, Math.max(0, i0 - 2), i1, s.s * 2), pics, paint);
	}
	var inkRaf = 0;
	function drawInk() { if (inkRaf) return; inkRaf = requestAnimationFrame(function () { inkRaf = 0; drawInkNow(); }); }
	/* The ink is drawn once into a cached band (the screen plus a margin around it) and scrolling only copies the right part
	   of it onto the screen canvas. Redrawing every stroke segment on each scroll event made scrolling stutter on pages with
	   a lot of writing (the text moved, the ink lagged behind). The band is redrawn when the ink, zoom, size or theme
	   changes, or when the view scrolls past it. */
	var band = { cv: document.createElement("canvas"), ok: false }, bctx = band.cv.getContext("2d");
	var BAND_PX = 14e6;
	function renderBand() {
		var vw = stage.clientWidth, vh = stage.clientHeight, z = ui.z, pw = size.w * z, ph = size.h * z;
		var mx = 0, my = vh, area = function () { return (vw + 2 * mx) * (vh + 2 * my) * dpr * dpr; };
		while (my > 0 && area() > BAND_PX) my = Math.floor(my * 0.7);
		if (area() > BAND_PX) my = 0; mx = Math.min(vw * 0.5, Math.max(0, Math.floor((BAND_PX / (dpr * dpr) / (vh + 2 * my) - vw) / 2)));
		var bx = Math.max(0, Math.min(scroll.scrollLeft - mx, pw - vw - 2 * mx)), by = Math.max(0, Math.min(scroll.scrollTop - my, ph - vh - 2 * my));
		bx = Math.max(0, Math.floor(bx)); by = Math.max(0, Math.floor(by));
		var bw = Math.ceil(vw + 2 * mx), bh = Math.ceil(vh + 2 * my);
		if (band.cv.width !== Math.round(bw * dpr) || band.cv.height !== Math.round(bh * dpr)) { band.cv.width = Math.round(bw * dpr); band.cv.height = Math.round(bh * dpr); }
		bctx.setTransform(1, 0, 0, 1, 0, 0); bctx.clearRect(0, 0, band.cv.width, band.cv.height);
		band.x = bx; band.y = by; band.w = bw; band.h = bh; band.z = z; band.d = dpr; band.ok = true;
		if (!page) return;
		bctx.setTransform(dpr * z, 0, 0, dpr * z, -bx * dpr, -by * dpr);
		var x0 = bx / z, y0 = by / z, x1 = (bx + bw) / z, y1 = (by + bh) / z;
		inkIn(x0, y0, x1, y1);
	}
	function inkIn(x0, y0, x1, y1) {
		page.ink.forEach(function (s) { if (s.k === "hl") draw(s); });
		page.ink.forEach(function (s) { if (s.k !== "hl") draw(s); });
		function draw(s) { var b = s._b || (s._b = N.strokeBox(s)); if (b.x > x1 || b.y > y1 || b.x + b.w < x0 || b.y + b.h < y0) return; strokeOn(bctx, s); }
	}
	/* one part of the band again, on whole pixels */
	function bandPart(b, pad) {
		var k = dpr * ui.z, ox = band.x * dpr, oy = band.y * dpr, l = Math.max(0, Math.floor((b.x - pad) * k - ox)), t = Math.max(0, Math.floor((b.y - pad) * k - oy)), rt = Math.min(band.cv.width, Math.ceil((b.x + b.w + pad) * k - ox)), bt = Math.min(band.cv.height, Math.ceil((b.y + b.h + pad) * k - oy));
		if (rt <= l || bt <= t) return;
		bctx.save(); bctx.setTransform(1, 0, 0, 1, 0, 0); bctx.beginPath(); bctx.rect(l, t, rt - l, bt - t); bctx.clip(); bctx.clearRect(l, t, rt - l, bt - t);
		bctx.setTransform(k, 0, 0, k, -ox, -oy); inkIn((l + ox) / k, (t + oy) / k, (rt + ox) / k, (bt + oy) / k); bctx.restore();
	}
	function blitInk() {
		sizeCanvases();
		var sl = scroll.scrollLeft, st = scroll.scrollTop, vw = stage.clientWidth, vh = stage.clientHeight;
		if (!band.ok || band.z !== ui.z || band.d !== dpr || sl < band.x || st < band.y || sl + vw > band.x + band.w + 0.5 || st + vh > band.y + band.h + 0.5) renderBand();
		ictx.setTransform(1, 0, 0, 1, 0, 0); ictx.clearRect(0, 0, inkCv.width, inkCv.height);
		if (!page) return;
		var sx = Math.round((sl - band.x) * dpr), sy = Math.round((st - band.y) * dpr), w = Math.min(inkCv.width, band.cv.width - sx), h = Math.min(inkCv.height, band.cv.height - sy);
		if (w > 0 && h > 0) ictx.drawImage(band.cv, sx, sy, w, h, 0, 0, w, h);
		if (sel) { view(ictx); paintSelBox(); }
	}
	function drawInkNow() { band.ok = false; if (!live || !live.s) findPics(); blitInk(); }
	scroll.addEventListener("scroll", function () { blitInk(); if (live || laser.length) drawLive(); else clearLive(); placeSelbar(); }, { passive: true });
	if (window.ResizeObserver) new ResizeObserver(function () { layout(); drawInkNow(); }).observe(stage);
	var wasDark = isDark();
	new MutationObserver(function () { drawInk(); if (wasDark !== isDark()) { wasDark = isDark(); paintTools(); } }).observe(document.body, { attributes: true, attributeFilter: ["class"] }); /* the automatic pen button is black or white too */

	/* ---------- tools ---------- */
	var INK = { pen: 1, eraser: 1, lasso: 1, laser: 1 };
	function laserSecs() { return Math.max(0.5, Math.min(60, +ui.lz || 2.5)); }
	function curPen() { return ui.pens[ui.pen] || ui.pens[0]; }
	/* pens first, highlighters after them (a highlighter first in the row looked like the only pen) */
	function sortPens() {
		var cur = ui.pens[ui.pen], a = ui.pens.filter(function (p) { return p.k !== "hl"; }).concat(ui.pens.filter(function (p) { return p.k === "hl"; }));
		ui.pens = a; var i = a.indexOf(cur); ui.pen = i < 0 ? 0 : i;
	}
	sortPens();
	var HL_ICO = '<svg viewBox="0 0 24 24" width="1.55em" height="1.55em" aria-hidden="true"><path d="M14.5 3.5l6 6-8.2 8.2-6-6z" fill="currentColor"/><path d="M6.3 11.7l6 6-2.3 2.3H5.5l-1.8-1.8v-4.2z" fill="currentColor" opacity=".7"/><path d="M14.5 3.5l6 6-8.2 8.2-6-6zM6.3 11.7l6 6-2.3 2.3H5.5l-1.8-1.8v-4.2z" fill="none" stroke="rgba(0,0,0,.45)" stroke-width="1.2" stroke-linejoin="round"/><path d="M3 21.5h8" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" opacity=".55"/></svg>';
	/* pen, highlighter and eraser size: presets + slider + a typed number (tool_apps_src/size-control). Pen sizes are page px, the eraser's are screen px */
	var SZ = { pen: [0.1, 300, [0.5, 1, 2.2, 4, 8, 20, 60]], hl: [0.5, 500, [6, 14, 24, 50, 120]], eraser: [2, 500, [6, 16, 40, 100, 250]], laser: [0.5, 60, [1, 2.5, 5, 10, 30]] }, szKind = "";
	var szC = window.MESSize.create({ label: "Size", unit: "px", onInput: function (v) {
		if (ui.tool === "laser") { ui.lz = v; saveUi(); return; }   // seconds a laser line stays
		var er = ui.tool === "eraser", p = curPen(); if (er) ui.es = v; else p.s = v; saveUi();
		window.MESSize.ghost(stage, er ? v : v * ui.z, { kind: er ? "ring" : "dot", alpha: !er && p.k === "hl" ? 0.45 : 0, color: er ? "" : inkColor(p.c), label: window.MESSize.fmt(v) + " px" });
	} });
	$("nt-szh").appendChild(szC.el);
	function szUse(kind, v) { if (szKind !== kind) { szKind = kind; var c = SZ[kind], lz = kind === "laser"; szC.el.classList.toggle("is-time", lz); szC.setup({ label: lz ? "Line stays" : "Size", unit: lz ? "s" : "px", lo: c[0], hi: c[1], presets: c[2].map(function (x) { return [String(x), x]; }), value: v }); } else if (Math.abs(szC.get() - v) > 0.001) szC.set(v); }
	function paintTools() {
		$("nt-pens").innerHTML = ui.pens.map(function (p, i) { return '<button type="button" class="nt-b nt-pen' + (p.k === "hl" ? " is-hl" : "") + (ui.tool === "pen" && ui.pen === i ? " is-on" : "") + '" data-pen="' + i + '" title="' + (p.k === "hl" ? "Highlighter" : "Pen") + " " + (i + 1) + ' (double-click to change)">' + (p.k === "hl" ? '<b class="nt-hlico" style="color:' + esc(inkColor(p.c)) + '">' + HL_ICO + '</b>' : '<i style="background:' + esc(inkColor(p.c)) + '"></i>') + '</button>'; }).join("") + '<button type="button" class="nt-b" id="nt-addpen" title="Add a pen">＋</button>';
		root.querySelectorAll(".nt-tool").forEach(function (b) { b.classList.toggle("is-on", b.dataset.tool === ui.tool); });
		var showOpt = (ui.tool === "pen" || ui.tool === "eraser" || ui.tool === "laser") && ui.popt !== false; $("nt-penopt").hidden = !showOpt; $("nt-swatches").hidden = ui.tool !== "pen";
		if (showOpt && ui.tool === "eraser") { szUse("eraser", ui.es); placePenopt(); }
		else if (showOpt && ui.tool === "laser") { szUse("laser", laserSecs()); placePenopt(); }
		else if (showOpt) {
			var p = curPen(), cols = ["auto", "#d62828", "#1e6fd9", "#2e9d3b", "#8e44ad", "#e67e22", "#ffd400", "#ff66c4", "#00b8d4", "#ffffff"];
			$("nt-swatches").innerHTML = cols.map(function (c) { return '<button type="button" class="nt-sw' + (p.c === c ? " is-on" : "") + '" data-c="' + c + '" title="' + (c === "auto" ? "Black (white in dark mode)" : c) + '" style="background:' + (c === "auto" ? "linear-gradient(135deg,#111 50%,#eee 50%)" : c) + '"></button>'; }).join("") + '<span class="nt-sw nt-swc" title="Any colour"><input type="color" id="nt-anyc" value="' + (/^#[0-9a-f]{6}$/i.test(p.c) ? p.c : "#000000") + '"></span>' +
				'<button type="button" class="nt-b" id="nt-pkind" title="Pen or highlighter">' + (p.k === "hl" ? "▮ Highlighter" : "✎ Pen") + "</button>" + (ui.pens.length > 1 ? '<button type="button" class="nt-b" id="nt-pdel" title="Remove this pen">🗑</button>' : "");
			szUse(p.k === "hl" ? "hl" : "pen", p.s); placePenopt();
		}
		root.classList.toggle("nt-inking", !!INK[ui.tool]); if (lastDev) setDev(lastDev);
		root.classList.toggle("nt-hand", ui.tool === "hand");
	}
	/* the colour + size strip floats just under the toolbar, lined up with the pens (it used to sit in the toolbar
	   and push the page down a row, moving everything under the pen) */
	$("nt-bar").after($("nt-penopt")); /* not inside the toolbar: see liftMenu() */
	function placePenopt() {
		var o = $("nt-penopt"), bar = $("nt-bar"); if (o.hidden) return;
		var pb = $("nt-pens").getBoundingClientRect(), r = bar.getBoundingClientRect(), vw = document.documentElement.clientWidth;
		o.style.top = (r.bottom + 3) + "px"; o.style.maxWidth = Math.max(160, Math.min(vw, r.right) - Math.max(0, r.left) - 10) + "px";
		var w = o.offsetWidth, left = Math.max(Math.max(6, r.left + 4), Math.min(Math.min(vw, r.right) - w - 6, pb.left));
		o.style.left = left + "px";
	}
	window.addEventListener("resize", placePenopt); window.addEventListener("scroll", placePenopt, { passive: true });
	$("nt-bar").addEventListener("scroll", function () { placePenopt(); root.querySelectorAll(".nt-dd > .nt-menu").forEach(function (m) { if (!m.hidden) fitMenu(m, m.parentNode.querySelector("button")); }); }, { passive: true });
	if (window.ResizeObserver) new ResizeObserver(placePenopt).observe($("nt-bar"));
	function setTool(t, pen) { if (tapErase && t !== "eraser") { clearTimeout(tapErase.t); tapErase = null; } autoPen = false; barrelPrev = lassoOnce = null; if (t === "lasso" && ui.tool !== "lasso") lassoPrev = { tool: /^(hand|eraser)$/.test(ui.tool) ? "pen" : ui.tool, pen: ui.pen }; if (pen != null) ui.pen = pen; ui.tool = t; if (t !== "lasso") { sel = null; paintSel(); } saveUi(); paintTools(); if (INK[t] && !(lastDev === "mouse" && devTool("mouse") === "type") && document.activeElement && document.activeElement.isContentEditable) document.activeElement.blur(); }
	root.querySelector(".nt-tools").addEventListener("click", function (e) {
		var b = e.target.closest("button"); if (!b) return;
		if (b.dataset.tool === "eraser" && ui.tool === "eraser") { ui.popt = ui.popt === false; $("nt-o-popt").checked = ui.popt; saveUi(); paintTools(); } /* again = show / hide its size */
		else if (b.dataset.tool) setTool(b.dataset.tool);
		else if (b.dataset.pen != null) { var i = +b.dataset.pen; if (ui.tool === "pen" && ui.pen === i) { ui.popt = ui.popt === false; $("nt-o-popt").checked = ui.popt; saveUi(); paintTools(); return; } setTool("pen", i); }
		else if (b.id === "nt-addpen") { ui.pens.push({ c: "#1e6fd9", s: 2.2, k: "pen" }); var np = ui.pens[ui.pens.length - 1]; ui.pen = ui.pens.length - 1; sortPens(); setTool("pen", ui.pens.indexOf(np)); }
	});
	$("nt-penopt").addEventListener("click", function (e) {
		var b = e.target.closest("button"); if (!b) return; var p = curPen();
		if (b.id === "nt-pohide") { ui.popt = false; $("nt-o-popt").checked = false; saveUi(); paintTools(); toast("Tap the same pen again for its colour and size."); return; }
		if (b.dataset.c) { p.c = b.dataset.c; } else if (b.id === "nt-pkind") { p.k = p.k === "hl" ? "pen" : "hl"; p.s = p.k === "hl" ? Math.max(p.s, 10) : Math.min(p.s, 4); sortPens(); } else if (b.id === "nt-pdel") { ui.pens.splice(ui.pen, 1); ui.pen = 0; }
		saveUi(); paintTools();
	});
	$("nt-penopt").addEventListener("input", function (e) { if (e.target.id === "nt-anyc") { curPen().c = e.target.value; saveUi(); var pb = root.querySelector(".nt-pen.is-on i"); if (pb) pb.style.background = e.target.value; } });
	$("nt-penopt").addEventListener("change", function (e) { if (e.target.id === "nt-anyc") paintTools(); });

	/* ---------- undo ---------- */
	var hist = [], redo = [], histCut = false;
	function snap() { if (!page) return; syncAllText(); hist.push(cur3()); if (hist.length > 100) { hist.shift(); histCut = true; } redo = []; histUi(); }
	function restore(e) { var o = JSON.parse(e.s); foreign.slice(e.f).forEach(function (x) { var r = N.mergePage(x.b, { blocks: o.b, ink: o.i, bg: o.bg, u: 0 }, x.t, true); o.b = r.blocks; o.i = r.ink; o.bg = r.bg; }); page.blocks = o.b; page.ink = o.i; page.bg = o.bg; sel = null; paintSel(); var st = scroll.scrollTop, sl = scroll.scrollLeft; renderPage(); scroll.scrollTop = st; scroll.scrollLeft = sl; touchPage(); }
	function cur3() { return { s: JSON.stringify({ b: page.blocks, i: page.ink, bg: page.bg }), f: foreign.length }; }
	/* the end of the list is shown: the button goes grey, and Ctrl+Z says so. A step that changes nothing (a text box was only clicked) is skipped */
	function histUi() { $("nt-undo").disabled = !hist.length; $("nt-redo").disabled = !redo.length; }
	function dropSnap() { hist.pop(); histUi(); }
	function backTo(from, to, none) {
		if (!page) return; syncAllText(); var c = cur3(), e; while ((e = from.pop()) && e.s === c.s && e.f === c.f) { /* no difference */ }
		if (!e) {   // every box records its state again on the next click; the one being typed in keeps the step it has
			var on = editing(); blocksEl.querySelectorAll(".nt-blk").forEach(function (x) { x.__snapped = 0; }); if (on && from === hist) { hist.push(c); on.closest(".nt-blk").__snapped = 1; }
			histUi(); toast(none); return;
		} to.push(c); var at = caretPath(); restore(e); histUi(); caretBack(at);
	}
	/* the page is drawn anew by a step back: the cursor goes back to its line, or the next letters typed would be tool keys */
	function caretPath() {
		var tx = editing(), r = tx && caretRange(); if (!r || !tx.contains(r.startContainer)) return null;
		var p = [], n = r.startContainer; for (; n !== tx; n = n.parentNode) p.unshift(Array.prototype.indexOf.call(n.parentNode.childNodes, n));
		return { id: tx.closest(".nt-blk").dataset.id, p: p, o: r.startOffset };
	}
	function caretBack(at) {
		var el = at && blockEl(at.id), tx = el && el.querySelector(".nt-tx"); if (!tx) return;
		var n = tx, whole = at.p.every(function (i) { var c = n.childNodes[Math.min(i, n.childNodes.length - 1)]; if (!c || /^(IMG|BR|HR)$/.test(c.nodeName)) return false; n = c; return true; });
		var st = scroll.scrollTop, sl = scroll.scrollLeft; el.__snapped = 1; tx.focus({ preventScroll: true });
		setCaret(n, whole ? Math.min(at.o, n.nodeType === 3 ? n.nodeValue.length : n.childNodes.length) : 0); scroll.scrollTop = st; scroll.scrollLeft = sl;
	}
	/* changes made to a text box by this script (Tab, picture size...) are unknown to the device's own undo, which would take back older typing
	   instead. Each one leaves a mark: how the box looked right after it. While the box looks like that, the next step back is the page's */
	function ownStep(tx) { if (tx) (tx.__own = tx.__own || []).push(tx.innerHTML); }
	function ownUndo(tx) { var m = tx && tx.__own; if (!m || !m.length || m[m.length - 1] !== tx.innerHTML) return false; m.pop(); undo(); return true; }
	/* Ctrl+Z / Ctrl+Shift+Z, from the keyboard or a menu: the device's own steps while there are any in this box, then the page's. The device
	   also says "yes, there is more" for boxes that a redraw has replaced and then does nothing: that is noticed, and the page's step is taken */
	function stepBack(back) {
		var tx = editing(), c = back ? "undo" : "redo", a = document.activeElement; if (back && ownUndo(tx)) return;
		if (!tx && a && /^(INPUT|TEXTAREA)$/.test(a.tagName)) { var on = false; try { on = document.queryCommandEnabled(c); } catch (e) { /* no */ } if (on) { document.execCommand(c); return; } }
		if (tx && tx.__typed) { var was = tx.innerHTML; try { document.execCommand(c); } catch (e) { /* no */ } if (tx.innerHTML !== was) return; }
		if (back) undo(); else redoIt();
	}
	function undo() { backTo(hist, redo, histCut ? "Nothing more to undo: the last 100 steps are kept. Older copies of this page are in Versions." : "Nothing more to undo. This is how the page was when you opened it here."); }
	function redoIt() { backTo(redo, hist, "Nothing more to redo. This is your newest version."); }
	histUi();
	$("nt-undo").onclick = undo; $("nt-redo").onclick = redoIt;

	/* ---------- pointer on the page ---------- */
	function toPage(e, r) { r = r || pg.getBoundingClientRect(); return { x: (e.clientX - r.left) / ui.z, y: (e.clientY - r.top) / ui.z }; }
	var live = null, laser = [], pointers = {}, penSeen = 0, penDown = 0, panning = null, spaceHand = false, barrelPrev = null, inkAt = 0;
	var cursorEl = $("nt-cursor");
	/* Pen tablets (Huion, Wacom, Surface): once a pen has been used here, the pen writes and the mouse / touchpad types, clicks and
	   selects, whatever tool is picked: no Esc needed to go between writing and typing. The picked pen / eraser / laser stays for
	   the pen. Lasso and Hand still work with the mouse. Off in the Options ("The mouse draws too") or before any pen is seen. */
	var lastDev = "";
	function mouseTypes() { return !!ui.haspen && !ui.mdraw; }
	function devTool(pt) { return pt === "mouse" && mouseTypes() && /^(pen|eraser|laser)$/.test(ui.tool) ? "type" : ui.tool; }
	function setDev(d) {
		if (d === "pen" && !ui.haspen) { ui.haspen = true; saveUi(); }
		lastDev = d; var m = d === "mouse" && devTool("mouse") === "type" && INK[ui.tool];
		if (root.classList.contains("nt-mtype") !== !!m) root.classList.toggle("nt-mtype", !!m);
	}
	function showCursor(e, drawing) {
		var isPen = e.pointerType === "pen";
		var et = devTool(e.pointerType);
		var want = et === "eraser" && ui.tool === "eraser" || (et === "pen" || et === "laser" || et === "eraser") && ((isPen && ui.cur) || (!isPen && e.pointerType === "mouse" && ui.mcur));
		var big = ui.mcur && e.pointerType === "mouse" && !INK[et];
		if (!want && !big) { if (!cursorEl.hidden) cursorEl.hidden = true; root.classList.remove("nt-hidecur"); return; }
		/* read the layout before writing any style: a read after a write makes the device lay the page out again on every pen move */
		var sr = stageRect(), p = curPen(), w;
		if (big) { cursorEl.className = "nt-cursor is-big"; cursorEl.style.background = ""; }
		else {
			cursorEl.className = "nt-cursor";
			w = ui.tool === "eraser" ? Math.max(4, ui.es + 2) : ui.tool === "laser" ? 10 : Math.max(6, N.widthAt(p.s, drawing ? e.pressure : 0.5, ui.press) * ui.z);
			cursorEl.style.width = cursorEl.style.height = w + "px";
			cursorEl.style.background = ui.tool === "eraser" ? "rgba(255,255,255,0.6)" : ui.tool === "laser" ? "#ff2a2a" : pics.length && p.c === "auto" ? colorAt(p.c, (e.clientX - sr.left + scroll.scrollLeft) / ui.z, (e.clientY - sr.top + scroll.scrollTop) / ui.z) : inkColor(p.c);
		}
		cursorEl.style.left = (e.clientX - sr.left) + "px"; cursorEl.style.top = (e.clientY - sr.top) + "px"; cursorEl.hidden = false;
		root.classList.toggle("nt-hidecur", !big && want);
	}
	/* the stage only moves when the window is resized or the page scrolls, so its position is kept between pen moves */
	var stageR = null;
	function stageRect() { return stageR || (stageR = stage.getBoundingClientRect()); }
	window.addEventListener("resize", function () { stageR = null; }); window.addEventListener("scroll", function () { stageR = null; }, { passive: true });
	if (window.ResizeObserver) new ResizeObserver(function () { stageR = null; }).observe(stage);
	pg.addEventListener("pointermove", function (e) {
		if (live || panning) return;
		showCursor(e, false);
		if (ui.tool === "lasso" && sel) { var p = toPage(e), h = selHandle(p); pg.style.cursor = h ? h.cur : inSelBox(p) ? "move" : ""; }
		else if (pg.style.cursor) pg.style.cursor = "";
	});
	stage.addEventListener("pointerleave", function (e) { cursorEl.hidden = true; if (e.pointerType === "pen") root.classList.remove("nt-penhover"); });
	/* A pen that hovers over the page (Surface, Wacom...) turns the device's own pen panning off before it touches: the
	   browser decides between "scroll" and "draw" when the pen comes down, using the page's touch-action at that moment, so
	   in Type mode the first stroke used to scroll the page or be cut off after a few millimetres (pointercancel).
	   Moving the mouse or touchpad again after the pen switched itself on goes back to Type, so clicks reach the text. */
	/* the tool before the lasso, however the lasso was picked. Once it has picked something, the next touch beside that goes back to that tool
	   (the same way as after the pen's button, barrelPrev). A toolbar lasso that picked nothing stays on for another try.
	   lassoOnce = the L key as a pen button sends it (down and up at once): good for one lasso, or a few seconds */
	var lassoPrev = null, lassoOnce = null;
	function once(back) { var o = lassoOnce = { tool: back.tool, pen: back.pen }; (function wait() { setTimeout(function () { if (lassoOnce !== o || barrelPrev) return; if (live) { wait(); return; } if (sel) { barrelPrev = o; return; } setTool(o.tool, o.pen); }, 4000); })(); }
	/* the tool to go back to: not an eraser or a lasso that is only on for as long as its button is held */
	function plainTool() {
		if (ui.tool === "eraser" && tapErase) return tapErase.back;
		if (ui.tool === "eraser" && holdKey && holdKey.back.tool !== "eraser") return holdKey.back;
		return ui.tool === "lasso" && (barrelPrev || lassoOnce) || { tool: ui.tool, pen: ui.pen };
	}
	function lassoUsed() { if (ui.tool === "lasso" && !barrelPrev) barrelPrev = lassoPrev || { tool: "pen", pen: ui.pen }; }
	var autoPen = false, penHoverT = 0;
	stage.addEventListener("pointermove", function (e) {
		if (e.pointerType !== lastDev && (e.pointerType === "pen" || e.pointerType === "mouse")) setDev(e.pointerType);
		if (e.pointerType === "pen") { penSeen = now(); if (!root.classList.contains("nt-penhover")) root.classList.add("nt-penhover"); clearTimeout(penHoverT); penHoverT = setTimeout(function () { if (!live) root.classList.remove("nt-penhover"); }, 2500); return; }
		if (e.pointerType === "mouse" && !mouseTypes() && !e.buttons && autoPen && !live && ui.tool === "pen" && Math.abs(e.movementX) + Math.abs(e.movementY) > 2) { autoPen = false; setTool("type"); }
	});
	stage.addEventListener("pointerdown", function (e) { if (e.pointerType === "touch" && root.classList.contains("nt-penhover") && now() - penSeen > 1500) root.classList.remove("nt-penhover"); }, true);
	function isEraserEnd(e) { return e.pointerType === "pen" && (e.button === 5 || (e.buttons & 32)); }
	/* palm rejection: while the pen is writing or hovering over the screen, touches are a hand resting on the glass. They used
	   to pan the page under the pen, and two of them (a palm and a finger or knuckle) started a pinch, which zoomed and dropped
	   the stroke being written. */
	/* Only while the pen is on the glass (and just after) are touches a palm: a pen merely hovering near the screen (in the hand
	   while a finger of the same hand scrolls, as on a Huion or Wacom pen display) used to block every finger, so nothing
	   scrolled or pinched. While the pen hovers, only big contacts (a palm, not a fingertip) are ignored. */
	function palm(e) { return (live && live.pen) || now() - penDown < 450 || !!(e && e.pointerType === "touch" && now() - penSeen < 600 && Math.max(e.width || 0, e.height || 0) >= 40); }
	/* right-click (the pen's side / barrel button, or the mouse's right button) dragged over the page = lasso, so the page's own menu is not wanted there */
	stage.addEventListener("contextmenu", function (e) { if (barrelPrev || now() - penSeen < 1500) { e.preventDefault(); return; }   /* a pen's side button is a right click: that is the lasso, also over a text */
		if (e.target.closest(".nt-blk, input, textarea, select, a, iframe, video, [contenteditable]")) return; if (e.target === pg || e.target === blocksEl || e.target.closest("#nt-page")) e.preventDefault(); });
	/* the pen writes: it never picks up a picture or selected words (the device would drag them and cancel the stroke) */
	pg.addEventListener("dragstart", function (e) { if ((live && live.pen) || now() - penDown < 1500 && lastDev === "pen") e.preventDefault(); });
	pg.addEventListener("pointerdown", function (e) {
		if (!page) return;
		if (e.pointerType === "touch" && palm(e)) { e.preventDefault(); return; }
		if (e.target.closest(".nt-dt")) return;   /* the page's date / time editor */
		/* something is still going on whose end never arrived (the pen button was let go over another window, the pen's button came in the middle of
		   a line): it ends here. A line that had only just begun is the pen landing with its button pressed, no writing */
		if (live && e.pointerType !== "touch") {
			if (live.s && e.button === 2 && Math.max(N.strokeBox(live.s).w, N.strokeBox(live.s).h) * ui.z < 8 + live.s.s * ui.z) { live = null; drawLive(); }
			else endPointer({ pointerId: live.id, type: "pointercancel", pointerType: live.pen ? "pen" : "mouse", clientX: 1e6, clientY: 1e6 });
		}
		pointers[e.pointerId] = e;
		if (e.pointerType === "pen") { penSeen = penDown = now(); if (panning && panning.touch) panning = null; }
		if ((e.pointerType === "pen" || e.pointerType === "mouse") && e.pointerType !== lastDev) setDev(e.pointerType);
		var tool = spaceHand || e.button === 1 ? "hand" : devTool(e.pointerType);
		/* the pen's side (barrel) button held while the pen touches = lasso; the next plain pen touch outside the selection goes back to
		   the tool it had. A right-drag with the mouse on the page does the same. */
		var offSel = false;   // this touch only lets go of what the lasso picked, unless a line follows: a tap leaves no dot and no text box
		var barrel = !isEraserEnd(e) && ((e.pointerType === "pen" && (e.button === 2 || (e.buttons & 2))) || (e.pointerType === "mouse" && e.button === 2 && !e.target.closest(".nt-blk")));
		if (barrel) { if (ui.tool !== "lasso") { var bp = plainTool(); if (bp.tool === "hand") bp = { tool: "type", pen: bp.pen }; setTool("lasso"); barrelPrev = bp; } else lassoUsed(); tool = "lasso"; }
		else if (barrelPrev && ui.tool === "lasso" && (e.pointerType === "pen" || e.pointerType === "mouse") && e.button === 0) {
			var p0 = toPage(e);
			if (!(sel && (selHandle(p0) || inSelBox(p0)))) { var back = barrelPrev; offSel = !!sel; setTool(back.tool, back.pen); tool = devTool(e.pointerType);
				if (offSel && tool === "type" && e.pointerType === "mouse") { e.preventDefault(); return; } }
		}
		/* a pen touching the page in Type / Hand mode writes (like OneNote); Esc goes back to Type. Not on a box's bar, handles or buttons. */
		/* the text box being typed in is left to the pen too, so a tap there puts the cursor in the text; a picture in it is written on */
		var onPic = !!e.target.closest(".nt-tx img, img.nt-im");
		if (e.pointerType === "pen" && !barrel && !spaceHand && !INK[tool] && ui.autopen !== false && (onPic || !e.target.closest(".nt-bh, [data-h], button, a, iframe, video, input, select, textarea, label, [contenteditable]:focus, .nt-tx:focus-within"))) { setTool("pen", ui.pens[ui.pen] ? ui.pen : 0); tool = "pen"; autoPen = true; }
		if (isEraserEnd(e)) tool = "eraser";
		/* a box, the title or a video that still has the keyboard would swallow the pen button's key: let go of it */
		var ae = document.activeElement; if (e.pointerType === "pen" && INK[tool] && ae && ae !== document.body && root.contains(ae) && (ae.isContentEditable || /^(INPUT|TEXTAREA|SELECT|IFRAME)$/.test(ae.tagName))) { ae.blur(); if (ae.tagName === "IFRAME") window.focus(); }
		if (holdKey) holdKey.used = true;
		var touch = e.pointerType === "touch", touchNoDraw = touch && (!ui.finger || now() - penSeen < 3000);
		/* a finger moves the page: in the pen tools (unless "Draw with a finger"), and in Type mode while the pen is near the screen,
		   when the page has turned the device's own finger scrolling off (so the pen writes instead of scrolling). A tap still types. */
		var hoverOff = touch && !INK[tool] && root.classList.contains("nt-penhover") && !e.target.closest(".nt-bh, [data-h], button, a, iframe, video, input, select, textarea, label, [contenteditable]:focus");
		if (tool === "hand" || (INK[tool] && touchNoDraw) || hoverOff) {
			if (Object.keys(pointers).length > 1 && panning) return;
			panning = { x: e.clientX, y: e.clientY, sl: scroll.scrollLeft, st: scroll.scrollTop, id: e.pointerId, touch: touch, tap: touch && tool === "type" && (e.target === pg || e.target === blocksEl) ? toPage(e) : null };
			try { pg.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ }
			e.preventDefault(); return;
		}
		if (!INK[tool]) {
			if (tool === "type" && e.target === pg || e.target === blocksEl) { typeDown = { x: e.clientX, y: e.clientY, p: toPage(e) }; }
			return;
		}
		if (e.button !== 0 && !isEraserEnd(e) && !barrel) return;
		e.preventDefault();
		try { pg.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ }
		var p = toPage(e), isPen = e.pointerType === "pen";
		if (tool === "lasso" && sel) { var hk = selHandle(p); if (hk) { snap(); if (hk.turn) $("nt-selbar").hidden = true; live = { tool: hk.turn ? "turn" : "scale", id: e.pointerId, pen: isPen, h: hk, p0: p, o: selOrig(), moved: false, rb: barrel }; return; } }
		if (tool === "lasso" && sel && inSelBox(p)) { snap(); live = { tool: "move", id: e.pointerId, pen: isPen, x: p.x, y: p.y, moved: false, rb: barrel }; return; }
		if (tool === "eraser") { snap(); live = { tool: "eraser", id: e.pointerId, pen: isPen, hit: 0 }; eraseAt(p); return; }
		if (tool === "lasso") { sel = null; paintSel(); live = { tool: "lasso", id: e.pointerId, pen: isPen || barrel, p: [p.x, p.y], rb: barrel }; return; }
		var pen = curPen(), pr0 = isPen ? Math.max(0.2, e.pressure || 0.5) : 0.5;
		live = { tool: tool, id: e.pointerId, pen: isPen, off: offSel, x0: e.clientX, y0: e.clientY, f: { x: p.x, y: p.y, pr: pr0 }, raw: null, s: { id: N.uid(), k: tool === "laser" ? "laser" : pen.k, c: tool === "laser" ? "#ff3030" : pen.c, s: tool === "laser" ? 4 : pen.s, p: [p.x, p.y, pr0] } };
		sizeCanvases(); drawLive(); showCursor(e, true);
	});
	pg.addEventListener("pointermove", function (e) {
		if (pinch && e.pointerType === "touch") return;
		if (panning && e.pointerId === panning.id) { scroll.scrollLeft = panning.sl - (e.clientX - panning.x); scroll.scrollTop = panning.st - (e.clientY - panning.y); return; }
		/* a Huion on a Mac sends the pen's side button as a mouse right-click, but the path drawn while it is held comes as pen moves
		   (another pointer, buttons = 2): those moves belong to the lasso the right-click started */
		/* ... and pen moves without the button after that: it was let go, though the right-click's own end did not come */
		if (live && live.rb && e.pointerId !== live.id && e.pointerType === "pen") { if (e.buttons & 2) live.rbOn = 1; else if (live.rbOn && ++live.rbOn > 3) { endPointer({ pointerId: live.id, type: "pointerup", pointerType: "mouse", clientX: 1e6, clientY: 1e6 }); return; } }
		if (!live || (e.pointerId !== live.id && !(live.rb && (e.buttons & 2)))) return;
		if (isEraserEnd(e) && (live.tool === "pen" || live.tool === "laser")) toErase();   /* the pen reports its eraser button only once it moves */
		var r = pg.getBoundingClientRect(); /* once per move, before anything is written */
		var evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e]; if (!evs.length) evs = [e];
		/* the eraser checks the whole path between two pen samples, so a quick swipe can't jump over a line */
		if (live.tool === "eraser") { eraseAlong(evs.map(function (ev) { return toPage(ev, r); })); showCursor(e, true); return; }
		if (live.tool === "scale") { scaleSel(live, toPage(e, r)); return; }
		if (live.tool === "turn") { turnDrag(live, toPage(e, r), e.shiftKey); return; }
		if (live.tool === "move") { var q = toPage(e, r), dx = q.x - live.x, dy = q.y - live.y; if (dx || dy) { N.moveItems(page, sel, dx, dy); page.ink.forEach(function (s) { if (sel.ink.indexOf(s.id) >= 0) s._b = null; }); sel.blocks.forEach(function (id) { var b = N.find(page.blocks, id), el = blockEl(id); if (b && el) placeBlock(el, b); }); live.x = q.x; live.y = q.y; live.moved = true; drawInkNow(); } return; }
		if (live.tool === "lasso") { evs.forEach(function (ev) { var q = toPage(ev, r); live.p.push(q.x, q.y); }); drawLive(); return; }
		evs.forEach(function (ev) { var q = toPage(ev, r); addPt(live, q.x, q.y, ev.pointerType === "pen" ? (ev.pressure || 0.5) : 0.5); });
		/* the drawn line runs on to the pen's real position (the filter is a little behind it), and a short way past it
		   to where the device predicts the pen will be next. Only one predicted point, and only a short one: further
		   predictions overshoot on curves and corners and made the end of the line flick about. */
		var pts = live.s.p, lpr = pts[pts.length - 1], trail = inkTrail && live.tool === "pen" && live.s.k === "pen";
		live.pred = live.raw ? [live.raw[0], live.raw[1], lpr] : [];
		if (!trail && e.getPredictedEvents && live.raw) { var pe = e.getPredictedEvents(); if (pe.length) { var pq = toPage(pe[0], r); if (Math.hypot(pq.x - live.raw[0], pq.y - live.raw[1]) * ui.z < 8) live.pred.push(pq.x, pq.y, lpr); } }
		drawLive(); showCursor(e, true);
		if (trail) { try { inkTrail.updateInkTrailStartPoint(e, { color: colorAt(live.s.c, pts[pts.length - 3], pts[pts.length - 2]), diameter: Math.max(1, N.widthAt(live.s.s, lpr, ui.press) * ui.z) }); } catch (x) { /* ignore */ } }
	});
	/* Low-latency ink (Edge and Chrome on Windows): the page draws the line up to the pen's latest position, then hands
	   that point to the device, which draws the last stretch to the pen tip itself, straight from the pen's newest input,
	   before the page can. That's how OneNote's ink keeps up with the pen. It replaces the predicted points. Not for the
	   highlighter or laser (see-through and glowing lines it can't draw), and not where the low-latency canvas is off. */
	var inkTrail = null;
	if (!noDesync && navigator.ink && navigator.ink.requestPresenter) navigator.ink.requestPresenter({ presentationArea: liveCv }).then(function (p) { inkTrail = p; }).catch(function () { /* ignore */ });
	/* The pen's position shakes a little, most of all when it moves slowly (wobbly lines, shaky letters). Each new point is
	   moved part of the way towards the pen: most of the way when it moves fast (so the line keeps up), less when it moves
	   slowly (so the shake is smoothed out). The pressure is eased too, so the line's width doesn't flicker. */
	function addPt(l, x, y, pr) {
		var f = l.f, d = Math.hypot(x - f.x, y - f.y) * ui.z;
		l.raw = [x, y];
		if (d < 0.2) return;
		var a = Math.min(1, 0.3 + d / 7);
		f.x += (x - f.x) * a; f.y += (y - f.y) * a; f.pr += (pr - f.pr) * 0.3;
		l.s.p.push(f.x, f.y, f.pr);
	}
	/* the line being written turns into erasing (and is taken away itself) */
	function toErase() { var id = live.id, pen = live.pen; live = null; drawLive(); snap(); live = { tool: "eraser", id: id, pen: pen, hit: 0 }; if (holdKey) holdKey.used = true; }
	function endPointer(e) {
		delete pointers[e.pointerId];
		if (e.pointerType === "pen") penDown = now();
		if (panning && e.pointerId === panning.id) { var pn = panning; panning = null; if (pn.tap && e.type === "pointerup" && Math.hypot(e.clientX - pn.x, e.clientY - pn.y) < 8 && ui.tool === "type") newTextAt(pn.tap); return; }
		if (typeDown && e.type === "pointerup") { var td = typeDown; typeDown = null; if (Math.hypot(e.clientX - td.x, e.clientY - td.y) < 6 && devTool(e.pointerType) === "type") newTextAt(td.p); return; }
		if (!live || e.pointerId !== live.id && !(live.rb && e.pointerType === "pen")) return;
		if (pinch && e.pointerType === "touch") { live = null; drawLive(); return; }
		var l = live; live = null;
		if (l.tool === "eraser") { if (tapErase) tapErase.arm(); if (!l.hit) dropSnap(); else touchPage(true); return; }
		if (l.tool === "move") { if (!l.moved) dropSnap(); else { lassoUsed(); touchPage(true); } placeSelbar(); return; }
		if (l.tool === "scale" || l.tool === "turn") { if (l.tool === "turn") drawInkNow(); if (!l.moved) dropSnap(); else { lassoUsed(); layout(); drawInkNow(); touchPage(true); } placeSelbar(); return; }
		if (l.tool === "lasso") { drawLive(); var pick = N.lassoPick(page, l.p, heights()); sel = pick.ink.length || pick.blocks.length ? pick : null; if (!barrelPrev && lassoOnce) barrelPrev = lassoOnce; if (sel) lassoUsed(); paintSel(); return; }
		if (l.off && Math.hypot(e.clientX - l.x0, e.clientY - l.y0) < 5 && N.strokeBox(l.s).w * ui.z < 14 + l.s.s * ui.z && N.strokeBox(l.s).h * ui.z < 14 + l.s.s * ui.z) { drawLive(); return; }
		if (l.tool === "laser") { l.s.t = now(); laser.push(l.s); drawLive(); fadeLaser(); return; }
		snap();
		var s = l.s;
		/* the line ends where the pen left the glass, not where the smoothing filter had got to */
		if (l.raw && Math.hypot(l.raw[0] - l.f.x, l.raw[1] - l.f.y) * ui.z > 0.3) s.p.push(l.raw[0], l.raw[1], l.f.pr);
		s.p = N.round(N.thin(s.p, 0.6 / ui.z));
		/* the finished stroke goes onto the page canvas first, and the live canvas (drawn straight to the screen, "desynchronized")
		   is only cleared two frames later, once the page canvas is on screen: clearing it at once made the stroke blink off and on */
		inkAt = now(); page.ink.push(s); if (s.k !== "hl" && band.ok && band.z === ui.z && band.d === dpr) { bctx.setTransform(dpr * ui.z, 0, 0, dpr * ui.z, -band.x * dpr, -band.y * dpr); strokeOn(bctx, s); blitInk(); } else drawInkNow(); live = { tool: "done", s: s, pred: null, id: -1 }; drawLive(); live = null;
		requestAnimationFrame(function () { requestAnimationFrame(function () { if (!live || !live.s) drawLive(); }); });   /* also when erasing has begun: the line stayed visible until the next one was written */
		touchPage(true);
	}
	var typeDown = null;
	pg.addEventListener("pointerup", endPointer); pg.addEventListener("pointercancel", endPointer);
	var liveDirty = false;
	function clearLive() { if (!liveDirty) return; liveDirty = false; lctx.setTransform(1, 0, 0, 1, 0, 0); lctx.clearRect(0, 0, liveCv.width, liveCv.height); }
	/* the finished part of the pen line being written, so each pen move draws only its newest end (redrawing every segment
	   of a long line on every move made the pen lag behind and stutter) */
	var lcache = { cv: document.createElement("canvas"), n: 1, key: "" }, lcx = lcache.cv.getContext("2d");
	function liveStroke() {
		var s = live.s, all = s.p, m = all.length / 3, c = lcache;
		if (m < 3) { view(lctx); strokeOn(lctx, s, null, live.pred); return; }
		var key = [s.id, scroll.scrollLeft, scroll.scrollTop, ui.z, dpr, liveCv.width, liveCv.height].join();
		if (c.key !== key) {
			c.key = key; c.n = 1;
			if (c.cv.width !== liveCv.width || c.cv.height !== liveCv.height) { c.cv.width = liveCv.width; c.cv.height = liveCv.height; }
			else { lcx.setTransform(1, 0, 0, 1, 0, 0); lcx.clearRect(0, 0, c.cv.width, c.cv.height); }
		}
		if (m - 1 > c.n) { view(lcx); segsOn(lcx, s, all, c.n, m - 1); c.n = m - 1; }
		lctx.drawImage(c.cv, 0, 0);
		view(lctx); lctx.save();
		var ext = live.pred && live.pred.length ? all.concat(live.pred) : all;
		segsOn(lctx, s, ext, c.n, ext.length / 3);
		lctx.restore();
	}
	function drawLive() {
		liveDirty = true;
		var writing = live && live.s && live.tool === "pen" && live.s.k === "pen";
		if (!writing) sizeCanvases(); /* sizes are checked when the stroke starts, not on every pen move */
		lctx.setTransform(1, 0, 0, 1, 0, 0); lctx.clearRect(0, 0, liveCv.width, liveCv.height);
		if (writing) liveStroke();
		view(lctx);
		if (live && live.s && !writing) strokeOn(lctx, live.s, null, live.pred);
		if (live && live.tool === "lasso" && live.p.length > 2) { lctx.save(); lctx.setLineDash([6 / ui.z, 5 / ui.z]); lctx.strokeStyle = "#6d3fc4"; lctx.lineWidth = 1.5 / ui.z; lctx.beginPath(); lctx.moveTo(live.p[0], live.p[1]); for (var i = 2; i < live.p.length; i += 2) lctx.lineTo(live.p[i], live.p[i + 1]); lctx.stroke(); lctx.restore(); }
		var t = now();
		laser.forEach(function (s) { var a = s.t ? N.laserAlpha(t - s.t, laserSecs() * 1000) : 1; if (a <= 0) return; lctx.save(); lctx.globalAlpha = Math.min(1, a); strokeOn(lctx, s); lctx.restore(); });
	}
	function fadeLaser() { if (fadeLaser.on) return; fadeLaser.on = 1; (function tick() { var t = now(); laser = laser.filter(function (s) { return t - s.t < laserSecs() * 1000; }); drawLive(); if (laser.length) { if (laser.some(function (s) { return N.laserAlpha(t - s.t, laserSecs() * 1000) < 1; })) requestAnimationFrame(tick); else setTimeout(tick, 60); } else fadeLaser.on = 0; })(); }
	function eraseAt(p) { eraseAlong([p]); }
	/* the strokes near the way of the eraser are looked for once per move, and only the part of the page where one went is drawn again: on a full
	   page every step used to look at each stroke and draw them all, so what was erased could be seen seconds later */
	function eraseAlong(pts) {
		var rad = ui.es / 2 / ui.z, from = live.lp || pts[0], x0 = from.x, y0 = from.y, x1 = x0, y1 = y0;
		pts.forEach(function (q) { x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); });
		var near = page.ink.filter(function (s) { var b = s._b || (s._b = N.strokeBox(s)); return b.x <= x1 + rad && b.y <= y1 + rad && b.x + b.w >= x0 - rad && b.y + b.h >= y0 - rad; }), gone = [];
		function at(x, y) { if (!near.length) return; var hits = N.eraseHits(near, x, y, rad); if (hits.length) near = near.filter(function (s) { if (hits.indexOf(s.id) < 0) return true; gone.push(s); return false; }); }
		pts.forEach(function (q) {
			var lp = live.lp || q, d = Math.hypot(q.x - lp.x, q.y - lp.y), st = Math.max(1.5, Math.min(40, ui.es * 0.375)) / ui.z, n = Math.min(ui.es < 16 ? 120 : 40, Math.ceil(d / st));
			for (var k = 1; k <= n; k++) at(lp.x + (q.x - lp.x) * k / n, lp.y + (q.y - lp.y) * k / n); if (!n) at(q.x, q.y); live.lp = q;
		});
		if (!gone.length) return;
		page.ink = page.ink.filter(function (s) { return gone.indexOf(s) < 0; }); live.hit += gone.length;
		if (!band.ok || band.z !== ui.z || band.d !== dpr) { drawInkNow(); return; }
		gone.forEach(function (s) { bandPart(s._b, 2 + s.s); }); blitInk();
	}


	/* ---------- lasso selection ---------- */
	var sel = null;
	function selBox() {
		if (!sel) return null; var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, h = heights();
		page.ink.forEach(function (s) { if (sel.ink.indexOf(s.id) >= 0) { var b = N.strokeBox(s); x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h); } });
		page.blocks.forEach(function (b) { if (sel.blocks.indexOf(b.id) >= 0) { var r = N.blockBox(b, h[b.id] || 40); x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y); x1 = Math.max(x1, r.x + r.w); y1 = Math.max(y1, r.y + r.h); } });
		return isFinite(x0) ? { x: x0 - 6, y: y0 - 6, w: x1 - x0 + 12, h: y1 - y0 + 12 } : null;
	}
	function inSelBox(p) { var b = selBox(); return b && p.x >= b.x && p.y >= b.y && p.x <= b.x + b.w && p.y <= b.y + b.h; }
	/* resizing: a square on each corner of the selection box. Dragging one scales everything selected (the writing, its
	   line width, and boxes) about the opposite corner, keeping the shape. */
	function selCorners(b) { return [[b.x, b.y, b.x + b.w, b.y + b.h, "nwse-resize"], [b.x + b.w, b.y, b.x, b.y + b.h, "nesw-resize"], [b.x, b.y + b.h, b.x + b.w, b.y, "nesw-resize"], [b.x + b.w, b.y + b.h, b.x, b.y, "nwse-resize"]]; }
	function selHandle(p) {
		var b = selBox(); if (!b) return null; var r = 14 / ui.z, best = null, bd = Infinity;
		selCorners(b).forEach(function (c) { var d = Math.hypot(p.x - c[0], p.y - c[1]); if (d <= r && d < bd) { bd = d; best = { cx: c[0], cy: c[1], ax: c[2], ay: c[3], cur: c[4] }; } });
		var t = turnAt(b); if (!best && Math.hypot(p.x - t.x, p.y - t.y) <= 18 / ui.z) best = { turn: true, cx: b.x + b.w / 2, cy: b.y + b.h / 2, box: b, cur: "grab" };
		return best;
	}
	/* turning: the round handle under the box, or the quarter-turn buttons. Everything selected goes about the middle of the box */
	function turnAt(b) { return { x: b.x + b.w / 2, y: b.y + b.h + 26 / ui.z }; }
	function turnSel(o, cx, cy, deg) {
		page.ink.forEach(function (s) { var q = o.ink[s.id]; if (q) { s.p = N.turnPts(q.p, cx, cy, deg); s._b = null; } });
		page.blocks.forEach(function (b) {
			var q = o.blocks[b.id]; if (!q) return; var m = N.turnPts([q.x + q.w / 2, q.y + q.bh / 2, 0], cx, cy, deg); b.x = Math.round(m[0] - q.w / 2); b.y = Math.round(m[1] - q.bh / 2);
			b.r = N.turnSnap((q.r || 0) + deg, 1); if (!b.r) delete b.r; var el = blockEl(b.id); if (el) placeBlock(el, b);
		});
	}
	function turnDrag(l, q, shift) {
		if (!l.go && Math.hypot(q.x - l.p0.x, q.y - l.p0.y) < 3 / ui.z) return; l.go = true;   /* a tap on the handle turns nothing */
		/* counted from where the handle was taken, so it does not jump when it was not taken in its middle */
		var h = l.h, at = function (t) { return Math.atan2(t.y - h.cy, t.x - h.cx); }, d = N.turnSnap((at(q) - at(l.p0)) * 180 / Math.PI, shift ? 15 : 1); if (d === (l.deg || 0)) return;
		l.deg = d; l.moved = d !== 0; turnSel(l.o, h.cx, h.cy, d); drawInkNow();
	}
	function turnBy(deg) { var b = sel && selBox(); if (!b) return; lassoUsed(); snap(); turnSel(selOrig(), b.x + b.w / 2, b.y + b.h / 2, deg); layout(); drawInkNow(); placeSelbar(); touchPage(true); }
	function selOrig() {
		var hs = heights();
		var o = { ink: {}, blocks: {} };
		page.ink.forEach(function (s) { if (sel.ink.indexOf(s.id) >= 0) o.ink[s.id] = { p: s.p.slice(), s: s.s }; });
		page.blocks.forEach(function (b) { if (sel.blocks.indexOf(b.id) >= 0) o.blocks[b.id] = { x: b.x, y: b.y, w: b.w, h: b.h, fs: b.fs, r: b.r, bh: hs[b.id] || 40 }; });
		return o;
	}
	function scaleSel(l, q) {
		var h = l.h, vx = h.cx - h.ax, vy = h.cy - h.ay, d0 = Math.hypot(vx, vy) || 1;
		var k = Math.max(0.05, Math.min(20, ((q.x - h.ax) * vx + (q.y - h.ay) * vy) / (d0 * d0)));
		if (Math.abs(k - (l.k || 1)) < 0.002) return; l.k = k; l.moved = k !== 1;
		page.ink.forEach(function (s) {
			var o = l.o.ink[s.id]; if (!o) return;
			for (var i = 0; i < o.p.length; i += 3) { s.p[i] = h.ax + (o.p[i] - h.ax) * k; s.p[i + 1] = h.ay + (o.p[i + 1] - h.ay) * k; }
			s.s = Math.max(0.3, Math.min(80, Math.round(o.s * k * 100) / 100)); s._b = null;
		});
		page.blocks.forEach(function (b) {
			var o = l.o.blocks[b.id]; if (!o) return;
			b.x = Math.round(h.ax + (o.x - h.ax) * k); b.y = Math.round(h.ay + (o.y - h.ay) * k); b.w = Math.max(20, Math.round(o.w * k));
			if (o.h) b.h = Math.max(20, Math.round(o.h * k));
			var el = blockEl(b.id); if (!el) return;
			if (b.t === "text") { b.fs = Math.max(6, Math.min(200, Math.round((o.fs || 16) * k * 10) / 10)); var tx = el.querySelector(".nt-tx"); if (tx) tx.style.fontSize = b.fs + "px"; }
			placeBlock(el, b);
		});
		drawInkNow(); placeSelbar();
	}
	function paintSelBox() {
		var tl = live && live.tool === "turn" ? live : null, b = tl ? tl.h.box : selBox(); if (!b) return; ictx.save(); ictx.strokeStyle = "#6d3fc4"; ictx.lineWidth = 1.5 / ui.z;
		if (tl) { ictx.translate(tl.h.cx, tl.h.cy); ictx.rotate((tl.deg || 0) * Math.PI / 180); ictx.translate(-tl.h.cx, -tl.h.cy); }
		var t = turnAt(b), tr = 9 / ui.z; ictx.beginPath(); ictx.moveTo(t.x, b.y + b.h); ictx.lineTo(t.x, t.y - tr); ictx.stroke();
		ictx.beginPath(); ictx.arc(t.x, t.y, tr, 0, 7); ictx.fillStyle = "#6d3fc4"; ictx.fill();
		ictx.save(); ictx.strokeStyle = ictx.fillStyle = "#ffffff"; ictx.beginPath(); ictx.arc(t.x, t.y, tr * 0.5, -0.6, 4.1); ictx.stroke(); ictx.translate(t.x + tr * 0.5 * Math.cos(-0.6), t.y + tr * 0.5 * Math.sin(-0.6)); ictx.beginPath(); ictx.moveTo(-tr * 0.42, 0); ictx.lineTo(tr * 0.3, -tr * 0.42); ictx.lineTo(tr * 0.3, tr * 0.3); ictx.fill(); ictx.restore();
		ictx.setLineDash([5 / ui.z, 4 / ui.z]); ictx.strokeRect(b.x, b.y, b.w, b.h);
		if (tl) {   /* the angle, upright, in the middle */
			ictx.restore(); ictx.save(); var w = (tl.deg || 0) + "°"; ictx.font = "700 " + 15 / ui.z + "px system-ui, sans-serif"; ictx.textAlign = "center"; ictx.textBaseline = "middle"; var tw = ictx.measureText(w).width + 14 / ui.z, th = 24 / ui.z;
			ictx.fillStyle = "#6d3fc4"; ictx.fillRect(tl.h.cx - tw / 2, tl.h.cy - th / 2, tw, th); ictx.fillStyle = "#ffffff"; ictx.fillText(w, tl.h.cx, tl.h.cy); ictx.restore(); return;
		}
		var hs = 11 / ui.z; ictx.setLineDash([]); ictx.fillStyle = "#ffffff";
		selCorners(b).forEach(function (c) { ictx.fillRect(c[0] - hs / 2, c[1] - hs / 2, hs, hs); ictx.strokeRect(c[0] - hs / 2, c[1] - hs / 2, hs, hs); });
		ictx.restore();
	}
	function paintSel() {
		blocksEl.querySelectorAll(".nt-blk.is-sel").forEach(function (el) { el.classList.remove("is-sel"); });
		if (sel) sel.blocks.forEach(function (id) { var el = blockEl(id); if (el) el.classList.add("is-sel"); });
		$("nt-selbar").hidden = !sel; placeSelbar(); drawInk();
	}
	function placeSelbar() { var b = sel && selBox(), bar = $("nt-selbar"); if (!b) { bar.hidden = true; return; } bar.hidden = false; bar.style.left = Math.max(4, b.x * ui.z - scroll.scrollLeft) + "px"; bar.style.top = Math.max(4, b.y * ui.z - scroll.scrollTop - 40) + "px"; }
	function delSel() { if (!sel) return; snap(); page.ink = page.ink.filter(function (s) { return sel.ink.indexOf(s.id) < 0; }); sel.blocks.forEach(function (id) { removeBlock(id, true); }); sel = null; paintSel(); drawInkNow(); touchPage(true); }
	var clip = null;
	function copySel() { if (!sel) return; syncAllText(); clip = { ink: page.ink.filter(function (s) { return sel.ink.indexOf(s.id) >= 0; }), blocks: page.blocks.filter(function (b) { return sel.blocks.indexOf(b.id) >= 0; }) }; clip = JSON.parse(JSON.stringify(clip)); toast("Copied. " + N.keyText("Ctrl+V", keyMode()) + " pastes it."); }
	function pasteClip(dx) {
		if (!clip || !page) return false; snap(); var c = JSON.parse(JSON.stringify(clip)), ns = { ink: [], blocks: [] };
		c.ink.forEach(function (s) { s.id = N.uid(); for (var i = 0; i < s.p.length; i += 3) { s.p[i] += dx; s.p[i + 1] += dx; } page.ink.push(s); ns.ink.push(s.id); });
		c.blocks.forEach(function (b) { b.id = N.uid(); b.x += dx; b.y += dx; page.blocks.push(b); mountBlock(b); ns.blocks.push(b.id); });
		var bp = barrelPrev; setTool("lasso"); if (bp) barrelPrev = bp; else lassoUsed(); sel = ns; paintSel(); drawInkNow(); layout(); touchPage(true); return true;
	}
	$("nt-selbar").addEventListener("click", function (e) { var b = e.target.closest("[data-sel]"); if (!b) return; if (b.dataset.sel === "del") delSel(); else if (b.dataset.sel === "left" || b.dataset.sel === "right") turnBy(b.dataset.sel === "left" ? -90 : 90); else if (b.dataset.sel === "copy") copySel(); else if (b.dataset.sel === "dup") { copySel(); pasteClip(30); } });

	/* ---------- blocks ---------- */
	/* pasted text keeps only formatting that means something: the source page's ordinary text colour (GitHub's #1f2328, Word's black),
	   white backgrounds and body-size fonts are dropped, so pasted words look like the words you type next to them (and stay readable in
	   dark mode). Sizes / fonts picked in Notes carry data-fs / data-ff and are kept. */
	var colCv = null;
	function rgbOf(v) {
		if (!colCv) colCv = document.createElement("canvas").getContext("2d");
		colCv.fillStyle = "#010203"; colCv.fillStyle = v; var f = colCv.fillStyle; if (f === "#010203" && !/010203/.test(v)) return null;
		var m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(f); if (m) return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16), 1];
		m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/.exec(f); return m ? [+m[1], +m[2], +m[3], m[4] == null ? 1 : +m[4]] : null;
	}
	function pxOf(v) {
		var m = /^([\d.]+)(px|pt|em|rem|%)?$/i.exec(String(v).trim()); if (!m) return ({ medium: 16, small: 13, large: 18, "x-small": 10, "x-large": 24, "xx-large": 32, "xx-small": 9, "xxx-large": 48 })[String(v).trim().toLowerCase()] || null;
		var n = +m[1], u = (m[2] || "px").toLowerCase(); return u === "pt" ? n * 4 / 3 : u === "em" || u === "rem" ? n * 16 : u === "%" ? n * 0.16 : n;
	}
	function keepStyle(k, v, own) {
		v = String(v).trim().toLowerCase();
		if (/^(inherit|initial|unset|normal|none|400|transparent)$/.test(v) && k !== "text-align") return false;
		if (k === "font-family") return !!(own && own.ff);
		if (k === "font-size") { if (own && own.fs) return true; var px = pxOf(v); return !(px && px >= 12.5 && px <= 19.5); }
		if (k === "color" || k === "background-color") {
			var c = rgbOf(v); if (!c) return true; if (c[3] < 0.1) return false;
			var mx = Math.max(c[0], c[1], c[2]), mn = Math.min(c[0], c[1], c[2]), grey = mx - mn <= 40;
			if (k === "color") return !(grey && (mx < 115 || mn > 215));
			return !(grey && (mn > 225 || mx < 70));
		}
		return true;
	}
	/* the same clean-up for text already in a note (pasted before this existed) */
	function cleanStyles(tx) {
		var changed = false, on = document.activeElement === tx;   // being typed in: only the colours go, the tags stay, so the cursor does not move
		/* Chrome writes <font color="#333333"> by itself when lines are joined or a blank line is started: an ordinary text colour of one look
		   that can't be read in the other. A real colour becomes a normal style */
		tx.querySelectorAll("font[color]").forEach(function (el) {
			var v = el.getAttribute("color"); el.removeAttribute("color"); changed = true; if (keepStyle("color", v, null)) el.style.color = v;
			if (!on && !el.attributes.length) { while (el.firstChild) el.parentNode.insertBefore(el.firstChild, el); el.remove(); }
		});
		tx.querySelectorAll("[style]").forEach(function (el) {
			var own = { fs: el.getAttribute("data-fs"), ff: el.getAttribute("data-ff") || (el.style.fontFamily ? 1 : null) };
			["color", "background-color", "font-size"].forEach(function (k) { var v = el.style.getPropertyValue(k); if (v && !keepStyle(k, v, own)) { el.style.removeProperty(k); changed = true; } });
			if (!el.getAttribute("style")) { el.removeAttribute("style"); if (!on && el.tagName === "SPAN" && !el.attributes.length) { while (el.firstChild) el.parentNode.insertBefore(el.firstChild, el); el.remove(); } }
		});
		return changed;
	}
	function sanitize(html) {
		var doc = new DOMParser().parseFromString("<div>" + html + "</div>", "text/html"), out = document.createElement("div");
		var OK = { B: 1, STRONG: 1, I: 1, EM: 1, U: 1, S: 1, STRIKE: 1, A: 1, UL: 1, OL: 1, LI: 1, P: 1, DIV: 1, BR: 1, H1: 1, H2: 1, H3: 1, H4: 1, SPAN: 1, FONT: 1, SUB: 1, SUP: 1, CODE: 1, PRE: 1, BLOCKQUOTE: 1, TABLE: 1, TBODY: 1, THEAD: 1, TR: 1, TD: 1, TH: 1, IMG: 1, HR: 1 };
		var STY = /^(color|background-color|font-weight|font-style|text-decoration|text-decoration-line|font-size|font-family|text-align|margin-left)$/;
		function walk(src, dst) {
			src.childNodes.forEach(function (n) {
				if (n.nodeType === 3) { dst.appendChild(document.createTextNode(n.nodeValue)); return; }
				if (n.nodeType !== 1) return;
				var tag = n.tagName;
				if (/^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|TITLE|META|LINK|SVG|MATH|NOSCRIPT|TEMPLATE|BUTTON|INPUT|SELECT|TEXTAREA|FORM)$/.test(tag)) return;
				if (tag === "SPAN" && n.getAttribute("data-tex")) { var eq = document.createElement("span"); eq.className = "nt-eq"; eq.setAttribute("contenteditable", "false"); eq.setAttribute("data-tex", n.getAttribute("data-tex").slice(0, 5000)); eq.textContent = eq.getAttribute("data-tex"); dst.appendChild(eq); return; }
				if (!OK[tag]) { walk(n, dst); return; }
				var el = document.createElement(tag === "FONT" ? "span" : tag === "STRIKE" ? "s" : tag.toLowerCase());
				if (tag === "A") { var h = n.getAttribute("href") || ""; if (/^#[\w-]{1,80}$/.test(h)) el.setAttribute("href", h); else if (/^(https?:|mailto:)/i.test(h)) { el.setAttribute("href", h); el.setAttribute("target", "_blank"); el.setAttribute("rel", "noopener"); } }
				if (tag === "IMG") { var s = n.getAttribute("src") || ""; if (!/^(data:image\/|blob:|https:)/i.test(s)) return; el.setAttribute("src", s); ["data-key", "data-okey", "data-ekey"].forEach(function (a) { var k = n.getAttribute(a); if (k) el.setAttribute(a, k); }); if (n.getAttribute("width")) el.setAttribute("width", n.getAttribute("width")); }
				var nid = n.getAttribute("id"); if (nid && /^t-[\w-]{1,80}$/.test(nid)) el.setAttribute("id", nid);
				if (tag === "FONT" && n.getAttribute("color")) el.style.color = n.getAttribute("color");
				if ((tag === "TD" || tag === "TH") && n.getAttribute("colspan")) el.setAttribute("colspan", n.getAttribute("colspan"));
				var own = { fs: n.getAttribute("data-fs"), ff: n.getAttribute("data-ff") };
				if (own.fs) el.setAttribute("data-fs", "1"); if (own.ff) el.setAttribute("data-ff", "1");
				var st = n.getAttribute("style"); if (st) st.split(";").forEach(function (d) { var i = d.indexOf(":"); if (i < 0) return; var k = d.slice(0, i).trim().toLowerCase(), v = d.slice(i + 1).trim(); if (STY.test(k) && !/url\(|expression/i.test(v) && keepStyle(k, v, own)) el.style.setProperty(k, v); });
				walk(n, el); dst.appendChild(el);
			});
		}
		walk(doc.body.firstChild || doc.body, out);
		return out.innerHTML;
	}
	function textBlock(id) { return N.find(page.blocks, id); }
	function syncText(el) { var b = page && textBlock(el.dataset.id), tx = el.querySelector(".nt-tx"), h = tx && N.cleanHtml(tx.innerHTML); if (b && tx && b.html !== h) { b.html = h; return true; } return false; }
	function syncAllText() { if (!page) return; var any = false; blocksEl.querySelectorAll(".nt-t-text").forEach(function (el) { if (syncText(el)) any = true; }); if (any) { page.u = Math.max(now(), page.u + 1); var m = N.find(L.pages, page.id); if (m) { m.u = page.u; dirtyLib = true; } } }
	function newTextAt(p) {
		snap(); var x = Math.max(4, p.x - 6), room = (scroll.scrollLeft + scroll.clientWidth) / ui.z - x - 24, b = { id: N.uid(), t: "text", x: x, y: Math.max(4, p.y - 12), w: Math.round(Math.max(220, Math.min(600, room))), html: "" };
		page.blocks.push(b); var el = mountBlock(b); var tx = el.querySelector(".nt-tx"); tx.focus(); return el;
	}
	function addBlock(b, focus) { var mw = stage.clientWidth / ui.z - 32; if (focus && b.w > mw && mw > 180) { if (b.h) b.h = Math.round(b.h * mw / b.w); b.w = Math.round(mw); b.x = scroll.scrollLeft / ui.z + 12; } snap(); b.id = b.id || N.uid(); page.blocks.push(b); var el = mountBlock(b); layout(); touchPage(true); if (focus) el.scrollIntoView({ block: "nearest", inline: "nearest" }); return el; }
	function removeBlock(id, noSnap) { if (!noSnap) snap(); page.blocks = page.blocks.filter(function (b) { return b.id !== id; }); var el = blockEl(id); if (el) el.remove(); if (!noSnap) touchPage(true); }
	/* the spot for a new box: under the last thing touched, else the top-left of what is on screen */
	var lastSpot = null;
	function spot(w) {
		if (lastSpot) { var s = lastSpot; lastSpot = { x: s.x, y: s.y + 40 }; return s; }
		/* below whatever starts in the visible part of the page, so nothing lands on top of existing notes */
		var x = scroll.scrollLeft / ui.z + 48, top = Math.max(110, scroll.scrollTop / ui.z + 60), bot = scroll.scrollTop / ui.z + stage.clientHeight / ui.z, y = top, h = heights();
		if (page) {
			page.blocks.forEach(function (b) { if (b.y < bot && b.y + (h[b.id] || b.h || 40) > top - 40) y = Math.max(y, b.y + (h[b.id] || b.h || 40) + 16); });
			page.ink.forEach(function (k) { var r = N.strokeBox(k); if (r.y < bot && r.y + r.h > top - 40 && r.x < x + 700) y = Math.max(y, r.y + r.h + 16); });
		}
		return { x: x, y: Math.round(y), w: w };
	}
	blocksEl.addEventListener("focusin", function (e) { var el = e.target.closest(".nt-blk"); if (el) { el.classList.add("is-focus"); if (el.querySelector(".nt-tx") === e.target && !el.__snapped) { el.__snapped = 1; snap(); } } });
	blocksEl.addEventListener("focusout", function (e) {
		if (redrawing) return;
		var el = e.target.closest(".nt-blk"); if (!el) return; el.classList.remove("is-focus"); el.__snapped = 0;
		var tx = el.querySelector(".nt-tx"); if (!tx) return;
		var spot = txSpot && txSpot.tx === tx ? rangeSpot(txSpot.r, tx) : null;
		stripZw(tx); cleanStyles(tx); linkify(tx); tx.querySelectorAll("a[data-al]").forEach(trimLink); if (spot) spotRange(spot);
		if (!tx.textContent.trim() && !tx.querySelector("img,hr,table")) { var id = el.dataset.id; setTimeout(function gone() { if (SY && SY.busy()) { setTimeout(gone, 400); return; }   /* searching a symbol for this box */
			if (document.activeElement !== tx && el.isConnected && !tx.textContent.trim() && !tx.querySelector("img,hr,table")) { page.blocks = page.blocks.filter(function (b) { return b.id !== id; }); el.remove(); dropSnap(); touchPage(true); } }, 150); return; }
		if (syncText(el)) touchPage(true);
	});
	/* typing "- ", "* " or "1. " at the start of a line makes a bulleted / numbered list (also "- words" + Enter);
	   Tab / Shift+Tab move a list item in / out; Enter on an empty item ends the list (the device does that). */
	var SY = null;
	/* leaving a box tidies it (typed addresses become links, empty spans go), and a range kept for a window that is open meanwhile then jumps to the
	   start of the line. So its two ends are kept as "this line, after so many letters"; spotRange puts the range right again, if it moved */
	function rangeSpot(rg, tx) {
		function at(n, o) {
			var b = n.nodeType === 1 ? n : n.parentNode; while (b !== tx && !BLOCKS.test(b.nodeName)) b = b.parentNode;
			var r = document.createRange(); r.selectNodeContents(b); r.setEnd(n, o); return { b: b, n: r.toString().replace(/\u200B/g, "").length };
		}
		return { r: rg, tx: tx, at: at, a: at(rg.startContainer, rg.startOffset), z: at(rg.endContainer, rg.endOffset) };
	}
	function spotRange(k) {
		var rg = k.r; if (!k.tx.isConnected) return rg;
		function find(p, first) {
			var w = document.createTreeWalker(p.b, NodeFilter.SHOW_TEXT), n, left = p.n, last = null;
			while ((n = w.nextNode())) { last = n; if (left < n.nodeValue.length || !first && left === n.nodeValue.length) return [n, left]; left -= n.nodeValue.length; }
			return last ? [last, last.nodeValue.length] : [p.b, 0];
		}
		function moved(n, o, p) { if (!k.tx.contains(n)) return true; var q = k.at(n, o); return q.b !== p.b || q.n !== p.n; }
		var one = rg.collapsed && k.a.b === k.z.b && k.a.n === k.z.n, ms = moved(rg.startContainer, rg.startOffset, k.a), me = moved(rg.endContainer, rg.endOffset, k.z);
		if (!ms && !me || !k.tx.contains(k.a.b) || !k.tx.contains(k.z.b)) return rg;
		var e = find(k.z, false), b = one ? e : find(k.a, true); rg.setStart(b[0], b[1]); rg.setEnd(e[0], e[1]); return rg;
	}
	function caretRange() { var sl = getSelection(); return sl.rangeCount ? sl.getRangeAt(0) : null; }
	function inList(node, tx) { for (var n = node; n && n !== tx; n = n.parentNode) if (n.nodeName === "LI") return n; return null; }
	var BLOCKS = /^(DIV|P|LI|H1|H2|H3|H4|PRE|BLOCKQUOTE|UL|OL|TD|TH)$/;
	/* the text of the line from its start to the caret, and the point where the line starts */
	function lineStart(tx, r) {
		var node = r.startContainer, off = r.startOffset, txt = "";
		if (node.nodeType === 1) { if (off > 0 && node.childNodes[off - 1]) { node = node.childNodes[off - 1]; off = node.nodeType === 3 ? node.nodeValue.length : 0; if (node.nodeType !== 3) return null; } else return { text: "", node: r.startContainer, off: 0 }; }
		txt = node.nodeValue.slice(0, off); var sNode = node, sOff = 0;
		for (var n = node; ;) {
			var prev = n.previousSibling;
			while (!prev && n.parentNode && n.parentNode !== tx && !BLOCKS.test(n.parentNode.nodeName)) { n = n.parentNode; prev = n.previousSibling; }
			if (!prev || prev.nodeName === "BR" || (prev.nodeType === 1 && BLOCKS.test(prev.nodeName))) break;
			txt = (prev.textContent || "") + txt; if (prev.nodeType === 3) { sNode = prev; sOff = 0; } else { var w = document.createTreeWalker(prev, NodeFilter.SHOW_TEXT), f = w.nextNode(); if (f) { sNode = f; sOff = 0; } }
			n = prev;
		}
		return { text: txt, node: sNode, off: sOff };
	}
	var MARK = /^\s*([-*•]|(\d{1,3})[.)])$/;
	function makeList(tx, r, ls, m, keepEnter) {
		var rr = document.createRange(); rr.setStart(ls.node, ls.off); rr.setEnd(r.startContainer, r.startOffset);
		var sl = getSelection(); sl.removeAllRanges(); sl.addRange(rr);
		if (!rr.collapsed) document.execCommand("delete");
		var num = !!m[2]; document.execCommand(num ? "insertOrderedList" : "insertUnorderedList");
		if (num && +m[2] > 1) { var c = caretRange(), li = c && inList(c.startContainer, tx), ol = li && li.parentNode; if (ol && ol.nodeName === "OL") ol.setAttribute("start", m[2]); }
		return true;
	}
	/* ---------- auto-calculate: "4*5+sqrt(9) =" then a space (or Enter) types the answer, like OneNote ---------- */
	var lastCalc = null;
	function nb(t) { return t.replace(/\u00a0/g, " "); }   /* the device turns a typed trailing space into a no-break space */
	function calcOn() { return ui.calc !== false && typeof MC !== "undefined" && MC.evaluate; }
	function tryCalc(tx, r, key) {
		var ls = lineStart(tx, r); if (!ls) return false;
		var line = ls.text; if (key === " " && !/=$/.test(line)) return false;
		var res = N.autoCalc(line, MC.evaluate, MC.fmt); if (!res) return false;
		var ins = N.calcInsert(line, res.text) + (key === " " ? " " : "");
		document.execCommand("insertText", false, ins);
		var c = caretRange(), node = c && c.startContainer, end = c && c.startOffset;
		lastCalc = null;
		if (node && node.nodeType === 3 && end >= ins.length && nb(node.nodeValue.slice(end - ins.length, end)) === ins) lastCalc = { tx: tx, node: node, start: end - ins.length, end: end, ins: ins, typed: key === " " ? " " : "" };
		ui.calcN = (ui.calcN || 0) + 1; saveUi();
		if (ui.calcN <= 5) {
			toast(res.expr + " = " + res.text + (ui.calcN === 1 ? " · Worked out for you (turn it off in View)" : ""), undoCalc);
			var t = $("nt-toast"); if (t) { var a = document.createElement("a"); a.href = "/calculator?q=" + encodeURIComponent(res.expr); a.target = "_blank"; a.rel = "noopener"; a.textContent = "Calculator ↗"; a.style.marginLeft = ".6em"; t.appendChild(a); }
		}
		return true;
	}
	function undoCalc() {
		var lc = lastCalc; lastCalc = null; if (!lc || !lc.node.isConnected || nb(lc.node.nodeValue.slice(lc.start, lc.end)) !== lc.ins) return false;
		lc.tx.focus(); var rr = document.createRange(); rr.setStart(lc.node, lc.start); rr.setEnd(lc.node, lc.end);
		var sl = getSelection(); sl.removeAllRanges(); sl.addRange(rr);
		if (lc.typed) document.execCommand("insertText", false, lc.typed); else document.execCommand("delete");
		return true;
	}
	blocksEl.addEventListener("keydown", function (e) {
		var tx = e.target.closest && e.target.closest(".nt-tx"); if (!tx || e.isComposing) return;
		if (lastCalc && (e.ctrlKey || e.metaKey) && !e.shiftKey && (e.key === "z" || e.key === "Z")) { if (undoCalc()) { e.preventDefault(); e.stopPropagation(); return; } }
		if (!/^(Shift|Control|Alt|Meta)$/.test(e.key)) lastCalc = null;
		if (e.shiftKey && e.altKey && !e.ctrlKey && !e.metaKey && (e.code === "Equal" || e.code === "Minus" || e.code === "NumpadSubtract" || e.code === "NumpadAdd")) { e.preventDefault(); scriptText(/Equal|Add/.test(e.code) ? "superscript" : "subscript"); return; }
		if (e.ctrlKey || e.metaKey || e.altKey) return;
		if ((e.key === " " || (e.key === "Enter" && !e.shiftKey)) && calcOn()) {
			var rc = caretRange();
			if (rc && rc.collapsed && tx.contains(rc.startContainer) && tryCalc(tx, rc, e.key)) { if (e.key === " ") { e.preventDefault(); return; } }
		}
		var r = caretRange(); if (!r || !tx.contains(r.startContainer)) return;
		var li = inList(r.startContainer, tx);
		if (e.key === "Tab") { e.preventDefault(); indentText(e.shiftKey); return; }
		if (li || !r.collapsed) return;
		if (e.key === " ") {
			var ls = lineStart(tx, r), m = ls && MARK.exec(ls.text); if (!m) return;
			e.preventDefault(); makeList(tx, r, ls, m);
		} else if (e.key === "Enter" && !e.shiftKey) {
			var ls2 = lineStart(tx, r); if (!ls2) return;
			var m2 = /^\s*([-*•]|(\d{1,3})[.)])\s+(\S[\s\S]*)$/.exec(ls2.text); if (!m2) return;
			e.preventDefault();
			var mk = /^\s*([-*•]|\d{1,3}[.)])\s+/.exec(ls2.text)[0].length, n2 = ls2.node, o2 = ls2.off;
			/* remove only the marker, keep the words */
			var w = document.createTreeWalker(tx, NodeFilter.SHOW_TEXT); w.currentNode = n2; var rest = mk, cn = n2, co = o2;
			while (cn && rest > 0) { var avail = cn.nodeValue.length - co; if (avail >= rest) { co += rest; rest = 0; break; } rest -= avail; cn = w.nextNode(); co = 0; }
			var dr = document.createRange(); dr.setStart(n2, o2); dr.setEnd(cn || n2, co); var sl = getSelection(); sl.removeAllRanges(); sl.addRange(dr); document.execCommand("delete");
			document.execCommand(m2[2] ? "insertOrderedList" : "insertUnorderedList");
			var c2 = caretRange(), li2 = c2 && inList(c2.startContainer, tx);
			if (m2[2] && +m2[2] > 1 && li2 && li2.parentNode.nodeName === "OL") li2.parentNode.setAttribute("start", m2[2]);
			if (li2) { var end = document.createRange(); end.selectNodeContents(li2); end.collapse(false); sl.removeAllRanges(); sl.addRange(end); }
			document.execCommand("insertParagraph");
		}
	});
	/* ---------- handwriting and pictures move with the text (View menu, on unless turned off) ----------
	   cap = the box being typed in just before a change: its height and the lines the selection starts / ends on. After the change the
	   difference in height goes to everything written below that line (N.followMoves decides what). */
	var cap = null;
	function edgeOf(tx, r, end) {
		var c = document.createRange(), n = end ? r.endContainer : r.startContainer, o = end ? r.endOffset : r.startOffset; c.setStart(n, o); c.collapse(true);
		var q = c.getClientRects()[0], at0 = false;
		if (!q || !q.height) { var k = n.nodeType === 1 ? n.childNodes[o] || n.childNodes[o - 1] : n.parentNode; if (k && k.nodeType === 3) k = k.parentNode; if (!k || k === tx) k = n.nodeType === 1 && n !== tx ? n : k || tx; q = k.getBoundingClientRect(); }
		var ls = lineStart(tx, c); at0 = !!ls && ls.text.replace(/\u200B/g, "") === "";
		var t = pg.getBoundingClientRect().top; return { top: (q.top - t) / ui.z, bot: (q.bottom - t) / ui.z, at0: at0 };
	}
	function capText(tx) {
		if (ui.follow === false || !tx) { cap = null; return; }
		var r = caretRange(), el = tx.closest(".nt-blk"), tb = el && N.find(page.blocks, el.dataset.id); if (!el || tb && tb.r || !r || !tx.contains(r.startContainer) || !tx.contains(r.endContainer)) { cap = null; return; }
		try { var a = edgeOf(tx, r, false), b = r.collapsed ? a : edgeOf(tx, r, true); cap = { tx: tx, id: el.dataset.id, h: el.offsetHeight, a: a, b: b }; } catch (e) { cap = null; }
	}
	function shiftBy(mv) {
		if (!mv.n) return;
		page.ink.forEach(function (s) { var d = mv.ink[s.id]; if (d) { for (var i = 1; i < s.p.length; i += 3) s.p[i] += d; s._b = null; } });
		page.blocks.forEach(function (b) { var d = mv.blocks[b.id]; if (d) { b.y = Math.max(0, b.y + d); var el = blockEl(b.id); if (el) placeBlock(el, b); } });
		layout(); drawInkNow(); placeSelbar(); touchPage(true);
	}
	function followText(tx, type) {
		if (ui.follow === false || !cap || cap.tx !== tx || !page) { capText(tx); return; }
		var el = tx.closest(".nt-blk"), d = el.offsetHeight - cap.h, c = cap;
		if (d) {
			var hs = heights(), thr = c.b.at0 ? c.b.top : c.b.bot, from = thr, r = caretRange(); hs[c.id] = c.h;
			if (d < 0 || /^history/.test(type || "")) {
				var n = r && tx.contains(r.startContainer) ? edgeOf(tx, r, false) : c.a; from = Math.min(thr, n.bot);
				if (d > 0) thr = from;   // undo of a deletion: the text came back above the cursor
			}
			shiftBy(N.followMoves(page, hs, c.id, thr, from, d));
		}
		capText(tx);
	}
	blocksEl.addEventListener("beforeinput", function (e) { var tx = e.target.closest && e.target.closest(".nt-tx"); if (tx && !e.isComposing) capText(tx); }, true);
	blocksEl.addEventListener("keydown", function (e) { var tx = e.target.closest && e.target.closest(".nt-tx"); if (tx) capText(tx); }, true);
	root.addEventListener("pointerdown", function (e) { if (e.target.closest("#nt-fmt, .nt-ctx, .nt-menu")) { var r = caretRange(), n = r && r.startContainer, tx = n && (n.nodeType === 1 ? n : n.parentNode).closest(".nt-tx"); if (tx) capText(tx); } }, true);
	blocksEl.addEventListener("paste", function (e) { var tx = e.target.closest && e.target.closest(".nt-tx"); if (tx) capText(tx); }, true);
	blocksEl.addEventListener("input", function (e) { var tx = e.target.closest(".nt-tx"); if (tx) { if (e.inputType) tx.__typed = 1; followText(tx, e.inputType); } if (e.inputType && redo.length && !/^history/.test(e.inputType)) { redo = []; histUi(); } });
	/* a box made wider or narrower: its lines wrap anew, so what is written goes with the line it sits on. The lines (the box's paragraphs)
	   before the change; at the end each group moves by as much as the nearest line above it did */
	function linesOf(tx) { var out = [], t = pg.getBoundingClientRect().top; tx.querySelectorAll("div,p,li,h1,h2,h3,h4,pre,br,tr").forEach(function (n) { var q = n.getBoundingClientRect(); out.push({ n: n, y: (q.top - t) / ui.z }); }); out.push({ n: tx, y: (tx.getBoundingClientRect().top - t) / ui.z }); return out; }
	function followWidth(el, lines, h0) {
		if (ui.follow === false || !lines) return; var tx = el.querySelector(".nt-tx"), id = el.dataset.id, t = pg.getBoundingClientRect().top, hs = heights(), was = el.offsetHeight; hs[id] = h0;
		var now2 = lines.filter(function (l) { return l.n.isConnected; }).map(function (l) { return { y: l.y, d: (l.n.getBoundingClientRect().top - t) / ui.z - l.y }; }).sort(function (a, b) { return a.y - b.y; });
		now2.push({ y: now2.length ? Math.max(now2[now2.length - 1].y + 1, (page.blocks.filter(function (b) { return b.id === id; })[0] || { y: 0 }).y + h0) : 0, d: was - h0 }); void tx;
		var all = { ink: {}, blocks: {}, n: 0 };
		/* one call per line: the later (lower) line's answer replaces the earlier one for everything under it */
		var last = 0; now2.forEach(function (l) { if (Math.abs(l.d - last) < 0.5) return; last = l.d; var m = N.followMoves(page, hs, id, l.y, l.y, l.d || 1e-9); ["ink", "blocks"].forEach(function (k) { Object.keys(m[k]).forEach(function (i) { all[k][i] = m[k][i]; }); }); all.n++; });
		shiftBy(all);
	}
	/* a change made to a text by this script (a link's menu, an equation): k = keepInk(tx) before it, k() after it */
	function keepInk(tx) { var el = tx && tx.closest(".nt-blk"), b = el && N.find(page.blocks, el.dataset.id); if (!b || b.r || ui.follow === false) return function () {}; var ls = linesOf(tx), h = el.offsetHeight; return function () { if (el.isConnected && el.offsetHeight !== h) { followWidth(el, ls, h); layout(); } if (cap && cap.tx === tx) capText(tx); }; }
	/* Cut, Paste ... from a menu come without a key: the box is measured whenever the cursor goes somewhere */
	document.addEventListener("selectionchange", function () { var a = editing(), r = a && caretRange(); if (r && a.contains(r.startContainer)) capText(a); });
	var txTimer = 0;
	blocksEl.addEventListener("input", function (e) { var el = e.target.closest(".nt-t-text"); if (!el) return; clearTimeout(txTimer); txTimer = setTimeout(function () { if (syncText(el)) { touchPage(true); layout(); } }, 500); });
	blocksEl.addEventListener("paste", function (e) {
		var tx = e.target.closest(".nt-tx"); if (!tx) return;
		var cd = e.clipboardData, files = cd && Array.prototype.filter.call(cd.files || [], function (f) { return /^image\//.test(f.type); });
		if (files && files.length) { e.preventDefault(); picsIn(tx, files); return; }
		var h = cd && cd.getData("text/html"); if (h) { e.preventDefault(); document.execCommand("insertHTML", false, sanitize(h.replace(/^[\s\S]*<!--StartFragment-->|<!--EndFragment-->[\s\S]*$/g, ""))); fixInline(tx); drawEqs(tx, true); }
	});
	/* a picture pasted while typing goes in the text, at the cursor, as wide as the text box at most (it can be taken out again: right-click it) */
	function picsIn(tx, files, at) {
		var el = tx.closest(".nt-blk"), id = el.dataset.id, r0 = at || caretRange(), keep = r0 && tx.contains(r0.startContainer) ? r0.cloneRange() : null;
		Promise.all(files.map(function (f) { return Promise.all([addBlob(f), imgSize(f)]).then(function (x) { return { key: x[0], w: x[1].w, h: x[1].h, name: f.name || "picture" }; }); })).then(function (list) {
			if (!tx.isConnected) { var b = page && textBlock(id); if (b) { toast("The page changed while the picture was pasted. Paste it again."); } return; }
			snap(); var here = caretRange();   // typing went on while the picture was read: it goes where the cursor is now
			if (at || document.activeElement !== tx || !here || !tx.contains(here.startContainer)) { tx.focus(); if (keep && tx.contains(keep.startContainer)) { var sl = getSelection(); sl.removeAllRanges(); sl.addRange(keep); } }
			var cs = getComputedStyle(tx), room = Math.max(60, tx.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)); capText(tx);
			document.execCommand("insertHTML", false, list.map(function (p) { var w = Math.min(p.w, Math.floor(room), 720); return '<img data-key="' + p.key + '" src="' + urls[p.key] + '" width="' + w + '" height="' + Math.round(w * p.h / p.w) + '" alt="' + esc(p.name) + '">'; }).join(" "));
			fixInline(tx); syncText(el); layout(); touchPage(true);
		}, function (e) { toast("The picture could not be pasted: " + (e && e.message || e)); });
	}
	/* Insert > Picture takes the cursor away (menu, file window): where it was in a text box, until something else on the page is clicked */
	var txSpot = null;
	document.addEventListener("selectionchange", function () { var a = editing(), r = a && caretRange(); if (r && a.contains(r.startContainer)) txSpot = { tx: a, r: r.cloneRange() }; });
	document.addEventListener("pointerdown", function (e) { if (txSpot && !e.target.closest(".nt-tx, #nt-insbtn, #nt-insmenu, #nt-mathp, .mcs")) txSpot = null; }, true);
	function linkify(tx) {
		var w = document.createTreeWalker(tx, NodeFilter.SHOW_TEXT), list = [], n;
		while ((n = w.nextNode())) if (!n.parentNode.closest("a") && /https?:\/\/[^\s<]+/.test(n.nodeValue)) list.push(n);
		list.forEach(function (t) {
			var frag = document.createDocumentFragment(), s = t.nodeValue, re = /https?:\/\/[^\s<]+[^\s<.,;:!?)"'\]]/g, last = 0, m;
			while ((m = re.exec(s))) { frag.appendChild(document.createTextNode(s.slice(last, m.index))); var a = document.createElement("a"); a.href = m[0]; a.target = "_blank"; a.rel = "noopener"; a.setAttribute("data-al", "1"); a.textContent = m[0]; frag.appendChild(a); last = m.index + m[0].length; }
			frag.appendChild(document.createTextNode(s.slice(last))); t.parentNode.replaceChild(frag, t);
		});
	}
	/* links made from a typed address (data-al, or any link whose text is its address) keep growing while you go on typing the address
	   right after them (https://mes.fm then /partialderivatives), and an address becomes a link as soon as a space follows it */
	var URLCH = /^[^\s<>"]+/, TAILP = /[.,;:!?)"'\]]+$/;
	/* once its text is no address any more (words typed in its place) it is an ordinary link: typing in it changes the words, never where the link ends */
	function isAuto(a) {
		if (a.hasAttribute("data-al")) { if (/^(https?:\/\/\S*|https?(:\/?)?|h|ht|htt)(\s|$)/i.test(a.textContent.replace(/\u200B/g, ""))) return true; a.removeAttribute("data-al"); return false; }
		 var h = a.getAttribute("href") || ""; if (h && h === a.textContent) { a.setAttribute("data-al", "1"); return true; } return false; }
	function setCaret(node, off) { var r = document.createRange(); r.setStart(node, off); r.collapse(true); var sl = getSelection(); sl.removeAllRanges(); sl.addRange(r); }
	function linkHref(a) { var t = a.textContent.replace(/\u200B/g, ""); if (/^https?:\/\/\S+$/.test(t)) a.setAttribute("href", t.replace(TAILP, "") || t); }
	function trimLink(a) {
		if (!a.isConnected || !isAuto(a)) return; var t = a.textContent, m = TAILP.exec(t); if (!m || m[0].length >= t.length) return;
		var last = a.lastChild; if (!last || last.nodeType !== 3 || last.nodeValue.length < m[0].length) return;
		last.deleteData(last.nodeValue.length - m[0].length, m[0].length); a.parentNode.insertBefore(document.createTextNode(m[0]), a.nextSibling); linkHref(a);
	}
	blocksEl.addEventListener("input", function (e) {
		var tx = e.target.closest && e.target.closest(".nt-tx"); if (!tx || /^(format|history)/.test(e.inputType || "")) return;
		var sl = getSelection(); if (!sl.rangeCount) return; var r = sl.getRangeAt(0); if (!r.collapsed || !tx.contains(r.startContainer)) return;
		var n = r.startContainer, off = r.startOffset, inA = (n.nodeType === 1 ? n : n.parentNode).closest("a");
		if (inA && tx.contains(inA)) {
			if (!isAuto(inA)) return;
			var t = inA.textContent, sp = /\s/.exec(t);
			if (sp && off < n.nodeValue.length && n.parentNode === inA) { inA.removeAttribute("data-al"); return; }   // a space in the middle: it is being made into words
			if (sp && n.nodeType === 3 && n.parentNode === inA && inA.childNodes.length === 1) {   // a space typed inside the end of the link: the link stops there
				var tail = n.nodeValue.slice(sp.index); n.deleteData(sp.index, tail.length); var tn = document.createTextNode(tail); inA.parentNode.insertBefore(tn, inA.nextSibling);
				setCaret(tn, Math.max(0, Math.min(tail.length, off - sp.index))); linkHref(inA); trimLink(inA); return;
			}
			linkHref(inA); return;
		}
		if (n.nodeType !== 3) return;
		var prev = n.previousSibling;
		if (prev && prev.nodeType === 1 && prev.tagName === "A" && isAuto(prev) && !/\s$/.test(prev.textContent)) {
			var run = URLCH.exec(n.nodeValue.replace(/\u200B/g, "")), dl = (e.data || "").length;
			if (!run && /^\s/.test(n.nodeValue)) { trimLink(prev); return; }   // a space after the address ends it (a full stop before the space stays outside)
			if (!run || off < 1 || (off > run[0].length && off - dl > 0)) return;
			n.deleteData(0, run[0].length); var lt = prev.lastChild;
			if (lt && lt.nodeType === 3) lt.appendData(run[0]); else { lt = document.createTextNode(run[0]); prev.appendChild(lt); }
			if (off <= run[0].length) setCaret(lt, lt.nodeValue.length - (run[0].length - off)); else setCaret(n, off - run[0].length);
			linkHref(prev); if (!n.nodeValue) { var nx2 = prev.nextSibling; n.remove(); if (off > run[0].length && nx2) setCaret(nx2, 0); } return;
		}
		if (e.inputType === "insertText" && e.data && /\s/.test(e.data) && !(n.parentNode.closest && n.parentNode.closest("a"))) {
			var before = n.nodeValue.slice(0, off), m = /(https?:\/\/[^\s<>"]+)\s$/.exec(before); if (!m) return;
			var url = m[1].replace(TAILP, ""); if (url.length < 10) return;
			var st = off - 1 - m[1].length, rg = document.createRange(); rg.setStart(n, st); rg.setEnd(n, st + url.length);
			var a = document.createElement("a"); a.href = url; a.target = "_blank"; a.rel = "noopener"; a.setAttribute("data-al", "1"); rg.surroundContents(a);
			var nx = a.nextSibling; if (nx && nx.nodeType === 3) setCaret(nx, m[1].length - url.length + 1);
		}
	});
	var wasFocused = null, linkAt = 0;
	function openLink(a) { if (now() - linkAt < 700) return; linkAt = now(); window.open(a.href, "_blank", "noopener"); }   // a double-click whose first click opened it already opens it once
	blocksEl.addEventListener("pointerdown", function (e) { wasFocused = document.activeElement; var el = e.target.closest(".nt-blk"); if (el) { var b = N.find(page.blocks, el.dataset.id); if (b) lastSpot = { x: b.x, y: b.y + el.offsetHeight + 16 }; } }, true);
	blocksEl.addEventListener("click", function (e) {
		var pt = picOf(e.target); if (pt) { e.preventDefault(); pickPic(pt); return; }   // a linked picture: its link is in the picture's menu
		var a = e.target.closest(".nt-tx a"), hr = a && a.getAttribute("href") || ""; if (/^#./.test(hr)) { e.preventDefault(); jumpTo(decodeURIComponent(hr.slice(1))); return; }
		if (a && (e.ctrlKey || e.metaKey || wasFocused !== a.closest(".nt-tx"))) { e.preventDefault(); openLink(a); return; }
		var btn = e.target.closest(".nt-bh button"); if (!btn) return;
		var el = btn.closest(".nt-blk"), b = N.find(page.blocks, el.dataset.id);
		if (btn.dataset.a === "del") removeBlock(b.id);
		else if (btn.dataset.a === "open") window.open(b.url, "_blank", "noopener");
		else if (btn.dataset.a === "edit") editMath(b);
		else if (btn.dataset.a === "latex") window.open("https://mes.fm/latex?tex=" + encodeURIComponent(b.tex || ""), "_blank", "noopener");
		else if (btn.dataset.a === "pedit") editPicture(picOf(el.querySelector("img.nt-im")));
		else if (btn.dataset.a === "ocr") ocrPicture(picOf(el.querySelector("img.nt-im")));
		else if (btn.dataset.a === "photo") picPhoto(picOf(el.querySelector("img.nt-im")));
		else if (btn.dataset.a === "more") picMenu(picOf(el.querySelector("img.nt-im")), btn);
	});
	/* pictures: the shared editor box (crop / rotate / straighten / draw / white-out) and reading the words in them */
	function loadJs(src) { return new Promise(function (res, rej) { var x = document.createElement("script"); x.src = src; x.onload = res; x.onerror = function () { rej(new Error("Could not load " + src)); }; document.head.appendChild(x); }); }
	function picBlob(b) { if (b.key) return blobGet(b.key); if (b.src) return fetch(b.src).then(function (r) { return r.blob(); }).catch(function () { return null; }); return Promise.resolve(null); }
	/* t = picOf(): a picture in its own box, or one inside a text. The original stays (okey) with the edits (ekey, JSON), so editing it again
	   goes on from there and Reset is the original; if either is missing (an older version saved the notes), the picture as it is is edited */
	function picEdits(t) {
		if (!t.okey || !t.ekey) return Promise.resolve(null);
		return Promise.all([blobGet(t.okey), blobGet(t.ekey).then(function (x) { return x && x.text(); })]).then(function (r) { return r[0] && r[1] ? { blob: r[0], state: JSON.parse(r[1]) } : null; }).catch(function () { return null; });
	}
	function editPicture(t) {
		var b = t.b, from = null, had = null;
		Promise.all([window.MESPhotoPrep ? null : loadJs("js/photo-prep.js"), picBlob(t), picEdits(t)]).then(function (r) {
			had = r[2]; from = had ? had.blob : r[1];
			if (!from) throw new Error("The picture is not in this device.");
			return window.MESPhotoPrep.open(from, { state: had && had.state, title: "Edit picture", done: "Use this picture", mime: "image/png", eraseKey: keyOf("eraser") });
		}).then(function (res) {
			if (!res || !res.edited) return;
			var orig = had ? t.okey : t.key || "", plain = res.plain && orig;   // everything taken back: the original itself again
			return Promise.all([plain ? blobUrl(orig).then(function () { return orig; }) : addBlob(res.blob), imgSize(plain ? from : res.blob), plain ? "" : orig || addBlob(from), plain ? "" : addBlob(new Blob([JSON.stringify(res.state)], { type: "application/json" }))]).then(function (x) {
				if (t.inline) {
					if (!t.el.isConnected) throw new Error("The page changed while you edited the picture, so it was not put back.");
					picStart(t); t.el.setAttribute("data-key", x[0]); t.el.src = urls[x[0]];
					[["data-okey", x[2]], ["data-ekey", x[3]]].forEach(function (a) { if (a[1]) t.el.setAttribute(a[0], a[1]); else t.el.removeAttribute(a[0]); });
					return (t.el.decode ? t.el.decode().catch(function () { /* shown anyway */ }) : Promise.resolve()).then(function () { picDone(t); placePic(); });
				}
				snap();
				b.key = x[0]; delete b.src; delete b.okey; delete b.ekey; if (x[3]) { b.okey = x[2]; b.ekey = x[3]; } b.h = Math.round(b.w * x[1].h / x[1].w);
				var el = blockEl(b.id); if (el) { placeBlock(el, b); el.querySelector("img").src = urls[b.key]; }
				layout(); touchPage(true);
			});
		}).catch(function (e) { toast(e.message || String(e)); });
	}
	var ocrP = null;
	function ocrPicture(t) {
		var b = t.b;
		toast("Reading the words in the picture… (the first time downloads the reader)");
		if (!ocrP) ocrP = window.Tesseract ? Promise.resolve() : loadJs("vendor/tesseract.min.js").catch(function (e) { ocrP = null; throw e; });
		Promise.all([ocrP, picBlob(t)]).then(function (r) { if (!r[1]) throw new Error("The picture is not in this device."); return window.Tesseract.createWorker("eng", 1, { workerPath: location.origin + "/vendor/worker.min.js", corePath: location.origin + "/vendor/tesseract-core-simd-lstm.wasm.js", langPath: location.origin + "/vendor", workerBlobURL: false, cacheMethod: "none" }).then(function (w) { return w.recognize(r[1]).then(function (x) { w.terminate(); return x; }, function (e) { w.terminate(); throw e; }); }); }).then(function (r) {
			var words = (r && r.data && r.data.text || "").trim();
			if (!words) { toast("No words found in the picture."); return; }
			var paras = words.split(/\n\s*\n/).map(function (p) { return "<div>" + esc(p.replace(/\s*\n\s*/g, " ")) + "</div>"; }).join("<div><br></div>");
			var el = blockEl(b.id); addBlock({ t: "text", x: b.x, y: b.y + (el ? el.offsetHeight : b.h || 200) + 16, w: Math.max(320, b.w), html: paras }, true);
			toast("Copied the words into a text box under " + (t.inline ? "this one" : "the picture") + ". Check them: picture reading can make mistakes.");
		}).catch(function (e) { toast("Could not read the picture: " + (e.message || e)); });
	}
	blocksEl.addEventListener("dblclick", function (e) { var dl = e.target.closest(".nt-tx a[href]"); if (dl && !e.target.closest("img") && !/^#/.test(dl.getAttribute("href"))) { e.preventDefault(); openLink(dl); return; } var m = e.target.closest(".nt-math"); if (m) { editMath(N.find(page.blocks, m.closest(".nt-blk").dataset.id)); return; } var q = e.target.closest(".nt-eq"); if (q) { e.preventDefault(); editMath(null, q); } });
	/* move / resize boxes */
	blocksEl.addEventListener("pointerdown", function (e) {
		/* a picture can be dragged by the picture itself with the mouse (a finger there scrolls, a pen writes) */
		var im = !e.target.closest("[data-h]") && e.target.closest("img.nt-im"), h = im && e.pointerType === "mouse" && !spaceHand ? im : e.target.closest("[data-h]"); if (!h || e.button !== 0) return;
		var el = h.closest(".nt-blk"), b = N.find(page.blocks, el.dataset.id); if (!b) return;
		e.preventDefault(); e.stopPropagation(); snap();
		var start = toPage(e), b0 = { x: b.x, y: b.y, w: b.w, h: b.h || el.offsetHeight }, kind = h === im ? "m" : h.dataset.h, moved = false, lines0 = kind === "w" && b.t === "text" ? linesOf(el.querySelector(".nt-tx")) : null, h00 = el.offsetHeight;
		h.setPointerCapture(e.pointerId);
		function mv(ev) {
			var p = toPage(ev), dx = p.x - start.x, dy = p.y - start.y; if (!moved && h === im && Math.abs(dx) + Math.abs(dy) < 4 / ui.z) return; moved = true;
			if (kind === "m") { b.x = Math.max(0, Math.round(b0.x + dx)); b.y = Math.max(0, Math.round(b0.y + dy)); }
			else if (kind === "w") b.w = Math.max(60, Math.round(b0.w + dx));
			else { var r = b0.h / b0.w; b.w = Math.max(40, Math.round(b0.w + dx)); b.h = Math.round(b.w * r); if (ev.shiftKey) b.h = Math.max(30, Math.round(b0.h + dy)); }
			placeBlock(el, b); placePic();
		}
		function up() { h.removeEventListener("pointermove", mv); h.removeEventListener("pointerup", up); h.removeEventListener("pointercancel", up); if (moved) { followWidth(el, lines0, h00); layout(); touchPage(true); } else dropSnap(); }
		h.addEventListener("pointermove", mv); h.addEventListener("pointerup", up); h.addEventListener("pointercancel", up);
	});

	/* ---------- a picture you clicked: corner grips, its own right-click menu, Delete, copy ----------
	   Works the same for a picture in its own box and for one inside a text (pasted from a web page or OneNote). The one inside a text keeps
	   its size as the img's width; pulled wider than the text box, the box grows with it. Shift + right-click = the device's own menu. */
	var picSel = null, picBox = document.createElement("div"); picBox.className = "nt-picsel"; picBox.hidden = true;
	picBox.innerHTML = '<div class="nt-picbar"><button type="button" data-p="edit" title="Crop, rotate, straighten, draw or white-out">✎ Edit</button><button type="button" data-p="more" title="Size, copy, save and more (also: right-click the picture)">⋯ More</button></div>' +
		["nw", "ne", "sw", "se"].map(function (c) { return '<span class="nt-picg nt-picg--' + c + '" data-h="p" data-c="' + c + '" title="Drag to resize"></span>'; }).join("");
	pg.appendChild(picBox);
	function picOf(el) {
		if (!el || el.tagName !== "IMG" || !page) return null; var blk = el.closest(".nt-blk"), b = blk && N.find(page.blocks, blk.dataset.id); if (!b) return null;
		if (b.t === "img") return { el: el, blk: blk, b: b, key: b.key, okey: b.okey, ekey: b.ekey, src: b.src, name: b.name || "picture" };
		return el.closest(".nt-tx") ? { el: el, blk: blk, b: b, inline: true, key: el.getAttribute("data-key"), okey: el.getAttribute("data-okey"), ekey: el.getAttribute("data-ekey"), src: el.getAttribute("src"), name: el.getAttribute("alt") || "picture" } : null;
	}
	function placePic() {
		var on = picSel && picSel.el.isConnected && picSel.blk.isConnected; if (picSel && !on) { picSel = null; }
		blocksEl.querySelectorAll(".is-pic").forEach(function (x) { if (!on || picSel.inline || x !== picSel.blk) x.classList.remove("is-pic"); });
		picBox.hidden = !on; if (!on) return;
		if (!picSel.inline) picSel.blk.classList.add("is-pic");
		var r = picSel.el.getBoundingClientRect(), o = pg.getBoundingClientRect();
		picBox.style.left = (r.left - o.left) / ui.z + "px"; picBox.style.top = (r.top - o.top) / ui.z + "px"; picBox.style.width = r.width / ui.z + "px"; picBox.style.height = r.height / ui.z + "px";
		picBox.querySelector(".nt-picbar").hidden = !picSel.inline;   // a picture in its own box has its bar above it already
	}
	var picRO = window.ResizeObserver ? new ResizeObserver(function () { placePic(); }) : null;
	function pickPic(t) { if (picRO) { if (picSel) picRO.disconnect(); if (t) picRO.observe(t.el); } picSel = t || null; placePic(); }
	function picStart(t) { snap(); t.lines = t.inline ? linesOf(t.blk.querySelector(".nt-tx")) : null; t.h0 = t.blk.offsetHeight; t.bw = t.b.w; }
	function picDone(t) { if (t.inline) { followWidth(t.blk, t.lines, t.h0); syncText(t.blk); ownStep(t.blk.querySelector(".nt-tx")); } layout(); touchPage(true); }
	function picSize(t, w) {
		w = Math.max(24, Math.min(4000, Math.round(w)));
		if (!t.inline) { var k = (t.b.h || t.blk.offsetHeight) / t.b.w; t.b.w = w; t.b.h = Math.max(8, Math.round(w * k)); placeBlock(t.blk, t.b); return; }
		t.el.style.removeProperty("width"); t.el.style.removeProperty("height"); if (!t.el.getAttribute("style")) t.el.removeAttribute("style"); t.el.removeAttribute("height"); t.el.setAttribute("width", w);
		t.b.w = t.bw; placeBlock(t.blk, t.b); var got = t.el.offsetWidth; if (got < w - 1) { t.b.w = Math.round(t.bw + w - got); placeBlock(t.blk, t.b); }
	}
	function picDrop(t) { var p = t.el.parentNode, tx = t.blk.querySelector(".nt-tx"); t.el.remove(); while (p && p !== tx && !p.textContent.trim() && !p.querySelector("img,br,hr,td,th")) { var q = p.parentNode; p.remove(); p = q; } }
	/* deleted from a text: the cursor goes where the picture was. A picture alone on its line leaves that line, empty, to type on */
	function picGone(t) {
		var tx = t.blk.querySelector(".nt-tx"), at = document.createTextNode(""), p = t.el.parentNode, q, empty = function (n) { return n && n.nodeType === 3 && !n.data.replace(/[\u200B\n\r\t ]/g, "") || n && n.nodeType === 8; };
		p.insertBefore(at, t.el); t.el.remove();
		while (p !== tx && !/^(block|list-item|table-cell|flex|grid)$/.test(getComputedStyle(p).display) && !p.textContent.trim() && !p.querySelector("img,br,hr,.nt-eq")) { q = p.parentNode; q.insertBefore(at, p); p.remove(); p = q; }   // an emptied link or bold
		var a = at.previousSibling, b = at.nextSibling; while (empty(a) && a.data !== " ") a = a.previousSibling; while (empty(b) && b.data !== " ") b = b.nextSibling;
		var line = function (n) { return !n || n.nodeType === 1 && (n.tagName === "BR" || /^(block|list-item|table|flex|grid)$/.test(getComputedStyle(n).display)); };
		if (line(a) && line(b) && !(b && b.tagName === "BR")) at.parentNode.insertBefore(document.createElement("br"), at.nextSibling);
		return function () {
			if (!at.isConnected) return; tx.focus({ preventScroll: true });
			var r = document.createRange(), s = getSelection(), par = at.parentNode, i = Array.prototype.indexOf.call(par.childNodes, at), l = at.previousSibling;
			if (l && l.nodeType === 3) { at.remove(); r.setStart(l, l.data.length); } else { at.remove(); r.setStart(par, i); }
			r.collapse(true); s.removeAllRanges(); s.addRange(r); if (cap && cap.tx === tx) capText(tx);
		};
	}
	function picDel(t) { if (!t.inline) { removeBlock(t.b.id); pickPic(null); layout(); return; } picStart(t); var cur = picGone(t); pickPic(null); picDone(t); cur(); }
	/* Tab / Shift+Tab with a picture picked: only the picture moves, and it stays picked */
	function picIndent(t, out) {
		if (!t.inline) { var x = Math.max(0, t.b.x + (out ? -30 : 30)); if (x === t.b.x) return; snap(); t.b.x = x; placeBlock(t.blk, t.b); placePic(); layout(); touchPage(true); return; }
		var tx = t.blk.querySelector(".nt-tx"), r = document.createRange(); r.selectNode(t.el); tx.focus({ preventScroll: true });
		var li = inList(t.el, tx); if (li) { var sl = getSelection(); sl.removeAllRanges(); sl.addRange(r); }
		indentText(out, li ? null : t.el); if (t.el.isConnected) pickPic(picOf(t.el));
	}
	function picCopy(t) {
		if (!window.ClipboardItem || !navigator.clipboard) { toast("This device can't copy pictures. Shift + right-click it for the device's own menu."); return Promise.resolve(false); }
		var png = picBlob(t).then(function (bl) { if (!bl) throw new Error("the picture is not in this device"); return createImageBitmap(bl); }).then(function (im) { var c = document.createElement("canvas"); c.width = im.width; c.height = im.height; c.getContext("2d").drawImage(im, 0, 0); return new Promise(function (ok, no) { c.toBlob(function (x) { if (x) ok(x); else no(new Error("it could not be read")); }, "image/png"); }); });
		return navigator.clipboard.write([new ClipboardItem({ "image/png": png })]).then(function () { toast("Picture copied."); return true; }, function (e) { toast("Not copied: " + (e && e.message || e)); return false; });
	}
	/* out of the text into a box of its own beside it, so it can be dragged anywhere */
	function picOut(t) {
		var w = Math.round(t.el.offsetWidth), h = Math.round(t.el.offsetHeight), y = Math.max(0, Math.round((t.el.getBoundingClientRect().top - pg.getBoundingClientRect().top) / ui.z));
		picStart(t); picDrop(t); picDone(t);
		var b = { id: N.uid(), t: "img", name: t.name, x: t.b.x + t.b.w + 24, y: y, w: w, h: h }; ["key", "okey", "ekey"].forEach(function (k) { if (t[k]) b[k] = t[k]; }); if (!t.key) b.src = t.src;
		page.blocks.push(b); var el = mountBlock(b); layout(); touchPage(true); pickPic(picOf(el.querySelector("img"))); el.scrollIntoView({ block: "nearest", inline: "nearest" });
		toast("The picture is beside the text now. Drag it anywhere.");
	}
	function picSave(t) { picBlob(t).then(function (bl) { if (!bl) { toast("The picture is not in this device."); return; } var x = ((bl.type || "").split("/")[1] || "png").replace("jpeg", "jpg").replace(/\+.*/, ""); download(bl, t.name.replace(/\.(png|jpe?g|gif|webp|avif|bmp|svg)$/i, "").replace(/[\\/:*?"<>|]+/g, "-").slice(0, 80) + "." + x); }); }
	/* the picture as PNG or JPEG, for programs that read nothing else */
	function picPlain(bl, el) {
		if (/^image\/(png|jpeg)$/.test(bl.type)) return Promise.resolve(bl);
		var c = document.createElement("canvas"); c.width = el.naturalWidth || 600; c.height = el.naturalHeight || 400; c.getContext("2d").drawImage(el, 0, 0, c.width, c.height);
		return new Promise(function (ok, no) { c.toBlob(function (x) { if (x) ok(x); else no(new Error("The picture could not be read.")); }, "image/png"); });
	}
	/* the desktop program: MES Photo Editor if it is installed, else the website with the picture copied (its browser can't see what is stored
	   here; the phone app likewise). On the website the picture is handed over to a new tab */
	function picPhoto(t) {
		var paste = "Picture copied. In the Photo Editor press " + N.keyText("Ctrl+V", keyMode()) + " to paste it.";
		if (window.MESAPP) { picCopy(t).then(function (ok) { window.open("https://mes.fm/photo", "_blank"); if (ok) toast("Picture copied: paste it in the Photo Editor.", null, { ms: 9000 }); }); return; }
		picBlob(t).then(function (bl) {
			if (!bl) throw new Error("The picture is not in this device.");
			if (window.MESDesk) return picPlain(bl, t.el).then(function (p) { return p.arrayBuffer().then(function (ab) { return MESDesk.call("photo", { name: t.name, jpg: p.type === "image/jpeg", data: new Uint8Array(ab) }); }); }).then(function (r) { toast(r.how === "app" ? "Opened in MES Photo Editor." : paste, null, { ms: r.how === "app" ? 3000 : 12000 }); });
			var I = window.MESImg; if (!I || !I.handoffSend) throw new Error("Could not hand the picture over.");
			return I.handoffSend("/photo", [{ blob: bl, name: t.name + ".png", type: bl.type || "image/png" }], function (u) { toast("Your device blocked the new tab.", null, { url: u, label: "Open the Photo Editor ↗", ms: 15000 }); });
		}).catch(function (e) { toast(e.message || String(e)); });
	}
	function picMenu(t, at) {
		pickPic(t); var nw = t.el.naturalWidth, nh = t.el.naturalHeight, a = t.el.closest("a");
		function size(w) { return function () { picStart(t); picSize(t, w); picDone(t); }; }
		var it = [{ head: "Picture" }, { t: "✎ Edit (crop, rotate, draw)…", f: function () { editPicture(t); } }, { t: "Copy picture", f: function () { picCopy(t); } }, { t: "Save picture…", f: function () { picSave(t); } }];
		if (a && /^https?:/.test(a.href)) it.push({ t: "Open its link ↗", f: function () { window.open(a.href, "_blank", "noopener"); } }, { t: "Copy its link", f: function () { copyLink(a.getAttribute("href")); } });
		it.push({ head: "Size (or drag a corner)" }, { t: "Small", f: size(240) }, { t: "Medium", f: size(480) }, { t: "Large", f: size(800) });
		if (nw) it.push({ t: "Original (" + nw + " × " + nh + ")", f: size(nw) });
		it.push({ head: "More" }); if (t.inline) it.push({ t: "Take it out of the text, to move it freely", f: function () { picOut(t); } });
		else it.push({ t: "Duplicate", f: function () { snap(); var b = JSON.parse(JSON.stringify(t.b)); b.id = N.uid(); b.x += 30; b.y += 30; page.blocks.push(b); var el = mountBlock(b); layout(); touchPage(true); pickPic(picOf(el.querySelector("img"))); } });
		it.push({ t: "Copy the words in it into a text box", f: function () { ocrPicture(t); } }, { t: "Open in the Photo Editor ↗", f: function () { picPhoto(t); } }, { t: "Delete picture", danger: true, f: function () { picDel(t); } });
		menuAt(at, it);
	}
	/* right-click on a link: its whole address, to read and to copy (the desktop app has no browser menu). Shift + right-click = the device's own */
	function linkUrl(u) { u = (u || "").trim().replace(/^(https?:\/\/)+(?=https?:\/\/)/i, ""); return !u ? "" : /^(https?:\/\/[^\s\/]|mailto:.|#.)/i.test(u) ? u : /^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(u) ? "https://" + u : ""; }
	function copyLink(u) {
		u = u.replace(/^mailto:/i, ""); function done() { toast("Link copied."); }
		function old() { var x = document.createElement("textarea"), f = document.activeElement; x.value = u; x.style.cssText = "position:fixed;opacity:0"; root.appendChild(x); x.select(); var ok = false; try { ok = document.execCommand("copy"); } catch (e) { /* below */ } x.remove(); if (f && f.focus) f.focus({ preventScroll: true }); if (ok) done(); else toast("Not copied: select the address in the menu and copy it."); }
		if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(u).then(done, old); else old();
	}
	/* a link that is there already: its words and its address, both can be changed */
	function editLink(a) {
		var tx = a.closest(".nt-tx"), u = a.getAttribute("href") || "", w = a.textContent.replace(/\u200B/g, ""), pic = !!a.querySelector("img, .nt-eq");
		ask({ title: "Change the link", text: pic ? "Address:" : "", words: pic ? null : w, value: u, ok: "Change", refocus: false }).then(function (r) {
			if (r == null || !a.isConnected) return; var v = linkUrl(pic ? r : r.url), nw = pic ? w : r.words.trim() || w;
			if (!v) { toast("That is not a web address."); return; }
			if (nw === w && v !== u && w.trim() === u) nw = v;   // the words are the address itself: they go along
			if (v === u && nw === w) return;
			snap(); var k = keepInk(tx); a.setAttribute("href", v); if (nw !== w) a.textContent = nw; a.removeAttribute("data-al"); k(); syncText(tx.closest(".nt-blk")); ownStep(tx); touchPage(true);
		});
	}
	function linkMenu(a, at) {
		var u = a.getAttribute("href") || "", tx = a.closest(".nt-tx"), inside = u[0] === "#";
		function change(f) { return function () { if (!a.isConnected) return; snap(); var k = keepInk(tx); f(); k(); syncText(tx.closest(".nt-blk")); ownStep(tx); touchPage(true); }; }
		var it = inside ? [{ head: "Link to a part of this page" }, { t: "Go there", f: function () { jumpTo(decodeURIComponent(u.slice(1))); } }]
			: [{ head: "Link" }, { note: u.replace(/^mailto:/i, "") }, { t: /^mailto:/i.test(u) ? "Copy address" : "Copy link", f: function () { copyLink(u); } }, { t: "Open link ↗", f: function () { window.open(a.href, "_blank", "noopener"); } }];
		if (tx && !inside) it.push({ t: "Change the words or address…", f: function () { editLink(a); } });
		if (tx) it.push({ t: "Remove the link, keep the words", f: change(function () { while (a.firstChild) a.parentNode.insertBefore(a.firstChild, a); a.remove(); }) });
		menuAt(at, it);
	}
	blocksEl.addEventListener("contextmenu", function (e) {
		if (e.shiftKey || barrelPrev || now() - penSeen < 1500) return; var t = picOf(e.target);
		if (!t) { var lk = e.target.closest(".nt-tx a[href], a.nt-card"); if (lk) { e.preventDefault(); e.stopPropagation(); linkMenu(lk, { x: e.clientX, y: e.clientY }); } return; }
		e.preventDefault(); e.stopPropagation(); picMenu(t, { x: e.clientX, y: e.clientY });
	});
	picBox.addEventListener("click", function (e) { var b = e.target.closest("[data-p]"); if (!b || !picSel) return; e.stopPropagation(); if (b.dataset.p === "edit") editPicture(picSel); else picMenu(picSel, b); });
	picBox.addEventListener("pointerdown", function (e) {
		e.stopPropagation(); var g = e.target.closest("[data-c]"), t = picSel; if (!g || !t || e.button !== 0) return; e.preventDefault();
		picStart(t); var c = g.dataset.c, s = toPage(e), w0 = t.el.offsetWidth, h0 = t.el.offsetHeight, x0 = t.b.x, y0 = t.b.y, moved = false; g.setPointerCapture(e.pointerId);
		if (!t.inline) { w0 = t.b.w; h0 = t.b.h || t.blk.offsetHeight; t.b.h = h0; }
		function mv(ev) {
			var p = toPage(ev), dx = (p.x - s.x) * (/e/.test(c) ? 1 : -1), dy = (p.y - s.y) * (/s/.test(c) ? 1 : -1); if (!moved && Math.abs(dx) + Math.abs(dy) < 2) return; moved = true;
			if (t.inline) picSize(t, w0 + dx);
			else {
				t.b.w = w0; t.b.h = h0; if (ev.shiftKey) { t.b.w = Math.max(24, Math.round(w0 + dx)); t.b.h = Math.max(24, Math.round(h0 + dy)); } else picSize(t, w0 + (Math.abs(dx) * h0 > Math.abs(dy) * w0 ? dx : dy * w0 / h0));
				t.b.x = /w/.test(c) ? Math.max(0, x0 + w0 - t.b.w) : x0; t.b.y = /n/.test(c) ? Math.max(0, y0 + h0 - t.b.h) : y0; placeBlock(t.blk, t.b);
			}
			placePic();
		}
		function up() { g.removeEventListener("pointermove", mv); g.removeEventListener("pointerup", up); g.removeEventListener("pointercancel", up); if (moved) picDone(t); else dropSnap(); placePic(); }
		g.addEventListener("pointermove", mv); g.addEventListener("pointerup", up); g.addEventListener("pointercancel", up);
	});
	document.addEventListener("pointerdown", function (e) { if (picSel && !e.target.closest('.nt-picsel, .nt-ctx, .nt-bh, [data-cmd="ntIndent"], [data-cmd="ntOutdent"]') && e.target !== picSel.el) pickPic(null); }, true);
	blocksEl.addEventListener("input", function () { if (picSel) pickPic(null); });
	document.addEventListener("keydown", function (e) {
		if (!picSel || !root.isConnected || !$("nt-keysp").hidden || e.target.closest && e.target.closest("input, textarea, select, .nt-ctx, dialog")) return;
		var t = picSel, mod = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey, k = e.key.toLowerCase();
		if (/^(control|shift|alt|meta|capslock|f\d+)$/.test(k)) return;
		if (k === "delete" || k === "backspace") picDel(t); else if (k === "escape") pickPic(null);
		else if (mod && k === "c") { clip = null; picCopy(t); } else if (mod && k === "x") { clip = null; picCopy(t).then(function (ok) { if (ok && t.el.isConnected) picDel(t); }); }
		else if (k === "tab" && !mod && !e.altKey) picIndent(t, e.shiftKey);
		else { pickPic(null); return; }
		e.preventDefault(); e.stopPropagation();
	}, true);

	/* ---------- text format ---------- */
	/* the link the cursor is in, or the one the selected words belong to */
	function linkAtRange(rg, tx) {
		function up(n) { var a = n && (n.nodeType === 1 ? n : n.parentNode).closest("a[href]"); return a && tx.contains(a) ? a : null; }
		var a = up(rg.startContainer), b = up(rg.endContainer); if (a && (a === b || rg.collapsed)) return a; if (rg.collapsed) return null;
		var l = Array.prototype.filter.call(tx.querySelectorAll("a[href]"), function (x) { var r = document.createRange(); r.selectNodeContents(x); return x.textContent && rg.compareBoundaryPoints(Range.END_TO_START, r) < 0 && rg.compareBoundaryPoints(Range.START_TO_END, r) > 0; });
		return l.length === 1 && rg.toString().trim() === l[0].textContent.trim() ? l[0] : null;
	}
	function editing() { var a = document.activeElement; return a && a.classList && a.classList.contains("nt-tx") ? a : null; }
	$("nt-fmt").addEventListener("mousedown", function (e) { if (e.target.closest("button")) e.preventDefault(); });
	$("nt-fmt").addEventListener("click", function (e) {
		var b = e.target.closest("[data-cmd]"); if (!b) return;
		if (picSel && /^nt(In|Out)dent$/.test(b.dataset.cmd)) { picIndent(picSel, b.dataset.cmd === "ntOutdent"); return; }
		var tx = editing(); if (!tx) { toast("Click in a text box first."); return; }
		if (b.dataset.cmd === "link") {
			var sl = getSelection(), rg = sl.rangeCount ? sl.getRangeAt(0).cloneRange() : null;
			var la = rg && linkAtRange(rg, tx); if (la) { editLink(la); return; }
			var w0 = rg ? rg.toString().replace(/\u200B/g, "") : "", many = /\n/.test(w0) || rg && !rg.collapsed && (!w0.trim() || rg.cloneContents().querySelector("img, div, li, .nt-eq"));   // more than words on one line: only the address
			var spot = rg && rangeSpot(rg, tx);
			ask({ title: "Link", text: many ? "Address for what is selected:" : "", words: many ? null : w0, value: "https://", ok: "Add link", refocus: false }).then(function (r) {
				var u = many || r == null ? r : r.url, nw = many || r == null ? w0 : r.words.trim();
				var ky = window.scrollY, kt = scroll.scrollTop; tx.focus({ preventScroll: true }); if (rg) { spotRange(spot); var s2 = getSelection(); s2.removeAllRanges(); s2.addRange(rg); } window.scrollTo(window.scrollX, ky); scroll.scrollTop = kt;
				if (!(u || "").trim()) return; u = linkUrl(u);
				if (!u) { toast("That is not a web address."); return; }
				/* words with an address in them, which has become a link of its own meanwhile: one link takes the place of all of it */
				capText(tx);
				if (!many && (rg && rg.collapsed || nw !== w0.trim() && nw || rg.cloneContents().querySelector("a") || linkAtRange(rg, tx))) document.execCommand("insertHTML", false, '<a href="' + esc(u) + '" target="_blank" rel="noopener">' + esc(nw || u) + "</a>" + (rg && rg.collapsed ? "&nbsp;" : ""));
				else document.execCommand("createLink", false, u);
				syncText(tx.closest(".nt-blk")); touchPage(true);
			});
		}
		else if (b.dataset.cmd === "ntIndent" || b.dataset.cmd === "ntOutdent") indentText(b.dataset.cmd === "ntOutdent");
		else if (b.dataset.cmd === "superscript" || b.dataset.cmd === "subscript") scriptText(b.dataset.cmd);
		else document.execCommand(b.dataset.cmd, false, null);
	});
	/* a zero-width space holds the caret in a new spot (outside a sup, inside a new size / font span) until the next typed character,
	   which takes its place; syncText never saves it and leaving the box removes any left over */
	function dropZw(tx, t) {
		tx.addEventListener("input", function drop(ev) {
			if (ev && /^format/.test(ev.inputType || "")) return;
			tx.removeEventListener("input", drop);
			if (!t.parentNode || t.nodeValue.charAt(0) !== "\u200B") return;
			var s2 = getSelection(), at = s2.anchorNode === t ? s2.anchorOffset : -1;
			if (t.nodeValue.length === 1) { if (at < 0) { t.remove(); syncText(tx.closest(".nt-blk")); } return; } t.deleteData(0, 1);
			if (at > 0) { var r2 = document.createRange(); r2.setStart(t, at - 1); r2.collapse(true); s2.removeAllRanges(); s2.addRange(r2); }
			syncText(tx.closest(".nt-blk"));
		});
	}
	function stripZw(tx) {
		var w = document.createTreeWalker(tx, NodeFilter.SHOW_TEXT), n, list = [];
		while ((n = w.nextNode())) if (n.nodeValue.indexOf("\u200B") >= 0) list.push(n);
		list.forEach(function (t) { t.nodeValue = t.nodeValue.replace(/\u200B/g, ""); var p = t.parentNode; if (!t.nodeValue) { t.remove(); if (p && p !== tx && p.tagName === "SPAN" && !p.textContent && !p.querySelector("img,br")) p.remove(); } });
	}
	/* superscript / subscript: turning one on turns the other off (the device would nest <sub><sup>) */
	function scriptText(cmd) {
		var tx = editing(), r = caretRange(), tag = cmd === "superscript" ? "SUP" : "SUB";
		if (tx && r && r.collapsed && tx.contains(r.startContainer)) {
			/* caret only: Chrome nests tags when toggling here, so step out of a sup / sub by hand */
			var n = r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentNode, el = null;
			for (; n && n !== tx; n = n.parentNode) if (n.tagName === "SUP" || n.tagName === "SUB") el = n;
			if (el) {
				var rest = document.createRange(); rest.setStart(r.startContainer, r.startOffset); rest.setEnd(el, el.childNodes.length);
				var frag = rest.extractContents(), after = el.nextSibling;
				if (frag.textContent) { var cl = el.cloneNode(false); cl.appendChild(frag); el.parentNode.insertBefore(cl, after); after = cl; }
				var t = document.createTextNode("\u200B"); el.parentNode.insertBefore(t, after);
				var nr = document.createRange(); nr.setStart(t, 1); nr.collapse(true); var sl = getSelection(); sl.removeAllRanges(); sl.addRange(nr);
				if (!el.textContent) el.remove();
				dropZw(tx, t);
				if (el.tagName !== tag) document.execCommand(cmd, false, null);
			} else document.execCommand(cmd, false, null);
		} else {
			var other = cmd === "superscript" ? "subscript" : "superscript";
			try { if (document.queryCommandState(other)) document.execCommand(other, false, null); } catch (e) {}
			document.execCommand(cmd, false, null);
		}
		if (tx) { syncText(tx.closest(".nt-blk")); touchPage(true); }
	}
	/* ---------- font and exact size (pt, like Word / OneNote; stored as px spans marked data-fs / data-ff) ---------- */
	var fmtTx = null, fmtRange = null, FC = window.MESFontCat, fontBox = $("nt-fsz"), fontName = $("nt-ffname");
	document.addEventListener("selectionchange", function () {
		var tx = editing(); if (!tx) return; var sl = getSelection(); if (!sl.rangeCount) return; var r = sl.getRangeAt(0); if (!tx.contains(r.startContainer)) return;
		fmtTx = tx; fmtRange = r.cloneRange(); showFmt(r, tx);
	});
	function ptOf(px) { return Math.round(px * 0.75 * 10) / 10; }
	function showFmt(r, tx) {
		var el = r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentNode; if (!el || !el.isConnected) return;
		var cs = getComputedStyle(el);
		if (document.activeElement !== fontBox) fontBox.value = String(ptOf(parseFloat(cs.fontSize) || 16));
		if ($("nt-fszmenu").hidden) tszC.set(ptOf(parseFloat(cs.fontSize) || 16));
		var own = el.closest("[data-ff]"); fontName.textContent = own && tx.contains(own) && FC ? FC.familyOf(own.style.fontFamily) || "Default font" : "Default font";
		fontName.style.fontFamily = own && tx.contains(own) ? own.style.fontFamily : "";
	}
	function backToText() {
		if (!fmtTx || !fmtTx.isConnected || !fmtRange) { toast("Click in a text box first."); return null; }
		var ky = window.scrollY, kt = scroll.scrollTop; fmtTx.focus({ preventScroll: true }); var sl = getSelection(); sl.removeAllRanges(); sl.addRange(fmtRange);
		window.scrollTo(window.scrollX, ky); scroll.scrollTop = kt; return fmtTx;
	}
	function caretSpan(tx, prop, val, mark) {
		var r = getSelection().getRangeAt(0), here = r.startContainer.nodeType === 3 ? r.startContainer.parentNode : r.startContainer;
		if (here && here.tagName === "SPAN" && here !== tx && here.textContent === "\u200B") { here.style.setProperty(prop, val); here.setAttribute(mark, "1"); return; }
		var sp = document.createElement("span"); sp.style.setProperty(prop, val); sp.setAttribute(mark, "1"); var t = document.createTextNode("\u200B"); sp.appendChild(t);
		r.insertNode(sp); setCaret(t, 1); dropZw(tx, t);
	}
	function selectNodes(list) { if (!list.length) return; var r = document.createRange(); r.setStartBefore(list[0]); r.setEndAfter(list[list.length - 1]); var sl = getSelection(); sl.removeAllRanges(); sl.addRange(r); }
	function afterFmt(tx) { followText(tx, ""); var sl = getSelection(); if (sl.rangeCount) fmtRange = sl.getRangeAt(0).cloneRange(); syncText(tx.closest(".nt-blk")); touchPage(true); layout(); }
	function applySize(pt) {
		pt = Math.max(0.5, Math.min(1000, Math.round(pt * 10) / 10)); var tx = backToText(); if (!tx) return; var px = Math.round(pt * 4 / 3 * 100) / 100 + "px";
		if (getSelection().getRangeAt(0).collapsed) { caretSpan(tx, "font-size", px, "data-fs"); afterFmt(tx); return; }
		document.execCommand("styleWithCSS", false, false); document.execCommand("fontSize", false, "7");
		var made = [];
		tx.querySelectorAll('font[size="7"]').forEach(function (f) {
			var sp = document.createElement("span"); sp.style.fontSize = px; sp.setAttribute("data-fs", "1"); if (f.getAttribute("face")) { sp.style.fontFamily = f.getAttribute("face"); sp.setAttribute("data-ff", "1"); }
			if (f.style.cssText) sp.style.cssText += ";" + f.style.cssText.replace(/font-size[^;]*;?/g, ""); if (f.getAttribute("color")) sp.style.color = f.getAttribute("color");
			while (f.firstChild) sp.appendChild(f.firstChild); f.replaceWith(sp); made.push(sp);
			sp.querySelectorAll("[style]").forEach(function (d) { d.style.removeProperty("font-size"); d.removeAttribute("data-fs"); if (!d.getAttribute("style")) d.removeAttribute("style"); });
			sp.querySelectorAll("font[size]").forEach(function (ff) { ff.removeAttribute("size"); });
		});
		selectNodes(made); afterFmt(tx);
	}
	/* the ▾ next to the box: quick sizes and a slider; the words change when it is let go */
	var tszC = window.MESSize.create({ label: "Text size", unit: "pt", lo: 0.5, hi: 1000, value: 12, presets: [6, 9, 12, 18, 28, 48, 96, 200].map(function (v) { return [String(v), v]; }),
		onInput: function (v) { window.MESSize.ghost(stage, v * 4 / 3 * ui.z, { kind: "text", color: "#6d3fc4", label: window.MESSize.fmt(v) + " pt" }); },
		onChange: function (v) { fontBox.value = window.MESSize.fmt(v); applySize(v); } });
	$("nt-fszmenu").appendChild(tszC.el);
	fontBox.addEventListener("change", function () { var v = parseFloat(String(this.value).replace(",", ".")); if (v > 0) applySize(v); });
	fontBox.addEventListener("keydown", function (e) { e.stopPropagation(); if (e.key === "Enter") { e.preventDefault(); var v = parseFloat(String(this.value).replace(",", ".")); if (v > 0) applySize(v); } else if (e.key === "Escape") { e.preventDefault(); backToText(); } });
	/* Google Fonts used in a note are loaded when it shows; the device keeps them */
	var gLoaded = {};
	function loadFont(name) {
		if (!FC || !name || gLoaded[name] || !FC.googleCat(name)) return; gLoaded[name] = 1;
		var urls = FC.googleUrls(name), i = 0;
		(function next() { if (i >= urls.length) return; var l = document.createElement("link"); l.rel = "stylesheet"; l.href = urls[i++]; l.onerror = function () { l.remove(); next(); }; document.head.appendChild(l); })();
	}
	function loadUsedFonts(tx) { if (FC) tx.querySelectorAll("[data-ff]").forEach(function (el) { loadFont(FC.familyOf(el.style.fontFamily)); }); }
	function applyFont(f) {
		var tx = backToText(); if (!tx) return; var r = getSelection().getRangeAt(0);
		if (!f) {   // back to the Notes font
			if (r.collapsed) { caretSpan(tx, "font-family", getComputedStyle(tx).fontFamily, "data-ff"); afterFmt(tx); return; }
			tx.querySelectorAll("[data-ff]").forEach(function (el) { if (r.intersectsNode(el)) { el.style.removeProperty("font-family"); el.removeAttribute("data-ff"); if (!el.getAttribute("style")) el.removeAttribute("style"); } });
			afterFmt(tx); return;
		}
		var stk = FC.stack(f.name, f.cat); if (f.src === "google") loadFont(f.name);
		if (r.collapsed) caretSpan(tx, "font-family", stk, "data-ff");
		else { document.execCommand("styleWithCSS", false, true); document.execCommand("fontName", false, stk); tx.querySelectorAll('[style*="font-family"]').forEach(function (el) { el.setAttribute("data-ff", "1"); }); }
		fontRecent = FC.pushRecent(fontRecent, f.name, 8); try { localStorage.setItem("mes-notes:fonts", JSON.stringify(fontRecent)); } catch (e) {}
		afterFmt(tx); fontName.textContent = f.name; fontName.style.fontFamily = stk;
	}
	/* the font list: fonts on this computer (found by measuring, like /fonts) + Google Fonts, each drawn in itself */
	var fontRecent = []; try { fontRecent = JSON.parse(localStorage.getItem("mes-notes:fonts") || "[]") || []; } catch (e) {}
	var fontAll = null, ffPop = null, ffSrc = "all", ffSel = 0, ffRows = [];
	function fontList() {
		if (fontAll) return fontAll; fontAll = [];
		var c = document.createElement("canvas").getContext("2d"), probe = "mmmmmmmmmmlliWQ@#0123ÆÖ", base = {};
		["monospace", "serif", "sans-serif"].forEach(function (g) { c.font = "40px " + g; base[g] = c.measureText(probe).width; });
		FC.LOCAL.forEach(function (x) {
			if (FC.SYMBOL.test(x[0])) return;
			var on = ["monospace", "serif", "sans-serif"].some(function (g) { c.font = "40px " + FC.quote(x[0]) + ", " + g; return Math.abs(c.measureText(probe).width - base[g]) > 0.5; });
			if (on) fontAll.push({ name: x[0], cat: x[1], src: "local" });
		});
		var have = {}; fontAll.forEach(function (f) { have[f.name.toLowerCase()] = 1; });
		FC.GOOGLE.forEach(function (x) { if (!have[x[0].toLowerCase()]) fontAll.push({ name: x[0], cat: x[1], src: "google" }); });
		return fontAll;
	}
	var pvDone = {};
	function previewRows() {
		if (!ffPop || ffPop.hidden) return; var list = ffPop.querySelector(".nt-fflist"), lr = list.getBoundingClientRect();
		ffRows.forEach(function (row) {
			var f = row.__f; if (!f || f.src !== "google" || pvDone[f.name]) return; var rr = row.getBoundingClientRect(); if (rr.bottom < lr.top - 80 || rr.top > lr.bottom + 80) return;
			pvDone[f.name] = 1; var alias = FC.safeFamily("MESnt", f.name);
			fetch(FC.googleUrls(f.name, f.name)[0]).then(function (x) { return x.text(); }).then(function (css) {
				var u = FC.firstFontUrl(css); if (!u) return; var ff = new FontFace(alias, "url(" + u + ")"); return ff.load().then(function (l) { document.fonts.add(l); ffRows.forEach(function (rw) { if (rw.__f === f) rw.querySelector("b").style.fontFamily = "'" + alias + "', " + (FC.GENERIC[f.cat] || "sans-serif"); }); });
			}).catch(function () {});
		});
	}
	function paintFonts() {
		var q = ffPop.querySelector(".nt-ffq").value.trim().toLowerCase(), words = q ? q.split(/\s+/) : [], list = ffPop.querySelector(".nt-fflist"), all = fontList();
		var pick = all.filter(function (f) { if (ffSrc !== "all" && f.src !== ffSrc) return false; var hay = (f.name + " " + f.cat).toLowerCase(); return words.every(function (w) { return hay.indexOf(w) >= 0; }); });
		var rec = !words.length && ffSrc === "all" ? fontRecent.map(function (n) { return all.filter(function (f) { return f.name === n; })[0]; }).filter(Boolean) : [];
		list.innerHTML = ""; ffRows = [];
		function head(t) { var h = document.createElement("div"); h.className = "nt-ffhead"; h.textContent = t; list.appendChild(h); }
		function row(f) {
			var b = document.createElement("button"); b.type = "button"; b.className = "nt-ffrow"; b.__f = f;
			var nm = document.createElement("b"); nm.textContent = f ? f.name : "Default font (Notes)"; if (f && f.src === "local") nm.style.fontFamily = FC.stack(f.name, f.cat);
			var sm = document.createElement("small"); sm.textContent = f ? (f.src === "google" ? "Google Fonts" : "on this computer") : ""; b.appendChild(nm); b.appendChild(sm);
			if (f && fontName.textContent === f.name) b.classList.add("is-on");
			list.appendChild(b); ffRows.push(b);
		}
		if (!words.length) row(null);
		if (rec.length) { head("Recently used"); rec.forEach(row); head("All fonts"); }
		pick.forEach(row);
		if (!pick.length) { var e = document.createElement("div"); e.className = "nt-ffhead"; e.textContent = "No font has that name."; list.appendChild(e); }
		ffSel = 0; markSel(); requestAnimationFrame(previewRows);
	}
	function markSel() { ffRows.forEach(function (r, i) { r.classList.toggle("is-cur", i === ffSel); }); var c = ffRows[ffSel]; if (c) c.scrollIntoView({ block: "nearest" }); }
	function closeFonts() { if (ffPop) ffPop.hidden = true; }
	function openFonts() {
		if (!FC) { toast("The font list did not load."); return; }
		if (!ffPop) {
			ffPop = document.createElement("div"); ffPop.className = "nt-ffpop"; ffPop.setAttribute("role", "dialog"); ffPop.setAttribute("aria-label", "Fonts");
			ffPop.innerHTML = '<input class="nt-ffq" type="search" placeholder="Search fonts…" aria-label="Search fonts"><div class="nt-ffchips"><button type="button" data-src="all" aria-pressed="true">All</button><button type="button" data-src="local" aria-pressed="false">On this computer</button><button type="button" data-src="google" aria-pressed="false">Google Fonts</button></div><div class="nt-fflist" role="listbox"></div><div class="nt-ffnote">Google Fonts load from Google the first time you use one. Fonts on this computer only look the same on computers that have them.</div>';
			$("nt").appendChild(ffPop);
			var q = ffPop.querySelector(".nt-ffq"), list = ffPop.querySelector(".nt-fflist"), tm = 0;
			q.addEventListener("input", function () { clearTimeout(tm); tm = setTimeout(paintFonts, 120); });
			q.addEventListener("keydown", function (e) {
				e.stopPropagation();
				if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); ffSel = Math.max(0, Math.min(ffRows.length - 1, ffSel + (e.key === "ArrowDown" ? 1 : -1))); markSel(); }
				else if (e.key === "Enter") { e.preventDefault(); var c = ffRows[ffSel]; if (c) { closeFonts(); applyFont(c.__f); } }
				else if (e.key === "Escape") { e.preventDefault(); closeFonts(); backToText(); }
			});
			ffPop.querySelector(".nt-ffchips").addEventListener("click", function (e) { var b = e.target.closest("[data-src]"); if (!b) return; ffSrc = b.dataset.src; this.querySelectorAll("[data-src]").forEach(function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); }); paintFonts(); });
			list.addEventListener("mousedown", function (e) { if (e.target.closest(".nt-ffrow")) e.preventDefault(); });
			list.addEventListener("click", function (e) { var b = e.target.closest(".nt-ffrow"); if (!b) return; closeFonts(); applyFont(b.__f); });
			list.addEventListener("scroll", function () { requestAnimationFrame(previewRows); });
			document.addEventListener("pointerdown", function (e) { if (ffPop && !ffPop.hidden && !ffPop.contains(e.target) && !e.target.closest("#nt-ffbtn")) closeFonts(); }, true);
		}
		var br = $("nt-ffbtn").getBoundingClientRect(), nr = $("nt").getBoundingClientRect();
		ffPop.hidden = false; ffPop.style.left = Math.max(4, Math.min(br.left - nr.left, nr.width - ffPop.offsetWidth - 4)) + "px"; ffPop.style.top = (br.bottom - nr.top + 4) + "px";
		ffPop.querySelector(".nt-ffq").value = ""; paintFonts(); ffPop.querySelector(".nt-ffq").focus();
	}
	$("nt-ffbtn").addEventListener("click", function () { if (ffPop && !ffPop.hidden) closeFonts(); else openFonts(); });

	/* indent / outdent like OneNote: list items nest (browser indent), other lines move 30px in or out (margin-left, kept by sanitize).
	   A line is what the person sees as one, not the device's block: pasted pages often have a whole article, pictures and all, inside one
	   <div>, or lines parted by <br> only. linesAt() finds the lines the selection touches, asLine() gives one a block of its own. */
	var BLK = /^(DIV|P|H[1-6]|PRE|BLOCKQUOTE|UL|OL|LI|TABLE|TBODY|THEAD|TR|TD|TH|HR|SECTION|ARTICLE|FIGURE|CENTER)$/, BLKQ = "div,p,h1,h2,h3,h4,h5,h6,pre,blockquote,ul,ol,table,hr,section,article,figure,center";
	function isPic(n) { return n.nodeType === 1 && (n.tagName === "IMG" || !!n.querySelector("img")); }
	function linesAt(tx, r, pic) {
		var out = [];
		function flush(box, run) {
			if (!run.length) return []; var last = run[run.length - 1], br = last.nodeName === "BR";
			if (!br && !run.some(function (n) { return isPic(n) || /[^ \t\r\n]/.test(n.textContent) || n.nodeName === "BR"; })) return [];   // only the spaces between two blocks
			var a = document.createRange(); a.setStartBefore(run[0]); if (br) a.setEndBefore(last); else a.setEndAfter(last);
			var s = a.compareBoundaryPoints(Range.END_TO_START, r), e = a.compareBoundaryPoints(Range.START_TO_END, r);   // a's start against r's end, a's end against r's start
			return (r.collapsed ? s <= 0 && e >= 0 : run.length === 1 && br ? s < 0 && e >= 0 : s < 0 && e > 0) ? [{ box: box, run: run }] : [];
		}
		(function walk(box) {
			var run = [], runs = 0, mixed = false, got = [];
			function end() { if (run.length) { runs++; got = got.concat(flush(box, run)); run = []; } }
			Array.prototype.slice.call(box.childNodes).forEach(function (n) {
				var el = n.nodeType === 1, tag = el ? n.tagName : "";
				if (el && (BLK.test(tag) || n.querySelector(BLKQ))) { end(); mixed = true; if (r.intersectsNode(n) && !/^(UL|OL|TABLE|HR)$/.test(tag)) walk(n); return; }
				/* a picture that sits on a line by itself, though no line break parts it from the words before or after */
				if (pic && el && n.contains(pic) && !n.textContent.trim()) {
					var q = pic.getBoundingClientRect(), c = document.createRange();
					if (run.length) { c.setStartBefore(run[0]); c.setEndAfter(run[run.length - 1]); if (c.getBoundingClientRect().bottom <= q.top + 6) end(); }
					run.push(n); var nx = n.nextSibling; if (nx && nx.nodeName !== "BR") { c.selectNode(nx); var z = c.getClientRects()[0]; if (z && z.top >= q.bottom - 6) end(); }
					return;
				}
				run.push(n); if (tag === "BR") end();
			});
			end();
			if (!box.childNodes.length && r.intersectsNode(box)) got.push({ box: box, run: [], all: true });
			if (box !== tx && BLK.test(box.tagName) && !mixed && runs === 1) got.forEach(function (g) { g.all = true; });
			out = out.concat(got);
		})(tx);
		return out;
	}
	function asLine(l) {
		if (l.all) return l.box;
		var d, last = l.run[l.run.length - 1], first = l.run[0];
		if (/^(P|H[1-6]|PRE)$/.test(l.box.tagName)) {   // no block may sit inside these: they are cut in up to three
			var tail = l.box.cloneNode(false); d = l.box.cloneNode(false); tail.removeAttribute("id"); d.removeAttribute("id");
			while (last.nextSibling) tail.appendChild(last.nextSibling); l.box.after(d); if (tail.childNodes.length) d.after(tail);
			l.run.forEach(function (n) { d.appendChild(n); }); if (!l.box.childNodes.length) { if (l.box.id) d.id = l.box.id; l.box.remove(); }
		} else { d = document.createElement("div"); first.parentNode.insertBefore(d, first); l.run.forEach(function (n) { d.appendChild(n); }); }
		if (l.run.length > 1 && last.nodeName === "BR") last.remove();   // the block ends the line now
		return d;
	}
	function moveLeft(c, out) {
		var m = Math.max(0, Math.min(600, (Math.round((parseFloat(c.style.marginLeft) || 0) / 30) + (out ? -1 : 1)) * 30));
		c.style.marginLeft = m ? m + "px" : ""; if (!c.getAttribute("style")) c.removeAttribute("style");
	}
	function indentText(out, pic) {
		var tx = editing(), r = caretRange(); if (!tx) return false;
		if (pic) { r = document.createRange(); r.selectNode(pic); }
		if (!r || !tx.contains(r.startContainer)) return false;
		if (inList(r.startContainer, tx)) { document.execCommand(out ? "outdent" : "indent"); return true; }
		var ls = linesAt(tx, r, pic); if (!ls.length) return false;
		function own(l) { return l.all && parseFloat(l.box.style.marginLeft) > 0; }
		/* back out: a line's own indent first, else that of the box around it (a whole part that was moved in before) */
		var boxes = []; if (out) { if (!ls.some(own)) ls.forEach(function (l) { for (var p = l.all ? l.box.parentNode : l.box; p && p !== tx; p = p.parentNode) if (parseFloat(p.style.marginLeft) > 0) { if (boxes.indexOf(p) < 0) boxes.push(p); break; } }); ls = ls.filter(own); if (!ls.length && !boxes.length) return true; }
		capText(tx); snap();
		/* moving nodes resets the selection: its two ends are remembered as places in the nodes themselves */
		var sel0 = caretRange(); function keep(n, o) { if (n.nodeType === 3 || !n.childNodes.length) return { n: n, o: o }; var c = n.childNodes[o]; if (c && !(c.nodeName === "BR" && o > 0 && n.childNodes[o - 1].nodeName !== "BR")) return { b: c }; return { a: n.childNodes[o - 1] }; }
		var k1 = sel0 && tx.contains(sel0.startContainer) && keep(sel0.startContainer, sel0.startOffset), k2 = k1 && keep(sel0.endContainer, sel0.endOffset);
		ls.map(asLine).concat(boxes).forEach(function (c) { moveLeft(c, out); });
		if (k1) {
			var nr = document.createRange(), put = function (k, w) { var x = k.n || k.b || k.a; if (!x || !tx.contains(x)) return; if (k.n) nr[w](k.n, k.o); else nr[w + (k.b ? "Before" : "After")](x); };
			nr.selectNodeContents(tx); nr.collapse(true); put(k1, "setStart"); if (sel0.collapsed) nr.collapse(true); else put(k2, "setEnd"); var sl = getSelection(); sl.removeAllRanges(); sl.addRange(nr);
		}
		tx.dispatchEvent(new Event("input", { bubbles: true })); syncText(tx.closest(".nt-blk")); touchPage(true); ownStep(tx);
		return true;
	}
	$("nt-block").addEventListener("change", function () { var tx = editing(); if (tx) document.execCommand("formatBlock", false, this.value); this.value = "div"; });
	var keepRange = null;
	["nt-fc", "nt-hc"].forEach(function (id) {
		$(id).addEventListener("pointerdown", function () { var s = getSelection(); keepRange = s.rangeCount ? s.getRangeAt(0).cloneRange() : null; });
		$(id).addEventListener("change", function () {
			var r = keepRange; if (!r) return; var tx = r.startContainer.parentElement && r.startContainer.parentElement.closest(".nt-tx"); if (!tx) return;
			tx.focus(); var s = getSelection(); s.removeAllRanges(); s.addRange(r);
			document.execCommand("styleWithCSS", false, true); document.execCommand(id === "nt-fc" ? "foreColor" : "hiliteColor", false, this.value);
		});
	});

	/* ---------- symbols (main_js/symbol-picker.js) ---------- */
	SY = window.MESSymbols ? MESSymbols.attach({ root: root, button: $("nt-symbtn"), area: stage, ready: function () { closeMenus(); if (!page) toast("Make a page first."); return !!page; },
		before: function (el) { if (el.classList.contains("nt-tx")) capText(el); },
		fallback: function (c) { if (!page) return; var s = spot(), el = newTextAt({ x: s.x + 6, y: s.y + 12 }); document.execCommand("insertText", false, c); syncText(el); touchPage(true); } }) : null;
	/* ---------- insert ---------- */
	$("nt-insmenu").addEventListener("click", function (e) {
		var b = e.target.closest("[data-ins]"); if (!b) return; closeMenus();
		if (!page) { toast("Make a page first."); return; }
		var k = b.dataset.ins;
		if (k === "text") { var s = spot(); newTextAt({ x: s.x + 6, y: s.y + 12 }); }
		else if (k === "img") $("nt-fimg").click();
		else if (k === "video") $("nt-fvid").click();
		else if (k === "pdf") $("nt-fpdf").click();
		else if (k === "math") editMath(null);
		else if (k === "symbol") { if (SY) SY.open($("nt-insbtn")); }
		else if (k === "space") { snap(); var y = scroll.scrollTop / ui.z + stage.clientHeight / ui.z / 2; page.blocks.forEach(function (x) { if (x.y > y) x.y += 300; }); page.ink.forEach(function (s) { if (N.strokeBox(s).y > y) { for (var i = 1; i < s.p.length; i += 3) s.p[i] += 300; s._b = null; } }); renderPage(); touchPage(true); toast("Moved everything below the middle of the screen down."); }
		else if (k === "link") { ask({ title: "Video or link", text: "Paste a link: YouTube, Vimeo, Odysee, Rumble (embed link) or any web page.", placeholder: "https://", ok: "Add" }).then(function (u) { if (u && u.trim()) addLink(u.trim()); }); }
	});
	function addLink(u) {
		var e = N.embedFor(u); if (!e) { toast("That is not a web link."); return; }
		var s = spot(); addBlock(e.src ? { t: "embed", url: e.url, x: s.x, y: s.y, w: 560, h: 315 } : { t: "embed", url: e.url, name: e.host, x: s.x, y: s.y, w: 420, h: 66 }, true);
	}
	function imgSize(blob) { return new Promise(function (res) { var u = URL.createObjectURL(blob), im = new Image(); im.onload = function () { res({ w: im.naturalWidth, h: im.naturalHeight }); URL.revokeObjectURL(u); }; im.onerror = function () { res({ w: 600, h: 400 }); }; im.src = u; }); }
	function addImages(files, at) {
		var s = at || spot(), y = s.y;
		return Array.prototype.reduce.call(files, function (pr, f) {
			return pr.then(function () {
				return Promise.all([addBlob(f), imgSize(f)]).then(function (r) {
					var w = Math.min(r[1].w, 720), h = Math.round(w * r[1].h / r[1].w);
					addBlock({ t: "img", key: r[0], name: f.name || "picture", x: s.x, y: y, w: w, h: h }, true); y += h + 16; lastSpot = { x: s.x, y: y };
				});
			});
		}, Promise.resolve());
	}
	$("nt-fimg").onchange = function () { var fs = Array.prototype.slice.call(this.files), t = txSpot; this.value = ""; if (!fs.length) return; if (t && t.tx.isConnected) picsIn(t.tx, fs, t.r); else addImages(fs); };
	$("nt-fvid").onchange = function () {
		var f = this.files[0]; this.value = ""; if (!f) return;
		var s = spot(); addBlob(f).then(function (key) { addBlock({ t: "video", key: key, name: f.name, x: s.x, y: s.y, w: 640, h: 360 }, true); });
	};
	$("nt-fpdf").onchange = function () { var f = this.files[0]; this.value = ""; if (f) api.pdfToPage(f, page, spot()); };
	/* drop and paste anywhere on the page */
	stage.addEventListener("dragover", function (e) { if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types, "Files") >= 0) e.preventDefault(); });
	stage.addEventListener("drop", function (e) {
		var fs = e.dataTransfer && e.dataTransfer.files; if (!fs || !fs.length || !page) return; e.preventDefault();
		var p = toPage(e), imgs = [], other = [];
		Array.prototype.forEach.call(fs, function (f) { (/^image\//.test(f.type) ? imgs : other).push(f); });
		var on = imgs.length && e.target.closest && e.target.closest(".nt-tx"), r = on && document.caretRangeFromPoint ? document.caretRangeFromPoint(e.clientX, e.clientY) : null;
		if (r && on.contains(r.startContainer)) picsIn(on, imgs, r); else if (imgs.length) addImages(imgs, p);   // dropped on a text box: into the text there
		other.forEach(function (f) {
			if (/^video\//.test(f.type)) addBlob(f).then(function (key) { addBlock({ t: "video", key: key, name: f.name, x: p.x, y: p.y, w: 640, h: 360 }, true); });
			else if (/pdf$/i.test(f.type) || /\.pdf$/i.test(f.name)) api.pdfToPage(f, page, p);
			else if (window.NTImportFiles) window.NTImportFiles([f]);
		});
	});
	document.addEventListener("paste", function (e) {
		if (!page || e.target.closest && e.target.closest("input, textarea, .nt-tx, .nt-pop") || !root.contains(document.activeElement) && document.activeElement !== document.body) return;
		var cd = e.clipboardData; if (!cd) return;
		var files = Array.prototype.filter.call(cd.files || [], function (f) { return /^image\//.test(f.type); });
		if (files.length) { e.preventDefault(); addImages(files); return; }
		var t = (cd.getData("text/plain") || "").trim(), eqm = /data-tex="([^"]+)"/.exec(cd.getData("text/html") || "");
		if (eqm && /^\$\$[\s\S]+\$\$$/.test(t)) { e.preventDefault(); var sp = spot(); addBlock({ t: "math", tex: t.slice(2, -2), x: sp.x, y: sp.y, w: 420 }, true); return; }
		if (/^https?:\/\/\S+$/.test(t)) { e.preventDefault(); addLink(t); return; }
		if (clip && !t) { e.preventDefault(); pasteClip(30); return; }
		if (t) { e.preventDefault(); var s = spot(); var el = newTextAt({ x: s.x + 6, y: s.y + 12 }); document.execCommand("insertText", false, t); syncText(el); touchPage(true); }
	});

	/* ---------- equations ---------- */
	var mjP = null;
	function mathjax() {
		if (window.MathJax && window.MathJax.tex2svg) return Promise.resolve(window.MathJax);
		if (mjP) return mjP;
		mjP = new Promise(function (res, rej) {
			window.MathJax = { svg: { fontCache: "none" }, startup: { typeset: false, ready: function () { MathJax.startup.defaultReady(); res(MathJax); } } };
			var s = document.createElement("script"); s.src = "vendor/mathjax.js"; s.async = true; s.onerror = function () { mjP = null; rej(new Error("Could not load the equation drawer.")); }; document.head.appendChild(s);
		});
		return mjP;
	}
	function typeset(el, tex) {
		el.textContent = tex || "";
		mathjax().then(function (MJ) { try { var n = MJ.tex2svg(tex || "", { display: true }); n.querySelectorAll("mjx-assistive-mml").forEach(function (x) { x.remove(); }); n.setAttribute("role", "img"); n.setAttribute("aria-label", tex || ""); el.innerHTML = ""; el.appendChild(n); layout(); } catch (e) { el.textContent = tex; } }).catch(function () { /* keep the TeX text */ });
	}
	/* equations inside a text box: <span class="nt-eq" data-tex="...">. The drawing is made here; only the LaTeX is stored (N.cleanHtml) */
	function eqHtml(tex) { return '<span class="nt-eq" contenteditable="false" data-tex="' + esc(tex) + '">' + esc(tex) + "</span>"; }
	/* mine = just put in or changed by hand: the writing below goes along (when a page opens it is where it belongs already) */
	function drawEqs(tx, mine) {
		tx.querySelectorAll(".nt-eq").forEach(function (q) {
			var t = q.getAttribute("data-tex") || ""; if (q.__tex === t && q.querySelector("svg")) return; q.__tex = t; q.title = "Double-click to change this equation";
			mathjax().then(function (MJ) { try { var n = MJ.tex2svg(t, { display: /\\(frac|sum|int|prod|lim|begin|oint|iint)/.test(t) }); n.querySelectorAll("mjx-assistive-mml").forEach(function (x) { x.remove(); }); n.removeAttribute("display"); var k = mine && q.isConnected && keepInk(tx); q.innerHTML = ""; q.appendChild(n); if (k) k(); layout(); } catch (e) { q.textContent = t; } }).catch(function () { /* the LaTeX stays readable */ });
		});
	}
	function insertEq(tx, r, tex) {
		if (!tx.isConnected) return false; snap(); tx.focus();
		if (r && tx.contains(r.startContainer)) { var sl = getSelection(); sl.removeAllRanges(); sl.addRange(r); }
		capText(tx); document.execCommand("insertHTML", false, eqHtml(tex) + "&nbsp;"); drawEqs(tx, true); syncText(tx.closest(".nt-blk")); layout(); touchPage(true); return true;
	}
	/* the window: plain typing or LaTeX, picture buttons (main_js/math-keys.js), a photo, copy as a picture */
	var mathFor = null, eqFor = null, MK = window.MESMath, mPlain = ui.mplain !== false;
	function mTex() { var v = $("nt-mtex").value.trim(); return mPlain && MK ? MK.plain(v) : v; }
	function paintMode() {
		$("nt-mmode").querySelectorAll("button").forEach(function (b) { var on = (b.dataset.m === "plain") === mPlain; b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", on ? "true" : "false"); });
		$("nt-mtex").placeholder = mPlain ? "sqrt(x+1)/2   or   int from 0 to 1 x^2 dx   or   theta <= pi/2" : "\\frac{\\partial f}{\\partial x} = 2xy"; $("nt-mout").hidden = !mPlain;
	}
	function setMode(pl) { if (pl === mPlain) return; if (!pl) $("nt-mtex").value = mTex(); mPlain = pl; ui.mplain = pl; saveUi(); paintMode(); prevMath(); $("nt-mtex").focus(); }
	$("nt-mmode").onclick = function (e) { var b = e.target.closest("button"); if (b) setMode(b.dataset.m === "plain"); };
	function prevMath() { clearTimeout(prevMath.t); prevMath.t = setTimeout(function () { var t = mTex(); $("nt-mout").textContent = t ? "LaTeX: " + t : ""; if (t) typeset($("nt-mprev"), t); else $("nt-mprev").innerHTML = '<span class="nt-mhint">The equation shows here.</span>'; }, 200); }
	if (MK) { MK.palette($("nt-mchips"), $("nt-mtex"), { plain: function () { return mPlain; }, changed: prevMath }); MK.tabs($("nt-mtex"), function () { return mPlain; }); }
	$("nt-mtex").addEventListener("input", prevMath);
	$("nt-mtex").addEventListener("keydown", function (e) { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); $("nt-mok").click(); } });
	var mSpot = null;
	function editMath(b, q) {
		mathFor = b; eqFor = q || null; mSpot = !b && !q && txSpot && txSpot.tx.isConnected ? txSpot : null; var old = b ? b.tex || "" : q ? q.getAttribute("data-tex") : "";
		if (old) mPlain = false; else mPlain = ui.mplain !== false;
		sizeMath(); openPop("nt-mathp"); $("nt-mtex").value = old; paintMode(); $("nt-mok").textContent = old ? "Save" : "Insert"; $("nt-mocrs").textContent = ""; $("nt-mtex").focus(); prevMath();
	}
	$("nt-mok").onclick = function () {
		var t = mTex(); closePop("nt-mathp"); if (!t) return;
		if (mathFor) { snap(); mathFor.tex = t; var el = blockEl(mathFor.id); if (el) typeset(el.querySelector(".nt-math"), t); touchPage(true); return; }
		if (eqFor) { var tx = eqFor.closest(".nt-tx"); if (!tx) return; snap(); eqFor.setAttribute("data-tex", t); drawEqs(tx, true); syncText(tx.closest(".nt-blk")); touchPage(true); return; }
		if (mSpot && insertEq(mSpot.tx, mSpot.r, t)) return;   /* where the cursor was in the text */
		var s = spot(), b = { t: "math", tex: t, x: s.x, y: s.y, w: 420 }, el2 = addBlock(b, true);
		/* the box is as wide as the equation, so there is no empty space around it */
		mathjax().then(function () { setTimeout(function () { var svg = el2.querySelector("svg"); if (!svg || !el2.isConnected) return; var w = Math.ceil(svg.getBoundingClientRect().width / ui.z) + 24; if (w > 30 && w < 420) { b.w = Math.max(60, w); placeBlock(el2, b); layout(); touchPage(true); } }, 30); }).catch(function () { });
	};
	function svgOf(tex) { return mathjax().then(function (MJ) { return MJ.tex2svg(tex, { display: true }).querySelector("svg"); }); }
	function copyEqPic(t) { if (!t || !MK) return; MK.copyPng(t, { svg: svgOf }).then(function (r) { toast(r === "copied" ? "Picture of the equation copied. Paste it anywhere." : "Saved as equation.png."); }, function (e) { toast(e.message || String(e)); }); }
	/* pasted in a text box it becomes the equation again; pasted in another program it is the LaTeX */
	function copyEq(t) {
		if (!t) return; function put(e) { e.preventDefault(); e.stopImmediatePropagation(); e.clipboardData.setData("text/plain", "$$" + t + "$$"); e.clipboardData.setData("text/html", eqHtml(t)); }
		document.addEventListener("copy", put, true); var ok = false; try { ok = document.execCommand("copy"); } catch (e) { /* ignore */ } document.removeEventListener("copy", put, true);
		toast(ok ? "Equation copied. Click where you want it on a page and paste." : "The device did not allow copying.");
	}
	$("nt-mcopy").onclick = function () { copyEq(mTex()); }; $("nt-mpic").onclick = function () { copyEqPic(mTex()); };
	/* a photo or screenshot of a formula: read in the device by the reader of /latex */
	var ocrP = null;
	function ocr() { return ocrP || (ocrP = new Promise(function (res, rej) { var s = document.createElement("script"); s.src = "/latex/js/latex-ocr.js?v=3"; s.onload = function () { if (window.MESLxOcr && MESLxOcr.reader) res(MESLxOcr.reader()); else rej(new Error("The formula reader did not start.")); }; s.onerror = function () { ocrP = null; rej(new Error("The formula reader did not load.")); }; document.head.appendChild(s); })); }
	function readPic(f) {
		if (!f || window.MESDesk || window.MESAPP) return; var st = $("nt-mocrs"); st.textContent = "Starting the formula reader…";
		ocr().then(function (rd) { return rd(f, function (m) { st.textContent = m; }); }).then(function (tex) { mPlain = false; paintMode(); $("nt-mtex").value = tex; st.textContent = tex ? "Read from the picture. Check it: the reader can make mistakes." : "No formula was found in the picture."; prevMath(); }, function (e) { st.textContent = "Could not read the picture: " + (e && e.message || e); });
	}
	/* the programs and phone apps do not carry the reader (120 MB): there it is on the LaTeX page */
	$("nt-mocr").onclick = function () { if (window.MESDesk || window.MESAPP) { window.open("https://mes.fm/latex", "_blank"); toast("The picture reader is on mes.fm/latex. Copy the LaTeX there and paste it here."); } else $("nt-fmath").click(); }; $("nt-fmath").onchange = function () { var f = this.files[0]; this.value = ""; readPic(f); };
	$("nt-mathp").addEventListener("paste", function (e) { var f = e.clipboardData && Array.prototype.filter.call(e.clipboardData.files || [], function (x) { return /^image\//.test(x.type); })[0]; if (f) { e.preventDefault(); readPic(f); } });
	/* drag its edges, like the recording window */
	function sizeMath() { var p = $("nt-mathp"), R = root.getBoundingClientRect(); p.style.width = ui.mw ? Math.min(ui.mw, R.width - 20) + "px" : ""; p.style.height = ui.mh ? Math.min(ui.mh, R.height - 60) + "px" : ""; }
	$("nt-mathp").querySelectorAll("[data-rz]").forEach(function (g) {
		var m = g.dataset.rz, p = $("nt-mathp");
		function size(w, h) { var R = root.getBoundingClientRect(); if (m !== "b") ui.mw = Math.round(Math.max(300, Math.min(R.width - 20, w))); if (m !== "l") ui.mh = Math.round(Math.max(260, Math.min(R.height - 60, h))); sizeMath(); }
		g.addEventListener("pointerdown", function (e) {
			e.preventDefault(); g.setPointerCapture(e.pointerId); var b = p.getBoundingClientRect(), x = e.clientX, y = e.clientY;
			function mv(ev) { size(b.width + x - ev.clientX, b.height + ev.clientY - y); }
			function up() { g.removeEventListener("pointermove", mv); g.removeEventListener("pointerup", up); g.removeEventListener("pointercancel", up); saveUi(); }
			g.addEventListener("pointermove", mv); g.addEventListener("pointerup", up); g.addEventListener("pointercancel", up);
		});
		g.addEventListener("dblclick", function () { if (m !== "b") ui.mw = 0; if (m !== "l") ui.mh = 0; sizeMath(); saveUi(); });
		g.addEventListener("keydown", function (e) { var d = { ArrowLeft: [30, 0], ArrowRight: [-30, 0], ArrowUp: [0, -30], ArrowDown: [0, 30] }[e.key]; if (!d) return; e.preventDefault(); e.stopPropagation(); size(p.offsetWidth + d[0], p.offsetHeight + d[1]); saveUi(); });
	});

	/* ---------- popups ---------- */
	function openPop(id) { closeMenus(); root.querySelectorAll(".nt-pop").forEach(function (p) { if (p.id !== id) p.hidden = true; }); $(id).hidden = false; }
	function closePop(id) { $(id).hidden = true; }
	root.querySelectorAll(".nt-pop [data-close]").forEach(function (b) { b.onclick = function () { b.closest(".nt-pop").hidden = true; }; });

	/* ---------- view options ---------- */
	/* two places: View, and the ☀ / moon button that is always in sight in the toolbar. The moon is drawn in the colour of the text: the yellow emoji
	   could hardly be seen on the white toolbar */
	var MOON = '<svg class="nt-moon" viewBox="0 0 24 24" width="1.15em" height="1.15em" fill="currentColor" aria-hidden="true" focusable="false"><path d="M20.5 14.6A8.6 8.6 0 0 1 9.4 3.5a.6.6 0 0 0-.8-.7 9.6 9.6 0 1 0 12.6 12.6.6.6 0 0 0-.7-.8z"/></svg>';
	function themeTxt() { var d = document.body.classList.contains("dark-mode"), w = d ? "Switch to light" : "Switch to dark", i = d ? "☀" : MOON; $("nt-theme").innerHTML = i + " " + w; var b = $("nt-themeb"); b.innerHTML = i; b.title = w; b.setAttribute("aria-label", w); }
	$("nt-theme").onclick = $("nt-themeb").onclick = function () {
		var b = document.getElementById("themeToggleBtn"), ph = document.getElementById("app-look");   // ph: the phone app's own menu, which remembers it and colours the clock bar
		if (b) b.click(); else if (ph) { ph.value = document.body.classList.contains("dark-mode") ? "light" : "dark"; ph.dispatchEvent(new Event("change")); } else { var d = document.body.classList.toggle("dark-mode"); try { localStorage.setItem("theme", d ? "dark" : "light"); } catch (e) { /* ignore */ } } setTimeout(themeTxt, 60); };
	$("nt-themeb").addEventListener("mousedown", function (e) { e.preventDefault(); });   // the cursor stays in the text
	/* a colour the device wrote into the text while the other look was on is taken out at once */
	var wasDark = document.body.classList.contains("dark-mode");
	themeTxt(); new MutationObserver(function () { themeTxt(); var d = document.body.classList.contains("dark-mode"); if (d === wasDark) return; wasDark = d; blocksEl.querySelectorAll(".nt-tx").forEach(function (tx) { if (cleanStyles(tx) && syncText(tx.closest(".nt-blk"))) touchPage(true); }); }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
	if (window.MESCmd) window.MESCmd.add(root, {
		btn: $("nt-findbtn"), before: closeMenus, toast: toast, busy: function () { return !!editing(); }, eg: "“eraser”, “equation”, “dark” or “backup”",
		scan: [["#nt-tools", "Tool"], ["#nt-insmenu", "Insert"], ["#nt-fmt", "Text"], ["#nt-viewmenu", "View"], ["#nt-filemenu", "Open / Save"], ["#nt-recbtn", "Record"], ["#nt-panes", "View"], ["#nt-tocbtn", "View"], ["#nt-keysbtn", "Help"], ["#nt-helpbtn", "Help"], ["#nt-undo", "Edit"], ["#nt-redo", "Edit"], ["#nt-addsec", "Notebook"], ["#nt-addpage", "Notebook"], ["#nt-trashbtn", "Notebook"], ["#nt-bookbtn", "Notebook"]],
		extra: function () { return [{ l: "Search the words in all notes", g: "Notebook", hay: "search find words all notes text", run: function () { if (!ui.panes) setPanes(true); $("nt-q").focus(); } }, { l: "Zoom to 100%", g: "View", hay: "zoom actual size reset 100", run: function () { zoomTo(1); } }]; }
	});
	function paintBg() { root.querySelectorAll("#nt-bgseg button").forEach(function (b) { b.classList.toggle("is-on", !!page && b.dataset.bg === page.bg); }); }
	$("nt-bgseg").onclick = function (e) { var b = e.target.closest("button"); if (!b || !page) return; snap(); page.bg = b.dataset.bg; pg.className = "nt-page bg-" + page.bg; paintBg(); touchPage(true); };
	[["nt-o-press", "press"], ["nt-o-autopen", "autopen"], ["nt-o-mdraw", "mdraw"], ["nt-o-calc", "calc"], ["nt-o-follow", "follow"], ["nt-o-popt", "popt"], ["nt-o-finger", "finger"], ["nt-o-cur", "cur"], ["nt-o-mcur", "mcur"], ["nt-o-light", "light"]].forEach(function (x) {
		$(x[0]).checked = x[1] === "autopen" || x[1] === "popt" || x[1] === "calc" || x[1] === "follow" ? ui[x[1]] !== false : !!ui[x[1]];
		$(x[0]).onchange = function () { ui[x[1]] = this.checked; saveUi(); if (x[1] === "mdraw" && lastDev) setDev(lastDev); if (x[1] === "light") { root.classList.toggle("nt-lightpage", ui.light); paintTools(); } if (x[1] === "popt") paintTools(); drawInk(); };
	});
	root.classList.toggle("nt-lightpage", !!ui.light);
	function zoomTo(z, cx, cy) {
		z = Math.max(0.25, Math.min(4, Math.round(z * 100) / 100)); if (z === ui.z) return;
		var r = scroll.getBoundingClientRect(); cx = cx == null ? r.width / 2 : cx; cy = cy == null ? r.height / 2 : cy;
		var px = (scroll.scrollLeft + cx) / ui.z, py = (scroll.scrollTop + cy) / ui.z;
		ui.z = z; saveUi(); layout(); scroll.scrollLeft = px * z - cx; scroll.scrollTop = py * z - cy; drawInkNow(); placeSelbar();
	}
	$("nt-zin").onclick = function () { zoomTo(ui.z * 1.2); }; $("nt-zout").onclick = function () { zoomTo(ui.z / 1.2); }; 
	/* the zoom readout is also a box: type 150 (or 150%) and press Enter */
	(function () {
		var zv = $("nt-zv");
		function apply() { var n = parseFloat(String(zv.value).replace(",", ".")); if (isFinite(n) && n > 0) zoomTo(n / 100); zv.value = Math.round(ui.z * 100) + "%"; }
		zv.addEventListener("focus", function () { zv.value = String(Math.round(ui.z * 100)); setTimeout(function () { zv.select(); }, 0); });
		zv.addEventListener("keydown", function (e) { e.stopPropagation(); if (e.key === "Enter") { e.preventDefault(); apply(); zv.blur(); } else if (e.key === "Escape") { e.preventDefault(); zv.value = Math.round(ui.z * 100) + "%"; zv.blur(); } else if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); zoomTo(ui.z * (e.key === "ArrowUp" ? 1.1 : 1 / 1.1)); zv.value = String(Math.round(ui.z * 100)); zv.select(); } });
		zv.addEventListener("change", apply);
		zv.addEventListener("blur", function () { zv.value = Math.round(ui.z * 100) + "%"; });
		zv.addEventListener("dblclick", function () { zoomTo(1); zv.value = "100"; zv.select(); });
	})();
	scroll.addEventListener("wheel", function (e) { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); var r = scroll.getBoundingClientRect(); zoomTo(ui.z * Math.pow(1.0015, -e.deltaY), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
	/* two fingers on a touch screen (Surface, iPad, phones): pinch to zoom, move to scroll. Touch events, not pointer events, so the
	   browser's own pinch (which would zoom the whole site) can be stopped. A stroke a first finger had started is dropped. */
	var pinch = null;
	function tdist(a, b) { return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1; }
	stage.addEventListener("touchstart", function (e) {
		if (e.touches.length !== 2) return;
		if (palm()) { e.preventDefault(); return; } /* a hand resting on the glass while the pen writes is not a pinch */
		var a = e.touches[0], b = e.touches[1], r = scroll.getBoundingClientRect();
		pinch = { d: tdist(a, b), z: ui.z, cx: (a.clientX + b.clientX) / 2 - r.left, cy: (a.clientY + b.clientY) / 2 - r.top };
		pinch.px = (scroll.scrollLeft + pinch.cx) / ui.z; pinch.py = (scroll.scrollTop + pinch.cy) / ui.z;
		panning = null; if (live && live.tool !== "move") { live = null; drawLive(); }
		e.preventDefault();
	}, { passive: false });
	stage.addEventListener("touchmove", function (e) {
		if (!pinch || e.touches.length !== 2) return;
		e.preventDefault();
		var a = e.touches[0], b = e.touches[1], r = scroll.getBoundingClientRect(), cx = (a.clientX + b.clientX) / 2 - r.left, cy = (a.clientY + b.clientY) / 2 - r.top;
		var z = Math.max(0.25, Math.min(4, Math.round(pinch.z * tdist(a, b) / pinch.d * 100) / 100));
		if (z !== ui.z) { ui.z = z; layout(); }
		scroll.scrollLeft = pinch.px * z - cx; scroll.scrollTop = pinch.py * z - cy; drawInkNow(); placeSelbar();
	}, { passive: false });
	function pinchEnd(e) { if (pinch && e.touches.length < 2) { pinch = null; saveUi(); } }
	stage.addEventListener("touchend", pinchEnd); stage.addEventListener("touchcancel", pinchEnd);

	function narrow() { return root.clientWidth <= 760 || window.innerWidth <= 760; }
	function paintPanes() {
		if (ui.panes && ui.hs && ui.hp) { ui.panes = false; ui.hs = ui.hp = false; }
		root.classList.toggle("nt-nopanes", !ui.panes); root.classList.toggle("nt-right", !!ui.right);
		root.classList.toggle("nt-noside", !!(ui.panes && ui.hs)); root.classList.toggle("nt-nopages", !!(ui.panes && ui.hp));
		$("nt-panes").setAttribute("aria-pressed", ui.panes ? "true" : "false");
		$("nt-showp").hidden = !!ui.panes && !ui.hs && !ui.hp;
		$("nt-showside").hidden = !(ui.panes && ui.hs);
		$("nt-hidepg").firstChild.nodeValue = ui.right ? "›" : "‹";
		root.classList.toggle("nt-nobar", !!ui.nobar); var hb = $("nt-hidebar");
		$("nt-hidebari").textContent = ui.nobar ? "⌄" : "⌃"; $("nt-hidebart").textContent = ui.nobar ? "All tools" : "Less";
		hb.setAttribute("aria-expanded", ui.nobar ? "false" : "true"); hb.title = ui.nobar ? "Show the whole toolbar (B)" : "Shrink the toolbar to one row with the main tools (B)";
		$("nt-hidep").firstChild.nodeValue = ui.right ? "› " : "‹ ";
		$("nt-tocp").hidden = !ui.toc; $("nt-tocbtn").setAttribute("aria-pressed", ui.toc ? "true" : "false");
		[["sw", "--nt-sw"], ["pw", "--nt-pw"], ["tw", "--nt-tw"]].forEach(function (k) { if (ui[k[0]]) root.style.setProperty(k[1], ui[k[0]] + "px"); else root.style.removeProperty(k[1]); });
		if (ui.toc) paintToc();
	}
	function setPanes(on) { ui.panes = on; ui.hs = ui.hp = false; if (on && narrow()) ui.toc = false; saveUi(); paintPanes(); setTimeout(function () { layout(); drawInkNow(); }, 0); }
	/* each list can be hidden on its own; hiding the last one shown hides both (☰ / the edge tab bring them back) */
	function hideCol(k) { ui[k] = true; saveUi(); paintPanes(); setTimeout(function () { layout(); drawInkNow(); }, 0); }
	function setBar(on) { ui.nobar = !on; saveUi(); paintPanes(); closeMenus(); setTimeout(function () { placePenopt(); layout(); drawInkNow(); }, 0); $("nt-bar").scrollLeft = 0; pinBar(); }
	function setToc(on) { ui.toc = on; if (on && narrow()) ui.panes = false; saveUi(); paintPanes(); }
	$("nt-panes").onclick = function () { setPanes(!ui.panes); };
	$("nt-hidep").onclick = function () { hideCol("hs"); };
	$("nt-hidepg").onclick = function () { hideCol("hp"); };
	$("nt-showside").onclick = function () { ui.hs = false; saveUi(); paintPanes(); setTimeout(function () { layout(); drawInkNow(); }, 0); };
	/* one-row toolbar: the saved status, Record and » stay pinned at the right end, side by side */
	function pinBar() {
		var b = $("nt-bar"), more = $("nt-barmore"), x = 0, gap = 4, pins = [more, $("nt-fullb"), $("nt-themeb"), $("nt-recquick"), $("nt-recbtn"), b.querySelector(".mcl-chip")];
		if (!ui.nobar) { pins.forEach(function (e) { if (e) e.style.right = ""; }); return; }   // left behind, it pushed Record over View in the whole toolbar
		more.hidden = b.scrollWidth - (more.hidden ? 0 : more.offsetWidth + gap) <= b.clientWidth;
		pins.forEach(function (e) { if (!e || !e.offsetWidth) return; e.style.right = x + "px"; x += e.offsetWidth + gap; });
		more.textContent = b.scrollLeft + b.clientWidth >= b.scrollWidth - 2 ? "«" : "»";
	}
	$("nt-barmore").onclick = function () { var b = $("nt-bar"), end = b.scrollLeft + b.clientWidth >= b.scrollWidth - 2; b.scrollTo({ left: end ? 0 : b.scrollLeft + b.clientWidth * 0.6, behavior: "smooth" }); };
	$("nt-bar").addEventListener("scroll", pinBar, { passive: true });
	if (window.ResizeObserver) { var pinRO = new ResizeObserver(pinBar); pinRO.observe($("nt-bar")); pinRO.observe($("nt-recbtn")); pinRO.observe($("nt-recquick")); pinRO.observe($("nt-recbar")); }
	/* the cloud status button is added later and its words change */
	new MutationObserver(pinBar).observe($("nt-bar"), { childList: true });
	setTimeout(function () { var c = $("nt-bar").querySelector(".mcl-chip"); if (c && pinRO) pinRO.observe(c); pinBar(); }, 1500);
	/* the one-row toolbar has no scroll bar: the mouse wheel moves it sideways */
	$("nt-bar").addEventListener("wheel", function (e) { var b = $("nt-bar"); if (!ui.nobar || e.ctrlKey || e.target.closest(".nt-menu, .nt-penopt") || b.scrollWidth <= b.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return; e.preventDefault(); b.scrollLeft += e.deltaY; }, { passive: false });
	$("nt-hidebar").onclick = function () { setBar(!!ui.nobar); };
	$("nt-showp").onclick = function () { setPanes(true); };
	$("nt-flip").onclick = function () { ui.right = !ui.right; saveUi(); paintPanes(); toast(ui.right ? "The lists are on the right now." : "The lists are on the left now."); };
	$("nt-tocbtn").onclick = function () { setToc(!ui.toc); };
	$("nt-tocx").onclick = function () { setToc(false); };
	/* resize grips: drag (mouse, touch, pen), arrow keys, double-click = normal width. A grip on a list's outer edge
	   (lists on the right, or the contents panel) grows the other way. */
	[["nt-sgrip", "sw", "nt-side", 1], ["nt-pgrip", "pw", "nt-pagesp", 1], ["nt-tgrip", "tw", "nt-tocp", -1]].forEach(function (g) {
		var el = $(g[0]), MIN = 150, MAX = 640;
		function dir() { return (ui.right ? -1 : 1) * g[3]; }
		function setW(w) { ui[g[1]] = Math.round(Math.max(MIN, Math.min(MAX, root.clientWidth - 260, w))); paintPanes(); layout(); drawInkNow(); }
		el.addEventListener("pointerdown", function (e) {
			if (e.button) return; e.preventDefault(); el.setPointerCapture(e.pointerId); var x0 = e.clientX, w0 = $(g[2]).offsetWidth, d = dir();
			el.classList.add("is-drag"); root.classList.add("nt-resizing");
			function mv(ev) { setW(w0 + (ev.clientX - x0) * d); }
			function up() { el.removeEventListener("pointermove", mv); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up); el.classList.remove("is-drag"); root.classList.remove("nt-resizing"); saveUi(); }
			el.addEventListener("pointermove", mv); el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
		});
		el.addEventListener("keydown", function (e) {
			var step = e.shiftKey ? 60 : 16;
			if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); setW($(g[2]).offsetWidth + (e.key === "ArrowRight" ? step : -step) * dir()); saveUi(); }
			else if (e.key === "Enter" || e.key === "Home") { e.preventDefault(); ui[g[1]] = 0; paintPanes(); saveUi(); }
		});
		el.addEventListener("dblclick", function () { ui[g[1]] = 0; paintPanes(); layout(); drawInkNow(); saveUi(); });
	});

	/* ---------- contents (table of contents of this page) ---------- */
	var tocItems = [], tocTimer = 0, KIND_ICON = { img: "🖼", video: "🎞", embed: "▶", math: "∑", text: "" };
	function tocMode() { return ui.tocm === "all" ? "all" : "h"; }
	function paintToc() {
		if (!ui.toc) return;
		syncAllText();
		var all = tocMode() === "all", list = $("nt-toclist"), hint = $("nt-tochint");
		tocItems = page ? N.tocItems(page, all) : [];
		if (all) tocItems = expandParts(tocItems);
		var hasHeads = tocItems.some(function (it) { return it.kind === "h"; });
		$("nt-tocmode").querySelectorAll("button").forEach(function (b) { b.classList.toggle("is-on", b.dataset.m === (all || !hasHeads ? "all" : "h")); });
		list.innerHTML = tocItems.map(function (it, i) { return '<button type="button" class="nt-tocit" data-i="' + i + '" data-lv="' + it.lv + '"' + (it.ind ? ' data-in="' + it.ind + '"' : "") + ' title="' + esc(it.t) + '">' + (KIND_ICON[it.kind] ? "<i>" + KIND_ICON[it.kind] + "</i>" : "") + esc(it.t) + "</button>"; }).join("");
		hint.textContent = !page ? "" : !tocItems.length ? "Nothing on this page yet." : hasHeads ? "" : "No headings yet, so every box is listed. Make a line a heading with the Normal ▾ menu (Heading 1, 2, 3).";
		tocSpy();
	}
	function tocSoon() { if (!ui.toc) return; clearTimeout(tocTimer); tocTimer = setTimeout(paintToc, 350); }
	changeHooks.push(tocSoon);
	$("nt-tocmode").onclick = function (e) { var b = e.target.closest("button"); if (!b) return; ui.tocm = b.dataset.m === "all" ? "all" : ""; saveUi(); paintToc(); };
	/* "Everything": a text box with headings also lists its paragraphs / list items between them (read from the page itself) */
	function boxParts(el) {
		var tx = el && el.querySelector(".nt-tx"), out = [];
		if (!tx) return out;
		Array.prototype.forEach.call(tx.children, function (c) {
			if (/^(UL|OL)$/.test(c.tagName)) Array.prototype.forEach.call(c.children, function (li) { if (li.tagName === "LI") out.push(li); });
			else out.push(c);
		});
		return out;
	}
	function expandParts(items) {
		var out = [], done = {};
		items.forEach(function (it) {
			if (it.kind !== "h") { out.push(it); return; }
			if (done[it.id]) return; done[it.id] = 1;
			var parts = boxParts(blockEl(it.id)), lv = 0;
			if (!parts.length) { out.push(it); return; }
			parts.forEach(function (c, pi) {
				var hm = /^H([1-3])$/.exec(c.tagName), t = (c.textContent || "").replace(/\s+/g, " ").trim();
				if (!t) { if (c.querySelector("img")) t = "Picture"; else return; }
				if (hm) { lv = +hm[1]; out.push({ id: it.id, n: -1, pi: pi, lv: lv, t: t.slice(0, 120), kind: "h", y: it.y }); }
				else out.push({ id: it.id, n: -1, pi: pi, lv: 4, ind: Math.min(4, lv + 1), t: t.length > 70 ? t.slice(0, 68) + "\u2026" : t, kind: "p", y: it.y });
			});
		});
		return out;
	}
	function tocTarget(it) {
		var el = blockEl(it.id); if (!el) return null;
		if (it.pi >= 0) { var pt = boxParts(el)[it.pi]; if (pt) return { box: el, el: pt }; }
		if (it.n >= 0) { var h = el.querySelectorAll(".nt-tx h1, .nt-tx h2, .nt-tx h3")[it.n]; if (h) return { box: el, el: h }; }
		return { box: el, el: el };
	}
	function goTo(it) {
		var t = tocTarget(it); if (!t) return;
		var sr = scroll.getBoundingClientRect(), er = t.el.getBoundingClientRect();
		var top = scroll.scrollTop + er.top - sr.top - 40, left = scroll.scrollLeft;
		if (er.left < sr.left + 10 || er.left > sr.right - 80) left = scroll.scrollLeft + er.left - sr.left - 40;
		scroll.scrollTo({ top: Math.max(0, top), left: Math.max(0, left), behavior: "smooth" });
		t.el.classList.remove("nt-flash"); void t.el.offsetWidth; t.el.classList.add("nt-flash");
		setTimeout(function () { t.el.classList.remove("nt-flash"); }, 1700);
		if (narrow()) setToc(false);
	}
	$("nt-toclist").addEventListener("click", function (e) { var b = e.target.closest(".nt-tocit"); if (b && tocItems[+b.dataset.i]) goTo(tocItems[+b.dataset.i]); });
	$("nt-toclist").addEventListener("keydown", function (e) {
		var b = e.target.closest(".nt-tocit"); if (!b) return;
		if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); var n = e.key === "ArrowDown" ? b.nextElementSibling : b.previousElementSibling; if (n) n.focus(); }
	});
	/* which part is at the top of the screen: the last item whose place is above the top quarter */
	function tocSpy() {
		if (!ui.toc || !tocItems.length) return;
		var sr = scroll.getBoundingClientRect(), line = sr.top + Math.min(90, sr.height * 0.25), on = 0;
		tocItems.forEach(function (it, i) { var t = tocTarget(it); if (t && t.el.getBoundingClientRect().top <= line) on = i; });
		$("nt-toclist").querySelectorAll(".nt-tocit").forEach(function (b, i) { var is = i === on; if (b.classList.contains("is-on") !== is) { b.classList.toggle("is-on", is); if (is) { var lr = $("nt-toclist").getBoundingClientRect(), r = b.getBoundingClientRect(); if (r.top < lr.top || r.bottom > lr.bottom) b.scrollIntoView({ block: "nearest" }); } } });
	}
	scroll.addEventListener("scroll", function () { if (ui.toc) { clearTimeout(tocSpy._t); tocSpy._t = setTimeout(tocSpy, 60); } }, { passive: true });

	/* ---------- title ---------- */
	$("nt-title").addEventListener("input", function () { var m = page && N.find(L.pages, page.id); if (!m) return; m.title = this.value.slice(0, 300); m.u = now(); touchLib(); clearTimeout(this._t); this._t = setTimeout(paintPages, 250); });
	$("nt-title").addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); var s = { x: 54, y: 110 }; var first = page.blocks.filter(function (b) { return b.t === "text"; }).sort(function (a, b) { return a.y - b.y; })[0]; if (first) blockEl(first.id).querySelector(".nt-tx").focus(); else newTextAt(s); } });

	/* ---------- one-key shortcuts you can change (Keyboard shortcuts window); saved in ui.keys = {action: key} ---------- */
	var KEY_DEF = [["type", "Type tool", "t"], ["pen", "Pen (the last one used)", "p"], ["eraser", "Eraser (while held)", "e"], ["lasso", "Lasso", "l"], ["laser", "Laser pointer", "k"], ["hand", "Move the page", "h"],
		["bar", "Small / whole toolbar", "b"], ["panes", "Notebook and page lists", "\\"], ["toc", "Contents of this page", "o"], ["help", "How Notes works", "?"], ["keys", "Keyboard shortcuts", "/"]];
	var KEY_RUN = {
		type: function () { setTool("type"); }, pen: function () { setTool("pen", ui.pens[ui.pen] && ui.pens[ui.pen].k === "pen" ? ui.pen : 0); },
		eraser: function () { setTool("eraser"); }, lasso: function () { setTool("lasso"); }, laser: function () { setTool("laser"); }, hand: function () { setTool("hand"); },
		bar: function () { setBar(!!ui.nobar); }, panes: function () { setPanes(!ui.panes); }, toc: function () { setToc(!ui.toc); },
		help: function () { openPop("nt-helpp"); }, keys: function () { paintKeys(); openPop("nt-keysp"); }
	};
	var KEY_BAN = /^([1-9 ]|tab|enter|escape|backspace|delete|arrow\w+|shift|control|alt|meta|capslock|r)$/i, keyWait = "";
	function keyOf(a) { var c = ui.keys && Object.prototype.hasOwnProperty.call(ui.keys, a) ? ui.keys[a] : null; if (c != null) return c; var d = KEY_DEF.filter(function (x) { return x[0] === a; })[0]; return d ? d[2] : ""; }
	function keyAction(k) { for (var i = 0; i < KEY_DEF.length; i++) if (keyOf(KEY_DEF[i][0]) === k) return KEY_DEF[i][0]; return ""; }
	function keyLabel(k) { return !k ? "" : k === " " ? "Space" : k.length === 1 ? k.toUpperCase() : k; }
	function paintKeys() {
		var h = KEY_DEF.map(function (d) {
			var k = keyOf(d[0]), w = keyWait === d[0];
			return '<div class="nt-krow"><span>' + esc(d[1]) + '</span><button type="button" class="nt-b nt-kbtn' + (w ? " is-wait" : "") + '" data-k="' + d[0] + '">' + (w ? "Press a key…" : k ? "<kbd>" + esc(keyLabel(k)) + "</kbd>" : "<i>none</i>") + "</button>" +
				(k ? '<button type="button" class="nt-b nt-kx" data-kx="' + d[0] + '" title="No key for this">✕</button>' : '<span class="nt-kx"></span>') + "</div>";
		}).join("");
		$("nt-keylist").innerHTML = h;
		$("nt-keynote").textContent = "";
		root.querySelectorAll("[data-keyof]").forEach(function (el) { el.textContent = keyLabel(keyOf(el.dataset.keyof)) || "–"; });
	}
	/* on a Mac the page's "Ctrl" is Cmd; on a PC keyboard plugged into a Mac that key says Windows (tick in the shortcuts windows, ui.pckb) */
	var MAC = /Mac/.test(navigator.platform || "");
	function keyMode() { return !MAC ? "" : ui.pckb ? "pc" : "mac"; }
	function paintKeyNames() {
		if (!MAC) return; var m = keyMode();
		function put(el, at) { var k = "ntKey" + at, was = at === "Text" ? el.textContent : el.getAttribute(at.toLowerCase()); if (el.dataset[k] == null) el.dataset[k] = was; var t = N.keyText(el.dataset[k], m); if (at === "Text") el.textContent = t; else el.setAttribute(at.toLowerCase(), t); }
		root.querySelectorAll("kbd").forEach(function (el) { if (el.dataset.ntKeyText != null || /^(Ctrl|Alt)$/.test(el.textContent)) put(el, "Text"); });
		["Title", "Placeholder"].forEach(function (at) { root.querySelectorAll("[" + at.toLowerCase() + "]").forEach(function (el) { if (el.dataset["ntKey" + at] != null || /\((Shift\+)?(Ctrl|Alt)[+ ]/.test(el.getAttribute(at.toLowerCase()))) put(el, at); }); });
		root.querySelectorAll("[data-nomac]").forEach(function (el) { el.hidden = true; }); root.querySelectorAll("[data-mac], .nt-pckey").forEach(function (el) { el.hidden = false; });
		root.querySelectorAll("[data-pckey]").forEach(function (el) { el.checked = !!ui.pckb; });
		if (api.recKeys) api.recKeys();
	}
	root.addEventListener("change", function (e) { if (e.target.matches && e.target.matches("[data-pckey]")) { ui.pckb = e.target.checked; saveUi(); paintKeyNames(); } });
	$("nt-keylist").addEventListener("click", function (e) {
		var b = e.target.closest("[data-k]"), x = e.target.closest("[data-kx]");
		if (x) { ui.keys = ui.keys || {}; ui.keys[x.dataset.kx] = ""; keyWait = ""; saveUi(); paintKeys(); return; }
		if (b) { keyWait = keyWait === b.dataset.k ? "" : b.dataset.k; paintKeys(); }
	});
	$("nt-keyreset").onclick = function () { ui.keys = {}; keyWait = ""; saveUi(); paintKeys(); $("nt-keynote").textContent = "Every key is back to normal."; };
	window.addEventListener("keydown", function (e) {
		if (!keyWait) return;
		if (/^(Shift|Control|Alt|Meta)$/.test(e.key)) return;
		e.preventDefault(); e.stopPropagation();
		var a = keyWait;
		if (e.key === "Escape") { keyWait = ""; paintKeys(); return; }
		if (e.ctrlKey || e.metaKey || e.altKey || KEY_BAN.test(e.key) || (e.key.length > 1 && !/^F\d{1,2}$/.test(e.key))) { $("nt-keynote").textContent = "Pick a letter, sign or F-key on its own. 1-9, R, Space, Tab, Enter and arrows are kept for other things."; return; }
		var k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
		ui.keys = ui.keys || {};
		var took = "";
		KEY_DEF.forEach(function (d) { if (d[0] !== a && keyOf(d[0]) === k) { ui.keys[d[0]] = ""; took = d[1]; } });
		ui.keys[a] = k; keyWait = ""; saveUi(); paintKeys();
		$("nt-keynote").textContent = took ? keyLabel(k) + " was used for \u201c" + took + "\u201d: that one has no key now." : "";
	}, true);
	$("nt-helpbtn").onclick = function () { paintKeys(); openPop("nt-helpp"); };
	$("nt-keysbtn").onclick = function () { paintKeys(); openPop("nt-keysp"); };
	root.addEventListener("click", function (e) { var a = e.target.closest("[data-openkeys]"); if (a) { e.preventDefault(); paintKeys(); openPop("nt-keysp"); } });

	/* ---------- keys ---------- */
	document.addEventListener("keydown", function (e) {
		if (!root.isConnected || !root.offsetParent && !root.classList.contains("mes-pfill")) return;
		var t = e.target, typing = t && (t.isContentEditable || /^(TEXTAREA|SELECT)$/.test(t.tagName) || t.tagName === "INPUT" && !/^(range|checkbox|radio|button|color|file)$/.test(t.type)), mod = e.ctrlKey || e.metaKey;
		if (e.key === " " && !typing && !spaceHand && INK[ui.tool]) { spaceHand = true; e.preventDefault(); return; }
		if (e.key === " " && spaceHand) { e.preventDefault(); return; }   /* held Space repeats: don't scroll the window */
		// in a text box the device undoes the typing; when it has nothing left, the page's own steps go on from there
		if (mod && !e.altKey && /^[zy]$/i.test(e.key) && t && t.closest && t.closest(".nt-tx")) {
			e.preventDefault(); stepBack(!e.shiftKey && !/y/i.test(e.key)); return;
		}
		if (mod && (e.key === "z" || e.key === "Z") && !typing) { e.preventDefault(); if (e.shiftKey) redoIt(); else undo(); return; }
		if (mod && (e.key === "y" || e.key === "Y") && !typing) { e.preventDefault(); redoIt(); return; }
		if (mod && (e.key === "e" || e.key === "E")) { e.preventDefault(); if (!ui.panes) setPanes(true); $("nt-q").focus(); return; }
		if (mod && e.altKey && (e.code === "KeyN" || e.key === "n" || e.key === "N")) { e.preventDefault(); newPage(); return; }
		if (mod && (e.key === "=" || e.key === "+")) { e.preventDefault(); zoomTo(ui.z * 1.2); return; }
		if (mod && e.key === "-") { e.preventDefault(); zoomTo(ui.z / 1.2); return; }
		if (mod && e.key === "0" && !typing) { e.preventDefault(); zoomTo(1); return; }
		if (mod && (e.key === "k" || e.key === "K") && editing()) { e.preventDefault(); $("nt-fmt").querySelector('[data-cmd="link"]').click(); return; }
		if (mod && (e.key === "c" || e.key === "C") && sel && !typing) { e.preventDefault(); copySel(); return; }
		if (mod && !e.shiftKey && !e.altKey && (e.key === "s" || e.key === "S")) { e.preventDefault(); flushAll().then(function () { if (api.cloud && api.cloud.linked && api.cloud.linked(api.cloudDoc())) api.cloud.save(api.cloudDoc()); else toast("Saved on this device."); }); return; }
		if (e.key === "Escape" && t && t.isContentEditable && t.closest(".nt-tx")) { e.preventDefault(); t.blur(); return; }
		/* Huion / Wacom buttons send plain key presses (E = eraser while held). With a text box focused those used to type an "e"
		   (or replace the selected words). While the pen is near the screen the eraser key is the pen button, not a letter. */
		if (typing && !mod && !e.altKey && t.closest && root.contains(t) && penNear() && !t.closest("#nt-mathp, .nt-ask") && e.key.length === 1 && keyAction(e.key.toLowerCase()) === "eraser") { t.blur(); typing = false; }
		if (typing || mod || e.altKey) return;
		if ((e.key === "Delete" || e.key === "Backspace") && sel) { e.preventDefault(); delSel(); return; }
		if (e.key === "Escape") {
			var open = sel || root.querySelector(".nt-ctx") || Array.prototype.some.call(root.querySelectorAll(".nt-pop, .nt-dd > .nt-menu"), function (p) { return !p.hidden; });
			if (sel) { sel = null; paintSel(); } closeMenus(); root.querySelectorAll(".nt-pop").forEach(function (p) { p.hidden = true; });
			if (open) return;
			if (INK[ui.tool]) { setTool("type"); toast("Back to Type. Esc again leaves the full window."); return; }
			/* the page handles Esc itself (noEsc below): in Type mode it leaves full screen, then Fill window */
			if (document.fullscreenElement) { document.exitFullscreen().catch(function () { }); return; }
			if (root.classList.contains("mes-pfill")) { var fb = Array.prototype.filter.call($("nt-bar").querySelectorAll(".mes-pbtn"), function (b) { return /fill|back to the page/i.test(b.textContent + " " + b.title); })[0]; if (fb) fb.click(); }
			return;
		}
		if (keyWait) return;
		var k = e.key.toLowerCase(), act = keyAction(k);
		var before = plainTool();
		if (act) { e.preventDefault(); if (e.repeat && !(act === "eraser" && ui.tool !== "eraser" && penNear())) return; if (tapErase) { tapErase.keep(act); if (act === "eraser") { holdKey = { code: e.code || k, at: now(), back: tapErase.back, used: false }; if (live && (live.tool === "pen" || live.tool === "laser")) toErase(); return; } } KEY_RUN[act](); }
		else if (/^[1-9]$/.test(k) && ui.pens[+k - 1]) { if (e.repeat) return; setTool("pen", +k - 1); }
		/* a tool key held down is only for as long as it is held (like a pen's side button, which drivers such as Huion's
		   often send as a key press: the eraser used to stay on after the button was let go). A quick tap still switches. */
		if (ui.tool !== before.tool || ui.pen !== before.pen) holdKey = { code: e.code || k, at: now(), back: before, used: false };
		/* a pen button sent as the E key can arrive a moment after the pen touched the glass: the line just started becomes erasing */
		if (ui.tool === "eraser" && live && (live.tool === "pen" || live.tool === "laser")) toErase();
	});
	var holdKey = null;
	function penNear() { return root.classList.contains("nt-penhover") || now() - penSeen < 1200 || !!(live && live.pen); }
	/* Some pen drivers (Huion on a Mac) send the button as one instant key press, down and up together, however long it is held. Letting go
	   that fast can't be a finger, so with the pen near the page the eraser then stays for the next touch and goes back to the pen shortly
	   after the pen is lifted. */
	var tapErase = null;
	function eraseTap(back) {
		var T = 0; clearTimeout(tapErase && tapErase.t);
		function end() { if (live && live.tool === "eraser") { tapErase.arm(); return; } tapErase = null; if (ui.tool === "eraser") { if (back.tool === "pen") setTool("pen", back.pen); else setTool(back.tool); } }
		tapErase = { back: back, t: 0, arm: function (ms) { clearTimeout(T); T = setTimeout(end, ms || 700); tapErase.t = T; }, keep: function (act) { clearTimeout(T); if (act !== "eraser") tapErase = null; } }; tapErase.arm(2500);
	}
	document.addEventListener("keyup", function (e) {
		if (e.key === " ") spaceHand = false;
		if (!holdKey || (e.code || e.key.toLowerCase()) !== holdKey.code) return;
		letGo();
	});
	/* the key goes up in another program when this one is left meanwhile: that never arrives here, and the eraser or lasso stayed on */
	window.addEventListener("blur", function () { spaceHand = false; if (holdKey) { holdKey.used = true; letGo(); } });
	function letGo() {
		var h = holdKey; holdKey = null;
		if (ui.tool === "lasso" && !h.used && now() - h.at < 45 && penNear() && h.back.tool !== "lasso") { once(h.back); return; }
		if (ui.tool === "lasso" && (sel || live && live.tool === "lasso")) { barrelPrev = h.back; return; }   // what was picked while the key was held stays picked; the next touch beside it goes back
		if (ui.tool === "eraser" && now() - h.at < 45 && penNear() && h.back.tool !== "eraser") { eraseTap(h.back); return; }
		/* the eraser key works only while held: a quick press of a pen button mapped to it (Huion) used to leave the eraser
		   on. To keep the eraser on, click its button on the toolbar. */
		if (h.used || now() - h.at > 350 || ui.tool === "eraser") { if (h.back.tool === "pen") setTool("pen", h.back.pen); else setTool(h.back.tool); }
	}

	/* ---------- save menu ---------- */
	/* The toolbar button says where the notes are: "Open / Save" (highlighted) until a notes file in OneDrive, Dropbox,
	   Google Drive or on this computer is linked, then that place's name, with a dot while changes are waiting to be saved
	   there. It used to always say "Save", though the first thing to do on a new computer is to open the notes file. */
	var fileBtnHtml = "";
	function paintState() {
		var l = api.cloud && api.cloud.link && api.cloud.link(api.cloudDoc());
		var where = l ? (l.p === "file" ? l.name : (api.cloud.providers && api.cloud.providers[l.p] ? api.cloud.providers[l.p].name : l.p)) : "";
		var dirty = !!l && api.cloudDirty();
		var el = $("nt-state");
		if (el) el.textContent = "Saved on this device." + (l ? " Also kept in " + where + (dirty ? " (saving soon)." : ".") : "");
		var btn = $("nt-filebtn"); if (!btn) return;
		var short = l ? (l.p === "file" ? "This PC" : where) : "";
		var html = l ? "☁ <span class=\"nt-lbl\">" + esc(short) + "</span> ▾" : "📂 <span class=\"nt-lbl\">Open / Save</span> ▾";   // the ✓ Saved / ● Unsaved chip beside it says the state (cloud-files.js)
		if (html !== fileBtnHtml) { fileBtnHtml = html; btn.innerHTML = html; }
		btn.classList.toggle("nt-needcloud", !l);
		btn.title = l ? (dirty ? "Changes are being saved to " : "Your notes are saved to ") + where + ". Click for more." : "Open your notes from OneDrive, Dropbox or Google Drive, or save these notes there";
	}
	$("nt-filemenu").addEventListener("click", function (e) {
		var b = e.target.closest("[data-file]"); if (!b) return; closeMenus(); var k = b.dataset.file;
		if (k === "backup") api.downloadBackup();
		else if (k === "keep") { if (api.cloud && api.cloud.keep) { api.cloud.auto(true); api.cloud.keep(); } else toast("The cloud script did not load. Reload the page."); }
		else if (k === "cloudopen") { if (api.cloud && api.cloud.open) api.cloud.open(); else toast("The cloud script did not load. Reload the page."); }
		else if (k === "restore") { $("nt-fany").dataset.only = "mesnotes"; $("nt-fany").click(); }
		else if (k === "print") printPage();
		else if (k === "html") pageHtmlFile();
		else if (k === "import") openPop("nt-impp");
		else if (k === "versions") api.history.open("ver", page ? { page: page.id } : { sec: cur.sec });
		else if (k === "trash") api.history.open("trash");
		else if (k === "daily") api.dailyFolder();
	});
	/* print: the page's boxes plus its ink drawn as one picture at full size */
	function inkPicture(scale) {
		var b = N.bounds(page, heights()), w = Math.max(10, Math.ceil(b.w + 20)), h = Math.max(10, Math.ceil(b.h + 20)), k = Math.min(scale || 2, 16000 / w, 16000 / h);
		var c = document.createElement("canvas"); c.width = Math.round(w * k); c.height = Math.round(h * k); var x = c.getContext("2d"); x.setTransform(k, 0, 0, k, 0, 0);
		var dk = ui.light; ui.light = true; page.ink.forEach(function (s) { if (s.k === "hl") strokeOn(x, s); }); page.ink.forEach(function (s) { if (s.k !== "hl") strokeOn(x, s); }); ui.light = dk;
		return { url: c.toDataURL("image/png"), w: w, h: h };
	}
	function pageClone() {
		syncAllText();
		var m = N.find(L.pages, page.id) || {}, ink = inkPicture(2), d = N.dateText(m.c || now());
		var box = document.createElement("div"); box.id = "nt-print"; box.style.cssText = "position:relative;font:16px/1.45 system-ui,Arial,sans-serif;color:#111;background:#fff;";
		box.innerHTML = '<h1 style="font-size:26px;font-weight:400;margin:0 0 4px">' + esc(m.title || "Untitled page") + '</h1><div style="font-size:12px;color:#666;margin-bottom:12px">' + esc(d.date + "  " + d.time) + "</div>";
		var area = document.createElement("div"); area.style.cssText = "position:relative;width:" + ink.w + "px;height:" + ink.h + "px;"; box.appendChild(area);
		blocksEl.querySelectorAll(".nt-blk").forEach(function (el) { var c = el.cloneNode(true); c.querySelectorAll(".nt-bh,.nt-bw,.nt-bc").forEach(function (x) { x.remove(); }); c.querySelectorAll("[contenteditable]").forEach(function (x) { x.removeAttribute("contenteditable"); }); c.style.position = "absolute"; c.style.border = "0"; area.appendChild(c); });
		var im = new Image(); im.src = ink.url; im.style.cssText = "position:absolute;left:0;top:0;width:" + ink.w + "px;height:" + ink.h + "px;pointer-events:none;"; area.appendChild(im);
		return box;
	}
	/* the page as it goes to paper: put in (true) or taken away (false). A page wider than the paper is made smaller, so nothing is cut off at the right */
	function paper(on) {
		var old = $("nt-print"); if (old) old.remove(); document.body.classList.remove("nt-printing"); if (!on || !page) return Promise.resolve(false);
		var box = pageClone(), w = parseFloat(box.lastChild.style.width) || 0; if (w > 720) box.style.zoom = Math.max(0.3, 720 / w).toFixed(3);
		document.body.appendChild(box); document.body.classList.add("nt-printing");
		var st = document.createElement("style"); st.textContent = "@page{margin:12mm}@media print{#nt-print *{color:#111 !important}#nt-print .nt-tx a{color:#1d4ed8 !important}#nt-print .nt-blk{border:0 !important}}"; box.appendChild(st);
		return Promise.all(Array.prototype.map.call(box.querySelectorAll("img"), function (i) { return i.decode ? i.decode().catch(function () { }) : 0; })).then(function () { return true; });
	}
	function printPage() {
		if (!page) return;
		paper(true).then(function () { return new Promise(function (res) { setTimeout(res, 120); }); }).then(function () { window.print(); setTimeout(function () { paper(false); }, 500); });
	}
	function pageHtmlFile() {
		if (!page) return; var box = pageClone(), imgs = box.querySelectorAll("img.nt-im, video, .nt-tx img[data-key]"), m = N.find(L.pages, page.id) || {};
		var jobs = Array.prototype.map.call(imgs, function (el) { var ik = el.getAttribute("data-key"), b = ik ? { key: ik } : N.find(page.blocks, el.closest(".nt-blk").dataset.id); if (!b || !b.key) return Promise.resolve(); return blobGet(b.key).then(function (bl) { if (!bl) return; return new Promise(function (res) { var fr = new FileReader(); fr.onload = function () { el.setAttribute("src", fr.result); res(); }; fr.readAsDataURL(bl); }); }); });
		Promise.all(jobs).then(function () {
			var html = '<!DOCTYPE html><html><head><meta charset="utf-8"><title>' + esc(m.title || "Note") + '</title><style>body{margin:24px;font:16px/1.45 system-ui,Arial,sans-serif}.nt-blk img,.nt-blk video{width:100%;height:100%;object-fit:contain}.nt-emb iframe{width:100%;height:100%;border:0}.nt-tx{padding:3px 6px}</style></head><body>' + box.outerHTML + "</body></html>";
			download(new Blob([html], { type: "text/html" }), (m.title || "note").replace(/[\\/:*?"<>|]+/g, "-").slice(0, 80) + ".html");
		});
	}
	function download(blob, name) { var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 3000); }

	/* ---------- api for record.js / import.js ---------- */
	var api = {
		N: N, root: root, stage: stage, toast: toast, esc: esc, $: $, ui: ui, saveUi: saveUi, download: download,
		recOn: function (on) { root.classList.toggle("nt-recording", !!on); setTimeout(function () { layout(); drawInkNow(); }, 0); }, showBar: function () { setBar(true); },
		lib: function () { return L; }, cur: cur, page: function () { return page; }, setPanes: function (on) { ui.panes = on; paintPanes(); }, panesOn: function () { return ui.panes; }, ask: ask,
		blobPut: blobPut, blobGet: blobGet, blobKeys: blobKeys, blobDel: blobDel, kvGet: kvGet, addBlob: addBlob, pagePut: pagePut, pageGet: pageGet, pagesAll: pagesAll, pageDel: pageDel, kvPut: kvPut, flushAll: flushAll, sanitize: sanitize, imgSize: imgSize,
		openPop: openPop, closePop: closePop, newPage: newPage, openPage: openPage, openSec: openSec, openBook: openBook, addBlock: addBlock, layout: layout, touchPage: touchPage, touchLib: touchLib,
		snap: snap, tell: tell, touchLibQuiet: function () { dirtyLib = true; clearTimeout(libTimer); libTimer = setTimeout(flushLib, 50); }, busy: function () { return !!live || now() - inkAt < 2500; }, pullPage: pullPage, repaintLib: repaintLib, now: now, strokeOn: strokeOn, picsUnder: function (el) { return isDark() ? picsUnder(el) : []; }, blockHtml: blockHtml, placeBlock: placeBlock, blobUrl: blobUrl, typeset: typeset, menuAt: menuAt, changed: changed, paintPages: paintPages, renderPage: renderPage, localizeAll: localizeAll, onChange: function (f) { changeHooks.push(f); },
		cloud: null, cloudDoc: function () { return null; }, cloudDirty: function () { return false; }
	};
	api.paper = paper; api.openIn = openIn; api.editMath = editMath; api.eqHtml = eqHtml; api.printPage = printPage; api.pageHtmlFile = pageHtmlFile; api.undo = undo; api.redo = redoIt; api.stepBack = stepBack; api.zoomTo = zoomTo; api.editing = editing;
	api.paintState = paintState;
	api.keyName = function (k) { return N.keyName(k, keyMode()); }; paintKeyNames();
	window.MESNotesApp = api;

	/* ---------- start ---------- */
	paintTools(); paintPanes();
	Promise.all([kvGet("lib").catch(function () { return null; }), idb().catch(function (e) { toast(e.message); })]).then(function (r) {
		var fresh = !r[0];
		L = N.normalize(r[0] || null);
		try { var c = JSON.parse(sessionStorage.getItem("mes-notes:cur") || localStorage.getItem("mes-notes:cur") || "null"); if (c) cur = Object.assign(cur, c); api.cur = cur; } catch (e) { /* ignore */ }
		/* ?page=<id> (links on mes.fm/notes-record): open that page */
		var pm = /[?&]page=([\w-]+)/.exec(location.search), pp = pm && N.find(L.pages, pm[1]), ps = pp && N.find(L.secs, pp.sec);
		if (pm) { try { history.replaceState(history.state, "", location.pathname + location.hash); } catch (e) { /* ignore */ } }
		if (ps) { cur.page = pp.id; cur.sec = ps.id; cur.book = ps.book; }
		if (!N.find(L.books, cur.book)) cur.book = L.books[0].id;
		if (!N.find(L.secs, cur.sec) || N.find(L.secs, cur.sec).book !== cur.book) cur.sec = (N.secsOf(L, cur.book)[0] || {}).id || "";
		paintBook(); paintSecs();
		if (fresh) { kvPut("lib", L); return welcome(); }
		return openSec(cur.sec);
	}).then(function () {
		if (window.NTHistory) window.NTHistory(api);
		/* no screen recording in the app */
		if (window.NTImport) window.NTImport(api);
		paintState();
		if (window.MESPanel) window.MESPanel.add(root, { bar: $("nt-bar"), noEsc: true, onChange: function () { setTimeout(function () { layout(); drawInkNow(); }, 60); } });
	});
	function welcome() {
		var t = now(), m = { id: N.uid(), sec: cur.sec, title: "Welcome to MES Notes", lv: 0, o: 1, c: t, u: t };
		L.pages.push(m); touchLib();
		var p = N.emptyPage(m.id, t);
		p.blocks.push({ id: N.uid(), t: "text", x: 16, y: 110, w: Math.round(Math.min(620, stage.clientWidth - 44)), html: "<h2>How it works</h2><ul><li><b>Type:</b> tap anywhere on the page and start typing. Drag the bar above a box to move it.</li><li><b>Write:</b> pick a pen at the top and write with your finger or a pen. Tap the same pen again for its colour and size. ⌫ erases, ◌ lassos ink to move it.</li><li><b>Move around:</b> drag with two fingers, pinch to zoom, or pick ✋.</li><li><b>Add:</b> use <b>＋ Insert</b> for pictures, videos, equations and PDF pages to write on.</li><li><b>Lists</b> at the side holds your notebooks, sections and pages.</li><li>Everything is saved on this device by itself. <b>📂</b> at the end of the toolbar prints, exports and brings in files.</li></ul>" });
		if (stage.clientWidth > 900) p.ink.push({ id: N.uid(), k: "pen", c: "#d62828", s: 2.4, p: [700, 150, 0.5, 760, 140, 0.5, 820, 150, 0.5, 860, 175, 0.5] });
		return pagePut(p).then(function () { return openSec(cur.sec); });
	}
})();
