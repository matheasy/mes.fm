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
