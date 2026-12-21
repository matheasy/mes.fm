/* MES VFX (window.MESVfx): code-made effects (lightning, rain, snow, light rays, lens flare, sparkles, fire, flash) and the sounds that
   go with them (thunder, rain, wind, whoosh, impact, fire, sparkle, explosion, riser). No picture or sound files: everything is drawn /
   worked out from a seed, so the same settings always give the same result (preview = export in the Video Editor).
   Used by /photo (Effects -> new layer), /video (effect clips + matching sound clip) and /audio (Add a sound effect).
   draw(ctx, kind, params, W, H, t, seed, opt): draws on the area 0,0..W,H of ctx (the caller translates it); t = seconds since the clip
   started (opt.anim false = a still picture, as in the Photo Editor). sound(kind, {sr, dur, seed, p}) -> [Float32Array L, R].
   Node: require("mes.fm/main_js/vfx.js") (tests: node tool_apps_src/vfx-tests.js). */
(function (root) {
	"use strict";
	var X = {};
	X.rng = function (seed) {
		var a = (Math.floor(seed) >>> 0) ^ 0x9e3779b9;
		return function () { a = (a + 0x6D2B79F5) | 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
	};
	function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
	function num(v, d) { v = +v; return isFinite(v) ? v : d; }

	/* ---------- the effects ---------- */
	// p = the settings; pts = points the user can drag (fractions of the area); snd = the sound that goes with it in the Video Editor
	X.KINDS = [
		{ k: "lightning", name: "Lightning bolt", desc: "Branching bolt with glow", ico: "&#9889;", snd: "thunder", pts: [["x0", "y0", "Start"], ["x1", "y1", "End"]],
			def: { color: "#cfe0ff", glow: 1, width: 1, branches: 0.6, jag: 0.5, flash: 0.35, x0: 0.52, y0: 0, x1: 0.42, y1: 1, rate: 1, same: false } },
		{ k: "rain", name: "Rain", desc: "Falling rain streaks", ico: "&#127783;", snd: "rain", def: { color: "#c9d8f2", amount: 0.55, angle: 12, len: 1, speed: 1, op: 0.55, dim: 0.15 } },
		{ k: "snow", name: "Snow", desc: "Soft falling snowflakes", ico: "&#10052;", snd: "wind", def: { color: "#ffffff", amount: 0.5, size: 1, speed: 1, wind: 0.3, op: 0.9 } },
		{ k: "rays", name: "Light rays", desc: "Sun beams from a point", ico: "&#9728;", snd: null, pts: [["x0", "y0", "Light"]], def: { color: "#fff1c2", count: 11, angle: 60, spread: 70, len: 1, op: 0.45, x0: 0.15, y0: 0 } },
		{ k: "flare", name: "Lens flare", desc: "Bright glow, streak and rings", ico: "&#10037;", snd: null, pts: [["x0", "y0", "Light"]], def: { color: "#ffd27a", size: 1, streak: 1, rings: 1, op: 1, x0: 0.28, y0: 0.26 } },
		{ k: "sparkles", name: "Sparkles", desc: "Twinkling stars", ico: "&#10024;", snd: "sparkle", def: { color: "#fff6c8", amount: 0.45, size: 1, speed: 1, op: 1 } },
		{ k: "fire", name: "Fire glow", desc: "Flames rising from the bottom", ico: "&#128293;", snd: "fire", def: { color: "#ff7a1a", height: 0.38, amount: 0.6, speed: 1, op: 0.85 } },
		{ k: "flash", name: "Flash", desc: "A white flash that fades", ico: "&#9675;", snd: "impact", video: true, def: { color: "#ffffff", op: 1, fade: 0.5 } }
	];
	X.kind = function (k) { for (var i = 0; i < X.KINDS.length; i++) if (X.KINDS[i].k === k) return X.KINDS[i]; return null; };
	// the settings people can change: [key, label, type range|color|check, min, max, step]
	X.PARAMS = {
		lightning: [["color", "Colour", "color"], ["width", "Thickness", "range", 0.3, 3, 0.05], ["glow", "Glow", "range", 0, 2, 0.05], ["branches", "Branches", "range", 0, 1, 0.05], ["jag", "Zig-zag", "range", 0, 1, 0.05], ["flash", "Sky flash", "range", 0, 1, 0.05], ["rate", "Strikes how often (video)", "range", 0.2, 3, 0.05], ["same", "Same shape every strike (video)", "check"]],
		rain: [["color", "Colour", "color"], ["amount", "How heavy", "range", 0.05, 1, 0.05], ["angle", "Slant", "range", -45, 45, 1], ["len", "Streak length", "range", 0.2, 3, 0.05], ["speed", "Speed (video)", "range", 0.2, 3, 0.05], ["op", "Strength", "range", 0.05, 1, 0.05], ["dim", "Darken the picture", "range", 0, 0.8, 0.05]],
		snow: [["color", "Colour", "color"], ["amount", "How heavy", "range", 0.05, 1, 0.05], ["size", "Flake size", "range", 0.3, 3, 0.05], ["wind", "Wind", "range", -1, 1, 0.05], ["speed", "Speed (video)", "range", 0.2, 3, 0.05], ["op", "Strength", "range", 0.05, 1, 0.05]],
		rays: [["color", "Colour", "color"], ["count", "Beams", "range", 3, 30, 1], ["angle", "Direction", "range", -180, 180, 1], ["spread", "Spread", "range", 10, 180, 1], ["len", "Length", "range", 0.3, 2, 0.05], ["op", "Strength", "range", 0.05, 1, 0.05]],
		flare: [["color", "Colour", "color"], ["size", "Size", "range", 0.2, 3, 0.05], ["streak", "Streak", "range", 0, 2, 0.05], ["rings", "Rings", "range", 0, 2, 0.05], ["op", "Strength", "range", 0.05, 1, 0.05]],
		sparkles: [["color", "Colour", "color"], ["amount", "How many", "range", 0.05, 1, 0.05], ["size", "Size", "range", 0.3, 3, 0.05], ["speed", "Twinkle speed (video)", "range", 0.2, 3, 0.05], ["op", "Strength", "range", 0.05, 1, 0.05]],
		fire: [["color", "Colour", "color"], ["height", "Height", "range", 0.1, 1, 0.02], ["amount", "How many flames", "range", 0.1, 1, 0.05], ["speed", "Speed (video)", "range", 0.2, 3, 0.05], ["op", "Strength", "range", 0.05, 1, 0.05]],
		flash: [["color", "Colour", "color"], ["op", "Strength", "range", 0.05, 1, 0.05], ["fade", "Fade time (s)", "range", 0.05, 3, 0.05]]
	};
	X.norm = function (k, p) { var K = X.kind(k); return Object.assign({}, K ? K.def : {}, p || {}); };
	function rgb(hex) { var m = /^#?([0-9a-f]{6})$/i.exec(String(hex || "")); var n = m ? parseInt(m[1], 16) : 0xffffff; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
	function rgba(c, a) { return "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + clamp(a, 0, 1).toFixed(4) + ")"; }
	function mix(c, d, f) { return [Math.round(c[0] + (d[0] - c[0]) * f), Math.round(c[1] + (d[1] - c[1]) * f), Math.round(c[2] + (d[2] - c[2]) * f)]; }

	/* ---------- lightning ---------- */
	// the bolt as polylines in pixels: { segs: [{ pts: [x, y, x, y ...], w (width factor), a (alpha) }] }; main channel first
	X.bolt = function (seed, p, W, H) {
		p = X.norm("lightning", p); var r = X.rng(seed), segs = [], jag = clamp(num(p.jag, 0.5), 0, 1), br = clamp(num(p.branches, 0.6), 0, 1);
		function line(ax, ay, bx, by, depth, amp) {
			var pts = [[ax, ay], [bx, by]];
			for (var d = 0; d < depth; d++) {
				var out = [pts[0]];
				for (var i = 1; i < pts.length; i++) {
					var a = pts[i - 1], b = pts[i], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, off = (r() - 0.5) * L * amp;
					out.push([(a[0] + b[0]) / 2 - dy / L * off, (a[1] + b[1]) / 2 + dx / L * off]); out.push(b);
				}
				pts = out;
			}
			return pts;
		}
		function flat(pts) { var o = []; for (var i = 0; i < pts.length; i++) o.push(pts[i][0], pts[i][1]); return o; }
		var ax = num(p.x0, 0.5) * W, ay = num(p.y0, 0) * H, bx = num(p.x1, 0.45) * W, by = num(p.y1, 1) * H, main = line(ax, ay, bx, by, 7, 0.15 + jag * 0.5);
		segs.push({ pts: flat(main), w: 1, a: 1 });
		var len = Math.hypot(bx - ax, by - ay), dir = Math.atan2(by - ay, bx - ax), nb = Math.round(br * 9);
		for (var k = 0; k < nb; k++) {
			var i = 8 + Math.floor(r() * (main.length * 0.75)); if (i >= main.length - 2) continue;
			var s = main[i], ang = dir + (r() < 0.5 ? -1 : 1) * (0.35 + r() * 0.6), bl = len * (0.12 + r() * 0.3) * (1 - i / main.length * 0.6);
			var e = [s[0] + Math.cos(ang) * bl, s[1] + Math.sin(ang) * bl], bp = line(s[0], s[1], e[0], e[1], 5, 0.2 + jag * 0.45);
			segs.push({ pts: flat(bp), w: 0.45, a: 0.75 });
			if (r() < br * 0.6) {
				var j = 6 + Math.floor(r() * (bp.length - 8)); if (j > 0 && j < bp.length - 1) {
					var s2 = bp[j], a2 = ang + (r() < 0.5 ? -1 : 1) * (0.3 + r() * 0.5), l2 = bl * (0.25 + r() * 0.35), e2 = [s2[0] + Math.cos(a2) * l2, s2[1] + Math.sin(a2) * l2];
					segs.push({ pts: flat(line(s2[0], s2[1], e2[0], e2[1], 4, 0.25 + jag * 0.4)), w: 0.25, a: 0.55 });
				}
			}
		}
		return { segs: segs };
	};
	// when the bolts strike in a clip of dur seconds (the Video Editor's thunder clip uses the same times)
	X.strikeTimes = function (dur, p, seed) {
		p = X.norm("lightning", p); var r = X.rng(seed * 7 + 3), out = [], t = 0.05, rate = clamp(num(p.rate, 1), 0.05, 10);
		while (t < dur && out.length < 500) { out.push(t); t += (1.1 + r() * 2.2) / rate; }
		return out;
	};
	// how bright the bolt is at t: { i: 0..1, n: which strike }; each strike flickers 2-3 times over about 0.35 s
	X.flashAt = function (t, p, seed) {
		var T = X.strikeTimes(t + 0.001, p, seed), n = -1;
		for (var j = 0; j < T.length; j++) if (T[j] <= t) n = j;
		if (n < 0) return { i: 0, n: -1 };
		var dt = t - T[n], i = dt < 0.07 ? 1 : dt < 0.11 ? 0.2 : dt < 0.18 ? 0.85 : dt < 0.23 ? 0.25 : dt < 0.38 ? 0.65 * (1 - (dt - 0.23) / 0.15) : 0;
		return { i: i, n: n };
	};
	function drawLightning(ctx, p, W, H, t, seed, anim) {
		var f = anim ? X.flashAt(t, p, seed) : { i: 1, n: 0 }; if (f.i <= 0) return;
		var c = rgb(p.color), sky = clamp(num(p.flash, 0.35), 0, 1) * f.i;
		ctx.save(); ctx.globalCompositeOperation = "lighter";
		if (sky > 0) { ctx.fillStyle = rgba(mix(c, [255, 255, 255], 0.4), sky * 0.45); ctx.fillRect(0, 0, W, H); }
		var B = X.bolt(seed + (p.same ? 0 : Math.max(0, f.n)) * 101, p, W, H), base = Math.max(1, Math.min(W, H) * 0.004 * num(p.width, 1)), g = clamp(num(p.glow, 1), 0, 3);
		ctx.lineCap = "round"; ctx.lineJoin = "round";
		var passes = [[9, 0.05 * g], [4.5, 0.12 * g], [2.2, 0.35], [1, 0.9]];
		for (var q = 0; q < passes.length; q++) {
			var core = q === passes.length - 1;
			for (var s = 0; s < B.segs.length; s++) {
				var S = B.segs[s], pts = S.pts, a = passes[q][1] * S.a * f.i; if (a <= 0.003) continue;
				ctx.beginPath(); ctx.moveTo(pts[0], pts[1]); for (var k = 2; k < pts.length; k += 2) ctx.lineTo(pts[k], pts[k + 1]);
				ctx.lineWidth = Math.max(0.6, base * S.w * passes[q][0]); ctx.strokeStyle = core ? rgba(mix(c, [255, 255, 255], 0.75), a) : rgba(c, a); ctx.stroke();
			}
		}
		ctx.restore();
	}

	/* ---------- particles ---------- */
	function count(amount, W, H, n) { return Math.max(1, Math.round(clamp(num(amount, 0.5), 0, 1) * n * Math.sqrt(W * H / (1920 * 1080)))); }
	function drawRain(ctx, p, W, H, t, seed) {
		var c = rgb(p.color), n = count(p.amount, W, H, 900), r = X.rng(seed), ang = num(p.angle, 12) * Math.PI / 180, sp = num(p.speed, 1), op = clamp(num(p.op, 0.55), 0, 1);
		ctx.save();
		if (p.dim > 0) { ctx.fillStyle = "rgba(10,14,24," + clamp(p.dim, 0, 1) + ")"; ctx.fillRect(0, 0, W, H); }
		var tn = Math.tan(ang), lw = Math.max(1, H * 0.0016);
		ctx.lineCap = "round";
		for (var i = 0; i < n; i++) {
			var x0 = r() * (W + Math.abs(tn) * H * 1.2) - (tn > 0 ? 0 : Math.abs(tn) * H * 1.2), ph = r(), v = 0.7 + r() * 0.6, depth = 0.4 + r() * 0.6;
			var y = ((ph + t * sp * v * 1.6) % 1.2 - 0.1) * H, x = x0 + tn * y, L = H * 0.06 * num(p.len, 1) * v * depth;
			ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - Math.sin(ang) * L, y - Math.cos(ang) * L);
			ctx.lineWidth = lw * depth; ctx.strokeStyle = rgba(c, op * depth * 0.8); ctx.stroke();
		}
		ctx.restore();
	}
	function drawSnow(ctx, p, W, H, t, seed) {
		var c = rgb(p.color), n = count(p.amount, W, H, 420), r = X.rng(seed), sp = num(p.speed, 1), op = clamp(num(p.op, 0.9), 0, 1), wind = num(p.wind, 0.3);
		ctx.save();
		for (var i = 0; i < n; i++) {
			var x0 = r(), ph = r(), depth = 0.3 + r() * 0.7, wob = r() * 6.28, rad = Math.max(0.8, Math.min(W, H) * 0.005 * num(p.size, 1) * (0.5 + depth));
			var v = (0.05 + 0.09 * depth) * sp, y = ((ph + t * v) % 1.1 - 0.05) * H, x = (((x0 + wind * 0.08 * t * depth + Math.sin(t * (0.7 + depth) + wob) * 0.012) % 1) + 1) % 1 * W;
			var gr = ctx.createRadialGradient(x, y, 0, x, y, rad * 2);
			gr.addColorStop(0, rgba(c, op * (0.5 + depth * 0.5))); gr.addColorStop(0.45, rgba(c, op * 0.5 * depth)); gr.addColorStop(1, rgba(c, 0));
			ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, rad * 2, 0, Math.PI * 2); ctx.fill();
		}
		ctx.restore();
	}
	function star(ctx, x, y, s) { ctx.beginPath(); ctx.moveTo(x, y - s); ctx.quadraticCurveTo(x, y, x + s, y); ctx.quadraticCurveTo(x, y, x, y + s); ctx.quadraticCurveTo(x, y, x - s, y); ctx.quadraticCurveTo(x, y, x, y - s); ctx.closePath(); }
	function drawSparkles(ctx, p, W, H, t, seed, anim) {
		var c = rgb(p.color), n = count(p.amount, W, H, 70), r = X.rng(seed), op = clamp(num(p.op, 1), 0, 1), sp = num(p.speed, 1);
		ctx.save(); ctx.globalCompositeOperation = "lighter";
		for (var i = 0; i < n; i++) {
			var x = r() * W, y = r() * H, ph = r() * 6.28, f = 0.6 + r() * 1.4, big = 0.4 + r() * 0.8;
			var tw = anim ? Math.pow(Math.max(0, Math.sin(t * sp * f * 2.2 + ph)), 2) : 0.3 + r() * 0.7; if (tw < 0.02) continue;
			var s = Math.min(W, H) * 0.02 * num(p.size, 1) * big * tw;
			var gr = ctx.createRadialGradient(x, y, 0, x, y, s * 0.8); gr.addColorStop(0, rgba([255, 255, 255], op * tw)); gr.addColorStop(1, rgba(c, 0));
			ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, s * 0.8, 0, Math.PI * 2); ctx.fill();
			ctx.fillStyle = rgba(mix(c, [255, 255, 255], 0.5), op * tw); star(ctx, x, y, s); ctx.fill();
		}
		ctx.restore();
	}
	function drawFire(ctx, p, W, H, t, seed, anim) {
		var c = rgb(p.color), hot = [255, 236, 160], deep = [200, 30, 10], n = count(p.amount, W, H, 420), r = X.rng(seed), op = clamp(num(p.op, 0.85), 0, 1), hh = clamp(num(p.height, 0.38), 0.02, 1) * H, sp = num(p.speed, 1);
		ctx.save();
		var g = ctx.createLinearGradient(0, H, 0, H - hh * 1.2); g.addColorStop(0, rgba(c, op * 0.55)); g.addColorStop(1, rgba(c, 0));
		ctx.fillStyle = g; ctx.fillRect(0, H - hh * 1.2, W, hh * 1.2);
		ctx.globalCompositeOperation = "lighter";
		for (var i = 0; i < n; i++) {
			var x0 = r() * W, per = 0.7 + r() * 0.8, ph = r(), sway = r() * 6.28, big = 0.5 + r() * 0.8;
			var a = anim ? ((t * sp / per + ph) % 1) : r() * 0.9, y = H - a * hh * (0.6 + big * 0.5), x = x0 + Math.sin(t * 3 * sp + sway + a * 4) * W * 0.008 * (1 + a * 3);
			var rad = Math.min(W, H) * 0.07 * big * (1 - a * 0.75) * (0.4 + clamp(num(p.height, 0.38), 0.1, 1));
			var col = a < 0.25 ? mix(hot, c, a / 0.25) : mix(c, deep, (a - 0.25) / 0.75), al = op * (1 - a) * 0.55;
			ctx.save(); ctx.translate(x, y); ctx.scale(0.7, 1.6);   // flames are taller than wide
			var gr = ctx.createRadialGradient(0, 0, 0, 0, 0, rad); gr.addColorStop(0, rgba(col, al)); gr.addColorStop(1, rgba(col, 0));
			ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, 0, rad, 0, Math.PI * 2); ctx.fill(); ctx.restore();
		}
		ctx.restore();
	}
	function drawRays(ctx, p, W, H, t, seed, anim) {
		var c = rgb(p.color), r = X.rng(seed), n = Math.round(clamp(num(p.count, 11), 1, 60)), op = clamp(num(p.op, 0.45), 0, 1), sx = num(p.x0, 0.15) * W, sy = num(p.y0, 0) * H;
		var dir = num(p.angle, 60) * Math.PI / 180, spread = num(p.spread, 70) * Math.PI / 180, L = Math.hypot(W, H) * num(p.len, 1);
		ctx.save(); ctx.globalCompositeOperation = "lighter";
		for (var i = 0; i < n; i++) {
			var a = dir + (n > 1 ? (i / (n - 1) - 0.5) : 0) * spread + (r() - 0.5) * spread / n, w = (0.012 + r() * 0.035) * (spread / n + 0.05) * 6, s = anim ? 0.65 + 0.35 * Math.sin(t * (0.4 + r() * 0.6) + r() * 6.28) : 0.6 + r() * 0.4;
			var g = ctx.createLinearGradient(sx, sy, sx + Math.cos(a) * L, sy + Math.sin(a) * L); g.addColorStop(0, rgba(c, op * s)); g.addColorStop(0.6, rgba(c, op * s * 0.25)); g.addColorStop(1, rgba(c, 0));
			ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + Math.cos(a - w) * L, sy + Math.sin(a - w) * L); ctx.lineTo(sx + Math.cos(a + w) * L, sy + Math.sin(a + w) * L); ctx.closePath(); ctx.fill();
		}
		var R = Math.min(W, H) * 0.18, gr = ctx.createRadialGradient(sx, sy, 0, sx, sy, R); gr.addColorStop(0, rgba([255, 255, 255], op)); gr.addColorStop(0.3, rgba(c, op * 0.6)); gr.addColorStop(1, rgba(c, 0));
		ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(sx, sy, R, 0, Math.PI * 2); ctx.fill();
		ctx.restore();
	}
	function drawFlare(ctx, p, W, H, t, seed, anim) {
		var c = rgb(p.color), r = X.rng(seed), op = clamp(num(p.op, 1), 0, 1), sz = num(p.size, 1), sx = num(p.x0, 0.28) * W, sy = num(p.y0, 0.26) * H, M = Math.min(W, H), sh = anim ? 0.93 + 0.07 * Math.sin(t * 9 + 1) : 1;
		ctx.save(); ctx.globalCompositeOperation = "lighter";
		var R = M * 0.22 * sz * sh, g = ctx.createRadialGradient(sx, sy, 0, sx, sy, R);
		g.addColorStop(0, rgba([255, 255, 255], op)); g.addColorStop(0.12, rgba(mix(c, [255, 255, 255], 0.6), op * 0.8)); g.addColorStop(0.45, rgba(c, op * 0.2)); g.addColorStop(1, rgba(c, 0));
		ctx.fillStyle = g; ctx.beginPath(); ctx.arc(sx, sy, R, 0, Math.PI * 2); ctx.fill();
		var st = num(p.streak, 1); if (st > 0) {
			var sl = W * 0.45 * st * sz, sw = M * 0.006 * sz, gl = ctx.createLinearGradient(sx - sl, 0, sx + sl, 0);
			gl.addColorStop(0, rgba(c, 0)); gl.addColorStop(0.5, rgba(mix(c, [255, 255, 255], 0.7), op * 0.8)); gl.addColorStop(1, rgba(c, 0));
			ctx.fillStyle = gl; ctx.fillRect(sx - sl, sy - sw, sl * 2, sw * 2);
		}
		var rg = num(p.rings, 1); if (rg > 0) {
			var cx = W / 2, cy = H / 2, cols = [[120, 200, 255], [255, 140, 80], [160, 255, 160], [255, 220, 120], [190, 140, 255], [255, 255, 255]];
			for (var i = 0; i < 6; i++) {
				var k = 0.35 + i * 0.32 + r() * 0.12, x = sx + (cx - sx) * k * 2, y = sy + (cy - sy) * k * 2, rr = M * (0.015 + r() * 0.06) * sz, col = cols[i % cols.length];
				var gg = ctx.createRadialGradient(x, y, rr * 0.2, x, y, rr); gg.addColorStop(0, rgba(col, op * 0.05 * rg)); gg.addColorStop(0.8, rgba(col, op * 0.16 * rg)); gg.addColorStop(1, rgba(col, 0));
				ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(x, y, rr, 0, Math.PI * 2); ctx.fill();
			}
		}
		ctx.restore();
	}
	function drawFlash(ctx, p, W, H, t, seed, anim) {
		var f = anim ? Math.max(0, 1 - t / Math.max(0.05, num(p.fade, 0.5))) : 1; if (f <= 0) return;
		ctx.save(); ctx.fillStyle = rgba(rgb(p.color), clamp(num(p.op, 1), 0, 1) * f * f); ctx.fillRect(0, 0, W, H); ctx.restore();
	}
	var DRAW = { lightning: drawLightning, rain: drawRain, snow: drawSnow, sparkles: drawSparkles, fire: drawFire, rays: drawRays, flare: drawFlare, flash: drawFlash };
	X.draw = function (ctx, kind, p, W, H, t, seed, opt) {
		var fn = DRAW[kind]; if (!fn || !(W > 0) || !(H > 0)) return;
		fn(ctx, X.norm(kind, p), W, H, num(t, 0), Math.floor(num(seed, 1)), !opt || opt.anim !== false);
	};

	/* ---------- sounds ---------- */
	X.SOUNDS = [
		{ k: "thunder", name: "Thunder", desc: "Crack and long rumble", dur: 7 }, { k: "rain", name: "Rain", desc: "Steady rain with drops", dur: 10 },
		{ k: "wind", name: "Wind", desc: "Gusty wind", dur: 10 }, { k: "whoosh", name: "Whoosh", desc: "Something flying past", dur: 1.2 },
		{ k: "impact", name: "Impact", desc: "Deep hit / boom", dur: 1.5 }, { k: "explosion", name: "Explosion", desc: "Big blast that fades", dur: 4 },
		{ k: "fire", name: "Fire", desc: "Crackling fire", dur: 10 }, { k: "sparkle", name: "Sparkle", desc: "Magic twinkle", dur: 2 },
		{ k: "riser", name: "Riser", desc: "Tension that builds up", dur: 4 }, { k: "heartbeat", name: "Heartbeat", desc: "Slow heartbeat", dur: 6 }
	];
	X.sound1 = function (k) { for (var i = 0; i < X.SOUNDS.length; i++) if (X.SOUNDS[i].k === k) return X.SOUNDS[i]; return null; };
	function lp(a, fc, sr) { var k = 1 - Math.exp(-2 * Math.PI * fc / sr), y = 0; for (var i = 0; i < a.length; i++) { y += k * (a[i] - y); a[i] = y; } return a; }
	function hp(a, fc, sr) { var k = 1 - Math.exp(-2 * Math.PI * fc / sr), y = 0; for (var i = 0; i < a.length; i++) { y += k * (a[i] - y); a[i] = a[i] - y; } return a; }
	function white(n, r) { var a = new Float32Array(n); for (var i = 0; i < n; i++) a[i] = r() * 2 - 1; return a; }
	function brown(n, r) { var a = new Float32Array(n), y = 0; for (var i = 0; i < n; i++) { y = y * 0.995 + (r() * 2 - 1) * 0.1; a[i] = y; } return a; }
	// a slow random curve 0..1 (for gusts / flicker), points every step seconds, smooth in between
	function slow(n, sr, step, r) { var a = new Float32Array(n), m = Math.max(1, Math.round(step * sr)), v0 = r(), v1 = r(); for (var i = 0; i < n; i++) { var f = (i % m) / m; if (i && i % m === 0) { v0 = v1; v1 = r(); } a[i] = v0 + (v1 - v0) * (0.5 - 0.5 * Math.cos(Math.PI * f)); } return a; }
	function addClick(a, at, sr, freq, len, amp) { var n = Math.round(len * sr); for (var i = 0; i < n && at + i < a.length; i++) a[at + i] += Math.sin(2 * Math.PI * freq * i / sr) * Math.exp(-i / (n * 0.25)) * amp; }
	function boom(a, at, sr, f0, f1, len, amp) { var n = Math.round(len * sr), ph = 0; for (var i = 0; i < n && at + i < a.length; i++) { var f = f1 + (f0 - f1) * Math.exp(-i / (sr * 0.06)); ph += 2 * Math.PI * f / sr; a[at + i] += Math.sin(ph) * Math.exp(-i / (n * 0.3)) * amp; } }
	function thunderInto(L, R, sr, at, r, big) {
		var n = L.length;
		// the crack: bright noise burst
		var cn = Math.round(sr * (0.12 + r() * 0.1)), cr = hp(white(cn, r), 900, sr);
		for (var i = 0; i < cn && at + i < n; i++) { var e = Math.exp(-i / (cn * 0.25)) * big; L[at + i] += cr[i] * e * 0.9; R[at + i] += cr[(i + 7) % cn] * e * 0.8; }
		// the rumble: low brown noise, rises then dies away over a few seconds, wobbling
		var d0 = at + Math.round(sr * (0.05 + r() * 0.4)), rl = Math.round(sr * (3 + r() * 3)), bl = lp(brown(rl, r), 180, sr), br = lp(brown(rl, r), 160, sr), wob = slow(rl, sr, 0.18, r);
		for (var j = 0; j < rl && d0 + j < n; j++) { var tt = j / sr, env = (1 - Math.exp(-tt / 0.18)) * Math.exp(-tt / (rl / sr * 0.35)) * (0.45 + wob[j]) * big * 4; L[d0 + j] += bl[j] * env; R[d0 + j] += br[j] * env; }
	}
	// sound(kind, { sr, dur (s), seed, times: strike times for thunder }) -> [L, R]
	X.sound = function (kind, o) {
		o = o || {}; var sr = o.sr || 48000, S = X.sound1(kind), dur = clamp(num(o.dur, S ? S.dur : 3), 0.1, 600), n = Math.max(1, Math.round(dur * sr)), r = X.rng(num(o.seed, 1) * 13 + kind.length);
		var L = new Float32Array(n), R = new Float32Array(n), i, j;
		switch (kind) {
			case "thunder":
				(o.times && o.times.length ? o.times : [0.05]).forEach(function (tt, q) { thunderInto(L, R, sr, Math.round(tt * sr), r, q === 0 ? 1 : 0.75 + r() * 0.35); });
				break;
			case "rain":
				var wl = lp(white(n, r), 5000, sr), wr = lp(white(n, r), 5000, sr); hp(wl, 400, sr); hp(wr, 400, sr);
				for (i = 0; i < n; i++) { L[i] = wl[i] * 0.35; R[i] = wr[i] * 0.35; }
				for (j = Math.round(dur * 45); j > 0; j--) { var at = Math.floor(r() * n), f = 1800 + r() * 3500, amp = 0.08 + r() * 0.25; addClick(r() < 0.5 ? L : R, at, sr, f, 0.006 + r() * 0.01, amp); }
				break;
			case "wind":
				var gl = slow(n, sr, 1.3, r), cl = brown(n, r), cr2 = brown(n, r), ml = slow(n, sr, 0.7, r);
				var yl = 0, yr = 0, yl2 = 0, yr2 = 0;
				for (i = 0; i < n; i++) { var fc = 250 + ml[i] * 900, k = 1 - Math.exp(-2 * Math.PI * fc / sr); yl += k * (cl[i] - yl); yr += k * (cr2[i] - yr); yl2 += k * (yl - yl2); yr2 += k * (yr - yr2); var g = (0.25 + gl[i] * 0.9) * 6; L[i] = (yl - yl2 * 0.5) * g; R[i] = (yr - yr2 * 0.5) * g * (0.8 + 0.2 * ml[i]); }
				break;
			case "whoosh":
				var nl = white(n, r), y1 = 0, y2 = 0;
				for (i = 0; i < n; i++) { var u = i / n, bell = Math.sin(Math.PI * u), fc2 = 300 + 4000 * bell * bell, k2 = 1 - Math.exp(-2 * Math.PI * fc2 / sr); y1 += k2 * (nl[i] - y1); y2 += k2 * (y1 - y2); var v = (y1 - y2) * bell * bell * 2.4; L[i] = v * (1 - u * 0.8); R[i] = v * (0.2 + u * 0.8); }
				break;
			case "impact":
				boom(L, 0, sr, 160, 38, Math.min(dur, 1.4), 0.9); var nb = lp(white(Math.round(sr * 0.08), r), 2500, sr);
				for (i = 0; i < nb.length && i < n; i++) L[i] += nb[i] * Math.exp(-i / (nb.length * 0.2)) * 0.9;
				R.set(L);
				break;
			case "explosion":
				var el = white(n, r), er = white(n, r), zl = 0, zr = 0;
				for (i = 0; i < n; i++) { var tt = i / sr, fc3 = 180 + 4500 * Math.exp(-tt / 0.25), k3 = 1 - Math.exp(-2 * Math.PI * fc3 / sr), env2 = Math.min(1, tt / 0.004) * Math.exp(-tt / (dur * 0.28)); zl += k3 * (el[i] - zl); zr += k3 * (er[i] - zr); L[i] = zl * env2 * 2.2; R[i] = zr * env2 * 2.2; }
				boom(L, 0, sr, 120, 30, Math.min(dur, 2), 0.7); boom(R, 0, sr, 120, 30, Math.min(dur, 2), 0.7);
				break;
			case "fire":
				var fl = lp(brown(n, r), 600, sr), fr = lp(brown(n, r), 600, sr), fli = slow(n, sr, 0.4, r);
				for (i = 0; i < n; i++) { L[i] = fl[i] * (0.6 + fli[i]) * 1.5; R[i] = fr[i] * (0.6 + fli[i]) * 1.5; }
				for (j = Math.round(dur * 14); j > 0; j--) { var at2 = Math.floor(r() * n), A = r() < 0.15 ? 0.6 : 0.15 + r() * 0.2; addClick(r() < 0.5 ? L : R, at2, sr, 900 + r() * 2500, 0.004 + r() * 0.012, A); }
				break;
			case "sparkle":
				var notes = [1568, 1760, 2093, 2349, 2637, 3136, 3520, 4186];
				for (j = 0; j < 14; j++) { var at3 = Math.floor(Math.pow(r(), 1.5) * n * 0.7), f3 = notes[Math.floor(r() * notes.length)], A3 = 0.12 + r() * 0.12, len = Math.round(sr * (0.4 + r() * 0.5)), side = r();
					for (i = 0; i < len && at3 + i < n; i++) { var s = Math.sin(2 * Math.PI * f3 * i / sr) * Math.exp(-i / (len * 0.25)) * A3; L[at3 + i] += s * (1 - side * 0.7); R[at3 + i] += s * (0.3 + side * 0.7); } }
				break;
			case "riser":
				var rn = white(n, r), q1 = 0, ph2 = 0;
				for (i = 0; i < n; i++) { var u2 = i / n, fq = 110 * Math.pow(2, u2 * 3), fc4 = 400 + u2 * u2 * 7000, k4 = 1 - Math.exp(-2 * Math.PI * fc4 / sr); q1 += k4 * (rn[i] - q1); ph2 += fq / sr; var saw = (ph2 % 1) * 2 - 1, v2 = (q1 * 0.9 + saw * 0.25) * u2 * u2; L[i] = v2; R[i] = v2; }
				var tail = Math.min(n, Math.round(sr * 0.02)); for (i = 0; i < tail; i++) { L[n - 1 - i] *= i / tail; R[n - 1 - i] *= i / tail; }
				break;
			case "heartbeat":
				for (var bt = 0.2; bt < dur; bt += 1.05) { boom(L, Math.round(bt * sr), sr, 90, 45, 0.18, 0.9); boom(L, Math.round((bt + 0.28) * sr), sr, 75, 40, 0.16, 0.65); }
				R.set(L);
				break;
			default: return [L, R];
		}
		// fade the ends so a clip never clicks, then bring the loudest sample to 0.85
		var fe = Math.min(Math.round(sr * 0.01), n >> 1);
		if (kind === "rain" || kind === "wind" || kind === "fire") fe = Math.min(Math.round(sr * 0.4), n >> 1);
		for (i = 0; i < fe; i++) { var w = i / fe; L[n - 1 - i] *= w; R[n - 1 - i] *= w; if (kind !== "impact" && kind !== "explosion" && kind !== "thunder") { L[i] *= w; R[i] *= w; } }
		var pk = 0; for (i = 0; i < n; i++) { var aa = Math.abs(L[i]), bb = Math.abs(R[i]); if (aa > pk) pk = aa; if (bb > pk) pk = bb; }
		if (pk > 0) { var gn = 0.85 / pk; for (i = 0; i < n; i++) { L[i] *= gn; R[i] *= gn; } }
		return [L, R];
	};
	// 16-bit PCM WAV of the channels
	X.wav = function (ch, sr) {
		var n = ch[0].length, nc = ch.length, buf = new ArrayBuffer(44 + n * nc * 2), v = new DataView(buf), o = 0;
		function s(t) { for (var i = 0; i < t.length; i++) v.setUint8(o++, t.charCodeAt(i)); } function u32(x) { v.setUint32(o, x, true); o += 4; } function u16(x) { v.setUint16(o, x, true); o += 2; }
		s("RIFF"); u32(36 + n * nc * 2); s("WAVE"); s("fmt "); u32(16); u16(1); u16(nc); u32(sr); u32(sr * nc * 2); u16(nc * 2); u16(16); s("data"); u32(n * nc * 2);
		for (var i = 0; i < n; i++) for (var c = 0; c < nc; c++) { var x = Math.max(-1, Math.min(1, ch[c][i])); v.setInt16(o, x < 0 ? x * 32768 : x * 32767, true); o += 2; }
		return buf;
	};
	// the sound clip that goes with an effect clip of dur seconds (null = none)
	X.soundFor = function (kind, p, dur, seed, sr) {
		var K = X.kind(kind); if (!K || !K.snd) return null;
		var o = { sr: sr || 48000, seed: seed, dur: dur };
		if (kind === "lightning") { o.times = X.strikeTimes(dur, p, seed); o.dur = dur + 4; }
		if (K.snd === "impact" || K.snd === "sparkle") o.dur = Math.min(dur, X.sound1(K.snd).dur);
		return { kind: K.snd, ch: X.sound(K.snd, o), sr: o.sr };
	};

	root.MESVfx = X;
	if (typeof module !== "undefined" && module.exports) module.exports = X;
})(typeof window !== "undefined" ? window : globalThis);
