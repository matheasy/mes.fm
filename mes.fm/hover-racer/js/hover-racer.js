/* MES Hover Racer: pure logic (window.MESHover; also require()-able in node for tool_apps_src/hover-racer-tests.js).
   Tracks are closed centripetal Catmull-Rom splines through control points (x, z = ground plane, y = height, metres), with loops
   added as smooth offsets, then resampled every ~2 m. Each sample has a frame: T forward, U up (the track's own "down" is -U, so
   ships stick to it through loops, banks and corkscrews), R = T x U (right). Ships live in track space: s = distance along the
   centre line, x = sideways offset (+ = right), so the physics never has to know the track twists upside down.
   Units: metres, seconds. 1 m/s = 3.6 km/h. */
(function (root) {
	"use strict";
	var H = {};
	var TAU = Math.PI * 2;

	/* ---------- small vector helpers (arrays [x, y, z]) ---------- */
	function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
	function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
	function mul(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }
	function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
	function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
	function len(a) { return Math.sqrt(dot(a, a)); }
	function norm(a) { var l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
	function rotAround(v, axis, ang) {   // Rodrigues, axis unit length
		var c = Math.cos(ang), s = Math.sin(ang), k = dot(axis, v) * (1 - c), x = cross(axis, v);
		return [v[0] * c + x[0] * s + axis[0] * k, v[1] * c + x[1] * s + axis[1] * k, v[2] * c + x[2] * s + axis[2] * k];
	}
	function smooth(u) { u = u < 0 ? 0 : u > 1 ? 1 : u; return u * u * (3 - 2 * u); }
	function smoother(u) { u = u < 0 ? 0 : u > 1 ? 1 : u; return u * u * u * (u * (u * 6 - 15) + 10); }
	function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
	H.vec = { sub: sub, add: add, mul: mul, dot: dot, cross: cross, len: len, norm: norm, rot: rotAround };

	/* ---------- physics constants ---------- */
	var P = H.PHYS = {
		VMAX: 118,        // m/s top speed of a balanced ship (425 km/h)
		ACC: 31,          // m/s^2 thrust at low speed
		BRAKE: 52,        // m/s^2
		BOOST_V: 32,      // extra top speed while a boost pad is working (about 540 km/h)
		BOOST_A: 26,      // extra thrust while boosting
		BOOST_T: 1.35,    // seconds a pad works
		SLIP: 0.07,       // top speed gained right behind another ship (slipstream), share of VMAX
		STEER: 44,        // m/s^2 sideways push at full steer
		AIRB: 30,         // m/s^2 extra sideways push from one airbrake
		AIRB_DRAG: 7,     // m/s^2 slowing per airbrake at 100 m/s
		DRIFT: 0.4,       // share of the curve's push that ships have to steer against
		GRIP: 5.5,        // how fast sideways sliding dies away (1/s)
		GRAV: 0.3,        // share of gravity along the track felt by an anti-gravity ship
		WIDTH: 24,        // track width (m)
		SHIP_W: 2.6, SHIP_L: 5
	};
	H.SHIPS = [
		{ id: "comet", name: "Comet", body: 0x2f7cf6, trim: 0xe9f1ff, glow: 0x7fd8ff, acc: 1, vmax: 1, grip: 1, note: "Balanced" },
		{ id: "ember", name: "Ember", body: 0xe8590c, trim: 0x2b1d14, glow: 0xffb057, acc: 0.94, vmax: 1.035, grip: 0.92, note: "Fastest top speed, slides more" },
		{ id: "glacier", name: "Glacier", body: 0xe6f4f7, trim: 0x177e89, glow: 0x9ff5ff, acc: 0.97, vmax: 0.985, grip: 1.12, note: "Best grip in corners" },
		{ id: "hornet", name: "Hornet", body: 0xf2c418, trim: 0x1b1b1b, glow: 0xfff08a, acc: 1.12, vmax: 0.98, grip: 1, note: "Quickest off the line" },
		{ id: "nimbus", name: "Nimbus", body: 0x8b5cf6, trim: 0xf4ecff, glow: 0xd5b8ff, acc: 1.02, vmax: 1.005, grip: 0.98, note: "Light and lively" },
		{ id: "quill", name: "Quill", body: 0x16a34a, trim: 0xeafff0, glow: 0x9dffb8, acc: 0.98, vmax: 1.01, grip: 1.03, note: "Steady all-rounder" }
	];
	H.LEVELS = {
		easy: { name: "Easy", skill: 0.84, line: 0.55, corner: 0.8, pads: 0.3, band: 0.06 },
		normal: { name: "Normal", skill: 0.91, line: 0.75, corner: 0.88, pads: 0.6, band: 0.04 },
		hard: { name: "Hard", skill: 0.965, line: 0.9, corner: 0.95, pads: 0.85, band: 0.02 },
		ace: { name: "Ace", skill: 1.0, line: 1, corner: 1, pads: 1, band: 0 }
	};

	/* ---------- tracks ----------
	   pts: control points [x, z, y]; loops: {at: share of the base length, r: radius, w: sideways shift so the loop does not hit itself};
	   twists: corkscrews {a, b: shares of the final length, turns}; tunnels: [[a, b], ...]; pads: [[share, x in metres], ...]. */
	function figure8(ax, az, ay, n) {
		var out = [];
		for (var i = 0; i < n; i++) { var t = i / n * TAU; out.push([ax * Math.sin(t), az * Math.sin(2 * t), ay * Math.cos(t) + ay]); }
		return out;
	}
	function helixPts() {
		var o = [[-560, 30, 6], [-300, 0, 0], [-100, 0, 0], [100, 0, 0], [300, 0, 0], [520, 20, 2]];
		for (var k = 0; k <= 9; k++) {                       // 1.25 turns round (760, 300), climbing to 76 m
			var th = -Math.PI / 2 + k * Math.PI / 4;
			o.push([760 + 230 * Math.cos(th), 300 + 230 * Math.sin(th), 4 + 72 * k / 9]);
		}
		o.push([1010, 620, 70], [860, 840, 58], [560, 900, 46], [240, 820, 36], [-60, 720, 28], [-360, 640, 20], [-640, 560, 12], [-800, 380, 8], [-760, 160, 8]);
		return o;
	}
	H.TRACKS = [
		{ id: "mesa", name: "Sunset Mesa", short: "Mesa", theme: "sunset", laps: 3,
			desc: "Wide sweeping bends over a desert at dusk. The easy one: learn the airbrakes here.",
			pts: [[0, 0, 12], [380, 0, 12], [700, 40, 22], [860, 210, 40], [820, 430, 52], [640, 520, 42], [450, 470, 26], [290, 560, 20], [250, 760, 30], [40, 840, 42], [-210, 770, 32], [-370, 600, 20], [-400, 380, 14], [-320, 170, 12], [-190, 30, 12]],
			twists: [], tunnels: [[0.43, 0.52]], pads: [[0.05, 0], [0.31, -6], [0.6, 6], [0.82, 0]] },
		{ id: "orbit", name: "Orbit Ring", short: "Orbit", theme: "space", laps: 3,
			desc: "A ring track high above a blue planet, with a loop on the main straight and a corkscrew in the far bend.",
			pts: [[-400, 0, 0], [-150, 0, 0], [150, 0, 0], [400, 0, 0], [620, 80, 10], [720, 300, 30], [620, 520, 50], [400, 600, 55], [150, 600, 50], [-150, 600, 40], [-400, 600, 30], [-620, 520, 20], [-720, 300, 10], [-620, 80, 2]],
			loops: [{ at: 0.03, r: 44, w: 44 }], twists: [{ a: 0.5, b: 0.6, turns: 1 }], tunnels: [[0.22, 0.32]], pads: [[0.0, 0], [0.18, 5], [0.45, -5], [0.66, 0], [0.86, 5]] },
		{ id: "coil", name: "Neon Coil", short: "Coil", theme: "city", laps: 3,
			desc: "A figure eight over a city at night: over the crossing, through two glowing tunnels, and a corkscrew in each loop.",
			pts: figure8(700, 380, 24, 18), twists: [{ a: 0.12, b: 0.2, turns: 1 }, { a: 0.62, b: 0.7, turns: -1 }],
			tunnels: [[0.25, 0.38], [0.75, 0.88]], pads: [[0.02, 0], [0.24, -5], [0.5, 0], [0.74, 5], [0.95, 0]] },
		{ id: "aurora", name: "Aurora Spiral", short: "Aurora", theme: "aurora", laps: 3,
			desc: "The hard one, under the northern lights: a loop, a climbing spiral, a corkscrew on the long drop and a tight hairpin.",
			pts: helixPts(), loops: [{ at: 0.07, r: 42, w: 44 }], twists: [{ a: 0.66, b: 0.74, turns: 1 }], tunnels: [[0.2, 0.33]],
			pads: [[0.03, 0], [0.17, 0], [0.43, -5], [0.6, 5], [0.8, 0], [0.92, -5]] }
	];
	H.track = function (id) { for (var i = 0; i < H.TRACKS.length; i++) if (H.TRACKS[i].id === id) return H.TRACKS[i]; return H.TRACKS[0]; };

	// centripetal Catmull-Rom (alpha 0.5) for one segment, t in [0, 1]
	function crPoint(p0, p1, p2, p3, t) {
		function tj(ti, a, b) { return ti + Math.pow(Math.max(1e-6, len(sub(b, a))), 0.5); }
		var t0 = 0, t1 = tj(t0, p0, p1), t2 = tj(t1, p1, p2), t3 = tj(t2, p2, p3);
		var u = t1 + (t2 - t1) * t;
		function lerp(a, b, ta, tb) { var k = (u - ta) / (tb - ta); return add(mul(a, 1 - k), mul(b, k)); }
		var A1 = lerp(p0, p1, t0, t1), A2 = lerp(p1, p2, t1, t2), A3 = lerp(p2, p3, t2, t3);
		var B1 = lerp(A1, A2, t0, t2), B2 = lerp(A2, A3, t1, t3);
		return lerp(B1, B2, t1, t2);
	}
	function arcLen(pts) { var c = [0]; for (var i = 1; i < pts.length; i++) c.push(c[i - 1] + len(sub(pts[i], pts[i - 1]))); return c; }

	/* Build a track: returns typed arrays per sample. Cached per id. */
	var cache = {};
	H.build = function (def) {
		if (typeof def === "string") def = H.track(def);
		if (cache[def.id + (def.raw ? ":raw" : "")]) return cache[def.id + (def.raw ? ":raw" : "")];
		var cp = def.pts.map(function (p) { return [p[0], p[2], p[1]]; });   // to [x, y, z]
		var n = cp.length, dense = [], i, k;
		for (i = 0; i < n; i++) {
			var p0 = cp[(i - 1 + n) % n], p1 = cp[i], p2 = cp[(i + 1) % n], p3 = cp[(i + 2) % n], M = Math.max(16, Math.ceil(len(sub(p2, p1)) / 0.5));
			for (k = 0; k < M; k++) dense.push(crPoint(p0, p1, p2, p3, k / M));
		}
		dense.push(dense[0].slice());
		var cum = arcLen(dense), Lb = cum[cum.length - 1];
		// loops: smooth offsets in the frame of the base curve at the loop's start
		(def.loops || []).forEach(function (lp) {
			var sA = lp.at * Lb, D = lp.r * 2.6, j = 0;
			while (j < cum.length - 1 && cum[j] < sA) j++;
			var tb = norm(sub(dense[Math.min(j + 3, dense.length - 1)], dense[Math.max(0, j - 3)])); tb[1] = 0; tb = norm(tb);
			var ub = [0, 1, 0], rb = cross(tb, ub);
			for (var q = 0; q < dense.length; q++) {
				var s = cum[q] - sA; if (s < -Lb / 2) s += Lb; else if (s > Lb / 2) s -= Lb;
				var u = s / D; if (u <= 0 || u >= 4.2) continue;
				var off = [0, 0, 0];
				if (u < 1) {
					var ph = TAU * (u - 0.7 * Math.sin(TAU * u) / TAU);   // angle round the loop, eased in and out
					off = add(mul(tb, lp.r * Math.sin(ph)), mul(ub, lp.r * (1 - Math.cos(ph))));
				}
				var lat = u < 1 ? lp.w * smooth((u - 0.2) / 0.6) : lp.w * (1 - smooth((u - 1.8) / 2.4));   // shift sideways at the top, drift back slowly after
				dense[q] = add(add(dense[q], off), mul(rb, lat));
			}
		});
		var inLoop = new Uint8Array(dense.length);
		(def.loops || []).forEach(function (lp) {
			var sA = lp.at * Lb, D = lp.r * 2.6;
			for (var q = 0; q < dense.length; q++) { var u = (cum[q] - sA) / D; if (u > -0.3 && u < 1.1) inLoop[q] = 1; }
		});
		cum = arcLen(dense);
		var L = cum[cum.length - 1], N = Math.round(L / 2), ds = L / N;
		var Px = new Float64Array(N), Py = new Float64Array(N), Pz = new Float64Array(N), j2 = 0, loopS = new Float64Array(N);
		for (i = 0; i < N; i++) {
			var target = i * ds;
			while (j2 < cum.length - 2 && cum[j2 + 1] < target) j2++;
			var f = (target - cum[j2]) / ((cum[j2 + 1] - cum[j2]) || 1), a = dense[j2], b = dense[j2 + 1];
			loopS[i] = inLoop[j2];
			Px[i] = a[0] + (b[0] - a[0]) * f; Py[i] = a[1] + (b[1] - a[1]) * f; Pz[i] = a[2] + (b[2] - a[2]) * f;
		}
		function Pt(i) { i = (i % N + N) % N; return [Px[i], Py[i], Pz[i]]; }
		var Tn = [];
		for (i = 0; i < N; i++) Tn.push(norm(sub(Pt(i + 1), Pt(i - 1))));
		// inside loops: pull the frame towards the bend's own direction, so the whole loop presses ships into the track (a loop shifted
		// sideways is slightly twisted, and a plain transported frame would show that twist as an impossible sideways bend)
		var lw = new Float64Array(N);
		for (i = 0; i < N; i++) { var sw = 0; for (k = -25; k <= 25; k++) sw += loopS[(i + k + N) % N]; lw[i] = smooth(sw / 51 * 1.6); }
		// up: parallel transport, gently pulled towards world up where the track is not steep (loops keep the transported frame)
		var Un = new Array(N), U = norm(sub([0, 1, 0], mul(Tn[0], Tn[0][1])));
		for (var pass = 0; pass < 2; pass++) {
			for (i = 0; i < N; i++) {
				var T = Tn[i];
				U = norm(sub(U, mul(T, dot(U, T))));
				var wu = 1 - Math.abs(T[1]), uy = Math.max(0, U[1]); wu = wu * wu * wu * wu * uy * uy;   // never while upside down (top of a loop)
				var Uw = sub([0, 1, 0], mul(T, T[1]));
				if (len(Uw) > 1e-3) { Uw = norm(Uw); U = norm(add(U, mul(sub(Uw, U), 0.08 * wu))); U = norm(sub(U, mul(T, dot(U, T)))); }
				if (lw[i] > 0) {
					var dTl = sub(Tn[(i + 1) % N], Tn[(i - 1 + N) % N]);
					var kk = len(dTl) / (2 * ds), wk = clamp((kk - 1 / 400) * 150, 0, 1) * lw[i];
					if (wk > 0) { var Np = norm(sub(dTl, mul(T, dot(dTl, T)))); if (dot(Np, U) > -0.2) U = norm(add(U, mul(sub(Np, U), wk * 0.3))); U = norm(sub(U, mul(T, dot(U, T)))); }
				}
				Un[i] = U;
			}
		}
		// banking from horizontal curvature (left turn = roll the left edge down), smoothed; corkscrew twists on top
		var kh = new Float64Array(N), bank = new Float64Array(N);
		for (i = 0; i < N; i++) {   // yaw rate of the flattened direction; nothing inside loops / steep parts
			var a1 = Tn[(i - 1 + N) % N], a2 = Tn[(i + 1) % N];
			if (Math.abs(a1[1]) > 0.45 || Math.abs(a2[1]) > 0.45) { kh[i] = 0; continue; }
			var h1 = norm([a1[0], 0, a1[2]]), h2 = norm([a2[0], 0, a2[2]]);
			kh[i] = cross(h1, h2)[1] / (2 * ds);
		}
		var W2 = 55;
		for (i = 0; i < N; i++) {
			var sum = 0; for (k = -W2; k <= W2; k++) sum += kh[(i + k + N) % N];
			var flat = 1 - Math.abs(Tn[i][1]);
			bank[i] = -clamp(Math.atan(100 * 100 * (sum / (2 * W2 + 1)) / 9.8) * 0.7, -0.75, 0.75) * flat;
		}
		var b2 = new Float64Array(N);
		for (i = 0; i < N; i++) { var sb = 0; for (k = -25; k <= 25; k++) sb += bank[(i + k + N) % N]; b2[i] = sb / 51; }
		bank = b2;
		var roll = new Float64Array(N);
		for (i = 0; i < N; i++) {
			var sf = i / N, r = bank[i] * (1 - lw[i]);
			(def.twists || []).forEach(function (tw) { if (sf > tw.a && sf < tw.b) r += TAU * tw.turns * smoother((sf - tw.a) / (tw.b - tw.a)); });
			roll[i] = r;
		}
		var tr = { id: def.id, def: def, N: N, L: L, ds: ds, width: P.WIDTH,
			P: new Float64Array(N * 3), T: new Float64Array(N * 3), U: new Float64Array(N * 3), R: new Float64Array(N * 3),
			kR: new Float64Array(N), kU: new Float64Array(N), ty: new Float64Array(N), tunnel: new Uint8Array(N),
			line: new Float64Array(N), vlim: new Float64Array(N), pads: [] };
		for (i = 0; i < N; i++) {
			var Ti = Tn[i], Ui = rotAround(Un[i], Ti, roll[i]), Ri = norm(cross(Ti, Ui));
			Ui = norm(cross(Ri, Ti));
			tr.P[i * 3] = Px[i]; tr.P[i * 3 + 1] = Py[i]; tr.P[i * 3 + 2] = Pz[i];
			tr.T.set(Ti, i * 3); tr.U.set(Ui, i * 3); tr.R.set(Ri, i * 3); tr.ty[i] = Ti[1];
		}
		for (i = 0; i < N; i++) {
			var ip = (i + 1) % N, im = (i - 1 + N) % N;
			var dT = [(tr.T[ip * 3] - tr.T[im * 3]) / (2 * ds), (tr.T[ip * 3 + 1] - tr.T[im * 3 + 1]) / (2 * ds), (tr.T[ip * 3 + 2] - tr.T[im * 3 + 2]) / (2 * ds)];
			tr.kR[i] = dot(dT, [tr.R[i * 3], tr.R[i * 3 + 1], tr.R[i * 3 + 2]]);
			tr.kU[i] = dot(dT, [tr.U[i * 3], tr.U[i * 3 + 1], tr.U[i * 3 + 2]]);
		}
		(def.tunnels || []).forEach(function (tn) { for (var q = Math.floor(tn[0] * N); q < Math.floor(tn[1] * N); q++) tr.tunnel[(q + N) % N] = 1; });
		// racing line: inside of the coming bends (smoothed curvature, looked at a little ahead)
		var half = P.WIDTH / 2 - 3.2, sk = new Float64Array(N);
		for (i = 0; i < N; i++) { var su = 0; for (k = -35; k <= 35; k++) su += tr.kR[(i + k + N) % N]; sk[i] = su / 71; }
		for (i = 0; i < N; i++) tr.line[i] = clamp(sk[(i + 8) % N] * 140, -1, 1) * half;
		// the fastest speed the computer can hold through each sample (for its braking), then braking distance backwards
		var latMax = (P.STEER + P.AIRB) * 0.92;
		for (i = 0; i < N; i++) { var mk = 0; for (k = -6; k <= 6; k++) mk = Math.max(mk, Math.abs(tr.kR[(i + k + N) % N])); tr.vlim[i] = mk > 1e-5 ? Math.min(400, Math.sqrt(latMax / (P.DRIFT * mk))) : 400; }
		for (pass = 0; pass < 3; pass++) for (i = N - 1; i >= 0; i--) { var nx = tr.vlim[(i + 1) % N]; tr.vlim[i] = Math.min(tr.vlim[i], Math.sqrt(nx * nx + 2 * P.BRAKE * 0.7 * ds)); }
		(def.pads || []).forEach(function (pd) { tr.pads.push({ s: ((pd[0] % 1) + 1) % 1 * L + 30, x: pd[1], len: 12, w: 7 }); });
		tr.pads.forEach(function (pd) { pd.s = pd.s % L; });
		if (!def.raw) applyTables(tr);
		cache[def.id + (def.raw ? ":raw" : "")] = tr;
		return tr;
	};
	H.buildRaw = function (id) { var d = H.track(id), c = {}; for (var k in d) c[k] = d[k]; c.raw = true; return H.build(c); };

	/* frame at distance s (interpolated): fills out {P, T, U, R} arrays; returns sample index */
	H.frame = function (tr, s, out) {
		var N = tr.N, f = ((s % tr.L) + tr.L) % tr.L / tr.ds, i = Math.floor(f), j = (i + 1) % N; f -= i; i = i % N;
		out = out || {}; if (!out.P) { out.P = [0, 0, 0]; out.T = [0, 0, 0]; out.U = [0, 0, 0]; out.R = [0, 0, 0]; }
		for (var c = 0; c < 3; c++) {
			out.P[c] = tr.P[i * 3 + c] + (tr.P[j * 3 + c] - tr.P[i * 3 + c]) * f;
			out.T[c] = tr.T[i * 3 + c] + (tr.T[j * 3 + c] - tr.T[i * 3 + c]) * f;
			out.U[c] = tr.U[i * 3 + c] + (tr.U[j * 3 + c] - tr.U[i * 3 + c]) * f;
		}
		var T = norm(out.T), R = norm(cross(T, out.U)), U = cross(R, T);
		out.T = T; out.R = R; out.U = U; out.i = i; out.f = f;
		return out;
	};
	H.world = function (tr, s, x, h, fr) { fr = H.frame(tr, s, fr); return [fr.P[0] + fr.R[0] * x + fr.U[0] * h, fr.P[1] + fr.R[1] * x + fr.U[1] * h, fr.P[2] + fr.R[2] * x + fr.U[2] * h]; };
	function at(arr, tr, s) { var f = ((s % tr.L) + tr.L) % tr.L / tr.ds, i = Math.floor(f) % tr.N; f -= Math.floor(f); return arr[i] + (arr[(i + 1) % tr.N] - arr[i]) * f; }
	H.at = at;
	H.wrapD = function (tr, d) { d = d % tr.L; if (d > tr.L / 2) d -= tr.L; else if (d < -tr.L / 2) d += tr.L; return d; };

	/* ---------- ships and races ---------- */
	H.newShip = function (shipId, opt) {
		var sp = H.SHIPS[0]; for (var i = 0; i < H.SHIPS.length; i++) if (H.SHIPS[i].id === shipId) sp = H.SHIPS[i];
		opt = opt || {};
		return { spec: sp, name: opt.name || sp.name, ai: !!opt.ai, s: opt.s || 0, x: opt.x || 0, v: 0, vx: 0, steer: 0,
			lap: 0, lapStart: 0, laps: [], best: 0, done: false, finishT: 0, boost: 0, slip: 0, hit: 0, place: 0, bump: 0,
			inp: { th: 0, br: 0, st: 0, abL: 0, abR: 0 }, skill: opt.skill || 1, lvl: opt.lvl || null, laneBias: opt.laneBias || 0, lastPad: -1, aiT: 0 };
	};
	/* opt {track, ship, level, rivals (0-7), laps, mode: "race" | "trial", names} */
	H.newRace = function (opt) {
		var tr = H.build(opt.track || "mesa"), lvl = H.LEVELS[opt.level] || H.LEVELS.normal;
		var race = { tr: tr, mode: opt.mode || "race", laps: opt.laps || tr.def.laps, t: 0, phase: "count", count: opt.count == null ? 3 : opt.count, ships: [], lvl: lvl, finished: 0, events: [] };
		var n = opt.mode === "trial" ? 0 : (opt.rivals == null ? 5 : opt.rivals), others = H.SHIPS.filter(function (s) { return s.id !== opt.ship; });
		var grid = [];
		for (var g = 0; g <= n; g++) grid.push({ s: tr.L - 14 - g * 13, x: (g % 2 ? 5 : -5) });
		var me = H.newShip(opt.ship || "comet", { name: opt.name || "You", s: grid[n].s, x: grid[n].x });   // you start at the back
		if (opt.mode === "trial") { me.s = tr.L - 30; me.x = 0; }
		race.ships.push(me); race.me = me;
		for (var r = 0; r < n; r++) {
			var sp = others[r % others.length], sk = lvl.skill * (1 - 0.012 * (r % 3)) * (n > 5 && r >= 5 ? 0.98 : 1);
			race.ships.push(H.newShip(sp.id, { ai: true, s: grid[r].s, x: grid[r].x, skill: sk, lvl: lvl, laneBias: ((r * 37) % 7 - 3) * 0.6, name: sp.name }));
		}
		return race;
	};

	/* one fixed step. dt is seconds (the page uses 1/120). */
	H.step = function (race, dt) {
		var tr = race.tr, ships = race.ships, i, j;
		race.events.length = 0;
		if (race.phase === "count") {
			race.count -= dt;
			if (race.count <= 0) { race.phase = "go"; race.t = 0; race.events.push({ e: "go" }); }
			return race;
		}
		race.t += dt;
		for (i = 0; i < ships.length; i++) { var sh = ships[i]; if (sh.ai && !sh.done) aiDrive(race, sh, dt); }
		for (i = 0; i < ships.length; i++) stepShip(race, ships[i], dt);
		// ship to ship: push apart sideways; the one behind loses a little speed
		for (i = 0; i < ships.length; i++) for (j = i + 1; j < ships.length; j++) {
			var a = ships[i], b = ships[j], d = H.wrapD(tr, b.s - a.s), dx = b.x - a.x;
			if (Math.abs(d) < P.SHIP_L && Math.abs(dx) < P.SHIP_W) {
				var push = (P.SHIP_W - Math.abs(dx)) / 2 + 0.01, sg = dx >= 0 ? 1 : -1;
				a.x -= push * sg; b.x += push * sg;
				var rv = (b.vx - a.vx) * sg; if (rv < 0) { a.vx += rv * 0.5 * sg; b.vx -= rv * 0.5 * sg; }
				var back = d > 0 ? a : b, front = d > 0 ? b : a;
				if (back.v > front.v) { var ex = (back.v - front.v) * 0.35; back.v -= ex; front.v += ex * 0.6; }
				a.bump = b.bump = 0.25;
				if (a === race.me || b === race.me) race.events.push({ e: "bump", k: Math.min(1, Math.abs(rv) / 10 + 0.3) });
			}
		}
		// places
		var order = ships.slice().sort(function (p, q) {
			if (p.done && q.done) return p.finishT - q.finishT;
			if (p.done !== q.done) return p.done ? -1 : 1;
			return (q.lap * tr.L + q.s - (q.lap === 0 ? tr.L : 0)) - (p.lap * tr.L + p.s - (p.lap === 0 ? tr.L : 0));
		});
		for (i = 0; i < order.length; i++) order[i].place = i + 1;
		if (race.me.done && race.phase === "go") { race.phase = "done"; race.events.push({ e: "finish", place: race.me.place }); }
		return race;
	};
	H.progress = function (race, sh) { return sh.lap * race.tr.L + sh.s - (sh.lap === 0 ? race.tr.L : 0); };

	function stepShip(race, sh, dt) {
		var tr = race.tr, inp = sh.inp, sp = sh.spec;
		var kR = at(tr.kR, tr, sh.s), ty = at(tr.ty, tr, sh.s);
		var vmax = P.VMAX * sp.vmax * (sh.ai ? sh.skill : 1) * (1 + P.SLIP * sh.slip) + (sh.boost > 0 ? P.BOOST_V : 0);
		var a;
		if (sh.done) { inp = { th: 0, br: 0.3, st: -sh.x * 0.05, abL: 0, abR: 0 }; }
		if (inp.th > 0 && sh.v < vmax) a = P.ACC * sp.acc * inp.th * (1 - (sh.v / vmax) * (sh.v / vmax)) + (sh.boost > 0 ? P.BOOST_A : 0);
		else if (sh.v > vmax) a = -2.2 * (sh.v - vmax) - 1;
		else a = -0.07 * sh.v - 1.5;
		if (inp.br > 0) a -= P.BRAKE * inp.br;
		var ab = (inp.abL ? 1 : 0) + (inp.abR ? 1 : 0);
		a -= ab * P.AIRB_DRAG * Math.min(1.4, sh.v / 100);
		a -= 9.8 * ty * P.GRAV;
		sh.v = Math.max(0, sh.v + a * dt);
		sh.steer += (clamp(inp.st, -1, 1) - sh.steer) * Math.min(1, dt * 12);
		var sv = Math.min(1, sh.v / 25);
		var lat = sh.steer * P.STEER * sp.grip * sv + ((inp.abR ? 1 : 0) - (inp.abL ? 1 : 0)) * P.AIRB * sp.grip * Math.min(1, sh.v / 50) - sh.v * sh.v * kR * P.DRIFT;
		sh.vx += lat * dt;
		sh.vx -= sh.vx * Math.min(1, P.GRIP * sp.grip * dt);
		sh.x += sh.vx * dt;
		var rate = sh.v / Math.max(0.6, 1 - kR * sh.x), s0 = sh.s;
		sh.s += rate * dt;
		var lim = tr.width / 2 - P.SHIP_W / 2 - 0.2;
		sh.hit = 0;
		if (Math.abs(sh.x) > lim) {
			var sg = sh.x > 0 ? 1 : -1; sh.x = sg * lim;
			if (sh.vx * sg > 0) { var hv = Math.abs(sh.vx); sh.hit = hv; sh.vx = -sh.vx * 0.35; sh.v *= Math.max(0.72, 1 - hv * 0.012 - 0.01); if (sh === race.me) race.events.push({ e: "wall", k: Math.min(1, hv / 14) }); }
			else sh.v *= 1 - 0.25 * dt;   // scraping along
		}
		// boost pads
		for (var p = 0; p < tr.pads.length; p++) {
			var pd = tr.pads[p], d = H.wrapD(tr, sh.s - pd.s);
			if (d >= 0 && d <= pd.len && Math.abs(sh.x - pd.x) < pd.w / 2 + P.SHIP_W / 2 - 0.4 && sh.lastPad !== p) {
				sh.lastPad = p; sh.boost = P.BOOST_T; if (sh === race.me) race.events.push({ e: "boost" });
			}
		}
		if (sh.lastPad >= 0 && H.wrapD(tr, sh.s - tr.pads[sh.lastPad].s) > 40) sh.lastPad = -1;
		sh.boost = Math.max(0, sh.boost - dt);
		sh.bump = Math.max(0, sh.bump - dt);
		// slipstream: right behind another ship
		var drafting = false;
		for (var o = 0; o < race.ships.length; o++) {
			var q = race.ships[o]; if (q === sh) continue;
			var dd = H.wrapD(tr, q.s - sh.s); if (dd > 6 && dd < 45 && Math.abs(q.x - sh.x) < 3.5) { drafting = true; break; }
		}
		sh.slip = clamp(sh.slip + (drafting ? dt * 1.3 : -dt * 0.8), 0, 1);
		// laps
		if (sh.s >= tr.L) {
			sh.s -= tr.L;
			if (sh.lap > 0) {
				var lt = race.t - sh.lapStart - (sh.s / Math.max(1, rate));
				lt = Math.max(0, race.t - (sh.s / Math.max(1, rate)) - sh.lapStart);
				sh.laps.push(lt); if (!sh.best || lt < sh.best) sh.best = lt;
				if (sh === race.me) race.events.push({ e: "lap", t: lt, n: sh.lap });
			}
			sh.lap++;
			sh.lapStart = race.t - sh.s / Math.max(1, rate);
			if (race.mode === "race" && sh.lap > race.laps && !sh.done) { sh.done = true; sh.finishT = sh.lapStart; race.finished++; }
		} else if (sh.s < 0) { sh.s += tr.L; if (sh.lap > 0) sh.lap--; }
		void s0;
	}

	/* the computer pilot: follow the racing line (plus its own lane), brake for bends, take pads, steer round ships ahead */
	function aiDrive(race, sh, dt) {
		var tr = race.tr, lv = sh.lvl || race.lvl, inp = sh.inp;
		var look = sh.s + Math.max(25, sh.v * 0.55);
		var tx = at(tr.line, tr, look) * lv.line + sh.laneBias;
		// pads ahead in the next 160 m
		for (var p = 0; p < tr.pads.length; p++) {
			var d = H.wrapD(tr, tr.pads[p].s - sh.s);
			if (d > 10 && d < 160 && ((p * 13 + sh.spec.id.length * 7) % 100) / 100 < lv.pads) { tx = tr.pads[p].x; break; }
		}
		// a ship just ahead on the same line: pick a side
		for (var o = 0; o < race.ships.length; o++) {
			var q = race.ships[o]; if (q === sh) continue;
			var dd = H.wrapD(tr, q.s - sh.s);
			if (dd > 0 && dd < 30 && Math.abs(q.x - tx) < 3.2 && sh.v > q.v - 2) { tx = q.x + (q.x > 0 ? -4.2 : 4.2); break; }
		}
		var lim = tr.width / 2 - 2.4; tx = clamp(tx, -lim, lim);
		var kR = at(tr.kR, tr, sh.s), sp = sh.spec;
		var ff = (sh.v * sh.v * kR * P.DRIFT) / (P.STEER * sp.grip);
		var st = ff + (tx - sh.x) * 0.16 - sh.vx * 0.32;
		inp.abL = inp.abR = 0;
		if (st > 1.05) { inp.abR = 1; st -= P.AIRB / P.STEER; } else if (st < -1.05) { inp.abL = 1; st += P.AIRB / P.STEER; }
		inp.st = clamp(st, -1, 1);
		var vl = Math.min(at(tr.vlim, tr, sh.s + 6), at(tr.vlim, tr, sh.s + 30)) * lv.corner;
		// rubber band: a little faster when behind you, a little slower when far ahead (not on Ace)
		var gap = H.progress(race, race.me) - H.progress(race, sh), band = clamp(gap / 400, -1, 1) * lv.band;
		sh.skill = lv.skill * (1 + band) * (1 - 0.012 * ((sh.laneBias * 10 | 0) % 3 + 1) / 3);
		inp.th = sh.v < vl ? 1 : 0;
		inp.br = sh.v > vl + 6 ? clamp((sh.v - vl) / 20, 0, 1) : 0;
	}
	H.aiDrive = aiDrive;


	/* ---------- ranked runs (Time attack): the same physics everywhere ----------
	   The race step uses only + - * / sqrt, min / max / floor / %, which every JavaScript engine computes the same way (IEEE 754).
	   Building a track does not (sin, cos, pow differ in the last bit between browsers), so the numbers the physics reads (length,
	   sideways curvature, slope, pad positions) are stored below as whole numbers, made by tool_apps_src/hover-racer/make-tables.js,
	   and put into every built track. Inputs are recorded in steps of a quarter (steer) / a third (throttle, brake), so a run is
	   just (track, ship, a list of input changes by step) and the server can replay it exactly. */
	H.ID = "mes_hover";
	H.ATTACK = { laps: 3, count: 3 };
	H.TABLE_K = { L: 1e6, kR: 1e8, ty: 1e6, pad: 1e3 };
	var B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
	function b64enc(bytes) {
		var out = "", i;
		for (i = 0; i < bytes.length; i += 3) {
			var n = (bytes[i] << 16) | ((bytes[i + 1] || 0) << 8) | (bytes[i + 2] || 0);
			out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < bytes.length ? B64[(n >> 6) & 63] : "") + (i + 2 < bytes.length ? B64[n & 63] : "");
		}
		return out;
	}
	function b64dec(str) {
		var out = [], buf = 0, bits = 0;
		for (var i = 0; i < str.length; i++) {
			var v = B64.indexOf(str[i]); if (v < 0) return null;
			buf = (buf << 6) | v; bits += 6;
			if (bits >= 8) { bits -= 8; out.push((buf >> bits) & 255); buf &= (1 << bits) - 1; }
		}
		return out;
	}
	function vpush(out, n) { n = n < 0 ? -2 * n - 1 : 2 * n; do { var b = n % 128; n = Math.floor(n / 128); out.push(n ? b | 128 : b); } while (n); }
	function vread(st) {
		var n = 0, m = 1, b;
		do { if (st.i >= st.b.length) { st.bad = true; return 0; } b = st.b[st.i++]; n += (b & 127) * m; m *= 128; } while (b & 128 && m < 1e15);
		return n % 2 ? -(n + 1) / 2 : n / 2;
	}
	H.varints = { enc: function (list) { var o = []; list.forEach(function (n) { vpush(o, n); }); return b64enc(o); },
		dec: function (s) { var b = b64dec(String(s || "")); if (!b) return null; var st = { b: b, i: 0 }, o = []; while (st.i < b.length) { o.push(vread(st)); if (st.bad) return null; } return o; } };
	// one track's physics numbers as whole numbers, delta-coded
	H.tableOf = function (tr) {
		var K = H.TABLE_K, o = [tr.N, Math.round(tr.L * K.L), tr.pads.length], i, prev = 0, q;
		tr.pads.forEach(function (p) { o.push(Math.round(p.s * K.pad)); });
		for (i = 0; i < tr.N; i++) { q = Math.round(tr.kR[i] * K.kR); o.push(q - prev); prev = q; }
		prev = 0; for (i = 0; i < tr.N; i++) { q = Math.round(tr.ty[i] * K.ty); o.push(q - prev); prev = q; }
		return H.varints.enc(o);
	};
	function applyTables(tr) {
		var str = H.TABLES && H.TABLES[tr.id]; tr.fixed = false;
		if (!str) return;
		var v = H.varints.dec(str), K = H.TABLE_K;
		if (!v || v[0] !== tr.N) return;   // the track was changed after the table was made: run make-tables.js
		var j = 3, i, acc = 0;
		tr.L = v[1] / K.L; tr.ds = tr.L / tr.N;
		for (i = 0; i < v[2]; i++) if (tr.pads[i]) tr.pads[i].s = v[j++] / K.pad;
		for (i = 0; i < tr.N; i++) { acc += v[j++]; tr.kR[i] = acc / K.kR; }
		acc = 0; for (i = 0; i < tr.N; i++) { acc += v[j++]; tr.ty[i] = acc / K.ty; }
		tr.fixed = j === v.length;
	}
	// inputs: steer in quarters, throttle and brake in thirds, airbrakes on / off
	H.inpCode = function (inp) {
		var st = Math.max(-4, Math.min(4, Math.round((+inp.st || 0) * 4))) + 4, th = Math.max(0, Math.min(3, Math.round((+inp.th || 0) * 3))), br = Math.max(0, Math.min(3, Math.round((+inp.br || 0) * 3)));
		return st | th << 4 | br << 6 | (inp.abL ? 256 : 0) | (inp.abR ? 512 : 0);
	};
	H.inpOf = function (c, out) {
		out = out || {}; out.st = ((c & 15) - 4) / 4; out.th = ((c >> 4) & 3) / 3; out.br = ((c >> 6) & 3) / 3; out.abL = c & 256 ? 1 : 0; out.abR = c & 512 ? 1 : 0;
		return out;
	};
	H.newAttack = function (track, ship) { return H.newRace({ track: track, ship: ship, mode: "race", rivals: 0, laps: H.ATTACK.laps, count: H.ATTACK.count }); };
	H.MAX_STEPS = 120 * 60 * 15;   // 15 minutes
	H.MAX_IN = 7800;              // characters of encoded inputs (a Hive custom_json is at most 8,192 bytes)
	// replay a run: changes = [[step, code], ...] in step order; returns {done, n (steps up to the finish), t, bl}
	H.runAttack = function (track, ship, changes, maxSteps) {
		var race = H.newAttack(track, ship), me = race.me, ci = 0, code = 4, lim = Math.min(maxSteps || H.MAX_STEPS, H.MAX_STEPS);
		for (var n = 0; n < lim; n++) {
			while (ci < changes.length && changes[ci][0] <= n) code = changes[ci++][1];
			H.inpOf(code, me.inp);
			H.step(race, 1 / 120);
			if (me.done) return { done: true, n: n + 1, t: me.finishT, bl: me.best, laps: me.laps.slice(), race: race };
		}
		return { done: false, n: lim, race: race };
	};
	H.encRun = function (changes) { var o = [], last = 0; changes.forEach(function (c) { o.push(c[0] - last, c[1]); last = c[0]; }); return H.varints.enc(o); };
	H.decRun = function (s) {
		var v = H.varints.dec(s); if (!v || v.length % 2) return null;
		var out = [], step = 0;
		for (var i = 0; i < v.length; i += 2) { if (v[i] < 0 || v[i + 1] < 0 || v[i + 1] > 1023 || (v[i + 1] & 15) > 8) return null; step += v[i]; out.push([step, v[i + 1]]); }
		return out;
	};
	H.record = function (track, ship, changes, res) {
		var r = { v: 1, tr: track, sh: ship, n: res.n, t: Math.round(res.t * 1000), bl: Math.round(res.bl * 1000), in: H.encRun(changes.filter(function (c) { return c[0] < res.n; })) };
		return r.in.length > H.MAX_IN ? null : r;
	};
	H.json = function (rec) { return JSON.stringify({ v: rec.v, tr: rec.tr, sh: rec.sh, n: rec.n, t: rec.t, bl: rec.bl, in: rec.in }); };
	H.verify = function (rec) {
		if (!rec || typeof rec !== "object" || rec.v !== 1) return { ok: false, why: "Not a Hover Racer run." };
		if (!H.TRACKS.some(function (d) { return d.id === rec.tr; })) return { ok: false, why: "Unknown track." };
		if (!H.SHIPS.some(function (s) { return s.id === rec.sh; })) return { ok: false, why: "Unknown ship." };
		if (typeof rec.in !== "string" || rec.in.length > H.MAX_IN) return { ok: false, why: "Inputs missing or too long." };
		if (!(rec.n > 0 && rec.n <= H.MAX_STEPS && rec.n % 1 === 0) || !(rec.t > 0) || !(rec.bl > 0)) return { ok: false, why: "Bad numbers." };
		var tr = H.build(rec.tr);
		if (!tr.fixed) return { ok: false, why: "This track can not be ranked right now." };
		var ch = H.decRun(rec.in); if (!ch) return { ok: false, why: "The inputs could not be read." };
		for (var i = 0; i < ch.length; i++) if (ch[i][0] >= rec.n || (i && ch[i][0] === ch[i - 1][0])) return { ok: false, why: "The inputs are out of order." };
		var res = H.runAttack(rec.tr, rec.sh, ch, rec.n);
		if (!res.done || res.n !== rec.n) return { ok: false, why: "The replay did not finish the race at the saved moment." };
		if (Math.round(res.t * 1000) !== rec.t || Math.round(res.bl * 1000) !== rec.bl) return { ok: false, why: "The replay gave a different time (" + H.fmt(res.t) + ")." };
		return { ok: true, t: rec.t, bl: rec.bl, board: rec.tr };
	};
	H.parseHistory = function (entries, acct) {
		var out = [];
		(entries || []).forEach(function (e) {
			var x = e && e[1] || {}, op = x.op;
			if (!op || op[0] !== "custom_json" || !op[1] || op[1].id !== H.ID) return;
			var auths = op[1].required_posting_auths || [];
			if (auths.length !== 1 || auths[0] !== acct || (op[1].required_auths || []).length) return;
			var j; try { j = typeof op[1].json === "string" ? JSON.parse(op[1].json) : op[1].json; } catch (er) { return; }
			if (!j || typeof j !== "object") return;
			out.push({ trx: x.trx_id || "", block: x.block || 0, ts: Date.parse(String(x.timestamp || "") + (/Z$/.test(x.timestamp || "") ? "" : "Z")) || 0, acct: acct, rec: j });
		});
		return out;
	};
	/* TABLES:BEGIN (made by tool_apps_src/hover-racer/make-tables.js: never edit by hand) */
	H.TABLES = {
		mesa: "2hvGyo61GgjIphnI6YkBuqqHAs7F5gLbxwHa-QfcyQKXFZcTwxeJFqsR5xTrEsUQrxLJEK8QmxDvDpEOmw-1DacO-QzdCuEOmwvVCZsOtQrBB50MuwyTCJUHjwr1CoUJlQjfBusGmwnrCKcHkQf7BucG0wa_BqsGmQaHBvUF4wXRBcEFrwWfBY8F_wTvBOEEzwTDBLMEowSXBIcE-QOfA-MC5wOzBOEDpwObA4UD5wHhAfsD6wPNAsECkwF3qQPDA50CpwE97wGpA8cCew3LAZEDpQIZHJ0C9QKbATwf3wKnAjBe9wHBAi16RaUCoQGaAXD_Ad0BjAHGAXXNASjmAVylAU_oAZACOW9irgL-AUEZvAHUApQCByzIAeICggNqRuYBiAKSA6wDtgGeAaoCzALWAqYD3gPgAo4C4gKgA64DuAPCA8wD1gPeA_oDmAT4A9YD9gOeBKgEtATABMwE4AScBaQF3gToBJwFqgW4BcYF1gXkBYwHxgfLrAGflAXbmganrgKQHvAqkiisJpwjmiKqJ5wogCXiIcQgzCScJswjvh-wH9gkqCTgH9AeriGAI7YglB7SH94hkiDwHe4eyCCwH-Idvh62H8Ye4B2YHqwe8h3qHeIdpB3EHfgdjB2mHLIdhh6eHKobsB2KHrAbtBqSHYYe5hrAGa4c9B34GtIYwBrSHagc6heaGIocnh2yGegWuhi4G9Ac1BiCFuoXghmOHKIcqBaoFrwZ4Bm-GoQdrByMGPgYxBv2G6wc5hygHeAdqB-YIMAeph6KIJgh7iHIIqQjhiToJNIlvCaqJ5oowCrQLKQrqiquLJoupi-yMMQx-jWsOs41kDGMNcQ6xkO2QuQ06DbASohMwjaYPuRRmEWcP-BQ8kriRaxU0kisT7JX6kziVZJT8lTAWPRW1lriWNBctlqsXtBf_FvUZZJYjkCr_QLNvAfVswW7nAHRF4Ud2x-vG7cYmxfhE_ML_Q77GoEYzRCxBbsDyxaNF6MHwAGdB8sUgwuKBl2FEpMHpgqfAbkP1gKiDokH3Qn2DYAMzQrEA94UcssE4BKiEpUFkgnwGuYGHNwYthqQAfwK7iDsE5gF1BaqJLAS3gnWHOwnlBjoDvIatCvKJ8gUuhi4JZAwrC7cHPIfgivGLKYzojeILrwq7DG6NqY4ljqMPIg-jECYQqhEwkbiSIhLuE3uT65S9FTGV6JasmKqbZZnylu8Yspy8IQBnn2oZJh-mJoBgHz8gQGwogG4iAHImAG8qgHemQGcqQGarAGusgGQrgHER4uQAavlAbPIAbnvAa_lAc2rAb2mAf3CAZG3AYOcAZOVAcOOAZeIAYuCAZ980XahcYtsj2exYuddt1n5T6dDkUnlVfNNyzyfLek1nUr1Oc0egSv1QbEjixK3OLMoywvbKtEhjwj7JekXb-UjlRBEqRqdBscHhwyYB8sP0wGSDZkL9gfWBb4CqBaBA-wMiCD1Ab4UviGIBuwe2iS6CqomxDDQDuIlyj7MIJIbkD_8Rqoo6imUQI5Qjk-kO_JBmlK8VoJb9F-EZbRqhHD4dY58zIIBsokBxJABhJgB8p8B9LQB_skBsL0BprIBjuoBloICvNwB2oMC5KACmKEClscC3oED4LwClB2RswG79gHviALZ0QGHvAG14wHR4gH_wwHJuQHTrQGjpQHFrQHnrgH1oAHblgGzkQGZjAGPhwGVggGtfdV47W2RZrdt_27dZdtfh1zJVNFF5UmXXc1Ww0StM5s4z1GVS78nmSTdR5FE2xzbHstAnTHbEvUl5zfTFtkLxTL5It8E4RyLJrkH5QbLJIEP9gbLFa8YhAeKBfsVkwiqEcoD7wzwAYYXgg-BA7IEqBauHoYVhAvME9Qcnh_YI_opqCiiI4gp3jCONNA3pjuSP5RDsk_eVahMsk_yWs5nypUBxrwMiuIewpoa2OMF26IDqdoD58ID05YDx6YDm-YD69oD17MDnawDj6MD1ZEDxYYDoYoDyf0C0eQCk9MC78QC77gCmacCnZwC-6EC15wCj48CmYgCy4ICv_sBi-sBtewBs4IC0fwB0ecB590Bp-kB1_oBs-4Bhd4BzekBqfgB6-oBu-IBg_IBs_IBq-cB5eoBz_AB8esB6-kBo-wBr-sB6-sB2ekBl-UB6esBq-0B3d8B8eABt-0Bp-cBt9gBh9sBrewB2eoBu9UBzdYBr-IB-esBl_QB7-sB2egB4fQBnf8Bs4YCsY4CjZcCxaACy6oCk7UCk8ACjcwC69kC4-gCg4kD8aEDz5ED440D1asD3-ID5-QDzZ8Do9EDtYAE758Dr8UD6egD7_oCzfABxtwM2pQegooVgN8E5JABjJIB7n_GdOJunmn4Y_JehlqyVfpQ2EzOSNRE9ECgPeI58CyuKM43xjbkKqQnuhfsE4AriCr-F8QI-Au-IsgdM-cD-hicGYsI0QyIEcIRuRGXFJIM9gfHGskYmgTTAYUioyCpBK0IpyenK90RiRDbItEy4S_fGo8g1y6tNvU-wze_LoM3xUDvQ6lH70rDTqVSlVaXWqVew2L1ZrVriXDpdN955X79gwHBjAGrogGJpAHbiwG5kgH_xQLByBGTsSL97RW3aubQBKz1BMDyBMqGBdr6BNrKBNKRBZ7sBP6XBOi4BPS9BKaNBIrnA6bPA5K3A9aeA_SFA5LtApzUAta7AralAsCTAqiFApr4AfLeAZzaAbD1AZDvAbzHAZjGAabsAfbbAaDDAfjiAZzdAdDMAeDkAZbdAbbUAfLhAfbaAazdAaLeAb7aAcreAfjbAYLdAcLdAdraAf7cAbLbAfTaAYDdAa7XAYrbAc7XAYDZAZbfAdrNAdzXAazaAajLAezaAcjSAd7GAdjfAb7bAa7EAfreAcL6AYLrAerqAaCGAvydApq5AsTGAqzDAp7aAs77As6TA9KsA9bFA8DeA9iKBJ6nBKyaBPiiBJzCBPiIBbahBajNBMiKBdDPBerzBPqVBeaVBcL0BNDzBNqfBOSYAvOvD7fzIe-CF529BZXwAZnyAdHfAfHlAZ_UAffYAa_IAd_LAa-8AY2jAdPKAdOmAYeGAZGwAfuqAeuHAeF6_YIB7Y4B9YIBq3WdcZ1tsWnZZY9i0V6fW_tX4VTVUdNO30vzSPM7zTj1SZFIjzzFNq8pmS2vQL87qSLdHPUz_Ti_GoUU1zLtK6kP0xu1LcUTvwvTK98VyQLvJZEVarEftRHGA4sbpQ2UB-kXnQmKC68U5QXsDtEPtQP2Eb0I0wLqE6QChQSEFPYR2wPGDewe5grwA_YZuiP4EcoMshjwJ4gqpBjSGZYmpinmK-Aw_jSMMvYwnjf0PKBA5EOeT76LAozJA5r8AcEN31Ppce9crUbLXfth9U6HQaFGl1TjTZFDlUGlP5M55TerP7U91zbfNJcz0TGVMNkupS33K8sqpSmDKKMm5yHRIfsm1SXRIdMg1R_fHucdvRalFY0h4SDZGd0YvROxD7sXpx2bGKsTmQujDMEa_Rj_D8kH4QjbF5kW2wq5BIcK9RSbEdUE1wHbDYkSrQokeeMPqQ7nAsACyQPlDPEIJsAE0wLRCZsFSKwG6gOlBpUE5gGiA7AI6gb1ARuQBdwFqAa-B_YKjAreBKAGhAraCrILkAzsDM4Nrg6UD_oP5BDSEcAStBOqFKQVmhisHIwaxBWGGNwbuCCaJ5Ii3CrEaYB8hCeTFosanRm1GM0X5xaFFqMVxRTlE4sTsRLXEYMRqxDZD4UPvQ2_CckKwxCZD7UL6QqjCtsJwQeDA98Fgw37Cs0GiwbLBY4B3AGVCusJmwPXAinsBMoBqQf9BBJOlAaQCMUBjwS2AbYD3gTaCrYJjwEgoAbgBq4Hvg3QDeICvAPaCZoK3AqgC4IP6BDcCsQIugy6DoIPyg-UEN4QrBH2EcYSuBOoFYwV9hKSFKoWgBfYF7AYihnmGbIb0h2MHaobyBy4HqAfiiD0IOAh0CLuJawsmCnQH6ginCjYL4Y27Cr4IcYuoHTeoQGEQdsjzTTbM-ky9zHxLOsr4zPTM40uxyzXK-kq-SmNKaMotSfLJuMl-ySTJK8jySLlIYMhoSDDH-UeiR6rHakcuRifGOUd-xylGdEY_xetF98WjxbHFP0PoRHHGIkXzxKFEr8R9xCXDL0KrxKXFLkP4w2fDZsM7Qa_B90Q0w-jCuUJpQm3Bq0D3QfHDM8Jtwb9Bb8FgQQn_wGNCL0G0wKVAtkBmQFbG4oCpAMFkQGuAeICpAPoA6wE8gS2BYAGxgaQB9wHqAj2CMYJlgroCr4Lkgz-DbARnhDiZbreAqCaA5SIAfUq3y_xLIkqsS3JMJ8t_ymNKZ0orSe_JtUl6SSDJJsjuSLVIfMglSC5H9segx6pHdEcxRu3GL8Y0RzfG-kYmRjPF4MXuxbzFaMU4xClEs0X-xW5Eu0RpRHfEJ8MqwvfEoMTxw7XDZkN5wuFCMEJ4Q-tDscKkQrdCccHkwWvCJUM9wm3B4kH2QarBt0D3wKNB5MIsQWlBPsD0QOlA_0C0QKnAv8B0wFJKdkBtwETKExwkgG0AogD0AG4AcICggO4A-oDogTYBPAF-AmqCfYC7APUB5QOkxWh2AGr1QK5oAHiC-AehBz8GqQc6BzyHIQd9h3SIMIf7BrOG5geuB7MH6IjjiL2G_YcviDyIKQk4CbKIZoeviHyI7wkkiqIK-Qh-iHKJ7wokin-Ld4vkCjgJtArsi2YLoAvujCKNcQ05i2wL440hjX-Nfo29jf0OPQ5-Dr6O_48gj6MP5JAnEGkQrBDukTERc5G2kfiSOxJ9Er6S4BNgk6AT9ZR9FmiWLRLkE24VJZVyFnWZOJeoEu6Tt5Y0mr-atpIikj-ogHomwLs1gH4E7kf9xWPRdVJySqBQbtf8UOJRMNw8VatSbF872ehUZ1_n3fnXJl56YQBt2mPbImKAZV_jWnzd72IAe1_j23pb6WEAbmBAat1lXH5bL1y-3fRcqVt7Wuzavlov2eDZs1klWPfYbFggV_XXbNckVvzWdtYx1e5Vq9Vr1KrUc1UiVT9UItPy03hTu1P003TS4dMlUyZS9dKvUm3SYlK8UaRSLtJt0S3RrFFkUWxRs1B60KPQu9A30DxPoU_3zyXPb06-KkCccsCrQOdA5EDgQPzAucC2QLLAsECtQKpAp8CkwKJAv8B9wHrAeMB2QHTAckBvwG5AbEBqQGhAZsBkwGLAYUBf3lxa2VfWVNPR0M9OTEvJyUdGxUPCwcDAgQKEBIWHCAiKCwwNDg6QERGTFBSWFpeYmZqbnB2eHyAAYQBiAGKAZABlAGWAZgBoAGiAaQBqgGsAbIBtAG4AbwBwAHGAcgBygHQAdQB2AHcAd4B5AHqAeoB8AH0AfoB_AGCAoQCjAKOApIClgKcAqICpAKoAq4CtAK4ArwCwgLGAswC0gLWAtoC4ALoAuwC8gL2AvoCggOKA5ADkgOaA6ADqAOsA7QDvAPCA8gD0APWA9wD5gPsA_QD_AOEBIwElgScBKYErgS2BMAEygTSBN4E5gTyBPwEhgWQBZwFpgWyBb4FygXWBeYF8gWaBYwD3AHYAdgB2gHcAd4B4AHiAeQB5AHmAeoB6gHsAe4B8AHyAfYB9gH2AfwB_AGAAv4BhAKGAogCiAKKApACkgKQApYCmAKaApwCoAKiAqQCpgKqAq4CsAKwArYCuAK6ArwCwgLGAsYCyALOAtIC0gLWAtoC4ALgAuQC6ALuAvAC8gL2AvwCgAOCA4YDigOSA5IDmAOaA6IDpgOqA6wDsgO2A74DwgPGA8oD0APWA9oD4gPmA-oD8AP2A_wDggSIBI4ElASaBKIEqASuBLQEugTCBMgE0ATWBN4E5ATsBPQE-gSEBYwFkgWaBaIFqgWyBbwFwgXMBdYF3AXkBe4F9AWCBooGkAaWBqYGrgayBrwGygbOBtYG5AboBvIG_AaAB44HlAeaB6QHqgeyB7gHwAfEB8wH0gfUB9wH3gfkB-YH5gf0B94I0AnaCcIJpgmMCfAI2Ai-CKgIkgiCCOgH0ge8B6gHmgeIB_AG3gbOBsIGrgaaBooGggbuBdwF0AXEBbIFogWaBYwF_ATsBOYE2ATGBL4EtASkBJYEkASCBPQD6gPiA9IDxgPAA7IDpAOcA5IDhgP4AvAC5ALYAswCwgK4AqwCngKUAogC_gHuAeQB2AHMAb4BsgGiAZgBiAF8bF5OQDAgDgERJTdLXXOHAZ0BtQHLAeMB_QGXArECzwLrAokDqQPJA-0DjwSzBNsEgwWrBdcFhwaxBucGmQfNB4UIvwi_CO0EZylPc5UBswHRAe8BhQKdArUCyQLdAvECgQOTA6MDswPBA88D2wPpA_UDgwSPBJsEpQSvBLsExwTTBNkE5QTzBPsEgQWTBZ0FnwWxBb0FwQXRBd8F4QX1BYEGhQaZBqMGrQa_BscG1wbpBu0GhQeTB50HtQe_B9MH5wfvB40InwipCMcI2wjrCIkJnwmvCdUJ6wn9CaMKwwrZCvUKoQvFC90LgwyrDN0Mgw2pDdcNhw65Du8OpQ_fD50Q2RCdEeERqRL1EsUTlxTtFNMVvRaZF_kXhxn_Ge0ahxyPHakezx-lIOsf_R6ZHpkdpRzRG-8a-RmZGb8Y5ReTF8MW6xWXFc0UgxS7E_cStRLzEbUR-RDDEIsQ0w-dD-cOuQ6HDt0Ntw2JDdkMsQyLDO8LyQubC_kK4wrDCpkK-wnnCcsJowmPCfkI2wi9CK8IlQj1B-cH0we3B6EHkwf9BuMG1wbFBq0GmQaPBvsF5QXVBckFtQWjBZMFhQX1BOEE0wTDBLUEpQSTBIEE8wPjA9MDxQOxA6EDjwP9Au0C2QLHArMCnwKLAvUB3wHHAa8BlwGJAacG-w7vEecQ1Q_FDsUNzwzVC90K7wmLCasI0Qf_BrEG5wWhBeUEqQT1A8EDlwPrAsMCoQL_Ad8BxQGrAZMBfWdVQzUjFwkEDhgkLjhASlRaZG50gAGIAZABmgGkAbABuAHGAdIB4AHsAfoBjgKeAq4CxALYAvACjAOmA8ID4gOEBKoE1ASABbAF5AWaBtoGmgfgB64IhAneCboKnAuMDIgNgg72Do4QoBGiEtAT7hT-FewW9BGQC8IJvAmuCaQJnAmUCYwJiAn-CPoI9AjwCOoI5gjgCN4I2gjYCNYI2AjYCNII0gjQCNII2AjcCNYI2AjcCOYI6AjmCOoI-gj-CPwIggmUCZwJmgmiCbgJwAnACc4J5AnuCfAJggqYCqgKrAq-CtoK7Ar2CogLoAu-C9IL4Av6C5QMsgzSDOwMhA2kDcQN5g2KDq4O1A78DqQPzg_6D6gQ2BCIEboR8BGmEtwSlhPWE54U3hSSFdgVyBbYGfQcgB2CHIIb9Bn0GNwX5BbgFcwU2hPsEvIRgBGcEL4P5A6QDr4N9AysDOwLrAv0CrwKigraCbgJjgneCLoIpAiGCNwHyge0B5QHhAfyBtgGzga6BqoGoAaOBogG-AXwBeYF3AXWBcwFyAXABboFuAWuBa4FpgWmBaIFmgWeBZYFkgWUBYwFigWKBYIF_AT6BPYE7ATkBNoE0gTGBLgEpgSSBPwD4gPGA6ID-gLQApoC4AGgAVQAW8MBtwKzA7sE0QXtBpkIyQn9CpsLZ4ILyAzgC-4KjAqqCcwI9AecB9AG_gW4BfQErATwA7YD-ALCAowC3AGsAXxQJgMpT3OXAbkB2QH5AZkCtwLTAu8CiQOpA8ED2wPzA4sEowS_BNcE6QT_BJ0FswXFBdkF9QWNBpsGswbPBuEG8waRB6cHsQfVB-sH9weZCLEIvQjfCPkIhQmrCcUJ0Qn3CZUKoQrLCucK9wqhC8UL0wv9C6MMuwzdDI0Nqw3HDfkNpw7DDusOoQ_VD_kPoxDZEJcR0RH7EbUS8RKxE_MTuxSFFckVkRbjFrUXjRjnGMMZ3Rn5GI0Y1xeJF7EW-xW_Fe8UrRTzE8MTgxPDEosS1xGjEfEQwxCVEN8PsQ-FD9kOrw6FDt8NtQ2PDekMxQyfDP8L2wu9C5sL9wrZCrsKmwr9CeEJxQmtCZMJ8QjXCL8IowiPCPkH2wfDB6sHlQeDB-sG0Qa7BqcGlQaBBuUF0wXBBa8FmQWDBe8E3wTNBLcEowSRBIME7wPZA8cDtQOnA5ED_wLtAtsCywK3AqUCkwKBAu8B3QHLAbcBpQGTAX9tW0U1Hw0IGjBEWm6EAZwBsAHIAd4B9gGOAqgCwALaAvQCjgOqA8YD5AOCBKAEvgTcBP4EogXIBeoF6gQNmwS5BKcEmwSLBPsD7wPfA9MDxQO5A6kDnwORA4UD-QLtAuEC1QLJAr8CtQKnAp0CkQKJAvsB8wHnAd8B0wHJAb8BtQGrAaEBmQGPAYMBe29nX1NLQTcvJRsRBwAKFBwoMDpETlhibHaAAYoBlAGgAaoBtAHAAcoB1AHgAewB9gGCAo4CmgKmArICwALKAtgC5gLyAoADjAOcA6gDuAPGA9YD5AP0A4QElASkBLQExgTYBOgE_ASMBaIFtAXKBd4F8AWGBpoGtAbMBuAG9gaOB_AGrAaMBoQG_AXyBeoF4AXaBdAFxAW-BbQFqgWiBZoFkgWKBYAF-ATwBOgE4ATWBNAEyATABLgEsASqBKIEmgSSBIwEhgT-A_YD8APoA-ID3APUA84DyAPAA74DtAOwA6gDogOcA5YDkAOMA4YDgAP6AvQC7gLqAuIC4ALaAtQC0ALIAsQCwAK6ArYCsgKqAqYCogKcApgClAKOAooChgKAAvoB-AHyAewB6gHkAeAB2gHYAdABzgHIAcQBwAG6AbYBsgGsAagBpAGeAZoBlgGQAYwBhgGCAXx4dG68AagDwgTABLYErASkBJ4EkgSKBIAE-gPwA-oD4APYA9IDygPCA7oDtAOsA6YDngOYA5ADigOEA_4C9gLyAuoC5gLeAtgC0gLOAsgCwAK8ArgCsgKuAqYCogKcApgCkgKOAooChgKAAvoB9gHyAewB6AHmAeAB2gHWAdQBzgHIAcYBwgG-AboBtAGwAa4BqAGkAaIBnAGYAZQBkgGMAYgBhAGAAXx4dHBsaGRgXFZUTkpIQD46NDAsJiIcGBQOCAQBBQ0SxgHmAvIC6gLkAtoC1ALMAsQCvgK4ArACrAKkAp4ClgKSAooChgKAAvoB8gHuAegB4gHeAdgB1AHMAcgBwgG8AboBsgGuAagBpAGeAZgBlAGQAYoBhAGAAXp2cGxmYlpYUExGQjw2MCwmIBoUDgoCAQkPFRshKS81O0NLUVdfZ211fYUBiwGVAZsBowGrAbMBuwHDAcsBnwE3AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
		orbit: "sB2e56KCHArg1AOMpVbOndIB2NCyApi4jgOKvg7InAmQ8AKVJOEkqSW1I7Mg_yXfLckroyibJLsc0RK1C4cOhQ_TCdsG6QblB58JuQf1CvEWiRqjGYcd6SC7JPUnkSvRLPMtpTODOO03szedON04gzmROZE5_zjhOMU4pziLOOk3zTetN4N-i-YCp9ED6-MB1TrRPbU7zTizNqsw3SbfHOMTuQzxBRGuA4oDrAOGBYYEkgTyA74D5ucEgsYQxNwPzZoC2_8MscAKu9wGz6UEu98C_eYBk40BuSSwEKgd_hC0KaZS-E--R7ZF2j3MP_hHqEXUP6Y9-Dv2OuA9oEfaQ-I35Db8N6g5xDrYO_ZL4mLAUKI1-DbUO6I-sFS8hQHYaPgowCnGMdJsvJIB-kDYBIIMsFOcggGOIZ0s0yGKPKpUsSajWptHkwHYIc053XPVYc9SqSH_C-tNrXCLYKdTj03RSJEmpSXhUKVVp0mBQ4U_hzzjOYE42yrzKac7uT7POaM3rTb9NYc2uTb7OtE-rT7ZPaU_mVGHXsVP30flWpOIAal7tU7ppQHVuwGxXq6kA8qDD5LCEtj7AunYCInZBpmzBOOAA7WIAuGqAYl2s1C9M-UllR7FGdUX6RfjGIEa0xzxHO0Y1xXCA6O9AfHyA6P_Au1qtyjpKb0plyyNLaUmzyKvJJskhyb4VNqkBOaUBpDuAvYUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACHogP_6Avf7w2tmwWKMJ5FmEWSRYZF-ETmRNBEsEXkRdZBgEHOSOxIzESARNJDnkPsQrpCzj3sO7RE8EaAQppA6D-APOg4mj-ARNw_oDzgOKo1gjvsQKw96DmuNPI0lEDyP6Y6oja6Nu4_6kC-PNQ4xjmMQqRCgj6yPMA-9EO8Q-JAxkDqQqxFzES6Q-5DkEXSRYhFgkXsRe5F6ETCRNZEjEa-RrZDqkKWQ4RDtkSERbZBqD-0QOxAxkCmQMBCzkLWPYI9nj-0P7Y_vj_KP-I__j-gQMpA-kCwQexBrEL0Qr5DhkS-RORE_ESURaxFwEXSRa5H3kykR9WgAZGRBIfBA-9A1l78YrRpqG-aaqRgqGPgaLRspHLEbKZixmXSasnKAvHqC8fHDvPdBZwS0iWIJJIkmiSkJPYjziPaJN4loCXqJPgkiCWWJaQltCW4JcIl6iWQJogmgiaSJqAmribCJtYm6Cb8JpAnoCeyJ8In1CfkJ_IngiiQKJ4orCi6KMgo0ijgKOoo9Cj-KIgpjimYKZ4ppCmoKa4primyKbIpsimwKa4psCm2Kb4pxCnIKc4p0CniK5AshijEJ7YpyCm-KaQp9ii8KOIowCv-KfQjqCSEJ-wm1ia-JpApjCuwJfIgniP4JM4koiS0KLIpiiCKHfog2CGWIe4ht8QB_cYHj48KmaEE6g_YJfQkpiTiI5wj3CKgIuwhvCGOIYAiiiLaH_we4B_eH_wf8iGmIb4dyh2qH_og5CLyH-Acmh6IIZAkliLwHIoetiKEJtIj0B2cH9IktiiQJYofpiH4JqIriCiiIdYjqijCLsIuqiSuJcIrii6MM8QwlineK9YwyjGQNdw4rjT4L9AzrDe0OL45zjreO7Q-ikH8PvQ89D_0QppEwEXoRpZIwknySqJM1E2IT7xQ7lGmWLxa1FKqU_5YqlrYW_xcgGHaa75o5lfQWo5k3nH4d9Zg_le6a9J-0nGSVsZpzIMBuGrMU9R2wVXZogSduwTL9gHdiQGberNYyWS1cLlj-VaxT7dK11D9Ub9J2UP5QKU-2zuhOe82xzSrMuUt8SeHKpkvySvHJuMk-yGVF6UXxyexJfUatQ2bDM0ipyHBCocFgxftHZEHcN0VxRekAoABtxfvCIQK1wrdDswI8ATjEJoFjhL5DOkB9BRAkwT0EtIOowbYD9YcdeAF7h6uEroCphf4I8AMlAjyIpoovg_KDoIl0CyeHu4VzB-qLMAy_Ce0INIoui-6MeQ22DvUNtIy7jjcPpxB5kO6RpxJhkyAT4ZSmFW6WIZg6GnKZsJfjmbgbvSBAcKMAY512HLsnAHcoQHIgQH-kwGiUe9Lk3-RjQHlnwHteNFr84wBk4UBj23_Xo1d12-navNa01e9VLVRu07LS-VIjUa_Q_tAvz6RPOk5yzeFLasqxTiZN70tzSuHI-MbiyeLMJMo1RfREa8jxSqNGMUKgRipJoUTnwSJGK0hwQURix-FE7IF3Q2DF_oBwgLfF-cC2g2HEesIpg_3AqELjA3wC60MvAioGL0Ef6QZ7A-TA9APsB-kCugCzBq-I6gOvAmkG9gn-B74EPAX8CKiLegr4Bu6H8gqyCzSLuQwnjfuOOgx2jSiPIg_5EHORMRH2EqiVOpY-lCmU4Jc8l_qaJx66naYY-h39pUB8oMB4qYC-PYEiI4E0kqjXJNds4oB33enVpFw1YYBuXL3Wddn4YABqXidZtNby2OVd4lxhWXvY4Nih1r5WvFn92T1W8NajVnbV6NW71S3U4NSzVCZT-dNtUyFS9dJrUiBR9tFtUSTQ8c_1Tv_PoVD3T-NPP068znrOLcxrzCTPKk7gzT9MpEuqyqjMaU2vzHjLd8miybRMuMy9SvTJoUlxS7TMdcs8SbBJYUumzH5LOMn5yazLoMxpy3DKbMo6y3fMIUu9yvhKbUr-y_1LrMs-SubKtcqrS2lLIsqrynDKK0n7yWRJcUkySKrILEenRzpGZ0XsRTlCv4ZwSabpgHRvwG1twHptQGvsQH_rQG7qwGHpwGPogGpnwGNmQGviwGxgwHvfo127WypZc1duU7NPoM2uy2TIukWwwvNBL4GphrgJJIq4jPuPLBFlk2mVJJa8F36Y_Brom7YbqxwnHG0cfpw8m-eboJsoGmAZqZiml7gWf5U_k_gSq5F7D-iOs40gC-yKe4juB6OGfoT-A6QCsIFjgGJA4MH3wqfDr8RwxSpF_EZnRyvHqkghyLPI4ElqybhJ-MoiynhKdEqlSvPK_8royzBLNUs4y2lLrcszyuxLMkstyyjLI0smS6zLusphSntKuUqxSrbK-Ut9SqlJpUn-SjVKPMrlS2NJucc4PUBiscF6oQF2r8BBg4QCgwODBAYGhoaHB4gIiQkJiYqKiwsLi4wMC4wLi4sLCwqKigmJiYmJCIiICAeHhwcHBgaFhgUFhIUEBIOEAwMDAoIBgQEAAABAwMFBwcHCQcJCQcJCQkJCQkJCQkJBwkHBwkHBwUHBQUFBQUDAwMDAQEBAQAAAgIEBAQGBgYICAgKCgoKDAoMDAwMDgwODJsC1fwBqc4FoaEF-7QBlCzaJ_Yn3CTOJPgrjC3OKZopuCmeJ6AnzCy-LYYr6CqGK6YriCqYKsQtoC7mLNos9iySLbAtwi2MLcwtoC-YL8ou4C70LogvmC-mL7QvvC_GL84v3i_iL8gvvC-8L7Ivqi-gL5IvhC_2LuQu0i7ALqwumC6ELvAt2C3ELa4tmC2CLe4s2CzELLAsniyMLPwr6ivcK84rwCu2K-ws_CyUKoIquCvIK9gr6Cv6K4wsoCy2LMwsqC-6MOIriiqwLIIt9CziLM4sri6aMbgtsifsKLArjivqKvIspjC0K-gjyiXUKJoo4CfyLdwtkCD-HugktCTBuQH38AeLkgvF_wScAeAnjCe6JvAlqCXoJKok9COuJNok-CLEIfIhjiL2IZAjqiTkIaofriCyIYQkliWiILQe7CD6I8Qm1iKwHr4griW2KPojgB_MIeAn6Cr4JKYg5iO0KtQthiewIrgmnCzwMLosqCXAKIwtkDOyNe4r_Cn-L6AymjWOOu424i_kMuY36jjuOfY6_j6uQaY82DqCP9RB8EKORKxFzEbyR5ZJvErkS4xNtk7gT4xRtFLeU4hVsFa0WdxgsF_CVcpX7l38XoRg_myIcaBb_lbGYoJz7Hn0X4JV5G2Of8BomFG8cZiCAfRW9lWbZP3CBMehBZGsAot28YcB3W7jWdNoxW6XYMlWhVPBTftIk0vhS7lFl0C9Pe06rTjFMt0uyzLVMvUtkSuVKZ0ngyPnGaMc_Si_JfkcqxDFDeMhyyLxD8MGnRLVHqcPJZkO6RqlBa4FgRP5EeYGMpMUXpYOpQ75BpQQIKMJ3A2oDv8J3AmkGYkDygLUGqwN6wGqF8ggggLgCOAjlBrWB_4UhCicHIAOjBi2LNYplBX-GIgnnjKIMbwf9iLYLtQwwjOcO_o6nDH6NMY9-j-6QoBF1Ee0SpxNklCSU6JWvFmoZMhr4mHOX6xppnLWhwGiiAGQbN5_qKIB9owBzIwB5nffIt-EAe-FAaerAZ-WAb9vw4gBtY8BjXvRZLVioXfTcd9gn13tWctWtVOtUK9Nv0rdR4NFt0LzP7k9jTvlOMk26y2lKfMzuTa_Ltcq7SCjG6Upgy_hJYkUzRGJKakpkxDvCpsghSXNCfUEqSHzGpEBuwvnHY8IkASDGIURngbJCLsTqAPYBa8TxwH4DqULvwe8D_YDlwu0DIgV6wcIuBjeDM8C7A2UHNALjAPaE_YfmhS6CbwRwCHoJI4VwBLqHN4ghCiUK4ohvh_GJ7gruC3EL9Qx8jOaNsg4iDvOPaJAhEP0Re5I-kuKUuhelF7gUPJVgm_0esJmmGrewwGoywOaxQTm_AGFP6uAAa9g_U7_eYF9j1TbU_9553fFW59Uh2TFcd9ngV_PVtlTk2LBZftb91fVVq1Vg1TZUvtQ103XTeFQrU65So9J5Ue7RpVF8UO1QNs-y0H_QPc9zzy7O6k6mTmPOIc32TXfL6cvlziBN5kxpTCzL4Mp7yeJMvMxuyufKsMj_yKjLrEt0yavIuEfzyadKu8lpyC7He8itSf3I7Ee8xvzIIEl9SGjHYUbjR-JI80gtx3nGr0czyG7INMdsxynG4MevSCHH-kd-x2XHYUdrx-7IMkfrR_bH40gxSCBIcMhiSLVIqcjgSSS9ALzQqwBmAKWApICjgKKAooChAKCAv4B-gH2AfQB8AHsAeoB5AHiAdwB2gHWAdIBzgHMAcgBwgHAAbwBuAG0AbABrAGoAaYBogGeAZgBlgGSAZABigGIAYIBgAF8enRybmpmZMAXyFO2fpqHAeyMAbiUAdKgAZivAca7AajHAZzVAeDiAbrvAZ6BAvCPAoqWAqScAoiyAoC-Arq5AsTQAuTPAoTeAp7jAurlAtjyAvDlAqz8Auz0AvDsAsaEA5T5Au7lAvz9AoaDA6jqAobiAtbiArbyArzoAtLOAsDHApy_AuS1AoC4AoitAs6SAqaBAoTxAZzfAejLAdq2AeqhAZiMAeJtnk2mLpwNhRbFO6dj7ZABt8UB4fMB-Z4C-9EC34YD-7wDm_4Dq9IElYcFy6cFr98Fz5UGnewG9bwHp8sH09gHnfsHicEIr_0Iu-MI_cQIvcMI3e4In_QIxaUI6e0H-cgHj8AHpaYHjc4Gp_8Fm8gF7Y8FxekE7bcE7-gDtaUDz-8CtbsCg4kC1dgB168Bp4EB51GDKrEFhh2mPbRbwHfIkQGgrwGCyQGk2AGG6QGi-gH-iQKemAKOpQLWsAKGyQLC1gLE0AKe1AL42QLO3gLo8wKM_wLS7wL06AKC8gKUhwOA_QLY5ALy_wK-gAOo4AKy-AL-7gKo4AKs4gKe1gLQzgLOyQKevgKqsQLcrwKymgLEjQKyiQLs_AHO6QGa3AH4zgGkwQHgswHupgHAnQH4kgHohwG6gQGWdIY7_gVZW11fY2dna21xc3VpLwEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAOpAdEDyQS9BK8EoQSZBI0EgQTxA-cD2QPNA8MDtQOlA5kDiwP_Au0C4QLTAsECtQKnApkCiQL9Ae0B4QHRAcMBswGlAZcBhwF5a1tNPS0fEQEOHiw8TFpseowBmgGqAbwBygHcAewB_AGMAp4CrgK-AtAC4ALyAoIDlAOkA7gDxgPaA-oD_gOOBKAEsgTEBNYE6AT6BIwFoAWwBcQF1gXqBfoFkAakBrQGxgbaBuwG_gaSB6YHtgfMB-AH9AeCCJYIqAi8CMwI4Aj2CIgJmgmoCbwJzAneCfAJhAqYCqIKtArECtQK4gr0Co4KigfqBNwE2gTaBNYE2ATUBNQE1ATUBNIE1ATSBNYE1ATWBNQE1ATWBNgE3ATcBNoE3ATgBOAE5gToBOYE6ATsBPIE9AT0BPYE_ASCBYIFhAWIBY4FlAWWBZYFnAWiBaoFrAWuBbIFuAXCBcYFyAXOBdIF2gXiBeYF6gXyBfYF_AWGBo4GkgaYBp4GpAasBrQGugbCBsoG0gbYBuAG5gbuBvQG_AaEB4wHkgeaB6IHqAeuB7YHvAfGB8wH0AfWB9oH4AfmB-oH7gf4B_gH-Af6B_wHggiECP4H_Af-B_4H-gfwB-4H7AfgB9YH0geMB5AG1AW8BaIFjgX-BOoE1gTGBLYEqgSaBI4EgAT0A-gD3gPUA8oDwgO4A7ADqAOiA5oDlAOOA4YDggP8AvYC9ALuAugC5ALiAt4C3ALWAtIC0gLQAsoCyALIAsYCwgLAAsACwAK6ArwCugK4ArgCuAK2ArQCtgK0ArICtAK0ArICsgK0ArQCsAK0ArYCsAK0ArYCtAK0ArYCuAK2ArYCugK6AroCuAK8Ar4CvAK-Ar4CwALAAsICwgLCAsICxALEAsYCxgLGAsYCxgLGAsYCxgLEAsQCxALCAsACvgK-AroCuAKyArACqgKmAqACmAKQAooCgAL0AeABtAGQAXZaQioWABEjNUVTY3F9iwGVAaMBqwG3Ab8BywHRAd0B4wHrAfMB_QGDAokCkQKXAp0CpQKrArECtwK7AsMCywLNAtMC2QLjAuUC6QLxAvcC-wL_AokDjwORA5kDoQOjA6kDswO5A7sDxQPNA88D2QPjA-UD7QP3A_8DgwSPBJcEnQSlBLMEuQTBBM0E2QTfBOkE-QSFBYsFlwWnBbUFwQXNBdkF6wX9BYsGmQarBrsGzwbhBvUGiwehB7UHywfjB_0HlQixCMsI6wiLCasJyQnrCZEKswrfCo0LtQvdC5EMyQz1DLEN5Q3nDdsN3Q3RDbsNtQ2tDZkNhw35DPMM3QzFDLcMpQyZDIUM7QvbC8kLtQujC5MLgQvpCtUKwwqvCp8KiQr5CeUJ0wnBCbEJnQmLCfsI6QjZCMcItwinCJcIhwj3B-sH2wfLB7sHrQefB48Hgwf7BusG3QbNBsMGtQarBqMGkwaFBvsF7wXpBd0FzwXFBbsFswWrBZ0FkwWJBYMF-wTvBOUE3QTXBM8ExQS7BLMErQSnBJsElQSLBIcE_wP5A-8D6QPhA9sD1wPNA8cDvwO5A7MDrQOlA6EDmwOTA4sDhwOBA_kC9QLtAukC_QKvBZUI3wjXCM8Iwwi1CKkInQiTCIcI_wfzB-MH1wfNB78HswenB50HkQeBB_UG5wbdBs8Gwwa5Bq0GnQaRBoUG9wXrBeEF0wXHBbkFsQWjBZcFiQX_BPEE5wTZBM8EwwS5BKsEoQSVBIkE_wPzA-cD3QPRA8cDvQOxA6UDmwORA4cD-wLxAucC3QLTAscCvwKzAqkCoQKVAosCgwL3Ae8B5QHbAdEBxwG_AbUBqwGjAZkBjwGFAX1za2FXT0U9NSkjGQ8HAgoSHCQuNj5IUFhianR6hAGOAZYBngGkARzLAakCpwKjAp8CmQKXApMCjwKNAokChwKBAv8B-wH3AfcB8QHvAe0B6QHnAeMB4QHdAd0B1wHXAdMB0QHPAcsByQHHAcUBwwG_Ab0BvQG5AbcBtQGzAa8BrwGtAasBpwGnAaUBoQGhAZ8BnQGbAZkBlwGVAZMBkwGPAY8BjQGLAYkBhwGHAYMBgwGBAX9_e3t5d3d1cXNvb21ra2lnZWVhY19fXVtbWVdXVVNTUU9NTUtLSUdFRUNBQT8_Ozs7Nzc1NTMxLy8tKyspJyUlIyEhHR0bGxkVFxMREQ8rY3t5e3l3eXd1dXV1c3Nzc3FxcXFvb29vb21tbW1tbWtta2tra2lraWtpaWlpaWlnaWdpZ2dnZWdnZWVlZWVjZWNhY2FjX2FfX19dXVtbW1lZV1VVVVNRT09NTUlJR0VDQT89OTk3MzEvKyknIx8dGRcTDwsJAwEECAoQFC54rgGqAaQBnAGWAZABiAGCAXx2cGpkYFhUTkpEQDo0MCwmIh4YFBAKCAIBBQkNERUbHSMlKS0zNTk9QUNJS1FTV1lfYWVpa29zd3l9f4MBhQGLAYsBjwGTAZUBlwGZAZ0BnwGhAaUBpQGpAakBqwGtAa8BrwGxAbMBswGzAbMBswG1AbMBsQGxAa8BrwGrAasBpwGjAZ8BnQGXAZMBjQGHAYMBeXNrY1dPPrYCogOcA44DhAP8AvQC6ALgAtYCzgLEAr4CtAKuAqQCngKUApAChgKAAvoB8gHsAeYB4AHYAdQBzAHIAcIBvAG2AbIBqgGoAaIBnAGYAZIBkAGIAYYBgAF8eHJubGRiYFpUUk5KRkJAOjY0MCwoJCAeGBYUDgoIBAABBwkNERMXHR8hJyktMTU5O0FDR0tNU1VbXV9laWtvc3V7fYEBgwGFAYkBjQGPAZEBkwGVAZcBjwEc9gG0ArQCsgK0ArQCsgKyArACsAKwAqwCrAKqAqgCpgKkAqQCoAKgAp4CmgKaApgClgKUApQCkAKOAo4CjgKKAogChgKGAoQChAKCAv4B_gGAAv4B-gH6AfoB-gH2AfYB-AH2AfQB9AH2AfQB8gHyAfQB8gHyAfQB8gHwAfQB9AHyAfQB9AH0AfQB-AH2AfYB-AH8AfgB_AH-Af4B_gGCAoQChgKGAogCjAKOApACkAKWApoCmgKeAqACpgKoAq4CsAK2ArgCvgLCAsgCzgLUAtgC4ALmAuwC9AL8AoQDjAOUA54DqAO0A7wDxgPWA-ID7AP8A6gEygXSBuAG1AbGBsIGugaqBp4GmgaOBv4F8gXqBeAF0gXEBbgFrAWiBZYFigX8BPAE5ATaBMwEwgS2BKoEoASUBIgE_gPyA-gD3APSA8gDvgO0A6oDoAOWA4wDggP6AvAC5gLeAtYCzALEArwCsgKsAqACmgKSAowCggL8AfIB6gHkAd4B1gHOAcYBwAG4AbIBrAGiAZ4BlgGQAYgBggF8dG5oYFpUTkZAOjIuJCAYEgoGAwkPFR8lKzM7Q0lRWWFrcXmDAYsBlQE",
		coil: "2CLwie6JIQqMwA783IUBxNCSAuDYlAP4v4YEAPjeBa7nAbUUqxSTFPkT4RPLE7cToROLE_kS4xLREr8SrRKbEokS-RHpEdsRyRGTEdcQnRHvEbUR-xDtEOEQ1xDLEMMQmxDpD6UQ8xDFEJMQixCDEP8P8w_HD9UPqRCVEOUP4Q_fD90P0w_PD-UP8Q_hD9UP1w_VD9kP6w_xD9UP0Q_dD90P3w_hD_8PnRDvD8EP1w_tD-8P7w_zD5EQxRCRELUPyw_5D_sP-w_9D_8P_w-_EN8Q6Q-zD_EPkRCXEJ0QpRCtELMQvxDHENEQ3xDpEPUQqxHBEf8Q-xCzEdMR5RH5EY0SoxK5Es8S6RL_EpsTuxOjFMMU1RPrE80U7RSNFbEV0xX5FZ0WwxbrFusX9xmNGYsW-RbvGJ0ZxRm9HZEetxeZF-0atR3hIIkdzRfhGZki2SPHGe8XgSSfJrEZqxvHJ6cihRqjJZcnixuJJa0n4x7K2AHCsgfQnQmqzAO3HI0oxyi1Kucnuya7KIMnxyXDJvUlkyXrJPsk6yS9I5skpyTJIukjqyOVIvMj5SGjIrskgyC7Iuckkx_LItUjwx_PI4UioSCHJeMg_SDRJpsgvSGVKO0gvSGvKa8jzyD_KbkotR_nKJMv_SLDIo8wnTCTJNslnTP_NM8pjymvMLM3xznJMPsvwTaBOcU6-z2tQZM_kz2RQZVFnUexSdlLlU7dULNTgVarWK1d92PDYpteuWKXaN9th3yre7tp43OrkAG1iwGDepOXAcmgAc2TAamqAe2rAd-zAcHCAdvEAa_VAbnXAYHqAd_zAaf4AeWYAsOMAuGXAoPIAqG_Ao20Av3PAvH4ApuDA7OLAeyRBarzCMi9BPYy_g3gDY4OjA_gEIYTlhSGCcQQ-DLeN4wwwDf2Or4zukaSceB34HOEdbh3vpsB9L4B0sIB2sEB9sIB_t4BoosClpUC5JMCwJgCuLIC4tgCjuMCtuUCiO0C6IEDjJwDwKQDrKoDirIDlr4D3MgDqMwDutEDhNYDntwD7NoD9s4DwMsDzssDmMQDtr4D-LkDnKUDvIcDmvoC_u4CrtoChsQCjKwC0pIC5PcBzNsBnr4B6J8BvIABrGDMP6geoQOHJfFGz2iLigGTqwHXywHF6wHLigKBFeDjAuxJ1agE5YYGh4gGu-cFlbYFuaMFifwEhdQElbQEv40Em-wD7ccDh6YD2YUDmeYC38cC1acCwZEC3_gBm9cB2cABkbIB46AB5YkBm3GZY4FY_UmLPZ8xtSbBHMMTsQv_A84Cygj0DdASsBLUE8gf8CaYJaQlqCGKH9Qr-jPwLrwhmCKcN8Q2qCGgIqQ3kjGqH9AogjSCI9gcsDG-JrYY1CnMJfYXwiPmI54Xih_4IZ4WxhuqIJ4VqhiaH8AU7hTgHqYU1hCAHvoV4g3yGaYZ1A6CEvYZoBTSDcYT_hfoE4wO_A-2FpgV1hGYEMgP9hKjCd2pAofWBIv1AocfnCOwFpgTyhq4HsQZtBa6FOQRqhSkGPoV_hK8EvoRvBH-EMAQiBDMD5IP3A6mDvANvA2IDdQMogzqC7QL_ArGCpIK3gnoCKQG6gbSCvAJvgeQB-QGtgaqBZoCqgPECL4HtASEBNQDNYkB9gWSBo4CvgEKswPPAZoE6AJRfbkE7QUC4gHXAY8D3wPpB88HQ5kBqQXZBYsGmwmjCoMF7QODB5cIwwjzCKMJ3QvDDNEIiwjXCtELiQzBDPkMtQ3vDakO4w6ZD9EPjRDHEIMRwRH_EcESgxPFE4sU0xSbFecV_Ri5G68X3xTLF9sZhx2pIqkeyRb_Gdkn5CX4swPwugWk3ALkCt0WvxP5E50VuxjNGbUTxRH1FvUayRbrEJcX1Rz3FM0R_RvHHM0Q0RjHIK8T9xalIbcXiRfdIesa3RfrIoUe1Ri7JMUhzxmnJv8loRqNKJss1Rr7KIc0-R7DJY838SvxIuk1gz25KNco_z-3Qrku2y-NQJ1Iv0KrOKk-1UaXS51S40-zSNFNv1WpWKFbp165Ydlkh2jFa5Nv63LXdtF6237TigGRlQGRjAHRhgGVkQGxqwHXtwH7nAHlogG5ygG9vgHDuwGf2AHDzQGt2AGf6AGL5QGZ9gHD8QHXgwLfkQLj-wHRnwLppgLDhAKmHMLPBYybB5ypA6R--HrGd5R04HCsbfhpymacY_JfylysWY5W-FLmT9pM1EnWRtpD6ED6PZQ74jCKKZI1_juoMqYr4iieG4wUviecLpQhuhr4BrwEviTAIqYPf6EH1BLQGMIIuQuJErwHsg7BAaEVnRyJBNID0wujG_Ml7xbtB90SzR3XK5MxsRv3FrElnyvNLdE6-T3VKt0qpzihPOk-sUH9Q89Gn0mRaeGWBLH0B831BMgfqPUB7vMBitgB-sYB2NcB1OYB7sIBrr8B8NAB1LkBprsB7LcB7KsB0K4BuqMBrKUBiJsB6JYBjpgBloUBsJMBmowBlHLIgwH6iAHIbpBl9nW8dvJoyGOKXoBa-l2UX_RYklTuUahP1kyOStpHuEWqQ6hBvD3YOb47vD2gOoI3wjWUM4Qtxi3uNewzoi3AJvgmvjHsL6Ij6CGCLfIspiDYIIAsjCa0HeQlnifEHowh1iawH-gezCW2H6IenCSGH-we6iK4HowgyiHsHdYh4iDWHewi6CDMHtgi4CCsIKYi5iDuIa4irCHoIu4irCKyI9gj4iPgI9wkvCWgJOwluCeeJdImsCm2J_gm3hvZwQPFggmNnQf_0wHkHYom9COgGv4lkiSmGaghtCbMGtwYliWCI6YX-BjgIqYhlhmMF7Ac-h_eHKIa3hb-Frod5hyEGdwYrhi8FtQVwhimGaAXphb8FdQVsBWKFeYUxBSgFIAUoBOKE_IT0BPqEsoSrhKWEv4R5BHOEbgRpBGOEfwQ3BCkEKgQ5hDMEJwQjBCCEPQP6A_eD9YPyg_ED7wPtA-sD44P0g6ED_YP2A-cD5wPnA-cD5oPnA_wDtwOuA_sD74Pog-kD6IPpA-SD4APrA_cD8APpg-oD6YPqA-gD6YPwg--D7APrg-wD7APwA_QD8gPsg-2D8QPxg_MD9APhBCWEMYPuA_oD_IP_A-CEIwQwBDuEKQQ6A-aEMQQzhDaEOYQ8hD-ELoR9BGgEdwQlhHOEd4R7hH8EY4SnhKyEsIS1BLqEvoSkBOmE7gT0BPmE_wTlhSuFLgUq-cB894F894Fq-cBuBSuFJYU_BPmE9ATuBOmE5AT-hLqEtQSwhKyEp4SjhL8Ee4R3hHOEZYR3BCiEfIRuhH-EPIQ5hDaEM4QxBCaEOgPpBDuEMAQjBCCEPwP8g_oD7gPxg-WEIQQ0A_MD8YPxA-2D7IPyA_QD8APsA-wD64PsA--D8IPpg-gD6gPpg-oD6YPwA_cD6wPgA-QD6QPpA-kD6IPvA_sD7gP3A7yDpoPnA-cD5oPnA-eD9YP9g-ED9IOjg-sD7QPvA_CD8wP1A_eD-gP9A-AEI4QmhDMEOYQqBCiEN4Q-hCOEaQRthHOEeQR_BGWEq4SyhLoEtAT8hOIE6ATgBSeFMIU5hSKFa4V1BX8FaIWoBemGcAY0hW8FqwY2hiEGeYcuB38Ft4WoBrcHPgfrhyMF5QZpiHeIvgYoheCI5Ql3BjMGrImpiGoGZIk_CWiGvQjjCbkHffTAfWcB62CCdHBA9wb-Ca0J7Ap0iacJbgn7CWgJLol3CTgI-Ij2COwI6oi7iLoIqwhrCLuIeYgpCKqIN4g1iLMHuQg7CLUHd4g1CHqHcYhiiC0HuYi6h6AH5gknB6yH8Yl4h6oH9AmhiG8HpQn3CWqHYQm9CvOIJog5CzyLNohliPYL6wx5iauJo4t0jPWNa4t6Cz4MqQ14Db8OZY9mDuuOZA9-kD4QoJFokfUSZZM5E6oUcZToli-Xp5dpFmmXd5i_me-dfR0pGSMboaJAdqEAdh0sJABzpkB-I0B5KMB6qUB9q0ByLwBtr8BhNAB-tIBvuUB6u8BqvUBtJUCiIsCjpcC0sYC6L8C2LYCgNMCgPwC3IcD2pkB1-oE5cAIhZ4EpSLeAYIC2AFccZcDqQTSBmP5Iu0nsSDxJ7UrhSSRN5Vih2mZZctmkWnljQGJsgGJtgGftQHDtgG10wGZgQLTiwKhigKPjwKPqgK_0gK93QLt3wLd5wLd_QKrmgPBowPVqQPBsQPTvgPrywOx0APV1QOB2wPZ4QPT4QO71wPT1AOP1QO1zgOXyQOPxQOhsQOtlAOphwOd_ALp5wLV0QLluQKnoAKphQL36AGjywG_rAHVjAH_a89K0SihBq4ckD_oYaaEAbqmAYzIAYrpAaiJArgiu7UCmxTEwgS0kAagkQa28AWGvwXKqwXcgwWc2wS-ugSikwSO8QOQzAPcqQOiiAPC6AKeyQKIqAKQkgLo-AH-1QGUvwHesAGWnwHMhwGubqJgjFX0RvA5-C2EI44ZihD4B0qBBvcLlxHtFbUVxRbTIv8pjSiHKO8jvSGlLtk2sTHPI6ck4zmBOacjoSTZObczoSHjKq82iyXZHt8z2Si7Gvsr8SeHGuUljSa7Ga8hoSTFGPEd1yLNF9sazSH5FqkXlSHtFqMTuSDHGMMQvRzxG8cR7xTLHI8X5RDDFu0a7xbDEbETxxm3GJsV9xO9E9kW3grc2wLauQWaswPYJdUn_RnHFqMeoyKBHdMZxRfbFKcXsxv1GN8VlRXLFIUUvxP7ErsS-RG5Ef0QwxCFEM0PlQ_bDqUO6w2vDfUMvQyDDM8L0wqHCM0IwQzZC58J8QjBCJMIgQftA_8EoQqZCYkG1wWnBZkBQ80H5wffA48D1wHiAQDrBbkEfVHmApoE0QGxAwi-AYwCkAb0BYsBN9QDggSyBLoHwAioA5gCpgW0BuAGjge6B-oJzAroBqAG4gjaCYwKwgr2Cq4L5AuaDNAMgA22DegNoA7UDowPxg_-D7gQ9hC0EfIRtBL0EvQVmBiiFOARsBSuFrwZsB7EGpQTrBaWI_cej_QCydQEgakCnQnyEsQPlBDSEZIVrhb2D4gO4BP4F7wTzA2YFOwZ-BHODpgZ5hnYDfAV8B3KEJoUzh7eFLIUiB-YGIwVliCyG4wW4CHwHogXyiOmI94XrCW0KZoYmiaIMboc7iKKNI4psCDoMuo56iWIJtw8ij_cK_os7jzcRJg_sDWYO6ZD1EfATpRMhkWSSuJRxlS0V7BavF3UYPpjsGf0ashurHKcdqJ68IUBipABxocBrIIB1owBjKYBlLIBxJgBrJ4B7MQBxLkB9LYB9tIB8MgB0tMBrOMB1uABzvEBwu0ByP8B1o0C9vgBoJwC7qMCnoMCuQjrkAWT2QbJjQOldpNz_2_nbM9puWajY4tg-1zpWd9W1VPPUNFN1UrfR-1EgUKZP7c82zmDN98sjyWtMas43S7jJ6sl4RfREKMklSuHHq0X0wOZAdch3x-pDJYEwgrtD_0VzwXWDrgVzwTdC8AE0hjmH4oHZ-wO7B7gKa4agAuSFqwh6i_ANZQfzhrCKcwvjDLIP4pDnC-sL7g9zkGoRIpH7EnUTL5PyHDorATYmwikkQW5GoP4Ae32AZ3aAdvIAbvaAbXqAbfFAY_CAeHUAem8AfG-Ac27AbGvAcuyAZunAb2pAfueAeWaAbecAd2IAfuXAdOQAa11_4cB9Y0BmXKvaK96kXvzbLNn22HFXe9hpWPhXOdXvVX3UqNQ202lS4FJ70bpROlA6zzvPotB2T2pOuM4pzbjL7EwrzmdN50w_Si9Ke00jTPPJYckjzCBMLsi8SKLL90orR-xKPcpxyCpI6kptyHpII8ouSGVIM0m-yDfIIMlnSCDIs0jwR_RI8kikx_jJLsigSC7JJ8i5SHzI5MiqyPpI8cipySbJL0j6ST5JO0kkSX3JcEmxyWBJ7souybnJ7MqxSiNKLccpMwDup0JrLIHxNgB5R6tJ4klixuXJ6MlhRqnIscnqRuxGZ0mgSTrF8cZ2SOXIuEZyxeHHd8gtR3tGpcXtReRHrsdxRmbGe8Y9xaLFosZ9xnpF-kWwxadFvcV0xWvFY0V7RTLFOsT1RPDFKMUuROZE4ET5xLPErkSoRKNEvkR4xHTEbMR-xD_EMERqRH3EOkQ3RDREMcQvxCzEK0QpRCdEJcQkRDxD7EP6w_dEL8Q_w__D_0P-w_7D_kPyw-1D5EQxRCREPMP7w_vD-0P1w_BD-8PnRD_D-EP3w_dD90P0Q_VD_EP6w_ZD9UP1w_VD-EP8Q_lD88P0w_dD98P4Q_lD5UQqRDVD8cP8w__D4MQixCTEMUQ8xClEOkPmxDDEMsQ1xDhEO0Q-xC1Ee8RnRHXEJMRyxHZEekR-RGJEpsSrRK_EtES4xL5EosToRO3E8sT4RP5E5MUqxS1FK7nAQBFR0VHR0dHR0dJSUdJS0lJS0tLS0tNS01NTU9NT09PT1FPUVFTUVNTU1NVVVVVV1VXV1lZWVlZW1tbXV1dXV9fX19hYWNjY2NlZWVnZ2dpaWtpa21tbW9vb3FzcXN1dXV3d3l5e3t7f31_gQGBAYMBgwGDAYcBhQGJAYkBiQGLAY0BjQGPAY8BkQGTAZMBlQGXAZcBmQGbAZsBnQGfAZ8BoQGjAaUBpQGpAakBqQGtAa0BrwGzAbMBtQG1AbkBuQG9Ab0BvwHBAcUBxQHHAckBywHPAc8B0QHVAdcB1wHbAd0B3wHhAeUB5QHHAWcpKS0vMzU3Oz9BQ0dJTU1TVVdbX19lZ2ltb3N1eX1_gQGHAYkBiwGRAZMBlwGZAZ0BoQGnAacBqwGxAbMBuQG7Ab8BxQHHAc0BzwHXAdkB3QHjAekB7QHvAfUB_QGBAoUCiwKRApcCnQKjAqcCrwK1ArsCwQLLAs8C1wLdAuUC7QL1Av0CgwONA5UDnQOnA68DuwPBA80D1QPdA-kD9wP_A4cEkwShBKsEswTDBM0E2QTlBPEE_QSJBZMFowWrBbkFwwXPBd0F4wXvBfsFgQaJBpEGmwafBoMGnQXHBLUEqQSbBI0EgwT3A-sD4QPVA88DwwO5A68DpQOdA5cDjwOHA_0C9QLvAukC4wLbAtUCzQLJAsUCvQK3ArECrQKnAqMCnQKXApMCjwKLAoUC_wH7AfkB8wHvAekB5QHfAd0B1wHTAc0ByQHFAb8BuwG1Aa8BqwGlAZ0BmQGTAY0BhQF9eW9nX1dPQzsxIxsNAQwaaPYBxgLQAtoC4ALkAuoC7ALsAu4C7ALuAugC6ALkAuAC3gLWAtIC0ALIAsICvAK4ArICrAKkAp4CmAKUAowChAKAAvoB8gHuAeYB4AHcAdQBzgHKAcIBvgG2AbIBrAGmAaIBnAGWAZABjAGGAYABfHhybGZiXlhUTkpEQDw2MCwoIh4YFA4KBgEDCw8TGR8lKTE1OUFHTVNZYWVtdXuDAYkBkwGZAaMBqwGdASSCAqoCoAKYApICjAKEAvwB9gHwAegB5AHeAdYB0gHMAcYBwAG6AbYBsgGqAagBoAGeAZgBkgGOAYoBhgGCAXx4dHBsaGRgXFhUUExIREI-OjYyMCooJCIcGhgSEAwIBgIBBQcLDxEXGRshIycpLzE1OT1BQ0dLT1NXW19jZ2tvc3d7gQGFAYkBjQGRAZcBnQGfAacBqQGxAbUBuQG_AcUBywHRAdUB3QHjAecB7wH1AfsBgwKLApEClwKfAqkCgQIjngGsAaQBmgGUAYoBhAF8dm5mYlpUTkhCOjYyKiYgGhQQDAQCBQkNExcdIScrLzU7P0NJTVNXXWFla3F3e3-FAYsBjwGVAZsBoQGlAasBsQG1Ab0BwQHJAc0B0wHbAd8B5QHtAfEB-QH_AYMCiwKTApcCnQKjAqsCsQK3ArsCwQLHAs8C0QLVAt0C3wLjAucC5wLtAusC7QLrAusC6QLjAt8C2QLPAsUC9QFnGQsCDhwkMjxEUFhgaHB6foYBjgGUAZoBngGmAawBsAG2AbwBwAHGAcoBzgHUAdgB3gHgAeYB6gHwAfQB-gH8AYAChgKMApAClAKYAp4CpAKoAq4CsgK4Ar4CxgLKAs4C1gLcAuQC6gLwAvYC_gKIA5ADmAOeA6YDsAO6A8QD0APWA-ID7AP4A4QEjgScBKoEtgTIBJ4FhAagBpwGkgaKBoIG_AXwBeQF3gXQBcQFugWsBaQFlAWKBf4E8gTmBNoEzgTEBLQErASiBJQEiASABPgD6gPeA9YDzgPCA7wDsAOoA54DlgOOA4QD_gL2Au4C5gLeAtgC0ALMAsICvAK2ArACqAKkAp4CmAKSAowChgKCAv4B9gHwAe4B6gHkAd4B2gHYAdABzgHIAcYBwAG8AboBtAGyAawBqAGoAaIBngGaAZgBlAGSAYwBigGIAYIBgAF-enZ0cG5qaGZgYFxYVlROTkpIREJAPDg2NDAuKipoyAHmAeYB4gHgAd4B3AHYAdgB1gHSAdAB0AHMAcoByAHGAcYBwgHAAb4BvgG6AboBtgG2AbQBtAGwAa4BrgGqAaoBqgGmAaYBpAGiAaABoAGeAZwBnAGaAZgBmAGWAZQBlAGSAZABkAGOAY4BjAGKAYoBigGGAYgBhAGEAYQBggGCAYABfoABfHx8enp4eHZ2dnRydHJwcHBubm5samxqamhoaGZmZmRkZGRiYmBgYGBeXl5eXFxcWlpaWlpYWFZYVlZWVlRUVFRSVFJSUFJQUFBQTlBOTk5MTkxMTExMSkpMSkhKSkhISEhISEZIRkZIRkhISEhISEpKSEpMSkpMTExMTE5MTk5OUE5QUFBQUlBSUlRSVFRUVFZWVlZYVlhYWlpaWlpcXFxeXl5eYGBgYGJiZGRkZGZmZmhoaGpqbGpsbm5ucHBwcnRydHZ2dnh4enp8fHyAAX6AAYIBggGEAYQBhAGIAYYBigGKAYoBjAGOAY4BkAGQAZIBlAGUAZYBmAGYAZoBnAGcAZ4BoAGgAaIBpAGmAaYBqgGqAaoBrgGuAbABtAG0AbYBtgG6AboBvgG-AcABwgHGAcYByAHKAcwB0AHQAdIB1gHYAdgB3AHeAeAB4gHmAeYByAFoKiouMDQ2ODxAQkRISk5OVFZYXGBgZmhqbnB0dnp-gAGCAYgBigGMAZIBlAGYAZoBngGiAagBqAGsAbIBtAG6AbwBwAHGAcgBzgHQAdgB2gHeAeQB6gHuAfAB9gH-AYIChgKMApICmAKeAqQCqAKwArYCvALCAswC0ALYAt4C5gLuAvYC_gKEA44DlgOeA6gDsAO8A8IDzgPWA94D6gP4A4AEiASUBKIErAS0BMQEzgTaBOYE8gT-BIoFlAWkBawFugXEBdAF3gXkBfAF_AWCBooGkgacBqAGhAaeBcgEtgSqBJwEjgSEBPgD7APiA9YD0APEA7oDsAOmA54DmAOQA4gD_gL2AvAC6gLkAtwC1gLOAsoCxgK-ArgCsgKuAqgCpAKeApgClAKQAowChgKAAvwB-gH0AfAB6gHmAeAB3gHYAdQBzgHKAcYBwAG8AbYBsAGsAaYBngGaAZQBjgGGAX56cGhgWFBEPDIkHA4CCxln9QHFAs8C2QLfAuMC6QLrAusC7QLrAu0C5wLnAuMC3wLdAtUC0QLPAscCwQK7ArcCsQKrAqMCnQKXApMCiwKDAv8B-QHxAe0B5QHfAdsB0wHNAckBwQG9AbUBsQGrAaUBoQGbAZUBjwGLAYUBf3t3cWtlYV1XU01JQz87NS8rJyEdFxMNCQUCBAwQFBogJioyNjpCSE5UWmJmbnZ8hAGKAZQBmgGkAawBngEjgQKpAp8ClwKRAosCgwL7AfUB7wHnAeMB3QHVAdEBywHFAb8BuQG1AbEBqQGnAZ8BnQGXAZEBjQGJAYUBgQF7d3Nva2djX1tXU09LR0NBPTk1MS8pJyMhGxkXEQ8LBwUBAgYIDBASGBocIiQoKjAyNjo-QkRITFBUWFxgZGhscHR4fIIBhgGKAY4BkgGYAZ4BoAGoAaoBsgG2AboBwAHGAcwB0gHWAd4B5AHoAfAB9gH8AYQCjAKSApgCoAKqAoICJJ0BqwGjAZkBkwGJAYMBe3VtZWFZU01HQTk1MSklHxkTDwsDAQYKDhQYHiIoLDA2PEBESk5UWF5iZmxyeHyAAYYBjAGQAZYBnAGiAaYBrAGyAbYBvgHCAcoBzgHUAdwB4AHmAe4B8gH6AYAChAKMApQCmAKeAqQCrAKyArgCvALCAsgC0ALSAtYC3gLgAuQC6ALoAu4C7ALuAuwC7ALqAuQC4ALaAtACxgL2AWgaDAENGyMxO0NPV19nb3l9hQGNAZMBmQGdAaUBqwGvAbUBuwG_AcUByQHNAdMB1wHdAd8B5QHpAe8B8wH5AfsB_wGFAosCjwKTApcCnQKjAqcCrQKxArcCvQLFAskCzQLVAtsC4wLpAu8C9QL9AocDjwOXA50DpQOvA7kDwwPPA9UD4QPrA_cDgwSNBJsEqQS1BMcEnQWDBp8GmwaRBokGgQb7Be8F4wXdBc8FwwW5BasFowWTBYkF_QTxBOUE2QTNBMMEswSrBKEEkwSHBP8D9wPpA90D1QPNA8EDuwOvA6cDnQOVA40DgwP9AvUC7QLlAt0C1wLPAssCwQK7ArUCrwKnAqMCnQKXApECiwKFAoEC_QH1Ae8B7QHpAeMB3QHZAdcBzwHNAccBxQG_AbsBuQGzAbEBqwGnAacBoQGdAZkBlwGTAZEBiwGJAYcBgQF_fXl1c29taWdlX19bV1VTTU1JR0NBPzs3NTMvLSkpZ8cB5QHlAeEB3wHdAdsB1wHXAdUB0QHPAc8BywHJAccBxQHFAcEBvwG9Ab0BuQG5AbUBtQGzAbMBrwGtAa0BqQGpAakBpQGlAaMBoQGfAZ8BnQGbAZsBmQGXAZcBlQGTAZMBkQGPAY8BjQGNAYsBiQGJAYkBhQGHAYMBgwGDAYEBgQF_fX97e3t5eXd3dXV1c3FzcW9vb21tbWtpa2lpZ2dnZWVlY2NjY2FhX19fX11dXV1bW1tZWVlZWVdXVVdVVVVVU1NTU1FTUVFPUU9PT09NT01NTUtNS0tLS0tJSUtJR0lJR0dHR0dHRUc",
		aurora: "wDC8p-SgLgz4shrmv4QBsMXJArawygPS-eEEsPK8BcKDF6zSB-yNAq9H10CFPa9IwU2BRtNB10DdP6s6zTmJQp9BozuDOpE5mzirN7s2yzXdNPEziTOfMrcx1TDxL40voy6xLb8s0SvlKvsplSmzKNUntSTDI_0n3yfNJO0joyPbIpki1yGrHscdhyPPI7sg5x_NH7Ufrxz_G-UhnyKLH9ceyx7nHN8brx_FIc0fux69HsMdrxzNHqEhmSDzHoEfkR_5HYUeiyHPIakgpyDJIOsgjSHfII8h8SKXI9si_yKvI98jkSTHJP0ktyXzJa8m7SatJ_EntSj9KMspmSrtKsMrnyz9LN0txS6xL58wozHbM-k0mzOPNLU2uTipPK88_zi7O9NDwEaA5QXMtAn28gTOL5UPhwv7BckG2Q-pEK8M1QzjCvsKyRD3EeEP1w-ZENcQmRHLEaERwRKbFa0VxxT_FLUV6RWfFs0W-RafF8UX6RePGLEYuRirGKEYnxilGLMYxxjfGPMY5xirGbsa2RrbGosbvRvvG6Ec0Rz9HKkd0x3xHYEetR75Hv8e9x6DH40fkR-TH5Efix-VH6cfix_ZHtMegR-PBaI85FecKtwKkguWDbgP-A64DeoL1AmcB-4E6ALkAXIbJ0N1bYoLxOcHhIMVvPIM7cAHzb8N0c4KwfwGv5wEy88Cw9IBhYQBiSTkIqY0ihvgLYRhwF7IUtZP8EbUSp5Tmk7YR_JFykSUSNZToE_yQNQ_gEHIQoBEzl3ggQG-Z6Q51DWyPZRCvpABrpEB8jG4Kto2lIQBgqQBnD3EB6gSzqAB2I0BiyvbL5o70muDEKdh50vcP7Yl-4YB-4AB41_eCO0Gk4sB3YUB92edXoMd1yPxc8tx11ynVMdOlzyrKvVAu1ezT-lGj0O_QPc6wzHLOpdIhUX1QMFA50LZSY1Mn0nZSM9Yk2_9YqVQ03yjnQGBcKuNAY3KAYeJAfNCvuAI9t0VqsYNt5IFp-sItfUFrfQDueoCm-cBl5ABt2nNQ9MphRyTE_cMiwjrAyjOBLgJxg7XywHX7wqdpgjYmwvEzgkAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC1mgGdtAmhshCvngnBXspOwk6wTp5OiE7qTcxNqE2ETdpMsk3wTfBNuk34TLRM7kusS9hDxSqDswGxafAuyFuCW75a-lmiWapYpleoVrhV1FSOUbxQrlbgVsZTplPKU_5TxlScVZ5VtFSeV_pb7lvqWuZb4FzUXYJehF78X6pi9GGSYaxhuGG2Yc5h4mGeYa5g1l_-Xpxeql2QXsBdlFm0V7pXjlbSVJBT4lOwU-5NzEqgS4RLjEqsSeBI9kukTLBFtET4R-BIpEn0ScxKqkvQUOJR_knOSuhP2FCeUdpRllLOUohT-lWeWfRU5E-yUqxVzFXoVf5VjFaSVpJWjlm2XZwnnYYB48wBjTDAQOxI5k3CTau3AruvC_nNDueWBpMXogbwBcgF6AWKBpAGmgagBqoGtAa8BsYG0AbcBuYGmAeoB-YG7gakB7QHwAfQB9wH7Af8B4gIkAiOCIoIhAj-B_oH8gfuB-YH4AfaB9IHzAfEB7wHtgesB6YHngeUB44HhAf8BvIG6gbiBtYG0AbEBrwGsgaoBp4GlgaKBoAG9gXsBeAF6AWYBu4F8gTyBJ4FlAWKBfwE8gTkBNoE0ATOBMwEzATIBNYEzgWyBcYDzgPABMAEvAS8BLoEuAS4BLYEyAXgAuNJk68Bh4YB9R985AH4AYIChgKQApgCngKmArACtgK-AsYCzALWAt4C5ALuAvQC_gKGA4wDlgOeA-wDlgSWA-QCrAPOA9YD3gPmA-wDmASSBdoEgAOmA5wEqgS6BMgExAWaBuAE5gPeBLYFyAXeBa4GvgfaBv4EzgXeBvYGjAekB5oIgAnaB9YGzge2CNAI6giECZ4JuAmGCugKmAqeCfAJ2gr2CpILsAvOC-wLjAyqDMwM6gyKDawNyg3sDYgOmA6mDrAOug6iD7IQlA-uDfgN6g7wDvAOohG6EoIO_guGDqwS5BOkDdgK4hL0FJgL6A2OFbYNgXqrugfXvQyRrAaWBt5khG_AdMhmomOccP5q5mCsZoRq2mL8X4Jm3GTgX-Bg3mKkYahgiGG-YJ5gqGLaYpZgtGDIZIJn-mPCYrRluGnabZZs5mj6a6RwtnL6dZJ7lHuceJJ85oEB7IQBgIgBpIsBtI4BqpEBqJQBrpcBtJoBxJ0B1KAB6KMB-KYBjKoBmq0BrrgByr4BgrMBorEBzLoB5L4B5MwB9tcBgsUBmLcB_scBsOUBgN0BhrUB2MoBvO0BzMoB0LUB3t8BlNgBiqcBjs0B1tIBypYByLkBtL0B-jaD3AOHoAiFpAaLpALNrQG7xAHbxgHRrAHBnQH9lQHdjgHvhAH7f5WBAZN5_WyfZOFg52DhW5tV01ClTIlIgULRMqsyh0WXQPkx0x_TGpE1tTW7GqUN_xzhK5cWvwGZEqEi2wiUCYcP1RiSCYYTuQ6zDNgY7hfrBogBsCOKIMQEsgqkKpIvgBbQFP4luja-O7oo3CfoNvY85ED2RuhO3k28SaZRgFuKYLBl8mrWcPR63ocBqogB1oQBhI4B8JkB2K4BgMUBsrcB-rQB4v0BhLQBjV23zwHrrQGbugGFxwGNsgHRnQGFlgHljgHrhwGZgQHreuF0926taf9j8V77WZ1V3VCtTJdIpz7pMpc6m0XBPPMvsx6dH5E4pTPNFbMNmyTtK5sPyQGjGasi6QGMCYUW2xb8DfgOqxH9Booa8hDzBvwHrCOGGbwEgg_ULN4smBHgFdAp6DjyOMwj-iiUOfI83kDuSupO4EWwSZhV_FqCYKpl7GrQcNJ2mIcBzJABxIUB6okBtJkBuqkB6sQByMEBnrABnPcBor4B01iz2AGJrwHhrwGbxwG_twHXnQGNlgHrjgHzhwGhgQHzeud0-26zaYdk9V6BWqNV4VCzTJtIxTrzMu9Bm0XZOKMsuR7NJpM40S-LErkNrSvtK5kIzwGlILshnASoB58btRLGEIIIsRELiBr4CfcG8g6sI4QSuASEFtIsziWQEaIZoi3qOMAxxiPKLJA56jzgQ-JL4EjuQ6xMhlb2Wv5fpGXmashwzHa4ggG8kAHijgHuiQHclAGapAHWxAHgywH4rwGi7AHWvwGtS-fbAfG1Ac-nAYfFAdu7AfWeAZOWAfOOAfuHAaeBAfd673SDb7dpjWT7XoVaq1XlULdMw0e_N7k0jUi7RM810yjBHv0tkTj3KdEQzxGvLskouwSRBOkk5Ry4Bi6hG8ELwBCMAbMR5gaEGv4C-wbqFagjhAuyBIgdziy-HooR5Bz2MOg4kiq8I5owjDnmPNRH4kvwQORDmlCAVvBa-F-eZeBqwnDGdth9qpABhJgB8IkBhJAByqEB8sEB3tAB7LQB9uMBvL4BiT6R2wHhwAHLpwHnugHvuwGXpAGdlgH5jgGBiAGtgQH_evV0iW-9aZNkgV-LWq9V61C9TNlDyTedPI1IzUDRNYUlyR6tNZE42yLXEOcYry7BIcEElwvrJOsVtAbLBqMb0QS-EOsFtRHWDYAa9wP_BuAcpiOABK4EiiTOLKwXhBGmIMg06DjiIrYj6jOGOcQ_5kieRsI-vkamUfpV6lr0X5Zl2mq8cMB24nyujAHQmQHGkQGajwHWnQHGvAHI0AH0vgGU3gHYugHlML3aAc_LAcenAcWwAYW8AbupAaOWAYGPAYeIAbWBAYV7-3SPb8Vpl2SFX5FatVXxUMFM8z_TN_9DjUjfPNs0ryLFIOk6lze5HN0Q_R-xLrsaxQSdEusk8w6wBscNpRugAroQ3wzxEP4T6hjdCaEE9CD0HrABwAb0KM4smhD8EO4lmDbgNLofsCW2NYI5skPmSLo-uD6mSqJR9lXkWuxfkmXUarRwuHbefMKHAb6ZAfyaAZyPAfaYAZq3AbDQAfzIAbDYAfa2Ab8j69kBvdYBw6cBpaYBmbwB364BqZYBiY8Bj4gBu4EBi3uBdZVvy2mdZItfl1q5VfVQl0y7PL04hUvZR6E5iTG3Iv0n5zrBM_UY5RCTJ7EusxPLBKEZ7yT5B6wGwRSpG5QJthDXE7kNtBfyEd8J0gLyIPQXrAGeDJQqgijSDZwT3CqYNrgtsh_-KLQ1tDr-RZhGzDn8P4BNxFGeVpBboGDKZZJr-nCEd659_oMBzJkBlKQBoJEB2JUBrrIBsNEBrosBuaIEvd0JwbwGx7AB8RakBsgDqw-DCpoDngXKB-YNhg6yBr4JuBCSEuoTvBWKF9YYoBrmG_Yh5CTmHaod1CLWJIwmwif4KMorojfkNqIkliaIMbAyrjmcROA6uinWL-I5wESWTto8qC2gN4JDnlX0UOAv3DLMRIpbmFvUMOwwkEmkX75api-cMahRvmHOS-oqpjSuX65h2CiqIopUll_YLrgYlkqqW4QglhDUTtBLgwGEI9ZQlAfyDdRJ2OMB7rcCvzjXhgOzkwOxggOx6wLVxQLVrwLFngLrjgLP8QHL4wHZ4gHbzQGHvAGtsgGdqQHRoAHFmAGPjQGZftN954QBvW35YcNu-2G7Walav1GLUdFMk0LnTLtEnTSrQY1CwTTNLb8x6zW_MI0rsynlJ6Em4ySvI4Ei3SC9H6cekx2JHIMbmRb9E7Ea0xurF7ES9w25E-MZtRLxCbcQmxi5C4kH4xfHDYUE8xSjDMUFxxCpCZ8LnwqDBbENzwi9CL8IqwftB-UGoQenBvkG5QXlBqsGyQWdBYEGhQXFBecEjwW_BOMElwS3BPED7QPnAzHTBpEDnwPrAqkCkQOkAY8GjQKPAuUB-AGfBRe_AokBkgL1A7ABxQIt1AL1ArgCiwIwggPjAb4DzwGMAegCBfYExQHqAZYCkAKEBo0BlgOuAvACpgOWA_YFmAGyBK4D9gO8BJ4E6ATEBJYF7ATCBZQF8AW8BaQG7AXcBqAGlgfWBtQHjgeYCMII5geSDLQF5gmUCsIJnhD0BOQLuhKSBdwO4hPKBd4Plhi6CYYKqhigF_IL-g2gF-Aatha8EYgVhhmAGoAbhhy0HoYfjB3aHuYh_CP6JsIn2Ca0KPIqyCymLrI3kDvUL94w9EOMRZA4okaOSrpKsFKCUcBZwlisYoJkmGeEe5Z2unXahAH-jwHGlwHInwHSaJ3VAYvUA-3uAf0NnxnlFp4C_gTVErcYowiuBKcE5RerE2fYA-UN8Rb_DaABmAOFEvcVkQuKAewCvRH1FMkKlwHMArEM7RORDL0FvAL3AtsS4Q_NB9sBtgKTCZsRkwvrBqMBvgKtCM0P8wn5BaEE0gI18w2HDP0E5wSRA_QCB-EL9wndA8MDrQODAaQDeY0JzwaTAvcB3wHDAacBjAPkA8EEuQVvAiA-WnqYAbgB1gH2AcIDygT2ATKYArgD3AP8A6AExATkBIoFrgXQBfYFnAbABuYGjAeyB9oHgAjCCs4L5gfuBpAJ-AmkCs4K-gqmC9IL_gvyEaQT8gjGB44NmA7KDu4VrBiQEKyIAriwBbSvBIhQ_VL3VPFQyU7VUsdD71idS40461q7Sekyr1DdTok0qznZTO9GuTGlMLtDq0PpN4E1my7XL_U6rTj7MIEwjS-XLqUtsyzFK9Uq6ynFKIsoxyiTJ-8kqSTJJPUj7yKVIr0h5yD9H5sftx7XHfccnRylGKsWgxzlHYcapxjXF_MUgRHpFOcajxivFIMRow25Er0YnxWhEPMKrw2PF7MVxw2RCekN5xWDE6kJ4wehEu8U9QynB60M0RTVEbEHpQjZFKUUmwmNCKUSgxWLDZsJ5w_tFfER5QqzDe8Wgxb_DacNuxWpGKkUzw-1EekZzxnBFY8TqxWBHN8bqxnjF_EX9xznHqMdox2pHfkclR-ZIpUi4yHLIq8jlyTxJJ8ltyaNKNUogSnnKckqqSuJLOMsvS3LM51ngasB86EBi4ABx33rfPF613qfeM9wpW3ZbJdptWWPZM9grVa1UOVOs0qjRf0_xzrNNsEypymbIJcchRiPEpcMowYxtgWQC9oQkha2G8IgtiWQKs4uqjKsNqQ77D6yQZ5E8EaiSaxLlE3YTuZPslCgUapSslL-Uc5RglGUUI5P6k2yTN5K9kj6Ru5EzEKiQOY9oDvSOPo1mjPEMNwt5iqCKKAlviLiH4wdwBr8F8gVsBO-EfwO9gv6CagIqAauBLoCUo8BwQLnA4UGoQinCaUKywvnDP0NiQ-NENUQ2RG9E5kUuxSVFesVuRaDF8cXhRi5GP0YvxnjGf0ZpxrJGukaiRujG78b1RvtG6UcwxyRHJMcwxzVHOMc8xz_HJEdnx2vHb8d0R3jHfUdix6fHrcezR7nHoEfnR-5H9cf9x-XILkg3SD_IKUhhAzW2APIwgfU8wSAZ4MMgwyDDIcMiQyLDI0MjwyVDJUMmwydDJUM_QuXDNUMyQyvDLEMtQy1DLkMvQy9DMEMwwzFDMcMxwzHDMcMxwzHDMcMxQzHDMUMxwzFDMUMxQzHDMUMxQzFDMcMxQzHDMcMxwzJDMkMyQzLDMsMywzPDM8MzwzTDNMM1QzVDNkM2wzbDN8M3wzhDOUM5QzpDOsM6wzvDPEM8Qz1DPUM-Qz5DPsM-wz_DP0MgQ3_DIENgQ2DDYENgw2BDYENgw2BDYEN_wyBDf8M_Qz9DP0M_Qz5DPsM-Qz3DPcM9Qz1DPMM8wzxDPEM9wyDDfEM3QzjDOsM6wzrDOsM6QzpDOkM6QzpDOcM6QznDOcM5QznDOcM5wzlDOcM5wzlDOcM5wznDOcM5wznDOkM5wzpDOkM6QzpDIEL-Cewc9ph0B7EB8IHwAe8B7oHuAe2B7QHsgeuB64HrAeoB6gHqAekB6IHogeiB54HngeeB5wHmgecB5gHmgeYB5gHmAeYB5gHmAeYB5gHmgeYB5oHmgecB5oHnAecB54HngegB54HogeaB5oHqAeuB6oHpgeoB6gHqgesB6wHrgeuB7AHsAeyB7QHtAe2B7gHuAe4B7oHvAe8B74HwAfAB8AHwgfEB8IHxgfEB8YHyAfIB8gHyAfKB8wHzAfMB84HzgfOB9AH0gfSB9IH1AfUB9YH1gfWB9oH2AfaB9wH2gfeB94H3gfeB-AH4gfgB-QH7gfuB9wH3AfkB-YH6AfmB-oH6gfsB-4H8gfyB_YH9gf8B_wHgAiCCIYIigiMCJAImgjGCMAI9gf-B6gIrAiyCLQIugjACLOsAo_2B8vRCPP2AqQy6jmaOc448DW0NJw4zDnyNrg1_DTANIg0hDGcMJo15jXYMugxvDHKL6YutDGwM6wx8i_EL7It3C3aMZQx6C7YLqItqC2KMPYvoi6ILq4txi32Lswuzi3ALcYt2i3ALYwt7CzaLLAtvi3qK6Yr1iu-K4Ys0Cz-KpopvinqKcIpjCr6KoQpxib6JtYnrieKJ-QmtCiyKLwk9CO-JcIluiXAJdAl5iWAJqAmxCbuJp4nlijQKPInmCiyKZIq4CqyK7Qs9C2gLtotzC72L-Iw0DHCMrQzqjSkNZ421DfePbA-5jXiNqg8mD24QuRHuEDyOLw9gEjeTsJE_jmIRNJTkkzaOfhHmliQRdQ9oFWmUoA74lDWV9Q7tk_UVNY_nS7zxAXvvwnBjgWnS9sMkwn_BoELpwyjCc0H6wbDBIgBd8kJ1Qe9AtgFgAf9BqcHvATICswD3QX8AfoNggiLBPoElhG-B6sCqAymFJADigLAFKYSlAGIDMQZxgr2BPIXvBmsBYwO3B6mEowIlhrgIYwNugzSIrQi-g2gEYgnviXyEZAU_CeWK_YaxBemIe4ttC-AHqAe6Cj4KuAzlDSaJpIosjHsMq409DXAN7A5uD3-PaA68DzYQcZDvEW2R-JLjFDETpRN3lCeVLxW4FiEW8ZqkG_mWLhY4m2Mf4p1nF34e7CQAcZnin-umgHgdKKJAcSRAdKOAaKXAdSTAcKcAdplpVm3pQLZ7wHfkwH7sgGJlAGrd6eRAZeWAZuBAb90yWmNbJF3_W7jYpNfz1uXWO9Uz1G_TrtLwUjTRfFCkz6vNaU2wz_lO_0z2zGrKoMh9yjtNJMuqx-VFbEf-S2TJPUMuw_dKKEhywXRC8sj7RSAAcUQnx6HAroG4RqlD5oLmQezE6YHhAzREZsCnhSRAqMJnhLQE8sHoAXgHPQMmQG0E9Ihog74BeQY1CbkGvgN1ha2J6Qt7B-4GbYj-inqLfo1njSUKvouiDjeOsA9rkCsQ7ZG0En4TLRQgFTaV8xblmTccPpt7mOwa9aAAaSVAZSIAuyuA6yuAo0WvXuPbLuKAd1yuWvBhQG1Z_thk4IBz22FVNdpsXWNZ9VR1VCnaP9l5VbNVOlSiU2xSr1Rt1LlS6NIzUb9RK9D5UGdQNk-mT3fO6M68Ti_N6kzjzCPNK821TLvL9cuwy2xLOkkhSPfLocv3yeVJvkekxzdJ8MqtyORHLEX7x_3JsMhiRa1E58guyPTGdMQ4RTtIOUdjw_rDc8cyR3DEO8L-xSNG_UTmwqxDdUYnRbNCsUIzRLNFeEPtQeXB40TyRLrC8cHhwbBDccPjQurCasHgwWNCPELzwn_BskGlQbhBasF9QS_BOkDtwPtA9cDytoC-_sB8QW5BqMGkQb9BekF1QW_BasFmQWFBfUE4QTRBL8EqwSbBIsE-QPrA9kDyQO7A6sDnQONA_8C7wLjAtUCxQK5Aq0CnQKTAoMC-QHrAd8B1QHHAbsBrwGlAZkBjQGBAXdrYVVNPzUtHxcNAQgSHCYwPEROWmJudoIBigGYAZ4BqgG0AcAByAHSAeAB6AH0Af4BiAKSAp4CqgK0AsICzALYAuIC7gL8AoYDlAOgA6wDugPIA9QD4gPwA_4DjAScBKoEugTKBNgE6gT6BIoFnAWuBcAF0gXkBfwFkAaiBrgGzAbiBv4GlgeoB8IH4gfkB4QHrAaeBpQGjAaIBoQG_gXyBeoF5AXaBdgFzgXCBboFsgWoBZ4FlgWKBYIF-ATuBOIE1gTMBMAEtASqBJwEkgSEBPgD7APeA9IDxAO4A6gDnAOOA4AD8gLiAtYCxgK4AqoCmgKKAvwB7gHcAc4BwAGuAaABkAGAAXBgUEAyIBACDx8tP01fbX2PAcUB0BS6VqaGAaiMAcSTAeihAfitAYi5AabIAYDYAdrnAe72AYiFAuKRAsycAtKzApLAAra7AoDUAsreAvjdAvDtAo7zAoj3AoqEA6r5ApCNA8KSA7bzAtKWA7KVA6L1Au6FA56TA7CAA9juAtTqApb-Aor2AvzVAvLMAszCAu62AvC5AoqpAsyIAqD2AaDiAbDMAcK0AeacAcyDAepgoDzuGIENszWzYJuSAd_LAYv-Aa-tAo3lAt-eA4HaA9W6BP2BBf2dBenZBemVBtX6Bs3OB9faB-fxB9uZCJeQCc-tCZ_qCLvyCP-jCY-_CZ_5CIO5COGYCL-2CIf_B42DB-XLBsuRBq-BBou8BfXPBNORBIvVA-WZA9vwAv-zApHtAd25AeeJAbNcyTGHCcIfpkSsY8KBAbidAaC3Af7OAd7nAZ6GAvaWAoCdAtirAuq4AsDEAtTZAtTuApTsAqLnArbsAsD-AqaRA9aFA5z3Au6MA_qYA5qBA_iFA_CTA_D6AtKJA6qFA4T0AoL0AsDrApLgAsLbAvDWApS5Aoi-AtqzAvibArKQAvSDAvb1Ae7mAaLXAdDHAb64AaiqAZChAbqWAbiKAfaEAbhZ7BcAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAUGXAakBpQGfAZkBkwGPAYcBgwF_d3NtZ2NdWVFNSUE9OTMtKSMfGRMPCwUABAgOFBgeIiYsMjY8QERKUFRaXmRobnJ4foIBhgGOAZABmAGcAaIBpgGuAbABuAG8AcAByAHMAdAB2AHcAeIB6AHsAfIB-AH8AYICiAKMApICmAKeAqICpgKsArACtgK6AsACxALIAswC0gLWAtoC3gLiAtoC1ALOAsYCwgK6ArYCsgKqAqgCoAKcApYCkAKKAoYCgAL6AfYB8AHqAeYB4AHaAdYB0AHMAcQBwgG6AbYBsgGsAaYBogGcAZgBkgGOAYgBhAF-enRwamZiWlhSTkhEPjo0MiooIhwaFA4KBgIDBwsRFRkfIycrMTU5P0NHS09VWV1jZWtvc3l7gQGFAYkBjQGTAZUBmwGfAaMBpwGrAbcBzQKdBM8EvQSnBJcEhQTxA-ED0QO_A60DnwONA_8C7QLfAtECwQKxAqMClQKHAvkB6wHdAc8BwQG1AacBmQGNAYEBcWdZTT8zJxsPAQoWIi48RlRgbHiEAZIBngGqAbYBwgHQAdwB6AH2AYICkAKeAqgCuALEAtAC4ALsAvoCiAOYA6QDtAPCA9ID3gPwA_wDjgSeBKwEvgTOBN4E8ASABZQFpAW2BcgF3AXuBYIGlgaqBsAG1gbqBoAHlAesB8QH2gf4B5IIpgjACNoI_AiYCbIJygnyCZIKqgrQCvYKkAuoC94K7gnICb4JsgmaCYQJgAnuCNQIygjACKoImAiUCIQI8AfiB9wHzAe4B7AHqAeWB4gH_Ab0BugG1gbKBsIGuAaoBpwGjgaGBvoF7gXeBdIFxgW4BawFogWSBYIF9ATmBNYEyAS2BKYElgSCBPAD3gPIA7QDnAOGA_AC1AK8AqICggLmAcQBpgGCAWA4EhVBa5sByQH9Aa8C4QKbA9EDhwTHBP8EuQX7BbcG4QanBrkFjwX7BOUEzQS3BKMEjQT7A-cD0wPDA60DnQOLA_sC6wLbAskCuwKrAp0CjwKBAvMB5QHXAckBvQGxAaUBlwGLAX9zZ1tPRTctIRcLAAwWIiw6RFBcaHR-jAGYAaQBsgG8AcoB2AHoAfIBgAKOAp4CrAK8AsoC3ALqAvoCjAOeA64DwAPUA-YD_AOQBKIEuATMBOQE_ASQBdgEEsUEjwX7BOUEzwS3BKMEjQT7A-cD0wPBA7EDnQOLA_sC6wLbAskCuwKtAp0CjQKBAvMB5wHXAckBvQGxAaUBlwGLAX9zZ1tRQzktIRcLAAwWIiw6RFBaaHR-jAGYAaQBsAG-AcoB2AHmAfIBgAKQApwCrAK8AsoC2gLqAvwCjAOcA64DwAPUA-YD_AOOBKQEtgTMBOQE_ASQBdwEGsEEjwX5BOcEzwS3BKMEjwT7A-cD0wPDA68DnQONA_sC6wLZAssCuwKtAp0CjQKDAvMB5QHXAcsBvQGxAaUBlwGLAX91Z1tPRTktIRcLAAoYIC44RFBcaHJ-jAGYAaQBsAG-AcoB2AHmAfIBgAKOApwCrAK8AsoC2gLqAvoCjAOcA64DwgPSA-YD-gOQBKIEuATKBOIE_ASUBdwEJL0EjwX5BOcE0QS3BKMEjwT7A-cD1QPBA68DnwOLA_sC6wLbAssCuwKtAp0CjwKBAvUB5QHXAckBvwGxAaUBlwGLAYEBc2dbUUU3LSMXCwAKFiIuOEROXGhygAGKAZgBpAGwAbwBygHaAeQB8gGAAo4CnAKsArwCygLaAuoC-gKKA54DrgPAA9ID5gP4A5AEpAS2BMwE4AT8BJIF4gQstwSRBfsE5QTRBLkEowSPBPsD5wPVA8EDrwOfA40D-wLrAtsCywK7Aq0CnQKPAoMC8wHlAdcBywG_AbEBpQGXAYsBgQFzZ11PRTktIxcLAAoWIiw6QlBcZnR-igGYAaQBsAG8AcoB2AHkAfIBgAKOApwCrgK6AsoC2gLoAvoCjAOcA64DwAPSA-YD-AOOBKQEuATKBOIE-gSSBeQENrMEkwX5BOUE0QS5BKMEjwT9A-cD1QPBA7EDnQONA_0C6wLbAssCuwKtAp0CkQKBAvMB5wHXAcsBvwGxAaUBlwGLAYEBc2lbUUU5LSMVDQAKFiIsOEROXGhyfooBmAGkAbABvAHKAdgB5AHyAf4BjgKeAqwCugLKAtgC6gL6AooDnAOuA8AD0gPmA_gDjgSiBLgEzATgBPgElAXoBD6tBJUF-QTlBNEEuwSjBI8E-wPpA9UDwwOvA58DjQP7AusC3QLLArsCrQKdApECgwLzAeUB2QHLAb8BsQGlAZcBjQF_dWddT0U5LyEXDQAKFiAuOEJQWmhyfowBlgGkAa4BvgHKAdYB5AHyAYACjgKcAqwCugLKAtgC6gL4AowDnAOsA8AD0gPmA_gDjASiBLoEygTgBPgEkgWmBagFkgXqBLwElgT0A9ADqgOIA-gCygKoAowC7AHQAbIBmAF6YEYqEAcjO1dvhwGjAbkB1QHtAYUCnwK7AtMC7QKHA58DuQPXA_EDiwSlBL8E3QT5BJcFsQXNBekFhwanBscG3wb_BpsHwwfhB_kHmwi5COEIgQmZCbsJ3QmFCqEKuwrdCocLqQu9C90LhQynDL0M1wyBDaENsw3LDfUNjw6XDr0O2w7fDv8OlQ-XD-8OlQ7BDfMMpwzhC6ML5QqrCvUJxwmVCekIvwiZCPMH0QetB5EH8QbZBr0GnwaNBvUF2wXLBbUFowWRBf8E8QThBM8EwwS3BKcEmwSPBIUE-QPtA-MD2wPPA8cDvwO1A60DpwOdA5cDjwOJA4ED-wL3Au8C6wLjAt0C2QLXAs8CyQLFAsMCvQK3ArcCsQKrAqsCpQKhAp8CnQKXApUCkQKRAo0CiQKHAoMCgwL_Af0B-QH5AfcB8wHzAe8B7wHrAesB6QHnAeMB5QHhAeEB3wHdAdsB3QHXAdkB2QHVAdUB0wHTAdEB0QHPAc8BzQHNAc0BywHLAcsBxwHJAckBxwHHAccBxwHFAcUBxQHDAcUBxQHDAcUBwQHFAcMBwwHDAcEBxQHBAcMBxQHBAcUBwwHDAcMBxQHFAcUBxQHFAccBxQHJAccByQHHAcsByQHLAcsBzQHNAc8BzwHRAdEB0QHTAdUB1QHXAdkB2QHbAd0B3QHfAeMB4QHlAecB5wHrAesB7QHxAfMB9QH1AfsB_QH9AYEChQKHAosCjQKPApUClwKZAp8CowKnAqsCrQKzArkCuwLDAsUCzQLRAtUC3QLlAukC8QL1Av8ChwONA5UDnwOnA7EDuQPFA88D2QPlA_ED_wOLBJcEpwS3BMcE1wTzBJsFtQW3Ba8FowWbBZkFkwWHBf8E-wT1BO0E4wTbBNcE0QTHBL8EtwSzBK0EoQSbBJMEjwSHBP8D9QPvA-sD4wPbA9MDywPFA78DtwOvA6cDoQObA5UDiwOFA_0C9wLvAusC4QLZAtMCzQLFAr8CuQKvAqsCoQKbApUCjwKHAv8B-QHxAesB4wHdAdcBzwHHAcEBuwGzAasBpQGdAZkBjwGJAYEBe3NtZV1XUUdBOTMrIx0VDQUCCBIYICgwOEBIUFhiaHJ6hAGMAZQBnAGmAbABuAHAAcwB1AHeAegB8AH8AYQCkAKYAqQCrgK6AsICrAL-AeoB7AHwAfAB8gHyAfQB9AH0AfYB9gH0AfYB9gHyAfQB8gHyAfAB8AHuAe4B7AHqAegB5gHmAeYB4AHgAeAB3AHaAdgB2AHUAdIB0gHOAcwBygHKAcYBxAHCAcABvgG6AboBuAG0AbQBsAGuAa4BqgGoAaYBpgGiAaABngGaAZoBmAGWAZQBkgGQAYwBjAGKAYgBhgGCAYIBgAF-fHp4dnRycHBsbGhmZmRgYF5cWlhWVlJQUE5KSkhGREJAPj46OjY2MjIwLioqKCYkIiAeGhoYFhQQEAwKCgYEAAADBQcJDQ8RFRcZEHa2AbQBtgG0AbYBtAG2AbYBtgG0AbQBtAG0AbQBtAGyAbIBsgGwAbABsAGwAa4BrAGuAaoBqgGqAagBqAGmAaYBpAGkAaIBogGeAaABngGcAZoBmgGYAZgBlgGUAZQBkgGQAZABjgGMAYwBigGIAYgBhgGEAYIBggGAAX5-fHp4eHZ0dHJwcGxsbGhoZmZiYmBgXlxaWlhWVFRSUFBOTEpKSEZGREJCPj4-Ojo4ODY0MjIwLi4qLCgoJiQkIiAeHhwaGhgWFhQSEBAODAoKCAgGAgQAAAEBBQUHBwkLDQ0RDw0ucoABgAF-fHx6enh2dnZydHBwcG5sampqaGZkZGJiYGBeXFpaWlZWVlJSUlBOTExKSkhGRkRCQEBAPDw8ODg2NjQyMjAuLCwsKCgmJiIkICAeHBwaGBgWFBQSEBAMDgoKCAYGBAQAAAADAwUFBwkLCw0NEQ8TExUXFxsZHR0fHyEjIyclKSkrKy8tMTEzNTU3Nzk7PT09QUFDQ0VHR0lJLQMICAgICAgIBggGBgYGBAYEBgQEBAQCBAICAgICAAIAAAIBAAABAAEBAQEDAQMDAwMDBQMFBQUFBwUHBwcHBwcJCQkJCQkLCQsLCw0LDQ0LDw0NDw8NEQ8PEQ8RERETERMTExMVExUVFRUVFxUXFxcZFxkZGRkZGxsbGxsbHR0dHR0dHx8fHx8hHyEhISMhIyMjIyMlJSUlJSU7Y315d3NxbWtpZWNhXV1ZV1VRUU1LS0dFQ0M_PTs5OTU1My8vLSspKSUlIyEfHR0bFxkVExMPDw0NCQkFBQMBAQICBgYICgwOEBIUFhgaHB4iIiQoKiwuMjQ2ODxAQEZGSk5SVFhaYGJmam5ydnx-hAGIAY4BkgGWAZwBoAGoAawBsgG4Ab4BwgHKAdIB2AHeAeQB7AH0AfoBggKMApACmgKkAqoCsgK-AsQCzgLWAuIC6ALuAtICsgKqAqQCoAKcApYCkgKMAooChAKAAv4B-gH2AfIB8AHsAeoB5gHkAd4B3gHeAdgB1gHUAdQB0AHMAcwBzAHIAcQBxgHEAcIBwAG-Ab4BvAG8AboBuAG4AbYBuAG0AbQBtAGyAbIBsgGyAbABsAGwAbABsAGuAbABsAGuAbABsAGwAbABsAGwAbIBsgGyAbIBtAG0AbYBuAG2AbgBugG8AbwBvgHAAcABxAHGAcYBygHKAc4B0AHSAdYB2AHcAd4B4AHmAegB6gHwAfQB-gH8AYAChgKKApAClAKcAqACpgKsArQCuALCAsYC0ALWAt4C5gLQA_oFugeoB4gH5gbOBrQGlgb8BeIFzAW2BZ4FhgXwBNwEyAS0BKAEjgT8A-oD2gPIA7gDqAOaA4wD_ALsAuAC0gLEArgCrAKgApIChgL8AfAB5gHYAc4BxgG6Aa4BpAGcAZIBhgF-dGpgWE5EPDIoIBgOBAULFx8pMTtFT1lha3d_iQGVAZ8BqwGzAb8BywHXAeMB7wH5AYcClQKjAq8CvQLLAtkC6QL5AokDmQOrA70DzwPhA_MDiQSdBLMEzQThBPkEkQWrBccFgwSjAQ0PExUZHR8hJSkpLTEzNzc9PUFDR0lLTVFTVVlZXV9jY2dpbW1xc3V3e31_gQGDAYcBhwGLAY8BkQGTAZUBlwGZAZ8BnwGjAaMBqQGpAa8BrwGzAbUBtwG9Ab0BwQHFAccBywHNAdEB1QHZAdsB3QHjAeUB6wHrAfEB9QH7AfsBgQKFAosCjQKTApUCnQKjAqUCqQKxArUCvQK_AscCywLTAtkC3wLnAu0C8wL7AoEDiwORA5sDoQOtA7UDvQPHA9ED"
	};
	/* TABLES:END */

	/* ---------- ghosts, records, formatting ---------- */
	H.GHOST_DT = 0.05;
	// a ghost = {t: lap time, s: [...], x: [...]} sampled every GHOST_DT from the lap's start
	H.ghostAt = function (tr, g, t) {
		if (!g || !g.s || !g.s.length) return null;
		var f = t / H.GHOST_DT, i = Math.floor(f);
		if (i >= g.s.length - 1) return { s: g.s[g.s.length - 1], x: g.x[g.x.length - 1], end: true };
		if (i < 0) return { s: g.s[0], x: g.x[0] };
		f -= i;
		var d = H.wrapD(tr, g.s[i + 1] - g.s[i]);
		return { s: ((g.s[i] + d * f) % tr.L + tr.L) % tr.L, x: g.x[i] + (g.x[i + 1] - g.x[i]) * f };
	};
	H.packGhost = function (g) { return { t: Math.round(g.t * 1000) / 1000, s: g.s.map(function (v) { return Math.round(v * 10) / 10; }), x: g.x.map(function (v) { return Math.round(v * 100) / 100; }) }; };
	H.ghostOk = function (tr, g) {
		if (!g || !(g.t > 5) || !g.s || !g.x || g.s.length !== g.x.length || g.s.length < 50) return false;
		if (Math.abs(g.s.length * H.GHOST_DT - g.t) > 0.2) return false;
		for (var i = 0; i < g.s.length; i++) if (!isFinite(g.s[i]) || !isFinite(g.x[i]) || Math.abs(g.x[i]) > tr.width) return false;
		return true;
	};
	H.addBest = function (list, entry, max) {
		list = (list || []).slice(); list.push(entry);
		list.sort(function (a, b) { return a.t - b.t || (a.d || 0) - (b.d || 0); });
		return list.slice(0, max || 10);
	};
	H.fmt = function (sec) {
		if (!(sec >= 0) || !isFinite(sec)) return "--:--.---";
		var ms = Math.round(sec * 1000), m = Math.floor(ms / 60000), s = Math.floor(ms / 1000) % 60, r = ms % 1000;
		return m + ":" + (s < 10 ? "0" : "") + s + "." + (r < 100 ? (r < 10 ? "00" : "0") : "") + r;
	};
	H.kmh = function (v) { return Math.round(v * 3.6); };
	H.ordinal = function (n) { var s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
	// a simple top view of the track for the minimap: points scaled into a w x h box
	H.mapPoints = function (tr, w, h, pad) {
		var minx = 1e9, maxx = -1e9, minz = 1e9, maxz = -1e9, i;
		for (i = 0; i < tr.N; i++) { var x = tr.P[i * 3], z = tr.P[i * 3 + 2]; if (x < minx) minx = x; if (x > maxx) maxx = x; if (z < minz) minz = z; if (z > maxz) maxz = z; }
		pad = pad || 6;
		var k = Math.min((w - 2 * pad) / (maxx - minx || 1), (h - 2 * pad) / (maxz - minz || 1));
		var ox = (w - (maxx - minx) * k) / 2 - minx * k, oz = (h - (maxz - minz) * k) / 2 - minz * k;
		return { k: k, ox: ox, oz: oz, map: function (x, z) { return [x * k + ox, z * k + oz]; } };
	};

	root.MESHover = H;
	if (typeof module !== "undefined" && module.exports) module.exports = H;
})(typeof window !== "undefined" ? window : globalThis);

/* MES Hover Racer: the 3D view (window.HR3D). Only drawing: it reads the race from lib.js (window.MESHover).
   three.js 0.170.0 from jsDelivr (unpkg fallback). World units = metres, y up (the tracks are built that way).
   API: HR3D.create(box) -> Promise<view>; view.setTrack(tr); view.setShips(race); view.draw(race, o {cam, ghost, dt, lines, shake});
   view.size(w, h); view.dispose(). */
(function () {
	"use strict";
	if (typeof document === "undefined" || typeof window === "undefined") return;
	var THREE = null, loading = null, GLOW = null;
	var URLS = ["https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js", "https://unpkg.com/three@0.170.0/build/three.module.min.js"];
	function load() {
		if (THREE) return Promise.resolve(THREE);
		if (loading) return loading;
		var imp = new Function("u", "return import(u)");
		loading = imp(URLS[0]).catch(function () { return imp(URLS[1]); }).then(function (m) { THREE = m; return m; }, function (e) { loading = null; throw e; });
		return loading;
	}
	var THEMES = {
		sunset: { sky: ["#1b1440", "#7a2d6b", "#f0784a", "#ffd39a"], fog: 0x6a3550, fogFar: 2600, edge: "#ff8a3d", edge2: "#ffd36b", surf: "#2a2230", floor: 0x3a2228, sun: 0xffc27a, amb: 0xffd7c2, ground: "desert" },
		space: { sky: ["#000004", "#03041a", "#0a0f33", "#101848"], fog: 0x05061a, fogFar: 5000, edge: "#47d7ff", edge2: "#b6f3ff", surf: "#161c2c", floor: null, sun: 0xdde8ff, amb: 0x9fb2ff, ground: "planet" },
		city: { sky: ["#05020f", "#140a2e", "#2a0f45", "#4a1757"], fog: 0x1a0b2c, fogFar: 2400, edge: "#ff3fb4", edge2: "#59f3ff", surf: "#1a1424", floor: 0x0d0a16, sun: 0xc9b6ff, amb: 0x8a7cff, ground: "city" },
		aurora: { sky: ["#01040c", "#06142a", "#0d2a3d", "#1f4a52"], fog: 0x0b2232, fogFar: 3000, edge: "#5dffb0", edge2: "#c4fff0", surf: "#18222c", floor: 0xcfe6f2, sun: 0xd8f6ff, amb: 0x9fd8ff, ground: "snow" }
	};
	var THEME_OF = { mesa: "sunset", orbit: "space", coil: "city", aurora: "aurora" };

	function canvasTex(w, h, draw) {
		var c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h);
		var t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
	}
	function hex(c) { return typeof c === "string" ? parseInt(c.slice(1), 16) : c; }

	function View(box) {
		this.box = box;
		var r = this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
		r.setPixelRatio(Math.min(window.devicePixelRatio || 1, (window.matchMedia && matchMedia("(pointer: coarse)").matches) ? 1.5 : 2));
		r.outputColorSpace = THREE.SRGBColorSpace;
		r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
		box.appendChild(r.domElement); r.domElement.style.display = "block"; r.domElement.style.width = "100%"; r.domElement.style.height = "100%";
		this.scene = new THREE.Scene();
		this.cam = new THREE.PerspectiveCamera(72, 1, 0.3, 9000);
		this.scene.add(this.cam);
		this.camPos = new THREE.Vector3(); this.camUp = new THREE.Vector3(0, 1, 0); this.camLook = new THREE.Vector3(); this.camInit = false;
		this.fov = 72;
		this.trackGroup = null; this.shipMeshes = []; this.t = 0;
		this._fr = { P: [0, 0, 0], T: [0, 0, 0], U: [0, 0, 0], R: [0, 0, 0] };
		this.lines = this.makeLines();
		this.cam.add(this.lines);
	}
	View.prototype.size = function (w, h) {
		if (!w || !h) return;
		this.renderer.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
	};

	/* ---------- the track and its world ---------- */
	View.prototype.setTrack = function (tr) {
		var H = window.MESHover, self = this;
		if (this.trackGroup) { this.scene.remove(this.trackGroup); disposeTree(this.trackGroup); }
		var g = this.trackGroup = new THREE.Group(), th = this.theme = THEMES[THEME_OF[tr.id]] || THEMES.sunset;
		this.tr = tr; this.camInit = false;
		var s = this.scene;
		s.fog = new THREE.Fog(th.fog, 400, th.fogFar);
		// lights
		g.add(new THREE.HemisphereLight(th.amb, 0x202030, 1.4));
		var sun = new THREE.DirectionalLight(th.sun, 2.2); sun.position.set(-0.5, 1, 0.3); g.add(sun);
		var low = new THREE.DirectionalLight(hex(th.edge), 0.7); low.position.set(0.4, -1, -0.2); g.add(low);   // lights the underside of loops
		// sky
		var skyTex = canvasTex(16, 512, function (c, w, h) {
			var gr = c.createLinearGradient(0, 0, 0, h); th.sky.forEach(function (col, i) { gr.addColorStop(i / (th.sky.length - 1), col); });
			c.fillStyle = gr; c.fillRect(0, 0, w, h);
		});
		var sky = new THREE.Mesh(new THREE.SphereGeometry(7000, 32, 16), new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, depthWrite: false }));
		sky.renderOrder = -10; g.add(sky); this.sky = sky;
		// bounds
		var minY = 1e9, cx = 0, cz = 0, maxR = 0, i;
		for (i = 0; i < tr.N; i++) { minY = Math.min(minY, tr.P[i * 3 + 1] - 50); cx += tr.P[i * 3]; cz += tr.P[i * 3 + 2]; }
		cx /= tr.N; cz /= tr.N;
		for (i = 0; i < tr.N; i++) maxR = Math.max(maxR, Math.hypot(tr.P[i * 3] - cx, tr.P[i * 3 + 2] - cz));
		this.center = [cx, cz];
		if (th.ground !== "planet") {
			var groundTex = canvasTex(512, 512, function (c, w, h) {
				c.fillStyle = "#" + th.floor.toString(16).padStart(6, "0"); c.fillRect(0, 0, w, h);
				for (var k = 0; k < 2200; k++) { c.fillStyle = "rgba(255,255,255," + (Math.random() * 0.07) + ")"; var r2 = Math.random() * 3; c.fillRect(Math.random() * w, Math.random() * h, r2, r2); }
				if (th.ground === "desert") for (k = 0; k < 40; k++) { c.strokeStyle = "rgba(0,0,0,0.12)"; c.lineWidth = 3; c.beginPath(); var y = Math.random() * h; c.moveTo(0, y); c.bezierCurveTo(w / 3, y + 20, w * 2 / 3, y - 20, w, y); c.stroke(); }
				if (th.ground === "city") { c.strokeStyle = "rgba(255,80,190,0.25)"; c.lineWidth = 2; for (k = 0; k <= 8; k++) { c.beginPath(); c.moveTo(k * w / 8, 0); c.lineTo(k * w / 8, h); c.stroke(); c.beginPath(); c.moveTo(0, k * h / 8); c.lineTo(w, k * h / 8); c.stroke(); } }
			});
			groundTex.wrapS = groundTex.wrapT = THREE.RepeatWrapping; groundTex.repeat.set(40, 40);
			var ground = new THREE.Mesh(new THREE.PlaneGeometry(16000, 16000), new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.95, metalness: 0 }));
			ground.rotation.x = -Math.PI / 2; ground.position.set(cx, minY - (th.ground === "city" ? 120 : 40), cz); g.add(ground);
		}
		var rng = mulberry(tr.N * 7 + tr.L);
		if (th.ground === "desert") {          // mesas on the horizon
			var mm = new THREE.MeshStandardMaterial({ color: 0x8a3c2e, roughness: 1, flatShading: true });
			for (i = 0; i < 46; i++) {
				var a = rng() * Math.PI * 2, d = maxR + 400 + rng() * 2400, hh = 60 + rng() * 260, rr = 80 + rng() * 260;
				var m = new THREE.Mesh(new THREE.CylinderGeometry(rr * 0.8, rr, hh, 7), mm); m.position.set(cx + Math.cos(a) * d, minY - 40 + hh / 2, cz + Math.sin(a) * d); m.rotation.y = rng() * 3; g.add(m);
			}
			var sunDisc = new THREE.Mesh(new THREE.CircleGeometry(380, 40), new THREE.MeshBasicMaterial({ color: 0xffb36b, fog: false })); sunDisc.position.set(cx - 5200, minY + 500, cz + 2400); sunDisc.lookAt(cx, minY, cz); g.add(sunDisc);
		}
		if (th.ground === "planet" || th.ground === "aurora" || th.ground === "snow" || th.ground === "city") {     // stars
			var sp = [], n = th.ground === "planet" ? 5000 : 1800;
			for (i = 0; i < n; i++) { var u = rng() * 2 - 1, ph = rng() * Math.PI * 2, q = Math.sqrt(1 - u * u); if (th.ground !== "planet" && u < 0.05) continue; sp.push(q * Math.cos(ph) * 6500, u * 6500, q * Math.sin(ph) * 6500); }
			var sg = new THREE.BufferGeometry(); sg.setAttribute("position", new THREE.Float32BufferAttribute(sp, 3));
			var stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.85 }));
			g.add(stars); this.stars = stars;
		} else this.stars = null;
		if (th.ground === "planet") {
			var pTex = canvasTex(1024, 512, function (c, w, h) {
				var gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, "#1d4fa8"); gr.addColorStop(0.5, "#2f7fd8"); gr.addColorStop(1, "#163d86"); c.fillStyle = gr; c.fillRect(0, 0, w, h);
				for (var k = 0; k < 90; k++) { c.fillStyle = "rgba(60,140,80," + (0.3 + Math.random() * 0.4) + ")"; c.beginPath(); c.ellipse(Math.random() * w, h * 0.2 + Math.random() * h * 0.6, 20 + Math.random() * 90, 10 + Math.random() * 40, Math.random() * 3, 0, 7); c.fill(); }
				for (k = 0; k < 160; k++) { c.fillStyle = "rgba(255,255,255," + (0.15 + Math.random() * 0.35) + ")"; c.beginPath(); c.ellipse(Math.random() * w, Math.random() * h, 30 + Math.random() * 140, 4 + Math.random() * 10, 0, 0, 7); c.fill(); }
			});
			var planet = new THREE.Mesh(new THREE.SphereGeometry(2600, 64, 32), new THREE.MeshStandardMaterial({ map: pTex, roughness: 0.8, fog: false }));
			planet.position.set(cx + 800, minY - 3400, cz - 1200); g.add(planet); this.planet = planet;
			var atm = new THREE.Mesh(new THREE.SphereGeometry(2700, 64, 32), new THREE.MeshBasicMaterial({ color: 0x6fb8ff, transparent: true, opacity: 0.18, side: THREE.BackSide, fog: false, blending: THREE.AdditiveBlending }));
			atm.position.copy(planet.position); g.add(atm);
		} else this.planet = null;
		if (th.ground === "city") {           // towers with lit windows
			var winTex = canvasTex(64, 128, function (c, w, h) {
				c.fillStyle = "#07060d"; c.fillRect(0, 0, w, h);
				for (var y = 4; y < h; y += 8) for (var x = 4; x < w; x += 8) if (Math.random() < 0.45) { c.fillStyle = Math.random() < 0.5 ? "#ffcf7a" : (Math.random() < 0.5 ? "#7af0ff" : "#ff7ad2"); c.fillRect(x, y, 4, 4); }
			});
			winTex.wrapS = winTex.wrapT = THREE.RepeatWrapping;
			var bm = new THREE.MeshStandardMaterial({ color: 0x18142a, emissive: 0xffffff, emissiveMap: winTex, emissiveIntensity: 0.9, map: winTex, roughness: 0.8 });
			var bg = new THREE.BoxGeometry(1, 1, 1), inst = new THREE.InstancedMesh(bg, bm, 420), mat = new THREE.Matrix4(), q4 = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3();
			var placed = 0;
			for (i = 0; i < 2000 && placed < 420; i++) {
				var bx = cx + (rng() - 0.5) * (maxR * 2 + 2400), bz = cz + (rng() - 0.5) * (maxR * 2 + 2400), near = false;
				for (var k2 = 0; k2 < tr.N; k2 += 6) if (Math.hypot(tr.P[k2 * 3] - bx, tr.P[k2 * 3 + 2] - bz) < 70) { near = true; break; }
				if (near) continue;
				var bh = 40 + rng() * rng() * 220, bw = 24 + rng() * 40;
				sc.set(bw, bh, bw); pos.set(bx, minY - 120 + bh / 2, bz); mat.compose(pos, q4, sc); inst.setMatrixAt(placed++, mat);
			}
			inst.count = placed; g.add(inst);
		}
		if (th.ground === "snow") {          // aurora curtains
			this.auroras = [];
			var aTex = canvasTex(256, 128, function (c, w, h) {
				var gr = c.createLinearGradient(0, h, 0, 0); gr.addColorStop(0, "rgba(80,255,170,0.9)"); gr.addColorStop(0.5, "rgba(80,255,190,0.35)"); gr.addColorStop(1, "rgba(150,90,255,0)");
				c.fillStyle = gr; c.fillRect(0, 0, w, h);
				for (var x = 0; x < w; x += 3) { c.fillStyle = "rgba(0,0,0," + (Math.random() * 0.5) + ")"; c.fillRect(x, 0, 2, h); }
			});
			aTex.wrapS = THREE.RepeatWrapping;
			for (i = 0; i < 5; i++) {
				var pts = []; for (var k3 = 0; k3 <= 30; k3++) pts.push(new THREE.Vector3(cx - 4000 + k3 * 270, 0, cz - 2600 - i * 500 + Math.sin(k3 * 0.5 + i) * 400));
				var geo = ribbon(pts, 900), am = new THREE.MeshBasicMaterial({ map: aTex, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
				var mesh = new THREE.Mesh(geo, am); mesh.position.y = minY + 700; g.add(mesh); this.auroras.push(am);
			}
		} else this.auroras = null;

		// the track surface: one ribbon, double sided (you see it from below in loops)
		var N = tr.N, W = tr.width / 2, pos2 = new Float32Array((N + 1) * 2 * 3), uv = new Float32Array((N + 1) * 2 * 2), idx = [];
		for (i = 0; i <= N; i++) {
			var j = i % N, P = [tr.P[j * 3], tr.P[j * 3 + 1], tr.P[j * 3 + 2]], R = [tr.R[j * 3], tr.R[j * 3 + 1], tr.R[j * 3 + 2]];
			for (var sd = 0; sd < 2; sd++) { var k4 = sd ? W : -W; pos2.set([P[0] + R[0] * k4, P[1] + R[1] * k4, P[2] + R[2] * k4], (i * 2 + sd) * 3); uv.set([sd, i * tr.ds / 24], (i * 2 + sd) * 2); }
			if (i < N) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
		}
		var tg = new THREE.BufferGeometry(); tg.setAttribute("position", new THREE.BufferAttribute(pos2, 3)); tg.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); tg.setIndex(idx); tg.computeVertexNormals();
		var surfTex = canvasTex(256, 256, function (c, w, h) {
			c.fillStyle = th.surf; c.fillRect(0, 0, w, h);
			c.strokeStyle = "rgba(255,255,255,0.05)"; c.lineWidth = 1;
			for (var y = 0; y < h; y += 16) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
			for (var x = 0; x < w; x += 32) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); }
			c.fillStyle = th.edge; c.fillRect(0, 0, 9, h); c.fillRect(w - 9, 0, 9, h);
			c.fillStyle = th.edge2; c.fillRect(13, 0, 3, h); c.fillRect(w - 16, 0, 3, h);
			c.fillStyle = "rgba(255,255,255,0.35)"; c.fillRect(w / 2 - 2, 0, 4, h * 0.45);
			c.fillStyle = "rgba(255,255,255,0.09)"; c.fillRect(w / 3 - 1, 0, 2, h); c.fillRect(w * 2 / 3 - 1, 0, 2, h);
		});
		surfTex.wrapT = THREE.RepeatWrapping;
		var em = canvasTex(256, 16, function (c, w, h) { c.fillStyle = "#000"; c.fillRect(0, 0, w, h); c.fillStyle = th.edge; c.fillRect(0, 0, 9, h); c.fillRect(w - 9, 0, 9, h); c.fillStyle = th.edge2; c.fillRect(13, 0, 3, h); c.fillRect(w - 16, 0, 3, h); });
		var surf = new THREE.Mesh(tg, new THREE.MeshStandardMaterial({ map: surfTex, emissive: 0xffffff, emissiveMap: em, emissiveIntensity: 1.1, roughness: 0.75, metalness: 0.15, side: THREE.DoubleSide }));
		g.add(surf);
		// underside skin a little below, and the glowing side rails
		var under = this.offsetRibbon(tr, -W - 0.4, W + 0.4, -0.9, new THREE.MeshStandardMaterial({ color: 0x0c0e14, roughness: 0.8, metalness: 0.5, side: THREE.DoubleSide }));
		g.add(under);
		var railMat = new THREE.MeshBasicMaterial({ color: hex(th.edge), transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
		g.add(this.wallRibbon(tr, -W, 1.3, railMat)); g.add(this.wallRibbon(tr, W, 1.3, railMat));
		// tunnels: a glowing tube with rings
		var tunMat = new THREE.MeshBasicMaterial({ color: hex(th.edge2), transparent: true, opacity: 0.09, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
		var ringMat = new THREE.MeshBasicMaterial({ color: hex(th.edge), fog: true });
		var fr = this._fr, a0 = -1;
		for (i = 0; i <= N; i++) {
			var on = i < N && tr.tunnel[i];
			if (on && a0 < 0) a0 = i;
			if ((!on || i === N) && a0 >= 0) { g.add(this.tube(tr, a0, i, 14, 5, tunMat)); a0 = -1; }
			if (on && i % 9 === 0) {
				H.frame(tr, i * tr.ds, fr);
				var ring = new THREE.Mesh(new THREE.TorusGeometry(14, 0.35, 6, 28), ringMat);
				ring.position.set(fr.P[0] + fr.U[0] * 5, fr.P[1] + fr.U[1] * 5, fr.P[2] + fr.U[2] * 5);
				ring.quaternion.copy(trackQ(fr));
				g.add(ring);
			}
		}
		// arches every ~320 m and a start gate
		var archMat = new THREE.MeshStandardMaterial({ color: 0x2a2f3a, metalness: 0.7, roughness: 0.35, emissive: hex(th.edge), emissiveIntensity: 0.15 });
		for (var sa = 320; sa < tr.L - 100; sa += 320) {
			if (tr.tunnel[Math.floor(sa / tr.ds) % N]) continue;
			H.frame(tr, sa, fr);
			var arch = new THREE.Mesh(new THREE.TorusGeometry(W + 2.5, 0.7, 6, 24, Math.PI), archMat);
			arch.position.set(fr.P[0], fr.P[1], fr.P[2]);
			arch.quaternion.copy(trackQ(fr));
			g.add(arch);
		}
		H.frame(tr, 0, fr);
		// start / finish: checkered line on the track and a gantry over it (all in the track frame, right-handed:
		// x = R, y = U, z = -T, so the banner faces the oncoming ships)
		var gq = trackQ(fr), at = function (x, h, t) { return new THREE.Vector3(fr.P[0] + fr.R[0] * x + fr.U[0] * h + fr.T[0] * t, fr.P[1] + fr.R[1] * x + fr.U[1] * h + fr.T[1] * t, fr.P[2] + fr.R[2] * x + fr.U[2] * h + fr.T[2] * t); };
		var check = canvasTex(256, 32, function (c, w, h) { for (var x = 0; x < 16; x++) for (var y = 0; y < 2; y++) { c.fillStyle = (x + y) % 2 ? "#111" : "#f4f4f4"; c.fillRect(x * 16, y * 16, 16, 16); } });
		var lineM = new THREE.Mesh(new THREE.PlaneGeometry(tr.width, 4), new THREE.MeshBasicMaterial({ map: check, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
		lineM.position.copy(at(0, 0.06, 0));
		lineM.quaternion.copy(gq).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2));
		g.add(lineM);
		var gw = tr.width + 6, gh = 12, postX = W + 2.2;
		var gateTex = canvasTex(1024, 128, function (c, w, h) {
			var gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, "#151a28"); gr.addColorStop(1, "#06080e"); c.fillStyle = gr; c.fillRect(0, 0, w, h);
			for (var x = 0; x < w; x += 16) { c.fillStyle = (x / 16) % 2 ? "#111" : "#f4f4f4"; c.fillRect(x, 0, 16, 10); c.fillStyle = (x / 16) % 2 ? "#f4f4f4" : "#111"; c.fillRect(x, h - 10, 16, 10); }
			c.fillStyle = th.edge2; c.font = "900 66px system-ui, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
			c.shadowColor = th.edge; c.shadowBlur = 18; c.fillText("MES HOVER RACER", w / 2, h / 2 + 3);
		});
		var bannerMat = new THREE.MeshBasicMaterial({ map: gateTex, side: THREE.FrontSide, fog: false });
		[0.55, -0.55].forEach(function (off, k) {        // front face (seen on the way in) and back face (seen in the mirror of the far camera)
			var bn = new THREE.Mesh(new THREE.PlaneGeometry(gw - 1, 3.4), bannerMat);
			bn.position.copy(at(0, gh - 1.9, -off));
			bn.quaternion.copy(gq); if (k) bn.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI));
			g.add(bn);
		});
		var beam = new THREE.Mesh(new THREE.BoxGeometry(gw + 1.6, 4.2, 1), archMat); beam.position.copy(at(0, gh - 1.9, 0)); beam.quaternion.copy(gq); g.add(beam);
		var postTex = canvasTex(32, 256, function (c, w, h) { for (var y = 0; y < h; y += 32) { c.fillStyle = (y / 32) % 2 ? "#111" : "#f4f4f4"; c.fillRect(0, y, w, 32); } });
		postTex.wrapT = THREE.RepeatWrapping;
		var postMat = new THREE.MeshStandardMaterial({ map: postTex, roughness: 0.5, metalness: 0.2 });
		[-1, 1].forEach(function (sd2) {
			var post = new THREE.Mesh(new THREE.BoxGeometry(1.4, gh + 0.4, 1.4), postMat);
			post.position.copy(at(sd2 * postX, gh / 2 - 0.2, 0)); post.quaternion.copy(gq); g.add(post);
			var lamp = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.5, 1.8), new THREE.MeshBasicMaterial({ color: hex(th.edge) }));
			lamp.position.copy(at(sd2 * postX, gh + 0.25, 0)); lamp.quaternion.copy(gq); g.add(lamp);
		});
		// boost pads
		var padTex = canvasTex(64, 128, function (c, w, h) {
			c.clearRect(0, 0, w, h); c.fillStyle = "rgba(255,240,120,0.25)"; c.fillRect(0, 0, w, h);
			c.fillStyle = "#ffe34a"; for (var y = 0; y < 2; y++) { c.beginPath(); var o = y * 64; c.moveTo(6, o + 50); c.lineTo(w / 2, o + 14); c.lineTo(w - 6, o + 50); c.lineTo(w - 6, o + 62); c.lineTo(w / 2, o + 28); c.lineTo(6, o + 62); c.closePath(); c.fill(); }
		});
		padTex.wrapT = THREE.RepeatWrapping; this.padTex = padTex;
		var padMat = new THREE.MeshBasicMaterial({ map: padTex, transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
		tr.pads.forEach(function (pd) {
			var geo = self.padGeo(tr, pd);
			g.add(new THREE.Mesh(geo, padMat));
		});
		this.scene.add(g);
	};
	View.prototype.offsetRibbon = function (tr, x0, x1, h, mat) {
		var N = tr.N, pos = new Float32Array((N + 1) * 6), idx = [];
		for (var i = 0; i <= N; i++) {
			var j = i % N;
			for (var sd = 0; sd < 2; sd++) { var x = sd ? x1 : x0; for (var c = 0; c < 3; c++) pos[(i * 2 + sd) * 3 + c] = tr.P[j * 3 + c] + tr.R[j * 3 + c] * x + tr.U[j * 3 + c] * h; }
			if (i < N) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
		}
		var g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
		return new THREE.Mesh(g, mat);
	};
	View.prototype.wallRibbon = function (tr, x, hgt, mat) {
		var N = tr.N, pos = new Float32Array((N + 1) * 6), idx = [];
		for (var i = 0; i <= N; i++) {
			var j = i % N;
			for (var sd = 0; sd < 2; sd++) { var h = sd ? hgt : 0; for (var c = 0; c < 3; c++) pos[(i * 2 + sd) * 3 + c] = tr.P[j * 3 + c] + tr.R[j * 3 + c] * x + tr.U[j * 3 + c] * h; }
			if (i < N) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
		}
		var g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setIndex(idx);
		return new THREE.Mesh(g, mat);
	};
	View.prototype.tube = function (tr, a, b, rad, lift, mat) {
		var segs = 18, pos = [], idx = [], n = 0;
		for (var i = a; i <= b; i++) {
			var j = i % tr.N;
			for (var k = 0; k <= segs; k++) {
				var ang = k / segs * Math.PI * 2, cs = Math.cos(ang), sn = Math.sin(ang);
				for (var c = 0; c < 3; c++) pos.push(tr.P[j * 3 + c] + tr.U[j * 3 + c] * (lift + sn * rad) + tr.R[j * 3 + c] * cs * rad);
			}
			if (i < b) for (k = 0; k < segs; k++) { var p = n * (segs + 1) + k, q = p + segs + 1; idx.push(p, q, p + 1, p + 1, q, q + 1); }
			n++;
		}
		var g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
		return new THREE.Mesh(g, mat);
	};
	View.prototype.padGeo = function (tr, pd) {
		var H = window.MESHover, fr = this._fr, pos = [], uv = [], idx = [], steps = 6;
		for (var k = 0; k <= steps; k++) {
			var s = pd.s + pd.len * k / steps; H.frame(tr, s, fr);
			[-1, 1].forEach(function (sd) { var x = pd.x + sd * pd.w / 2; for (var c = 0; c < 3; c++) pos.push(fr.P[c] + fr.R[c] * x + fr.U[c] * 0.06); uv.push(sd < 0 ? 0 : 1, k / steps); });
			if (k < steps) idx.push(k * 2, k * 2 + 2, k * 2 + 1, k * 2 + 1, k * 2 + 2, k * 2 + 3);
		}
		var g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
		return g;
	};

	/* ---------- ships ---------- */
	function shipModel(spec, ghost) {
		var g = new THREE.Group();
		var shape = new THREE.Shape();      // top view, nose at +y (becomes +z)
		shape.moveTo(0, 2.9); shape.lineTo(0.55, 1.6); shape.lineTo(1.35, -0.6); shape.lineTo(1.3, -2.2); shape.lineTo(0.5, -2.0); shape.lineTo(0, -2.3); shape.lineTo(-0.5, -2.0); shape.lineTo(-1.3, -2.2); shape.lineTo(-1.35, -0.6); shape.lineTo(-0.55, 1.6); shape.closePath();
		var body = new THREE.ExtrudeGeometry(shape, { depth: 0.42, bevelEnabled: true, bevelThickness: 0.16, bevelSize: 0.14, bevelSegments: 2 });
		body.rotateX(Math.PI / 2); body.translate(0, 0.45, 0);
		var mats = ghost ? { b: new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.28, depthWrite: false }) } : {
			b: new THREE.MeshStandardMaterial({ color: spec.body, metalness: 0.55, roughness: 0.32 }),
			t: new THREE.MeshStandardMaterial({ color: spec.trim, metalness: 0.4, roughness: 0.4 }),
			c: new THREE.MeshStandardMaterial({ color: 0x0a1626, metalness: 0.9, roughness: 0.08, emissive: spec.glow, emissiveIntensity: 0.12 })
		};
		var bm = new THREE.Mesh(body, mats.b); g.add(bm);
		g.userData.flashMats = ghost ? [] : [mats.b, mats.t];
		if (!ghost) {
			var stripe = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.06, 4.2), mats.t); stripe.position.set(0, 0.65, -0.1); g.add(stripe);
			var can = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 10), mats.c); can.scale.set(0.85, 0.55, 1.9); can.position.set(0, 0.72, 0.5); g.add(can);
			[-1, 1].forEach(function (sd) {
				var fin = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.7, 1.1), mats.t); fin.position.set(sd * 1.05, 0.85, -1.5); fin.rotation.z = sd * 0.35; g.add(fin);
				var pod = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 1.6, 10), mats.b); pod.rotation.x = Math.PI / 2; pod.position.set(sd * 0.95, 0.42, -1.6); g.add(pod);
			});
		}
		// engine glow (scaled with thrust / boost)
		var glowTex = GLOW || (GLOW = canvasTex(64, 64, function (c, w, h) { var gr = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.3, "rgba(255,255,255,0.6)"); gr.addColorStop(1, "rgba(255,255,255,0)"); c.fillStyle = gr; c.fillRect(0, 0, w, h); }));
		var glows = [];
		[-1, 1].forEach(function (sd) {
			var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: ghost ? 0x9fe8ff : spec.glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: ghost ? 0.4 : 1 }));
			sp.position.set(sd * 0.95, 0.42, -2.5); sp.scale.set(1.4, 1.4, 1); sp.userData.col = ghost ? 0x9fe8ff : spec.glow; g.add(sp); glows.push(sp);
		});
		g.userData.glows = glows;
		// soft shadow-like glow under the ship
		if (!ghost) {
			var under = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 5), new THREE.MeshBasicMaterial({ map: glowTex, color: spec.glow, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending }));
			under.rotation.x = -Math.PI / 2; under.position.y = -0.55; g.add(under);
		}
		return g;
	}
	View.prototype.setShips = function (race) {
		var self = this;
		this.shipMeshes.forEach(function (m) { self.scene.remove(m); disposeTree(m); });
		this.shipMeshes = race.ships.map(function (sh) { var m = shipModel(sh.spec, false); self.scene.add(m); return m; });
		if (!this.ghostMesh) { this.ghostMesh = shipModel(window.MESHover.SHIPS[0], true); this.scene.add(this.ghostMesh); }
		this.ghostMesh.visible = false;
		this.camInit = false;
	};
	var _m = null, _q = null, _q2 = null, _ax = null;
	View.prototype.poseShip = function (mesh, s, x, h, yaw, roll) {
		var H = window.MESHover, fr = H.frame(this.tr, s, this._fr);
		mesh.position.set(fr.P[0] + fr.R[0] * x + fr.U[0] * h, fr.P[1] + fr.R[1] * x + fr.U[1] * h, fr.P[2] + fr.R[2] * x + fr.U[2] * h);
		_m = _m || new THREE.Matrix4(); _q = _q || new THREE.Quaternion(); _q2 = _q2 || new THREE.Quaternion(); _ax = _ax || new THREE.Vector3();
		var left = [fr.U[1] * fr.T[2] - fr.U[2] * fr.T[1], fr.U[2] * fr.T[0] - fr.U[0] * fr.T[2], fr.U[0] * fr.T[1] - fr.U[1] * fr.T[0]];
		_m.makeBasis(_ax.set(left[0], left[1], left[2]).clone(), new THREE.Vector3(fr.U[0], fr.U[1], fr.U[2]), new THREE.Vector3(fr.T[0], fr.T[1], fr.T[2]));
		mesh.quaternion.setFromRotationMatrix(_m);
		_q.setFromAxisAngle(_ax.set(0, 1, 0), yaw); mesh.quaternion.multiply(_q);
		_q2.setFromAxisAngle(_ax.set(0, 0, 1), roll); mesh.quaternion.multiply(_q2);
		return fr;
	};

	/* ---------- hits: sparks, a red flash on the ship and a red glow on the rail where it was touched ---------- */
	View.prototype.hit = function (kind, ship, k) {
		var race = this.race, H = window.MESHover; if (!race || !this.tr) return;
		var i = race.ships.indexOf(ship); if (i < 0) return;
		k = Math.max(0.2, Math.min(1, k || 0.5));
		var mesh = this.shipMeshes[i]; if (mesh) mesh.userData.flash = Math.max(mesh.userData.flash || 0, 0.5 + k * 0.5);
		var W = this.tr.width / 2, side = ship.x >= 0 ? 1 : -1, fr = H.frame(this.tr, ship.s, {});
		var cx = kind === "wall" ? side * W : ship.x + side * 1.2;
		var p = [fr.P[0] + fr.R[0] * cx + fr.U[0] * 0.8, fr.P[1] + fr.R[1] * cx + fr.U[1] * 0.8, fr.P[2] + fr.R[2] * cx + fr.U[2] * 0.8];
		var again = this.t - (this.lastHit || -9) < 0.15; this.lastHit = this.t;     // scraping sends a hit every step: keep it to a trickle
		this.sparks(p, fr, ship.v, kind === "wall" ? -side : 0, again ? 3 : Math.round(18 + k * 40));
		if (kind === "wall") {
			var last = this.flashes && this.flashes[this.flashes.length - 1];
			if (again && last && Math.abs(last.s - ship.s) < 18 && last.x === side * W) last.t = 0;
			else this.railFlash(ship.s, side * W, k);
		}
		if (kind === "bump") {          // the other ship flashes too
			var best = null, bd = 1e9;
			race.ships.forEach(function (o) { if (o === ship) return; var d = Math.abs(o.s - ship.s) + Math.abs(o.x - ship.x); if (d < bd) { bd = d; best = o; } });
			if (best && bd < 12) { var m2 = this.shipMeshes[race.ships.indexOf(best)]; if (m2) m2.userData.flash = Math.max(m2.userData.flash || 0, 0.7); }
		}
	};
	View.prototype.sparks = function (p, fr, v, push, n) {
		if (!this.sparkPts) {
			var max = 400, geo = new THREE.BufferGeometry();
			geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(max * 3), 3));
			geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(max * 3), 3));
			var pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.55, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, map: GLOW, fog: false }));
			pts.frustumCulled = false; this.scene.add(pts);
			this.sparkPts = pts; this.spark = []; this.sparkMax = max;
		}
		for (var j = 0; j < n; j++) {
			if (this.spark.length >= this.sparkMax) this.spark.shift();
			var a = (Math.random() - 0.5) * 2, b = Math.random(), f = 0.55 + Math.random() * 0.4;     // carried along with the ship, thrown off the wall and up
			var vel = [0, 0, 0];
			for (var c = 0; c < 3; c++) vel[c] = fr.T[c] * v * f + fr.R[c] * (push * (4 + Math.random() * 10) + a * 5) + fr.U[c] * (2 + b * 9);
			this.spark.push({ p: p.slice(), v: vel, t: 0, life: 0.35 + Math.random() * 0.45, u: [fr.U[0], fr.U[1], fr.U[2]] });
		}
	};
	View.prototype.railFlash = function (s, x, k) {
		var tr = this.tr, H = window.MESHover, pos = [], idx = [], n = 0, fr = {}, L = 26;
		for (var d = -L; d <= L; d += 2) {
			H.frame(tr, ((s + d) % tr.L + tr.L) % tr.L, fr);
			for (var sd = 0; sd < 2; sd++) { var h = sd ? 1.6 : -0.05; for (var c = 0; c < 3; c++) pos.push(fr.P[c] + fr.R[c] * x + fr.U[c] * h); }
			if (d < L) idx.push(n * 2, n * 2 + 1, n * 2 + 2, n * 2 + 1, n * 2 + 3, n * 2 + 2);
			n++;
		}
		var geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
		var m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xff1a10, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
		this.scene.add(m);
		(this.flashes = this.flashes || []).push({ m: m, t: 0, life: 0.5 + k * 0.4, s: s, x: x });
	};
	View.prototype.stepHits = function (dt) {
		var self = this;
		this.shipMeshes.forEach(function (mesh) {
			var f = mesh.userData.flash || 0;
			if (f <= 0 && !mesh.userData.flashOn) return;
			f = Math.max(0, f - dt * 2.2); mesh.userData.flash = f;
			var pulse = f > 0 ? f * (0.75 + 0.25 * Math.sin(self.t * 40)) : 0;
			mesh.userData.flashMats.forEach(function (m) { if (!m || !m.emissive) return; m.emissive.setRGB(1, 0.08, 0.05); m.emissiveIntensity = pulse * 1.6; });
			mesh.userData.glows.forEach(function (gl) { if (pulse > 0) gl.material.color.setRGB(1, 0.25, 0.2); else gl.material.color.set(gl.userData.col); });
			mesh.userData.flashOn = f > 0;
		});
		if (this.flashes) this.flashes = this.flashes.filter(function (fl) {
			fl.t += dt; var k = 1 - fl.t / fl.life;
			if (k <= 0) { self.scene.remove(fl.m); fl.m.geometry.dispose(); fl.m.material.dispose(); return false; }
			fl.m.material.opacity = 0.75 * k * (0.7 + 0.3 * Math.sin(fl.t * 50)); return true;
		});
		if (this.sparkPts) {
			var sp = this.spark, pos = this.sparkPts.geometry.attributes.position.array, col = this.sparkPts.geometry.attributes.color.array, n = 0;
			this.spark = sp = sp.filter(function (q) { return (q.t += dt) < q.life; });
			for (var i = 0; i < sp.length; i++) {
				var q = sp[i], k = 1 - q.t / q.life;
				for (var c = 0; c < 3; c++) { q.v[c] -= q.u[c] * 22 * dt; q.v[c] *= 1 - 1.8 * dt; q.p[c] += q.v[c] * dt; pos[n * 3 + c] = q.p[c]; }
				col[n * 3] = k * 1.0 + 0.2; col[n * 3 + 1] = k * k * 0.75; col[n * 3 + 2] = k * k * k * 0.3; n++;
			}
			for (i = n; i < this.sparkMax; i++) { pos[i * 3] = pos[i * 3 + 1] = pos[i * 3 + 2] = 0; col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = 0; }
			this.sparkPts.geometry.attributes.position.needsUpdate = true; this.sparkPts.geometry.attributes.color.needsUpdate = true;
			this.sparkPts.visible = n > 0;
		}
	};

	/* ---------- speed lines (in camera space) ---------- */
	View.prototype.makeLines = function () {
		var n = 160, pos = new Float32Array(n * 6), seeds = [];
		for (var i = 0; i < n; i++) { var a = Math.random() * Math.PI * 2, r = 3 + Math.random() * 9; seeds.push([Math.cos(a) * r, Math.sin(a) * r * 0.7, -Math.random() * 120]); }
		var g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
		var l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, fog: false }));
		l.userData.seeds = seeds; l.frustumCulled = false; l.renderOrder = 5;
		return l;
	};
	View.prototype.stepLines = function (v, dt, on, boost) {
		var l = this.lines, seeds = l.userData.seeds, pos = l.geometry.attributes.position.array;
		var k = on ? Math.max(0, Math.min(1, (v - 60) / 70)) : 0;
		l.material.opacity = k * (boost ? 0.55 : 0.32);
		l.visible = k > 0.01;
		if (!l.visible) return;
		var len = 2 + v * 0.06 * (boost ? 1.6 : 1);
		for (var i = 0; i < seeds.length; i++) {
			var s = seeds[i]; s[2] += v * dt * 1.3;
			if (s[2] > 2) { var a = Math.random() * Math.PI * 2, r = 3.5 + Math.random() * 9; s[0] = Math.cos(a) * r; s[1] = Math.sin(a) * r * 0.7; s[2] = -100 - Math.random() * 30; }
			pos[i * 6] = s[0]; pos[i * 6 + 1] = s[1]; pos[i * 6 + 2] = s[2]; pos[i * 6 + 3] = s[0]; pos[i * 6 + 4] = s[1]; pos[i * 6 + 5] = s[2] - len;
		}
		l.geometry.attributes.position.needsUpdate = true;
	};

	/* ---------- draw one frame ---------- */
	View.prototype.draw = function (race, o) {
		var H = window.MESHover, dt = Math.min(0.05, o.dt || 0.016), self = this;
		this.t += dt; this.race = race;
		this.stepHits(dt);
		if (this.padTex) this.padTex.offset.y -= dt * 1.6;
		if (this.auroras) this.auroras.forEach(function (m, i) { m.opacity = 0.35 + 0.25 * Math.sin(self.t * 0.4 + i * 1.3); m.map.offset.x += dt * 0.004 * (i + 1); });
		if (this.planet) this.planet.rotation.y += dt * 0.004;
		race.ships.forEach(function (sh, i) {
			var mesh = self.shipMeshes[i]; if (!mesh) return;
			// the ship sits flat on the track (its up = the track's up); steering only leans and turns it a little, and less
			// in loops and over crests, where the track itself curves up / down hard (a lean there looked like the ship was off the track)
			var ti = Math.floor(((sh.s % self.tr.L) + self.tr.L) % self.tr.L / self.tr.ds) % self.tr.N, ku = Math.abs(self.tr.kU[ti] || 0);
			var flat = Math.max(0.25, 1 - ku * 30);
			var bob = Math.sin(self.t * 3 + i) * 0.07 * flat, yawT = (Math.atan2(sh.vx, Math.max(8, sh.v)) * 0.6 + sh.steer * 0.05) * flat;
			var rollT = (sh.steer * 0.22 + (sh.inp.abR - sh.inp.abL) * 0.09) * flat, ud = mesh.userData, kk = 1 - Math.exp(-dt * 10);
			ud.yaw = ud.yaw == null ? yawT : ud.yaw + (yawT - ud.yaw) * kk; ud.roll = ud.roll == null ? rollT : ud.roll + (rollT - ud.roll) * kk;
			self.poseShip(mesh, sh.s, sh.x, 0.95 + bob, -ud.yaw, ud.roll);
			var thr = sh.inp.th ? 1 : 0.35, b = sh.boost > 0 ? 1.8 : 1;
			mesh.userData.glows.forEach(function (gl) { var k = (1 + thr * 0.7) * (b > 1 ? 1.45 : 1) * (0.9 + Math.random() * 0.2); gl.scale.set(0.85 * k, 0.85 * k, 1); });
			mesh.visible = !(sh === race.me && o.cam === "cockpit");
		});
		if (o.ghost && this.ghostMesh) { this.ghostMesh.visible = true; this.poseShip(this.ghostMesh, o.ghost.s, o.ghost.x, 0.95, 0, 0); }
		else if (this.ghostMesh) this.ghostMesh.visible = false;
		// camera
		var me = race.me, fr = H.frame(this.tr, me.s, this._fr), cam = this.cam;
		var base = new THREE.Vector3(fr.P[0] + fr.R[0] * me.x, fr.P[1] + fr.R[1] * me.x, fr.P[2] + fr.R[2] * me.x);
		var T = new THREE.Vector3(fr.T[0], fr.T[1], fr.T[2]), U = new THREE.Vector3(fr.U[0], fr.U[1], fr.U[2]), R = new THREE.Vector3(fr.R[0], fr.R[1], fr.R[2]);
		var spd = me.v / 118, want = new THREE.Vector3(), look = new THREE.Vector3(), mode = o.cam || "chase";
		if (mode === "cockpit") {
			want.copy(base).addScaledVector(U, 1.75).addScaledVector(T, 0.6);
			var f2 = H.frame(this.tr, me.s + 40, {});
			look.set(f2.P[0] + f2.R[0] * me.x + f2.U[0] * 1.5, f2.P[1] + f2.R[1] * me.x + f2.U[1] * 1.5, f2.P[2] + f2.R[2] * me.x + f2.U[2] * 1.5);
		} else {
			var back = mode === "far" ? 17 : 9 + spd * 1.5, up = mode === "far" ? 6.5 : 3.1;
			var fb = H.frame(this.tr, me.s - back, {});
			want.set(fb.P[0] + fb.R[0] * me.x * 0.85 + fb.U[0] * up, fb.P[1] + fb.R[1] * me.x * 0.85 + fb.U[1] * up, fb.P[2] + fb.R[2] * me.x * 0.85 + fb.U[2] * up);
			look.copy(base).addScaledVector(T, 14).addScaledVector(U, 1.4);
		}
		if (!this.camInit || o.snap) { this.camPos.copy(want); this.camUp.copy(U); this.camLook.copy(look); this.camX = me.x; this.camInit = true; }
		// position follows exactly (no lag at 500 km/h); only the sideways offset and the tilt are smoothed
		this.camX = this.camX == null ? me.x : this.camX + (me.x - this.camX) * (1 - Math.exp(-dt * 6));
		var ku = 1 - Math.exp(-dt * (mode === "cockpit" ? 20 : 12));
		this.camPos.copy(want); if (mode !== "cockpit") this.camPos.addScaledVector(R, (this.camX - me.x) * 0.85);
		this.camLook.copy(look);
		this.camUp.lerp(U, ku).normalize();
		cam.position.copy(this.camPos);
		if (o.shake) { var sk = o.shake; cam.position.addScaledVector(R, (Math.random() - 0.5) * sk).addScaledVector(U, (Math.random() - 0.5) * sk); }
		cam.up.copy(this.camUp);
		cam.lookAt(this.camLook);
		var fovT = 70 + Math.min(1.3, spd) * 14 + (me.boost > 0 ? 8 : 0);
		this.fov += (fovT - this.fov) * (1 - Math.exp(-dt * 4));
		cam.fov = this.fov; cam.updateProjectionMatrix();
		this.stepLines(me.v, dt, o.lines !== false, me.boost > 0);
		if (this.sky) this.sky.position.copy(cam.position);
		if (this.stars) this.stars.position.copy(cam.position);
		this.renderer.render(this.scene, cam);
	};
	View.prototype.dispose = function () { disposeTree(this.scene); this.renderer.dispose(); if (this.renderer.domElement.parentNode) this.renderer.domElement.parentNode.removeChild(this.renderer.domElement); };

	function v3(a) { return new THREE.Vector3(a[0], a[1], a[2]); }
	// rotation that puts an object's x along R, y along U, z along -T (R = T x U, so (R, U, T) itself is a mirror,
	// which three.js turns into a garbage rotation: that was the twisted start gate and the crooked arches)
	function trackQ(fr) { return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(v3(fr.R), v3(fr.U), v3(fr.T).negate())); }
	function ribbon(pts, h) {
		var pos = [], uv = [], idx = [];
		pts.forEach(function (p, i) { pos.push(p.x, p.y, p.z, p.x, p.y + h, p.z); uv.push(i / (pts.length - 1) * 4, 0, i / (pts.length - 1) * 4, 1); if (i < pts.length - 1) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3); });
		var g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
	}
	function mulberry(a) { a = a >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
	function disposeTree(o) {
		o.traverse(function (n) {
			if (n.geometry) n.geometry.dispose();
			if (n.material) (Array.isArray(n.material) ? n.material : [n.material]).forEach(function (m) { if (m.map && m.map !== GLOW) m.map.dispose(); if (m.emissiveMap) m.emissiveMap.dispose(); m.dispose(); });
		});
	}
	window.HR3D = { load: load, create: function (box) { return load().then(function () { return new View(box); }); }, THEMES: THEMES };
})();

