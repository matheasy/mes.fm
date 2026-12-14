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

/* MESPar: pure maths for MES 3D Photo & Parallax (mes.fm/parallax). No DOM, runs in node (tests: node tool_apps_src/parallax-tests.js).
 * Scene units: the camera starts at the origin looking down -Z, y up. A "card" is a flat picture facing the start camera; it covers a
 * rectangle of the start frame (frame coordinates -1..1 across and up) at a distance, so from the start camera every card lines up into one
 * picture whatever its distance (the trick of 3D "card" scenes). Moving the camera makes near cards slide more than far ones: parallax. */
(function (root) {
	"use strict";
	var M = {};
	function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
	function lerp(a, b, t) { return a + (b - a) * t; }
	M.clamp = clamp; M.lerp = lerp;

	M.EASE = {
		linear: function (t) { return t; },
		smooth: function (t) { return t * t * (3 - 2 * t); },
		"in": function (t) { return t * t; },
		out: function (t) { return 1 - (1 - t) * (1 - t); }
	};
	M.EASE_NAMES = { smooth: "Smooth", linear: "Steady", "in": "Speed up", out: "Slow down" };

	/* ---------- camera poses: {x, y, z, yaw, pitch, roll (degrees), fov (vertical, degrees)} ---------- */
	M.POSE0 = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, fov: 50 };
	var PK = ["x", "y", "z", "yaw", "pitch", "roll", "fov"];
	M.PK = PK;
	function pose(p) { var o = {}; PK.forEach(function (k) { var v = p && +p[k]; o[k] = isFinite(v) ? v : M.POSE0[k]; }); o.fov = clamp(o.fov, 5, 140); return o; }
	M.pose = pose;

	/* the camera's look direction from yaw (turn left +) and pitch (up +) */
	M.lookDir = function (yaw, pitch) {
		var a = yaw * Math.PI / 180, b = pitch * Math.PI / 180;
		return [-Math.sin(a) * Math.cos(b), Math.sin(b), -Math.cos(a) * Math.cos(b)];
	};
	/* yaw / pitch that look from point p at point q */
	M.lookAt = function (p, q) {
		var dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2], h = Math.sqrt(dx * dx + dz * dz);
		return { yaw: Math.atan2(-dx, -dz) * 180 / Math.PI, pitch: Math.atan2(dy, h) * 180 / Math.PI };
	};

	/* ---------- camera move presets -> keyframes [{t, ease, ...pose}] ----------
	 * o: {dur (s), amt (0..2, strength), focus (distance of the point the camera turns round), fov, dir (+1 / -1), loop (back again)} */
	M.PRESETS = [
		{ id: "push", name: "Push in", icon: "⬆", desc: "Move towards the picture" },
		{ id: "pull", name: "Pull out", icon: "⬇", desc: "Move back from the picture" },
		{ id: "slide", name: "Slide sideways", icon: "↔", desc: "Like a camera on rails: near cards pass faster" },
		{ id: "rise", name: "Rise up", icon: "⤴", desc: "Crane up, looking at the same spot" },
		{ id: "orbit", name: "Swing round", icon: "↻", desc: "Arc round the focus point" },
		{ id: "sway", name: "Gentle sway", icon: "∿", desc: "Small left-right drift, loops forever" },
		{ id: "vertigo", name: "Vertigo zoom", icon: "◎", desc: "Push in while zooming out: the focus stays the same size" },
		{ id: "diag", name: "Drift across", icon: "↗", desc: "Push in and slide at once" },
		{ id: "still", name: "Still", icon: "■", desc: "No move" }
	];
	M.presetKeys = function (id, o) {
		o = o || {};
		var dur = clamp(+o.dur || 6, 0.5, 120), a = clamp(isFinite(+o.amt) ? +o.amt : 1, 0, 3), F = clamp(+o.focus || 8, 0.5, 1e4), fov = clamp(+o.fov || 50, 5, 140), s = o.dir < 0 ? -1 : 1, ease = o.ease || "smooth";
		var P0 = pose({ fov: fov }), keys = [], k;
		function key(t, p, e) { var q = pose(Object.assign({}, P0, p)); q.t = t; q.ease = e || ease; return q; }
		var reach = F * 0.25 * a; // how far the camera travels: a quarter of the focus distance at strength 1
		if (id === "push") keys = [key(0, {}), key(dur, { z: -reach })];
		else if (id === "pull") keys = [key(0, { z: -reach }), key(dur, {})];
		else if (id === "slide") keys = [key(0, { x: -reach * 0.6 * s }), key(dur, { x: reach * 0.6 * s })];
		else if (id === "rise") {
			var y1 = reach * 0.6, la = M.lookAt([0, y1, 0], [0, 0, -F]);
			keys = [key(0, {}), key(dur, { y: y1, pitch: la.pitch })];
		} else if (id === "orbit") {
			var ang = 14 * a * s, n = 6; keys = [];
			for (k = 0; k <= n; k++) {
				var th = (-ang + 2 * ang * k / n) * Math.PI / 180, px = F * Math.sin(th), pz = -F + F * Math.cos(th);
				keys.push(key(dur * k / n, { x: px, z: pz, yaw: th * 180 / Math.PI }, "linear"));
			}
			keys[0].ease = "linear";
		} else if (id === "sway") {
			var w = reach * 0.35, n2 = 8; keys = [];
			for (k = 0; k <= n2; k++) keys.push(key(dur * k / n2, { x: w * Math.sin(2 * Math.PI * k / n2) * s, y: w * 0.25 * Math.sin(4 * Math.PI * k / n2) }, "smooth"));
		} else if (id === "vertigo") {
			var z1 = -Math.min(reach * 1.4, F * 0.7), f1 = M.vertigoFov(fov, F, -z1);
			keys = [key(0, {}), key(dur, { z: z1, fov: f1 })];
		} else if (id === "diag") keys = [key(0, { x: -reach * 0.35 * s, y: -reach * 0.1 }), key(dur, { x: reach * 0.35 * s, y: reach * 0.1, z: -reach * 0.8 })];
		else keys = [key(0, {}), key(dur, {})];
		if (o.loop && id !== "sway" && keys.length > 1) {
			var back = keys.slice(0, -1).reverse().map(function (q) { var c = Object.assign({}, q); c.t = 2 * dur - q.t; return c; });
			keys = keys.concat(back);
		}
		return keys;
	};
	/* the field of view that keeps a thing at distance F the same size after the camera moved dz towards it */
	M.vertigoFov = function (fov0, F, dz) {
		var t = Math.tan(fov0 * Math.PI / 360) * F / Math.max(1e-6, F - dz);
		return clamp(Math.atan(t) * 360 / Math.PI, 5, 140);
	};

	M.sortKeys = function (keys) { return (keys || []).slice().sort(function (a, b) { return a.t - b.t; }); };
	M.duration = function (keys) { return keys && keys.length ? keys[keys.length - 1].t : 0; };
	/* camera pose at time t (keys sorted); each key's ease shapes the stretch that ENDS at it */
	M.camAt = function (keys, t) {
		if (!keys || !keys.length) return pose({});
		if (t <= keys[0].t) return pose(keys[0]);
		var last = keys[keys.length - 1]; if (t >= last.t) return pose(last);
		for (var i = 1; i < keys.length; i++) if (t <= keys[i].t) break;
		var a = keys[i - 1], b = keys[i], f = (t - a.t) / Math.max(1e-9, b.t - a.t), e = (M.EASE[b.ease] || M.EASE.smooth)(clamp(f, 0, 1)), o = {};
		PK.forEach(function (k) { o[k] = lerp(+a[k] || 0, +b[k] || 0, e); });
		return pose(o);
	};

	/* ---------- cards ---------- */
	/* world centre and size of a card: frame rect {u0, v0, u1, v1} in -1..1 at distance d, start camera fov (vertical) and frame aspect */
	M.cardRect = function (c, fov, aspect) {
		var th = Math.tan(clamp(fov, 5, 140) * Math.PI / 360), d = Math.max(1e-4, +c.d || 1), sz = (c.size || 100) / 100;
		var hw = d * th * aspect, hh = d * th, cu = (c.u0 + c.u1) / 2, cv = (c.v0 + c.v1) / 2;
		return { x: cu * hw + (c.dx || 0) * hw, y: cv * hh + (c.dy || 0) * hh, z: -d, w: (c.u1 - c.u0) * hw * sz, h: (c.v1 - c.v0) * hh * sz };
	};
	/* the frame rect that shows a picture of size pw x ph whole and centred inside a frame of aspect A (contain, or cover = fill) */
	M.fitRect = function (pw, ph, A, cover) {
		var pa = pw / ph, w = 1, h = 1;
		if ((pa > A) !== !!cover) h = A / pa; else w = pa / A;
		return { u0: -w, v0: -h, u1: w, v1: h };
	};

	/* how much bigger the farthest card must be (x its frame rect) so the moving camera never sees past its edges. keys: camera keys,
	 * d: distance of that card, fov / aspect: the start camera (the moving camera uses its own fov from the keys) */
	M.overscan = function (keys, d, fov, aspect, steps) {
		steps = steps || 40; var T = M.duration(keys), th0 = Math.tan(fov * Math.PI / 360), hw = d * th0 * aspect, hh = d * th0, need = 1;
		for (var i = 0; i <= steps; i++) {
			var p = M.camAt(keys, T * i / steps), th = Math.tan(p.fov * Math.PI / 360), f = M.basis(p);
			for (var cx = -1; cx <= 1; cx += 2) for (var cy = -1; cy <= 1; cy += 2) {
				var r = [f.f[0] + f.r[0] * cx * th * aspect + f.u[0] * cy * th, f.f[1] + f.r[1] * cx * th * aspect + f.u[1] * cy * th, f.f[2] + f.r[2] * cx * th * aspect + f.u[2] * cy * th];
				if (r[2] >= -1e-6) return Infinity; // looks away from / along the plane
				var s = (-d - p.z) / r[2]; if (s <= 0) return Infinity;
				var X = p.x + r[0] * s, Y = p.y + r[1] * s;
				need = Math.max(need, Math.abs(X) / hw, Math.abs(Y) / hh);
			}
		}
		return need;
	};
	/* camera basis: forward f, right r, up u (roll applied) */
	M.basis = function (p) {
		var f = M.lookDir(p.yaw, p.pitch), r = [-f[2], 0, f[0]], rl = Math.hypot(r[0], r[2]) || 1; r = [r[0] / rl, 0, r[2] / rl];
		var u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
		var a = (p.roll || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
		var r2 = [r[0] * c + u[0] * s, r[1] * c + u[1] * s, r[2] * c + u[2] * s], u2 = [u[0] * c - r[0] * s, u[1] * c - r[1] * s, u[2] * c - r[2] * s];
		return { f: f, r: r2, u: u2 };
	};

	/* ---------- depth (Depth Anything gives relative inverse depth: bigger = nearer) ---------- */
	/* normalise to 0 (far) .. 1 (near) between the 2nd and 98th percentiles */
	M.normDepth = function (d) {
		var n = d.length, s = Float32Array.from(d).sort(), lo = s[Math.floor(n * 0.02)], hi = s[Math.min(n - 1, Math.floor(n * 0.98))], r = hi - lo || 1, o = new Float32Array(n);
		for (var i = 0; i < n; i++) o[i] = clamp((d[i] - lo) / r, 0, 1);
		return o;
	};
	/* 0..1 nearness -> distance between near and far (even in 1 / distance, like real parallax) */
	M.depthToDist = function (v, near, far) { return 1 / lerp(1 / far, 1 / near, clamp(v, 0, 1)); };
	/* resample a w x h float grid to W x H (bilinear) */
	M.resample = function (g, w, h, W, H) {
		var o = new Float32Array(W * H);
		for (var y = 0; y < H; y++) {
			var fy = H > 1 ? y * (h - 1) / (H - 1) : 0, y0 = Math.floor(fy), y1 = Math.min(h - 1, y0 + 1), ty = fy - y0;
			for (var x = 0; x < W; x++) {
				var fx = W > 1 ? x * (w - 1) / (W - 1) : 0, x0 = Math.floor(fx), x1 = Math.min(w - 1, x0 + 1), tx = fx - x0;
				o[y * W + x] = lerp(lerp(g[y0 * w + x0], g[y0 * w + x1], tx), lerp(g[y1 * w + x0], g[y1 * w + x1], tx), ty);
			}
		}
		return o;
	};
	/* box blur of a float grid (radius r), used to soften depth before cutting */
	M.blur = function (g, w, h, r) {
		if (r < 1) return Float32Array.from(g);
		var t = new Float32Array(w * h), o = new Float32Array(w * h), x, y, k, s, c;
		for (y = 0; y < h; y++) for (x = 0; x < w; x++) { s = 0; c = 0; for (k = -r; k <= r; k++) { var xx = x + k; if (xx >= 0 && xx < w) { s += g[y * w + xx]; c++; } } t[y * w + x] = s / c; }
		for (y = 0; y < h; y++) for (x = 0; x < w; x++) { s = 0; c = 0; for (k = -r; k <= r; k++) { var yy = y + k; if (yy >= 0 && yy < h) { s += t[yy * w + x]; c++; } } o[y * w + x] = s / c; }
		return o;
	};
	/* n-1 cut levels that split the nearness values into n layers of about equal area */
	M.cutLevels = function (v, n) {
		var s = Float32Array.from(v).sort(), out = [];
		for (var k = 1; k < n; k++) out.push(s[Math.floor(s.length * k / n)]);
		for (k = 1; k < out.length; k++) if (out[k] <= out[k - 1]) out[k] = out[k - 1] + 1e-4;
		return out;
	};
	/* which layer (0 = farthest) a nearness value is in */
	M.layerOf = function (v, cuts) { var k = 0; while (k < cuts.length && v >= cuts[k]) k++; return k; };
	/* fill the pixels where mask is 0 from their neighbours (push-pull: averages at halving sizes, then back down). rgba is changed in place */
	M.fillHoles = function (rgba, w, h, mask) {
		var lv = [], i, cur = { w: w, h: h, c: new Float32Array(w * h * 3), k: new Uint8Array(w * h) };
		for (i = 0; i < w * h; i++) if (mask[i]) { cur.k[i] = 1; cur.c[i * 3] = rgba[i * 4]; cur.c[i * 3 + 1] = rgba[i * 4 + 1]; cur.c[i * 3 + 2] = rgba[i * 4 + 2]; }
		lv.push(cur);
		while (cur.w > 1 || cur.h > 1) { // pull: average of the known pixels of each 2 x 2 block
			var nw = Math.max(1, Math.ceil(cur.w / 2)), nh = Math.max(1, Math.ceil(cur.h / 2)), nx = { w: nw, h: nh, c: new Float32Array(nw * nh * 3), k: new Uint8Array(nw * nh) }, n = new Float32Array(nw * nh);
			for (var y = 0; y < cur.h; y++) for (var x = 0; x < cur.w; x++) {
				var si = y * cur.w + x; if (!cur.k[si]) continue; var di = (y >> 1) * nw + (x >> 1);
				n[di]++; nx.c[di * 3] += cur.c[si * 3]; nx.c[di * 3 + 1] += cur.c[si * 3 + 1]; nx.c[di * 3 + 2] += cur.c[si * 3 + 2];
			}
			for (i = 0; i < nw * nh; i++) if (n[i]) { nx.k[i] = 1; nx.c[i * 3] /= n[i]; nx.c[i * 3 + 1] /= n[i]; nx.c[i * 3 + 2] /= n[i]; }
			lv.push(nx); cur = nx;
		}
		if (!cur.k[0]) return rgba; // nothing known at all
		for (var L = lv.length - 2; L >= 0; L--) { // push: unknown pixels take the (already filled) coarser level, sampled smoothly
			var a = lv[L], b = lv[L + 1];
			for (var yy = 0; yy < a.h; yy++) for (var xx = 0; xx < a.w; xx++) {
				var p = yy * a.w + xx; if (a.k[p]) continue;
				var fx = clamp((xx + 0.5) / 2 - 0.5, 0, b.w - 1), fy = clamp((yy + 0.5) / 2 - 0.5, 0, b.h - 1), x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(b.w - 1, x0 + 1), y1 = Math.min(b.h - 1, y0 + 1), tx = fx - x0, ty = fy - y0;
				for (var ch = 0; ch < 3; ch++) a.c[p * 3 + ch] = lerp(lerp(b.c[(y0 * b.w + x0) * 3 + ch], b.c[(y0 * b.w + x1) * 3 + ch], tx), lerp(b.c[(y1 * b.w + x0) * 3 + ch], b.c[(y1 * b.w + x1) * 3 + ch], tx), ty);
			}
			for (i = 0; i < a.w * a.h; i++) a.k[i] = 1;
		}
		for (i = 0; i < w * h; i++) if (!mask[i]) { rgba[i * 4] = lv[0].c[i * 3]; rgba[i * 4 + 1] = lv[0].c[i * 3 + 1]; rgba[i * 4 + 2] = lv[0].c[i * 3 + 2]; }
		return rgba;
	};
	/* split one picture into n depth cards. rgba: Uint8ClampedArray w x h, v: nearness 0..1 per pixel (same size), opt {feather (px), grow (px)}.
	 * Card k (0 = farthest) is opaque where the picture is at layer k or nearer: its own pixels where it is layer k, and the nearer parts filled
	 * in from around them, so when a near card slides there is something believable behind it. Returns [{rgba, level: average nearness}] */
	M.splitDepth = function (rgba, w, h, v, n, opt) {
		opt = opt || {}; n = clamp(n | 0, 2, 8);
		var cuts = M.cutLevels(v, n), lay = new Uint8Array(w * h), i, out = [], feather = opt.feather == null ? 1.5 : opt.feather, grow = opt.grow == null ? 2 : opt.grow;
		for (i = 0; i < w * h; i++) lay[i] = M.layerOf(v[i], cuts);
		for (var k = 0; k < n; k++) {
			var own = new Uint8Array(w * h), cover = new Float32Array(w * h), sum = 0, cnt = 0;
			for (i = 0; i < w * h; i++) { own[i] = lay[i] === k ? 1 : 0; cover[i] = lay[i] >= k ? 1 : 0; if (own[i]) { sum += v[i]; cnt++; } }
			// grow a little so neighbouring cards overlap (no hairline gaps), then soften the edge
			if (k > 0 && grow > 0) { cover = M.blur(cover, w, h, Math.round(grow)); for (i = 0; i < w * h; i++) cover[i] = cover[i] > 0.01 ? 1 : 0; }
			if (k > 0 && feather > 0) cover = M.blur(cover, w, h, Math.max(1, Math.round(feather)));
			var px = new Uint8ClampedArray(rgba);
			M.fillHoles(px, w, h, own);
			for (i = 0; i < w * h; i++) px[i * 4 + 3] = k === 0 ? rgba[i * 4 + 3] : Math.round(rgba[i * 4 + 3] * clamp(cover[i], 0, 1));
			out.push({ rgba: px, level: cnt ? sum / cnt : (k + 0.5) / n, share: cnt / (w * h) });
		}
		return out;
	};
	/* positions for a bent card ("3D photo"): a gw x gh grid of vertices on the rays of the start camera, each at the distance its depth says.
	 * rect: frame rect of the card, v: nearness grid of the same gw x gh, near / far: distances. Also returns the triangles to drop where
	 * the depth jumps more than tear (ratio of distances): those are the edges of near things. */
	M.bentMesh = function (v, gw, gh, rect, near, far, fov, aspect, tear) {
		var th = Math.tan(fov * Math.PI / 360), pos = new Float32Array(gw * gh * 3), uv = new Float32Array(gw * gh * 2), dist = new Float32Array(gw * gh), idx = [];
		for (var y = 0; y < gh; y++) for (var x = 0; x < gw; x++) {
			var i = y * gw + x, fu = lerp(rect.u0, rect.u1, x / (gw - 1)), fv = lerp(rect.v1, rect.v0, y / (gh - 1)), d = M.depthToDist(v[i], near, far);
			dist[i] = d; pos[i * 3] = fu * th * aspect * d; pos[i * 3 + 1] = fv * th * d; pos[i * 3 + 2] = -d;
			uv[i * 2] = x / (gw - 1); uv[i * 2 + 1] = 1 - y / (gh - 1);
		}
		var T = tear > 1 ? tear : Infinity, dropped = 0;
		function ok(a, b, c) { var mx = Math.max(dist[a], dist[b], dist[c]), mn = Math.min(dist[a], dist[b], dist[c]); return mx / mn <= T; }
		for (y = 0; y < gh - 1; y++) for (x = 0; x < gw - 1; x++) {
			var a = y * gw + x, b = a + 1, c = a + gw, e = c + 1;
			if (ok(a, c, b)) idx.push(a, c, b); else dropped++;
			if (ok(b, c, e)) idx.push(b, c, e); else dropped++;
		}
		return { pos: pos, uv: uv, index: idx, dropped: dropped };
	};

	/* ---------- cut-out masks (Uint8Array w*h, 1 = picked) ---------- */
	/* fill a closed polygon (points [[x, y], ...] in pixels) into mask with val (even-odd rule, pixel centres) */
	M.polyFill = function (mask, w, h, pts, val) {
		if (!pts || pts.length < 3) return mask; val = val == null ? 1 : val;
		var ymin = h, ymax = -1, i; pts.forEach(function (p) { ymin = Math.min(ymin, p[1]); ymax = Math.max(ymax, p[1]); });
		for (var y = Math.max(0, Math.floor(ymin)); y <= Math.min(h - 1, Math.ceil(ymax)); y++) {
			var yc = y + 0.5, xs = [];
			for (i = 0; i < pts.length; i++) { var a = pts[i], b = pts[(i + 1) % pts.length]; if ((a[1] <= yc) !== (b[1] <= yc)) xs.push(a[0] + (yc - a[1]) / (b[1] - a[1]) * (b[0] - a[0])); }
			xs.sort(function (p, q) { return p - q; });
			for (i = 0; i + 1 < xs.length; i += 2) { var x0 = Math.max(0, Math.ceil(xs[i] - 0.5)), x1 = Math.min(w - 1, Math.floor(xs[i + 1] - 0.5)); for (var x = x0; x <= x1; x++) mask[y * w + x] = val; }
		}
		return mask;
	};
	/* a round brush dab of radius r at (cx, cy) */
	M.stamp = function (mask, w, h, cx, cy, r, val) {
		var r2 = r * r; for (var y = Math.max(0, Math.floor(cy - r)); y <= Math.min(h - 1, Math.ceil(cy + r)); y++) for (var x = Math.max(0, Math.floor(cx - r)); x <= Math.min(w - 1, Math.ceil(cx + r)); x++) { var dx = x + 0.5 - cx, dy = y + 0.5 - cy; if (dx * dx + dy * dy <= r2) mask[y * w + x] = val; }
		return mask;
	};
	/* dabs every r/3 along a stroke from a to b */
	M.stroke = function (mask, w, h, a, b, r, val) { var d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(d / Math.max(1, r / 3))); for (var i = 0; i <= n; i++) M.stamp(mask, w, h, a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n, r, val); return mask; };
	M.maskCount = function (mask) { var n = 0; for (var i = 0; i < mask.length; i++) if (mask[i]) n++; return n; };
	/* soft alpha 0..1 from a mask: feather f px (0 = hard) */
	M.feather = function (mask, w, h, f) { var a = Float32Array.from(mask, function (v) { return v ? 1 : 0; }); return f >= 1 ? M.blur(a, w, h, Math.round(f)) : a; };
	/* pick pixels by depth: nearness v (w*h, 0 far .. 1 near) at or above lo (and at or below hi) */
	M.depthPick = function (v, lo, hi) { var o = new Uint8Array(v.length); hi = hi == null ? 1 : hi; for (var i = 0; i < v.length; i++) o[i] = v[i] >= lo && v[i] <= hi ? 1 : 0; return o; };
	/* grow (r > 0) or shrink (r < 0) a mask by |r| px (square) */
	M.grow = function (mask, w, h, r) {
		if (!r) return Uint8Array.from(mask); var a = M.blur(Float32Array.from(mask, function (v) { return v ? 1 : 0; }), w, h, Math.abs(r)), o = new Uint8Array(w * h);
		for (var i = 0; i < o.length; i++) o[i] = r > 0 ? (a[i] > 1e-6 ? 1 : 0) : (a[i] > 1 - 1e-6 ? 1 : 0);
		return o;
	};

	/* ---------- output ---------- */
	M.SIZES = [["1920x1080", "1920 × 1080 (HD, wide)"], ["1280x720", "1280 × 720"], ["3840x2160", "3840 × 2160 (4K)"], ["1080x1920", "1080 × 1920 (phone, tall)"], ["1080x1080", "1080 × 1080 (square)"], ["1080x1350", "1080 × 1350 (4:5)"]];
	M.parseSize = function (s) { var m = /^(\d+)x(\d+)$/.exec(String(s || "")); return m ? { w: +m[1], h: +m[2] } : { w: 1920, h: 1080 }; };
	M.fmtTime = function (t) { t = Math.max(0, +t || 0); var m = Math.floor(t / 60), s = t - m * 60; return m + ":" + (s < 10 ? "0" : "") + s.toFixed(1); };
	/* H.264 level string for a size and frame rate (avc1.6400xx, High profile) */
	M.avcCodec = function (w, h, fps) {
		var mbs = Math.ceil(w / 16) * Math.ceil(h / 16), rate = mbs * fps, L = [["28", 8192, 245760], ["2a", 8704, 522240], ["32", 22080, 589824], ["33", 36864, 983040], ["34", 36864, 2073600]];
		for (var i = 0; i < L.length; i++) if (mbs <= L[i][1] && rate <= L[i][2]) return "avc1.6400" + L[i][0];
		return "avc1.640034";
	};
	M.bitrate = function (w, h, fps) { return Math.round(clamp(w * h * fps * 0.11, 2e6, 6e7)); };

	/* settings saved in localStorage */
	M.DEF = { preset: "push", dur: 6, amt: 1, focus: 8, fov: 50, dir: 1, loop: false, ease: "smooth", view: "both", size: "1920x1080", fps: 30, bg: "#0b1220", aspect: "16:9" };
	M.cleanSettings = function (s) {
		var o = Object.assign({}, M.DEF); s = s || {};
		if (M.PRESETS.some(function (p) { return p.id === s.preset; })) o.preset = s.preset;
		["dur", "amt", "focus", "fov", "fps"].forEach(function (k) { if (isFinite(+s[k])) o[k] = +s[k]; });
		o.dur = clamp(o.dur, 0.5, 120); o.amt = clamp(o.amt, 0, 3); o.focus = clamp(o.focus, 0.5, 1e4); o.fov = clamp(o.fov, 10, 120); o.fps = [24, 25, 30, 50, 60].indexOf(o.fps) >= 0 ? o.fps : 30;
		o.dir = s.dir < 0 ? -1 : 1; o.loop = !!s.loop; o.ease = M.EASE[s.ease] ? s.ease : "smooth";
		o.view = ["cam", "both", "scene"].indexOf(s.view) >= 0 ? s.view : "both";
		if (M.SIZES.some(function (z) { return z[0] === s.size; })) o.size = s.size;
		if (/^#[0-9a-f]{6}$/i.test(s.bg || "")) o.bg = s.bg;
		return o;
	};
	M.aspectOf = function (size) { var z = M.parseSize(size); return z.w / z.h; };

	/* ---------- keyframes from outside (a saved file, the Video Editor): cleaned, sorted, at least two, else null ---------- */
	M.cleanKeys = function (keys, tk) {
		if (!Array.isArray(keys)) return null; tk = tk || "t";
		var out = keys.filter(function (k) { return k && typeof k === "object"; }).map(function (k) {
			var q = pose(k); q.yaw = clamp(q.yaw, -360, 360); q.pitch = clamp(q.pitch, -89, 89); q.roll = clamp(q.roll, -180, 180); q.fov = clamp(q.fov, 10, 120);
			["x", "y", "z"].forEach(function (a) { q[a] = clamp(q[a], -1e4, 1e4); });
			q[tk] = Math.max(0, isFinite(+k[tk]) ? +k[tk] : 0); if (tk === "u") q.u = Math.min(1, q.u); q.ease = M.EASE[k.ease] ? k.ease : "smooth"; return q;
		}).sort(function (a, b) { return a[tk] - b[tk]; });
		return out.length >= 2 && out[out.length - 1][tk] > out[0][tk] ? out : null;
	};
	/* the engine's scene (MESParallax, Video Editor): farthest card at ENGINE_FAR, nearest at ENGINE_FAR / ratio, fov 50.
	   lookKeys = the camera keys of a look over u 0..1: the look's own keys (u) when it has them, else its preset. */
	M.ENGINE_FAR = 20;
	M.lookKeys = function (look, ratio) {
		look = look || {};
		var own = look.keys && M.cleanKeys(look.keys, "u");
		if (own) return own.map(function (k) { var q = Object.assign({}, k); q.t = k.u; delete q.u; return q; });
		var near = M.ENGINE_FAR / clamp(+ratio || 5, 1.5, 20);
		return M.presetKeys(look.preset || "push", { dur: 1, amt: look.amt == null ? 1 : look.amt, focus: near * 1.6, fov: 50, dir: look.dir, loop: !!look.loop, ease: look.ease || "smooth" });
	};

	/* ---------- scene file (.mesparallax): a stored ZIP of scene.json + one PNG per card (cards/1.png ...). The AI depth of bent cards
	   travels in the JSON (rounded to 4 decimals), so opening a file never runs the AI again. ---------- */
	M.FILE_APP = "mes-parallax"; M.FILE_V = 1;
	var CARD_NUM = ["u0", "v0", "u1", "v1", "d", "size", "dx", "dy", "op", "w", "h"];
	M.sceneJson = function (S, keys, cards, selIdx) {
		return {
			app: M.FILE_APP, v: M.FILE_V, saved: new Date().toISOString(), settings: M.cleanSettings(S), keys: M.cleanKeys(keys) || null,
			cards: (cards || []).map(function (c, i) {
				var o = { file: "cards/" + (i + 1) + ".png", name: String(c.name || "Picture").slice(0, 80), kind: c.kind === "bent" ? "bent" : "pic", fit: c.fit === "cover" ? "cover" : "", vis: c.vis !== false, autoFill: c.autoFill === false ? false : !!c.autoFill };
				CARD_NUM.forEach(function (k) { if (isFinite(+c[k])) o[k] = +c[k]; });
				if (i === selIdx) o.sel = true;
				if (c.kind === "bent" && c.bend) o.bend = { v: Array.prototype.map.call(c.bend.v, function (x) { return Math.round(x * 1e4) / 1e4; }), gw: c.bend.gw, gh: c.bend.gh, near: c.bend.near, far: c.bend.far, tear: c.bend.tear };
				return o;
			})
		};
	};
	M.readScene = function (o) {
		if (!o || o.app !== M.FILE_APP || !Array.isArray(o.cards)) throw new Error("This is not a MES 3D Photo & Parallax scene.");
		if ((+o.v || 0) > M.FILE_V) throw new Error("This scene was saved by a newer version of the page. Reload the page and try again.");
		var cards = o.cards.slice(0, 64).map(function (c) {
			if (!c || typeof c.file !== "string" || !/^cards\/\d+\.png$/.test(c.file)) throw new Error("A card in the file is damaged.");
			var r = { file: c.file, name: String(c.name || "Picture").slice(0, 80), kind: c.kind === "bent" ? "bent" : "pic", fit: c.fit === "cover" ? "cover" : "", vis: c.vis !== false, autoFill: !!c.autoFill, sel: !!c.sel,
				u0: -1, v0: -1, u1: 1, v1: 1, d: 20, size: 100, dx: 0, dy: 0, op: 1, w: 2, h: 2 };
			CARD_NUM.forEach(function (k) { if (isFinite(+c[k])) r[k] = +c[k]; });
			r.d = clamp(r.d, 0.05, 1e5); r.size = clamp(r.size, 1, 1e4); r.op = clamp(r.op, 0, 1);
			if (r.kind === "bent") {
				var b = c.bend || {}, gw = b.gw | 0, gh = b.gh | 0;
				if (!(gw >= 2 && gh >= 2 && Array.isArray(b.v) && b.v.length === gw * gh)) throw new Error("A 3D card in the file is damaged.");
				r.bend = { v: Float32Array.from(b.v, function (x) { return clamp(+x || 0, 0, 1); }), gw: gw, gh: gh, near: clamp(+b.near || 4, 0.05, 1e5), far: clamp(+b.far || 20, 0.05, 1e5), tear: isFinite(+b.tear) ? +b.tear : 1.12 };
			}
			return r;
		});
		return { settings: M.cleanSettings(o.settings), keys: M.cleanKeys(o.keys), cards: cards };
	};

	if (typeof module !== "undefined" && module.exports) module.exports = M;
	root.MESPar = M;
})(typeof window !== "undefined" ? window : globalThis);

