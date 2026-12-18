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

/* MES App Store Screenshot Maker: pure layout, colour and project maths (no DOM). node: tool_apps_src/app-screenshots-tests.js */
(function (root) {
	"use strict";

	/* ---------- output sizes (px), checked 2026-12-18 against Apple's and Google's help pages ---------- */
	var SIZES = [
		{ id: "ios69", label: "iPhone 6.9\"", w: 1320, h: 2868, store: "App Store", note: "Required for iPhone apps (also covers 6.7\" and 6.5\")." },
		{ id: "ios65", label: "iPhone 6.5\"", w: 1284, h: 2778, store: "App Store", note: "Older required size; still accepted." },
		{ id: "ipad13", label: "iPad 13\"", w: 2064, h: 2752, store: "App Store", note: "Required when the app runs on iPad." },
		{ id: "play", label: "Google Play phone", w: 1080, h: 1920, store: "Google Play", note: "9:16, 1080 px wide. Play wants 2 to 8 phone screenshots." },
		{ id: "play7", label: "Google Play 7\" tablet", w: 1200, h: 1920, store: "Google Play", note: "Optional tablet screenshots." },
		{ id: "feature", label: "Google Play feature graphic", w: 1024, h: 500, store: "Google Play", note: "One picture, made from the first slide." }
	];
	function sizeById(id) { for (var i = 0; i < SIZES.length; i++) if (SIZES[i].id === id) return SIZES[i]; return SIZES[0]; }

	var LAYOUTS = [
		["top", "Caption on top"],
		["bottom", "Caption at the bottom"],
		["tilt", "Tilted phone"],
		["two", "Two phones"],
		["pano", "Phone across two slides"],
		["big", "Big phone, small caption"]
	];
	var FRAMES = [["iphone", "iPhone"], ["android", "Android phone"], ["tablet", "Tablet"], ["none", "No frame"]];
	var BGS = [["grad", "Gradient"], ["blobs", "Soft blobs"], ["solid", "Solid colour"]];
	var FONTS = [
		["system", "Clean (system)", "-apple-system, 'SF Pro Display', 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"],
		["rounded", "Rounded", "ui-rounded, 'SF Pro Rounded', 'Arial Rounded MT Bold', 'Nunito', 'Segoe UI', sans-serif"],
		["serif", "Serif", "Georgia, 'Times New Roman', serif"],
		["condensed", "Condensed", "'Avenir Next Condensed', 'Arial Narrow', 'Roboto Condensed', sans-serif"],
		["mono", "Monospace", "ui-monospace, Menlo, Consolas, monospace"]
	];
	function fontStack(id) { for (var i = 0; i < FONTS.length; i++) if (FONTS[i][0] === id) return FONTS[i][2]; return FONTS[0][2]; }

	/* ---------- colour ---------- */
	function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
	function hexToRgb(h) {
		h = String(h || "").trim().replace(/^#/, "");
		if (/^[0-9a-f]{3}$/i.test(h)) h = h.replace(/./g, function (c) { return c + c; });
		if (!/^[0-9a-f]{6}$/i.test(h)) return null;
		return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
	}
	function rgbToHex(c) { return "#" + c.map(function (v) { v = clamp(Math.round(v), 0, 255); return (v < 16 ? "0" : "") + v.toString(16); }).join(""); }
	function rgbToHsl(c) {
		var r = c[0] / 255, g = c[1] / 255, b = c[2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, h = 0, s = 0, d = mx - mn;
		if (d > 1e-9) {
			s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
			h = mx === r ? ((g - b) / d + (g < b ? 6 : 0)) : mx === g ? ((b - r) / d + 2) : ((r - g) / d + 4);
			h *= 60;
		}
		return [h, s, l];
	}
	function hslToRgb(h, s, l) {
		h = ((h % 360) + 360) % 360 / 360;
		if (s <= 0) return [l * 255, l * 255, l * 255];
		var q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
		function t(x) { x = (x + 1) % 1; return x < 1 / 6 ? p + (q - p) * 6 * x : x < 0.5 ? q : x < 2 / 3 ? p + (q - p) * (2 / 3 - x) * 6 : p; }
		return [t(h + 1 / 3) * 255, t(h) * 255, t(h - 1 / 3) * 255];
	}
	function mix(a, b, t) { var A = hexToRgb(a), B = hexToRgb(b); return rgbToHex([0, 1, 2].map(function (i) { return A[i] + (B[i] - A[i]) * t; })); }
	function lum(hex) {
		var c = hexToRgb(hex).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
		return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
	}
	function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
	function readableOn(bg) { return contrast(bg, "#ffffff") >= contrast(bg, "#111827") ? "#ffffff" : "#111827"; }
	function withL(hex, l, sMin, sMax) { var h = rgbToHsl(hexToRgb(hex)); return rgbToHex(hslToRgb(h[0], clamp(h[1], sMin == null ? 0 : sMin, sMax == null ? 1 : sMax), l)); }
	/* darken (or lighten) until the text has at least `ratio` contrast on bg */
	function ensureContrast(fg, bg, ratio) {
		var h = rgbToHsl(hexToRgb(fg)), dark = lum(bg) > 0.35, l = h[2], out = fg;
		for (var i = 0; i < 40 && contrast(out, bg) < ratio; i++) { l = clamp(l + (dark ? -0.025 : 0.025), 0, 1); out = rgbToHex(hslToRgb(h[0], h[1], l)); }
		return out;
	}

	/* most common strong colour of a picture (RGBA bytes); used to pick the brand colour */
	function pickBrand(px, fallback) {
		var bins = new Float64Array(24), sum = [], n = 0, tot = 0, i, b;
		for (i = 0; i < 24; i++) sum.push([0, 0, 0, 0]);
		for (i = 0; i + 3 < px.length; i += 4) {
			if (px[i + 3] < 128) continue;
			tot++;
			var hsl = rgbToHsl([px[i], px[i + 1], px[i + 2]]);
			if (hsl[1] < 0.35 || hsl[2] < 0.2 || hsl[2] > 0.8) continue;
			var w = hsl[1] * (1 - Math.abs(hsl[2] - 0.5) * 1.6);
			b = Math.floor(hsl[0] / 15) % 24;
			bins[b] += w; sum[b][0] += px[i] * w; sum[b][1] += px[i + 1] * w; sum[b][2] += px[i + 2] * w; sum[b][3] += w; n++;
		}
		if (!tot || n < tot * 0.004) return fallback || "#3b6fd8";
		var best = 0;
		for (i = 1; i < 24; i++) if (bins[i] + bins[(i + 23) % 24] * 0.5 + bins[(i + 1) % 24] * 0.5 > bins[best] + bins[(best + 23) % 24] * 0.5 + bins[(best + 1) % 24] * 0.5) best = i;
		var s = sum[best], c = [s[0] / s[3], s[1] / s[3], s[2] / s[3]], h = rgbToHsl(c);
		return rgbToHex(hslToRgb(h[0], clamp(h[1], 0.45, 0.85), clamp(h[2], 0.4, 0.55)));
	}

	/* background + text colours for one slide */
	function palette(brand, dark) {
		brand = hexToRgb(brand) ? brand : "#3b6fd8";
		var P = {};
		if (dark) {
			P.bg1 = mix(withL(brand, 0.16, 0.2, 0.7), "#0b0f19", 0.35);
			P.bg2 = mix(withL(brand, 0.28, 0.25, 0.8), "#0b0f19", 0.25);
			P.blob = [withL(brand, 0.45, 0.4, 0.9), withL(rgbToHex(hslToRgb(rgbToHsl(hexToRgb(brand))[0] + 40, 0.6, 0.45)), 0.42), withL(brand, 0.3)];
			P.head = "#ffffff";
			P.pill = withL(brand, 0.62, 0.45, 0.9);
		} else {
			P.bg1 = mix(brand, "#ffffff", 0.9);
			P.bg2 = mix(brand, "#ffffff", 0.72);
			P.blob = [mix(brand, "#ffffff", 0.55), mix(rgbToHex(hslToRgb(rgbToHsl(hexToRgb(brand))[0] + 40, 0.65, 0.6)), "#ffffff", 0.55), mix(brand, "#ffffff", 0.75)];
			P.head = ensureContrast(withL(brand, 0.2, 0.3, 0.8), P.bg1, 7);
			P.pill = withL(brand, 0.45, 0.45, 0.85);
		}
		P.pillText = readableOn(P.pill);
		if (contrast(P.pill, P.pillText) < 4.5) P.pill = ensureContrast(P.pill, P.pillText, 4.5);
		P.solid = P.bg1;
		return P;
	}

	/* soft blobs: seeded so a slide always looks the same */
	function rng(seed) { var a = (seed >>> 0) || 1; return function () { a = (a + 0x6d2b79f5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
	function blobs(seed, W, H) {
		var r = rng(seed * 7919 + 13), out = [];
		for (var i = 0; i < 3; i++) out.push({ x: W * (0.1 + r() * 0.8), y: H * (i === 0 ? 0.05 + r() * 0.25 : 0.35 + r() * 0.6), r: Math.max(W, H) * (0.28 + r() * 0.2), c: i });
		return out;
	}

	/* ---------- text ---------- */
	/* greedy word wrap; measure(text) -> width in px at the size used */
	function wrap(text, maxW, measure) {
		var lines = [];
		String(text || "").split(/\n/).forEach(function (para) {
			var words = para.split(/\s+/).filter(Boolean), line = "";
			if (!words.length) { lines.push(""); return; }
			words.forEach(function (w) {
				var t = line ? line + " " + w : w;
				if (!line || measure(t) <= maxW) line = t; else { lines.push(line); line = w; }
			});
			lines.push(line);
		});
		while (lines.length && lines[lines.length - 1] === "") lines.pop();
		return lines;
	}
	/* biggest size from `size` down to 55% that fits in maxLines lines and maxW;
	   measureAt(text, px) -> width */
	function fitText(text, maxW, size, maxLines, measureAt) {
		var s = size, lines;
		for (var i = 0; i < 30; i++) {
			lines = wrap(text, maxW, function (t) { return measureAt(t, s); });
			var widest = 0; lines.forEach(function (l) { widest = Math.max(widest, measureAt(l, s)); });
			if (lines.length <= maxLines && widest <= maxW + 0.5) break;
			if (s <= size * 0.55) break;
			s = Math.max(size * 0.55, s * 0.94);
		}
		return { size: s, lines: lines };
	}

	/* ---------- phone frames ---------- */
	var FRAME = {
		iphone: { bez: 0.042, r: 0.16, island: true },
		android: { bez: 0.03, r: 0.09, hole: true },
		tablet: { bez: 0.035, r: 0.055 },
		none: { bez: 0, r: 0.06 }
	};
	/* frame of width fw around a screenshot of h/w = aspect */
	function frameGeom(kind, fw, aspect) {
		var F = FRAME[kind] || FRAME.iphone, bez = fw * F.bez, sw = fw - 2 * bez, sh = sw * aspect;
		return { kind: kind in FRAME ? kind : "iphone", w: fw, h: sh + 2 * bez, bez: bez, r: fw * F.r, sr: Math.max(fw * F.r - bez, fw * 0.03), sw: sw, sh: sh, island: !!F.island, hole: !!F.hole };
	}
	/* frame width so the whole frame fits in maxW x maxH */
	function fitFrame(kind, aspect, maxW, maxH) {
		var F = FRAME[kind] || FRAME.iphone, k = (1 - 2 * F.bez) * aspect + 2 * F.bez; /* frame h per frame w */
		return Math.max(1, Math.min(maxW, maxH / k));
	}

	/* ---------- slide layout ----------
	   s = slide {head, sub, layout, aspect, aspect2}, size = {w, h}, opts = {frame, headScale, subScale, measureAt(text, px, bold) -> width}
	   region = {x0, x1} part of the slide this slide's own content may use (narrower when a neighbour's phone spills in).
	   Returns {cap: {x, y, w, align, head: {size, lines, lh, y}, sub: {size, lines?, x, y, w, h, padX} | null, bottom}, phones: [{x, y, w, h, rot, g, img}] } */
	function captionBlock(s, x, y, w, align, base, opts) {
		var m = opts.measureAt, hs = base * 0.095 * (opts.headScale || 1), ss = base * 0.044 * (opts.subScale || 1);
		var head = s.head ? fitText(s.head, w, hs, 3, function (t, px) { return m(t, px, true); }) : { size: hs, lines: [] };
		var lh = head.size * 1.12, cap = { x: x, y: y, w: w, align: align, head: { size: head.size, lines: head.lines, lh: lh, y: y }, sub: null };
		var yy = y + head.lines.length * lh;
		if (s.sub) {
			var padX = ss * 0.95, sub = fitText(s.sub, w - 2 * padX, ss, 2, function (t, px) { return m(t, px, false); });
			var tw = 0; sub.lines.forEach(function (l) { tw = Math.max(tw, m(l, sub.size, false)); });
			var ph = sub.lines.length * sub.size * 1.25 + sub.size * 0.85, pw = tw + 2 * padX;
			var py = yy + (head.lines.length ? base * 0.03 : 0), px0 = align === "left" ? x : align === "right" ? x + w - pw : x + (w - pw) / 2;
			cap.sub = { size: sub.size, lines: sub.lines, x: px0, y: py, w: pw, h: ph, padX: padX, lh: sub.size * 1.25 };
			yy = py + ph;
		}
		cap.bottom = yy;
		cap.height = yy - y;
		return cap;
	}

	function layout(s, size, opts, region) {
		var W = size.w, H = size.h, x0 = region ? region.x0 : 0, x1 = region ? region.x1 : W, RW = x1 - x0;
		var base = Math.min(W, H * 0.62), pad = base * 0.07, kind = s.layout || "top", frame = s.frame || opts.frame || "iphone";
		var a1 = s.aspect || 2.17, a2 = s.aspect2 || a1, out = { phones: [], cap: null, kind: kind };
		if (size.id === "feature" || W > H) return layoutWide(s, size, opts);
		var capW = RW - 2 * pad, cap, fw, g, top;
		if (kind === "bottom") {
			cap = captionBlock(s, x0 + pad, 0, capW, "center", base, opts);
			var capTop = H - pad * 1.1 - cap.height;
			cap = captionBlock(s, x0 + pad, capTop, capW, "center", base, opts);
			top = pad * 0.9;
			fw = fitFrame(frame, a1, RW * 0.8, capTop - top - pad * 0.6);
			g = frameGeom(frame, fw, a1);
			out.phones.push({ x: x0 + (RW - g.w) / 2, y: top, w: g.w, h: g.h, rot: 0, g: g, img: 0 });
		} else if (kind === "pano") {
			cap = captionBlock(s, x0 + pad, pad * 1.25, Math.min(capW, W * 0.78), "left", base, opts);
			top = cap.bottom + pad * 0.8;
			fw = Math.max(W * 0.62, fitFrame(frame, a1, W * 0.82, H - top - pad * 0.5));
			g = frameGeom(frame, fw, a1);
			out.phones.push({ x: W - g.w * 0.5, y: top, w: g.w, h: g.h, rot: 0, g: g, img: 0, spill: true });
		} else {
			cap = captionBlock(s, x0 + pad, pad * 1.25, capW, "center", base, opts);
			top = cap.bottom + pad * (kind === "big" ? 0.6 : 0.85);
			var room = H - top - pad * 0.6;
			if (kind === "two") {
				fw = Math.max(RW * 0.5, fitFrame(frame, a1, RW * 0.6, room));
				var g1 = frameGeom(frame, fw * 0.92, a2), g2 = frameGeom(frame, fw, a1);
				out.phones.push({ x: x0 + RW * 0.06, y: top + room * 0.08, w: g1.w, h: g1.h, rot: -4, g: g1, img: 1 });
				out.phones.push({ x: x1 - RW * 0.06 - g2.w, y: top, w: g2.w, h: g2.h, rot: 3, g: g2, img: 0 });
			} else {
				var wMax = kind === "big" ? 0.92 : kind === "tilt" ? 0.86 : 0.8, wMin = kind === "big" ? 0.82 : 0.62;
				if (region && region.x0 > 0) { wMax = 0.96; wMin = 0.86; } /* a neighbour's phone spills in: use the space that is left */
				fw = fitFrame(frame, a1, RW * wMax, room);
				if (fw < RW * wMin) fw = RW * wMin; /* too tall to fit: let it run off the bottom */
				g = frameGeom(frame, fw, a1);
				out.phones.push({ x: x0 + (RW - g.w) / 2 + (kind === "tilt" ? RW * 0.03 : 0), y: top + (kind === "tilt" ? pad * 0.3 : 0), w: g.w, h: g.h, rot: kind === "tilt" ? -7 : 0, g: g, img: 0 });
			}
		}
		out.cap = cap;
		return out;
	}
	/* landscape (feature graphic 1024x500): caption left, phone right running off the bottom */
	function layoutWide(s, size, opts) {
		var W = size.w, H = size.h, base = H * 1.2, pad = H * 0.09, frame = s.frame || opts.frame || "iphone", a1 = s.aspect || 2.17;
		var capW = W * 0.52, cap = captionBlock(s, pad * 1.2, 0, capW, "left", base, opts);
		cap = captionBlock(s, pad * 1.2, Math.max(pad, (H - cap.height) / 2), capW, "left", base, opts);
		var fw = Math.min(W * 0.26, (H * 1.15) / ((1 - 2 * (FRAME[frame] || FRAME.iphone).bez) * a1 + 0.08)), g = frameGeom(frame, fw, a1);
		return { kind: "wide", cap: cap, phones: [{ x: W * 0.66, y: H * 0.12, w: g.w, h: g.h, rot: -6, g: g, img: 0 }] };
	}

	/* the slide plus any phone spilling in from the slide before it */
	function slideLayout(slides, i, size, opts) {
		var prev = i > 0 ? slides[i - 1] : null, W = size.w;
		var spillIn = !!(prev && prev.layout === "pano" && W <= size.h);
		var P = spillIn ? layout(prev, size, opts, null) : null, edge = 0;
		if (P) P.phones.forEach(function (p) { if (p.spill) edge = Math.max(edge, p.x + p.w - W); });
		var L = layout(slides[i], size, opts, spillIn ? { x0: Math.min(W * 0.45, edge + W * 0.02), x1: W } : null);
		if (P) P.phones.forEach(function (p) { if (p.spill) L.phones.unshift({ x: p.x - W, y: p.y, w: p.w, h: p.h, rot: p.rot, g: p.g, img: p.img, from: i - 1 }); });
		/* the last slide has no neighbour to spill into: pull a pano phone back in */
		if (slides[i].layout === "pano" && i === slides.length - 1) L.phones.forEach(function (p) { if (p.spill) { p.x = Math.min(p.x, W - p.w - W * 0.05); p.spill = false; } });
		return L;
	}

	/* a drawn status bar (for screenshots taken without one) sits on top of the screenshot: SB = its height / screen width */
	var SB = 0.115;
	function screenAspect(imgAspect, statusBar) { return (imgAspect || 2.17) + (statusBar ? SB : 0); }

	/* rotated box -> axis-aligned bounds (used by tests and for shadows) */
	function rotBounds(p) {
		var a = (p.rot || 0) * Math.PI / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)), cx = p.x + p.w / 2, cy = p.y + p.h / 2;
		var w = p.w * c + p.h * s, h = p.w * s + p.h * c;
		return { x: cx - w / 2, y: cy - h / 2, w: w, h: h };
	}

	/* ---------- project ---------- */
	function slug(t, max) { return String(t || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, max || 40); }
	function fileName(i, slide, size) { var n = String(i + 1); while (n.length < 2) n = "0" + n; var t = slug(slide && slide.head); return n + (t ? "-" + t : "") + "-" + size.w + "x" + size.h + ".png"; }
	function folderName(size) { var l = size.label.indexOf(size.store.split(" ")[0]) === 0 ? size.label : size.store + " " + size.label; return slug(l + " " + size.w + "x" + size.h, 80); }

	var DEF_STYLE = { brand: "", autoBrand: true, frame: "iphone", bg: "grad", font: "system", headScale: 1, subScale: 1, headColor: "", pillColor: "", bold: 800, statusBar: false };
	function newSlide(id) { return { id: id || "s" + Math.random().toString(36).slice(2, 9), img: "", img2: "", aspect: 0, aspect2: 0, head: "", sub: "", layout: "top", dark: false, frame: "" }; }
	function normalize(p) {
		p = p && typeof p === "object" ? p : {};
		var out = { v: 1, name: String(p.name || "My app").slice(0, 80), style: {}, slides: [], sizes: Array.isArray(p.sizes) ? p.sizes.filter(function (id) { return SIZES.some(function (s) { return s.id === id; }); }) : ["ios69", "play"] };
		Object.keys(DEF_STYLE).forEach(function (k) { out.style[k] = p.style && p.style[k] != null ? p.style[k] : DEF_STYLE[k]; });
		out.style.headScale = clamp(Number(out.style.headScale) || 1, 0.5, 1.6);
		out.style.subScale = clamp(Number(out.style.subScale) || 1, 0.5, 1.6);
		out.style.statusBar = !!out.style.statusBar;
		out.style.bold = [400, 600, 700, 800, 900].indexOf(Number(out.style.bold)) >= 0 ? Number(out.style.bold) : 800;
		if (!FRAME[out.style.frame]) out.style.frame = "iphone";
		if (!BGS.some(function (b) { return b[0] === out.style.bg; })) out.style.bg = "grad";
		(Array.isArray(p.slides) ? p.slides : []).slice(0, 20).forEach(function (s) {
			var n = newSlide(String(s.id || "") || null);
			["img", "img2", "head", "sub"].forEach(function (k) { n[k] = String(s[k] || "").slice(0, k === "head" || k === "sub" ? 160 : 80); });
			n.aspect = clamp(Number(s.aspect) || 0, 0, 5); n.aspect2 = clamp(Number(s.aspect2) || 0, 0, 5);
			n.layout = LAYOUTS.some(function (l) { return l[0] === s.layout; }) ? s.layout : "top";
			n.dark = !!s.dark; n.frame = FRAME[s.frame] ? s.frame : "";
			n.color = hexToRgb(s.color) ? s.color : "";
			out.slides.push(n);
		});
		if (!out.sizes.length) out.sizes = ["ios69"];
		return out;
	}

	/* captions people can start from, by slide number */
	var STARTERS = [
		["Your app, clear and simple", "Free, no sign-up"],
		["Everything at a glance", "One tap away"],
		["Read it your way", "Bigger text, dark mode"],
		["Keep what matters", "Saved on your phone"],
		["Share in a tap", "Links, copies, exports"],
		["Made to be easy", "Nothing to learn"]
	];

	var api = {
		SIZES: SIZES, LAYOUTS: LAYOUTS, FRAMES: FRAMES, BGS: BGS, FONTS: FONTS, FRAME: FRAME, STARTERS: STARTERS, DEF_STYLE: DEF_STYLE,
		sizeById: sizeById, fontStack: fontStack, hexToRgb: hexToRgb, rgbToHex: rgbToHex, rgbToHsl: rgbToHsl, hslToRgb: hslToRgb, mix: mix, lum: lum, contrast: contrast,
		readableOn: readableOn, ensureContrast: ensureContrast, pickBrand: pickBrand, palette: palette, blobs: blobs, rng: rng,
		wrap: wrap, fitText: fitText, frameGeom: frameGeom, fitFrame: fitFrame, captionBlock: captionBlock, layout: layout, slideLayout: slideLayout, rotBounds: rotBounds,
		SB: SB, screenAspect: screenAspect, slug: slug, fileName: fileName, folderName: folderName, newSlide: newSlide, normalize: normalize
	};
	if (typeof module !== "undefined" && module.exports) module.exports = api; else root.MESShots = api;
})(this);

/* MES App Store Screenshot Maker: page UI + canvas drawing on top of MESShots (lib.js). */
(function () {
	"use strict";
	var M = window.MESShots, $ = function (id) { return document.getElementById(id); };
	if (!M || !$("as")) return;
	var DB = "mes-app-screenshots", PREF = "mes-app-screenshots:v1";
	var P = M.normalize({}), imgs = {}, cur = 0, pv = "ios69", db = null, saveT = 0, drawT = 0, busy = false;
	var dpr = Math.min(2, window.devicePixelRatio || 1);

	function toast(t) { var el = document.querySelector(".tu-toast") || document.body.appendChild(Object.assign(document.createElement("div"), { className: "tu-toast" })); el.textContent = t; el.classList.add("tu-toast--show"); clearTimeout(toast.t); toast.t = setTimeout(function () { el.classList.remove("tu-toast--show"); }, 2600); }
	function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; }); }

	/* ---------- storage (IndexedDB: kv = project, img = screenshot blobs) ---------- */
	function openDb() {
		return new Promise(function (res) {
			try {
				var r = indexedDB.open(DB, 1);
				r.onupgradeneeded = function () { r.result.createObjectStore("kv"); r.result.createObjectStore("img"); };
				r.onsuccess = function () { db = r.result; res(db); };
				r.onerror = function () { res(null); };
			} catch (e) { res(null); }
		});
	}
	function idb(store, mode, fn) {
		return new Promise(function (res) {
			if (!db) return res(null);
			try { var tx = db.transaction(store, mode), st = tx.objectStore(store), q = fn(st); tx.oncomplete = function () { res(q && q.result); }; tx.onerror = function () { res(null); }; } catch (e) { res(null); }
		});
	}
	function save() { clearTimeout(saveT); saveT = setTimeout(function () { idb("kv", "readwrite", function (st) { return st.put(JSON.parse(JSON.stringify(P)), "project"); }); }, 400); }
	function prefs(o) { try { if (o) localStorage.setItem(PREF, JSON.stringify(o)); else return JSON.parse(localStorage.getItem(PREF) || "{}"); } catch (e) { return {}; } }

	/* ---------- images ---------- */
	function newKey() { return "i" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
	function decode(blob) {
		return new Promise(function (res, rej) {
			var u = URL.createObjectURL(blob), im = new Image();
			im.onload = function () { res(im); };
			im.onerror = function () { URL.revokeObjectURL(u); rej(new Error("not a picture")); };
			im.src = u;
		});
	}
	/* colour of the top rows, for the drawn status bar */
	var tops = {};
	function topOf(key, im) {
		try {
			var c = document.createElement("canvas"); c.width = 16; c.height = 4; var x = c.getContext("2d", { willReadFrequently: true });
			x.drawImage(im, 0, 0, im.naturalWidth, Math.max(1, im.naturalHeight * 0.006), 0, 0, 16, 4);
			var d = x.getImageData(0, 0, 16, 4).data, r = 0, g = 0, b = 0, n = 0;
			for (var i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
			tops[key] = M.rgbToHex([r / n, g / n, b / n]);
		} catch (e) { tops[key] = "#ffffff"; }
	}
	function addImage(blob) {
		var key = newKey();
		return decode(blob).then(function (im) {
			imgs[key] = im; topOf(key, im);
			idb("img", "readwrite", function (st) { return st.put(blob, key); });
			return { key: key, aspect: im.naturalHeight / im.naturalWidth };
		});
	}
	function loadImages() {
		var keys = {};
		P.slides.forEach(function (s) { if (s.img) keys[s.img] = 1; if (s.img2) keys[s.img2] = 1; });
		return Promise.all(Object.keys(keys).map(function (k) {
			return idb("img", "readonly", function (st) { return st.get(k); }).then(function (b) { return b ? decode(b).then(function (im) { imgs[k] = im; topOf(k, im); }, function () {}) : null; });
		}));
	}
	function forgetUnused() {
		var used = {};
		P.slides.forEach(function (s) { used[s.img] = 1; used[s.img2] = 1; });
		Object.keys(imgs).forEach(function (k) { if (!used[k]) { delete imgs[k]; idb("img", "readwrite", function (st) { return st.delete(k); }); } });
	}
	function addFiles(files) {
		files = Array.prototype.filter.call(files || [], function (f) { return /^image\//.test(f.type) || /\.(png|jpe?g|webp|gif|bmp)$/i.test(f.name || ""); });
		if (!files.length) return Promise.resolve();
		files.sort(function (a, b) { return String(a.name).localeCompare(String(b.name), undefined, { numeric: true }); });
		var room = 20 - P.slides.length;
		if (room <= 0) { toast("20 slides is the most. Delete one first."); return Promise.resolve(); }
		if (files.length > room) { toast("Only the first " + room + " were added (20 slides at most)."); files = files.slice(0, room); }
		return Promise.all(files.map(addImage)).then(function (list) {
			var first = P.slides.length;
			list.forEach(function (r, i) {
				var s = M.newSlide(), st = M.STARTERS[(first + i) % M.STARTERS.length];
				s.img = r.key; s.aspect = r.aspect;
				if (first + i === 0) { s.head = P.name && P.name !== "My app" ? P.name : st[0]; s.sub = st[1]; } else { s.head = st[0]; s.sub = st[1]; }
				P.slides.push(s);
			});
			cur = first;
			autoBrand(); changed(true);
		}, function () { toast("One of those files is not a picture this browser can open."); });
	}

	/* brand colour from the first screenshot */
	function autoBrand() {
		if (!P.style.autoBrand) return;
		var s = P.slides[0], im = s && imgs[s.img];
		if (!im) return;
		var c = document.createElement("canvas"); c.width = 72; c.height = Math.round(72 * im.naturalHeight / im.naturalWidth);
		var x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(im, 0, 0, c.width, c.height);
		try { P.style.brand = M.pickBrand(x.getImageData(0, 0, c.width, c.height).data, "#3b6fd8"); } catch (e) { /* tainted */ }
	}
	function brandOf(s) { return (s && s.color) || P.style.brand || "#3b6fd8"; }

	/* ---------- drawing ---------- */
	function rr(x, X, y, w, h, r) {
		r = Math.max(0, Math.min(r, w / 2, h / 2));
		x.beginPath(); x.moveTo(X + r, y); x.lineTo(X + w - r, y); x.arcTo(X + w, y, X + w, y + r, r); x.lineTo(X + w, y + h - r); x.arcTo(X + w, y + h, X + w - r, y + h, r);
		x.lineTo(X + r, y + h); x.arcTo(X, y + h, X, y + h - r, r); x.lineTo(X, y + r); x.arcTo(X, y, X + r, y, r); x.closePath();
	}
	function fontOf(px, bold) { return (bold ? P.style.bold : 600) + " " + px.toFixed(2) + "px " + M.fontStack(P.style.font); }
	var mctx = document.createElement("canvas").getContext("2d");
	function measureAt(t, px, bold) { mctx.font = fontOf(px, bold); return mctx.measureText(t).width; }
	function opts() { return { frame: P.style.frame, headScale: P.style.headScale, subScale: P.style.subScale, measureAt: measureAt }; }

	function drawBg(x, s, i, size, pal) {
		var W = size.w, H = size.h;
		if (P.style.bg === "solid") { x.fillStyle = pal.bg1; x.fillRect(0, 0, W, H); return; }
		var g = x.createLinearGradient(0, 0, W * 0.35, H);
		g.addColorStop(0, pal.bg1); g.addColorStop(1, pal.bg2);
		x.fillStyle = g; x.fillRect(0, 0, W, H);
		if (P.style.bg === "blobs") {
			M.blobs(i + 1, W, H).forEach(function (b) {
				var rg = x.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r), c = pal.blob[b.c], rgb = M.hexToRgb(c).join(",");
				rg.addColorStop(0, "rgba(" + rgb + "," + (s.dark ? 0.55 : 0.75) + ")"); rg.addColorStop(1, "rgba(" + rgb + ",0)");
				x.fillStyle = rg; x.fillRect(0, 0, W, H);
			});
		}
	}
	function drawCaption(x, s, cap, pal) {
		var head = !s.dark && P.style.headColor ? P.style.headColor : pal.head, pill = P.style.pillColor && !s.dark ? P.style.pillColor : pal.pill;
		x.textBaseline = "alphabetic"; x.textAlign = cap.align;
		var ax = cap.align === "left" ? cap.x : cap.align === "right" ? cap.x + cap.w : cap.x + cap.w / 2;
		x.fillStyle = head; x.font = fontOf(cap.head.size, true);
		cap.head.lines.forEach(function (l, k) { x.fillText(l, ax, cap.head.y + cap.head.lh * k + cap.head.size * 0.92); });
		if (cap.sub) {
			var b = cap.sub;
			rr(x, b.x, b.y, b.w, b.h, Math.min(b.h / 2, b.size * 1.1)); x.fillStyle = pill; x.fill();
			x.fillStyle = M.readableOn(pill); x.font = fontOf(b.size, false); x.textAlign = "center";
			b.lines.forEach(function (l, k) { x.fillText(l, b.x + b.w / 2, b.y + b.size * 0.42 + b.lh * k + b.size * 0.92); });
		}
	}
	function drawPhone(x, p, im, top) {
		var g = p.g;
		x.save();
		x.translate(p.x + p.w / 2, p.y + p.h / 2); x.rotate((p.rot || 0) * Math.PI / 180); x.translate(-p.w / 2, -p.h / 2);
		if (g.kind !== "none") {
			/* side buttons */
			x.fillStyle = "#2a2d34";
			if (g.kind === "iphone") { rr(x, -g.w * 0.012, g.h * 0.17, g.w * 0.02, g.h * 0.045, g.w * 0.006); x.fill(); rr(x, -g.w * 0.012, g.h * 0.235, g.w * 0.02, g.h * 0.07, g.w * 0.006); x.fill(); rr(x, g.w * 0.992, g.h * 0.24, g.w * 0.02, g.h * 0.1, g.w * 0.006); x.fill(); }
			else if (g.kind === "android") { rr(x, g.w * 0.992, g.h * 0.2, g.w * 0.018, g.h * 0.08, g.w * 0.006); x.fill(); rr(x, g.w * 0.992, g.h * 0.31, g.w * 0.018, g.h * 0.05, g.w * 0.006); x.fill(); }
			x.save(); x.shadowColor = "rgba(15,23,42,0.32)"; x.shadowBlur = g.w * 0.07; x.shadowOffsetY = g.w * 0.035;
			rr(x, 0, 0, g.w, g.h, g.r); x.fillStyle = g.kind === "tablet" ? "#1d2027" : "#121419"; x.fill(); x.restore();
			x.lineWidth = Math.max(1, g.w * 0.006); x.strokeStyle = "rgba(255,255,255,0.16)"; rr(x, x.lineWidth / 2, x.lineWidth / 2, g.w - x.lineWidth, g.h - x.lineWidth, g.r); x.stroke();
		} else {
			x.save(); x.shadowColor = "rgba(15,23,42,0.3)"; x.shadowBlur = g.w * 0.06; x.shadowOffsetY = g.w * 0.03; rr(x, 0, 0, g.w, g.h, g.sr); x.fillStyle = "#fff"; x.fill(); x.restore();
		}
		x.save(); rr(x, g.bez, g.bez, g.sw, g.sh, g.sr); x.clip();
		if (im && P.style.statusBar) {
			var sbh = g.sw * M.SB, bg = top || "#ffffff", fg = M.readableOn(bg);
			x.fillStyle = bg; x.fillRect(g.bez, g.bez, g.sw, sbh + 2);
			x.fillStyle = fg; x.font = "600 " + (g.sw * 0.04).toFixed(1) + "px -apple-system, 'Segoe UI', Roboto, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle";
			var ty = g.bez + sbh * (g.island ? 0.5 : 0.55);
			x.fillText("9:41", g.bez + g.sw * 0.17, ty);
			/* signal bars, wifi-ish dot, battery */
			var bx = g.bez + g.sw * 0.72, u = g.sw * 0.012;
			for (var k = 0; k < 4; k++) x.fillRect(bx + k * u * 1.5, ty + u * 1.4 - k * u * 0.65, u, u * 0.8 + k * u * 0.65);
			x.beginPath(); x.arc(bx + u * 9, ty + u * 0.9, u * 1.6, Math.PI * 1.25, Math.PI * 1.75); x.lineWidth = u * 0.9; x.strokeStyle = fg; x.stroke();
			x.lineWidth = u * 0.35; rr(x, bx + u * 12, ty - u * 1.1, u * 5, u * 2.4, u * 0.6); x.stroke(); rr(x, bx + u * 12.5, ty - u * 0.6, u * 3.6, u * 1.4, u * 0.3); x.fill();
			x.drawImage(im, g.bez, g.bez + sbh, g.sw, g.sh - sbh);
		} else if (im) x.drawImage(im, g.bez, g.bez, g.sw, g.sh);
		else {
			x.fillStyle = "#e5e7eb"; x.fillRect(g.bez, g.bez, g.sw, g.sh);
			x.fillStyle = "#6b7280"; x.font = "600 " + (g.sw * 0.06).toFixed(1) + "px sans-serif"; x.textAlign = "center"; x.fillText("Add a screenshot", g.w / 2, g.h / 2);
		}
		x.restore();
		if (g.island) { rr(x, g.w / 2 - g.sw * 0.15, g.bez + g.sw * 0.03, g.sw * 0.3, g.sw * 0.085, g.sw * 0.045); x.fillStyle = "#050507"; x.fill(); }
		if (g.hole) { x.beginPath(); x.arc(g.w / 2, g.bez + g.sw * 0.045, g.sw * 0.022, 0, Math.PI * 2); x.fillStyle = "#050507"; x.fill(); }
		x.restore();
	}
	function slidesForLayout() {
		return P.slides.map(function (s) {
			var a2 = s.img2 && imgs[s.img2] ? s.aspect2 : s.aspect;
			return { head: s.head, sub: s.sub, layout: s.layout, frame: s.frame || "", aspect: M.screenAspect(s.aspect, P.style.statusBar), aspect2: M.screenAspect(a2 || s.aspect, P.style.statusBar) };
		});
	}
	/* draw slide i at the given size into a canvas (scale = canvas px per slide px) */
	function drawSlide(cv, i, size, scale) {
		var s = P.slides[i], W = size.w, H = size.h, x = cv.getContext("2d");
		cv.width = Math.max(1, Math.round(W * scale)); cv.height = Math.max(1, Math.round(H * scale));
		x.setTransform(scale, 0, 0, scale, 0, 0);
		var pal = M.palette(brandOf(s), s.dark), list = slidesForLayout();
		drawBg(x, s, i, size, pal);
		var L = M.slideLayout(list, i, size, opts());
		/* phones first when the caption may overlap them (wide / bottom): draw caption last anyway */
		L.phones.forEach(function (p) {
			var src = p.from != null ? P.slides[p.from] : s, key = p.img === 1 ? (src.img2 || src.img) : src.img;
			drawPhone(x, p, imgs[key], tops[key]);
		});
		drawCaption(x, s, L.cap, pal);
		return cv;
	}

	/* ---------- strip preview ---------- */
	function stripH() {
		var view = $("as-view"), full = view.classList.contains("mes-pfill") || document.fullscreenElement === view;
		if (full) return Math.max(240, window.innerHeight - 150);
		return Math.min(520, Math.max(300, Math.round(window.innerHeight * 0.5)));
	}
	function paintStrip() {
		cancelAnimationFrame(drawT);
		drawT = requestAnimationFrame(function () {
			var host = $("as-strip"), size = M.sizeById(pv), h = stripH(), w = Math.round(h * size.w / size.h);
			if (!P.slides.length) { host.innerHTML = "<div class='as-none'>Your slides show up here, side by side, the way they will look in the store.</div>"; return; }
			while (host.children.length > P.slides.length || (host.firstChild && !host.firstChild.classList.contains("as-slide"))) host.removeChild(host.lastChild || host.firstChild);
			P.slides.forEach(function (s, i) {
				var box = host.children[i];
				if (!box) {
					box = document.createElement("div"); box.className = "as-slide"; box.draggable = true;
					box.innerHTML = "<canvas></canvas><div class='as-sbar'><button type='button' data-a='l' aria-label='Move left'>◀</button><span class='as-sn'></span><button type='button' data-a='r' aria-label='Move right'>▶</button></div>";
					host.appendChild(box);
				}
				box.dataset.i = i;
				box.classList.toggle("is-cur", i === cur);
				box.querySelector(".as-sn").textContent = (i + 1) + (s.layout === "pano" && i < P.slides.length - 1 ? " ↔" : "");
				var cv = box.querySelector("canvas");
				cv.style.width = w + "px"; cv.style.height = h + "px";
				cv.setAttribute("aria-label", "Slide " + (i + 1) + ": " + (s.head || "no headline"));
				drawSlide(cv, i, size, (h * dpr) / size.h);
			});
			$("as-count").textContent = P.slides.length + " slide" + (P.slides.length === 1 ? "" : "s") + " · " + size.w + " × " + size.h;
			var c = host.children[cur]; if (c && c.scrollIntoView && !paintStrip.noScroll) { var r = c.getBoundingClientRect(), hr = host.getBoundingClientRect(); if (r.left < hr.left || r.right > hr.right) host.scrollLeft += r.left - hr.left - 20; }
			paintStrip.noScroll = false;
		});
	}
	function move(i, to) {
		if (to < 0 || to >= P.slides.length || to === i) return;
		var s = P.slides.splice(i, 1)[0]; P.slides.splice(to, 0, s); cur = to;
		$("as-strip").innerHTML = ""; changed(true);
	}
	function wireStrip() {
		var host = $("as-strip"), dragFrom = -1;
		host.addEventListener("click", function (e) {
			var box = e.target.closest(".as-slide"); if (!box) return;
			var i = Number(box.dataset.i), b = e.target.closest("button");
			if (b) { move(i, b.dataset.a === "l" ? i - 1 : i + 1); return; }
			cur = i; paintStrip.noScroll = true; changed(false);
		});
		host.addEventListener("dragstart", function (e) { var box = e.target.closest(".as-slide"); if (!box) return; dragFrom = Number(box.dataset.i); try { e.dataTransfer.setData("text/plain", "slide"); e.dataTransfer.effectAllowed = "move"; } catch (x) { /* ignore */ } box.classList.add("is-drag"); });
		host.addEventListener("dragend", function () { dragFrom = -1; Array.prototype.forEach.call(host.children, function (c) { c.classList.remove("is-drag", "is-over"); }); });
		host.addEventListener("dragover", function (e) { if (dragFrom < 0) return; var box = e.target.closest(".as-slide"); if (!box) return; e.preventDefault(); Array.prototype.forEach.call(host.children, function (c) { c.classList.toggle("is-over", c === box); }); });
		host.addEventListener("drop", function (e) { if (dragFrom < 0) return; var box = e.target.closest(".as-slide"); e.preventDefault(); if (box) move(dragFrom, Number(box.dataset.i)); dragFrom = -1; });
		host.addEventListener("keydown", function (e) {
			if (e.key === "ArrowRight" || e.key === "ArrowLeft") { var d = e.key === "ArrowRight" ? 1 : -1; if (e.altKey) move(cur, cur + d); else { cur = Math.max(0, Math.min(P.slides.length - 1, cur + d)); changed(false); } e.preventDefault(); }
		});
	}

	/* ---------- editors ---------- */
	function seg(host, list, val, onPick) {
		host.innerHTML = "";
		list.forEach(function (it) {
			var b = document.createElement("button"); b.type = "button"; b.textContent = it[1]; b.setAttribute("aria-pressed", String(it[0] === val));
			b.addEventListener("click", function () { onPick(it[0]); });
			host.appendChild(b);
		});
	}
	function paintEditor() {
		var s = P.slides[cur], has = !!s;
		$("as-noslide").hidden = has; $("as-edbox").hidden = !has;
		$("as-edn").textContent = has ? (cur + 1) + " of " + P.slides.length : "";
		if (!has) return;
		if (document.activeElement !== $("as-head")) $("as-head").value = s.head;
		if (document.activeElement !== $("as-sub")) $("as-sub").value = s.sub;
		$("as-dark").checked = s.dark;
		$("as-sframe").value = s.frame || "";
		$("as-scolor").value = brandOf(s);
		$("as-scolor0").hidden = !s.color;
		$("as-img2l").hidden = s.layout !== "two";
		var lay = $("as-lays"); lay.innerHTML = "";
		M.LAYOUTS.forEach(function (L) {
			var b = document.createElement("button"); b.type = "button"; b.className = "as-lay"; b.setAttribute("aria-pressed", String(L[0] === s.layout));
			b.innerHTML = "<span class='as-ico as-ico-" + L[0] + "' aria-hidden='true'><i></i><i></i></span>" + esc(L[1]);
			b.addEventListener("click", function () { s.layout = L[0]; changed(true); });
			lay.appendChild(b);
		});
	}
	function paintStyle() {
		var st = P.style;
		$("as-sb").checked = st.statusBar;
		$("as-auto").checked = st.autoBrand; $("as-brand").value = st.brand || "#3b6fd8";
		seg($("as-bg"), M.BGS, st.bg, function (v) { st.bg = v; changed(true); });
		seg($("as-frame"), M.FRAMES, st.frame, function (v) { st.frame = v; changed(true); });
		$("as-font").value = st.font; $("as-bold").value = String(st.bold);
		$("as-hs").value = st.headScale; $("as-hsv").textContent = Math.round(st.headScale * 100) + "%";
		$("as-ss").value = st.subScale; $("as-ssv").textContent = Math.round(st.subScale * 100) + "%";
		$("as-hc").value = st.headColor || M.palette(st.brand || "#3b6fd8", false).head; $("as-hc0").hidden = !st.headColor;
		$("as-pc").value = st.pillColor || M.palette(st.brand || "#3b6fd8", false).pill; $("as-pc0").hidden = !st.pillColor;
		$("as-name").value = P.name;
		var sz = $("as-sizes"); sz.innerHTML = "";
		M.SIZES.forEach(function (S) {
			var l = document.createElement("label"); l.className = "as-size";
			l.innerHTML = "<input type='checkbox' value='" + S.id + "'" + (P.sizes.indexOf(S.id) >= 0 ? " checked" : "") + "><span><b>" + esc(S.store + " · " + S.label) + "</b> " + S.w + " × " + S.h + "<small>" + esc(S.note) + "</small></span>";
			l.querySelector("input").addEventListener("change", function (e) { var k = P.sizes.indexOf(S.id); if (e.target.checked && k < 0) P.sizes.push(S.id); if (!e.target.checked && k >= 0) P.sizes.splice(k, 1); save(); });
			sz.appendChild(l);
		});
	}
	function changed(saveIt) { if (cur >= P.slides.length) cur = Math.max(0, P.slides.length - 1); if (P.style.autoBrand && P.style.brand) $("as-brand").value = P.style.brand; paintEditor(); paintStrip(); if (saveIt) save(); }

	function wire() {
		var st = P.style;
		$("as-files").addEventListener("change", function (e) { addFiles(e.target.files); e.target.value = ""; });
		$("as-example").addEventListener("click", example);
		var drop = document.body;
		drop.addEventListener("dragover", function (e) { if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], "Files") >= 0) { e.preventDefault(); $("as-drop").classList.add("is-over"); } });
		drop.addEventListener("dragleave", function (e) { if (!e.relatedTarget) $("as-drop").classList.remove("is-over"); });
		drop.addEventListener("drop", function (e) { if (!e.dataTransfer || !e.dataTransfer.files || !e.dataTransfer.files.length) return; e.preventDefault(); $("as-drop").classList.remove("is-over"); addFiles(e.dataTransfer.files); });
		document.addEventListener("paste", function (e) {
			var t = e.target; if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
			var fs = []; Array.prototype.forEach.call((e.clipboardData && e.clipboardData.items) || [], function (it) { if (it.kind === "file") { var f = it.getAsFile(); if (f) fs.push(f); } });
			if (fs.length) { e.preventDefault(); addFiles(fs); }
		});
		$("as-head").addEventListener("input", function () { if (P.slides[cur]) { P.slides[cur].head = this.value; changed(true); } });
		$("as-sub").addEventListener("input", function () { if (P.slides[cur]) { P.slides[cur].sub = this.value; changed(true); } });
		$("as-dark").addEventListener("change", function () { P.slides[cur].dark = this.checked; changed(true); });
		M.FRAMES.forEach(function (f) { var o = document.createElement("option"); o.value = f[0]; o.textContent = f[1]; $("as-sframe").appendChild(o); });
		$("as-sframe").addEventListener("change", function () { P.slides[cur].frame = this.value; changed(true); });
		$("as-scolor").addEventListener("input", function () { P.slides[cur].color = this.value; changed(true); });
		$("as-scolor0").addEventListener("click", function () { P.slides[cur].color = ""; changed(true); });
		$("as-repl").addEventListener("change", function (e) { var f = e.target.files[0]; e.target.value = ""; if (!f) return; addImage(f).then(function (r) { var s = P.slides[cur]; s.img = r.key; s.aspect = r.aspect; forgetUnused(); if (cur === 0) autoBrand(); changed(true); }); });
		$("as-img2").addEventListener("change", function (e) { var f = e.target.files[0]; e.target.value = ""; if (!f) return; addImage(f).then(function (r) { var s = P.slides[cur]; s.img2 = r.key; s.aspect2 = r.aspect; forgetUnused(); changed(true); }); });
		$("as-dup").addEventListener("click", function () { if (P.slides.length >= 20) { toast("20 slides is the most."); return; } var c = JSON.parse(JSON.stringify(P.slides[cur])); c.id = M.newSlide().id; P.slides.splice(cur + 1, 0, c); cur++; $("as-strip").innerHTML = ""; changed(true); });
		$("as-del").addEventListener("click", function () {
			var gone = P.slides.splice(cur, 1)[0], at = cur; $("as-strip").innerHTML = ""; changed(true);
			toast("Slide deleted. Press Ctrl+Z to bring it back.");
			lastDel = { s: gone, at: at };
			setTimeout(function () { if (lastDel && lastDel.s === gone) { lastDel = null; forgetUnused(); } }, 15000);
		});
		document.addEventListener("keydown", function (e) {
			if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && lastDel && !/INPUT|TEXTAREA/.test((e.target || {}).tagName || "")) { e.preventDefault(); P.slides.splice(lastDel.at, 0, lastDel.s); cur = lastDel.at; lastDel = null; $("as-strip").innerHTML = ""; changed(true); toast("Slide back."); }
		});
		var starters = $("as-starters");
		M.STARTERS.forEach(function (s) { var b = document.createElement("button"); b.type = "button"; b.className = "as-chip"; b.textContent = s[0]; b.title = s[0] + " / " + s[1]; b.addEventListener("click", function () { var sl = P.slides[cur]; if (!sl) return; sl.head = s[0]; sl.sub = s[1]; $("as-head").value = s[0]; $("as-sub").value = s[1]; changed(true); }); starters.appendChild(b); });

		$("as-auto").addEventListener("change", function () { st.autoBrand = this.checked; autoBrand(); paintStyle(); changed(true); });
		$("as-brand").addEventListener("input", function () { st.brand = this.value; st.autoBrand = false; $("as-auto").checked = false; changed(true); });
		M.FONTS.forEach(function (f) { var o = document.createElement("option"); o.value = f[0]; o.textContent = f[1]; $("as-font").appendChild(o); });
		$("as-sb").addEventListener("change", function () { st.statusBar = this.checked; changed(true); });
		$("as-font").addEventListener("change", function () { st.font = this.value; changed(true); });
		$("as-bold").addEventListener("change", function () { st.bold = Number(this.value); changed(true); });
		$("as-hs").addEventListener("input", function () { st.headScale = Number(this.value); $("as-hsv").textContent = Math.round(st.headScale * 100) + "%"; changed(true); });
		$("as-ss").addEventListener("input", function () { st.subScale = Number(this.value); $("as-ssv").textContent = Math.round(st.subScale * 100) + "%"; changed(true); });
		$("as-hc").addEventListener("input", function () { st.headColor = this.value; $("as-hc0").hidden = false; changed(true); });
		$("as-hc0").addEventListener("click", function () { st.headColor = ""; paintStyle(); changed(true); });
		$("as-pc").addEventListener("input", function () { st.pillColor = this.value; $("as-pc0").hidden = false; changed(true); });
		$("as-pc0").addEventListener("click", function () { st.pillColor = ""; paintStyle(); changed(true); });
		$("as-name").addEventListener("input", function () { P.name = this.value.slice(0, 80); save(); });

		var pvs = $("as-pvsize");
		M.SIZES.forEach(function (S) { if (S.w > S.h) return; var o = document.createElement("option"); o.value = S.id; o.textContent = S.store + " · " + S.label; pvs.appendChild(o); });
		pvs.value = pv;
		pvs.addEventListener("change", function () { pv = this.value; prefs({ pv: pv }); $("as-strip").innerHTML = ""; paintStrip(); });

		$("as-zip").addEventListener("click", exportZip);
		$("as-one").addEventListener("click", exportOne);
		$("as-save").addEventListener("click", saveJson);
		$("as-open").addEventListener("change", function (e) { var f = e.target.files[0]; e.target.value = ""; if (f) openJson(f); });
		$("as-new").addEventListener("click", function () {
			if (P.slides.length && !confirm("Start over? This removes every slide and screenshot from this browser.")) return;
			P = M.normalize({}); imgs = {}; cur = 0; idb("img", "readwrite", function (s) { return s.clear(); }); $("as-strip").innerHTML = ""; paintStyle(); changed(true);
		});
		wireStrip();
		window.addEventListener("resize", function () { paintStrip(); });
		function addPanel() { if (window.MESPanel && !addPanel.done) { addPanel.done = 1; MESPanel.add($("as-view"), { bar: $("as-vbtns"), onChange: function () { setTimeout(paintStrip, 40); } }); } }
		addPanel(); if (!addPanel.done) window.addEventListener("load", addPanel);
	}
	var lastDel = null;

	/* ---------- export ---------- */
	function toBlob(cv) { return new Promise(function (res) { cv.toBlob(function (b) { res(b); }, "image/png"); }); }
	function download(blob, name) { var a = document.createElement("a"), u = URL.createObjectURL(blob); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 4000); }
	function renderSet(sizes, each) {
		var jobs = [];
		sizes.forEach(function (id) {
			var size = M.sizeById(id);
			if (size.w > size.h) jobs.push({ size: size, i: 0, wide: true });
			else P.slides.forEach(function (s, i) { jobs.push({ size: size, i: i }); });
		});
		var k = 0;
		function next() {
			if (k >= jobs.length) return Promise.resolve();
			var j = jobs[k++], cv = document.createElement("canvas");
			drawSlide(cv, j.i, j.size, 1);
			return toBlob(cv).then(function (b) { return each(j, b, k, jobs.length); }).then(function () { return new Promise(function (r) { setTimeout(r, 0); }); }).then(next);
		}
		return next();
	}
	function exportZip() {
		if (busy) return;
		if (!P.slides.length) { toast("Add a screenshot first."); return; }
		if (!P.sizes.length) { toast("Tick at least one size."); return; }
		if (!window.MESImg || !MESImg.zipStore) { toast("Could not load the ZIP maker. Reload the page."); return; }
		busy = true; var files = [], prog = $("as-prog");
		renderSet(P.sizes, function (j, b, k, n) {
			prog.textContent = "Making " + k + " of " + n + "…";
			return b.arrayBuffer().then(function (buf) { files.push({ name: M.folderName(j.size) + "/" + (j.wide ? "feature-graphic-1024x500.png" : M.fileName(j.i, P.slides[j.i], j.size)), data: new Uint8Array(buf) }); });
		}).then(function () {
			download(new Blob([MESImg.zipStore(files)], { type: "application/zip" }), (M.slug(P.name) || "app") + "-store-screenshots.zip");
			prog.textContent = files.length + " pictures saved.";
		}).catch(function () { prog.textContent = "Something went wrong. Try fewer sizes at a time."; }).then(function () { busy = false; });
	}
	function exportOne() {
		if (!P.slides.length) { toast("Add a screenshot first."); return; }
		var size = M.sizeById(pv), cv = document.createElement("canvas");
		drawSlide(cv, cur, size, 1);
		toBlob(cv).then(function (b) { download(b, M.fileName(cur, P.slides[cur], size)); });
	}
	function blobToDataUrl(b) { return new Promise(function (res) { var r = new FileReader(); r.onload = function () { res(r.result); }; r.readAsDataURL(b); }); }
	function saveJson() {
		var keys = {}; P.slides.forEach(function (s) { if (s.img) keys[s.img] = 1; if (s.img2) keys[s.img2] = 1; });
		Promise.all(Object.keys(keys).map(function (k) { return idb("img", "readonly", function (st) { return st.get(k); }).then(function (b) { return b ? blobToDataUrl(b).then(function (u) { return [k, u]; }) : null; }); })).then(function (list) {
			var out = { app: "mes-app-screenshots", v: 1, project: P, images: {} };
			list.forEach(function (x) { if (x) out.images[x[0]] = x[1]; });
			download(new Blob([JSON.stringify(out)], { type: "application/json" }), (M.slug(P.name) || "app") + "-screenshots.json");
		});
	}
	function openJson(f) {
		f.text().then(function (t) {
			var o = JSON.parse(t); if (!o || o.app !== "mes-app-screenshots") throw new Error("x");
			var np = M.normalize(o.project), pend = [];
			Object.keys(o.images || {}).forEach(function (k) {
				if (!/^data:image\//.test(o.images[k])) return;
				pend.push(fetch(o.images[k]).then(function (r) { return r.blob(); }).then(function (b) { return idb("img", "readwrite", function (st) { return st.put(b, k); }).then(function () { return decode(b); }).then(function (im) { imgs[k] = im; topOf(k, im); }); }));
			});
			return Promise.all(pend).then(function () { P = np; cur = 0; $("as-strip").innerHTML = ""; paintStyle(); changed(true); toast("Project opened."); });
		}).catch(function () { toast("That file is not a project from this page."); });
	}

	/* ---------- example: three made-up app screens ---------- */
	function fakeScreen(n) {
		var c = document.createElement("canvas"), W = 1179, H = 2556, x = c.getContext("2d"), acc = ["#0e7c66", "#0e7c66", "#0e7c66"][n];
		c.width = W; c.height = H;
		x.fillStyle = n === 2 ? "#0f172a" : "#f6f7f9"; x.fillRect(0, 0, W, H);
		x.fillStyle = n === 2 ? "#e5e7eb" : "#111827"; x.font = "600 44px sans-serif"; x.fillText("9:41", 70, 90);
		x.fillStyle = acc; x.fillRect(0, 150, W, 220); x.fillStyle = "#fff"; x.font = "700 80px sans-serif"; x.fillText(["Water Tracker", "Today", "History"][n], 70, 290);
		for (var k = 0; k < 5; k++) {
			rr(x, 60, 450 + k * 380, W - 120, 330, 40); x.fillStyle = n === 2 ? "#1e293b" : "#fff"; x.fill();
			x.fillStyle = n === 2 ? "#cbd5e1" : "#374151"; x.font = "600 54px sans-serif"; x.fillText(["Goal 2.4 L", "Glasses: 6", "Streak: 9 days", "Last drink 10:20", "Remind me hourly"][k], 110, 560 + k * 380);
			x.fillStyle = acc; rr(x, 110, 620 + k * 380, (W - 220) * (0.3 + 0.13 * ((k + n) % 5)), 40, 20); x.fill();
		}
		return new Promise(function (res) { c.toBlob(res, "image/png"); });
	}
	function example() {
		Promise.all([0, 1, 2].map(fakeScreen)).then(function (bl) {
			bl.forEach(function (b, i) { b.name = "example-" + i + ".png"; });
			var before = P.slides.length;
			addFiles(bl).then(function () {
				var t = [["Drink more water", "Simple daily goals"], ["See your day at a glance", "Glasses, streaks, reminders"], ["Easy on the eyes", "Dark mode built in"]];
				for (var i = 0; i < 3 && P.slides[before + i]; i++) { P.slides[before + i].head = t[i][0]; P.slides[before + i].sub = t[i][1]; }
				if (P.slides[before + 1]) P.slides[before + 1].layout = "pano";
				if (P.slides[before + 2]) P.slides[before + 2].dark = true;
				changed(true);
			});
		});
	}

	/* ---------- start ---------- */
	pv = prefs().pv || "ios69";
	if (!M.SIZES.some(function (S) { return S.id === pv && S.w <= S.h; })) pv = "ios69";
	wire();
	openDb().then(function () { return idb("kv", "readonly", function (st) { return st.get("project"); }); }).then(function (p) {
		if (p) P = M.normalize(p);
		return loadImages();
	}).then(function () { paintStyle(); changed(false); });
	paintStyle(); changed(false);

	window.MESShotsDebug = {
		project: function () { return P; },
		add: function (blobs) { return addFiles(blobs); },
		set: function (fn) { fn(P); paintStyle(); changed(true); },
		render: function (i, sizeId) { var cv = document.createElement("canvas"); drawSlide(cv, i, M.sizeById(sizeId), 1); return cv.toDataURL("image/png"); },
		count: function () { return P.slides.length; }
	};
})();