/* MES Hover Racer page (mes.fm/hover-racer). Rules, tracks, physics, computer pilots: lib.js (window.MESHover). 3D: view3d.js (window.HR3D).
   Settings + best times: localStorage "mes-hover-racer:v1"; the ghost of the best lap per track: "mes-hover-racer:ghost:<track>".
   The race runs in fixed 1/120 s steps; drawing happens once per animation frame.
   Debug: window.MESHoverDebug (race, step(seconds) for a hidden pane where requestAnimationFrame does not run, start(), key(name, down)). */
(function () {
	"use strict";
	var H = window.MESHover;
	var root = document.getElementById("hr");
	if (!H || !root) return;
	var $ = function (id) { return document.getElementById(id); };
	var LS = "mes-hover-racer:v1", DT = 1 / 120;
	var COARSE = !!(window.matchMedia && matchMedia("(pointer: coarse)").matches);
	function now() { return (window.performance && performance.now) ? performance.now() : Date.now(); }
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
	var toastT;
	function toast(msg) { var t = $("hr-toast"); t.textContent = msg; t.classList.add("tu-toast--show"); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove("tu-toast--show"); }, 3200); }

	/* ---------- settings + records ---------- */
	var MOCK = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || /[?&]mock=1/.test(location.search);
	var S = { hlb: "mesa", hkind: "",  track: "mesa", ship: "comet", mode: "race", lvl: "normal", riv: 5, laps: 3, cam: "chase", snd: true, vol: 0.6, auto: COARSE, lines: true, map: true, ghost: "trial", name: "", rec: {}, rtab: "mesa", tlay: "thumbs", barHide: COARSE };
	try { var sv = JSON.parse(localStorage.getItem(LS) || "null"); if (sv && typeof sv === "object") for (var k in S) if (sv[k] !== undefined) S[k] = sv[k]; } catch (e) {}
	function save() { try { localStorage.setItem(LS, JSON.stringify(S)); } catch (e) {} }
	function ghostKey(id) { return "mes-hover-racer:ghost:" + id; }
	function loadGhost(id) { try { var g = JSON.parse(localStorage.getItem(ghostKey(id)) || "null"); return g && H.ghostOk(H.build(id), g) ? g : null; } catch (e) { return null; } }
	function saveGhost(id, g) { try { localStorage.setItem(ghostKey(id), JSON.stringify(H.packGhost(g))); } catch (e) {} }
	(function fromQuery() {
		var q = new URLSearchParams(location.search);
		var t = q.get("track"); if (t && H.TRACKS.some(function (d) { return d.id === t; })) S.track = t;
		if (q.get("mode") === "trial" || q.get("mode") === "attack") S.mode = q.get("mode");
	})();

	/* ---------- setup UI ---------- */
	function drawThumb(cv, id) {
		var tr = H.build(id), c = cv.getContext("2d"), w = cv.width, h = cv.height, m = H.mapPoints(tr, w, h, 8);
		var th = window.HR3D ? window.HR3D.THEMES[{ mesa: "sunset", orbit: "space", coil: "city", aurora: "aurora" }[id]] : null;
		var gr = c.createLinearGradient(0, 0, 0, h), sky = th ? th.sky : ["#111", "#333"];
		sky.forEach(function (col, i) { gr.addColorStop(i / (sky.length - 1), col); });
		c.fillStyle = gr; c.fillRect(0, 0, w, h);
		c.lineWidth = 4; c.strokeStyle = th ? th.edge : "#fff"; c.lineJoin = "round"; c.beginPath();
		for (var i = 0; i <= tr.N; i += 4) { var p = m.map(tr.P[(i % tr.N) * 3], tr.P[(i % tr.N) * 3 + 2]); if (!i) c.moveTo(p[0], p[1]); else c.lineTo(p[0], p[1]); }
		c.closePath(); c.stroke();
		c.lineWidth = 1.5; c.strokeStyle = "#fff"; c.stroke();
		var p0 = m.map(tr.P[0], tr.P[2]); c.fillStyle = "#fff"; c.beginPath(); c.arc(p0[0], p0[1], 4, 0, 7); c.fill();
	}
	function setupUi() {
		var box = $("hr-tracks");
		box.innerHTML = H.TRACKS.map(function (d) { return '<button type="button" class="hr-trk" role="radio" data-t="' + d.id + '" aria-checked="false"><canvas width="240" height="120"></canvas><b>' + esc(d.name) + '</b><small>' + (H.build(d.id).L / 1000).toFixed(1) + ' km</small></button>'; }).join("");
		[].forEach.call(box.querySelectorAll(".hr-trk"), function (b) {
			drawThumb(b.querySelector("canvas"), b.getAttribute("data-t"));
			b.addEventListener("click", function () { if (run.state === "play") return; S.track = b.getAttribute("data-t"); S.rtab = S.track; save(); syncSetup(); newPreview(); renderRecs(); });
		});
		$("hr-ship").innerHTML = H.SHIPS.map(function (s) { return '<option value="' + s.id + '">' + esc(s.name) + " (" + esc(s.note) + ")</option>"; }).join("");
		[].forEach.call($("hr-md").querySelectorAll("button"), function (b) { b.addEventListener("click", function () { S.mode = b.getAttribute("data-v"); save(); syncSetup(); newPreview(); }); });
		$("hr-lvl").addEventListener("change", function () { S.lvl = this.value; save(); });
		$("hr-riv").addEventListener("change", function () { S.riv = +this.value; save(); newPreview(); });
		$("hr-laps").addEventListener("change", function () { S.laps = +this.value; save(); });
		$("hr-ship").addEventListener("change", function () { S.ship = this.value; save(); newPreview(); });
		$("hr-cam").addEventListener("change", function () { S.cam = this.value; save(); if (view) view.camInit = false; });
		$("hr-snd").addEventListener("click", function () { S.snd = !S.snd; save(); syncSetup(); if (!S.snd) engineOff(); });
		$("hr-setbtn").addEventListener("click", function () { var s = $("hr-settings"); s.hidden = !s.hidden; this.setAttribute("aria-expanded", s.hidden ? "false" : "true"); if (!s.hidden) s.scrollIntoView({ block: "nearest", behavior: "smooth" }); });
		$("hr-tlay").addEventListener("click", function () { S.tlay = S.tlay === "thumbs" ? "classic" : "thumbs"; save(); syncSetup(); toast(S.tlay === "thumbs" ? "Two thumbs: left turn and left airbrake on the left, right ones on the right, brake in the middle." : "Classic touch buttons."); });
		$("hr-tlaysel").addEventListener("change", function () { S.tlay = this.value; save(); syncSetup(); });
		$("hr-barhide").addEventListener("click", function () { S.barHide = true; save(); applyBar(); });
		$("hr-qmenu").addEventListener("click", function (e) { e.stopPropagation(); S.barHide = false; save(); applyBar(); });
		$("hr-vol").addEventListener("input", function () { S.vol = +this.value; save(); if (master) master.gain.value = S.vol; });
		$("hr-ghost").addEventListener("change", function () { S.ghost = this.value; save(); });
		$("hr-name").addEventListener("change", function () { S.name = this.value.trim().slice(0, 20); save(); });
		[["hr-auto", "auto"], ["hr-lines", "lines"], ["hr-mapon", "map"]].forEach(function (p) { $(p[0]).addEventListener("change", function () { S[p[1]] = this.checked; save(); syncSetup(); }); });
		$("hr-go").addEventListener("click", function () { if (run.state === "pause") resume(); else start(); });
		$("hr-pause").addEventListener("click", function () { if (run.state === "play") pause(); else if (run.state === "pause") resume(); });
		$("hr-restart").addEventListener("click", function () { start(); });
		$("hr-qpause").addEventListener("click", function (e) { e.stopPropagation(); if (run.state === "play") pause(); else if (run.state === "pause") resume(); });
		$("hr-qrestart").addEventListener("click", function (e) { e.stopPropagation(); start(); });
		$("hr-rclear").addEventListener("click", function () {
			var d = H.track(S.rtab); if (!confirm("Clear your best times and ghost on " + d.name + "?")) return;
			delete S.rec[d.id]; save(); try { localStorage.removeItem(ghostKey(d.id)); } catch (e) {} renderRecs(); toast("Cleared.");
		});
	}
	function syncSetup() {
		[].forEach.call($("hr-tracks").querySelectorAll(".hr-trk"), function (b) { b.setAttribute("aria-checked", b.getAttribute("data-t") === S.track ? "true" : "false"); });
		[].forEach.call($("hr-md").querySelectorAll("button"), function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-v") === S.mode ? "true" : "false"); });
		[].forEach.call(root.querySelectorAll(".hr-raceonly"), function (el) { el.hidden = S.mode !== "race"; });
		$("hr-lvl").value = S.lvl; $("hr-riv").value = String(S.riv); $("hr-laps").value = String(S.laps); $("hr-ship").value = S.ship; $("hr-cam").value = S.cam;
		$("hr-vol").value = S.vol; $("hr-ghost").value = S.ghost; $("hr-name").value = S.name;
		$("hr-auto").checked = !!S.auto; $("hr-lines").checked = !!S.lines; $("hr-mapon").checked = !!S.map;
		$("hr-snd").textContent = S.snd ? "🔊" : "🔇"; $("hr-snd").setAttribute("aria-pressed", S.snd ? "true" : "false");
		$("hr-map").hidden = !S.map;
		var d = H.track(S.track);
		$("hr-desc").textContent = d.name + ": " + d.desc + (S.mode === "trial" ? " Time trial: just you and the ghost of your best lap, as many laps as you like." : S.mode === "attack" ? " Time attack: three laps alone from a standing start; save the run to Hive to put it on the leaderboard below." : "");
		root.classList.toggle("hr-touchon", COARSE);
		$("hr-touch").hidden = !COARSE;
		$("hr-touch").querySelector(".hr-tth").hidden = !!S.auto;
		var two = S.tlay === "thumbs";
		$("hr-touch").classList.toggle("hr-t2", two);
		$("hr-tlay").textContent = two ? "✋ Two thumbs" : "✋ Classic";
		$("hr-tlaysel").value = two ? "thumbs" : "classic";
	}
	/* Fill window / full screen: the bar above the race can be hidden (☰ on the race brings it back), so a phone shows the race edge to edge. */
	function isFill() { return $("hr-view").classList.contains("mes-pfill"); }
	function barHidden() { return isFill() && !!S.barHide; }
	function applyBar() { $("hr-view").classList.toggle("hr-barhid", barHidden()); buttons(); setTimeout(layout, 30); }

	/* ---------- sound (WebAudio, made here: no files) ---------- */
	var AC = null, master = null, eng = null;
	function audio() {
		if (AC) { if (AC.state === "suspended") AC.resume(); return AC; }
		var C = window.AudioContext || window.webkitAudioContext; if (!C) return null;
		AC = new C(); master = AC.createGain(); master.gain.value = S.vol; master.connect(AC.destination);
		return AC;
	}
	var noiseBuf = null;
	function noise() {
		if (noiseBuf) return noiseBuf;
		noiseBuf = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate);
		var d = noiseBuf.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
		return noiseBuf;
	}
	function tone(f, dur, type, vol, f2, when) {
		if (!S.snd || !AC) return;
		var t = AC.currentTime + (when || 0), o = AC.createOscillator(), g = AC.createGain();
		o.type = type || "square"; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
		g.gain.setValueAtTime(vol || 0.15, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
		o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
	}
	function burst(dur, freq, vol, q) {
		if (!S.snd || !AC) return;
		var t = AC.currentTime, s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
		s.buffer = noise(); f.type = "bandpass"; f.frequency.value = freq; f.Q.value = q || 0.8;
		g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
		s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random()); s.stop(t + dur + 0.05);
	}
	function engineOn() {
		if (!S.snd || !audio() || eng) return;
		var o1 = AC.createOscillator(), o2 = AC.createOscillator(), f = AC.createBiquadFilter(), g = AC.createGain();
		o1.type = "sawtooth"; o2.type = "square"; o2.detune.value = 9; f.type = "lowpass"; f.Q.value = 3; g.gain.value = 0;
		o1.connect(f); o2.connect(f); f.connect(g); g.connect(master); o1.start(); o2.start();
		var w = AC.createBufferSource(), wf = AC.createBiquadFilter(), wg = AC.createGain();
		w.buffer = noise(); w.loop = true; wf.type = "bandpass"; wf.frequency.value = 900; wf.Q.value = 0.6; wg.gain.value = 0;
		w.connect(wf); wf.connect(wg); wg.connect(master); w.start();
		eng = { o1: o1, o2: o2, f: f, g: g, w: w, wf: wf, wg: wg };
	}
	function engineOff() {
		if (!eng) return;
		var e = eng; eng = null;
		try { var t = AC.currentTime; e.g.gain.setTargetAtTime(0, t, 0.05); e.wg.gain.setTargetAtTime(0, t, 0.05); setTimeout(function () { try { e.o1.stop(); e.o2.stop(); e.w.stop(); } catch (er) {} }, 300); } catch (er) {}
	}
	function engineSet(me) {
		if (!eng || !AC) return;
		var t = AC.currentTime, v = me.v, b = me.boost > 0 ? 1 : 0;
		eng.o1.frequency.setTargetAtTime(48 + v * 0.95 + b * 30, t, 0.05);
		eng.o2.frequency.setTargetAtTime(48.4 + v * 0.95 + b * 30, t, 0.05);
		eng.f.frequency.setTargetAtTime(300 + v * 22 + (me.inp.th ? 500 : 0) + b * 900, t, 0.08);
		eng.g.gain.setTargetAtTime(run.state === "play" ? 0.05 + (me.inp.th ? 0.03 : 0) + b * 0.02 : 0, t, 0.08);
		eng.wf.frequency.setTargetAtTime(500 + v * 14, t, 0.1);
		eng.wg.gain.setTargetAtTime(run.state === "play" ? Math.min(0.12, (v / 150) * (v / 150) * 0.1 + (me.inp.abL || me.inp.abR ? 0.03 : 0)) : 0, t, 0.1);
	}

	/* ---------- input ---------- */
	var keys = {}, touch = {}, pad = {};
	var KEYMAP = { ArrowUp: "th", KeyW: "th", ArrowDown: "br", KeyS: "br", ArrowLeft: "L", KeyA: "L", ArrowRight: "R", KeyD: "R", KeyQ: "abL", KeyE: "abR" };
	function inField(e) { var t = e.target; return t && (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA" || t.isContentEditable); }
	function stageActive() { var r = $("hr-stage").getBoundingClientRect(); return run.state === "play" || run.state === "pause" || (r.bottom > 0 && r.top < innerHeight && document.activeElement === $("hr-stage")); }
	document.addEventListener("keydown", function (e) {
		if (inField(e) || e.ctrlKey || e.metaKey || e.altKey) return;
		var a = KEYMAP[e.code], playing = run.state === "play";
		if (a && (playing || run.state === "pause")) { keys[a] = true; e.preventDefault(); return; }
		if (!stageActive()) return;
		if (e.code === "Enter") { e.preventDefault(); if (run.state === "pause") resume(); else if (run.state !== "play") start(); }
		else if (e.code === "KeyP" || e.code === "Escape") { if (playing) { pause(); e.preventDefault(); } else if (run.state === "pause" && e.code === "KeyP") resume(); }
		else if (e.code === "KeyR" && run.race) { start(); e.preventDefault(); }
		else if (e.code === "KeyC") { var o = ["chase", "cockpit", "far"]; S.cam = o[(o.indexOf(S.cam) + 1) % 3]; save(); syncSetup(); if (view) view.camInit = false; }
		else if (e.code === "KeyM") { S.snd = !S.snd; save(); syncSetup(); if (!S.snd) engineOff(); else if (playing) engineOn(); }
	});
	document.addEventListener("keyup", function (e) { var a = KEYMAP[e.code]; if (a) keys[a] = false; });
	window.addEventListener("blur", function () { keys = {}; touch = {}; });
	document.addEventListener("visibilitychange", function () { if (document.hidden && run.state === "play") pause(); });
	function wireTouch() {
		[].forEach.call($("hr-touch").querySelectorAll("button"), function (b) {
			var k2 = b.getAttribute("data-k");
			function on(e) { e.preventDefault(); touch[k2] = true; b.classList.add("on"); audio(); }
			function off(e) { if (e) e.preventDefault(); touch[k2] = false; b.classList.remove("on"); }
			b.addEventListener("pointerdown", function (e) { b.setPointerCapture && b.setPointerCapture(e.pointerId); on(e); });
			b.addEventListener("pointerup", off); b.addEventListener("pointercancel", off); b.addEventListener("lostpointercapture", function () { off(); });
			b.addEventListener("contextmenu", function (e) { e.preventDefault(); });
		});
	}
	var padPrev = {};
	function readPad() {
		pad = {};
		var gps = navigator.getGamepads ? navigator.getGamepads() : [], gp = null;
		for (var i = 0; i < gps.length; i++) if (gps[i] && gps[i].connected) { gp = gps[i]; break; }
		if (!gp) return;
		var b = function (n) { return gp.buttons[n] ? (gp.buttons[n].value || (gp.buttons[n].pressed ? 1 : 0)) : 0; };
		var ax = gp.axes[0] || 0; if (Math.abs(ax) < 0.12) ax = 0;
		var qv = ax * 4; if (Math.abs(qv - run.padQ) > 0.65) run.padQ = Math.round(qv);
		pad.st = run.padQ / 4; pad.th = Math.max(b(7), b(0)); pad.br = Math.max(b(6), b(1)); pad.abL = b(4) > 0.5; pad.abR = b(5) > 0.5;
		if (b(14) > 0.5) pad.st = -1; if (b(15) > 0.5) pad.st = 1;
		var y = b(3) > 0.5, st = b(9) > 0.5;
		if (y && !padPrev.y) { var o = ["chase", "cockpit", "far"]; S.cam = o[(o.indexOf(S.cam) + 1) % 3]; save(); syncSetup(); }
		if (st && !padPrev.st) { if (run.state === "play") pause(); else if (run.state === "pause") resume(); else start(); }
		padPrev = { y: y, st: st };
	}
	function applyInput(me) {
		var st = (keys.R || touch.R ? 1 : 0) - (keys.L || touch.L ? 1 : 0);
		if (pad.st) st = pad.st;
		me.inp.st = st;
		me.inp.th = (S.auto || keys.th || touch.th) ? 1 : (pad.th || 0);
		me.inp.br = keys.br || touch.br ? 1 : (pad.br || 0);
		if (me.inp.br > 0.2 && S.auto && !keys.th && !touch.th) me.inp.th = 0;
		me.inp.abL = keys.abL || touch.abL || pad.abL ? 1 : 0;
		me.inp.abR = keys.abR || touch.abR || pad.abR ? 1 : 0;
	}

	/* ---------- race control ---------- */
	var run = { stepN: 0, changes: [], lastCode: -1, rec: null, padQ: 0, state: "idle", race: null, acc: 0, last: 0, ghost: null, grec: null, shake: 0, msgT: 0, lastBeep: 4, newRec: null };
	var view = null, viewing = false, snapNext = false;
	function makeRace(count) {
		if (S.mode === "attack") return H.newAttack(S.track, S.ship);
		return H.newRace({ track: S.track, ship: S.ship, mode: S.mode, level: S.lvl, rivals: S.riv, laps: S.mode === "trial" ? 999 : S.laps, name: S.name || "You", count: count });
	}
	function newPreview() {
		run.state = "idle"; run.race = makeRace(3); engineOff();
		run.ghost = loadGhost(S.track);
		if (view) { view.setTrack(run.race.tr); view.setShips(run.race); }
		drawMapBase();
		showOv('<div><span class="hr-ovt">' + esc(H.track(S.track).name) + "</span><p>" + (COARSE ? "◀ ▶ steer, the Air buttons pull you round tight bends." : "↑ speeds up, ← → steer, Q and E are the airbrakes for tight bends.") + '</p><button type="button" class="hr-ovbtn" data-o="go">▶ Start</button></div>');
		hud(true); buttons();
	}
	function start() {
		audio();
		run.race = makeRace(3); run.acc = 0; run.state = "play"; run.lastBeep = 4; run.grec = null; run.newRec = null;
		run.stepN = 0; run.changes = []; run.lastCode = -1; run.rec = null; run.savedTrx = null; run.savedHtml = "";
		run.ghost = loadGhost(S.track);
		if (view) { if (view.tr !== run.race.tr) view.setTrack(run.race.tr); view.setShips(run.race); }
		drawMapBase();
		hideOv(); $("hr-after").hidden = true;
		engineOn(); buttons(); hud(true);
		$("hr-status").textContent = S.mode === "trial" ? "Time trial on " + H.track(S.track).name + ". Press P to stop." : S.mode === "attack" ? "Time attack on " + H.track(S.track).name + ": three laps, every input is recorded for Hive." : "";
		try { $("hr-stage").focus({ preventScroll: true }); } catch (e) {}
	}
	function pause() { if (run.state !== "play") return; run.state = "pause"; keys = {}; engineSet(run.race.me); showOv('<div><span class="hr-ovt">Paused</span><button type="button" class="hr-ovbtn" data-o="resume">▶ Carry on</button><button type="button" class="hr-ovbtn alt" data-o="restart">↺ Restart</button>' + (S.mode === "trial" ? '<button type="button" class="hr-ovbtn alt" data-o="stop">■ Stop</button>' : "") + "</div>"); buttons(); }
	function resume() { if (run.state !== "pause") return; run.state = "play"; run.last = now(); hideOv(); buttons(); audio(); engineOn(); try { $("hr-stage").focus({ preventScroll: true }); } catch (e) {} }
	function buttons() {
		$("hr-go").textContent = run.state === "pause" ? "▶ Carry on" : run.state === "play" ? "▶ Racing" : "▶ Start";
		$("hr-go").disabled = run.state === "play";
		$("hr-pause").disabled = !(run.state === "play" || run.state === "pause");
		$("hr-pause").textContent = run.state === "pause" ? "▶ Carry on" : "❚❚ Pause";
		$("hr-restart").disabled = !run.race || run.state === "idle";
		var racing = run.state === "play" || run.state === "pause";
		var q = $("hr-quick"); if (q) { q.hidden = !(racing || barHidden()); $("hr-qmenu").hidden = !barHidden(); $("hr-qpause").hidden = $("hr-qrestart").hidden = !racing; $("hr-qpause").textContent = run.state === "pause" ? "▶" : "❚❚"; $("hr-qpause").setAttribute("aria-label", run.state === "pause" ? "Carry on" : "Pause"); }
	}
	function showOv(html) { var o = $("hr-ov"); o.innerHTML = html; o.hidden = false; }
	function hideOv() { $("hr-ov").hidden = true; }
	$("hr-ov").addEventListener("click", function (e) {
		var b = e.target.closest("[data-o]"); if (!b) return;
		var o = b.getAttribute("data-o");
		if (o === "go" || o === "restart") start(); else if (o === "resume") resume();
		else if (o === "stop") { run.state = "done"; engineOff(); finishTrial(); }
		else if (o === "share") shareScore();
		else if (o === "next") { var i = H.TRACKS.findIndex(function (d) { return d.id === S.track; }); S.track = H.TRACKS[(i + 1) % H.TRACKS.length].id; S.rtab = S.track; save(); syncSetup(); renderRecs(); start(); }
	});
	function msg(html, ms) { var m = $("hr-msg"); m.innerHTML = html; m.classList.add("on"); clearTimeout(run.msgT); run.msgT = setTimeout(function () { m.classList.remove("on"); }, ms || 1400); }

	/* records */
	function recOf(id) { return S.rec[id] || (S.rec[id] = { laps: [], races: {} }); }
	function onLap(t) {
		var me = run.race.me, d = H.track(S.track), r = recOf(d.id), prevBest = r.laps.length ? r.laps[0].t : Infinity;
		var entry = { t: Math.round(t * 1000) / 1000, ship: me.spec.name, name: S.name || "", d: Date.now() };
		r.laps = H.addBest(r.laps, entry, 10); save();
		var g = run.grec; run.grec = null;
		if (g && g.s.length) { g.t = t; var old = loadGhost(d.id); if ((!old || t < old.t) && H.ghostOk(run.race.tr, g)) { saveGhost(d.id, g); run.ghost = loadGhost(d.id); } }
		var best = t < prevBest;
		if (best) run.newRec = entry.d;
		var final = run.race.mode === "race" && me.lap === run.race.laps;
		msg(H.fmt(t) + "<small>" + (best ? "Best lap!" : (isFinite(prevBest) ? "+" + (t - prevBest).toFixed(3) + " s on your best" : "Lap " + (me.lap - 1))) + (final ? " · Final lap" : "") + "</small>", 2000);
		tone(best ? 1046 : 784, 0.18, "triangle", 0.18); tone(best ? 1318 : 988, 0.25, "triangle", 0.16, 0, 0.12);
		renderRecs();
	}
	function finishRace(place) {
		var race = run.race, me = race.me, d = H.track(S.track), r = recOf(d.id), key = S.mode === "attack" ? "attack|" + race.laps : S.lvl + "|" + race.laps;
		engineOff();
		var entry = { t: Math.round(me.finishT * 1000) / 1000, ship: me.spec.name, name: S.name || "", d: Date.now(), place: place, riv: race.ships.length - 1 };
		var list = r.races[key] || [], prev = list.length ? list[0].t : Infinity;
		r.races[key] = H.addBest(list, entry, 10); save();
		var order = race.ships.slice().sort(function (a, b) { return a.place - b.place; });
		var rows = order.map(function (s) { return '<tr class="' + (s === me ? "me" : "") + '"><td>' + s.place + "</td><td>" + esc(s === me ? (S.name || "You") : s.name) + "</td><td>" + (s.done ? H.fmt(s.finishT) : "racing") + "</td><td>" + (s.best ? H.fmt(s.best) : "") + "</td></tr>"; }).join("");
		var title = race.ships.length === 1 ? "Finished!" : place === 1 ? "You win!" : H.ordinal(place) + " place";
		if (S.mode === "attack") { title = "Time attack: " + H.fmt(me.finishT); afterHive(); }
		showOv('<div><span class="hr-ovt">' + title + "</span><p>" + esc(d.name) + ", " + (S.mode === "attack" ? "Time attack" : H.LEVELS[S.lvl].name) + ", " + race.laps + " lap" + (race.laps > 1 ? "s" : "") + ": " + H.fmt(me.finishT) + (me.finishT < prev ? " · <b>your best</b>" : "") + "</p>" + (S.mode === "attack" ? '<div class="hr-ovhive" id="hr-ovhive"></div>' : "") + "<table><tr><th></th><th>Pilot</th><th>Time</th><th>Best lap</th></tr>" + rows + '</table><button type="button" class="hr-ovbtn" data-o="restart">↺ Race again</button><button type="button" class="hr-ovbtn alt" data-o="next">Next track ▶</button>' + shareBtn() + "</div>");
		if (S.mode === "attack") ovHive();
		tone(place === 1 ? 784 : 523, 0.2, "triangle", 0.2); tone(place === 1 ? 988 : 659, 0.2, "triangle", 0.2, 0, 0.18); tone(place === 1 ? 1318 : 784, 0.5, "triangle", 0.2, 0, 0.36);
		$("hr-status").textContent = title + " in " + H.fmt(me.finishT) + ".";
		renderRecs(); buttons();
	}
	function finishTrial() {
		var me = run.race.me;
		showOv('<div><span class="hr-ovt">Time trial</span><p>' + me.laps.length + " lap" + (me.laps.length === 1 ? "" : "s") + (me.best ? ", best " + H.fmt(me.best) : "") + '</p><button type="button" class="hr-ovbtn" data-o="restart">↺ Again</button>' + (me.best ? shareBtn() : "") + "</div>");
		buttons();
	}
	function shareBtn() { return window.MESScoreShare ? '<button type="button" class="hr-ovbtn alt" data-o="share">' + esc(MESScoreShare.label()) + "</button>" : ""; }
	/* the picture + text for "Share my score" (main_js/score-share.js) */
	function shareScore() {
		var race = run.race, me = race && race.me; if (!me) return;
		var d = H.track(S.track), tr = race.tr, trial = race.mode !== "race", attack = !trial && S.mode === "attack", n = race.ships.length, t = trial ? me.best : me.finishT;
		MESScoreShare.open({
			game: "hover-racer", name: "MES Hover Racer", accent: "#0b7fae", icon: "/hover-racer/img/logo.png", tag: "hoverracer",
			url: "https://mes.fm/hover-racer?track=" + d.id + (trial ? "&mode=trial" : attack ? "&mode=attack" : ""),
			title: H.fmt(t), sub: d.name + ", " + (trial ? "best lap" : attack ? "time attack" : H.ordinal(me.place) + " of " + n),
			stats: [["Laps", trial ? me.laps.length : race.laps]].concat(me.best ? [["Best lap", H.fmt(me.best)]] : [], [["Ship", me.spec.name]], trial || attack ? [] : [["Rivals", H.LEVELS[S.lvl].name]]),
			text: "🏁 " + (trial ? "My best lap on " + d.name + ": " + H.fmt(t) : attack ? "I finished the time attack on " + d.name + " in " + H.fmt(t) : (n > 1 && me.place === 1 ? "I won the race" : n > 1 ? "I came " + H.ordinal(me.place) + " of " + n : "I finished the race") + " on " + d.name + " in " + H.fmt(t)) + " in MES Hover Racer!",
			board: { w: 480, h: 400, draw: function (c) {
				var m = H.mapPoints(tr, 480, 400, 34), th = window.HR3D ? window.HR3D.THEMES[{ mesa: "sunset", orbit: "space", coil: "city", aurora: "aurora" }[d.id]] : null, g = c.createLinearGradient(0, 0, 0, 400);
				(th ? th.sky : ["#101626", "#2b3a5c"]).forEach(function (col, i, a) { g.addColorStop(i / (a.length - 1), col); }); c.fillStyle = g; c.fillRect(0, 0, 480, 400);
				c.lineJoin = "round"; c.beginPath(); for (var i = 0; i <= tr.N; i += 4) { var p = m.map(tr.P[(i % tr.N) * 3], tr.P[(i % tr.N) * 3 + 2]); if (!i) c.moveTo(p[0], p[1]); else c.lineTo(p[0], p[1]); } c.closePath();
				c.lineWidth = 15; c.strokeStyle = "rgba(0,0,0,.45)"; c.stroke(); c.lineWidth = 9; c.strokeStyle = th ? th.edge : "#22b8cf"; c.stroke(); c.lineWidth = 3; c.strokeStyle = "#fff"; c.stroke();
				var s = m.map(tr.P[0], tr.P[2]); c.fillStyle = "#ffd43b"; c.beginPath(); c.arc(s[0], s[1], 9, 0, 7); c.fill(); c.strokeStyle = "#111"; c.stroke();
			} }
		});
	}
	function renderRecs() {
		$("hr-rtabs").innerHTML = H.TRACKS.map(function (d) { return '<button type="button" class="hr-rtab" role="tab" data-t="' + d.id + '" aria-selected="' + (d.id === S.rtab) + '">' + esc(d.name) + "</button>"; }).join("");
		[].forEach.call($("hr-rtabs").querySelectorAll(".hr-rtab"), function (b) { b.addEventListener("click", function () { S.rtab = b.getAttribute("data-t"); save(); renderRecs(); }); });
		var r = S.rec[S.rtab] || { laps: [], races: {} };
		function when(t) { try { return new Date(t).toLocaleDateString(); } catch (e) { return ""; } }
		function table(list, extra) {
			if (!list || !list.length) return '<p class="hr-empty">No times yet.</p>';
			return "<table><tr><th>#</th><th>Time</th><th>Ship</th>" + (extra ? "<th>Place</th>" : "") + "<th>Date</th></tr>" + list.map(function (e, i) {
				return '<tr class="' + (e.d === run.newRec ? "new" : "") + '"><td>' + (i + 1) + "</td><td>" + H.fmt(e.t) + "</td><td>" + esc(e.ship) + (e.name ? " · " + esc(e.name) : "") + "</td>" + (extra ? "<td>" + (e.place ? H.ordinal(e.place) : "") + "</td>" : "") + "<td>" + when(e.d) + "</td></tr>";
			}).join("") + "</table>";
		}
		var html = "<div><h3>Fastest laps</h3>" + table(r.laps) + "</div>";
		var keys2 = Object.keys(r.races || {}).sort();
		keys2.forEach(function (k3) { var p = k3.split("|"); html += "<div><h3>" + (p[0] === "attack" ? "Time attack" : "Races: " + esc((H.LEVELS[p[0]] || {}).name || p[0])) + ", " + p[1] + " lap" + (p[1] === "1" ? "" : "s") + "</h3>" + table(r.races[k3], true) + "</div>"; });
		if (!keys2.length) html += '<div><h3>Races</h3><p class="hr-empty">Finish a race to see your times here.</p></div>';
		var g = loadGhost(S.rtab);
		html += "<div><h3>Ghost</h3><p class=\"hr-empty\">" + (g ? "Saved: your " + H.fmt(g.t) + " lap. Race it in Time trial." : "Not yet: finish a full lap.") + "</p></div>";
		$("hr-rgrid").innerHTML = html;
	}


	/* ---------- Hive: save a Time attack run, leaderboard ---------- */
	var HV = window.MESHive || null;
	function meAcct() { var u = HV && HV.user && HV.user(); return u ? u.name : (MOCK ? (sessionStorage.getItem("mes-hover:mockacct") || "") : ""); }
	function avatar(n) { return HV && HV.avatar ? HV.avatar(n, "small") : "https://images.hive.blog/u/" + encodeURIComponent(n) + "/avatar/small"; }
	function loginHtml() {
		var u = meAcct();
		if (u) return '<p class="hr-who">Signed in as ' + (MOCK ? "" : '<img alt="" src="' + esc(avatar(u)) + '">') + "<b>@" + esc(u) + '</b><button type="button" class="tu-btn" data-h="out">Log out</button></p>';
		return '<div class="hr-hrow"><input class="tu-input" data-h="user" placeholder="Your Hive username" autocomplete="username" spellcheck="false" aria-label="Hive username"><button type="button" class="tu-btn tu-btn--primary" data-h="in">Log in with Hive</button></div>' +
			'<p class="tu-note">' + (MOCK ? "Test copy: any username works here and nothing is signed." : "Hive Keychain (the extension or the phone app) proves you own the account by signing with your posting key. Your keys never leave Keychain.") + "</p>";
	}
	function wireLogin(box, done) {
		box.innerHTML = loginHtml();
		var out = box.querySelector('[data-h="out"]'), inb = box.querySelector('[data-h="in"]'), user = box.querySelector('[data-h="user"]');
		if (out) out.addEventListener("click", function () { if (MOCK && !(HV && HV.user && HV.user())) sessionStorage.removeItem("mes-hover:mockacct"); else if (HV) HV.logout(); refreshLogins(); });
		if (inb) {
			var go = function () {
				var nm = (user.value || "").trim().replace(/^@/, "").toLowerCase();
				if (MOCK) { if (!/^[a-z][a-z0-9.-]{2,15}$/.test(nm)) return toast("That is not a Hive username."); sessionStorage.setItem("mes-hover:mockacct", nm); refreshLogins(); if (done) done(); return; }
				if (!HV) return toast("The Hive helpers did not load: reload the page.");
				inb.disabled = true; inb.textContent = "Check Keychain…";
				HV.login(nm).then(function () { toast("Logged in."); refreshLogins(); if (done) done(); }, function (e) {
					inb.disabled = false; inb.textContent = "Log in with Hive";
					if (e && /keychain|signer/i.test((e.message || "") + (e.code || ""))) { var d = document.createElement("div"); d.innerHTML = HV.helpHtml ? HV.helpHtml() : ""; box.appendChild(d); }
					else toast((e && e.message) || "Could not log in.");
				});
			};
			inb.addEventListener("click", go);
			user.addEventListener("keydown", function (e) { if (e.key === "Enter") go(); });
		}
	}
	function refreshLogins() { wireLogin($("hr-hlogin")); if (!$("hr-after").hidden && run.rec) afterHive(); if ($("hr-ovhive")) ovHive(); loadLb(); }
	// what this browser saved last, per account + track (so the card can say "last saved ...")
	function savedAll() { try { return JSON.parse(localStorage.getItem("mes-hover-racer:saved") || "{}") || {}; } catch (e) { return {}; } }
	function savedPut(u, rec, trx, r) { var a = savedAll(); a[u + "|" + rec.tr] = { t: rec.t, bl: rec.bl, trx: trx || "", d: Date.now(), rank: r.rank, count: r.count, lapRank: r.lapRank, lapCount: r.lapCount, best: r.best !== false }; try { localStorage.setItem("mes-hover-racer:saved", JSON.stringify(a)); } catch (e) {} }
	function trxLink(trx, label) { return trx && !/^mock/.test(trx) ? '<a href="https://hivehub.dev/tx/' + esc(trx) + '" target="_blank" rel="noopener">' + (label || "transaction") + "</a>" : ""; }
	function histLink(u) { return '<a href="https://hiveblocks.com/@' + esc(u) + '" target="_blank" rel="noopener">your Hive history</a>'; }
	function ago(d) { var s = (Date.now() - d) / 1000; return s < 90 ? "just now" : s < 5400 ? Math.round(s / 60) + " min ago" : s < 129600 ? Math.round(s / 3600) + " h ago" : new Date(d).toLocaleDateString(); }
	var STEPS = '<ol class="hr-steps"><li>Pick <b>Time attack (Hive)</b> as the mode above the race.</li><li>Finish the 3 laps.</li><li>Press the big <b>⬢ Save to Hive</b> button on the results screen and approve it in Keychain.</li></ol>';
	// "Your saved runs" under the login line
	function loadMine() {
		var box = $("hr-hmine"), u = meAcct(), tr = S.hlb, nm = H.track(tr).name;
		if (!u) { box.innerHTML = '<p class="hr-mine hr-mine--off"><b>Not signed in: your runs are not being saved to Hive.</b> A Time attack run only goes on this leaderboard when you log in with Hive (just above) and press <b>⬢ Save to Hive</b> after the race. Your times are still kept in this browser under "Best times".</p>'; return; }
		var last = savedAll()[u + "|" + tr];
		box.innerHTML = '<div class="hr-mine"><b>Your saved runs on ' + esc(nm) + ':</b> <span class="hr-sub">checking…</span></div>';
		api("GET", null, { mine: u, track: tr }).then(function (r) {
			if (meAcct() !== u || S.hlb !== tr) return;
			var m = (r && r.mine) || {}, line = function (lab, x, key) {
				if (!x) return "<li>" + lab + ': <span class="hr-none">None saved yet</span></li>';
				return "<li>" + lab + ': <span class="hr-ok">Saved on Hive ✓</span> <b>' + H.fmt(x[key] / 1000) + "</b> · <b>#" + x.rank + "</b> of " + x.count + " · " + (trxLink(x.trx) || histLink(u)) + "</li>";
			};
			var html = '<div class="hr-mine"><b>Your saved runs on ' + esc(nm) + " (@" + esc(u) + "):</b>";
			if (!r.ok) html += '<p class="hr-sub">Could not check right now (' + esc(r.error || "error") + ").</p>";
			else html += "<ul>" + line("3 laps", m.t, "t") + line("Best lap", m.lap, "bl") + "</ul>";
			if (last) html += '<p class="hr-sub">Last saved from this browser: ' + H.fmt(last.t / 1000) + " (best lap " + H.fmt(last.bl / 1000) + "), " + ago(last.d) + (trxLink(last.trx) ? " · " + trxLink(last.trx) : "") + ".</p>";
			if (r.ok && !m.t) html += '<p class="hr-sub">How to get on the board:</p>' + STEPS;
			box.innerHTML = html + "</div>";
		});
	}
	// the save box on the results screen (works in Fill window too)
	function ovHive() {
		var box = $("hr-ovhive"); if (!box) return;
		var rec = run.rec, u = meAcct();
		if (!rec) { box.innerHTML = '<p class="hr-ovsave">' + (run.recTooLong ? "This run changed inputs too often to fit in one Hive message, so it can not be saved. A smoother run (fewer quick taps) fits." : "This run can not be saved to Hive.") + "</p>"; return; }
		if (run.savedTrx) { box.innerHTML = '<p class="hr-hmsg ok">' + (run.savedHtml || "Saved on Hive ✓") + "</p>"; return; }
		if (!u) { box.innerHTML = '<p class="hr-ovsave"><b>Not saved yet.</b> Log in with Hive to put this run on the leaderboard:</p><div data-h="login"></div>'; wireLogin(box.querySelector('[data-h="login"]'), ovHive); return; }
		box.innerHTML = '<button type="button" class="hr-ovbtn hr-savebig" data-h="send">⬢ Save to Hive</button><p class="hr-ovsub">as <b>@' + esc(u) + '</b>, puts ' + H.fmt(rec.t / 1000) + ' on the leaderboard (one Keychain approval, free)</p><p class="hr-hmsg" role="status"></p>';
		box.querySelector('[data-h="send"]').addEventListener("click", function () { sendHive(rec, u); });
	}
	// write the save status to the results screen and the box under the race
	function hmsg(html, cls) { [].forEach.call(document.querySelectorAll("#hr .hr-hmsg"), function (el) { el.innerHTML = html; el.className = "hr-hmsg" + (cls ? " " + cls : ""); }); }
	function hbtns(dis, txt) { [].forEach.call(document.querySelectorAll('#hr [data-h="send"]'), function (b) { b.disabled = dis; if (txt) b.textContent = txt; }); }
	if (HV && HV.onChange) HV.onChange(function () { refreshLogins(); });
	function afterHive() {
		var box = $("hr-after"), rec = run.rec;
		box.hidden = false;
		if (!rec) { box.innerHTML = "<h3>Save to Hive</h3><p class=\"hr-sub\">" + (run.recTooLong ? "This run changed inputs too often to fit in one Hive message, so it can not be checked. A smoother run (fewer quick taps) fits." : "Only Time attack runs can be saved.") + "</p>"; return; }
		var u = meAcct();
		box.innerHTML = "<h3>Save to Hive: " + esc(H.track(rec.tr).name) + ", " + H.fmt(rec.t / 1000) + " (best lap " + H.fmt(rec.bl / 1000) + ")</h3>" +
			'<p class="hr-sub">Sends one public, permanent message (custom_json id <code>mes_hover</code>) from your Hive account with your track, ship, time and every input change. It uses only your posting key, through Keychain, and costs no HIVE.</p><div data-h="box"></div>';
		var hb = box.querySelector('[data-h="box"]');
		if (!u) { wireLogin(hb, afterHive); return; }
		if (run.savedTrx) { hb.innerHTML = '<p class="hr-hmsg ok">' + (run.savedHtml || "Saved on Hive ✓") + "</p>"; return; }
		hb.innerHTML = '<p class="hr-who">' + (MOCK ? "" : '<img alt="" src="' + esc(avatar(u)) + '">') + "<b>@" + esc(u) + '</b><button type="button" class="tu-btn tu-btn--primary hr-savebtn" data-h="send">⬢ Save to Hive</button></p><p class="hr-hmsg" role="status"></p>';
		hb.querySelector('[data-h="send"]').addEventListener("click", function () { sendHive(rec, u); });
	}
	function sendHive(rec, u) {
		var v = H.verify(rec);
		if (!v.ok) { hmsg("✗ Not saved: this run did not replay exactly on this browser (" + esc(v.why) + ").", "bad"); return; }
		hbtns(true, "Waiting for Keychain…"); hmsg("Approve the message in Keychain…");
		var json = H.json(rec);
		var p = MOCK && !(HV && HV.user && HV.user()) ? Promise.resolve({ trx: "mock" + Date.now().toString(16) }) : (HV ? HV.keychain() : Promise.resolve(null)).then(function (kc) {
			if (!kc) { var e = new Error("Hive Keychain is not installed in this browser."); e.code = "nokeychain"; throw e; }
			return new Promise(function (okf, no) {
				kc.requestCustomJson(u, H.ID, "Posting", json, "Save a Hover Racer run (" + H.track(rec.tr).name + ", " + H.fmt(rec.t / 1000) + ")", function (r) {
					if (r && r.success) { var x = r.result || {}; okf({ trx: x.id || x.tx_id || x.trx_id || "" }); }
					else no(new Error((r && (r.message || (r.error && (r.error.message || r.error)))) || "Cancelled in Keychain"));
				});
			});
		});
		p.then(function (res) {
			hbtns(true, "Checking…");
			hmsg("Sent to Hive" + (trxLink(res.trx) ? " (" + trxLink(res.trx) + ")" : "") + ". Checking it for the leaderboard…");
			submit(u, res.trx, rec, 0);
		}, function (e) {
			hbtns(false, "⬢ Save to Hive"); hmsg("✗ Not saved: " + esc((e && e.message) || "cancelled") + ". Press Save to try again.", "bad");
			if (e && e.code === "nokeychain" && HV && HV.helpHtml) { var d = document.createElement("div"); d.innerHTML = HV.helpHtml(); var m = document.querySelector("#hr-after .hr-hmsg"); if (m) m.appendChild(d); }
		});
	}
	function submit(u, trx, rec, tries) {
		api("POST", { act: "submit", acct: u, trx: trx }, null, rec).then(function (r) {
			if (r.ok) {
				run.savedTrx = trx || "saved";
				run.savedHtml = "<b>✓ Saved on Hive and on the leaderboard:</b> #" + r.rank + " of " + r.count + " for 3 laps, #" + r.lapRank + " of " + r.lapCount + " for the best lap." + (r.best === false ? " Your earlier 3-lap time was better, so that one stays on the board." : "") + (trxLink(trx) ? " " + trxLink(trx, "Proof on Hive") : "");
				savedPut(u, rec, trx, r);
				hbtns(true, "✓ Saved"); hmsg(run.savedHtml, "ok"); [].forEach.call(document.querySelectorAll("#hr .hr-ovsub"), function (el) { el.hidden = true; });
				S.hlb = rec.tr; save(); loadLb();
			} else if (r.code === 404 && tries < 8) { hmsg("Sent. Waiting for the next Hive block… (" + (tries + 1) + ")"); setTimeout(function () { submit(u, trx, rec, tries + 1); }, 3500); }
			else { hbtns(true, "Sent"); hmsg("✗ Sent to Hive, but not added to the leaderboard: " + esc(String(r.error || "unknown problem").replace(/\.$/, "")) + ".", "bad"); }
		});
	}
	function loadLb() {
		$("hr-htabs").innerHTML = H.TRACKS.map(function (d) { return '<button type="button" class="hr-rtab" role="tab" data-t="' + d.id + '" aria-selected="' + (d.id === S.hlb) + '">' + esc(d.name) + "</button>"; }).join("");
		[].forEach.call($("hr-hkind").querySelectorAll("button"), function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-v") === S.hkind ? "true" : "false"); });
		var key = S.hlb + S.hkind, lap = !!S.hkind;
		$("hr-hlist").innerHTML = '<p class="hr-sub">Loading…</p>';
		loadMine();
		api("GET", null, { board: key, n: 50 }).then(function (r) {
			if (!r.ok) { $("hr-hlist").innerHTML = '<p class="hr-sub">' + esc(r.error || "Could not load the leaderboard.") + "</p>"; return; }
			var top = r.top || [];
			if (!top.length) { $("hr-hlist").innerHTML = '<p class="hr-sub">No runs yet on ' + esc(H.track(S.hlb).name) + '. Choose Time attack, finish three laps, press "Save to Hive", and yours can be the first.</p>'; return; }
			var u = meAcct();
			$("hr-hlist").innerHTML = '<table class="hr-tbl"><thead><tr><th>#</th><th>Pilot</th><th>' + (lap ? "Best lap" : "3 laps") + "</th><th>" + (lap ? "3 laps" : "Best lap") + "</th><th>Ship</th><th>Proof</th></tr></thead><tbody>" +
				top.map(function (x, i) {
					var sp = H.SHIPS.filter(function (s2) { return s2.id === x.sh; })[0];
					return '<tr class="' + (x.acct === u ? "me" : "") + '"><td>' + (i + 1) + "</td><td>" + (MOCK ? "" : '<img alt="" loading="lazy" src="' + esc(avatar(x.acct)) + '">') + '<a href="https://peakd.com/@' + esc(x.acct) + '" target="_blank" rel="noopener">@' + esc(x.acct) + "</a>" + (x.acct === u ? ' <span class="hr-you">you</span>' : "") + "</td><td><b>" + H.fmt((lap ? x.bl : x.t) / 1000) + "</b></td><td>" + H.fmt((lap ? x.t : x.bl) / 1000) + "</td><td>" + esc(sp ? sp.name : x.sh) + "</td><td>" +
						(x.trx && !/^mock/.test(x.trx) ? '<a href="https://hivehub.dev/tx/' + esc(x.trx) + '" target="_blank" rel="noopener">on Hive</a>' : "—") + "</td></tr>";
				}).join("") + "</tbody></table>" + (r.count > top.length ? '<p class="hr-sub">' + r.count + " pilots in all.</p>" : "");
		});
	}
	$("hr-htabs").addEventListener("click", function (e) { var b = e.target.closest("[data-t]"); if (!b) return; S.hlb = b.getAttribute("data-t"); save(); loadLb(); });
	$("hr-hkind").addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; S.hkind = b.getAttribute("data-v"); save(); loadLb(); });
	$("hr-href").addEventListener("click", loadLb);
	function api(method, body, query, rec) {
		if (MOCK) return Promise.resolve(mockApi(method, body || {}, query || {}, rec));
		var url = "/api/hover" + (query ? "?" + new URLSearchParams(query).toString() : "");
		var opt = method === "POST" ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {};
		return fetch(url, opt).then(function (r) {
			return r.json().catch(function () { return {}; }).then(function (j) { j.code = r.status; if (!r.ok && !j.error) j.error = "HTTP " + r.status; j.ok = r.ok && j.ok !== false; return j; });
		}, function () { return { ok: false, code: 0, error: "Could not reach mes.fm" }; });
	}
	// local stand-in for /api/hover (localhost or ?mock=1): same checks, kept in this browser
	function mockApi(method, b, q, rec) {
		var db; try { db = JSON.parse(localStorage.getItem("mes-hover:mock") || "{}"); } catch (e) { db = {}; }
		db.lb = db.lb || {};
		if (method === "GET" && q.mine) { var mine = {}; [["t", q.track], ["lap", q.track + ":lap"]].forEach(function (k) { var L1 = db.lb[k[1]] || [], i = L1.findIndex(function (x) { return x.acct === q.mine; }); mine[k[0]] = i < 0 ? null : Object.assign({ rank: i + 1, count: L1.length }, L1[i]); }); return { ok: true, mine: mine }; }
		if (method === "GET") { var l = db.lb[q.board] || []; return { ok: true, top: l.slice(0, +q.n || 25), count: l.length }; }
		var v = H.verify(rec); if (!v.ok) return { ok: false, code: 422, error: v.why };
		var out = { ok: true, board: v.board };
		[[v.board, "t", ""], [v.board + ":lap", "bl", "lap"]].forEach(function (k) {
			var L2 = db.lb[k[0]] || [], old = L2.filter(function (x) { return x.acct === b.acct; })[0], best = !old || rec[k[1]] < old[k[1]];
			if (best) { L2 = L2.filter(function (x) { return x.acct !== b.acct; }); L2.push({ acct: b.acct, t: rec.t, bl: rec.bl, sh: rec.sh, trx: b.trx, ts: Date.now() }); L2.sort(function (x, y) { return x[k[1]] - y[k[1]]; }); db.lb[k[0]] = L2; }
			var rk = 1 + L2.findIndex(function (x) { return x.acct === b.acct; });
			if (k[2]) { out.lapRank = rk; out.lapCount = L2.length; } else { out.rank = rk; out.count = L2.length; out.best = best; }
		});
		try { localStorage.setItem("mes-hover:mock", JSON.stringify(db)); } catch (e) {}
		return out;
	}

	/* ---------- HUD + minimap ---------- */
	var mapBase = null, mapXf = null;
	function drawMapBase() {
		var cv = $("hr-map"), tr = run.race.tr;
		mapBase = document.createElement("canvas"); mapBase.width = cv.width; mapBase.height = cv.height;
		var c = mapBase.getContext("2d"); mapXf = H.mapPoints(tr, cv.width, cv.height, 10);
		c.lineJoin = "round"; c.lineWidth = 5; c.strokeStyle = "rgba(255,255,255,0.22)"; c.beginPath();
		for (var i = 0; i <= tr.N; i += 3) { var p = mapXf.map(tr.P[(i % tr.N) * 3], tr.P[(i % tr.N) * 3 + 2]); if (!i) c.moveTo(p[0], p[1]); else c.lineTo(p[0], p[1]); }
		c.closePath(); c.stroke(); c.lineWidth = 1.5; c.strokeStyle = "rgba(255,255,255,0.75)"; c.stroke();
		tr.pads.forEach(function (pd) { var w = H.world(tr, pd.s, pd.x, 0), p = mapXf.map(w[0], w[2]); c.fillStyle = "#ffe34a"; c.fillRect(p[0] - 1.5, p[1] - 1.5, 3, 3); });
		var s0 = mapXf.map(tr.P[0], tr.P[2]); c.fillStyle = "#fff"; c.fillRect(s0[0] - 3, s0[1] - 3, 6, 6);
	}
	function drawMap(ghost) {
		if (!S.map || !mapBase) return;
		var cv = $("hr-map"), c = cv.getContext("2d"), race = run.race, tr = race.tr;
		c.clearRect(0, 0, cv.width, cv.height); c.drawImage(mapBase, 0, 0);
		function dot(s, x, col, r) { var w = H.world(tr, s, x, 0), p = mapXf.map(w[0], w[2]); c.fillStyle = col; c.beginPath(); c.arc(p[0], p[1], r, 0, 7); c.fill(); }
		if (ghost) dot(ghost.s, ghost.x, "rgba(160,235,255,0.7)", 3);
		race.ships.forEach(function (s) { if (s !== race.me) dot(s.s, s.x, "#" + s.spec.body.toString(16).padStart(6, "0"), 3.2); });
		dot(race.me.s, race.me.x, "#fff", 5); dot(race.me.s, race.me.x, "#" + race.me.spec.body.toString(16).padStart(6, "0"), 3.4);
	}
	var hudLast = 0;
	function hud(force) {
		var t = now(); if (!force && t - hudLast < 66) return; hudLast = t;
		var race = run.race; if (!race) return;
		var me = race.me, trial = race.mode === "trial";
		$("hr-lap").textContent = trial ? "Lap " + Math.max(1, me.lap) : "Lap " + Math.min(race.laps, Math.max(1, me.lap)) + "/" + race.laps;
		var lt = race.phase === "count" ? 0 : (me.lap > 0 ? race.t - me.lapStart : race.t);
		$("hr-time").textContent = H.fmt(trial ? lt : (me.done ? me.finishT : race.t));
		var rows = me.laps.slice(-3).map(function (x, i, a) { return '<div class="' + (x === me.best ? "best" : "") + '">' + (trial ? "" : "L" + (me.laps.length - a.length + i + 1) + " ") + H.fmt(x) + "</div>"; }).join("");
		if (!trial && me.lap > 0 && !me.done) rows += "<div>Lap " + H.fmt(lt) + "</div>";
		$("hr-lapt").innerHTML = rows;
		$("hr-pos").innerHTML = trial || !me.place ? "" : me.place + "<small>/" + race.ships.length + "</small>";
		var gap = "";
		if (!trial && race.ships.length > 1 && race.phase !== "count") {
			var others = race.ships.filter(function (s) { return s !== me; }), ahead = null, behind = null;
			others.forEach(function (s) { if (s.place === me.place - 1) ahead = s; if (s.place === me.place + 1) behind = s; });
			var pm = H.progress(race, me);
			if (ahead) gap = "▲ " + ((H.progress(race, ahead) - pm) / Math.max(30, me.v)).toFixed(1) + " s";
			else if (behind) gap = "▼ " + ((pm - H.progress(race, behind)) / Math.max(30, me.v)).toFixed(1) + " s";
		}
		if (trial && run.ghost) gap = "Ghost " + H.fmt(run.ghost.t);
		$("hr-gap").textContent = gap;
		$("hr-kmh").textContent = H.kmh(me.v);
		$("hr-sbar").style.width = Math.min(100, me.v / 150 * 100) + "%";
		$("hr-boost").classList.toggle("on", me.boost > 0);
	}

	/* ---------- the loop ---------- */
	function stepOnce() {
		var race = run.race, me = race.me;
		applyInput(me);
		if (run.autoPilot && race.phase === "go") H.aiDrive(race, me, DT);   // debug: the computer flies you (its inputs are recorded like yours)
		var code = H.inpCode(me.inp); H.inpOf(code, me.inp);
		if (code !== run.lastCode) { run.changes.push([run.stepN, code]); run.lastCode = code; }
		var wasCount = race.phase === "count", v0 = me.v;
		H.step(race, DT);
		run.stepN++;
		if (wasCount) {
			var c = Math.ceil(race.count);
			if (c < run.lastBeep && c > 0) { run.lastBeep = c; msg(String(c), 700); tone(440, 0.16, "square", 0.12); }
		}
		race.events.forEach(function (e) {
			if (e.e === "go") { msg("GO!", 800); tone(880, 0.35, "square", 0.14); }
			else if (e.e === "boost") { burst(0.6, 1600, 0.25, 0.5); tone(320, 0.5, "sawtooth", 0.06, 900); run.shake = Math.max(run.shake, 0.12); }
			else if (e.e === "wall" || e.e === "bump") onHit(e, v0 - me.v);
			else if (e.e === "lap") onLap(e.t);
			else if (e.e === "finish") {
				run.state = "done";
				if (S.mode === "attack") {
					var res = { done: true, n: run.stepN, t: me.finishT, bl: me.best };
					run.rec = H.record(S.track, me.spec.id, run.changes, res);
					run.recTooLong = !run.rec;
				}
				setTimeout(function () { finishRace(e.place); }, 900);
			}
		});
		// ghost recording: one sample every GHOST_DT from the start of the lap
		if (race.phase !== "count" && me.lap > 0) {
			if (!run.grec) run.grec = { s: [], x: [], t: 0, start: me.lapStart };
			var g = run.grec;
			while (race.t - g.start >= g.s.length * H.GHOST_DT) { g.s.push(me.s); g.x.push(me.x); if (g.s.length > 40000) break; }
		}
	}
	// hitting the side rail or another ship: a scrape and a thud, sparks + a red flash on the ship and the rail (view.hit),
	// a red edge round the picture and how much speed it cost, so it is obvious why you slowed down
	var hitAcc = { dv: 0, t: 0 }, hitTimer = 0;
	function onHit(e, dv) {
		var wall = e.e === "wall", k = e.k || 0.5, me = run.race.me;
		var tNow = now(), loud = tNow - hitAcc.t > 160;      // walls send an event every step while you scrape: keep the sound / flash from stacking
		if (loud) {
			burst(wall ? 0.32 : 0.2, wall ? 2400 + Math.random() * 900 : 380, (wall ? 0.16 : 0.2) + k * 0.32, wall ? 3 : 1.2);
			tone(wall ? 120 : 90, 0.22, "sawtooth", 0.07 + k * 0.08, 45);
			if (wall) tone(1800 + Math.random() * 600, 0.12, "square", 0.025 + k * 0.03, 900);
		}
		run.shake = Math.max(run.shake, (wall ? 0.18 : 0.22) + k * 0.5);
		if (view && view.hit) view.hit(e.e, me, k);
		if (tNow - hitAcc.t > 900) hitAcc.dv = 0;
		hitAcc.dv += Math.max(0, dv); hitAcc.t = tNow;
		var st = $("hr-stage"); st.classList.remove("hr-hit"); void st.offsetWidth; st.classList.add("hr-hit");
		var lost = Math.round(hitAcc.dv * 3.6), chip = $("hr-loss");
		if (lost >= 1) { chip.textContent = "−" + lost + " km/h"; chip.classList.add("on"); }
		clearTimeout(hitTimer); hitTimer = setTimeout(function () { chip.classList.remove("on"); st.classList.remove("hr-hit"); }, 1100);
	}
	function ghostNow() {
		var race = run.race, me = race.me;
		if (!run.ghost || S.ghost === "off" || (S.ghost === "trial" && race.mode !== "trial" && S.mode !== "attack") || me.lap < 1 || race.phase === "count") return null;
		var gh = H.ghostAt(race.tr, run.ghost, race.t - me.lapStart);
		return gh && !gh.end ? gh : null;
	}
	function frame(dtReal) {
		readPad();
		var race = run.race;
		if (run.state === "play" || (run.state === "done" && race)) {
			run.acc += Math.min(0.1, dtReal);
			var n = 0;
			while (run.acc >= DT && n < 24) { stepOnce(); run.acc -= DT; n++; }
			engineSet(race.me);
		}
		run.shake = Math.max(0, run.shake - dtReal * 1.5);
		var gh = race ? ghostNow() : null;
		if (view && race && (viewing || snapNext)) view.draw(race, { cam: S.cam, ghost: gh, dt: dtReal, lines: S.lines, shake: run.shake, snap: snapNext }); snapNext = false;
		if (race) { drawMap(gh); hud(false); }
	}
	function loop(t) {
		var d = run.last ? (t - run.last) / 1000 : 0.016; run.last = t;
		frame(Math.min(0.1, Math.max(0, d)));
		requestAnimationFrame(loop);
	}

	/* ---------- layout + 3D ---------- */
	var stage = $("hr-stage"), box3 = $("hr-3d");
	function layout() { if (view) view.size(box3.clientWidth, box3.clientHeight); }
	if (window.ResizeObserver) new ResizeObserver(layout).observe(box3); else window.addEventListener("resize", layout);
	if (window.IntersectionObserver) new IntersectionObserver(function (es) { viewing = es[0].isIntersecting; }).observe(stage); else viewing = true;
	function boot3d() {
		$("hr-status").textContent = "Loading the 3D view…";
		window.HR3D.create(box3).then(function (v) {
			view = v; layout();
			view.setTrack(run.race.tr); view.setShips(run.race);
			$("hr-status").textContent = "";
			[].forEach.call($("hr-tracks").querySelectorAll(".hr-trk"), function (b) { drawThumb(b.querySelector("canvas"), b.getAttribute("data-t")); });
		}, function () { $("hr-status").textContent = "The 3D view could not load (no WebGL, or the three.js file was blocked). Check your connection and reload."; });
	}
	function addPanel() { var v = $("hr-view"); if (window.MESPanel && !v.__mesPanel) window.MESPanel.add(v, { bar: $("hr-vbar"), stage: stage, onChange: function () { applyBar(); setTimeout(layout, 40); } }); }

	/* ---------- start ---------- */
	setupUi(); syncSetup(); wireTouch();
	newPreview(); renderRecs();
	wireLogin($("hr-hlogin")); loadLb();
	if (window.MESPanel) addPanel(); else window.addEventListener("load", addPanel);
	boot3d();
	requestAnimationFrame(loop);
	window.MESHoverDebug = {
		get race() { return run.race; }, get rec() { return run.rec; }, get view() { return view; }, run: run, S: S, start: start,
		step: function (sec) { if (run.state === "pause") { run.state = "play"; hideOv(); buttons(); } var n = Math.round((sec || 0.016) / DT); for (var i = 0; i < n; i++) { if (run.state === "play" || run.state === "done") stepOnce(); } snapNext = true; frame(0.016); return run.race; },
		key: function (name, down) { keys[name] = down !== false; },
		auto: function (on) { run.autoPilot = on !== false; if (run.race) { run.race.me.lvl = H.LEVELS.hard; run.race.me.skill = H.LEVELS.hard.skill; } }
	};
})();