/* MESParallax: the 3D Photo & Parallax look as an engine other pages can use (the MES Video Editor draws its "3D parallax look" with it).
 * Served as /parallax/js/parallax-engine.js = lib.js (MESPar) + this file (build_tool_apps.py extra_js). three.js 0.170.0 and the AI depth
 * model (Depth Anything V2 Small through transformers.js 3.7.6, same browser cache as /parallax and 3D Studio) load on first use.
 *   MESParallax.prepare(key, image, {mode: "split"|"bend", n, ratio, depthKey}, onProgress) -> Promise<prep> (same key = same promise)
 *   MESParallax.get(key) -> prep or null;  MESParallax.status(key) -> "ready" | "busy" | "error" | ""
 *   MESParallax.frame(prep, look {preset, amt, dir, loop, ease, keys?}, u (0..1 through the move), w, h) -> canvas (drawImage it right away)
 *     look.keys = the look's own camera keyframes [{u 0..1, x, y, z, yaw, pitch, fov, ease}] (MESPar.lookKeys), else the preset is used
 *   MESParallax.subject(canvas, onProgress) -> Promise<{d: Float32Array 0..1 (1 = subject), w, h}> at the canvas size: IS-Net, the Photo Editor's model + cache
 * Depth grids are kept in IndexedDB "mes-parallax" / "kv" under "depth:<depthKey>", so a reload does not run the AI again. */
