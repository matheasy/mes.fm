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
