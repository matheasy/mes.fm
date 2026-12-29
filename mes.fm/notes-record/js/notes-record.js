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

/* MES Notes recordings page (mes.fm/notes-record): every recording made in /notes, from the same IndexedDB store (recs.js, nothing is copied).
 * Search / filter / sort / group, own order (drag), multi-select, player with section jumps, open several in /video in order, download, delete
 * (kept a day), room left. Only the recording that plays (or whose picture is being made) is ever opened; the list holds names and numbers only. */
(function () {
	"use strict";
	var A = window.MESNotesRecs, P = A.pure, R = window.MESRec, root = document.getElementById("nr"); if (!root) return;
	function $(id) { return document.getElementById(id); }
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
	if (!A.list) { $("nr-list").innerHTML = '<p class="nr-empty">This browser can\'t keep recordings (no IndexedDB).</p>'; return; }
	var KEY = "mes-notes-record:v1", S = { dash: true, look: "list", hf: false, hp: false, sort: "mine", group: "none", auto: false, sw: 0, pw: 0 };
	try { Object.assign(S, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) { /* ignore */ }
	function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* ignore */ } }
	var all = [], L = {}, F = { q: "", book: "", sec: "", page: "" }, sel = {}, cur = null, url = "", last = "", view = { items: [], groups: [] }, est = null, prot = null;
	var fmt = R.fmtTime, v = $("nr-v");
	function byId(id) { return all.filter(function (r) { return r.id === id; })[0]; }
	function when(ms) { return new Date(ms).toLocaleString([], { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }); }

	var tT = 0;
	function toast(msg, undo, ms) {
		var t = $("nr-toast"); t.innerHTML = esc(msg) + (undo ? ' <button type="button">Undo</button>' : ""); t.hidden = false;
		if (undo) t.querySelector("button").onclick = function () { t.hidden = true; undo(); };
		clearTimeout(tT); tT = setTimeout(function () { t.hidden = true; }, ms || (undo ? 9000 : 4500));
	}
	function fail(what) { return function (e) { toast(what + ": " + (e && e.message || e), null, 9000); load(); }; }

	/* ---------- data ---------- */
	function load() {
		return Promise.all([A.all(), A.get("lib")]).then(function (x) { all = x[0]; L = x[1] || {}; paint(); return room(); }).catch(function (e) { toast("Could not read the recordings: " + (e.message || e), null, 9000); });
	}
	var lt = 0; A.onChange(function () { clearTimeout(lt); lt = setTimeout(load, 60); });
	/* change a recording here at once, then in the store */
	function patch(id, set) { all = P.apply(all, { k: "patch", id: id, set: set }); return A.apply({ k: "patch", id: id, set: set }).catch(fail("Not saved")); }
	function room() {
		return Promise.all([A.estimate(), navigator.storage && navigator.storage.persisted ? navigator.storage.persisted().catch(function () { return null; }) : null]).then(function (x) { est = x[0]; prot = x[1]; paintRoom(); });
	}

	/* ---------- painting ---------- */
	function opts(sl, list, none, val) {
		var html = '<option value="">' + none + "</option>" + list.map(function (x) { return '<option value="' + esc(x[0]) + '">' + esc(x[1]) + "</option>"; }).join("");
		if (sl.__h !== html) { sl.__h = html; sl.innerHTML = html; } sl.value = val; if (sl.value !== val) sl.value = "";
		if (list.length >= 9 && window.MESSelect && !sl.__ss) window.MESSelect.enhance(sl);
	}
	function filters() {
		/* only notebooks, sections and pages that have recordings, with how many */
		var live = P.alive(all), B = {}, C = {}, G = {};
		live.forEach(function (r) {
			var p = P.place(r, L); function add(o, id, n) { id = id || "-"; (o[id] = o[id] || [id, n, 0])[2]++; }
			add(B, p.bookId, p.book); if (!F.book || p.bookId === F.book) { add(C, p.secId, p.sec); if (!F.sec || p.secId === F.sec) add(G, p.pageId, p.page); }
		});
		function l(o) { return Object.keys(o).filter(function (k) { return k !== "-"; }).map(function (k) { return [k, o[k][1] + " (" + o[k][2] + ")"]; }); }
		opts($("nr-book"), l(B), "All notebooks", F.book); opts($("nr-sec"), l(C), "All sections", F.sec); opts($("nr-page"), l(G), "All pages", F.page);
	}
	function strip(r) {
		var sp = P.spans(r); if (sp.length < 2 || !r.ms) return "";
		return '<div class="nr-strip" title="Sections: click one to play from there">' + sp.map(function (s) { return '<button type="button" data-a="sec" data-t="' + s.t + '" style="flex-grow:' + Math.max(1, Math.round(s.ms / r.ms * 1000)) + '" title="' + esc(s.i + 1 + " · " + s.n + " · " + fmt(s.ms)) + '"><span>' + (s.i + 1) + "</span></button>"; }).join("") + "</div>";
	}
	function row(r, i) {
		var p = P.place(r, L), n = P.spans(r).length, mine = S.sort === "mine";
		return '<div class="nr-it' + (cur && cur.id === r.id ? " is-on" : "") + (sel[r.id] ? " is-sel" : "") + '" role="listitem" data-id="' + esc(r.id) + '">' +
			'<span class="nr-l">' + (mine ? '<button type="button" class="nr-hand" data-a="grip" title="Drag to change the order (or Alt+↑ / Alt+↓)" aria-label="Move ' + esc(r.name) + '">⠿</button>' : "") + '<input type="checkbox" data-a="tick" aria-label="Select ' + esc(r.name) + '"' + (sel[r.id] ? " checked" : "") + '><b class="nr-no">' + (i + 1) + "</b></span>" +
			'<button type="button" class="nr-th" data-a="play" aria-label="Play ' + esc(r.name) + '"><img alt="" data-th="' + esc(r.id) + '"' + (thumbs[r.id] ? ' src="' + thumbs[r.id] + '"' : " hidden") + '><i>▶</i><span>' + fmt(r.ms || 0) + "</span></button>" +
			'<div class="nr-tx"><input class="nr-nm" value="' + esc(r.name) + '" aria-label="Name" spellcheck="false" maxlength="120"><div class="nr-mt"><span>' + esc(when(r.at)) + "</span><span>" + P.bytes(r.size || 0) + "</span><span>" + (n > 1 ? "⚑ " + n + " sections" : "no sections marked") + "</span>" + (p.live ? '<a href="/notes?page=' + encodeURIComponent(p.pageId) + '" title="Open this page in MES Notes">' + esc(p.sec + " › " + p.page) + "</a>" : "<span>" + esc(p.page) + "</span>") + (r.cut ? '<span class="nr-cut" title="The browser closed or reloaded while this was being recorded. What had been written was kept.">recovered</span>' : "") + "</div>" + strip(r) + "</div>" +
			'<span class="nr-ac"><button type="button" class="nr-b" data-a="play" title="Play">▶</button><button type="button" class="nr-b" data-a="ed" title="Open in the Video Editor">✂</button><button type="button" class="nr-b" data-a="dl" title="Download">⬇</button><button type="button" class="nr-b" data-a="del" title="Delete (can be put back for a day)">🗑</button></span></div>';
	}
	function paint() {
		var act = document.activeElement; if (act && act.classList && act.classList.contains("nr-nm") && root.contains(act)) { paint.wait = true; return; }   // don't pull a name being typed away
		view = P.view(all, L, Object.assign({ sort: S.sort, group: S.group }, F));
		var ids = view.items.map(function (r) { return r.id; }); Object.keys(sel).forEach(function (k) { if (ids.indexOf(k) < 0) delete sel[k]; });
		if (cur) { var c = byId(cur.id); if (c && !c.del) cur = c; else unload(); }
		filters();
		var i = 0, n = P.alive(all).length, box = $("nr-list"); box.className = "nr-list nr-list--" + S.look;
		box.innerHTML = view.items.length ? view.groups.map(function (g) {
			var t = P.total(g.items); return (g.name ? '<div class="nr-gh"><b>' + esc(g.name) + "</b><span>" + t.n + " · " + fmt(t.ms) + '</span><button type="button" class="nr-b" data-gsel="' + esc(g.items.map(function (r) { return r.id; }).join(",")) + '">Select</button></div>' : "") + g.items.map(function (r) { return row(r, i++); }).join("");
		}).join("") : n ? '<p class="nr-empty">No recording matches. <button type="button" class="nr-b" data-clear="1">Clear search and filters</button></p>'
			: '<div class="nr-empty"><p><b>No recordings yet.</b></p><p>Open <a href="/notes">MES Notes</a> and press <b>● Record</b>. Press <b>F3</b> while recording to start a new section. Every recording you make there shows up here.</p></div>';
		$("nr-sort").value = S.sort; $("nr-group").value = S.group; $("nr-clear").hidden = !(F.q || F.book || F.sec || F.page); $("nr-mine").hidden = (S.sort === "mine" && S.group === "none") || view.items.length < 2;
		root.classList.toggle("is-empty", !n);
		paintStats(); paintSel(); paintNow(); askThumbs();
	}
	function paintStats() {
		var a = P.alive(all), t = P.total(a), s = P.total(view.items), part = s.n !== t.n, secs = view.items.reduce(function (x, r) { return x + P.spans(r).length; }, 0);
		function tile(b, l) { return "<div><b>" + b + "</b><span>" + l + "</span></div>"; }
		$("nr-stats").hidden = !t.n;
		$("nr-stats").innerHTML = tile(s.n, part ? "of " + t.n + " recordings shown" : t.n === 1 ? "recording" : "recordings") + tile(fmt(s.ms), "total length") + tile(secs, "sections") + tile(P.bytes(s.size), "of video");
		var del = all.filter(function (r) { return r.del; }), d = P.total(del), box = $("nr-trash"); box.hidden = !d.n;
		if (d.n) box.innerHTML = "<span>🗑 " + d.n + " deleted, still using " + P.bytes(d.size) + ". Removed by itself after a day.</span>" + '<button type="button" class="nr-b" data-t="back">Put back</button><button type="button" class="nr-b" data-t="free">Free the space now</button>';
	}
	function paintRoom() {
		var m = P.room(est, P.rate(all)), used = P.alive(all).reduce(function (s, r) { return s + (r.size || 0); }, 0), el = $("nr-room"); if (!m) { el.className = "nr-room"; el.innerHTML = "<b>Storage</b><p>" + P.bytes(used) + " of recordings." + (navigator.brave ? " Brave doesn't tell websites how much room is left, so watch the free space on your disk." : "") + "</p>"; return; }
		var pc = Math.min(100, Math.max(1, (est.usage || 0) / est.quota * 100));
		el.className = "nr-room" + (m.level ? " is-" + m.level : "");
		el.innerHTML = "<b>Storage</b>" + '<div class="nr-meter" role="img" aria-label="' + Math.round(pc) + '% used"><i style="width:' + pc + '%"></i></div>' +
			"<p>" + P.bytes(used) + " of recordings. This browser gives mes.fm about " + P.bytes(m.left) + " more: room for about <b>" + P.mins(m.min) + "</b> of video.</p>" +
			(m.level ? "<p><b>" + (m.level === "bad" ? "Almost full." : "Getting full.") + "</b> Download recordings you are done with and delete them here before you record more.</p>" : "") +
			(prot === false ? '<button type="button" class="nr-b" id="nr-prot" title="Without this the browser may clear a site\'s data by itself when the disk is nearly full">Ask the browser never to clear them</button>' : prot ? '<p class="nr-ok">✓ The browser won\'t clear them by itself.</p>' : "");
	}
	function chosen() { return view.items.filter(function (r) { return sel[r.id]; }); }
	function paintSel() {
		var c = chosen(), t = P.total(c), n = view.items.length, a = $("nr-all");
		a.checked = !!n && c.length === n; a.indeterminate = c.length > 0 && c.length < n; a.disabled = !n;
		$("nr-selt").textContent = c.length ? c.length + " selected · " + fmt(t.ms) + " · " + P.bytes(t.size) : "Select all";
		$("nr-ed").disabled = $("nr-dl").disabled = $("nr-del").disabled = !c.length; $("nr-ed").textContent = c.length > 1 ? "✂ Open " + c.length + " in Video Editor" : "✂ Open in Video Editor";
		$("nr-list").querySelectorAll(".nr-it").forEach(function (el) { var on = !!sel[el.dataset.id]; el.classList.toggle("is-sel", on); el.querySelector('[data-a="tick"]').checked = on; });
	}

	/* ---------- small pictures: made once, one video at a time, only for rows on screen ---------- */
	var thumbs = {}, want = [], busy = false, noTh = {};
	function askThumbs() {
		if (S.look === "mini") return;
		$("nr-list").querySelectorAll("img[data-th]").forEach(function (im) { var id = im.dataset.th, b = im.parentNode.getBoundingClientRect(); if (thumbs[id] || noTh[id] || want.indexOf(id) >= 0 || b.bottom < -300 || b.top > innerHeight + 600) return; want.push(id); });
		nextThumb();
	}
	function setThumb(id, b) { thumbs[id] = URL.createObjectURL(b); $("nr-list").querySelectorAll('img[data-th="' + id + '"]').forEach(function (im) { im.src = thumbs[id]; im.hidden = false; }); }
	function nextThumb() {
		if (busy || !want.length) return; var id = want.shift(), r = byId(id); if (!r) return nextThumb(); busy = true;
		A.thumb(id).then(function (b) { return b || grab(r).then(function (n) { return A.setThumb(id, n).catch(function () { /* full: just this visit */ }).then(function () { return n; }); }); })
			.then(function (b) { setThumb(id, b); }, function () { noTh[id] = 1; }).then(function () { busy = false; nextThumb(); });
	}
	function grab(r) {
		return A.blob(r).then(function (b) {
			return new Promise(function (res, rej) {
				var x = document.createElement("video"), u = URL.createObjectURL(b), t = setTimeout(function () { end(new Error("slow")); }, 9000);
				function end(e, o) { clearTimeout(t); x.onloadeddata = x.onseeked = x.onerror = null; x.removeAttribute("src"); x.load(); URL.revokeObjectURL(u); if (e) rej(e); else res(o); }
				function draw() { var k = 320 / (x.videoWidth || 320), c = document.createElement("canvas"); c.width = 320; c.height = Math.max(1, Math.round((x.videoHeight || 180) * k)); c.getContext("2d").drawImage(x, 0, 0, c.width, c.height); c.toBlob(function (o) { if (o) end(null, o); else end(new Error("no picture")); }, "image/webp", 0.75); }
				x.muted = true; x.preload = "auto"; x.onerror = function () { end(new Error("can't play")); };
				x.onloadeddata = function () { var at = Math.min(8, (r.ms || 0) / 1000 * 0.3); if (at < 0.3) return draw(); x.onseeked = draw; x.currentTime = at; };
				x.src = u;
			});
		});
	}
	window.addEventListener("scroll", function () { clearTimeout(askThumbs.t); askThumbs.t = setTimeout(askThumbs, 150); }, { passive: true, capture: true });

	/* ---------- player ---------- */
	function unload() { cur = null; v.pause(); if (url) URL.revokeObjectURL(url); url = ""; v.removeAttribute("src"); v.load(); $("nr-pl").hidden = true; $("nr-none").hidden = false; }
	function play(id, t, go) {
		var r = byId(id); if (!r) return Promise.resolve();
		if (S.hp) { S.hp = false; save(); shape(); }
		if (cur && cur.id === id && url) { if (t != null) v.currentTime = t / 1000; if (go !== false) v.play().catch(function () { /* ignore */ }); return Promise.resolve(); }
		return A.blob(r).then(function (b) {
			unload(); cur = r; url = URL.createObjectURL(b); $("nr-pl").hidden = false; $("nr-none").hidden = true;
			v.onloadedmetadata = function () { if (t) v.currentTime = t / 1000; }; v.src = url;
			if (window.MESPlayer && !v.__mp) { v.__mp = 1; window.MESPlayer.add(v, { host: null }); }
			if (go !== false) v.play().catch(function () { /* the person presses play */ });
			$("nr-list").querySelectorAll(".nr-it").forEach(function (el) { el.classList.toggle("is-on", el.dataset.id === id); });
			secSig = ""; paintNow();
			if (!root.classList.contains("is-dash") && go !== false) $("nr-play").scrollIntoView({ block: "nearest", behavior: "smooth" });
			/* recordings made before sections existed: their pauses are kept by file size */
			if (!r.pz && !r.sc) A.readInfo(b.size).then(function (i) { if (i && ((i.pz || []).length || (i.sc || []).length)) patch(id, { pz: i.pz || [], sc: i.sc || [], s1: i.s1 || "" }); });
		}).catch(function (e) { toast(e.message || String(e), null, 8000); });
	}
	var secSig = "";
	function paintNow() {
		if (!cur) return; $("nr-now").textContent = cur.name;
		var sp = P.spans(cur), pz = cur.pz || [], sig = cur.id + JSON.stringify(sp) + pz.length; if (sig === secSig || $("nr-secs").contains(document.activeElement) && document.activeElement.tagName === "INPUT") { mark(); return; } secSig = sig;
		$("nr-secs").innerHTML = sp.map(function (s) {
			return '<li data-i="' + s.i + '"><button type="button" class="nr-b" data-s="go" title="Play from here"><b>' + (s.i + 1) + "</b> " + fmt(s.t) + '</button><input class="nr-in" value="' + esc(s.own ? s.n : "") + '" placeholder="Section ' + (s.i + 1) + '" aria-label="Name of section ' + (s.i + 1) + '" maxlength="80"><span>' + fmt(s.ms) + "</span>" + (s.i ? '<button type="button" class="nr-b" data-s="del" title="Remove this mark (the video stays)" aria-label="Remove the mark of section ' + (s.i + 1) + '">✕</button>' : "<i></i>") + "</li>";
		}).join("");
		$("nr-pz").hidden = !pz.length; $("nr-pzs").textContent = "❚❚ Pauses (" + pz.length + ")";
		$("nr-pzl").innerHTML = pz.map(function (t) { return '<span><button type="button" class="nr-b" data-pz="' + t + '">' + fmt(t) + '</button><button type="button" class="nr-b" data-pzs="' + t + '" title="Make this pause the start of a section" aria-label="Start a section at ' + fmt(t) + '">⚑</button></span>'; }).join("");
		mark();
	}
	function mark() { if (!cur) return; var k = P.spanAt(P.spans(cur), v.currentTime * 1000); $("nr-secs").querySelectorAll("li").forEach(function (li, i) { li.classList.toggle("is-on", i === k); }); }
	v.addEventListener("timeupdate", mark); v.addEventListener("seeked", mark);
	v.addEventListener("ended", function () { if (!S.auto || !cur) return; var i = view.items.map(function (r) { return r.id; }).indexOf(cur.id), n = view.items[i + 1]; if (i >= 0 && n) play(n.id, 0); });
	v.addEventListener("error", function () { if (url) toast("This browser can't play that recording. You can still download it or open it in the Video Editor.", null, 8000); });
	function step(d) {
		if (!cur) return; var sp = P.spans(cur), t = v.currentTime * 1000, k = P.spanAt(sp, t);
		if (d < 0) { if (t - sp[k].t < 2000 && k) k--; } else if (++k >= sp.length) { toast("This is the last section."); return; }
		v.currentTime = sp[k].t / 1000;
	}
	function addSec(t) { if (!cur) return; var a = P.secAdd(cur.sc || [], t, ""); if (!a) { toast("A section already starts there."); return; } setSecs(a.list, "Section " + (a.i + 2) + " starts at " + fmt(t) + "."); }
	function setSecs(sc, msg) { var id = cur.id, old = cur.sc || []; patch(id, { sc: sc }); paint(); toast(msg, function () { patch(id, { sc: old }); secSig = ""; paint(); }); }
	$("nr-prev").onclick = function () { step(-1); }; $("nr-next").onclick = function () { step(1); };
	$("nr-mark").onclick = function () { addSec(Math.round(v.currentTime * 1000)); };
	$("nr-auto").checked = S.auto; $("nr-auto").onchange = function () { S.auto = this.checked; save(); };
	$("nr-secs").addEventListener("click", function (e) {
		var b = e.target.closest("[data-s]"); if (!b || !cur) return; var i = +b.closest("li").dataset.i, sp = P.spans(cur);
		if (b.dataset.s === "go") { v.currentTime = sp[i].t / 1000; v.play().catch(function () { /* ignore */ }); }
		else setSecs(P.secClean(cur.sc, cur.ms).filter(function (x, k) { return k !== i - 1; }), "Mark removed: section " + i + " now goes on.");
	});
	$("nr-secs").addEventListener("change", function (e) {
		var i = +e.target.closest("li").dataset.i, n = e.target.value.trim().slice(0, 80); if (!cur) return;
		if (!i) patch(cur.id, { s1: n }); else patch(cur.id, { sc: P.secClean(cur.sc, cur.ms).map(function (x, k) { return k === i - 1 ? { t: x.t, n: n } : x; }) });
	});
	$("nr-secs").addEventListener("keydown", function (e) { if (e.target.tagName !== "INPUT") return; e.stopPropagation(); if (e.key === "Enter") { e.preventDefault(); var n = e.target.closest("li").nextElementSibling, q = n && n.querySelector("input"); e.target.blur(); if (q) q.focus(); } });
	$("nr-pzl").addEventListener("click", function (e) { var a = e.target.closest("[data-pz]"), b = e.target.closest("[data-pzs]"); if (a) v.currentTime = +a.dataset.pz / 1000; else if (b) addSec(+b.dataset.pzs); });

	/* ---------- what you can do with them ---------- */
	function inVideo(list) { if (list.length) A.openInVideo(list, function (u) { toast("Your browser blocked the new tab. Allow pop-ups for mes.fm, or open " + location.origin + u.slice(0, 60) + "…", null, 9000); }); }
	function saveAs(b, name) { var a = document.createElement("a"), u = URL.createObjectURL(b); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 60000); }
	function download(list) {
		if (!list.length) return;
		if (list.length === 1) {
			var r = list[0], name = P.fileName(r);
			A.blob(r).then(function (b) {
				b = A.marked(b, r); A.saveInfo(b.size, r, "notes");
				if (!window.showSaveFilePicker || !window.MESCloud || !window.MESCloud.saveNewFile) return saveAs(b, name);
				/* the video is ready before the window opens (picking an existing file empties it at once), and the size on disk is checked after */
				return window.MESCloud.saveNewFile({ make: function () { return b; }, remake: function () { toast("Saving " + name + "…", null, 600000); return b; }, opts: { suggestedName: name, id: "mes-notes-rec", types: [{ description: "Video", accept: P.ext(r) === "mp4" ? { "video/mp4": [".mp4"] } : { "video/webm": [".webm"] } }] } })
					.then(function (x) { toast("Saved " + x.h.name + "."); }, function (e) { if (e && e.name === "AbortError") return; toast(e.message || String(e), null, 12000); });
			}).catch(function (e) { toast(e.message || String(e), null, 8000); });
			return;
		}
		if (window.showDirectoryPicker) window.showDirectoryPicker({ mode: "readwrite", id: "mes-notes-recs" }).then(function (dir) { return intoFolder(dir, list); }).catch(function (e) { if (e && e.name !== "AbortError") toast("Could not use that folder: " + (e.message || e), null, 9000); });
		else {
			var names = []; toast("Downloading " + list.length + " videos: allow several downloads if your browser asks.", null, 9000);
			list.reduce(function (p, r) { return p.then(function () { return A.blob(r); }).then(function (b) { var n = P.freeName(P.fileName(r), names); names.push(n); b = A.marked(b, r); A.saveInfo(b.size, r, "notes"); saveAs(b, n); return new Promise(function (ok) { setTimeout(ok, 1200); }); }); }, Promise.resolve()).catch(function (e) { toast(e.message || String(e), null, 9000); });
		}
	}
	/* into a folder, one after the other, never over a file that is already there */
	async function intoFolder(dir, list) {
		var names = [], ok = 0, bad = []; for await (var k of dir.keys()) names.push(k);
		for (var i = 0; i < list.length; i++) {
			var r = list[i], n = P.freeName(P.fileName(r), names); names.push(n); toast("Saving " + (i + 1) + " of " + list.length + ": " + n + "…", null, 3600000);
			try {
				var b = A.marked(await A.blob(r), r), h = await dir.getFileHandle(n, { create: true }), w = await h.createWritable();
				try { await w.write(b); await w.close(); } catch (e) { try { await w.abort(); } catch (x) { /* ignore */ } throw e; }
				if ((await h.getFile()).size !== b.size) throw new Error("not all of it was written"); await A.saveInfo(b.size, r, "notes"); ok++;
			} catch (e) { bad.push(n + " (" + (e.message || e) + ")"); }
		}
		toast("Saved " + ok + " of " + list.length + " in " + dir.name + "." + (bad.length ? " Not saved: " + bad.join(", ") : ""), null, bad.length ? 20000 : 6000);
	}
	function remove(list) {
		if (!list.length) return; var ids = list.map(function (r) { return r.id; }), at = Date.now(); all = P.apply(all, { k: "trash", ids: ids, at: at }); paint();
		A.trash(ids).then(function () { toast(list.length === 1 ? "Deleted “" + list[0].name + "”." : "Deleted " + list.length + " recordings.", function () { A.restore(ids).catch(fail("Could not put them back")); }); }).catch(fail("Could not delete"));
	}
	$("nr-trash").addEventListener("click", function (e) {
		var b = e.target.closest("[data-t]"); if (!b) return;
		if (b.dataset.t === "back") { A.restore(all.filter(function (r) { return r.del; }).map(function (r) { return r.id; })).then(function () { toast("Put back."); }).catch(fail("Could not put them back")); return; }
		if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "Remove the videos for good?"; b.classList.add("is-danger"); setTimeout(function () { if (b.isConnected) paintStats(); }, 5000); return; }
		A.empty(true).then(function (n) { toast("Removed " + n + (n === 1 ? " video" : " videos") + " for good."); return room(); }).catch(fail("Could not remove them"));
	});
	function setOrder(ids) { all = P.apply(all, { k: "order", ids: ids }); paint(); return A.apply({ k: "order", ids: ids }).catch(fail("The order was not saved")); }
	function nudge(id, d) { var ids = view.items.map(function (r) { return r.id; }), i = ids.indexOf(id), to = ids[i + d]; if (S.sort !== "mine" || !to) return; setOrder(P.moveIds(ids, [id], to, d > 0)); var el = $("nr-list").querySelector('[data-id="' + id + '"] .nr-hand'); if (el) el.focus(); }

	var box = $("nr-list");
	box.addEventListener("click", function (e) {
		if (e.target.closest("[data-clear]")) { clear(); return; }
		var g = e.target.closest("[data-gsel]"); if (g) { g.dataset.gsel.split(",").forEach(function (id) { sel[id] = true; }); paintSel(); return; }
		var it = e.target.closest(".nr-it"); if (!it) return; var id = it.dataset.id, b = e.target.closest("[data-a]"), r = byId(id), a = b && b.dataset.a;
		if (a === "tick") {
			var ids = view.items.map(function (x) { return x.id; }), on = b.checked, i = ids.indexOf(id), j = ids.indexOf(last);
			if (e.shiftKey && j >= 0) ids.slice(Math.min(i, j), Math.max(i, j) + 1).forEach(function (x) { if (on) sel[x] = true; else delete sel[x]; }); else if (on) sel[id] = true; else delete sel[id];
			last = id; paintSel();
		} else if (a === "play") play(id, null); else if (a === "sec") play(id, +b.dataset.t); else if (a === "ed") inVideo([r]); else if (a === "dl") download([r]); else if (a === "del") remove([r]);
		else if (!e.target.closest("input,a,button")) play(id, null, false);
	});
	box.addEventListener("change", function (e) { if (!e.target.classList.contains("nr-nm")) return; var id = e.target.closest(".nr-it").dataset.id, n = e.target.value.trim().slice(0, 120), r = byId(id); if (!n) { e.target.value = r.name; return; } patch(id, { name: n }); if (cur && cur.id === id) { cur = byId(id); $("nr-now").textContent = n; } });
	box.addEventListener("focusout", function () { if (paint.wait) { paint.wait = false; setTimeout(paint, 0); } });
	box.addEventListener("keydown", function (e) {
		var it = e.target.closest(".nr-it"); if (!it) return;
		if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) { e.preventDefault(); if (e.target.classList.contains("nr-nm")) e.target.blur(); nudge(it.dataset.id, e.key === "ArrowUp" ? -1 : 1); }
		else if (e.target.classList.contains("nr-nm") && (e.key === "Enter" || e.key === "Escape")) { e.preventDefault(); e.stopPropagation(); if (e.key === "Escape") e.target.value = byId(it.dataset.id).name; e.target.blur(); }
	});
	/* drag the ⠿ handle: a line shows where it lands; selected ones move together */
	box.addEventListener("pointerdown", function (e) {
		var h = e.target.closest(".nr-hand"); if (!h) return; e.preventDefault(); h.focus({ preventScroll: true }); h.setPointerCapture(e.pointerId);
		var id = h.closest(".nr-it").dataset.id, mv = sel[id] ? chosen().map(function (r) { return r.id; }) : [id], to = "", after = false, y = e.clientY, raf = 0, sc = root.classList.contains("mes-pfill") && root.classList.contains("is-dash") ? $("nr-main") || box.parentNode : null;
		mv.forEach(function (x) { box.querySelector('[data-id="' + x + '"]').classList.add("is-drag"); });
		function clean() { box.querySelectorAll(".is-before,.is-after").forEach(function (x) { x.classList.remove("is-before", "is-after"); }); }
		function move(ev) {
			y = ev.clientY; var o = document.elementFromPoint(ev.clientX, ev.clientY), t = o && o.closest && o.closest(".nr-it"); if (!t || !box.contains(t)) return; clean(); if (mv.indexOf(t.dataset.id) >= 0) { to = ""; return; }
			var b = t.getBoundingClientRect(); to = t.dataset.id; after = S.look === "cards" ? ev.clientX > b.left + b.width / 2 : ev.clientY > b.top + b.height / 2; t.classList.add(after ? "is-after" : "is-before");
		}
		(function roll() { var d = y < 90 ? -10 : y > innerHeight - 70 ? 10 : 0; if (d) { if (sc) sc.scrollTop += d; else window.scrollBy(0, d); } raf = requestAnimationFrame(roll); })();
		function up(ev) {
			cancelAnimationFrame(raf); h.removeEventListener("pointermove", move); h.removeEventListener("pointerup", up); h.removeEventListener("pointercancel", up); clean(); box.querySelectorAll(".is-drag").forEach(function (x) { x.classList.remove("is-drag"); });
			if (ev.type === "pointerup" && to) setOrder(P.moveIds(view.items.map(function (r) { return r.id; }), mv, to, after));
		}
		h.addEventListener("pointermove", move); h.addEventListener("pointerup", up); h.addEventListener("pointercancel", up);
	});

	$("nr-all").onchange = function () { var on = this.checked; sel = {}; if (on) view.items.forEach(function (r) { sel[r.id] = true; }); paintSel(); };
	$("nr-ed").onclick = function () { inVideo(chosen()); }; $("nr-dl").onclick = function () { download(chosen()); }; $("nr-del").onclick = function () { remove(chosen()); };
	function clear() { F = { q: "", book: "", sec: "", page: "" }; $("nr-q").value = ""; paint(); }
	$("nr-clear").onclick = clear;
	$("nr-q").addEventListener("input", function () { F.q = this.value; paint(); });
	$("nr-book").onchange = function () { F.book = this.value; F.sec = F.page = ""; paint(); }; $("nr-sec").onchange = function () { F.sec = this.value; F.page = ""; paint(); }; $("nr-page").onchange = function () { F.page = this.value; paint(); };
	$("nr-sort").onchange = function () { S.sort = this.value; save(); paint(); }; $("nr-group").onchange = function () { S.group = this.value; save(); paint(); };
	$("nr-mine").onclick = function () {
		var old = P.alive(all).map(function (r) { return r.id; }), was = [S.sort, S.group], ids = view.items.map(function (r) { return r.id; }); S.sort = "mine"; S.group = "none"; save();
		setOrder(ids).then(function () { toast("This is now your order.", function () { S.sort = was[0]; S.group = was[1]; save(); setOrder(old); }); });
	};
	$("nr-room").addEventListener("click", function (e) { if (e.target.id === "nr-prot") A.persist().then(function (ok) { toast(ok ? "The browser will not clear them by itself." : "The browser said no for now. It usually says yes once you use the page often or bookmark it. Download the ones you must not lose.", null, 9000); room(); }); });

	/* ---------- layout ---------- */
	function shape() {
		var w = root.clientWidth, d = S.dash && w >= 760; root.classList.toggle("is-dash", d); root.classList.toggle("is-3", d && w >= 1080); root.classList.toggle("no-f", S.hf); root.classList.toggle("no-p", S.hp);
		root.style.setProperty("--nr-sw", S.sw ? S.sw + "px" : "15em"); root.style.setProperty("--nr-pw", S.pw ? S.pw + "px" : "min(40%, 36em)");
		$("nr-dash").setAttribute("aria-pressed", S.dash ? "true" : "false"); $("nr-dash").hidden = w < 760;
		$("nr-hf").textContent = S.hf ? "Show filters" : "Hide filters"; $("nr-hf").setAttribute("aria-pressed", S.hf); $("nr-hp").textContent = S.hp ? "Show player" : "Hide player"; $("nr-hp").setAttribute("aria-pressed", S.hp);
		$("nr-look").querySelectorAll("button").forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.v === S.look ? "true" : "false"); });
	}
	$("nr-dash").onclick = function () { S.dash = !S.dash; save(); shape(); askThumbs(); };
	$("nr-hf").onclick = function () { S.hf = !S.hf; save(); shape(); }; $("nr-hp").onclick = function () { S.hp = !S.hp; if (S.hp) v.pause(); save(); shape(); };
	$("nr-look").onclick = function (e) { var b = e.target.closest("button"); if (b) { S.look = b.dataset.v; save(); shape(); paint(); } };
	[["nr-g1", "sw", 1, 170, 420, "nr-side"], ["nr-g2", "pw", -1, 280, 1200, "nr-play"]].forEach(function (x) {
		var g = $(x[0]); function set(w) { S[x[1]] = Math.round(Math.max(x[3], Math.min(x[4], root.clientWidth * 0.6, w))); shape(); }
		g.addEventListener("pointerdown", function (e) { e.preventDefault(); g.setPointerCapture(e.pointerId); var w0 = $(x[5]).offsetWidth, x0 = e.clientX; function mv(ev) { set(w0 + (ev.clientX - x0) * x[2]); } function up() { g.removeEventListener("pointermove", mv); g.removeEventListener("pointerup", up); g.removeEventListener("pointercancel", up); save(); } g.addEventListener("pointermove", mv); g.addEventListener("pointerup", up); g.addEventListener("pointercancel", up); });
		g.addEventListener("dblclick", function () { S[x[1]] = 0; shape(); save(); });
		g.addEventListener("keydown", function (e) { var d = e.key === "ArrowLeft" ? -24 : e.key === "ArrowRight" ? 24 : 0; if (!d) return; e.preventDefault(); set($(x[5]).offsetWidth + d * x[2]); save(); });
	});
	if (window.ResizeObserver) new ResizeObserver(shape).observe(root); shape();
	if (window.MESPanel) window.MESPanel.add(root, { bar: $("nr-pbtns"), title: "Recordings", remember: "notes-record", onChange: function () { shape(); askThumbs(); } });

	/* videos cut short by a refresh or a crash first, then what was deleted more than a day ago */
	A.recover().then(function (rs) { if (rs.length) toast((rs.length === 1 ? "A recording was" : rs.length + " recordings were") + " cut short last time. What was filmed is in the list, marked “recovered”.", null, 9000); return A.empty(false); }).catch(function () { /* ignore */ }).then(load);
	window.MESNotesRecDebug = { load: load, play: play, S: S, view: function () { return view; }, cur: function () { return cur; } };
})();