(function () {
	"use strict";
	var P = window.MESPar; if (!P || window.MESParallax) return;
	var THREE = null, R = null, canvas = null, preps = {}, jobs = {}, errs = {}, imp;
	try { imp = new Function("u", "return import(u)"); } catch (e) { imp = null; }
	var THREE_URL = "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js", TFLIB = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.6/dist/transformers.min.js", DEPTH_ID = "onnx-community/depth-anything-v2-small";
	var TF = null, depthModel = null, FAR = 20;
	function loadThree() { if (THREE) return Promise.resolve(THREE); if (!imp) return Promise.reject(new Error("modules not supported")); return imp(THREE_URL).catch(function () { return imp("https://unpkg.com/three@0.170.0/build/three.module.min.js"); }).then(function (m) { THREE = m; return m; }); }
	function gpuF16() { if (!navigator.gpu) return Promise.resolve(false); return navigator.gpu.requestAdapter().then(function (a) { return !!(a && a.features && a.features.has("shader-f16")); }).catch(function () { return false; }); }
	function getDepth(prog) {
		if (depthModel) return depthModel;
		return (depthModel = imp(TFLIB).then(function (m) { TF = m; return gpuF16(); }).then(function (gpu) {
			function load(o) { return TF.pipeline("depth-estimation", DEPTH_ID, o); }
			return load({ progress_callback: prog, dtype: gpu ? "fp16" : "q8", device: gpu ? "webgpu" : "wasm" }).catch(function (e) { if (!gpu) throw e; return load({ progress_callback: prog, dtype: "q8", device: "wasm" }); });
		}).catch(function (e) { depthModel = null; throw e; }));
	}
	/* ---------- depth cache ---------- */
	function db() { return new Promise(function (res, rej) { var r = indexedDB.open("mes-parallax", 1); r.onupgradeneeded = function () { r.result.createObjectStore("kv"); }; r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; }); }
	function dget(k) { return db().then(function (d) { return new Promise(function (res) { var tx = d.transaction("kv", "readonly"), g = tx.objectStore("kv").get(k); g.onsuccess = function () { res(g.result || null); }; g.onerror = function () { res(null); }; tx.oncomplete = function () { d.close(); }; }); }).catch(function () { return null; }); }
	function dput(k, v) { return db().then(function (d) { return new Promise(function (res) { var tx = d.transaction("kv", "readwrite"); tx.objectStore("kv").put(v, k); tx.oncomplete = function () { d.close(); res(); }; tx.onerror = function () { d.close(); res(); }; }); }).catch(function () { }); }
	function toCanvas(img, max) {
		var w = img.width || img.naturalWidth || img.videoWidth, h = img.height || img.naturalHeight || img.videoHeight, s = Math.min(1, max / Math.max(w, h)), c = document.createElement("canvas");
		c.width = Math.max(2, Math.round(w * s)); c.height = Math.max(2, Math.round(h * s)); var x = c.getContext("2d", { willReadFrequently: true }); x.imageSmoothingQuality = "high"; x.drawImage(img, 0, 0, c.width, c.height);
		return { c: c, w: c.width, h: c.height, rgba: x.getImageData(0, 0, c.width, c.height).data };
	}
	function rgbaCanvas(rgba, w, h) { var c = document.createElement("canvas"); c.width = w; c.height = h; c.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(rgba), w, h), 0, 0); return c; }
	// nearness 0..1 for the picture (w x h): from the cache or the AI
	function depthFor(dk, src, prog) {
		return (dk ? dget("depth:" + dk) : Promise.resolve(null)).then(function (hit) {
			if (hit && hit.d && hit.w) return hit;
			if (!imp) throw new Error("this browser cannot load the AI model");
			return getDepth(prog).then(function (run) { if (prog) prog({ status: "depth" }); return run(TF.RawImage.fromCanvas(toCanvas(src, 768).c)); }).then(function (out) {
				var t = out.predicted_depth, dims = t.dims, h = dims[dims.length - 2], w = dims[dims.length - 1];
				return Promise.resolve(t.data).then(function (data) {
					var nd = P.normDepth(Float32Array.from(data)), W = Math.min(w, 384), H = Math.max(2, Math.round(W * h / w)), g = { d: P.resample(nd, w, h, W, H), w: W, h: H };
					if (dk) dput("depth:" + dk, g); return g;
				});
			});
		});
	}
	/* ---------- preparing a picture: its cards (or bent mesh) as a three.js group ---------- */
	function texOf(c) { var t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.minFilter = THREE.LinearMipmapLinearFilter; return t; }
	function build(img, g, o) {
		var work = toCanvas(img, 1280), A = work.w / work.h, near = FAR / o.ratio, group = new THREE.Group(), rect = { u0: -1, v0: -1, u1: 1, v1: 1 }, far = null, fov = 50;
		var v = P.blur(P.resample(g.d, g.w, g.h, work.w, work.h), work.w, work.h, 1);
		if (o.mode === "bend") {
			var sm = toCanvas(img, 640), bv = P.blur(P.resample(g.d, g.w, g.h, sm.w, sm.h), sm.w, sm.h, 1), back = P.splitDepth(sm.rgba, sm.w, sm.h, bv, 3, { feather: 0, grow: 0 })[0];
			for (var i = 3; i < back.rgba.length; i += 4) back.rgba[i] = 255;
			far = plane(rgbaCanvas(back.rgba, sm.w, sm.h), FAR * 1.03);
			var gw = Math.max(16, Math.min(240, Math.round(work.w / 5))), gh = Math.max(9, Math.round(gw * work.h / work.w)), gv = P.blur(P.resample(g.d, g.w, g.h, gw, gh), gw, gh, 1);
			var bm = P.bentMesh(gv, gw, gh, rect, near, FAR, fov, A, 1.12), mid = (near + FAR) / 2;
			for (var k = 2; k < bm.pos.length; k += 3) bm.pos[k] += mid;
			var geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(bm.pos, 3)); geo.setAttribute("uv", new THREE.BufferAttribute(bm.uv, 2)); geo.setIndex(bm.index);
			var mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: texOf(work.c), transparent: true, depthWrite: true, alphaTest: 0.05, side: THREE.DoubleSide })); mesh.position.z = -mid; group.add(mesh);
		} else {
			var parts = P.splitDepth(work.rgba, work.w, work.h, v, o.n, { feather: 1.5, grow: 2 });
			parts.forEach(function (pt, k2) { var m = plane(rgbaCanvas(pt.rgba, work.w, work.h), k2 === 0 ? FAR : +P.depthToDist(pt.level, near, FAR).toPrecision(3)); if (k2 === 0) far = m; });
		}
		function plane(cv, d) {
			var r = P.cardRect({ u0: -1, v0: -1, u1: 1, v1: 1, d: d }, fov, A), m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: texOf(cv), transparent: true, depthWrite: false, side: THREE.DoubleSide }));
			m.scale.set(r.w, r.h, 1); m.position.set(r.x, r.y, r.z); m.userData.base = [r.w, r.h]; m.userData.d = d; group.add(m); return m;
		}
		return { group: group, aspect: A, near: near, far: far, fov: fov, scene: null, lookKey: "" };
	}
	function prepare(key, img, o, prog) {
		if (preps[key]) return Promise.resolve(preps[key]);
		if (jobs[key]) return jobs[key];
		o = Object.assign({ mode: "split", n: 4, ratio: 5 }, o || {}); o.n = P.clamp(o.n | 0 || 4, 2, 6); o.ratio = P.clamp(+o.ratio || 5, 1.5, 20);
		delete errs[key];
		jobs[key] = loadThree().then(function () { return depthFor(o.depthKey, img, prog); }).then(function (g) {
			var pr = build(img, g, o), sc = new THREE.Scene(); sc.add(pr.group); pr.scene = sc; preps[key] = pr; delete jobs[key]; return pr;
		}).catch(function (e) { delete jobs[key]; errs[key] = (e && e.message) || String(e); throw e; });
		return jobs[key];
	}
	var cam = null;
	function frame(pr, look, u, w, h) {
		if (!R) { canvas = document.createElement("canvas"); R = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true, preserveDrawingBuffer: true }); R.setPixelRatio(1); R.setClearColor(0x000000, 0); cam = new THREE.PerspectiveCamera(50, 1, 0.02, 1e5); cam.rotation.order = "YXZ"; }
		look = look || {};
		var keys = P.lookKeys(look, FAR / pr.near);
		var lk = JSON.stringify([look.preset, look.amt, look.dir, !!look.loop, look.keys || null]);
		if (pr.lookKey !== lk && pr.far && pr.far.userData.base) { // grow the farthest card so the move never shows past it
			var need = P.overscan(keys, pr.far.userData.d, pr.fov, pr.aspect), s = isFinite(need) ? Math.max(1, need * 1.02) : 1.5;
			pr.far.scale.set(pr.far.userData.base[0] * s, pr.far.userData.base[1] * s, 1); pr.lookKey = lk;
		}
		w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h));
		if (canvas.width !== w || canvas.height !== h) R.setSize(w, h, false);
		var p = P.camAt(keys, P.clamp(u, 0, 1));
		cam.aspect = w / h; cam.position.set(p.x, p.y, p.z); cam.rotation.set(p.pitch * Math.PI / 180, p.yaw * Math.PI / 180, p.roll * Math.PI / 180, "YXZ"); cam.fov = p.fov; cam.updateProjectionMatrix();
		R.clear(); R.render(pr.scene, cam);
		return canvas;
	}
	/* ---------- AI fill (LaMa inpainting, Apache-2.0, OpenCV's ONNX build; same file + Cache API cache as the Photo Editor's object eraser) ----------
	 * inpaint(canvas, mask (w*h, non-zero = fill), onProgress) -> Promise<canvas>: a window round the masked area (with context) goes through the
	 * model at 512 x 512 and back; only the masked pixels (grown 2 px, feathered) change. A huge area is filled at lower detail. */
	var ORT = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/ort.all.min.js", LAMA = "https://huggingface.co/opencv/inpainting_lama/resolve/main/inpainting_lama_2025jan.onnx", LAMA_MB = 92.6, ortP = null, lamaP = null, lamaProv = "";
	function ortLoad() { return window.ort ? Promise.resolve(window.ort) : (ortP = ortP || new Promise(function (res, rej) { var sc = document.createElement("script"); sc.src = ORT; sc.onload = function () { res(window.ort); }; sc.onerror = function () { ortP = null; rej(new Error("could not load the AI engine (offline?)")); }; document.head.appendChild(sc); })); }
	function modelBytes(prog) {
		var cp = window.caches ? caches.open("mes-photo-editor-models").catch(function () { return null; }) : Promise.resolve(null);
		return cp.then(function (cache) {
			return (cache ? cache.match(LAMA) : Promise.resolve(null)).then(function (hit) {
				if (hit) return hit.arrayBuffer();
				return fetch(LAMA).then(function (r) {
					if (!r.ok) throw new Error("model download failed (" + r.status + ")");
					var total = +r.headers.get("content-length") || LAMA_MB * 1e6, rd = r.body.getReader(), got = 0, parts = [];
					function pump() { return rd.read().then(function (x) { if (x.done) return; parts.push(x.value); got += x.value.length; if (prog) prog({ file: "lama", loaded: got, total: total }); return pump(); }); }
					return pump().then(function () { var buf = new Uint8Array(got), q = 0; parts.forEach(function (a) { buf.set(a, q); q += a.length; }); if (cache) cache.put(LAMA, new Response(buf, { headers: { "content-type": "application/octet-stream" } })).catch(function () { }); return buf.buffer; });
				});
			});
		});
	}
	function lamaSession(prog, wasm) {
		if (lamaP && !wasm) return lamaP;
		lamaP = Promise.all([ortLoad(), modelBytes(prog)]).then(function (r) {
			var ort = r[0], tries = wasm || !navigator.gpu ? ["wasm"] : ["webgpu", "wasm"];
			function next(i) { return ort.InferenceSession.create(r[1], { executionProviders: [tries[i]] }).then(function (s) { lamaProv = tries[i]; return { s: s, ort: ort }; }, function (e) { if (i + 1 < tries.length) return next(i + 1); throw e; }); }
			return next(0);
		}).catch(function (e) { lamaP = null; throw e; });
		return lamaP;
	}
	function inpaint(src, mask, prog) {
		var W = src.width, H = src.height, x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1, x, y, i;
		for (y = 0; y < H; y++) for (x = 0; x < W; x++) if (mask[y * W + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
		var out = document.createElement("canvas"); out.width = W; out.height = H; out.getContext("2d").drawImage(src, 0, 0);
		if (x1 < 0) return Promise.resolve(out);
		var bw = x1 - x0 + 1, bh = y1 - y0 + 1, S = Math.max(512, Math.max(bw, bh) + Math.max(96, Math.round(Math.max(bw, bh) * 0.6))), ww = Math.min(S, W), wh = Math.min(S, H);
		var wx = Math.round(Math.min(Math.max(0, (x0 + x1) / 2 - ww / 2), W - ww)), wy = Math.round(Math.min(Math.max(0, (y0 + y1) / 2 - wh / 2), H - wh));
		var a512 = document.createElement("canvas"); a512.width = a512.height = 512; var ax = a512.getContext("2d", { willReadFrequently: true }); ax.imageSmoothingQuality = "high"; ax.drawImage(src, wx, wy, ww, wh, 0, 0, 512, 512);
		var wm = new Float32Array(ww * wh); for (y = 0; y < wh; y++) for (x = 0; x < ww; x++) wm[y * ww + x] = mask[(y + wy) * W + x + wx] ? 1 : 0;
		var m512 = P.resample(wm, ww, wh, 512, 512), n = 512 * 512, ad = ax.getImageData(0, 0, 512, 512).data, img = new Float32Array(3 * n), mk = new Float32Array(n), gm = P.blur(m512, 512, 512, 2);
		for (i = 0; i < n; i++) { img[i] = ad[i * 4] / 255; img[n + i] = ad[i * 4 + 1] / 255; img[2 * n + i] = ad[i * 4 + 2] / 255; mk[i] = gm[i] > 0.02 ? 1 : 0; }
		return lamaSession(prog).then(function (o) {
			if (prog) prog({ status: "fill", provider: lamaProv });
			function run(o2) { var fe = { image: new o2.ort.Tensor("float32", img, [1, 3, 512, 512]), mask: new o2.ort.Tensor("float32", mk, [1, 1, 512, 512]) }; return o2.s.run(fe); }
			return run(o).catch(function (e) { if (lamaProv !== "webgpu") throw e; return lamaSession(null, true).then(run); });
		}).then(function (res) {
			var r = res.output.data, rc = document.createElement("canvas"); rc.width = rc.height = 512; var rx = rc.getContext("2d"), id = rx.createImageData(512, 512);
			for (var k = 0; k < n; k++) { id.data[k * 4] = r[k]; id.data[k * 4 + 1] = r[n + k]; id.data[k * 4 + 2] = r[2 * n + k]; id.data[k * 4 + 3] = 255; } rx.putImageData(id, 0, 0);
			var bk = document.createElement("canvas"); bk.width = ww; bk.height = wh; var bx = bk.getContext("2d"); bx.imageSmoothingQuality = "high"; bx.drawImage(rc, 0, 0, ww, wh);
			var soft = P.blur(P.blur(wm, ww, wh, 2).map(function (v) { return v > 0.01 ? 1 : 0; }), ww, wh, 2), sc = document.createElement("canvas"); sc.width = ww; sc.height = wh; var sx = sc.getContext("2d"), sd = sx.createImageData(ww, wh);
			for (var j = 0; j < soft.length; j++) { sd.data[j * 4 + 3] = Math.round(soft[j] * 255); } sx.putImageData(sd, 0, 0);
			bx.globalCompositeOperation = "destination-in"; bx.drawImage(sc, 0, 0);
			out.getContext("2d").drawImage(bk, wx, wy); return out;
		});
	}
	/* ---------- AI subject (IS-Net "general use", Apache-2.0, through transformers.js: the same model + browser cache as the Photo Editor's
	   Remove background and the Darkroom's smart masks). -> {d (0..1, min-max normalised), w, h} at the source canvas's size ---------- */
	var ISNET = "Ko033/isnet-general-use-onnx", isnetP = null;
	function isnet(prog) {
		if (isnetP) return isnetP;
		return (isnetP = (TF ? Promise.resolve(TF) : imp(TFLIB).then(function (m) { TF = m; return m; })).then(function () { return gpuF16(); }).then(function (gpu) {
			function load(o) { return Promise.all([TF.AutoModel.from_pretrained(ISNET, o), TF.AutoProcessor.from_pretrained(ISNET)]).then(function (a) { return { model: a[0], proc: a[1] }; }); }
			return load({ progress_callback: prog, dtype: gpu ? "fp16" : "q8", device: gpu ? "webgpu" : "wasm" }).catch(function (e) { if (!gpu) throw e; return load({ progress_callback: prog, dtype: "q8", device: "wasm" }); });
		}).catch(function (e) { isnetP = null; throw e; }));
	}
	function subject(src, prog) {
		if (!imp) return Promise.reject(new Error("this browser cannot load the AI model"));
		var work = toCanvas(src, 1024);
		return isnet(prog).then(function (m) {
			if (prog) prog({ status: "subject" });
			return Promise.resolve(m.proc(TF.RawImage.fromCanvas(work.c))).then(function (inp) {
				var s = m.model.sessions.model, feed = {}; feed[s.inputNames[0]] = inp.pixel_values;
				return m.model(feed).then(function (res) {
					var o = res[s.outputNames[0]], dims = o.dims, h = dims[dims.length - 2], w = dims[dims.length - 1];
					return Promise.resolve(o.data).then(function (d) {
						var a = Float32Array.from(d), mn = Infinity, mx = -Infinity, i; for (i = 0; i < a.length; i++) { if (a[i] < mn) mn = a[i]; if (a[i] > mx) mx = a[i]; }
						var rg = Math.max(1e-6, mx - mn); for (i = 0; i < a.length; i++) a[i] = (a[i] - mn) / rg;
						var W = src.width, H = src.height; return { d: P.resample(a, w, h, W, H), w: W, h: H };
					});
				});
			});
		});
	}
	window.MESParallax = {
		prepare: prepare, frame: frame, subject: subject, isnetMB: function () { return navigator.gpu ? 88 : 46; }, loadThree: loadThree, inpaint: inpaint, lamaMB: LAMA_MB, provider: function () { return lamaProv; }, depthFor: depthFor,
		get: function (k) { return preps[k] || null; },
		status: function (k) { return preps[k] ? "ready" : jobs[k] ? "busy" : errs[k] ? "error" : ""; },
		error: function (k) { return errs[k] || ""; },
		drop: function (k) { var p = preps[k]; if (!p) return; p.group.traverse(function (o) { if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } }); delete preps[k]; }
	};
})();

