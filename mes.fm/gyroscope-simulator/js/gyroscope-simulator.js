/* MESGyro (2026-12-06 rework, step 1): a symmetric spinning top on a glass surface.
   Pure maths, no DOM. Runs in node: require('./tool_apps_src/gyroscope-simulator/lib.js').
   Node tests: node tool_apps_src/gyroscope-simulator-tests.js

   The top = a uniform disc (mass m, diameter D, thickness t) whose centre sits a height l above the tip, on a massless spindle.
   Every formula used on the page is here, so the page's numbers and the simulator use the same code.

   Simulator: full Newton-Euler rigid body (6 degrees of freedom, no fast-top approximation):
     m dv/dt = F_gravity + F_contact,   I dw/dt + w x (I w) = torque about the centre of mass (body frame),
   orientation as a unit quaternion, fixed-step RK4. The tip contact is a constraint solved every step:
     "fixed": the tip point is held (3 unknown force components, a pivot / dimple),
     "glass": the tip stays on the plane z = 0; Coulomb friction with stick / slip: the tip sticks while the sideways force needed is at most mu N, else slides with friction mu N against the sliding.
   Step 1 (2026-12-13 simplification): precession only, no spin or precession friction (tau0 = b = kp = 0; the code paths stay for later steps). */
(function (root) {
	'use strict';
	var G = {};
	var PI = Math.PI, D2R = PI / 180;
	G.D2R = D2R;

	/* Defaults in page units. surf = surface id from SURFACES (sets mu; "dimple" = tip held in one spot).
	   start: auto = the steady start the surface allows (tip still if friction can hold it, else centre of mass still). */
	G.DEF = { m: 50, D: 50, t: 6, h: 40, rpm: 2500, tilt: 45, surf: 'glass', mu: 0.6, start: 'auto', stop: 0, stopU: 's', tipr: 0, tipk: 'spin', mount: 'surface', bm: 15, rmodel: 'main', g: 9.81, T: 30 };
	/* tipk: 'spin' = the ball tip is part of the spinning top (a spinning top); 'still' = the ball is on a frame that does not spin about the axis,
	   only the rotor inside does (a gyroscope). Model choice for 'still': the frame is weightless and does not turn about its own axis.
	   tipr = radius of a rounded (ball) tip in mm, 0 = sharp point. h = from the bottom of the tip to the disc centre along the axis.
	   The lever arm used everywhere, p.l, is from the ball's centre to the centre of mass: l = h - a. rmodel: rising model (only 'main' = mainstream for now). */

	/* Coefficients of friction, metal tip on the surface. Typical values from the Engineering ToolBox table
	   "Friction - Coefficients for Common Materials and Surfaces" (range = the table's range, mu = the value we use). */
	G.SURFACES = [
		{ id: 'none', name: 'No friction', mu: 0, range: 'ideal', note: 'not a real surface: the limit μ = 0' },
		{ id: 'ice', name: 'Ice', mu: 0.03, range: '0.03', note: 'steel on clean, dry ice' },
		{ id: 'ptfe', name: 'Teflon (PTFE)', mu: 0.1, range: '0.05 – 0.2', note: 'PTFE on steel, clean and dry' },
		{ id: 'gglass', name: 'Greased glass', mu: 0.25, range: '0.2 – 0.3', note: 'glass on metal, greased' },
		{ id: 'wood', name: 'Wood', mu: 0.4, range: '0.2 – 0.6', note: 'wood on clean metal' },
		{ id: 'glass', name: 'Glass', mu: 0.6, range: '0.5 – 0.7', note: 'glass on metal, clean and dry' }
	];
	/* where the tip sits: on the surface (can slide), in a dimple in a fixed base, in a dimple in a base free to turn about the vertical,
	   or in a dimple in an ice block (mass bm) that can slide on the surface (mu = block on the surface) */
	G.MOUNTS = [
		{ id: 'surface', name: 'On the surface' },
		{ id: 'dimple', name: 'In a dimple, fixed base' },
		{ id: 'turn', name: 'In a cup on a stand that turns' },
		{ id: 'block', name: 'In a dimple on an ice block' }
	];
	G.surface = function (id) { for (var i = 0; i < G.SURFACES.length; i++) if (G.SURFACES[i].id === id) return G.SURFACES[i]; return null; };

	/* page units -> SI */
	G.si = function (u) {
		var p = {};
		p.m = u.m / 1000; p.R = u.D / 2000; p.t = u.t / 1000; p.a = Math.max(0, Math.min((+u.tipr || 0), u.h * 0.8)) / 1000; p.l = u.h / 1000 - p.a; p.gyro = u.tipk === 'still';
		p.w3 = u.rpm * 2 * PI / 60; p.th = u.tilt * D2R; p.g = u.g || 9.81; p.T = u.T || 30;
		var mt = u.mount || (u.surf === 'dimple' ? 'dimple' : 'surface');
		p.tip = mt === 'dimple' ? 'fixed' : mt === 'turn' ? 'turn' : mt === 'block' ? 'block' : 'glass';
		p.held = p.tip !== 'glass'; p.mu = (p.tip === 'fixed' || p.tip === 'turn') ? Infinity : +u.mu;
		/* base: ice block of mass bm (cube of ice, 917 kg/m^3) or a turning disc of mass bm and radius 30 mm */
		p.mb = Math.max(0.001, (+u.bm || 15) / 1000); var bb = Math.cbrt(p.mb / 917 / 0.5475); p.bb = bb; p.bt = 0.7 * bb; p.bs = 0.75 * bb; /* ice block: slope-sided, bottom bb, top 0.7 bb, height 0.75 bb (volume = mass / 917) */ p.Ib = 0.5 * p.mb * 0.006 * 0.006; /* turning part of a gyro stand: post + cup, radius ~6 mm */
		p.post = p.tip === 'turn' ? 0.05 : 0; /* the stand holds the pivot 50 mm above the table */
		p.b = 0; p.kp = 0; /* no air drag or precession friction in this step */
		var I = G.inertia(p.m, p.R, p.t, p.l); p.I3 = I.I3; p.I1c = I.I1c; p.I1 = I.I1;
		/* (15) spin friction: a steady torque tau0 along the axis that would stop the spin after u.stop seconds (0 = off) */
		p.stop = +u.stop || 0; p.tau0 = p.stop > 0 ? p.I3 * p.w3 / p.stop : 0;
		if (p.stop > 0) p.T = Math.min(3700, Math.max(p.T, p.stop * 1.05));
		p.mgl = p.m * p.g * p.l;
		p.start = G.startMode(p, u.start || 'auto');
		return p;
	};
	G.rpm = function (w) { return w * 60 / (2 * PI); };
	G.radps = function (rpm) { return rpm * 2 * PI / 60; };

	/* (1)-(3) Moments of inertia of a uniform disc (radius R, thickness t) whose centre is l above the tip.
	   I3  = (1/2) m R^2                     about the symmetry axis
	   I1c = (1/4) m R^2 + (1/12) m t^2      about a diameter through the centre of mass
	   I1  = I1c + m l^2                     about a horizontal axis through the tip (parallel-axis theorem) */
	G.inertia = function (m, R, t, l) {
		var I3 = 0.5 * m * R * R, I1c = 0.25 * m * R * R + m * t * t / 12;
		return { I3: I3, I1c: I1c, I1: I1c + m * l * l };
	};

	/* (7) Fast-top precession: Omega = m g l / (I3 w3) */
	G.fastOmega = function (p, w3) { return p.mgl / (p.I3 * (w3 === undefined ? p.w3 : w3)); };

	/* (8) / (11) Steady precession, exact: I cos(th) W^2 - I3 w3 W + m g l = 0, I = I1 (tip still) or I1c (centre of mass still).
	   Returns both roots; ok = false when the spin is too low. */
	G.steady = function (I1e, I3, w3, mgl, th) {
		var c = Math.cos(th), L = I3 * w3;
		if (Math.abs(c) < 1e-12) return { ok: true, slow: mgl / L, fast: Infinity, disc: L * L };
		var d = L * L - 4 * I1e * c * mgl;
		if (d < 0) return { ok: false, slow: NaN, fast: NaN, disc: d };
		var s = Math.sqrt(d);
		return { ok: true, slow: 2 * mgl / (L + s), fast: (L + s) / (2 * I1e * c), disc: d };
	};
	/* lowest spin for which steady precession exists at tilt th */
	G.minSpinSteady = function (I1e, I3, mgl, th) { return 2 * Math.sqrt(Math.max(0, I1e * mgl * Math.cos(th))) / I3; };
	/* (10) friction needed to keep the tip still in steady precession: mu >= W^2 l sin(th) / g */
	G.muHold = function (W, l, th, g) { return W * W * l * Math.sin(th) / g; };
	/* (13) sharp tip sliding with friction mu N (N ~ m g): the tilt grows at d(th)/dt = mu m g l / (I3 w3) (fast top) */
	G.sinkRate = function (p, mu) { return (mu === undefined ? p.mu : mu) * p.mgl / (p.I3 * p.w3); };
	/* (15) spin with a steady friction torque tau0: w3(t) = w0 - tau0 t / I3 */
	G.spinAt = function (p, t) { return Math.max(0, p.w3 - p.tau0 * t / p.I3); };
	/* tilt at which the disc rim touches the surface: tan(th) = (l - t/2) / R */
	G.fallTilt = function (p) {
		/* lowest point of the disc rim: a + (l - t/2) cos(th) - R sin(th) = 0 (a = 0: tan th = (l - t/2) / R) */
		var f = function (th) { return (p.post || 0) + p.a + (p.l - p.t / 2) * Math.cos(th) - p.R * Math.sin(th); }, lo = 0, hi = Math.PI / 2;
		if (f(hi) > 0) return hi;
		for (var i = 0; i < 60; i++) { var mid = (lo + hi) / 2; if (f(mid) > 0) lo = mid; else hi = mid; }
		return lo;
	};
	/* (16) rounded tip of radius a (fast top, centre of mass nearly still): the contact point slides at sin(th) (a w3 - Omega l) along e_phi.
	   Forward sliding (a w3 > Omega l) makes friction lift the top: d(th)/dt = -mu m g (l + a cos th) / (I3 w3); backward: +mu m g (l + a cos th) / (I3 w3). */
	G.riseRate = function (p, th, w3, W) {
		w3 = w3 === undefined ? p.w3 : w3; W = W === undefined ? G.fastOmega(p, w3) : W;
		var slip = p.a * w3 - W * p.l, mag = p.mu * p.m * p.g * (p.l + p.a * Math.cos(th)) / (p.I3 * w3);
		return slip > 0 ? -mag : (slip < 0 ? mag : 0);
	};
	/* spin above which a rounded tip rises (fast top): a w3 > Omega l with Omega = m g l / (I3 w3)  =>  w3 > l sqrt(m g / (a I3)) */
	G.canRise = function (p) { return p.a > 0 && !p.gyro; };
	G.riseSpin = function (p) { return G.canRise(p) ? p.l * Math.sqrt(p.m * p.g / (p.a * p.I3)) : Infinity; };
	/* which steady start: 'tip' (tip still, I1 root) or 'com' (centre of mass still, I1c root) */
	G.startMode = function (p, want) {
		if (want === 'tip' || want === 'com') return want;
		if (p.held) return 'tip';
		if (G.canRise(p)) return 'com'; /* a ball tip cannot stay put while it spins: its contact point slides */
		var s = G.steady(p.I1, p.I3, p.w3, p.mgl, p.th);
		return s.ok && p.mu >= G.muHold(s.slow, p.l, p.th, p.g) ? 'tip' : 'com';
	};

/* ---------------- vectors / quaternions ---------------- */
	function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
	function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
	function qmat(q) { /* rotation matrix (body -> world), row-major 3x3 */
		var w = q[0], x = q[1], y = q[2], z = q[3];
		return [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y),
			2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x),
			2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)];
	}
	function mv(M, v) { return [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[3] * v[0] + M[4] * v[1] + M[5] * v[2], M[6] * v[0] + M[7] * v[1] + M[8] * v[2]]; }
	function mtv(M, v) { return [M[0] * v[0] + M[3] * v[1] + M[6] * v[2], M[1] * v[0] + M[4] * v[1] + M[7] * v[2], M[2] * v[0] + M[5] * v[1] + M[8] * v[2]]; }
	function qmul(a, b) {
		return [a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3], a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
			a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1], a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]];
	}
	G.qmat = qmat; G.qmul = qmul;
	/* orientation with the symmetry axis at tilt th, azimuth ph: R = Rz(ph) Ry(th) */
	function qFromTilt(th, ph) { return qmul([Math.cos(ph / 2), 0, 0, Math.sin(ph / 2)], [Math.cos(th / 2), 0, Math.sin(th / 2), 0]); }
	G.qFromTilt = qFromTilt;

	/* ---------------- simulator ---------------- */
	/* state y = [x y z, vx vy vz, q0 q1 q2 q3, wx wy wz (body frame)]; x = centre of mass, tip at x - l e3.
	   Starts already in steady precession (no nutation): start 'tip' = tip still, centre of mass going round (root with I1);
	   start 'com' = centre of mass still, tip going round (root with I1c). */
	G.initial = function (p) {
		var th = p.th, e3 = [Math.sin(th), 0, Math.cos(th)], W = 0, note = '', mode = p.start === 'com' && !p.held ? 'com' : 'tip', I1e = mode === 'com' ? p.I1c : p.I1;
		var s = G.steady(I1e, p.I3, p.w3, p.mgl, th);
		if (s.ok) W = s.slow; else { W = G.fastOmega(p); note = 'nosteady'; }
		var q = qFromTilt(th, 0), R = qmat(q);
		var ww = [e3[0] * (p.w3 - W * Math.cos(th)), e3[1] * (p.w3 - W * Math.cos(th)), e3[2] * (p.w3 - W * Math.cos(th)) + W];
		var wb = mtv(R, ww), x = [p.l * e3[0], p.l * e3[1], p.a + p.l * e3[2]], v = [0, 0, 0];
		if (mode === 'tip') v = cross(ww, [x[0], x[1], x[2] - p.a]); /* tip (ball centre) at rest: centre of mass goes round it */
		var bv0 = [0, 0];
		/* block: if its friction can hold it while the centre of mass goes round, it starts still (like a fixed dimple);
		   otherwise top + block start with no momentum in total: the block moves with the held point, the centre of mass the other way */
		var holds = p.tip === 'block' && p.mu * (p.m + p.mb) * p.g >= p.m * W * W * p.l * Math.sin(th);
		if (p.tip === 'block' && !holds) {
			var u = cross(ww, [-x[0], -x[1], -(x[2] - p.a)]), k = p.mb / (p.m + p.mb);
			v = [-k * u[0], -k * u[1], 0]; bv0 = [v[0] + u[0], v[1] + u[1]];
		}
		return { y: [x[0], x[1], x[2], v[0], v[1], v[2], q[0], q[1], q[2], q[3], wb[0], wb[1], wb[2], 0, 0, bv0[0], bv0[1], 0, 0], W0: W, I1e: I1e, mode: mode, note: note };
	};

	var HUB = 2e-7, HUB0 = 2e-6; /* N m s, N m: friction in a stand's hub (model choice: a little viscous + a little dry drag on the turning post) */
	var BW = 300; /* constraint stabilisation (Baumgarte), rad/s */
	var STICK_V = 0.002; /* m/s: a tip sliding slower than this may stick (if friction can hold it) */
	var DELTA_SPIN = 1.0; /* rad/s: below this the dry spin friction is smoothed */

	/* derivative of the state; info (optional) gets the contact force, slip speed, precession rate */
	G.deriv = function (p, y, info) {
		var q = [y[6], y[7], y[8], y[9]], qn = Math.hypot(q[0], q[1], q[2], q[3]);
		q = [q[0] / qn, q[1] / qn, q[2] / qn, q[3] / qn];
		var R = qmat(q), e3 = [R[2], R[5], R[8]], wb = [y[10], y[11], y[12]], ww = mv(R, wb);
		var sB = [-p.l * e3[0], -p.l * e3[1], -p.l * e3[2]]; /* ball centre (or sharp tip) from the centre of mass */
		var s = p.held || !p.a ? sB : [sB[0], sB[1], sB[2] - p.a]; /* contact point from the centre of mass: straight below the ball centre */
		/* gyroscope tip (p.gyro): the ball is on the frame, which turns with the axis but not about it: its angular velocity is w minus the spin part w3 e3 */
		var gyr = p.gyro && p.a > 0 && !p.held, dz = [s[0] - sB[0], s[1] - sB[1], s[2] - sB[2]];
		var wt = gyr ? [ww[0] - wb[2] * e3[0], ww[1] - wb[2] * e3[1], ww[2] - wb[2] * e3[2]] : ww; /* angular velocity of the ball */
		var v = [y[3], y[4], y[5]], vB = cross(ww, sB), vD = cross(wt, dz), tipV = [v[0] + vB[0] + vD[0], v[1] + vB[1] + vD[1], v[2] + vB[2] + vD[2]];
		var tipP = [y[0] + s[0], y[1] + s[1], y[2] + s[2]];
		var MU = p.mu, bx = y[13] || 0, by = y[14] || 0, bvx = y[15] || 0, bvy = y[16] || 0, wbase = y[17] || 0;
		var az = p.held ? p.a : 0; /* height the held point (ball centre) or the contact point must stay at */
		var w3 = wb[2], c = e3[2], s2 = Math.max(1 - c * c, Math.pow(Math.sin(3 * D2R), 2));
		var phd = (ww[2] - w3 * c) / s2; /* precession rate d(phi)/dt */
		/* torques that do not depend on the contact force */
		var wr = p.tip === 'turn' ? w3 - wbase * e3[2] : w3; /* spin relative to the base it rubs on */
		var ts = p.tau0 * wr / Math.sqrt(wr * wr + DELTA_SPIN * DELTA_SPIN) + p.b * wr;
		/* precession friction: a drag on the motion of the axis = -kp * (the part of w that moves the axis, w - w3 e3); no part along the axis */
		var wp = [ww[0] - w3 * e3[0], ww[1] - w3 * e3[1], ww[2] - w3 * e3[2]];
		var tq0 = [-ts * e3[0] - p.kp * wp[0], -ts * e3[1] - p.kp * wp[1], -ts * e3[2] - p.kp * wp[2]];
		var I = [p.I1c, p.I1c, p.I3];
		var Iw = [I[0] * wb[0], I[1] * wb[1], I[2] * wb[2]], gyro = cross(wb, Iw);
		function acc(C) { /* C = contact force at the tip (world) -> [v dot, alpha body, tip acceleration] */
			var vd = [C[0] / p.m, C[1] / p.m, C[2] / p.m - p.g];
			var tc = cross(s, C);
			if (gyr) { var ta = dot(tc, e3); tc = [tc[0] - ta * e3[0], tc[1] - ta * e3[1], tc[2] - ta * e3[2]]; } /* the twist about the axis goes into the frame (held from turning), not the rotor */
			var tq = [tq0[0] + tc[0], tq0[1] + tc[1], tq0[2] + tc[2]], tb = mtv(R, tq);
			var ab = [(tb[0] - gyro[0]) / I[0], (tb[1] - gyro[1]) / I[1], (tb[2] - gyro[2]) / I[2]], aw = mv(R, ab);
			var a2 = cross(ww, cross(ww, sB)), a1;
			if (gyr) { /* ball's angular acceleration = d/dt of (w - w3 e3) = R (alpha_b with no 3 part + w_b x w_f,b) */
				var af = mv(R, [ab[0] - wb[2] * wb[1], ab[1] + wb[2] * wb[0], 0]), x1 = cross(aw, sB), x2 = cross(af, dz);
				a1 = [x1[0] + x2[0], x1[1] + x2[1], x1[2] + x2[2]];
			} else a1 = cross(aw, s); /* the contact point moves over the ball: its sliding changes by a_cm + alpha x s + w x (w x sB) */
			return { vd: vd, ab: ab, pa: [vd[0] + a1[0] + a2[0], vd[1] + a1[1] + a2[1], vd[2] + a1[2] + a2[2]] };
		}
		var a0 = acc([0, 0, 0]), C, slip = Math.hypot(tipV[0], tipV[1]), Nraw;
		var M = [], k;
		for (k = 0; k < 3; k++) { var e = [0, 0, 0]; e[k] = 1; var ak = acc(e).pa; M.push([ak[0] - a0.pa[0], ak[1] - a0.pa[1], ak[2] - a0.pa[2]]); }
		function solve3(tgt) { /* columns M[k] = tip response to a unit force along k: solve sum_k M[k] C_k = tgt (Cramer) */
			var m00 = M[0][0], m01 = M[1][0], m02 = M[2][0], m10 = M[0][1], m11 = M[1][1], m12 = M[2][1], m20 = M[0][2], m21 = M[1][2], m22 = M[2][2];
			var det = m00 * (m11 * m22 - m12 * m21) - m01 * (m10 * m22 - m12 * m20) + m02 * (m10 * m21 - m11 * m20);
			return [(tgt[0] * (m11 * m22 - m12 * m21) - m01 * (tgt[1] * m22 - m12 * tgt[2]) + m02 * (tgt[1] * m21 - m11 * tgt[2])) / det,
				(m00 * (tgt[1] * m22 - m12 * tgt[2]) - tgt[0] * (m10 * m22 - m12 * m20) + m02 * (m10 * tgt[2] - tgt[1] * m20)) / det,
				(m00 * (m11 * tgt[2] - tgt[1] * m21) - m01 * (m10 * tgt[2] - tgt[1] * m20) + tgt[0] * (m10 * m21 - m11 * m20)) / det];
		}
		var tz = -2 * BW * tipV[2] - BW * BW * (tipP[2] - az) - a0.pa[2], stick = false, abx = 0, aby = 0, bstick = true, Fb = 0;
		if (p.tip === 'fixed' || p.tip === 'turn') {
			C = solve3([-2 * BW * tipV[0] - BW * BW * tipP[0] - a0.pa[0], -2 * BW * tipV[1] - BW * BW * tipP[1] - a0.pa[1], tz]);
			Nraw = C[2]; stick = true;
		} else if (p.tip === 'block') {
			/* the ball sits in a dimple in a block of mass mb; the block slides on the surface with Coulomb friction MU (normal force mb g + C_z).
			   Block: mb a_b = -C_flat + F. The held point must move with the block: tip acceleration - a_b = Baumgarte target. */
			var tgx = -2 * BW * (tipV[0] - bvx) - BW * BW * (tipP[0] - bx) - a0.pa[0], tgy = -2 * BW * (tipV[1] - bvy) - BW * BW * (tipP[1] - by) - a0.pa[1];
			var vb = Math.hypot(bvx, bvy), mb = p.mb, Cs = null;
			if (MU > 0 && vb < STICK_V) {
				var kx = -BW * bvx, ky = -BW * bvy; /* sticking: the block is held still */
				Cs = solve3([tgx + kx, tgy + ky, tz]);
				var Fx = mb * kx + Cs[0], Fy = mb * ky + Cs[1], Nt = mb * p.g + Cs[2];
				if (Nt > 0 && Math.hypot(Fx, Fy) <= MU * Nt) { C = Cs; abx = kx; aby = ky; bstick = true; Fb = Math.hypot(Fx, Fy); }
				else Cs = Cs || null;
			}
			if (!C) {
				var ubx = 0, uby = 0;
				if (vb > 1e-9) { ubx = bvx / vb; uby = bvy / vb; } else if (Cs) { var cn = Math.hypot(Cs[0], Cs[1]) || 1; ubx = -Cs[0] / cn; uby = -Cs[1] / cn; }
				var Mm = [M[0].slice(), M[1].slice(), M[2].slice()];
				Mm[0][0] += 1 / mb; Mm[1][1] += 1 / mb; Mm[2][0] += MU * ubx / mb; Mm[2][1] += MU * uby / mb;
				var Ms = M; M = Mm; C = solve3([tgx - MU * ubx * p.g, tgy - MU * uby * p.g, tz]); M = Ms;
				var Nb = Math.max(0, mb * p.g + C[2]);
				abx = (-C[0] - MU * ubx * Nb) / mb; aby = (-C[1] - MU * uby * Nb) / mb; bstick = false; Fb = MU * Nb;
			}
			Nraw = C[2]; stick = true;
		} else {
			/* stick: the tip does not slide if the friction needed is at most mu N (Coulomb). Otherwise it slides with friction mu N against the sliding. */
			if (MU > 0 && slip < STICK_V) {
				C = solve3([-2 * BW * tipV[0] - a0.pa[0], -2 * BW * tipV[1] - a0.pa[1], tz]);
				Nraw = C[2];
				if (Nraw > 0 && Math.hypot(C[0], C[1]) <= MU * Nraw) stick = true;
			}
			if (!stick) {
				var ux, uy;
				if (slip > 1e-9) { ux = tipV[0] / slip; uy = tipV[1] / slip; }
				else if (C) { var ch = Math.hypot(C[0], C[1]) || 1; ux = -C[0] / ch; uy = -C[1] / ch; }
				else { ux = 0; uy = 0; }
				var d = [-MU * ux, -MU * uy, 1]; /* contact force per newton of N */
				var den = M[0][2] * d[0] + M[1][2] * d[1] + M[2][2];
				Nraw = tz / den;
				var N = Math.max(0, Nraw);
				C = [d[0] * N, d[1] * N, N];
			}
		}
		var a = acc(C);
		var qd = qmul(q, [0, wb[0], wb[1], wb[2]]);
		var wbd = p.tip === 'turn' && p.Ib > 0 ? (ts * e3[2] - HUB * wbase - HUB0 * wbase / Math.sqrt(wbase * wbase + 1)) / p.Ib : 0; /* the base takes the spin friction's reaction */
		if (info) { info.bx = bx; info.by = by; info.bv = Math.hypot(bvx, bvy); info.bstick = bstick; info.Fb = Fb; info.wbase = wbase; info.C = C; info.N = Nraw; info.slip = slip; info.stick = stick; info.phd = phd; info.w3 = w3; info.e3 = e3; info.tip = tipP; info.ww = ww; }
		return [v[0], v[1], v[2], a.vd[0], a.vd[1], a.vd[2], qd[0] / 2, qd[1] / 2, qd[2] / 2, qd[3] / 2, a.ab[0], a.ab[1], a.ab[2], bvx, bvy, abx, aby, wbd, wbase];
	};

	G.step = function (p, y, dt) {
		var n = y.length, k1 = G.deriv(p, y), t = new Array(n), i;
		for (i = 0; i < n; i++) t[i] = y[i] + 0.5 * dt * k1[i];
		var k2 = G.deriv(p, t);
		for (i = 0; i < n; i++) t[i] = y[i] + 0.5 * dt * k2[i];
		var k3 = G.deriv(p, t);
		for (i = 0; i < n; i++) t[i] = y[i] + dt * k3[i];
		var k4 = G.deriv(p, t), out = new Array(n);
		for (i = 0; i < n; i++) out[i] = y[i] + dt / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
		var qn = Math.hypot(out[6], out[7], out[8], out[9]);
		out[6] /= qn; out[7] /= qn; out[8] /= qn; out[9] /= qn;
		return out;
	};

	G.energy = function (p, y) {
		var wb = [y[10], y[11], y[12]];
		return 0.5 * p.m * (y[3] * y[3] + y[4] * y[4] + y[5] * y[5]) + 0.5 * (p.I1c * wb[0] * wb[0] + p.I1c * wb[1] * wb[1] + p.I3 * wb[2] * wb[2]) + p.m * p.g * y[2] +
			0.5 * p.mb * ((y[15] || 0) * (y[15] || 0) + (y[16] || 0) * (y[16] || 0)) * (p.tip === 'block' ? 1 : 0) + 0.5 * p.Ib * (y[17] || 0) * (y[17] || 0) * (p.tip === 'turn' ? 1 : 0);
	};

	/* Runner: works the whole run out in slices (call next(ms) until done). Rows every rec seconds:
	   {t, th, ph, phd, w3, x, y, z (centre of mass), tx, ty (tip), slip, N, E, q} */
	G.runner = function (p, opt) {
		opt = opt || {};
		var T0 = opt.T || p.T, dt = opt.dt || 2e-4, rec = opt.rec || (T0 > 120 ? 0.05 : 0.01), T = T0, ini = G.initial(p), y = ini.y, t = 0, rows = [], ft = G.fallTilt(p);
		var r = { rec: rec, rows: rows, done: false, end: '', W0: ini.W0, I1e: ini.I1e, mode: ini.mode, note: ini.note, minN: Infinity, maxSlip: 0, fallTilt: ft };
		var nextRec = 0, unw = 0, lastPh = null;
		function record() {
			var info = {}; G.deriv(p, y, info);
			var e3 = info.e3, th = Math.acos(Math.max(-1, Math.min(1, e3[2]))), ph = Math.atan2(e3[1], e3[0]);
			if (lastPh !== null) { var dph = ph - lastPh; if (dph > PI) dph -= 2 * PI; if (dph < -PI) dph += 2 * PI; unw += dph; } else unw = ph;
			lastPh = ph;
			rows.push({ t: t, th: th, ph: unw, phd: info.phd, w3: info.w3, x: y[0], y: y[1], z: y[2], tx: info.tip[0], ty: info.tip[1], vx: y[3], vy: y[4], slip: info.slip, stick: info.stick, f: Math.hypot(info.C[0], info.C[1]), N: info.N, E: G.energy(p, y), q: [y[6], y[7], y[8], y[9]], bx: info.bx, by: info.by, bv: info.bv, bstick: info.bstick, Fb: info.Fb, wbase: info.wbase, pb: y[18] || 0 });
			if (t > 0.05) r.minN = Math.min(r.minN, info.N);
			r.maxSlip = Math.max(r.maxSlip, info.slip);
			return th;
		}
		record(); nextRec = rec;
		r.next = function (ms) {
			if (r.done) return true;
			var t0 = Date.now();
			while (Date.now() - t0 < (ms || 20)) {
				for (var k = 0; k < 200; k++) {
					y = G.step(p, y, dt); t += dt;
					if (t >= nextRec - 1e-9) {
						nextRec += rec;
						var th = record();
						if (!isFinite(th)) { r.done = true; r.end = 'error'; return true; }
						if (th >= ft) { r.done = true; r.end = 'fell'; return true; }
						if (t >= T) { r.done = true; r.end = 'time'; return true; }
											}
				}
			}
			return false;
		};
		r.all = function () { while (!r.next(1e9)) { /* */ } return r; };
		return r;
	};

	/* average precession rate (rad/s) between t0 and t1 from recorded rows (unwrapped azimuth / time) */
	G.measuredOmega = function (rows, t0, t1) {
		var a = null, b = null;
		for (var i = 0; i < rows.length; i++) { if (a === null && rows[i].t >= t0) a = rows[i]; if (rows[i].t <= t1) b = rows[i]; }
		if (!a || !b || b.t - a.t < 1e-6) return NaN;
		return (b.ph - a.ph) / (b.t - a.t);
	};

	if (typeof module !== 'undefined' && module.exports) module.exports = G; else root.MESGyro = G;
})(this);

