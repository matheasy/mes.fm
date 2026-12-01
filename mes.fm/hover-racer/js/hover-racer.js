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
		if (cache[def.id]) return cache[def.id];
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
		cache[def.id] = tr;
		return tr;
	};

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
				ring.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(v3(fr.R), v3(fr.U), v3(fr.T)));
				g.add(ring);
			}
		}
		// arches every ~320 m and a start gate
		var archMat = new THREE.MeshStandardMaterial({ color: 0x2a2f3a, metalness: 0.7, roughness: 0.35, emissive: hex(th.edge), emissiveIntensity: 0.15 });
		for (var sa = 0; sa < tr.L - 100; sa += 320) {
			if (tr.tunnel[Math.floor(sa / tr.ds) % N]) continue;
			H.frame(tr, sa, fr);
			var arch = new THREE.Mesh(new THREE.TorusGeometry(W + 2.5, 0.7, 6, 24, Math.PI), archMat);
			arch.position.set(fr.P[0], fr.P[1], fr.P[2]);
			arch.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(v3(fr.R), v3(fr.U), v3(fr.T)));
			g.add(arch);
		}
		H.frame(tr, 0, fr);
		var check = canvasTex(256, 32, function (c, w, h) { for (var x = 0; x < 16; x++) for (var y = 0; y < 2; y++) { c.fillStyle = (x + y) % 2 ? "#111" : "#f4f4f4"; c.fillRect(x * 16, y * 16, 16, 16); } });
		var lineM = new THREE.Mesh(new THREE.PlaneGeometry(tr.width, 4), new THREE.MeshBasicMaterial({ map: check, side: THREE.DoubleSide }));
		lineM.position.set(fr.P[0] + fr.U[0] * 0.05, fr.P[1] + fr.U[1] * 0.05, fr.P[2] + fr.U[2] * 0.05);
		lineM.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(v3(fr.R), v3(fr.T).negate(), v3(fr.U)));
		g.add(lineM);
		var gateTex = canvasTex(512, 64, function (c, w, h) { c.fillStyle = "#0b0d14"; c.fillRect(0, 0, w, h); c.fillStyle = th.edge2; c.font = "bold 40px system-ui, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("MES HOVER RACER", w / 2, h / 2 + 2); });
		var banner = new THREE.Mesh(new THREE.PlaneGeometry(tr.width + 4, 3), new THREE.MeshBasicMaterial({ map: gateTex, side: THREE.DoubleSide }));
		banner.position.set(fr.P[0] + fr.U[0] * 11, fr.P[1] + fr.U[1] * 11, fr.P[2] + fr.U[2] * 11);
		banner.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(v3(fr.R).negate(), v3(fr.U), v3(fr.T).negate()));
		g.add(banner);
		[-1, 1].forEach(function (sd2) {
			var post = new THREE.Mesh(new THREE.BoxGeometry(1, 12, 1), archMat);
			post.position.set(fr.P[0] + fr.R[0] * (W + 1.5) * sd2 + fr.U[0] * 6, fr.P[1] + fr.R[1] * (W + 1.5) * sd2 + fr.U[1] * 6, fr.P[2] + fr.R[2] * (W + 1.5) * sd2 + fr.U[2] * 6);
			post.quaternion.copy(banner.quaternion); g.add(post);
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
			sp.position.set(sd * 0.95, 0.42, -2.5); sp.scale.set(1.4, 1.4, 1); g.add(sp); glows.push(sp);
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
		this.t += dt;
		if (this.padTex) this.padTex.offset.y -= dt * 1.6;
		if (this.auroras) this.auroras.forEach(function (m, i) { m.opacity = 0.35 + 0.25 * Math.sin(self.t * 0.4 + i * 1.3); m.map.offset.x += dt * 0.004 * (i + 1); });
		if (this.planet) this.planet.rotation.y += dt * 0.004;
		race.ships.forEach(function (sh, i) {
			var mesh = self.shipMeshes[i]; if (!mesh) return;
			var bob = Math.sin(self.t * 3 + i) * 0.07, yaw = Math.atan2(sh.vx, Math.max(8, sh.v)) * 0.8 + sh.steer * 0.06;
			self.poseShip(mesh, sh.s, sh.x, 0.95 + bob, -yaw, sh.steer * 0.32 + (sh.inp.abR - sh.inp.abL) * 0.12);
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
		var ku = 1 - Math.exp(-dt * (mode === "cockpit" ? 20 : 6));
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
	var S = { track: "mesa", ship: "comet", mode: "race", lvl: "normal", riv: 5, laps: 3, cam: "chase", snd: true, vol: 0.6, auto: COARSE, lines: true, map: true, ghost: "trial", name: "", rec: {}, rtab: "mesa" };
	try { var sv = JSON.parse(localStorage.getItem(LS) || "null"); if (sv && typeof sv === "object") for (var k in S) if (sv[k] !== undefined) S[k] = sv[k]; } catch (e) {}
	function save() { try { localStorage.setItem(LS, JSON.stringify(S)); } catch (e) {} }
	function ghostKey(id) { return "mes-hover-racer:ghost:" + id; }
	function loadGhost(id) { try { var g = JSON.parse(localStorage.getItem(ghostKey(id)) || "null"); return g && H.ghostOk(H.build(id), g) ? g : null; } catch (e) { return null; } }
	function saveGhost(id, g) { try { localStorage.setItem(ghostKey(id), JSON.stringify(H.packGhost(g))); } catch (e) {} }
	(function fromQuery() {
		var q = new URLSearchParams(location.search);
		var t = q.get("track"); if (t && H.TRACKS.some(function (d) { return d.id === t; })) S.track = t;
		if (q.get("mode") === "trial") S.mode = "trial";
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
		$("hr-vol").addEventListener("input", function () { S.vol = +this.value; save(); if (master) master.gain.value = S.vol; });
		$("hr-ghost").addEventListener("change", function () { S.ghost = this.value; save(); });
		$("hr-name").addEventListener("change", function () { S.name = this.value.trim().slice(0, 20); save(); });
		[["hr-auto", "auto"], ["hr-lines", "lines"], ["hr-mapon", "map"]].forEach(function (p) { $(p[0]).addEventListener("change", function () { S[p[1]] = this.checked; save(); syncSetup(); }); });
		$("hr-go").addEventListener("click", function () { if (run.state === "pause") resume(); else start(); });
		$("hr-pause").addEventListener("click", function () { if (run.state === "play") pause(); else if (run.state === "pause") resume(); });
		$("hr-restart").addEventListener("click", function () { start(); });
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
		$("hr-desc").textContent = d.name + ": " + d.desc + (S.mode === "trial" ? " Time trial: just you and the ghost of your best lap, as many laps as you like." : "");
		root.classList.toggle("hr-touchon", COARSE);
		$("hr-touch").hidden = !COARSE;
		$("hr-touch").querySelector(".hr-tth").hidden = !!S.auto;
	}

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
		pad.st = ax; pad.th = Math.max(b(7), b(0)); pad.br = Math.max(b(6), b(1)); pad.abL = b(4) > 0.5; pad.abR = b(5) > 0.5;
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
	var run = { state: "idle", race: null, acc: 0, last: 0, ghost: null, grec: null, shake: 0, msgT: 0, lastBeep: 4, newRec: null };
	var view = null, viewing = false, snapNext = false;
	function makeRace(count) {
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
		run.ghost = loadGhost(S.track);
		if (view) { if (view.tr !== run.race.tr) view.setTrack(run.race.tr); view.setShips(run.race); }
		drawMapBase();
		hideOv(); $("hr-after").hidden = true;
		engineOn(); buttons(); hud(true);
		$("hr-status").textContent = S.mode === "trial" ? "Time trial on " + H.track(S.track).name + ". Press P to stop." : "";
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
	}
	function showOv(html) { var o = $("hr-ov"); o.innerHTML = html; o.hidden = false; }
	function hideOv() { $("hr-ov").hidden = true; }
	$("hr-ov").addEventListener("click", function (e) {
		var b = e.target.closest("[data-o]"); if (!b) return;
		var o = b.getAttribute("data-o");
		if (o === "go" || o === "restart") start(); else if (o === "resume") resume();
		else if (o === "stop") { run.state = "done"; engineOff(); finishTrial(); }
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
		var race = run.race, me = race.me, d = H.track(S.track), r = recOf(d.id), key = S.lvl + "|" + race.laps;
		engineOff();
		var entry = { t: Math.round(me.finishT * 1000) / 1000, ship: me.spec.name, name: S.name || "", d: Date.now(), place: place, riv: race.ships.length - 1 };
		var list = r.races[key] || [], prev = list.length ? list[0].t : Infinity;
		r.races[key] = H.addBest(list, entry, 10); save();
		var order = race.ships.slice().sort(function (a, b) { return a.place - b.place; });
		var rows = order.map(function (s) { return '<tr class="' + (s === me ? "me" : "") + '"><td>' + s.place + "</td><td>" + esc(s === me ? (S.name || "You") : s.name) + "</td><td>" + (s.done ? H.fmt(s.finishT) : "racing") + "</td><td>" + (s.best ? H.fmt(s.best) : "") + "</td></tr>"; }).join("");
		var title = place === 1 ? "You win!" : H.ordinal(place) + " place";
		showOv('<div><span class="hr-ovt">' + title + "</span><p>" + esc(d.name) + ", " + H.LEVELS[S.lvl].name + ", " + race.laps + " lap" + (race.laps > 1 ? "s" : "") + ": " + H.fmt(me.finishT) + (me.finishT < prev ? " · <b>your best</b>" : "") + "</p><table><tr><th></th><th>Pilot</th><th>Time</th><th>Best lap</th></tr>" + rows + '</table><button type="button" class="hr-ovbtn" data-o="restart">↺ Race again</button><button type="button" class="hr-ovbtn alt" data-o="next">Next track ▶</button></div>');
		tone(place === 1 ? 784 : 523, 0.2, "triangle", 0.2); tone(place === 1 ? 988 : 659, 0.2, "triangle", 0.2, 0, 0.18); tone(place === 1 ? 1318 : 784, 0.5, "triangle", 0.2, 0, 0.36);
		$("hr-status").textContent = title + " in " + H.fmt(me.finishT) + ".";
		renderRecs(); buttons();
	}
	function finishTrial() {
		var me = run.race.me;
		showOv('<div><span class="hr-ovt">Time trial</span><p>' + me.laps.length + " lap" + (me.laps.length === 1 ? "" : "s") + (me.best ? ", best " + H.fmt(me.best) : "") + '</p><button type="button" class="hr-ovbtn" data-o="restart">↺ Again</button></div>');
		buttons();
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
		keys2.forEach(function (k3) { var p = k3.split("|"); html += "<div><h3>Races: " + esc((H.LEVELS[p[0]] || {}).name || p[0]) + ", " + p[1] + " lap" + (p[1] === "1" ? "" : "s") + "</h3>" + table(r.races[k3], true) + "</div>"; });
		if (!keys2.length) html += '<div><h3>Races</h3><p class="hr-empty">Finish a race to see your times here.</p></div>';
		var g = loadGhost(S.rtab);
		html += "<div><h3>Ghost</h3><p class=\"hr-empty\">" + (g ? "Saved: your " + H.fmt(g.t) + " lap. Race it in Time trial." : "Not yet: finish a full lap.") + "</p></div>";
		$("hr-rgrid").innerHTML = html;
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
		var wasCount = race.phase === "count";
		H.step(race, DT);
		if (wasCount) {
			var c = Math.ceil(race.count);
			if (c < run.lastBeep && c > 0) { run.lastBeep = c; msg(String(c), 700); tone(440, 0.16, "square", 0.12); }
		}
		race.events.forEach(function (e) {
			if (e.e === "go") { msg("GO!", 800); tone(880, 0.35, "square", 0.14); }
			else if (e.e === "boost") { burst(0.6, 1600, 0.25, 0.5); tone(320, 0.5, "sawtooth", 0.06, 900); run.shake = Math.max(run.shake, 0.12); }
			else if (e.e === "wall") { burst(0.25, 700 + Math.random() * 400, 0.12 + e.k * 0.35, 1.5); run.shake = Math.max(run.shake, 0.15 + e.k * 0.5); }
			else if (e.e === "bump") { burst(0.15, 400, 0.15 * e.k + 0.05, 2); run.shake = Math.max(run.shake, 0.2); }
			else if (e.e === "lap") onLap(e.t);
			else if (e.e === "finish") { run.state = "done"; setTimeout(function () { finishRace(e.place); }, 900); }
		});
		// ghost recording: one sample every GHOST_DT from the start of the lap
		if (race.phase !== "count" && me.lap > 0) {
			if (!run.grec) run.grec = { s: [], x: [], t: 0, start: me.lapStart };
			var g = run.grec;
			while (race.t - g.start >= g.s.length * H.GHOST_DT) { g.s.push(me.s); g.x.push(me.x); if (g.s.length > 40000) break; }
		}
	}
	function ghostNow() {
		var race = run.race, me = race.me;
		if (!run.ghost || S.ghost === "off" || (S.ghost === "trial" && race.mode !== "trial") || me.lap < 1 || race.phase === "count") return null;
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
	function addPanel() { var v = $("hr-view"); if (window.MESPanel && !v.__mesPanel) window.MESPanel.add(v, { bar: $("hr-vbar"), stage: stage, onChange: function () { setTimeout(layout, 40); } }); }

	/* ---------- start ---------- */
	setupUi(); syncSetup(); wireTouch();
	newPreview(); renderRecs();
	if (window.MESPanel) addPanel(); else window.addEventListener("load", addPanel);
	boot3d();
	requestAnimationFrame(loop);
	window.MESHoverDebug = {
		get race() { return run.race; }, get view() { return view; }, run: run, S: S, start: start,
		step: function (sec) { if (run.state === "pause") { run.state = "play"; hideOv(); buttons(); } var n = Math.round((sec || 0.016) / DT); for (var i = 0; i < n; i++) { if (run.state === "play" || run.state === "done") stepOnce(); } snapNext = true; frame(0.016); return run.race; },
		key: function (name, down) { keys[name] = down !== false; },
		auto: function (on) { if (run.race) { run.race.me.ai = on !== false; run.race.me.lvl = H.LEVELS.hard; run.race.me.skill = 0.96; } }
	};
})();