/* MES 3D Photo & Parallax (mes.fm/parallax): flat pictures as cards at different distances, a camera moving past them (parallax),
 * AI depth (Depth Anything V2 Small, Apache-2.0, through transformers.js 3.7.6, same model and browser cache as 3D Studio's Photo to 3D)
 * to split one photo into cards or bend it into 3D, and an MP4 made frame by frame with WebCodecs + mp4-muxer. three.js 0.170.0 draws.
 * Maths in lib.js (MESPar). Cards + settings stay in this browser (IndexedDB "mes-parallax", localStorage "mes-parallax:v1"). */
(function () {
	"use strict";
	var P = window.MESPar, root = document.getElementById("px");
	if (!P || !root) return;
	function $(id) { return document.getElementById(id); }
	var KEY = "mes-parallax:v1", S = P.cleanSettings(read(KEY)), custom = null; // custom = the user's own keyframes, or null (= the preset)
	try { var sv = read(KEY); if (sv && Array.isArray(sv.keys) && sv.keys.length > 1) custom = P.sortKeys(sv.keys.map(function (k) { var q = P.pose(k); q.t = +k.t || 0; q.ease = P.EASE[k.ease] ? k.ease : "smooth"; return q; })); } catch (e) { custom = null; }
	function read(k) { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } }
	function saveS() { try { var o = Object.assign({}, S); if (custom) o.keys = custom; localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { /* full */ } if (window.MESParallaxChanged) MESParallaxChanged(); }
	var imp; try { imp = new Function("u", "return import(u)"); } catch (e) { imp = null; }
	var THREE = null, R = null, scene, camA, camB, cardGroup, helpGroup, frustum, pathLine, grid, cards = [], selId = null, t = 0, playing = false, dirty = true, nextId = 1;
	var orb = { yaw: 58, pitch: 16, dist: 60, tx: 0, ty: 0, tz: -20 }, regions = { cam: null, scene: null, frame: null };
	var stage = $("px-stage"), cv = $("px-cv");

	function toast(m, ms) { var el = document.querySelector(".tu-toast") || document.body.appendChild(Object.assign(document.createElement("div"), { className: "tu-toast" })); el.style.zIndex = 2147483647; el.textContent = m; el.classList.add("tu-toast--show"); clearTimeout(toast.t); toast.t = setTimeout(function () { el.classList.remove("tu-toast--show"); }, ms || 3200); }
	function aspect() { return P.aspectOf(S.size); }
	function keys() { return custom || P.presetKeys(S.preset, { dur: S.dur, amt: S.amt, focus: S.focus, fov: S.fov, dir: S.dir, loop: S.loop, ease: S.ease }); }
	function dur() { return Math.max(0.1, P.duration(keys())); }
	function logV(d, lo, hi) { return Math.log(d / lo) / Math.log(hi / lo); }
	function logD(v, lo, hi) { return lo * Math.pow(hi / lo, v); }
	function fmtD(d) { return d < 10 ? d.toFixed(2) + " m" : d < 100 ? d.toFixed(1) + " m" : Math.round(d) + " m"; }

	/* ---------- three.js ---------- */
	function loadThree() {
		if (THREE) return Promise.resolve(THREE);
		if (!imp) return Promise.reject(new Error("This browser cannot load modules."));
		return imp("three").catch(function () { return imp("https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js"); }).then(function (m) { THREE = m; return m; });
	}
	function initGL() {
		R = new THREE.WebGLRenderer({ canvas: cv, antialias: true, preserveDrawingBuffer: true });
		R.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); R.autoClear = false;
		scene = new THREE.Scene(); cardGroup = new THREE.Group(); helpGroup = new THREE.Group(); scene.add(cardGroup); scene.add(helpGroup);
		camA = new THREE.PerspectiveCamera(50, 16 / 9, 0.02, 1e5); camA.rotation.order = "YXZ"; camA.layers.set(0);
		camB = new THREE.PerspectiveCamera(45, 1, 0.05, 2e5); camB.layers.enable(1);
		var fg = new THREE.BufferGeometry(); fg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(16 * 3), 3));
		frustum = new THREE.LineSegments(fg, new THREE.LineBasicMaterial({ color: 0xf59e0b })); frustum.layers.set(1); helpGroup.add(frustum);
		var pg = new THREE.BufferGeometry(); pg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(121 * 3), 3));
		pathLine = new THREE.Line(pg, new THREE.LineBasicMaterial({ color: 0x22d3ee })); pathLine.layers.set(1); helpGroup.add(pathLine);
		new ResizeObserver(function () { dirty = true; }).observe(stage);
		loop();
	}
	function applyPose(cam, p) { cam.position.set(p.x, p.y, p.z); cam.rotation.set(p.pitch * Math.PI / 180, p.yaw * Math.PI / 180, p.roll * Math.PI / 180, "YXZ"); cam.fov = p.fov; cam.updateProjectionMatrix(); }

	function texOf(c) {
		if (c.tex) return c.tex;
		var tx = new THREE.CanvasTexture(c.canvas); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8; tx.generateMipmaps = true; tx.minFilter = THREE.LinearMipmapLinearFilter;
		return (c.tex = tx);
	}
	function rebuild() { // (re)make every card's mesh from its settings
		if (!THREE) return;
		while (cardGroup.children.length) { var o = cardGroup.children.pop(); if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }
		helpGroup.children.slice().forEach(function (o) { if (o.userData.outline) { helpGroup.remove(o); o.geometry.dispose(); o.material.dispose(); } });
		var A = aspect();
		cards.forEach(function (c) {
			if (!c.vis) return;
			var mat = new THREE.MeshBasicMaterial({ map: texOf(c), transparent: true, opacity: c.op, side: THREE.DoubleSide, depthWrite: c.kind === "bent", alphaTest: c.kind === "bent" ? 0.05 : 0 }), mesh, r;
			if (c.kind === "bent") {
				var b = c.bend, bm = P.bentMesh(b.v, b.gw, b.gh, c, b.near, b.far, S.fov, A, b.tear), mid = (b.near + b.far) / 2, pos = bm.pos;
				for (var i = 2; i < pos.length; i += 3) pos[i] += mid;
				var g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.BufferAttribute(bm.uv, 2)); g.setIndex(bm.index);
				mesh = new THREE.Mesh(g, mat); mesh.position.set(0, 0, -mid);
				r = P.cardRect(Object.assign({}, c, { d: b.far, size: 100, dx: 0, dy: 0 }), S.fov, A);
			} else {
				r = P.cardRect(c, S.fov, A);
				mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat); mesh.scale.set(r.w, r.h, 1); mesh.position.set(r.x, r.y, r.z);
			}
			mesh.userData.card = c; cardGroup.add(mesh);
			var og = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(r.x - r.w / 2, r.y - r.h / 2, r.z), new THREE.Vector3(r.x + r.w / 2, r.y - r.h / 2, r.z), new THREE.Vector3(r.x + r.w / 2, r.y + r.h / 2, r.z), new THREE.Vector3(r.x - r.w / 2, r.y + r.h / 2, r.z)]);
			var ol = new THREE.LineLoop(og, new THREE.LineBasicMaterial({ color: c.id === selId ? 0xfacc15 : 0x94a3b8, transparent: true, opacity: c.id === selId ? 1 : 0.55 }));
			ol.layers.set(1); ol.userData.outline = true; helpGroup.add(ol);
		});
		// the overview camera looks at the middle of the cards
		var ds = cards.filter(function (c) { return c.vis; }).map(function (c) { return c.kind === "bent" ? c.bend.far : c.d; }), far = ds.length ? Math.max.apply(null, ds) : 20;
		orb.tz = -far / 2; if (!orb.set) orb.dist = far * 1.25;
		if (grid) { helpGroup.remove(grid); grid.geometry.dispose(); grid.material.dispose(); }
		var gh = far * Math.tan(S.fov * Math.PI / 360) * 1.1;
		grid = new THREE.GridHelper(far * 2.4, 24, 0x334155, 0x1e293b); grid.position.set(0, -gh, -far / 2); grid.layers.set(1); helpGroup.add(grid);
		updatePath(); dirty = true;
	}
	function updatePath() {
		if (!pathLine) return;
		var k = keys(), T = P.duration(k), a = pathLine.geometry.attributes.position;
		for (var i = 0; i <= 120; i++) { var p = P.camAt(k, T * i / 120); a.setXYZ(i, p.x, p.y, p.z); }
		a.needsUpdate = true; pathLine.geometry.computeBoundingSphere();
	}
	function updateFrustum(p) { // pyramid from the camera to a rectangle at 1/4 of the focus distance
		var b = P.basis(p), th = Math.tan(p.fov * Math.PI / 360), A = aspect(), L = Math.max(0.6, S.focus * 0.22), c = [], a = frustum.geometry.attributes.position, i = 0;
		for (var cy = -1; cy <= 1; cy += 2) for (var cx = -1; cx <= 1; cx += 2) c.push([p.x + L * (b.f[0] + b.r[0] * cx * th * A + b.u[0] * cy * th), p.y + L * (b.f[1] + b.r[1] * cx * th * A + b.u[1] * cy * th), p.z + L * (b.f[2] + b.r[2] * cx * th * A + b.u[2] * cy * th)]);
		function seg(q, r) { a.setXYZ(i++, q[0], q[1], q[2]); a.setXYZ(i++, r[0], r[1], r[2]); }
		var o = [p.x, p.y, p.z]; seg(o, c[0]); seg(o, c[1]); seg(o, c[2]); seg(o, c[3]); seg(c[0], c[1]); seg(c[1], c[3]); seg(c[3], c[2]); seg(c[2], c[0]);
		a.needsUpdate = true; frustum.geometry.computeBoundingSphere();
	}

	function layout() {
		var W = stage.clientWidth, H = stage.clientHeight, cam = null, sc = null, v = S.view;
		if (v === "cam") cam = [0, 0, W, H]; else if (v === "scene") sc = [0, 0, W, H];
		else if (W >= H * 1.25) { var cw = Math.round(W * 0.58); cam = [0, 0, cw, H]; sc = [cw, 0, W - cw, H]; }
		else { var ch = Math.round(H * 0.56); cam = [0, 0, W, ch]; sc = [0, ch, W, H - ch]; }
		var fr = null;
		if (cam) { var A = aspect(), fw = cam[2], fh = fw / A; if (fh > cam[3]) { fh = cam[3]; fw = fh * A; } fr = [cam[0] + (cam[2] - fw) / 2, cam[1] + (cam[3] - fh) / 2, fw, fh]; }
		regions = { cam: cam, scene: sc, frame: fr, W: W, H: H };
		var lc = $("px-labcam"), ls = $("px-labscene");
		lc.hidden = !fr; ls.hidden = !sc;
		if (fr) { lc.style.left = (fr[0] + 6) + "px"; lc.style.top = (fr[1] + 6) + "px"; }
		if (sc) { ls.style.left = (sc[0] + 6) + "px"; ls.style.top = (sc[1] + 6) + "px"; }
	}
	function render() {
		if (!R) return;
		layout();
		var g = regions, W = g.W, H = g.H; if (!W || !H) return;
		R.setSize(W, H, false);
		var p = P.camAt(keys(), t);
		R.setScissorTest(true);
		if (g.cam) {
			R.setScissor(g.cam[0], H - g.cam[1] - g.cam[3], g.cam[2], g.cam[3]); R.setClearColor(0x05080f, 1); R.clear();
			var f = g.frame; R.setViewport(f[0], H - f[1] - f[3], f[2], f[3]); R.setScissor(f[0], H - f[1] - f[3], f[2], f[3]);
			R.setClearColor(S.bg, 1); R.clear();
			camA.aspect = aspect(); applyPose(camA, p); R.render(scene, camA);
		}
		if (g.scene) {
			var s = g.scene; R.setViewport(s[0], H - s[1] - s[3], s[2], s[3]); R.setScissor(s[0], H - s[1] - s[3], s[2], s[3]);
			R.setClearColor(0x0f172a, 1); R.clear();
			updateFrustum(p);
			var y = orb.yaw * Math.PI / 180, pt = orb.pitch * Math.PI / 180;
			camB.position.set(orb.tx + orb.dist * Math.sin(y) * Math.cos(pt), orb.ty + orb.dist * Math.sin(pt), orb.tz + orb.dist * Math.cos(y) * Math.cos(pt));
			camB.aspect = s[2] / s[3]; camB.near = Math.max(0.01, orb.dist / 2000); camB.far = orb.dist * 50; camB.updateProjectionMatrix(); camB.lookAt(orb.tx, orb.ty, orb.tz);
			R.render(scene, camB);
		}
		R.setScissorTest(false);
	}
	var last = 0;
	function loop(now) {
		requestAnimationFrame(loop);
		if (playing) { var dt = last ? Math.min(0.1, (now - last) / 1000) : 0; t += dt; var D = dur(); if (t > D) t = t % D; dirty = true; showTime(); }
		last = now || 0;
		if (dirty) { dirty = false; render(); }
	}

	/* ---------- time bar ---------- */
	function showTime() {
		var D = dur(); $("px-time").textContent = P.fmtTime(t); $("px-dur").textContent = P.fmtTime(D);
		$("px-t").value = Math.round(t / D * 1000);
		var at = curKeyIndex(); Array.prototype.forEach.call(document.querySelectorAll("#px-kbody tr"), function (tr, i) { tr.classList.toggle("is-cur", i === at); });
	}
	function drawTicks() {
		var box = $("px-ticks"), k = keys(), D = dur(); box.innerHTML = "";
		k.forEach(function (q, i) { var el = document.createElement("i"); el.style.left = (q.t / D * 100) + "%"; el.title = "Keyframe " + (i + 1) + " at " + P.fmtTime(q.t); el.onclick = function () { setT(q.t); }; box.appendChild(el); });
	}
	function setT(v) { t = Math.max(0, Math.min(dur(), v)); dirty = true; showTime(); }
	function play(on) { playing = on == null ? !playing : on; if (playing && t >= dur() - 1e-3) t = 0; last = 0; $("px-play").textContent = playing ? "❚❚" : "▶"; dirty = true; }
	$("px-play").onclick = function () { play(); };
	$("px-t").oninput = function () { play(false); setT(this.value / 1000 * dur()); };
	document.addEventListener("keydown", function (e) {
		if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) && e.target.type !== "range") return;
		if (e.code === "Space" && root.classList.contains("has-cards")) { e.preventDefault(); play(); }
	});

	/* ---------- camera move controls ---------- */
	var pre = $("px-pre");
	P.PRESETS.forEach(function (p) { var b = document.createElement("button"); b.type = "button"; b.dataset.p = p.id; b.title = p.desc; b.textContent = p.icon + " " + p.name; pre.appendChild(b); });
	pre.onclick = function (e) { var b = e.target.closest("button"); if (!b) return; S.preset = b.dataset.p; custom = null; moveChanged(); };
	Object.keys(P.EASE_NAMES).forEach(function (k) { var o = document.createElement("option"); o.value = k; o.textContent = P.EASE_NAMES[k]; $("px-ease").appendChild(o); });
	P.SIZES.forEach(function (z) { var o = document.createElement("option"); o.value = z[0]; o.textContent = z[1]; $("px-size").appendChild(o); });
	function bindRange(id, get, set, fmt) {
		var el = $(id), out = $(id + "-o");
		el.addEventListener("input", function () { set(+el.value); if (out) out.textContent = fmt(); });
		return function () { el.value = get(); if (out) out.textContent = fmt(); };
	}
	var syncMove = [
		bindRange("px-dur-r", function () { return S.dur; }, function (v) { var old = dur(); S.dur = v; if (custom) { var k = v / old; custom.forEach(function (q) { q.t *= k; }); } moveChanged(true); }, function () { return S.dur + " s"; }),
		bindRange("px-amt", function () { return S.amt; }, function (v) { S.amt = v; dropCustom(); moveChanged(true); }, function () { return Math.round(S.amt * 100) + "%"; }),
		bindRange("px-focus", function () { return logV(S.focus, 0.5, 500); }, function (v) { S.focus = +logD(v, 0.5, 500).toPrecision(3); dropCustom(); moveChanged(true); }, function () { return fmtD(S.focus); }),
		bindRange("px-fov", function () { return S.fov; }, function (v) { S.fov = v; dropCustom(); rebuild(); moveChanged(true); }, function () { return S.fov + "°"; })
	];
	function dropCustom() { if (custom) { custom = null; toast("Back to the preset move (your keyframes were replaced)."); } }
	$("px-ease").onchange = function () { S.ease = this.value; dropCustom(); moveChanged(); };
	$("px-loop").onchange = function () { S.loop = this.checked; dropCustom(); moveChanged(); };
	$("px-rev").onchange = function () { S.dir = this.checked ? -1 : 1; dropCustom(); moveChanged(); };
	function moveChanged(fromSlider) {
		if (t > dur()) t = 0;
		saveS(); updatePath(); drawTicks(); renderKeys(); showTime(); checkEdges(); dirty = true;
		if (!fromSlider) syncMoveUI();
		Array.prototype.forEach.call(pre.children, function (b) { b.setAttribute("aria-pressed", String(!custom && b.dataset.p === S.preset)); });
	}
	function syncMoveUI() {
		syncMove.forEach(function (f) { f(); });
		$("px-ease").value = S.ease; $("px-loop").checked = S.loop; $("px-rev").checked = S.dir < 0;
		$("px-size").value = S.size; $("px-fps").value = String(S.fps); $("px-bg").value = S.bg;
		Array.prototype.forEach.call($("px-vmode").children, function (b) { b.setAttribute("aria-pressed", String(b.dataset.v === S.view)); });
	}
	$("px-vmode").onclick = function (e) { var b = e.target.closest("button"); if (!b) return; S.view = b.dataset.v; saveS(); syncMoveUI(); dirty = true; };
	$("px-size").onchange = function () {
		var oldA = aspect(); S.size = this.value; var A = aspect();
		cards.forEach(function (c) { if (c.fit === "cover") Object.assign(c, P.fitRect(c.w, c.h, A, true)); else { c.u0 *= oldA / A; c.u1 *= oldA / A; } });
		saveS(); rebuild(); checkEdges(); saveCards();
	};
	$("px-fps").onchange = function () { S.fps = +this.value; saveS(); };
	$("px-bg").oninput = function () { S.bg = this.value; saveS(); dirty = true; };

	/* ---------- keyframes ---------- */
	function ownKeys() { if (!custom) { custom = keys().map(function (q) { return Object.assign({}, q); }); $("px-keysbox").open = true; } return custom; }
	function curKeyIndex() { var k = keys(); for (var i = 0; i < k.length; i++) if (Math.abs(k[i].t - t) < 1e-3) return i; return -1; }
	var KF = [["x", 2], ["y", 2], ["z", 2], ["yaw", 1], ["pitch", 1], ["fov", 0]];
	function renderKeys() {
		var tb = $("px-kbody"), k = keys(); tb.innerHTML = "";
		$("px-keysnote").textContent = custom ? "(your own move)" : "(from the preset: change one to make it yours)";
		k.forEach(function (q, i) {
			var tr = document.createElement("tr"), h = '<td><input data-i="' + i + '" data-f="t" type="number" step="0.1" min="0" value="' + q.t.toFixed(2) + '"></td>';
			KF.forEach(function (f) { h += '<td><input data-i="' + i + '" data-f="' + f[0] + '" type="number" step="' + (f[1] ? Math.pow(10, -f[1]) : 1) + '" value="' + (+q[f[0]]).toFixed(f[1]) + '"></td>'; });
			h += '<td><select data-i="' + i + '" data-f="ease">' + Object.keys(P.EASE_NAMES).map(function (e) { return '<option value="' + e + '"' + (q.ease === e ? " selected" : "") + ">" + P.EASE_NAMES[e] + "</option>"; }).join("") + "</select></td>";
			tr.innerHTML = h; tr.onclick = function (e) { if (e.target.tagName !== "INPUT" && e.target.tagName !== "SELECT") setT(q.t); }; tb.appendChild(tr);
		});
	}
	$("px-kbody").addEventListener("change", function (e) {
		var el = e.target, i = +el.dataset.i, f = el.dataset.f; if (!f) return;
		var k = ownKeys(), q = k[i]; if (!q) return;
		if (f === "ease") q.ease = el.value; else { var v = +el.value; if (!isFinite(v)) return; q[f] = f === "t" ? Math.max(0, v) : f === "fov" ? Math.max(5, Math.min(140, v)) : v; }
		custom = P.sortKeys(k); moveChanged();
	});
	$("px-kprev").onclick = function () { var k = keys(), b = null; k.forEach(function (q) { if (q.t < t - 1e-3) b = q; }); setT(b ? b.t : 0); };
	$("px-knext").onclick = function () { var k = keys(); for (var i = 0; i < k.length; i++) if (k[i].t > t + 1e-3) { setT(k[i].t); return; } };
	$("px-kadd").onclick = function () { if (curKeyIndex() >= 0) { toast("There is already a keyframe here."); return; } var p = P.camAt(keys(), t), k = ownKeys(); p.t = t; p.ease = "smooth"; k.push(p); custom = P.sortKeys(k); moveChanged(); };
	$("px-kdel").onclick = function () { var i = curKeyIndex(); if (i < 0) { toast("Go to a keyframe first (◀ ▶)."); return; } var k = ownKeys(); if (k.length <= 2) { toast("A move needs at least two keyframes."); return; } k.splice(i, 1); moveChanged(); };
	$("px-kreset").onclick = function () { custom = null; moveChanged(); };

	/* ---------- cards ---------- */
	function selected() { return cards.filter(function (c) { return c.id === selId; })[0] || null; }
	function addCard(o) { var c = Object.assign({ id: nextId++, name: "Picture", u0: -1, v0: -1, u1: 1, v1: 1, d: 20, size: 100, dx: 0, dy: 0, op: 1, vis: true, kind: "pic", fit: "" }, o); cards.push(c); return c; }
	function sortCards() { cards.sort(function (a, b) { return (b.kind === "bent" ? b.bend.far : b.d) - (a.kind === "bent" ? a.bend.far : a.d); }); }
	function cardsChanged(keepSel) { sortCards(); if (!keepSel && !selected()) selId = cards.length ? cards[0].id : null; root.classList.toggle("has-cards", cards.length > 0); renderList(); renderSel(); rebuild(); checkEdges(); saveCards(); }
	function renderList() {
		var ul = $("px-clist"); ul.innerHTML = ""; $("px-ccount").textContent = cards.length ? "(" + cards.length + ", far to near)" : "";
		cards.forEach(function (c) {
			var li = document.createElement("li"); li.className = c.id === selId ? "is-sel" : ""; if (!c.thumb) c.thumb = thumbOf(c.canvas);
			li.innerHTML = '<img alt=""><span class="px-cn"></span><span class="px-cd"></span><button type="button" data-a="vis" title="Show / hide">' + (c.vis ? "👁" : "🚫") + '</button><button type="button" data-a="del" title="Remove">✕</button>';
			li.querySelector("img").src = c.thumb; li.querySelector(".px-cn").textContent = c.name + (c.kind === "bent" ? " (3D)" : "");
			li.querySelector(".px-cd").textContent = c.kind === "bent" ? fmtD(c.bend.near) + "–" + fmtD(c.bend.far) : fmtD(c.d);
			li.onclick = function (e) { var a = e.target.dataset && e.target.dataset.a; if (a === "vis") { c.vis = !c.vis; cardsChanged(true); return; } if (a === "del") { removeCard(c); return; } selId = c.id; renderList(); renderSel(); rebuild(); };
			ul.appendChild(li);
		});
	}
	function thumbOf(cvs) { var c = document.createElement("canvas"), s = Math.min(1, 112 / Math.max(cvs.width, cvs.height)); c.width = Math.max(1, Math.round(cvs.width * s)); c.height = Math.max(1, Math.round(cvs.height * s)); c.getContext("2d").drawImage(cvs, 0, 0, c.width, c.height); return c.toDataURL("image/png"); }
	function removeCard(c) {
		var i = cards.indexOf(c); if (i < 0) return; cards.splice(i, 1); if (c.tex) c.tex.dispose();
		if (selId === c.id) selId = null; cardsChanged();
		toast("Removed “" + c.name + "”.");
	}
	var syncSel = [
		bindRange("px-cd", function () { var c = selected(); return c ? logV(c.kind === "bent" ? c.bend.far : c.d, 0.5, 1000) : 0; }, function (v) { var c = selected(); if (!c) return; var d = +logD(v, 0.5, 1000).toPrecision(3); if (c.kind === "bent") { var r = c.bend.far / c.bend.near; c.bend.far = d; c.bend.near = d / r; } else c.d = d; selChanged(); }, function () { var c = selected(); return c ? fmtD(c.kind === "bent" ? c.bend.far : c.d) : ""; }),
		bindRange("px-cs", function () { var c = selected(); return c ? c.size : 100; }, function (v) { var c = selected(); if (c) { c.size = v; c.autoFill = false; selChanged(); } }, function () { var c = selected(); return c ? c.size + "%" : ""; }),
		bindRange("px-cx", function () { var c = selected(); return c ? c.dx : 0; }, function (v) { var c = selected(); if (c) { c.dx = v; selChanged(); } }, function () { var c = selected(); return c ? (c.dx * 100).toFixed(0) + "%" : ""; }),
		bindRange("px-cy", function () { var c = selected(); return c ? c.dy : 0; }, function (v) { var c = selected(); if (c) { c.dy = v; selChanged(); } }, function () { var c = selected(); return c ? (c.dy * 100).toFixed(0) + "%" : ""; }),
		bindRange("px-co", function () { var c = selected(); return c ? c.op : 1; }, function (v) { var c = selected(); if (c) { c.op = v; selChanged(); } }, function () { var c = selected(); return c ? Math.round(c.op * 100) + "%" : ""; })
	];
	var selT = 0;
	function selChanged() { rebuild(); checkEdges(); clearTimeout(selT); selT = setTimeout(function () { sortCards(); renderList(); saveCards(); }, 400); }
	function renderSel() {
		var c = selected(), box = $("px-sel"); box.hidden = !c; if (!c) return;
		$("px-selname").textContent = c.name + (c.kind === "bent" ? " (bent into 3D)" : "");
		syncSel.forEach(function (f) { f(); });
		var bent = c.kind === "bent"; $("px-cs").disabled = $("px-cx").disabled = $("px-cy").disabled = bent;
		$("px-ai").hidden = bent;
	}
	$("px-cfill").onclick = function () { var c = selected(); if (!c) return; Object.assign(c, P.fitRect(c.w, c.h, aspect(), true), { fit: "cover", size: 100, dx: 0, dy: 0 }); selChanged(); renderSel(); };
	$("px-cdup").onclick = function () { var c = selected(); if (!c) return; var n = addCard(Object.assign({}, c, { id: undefined, tex: null, name: c.name + " copy", d: c.kind === "bent" ? c.d : c.d * 0.8, bend: c.bend ? Object.assign({}, c.bend) : null })); n.id = nextId++; selId = n.id; cardsChanged(true); };
	$("px-cdel").onclick = function () { var c = selected(); if (c) removeCard(c); };
	$("px-cphoto").onclick = function () { var c = selected(); if (!c || !window.MESImg) return; c.canvas.toBlob(function (b) { MESImg.handoffSend("/photo", [new File([b], c.name.replace(/[^\w .-]+/g, "") + ".png", { type: "image/png" })]); }, "image/png"); };
	$("px-clear").onclick = function () { if (cards.length && !confirm("Start a new scene? The cards here will be removed.")) return; cards.forEach(function (c) { if (c.tex) c.tex.dispose(); }); cards = []; custom = null; t = 0; play(false); unlinkCloud(); cardsChanged(); moveChanged(); $("px-result").hidden = true; };
	$("px-edges").onclick = function () { fillEdges(true); };

	/* the farthest flat card must cover the frame for the whole move */
	function edgeNeed() {
		var flat = cards.filter(function (c) { return c.vis && c.kind !== "bent"; }); if (!flat.length) return null;
		var far = flat[0]; flat.forEach(function (c) { if (c.d > far.d) far = c; });
		var need = P.overscan(keys(), far.d, S.fov, aspect()), s = far.size / 100;
		var have = Math.min(-far.u0 * s - far.dx, far.u1 * s + far.dx, -far.v0 * s - far.dy, far.v1 * s + far.dy);
		return { card: far, need: need, have: have };
	}
	function checkEdges() {
		var w = $("px-warn"), e = edgeNeed();
		if (!e || e.need <= e.have + 1e-3) { w.hidden = true; return; }
		if (e.need !== Infinity && e.card.autoFill !== false && !checkEdges.busy) { checkEdges.busy = true; fillEdges(false); checkEdges.busy = false; return; }
		w.hidden = false; w.innerHTML = "";
		var s = document.createElement("span"); s.textContent = e.need === Infinity ? "The camera looks past the cards." : "The edge of “" + e.card.name + "” shows during the move."; w.appendChild(s);
		if (e.need !== Infinity) { var b = document.createElement("button"); b.type = "button"; b.textContent = "Fill edges"; b.onclick = function () { fillEdges(true); }; w.appendChild(b); }
	}
	function fillEdges(say) {
		var e = edgeNeed(); if (!e) return;
		if (e.need === Infinity) { toast("The camera turns too far: lower the strength."); return; }
		if (e.need <= e.have + 1e-3) { if (say) toast("The edges already stay out of the picture."); return; }
		var s = e.card.size / 100, base = e.have / s; e.card.size = Math.ceil(e.need / base * 102); e.card.autoFill = true; selChanged(); renderSel();
		if (say) toast("“" + e.card.name + "” is now " + e.card.size + "%.");
	}

	/* ---------- adding pictures ---------- */
	function readPicture(file) {
		return createImageBitmap(file, { imageOrientation: "from-image" }).catch(function () { return createImageBitmap(file); }).then(function (bmp) {
			var s = Math.min(1, 2048 / Math.max(bmp.width, bmp.height)), c = document.createElement("canvas");
			c.width = Math.max(2, Math.round(bmp.width * s)); c.height = Math.max(2, Math.round(bmp.height * s));
			var x = c.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(bmp, 0, 0, c.width, c.height); if (bmp.close) bmp.close();
			return c;
		});
	}
	function hasAlpha(c) { var w = Math.min(c.width, 200), h = Math.round(c.height * w / c.width), t2 = document.createElement("canvas"); t2.width = w; t2.height = Math.max(1, h); var x = t2.getContext("2d", { willReadFrequently: true }); x.drawImage(c, 0, 0, w, t2.height); var d = x.getImageData(0, 0, w, t2.height).data, n = 0; for (var i = 3; i < d.length; i += 4) if (d[i] < 240) n++; return n > d.length / 4 * 0.02; }
	function addFiles(files) {
		var sf = Array.prototype.filter.call(files || [], isScene)[0]; if (sf) return openFile(sf);
		files = Array.prototype.filter.call(files || [], function (f) { return /^image\//.test(f.type) || /\.(png|jpe?g|webp|gif|avif|bmp)$/i.test(f.name || ""); });
		if (!files.length) return Promise.resolve();
		return ensureGL().then(function () {
			return files.reduce(function (ch, f) {
				return ch.then(function () { return readPicture(f); }).then(function (cvs) {
					var first = cards.length === 0, A = aspect(), name = (f.name || "Picture").replace(/\.[a-z0-9]+$/i, "").slice(0, 40), alpha = hasAlpha(cvs), rect, ref = cards[0];
					if (!alpha && (first || !ref)) rect = Object.assign(P.fitRect(cvs.width, cvs.height, A, true), { fit: "cover" });
					else if (ref && Math.abs(cvs.width / cvs.height - ref.w / ref.h) < 0.03) rect = { u0: ref.u0, v0: ref.v0, u1: ref.u1, v1: ref.v1, fit: ref.fit };
					else { var fr = P.fitRect(cvs.width, cvs.height, A, false); rect = { u0: fr.u0 * 0.6, v0: fr.v0 * 0.6, u1: fr.u1 * 0.6, v1: fr.v1 * 0.6, fit: "" }; }
					var nearest = cards.reduce(function (m, c) { return Math.min(m, c.kind === "bent" ? c.bend.near : c.d); }, Infinity);
					var c = addCard(Object.assign({ name: name, canvas: cvs, w: cvs.width, h: cvs.height, d: first ? 20 : Math.max(1, +(nearest * 0.65).toPrecision(2)), file: f }, rect));
					selId = c.id;
					if (first) { S.focus = 12; syncMoveUI(); }
				});
			}, Promise.resolve()).then(function () {
				cardsChanged(true); moveChanged();
				var c = selected(); if (cards.length === 1 && c && !hasAlpha(c.canvas)) { toast("Tip: press 🪄 Make it 3D to split the photo into cards by depth.", 6000); $("px-ai").scrollIntoView({ block: "nearest", behavior: "smooth" }); }
			});
		}).catch(function (e) { toast("Could not open the picture: " + (e && e.message || e)); });
	}
	$("px-file").onchange = function () { addFiles(this.files); this.value = ""; };
	$("px-add").onclick = $("px-add2").onclick = function (e) { e.stopPropagation(); $("px-file").click(); };
	$("px-drop").onclick = function (e) { if (e.target.tagName !== "BUTTON") $("px-file").click(); };
	$("px-paste").onclick = function (e) {
		e.stopPropagation();
		if (!navigator.clipboard || !navigator.clipboard.read) { toast("Press Ctrl+V (Cmd+V) to paste a picture."); return; }
		navigator.clipboard.read().then(function (items) { var fs = []; return Promise.all(items.map(function (it) { var ty = it.types.filter(function (x) { return /^image\//.test(x); })[0]; return ty ? it.getType(ty).then(function (b) { fs.push(new File([b], "Pasted picture.png", { type: ty })); }) : null; })).then(function () { if (fs.length) addFiles(fs); else toast("There is no picture on the clipboard."); }); }).catch(function () { toast("Press Ctrl+V (Cmd+V) to paste a picture."); });
	};
	document.addEventListener("paste", function (e) { if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return; var fs = Array.prototype.filter.call(e.clipboardData && e.clipboardData.files || [], function (f) { return /^image\//.test(f.type); }); if (fs.length) { e.preventDefault(); addFiles(fs); } });
	["dragover", "dragenter"].forEach(function (ev) { root.addEventListener(ev, function (e) { if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types, "Files") >= 0) { e.preventDefault(); $("px-drop").classList.add("is-over"); } }); });
	root.addEventListener("dragleave", function (e) { if (!root.contains(e.relatedTarget)) $("px-drop").classList.remove("is-over"); });
	root.addEventListener("drop", function (e) { if (!e.dataTransfer || !e.dataTransfer.files.length) return; e.preventDefault(); $("px-drop").classList.remove("is-over"); addFiles(e.dataTransfer.files); });

	/* ---------- sample: clouds over the sea, as cards (like the MH370 cloud-card explainers) ---------- */
	function sampleCanvas(kind) {
		var W = 1600, H = 900, c = document.createElement("canvas"); c.width = W; c.height = H; var x = c.getContext("2d"), seed = { far: 3, band: 7, b: 11, a: 19 }[kind] || 1;
		function rnd() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
		function cloud(cx, cy, w, h, n, shade) {
			for (var i = 0; i < n; i++) {
				var px = cx + (rnd() - 0.5) * w, py = cy + (rnd() - 0.5) * h * 0.6 - Math.abs(px - cx) / w * h * 0.25, r = h * (0.25 + rnd() * 0.45);
				var g = x.createRadialGradient(px, py - r * 0.25, r * 0.1, px, py, r);
				g.addColorStop(0, "rgba(255,255,255,0.95)"); g.addColorStop(0.55, "rgba(" + shade + ",0.75)"); g.addColorStop(1, "rgba(" + shade + ",0)");
				x.fillStyle = g; x.beginPath(); x.arc(px, py, r, 0, Math.PI * 2); x.fill();
			}
		}
		if (kind === "far") {
			var g = x.createLinearGradient(0, 0, 0, H * 0.46); g.addColorStop(0, "#5b8fd1"); g.addColorStop(1, "#d7e6f4"); x.fillStyle = g; x.fillRect(0, 0, W, H * 0.46);
			var s = x.createLinearGradient(0, H * 0.46, 0, H); s.addColorStop(0, "#3d6f9a"); s.addColorStop(1, "#173a5c"); x.fillStyle = s; x.fillRect(0, H * 0.46, W, H);
			x.strokeStyle = "rgba(255,255,255,0.10)"; for (var i = 0; i < 140; i++) { var yy = H * 0.47 + Math.pow(rnd(), 1.6) * H * 0.53, ww = 10 + (yy - H * 0.46) * 0.25 * rnd(); x.lineWidth = 1 + (yy - H * 0.46) / 200; x.beginPath(); var xx = rnd() * W; x.moveTo(xx, yy); x.lineTo(xx + ww, yy); x.stroke(); }
		} else if (kind === "band") { for (var j = 0; j < 9; j++) cloud(80 + j * 180 + rnd() * 60, H * 0.43, 260, 70, 26, "214,226,238"); }
		else if (kind === "b") { cloud(W * 0.66, H * 0.56, 420, 170, 60, "200,212,226"); cloud(W * 0.86, H * 0.6, 260, 110, 34, "200,212,226"); }
		else { cloud(W * 0.3, H * 0.74, 640, 260, 90, "186,198,214"); cloud(W * 0.06, H * 0.84, 300, 150, 40, "186,198,214"); }
		return c;
	}
	$("px-sample").onclick = function (e) {
		e.stopPropagation();
		ensureGL().then(function () {
			cards.forEach(function (c) { if (c.tex) c.tex.dispose(); }); cards = [];
			var A = aspect(), base = Object.assign(P.fitRect(1600, 900, A, true), { fit: "cover", w: 1600, h: 900 });
			[["far", "Sky and sea", 90], ["band", "Far cloud band", 45], ["b", "Cloud B", 18], ["a", "Cloud A", 11]].forEach(function (q) { addCard(Object.assign({ name: q[1], canvas: sampleCanvas(q[0]), d: q[2] }, base)); });
			S.preset = "orbit"; S.focus = 18; S.amt = 1; S.dur = 8; S.loop = true; custom = null; selId = cards[0].id;
			cardsChanged(true); moveChanged(); fillEdges(false); play(true);
		}).catch(function (er) { toast("3D drawing did not start: " + (er && er.message || er)); });
	};

	/* ---------- AI depth ---------- */
	var TFLIB = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.6/dist/transformers.min.js", DEPTH_ID = "onnx-community/depth-anything-v2-small", TF = null, depthModel = null, cancelled = false;
	function gpuF16() { if (!navigator.gpu) return Promise.resolve(false); return navigator.gpu.requestAdapter().then(function (a) { return !!(a && a.features && a.features.has("shader-f16")); }).catch(function () { return false; }); }
	$("px-aimb").textContent = navigator.gpu ? "50" : "27";
	function getDepth(prog) {
		if (depthModel) return depthModel;
		return (depthModel = imp(TFLIB).then(function (m) { TF = m; return gpuF16(); }).then(function (gpu) {
			function load(o) { return TF.pipeline("depth-estimation", DEPTH_ID, o); }
			return load({ progress_callback: prog, dtype: gpu ? "fp16" : "q8", device: gpu ? "webgpu" : "wasm" }).catch(function (e) { if (!gpu) throw e; return load({ progress_callback: prog, dtype: "q8", device: "wasm" }); });
		}).catch(function (e) { depthModel = null; throw e; }));
	}
	function busy(on, text, frac) { $("px-busy").hidden = !on; if (text) $("px-busyt").textContent = text; $("px-busyp").style.width = Math.round((frac || 0) * 100) + "%"; }
	$("px-cancel").onclick = function () { cancelled = true; busy(false); };
	var aiMode = "split";
	$("px-aim").onclick = function (e) { var b = e.target.closest("button"); if (!b) return; aiMode = b.dataset.v; Array.prototype.forEach.call(this.children, function (x) { x.setAttribute("aria-pressed", String(x === b)); }); $("px-ai").classList.toggle("is-bend", aiMode === "bend"); };
	var syncAi = [bindRange("px-ain", function () { return $("px-ain").value; }, function () { }, function () { return $("px-ain").value; }), bindRange("px-aid", function () { return $("px-aid").value; }, function () { }, function () { return "1 : " + $("px-aid").value; })];
	syncAi.forEach(function (f) { f(); });
	function workPixels(cvs, max) { var s = Math.min(1, max / Math.max(cvs.width, cvs.height)), c = document.createElement("canvas"); c.width = Math.max(2, Math.round(cvs.width * s)); c.height = Math.max(2, Math.round(cvs.height * s)); var x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(cvs, 0, 0, c.width, c.height); return { c: c, w: c.width, h: c.height, rgba: x.getImageData(0, 0, c.width, c.height).data }; }
	function rgbaCanvas(rgba, w, h) { var c = document.createElement("canvas"); c.width = w; c.height = h; c.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(rgba), w, h), 0, 0); return c; }
	// AI fill behind near things for split cards: card k's hidden part (everything nearer than its layer) painted in by LaMa from the whole picture
	function aiFillParts(parts, work, v, n) {
		var cuts = P.cutLevels(v, n), lay = new Uint8Array(v.length), i; for (i = 0; i < v.length; i++) lay[i] = P.layerOf(v[i], cuts);
		var chain = Promise.resolve();
		parts.forEach(function (pt, k) {
			if (k >= n - 1) return;
			chain = chain.then(function () {
				if (cancelled) throw new Error("cancel");
				var mask = new Uint8Array(v.length); for (i = 0; i < v.length; i++) mask[i] = lay[i] > k ? 1 : 0;
				return MESParallax.inpaint(work.c, P.grow(mask, work.w, work.h, 2), function (pg) { if (pg && pg.total) busy(true, "Downloading the AI fill model (" + Math.round(pg.total / 1e6) + " MB, only the first time)…", pg.loaded / pg.total * 0.5); else if (pg && pg.status === "fill") busy(true, "AI fill behind layer " + (k + 1) + " of " + (n - 1) + (pg.provider === "wasm" ? " (about 15 s each here)…" : "…"), 0.5 + 0.5 * k / (n - 1)); })
					.then(function (cv) { var d = cv.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, work.w, work.h).data; for (var j = 0; j < v.length; j++) if (lay[j] > k) { pt.rgba[j * 4] = d[j * 4]; pt.rgba[j * 4 + 1] = d[j * 4 + 1]; pt.rgba[j * 4 + 2] = d[j * 4 + 2]; } });
			});
		});
		return chain.catch(function (e) { if (e && e.message === "cancel") throw e; toast("AI fill did not work here (" + (e && e.message || e) + "): used the quick fill.", 6000); });
	}
	$("px-aigo").onclick = function () {
		var c = selected(); if (!c || c.kind === "bent") return;
		cancelled = false; busy(true, "Loading the AI depth model…", 0);
		var files = {}, prog = function (p) { if (p && p.file && p.total) { files[p.file] = [p.loaded || 0, p.total]; var a = 0, b = 0; Object.keys(files).forEach(function (k) { a += files[k][0]; b += files[k][1]; }); busy(true, "Downloading the AI model (" + Math.round(b / 1e6) + " MB, only the first time)…", a / b * 0.8); } };
		var work = workPixels(c.canvas, 1280);
		getDepth(prog).then(function (run) {
			if (cancelled) throw new Error("cancel"); busy(true, "Working out the depth…", 0.85);
			return run(TF.RawImage.fromCanvas(workPixels(c.canvas, 768).c));
		}).then(function (out) {
			if (cancelled) throw new Error("cancel");
			var tns = out.predicted_depth, dims = tns.dims, dh = dims[dims.length - 2], dw = dims[dims.length - 1];
			return Promise.resolve(tns.data).then(function (data) {
				busy(true, aiMode === "split" ? "Cutting the picture into cards…" : "Bending the picture…", 0.92);
				return new Promise(function (res) { setTimeout(res, 30); }).then(function () {
					var nd = P.normDepth(Float32Array.from(data)), R2 = +$("px-aid").value, far = c.d, near = far / R2, made = [];
					if (aiMode === "split") {
						var v = P.blur(P.resample(nd, dw, dh, work.w, work.h), work.w, work.h, 1), n = +$("px-ain").value, parts = P.splitDepth(work.rgba, work.w, work.h, v, n, { feather: 1.5, grow: 2 });
						if ($("px-aifill").value === "ai" && window.MESParallax) return aiFillParts(parts, work, v, n).then(function () { return finishSplit(parts); });
						return finishSplit(parts);
					}
					function finishSplit(parts) {
						var n = parts.length;
						parts.forEach(function (pt, k) {
							made.push(addCard({ name: c.name + " · " + (k === 0 ? "far" : k === n - 1 ? "near" : "layer " + (k + 1)), canvas: rgbaCanvas(pt.rgba, work.w, work.h), w: c.w, h: c.h, u0: c.u0, v0: c.v0, u1: c.u1, v1: c.v1, fit: c.fit, size: c.size, dx: c.dx, dy: c.dy, d: +P.depthToDist(pt.level, near, far).toPrecision(3) }));
						});
						made[0].d = far;
						return done();
					}
					{
						var gw = Math.max(16, Math.min(240, Math.round(work.w / 5))), gh = Math.max(9, Math.round(gw * work.h / work.w)), gv = P.blur(P.resample(nd, dw, dh, gw, gh), gw, gh, 1);
						var sm = workPixels(c.canvas, 640), bv = P.blur(P.resample(nd, dw, dh, sm.w, sm.h), sm.w, sm.h, 1), back = P.splitDepth(sm.rgba, sm.w, sm.h, bv, 3, { feather: 0, grow: 0 })[0];
						for (var i = 3; i < back.rgba.length; i += 4) back.rgba[i] = 255;
						made.push(addCard({ name: c.name + " · filled behind", canvas: rgbaCanvas(back.rgba, sm.w, sm.h), w: c.w, h: c.h, u0: c.u0, v0: c.v0, u1: c.u1, v1: c.v1, fit: c.fit, size: c.size, dx: c.dx, dy: c.dy, d: +(far * 1.03).toPrecision(3) }));
						var tear = +$("px-ait").value;
						made.push(addCard({ name: c.name, canvas: c.canvas, w: c.w, h: c.h, u0: c.u0, v0: c.v0, u1: c.u1, v1: c.v1, fit: c.fit, kind: "bent", d: far, bend: { v: gv, gw: gw, gh: gh, near: near, far: far, tear: tear } }));
					}
					return done();
					function done() {
					var i0 = cards.indexOf(c); if (i0 >= 0) cards.splice(i0, 1);
					selId = made[made.length - 1].id; S.focus = +(near * 1.6).toPrecision(3); if (custom) custom = null;
					busy(false); cardsChanged(true); moveChanged(); fillEdges(false); play(true);
					toast(aiMode === "split" ? "Split into " + made.length + " cards. Change each card's distance in the list." : "Bent into 3D with a filled background behind it.");
					}
				});
			});
		}).catch(function (e) { busy(false); if (e && e.message === "cancel") return; toast("The AI depth did not work here: " + (e && e.message || e), 7000); });
	};

	/* ---------- ✂ cut-out editor: lasso / brush / eraser / pick by depth on one card, then a nearer card or a hole, with AI fill behind ---------- */
	var CUT = { c: null, mask: null, w: 0, h: 0, tool: "lasso", k: 1, ox: 0, oy: 0, path: null, last: null, ov: null, undo: [] };
	var cutCv = $("px-cut-cv"), cutStage = $("px-cut-stage");
	function cutOpen() {
		var c = selected(); if (!c) return; if (c.kind === "bent") { toast("Cut-outs work on flat cards. Split the picture into cards instead of bending it."); return; }
		play(false); CUT.c = c; CUT.w = c.canvas.width; CUT.h = c.canvas.height; CUT.mask = new Uint8Array(CUT.w * CUT.h); CUT.undo = []; CUT.dv = null; CUT.sv = null;
		$("px-cut-depth").value = 0; $("px-cut").hidden = false; document.body.classList.add("px-cutting"); $("px-cut-h").textContent = "✂ Cut out: " + c.name;
		cutFit(); cutInfo();
	}
	function cutClose() { $("px-cut").hidden = true; document.body.classList.remove("px-cutting"); CUT.c = null; CUT.mask = null; }
	function cutFit() {
		if (!CUT.c) return; var W = cutStage.clientWidth, H = cutStage.clientHeight, k = Math.min((W - 20) / CUT.w, (H - 20) / CUT.h);
		CUT.k = k; CUT.ox = Math.round((W - CUT.w * k) / 2); CUT.oy = Math.round((H - CUT.h * k) / 2);
		var dpr = Math.min(2, window.devicePixelRatio || 1); cutCv.width = Math.round(W * dpr); cutCv.height = Math.round(H * dpr); cutCv.style.width = W + "px"; cutCv.style.height = H + "px";
		CUT.ov = document.createElement("canvas"); CUT.ov.width = CUT.w; CUT.ov.height = CUT.h; cutMaskImg(); cutDraw();
	}
	function cutMaskImg() { // the red see-through overlay of the picked pixels
		var x = CUT.ov.getContext("2d"), id = x.createImageData(CUT.w, CUT.h), m = CUT.mask;
		for (var i = 0; i < m.length; i++) if (m[i]) { id.data[i * 4] = 239; id.data[i * 4 + 1] = 68; id.data[i * 4 + 2] = 68; id.data[i * 4 + 3] = 120; }
		x.putImageData(id, 0, 0);
	}
	function cutDraw() {
		var x = cutCv.getContext("2d"), dpr = cutCv.width / cutStage.clientWidth; x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, cutCv.width, cutCv.height);
		x.imageSmoothingQuality = "high"; x.drawImage(CUT.c.canvas, CUT.ox, CUT.oy, CUT.w * CUT.k, CUT.h * CUT.k); x.drawImage(CUT.ov, CUT.ox, CUT.oy, CUT.w * CUT.k, CUT.h * CUT.k);
		if (CUT.path && CUT.path.length > 1) { x.strokeStyle = "#facc15"; x.lineWidth = 2; x.setLineDash([6, 4]); x.beginPath(); CUT.path.forEach(function (p, i) { var X = CUT.ox + p[0] * CUT.k, Y = CUT.oy + p[1] * CUT.k; if (i) x.lineTo(X, Y); else x.moveTo(X, Y); }); x.stroke(); x.setLineDash([]); }
		if (CUT.hover && CUT.tool !== "lasso") { x.strokeStyle = "#fff"; x.lineWidth = 1; x.beginPath(); x.arc(CUT.hover[0], CUT.hover[1], +$("px-cut-size").value * CUT.k / 2, 0, Math.PI * 2); x.stroke(); }
	}
	function cutInfo() { var n = P.maskCount(CUT.mask), pct = n / CUT.mask.length * 100; $("px-cut-info").textContent = n ? "Picked " + (pct < 1 ? pct.toFixed(1) : Math.round(pct)) + "% of the picture. Ctrl+Z undoes." : "Draw round a part of the picture with the lasso, or paint over it. Pick by depth selects everything nearer than a point."; $("px-cut-new").disabled = $("px-cut-del").disabled = !n; }
	function cutPush() { CUT.undo.push(Uint8Array.from(CUT.mask)); if (CUT.undo.length > 30) CUT.undo.shift(); }
	function cutPt(e) { var b = cutStage.getBoundingClientRect(); return [(e.clientX - b.left - CUT.ox) / CUT.k, (e.clientY - b.top - CUT.oy) / CUT.k]; }
	$("px-cut-tool").onclick = function (e) { var b = e.target.closest("button"); if (!b) return; CUT.tool = b.dataset.v; Array.prototype.forEach.call(this.children, function (x) { x.setAttribute("aria-pressed", String(x === b)); }); };
	cutStage.addEventListener("pointerdown", function (e) {
		if (!CUT.c || e.button > 0) return; cutStage.setPointerCapture(e.pointerId); cutPush(); var p = cutPt(e);
		if (CUT.tool === "lasso") CUT.path = [p]; else { var r = +$("px-cut-size").value / 2; P.stamp(CUT.mask, CUT.w, CUT.h, p[0], p[1], r, CUT.tool === "erase" || e.altKey ? 0 : 1); CUT.last = p; cutMaskImg(); }
		CUT.down = true; cutDraw();
	});
	cutStage.addEventListener("pointermove", function (e) {
		if (!CUT.c) return; var b = cutStage.getBoundingClientRect(); CUT.hover = [e.clientX - b.left, e.clientY - b.top];
		if (CUT.down) { var p = cutPt(e); if (CUT.tool === "lasso") CUT.path.push(p); else { P.stroke(CUT.mask, CUT.w, CUT.h, CUT.last, p, +$("px-cut-size").value / 2, CUT.tool === "erase" || e.altKey ? 0 : 1); CUT.last = p; cutMaskImg(); } }
		cutDraw();
	});
	cutStage.addEventListener("pointerup", function (e) {
		if (!CUT.down) return; CUT.down = false;
		if (CUT.tool === "lasso" && CUT.path) { if (CUT.path.length > 2) P.polyFill(CUT.mask, CUT.w, CUT.h, CUT.path, e.altKey ? 0 : 1); CUT.path = null; cutMaskImg(); }
		cutDraw(); cutInfo();
	});
	cutStage.addEventListener("pointerleave", function () { CUT.hover = null; if (CUT.c) cutDraw(); });
	$("px-cut-inv").onclick = function () { cutPush(); for (var i = 0; i < CUT.mask.length; i++) CUT.mask[i] = CUT.mask[i] ? 0 : 1; cutMaskImg(); cutDraw(); cutInfo(); };
	$("px-cut-clear").onclick = function () { cutPush(); CUT.mask.fill(0); cutMaskImg(); cutDraw(); cutInfo(); };
	$("px-cut-close").onclick = cutClose;
	$("px-ccut").onclick = cutOpen;
	window.addEventListener("resize", function () { if (CUT.c) cutFit(); });
	document.addEventListener("keydown", function (e) {
		if (!CUT.c) return;
		if (e.key === "Escape") { e.preventDefault(); cutClose(); return; }
		if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); var u = CUT.undo.pop(); if (u) { CUT.mask = u; cutMaskImg(); cutDraw(); cutInfo(); } return; }
		var k = { l: "lasso", b: "brush", e: "erase" }[e.key.toLowerCase()]; if (k && !/INPUT|SELECT/.test(e.target.tagName)) { var bt = document.querySelector('#px-cut-tool [data-v="' + k + '"]'); if (bt) bt.click(); }
	}, true);
	var depthT = 0;
	$("px-cut-depth").oninput = function () {
		var v = +this.value / 100, E = window.MESParallax; clearTimeout(depthT); if (!CUT.c || !E) return;
		depthT = setTimeout(function () {
			var go = function () { var g = CUT.dv; if (!v) return; cutPush(); var d = P.resample(g.d, g.w, g.h, CUT.w, CUT.h); CUT.mask = P.depthPick(d, 1 - v); cutMaskImg(); cutDraw(); cutInfo(); };
			if (CUT.dv) return go();
			$("px-cut-info").textContent = "Working out the depth (the first time downloads a small AI model)…";
			E.depthFor(null, CUT.c.canvas).then(function (g) { CUT.dv = g; go(); }).catch(function (er) { $("px-cut-info").textContent = "The AI depth did not work here: " + (er && er.message || er); });
		}, 200);
	};
	$("px-cut-subj").onclick = function () { // AI subject (IS-Net): picks the main thing in the picture
		var E = window.MESParallax, b = this; if (!CUT.c || !E || !E.subject) return;
		var go = function () { var g = CUT.sv; cutPush(); var m = new Uint8Array(g.d.length); for (var i = 0; i < m.length; i++) m[i] = g.d[i] > 0.5 ? 1 : 0; CUT.mask = m; cutMaskImg(); cutDraw(); cutInfo(); if (!P.maskCount(m)) $("px-cut-info").textContent = "The AI found no clear subject here. Use the lasso or the brush."; };
		if (CUT.sv && CUT.sv.w === CUT.w && CUT.sv.h === CUT.h) return go();
		var c = CUT.c; b.disabled = true; $("px-cut-info").textContent = "Finding the subject (the first time downloads an AI model, about " + E.isnetMB() + " MB)…";
		E.subject(c.canvas, function (pg) { if (pg && pg.status === "progress" && pg.total > 1e6) $("px-cut-info").textContent = "Downloading the AI model: " + Math.round(pg.loaded / 1e6) + " of " + Math.round(pg.total / 1e6) + " MB (only the first time)…"; else if (pg && pg.status === "subject") $("px-cut-info").textContent = "Finding the subject…"; })
			.then(function (g) { b.disabled = false; if (CUT.c !== c) return; CUT.sv = g; go(); })
			.catch(function (er) { b.disabled = false; $("px-cut-info").textContent = "The AI did not work here: " + (er && er.message || er); });
	};
	function cutAlpha(src, alpha, keep) { // copy of src with its alpha times alpha (keep) or times 1 - alpha (remove)
		var w = src.width, h = src.height, o = document.createElement("canvas"); o.width = w; o.height = h; var x = o.getContext("2d", { willReadFrequently: true }); x.drawImage(src, 0, 0);
		var id = x.getImageData(0, 0, w, h); for (var i = 0; i < alpha.length; i++) id.data[i * 4 + 3] = Math.round(id.data[i * 4 + 3] * (keep ? alpha[i] : 1 - alpha[i])); x.putImageData(id, 0, 0); return o;
	}
	function fillBehind(src, mask, useAi, say) { // the card with the masked area painted in (AI, or the quick blur fill)
		var quick = function () { var w = src.width, h = src.height, x = src.getContext ? null : null, c2 = document.createElement("canvas"); c2.width = w; c2.height = h; var cx = c2.getContext("2d", { willReadFrequently: true }); cx.drawImage(src, 0, 0); var id = cx.getImageData(0, 0, w, h), known = new Uint8Array(w * h); for (var i = 0; i < known.length; i++) known[i] = mask[i] ? 0 : 1; P.fillHoles(id.data, w, h, known); cx.putImageData(id, 0, 0); return c2; };
		if (!useAi || !window.MESParallax) return Promise.resolve(quick());
		var files = 0;
		return MESParallax.inpaint(src, mask, function (pg) { if (pg && pg.total) { files = pg.loaded / pg.total; say("Downloading the AI fill model (" + Math.round(pg.total / 1e6) + " MB, only the first time)…", files * 0.8); } else if (pg && pg.status === "fill") say("AI is filling in the hole" + (pg.provider === "wasm" ? " (about 15 seconds on this device)…" : "…"), 0.85); })
			.catch(function (e) { toast("AI fill did not work here (" + (e && e.message || e) + "): used the quick fill.", 6000); return quick(); });
	}
	function cutApply(asCard) {
		var c = CUT.c; if (!c || !P.maskCount(CUT.mask)) return;
		var w = CUT.w, h = CUT.h, alpha = P.feather(CUT.mask, w, h, +$("px-cut-feather").value), mask = CUT.mask, useAi = $("px-cut-ai").checked;
		var hole = P.grow(mask, w, h, 3);
		busy(true, asCard ? "Making the new card…" : "Cutting…", 0.1); $("px-busy").style.zIndex = 2147483600; $("px-busy").style.position = "fixed"; cancelled = false;
		var piece = asCard ? cutAlpha(c.canvas, alpha, true) : null;
		var say = function (t, f) { busy(true, t, f); };
		(asCard ? fillBehind(c.canvas, hole, useAi, say) : Promise.resolve(cutAlpha(c.canvas, alpha, false))).then(function (rest) {
			if (cancelled) return;
			replaceCanvas(c, rest);
			if (asCard) { var n = addCard({ name: c.name.split(" · ")[0] + " · cut-out", canvas: piece, w: c.w, h: c.h, u0: c.u0, v0: c.v0, u1: c.u1, v1: c.v1, fit: c.fit, size: c.size, dx: c.dx, dy: c.dy, d: +(c.d * 0.6).toPrecision(3) }); selId = n.id; }
			busy(false); $("px-busy").style.position = ""; $("px-busy").style.zIndex = ""; cutClose(); cardsChanged(true); moveChanged();
			toast(asCard ? "New card in front at " + fmtD(c.d * 0.6) + ". Change its distance in the list." : "Removed from “" + c.name + "”.");
		}).catch(function (e) { busy(false); $("px-busy").style.position = ""; $("px-busy").style.zIndex = ""; toast("Could not cut it out: " + (e && e.message || e)); });
	}
	function replaceCanvas(c, cv) { if (c.tex) c.tex.dispose(); c.tex = null; c.canvas = cv; c.thumb = null; c.blob = null; }
	$("px-cut-new").onclick = function () { cutApply(true); };
	$("px-cut-del").onclick = function () { cutApply(false); };

	/* ---------- pointer: drag the camera (camera view) or look round the scene (scene view), click = pick a card ---------- */
	function regionAt(x, y) {
		var g = regions; function inR(r) { return r && x >= r[0] && y >= r[1] && x < r[0] + r[2] && y < r[1] + r[3]; }
		return inR(g.frame) ? "cam" : inR(g.scene) ? "scene" : null;
	}
	function pick(x, y, where) {
		if (!THREE) return;
		var r = where === "cam" ? regions.frame : regions.scene, cam = where === "cam" ? camA : camB;
		var nd = new THREE.Vector2(((x - r[0]) / r[2]) * 2 - 1, -((y - r[1]) / r[3]) * 2 + 1), rc = new THREE.Raycaster(); rc.setFromCamera(nd, cam);
		var hits = rc.intersectObjects(cardGroup.children, false).filter(function (h) { return (h.object.material.opacity || 0) > 0.05; });
		if (hits.length) { selId = hits[0].object.userData.card.id; renderList(); renderSel(); rebuild(); }
	}
	var drag = null;
	stage.addEventListener("pointerdown", function (e) {
		if (!cards.length || e.button > 2) return;
		var b = stage.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top, where = regionAt(x, y); if (!where) return;
		drag = { x: x, y: y, x0: x, y0: y, where: where, moved: false, shift: e.shiftKey || e.button === 2, id: e.pointerId };
		stage.setPointerCapture(e.pointerId);
	});
	stage.addEventListener("contextmenu", function (e) { if (cards.length) e.preventDefault(); });
	stage.addEventListener("pointermove", function (e) {
		if (!drag || e.pointerId !== drag.id) return;
		var b = stage.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top, dx = x - drag.x, dy = y - drag.y; drag.x = x; drag.y = y;
		if (!drag.moved && Math.hypot(x - drag.x0, y - drag.y0) > 4) drag.moved = true; if (!drag.moved) return;
		if (drag.where === "scene") { orb.yaw -= dx * 0.3; orb.pitch = Math.max(-85, Math.min(85, orb.pitch + dy * 0.3)); orb.set = true; dirty = true; return; }
		var i = curKeyIndex(); if (i < 0) { if (!drag.warned) { drag.warned = true; toast("Go to a keyframe (◀ ▶ or the diamonds on the time bar) or press ＋ Keyframe here, then drag to change the camera there.", 5000); } return; }
		play(false); var k = ownKeys(), q = k[i], fr = regions.frame, th = Math.tan(q.fov * Math.PI / 360), u = 2 * th * S.focus / fr[3];
		if (drag.shift) { q.yaw += dx * 0.12; q.pitch = Math.max(-80, Math.min(80, q.pitch + dy * 0.12)); }
		else { var bs = P.basis(q); q.x -= (bs.r[0] * dx - bs.u[0] * dy) * u; q.y -= (bs.r[1] * dx - bs.u[1] * dy) * u; q.z -= (bs.r[2] * dx - bs.u[2] * dy) * u; }
		keyEdited();
	});
	stage.addEventListener("pointerup", function (e) { if (!drag || e.pointerId !== drag.id) return; var d = drag; drag = null; if (!d.moved) pick(d.x, d.y, d.where); });
	stage.addEventListener("wheel", function (e) {
		if (!cards.length) return; var b = stage.getBoundingClientRect(), where = regionAt(e.clientX - b.left, e.clientY - b.top); if (!where) return;
		e.preventDefault();
		if (where === "scene") { orb.dist *= Math.pow(1.0015, e.deltaY); orb.set = true; dirty = true; return; }
		var i = curKeyIndex(); if (i < 0) { toast("Go to a keyframe first (◀ ▶), then the wheel moves the camera forward and back."); return; }
		var k = ownKeys(), q = k[i], f = P.lookDir(q.yaw, q.pitch), s = -e.deltaY * S.focus * 0.0006; q.x += f[0] * s; q.y += f[1] * s; q.z += f[2] * s; keyEdited();
	}, { passive: false });
	var keT = 0;
	function keyEdited() { updatePath(); dirty = true; checkEdges(); clearTimeout(keT); keT = setTimeout(function () { renderKeys(); showTime(); saveS(); Array.prototype.forEach.call(pre.children, function (b) { b.setAttribute("aria-pressed", "false"); }); }, 250); }

	/* ---------- saving the scene in this browser ---------- */
	var DB = "mes-parallax";
	function db() { return new Promise(function (res, rej) { var r = indexedDB.open(DB, 1); r.onupgradeneeded = function () { r.result.createObjectStore("kv"); }; r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; }); }
	function blobOf(c) { if (c.blob) return Promise.resolve(c.blob); return new Promise(function (res) { c.canvas.toBlob(function (b) { c.blob = b; res(b); }, "image/png"); }); }
	var saveT = 0;
	function saveCards() {
		clearTimeout(saveT); if (window.MESParallaxChanged) MESParallaxChanged();
		saveT = setTimeout(function () {
			Promise.all(cards.map(blobOf)).then(function (blobs) {
				var list = cards.map(function (c, i) { return { name: c.name, blob: blobs[i], w: c.w, h: c.h, u0: c.u0, v0: c.v0, u1: c.u1, v1: c.v1, d: c.d, size: c.size, dx: c.dx, dy: c.dy, op: c.op, vis: c.vis, kind: c.kind, fit: c.fit, autoFill: c.autoFill, bend: c.bend || null, sel: c.id === selId }; });
				return db().then(function (d) { return new Promise(function (res) { var tx = d.transaction("kv", "readwrite"); tx.objectStore("kv").put(list, "scene"); tx.oncomplete = function () { d.close(); res(); }; tx.onerror = function () { d.close(); res(); }; }); });
			}).catch(function () { /* private mode */ });
		}, 900);
	}
	function restore() {
		return db().then(function (d) { return new Promise(function (res) { var tx = d.transaction("kv", "readonly"), g = tx.objectStore("kv").get("scene"); g.onsuccess = function () { res(g.result || null); }; tx.oncomplete = function () { d.close(); }; g.onerror = function () { res(null); }; }); })
			.then(function (list) {
				if (!list || !list.length) return false;
				return ensureGL().then(function () {
					return Promise.all(list.map(function (o) { return createImageBitmap(o.blob).then(function (bmp) { var c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height; c.getContext("2d").drawImage(bmp, 0, 0); return c; }); })).then(function (cvs) {
						list.forEach(function (o, i) { var c = addCard(Object.assign({}, o, { canvas: cvs[i], blob: o.blob })); delete c.sel; if (o.sel) selId = c.id; });
						cardsChanged(true); moveChanged(); return true;
					});
				});
			}).catch(function () { return false; });
	}

	/* ---------- scene file (.mesparallax = stored ZIP of scene.json + cards/N.png, MESPar.sceneJson / readScene) + ☁ Cloud ---------- */
	var rev = 0, fileBusy = false;
	function sceneBytes() {
		if (!cards.length) return Promise.reject(new Error("Add a picture first."));
		if (!window.MESImg) return Promise.reject(new Error("The file tools did not load. Reload the page."));
		return Promise.all(cards.map(blobOf)).then(function (blobs) { return Promise.all(blobs.map(function (b) { return b.arrayBuffer(); })); }).then(function (bufs) {
			var si = -1; cards.forEach(function (c, i) { if (c.id === selId) si = i; });
			var j = P.sceneJson(S, custom, cards, si), files = [{ name: "scene.json", data: new TextEncoder().encode(JSON.stringify(j)) }];
			j.cards.forEach(function (c, i) { files.push({ name: c.file, data: new Uint8Array(bufs[i]) }); });
			return MESImg.zipStore(files);
		});
	}
	function isScene(f) { return /\.(mesparallax|zip)$/i.test(f && f.name || ""); }
	function openScene(u8, name) {
		var files = window.MESImg && MESImg.zipRead(u8 instanceof Uint8Array ? u8 : new Uint8Array(u8)); if (!files) return Promise.reject(new Error("“" + (name || "This file") + "” is not a scene file."));
		var map = {}; files.forEach(function (f) { map[f.name] = f.data; });
		if (!map["scene.json"]) return Promise.reject(new Error("“" + (name || "This file") + "” has no scene in it."));
		var sc; try { sc = P.readScene(JSON.parse(new TextDecoder().decode(map["scene.json"]))); } catch (e) { return Promise.reject(e); }
		return ensureGL().then(function () {
			return Promise.all(sc.cards.map(function (o) {
				var d = map[o.file]; if (!d) throw new Error("A picture is missing from the file.");
				var blob = new Blob([d], { type: "image/png" });
				return createImageBitmap(blob).then(function (bmp) { var c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height; c.getContext("2d").drawImage(bmp, 0, 0); if (bmp.close) bmp.close(); return { c: c, b: blob }; });
			}));
		}).then(function (cvs) {
			play(false); cards.forEach(function (c) { if (c.tex) c.tex.dispose(); }); cards = []; selId = null;
			Object.keys(sc.settings).forEach(function (k) { S[k] = sc.settings[k]; }); custom = sc.keys; t = 0;
			sc.cards.forEach(function (o, i) { var c = addCard(Object.assign({}, o, { canvas: cvs[i].c, blob: cvs[i].b })); delete c.sel; delete c.file; if (o.sel) selId = c.id; });
			$("px-result").hidden = true; cardsChanged(true); syncMoveUI(); moveChanged(); play(true);
			toast("Opened “" + (name || "scene") + "”: " + cards.length + " card" + (cards.length === 1 ? "" : "s") + ".");
		});
	}
	$("px-fsave").onclick = function () {
		sceneBytes().then(function (u8) { download(new Blob([u8], { type: "application/zip" }), baseName().replace(/ 3D$/, "") + ".mesparallax"); toast("Saved. Open it here again with 📂 Open scene file, on any computer."); })
			.catch(function (e) { toast("Could not save the scene: " + (e && e.message || e)); });
	};
	$("px-fopen").onclick = function () { $("px-ffile").click(); };
	$("px-ffile").onchange = function () { var f = this.files && this.files[0]; this.value = ""; if (!f) return; openFile(f); };
	function openFile(f) {
		if (cards.length && !confirm("Open “" + f.name + "”? The cards here will be replaced (save them first if you want to keep them).")) return Promise.resolve();
		return f.arrayBuffer().then(function (b) { unlinkCloud(); return openScene(new Uint8Array(b), f.name); }).catch(function (e) { toast("Could not open it: " + (e && e.message || e), 6000); });
	}
	var CKEY = "mes-parallax:cloud", cdoc = { name: "" }, cloudRev = -1, cloudOpening = false;
	var cloud = window.MESCloud ? window.MESCloud.attach({
		app: "parallax", folder: "MES Apps/Parallax", what: "scene", title: "MES 3D Photo & Parallax", defExt: "mesparallax", btnClass: "tu-btn", mount: $("px-cloudrow"), replaces: true,
		toast: function (m) { toast(m, 4000); },
		exts: [".mesparallax"], accept: [{ description: "3D Photo & Parallax scene", accept: { "application/zip": [".mesparallax"] } }],
		doc: function () { return cdoc; },
		name: function (d) { return d.name || baseName().replace(/ 3D$/, "") + ".mesparallax"; },
		bytes: function () { return sceneBytes(); },
		open: function (u8, name) {
			cdoc = { name: name }; cloudOpening = true;
			setTimeout(function () { openScene(u8, name).then(function () { cloudOpening = false; cloudRev = rev; keep(); }, function (e) { cloudOpening = false; toast("Could not open it: " + (e && e.message || e), 6000); }); }, 0);
			return cdoc;
		},
		dirty: function () { return cloudRev !== rev; },
		markDirty: function () { cloudRev = -1; },
		saved: function (d, name) { d.name = name; cloudRev = rev; keep(); }
	}) : null;
	function keep() { var l = cloud && cloud.link(cdoc); try { if (l) localStorage.setItem(CKEY, JSON.stringify({ p: l.p, ref: l.ref, name: l.name, ver: l.ver, hid: cdoc.__mclId, dir: l.dir })); } catch (e) { /* full */ } }
	function unlinkCloud() { if (!cloud || !cloud.linked(cdoc)) return; cdoc = { name: "" }; cloudRev = -1; try { localStorage.removeItem(CKEY); } catch (e) { /* ignore */ } cloud.refresh(); }
	function relinkCloud() {
		var k = null; try { k = JSON.parse(localStorage.getItem(CKEY) || "null"); } catch (e) { /* ignore */ }
		if (!k || !cloud) return;
		function put(ref) { cdoc = { name: k.name, __mcl: { p: k.p, ref: ref, name: k.name, ver: k.ver, at: Date.now(), hid: k.hid || undefined, dir: k.dir } }; cloudRev = rev; cloud.refresh(); }
		if (k.p !== "file") return put(k.ref);
		if (!k.hid || !window.indexedDB) return;
		var rq = indexedDB.open("mes-cloud", 1); rq.onupgradeneeded = function () { rq.result.createObjectStore("h"); };
		rq.onsuccess = function () { try { var g = rq.result.transaction("h").objectStore("h").get(k.hid); g.onsuccess = function () { if (g.result) { g.result.__mclId = k.hid; put(g.result); } }; } catch (e) { /* ignore */ } };
	}
	var cT = 0;
	window.MESParallaxChanged = function () { rev++; if (!cloud || cloudOpening || !cloud.linked(cdoc)) return; clearTimeout(cT); cT = setTimeout(function () { if (!fileBusy && cards.length) cloud.changed(cdoc); }, 3000); };
	if (!window.MESCloud) $("px-cloudrow").innerHTML = '<p class="tu-note">The cloud script did not load. Reload the page to try again.</p>';

	/* ---------- making the video ---------- */
	var MUX = "https://cdn.jsdelivr.net/npm/mp4-muxer@5.2.2/build/mp4-muxer.js", outBlob = null, outName = "";
	function loadScript(src) { return new Promise(function (res, rej) { if (window.Mp4Muxer) return res(); var s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = function () { rej(new Error("Could not load " + src)); }; document.head.appendChild(s); }); }
	function offRenderer(W, H) {
		var c = document.createElement("canvas"); c.width = W; c.height = H;
		var r = new THREE.WebGLRenderer({ canvas: c, antialias: true, preserveDrawingBuffer: true }); r.setPixelRatio(1); r.setSize(W, H, false); r.setClearColor(S.bg, 1);
		var cam = new THREE.PerspectiveCamera(50, W / H, 0.02, 1e5); cam.rotation.order = "YXZ"; cam.layers.set(0);
		return { c: c, r: r, cam: cam, draw: function (time) { applyPose(cam, P.camAt(keys(), time)); r.clear(); r.render(scene, cam); }, done: function () { r.dispose(); try { r.forceContextLoss(); } catch (e) { /* ignore */ } } };
	}
	function baseName() { var c = cards[0]; return ((c ? c.name.split(" · ")[0] : "parallax") + " 3D").replace(/[^\w .-]+/g, "").trim() || "parallax"; }
	$("px-png").onclick = function () {
		if (!cards.length || !THREE) return; var z = P.parseSize(S.size), o = offRenderer(z.w, z.h); o.draw(t);
		o.c.toBlob(function (b) { o.done(); download(b, baseName() + " " + P.fmtTime(t).replace(/[:.]/g, "-") + ".png"); }, "image/png");
	};
	function download(b, name) { var a = document.createElement("a"), u = URL.createObjectURL(b); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 60000); }
	$("px-rec").onclick = function () {
		if (!cards.length || !THREE) { toast("Add a picture first."); return; }
		play(false); cancelled = false;
		(window.VideoEncoder ? makeMp4() : makeWebm()).then(function (r) {
			if (!r) return; outBlob = r.blob; outName = baseName() + "." + r.ext;
			var v = $("px-vid"); if (v.src) URL.revokeObjectURL(v.src); v.src = URL.createObjectURL(outBlob); $("px-result").hidden = false;
			$("px-rinfo").textContent = r.w + " × " + r.h + ", " + P.fmtTime(r.dur) + ", " + (outBlob.size / 1e6).toFixed(1) + " MB";
			$("px-result").scrollIntoView({ block: "nearest", behavior: "smooth" });
		}).catch(function (e) { busy(false); if (e && e.message === "cancel") return; toast("The video could not be made: " + (e && e.message || e), 7000); });
	};
	async function makeMp4() {
		var z = P.parseSize(S.size), W = z.w, H = z.h, fps = S.fps, D = dur(), N = Math.max(1, Math.round(D * fps)), failed = null;
		busy(true, "Getting ready…", 0);
		await loadScript(MUX);
		var cfg = { codec: P.avcCodec(W, H, fps), width: W, height: H, bitrate: P.bitrate(W, H, fps), framerate: fps, avc: { format: "avc" } }, sup = null, hw = ["prefer-hardware", "no-preference", "prefer-software"];
		for (var q = 0; q < hw.length; q++) { cfg.hardwareAcceleration = hw[q]; try { sup = await VideoEncoder.isConfigSupported(cfg); } catch (e) { sup = null; } if (sup && sup.supported) break; }
		if (!sup || !sup.supported) throw new Error("this browser cannot make H.264 video at " + W + " × " + H + ". Pick a smaller size.");
		var muxer = new Mp4Muxer.Muxer({ target: new Mp4Muxer.ArrayBufferTarget(), video: { codec: "avc", width: W, height: H, frameRate: fps }, fastStart: "in-memory", firstTimestampBehavior: "offset" });
		var enc = new VideoEncoder({ output: function (ch, meta) { try { muxer.addVideoChunk(ch, meta); } catch (e) { failed = e; } }, error: function (e) { failed = e; } });
		enc.configure(sup.config || cfg);
		var o = offRenderer(W, H);
		try {
			for (var i = 0; i < N; i++) {
				if (failed) throw failed; if (cancelled) throw new Error("cancel");
				o.draw(i / fps);
				var fr = new VideoFrame(o.c, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) });
				enc.encode(fr, { keyFrame: i % (fps * 2) === 0 }); fr.close();
				while (enc.encodeQueueSize > 6 && !failed) await new Promise(function (res) { enc.addEventListener("dequeue", res, { once: true }); setTimeout(res, 50); });
				if (i % 8 === 0) { busy(true, "Making the video: frame " + (i + 1) + " of " + N, i / N); await new Promise(function (res) { setTimeout(res, 0); }); }
			}
			await enc.flush(); if (failed) throw failed; muxer.finalize();
		} finally { o.done(); try { enc.close(); } catch (e) { /* closed */ } busy(false); }
		return { blob: new Blob([muxer.target.buffer], { type: "video/mp4" }), ext: "mp4", w: W, h: H, dur: N / fps };
	}
	function makeWebm() { // no WebCodecs: play it in real time into MediaRecorder
		var z = P.parseSize(S.size), W = Math.min(z.w, 1920), H = Math.round(W * z.h / z.w), D = dur(), o = offRenderer(W, H);
		if (!o.c.captureStream || !window.MediaRecorder) { o.done(); return Promise.reject(new Error("this browser cannot record video. Use Chrome, Edge, Brave or a recent Safari.")); }
		var st = o.c.captureStream(S.fps), type = ["video/webm;codecs=vp9", "video/webm", "video/mp4"].filter(function (x) { return MediaRecorder.isTypeSupported(x); })[0], rec = new MediaRecorder(st, { mimeType: type, videoBitsPerSecond: P.bitrate(W, H, S.fps) }), parts = [];
		return new Promise(function (res, rej) {
			rec.ondataavailable = function (e) { if (e.data.size) parts.push(e.data); };
			rec.onstop = function () { o.done(); busy(false); if (cancelled) return rej(new Error("cancel")); res({ blob: new Blob(parts, { type: type }), ext: /mp4/.test(type) ? "mp4" : "webm", w: W, h: H, dur: D }); };
			var t0 = performance.now(); rec.start(250);
			(function tick() { var tt = (performance.now() - t0) / 1000; if (tt >= D || cancelled) { o.draw(D); rec.stop(); return; } o.draw(tt); busy(true, "Recording in real time: " + P.fmtTime(tt) + " of " + P.fmtTime(D), tt / D); setTimeout(tick, 1000 / S.fps); })();
		});
	}
	$("px-dl").onclick = function () { if (outBlob) download(outBlob, outName); };
	$("px-tovideo").onclick = function () { if (!outBlob || !window.MESImg) return; MESImg.handoffSend("/video", [new File([outBlob], outName, { type: outBlob.type })]).catch(function (e) { toast("Could not hand the video over: " + (e && e.message || e)); }); };

	/* ---------- start ---------- */
	var glP = null;
	function ensureGL() { if (!glP) glP = loadThree().then(function () { initGL(); }); return glP; }
	function addPanel() { if (window.MESPanel && !addPanel.done) { addPanel.done = 1; MESPanel.add($("px-view"), { bar: $("px-vbtns"), onChange: function () { setTimeout(function () { dirty = true; }, 40); } }); } }
	addPanel(); if (!addPanel.done) window.addEventListener("load", addPanel);
	syncMoveUI(); moveChanged();
	ensureGL().then(function () {
		return restore().then(function (had) {
			if (had) relinkCloud();
			var hand = window.MESImg && MESImg.handoffReceive ? MESImg.handoffReceive() : Promise.resolve([]);
			return hand.then(function (files) { if (files && files.length) { if (had) { cards.forEach(function (c) { if (c.tex) c.tex.dispose(); }); cards = []; custom = null; } return addFiles(files); } });
		});
	}).catch(function (e) { toast("3D drawing could not start here: " + (e && e.message || e), 8000); });

	window.MESParallaxDebug = { render: function () { render(); }, setT: setT, state: function () { return { t: t, cards: cards.length, keys: keys(), S: S, regions: regions }; }, sample: function () { $("px-sample").click(); }, sceneBytes: function () { return sceneBytes(); }, openScene: openScene, cut: function () { cutOpen(); return CUT; } };
})();