/* Gyroscope & Spinning Top, step 1 (simplified 2026-12-13): precession only. Parameters, live numbers for each numbered equation,
   diagrams drawn at your tilt, proof pop-ups, and the simulator (which says which equations it uses). All physics is in lib.js (MESGyro). */
(function () {
	'use strict';
	var G = window.MESGyro, root = document.getElementById('gy');
	if (!G || !root) return;
	var $ = function (id) { return document.getElementById(id); };
	var KEY = 'mes-gyroscope:v3', D2R = Math.PI / 180, R2D = 180 / Math.PI;
	var U = Object.assign({}, G.DEF);
	try { var sv = JSON.parse(localStorage.getItem(KEY) || 'null'); if (sv) Object.keys(G.DEF).forEach(function (k) { if (sv[k] !== undefined) U[k] = sv[k]; }); } catch (e) { /* */ }

	if (U.surf === 'dimple') { U.mount = 'dimple'; U.surf = 'glass'; U.mu = 0.6; }
	function held() { return U.mount === 'dimple' || U.mount === 'turn'; }
	/* ---------------- parameter fields ---------------- */
	var FIELDS = [
		{ k: 'rpm', label: 'Spin', unit: 'rpm', min: 300, max: 20000, step: 10, log: true },
		{ k: 'tilt', label: 'Tilt at the start θ', unit: '°', min: 5, max: 90, step: 0.5 },
		{ k: 'mount', label: 'Where the tip sits', seg: G.MOUNTS.map(function (o) { return [o.id, o.name]; }) },
		{ k: 'surf', label: 'Surface', surf: true },
		{ k: 'mu', label: 'Friction μ', unit: '', min: 0, max: 1, step: 0.01, note: 'estimate' },
		{ k: 'bm', label: 'Base mass (ice block or turning base)', unit: 'g', min: 1, max: 500, step: 1, log: true },
		{ k: 'tipr', label: 'Tip radius a', unit: 'mm', min: 0, max: 10, step: 0.5, note: '0 = sharp point' },
		{ k: 'tipk', label: 'Round tip', seg: [['spin', 'Spins with the top'], ['still', 'Gyroscope: does not spin']] },
		{ k: 'rmodel', label: 'Rising model', seg: [['main', 'Mainstream'], ['claude', 'Claude AI', true], ['mes', 'MES', true], ['owen', 'Owen Liang', true]] },
		{ k: 'stop', label: 'Spin friction: spin stops after', unit: 's', min: 5, max: 3600, step: 1, log: true, off: true, note: 'model', tu: true },
		{ k: 'start', label: 'Start', seg: [['auto', 'Automatic'], ['tip', 'Tip still'], ['com', 'Centre of mass still']] },
		{ k: 'm', label: 'Mass m', unit: 'g', min: 5, max: 500, step: 1, log: true, note: 'whole top' },
		{ k: 'D', label: 'Disc diameter D = 2R', unit: 'mm', min: 10, max: 150, step: 1 },
		{ k: 't', label: 'Disc thickness t', unit: 'mm', min: 1, max: 30, step: 0.5 },
		{ k: 'h', label: 'Disc centre above the tip l', unit: 'mm', min: 5, max: 120, step: 1 }
	];
	var inputs = {};
	function sliderPos(f, v) { if (f.off && !(v > 0)) return 0; if (f.off) return 20 + (Math.log(v / f.min) / Math.log(f.max / f.min)) * 980; return f.log ? Math.log(v / f.min) / Math.log(f.max / f.min) * 1000 : (v - f.min) / (f.max - f.min) * 1000; }
	function sliderVal(f, s) { if (f.off) { if (s < 20) return 0; var w = f.min * Math.pow(f.max / f.min, (s - 20) / 980); return Math.round(w / f.step) * f.step; } var v = f.log ? f.min * Math.pow(f.max / f.min, s / 1000) : f.min + (f.max - f.min) * s / 1000; return Math.round(v / f.step) * f.step; }
	function fmtIn(f, v) { if (f.off && !(v > 0)) return ''; if (f.tu && U.stopU === 'min') return (Math.round(v / 6) / 10).toLocaleString('en-US', { maximumFractionDigits: 1 }); var d = f.step < 0.01 ? 3 : f.step < 0.1 ? 2 : f.step < 1 ? 1 : 0; return (+v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }); }
	/* typed numbers: 12,000 or 12000 (commas ignored) */
	function readNum(t) { return parseFloat(String(t).replace(/[,\s]/g, '')); }
	/* 'spin stops after' typed in the chosen unit; '18 min', '18m', '90s' or '1:30' (min:s) also work */
	function readStop(t) {
		t = String(t).trim().toLowerCase();
		var m = t.match(/^(\d+):(\d{1,2})$/); if (m) return +m[1] * 60 + +m[2];
		var v = readNum(t.replace(/[a-z]+$/, '')); if (!isFinite(v)) return NaN;
		if (/m(in)?s?$/.test(t)) return v * 60; if (/s(ec)?s?$/.test(t)) return v;
		return U.stopU === 'min' ? v * 60 : v;
	}
	/* the box grows with what is in it */
	function fitBox(inp) { var n = Math.max(3, (inp.value || inp.placeholder || '').length); inp.style.width = 'calc(' + (n + 1) + 'ch + ' + (inp.closest('.gy-nou') ? '3.4em' : '4.6em') + ')'; }
	function buildFields() {
		var box = $('gy-fields'), html = '';
		FIELDS.forEach(function (f) {
			html += '<div class="gy-f" data-k="' + f.k + '"><div class="gy-fl"><span>' + f.label + '</span>' + (f.note ? '<small>' + f.note + '</small>' : '') + '</div>';
			if (f.surf) html += '<div class="gy-seg gy-surf" role="group" aria-label="Surface">' + G.SURFACES.map(function (o) { return '<button type="button" data-v="' + o.id + '" aria-pressed="false" title="' + o.note + (isFinite(o.mu) ? ' · μ ' + o.range : '') + '">' + o.name + (isFinite(o.mu) ? ' <small>' + o.mu + '</small>' : '') + '</button>'; }).join('') + '</div><small class="gy-surfnote" id="gy-surfnote"></small>';
			else if (f.seg) html += '<div class="gy-seg" role="group" aria-label="' + f.label + '">' + f.seg.map(function (o) { return '<button type="button" data-v="' + o[0] + '" aria-pressed="false"' + (o[2] ? ' disabled title="Coming in a later step"' : '') + '>' + o[1] + '</button>'; }).join('') + '</div>';
			else html += '<div class="gy-frow"><input type="range" min="0" max="1000" step="1" aria-label="' + f.label + '"><span class="' + (f.unit ? 'tu-suffix ' : '') + 'gy-sfx' + (f.unit ? '' : ' gy-nou') + '"><input type="text" inputmode="decimal" autocomplete="off"' + (f.off ? ' placeholder="off"' : '') + ' min="' + f.min + '" max="' + f.max + '" step="' + f.step + '" aria-label="' + f.label + (f.unit ? ' (' + f.unit + ')' : '') + '">' + (f.unit ? '<span>' + f.unit + '</span>' : '') + '</span>' + (f.tu ? '<button type="button" class="gy-tu" title="Seconds or minutes">min</button>' : '') + '</div>';
			html += '</div>';
		});
		box.innerHTML = html;
		FIELDS.forEach(function (f) {
			var el = box.querySelector('[data-k="' + f.k + '"]');
			if (f.surf || f.seg) {
				el.querySelectorAll('button').forEach(function (b) {
					b.addEventListener('click', function () {
						var v = b.getAttribute('data-v');
						if (f.surf) { U.surf = v; var sf = G.surface(v); if (sf && isFinite(sf.mu)) U.mu = sf.mu; }
						else U[f.k] = v;
						changed();
					});
				});
				inputs[f.k] = { el: el };
			} else {
				var r = el.querySelector('input[type=range]'), n = el.querySelector('.gy-sfx > input');
				var set = function (v) {
					U[f.k] = v;
					if (f.k === 'mu') { var m = G.SURFACES.filter(function (o) { return isFinite(o.mu) && Math.abs(o.mu - v) < 1e-9; })[0]; U.surf = m ? m.id : 'custom'; }
					changed();
				};
				r.addEventListener('input', function () { set(sliderVal(f, +r.value)); });
				n.addEventListener('change', function () { var v = f.tu ? readStop(n.value) : readNum(n.value); if (f.off && (n.value === '' || !(v > 0))) { set(0); return; } if (!isFinite(v)) return; set(Math.min(f.max, Math.max(f.min, v))); });
				inputs[f.k] = { el: el, r: r, n: n, f: f };
			}
		});
	}

	/* quick controls inside the simulator box (stay visible in Fill window / full screen) */
	var QC = [{ k: 'rpm', label: 'Spin' }, { k: 'tilt', label: 'Tilt θ' }, { k: 'tipr', label: 'Tip radius' }, { k: 'stop', label: 'Spin stops after' }, { k: 'mu', label: 'Surface friction μ' }, { k: 'bm', label: 'Base mass' }, { k: 'm', label: 'Mass m', more: 1 }, { k: 'D', label: 'Disc diameter', more: 1 }, { k: 't', label: 'Disc thickness', more: 1 }, { k: 'h', label: 'Centre above tip l', more: 1 }], qin = {};
	function buildQuick() {
		var box = $('gy-simctl'), html = '';
		QC.forEach(function (q) { var f = FIELDS.filter(function (x) { return x.k === q.k; })[0]; q.f = f; html += '<label class="gy-q' + (q.more ? ' gy-qx' : '') + '" data-k="' + q.k + '"><span>' + q.label + '</span><input type="range" min="0" max="1000" step="1" aria-label="' + q.label + '"><span class="' + (f.unit ? 'tu-suffix ' : '') + 'gy-sfx' + (f.unit ? '' : ' gy-nou') + '"><input type="text" class="gy-qn" inputmode="decimal" autocomplete="off" min="' + f.min + '" max="' + f.max + '" step="' + f.step + '" aria-label="' + q.label + (f.unit ? ' (' + f.unit + ')' : '') + '"' + (f.off ? ' placeholder="off"' : '') + '>' + (f.unit ? '<span>' + f.unit + '</span>' : '') + '</span>' + (f.tu ? '<button type="button" class="gy-tu" title="Seconds or minutes">min</button>' : '') + '</label>'; });
		html += '<label class="gy-qnear" id="gy-qnear">closest to <select id="gy-qnsel" aria-label="Surface: picking one sets μ">' + G.SURFACES.filter(function (o) { return isFinite(o.mu); }).map(function (o) { return '<option value="' + o.id + '">' + o.name + ' (' + o.mu + ')</option>'; }).join('') + '</select></label><label class="gy-q" id="gy-qtipkw"><span>Round tip</span><select id="gy-qtipk" aria-label="Round tip"><option value="spin">Spins with the top</option><option value="still">Gyroscope: does not spin</option></select></label><label class="gy-q"><span>Tip sits</span><select id="gy-qmount" aria-label="Where the tip sits">' + G.MOUNTS.map(function (o) { return '<option value="' + o.id + '">' + o.name + '</option>'; }).join('') + '</select></label>';
		html += '<label class="gy-q"><span>Rising model</span><select id="gy-qrm" aria-label="Rising model"><option value="main">Mainstream</option><option value="claude" disabled>Claude AI (later)</option><option value="mes" disabled>MES (later)</option><option value="owen" disabled>Owen Liang (later)</option></select></label><span class="gy-rmnote" id="gy-qrmnote"></span>';
		html += '<label class="gy-q gy-qx"><span>Start</span><select id="gy-qstart" aria-label="Start">' + FIELDS.filter(function (x) { return x.k === 'start'; })[0].seg.map(function (s) { return '<option value="' + s[0] + '">' + s[1] + '</option>'; }).join('') + '</select></label>';
		html += '<button type="button" class="gy-mini gy-qmorebtn" id="gy-qmore" aria-expanded="false">More ▾</button>';
		html += '<span class="gy-qom" id="gy-qom"></span>';
		html += '<button type="button" class="gy-model" data-proof="pfm" title="What the model leaves out">Model: disc on a <b>weightless stem</b>, sharp tip ⓘ</button>';
		box.innerHTML = html;
		QC.forEach(function (q) {
			var el = box.querySelector('[data-k="' + q.k + '"]'), r = el.querySelector('input');
			r.addEventListener('input', function () {
				var v = sliderVal(q.f, +r.value);
				if (q.k === 'tilt') v = Math.min(v, maxTilt());
				U[q.k] = v;
				if (q.k === 'mu') { var m = G.SURFACES.filter(function (o) { return isFinite(o.mu) && Math.abs(o.mu - v) < 1e-9; })[0]; U.surf = m ? m.id : 'custom'; }
				changed();
			});
			var nb = el.querySelector('.gy-qn');
			nb.addEventListener('change', function () {
				var v = q.f.tu ? readStop(nb.value) : readNum(nb.value);
				if (q.f.off && (nb.value === '' || !(v > 0))) v = 0; else if (!isFinite(v)) return; else v = Math.min(q.k === 'tilt' ? maxTilt() : q.f.max, Math.max(q.f.min, v));
				U[q.k] = v;
				if (q.k === 'mu') { var m = G.SURFACES.filter(function (o) { return isFinite(o.mu) && Math.abs(o.mu - v) < 1e-9; })[0]; U.surf = m ? m.id : 'custom'; }
				changed();
			});
			qin[q.k] = { el: el, r: r, v: nb };
		});
		$('gy-qnsel').addEventListener('change', function () { var sf = G.surface(this.value); if (!sf) return; U.surf = sf.id; U.mu = sf.mu; changed(); });
		$('gy-qrm').addEventListener('change', function () { U.rmodel = this.value; changed(); });
		$('gy-qstart').addEventListener('change', function () { U.start = this.value; changed(); });
		$('gy-qtipk').addEventListener('change', function () { U.tipk = this.value; changed(); });
		var qm = $('gy-qmore'), showMore = function (on) { box.classList.toggle('gy-qmoreon', on); qm.textContent = on ? 'Less ▴' : 'More ▾'; qm.setAttribute('aria-expanded', on); qm.title = on ? 'Hide mass, disc size, centre height and start' : 'Show mass, disc size, centre height and start'; };
		try { showMore(localStorage.getItem('mes-gyroscope:qmore') === '1'); } catch (e) { showMore(false); }
		qm.addEventListener('click', function () { var on = !box.classList.contains('gy-qmoreon'); showMore(on); try { localStorage.setItem('mes-gyroscope:qmore', on ? '1' : '0'); } catch (e) {} });
		$('gy-qmount').addEventListener('change', function () { U.mount = this.value; if (U.mount === 'block' && !(U.mu > 0)) U.mu = 0.03; changed(); });
	}
	/* the real surface whose friction value is nearest (ratio, so 0.03 is near ice, not near 0) */
	function nearest(mu) {
		if (!(mu > 0.012)) return G.surface('none');
		var best = null, bd = Infinity;
		G.SURFACES.forEach(function (o) { if (!(o.mu > 0) || !isFinite(o.mu)) return; var d = Math.abs(Math.log(mu / o.mu)); if (d < bd) { bd = d; best = o; } });
		return best;
	}
	function syncQuick() {
		QC.forEach(function (q) {
			var i = qin[q.k]; i.r.value = Math.round(sliderPos(q.f, U[q.k]));
			if (document.activeElement !== i.v) i.v.value = fmtIn(q.f, U[q.k]); fitBox(i.v);
			if (q.k === 'mu') { i.el.hidden = held(); i.el.querySelector('span').textContent = U.mount === 'block' ? 'Block on surface μ' : 'Surface friction μ'; }
			if (q.k === 'bm') { i.el.hidden = !(U.mount === 'turn' || U.mount === 'block'); i.el.querySelector('span').textContent = U.mount === 'turn' ? 'Turning post + cup mass' : 'Ice block mass'; }
		});
		$('gy-qrm').value = U.rmodel || 'main'; $('gy-qstart').value = U.start || 'auto'; $('gy-qtipk').value = U.tipk || 'spin'; $('gy-qtipkw').hidden = U.mount !== 'surface';
		document.querySelectorAll('.gy-rmnote').forEach(function (el) { var pp = G.si(U), rs = Math.round(G.rpm(G.riseSpin(pp)));
			var gyt = U.tipk === 'still' && U.mount === 'surface';
			el.innerHTML = gyt ? '<b>gyroscope tip: only the rotor spins, so it cannot rise in this model</b>' + (U.tipr > 0 ? ' (the ball rolls round a ' + fx(U.tipr * Math.sin(pp.th) * Math.cos(pp.th), 1) + ' mm circle)' : '') : U.tipr > 0 ? 'rounded tip: rises if the spin is above <b>' + rs.toLocaleString('en-US') + ' rpm</b> (equation 17) · ' + (pp.w3 > G.riseSpin(pp) ? 'yours is above it' : 'yours is below it, so it sinks') : '<b>sharp tip: cannot rise in this model.</b> Set a tip radius above 0'; el.classList.toggle('gy-rmnote--warn', !G.canRise(pp)); });
		document.querySelectorAll('.gy-model').forEach(function (b) { b.innerHTML = 'Model: disc on a <b>weightless stem</b>, ' + (U.tipr > 0 ? '<b>' + (U.tipk === 'still' && U.mount === 'surface' ? 'gyroscope tip (not spinning)' : 'rounded tip') + '</b> a = ' + U.tipr + ' mm' : 'sharp tip') + ' ⓘ'; });
		var dim = held(); $('gy-qmount').value = U.mount || 'surface';
		var ns = $('gy-qnsel'), nb = nearest(U.mu);
		$('gy-qnear').hidden = dim;
		if (ns) { ns.value = nb.id; ns.title = 'Closest table value: ' + nb.name + ' μ = ' + nb.mu + ' (' + nb.note + ')'; }
	}
	function maxTilt() { var p = G.si(Object.assign({}, U, { tilt: 10 })); return Math.floor((G.fallTilt(p) * R2D - 1) * 2) / 2; }
	function syncFields() {
		var mt = maxTilt(); if (U.tilt > mt) U.tilt = mt;
		FIELDS.forEach(function (f) {
			var i = inputs[f.k];
			if (f.surf) { i.el.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-v') === U.surf)); }); var sf = G.surface(U.surf); $('gy-surfnote').textContent = sf ? sf.note + (isFinite(sf.mu) ? ' (table range ' + sf.range + ')' : '') : 'your own value: closest to ' + nearest(U.mu).name + ' (' + nearest(U.mu).mu + ')'; }
			else if (f.seg) i.el.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-v') === U[f.k])); });
			else { var mx = f.k === 'tilt' ? mt : f.max; i.r.value = Math.round(sliderPos(f, Math.min(U[f.k], mx))); if (document.activeElement !== i.n) i.n.value = fmtIn(f, U[f.k]); fitBox(i.n); }
			if (f.k === 'mu' || f.k === 'surf') i.el.hidden = held();
			if (f.k === 'start') i.el.hidden = U.mount !== 'surface';
			if (f.k === 'tipk') i.el.hidden = U.mount !== 'surface';
			if (f.k === 'bm') i.el.hidden = !(U.mount === 'turn' || U.mount === 'block');
		});
		inputs.tilt.n.max = mt;
		if (!inputs.rmodel.el.querySelector('.gy-rmnote')) inputs.rmodel.el.insertAdjacentHTML('beforeend', '<small class="gy-rmnote"></small>');
		inputs.tilt.el.querySelector('.gy-fl small') || inputs.tilt.el.querySelector('.gy-fl').insertAdjacentHTML('beforeend', '<small></small>');
		inputs.tilt.el.querySelector('.gy-fl small').textContent = 'max ' + mt + '° (rim touches)';
		if (qin.rpm) syncQuick();
		stopUnits();
	}

	/* ---------------- number formatting: fixed decimals, so digits never jump ---------------- */
	/* times: under a minute '12.3 s'; longer '8 min 18.9 s' (status) or '8:18.9' in the clock, with the seconds under it */
	function tm(t, d) { d = d === undefined ? 1 : d; if (!(t >= 60)) return fx(t, d) + ' s'; var m = Math.floor(t / 60), s = t - 60 * m; return m + ' min ' + fx(s, d) + ' s'; }
	function clock(t) {
		if (!(t >= 60)) return fx(t, 1) + ' s';
		var m = Math.floor(t / 60), s = t - 60 * m, ss = s.toFixed(1); if (+ss >= 60) { m++; ss = '0.0'; }
		return '<b>' + m + ':' + (+ss < 10 ? '0' : '') + ss + '</b><small>' + fx(t, 0) + ' s</small>';
	}
	function fx(v, d) { if (!isFinite(v)) return '–'; var s = (Math.abs(v) < 0.5 * Math.pow(10, -d) ? 0 : v).toFixed(d); return s; }
	function sig(v, n) { if (!isFinite(v)) return '–'; if (v === 0) return '0'; var a = Math.abs(v), d = Math.max(0, (n || 3) - 1 - Math.floor(Math.log10(a))); return v.toFixed(Math.min(d, 8)); }
	function e6(v) { return sig(v * 1e6, 3) + ' ×10⁻⁶'; }
	function eqb(n) { return '<button type="button" class="gy-eqb" data-proof="pf' + n + '" title="Show the proof of (' + n + ')">(' + n + ')</button>'; }
	function V(label, val, note, cls) { return '<div class="gy-v' + (cls ? ' ' + cls : '') + '"><span class="gy-vl">' + label + '</span><b>' + val + '</b>' + (note ? '<small title="' + String(note).replace(/<[^>]*>/g, '').replace(/"/g, '&quot;') + '">' + note + '</small>' : '') + '</div>'; }
	function setVals(id, html) { var el = root.querySelector('[data-vals="' + id + '"]'); if (el) el.innerHTML = html; }
	function turns(W) { return isFinite(W) && W > 0 ? fx(2 * Math.PI / W, 2) + ' s per turn' : ''; }

	var P, ex, muNeed, mode;
	function updateText() {
		P = G.si(U);
		var th = P.th, w3 = P.w3, Wf = G.fastOmega(P), sA = G.steady(P.I1, P.I3, w3, P.mgl, th), sB = G.steady(P.I1c, P.I3, w3, P.mgl, th);
		mode = P.start; ex = mode === 'com' ? sB : sA;
		muNeed = sA.ok ? G.muHold(sA.slow, P.l, th, P.g) : NaN;
		setVals('inertia', V('Spin axis I₃ ' + eqb(1), e6(P.I3) + ' kg·m²') + V('Across, centre I₁c ' + eqb(2), e6(P.I1c) + ' kg·m²') + V('Across, tip I₁ ' + eqb(3), e6(P.I1) + ' kg·m²', 'of which m l² = ' + e6(P.m * P.l * P.l)));
		setVals('torque', V('m g l', fx(P.mgl * 1000, 2) + ' mN·m') + V('Torque now ' + eqb(4), fx(P.mgl * Math.sin(th) * 1000, 2) + ' mN·m', 'm g l sin θ at θ = ' + U.tilt + '°'));
		setVals('fast', V('Spin ω₃', fx(w3, 1) + ' rad/s', U.rpm + ' rpm × 2π / 60') + V('Spin angular momentum I₃ω₃ ' + eqb(5), e6(P.I3 * w3) + ' kg·m²/s') + V('Precession Ω ' + eqb(7), fx(Wf, 3) + ' rad/s', turns(Wf), 'gy-v--key'));
		var mA = G.minSpinSteady(P.I1, P.I3, P.mgl, th);
		setVals('exact', V('Precession Ω, exact ' + eqb(8), sA.ok ? fx(sA.slow, 3) + ' rad/s' : 'none', sA.ok ? fx((sA.slow / Wf - 1) * 100, 1) + '% above (7) · ' + turns(sA.slow) : 'spin too low for this tilt', sA.ok ? 'gy-v--key' : 'gy-v--warn') +
			V('Lowest spin for steady precession', fx(G.rpm(mA), 0) + ' rpm', 'at θ = ' + U.tilt + '°, tip still', w3 < mA ? 'gy-v--warn' : ''));
		var sf = G.surface(U.surf), sname = sf ? sf.name : 'your surface', caseTxt;
		if (U.mount === 'dimple' || U.mount === 'turn') caseTxt = 'A: the dimple holds the tip';
		else if (U.mount === 'block') caseTxt = 'the tip is held in the block; the block slides if its friction μ(m + m_block) g is too small';
		else if (P.mu === 0) caseTxt = 'B: no friction, the centre of mass stays put';
		else if (P.mu >= muNeed) caseTxt = 'A: friction can hold the tip still';
		else caseTxt = 'C: the tip slides and the top sinks';
		setVals('com', V('Friction needed ' + eqb(10), 'μ ≥ ' + fx(muNeed, 3), 'with Ω from (8)') +
			V(sname, held() ? 'tip held' : 'μ = ' + fx(P.mu, 2), caseTxt, P.mu > 0 && P.mu < muNeed && U.mount === 'surface' ? 'gy-v--warn' : '') +
			V('Circle radius l sin θ', fx(P.l * Math.sin(th) * 1000, 1) + ' mm', 'centre of mass (A) or tip (B)') +
			V('Precession, no friction ' + eqb(11), sB.ok ? fx(sB.slow, 3) + ' rad/s' : 'none', 'with I₁c') +
			V('Sinking if sliding ' + eqb(13), fx(G.sinkRate(P, P.mu) * R2D, 2) + ' °/s', P.mu > 0 && P.mu < muNeed && U.mount === 'surface' ? 'your surface: the tip slides' : 'only when the tip slides'));
	}

	function quickOmega() { var el = $('gy-qom'); if (!el) return; el.innerHTML = 'Precession it gives: <b>' + (ex && ex.ok ? fx(ex.slow, 2) + ' rad/s · ' + fx(2 * Math.PI / ex.slow, 2) + ' s per turn' : 'none (spin too low)') + '</b>'; }
	function riseVals() {
		var el = root.querySelector('[data-vals="rise"]'); if (!el) return;
		if (P.gyro && P.a > 0) { el.innerHTML = V('Your tip', 'gyroscope tip', 'it does not spin, so (16) has no a ω₃ part: no rising', 'gy-v--warn') + V('Rolling circle of the ball', fx(P.a * Math.sin(P.th) * Math.cos(P.th) * 1000, 2) + ' mm', 'a sin θ cos θ, when friction stops the sliding'); return; }
		if (!(P.a > 0)) { el.innerHTML = V('Your tip', 'sharp point', 'set Tip radius above 0 (or press Try it) to see rising', 'gy-v--warn'); return; }
		var rs = G.riseSpin(P), Wf = G.fastOmega(P), r = G.riseRate(P, P.th);
		el.innerHTML = V('Lowest spin that rises ' + eqb(17), fx(G.rpm(rs), 0) + ' rpm', P.w3 > rs ? 'your spin is above it' : 'your spin is below it: it sinks', P.w3 > rs ? '' : 'gy-v--warn') +
			V('Contact sliding at the start', fx((P.a * P.w3 - Wf * P.l) * Math.sin(P.th) * 1000, 1) + ' mm/s', 'a ω₃ − Ω l, times sin θ (+ = forward)') +
			V('Tilt changing ' + eqb(16), fx(r * R2D, 1) + ' °/s', r < 0 ? 'rising (with μ = ' + fx(P.mu, 2) + ')' : 'sinking', r < 0 ? 'gy-v--key' : '');
	}
	function balldiag() {
		var svg = $('gy-balldiag'); if (!svg) return;
		var o = '', th = P.th, bx = 120, by = 210, ra = 46, gy0 = by + ra;
		o += '<line x1="10" y1="' + gy0 + '" x2="310" y2="' + gy0 + '" style="stroke:var(--gy-mut);stroke-width:2"/>';
		var ex = Math.sin(th), ey = -Math.cos(th);
		o += '<line x1="' + bx + '" y1="' + by + '" x2="' + (bx + 190 * ex) + '" y2="' + (by + 190 * ey) + '" style="stroke:var(--gy-ink);stroke-width:5"/>';
		o += '<circle cx="' + bx + '" cy="' + by + '" r="' + ra + '" style="fill:var(--gy-card);stroke:var(--gy-ink);stroke-width:2"/>';
		o += '<circle cx="' + bx + '" cy="' + by + '" r="3" style="fill:var(--gy-ink)"/>' + txt(bx - 16, by - 6, 'B');
		o += '<line x1="' + bx + '" y1="' + by + '" x2="' + bx + '" y2="' + gy0 + '" style="stroke:var(--gy-mut);stroke-dasharray:3 3"/>' + txt(bx + 4, by + ra / 2 + 4, 'a', null, 12);
		o += '<circle cx="' + bx + '" cy="' + gy0 + '" r="4" style="fill:var(--gy-tip)"/>' + txt(bx - 22, gy0 + 18, 'P');
		o += '<circle cx="' + (bx + 75) + '" cy="' + (gy0 + 30) + '" r="8" style="fill:none;stroke:' + CL + ';stroke-width:1.6"/><path d="M' + (bx + 69) + ',' + (gy0 + 24) + ' l12,12 M' + (bx + 81) + ',' + (gy0 + 24) + ' l-12,12" style="stroke:' + CL + ';stroke-width:1.6"/>' + txt(bx + 88, gy0 + 34, 'P slides into the page', CL, 11);
		o += '<circle cx="' + (bx - 70) + '" cy="' + (gy0 + 30) + '" r="8" style="fill:none;stroke:' + CF + ';stroke-width:1.6"/><circle cx="' + (bx - 70) + '" cy="' + (gy0 + 30) + '" r="2.5" style="fill:' + CF + '"/>' + txt(bx - 58, gy0 + 34, 'f out', CF, 11);
		var cx = bx + 150 * ex, cy = by + 150 * ey; o += '<circle cx="' + cx + '" cy="' + cy + '" r="5" style="fill:var(--gy-cm)"/>' + txt(cx + 8, cy, 'centre of mass', 'var(--gy-cm)', 11);
		o += txt((bx + cx) / 2 - 14, (by + cy) / 2 + 2, 'l', null, 13);
		var ar = 30; o += '<line x1="' + bx + '" y1="' + by + '" x2="' + bx + '" y2="' + (by - 120) + '" style="stroke:var(--gy-mut);stroke-dasharray:4 4"/>';
		o += '<path d="M' + bx + ',' + (by - 60) + ' A60,60 0 0 1 ' + (bx + 60 * ex) + ',' + (by + 60 * ey) + '" style="fill:none;stroke:' + CA + ';stroke-width:1.6"/>' + txt(bx + 8, by - 64, 'θ', null, 12);
		o += txt(12, 20, 'Ball tip (enlarged), spin ω₃ up the axis', null, 12);
		svg.innerHTML = o;
	}
	/* ---------------- SVG diagrams (drawn at your tilt) ---------------- */
	function arrow(x1, y1, x2, y2, col, w, lab, lx, ly, dash) {
		var a = Math.atan2(y2 - y1, x2 - x1), h = 9, o = '';
		o += '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + (x2 - Math.cos(a) * h * 0.6) + '" y2="' + (y2 - Math.sin(a) * h * 0.6) + '" style="stroke:' + col + ';stroke-width:' + (w || 2.5) + (dash ? ';stroke-dasharray:5 4' : '') + '"/>';
		o += '<polygon points="' + x2 + ',' + y2 + ' ' + (x2 - h * Math.cos(a - 0.4)) + ',' + (y2 - h * Math.sin(a - 0.4)) + ' ' + (x2 - h * Math.cos(a + 0.4)) + ',' + (y2 - h * Math.sin(a + 0.4)) + '" style="fill:' + col + '"/>';
		if (lab) o += '<text class="gy-lab" x="' + lx + '" y="' + ly + '" style="fill:' + col + ';font-size:13px;font-weight:700;stroke:var(--gy-halo);stroke-width:3.2px;paint-order:stroke;stroke-linejoin:round">' + lab + '</text>';
		return o;
	}
	function txt(x, y, t, col, size, anchor) { return '<text class="gy-lab" x="' + x + '" y="' + y + '" style="fill:' + (col || 'var(--gy-ink)') + ';font-size:' + (size || 12) + 'px;stroke:var(--gy-halo);stroke-width:3.2px;paint-order:stroke;stroke-linejoin:round"' + (anchor ? ' text-anchor="' + anchor + '"' : '') + '>' + t + '</text>'; }
	var CG = 'var(--gy-g)', CN = 'var(--gy-n)', CF = 'var(--gy-f)', CL = 'var(--gy-l)', CA = 'var(--accent)';
	/* side view of the top: returns geometry */
	function topSide(tx, gy0, scale) {
		var l = P.l, R = P.R, t = P.t, th = P.th, s = scale, ex = Math.sin(th), ey = -Math.cos(th), px = Math.cos(th), py = Math.sin(th);
		var cx = tx + s * l * ex, cy = gy0 + s * l * ey;
		function pt(a, b) { return [cx + s * (a * ex + b * px), cy + s * (a * ey + b * py)]; }
		var c = [pt(-t / 2, -R), pt(-t / 2, R), pt(t / 2, R), pt(t / 2, -R)], top = pt(t / 2 + 0.35 * l, 0);
		var o = '<line x1="' + tx + '" y1="' + gy0 + '" x2="' + top[0] + '" y2="' + top[1] + '" style="stroke:var(--gy-ink);stroke-width:3"/>';
		o += '<polygon points="' + c.map(function (q) { return q.join(','); }).join(' ') + '" style="fill:' + CA + ';fill-opacity:.75;stroke:var(--gy-ink)"/>';
		o += '<circle cx="' + cx + '" cy="' + cy + '" r="4" style="fill:#fff;stroke:var(--gy-ink)"/>';
		return { o: o, cx: cx, cy: cy, ex: ex, ey: ey, px: px, py: py, pt: pt, s: s };
	}
	function scaleFor(room) { var ext = Math.max(P.l + P.t + 0.35 * P.l, P.R) + P.R; return room / ext; }
	function diagram() {
		var gy0 = 262, tx = 150, T = topSide(tx, gy0, scaleFor(205)), o = '';
		o += '<line x1="10" y1="' + gy0 + '" x2="310" y2="' + gy0 + '" style="stroke:var(--gy-mut);stroke-width:2"/>' + txt(14, gy0 + 18, 'surface', 'var(--gy-mut)');
		o += '<line x1="' + tx + '" y1="' + gy0 + '" x2="' + tx + '" y2="' + (gy0 - 210) + '" style="stroke:var(--gy-mut);stroke-dasharray:4 4"/>';
		o += T.o;
		var ar = 46, a1 = -Math.PI / 2 + P.th;
		o += '<path d="M' + tx + ',' + (gy0 - ar) + ' A' + ar + ',' + ar + ' 0 0 1 ' + (tx + ar * Math.cos(a1)) + ',' + (gy0 + ar * Math.sin(a1)) + '" style="fill:none;stroke:' + CA + ';stroke-width:2"/>';
		o += txt(tx - 6, gy0 - ar + 8, 'θ = ' + U.tilt + '°', null, 12, 'end');
		var off = 14, la = [tx + off * T.px, gy0 + off * T.py], lb = [T.cx + off * T.px, T.cy + off * T.py];
		o += '<line x1="' + la[0] + '" y1="' + la[1] + '" x2="' + lb[0] + '" y2="' + lb[1] + '" style="stroke:var(--gy-mut);stroke-width:1"/>';
		o += txt((la[0] + lb[0]) / 2 + 8, (la[1] + lb[1]) / 2 + 12, 'l = ' + U.h + ' mm', null, 12);
		var dr = T.pt(P.t / 2 + 10 / T.s, P.R), dl = T.pt(P.t / 2 + 10 / T.s, -P.R);
		o += '<line x1="' + dl[0] + '" y1="' + dl[1] + '" x2="' + dr[0] + '" y2="' + dr[1] + '" style="stroke:var(--gy-mut);stroke-width:1"/>';
		o += txt(Math.min(dr[0] + 4, 250), dr[1] - 6, 'D = ' + U.D + ' mm');
		o += txt(12, 20, 'm = ' + U.m + ' g, t = ' + U.t + ' mm');
		$('gy-diagram').innerHTML = o;
	}
	function fbd() {
		var gy0 = 250, tx = 120, T = topSide(tx, gy0, scaleFor(170)), o = '';
		o += '<line x1="10" y1="' + gy0 + '" x2="310" y2="' + gy0 + '" style="stroke:var(--gy-mut);stroke-width:2"/>';
		o += '<line x1="' + tx + '" y1="' + gy0 + '" x2="' + tx + '" y2="' + (gy0 - 200) + '" style="stroke:var(--gy-mut);stroke-dasharray:4 4"/>';
		o += T.o;
		o += arrow(T.cx, T.cy, T.cx, T.cy + 60, CG, 3, 'mg', T.cx + 7, T.cy + 52);
		o += arrow(tx, gy0, tx, gy0 - 60, CN, 3, 'N', tx - 18, gy0 - 44);
		o += arrow(tx, gy0, tx - 50, gy0, CF, 3, 'f ?', tx - 52, gy0 + 18, true);
		/* moving directions at the disc */
		var e3 = [T.cx + 40 * T.ex, T.cy + 40 * T.ey], et = [T.cx + 40 * T.px, T.cy + 40 * T.py];
		o += arrow(T.cx, T.cy, e3[0], e3[1], 'var(--gy-ink)', 1.6, 'ê₃', e3[0] + 4, e3[1]);
		o += arrow(T.cx, T.cy, et[0], et[1], 'var(--gy-ink)', 1.6, 'ê_θ', et[0] + 2, et[1] + 14);
		o += '<g class="gy-lab gy-labg"><circle cx="270" cy="40" r="9" style="fill:var(--gy-halo);stroke:var(--gy-ink);stroke-width:1.6"/><circle cx="270" cy="40" r="2.5" style="fill:var(--gy-ink)"/>' + txt(250, 64, 'ê_φ and τ', null, 12) + txt(206, 78, '⊙ = arrow out of the screen', 'var(--gy-mut)', 10) + '</g>';
		o += txt(12, 20, 'Forces on the top at θ = ' + U.tilt + '°');
		$('gy-fbd').innerHTML = o.replace(/ê_θ/g, 'ê<tspan dy="3" font-size="9">θ</tspan>').replace(/ê_φ/g, 'ê<tspan dy="3" font-size="9">φ</tspan>');
	}
	function ldiag() {
		var o = '', th = P.th, L = 110, px0 = 70, py0 = 240;
		/* side view */
		o += txt(10, 18, 'Side view', 'var(--gy-mut)');
		o += '<line x1="' + px0 + '" y1="' + py0 + '" x2="' + px0 + '" y2="' + (py0 - 140) + '" style="stroke:var(--gy-mut);stroke-dasharray:4 4"/>';
		var lx = px0 + L * Math.sin(th), ly = py0 - L * Math.cos(th);
		o += '<line x1="' + lx + '" y1="' + ly + '" x2="' + px0 + '" y2="' + ly + '" style="stroke:var(--gy-mut);stroke-dasharray:3 3"/>' + txt((lx + px0) / 2, ly - 5, 'L sin θ', 'var(--gy-mut)', 11, 'middle');
		o += arrow(px0, py0, lx, ly, CL, 3, 'L', lx + 4, ly - 2);
		o += '<line x1="10" y1="' + py0 + '" x2="150" y2="' + py0 + '" style="stroke:var(--gy-mut);stroke-width:2"/>';
		var ar = 34; o += '<path d="M' + px0 + ',' + (py0 - ar) + ' A' + ar + ',' + ar + ' 0 0 1 ' + (px0 + ar * Math.sin(th)) + ',' + (py0 - ar * Math.cos(th)) + '" style="fill:none;stroke:' + CA + ';stroke-width:1.6"/>' + txt(px0 + 4, py0 - ar - 4, 'θ', null, 12);
		/* top view */
		var cx = 235, cy = 150, r = Math.max(30, Math.min(70, L * Math.sin(th))), dphi = 0.45;
		o += txt(170, 18, 'From above', 'var(--gy-mut)');
		o += '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" style="fill:none;stroke:var(--gy-mut);stroke-dasharray:4 4"/>';
		o += arrow(cx, cy, cx + r, cy, CL, 2.5, '', 0, 0);
		var bx = cx + r * Math.cos(-dphi), by = cy + r * Math.sin(-dphi);
		o += '<line x1="' + cx + '" y1="' + cy + '" x2="' + bx + '" y2="' + by + '" style="stroke:' + CL + ';stroke-width:1.5;stroke-dasharray:4 3"/>';
		o += arrow(cx + r, cy, cx + r, cy - r * dphi, 'var(--gy-tq)', 2.5, 'dL = τ dt', cx + r - 22, cy - r * dphi - 8);
		o += '<path d="M' + (cx + 26) + ',' + cy + ' A26,26 0 0 0 ' + (cx + 26 * Math.cos(-dphi)) + ',' + (cy + 26 * Math.sin(-dphi)) + '" style="fill:none;stroke:' + CA + ';stroke-width:1.6"/>' + txt(cx + 30, cy - 6, 'dφ', null, 12);
		o += txt(cx, cy + r + 18, 'radius L sin θ', 'var(--gy-mut)', 11, 'middle');
		o += '<circle cx="' + cx + '" cy="' + cy + '" r="3" style="fill:var(--gy-ink)"/>';
		$('gy-ldiag').innerHTML = o;
	}
	function cmdiag() {
		var o = '', r = 52;
		[[80, 'A. Tip still', true], [240, 'B. No friction', false]].forEach(function (c) {
			var cx = c[0], cy = 150;
			o += txt(cx, 30, c[1], null, 13, 'middle');
			o += '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" style="fill:none;stroke:' + (c[2] ? 'var(--gy-cm)' : 'var(--gy-tip)') + ';stroke-width:2;stroke-dasharray:5 4"/>';
			var mx = cx + r * Math.cos(-0.6), my = cy + r * Math.sin(-0.6);
			if (c[2]) {
				o += '<circle cx="' + cx + '" cy="' + cy + '" r="5" style="fill:var(--gy-tip)"/><circle cx="' + mx + '" cy="' + my + '" r="6" style="fill:var(--gy-cm)"/>';
				o += arrow(mx, my, mx + (cx - mx) * 0.55, my + (cy - my) * 0.55, CF, 2.5, 'f', mx - 8, my + 24);
				o += txt(cx, cy + r + 22, 'centre of mass circles', 'var(--gy-mut)', 11, 'middle') + txt(cx, cy + r + 36, 'friction pulls it in', 'var(--gy-mut)', 11, 'middle');
			} else {
				o += '<circle cx="' + cx + '" cy="' + cy + '" r="6" style="fill:var(--gy-cm)"/><circle cx="' + (cx - r * Math.cos(-0.6)) + '" cy="' + (cy - r * Math.sin(-0.6)) + '" r="5" style="fill:var(--gy-tip)"/>';
				o += txt(cx, cy + r + 22, 'centre of mass stays', 'var(--gy-mut)', 11, 'middle') + txt(cx, cy + r + 36, 'tip circles, f = 0', 'var(--gy-mut)', 11, 'middle');
			}
			o += txt(cx, cy - r - 8, 'r = l sin θ', 'var(--gy-mut)', 11, 'middle');
		});
		o += '<circle cx="20" cy="280" r="5" style="fill:var(--gy-cm)"/>' + txt(30, 284, 'centre of mass', null, 11) + '<circle cx="150" cy="280" r="5" style="fill:var(--gy-tip)"/>' + txt(160, 284, 'tip', null, 11);
		$('gy-cmdiag').innerHTML = o;
	}


	/* ---------------- pictures inside the proofs (drawn at your numbers) ---------------- */
	function dot(x, y, r, col) { return '<circle cx="' + x + '" cy="' + y + '" r="' + (r || 3.5) + '" style="fill:' + (col || 'var(--gy-ink)') + '"/>'; }
	function ln(x1, y1, x2, y2, col, w, dash) { return '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" style="stroke:' + (col || 'var(--gy-mut)') + ';stroke-width:' + (w || 1.4) + (dash ? ';stroke-dasharray:' + dash : '') + '"/>'; }
	/* ⊙ = an arrow pointing straight out of the screen, toward you. Symbol + label(s) are one group, dragged together. */
	function outOfPage(x, y, lab, col, sub) { col = col || 'var(--gy-ink)'; return '<g class="gy-lab gy-labg"><circle cx="' + x + '" cy="' + y + '" r="8" style="fill:var(--gy-halo);stroke:' + col + ';stroke-width:1.6"/>' + dot(x, y, 2.5, col) + (lab ? txt(x + 12, y + 4, lab, col, 11) : '') + (sub ? txt(x - 10, y + 22, sub, 'var(--gy-mut)', 9.5) : '') + '</g>'; }
	var FIG = {
		rings: function () {
			var cx = 90, cy = 100, R = 72, r = 44, dr = 9, o = '';
			o += '<circle cx="' + cx + '" cy="' + cy + '" r="' + R + '" style="fill:var(--gy-card);stroke:var(--gy-ink);stroke-width:1.5"/>';
			for (var k = 1; k < 8; k++) o += '<circle cx="' + cx + '" cy="' + cy + '" r="' + (R * k / 8) + '" style="fill:none;stroke:var(--gy-cardb);stroke-width:1"/>';
			o += '<path d="M' + (cx + r + dr) + ',' + cy + ' A' + (r + dr) + ',' + (r + dr) + ' 0 1 0 ' + (cx - r - dr) + ',' + cy + ' A' + (r + dr) + ',' + (r + dr) + ' 0 1 0 ' + (cx + r + dr) + ',' + cy + ' M' + (cx + r) + ',' + cy + ' A' + r + ',' + r + ' 0 1 1 ' + (cx - r) + ',' + cy + ' A' + r + ',' + r + ' 0 1 1 ' + (cx + r) + ',' + cy + 'Z" style="fill:var(--accent);fill-opacity:.55;fill-rule:evenodd"/>';
			o += outOfPage(cx, cy) + txt(cx - 26, cy + 24, 'axis', 'var(--gy-mut)', 10);
			o += arrow(cx, cy, cx + R * 0.72, cy - R * 0.69, 'var(--gy-ink)', 1.4, 'R', cx + R * 0.72 + 4, cy - R * 0.69);
			o += arrow(cx, cy, cx - r * 0.97, cy + r * 0.26, CL, 1.6, 'r', cx - r * 0.55, cy + r * 0.32);
			o += txt(cx - r - dr - 18, cy - 30, 'dr', CL, 12);
			/* the ring cut and straightened */
			var x0 = 178, y0 = 96, Ls = 112;
			o += arrow(cx + r + 4, cy - 10, x0 - 6, y0 - 4, 'var(--gy-mut)', 1.2, '', 0, 0);
			o += '<rect x="' + x0 + '" y="' + y0 + '" width="' + Ls + '" height="' + dr + '" style="fill:var(--accent);fill-opacity:.55;stroke:var(--gy-ink)"/>';
			o += txt(x0 + Ls / 2, y0 - 6, 'length 2πr', null, 11, 'middle') + txt(x0 + Ls + 4, y0 + 8, 'dr', CL, 11);
			o += txt(x0, y0 + 30, 'area = 2πr · dr', null, 12) + txt(x0, y0 + 46, 'mass dm = σ · 2πr dr', null, 12) + txt(x0, y0 + 62, 'every bit is r from the axis', 'var(--gy-mut)', 11);
			return o;
		},
		slices: function () {
			var o = '', cx = 70, cy = 105, R = 55;
			o += txt(10, 18, 'A thin slice, from above', 'var(--gy-mut)', 11);
			o += '<circle cx="' + cx + '" cy="' + cy + '" r="' + R + '" style="fill:var(--gy-card);stroke:var(--gy-ink)"/>';
			o += ln(cx - R - 8, cy, cx + R + 10, cy, 'var(--gy-ink)', 1.2) + txt(cx + R + 12, cy + 4, 'x', null, 11) + ln(cx, cy + R + 8, cx, cy - R - 10, 'var(--gy-ink)', 1.2) + txt(cx + 4, cy - R - 10, 'y', null, 11);
			var px = cx + 32, py = cy - 26;
			o += ln(px, py, px, cy, CF, 1.4, '3 3') + ln(px, py, cx, py, CL, 1.4, '3 3') + dot(px, py, 3.5, CA) + ln(cx, cy, px, py, 'var(--gy-ink)', 1.4);
			o += txt(px + 3, py + 18, '|y|', CF, 10) + txt(cx + 8, py - 4, '|x|', CL, 10) + txt(cx + 4, cy - 2, '', null, 10);
			o += txt(10, 190, 'I(z axis) = I(x axis) + I(y axis)', null, 11);
			/* side view */
			var X = 170, Y = 70, W = 130, H = 60;
			o += txt(170, 18, 'The disc from the side', 'var(--gy-mut)', 11);
			o += '<rect x="' + X + '" y="' + Y + '" width="' + W + '" height="' + H + '" style="fill:var(--gy-card);stroke:var(--gy-ink)"/>';
			o += '<rect x="' + X + '" y="' + (Y + 12) + '" width="' + W + '" height="7" style="fill:var(--accent);fill-opacity:.6"/>';
			o += ln(X - 6, Y + H / 2, X + W + 6, Y + H / 2, 'var(--gy-ink)', 1.2, '5 3') + txt(X + W + 2, Y + H / 2 + 14, 'line across the middle', 'var(--gy-mut)', 9.5, 'end');
			o += arrow(X + 20, Y + H / 2, X + 20, Y + 16, CL, 1.4, 'z', X + 24, Y + 26) + txt(X + W + 4, Y + 18, 'dz', CA, 11);
			o += ln(X - 10, Y, X - 10, Y + H, 'var(--gy-mut)', 1) + txt(X - 14, Y + H / 2 + 4, 't', null, 11, 'end');
			o += txt(X, Y + H + 26, 'slice adds ¼dm R² + dm z²', null, 11);
			return o;
		},
		parallel: function () {
			var o = '', gx = 110, gy = 80, tx = 110, ty = 160;
			o += '<ellipse cx="' + gx + '" cy="' + gy + '" rx="85" ry="48" style="fill:var(--gy-card);stroke:var(--gy-ink)"/>';
			o += outOfPage(gx, gy, 'axis through the centre of mass', 'var(--gy-cm)') + outOfPage(tx, ty, 'axis through the tip', 'var(--gy-tip)');
			o += arrow(gx, gy + 9, tx, ty - 9, 'var(--gy-ink)', 1.6, 'a (length l)', tx + 8, (gy + ty) / 2 + 4);
			var bx = gx - 55, by = gy - 18;
			o += dot(bx, by, 4, CA) + txt(bx - 30, by - 8, 'a bit', CA, 11);
			o += arrow(gx, gy, bx + 4, by + 2, CL, 1.6, 'ρ', (gx + bx) / 2 - 4, (gy + by) / 2 - 6);
			o += arrow(tx, ty, bx + 3, by + 4, CF, 1.4, 'ρ − a', bx - 6, (ty + by) / 2 + 10, true);
			return o;
		},
		torque: function () {
			var o = '', th = P.th, tx = 80, ty = 170, L = 120, gx = tx + L * Math.sin(th), gy = ty - L * Math.cos(th);
			o += ln(10, ty, 230, ty, 'var(--gy-mut)', 2) + ln(tx, ty, tx, ty - 150, 'var(--gy-mut)', 1, '4 4');
			o += arrow(tx, ty, gx, gy, CL, 2.5, 'r = l ê₃', (tx + gx) / 2 - 62, (ty + gy) / 2 - 6);
			o += dot(gx, gy, 4.5, 'var(--gy-cm)') + arrow(gx, gy, gx, gy + 60, CG, 2.5, 'F = mg', gx + 8, gy + 40);
			o += outOfPage(tx - 50, ty - 110, 'τ = r × F (about the tip)', 'var(--gy-tq)', '⊙ = arrow out of the screen, toward you');
			o += txt(tx + 10, ty - 44, 'θ', CA, 12);
			/* top view inset: lean direction and e_phi */
			var ix = 268, iy = 70;
			o += txt(222, 18, 'From above', 'var(--gy-mut)', 11) + '<circle cx="' + ix + '" cy="' + iy + '" r="36" style="fill:none;stroke:var(--gy-cardb)"/>';
			o += arrow(ix, iy, ix + 34, iy, CL, 2, 'lean', ix + 4, iy + 14) + arrow(ix, iy, ix, iy - 34, 'var(--gy-tq)', 2, 'ê_φ, τ', ix + 4, iy - 26);
			o += txt(222, 130, 'τ is flat and at 90°', 'var(--gy-mut)', 10.5) + txt(222, 144, 'to the way it leans', 'var(--gy-mut)', 10.5);
			return o;
		},
		spinL: function () {
			var o = '', cx = 100, cy = 100, R = 70;
			o += txt(10, 18, 'Spinning disc, from above', 'var(--gy-mut)', 11);
			o += '<circle cx="' + cx + '" cy="' + cy + '" r="' + R + '" style="fill:var(--gy-card);stroke:var(--gy-ink)"/>';
			o += '<path d="M' + (cx + 28) + ',' + (cy - 12) + ' A30,30 0 1 0 ' + (cx + 28) + ',' + (cy + 12) + '" style="fill:none;stroke:var(--accent);stroke-width:2"/>' + txt(cx - 22, cy - 34, 'ω₃', CA, 12);
			o += outOfPage(cx, cy);
			var r = 52;
			o += dot(cx + r, cy, 4, CA) + arrow(cx + r, cy, cx + r, cy - 40, CL, 2, 'v', cx + r + 6, cy - 30);
			o += dot(cx - r, cy, 4, CA) + arrow(cx - r, cy, cx - r, cy + 40, CL, 2, 'v', cx - r - 16, cy + 36);
			o += ln(cx, cy, cx + r, cy, 'var(--gy-mut)', 1) + txt(cx + r / 2 - 4, cy + 14, 'ρ', null, 11);
			o += txt(185, 44, 'speed v = ω₃ ρ', CL, 11.5) + txt(185, 62, 'opposite bits:', null, 12) + txt(185, 78, 'sideways parts cancel,', 'var(--gy-mut)', 11) + txt(185, 94, 'along the axis they add:', 'var(--gy-mut)', 11) + txt(185, 114, 'L = Σ dm ρ² ω₃ = I₃ω₃', null, 12) + txt(185, 134, 'pointing out of the page', 'var(--gy-mut)', 11) + txt(185, 148, '(up the axis)', 'var(--gy-mut)', 11);
			return o;
		},
		newton: function () {
			var o = '', ox = 30, oy = 170, ix = 120, iy = 70, jx = 240, jy = 110;
			o += dot(ox, oy, 3) + txt(ox - 4, oy + 16, 'O', null, 12);
			o += arrow(ox, oy, ix, iy, 'var(--gy-mut)', 1.4, 'rᵢ', (ox + ix) / 2 - 18, (oy + iy) / 2) + arrow(ox, oy, jx, jy, 'var(--gy-mut)', 1.4, 'rⱼ', (ox + jx) / 2, (oy + jy) / 2 + 16);
			o += dot(ix, iy, 6, CA) + dot(jx, jy, 6, CA) + ln(ix, iy, jx, jy, 'var(--gy-cardb)', 1, '4 3');
			var ux = (jx - ix) / Math.hypot(jx - ix, jy - iy), uy = (jy - iy) / Math.hypot(jx - ix, jy - iy);
			o += arrow(ix, iy, ix + 50 * ux, iy + 50 * uy, CF, 2.2, 'F (j on i)', ix + 10, iy - 10) + arrow(jx, jy, jx - 50 * ux, jy - 50 * uy, CF, 2.2, '−F (i on j)', jx - 66, jy + 26);
			o += txt(150, 186, 'rᵢ×F + rⱼ×(−F) = (rᵢ − rⱼ)×F = 0', null, 11, 'middle');
			return o;
		},
		basis: function () {
			var o = '', th = P.th, ox = 70, oy = 160, Lz = 100;
			var e3 = [Math.sin(th), -Math.cos(th)], et = [Math.cos(th), Math.sin(th)];
			o += txt(10, 18, 'ẑ = cos θ ê₃ − sin θ ê_θ', null, 11);
			o += arrow(ox, oy, ox, oy - Lz, 'var(--gy-ink)', 2.2, 'ẑ', ox - 14, oy - Lz + 6);
			var a = Lz * Math.cos(th), b = Lz * Math.sin(th);
			o += arrow(ox, oy, ox + a * e3[0], oy + a * e3[1], CL, 2, 'cos θ ê₃', ox + a * e3[0] + 4, oy + a * e3[1]);
			o += arrow(ox + a * e3[0], oy + a * e3[1], ox, oy - Lz, CF, 2, '−sin θ ê_θ', ox + a * e3[0] - 52, oy + a * e3[1] - 20);
			o += ln(ox, oy, ox + 140 * e3[0], oy + 140 * e3[1], 'var(--gy-mut)', 1, '4 3') + txt(ox + 140 * e3[0] + 2, oy + 140 * e3[1], 'axis', 'var(--gy-mut)', 10);
			/* L parts */
			var qx = 215, qy = 165, A = 90, B = 36;
			o += txt(176, 18, 'L = I₃ω₃ ê₃ − I₁Ω sin θ ê_θ', null, 11);
			o += arrow(qx, qy, qx + A * e3[0], qy + A * e3[1], CL, 2.5, 'I₃ω₃ ê₃', qx + A * e3[0] * 0.5 + 10, qy + A * e3[1] * 0.5 + 12);
			o += arrow(qx + A * e3[0], qy + A * e3[1], qx + A * e3[0] - B * et[0], qy + A * e3[1] - B * et[1], CF, 2.2, '', 0, 0);
			o += txt(qx + A * e3[0] + 4, qy + A * e3[1] - 22, '−I₁Ω sin θ ê_θ', CF, 10, 'middle');
			o += arrow(qx, qy, qx + A * e3[0] - B * et[0], qy + A * e3[1] - B * et[1], 'var(--gy-l)', 1.4, 'L', qx + (A * e3[0] - B * et[0]) * 0.5 - 16, qy + (A * e3[1] - B * et[1]) * 0.5, true);
			return o;
		},
		lever: function () {
			var o = '', th = P.th, gx = 190, gy = 50, L = 120, tx = gx - L * Math.sin(th), ty = gy + L * Math.cos(th);
			o += ln(20, ty, 300, ty, 'var(--gy-mut)', 2);
			o += ln(gx, gy, tx, ty, 'var(--gy-ink)', 3) + dot(gx, gy, 5, 'var(--gy-cm)') + txt(gx + 8, gy, 'centre of mass', 'var(--gy-cm)', 11);
			o += arrow(tx, ty, tx, ty - 60, CN, 2.6, 'N', tx - 18, ty - 46);
			o += ln(gx, gy, gx, ty + 10, 'var(--gy-mut)', 1, '4 3') + ln(tx, ty - 70, tx, ty + 10, 'var(--gy-mut)', 1, '4 3');
			o += ln(tx, ty + 14, gx, ty + 14, CA, 1.6) + txt((tx + gx) / 2, ty + 28, 'lever arm l sin θ', CA, 11, 'middle');
			o += outOfPage(gx + 50, gy + 50, 'τ = l N sin θ', 'var(--gy-tq)');
			return o;
		},
		coulomb: function () {
			var o = '', X = 40, Y = 170, W = 250, H = 130, mu = 0.6;
			o += ln(X, Y, X + W, Y, 'var(--gy-ink)', 1.4) + ln(X, Y, X, Y - H, 'var(--gy-ink)', 1.4);
			o += txt(X + W, Y + 16, 'sideways push', null, 11, 'end') + txt(X - 6, Y - H - 6, 'friction', null, 11);
			var k = 110 * mu;
			o += ln(X, Y, X + k, Y - k, CN, 2.6) + ln(X + k, Y - k, X + W, Y - k, CF, 2.6);
			o += ln(X, Y - k, X + k, Y - k, 'var(--gy-mut)', 1, '4 3') + txt(X - 6, Y - k + 4, 'μN', null, 12, 'end');
			o += txt(X + k / 2 + 14, Y - k / 2 + 14, 'not sliding:', CN, 10.5) + txt(X + k / 2 + 14, Y - k / 2 + 27, 'f = push', CN, 10.5);
			o += txt(X + k + 30, Y - k - 10, 'sliding: f = μN, against the sliding', CF, 10.5);
			return o;
		},
		sink: function () {
			var o = '', cx = 110, cy = 100, r = 60;
			o += txt(10, 18, 'From above, centre of mass still', 'var(--gy-mut)', 11);
			o += '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" style="fill:none;stroke:var(--gy-tip);stroke-dasharray:5 4"/>';
			o += dot(cx, cy, 6, 'var(--gy-cm)') + txt(cx + 8, cy + 18, 'centre of mass', 'var(--gy-cm)', 10);
			o += arrow(cx, cy, cx + 52, cy, CL, 1.6, 'leans this way', cx + 10, cy - 8);
			var tx = cx - r, ty = cy;
			o += ln(cx, cy, tx, ty, 'var(--gy-ink)', 2.5) + dot(tx, ty, 5, 'var(--gy-tip)') + txt(tx - 26, ty - 8, 'tip', 'var(--gy-tip)', 11);
			o += '<path d="M' + (cx + 40) + ',' + (cy - 46) + ' A60,60 0 0 0 ' + (cx - 40) + ',' + (cy - 46) + '" style="fill:none;stroke:var(--accent);stroke-width:1.8"/>' + txt(cx - 10, cy - 66, 'precession', CA, 10.5);
			o += arrow(tx, ty, tx, ty + 46, 'var(--gy-l)', 2.2, 'tip slides (−ê_φ)', tx + 6, ty + 44);
			o += arrow(tx, ty, tx, ty - 46, CF, 2.4, 'f = μN (+ê_φ)', tx + 6, ty - 36);
			o += txt(190, 140, 'about the centre of mass', 'var(--gy-mut)', 10.5) + txt(190, 154, 'this push tips the', 'var(--gy-mut)', 10.5) + txt(190, 168, 'axis down: it sinks', 'var(--gy-mut)', 10.5);
			return o;
		},
		bodyaxes: function () {
			var o = '', cx = 150, cy = 115;
			o += '<ellipse cx="' + cx + '" cy="' + cy + '" rx="90" ry="32" style="fill:var(--gy-card);stroke:var(--gy-ink)"/>';
			o += arrow(cx, cy, cx, cy - 90, CL, 2.4, 'axis 3 (I₃)', cx + 6, cy - 82) + arrow(cx, cy, cx + 82, cy + 12, CF, 2.2, 'axis 1 (I₁c)', cx + 60, cy + 34) + arrow(cx, cy, cx - 70, cy + 22, CN, 2.2, 'axis 2 (I₁c)', cx - 120, cy + 44);
			o += '<path d="M' + (cx - 30) + ',' + (cy - 60) + ' A34,12 0 1 0 ' + (cx + 30) + ',' + (cy - 60) + '" style="fill:none;stroke:var(--accent);stroke-width:1.8"/>' + txt(cx + 36, cy - 58, 'ω', CA, 12);
			return o;
		},
		spinline: function () {
			var o = '', X = 40, Y = 170, W = 250, H = 130;
			o += ln(X, Y, X + W, Y, 'var(--gy-ink)', 1.4) + ln(X, Y, X, Y - H, 'var(--gy-ink)', 1.4);
			o += txt(X + W, Y + 16, 'time t', null, 11, 'end') + txt(X - 6, Y - H - 6, 'spin ω₃', null, 11);
			o += ln(X, Y - H + 10, X + W - 30, Y, 'var(--accent)', 2.6) + txt(X - 6, Y - H + 14, 'ω₀', null, 12, 'end') + txt(X + W - 30, Y + 16, 't_stop', null, 11, 'middle');
			o += txt(X + 110, Y - 80, 'slope = −τ₀ / I₃', CA, 11.5);
			return o;
		},
		risecurve: function () {
			var o = '', X = 40, Y = 170, W = 250, H = 140, pp = P, ws = isFinite(G.riseSpin(pp)) ? G.riseSpin(pp) : G.radps(1500), wmax = ws * 2.5, f1 = function (w) { return (pp.a || 0.003) * w; }, f2 = function (w) { return pp.mgl * pp.l / (pp.I3 * w); };
			var ymax = f1(wmax) * 1.1, Xw = function (w) { return X + w / wmax * W; }, Yv = function (v) { return Y - Math.min(v, ymax) / ymax * H; };
			o += ln(X, Y, X + W, Y, 'var(--gy-ink)', 1.4) + ln(X, Y, X, Y - H, 'var(--gy-ink)', 1.4) + txt(X + W, Y + 16, 'spin ω₃', null, 11, 'end');
			o += '<rect x="' + Xw(ws) + '" y="' + (Y - H) + '" width="' + (X + W - Xw(ws)) + '" height="' + H + '" style="fill:var(--gy-n);fill-opacity:.12"/>' + txt(Xw(ws) + 6, Y - H + 14, 'rises', CN, 11);
			var a1 = '', a2 = '';
			for (var i = 1; i <= 120; i++) { var w = wmax * i / 120; a1 += (i > 1 ? ' L' : 'M') + Xw(w).toFixed(1) + ',' + Yv(f1(w)).toFixed(1); if (f2(w) <= ymax) a2 += (a2 ? ' L' : 'M') + Xw(w).toFixed(1) + ',' + Yv(f2(w)).toFixed(1); }
			o += '<path d="' + a1 + '" style="fill:none;stroke:var(--accent);stroke-width:2.4"/><path d="' + a2 + '" style="fill:none;stroke:' + CF + ';stroke-width:2.4"/>';
			o += txt(Xw(wmax) - 4, Yv(f1(wmax)) + 16, 'a ω₃', CA, 12, 'end') + txt(Xw(ws * 1.5), Yv(f2(ws * 1.5)) + 18, 'Ω l = m g l² / (I₃ω₃)', CF, 11);
			o += ln(Xw(ws), Y, Xw(ws), Y - H, 'var(--gy-mut)', 1, '4 3') + txt(Xw(ws), Y + 16, P.a > 0 ? fx(G.rpm(ws), 0) + ' rpm' : '(17)', null, 11, 'middle');
			return o;
		}
	};
	function proofFigs() {
		root.querySelectorAll('svg[data-fig]').forEach(function (sv) {
			var k = sv.getAttribute('data-fig');
			if (k.indexOf('copy:') === 0) { var src = $(k.slice(5)); if (src) { sv.setAttribute('viewBox', src.getAttribute('viewBox')); sv.innerHTML = src.innerHTML; } return; }
			if (FIG[k]) sv.innerHTML = FIG[k]().replace(/ê_θ/g, 'ê<tspan dy="3" font-size="0.75em">θ</tspan><tspan dy="-3"></tspan>').replace(/ê_φ/g, 'ê<tspan dy="3" font-size="0.75em">φ</tspan><tspan dy="-3"></tspan>');
		});
	}
	/* labels in the drawings can be dragged out of the way (double-click puts one back); offsets are kept while the page is open */
	var LABOFF = {};
	function keyOf(svg) { return svg.id || svg.getAttribute('data-fig') || ''; }
	function applyLabels(svg) {
		var k = keyOf(svg); svg.querySelectorAll('.gy-lab').forEach(function (t, i) { var o = LABOFF[k + ':' + i]; if (o) t.setAttribute('transform', 'translate(' + o[0] + ',' + o[1] + ')'); });
	}
	(function () {
		var drag = null;
		root.addEventListener('pointerdown', function (e) {
			var t = e.target.closest && (e.target.closest('g.gy-labg') || e.target.closest('text.gy-lab')); if (!t) return; var svg = t.ownerSVGElement; if (!svg) return;
			var labs = Array.prototype.slice.call(svg.querySelectorAll('.gy-lab')), i = labs.indexOf(t), k = keyOf(svg) + ':' + i, m = svg.getScreenCTM(); if (!m) return;
			e.preventDefault(); t.setPointerCapture && t.setPointerCapture(e.pointerId);
			drag = { t: t, k: k, x: e.clientX, y: e.clientY, s: 1 / m.a, o: (LABOFF[k] || [0, 0]).slice() };
		});
		root.addEventListener('pointermove', function (e) { if (!drag) return; var dx = (e.clientX - drag.x) * drag.s, dy = (e.clientY - drag.y) * drag.s; LABOFF[drag.k] = [drag.o[0] + dx, drag.o[1] + dy]; drag.t.setAttribute('transform', 'translate(' + LABOFF[drag.k][0] + ',' + LABOFF[drag.k][1] + ')'); });
		function end() { drag = null; }
		root.addEventListener('pointerup', end); root.addEventListener('pointercancel', end);
		root.addEventListener('dblclick', function (e) { var t = e.target.closest && (e.target.closest('g.gy-labg') || e.target.closest('text.gy-lab')); if (!t) return; var svg = t.ownerSVGElement, i = Array.prototype.slice.call(svg.querySelectorAll('.gy-lab')).indexOf(t); delete LABOFF[keyOf(svg) + ':' + i]; t.removeAttribute('transform'); });
	})();

	/* ---------------- proof pop-up ---------------- */
	var pop = $('gy-pop'), lastFocus = null;
	function openProof(id) {
		var d = $(id); if (!d) return;
		var sum = d.querySelector('summary'), body = d.querySelector('.gy-pb');
		$('gy-poph').textContent = sum ? sum.textContent : 'Proof';
		$('gy-popb').innerHTML = body ? body.innerHTML : '';
		lastFocus = document.activeElement; pop.classList.remove('gy-pop--keys', 'gy-pop--fig'); pop.hidden = false; $('gy-popx').focus();
	}
	/* any diagram or proof picture: "Bigger" opens it large in the same window */
	function openFig(fig) {
		var sv = fig.querySelector('svg'), cap = fig.querySelector('figcaption');
		$('gy-poph').textContent = cap ? cap.textContent : 'Diagram';
		$('gy-popb').innerHTML = '<div class="gy-bigfig">' + sv.outerHTML.replace(/ id="[^"]*"/, '') + '</div>';
		lastFocus = document.activeElement; pop.hidden = false; pop.classList.add('gy-pop--fig'); $('gy-popx').focus();
	}
	function addFigButtons() {
		root.querySelectorAll('figure.gy-fig, figure.gy-pfig').forEach(function (f) {
			if (f.querySelector('.gy-figx')) return;
			f.style.position = 'relative';
			f.insertAdjacentHTML('afterbegin', '<button type="button" class="gy-figx" title="Show this drawing bigger">⤢ Bigger</button>');
		});
	}
	root.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('.gy-figx'); if (!b) return; e.preventDefault(); openFig(b.closest('figure')); });
	function closeProof() { pop.classList.remove('gy-pop--fig', 'gy-pop--keys'); pop.hidden = true; if (lastFocus && lastFocus.focus) lastFocus.focus(); }
	root.addEventListener('click', function (e) { var b = e.target.closest('[data-proof]'); if (b) { e.preventDefault(); openProof(b.getAttribute('data-proof')); } });
	$('gy-popx').addEventListener('click', closeProof);
	pop.addEventListener('click', function (e) { if (e.target === pop) closeProof(); });
	document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !pop.hidden) { e.stopPropagation(); closeProof(); } }, true);

	/* ---------------- simulator ---------------- */
	function sizeCanvas(cv) {
		var dpr = window.devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
		if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
		var c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); return { c: c, w: w, h: h };
	}
	var CAM0 = { yaw: -0.7, pitch: 0.38, zoom: 1, px: 0, py: 0 };
	var run = null, rows = [], cur = 0, playing = false, speed = 1, lastFrame = 0, spinAng = 0, cam = Object.assign({}, CAM0), computeTimer = 0, dirty = true, OVY = 0;
	try { var sp0 = +localStorage.getItem('mes-gyroscope:speed'); if (sp0 > 0) speed = sp0; } catch (e) { /* */ }
	function startRun() {
		clearTimeout(computeTimer);
		run = G.runner(P, {}); rows = run.rows; CAMC = null; cur = 0; spinAng = 0; dirty = true;
		(function work() { var done = run.next(14); dirty = true; if (!done) computeTimer = setTimeout(work, 0); })();
	}
	/* furthest the tip or centre of mass gets from point ctr over the whole run (cached), so the views keep one scale */
	var extCache = { n: -1, k: '' , v: 0 };
	function runExt(ctr) {
		var k = ctr[0].toFixed(5) + ',' + ctr[1].toFixed(5);
		if (extCache.n === rows.length && extCache.k === k) return extCache.v;
		var e = 0; for (var i = 0; i < rows.length; i += 2) { var q = rows[i]; e = Math.max(e, Math.abs(q.tx - ctr[0]), Math.abs(q.ty - ctr[1]), Math.abs(q.x - ctr[0]), Math.abs(q.y - ctr[1])); }
		extCache = { n: rows.length, k: k, v: e }; return e;
	}
	function REC() { return run && run.rec || 0.01; }
	function nr(sec) { return Math.max(1, Math.round(sec / REC())); } /* rows in that many seconds */
	function idx(t) { return Math.min(rows.length - 1, Math.max(0, Math.round(t / REC()))); }
	function rowAt(t) { return rows[idx(t)]; }
	function avg(i, half, key) { var a = Math.max(0, i - half), b = Math.min(rows.length - 1, i + half); return b > a ? (rows[b][key] - rows[a][key]) / (rows[b].t - rows[a].t) : NaN; }

	/* where the views look: the centre of mass averaged over the last 1.5 s, so a top that wanders or rolls away stays in view
	   (a precessing top's circle averages to its middle, so the view stays still then) */
	/* the camera stays still; it only moves when the top (smoothed over one precession turn) leaves a circle round the view's middle,
	   then just far enough to keep it inside. A top precessing in place, or held in a dimple, never moves the view. */
	var CAMC = null;
	function focAt(t) {
		function avg(i1, h) {
			var a0 = Math.max(0, i1 - h), b0 = Math.min(rows.length - 1, i1 + h), sx = 0, sy = 0, n = 0;
			for (var i = a0; i <= b0; i++) { sx += rows[i].x; sy += rows[i].y; n++; }
			return [sx / n, sy / n];
		}
		var i1 = idx(t), W = Math.abs(run.W0) || G.fastOmega(P), mid = avg(i1, nr(Math.max(0.25, Math.min(2, Math.PI / W))));
		if (!CAMC || i1 === 0) CAMC = run.mode === 'com' ? [rows[0].x, rows[0].y] : [rows[0].tx, rows[0].ty];
		var keep = Math.max(0.04, 2 * P.l), dx = mid[0] - CAMC[0], dy = mid[1] - CAMC[1], d = Math.hypot(dx, dy);
		if (d > keep) { CAMC = [CAMC[0] + dx * (1 - keep / d), CAMC[1] + dy * (1 - keep / d)]; }
		return CAMC;
	}
	var FOC = [0, 0];
	function project(cv) {
		var W = cv.clientWidth, H = cv.clientHeight, ext = P.l + P.R, Dc = ext * 7;
		var cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch), d = [cp * Math.sin(cam.yaw), -cp * Math.cos(cam.yaw), sp];
		var foc = [FOC[0], FOC[1], P.l * 0.45], pos = [foc[0] + Dc * d[0], foc[1] + Dc * d[1], foc[2] + Dc * d[2]];
		var f = [-d[0], -d[1], -d[2]], r = norm(cross(f, [0, 0, 1])), u = cross(r, f), F = 0.32 * Math.min(W, H) * Dc / ext * cam.zoom;
		return { pos: pos, Dc: Dc, z: function (q) { return (q[0] - pos[0]) * f[0] + (q[1] - pos[1]) * f[1] + (q[2] - pos[2]) * f[2]; }, p: function (q) { var x = q[0] - pos[0], y = q[1] - pos[1], z = q[2] - pos[2], zz = x * f[0] + y * f[1] + z * f[2]; return [W / 2 + cam.px + F * (x * r[0] + y * r[1] + z * r[2]) / zz, H / 2 + cam.py + OVY - F * (x * u[0] + y * u[1] + z * u[2]) / zz]; } };
	}
	function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
	function norm(a) { var n = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / n, a[1] / n, a[2] / n]; }
	function add(a, b, k) { return [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]; }
	function poly(c, pts) { c.beginPath(); pts.forEach(function (q, i) { if (i) c.lineTo(q[0], q[1]); else c.moveTo(q[0], q[1]); }); c.closePath(); }

	function draw3d(row) {
		FOC = focAt(row.t);
		var cv = $('gy-3d'); if (!cv.clientWidth) return;
		var z = sizeCanvas(cv), c = z.c, W = z.w, H = z.h, pj = project(cv), P3 = pj.p, l = P.l, Rr = P.R, t = P.t;
		var g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#0b1220'); g.addColorStop(1, '#16233d'); c.fillStyle = g; c.fillRect(0, 0, W, H);
		/* glass: square with a 1 cm grid */
		/* fixed to the ground (centred on where the tip started), sized once for the whole run, so it never moves */
		var FZ = P.tip === 'block' ? -P.bs : P.tip === 'turn' ? -P.post : 0; /* the floor sits under the block or the turning base */
		/* a big floor fixed to the ground: lines every 1 cm (every 10 cm brighter) at fixed places, fading out with distance, so there is no edge to jump */
		var FR = pj.Dc * 1.3, step = 0.01, near = pj.Dc * 0.12, k0x = Math.floor((FOC[0] - FR) / step), k0y = Math.floor((FOC[1] - FR) / step), nk = Math.ceil(2 * FR / step), SEG = 10;
		c.lineWidth = 1;
		function gline(x0, y0, x1, y1, major) {
			for (var sg = 0; sg < SEG; sg++) {
				var u0 = sg / SEG, u1 = (sg + 1) / SEG, A = [x0 + (x1 - x0) * u0, y0 + (y1 - y0) * u0, FZ], B = [x0 + (x1 - x0) * u1, y0 + (y1 - y0) * u1, FZ];
				if (pj.z(A) < near || pj.z(B) < near) continue;
				var dm = Math.hypot((A[0] + B[0]) / 2 - FOC[0], (A[1] + B[1]) / 2 - FOC[1]) / FR; if (dm >= 1) continue;
				var al = (major ? 0.3 : 0.13) * (1 - dm) * (1 - dm), pa = P3(A), pb = P3(B);
				c.strokeStyle = 'rgba(180,210,255,' + al.toFixed(3) + ')'; c.beginPath(); c.moveTo(pa[0], pa[1]); c.lineTo(pb[0], pb[1]); c.stroke();
			}
		}
		for (var k = 0; k <= nk; k++) {
			var kx = k0x + k, ky = k0y + k;
			gline(kx * step, FOC[1] - FR, kx * step, FOC[1] + FR, kx % 10 === 0);
			gline(FOC[0] - FR, ky * step, FOC[0] + FR, ky * step, ky % 10 === 0);
		}
		var M = G.qmat(row.q), e3 = [M[2], M[5], M[8]], cen = [row.x, row.y, row.z], tip = add(cen, e3, -l);
		var n1 = Math.hypot(e3[0], e3[1]) > 1e-6 ? norm(cross([0, 0, 1], e3)) : [1, 0, 0], n2 = cross(e3, n1);
		var ca = Math.cos(spinAng), sa = Math.sin(spinAng), u1 = add(add([0, 0, 0], n1, ca), n2, sa), u2 = add(add([0, 0, 0], n1, -sa), n2, ca);
		var NS = 36, rimT = [], rimB = [], rad = [];
		for (var i = 0; i < NS; i++) { var an = i / NS * 2 * Math.PI, rv = add(add([0, 0, 0], u1, Math.cos(an)), u2, Math.sin(an)); rad.push(rv); var pc = add(cen, rv, Rr); rimT.push(add(pc, e3, t / 2)); rimB.push(add(pc, e3, -t / 2)); }
		/* shadow */
		if (P.tip === 'block') { /* the ice block: slope-sided like a real melted cube, top at z = 0, wider at the bottom */
			var bx0 = row.bx || 0, by0 = row.by || 0, ht = P.bt / 2, hb3 = P.bb / 2, H3 = P.bs;
			var T4 = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(function (q) { return [bx0 + q[0] * ht, by0 + q[1] * ht, 0]; }), B4 = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(function (q) { return [bx0 + q[0] * hb3, by0 + q[1] * hb3, -H3]; });
			for (var fi = 0; fi < 4; fi++) {
				var f2 = (fi + 1) % 4, mx = (T4[fi][0] + T4[f2][0]) / 2 - bx0, my = (T4[fi][1] + T4[f2][1]) / 2 - by0;
				var mm = Math.hypot(mx, my) || 1, nx = mx / mm * H3, ny = my / mm * H3, nz = hb3 - ht, fc = [bx0 + mx, by0 + my, -H3 / 2]; /* outward normal of the sloped face */
				if (nx * (pj.pos[0] - fc[0]) + ny * (pj.pos[1] - fc[1]) + nz * (pj.pos[2] - fc[2]) <= 0) continue;
				poly(c, [P3(T4[fi]), P3(T4[f2]), P3(B4[f2]), P3(B4[fi])]); c.fillStyle = 'rgba(186,230,253,.33)'; c.fill(); c.strokeStyle = 'rgba(224,242,254,.55)'; c.lineWidth = 1; c.stroke();
			}
			poly(c, T4.map(P3)); c.fillStyle = 'rgba(224,242,254,.5)'; c.fill(); c.strokeStyle = 'rgba(240,249,255,.85)'; c.stroke();
			var mp = P3([bx0, by0, 0]); c.fillStyle = 'rgba(15,23,42,.5)'; c.beginPath(); c.arc(mp[0], mp[1], 3, 0, 7); c.fill();
		} else if (P.tip === 'turn') { /* a gyro stand: tripod on the table, a post that turns in its hub, a cup on top holding the spindle end */
			var H = P.post, hubZ = -H + 0.006, legs = 0.06, blue = '#2563eb';
			for (var lg = 0; lg < 3; lg++) { var la = lg * 2 * Math.PI / 3 + 0.3, l0 = P3([0, 0, hubZ]), l1 = P3([legs * Math.cos(la), legs * Math.sin(la), -H + 0.004]);
				c.strokeStyle = '#9ca3af'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(l0[0], l0[1]); c.lineTo(l1[0], l1[1]); c.stroke(); c.fillStyle = blue; c.beginPath(); c.arc(l1[0], l1[1], 4, 0, 7); c.fill(); }
			var hb0 = P3([0, 0, hubZ]); c.fillStyle = blue; c.beginPath(); c.arc(hb0[0], hb0[1], 7, 0, 7); c.fill();
			var p0 = P3([0, 0, hubZ]), p1 = P3([0, 0, -0.008]); c.strokeStyle = '#d1d5db'; c.lineWidth = 3; c.beginPath(); c.moveTo(p0[0], p0[1]); c.lineTo(p1[0], p1[1]); c.stroke();
			/* the cup, with a stripe that turns with the post */
			var cr = 0.006, CS = 20, ctop = [], cbot = [];
			for (var ci = 0; ci < CS; ci++) { var an = ci / CS * 2 * Math.PI; ctop.push(P3([cr * Math.cos(an), cr * Math.sin(an), 0])); cbot.push(P3([cr * Math.cos(an), cr * Math.sin(an), -0.01])); }
			poly(c, cbot); c.fillStyle = '#1d4ed8'; c.fill(); poly(c, ctop); c.fillStyle = blue; c.fill();
			var sa = row.pb || 0, s0 = P3([cr * Math.cos(sa), cr * Math.sin(sa), 0]), s1 = P3([cr * Math.cos(sa), cr * Math.sin(sa), -0.01]); c.strokeStyle = '#fbbf24'; c.lineWidth = 2; c.beginPath(); c.moveTo(s0[0], s0[1]); c.lineTo(s1[0], s1[1]); c.stroke();
		}
		c.fillStyle = 'rgba(0,0,0,.35)'; poly(c, rimB.map(function (q) { return P3([q[0], q[1], P.tip === 'block' || P.tip === 'turn' ? FZ : 0]); })); c.fill();
		/* trails: tip on the glass and centre of mass, last 3 s */
		var i1 = idx(row.t), i0 = Math.max(0, i1 - nr(3));
		/* trail: only the part near the top and in front of the camera (a top that travels leaves the rest behind) */
		function trail(pt) {
			var pen = false; c.beginPath();
			for (var j = i0; j <= i1 && j < rows.length; j++) {
				var w = pt(rows[j]);
				if (pj.z(w) < FR * 0.1 || Math.hypot(w[0] - FOC[0], w[1] - FOC[1]) > FR) { pen = false; continue; }
				var q = P3(w); if (pen) c.lineTo(q[0], q[1]); else { c.moveTo(q[0], q[1]); pen = true; }
			}
			c.stroke();
		}
		c.lineWidth = 1.5; c.strokeStyle = 'rgba(251,146,60,.85)'; c.beginPath();
		trail(function (r) { return [r.tx, r.ty, 0]; });
		c.strokeStyle = 'rgba(124,178,255,.8)'; c.beginPath();
		trail(function (r) { return [r.x, r.y, r.z]; });
		/* vertical through the tip */
		var v0 = P3(tip), v1 = P3(add(tip, [0, 0, 1], l * 1.6)); c.setLineDash([4, 4]); c.strokeStyle = 'rgba(255,255,255,.3)'; c.beginPath(); c.moveTo(v0[0], v0[1]); c.lineTo(v1[0], v1[1]); c.stroke(); c.setLineDash([]);
		var seeTop = (e3[0] * (pj.pos[0] - cen[0]) + e3[1] * (pj.pos[1] - cen[1]) + e3[2] * (pj.pos[2] - cen[2])) > 0;
		var low = function () { var a1 = P3(tip), b1 = P3(add(cen, e3, -t / 2)); c.strokeStyle = '#d1d5db'; c.lineWidth = 3; c.beginPath(); c.moveTo(a1[0], a1[1]); c.lineTo(b1[0], b1[1]); c.stroke(); };
		var high = function () { var a1 = P3(add(cen, e3, t / 2)), b1 = P3(add(cen, e3, t / 2 + 0.35 * l)); c.strokeStyle = '#d1d5db'; c.lineWidth = 4; c.beginPath(); c.moveTo(a1[0], a1[1]); c.lineTo(b1[0], b1[1]); c.stroke(); };
		if (seeTop) low(); else high();
		/* rim quads facing the camera */
		for (i = 0; i < NS; i++) {
			var i2 = (i + 1) % NS, mid = add(cen, add(rad[i], rad[i2], 1), Rr / 2), nrm = add(rad[i], rad[i2], 1);
			if (nrm[0] * (pj.pos[0] - mid[0]) + nrm[1] * (pj.pos[1] - mid[1]) + nrm[2] * (pj.pos[2] - mid[2]) <= 0) continue;
			poly(c, [P3(rimT[i]), P3(rimT[i2]), P3(rimB[i2]), P3(rimB[i])]); c.fillStyle = i % 6 < 3 ? '#0e7490' : '#155e75'; c.fill();
		}
		/* the face we can see, in coloured sectors */
		var face = seeTop ? rimT : rimB, fc = add(cen, e3, seeTop ? t / 2 : -t / 2), Pc = P3(fc);
		for (i = 0; i < NS; i++) { i2 = (i + 1) % NS; poly(c, [Pc, P3(face[i]), P3(face[i2])]); c.fillStyle = (Math.floor(i / 6) % 2) ? '#22d3ee' : '#f59e0b'; c.fill(); }
		if (seeTop) high(); else low();
		/* angular momentum arrow (direction only) and the tip */
		var la = P3(add(cen, e3, t / 2 + 0.35 * l)), lb = P3(add(cen, e3, t / 2 + 0.35 * l + 0.6 * l));
		c.strokeStyle = '#facc15'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(la[0], la[1]); c.lineTo(lb[0], lb[1]); c.stroke();
		c.fillStyle = '#facc15'; c.font = 'bold ' + Math.round(12 * FS) + 'px system-ui, sans-serif'; c.fillText('L', lb[0] + 4, lb[1]);
		if (P.a > 0) { var pr = Math.abs(P3(add(tip, [0, 0, 1], P.a))[1] - v0[1]); c.fillStyle = '#d1d5db'; c.beginPath(); c.arc(v0[0], v0[1], Math.max(2.5, pr), 0, 7); c.fill(); }
		var cp = P3([row.tx, row.ty, 0]); c.fillStyle = '#fb923c'; c.beginPath(); c.arc(cp[0], cp[1], 3, 0, 7); c.fill();
	}

	function drawTop(row) {
		var cv = $('gy-top'); if (!cv.clientWidth) return;
		var z = sizeCanvas(cv), c = z.c, W = z.w, H = z.h, r0 = rows[0];
		c.fillStyle = '#0b1220'; c.fillRect(0, 0, W, H);
		var rr = P.l * Math.sin(P.th), ctr0 = run.mode === 'com' ? [r0.x, r0.y] : [r0.tx, r0.ty], i1 = idx(row.t), i;
		var travel = Math.hypot(FOC[0] - ctr0[0], FOC[1] - ctr0[1]) > rr * 0.5, ctr = travel ? FOC : ctr0;
		var ext = travel ? rr * 3 : Math.max(rr * 1.35, runExt(ctr0) * 1.12);
		var s = Math.min(W, H) / 2 / ext * 0.9 * TV.z, X = function (v) { return W / 2 + TV.px + (v - ctr[0]) * s; }, Y = function (v) { return H / 2 + TV.py - (v - ctr[1]) * s; };
		var ee = ext / TV.z, st = ee > 0.08 ? 0.02 : ee > 0.015 ? 0.01 : 0.002;
		c.strokeStyle = 'rgba(180,210,255,.1)'; c.lineWidth = 1;
		var gr = (Math.max(W, H) / s + Math.hypot(TV.px, TV.py) / s) * 0.6, gx = Math.floor((ctr[0] - gr) / st) * st, gy = Math.floor((ctr[1] - gr) / st) * st;
		for (var g = 0; g <= 2 * gr / st + 1; g++) { c.beginPath(); c.moveTo(X(gx + g * st), 0); c.lineTo(X(gx + g * st), H); c.stroke(); c.beginPath(); c.moveTo(0, Y(gy + g * st)); c.lineTo(W, Y(gy + g * st)); c.stroke(); }
		c.fillStyle = 'rgba(200,215,240,.75)'; c.font = Math.round(11 * FS) + 'px system-ui, sans-serif'; c.fillText('grid ' + (st >= 0.01 ? st * 100 + ' cm' : st * 1000 + ' mm'), 6, 14);
		if (!travel) { c.setLineDash([5, 4]); c.strokeStyle = 'rgba(255,255,255,.4)'; c.beginPath(); c.arc(X(ctr[0]), Y(ctr[1]), rr * s, 0, 7); c.stroke(); c.setLineDash([]); }
		else { c.fillStyle = 'rgba(253,230,138,.9)'; c.font = Math.round(11 * FS) + 'px system-ui, sans-serif'; c.fillText('following the top: it is travelling', 6, Math.round(30 * FS)); }
		if (P.tip === 'block') { var hb2 = P.bb / 2 * s; c.fillStyle = 'rgba(186,230,253,.18)'; c.strokeStyle = 'rgba(224,242,254,.7)'; c.lineWidth = 1.5; c.fillRect(X(row.bx || 0) - hb2, Y(row.by || 0) - hb2, 2 * hb2, 2 * hb2); c.strokeRect(X(row.bx || 0) - hb2, Y(row.by || 0) - hb2, 2 * hb2, 2 * hb2); }
		var stepI = Math.max(1, Math.floor(i1 / 3000));
		c.lineWidth = 1.6; c.strokeStyle = 'rgba(251,146,60,.9)'; c.beginPath();
		for (i = 0; i <= i1; i += stepI) { if (i) c.lineTo(X(rows[i].tx), Y(rows[i].ty)); else c.moveTo(X(rows[i].tx), Y(rows[i].ty)); } c.stroke();
		c.lineWidth = 3; c.strokeStyle = 'rgba(124,178,255,.95)'; c.beginPath();
		for (i = 0; i <= i1; i += stepI) { if (i) c.lineTo(X(rows[i].x), Y(rows[i].y)); else c.moveTo(X(rows[i].x), Y(rows[i].y)); } c.stroke();
		var M = G.qmat(row.q), e3 = [M[2], M[5], M[8]];
		c.strokeStyle = '#e5e7eb'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(X(row.tx), Y(row.ty)); c.lineTo(X(row.tx + e3[0] * P.l * 1.35), Y(row.ty + e3[1] * P.l * 1.35)); c.stroke();
		c.fillStyle = '#fb923c'; c.beginPath(); c.arc(X(row.tx), Y(row.ty), 4, 0, 7); c.fill();
		c.fillStyle = '#7cb2ff'; c.beginPath(); c.arc(X(row.x), Y(row.y), 6, 0, 7); c.fill();
		c.font = 'bold ' + Math.round(14 * FS) + 'px system-ui, sans-serif'; c.lineWidth = 4; c.strokeStyle = 'rgba(11,18,32,.9)';
		function lab(t, x, y, col) { var w = c.measureText(t).width; x = Math.max(4, Math.min(W - w - 4, x)); y = Math.max(16, Math.min(H - 22, y)); c.strokeText(t, x, y); c.fillStyle = col; c.fillText(t, x, y); }
		lab('centre of mass', X(row.x) + 9, Y(row.y) - 9, '#a5c8ff');
		lab('tip', X(row.tx) + 8, Y(row.ty) + 18, '#fdba74');
	}

	function uses(sliding) {
		var stuck = !sliding;
		$('gy-uses').innerHTML = [
			['9', 'Centre of mass: m a = m g + N + f', true],
			['14', 'Turning about the centre of mass: (6) in the top\'s own axes (Euler\'s equations), with I₃ and I₁c from (1), (2)', true],
			['4', 'Torques worked out as r × F from the actual forces (step 1 of proof (4))', true],
			['12', 'Friction' + (P.a > 0 ? ' at the contact point under the ball' + (P.gyro && U.mount === 'surface' ? ' (gyroscope tip: the ball turns with the frame, not the rotor)' : '') : '') + ': ' + (U.mount === 'dimple' ? 'tip held in a fixed dimple' : U.mount === 'turn' ? 'spindle end held in the stand\'s cup; the post turns freely and takes the spin friction' : U.mount === 'block' ? 'tip held in the ice block; the block sticks if μ(N) is enough, else slides with μN against its sliding' : 'sticks if μN is enough, else μN against the sliding') + ' · now: ' + (U.surf === 'dimple' ? 'held' : (stuck ? 'sticking' : 'sliding')), true],
			['14', 'N = whatever keeps the tip on the surface (must stay above 0)', true],
			['15', P.stop > 0 ? 'Spin friction: a steady torque τ₀ = I₃ω₀ / ' + (P.stop >= 120 ? fx(P.stop / 60, 1) + ' min' : P.stop + ' s') + ' along the axis, against the spin' : 'Spin friction: off', true]
		].filter(function (u) { return u[0] !== '15' || P.stop > 0; }).map(function (u) { return '<div class="gy-use"><button type="button" class="gy-eqb" data-proof="pf' + u[0] + '">(' + (u[0] === '14' ? '6' : u[0]) + ')</button><span>' + u[1] + '</span></div>'; }).join('');
	}
	var lastSliding = null;
	function readouts(row) {
		var i = idx(row.t), Wm = avg(i, nr(0.5), 'ph'), thd = avg(i, nr(0.1), 'th'), sliding = U.mount === 'surface' && row.slip > 0.002;
		if (sliding !== lastSliding) { uses(sliding); lastSliding = sliding; }
		var r0 = rows[0], ended = run.done ? ({ fell: 'fell over (rim touched the surface) at ' + tm(rows[rows.length - 1].t), time: 'end of the ' + tm(P.T) + ' run', error: 'numbers blew up: try other values' }[run.end] || '') : 'working out the run… ' + fx(rows[rows.length - 1].t, 1) + ' s so far';
		$('gy-status').textContent = 't = ' + tm(row.t, 2) + ' · ' + ended + ' · start: ' + (run.mode === 'com' ? 'centre of mass still' : 'tip still') + (run.note === 'nosteady' ? ' · spin too low for steady precession' : '');
		var exNow = G.steady(run.mode === 'com' ? P.I1c : P.I1, P.I3, row.w3, P.mgl, row.th);
		var comFlat = Math.hypot(row.x - r0.x, row.y - r0.y), comR = run.mode === 'com' ? comFlat : Math.hypot(row.x - r0.tx, row.y - r0.ty), f = row.f, cap = P.mu * row.N;
		$('gy-ro').innerHTML =
			V('Precession Ω (simulator)', fx(Wm, 3) + ' rad/s', 'averaged over 1 s', 'gy-v--key') +
			V('Formula ' + eqb(7) + ' · exact ' + eqb(run.mode === 'com' ? 11 : 8), fx(G.fastOmega(P, row.w3), 3) + ' · ' + (exNow.ok ? fx(exNow.slow, 3) : '–') + ' rad/s', 'exact at the tilt now') +
			(P.stop > 0 ? V('Spin now ' + eqb(15), fx(G.rpm(row.w3), 0) + ' rpm', 'formula (15): ' + fx(G.rpm(G.spinAt(P, row.t)), 0) + ' rpm') : '') +
			V('Tilt θ', fx(row.th * R2D, 2) + '°', 'start ' + fx(P.th * R2D, 2) + '°') +
			V('Tilt changing ' + eqb(G.canRise(P) ? 16 : 13), fx(thd * R2D, 2) + ' °/s', sliding ? (G.canRise(P) ? 'formula (16): ' + fx(G.riseRate(P, row.th, row.w3) * R2D, 2) + ' °/s' : 'formula (13): ' + fx(P.mu * P.mgl / (P.I3 * Math.max(row.w3, 1e-6)) * R2D, 2) + ' °/s') : (P.stop > 0 ? '+ = sinking, − = rising' : 'tip not sliding: (13) says 0')) +
			V('Centre of mass: height', fx(row.z * 1000, 2) + ' mm', 'start ' + fx(r0.z * 1000, 2) + ' mm (= l cos θ)') +
			V('Centre of mass: flat distance', fx(comR * 1000, 1) + ' mm', run.mode === 'com' ? 'from where it started (B: stays 0)' : 'from the tip\'s start (A: l sin θ = ' + fx(P.l * Math.sin(P.th) * 1000, 1) + ')') +
			V(P.a > 0 ? 'Contact point sliding' : 'Tip sliding speed', fx(row.slip * 1000, 1) + ' mm/s', U.mount !== 'surface' ? 'held in the dimple' : (sliding ? (G.canRise(P) ? (row.th < (rows[Math.max(0, i - 10)].th) ? 'sliding forward: friction lifts the top' : 'sliding: friction lowers the top') : 'sliding') : (P.a > 0 ? 'not sliding: the ball rolls' + (G.canRise(P) ? ', no rising' : '') : 'not sliding'))) +
			V('Friction ' + eqb(10), fx(f / (P.m * P.g), 3) + ' × m g', U.mount !== 'surface' ? 'held: no limit' : 'limit μN = ' + fx(cap / (P.m * P.g), 3) + ' × m g') +
			(P.tip === 'block' ? V('Ice block', fx((row.bv || 0) * 1000, 1) + ' mm/s', (row.bstick ? 'still: friction ' + fx((row.Fb || 0) / (P.m * P.g), 3) + ' × m g, limit μ(m + m_block)g = ' + fx(P.mu * (P.m + P.mb) / P.m, 3) + ' × m g' : 'sliding') + ' · moved ' + fx(Math.hypot(row.bx || 0, row.by || 0) * 1000, 1) + ' mm', row.bstick ? '' : 'gy-v--warn') : '') +
			(P.tip === 'turn' ? V('Stand post turning', fx(G.rpm(row.wbase || 0), 0) + ' rpm', P.stop > 0 ? 'spun up by the spin friction it takes' : 'turn spin friction on to see it spin up') : '') +
			V('Push of the surface N', row.N > 0 ? fx(row.N / (P.m * P.g), 3) + ' × m g' : 'in the air', row.N > 0 ? 'must stay above 0' : 'the top has hopped off the surface', row.N > 0 ? '' : 'gy-v--warn') +
			V('Centre of mass speed', fx(Math.hypot(row.vx, row.vy) * 1000, 0) + ' mm/s', G.canRise(P) && row.stick ? 'ball rolling: ≈ a ω₃ sin θ = ' + fx(P.a * row.w3 * Math.sin(row.th) * 1000, 0) + ' mm/s' : 'flat speed');
	}

	function drawAll() {
		if (!rows.length) return;
		var row = rowAt(cur);
		draw3d(row); drawTop(row); readouts(row);
		$('gy-clock').innerHTML = clock(row.t);
		var tEnd = rows[rows.length - 1].t; $('gy-scrub').value = tEnd > 0 ? Math.round(cur / tEnd * 1000) : 0;
		showMark(); dirty = false;
	}
	var lastRo = 0;
	function frame(ts) {
		var dt = lastFrame ? Math.min(0.1, (ts - lastFrame) / 1000) : 0; lastFrame = ts;
		if (playing && rows.length) {
			var tEnd = rows[rows.length - 1].t, row = rowAt(cur);
			cur = Math.min(tEnd, cur + dt * speed);
			spinAng += dt * Math.sign(row.w3) * Math.min(Math.abs(row.w3), 9);
			if (cur >= tEnd && run.done) setPlay(false);
		}
		if (playing || dirty) {
			var row2 = rowAt(cur); draw3d(row2); drawTop(row2);
			/* readouts 5 times a second so the numbers can be read */
			if (ts - lastRo > 200 || !playing) { readouts(row2); lastRo = ts; $('gy-clock').innerHTML = clock(row2.t); var te = rows[rows.length - 1].t; $('gy-scrub').value = te > 0 ? Math.round(cur / te * 1000) : 0; }
			dirty = false;
		}
		requestAnimationFrame(frame);
	}
	function setPlay(on) { if (on) $('gy-play').classList.remove('gy-wait'); playing = on; $('gy-play').textContent = on ? '❚❚ Pause' : '▶ Play'; $('gy-play').setAttribute('aria-pressed', String(on)); }
	$('gy-play').addEventListener('click', function () { if (!playing && rows.length && run.done && cur >= rows[rows.length - 1].t) cur = 0; setPlay(!playing); });
	$('gy-restart').addEventListener('click', function () { cur = 0; spinAng = 0; drawAll(); });
	/* ---------------- playback speed, marker, keys (like the MES Video Speed Controller: [ ] 0.05×, Z / X 1 s, Y 1×, P 2×, M / J marker) ---------------- */
	var SPMIN = 0.05, SPMAX = 100, prevSpeed = 1, mark = null, flashT = 0;
	function spTxt(v) { return (v >= 10 ? v.toFixed(1) : v.toFixed(2)) + '×'; }
	function flash(t) { var el = $('gy-flash'); if (!el) return; el.textContent = t; el.classList.add('is-on'); clearTimeout(flashT); flashT = setTimeout(function () { el.classList.remove('is-on'); }, 900); }
	function setSpeed(v, quiet) {
		v = Math.round(Math.max(SPMIN, Math.min(SPMAX, v)) * 100) / 100; if (v !== speed) prevSpeed = speed; speed = v;
		$('gy-spdv').textContent = spTxt(v); try { localStorage.setItem('mes-gyroscope:speed', String(v)); } catch (e) { /* */ }
		if (!quiet) flash(spTxt(v));
	}
	function toggleSpeed(v) { if (Math.abs(speed - v) < 1e-9) setSpeed(prevSpeed === v ? 1 : prevSpeed); else setSpeed(v); }
	function seekBy(dt) { if (!rows.length) return; cur = Math.max(0, Math.min(rows[rows.length - 1].t, cur + dt)); dirty = true; drawAll(); flash((dt < 0 ? '« ' : '» ') + Math.abs(dt) + ' s'); }
	function showMark() { var m = $('gy-mark'); if (!m) return; var te = rows.length ? rows[rows.length - 1].t : 0; m.hidden = mark === null || !(te > 0); if (!m.hidden) m.style.left = (Math.min(1, mark / te) * 100) + '%'; }
	setSpeed(speed, true);
	/* hold − / + to keep changing; the middle button opens a list (or type a speed) */
	(function () {
		function hold(btn, dir) {
			var t1 = 0, t2 = 0;
			function stop() { clearTimeout(t1); clearInterval(t2); }
			btn.addEventListener('pointerdown', function (e) { if (e.button) return; setSpeed(speed + dir * kAmt(dir < 0 ? 'slower' : 'faster')); t1 = setTimeout(function () { t2 = setInterval(function () { setSpeed(speed + dir * kAmt(dir < 0 ? 'slower' : 'faster')); }, 90); }, 450); });
			['pointerup', 'pointerleave', 'pointercancel'].forEach(function (ev) { btn.addEventListener(ev, stop); });
			btn.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); setSpeed(speed + dir * kAmt(dir < 0 ? 'slower' : 'faster')); } });
		}
		hold($('gy-spdm'), -1); hold($('gy-spdp'), 1);
		var pop = $('gy-spdpop'), btn = $('gy-spdv'), PRE = [0.1, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 5, 10, 30, 60];
		function close() { pop.hidden = true; btn.setAttribute('aria-expanded', 'false'); }
		btn.addEventListener('click', function (e) {
			e.stopPropagation(); if (!pop.hidden) { close(); return; }
			pop.innerHTML = PRE.map(function (v) { return '<button type="button" data-v="' + v + '"' + (Math.abs(v - speed) < 1e-9 ? ' aria-pressed="true"' : '') + '>' + spTxt(v) + '</button>'; }).join('') + '<label>Type: <input type="text" inputmode="decimal" id="gy-spdin" value="' + speed + '" aria-label="Type a speed"></label>';
			pop.hidden = false; btn.setAttribute('aria-expanded', 'true');
			var inp = $('gy-spdin'); inp.addEventListener('keydown', function (ev) { ev.stopPropagation(); if (ev.key === 'Enter') { var v = readNum(inp.value.replace(/[x×]/gi, '')); if (v > 0) setSpeed(v); close(); } if (ev.key === 'Escape') close(); });
		});
		pop.addEventListener('click', function (e) { e.stopPropagation(); var b = e.target.closest('button[data-v]'); if (b) { setSpeed(+b.getAttribute('data-v')); close(); } });
		document.addEventListener('click', function (e) { if (!pop.hidden && !pop.contains(e.target)) close(); });
	})();

	/* keyboard shortcuts, changeable (saved in localStorage mes-gyroscope:keys as {action: {k: [keys], n: amount}}) */
	var KACT = [
		['play', 'Play / pause', 'Playback', ['Space']],
		['restart', 'Back to the start', 'Playback', ['R']],
		['back', 'Rewind (seconds of the run)', 'Playback', ['Z'], 1],
		['fwd', 'Advance (seconds of the run)', 'Playback', ['X'], 1],
		['slower', 'Decrease speed', 'Speed', ['['], 0.05],
		['faster', 'Increase speed', 'Speed', [']'], 0.05],
		['reset', 'Reset speed (press again: back)', 'Speed', ['Y'], 1],
		['pref', 'Preferred speed (press again: back)', 'Speed', ['P'], 2],
		['mark', 'Set marker', 'Marker', ['M']],
		['jump', 'Jump to marker', 'Marker', ['J']],
		['ctl', 'Show / hide the controls', 'View', ['V']],
		['tv', 'View from above: right, left, below, hidden', 'View', ['T']],
		['fill', 'Fill window', 'View', ['F']],
		['fs', 'Full screen', 'View', ['Shift+F']],
		['keys', 'Show / change these keys', 'View', ['?']]
	];
	var kCustom = {}; try { kCustom = JSON.parse(localStorage.getItem('mes-gyroscope:keys') || '{}') || {}; } catch (e) { kCustom = {}; }
	function kSave() { try { if (Object.keys(kCustom).length) localStorage.setItem('mes-gyroscope:keys', JSON.stringify(kCustom)); else localStorage.removeItem('mes-gyroscope:keys'); } catch (e) { /* */ } }
	function kDef(a) { for (var i = 0; i < KACT.length; i++) if (KACT[i][0] === a) return KACT[i]; return null; }
	function kKeys(a) { var c = kCustom[a]; return c && c.k ? c.k.slice() : kDef(a)[3].slice(); }
	function kAmt(a) { var c = kCustom[a], d = kDef(a)[4]; return c && c.n > 0 ? c.n : d; }
	function kTidy(a) { var c = kCustom[a]; if (!c) return; var d = kDef(a); if (c.k && c.k.join('|') === d[3].join('|')) delete c.k; if (c.n !== undefined && (!(c.n > 0) || c.n === d[4])) delete c.n; if (!Object.keys(c).length) delete kCustom[a]; }
	function kSetKeys(a, list) { kCustom[a] = kCustom[a] || {}; kCustom[a].k = list; kTidy(a); }
	function kMap() { var m = {}; KACT.forEach(function (d) { kKeys(d[0]).forEach(function (k) { m[k] = d[0]; }); }); return m; }
	function kName(e) { var k = e.key; if (k === ' ' || k === 'Spacebar') return 'Space'; if (/^[a-z]$/i.test(k)) return (e.shiftKey ? 'Shift+' : '') + k.toUpperCase(); return k; }
	function kLabel(k) { return k === 'Space' ? 'Space' : k.replace('Shift+', 'Shift + '); }
	function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
	var KRUN = {
		play: function (e) { if (e.repeat) return; $('gy-play').click(); },
		restart: function () { $('gy-restart').click(); flash('↺ Start'); },
		back: function () { seekBy(-kAmt('back')); }, fwd: function () { seekBy(kAmt('fwd')); },
		slower: function () { setSpeed(speed - kAmt('slower')); }, faster: function () { setSpeed(speed + kAmt('faster')); },
		reset: function () { toggleSpeed(kAmt('reset')); }, pref: function () { toggleSpeed(kAmt('pref')); },
		mark: function () { mark = cur; showMark(); flash('Marker at ' + tm(cur, 1)); },
		jump: function () { if (mark === null) { flash('No marker yet (M sets one)'); return; } cur = Math.min(mark, rows.length ? rows[rows.length - 1].t : 0); drawAll(); flash('» marker ' + tm(cur, 1)); },
		ctl: function () { $('gy-tgc').click(); },
		tv: function () { var o = ['right', 'left', 'below', 'off'], s2 = $('gy-tv'); s2.value = o[(o.indexOf(s2.value) + 1) % 4]; s2.dispatchEvent(new Event('change')); flash('View from above: ' + s2.options[s2.selectedIndex].text); },
		fill: function () { clickPanel(0); }, fs: function () { clickPanel(1); },
		keys: function () { openKeys(); }
	};
	function clickPanel(n) { var bs = $('gy-simbar').querySelectorAll('.mes-pbtn'); if (bs[n]) bs[n].click(); }
	/* keys work while the simulator is on screen (or fills the window), never while typing in a box */
	var simVis = 0;
	if (window.IntersectionObserver) new IntersectionObserver(function (en) { simVis = en[0].intersectionRatio; }, { threshold: [0, 0.2, 0.4, 0.6] }).observe($('gy-sim'));
	document.addEventListener('keydown', function (e) {
		if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
		var t = e.target, tn = (t && t.tagName) || '';
		if (/^(INPUT|TEXTAREA|SELECT)$/.test(tn) || (t && t.isContentEditable)) return;
		if (!pop.hidden && !$('gy-pop').classList.contains('gy-pop--keys')) return;
		var sim = $('gy-sim'), full = sim.classList.contains('mes-pfill') || document.fullscreenElement === sim;
		if (!full && simVis < 0.2 && !sim.contains(document.activeElement)) return;
		if (!$('gy-pop').hidden) { if (kName(e) !== '?' && kMap()[kName(e)] !== 'keys') return; }
		var n = kName(e), m = kMap(), plain = /^Shift\+/.test(n) ? n.slice(6) : null, a = m[n] || (plain && m[plain]);
		if (!a) return;
		if (t && t.tagName === 'BUTTON' && (n === 'Space') && sim.contains(t) && t.id !== 'gy-play') return; /* Space on a focused button presses it */
		e.preventDefault(); KRUN[a](e);
	});
	function openKeys() {
		var wait = null, note = '';
		function row(d) {
			var a = d[0], ks = kKeys(a), chg = !!kCustom[a];
			return '<div class="gy-krow' + (chg ? ' is-chg' : '') + '" data-a="' + a + '"><span class="gy-kname">' + esc(d[1]) + '</span><span class="gy-kkeys">' +
				ks.map(function (k, i) { var w = wait && wait.a === a && wait.i === i; return '<span class="gy-kchip' + (w ? ' is-wait' : '') + '"><button type="button" class="gy-kset" data-i="' + i + '" title="Click, then press the new key">' + (w ? 'Press a key…' : '<kbd>' + esc(kLabel(k)) + '</kbd>') + '</button><button type="button" class="gy-kdel" data-i="' + i + '" aria-label="Remove ' + esc(kLabel(k)) + '">&times;</button></span>'; }).join('') +
				(wait && wait.a === a && wait.i === -1 ? '<span class="gy-kchip is-wait"><button type="button" class="gy-kset">Press a key…</button></span>' : '') +
				'<button type="button" class="gy-kadd" title="Add another key for this">+ key</button></span>' +
				(d[4] !== undefined ? '<label class="gy-kamt">' + (a === 'back' || a === 'fwd' ? 'seconds' : a === 'slower' || a === 'faster' ? 'by' : 'speed') + ' <input type="text" inputmode="decimal" value="' + kAmt(a) + '" data-a="' + a + '" aria-label="Amount for ' + esc(d[1]) + '"></label>' : '<span class="gy-kamt"></span>') +
				'<button type="button" class="gy-krst" title="Back to ' + esc(d[3].map(kLabel).join(' or ') + (d[4] !== undefined ? ', ' + d[4] : '')) + '"' + (chg ? '' : ' hidden') + '>&#8634;</button></div>';
		}
		function paint() {
			var h = '', grp = '';
			KACT.forEach(function (d) { if (d[2] !== grp) { grp = d[2]; h += '<h4>' + esc(grp) + '</h4>'; } h += row(d); });
			$('gy-klist').innerHTML = h; $('gy-knote').textContent = note; $('gy-knote').hidden = !note; $('gy-kreset').disabled = !Object.keys(kCustom).length;
			var w = $('gy-klist').querySelector('.is-wait .gy-kset'); if (w) w.focus();
		}
		$('gy-poph').textContent = 'Keyboard shortcuts';
		$('gy-popb').innerHTML = '<p>The same setup as the MES Video Speed Controller. Keys work while the simulator is on screen. Click a key, then press the new one; <b>+ key</b> adds a second key, &times; removes one. Change the amounts in the boxes.</p><p class="gy-knote" id="gy-knote" role="status" hidden></p><div class="gy-klist" id="gy-klist"></div><p class="gy-kfoot"><button type="button" class="gy-btn" id="gy-kreset">Back to MES\'s setup</button> <button type="button" class="gy-btn gy-btn--pri" id="gy-kdone">Done</button></p>';
		lastFocus = document.activeElement; $('gy-pop').classList.add('gy-pop--keys'); $('gy-pop').hidden = false;
		function onKey(e) {
			if ($('gy-pop').hidden) { window.removeEventListener('keydown', onKey, true); return; }
			if (!wait) return;
			e.preventDefault(); e.stopImmediatePropagation();
			if (e.key === 'Escape') { wait = null; note = ''; paint(); return; }
			if (e.ctrlKey || e.metaKey || e.altKey) { note = 'Ctrl, Cmd and Alt are not used here: press a key on its own (Shift is fine).'; paint(); return; }
			if (/^(Shift|Control|Alt|Meta|CapsLock)$/.test(e.key)) return;
			if (/^(Tab|Enter|Escape|Arrow.*)$/.test(e.key)) { note = kLabel(e.key) + ' is kept for moving around the page. Pick another key.'; paint(); return; }
			var n = kName(e), a = wait.a, list = kKeys(a), other = kMap()[n]; note = '';
			if (other && other !== a) { kSetKeys(other, kKeys(other).filter(function (k) { return k !== n; })); note = kLabel(n) + ' was on “' + kDef(other)[1] + '”; that one has ' + (kKeys(other).length ? 'only ' + kKeys(other).map(kLabel).join(' or ') : 'no key') + ' now.'; }
			var old = wait.i >= 0 ? list[wait.i] : null; list = list.filter(function (k) { return k !== n; });
			if (old !== null) { var at = list.indexOf(old); if (at >= 0) list[at] = n; else list.push(n); } else list.push(n);
			kSetKeys(a, list); kSave(); wait = null; paint();
		}
		window.addEventListener('keydown', onKey, true);
		$('gy-klist').addEventListener('click', function (e) {
			var r = e.target.closest('.gy-krow'), b = e.target.closest('button'); if (!r || !b) return; var a = r.getAttribute('data-a');
			if (b.classList.contains('gy-kset')) { var i = b.hasAttribute('data-i') ? +b.getAttribute('data-i') : -1; wait = wait && wait.a === a && wait.i === i ? null : { a: a, i: i }; }
			else if (b.classList.contains('gy-kadd')) wait = { a: a, i: -1 };
			else if (b.classList.contains('gy-kdel')) { var l = kKeys(a); l.splice(+b.getAttribute('data-i'), 1); kSetKeys(a, l); kSave(); wait = null; note = l.length ? '' : '“' + kDef(a)[1] + '” has no key now.'; }
			else if (b.classList.contains('gy-krst')) { delete kCustom[a]; var m = kMap(); kDef(a)[3].forEach(function (k) { var o = m[k]; if (o && o !== a) kSetKeys(o, kKeys(o).filter(function (x) { return x !== k; })); }); kSave(); wait = null; note = ''; }
			paint();
		});
		$('gy-klist').addEventListener('change', function (e) { var inp = e.target.closest('input[data-a]'); if (!inp) return; var a = inp.getAttribute('data-a'), v = readNum(inp.value); kCustom[a] = kCustom[a] || {}; kCustom[a].n = v > 0 ? v : undefined; kTidy(a); kSave(); paint(); });
		$('gy-klist').addEventListener('keydown', function (e) { if (e.target.tagName === 'INPUT') e.stopPropagation(); });
		$('gy-kreset').onclick = function () { kCustom = {}; kSave(); wait = null; note = 'Every key is back to MES\'s setup.'; paint(); };
		$('gy-kdone').onclick = function () { closeProof(); };
		paint(); $('gy-popx').focus();
	}
	$('gy-keys').addEventListener('click', openKeys);
	$('gy-scrub').addEventListener('input', function () { if (!rows.length) return; cur = rows[rows.length - 1].t * this.value / 1000; drawAll(); });
	(function () {
		/* drag = turn the view; right-drag, middle-drag, Shift-drag or two fingers = move it; wheel / pinch = zoom (towards the pointer); double-click = back to normal */
		var cv = $('gy-3d'), pts = {}, last = null, pinch = 0, mid = null, pan = false;
		cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });
		cv.addEventListener('pointerdown', function (e) { cv.setPointerCapture(e.pointerId); pts[e.pointerId] = [e.clientX, e.clientY]; last = [e.clientX, e.clientY]; pan = e.button === 1 || e.button === 2 || e.shiftKey; cv.style.cursor = pan ? 'move' : 'grabbing'; if (e.button === 1) e.preventDefault(); });
		cv.addEventListener('pointermove', function (e) {
			if (!pts[e.pointerId]) return; pts[e.pointerId] = [e.clientX, e.clientY];
			var ids = Object.keys(pts);
			if (ids.length === 2) {
				var a = pts[ids[0]], b = pts[ids[1]], d = Math.hypot(a[0] - b[0], a[1] - b[1]), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
				if (pinch) zoomAt(d / pinch, m[0], m[1]);
				if (mid) { cam.px += m[0] - mid[0]; cam.py += m[1] - mid[1]; }
				pinch = d; mid = m; last = null;
			} else if (last) {
				var dx = e.clientX - last[0], dy = e.clientY - last[1];
				if (pan) { cam.px += dx; cam.py += dy; }
				else { cam.yaw -= dx * 0.008; cam.pitch = Math.max(0.05, Math.min(1.5, cam.pitch + dy * 0.006)); }
				last = [e.clientX, e.clientY];
			}
			dirty = true;
		});
		function up(e) { delete pts[e.pointerId]; pinch = 0; mid = null; last = null; cv.style.cursor = ''; var ids = Object.keys(pts); if (ids.length === 1) last = pts[ids[0]].slice(); }
		cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
		/* zoom about a screen point: the point under the pointer stays put */
		function zoomAt(k, x, y) {
			var nz = Math.max(0.2, Math.min(12, cam.zoom * k)); k = nz / cam.zoom; if (k === 1) return;
			var r = cv.getBoundingClientRect(), ox = x - r.left - r.width / 2 - cam.px, oy = y - r.top - r.height / 2 - cam.py - OVY;
			cam.px -= ox * (k - 1); cam.py -= oy * (k - 1); cam.zoom = nz; dirty = true;
		}
		cv.addEventListener('wheel', function (e) { e.preventDefault(); zoomAt(Math.exp(-e.deltaY * 0.0012), e.clientX, e.clientY); }, { passive: false });
		cv.addEventListener('dblclick', function () { cam = Object.assign({}, CAM0); dirty = true; flash('View reset'); });
	})();
	/* the view from above: drag to move, wheel / pinch to zoom, double-click = back to normal */
	var TV = { z: 1, px: 0, py: 0 };
	(function () {
		var cv = $('gy-top'), pts = {}, last = null, pinch = 0;
		cv.style.touchAction = 'none'; cv.style.cursor = 'grab';
		function zoomAt(k, x, y) { var nz = Math.max(0.3, Math.min(30, TV.z * k)); k = nz / TV.z; var r = cv.getBoundingClientRect(), ox = x - r.left - r.width / 2 - TV.px, oy = y - r.top - r.height / 2 - TV.py; TV.px -= ox * (k - 1); TV.py -= oy * (k - 1); TV.z = nz; dirty = true; }
		cv.addEventListener('pointerdown', function (e) { cv.setPointerCapture(e.pointerId); pts[e.pointerId] = [e.clientX, e.clientY]; last = [e.clientX, e.clientY]; });
		cv.addEventListener('pointermove', function (e) {
			if (!pts[e.pointerId]) return; pts[e.pointerId] = [e.clientX, e.clientY]; var ids = Object.keys(pts);
			if (ids.length === 2) { var a = pts[ids[0]], b = pts[ids[1]], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) zoomAt(d / pinch, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); pinch = d; last = null; }
			else if (last) { TV.px += e.clientX - last[0]; TV.py += e.clientY - last[1]; last = [e.clientX, e.clientY]; }
			dirty = true;
		});
		function up(e) { delete pts[e.pointerId]; pinch = 0; last = null; }
		cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
		cv.addEventListener('wheel', function (e) { e.preventDefault(); zoomAt(Math.exp(-e.deltaY * 0.0012), e.clientX, e.clientY); }, { passive: false });
		cv.addEventListener('dblclick', function () { TV.z = 1; TV.px = TV.py = 0; dirty = true; });
	})();

	/* text size of everything in the simulator box (also in Fill window / full screen), saved */
	var FS = 1;
	(function () {
		try { FS = +localStorage.getItem('mes-gyroscope:fs') || 1; } catch (e) { /* */ }
		function apply() {
			FS = Math.round(Math.max(0.8, Math.min(2.2, FS)) * 10) / 10;
			$('gy-sim').style.setProperty('--gy-fs', FS); $('gy-fsr').textContent = Math.round(FS * 100) + '%';
			try { localStorage.setItem('mes-gyroscope:fs', String(FS)); } catch (e) { /* */ }
			dirty = true;
		}
		$('gy-fsm').addEventListener('click', function () { FS -= 0.1; apply(); });
		$('gy-fsp').addEventListener('click', function () { FS += 0.1; apply(); });
		$('gy-fsr').addEventListener('click', function () { FS = 1; apply(); });
		apply();
	})();

	/* layout of the simulator box (saved in mes-gyroscope:view):
	   l = top | side | over; c = controls hidden; n = laws + answers hidden; up = laws + answers 'under' the picture or in the side 'panel';
	   tv = view from above right | left | below | off; spr / spb = share of the 3D view (side by side / stacked); ph = share of the side panel for the controls;
	   sw = side panel width (px); sr = side panel on the right */
	(function () {
		var sim = $('gy-sim'), grid = $('gy-simgrid'), head = $('gy-head'), uses = sim.querySelector('.gy-uses'), pg = $('gy-pgrip'), st = {};
		try { st = JSON.parse(localStorage.getItem('mes-gyroscope:view') || '{}') || {}; } catch (e) { /* */ }
		var side = document.createElement('div'); side.className = 'gy-side'; side.id = 'gy-side';
		var swg = document.createElement('div'); swg.className = 'gy-swgrip'; swg.id = 'gy-swgrip'; swg.tabIndex = 0; swg.setAttribute('role', 'separator'); swg.setAttribute('aria-orientation', 'vertical'); swg.setAttribute('aria-label', 'Drag to make the side panel wider or narrower'); swg.title = 'Drag to make the side panel wider or narrower · double-click: back to normal';
		function save() { try { localStorage.setItem('mes-gyroscope:view', JSON.stringify(st)); } catch (e) { /* */ } }
		var up = '<svg viewBox="0 0 12 8" aria-hidden="true"><path d="M1.5 6.5L6 2l4.5 4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>', dn = up.replace('M1.5 6.5L6 2l4.5 4.5', 'M1.5 1.5L6 6l4.5-4.5');
		function eff() { var tv = st.tv || 'right'; return (tv === 'right' || tv === 'left') && grid.clientWidth && grid.clientWidth < 560 ? 'below' : tv; }
		function apply() {
			/* filled on a phone held sideways: there is no room above the picture, so the controls go beside it (the saved layout stays) */
			var low = sim.classList.contains('mes-pfill') && innerHeight < 520 && innerWidth > innerHeight;
			var l = low ? 'side' : st.l || 'top', isSide = l === 'side', where = st.n ? 'off' : (low ? 'panel' : st.up || (isSide ? 'panel' : 'under'));
			if (!isSide && where === 'panel') where = 'under';
			sim.classList.toggle('gy-lay-side', isSide); sim.classList.toggle('gy-lay-over', l === 'over');
			sim.classList.toggle('gy-noctl', !!st.c); sim.classList.toggle('gy-nonum', where === 'off'); sim.classList.toggle('gy-up-panel', where === 'panel'); sim.classList.toggle('gy-side-r', isSide && !!st.sr);
			/* move the parts: the side panel holds the controls (and the laws + answers when they go there) */
			if (isSide) {
				if (side.parentNode !== sim) sim.insertBefore(side, sim.firstChild);
				side.appendChild(head);
				head.insertBefore($('gy-tgc'), $('gy-simctl'));   // its show / hide button stays reachable: a panel with everything hidden would be blank
				if (where === 'panel') { side.appendChild(pg); side.appendChild(uses); } else { sim.appendChild(pg); sim.appendChild(uses); }
				if (swg.parentNode !== sim) sim.insertBefore(swg, side.nextSibling);
			} else {
				sim.insertBefore(head, sim.firstChild); sim.insertBefore($('gy-tgc'), grid);
				if (side.parentNode) side.parentNode.removeChild(side);
				if (swg.parentNode) swg.parentNode.removeChild(swg);
				sim.appendChild(pg); sim.appendChild(uses);
			}
			sim.style.setProperty('--gy-sw', (low ? Math.min(st.sw || 250, Math.round(innerWidth * 0.4)) : st.sw || 340) + 'px');
			sim.style.setProperty('--gy-ph', Math.round((st.ph || 0.55) * 100) + '%');
			var tv = eff(); ['right', 'left', 'below', 'off'].forEach(function (k) { sim.classList.toggle('gy-tv-' + k, tv === k); });
			var a = tv === 'below' ? (st.spb || 0.6) : (st.spr || 0.66); grid.style.setProperty('--gy-a', a + 'fr'); grid.style.setProperty('--gy-b', (1 - a) + 'fr');
			$('gy-lay').value = l; $('gy-tv').value = st.tv || 'right';
			var us = $('gy-up'); us.value = where; us.querySelector('[value=panel]').disabled = !isSide; us.querySelector('[value=panel]').textContent = isSide ? 'In the side panel' : 'In the side panel (side layout)';
			$('gy-sflip').hidden = !isSide; $('gy-sflip').title = st.sr ? 'Put the side panel on the left' : 'Put the side panel on the right';
			$('gy-tgc').setAttribute('aria-pressed', String(!st.c)); $('gy-tgn').setAttribute('aria-pressed', String(where !== 'off'));
			$('gy-tgc').innerHTML = st.c ? dn : up; $('gy-tgn').innerHTML = where === 'off' ? up : dn;
			$('gy-tgc').title = $('gy-tgc').ariaLabel = st.c ? 'Show the controls' : 'Hide the controls';
			$('gy-tgn').title = $('gy-tgn').ariaLabel = where === 'off' ? 'Show the laws and answers' : 'Hide the laws and answers';
			sizeSide(); save(); dirty = true; setTimeout(function () { sizeSide(); dirty = true; }, 80);
		}
		/* the side panel is as tall as the picture (scrolls inside) */
		function sizeSide() { if (side.parentNode && !sim.classList.contains('mes-pfill')) side.style.height = Math.max(260, grid.offsetHeight) + 'px'; else side.style.height = ''; }
		if (window.ResizeObserver) new ResizeObserver(function () { sizeSide(); var e = eff(); if (!sim.classList.contains('gy-tv-' + e)) setTimeout(apply, 0); dirty = true; }).observe(grid);
		$('gy-tgc').addEventListener('click', function () { st.c = !st.c; apply(); });
		$('gy-tgn').addEventListener('click', function () { st.n = !(st.n || sim.classList.contains('gy-nonum')) ; if (!st.n && st.up === 'off') st.up = ''; apply(); });
		window.addEventListener('gy-layout', apply);
		$('gy-lay').addEventListener('change', function () { st.l = this.value; apply(); });
		$('gy-tv').addEventListener('change', function () { st.tv = this.value; apply(); });
		$('gy-up').addEventListener('change', function () { if (this.value === 'off') st.n = true; else { st.n = false; st.up = this.value; } apply(); });
		$('gy-sflip').addEventListener('click', function () { st.sr = !st.sr; apply(); });
		/* drag helper for the three grips */
		function grip(el, axis, get, set, reset) {
			var id = null, p0 = 0, v0 = 0;
			el.addEventListener('pointerdown', function (e) { if (e.button) return; e.preventDefault(); id = e.pointerId; p0 = axis === 'x' ? e.clientX : e.clientY; v0 = get(); try { el.setPointerCapture(id); } catch (x) { /* */ } el.classList.add('is-drag'); });
			el.addEventListener('pointermove', function (e) { if (e.pointerId !== id) return; set(v0, (axis === 'x' ? e.clientX : e.clientY) - p0); apply(); });
			function end(e) { if (e.pointerId !== id) return; id = null; el.classList.remove('is-drag'); }
			el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
			el.addEventListener('dblclick', function () { reset(); apply(); });
			el.addEventListener('keydown', function (e) { var k = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key]; if (e.key === 'Home' || e.key === 'Enter') { reset(); apply(); e.preventDefault(); return; } if (!k) return; e.preventDefault(); set(get(), k * (e.shiftKey ? 80 : 20)); apply(); });
		}
		function frac(v) { return Math.max(0.15, Math.min(0.85, v)); }
		grip($('gy-split'), 'x', function () { return eff() === 'below' ? (st.spb || 0.6) : (st.spr || 0.66); }, function (v0, d) {
			var tv = eff(), size = tv === 'below' ? grid.clientHeight : grid.clientWidth; if (!size) return;
			if (tv === 'below') st.spb = frac(v0 + d / size); else st.spr = frac(v0 + (tv === 'left' ? -d : d) / size);
		}, function () { delete st.spb; delete st.spr; });
		/* the split grip moves along x side by side, along y when stacked */
		$('gy-split').addEventListener('pointerdown', function (e) { if (eff() === 'below') { e.stopImmediatePropagation(); belowDrag(e); } }, true);
		function belowDrag(e) {
			var el = $('gy-split'), id = e.pointerId, y0 = e.clientY, v0 = st.spb || 0.6; e.preventDefault(); try { el.setPointerCapture(id); } catch (x) { /* */ } el.classList.add('is-drag');
			function mv(ev) { if (ev.pointerId !== id) return; st.spb = frac(v0 + (ev.clientY - y0) / Math.max(1, grid.clientHeight)); apply(); }
			function end(ev) { if (ev.pointerId !== id) return; el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', end); el.removeEventListener('pointercancel', end); el.classList.remove('is-drag'); }
			el.addEventListener('pointermove', mv); el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
		}
		grip(pg, 'y', function () { return st.ph || 0.55; }, function (v0, d) { var h = side.clientHeight || 1; st.ph = frac(v0 + d / h); }, function () { delete st.ph; });
		grip(swg, 'x', function () { return st.sw || 340; }, function (v0, d) { var max = Math.max(260, sim.clientWidth - 320); st.sw = Math.round(Math.max(220, Math.min(max, v0 + (st.sr ? -d : d)))); }, function () { delete st.sw; });
		/* over the picture: the panel fades when the mouse is still; the picture moves down so the top is not under the panel */
		var fadeT = 0;
		function overOff() {
			if (!sim.classList.contains('gy-lay-over') || sim.classList.contains('gy-noctl') || sim.classList.contains('gy-faded')) return 0;
			var cv = $('gy-3d').getBoundingClientRect(), hb = head.getBoundingClientRect();
			return Math.max(0, Math.min(cv.height * 0.4, hb.bottom - cv.top)) / 2;
		}
		function wake() { sim.classList.remove('gy-faded'); OVY = overOff(); dirty = true; clearTimeout(fadeT); fadeT = setTimeout(function () { if (sim.classList.contains('gy-lay-over') && !sim.querySelector('.gy-head:hover, .gy-head :focus')) { sim.classList.add('gy-faded'); OVY = 0; dirty = true; } }, 2500); }
		sim.addEventListener('pointermove', function (e) { if (!e.buttons) wake(); }); sim.addEventListener('focusin', wake);
		var oldApply = apply; apply = function () { oldApply(); OVY = overOff(); };
		apply(); wake();
		window.MESGyroView = { st: st, apply: function () { apply(); } };
	})();

	/* ---------------- wiring ---------------- */
	var chTimer = 0;
	function statics() { updateText(); quickOmega(); riseVals(); balldiag(); diagram(); fbd(); ldiag(); cmdiag();  proofFigs(); root.querySelectorAll('svg').forEach(applyLabels); }
	function changed() {
		syncFields();
		try { localStorage.setItem(KEY, JSON.stringify(U)); } catch (e) { /* */ }
		statics(); lastSliding = null;
		setPlay(false); /* a change resets the run to the start and pauses it; Play glows until pressed */
		clearTimeout(chTimer); chTimer = setTimeout(function () { setPlay(false); startRun(); $('gy-play').classList.add('gy-wait'); }, 250);
	}
	$('gy-tryrise').addEventListener('click', function () { U.tipr = 3; U.surf = 'wood'; U.mu = 0.4; U.rpm = 2500; U.tilt = 45; U.start = 'auto'; changed(); var s = $('gy-sim'); if (s) s.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
	$('gy-reset').addEventListener('click', function () { U = Object.assign({}, G.DEF); changed(); });
	/* seconds / minutes for 'spin stops after' */
	function stopUnits() {
		var mn = U.stopU === 'min';
		root.querySelectorAll('.gy-tu').forEach(function (b) { b.textContent = mn ? 'use s' : 'use min'; b.setAttribute('aria-label', mn ? 'Switch to seconds' : 'Switch to minutes'); var box = b.previousElementSibling, inp = box && box.querySelector('input'), sp = box && box.querySelector('span'); if (inp) { inp.setAttribute('step', mn ? '0.5' : '1'); inp.setAttribute('min', mn ? '0.1' : '5'); inp.setAttribute('max', mn ? '60' : '3600'); } if (sp && !sp.classList.contains('ns-st')) sp.textContent = mn ? 'min' : 's'; });
	}
	root.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('.gy-tu'); if (!b) return; e.preventDefault(); U.stopU = U.stopU === 'min' ? 's' : 'min'; syncFields(); try { localStorage.setItem(KEY, JSON.stringify(U)); } catch (x) { /* */ } });
	root.addEventListener('focusout', function (e) { if (e.target.matches && e.target.matches('.gy-sfx > input')) setTimeout(syncFields, 0); });
	root.addEventListener('input', function (e) { if (e.target.matches && e.target.matches('.gy-sfx > input')) fitBox(e.target); });
	buildFields(); buildQuick(); syncFields(); statics(); addFigButtons();
	requestAnimationFrame(function () { startRun(); requestAnimationFrame(frame); });
	if (window.ResizeObserver) { var ro = new ResizeObserver(function () { dirty = true; }); ro.observe(root); }
	if (window.MESPanel) MESPanel.add($('gy-sim'), { bar: $('gy-simbar'), onChange: function () { window.dispatchEvent(new Event('gy-layout')); setTimeout(function () { dirty = true; }, 60); } });
	window.MESGyroDebug = { U: U, P: function () { return P; }, rows: function () { return rows; }, run: function () { return run; }, seek: function (t) { cur = t; drawAll(); }, finish: function () { run.all(); drawAll(); }, proof: openProof };
})();
