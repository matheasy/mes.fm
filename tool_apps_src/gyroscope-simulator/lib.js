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
