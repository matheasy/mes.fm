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
   Model choices (not taken from a paper): spin friction torque = -(tau0 * sat(w3) + b w3) along the axis, precession friction torque = -kp * (w - w3 e3), a drag on the motion of the axis (slows precession and nutation, never the spin). */
(function (root) {
	'use strict';
	var G = {};
	var PI = Math.PI, D2R = PI / 180;
	G.D2R = D2R;

	/* Defaults in page units */
	G.DEF = { m: 50, D: 50, t: 6, h: 25, rpm: 1500, tilt: 20, start: 'steady', tip: 'glass', mu: 0.15, ts: 0.03, air: 0.1, kp: 2, g: 9.81, T: 180 };

	/* page units -> SI */
	G.si = function (u) {
		var p = {};
		p.m = u.m / 1000; p.R = u.D / 2000; p.t = u.t / 1000; p.l = u.h / 1000;
		p.w3 = u.rpm * 2 * PI / 60; p.th = u.tilt * D2R; p.start = u.start; p.tip = u.tip;
		p.mu = u.mu; p.tau0 = u.ts / 1000; p.b = u.air * 1e-6; p.kp = u.kp * 1e-6; p.g = u.g; p.T = u.T || 180;
		var I = G.inertia(p.m, p.R, p.t, p.l); p.I3 = I.I3; p.I1c = I.I1c; p.I1 = I.I1;
		p.mgl = p.m * p.g * p.l;
		return p;
	};
	G.rpm = function (w) { return w * 60 / (2 * PI); };
	G.radps = function (rpm) { return rpm * 2 * PI / 60; };

	/* Moments of inertia of a uniform disc (radius R, thickness t) whose centre is l above the tip.
	   I3  = (1/2) m R^2                     about the symmetry axis
	   I1c = (1/4) m R^2 + (1/12) m t^2      about a diameter through the centre of mass
	   I1  = I1c + m l^2                     about a horizontal axis through the tip (parallel-axis theorem) */
	G.inertia = function (m, R, t, l) {
		var I3 = 0.5 * m * R * R, I1c = 0.25 * m * R * R + m * t * t / 12;
		return { I3: I3, I1c: I1c, I1: I1c + m * l * l };
	};

	/* Fast-top (gyroscopic) precession: Omega = m g l / (I3 w3) */
	G.fastOmega = function (p, w3) { return p.mgl / (p.I3 * (w3 === undefined ? p.w3 : w3)); };

	/* Steady precession, exact: I1e cos(th) W^2 - I3 w3 W + m g l = 0.
	   I1e = I1 (tip held) or I1c (tip free to slide on frictionless glass). Returns both roots; ok = false when the spin is too low. */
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
	/* "sleeping" (upright) top is stable when w3 > 2 sqrt(I1e m g l) / I3 */
	G.sleepSpin = function (I1e, I3, mgl) { return 2 * Math.sqrt(I1e * mgl) / I3; };
	/* fast top let go from rest at tilt th: nutation rate (rad/s), how far it dips (rad, peak to peak) */
	G.nutation = function (I1e, I3, w3, mgl, th) {
		var L = I3 * w3;
		return { rate: L / I1e, dip: 2 * I1e * mgl * Math.sin(th) / (L * L), avgOmega: mgl / L };
	};
	/* friction needed to keep the tip from sliding in steady precession: mu >= W^2 l sin(th) / g */
	G.muHold = function (W, l, th, g) { return W * W * l * Math.sin(th) / g; };
	/* tilt at which the disc rim touches the glass: tan(th) = (l - t/2) / R */
	G.fallTilt = function (p) { return Math.atan2(Math.max(1e-6, p.l - p.t / 2), p.R); };

	/* Spin decay with spin friction tau = tau0 + b w (both slow the spin):
	   I3 dw/dt = -(tau0 + b w)   =>   w(t) = (w0 + tau0/b) e^(-b t / I3) - tau0/b,   stops at t* = (I3/b) ln(1 + b w0 / tau0)
	   b = 0:  w(t) = w0 - tau0 t / I3,  t* = I3 w0 / tau0 */
	G.spinAt = function (w0, tau0, b, I3, t) {
		var w;
		if (b < 1e-15) w = w0 - tau0 * t / I3;
		else w = (w0 + tau0 / b) * Math.exp(-b * t / I3) - tau0 / b;
		return Math.max(0, w);
	};
	G.stopTime = function (w0, tau0, b, I3) {
		if (b < 1e-15) return tau0 > 0 ? I3 * w0 / tau0 : Infinity;
		if (tau0 <= 0) return Infinity;
		return (I3 / b) * Math.log(1 + b * w0 / tau0);
	};
	/* Tilt growth (fast-top picture): d th/dt = kp m g l sin(th) / (I3 w3)^2.
	   Without the fast-top shortcut (top assumed to stay in steady slow precession while it slowly sinks), from the vertical angular momentum
	   Lz = I3 w3 cos(th) + I1e W sin^2(th) and dLz/dt = -tau_s cos(th) - kp W sin^2(th):
	     d th/dt = sin^2(th) (kp W + I1e (dW/dw3) dw3/dt) / (I3 w3 sin(th) - I1e d(W sin^2 th)/d th),   W = slow root of 1d.
	   Returns NaN when no steady precession exists any more (spin below the minimum for that tilt). */
	G.tiltRate = function (p, I1e, th, w3, wdot) {
		var Wf = function (t, w) { var r = G.steady(I1e, p.I3, w, p.mgl, t); return r.ok ? r.slow : NaN; };
		var W = Wf(th, w3); if (!isFinite(W)) return NaN;
		var h = 1e-5, hw = 1e-4 * w3;
		var dWs = (Wf(th + h, w3) * Math.pow(Math.sin(th + h), 2) - Wf(th - h, w3) * Math.pow(Math.sin(th - h), 2)) / (2 * h);
		var dWw = (Wf(th, w3 + hw) - Wf(th, w3 - hw)) / (2 * hw);
		var den = p.I3 * w3 * Math.sin(th) - I1e * dWs;
		if (!isFinite(dWs) || !isFinite(dWw) || den <= 0) return NaN;
		var s2 = Math.sin(th) * Math.sin(th);
		return s2 * (p.kp * W + I1e * dWw * wdot) / den;
	};
	/* Curves for the charts: spin (exact closed form), precession and tilt, both the fast-top way (W = m g l / (I3 w3)) and
	   the exact-steady way (W = slow root, tilt from tiltRate). I1e: I1 (tip held / glass with friction) or I1c (frictionless glass). */
	G.decayCurves = function (p, Tend, I1e, n) {
		n = n || 600; I1e = I1e || p.I1;
		var tStop = G.stopTime(p.w3, p.tau0, p.b, p.I3), T = Math.min(Tend, isFinite(tStop) ? tStop : Tend), dt = T / n, ft = G.fallTilt(p);
		var out = { t: [], w: [], W: [], th: [], te: [], We: [], the: [], fall: NaN, fallE: NaN };
		var k = Math.tan(p.th / 2), acc = 0, prev = null, thE = p.th, liveE = true, liveF = true;
		for (var i = 0; i <= n; i++) {
			var t = i * dt, wi = G.spinAt(p.w3, p.tau0, p.b, p.I3, t);
			if (wi <= 1e-9) break;
			if (liveF) {
				var f = p.kp * p.mgl / Math.pow(p.I3 * wi, 2);
				if (prev !== null) acc += 0.5 * (prev + f) * dt;
				prev = f;
				var thi = 2 * Math.atan(k * Math.exp(acc));
				out.t.push(t); out.w.push(wi); out.W.push(G.fastOmega(p, wi)); out.th.push(Math.min(thi, ft));
				if (thi >= ft) { liveF = false; out.fall = t; }
			}
			if (liveE) {
				var We = G.steady(I1e, p.I3, wi, p.mgl, thE);
				if (!We.ok || thE >= ft) { liveE = false; out.fallE = t; }
				else {
					out.te.push(t); out.We.push(We.slow); out.the.push(thE);
					/* midpoint step of the tilt equation, with small sub-steps */
					var sub = 8, hs = dt / sub;
					for (var j = 0; j < sub && liveE; j++) {
						var tt = t + j * hs, w1 = G.spinAt(p.w3, p.tau0, p.b, p.I3, tt), wd1 = -(p.tau0 + p.b * w1) / p.I3;
						var r1 = G.tiltRate(p, I1e, thE, w1, wd1);
						var w2 = G.spinAt(p.w3, p.tau0, p.b, p.I3, tt + hs / 2), wd2 = -(p.tau0 + p.b * w2) / p.I3;
						var r2 = G.tiltRate(p, I1e, thE + r1 * hs / 2, w2, wd2);
						if (!isFinite(r2)) { liveE = false; out.fallE = tt; break; }
						thE += r2 * hs;
					}
				}
			}
			if (!liveE && !liveF) break;
		}
		return out;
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
	/* state y = [x y z, vx vy vz, q0 q1 q2 q3, wx wy wz (body frame)]; x = centre of mass, tip at x - l e3 */
	G.initial = function (p) {
		var th = p.th, e3 = [Math.sin(th), 0, Math.cos(th)], W = 0, note = '', I1e = (p.tip === 'glass' && p.mu === 0) ? p.I1c : p.I1;
		if (p.start === 'steady') {
			var s = G.steady(I1e, p.I3, p.w3, p.mgl, th);
			if (s.ok) W = s.slow; else note = 'nosteady';
		}
		var q = qFromTilt(th, 0), R = qmat(q);
		var ww = [e3[0] * (p.w3 - W * Math.cos(th)), e3[1] * (p.w3 - W * Math.cos(th)), e3[2] * (p.w3 - W * Math.cos(th)) + W];
		var wb = mtv(R, ww), x = [p.l * e3[0], p.l * e3[1], p.l * e3[2]], v = [0, 0, 0];
		if (!(p.tip === 'glass' && p.mu === 0)) v = cross(ww, x); /* tip at rest: centre of mass goes round it */
		return { y: [x[0], x[1], x[2], v[0], v[1], v[2], q[0], q[1], q[2], q[3], wb[0], wb[1], wb[2]], W0: W, I1e: I1e, note: note };
	};

	var BW = 300; /* constraint stabilisation (Baumgarte), rad/s */
	var STICK_V = 0.002; /* m/s: a tip sliding slower than this may stick (if friction can hold it) */
	var DELTA_SPIN = 1.0; /* rad/s: below this the dry spin friction is smoothed */

	/* derivative of the state; info (optional) gets the contact force, slip speed, precession rate */
	G.deriv = function (p, y, info) {
		var q = [y[6], y[7], y[8], y[9]], qn = Math.hypot(q[0], q[1], q[2], q[3]);
		q = [q[0] / qn, q[1] / qn, q[2] / qn, q[3] / qn];
		var R = qmat(q), e3 = [R[2], R[5], R[8]], wb = [y[10], y[11], y[12]], ww = mv(R, wb);
		var s = [-p.l * e3[0], -p.l * e3[1], -p.l * e3[2]]; /* tip offset from centre of mass (world) */
		var v = [y[3], y[4], y[5]], tipV = [v[0] + ww[1] * s[2] - ww[2] * s[1], v[1] + ww[2] * s[0] - ww[0] * s[2], v[2] + ww[0] * s[1] - ww[1] * s[0]];
		var tipP = [y[0] + s[0], y[1] + s[1], y[2] + s[2]];
		var w3 = wb[2], c = e3[2], s2 = Math.max(1 - c * c, Math.pow(Math.sin(3 * D2R), 2));
		var phd = (ww[2] - w3 * c) / s2; /* precession rate d(phi)/dt */
		/* torques that do not depend on the contact force */
		var ts = p.tau0 * w3 / Math.sqrt(w3 * w3 + DELTA_SPIN * DELTA_SPIN) + p.b * w3;
		/* precession friction: a drag on the motion of the axis = -kp * (the part of w that moves the axis, w - w3 e3); no part along the axis */
		var wp = [ww[0] - w3 * e3[0], ww[1] - w3 * e3[1], ww[2] - w3 * e3[2]];
		var tq0 = [-ts * e3[0] - p.kp * wp[0], -ts * e3[1] - p.kp * wp[1], -ts * e3[2] - p.kp * wp[2]];
		var I = [p.I1c, p.I1c, p.I3];
		var Iw = [I[0] * wb[0], I[1] * wb[1], I[2] * wb[2]], gyro = cross(wb, Iw);
		function acc(C) { /* C = contact force at the tip (world) -> [v dot, alpha body, tip acceleration] */
			var vd = [C[0] / p.m, C[1] / p.m, C[2] / p.m - p.g];
			var tc = cross(s, C), tq = [tq0[0] + tc[0], tq0[1] + tc[1], tq0[2] + tc[2]], tb = mtv(R, tq);
			var ab = [(tb[0] - gyro[0]) / I[0], (tb[1] - gyro[1]) / I[1], (tb[2] - gyro[2]) / I[2]], aw = mv(R, ab);
			var a1 = cross(aw, s), a2 = cross(ww, cross(ww, s));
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
		var tz = -2 * BW * tipV[2] - BW * BW * tipP[2] - a0.pa[2], stick = false;
		if (p.tip === 'fixed') {
			C = solve3([-2 * BW * tipV[0] - BW * BW * tipP[0] - a0.pa[0], -2 * BW * tipV[1] - BW * BW * tipP[1] - a0.pa[1], tz]);
			Nraw = C[2]; stick = true;
		} else {
			/* stick: the tip does not slide if the friction needed is at most mu N (Coulomb). Otherwise it slides with friction mu N against the sliding. */
			if (p.mu > 0 && slip < STICK_V) {
				C = solve3([-2 * BW * tipV[0] - a0.pa[0], -2 * BW * tipV[1] - a0.pa[1], tz]);
				Nraw = C[2];
				if (Nraw > 0 && Math.hypot(C[0], C[1]) <= p.mu * Nraw) stick = true;
			}
			if (!stick) {
				var ux, uy;
				if (slip > 1e-9) { ux = tipV[0] / slip; uy = tipV[1] / slip; }
				else if (C) { var ch = Math.hypot(C[0], C[1]) || 1; ux = -C[0] / ch; uy = -C[1] / ch; }
				else { ux = 0; uy = 0; }
				var d = [-p.mu * ux, -p.mu * uy, 1]; /* contact force per newton of N */
				var den = M[0][2] * d[0] + M[1][2] * d[1] + M[2][2];
				Nraw = tz / den;
				var N = Math.max(0, Nraw);
				C = [d[0] * N, d[1] * N, N];
			}
		}
		var a = acc(C);
		var qd = qmul(q, [0, wb[0], wb[1], wb[2]]);
		if (info) { info.C = C; info.N = Nraw; info.slip = slip; info.stick = stick; info.phd = phd; info.w3 = w3; info.e3 = e3; info.tip = tipP; info.ww = ww; }
		return [v[0], v[1], v[2], a.vd[0], a.vd[1], a.vd[2], qd[0] / 2, qd[1] / 2, qd[2] / 2, qd[3] / 2, a.ab[0], a.ab[1], a.ab[2]];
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
		return 0.5 * p.m * (y[3] * y[3] + y[4] * y[4] + y[5] * y[5]) + 0.5 * (p.I1c * wb[0] * wb[0] + p.I1c * wb[1] * wb[1] + p.I3 * wb[2] * wb[2]) + p.m * p.g * y[2];
	};

	/* Runner: works the whole run out in slices (call next(ms) until done). Rows every rec seconds:
	   {t, th, ph, phd, w3, x, y, z (centre of mass), tx, ty (tip), slip, N, E, q} */
	G.runner = function (p, opt) {
		opt = opt || {};
		var dt = opt.dt || 2e-4, rec = opt.rec || 0.01, T = opt.T || p.T, ini = G.initial(p), y = ini.y, t = 0, rows = [], ft = G.fallTilt(p);
		var r = { rows: rows, done: false, end: '', W0: ini.W0, I1e: ini.I1e, note: ini.note, minN: Infinity, maxSlip: 0, fallTilt: ft };
		var nextRec = 0, unw = 0, lastPh = null;
		function record() {
			var info = {}; G.deriv(p, y, info);
			var e3 = info.e3, th = Math.acos(Math.max(-1, Math.min(1, e3[2]))), ph = Math.atan2(e3[1], e3[0]);
			if (lastPh !== null) { var dph = ph - lastPh; if (dph > PI) dph -= 2 * PI; if (dph < -PI) dph += 2 * PI; unw += dph; } else unw = ph;
			lastPh = ph;
			rows.push({ t: t, th: th, ph: unw, phd: info.phd, w3: info.w3, x: y[0], y: y[1], z: y[2], tx: info.tip[0], ty: info.tip[1], slip: info.slip, N: info.N, E: G.energy(p, y), q: [y[6], y[7], y[8], y[9]] });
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
						if (Math.abs(rows[rows.length - 1].w3) < 0.5 && th > 1.2 * p.th) { r.done = true; r.end = 'stopped'; return true; }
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

/* Gyroscope & Spinning Top, step 1 (2026-12-06 rework): parameters panel, live numbers for every formula, charts, and the simulator.
   All physics is in lib.js (MESGyro). */
(function () {
	'use strict';
	var G = window.MESGyro, root = document.getElementById('gy');
	if (!G || !root) return;
	var $ = function (id) { return document.getElementById(id); };
	var KEY = 'mes-gyroscope:v2', D2R = Math.PI / 180, R2D = 180 / Math.PI;
	var U = Object.assign({}, G.DEF);
	try { var sv = JSON.parse(localStorage.getItem(KEY) || 'null'); if (sv) Object.keys(G.DEF).forEach(function (k) { if (sv[k] !== undefined) U[k] = sv[k]; }); } catch (e) { /* */ }

	/* ---------------- parameter fields ---------------- */
	var FIELDS = [
		{ k: 'm', label: 'Mass', unit: 'g', min: 5, max: 500, step: 1, log: true, note: 'whole top' },
		{ k: 'D', label: 'Disc diameter', unit: 'mm', min: 10, max: 150, step: 1 },
		{ k: 't', label: 'Disc thickness', unit: 'mm', min: 1, max: 30, step: 0.5 },
		{ k: 'h', label: 'Height of disc centre above tip (l)', unit: 'mm', min: 5, max: 100, step: 1 },
		{ k: 'rpm', label: 'Spin at the start', unit: 'rpm', min: 100, max: 10000, step: 10, log: true },
		{ k: 'tilt', label: 'Tilt at the start', unit: '°', min: 1, max: 60, step: 0.5 },
		{ k: 'start', label: 'How it starts', seg: [['steady', 'Already precessing'], ['rest', 'Let go from rest']] },
		{ k: 'tip', label: 'The tip', seg: [['glass', 'On glass (can slide)'], ['fixed', 'Held in a dimple']] },
		{ k: 'mu', label: 'Glass friction μ', unit: '', min: 0, max: 1, step: 0.01, only: 'glass', note: 'estimate' },
		{ k: 'ts', label: 'Spin friction, steady part τ₀', unit: 'mN·m', min: 0, max: 0.5, step: 0.001, note: 'model' },
		{ k: 'air', label: 'Spin friction, speed part b', unit: 'µN·m·s', min: 0, max: 2, step: 0.01, note: 'model' },
		{ k: 'kp', label: 'Precession friction kₚ', unit: 'µN·m·s', min: 0, max: 100, step: 0.1, note: 'model' },
		{ k: 'g', label: 'Gravity g', unit: 'm/s²', min: 1, max: 25, step: 0.01 }
	];
	var inputs = {};
	function sliderPos(f, v) { return f.log ? Math.log(v / f.min) / Math.log(f.max / f.min) * 1000 : (v - f.min) / (f.max - f.min) * 1000; }
	function sliderVal(f, s) { var v = f.log ? f.min * Math.pow(f.max / f.min, s / 1000) : f.min + (f.max - f.min) * s / 1000; return Math.round(v / f.step) * f.step; }
	function buildFields() {
		var box = $('gy-fields'), html = '';
		FIELDS.forEach(function (f) {
			html += '<div class="gy-f" data-k="' + f.k + '"><div class="gy-fl"><span>' + f.label + '</span>' + (f.note ? '<small>' + f.note + '</small>' : '') + '</div>';
			if (f.seg) html += '<div class="gy-seg" role="group" aria-label="' + f.label + '">' + f.seg.map(function (o) { return '<button type="button" data-v="' + o[0] + '" aria-pressed="false">' + o[1] + '</button>'; }).join('') + '</div>';
			else html += '<div class="gy-frow"><input type="range" min="0" max="1000" step="1" aria-label="' + f.label + '"><input type="number" min="' + f.min + '" max="' + f.max + '" step="' + f.step + '" aria-label="' + f.label + ' (' + f.unit + ')"><span class="gy-u">' + f.unit + '</span></div>';
			html += '</div>';
		});
		box.innerHTML = html;
		FIELDS.forEach(function (f) {
			var el = box.querySelector('[data-k="' + f.k + '"]');
			if (f.seg) {
				el.querySelectorAll('button').forEach(function (b) { b.addEventListener('click', function () { U[f.k] = b.getAttribute('data-v'); changed(); }); });
				inputs[f.k] = { el: el };
			} else {
				var r = el.querySelector('input[type=range]'), n = el.querySelector('input[type=number]');
				r.addEventListener('input', function () { U[f.k] = sliderVal(f, +r.value); n.value = fmtIn(f, U[f.k]); changed(); });
				n.addEventListener('change', function () { var v = parseFloat(n.value); if (!isFinite(v)) return; U[f.k] = Math.min(f.max, Math.max(f.min, v)); changed(); });
				inputs[f.k] = { el: el, r: r, n: n };
			}
		});
	}
	function fmtIn(f, v) { var d = f.step < 0.01 ? 3 : f.step < 0.1 ? 2 : f.step < 1 ? 1 : 0; return (+v).toFixed(d); }
	function syncFields() {
		FIELDS.forEach(function (f) {
			var i = inputs[f.k];
			if (f.seg) i.el.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-v') === U[f.k])); });
			else { i.r.value = Math.round(sliderPos(f, U[f.k])); if (document.activeElement !== i.n) i.n.value = fmtIn(f, U[f.k]); }
			if (f.only) i.el.hidden = U.tip !== f.only;
		});
	}

	/* ---------------- number formatting ---------------- */
	function sig(v, n) { if (!isFinite(v)) return '–'; if (v === 0) return '0'; var a = Math.abs(v), d = Math.max(0, (n || 3) - 1 - Math.floor(Math.log10(a))); return v.toFixed(Math.min(d, 8)); }
	function e6(v) { return sig(v * 1e6, 3) + ' ×10⁻⁶'; }
	function V(label, val, note, warn) { return '<div class="gy-v' + (warn ? ' gy-v--warn' : '') + '">' + label + '<b>' + val + '</b>' + (note ? '<small>' + note + '</small>' : '') + '</div>'; }
	function rpmS(w) { return sig(G.rpm(w), 4) + ' rpm'; }
	function omegaS(W) { return isFinite(W) ? sig(W, 3) + ' rad/s' : '–'; }
	function turnS(W) { return isFinite(W) && W > 0 ? sig(W / (2 * Math.PI), 3) + ' turns/s · ' + sig(2 * Math.PI / W, 3) + ' s per turn' : ''; }

	var P, I1e, curves;
	function setVals(id, html) { var el = root.querySelector('[data-vals="' + id + '"]'); if (el) el.innerHTML = html; }

	function updateText() {
		P = G.si(U); I1e = (U.tip === 'glass' && U.mu === 0) ? P.I1c : P.I1;
		var th = P.th, w3 = P.w3, Wf = G.fastOmega(P), sH = G.steady(P.I1, P.I3, w3, P.mgl, th), sG = G.steady(P.I1c, P.I3, w3, P.mgl, th);
		setVals('inertia', V('Spin axis I₃', e6(P.I3) + ' kg·m²') + V('Across the disc I₁c', e6(P.I1c) + ' kg·m²') + V('About the tip I₁', e6(P.I1) + ' kg·m²', 'm l² = ' + e6(P.m * P.l * P.l)) + V('Spin ω₃', sig(w3, 4) + ' rad/s', U.rpm + ' rpm'));
		setVals('torque', V('m g l', sig(P.mgl * 1000, 3) + ' mN·m') + V('Gravity torque at start', sig(P.mgl * Math.sin(th) * 1000, 3) + ' mN·m', 'm g l sin θ, θ = ' + U.tilt + '°') + V('Spin angular momentum I₃ω₃', e6(P.I3 * w3) + ' kg·m²/s'));
		setVals('fast', V('Precession Ω ≈ m g l / (I₃ω₃)', omegaS(Wf), turnS(Wf)));
		var mH = G.minSpinSteady(P.I1, P.I3, P.mgl, th), mG = G.minSpinSteady(P.I1c, P.I3, P.mgl, th);
		setVals('exact', V('Slow root, tip held (I₁)', sH.ok ? omegaS(sH.slow) : 'none', sH.ok ? sig((sH.slow / Wf - 1) * 100, 2) + '% above the fast-top value' : 'spin too low for this tilt', !sH.ok) +
			V('Slow root, frictionless glass (I₁c)', sG.ok ? omegaS(sG.slow) : 'none', sG.ok ? sig((sG.slow / Wf - 1) * 100, 2) + '% above the fast-top value' : '', !sG.ok) +
			V('Fast root, tip held', sH.ok ? omegaS(sH.fast) : 'none', sH.ok ? turnS(sH.fast) : '') +
			V('Lowest spin for steady precession', rpmS(mH), 'tip held, at ' + U.tilt + '° (frictionless glass: ' + rpmS(mG) + ')', w3 < mH));
		var nu = G.nutation(I1e, P.I3, w3, P.mgl, th);
		setVals('nut', V('Nod size Δθ', sig(nu.dip * R2D, 3) + '°') + V('Nod rate', sig(nu.rate / (2 * Math.PI), 3) + ' per second', sig(nu.rate, 3) + ' rad/s') + V('Average precession', omegaS(nu.avgOmega)) + V('Using', U.tip === 'glass' && U.mu === 0 ? 'I₁c (frictionless glass)' : 'I₁ (tip stays put)'));
		var sl = G.sleepSpin(P.I1, P.I3, P.mgl), slG = G.sleepSpin(P.I1c, P.I3, P.mgl);
		setVals('sleep', V('Sleeping spin, tip held', rpmS(sl), w3 > sl ? 'your top is above it: it could sleep upright' : 'your top is below it', w3 <= sl) + V('Sleeping spin, frictionless glass', rpmS(slG)));
		var Ws = sH.ok ? sH.slow : Wf, muN = G.muHold(Ws, P.l, th, P.g);
		setVals('glass', V('Friction needed to hold the tip', 'μ ≥ ' + sig(muN, 3), 'at the start (Ω = ' + sig(Ws, 3) + ' rad/s)') +
			V('Your glass', U.tip === 'fixed' ? 'tip held' : 'μ = ' + U.mu, U.tip === 'fixed' ? 'dimple: no sliding' : (U.mu === 0 ? 'frictionless: the tip slides round' : (U.mu >= muN ? 'enough: the tip stays put at first' : 'not enough: the tip slides')), U.tip === 'glass' && U.mu > 0 && U.mu < muN) +
			V('Tip circle on frictionless glass', sig(P.l * Math.sin(th) * 1000, 3) + ' mm radius', 'l sin θ'));
		curves = G.decayCurves(P, P.T, I1e);
		var tS = G.stopTime(w3, P.tau0, P.b, P.I3);
		setVals('decay', V('Spin would stop at', isFinite(tS) ? sig(tS, 3) + ' s' : 'never', 'from friction alone') +
			V('Falls (fast-top formula)', isFinite(curves.fall) ? sig(curves.fall, 3) + ' s' : 'not before the spin stops') +
			V('Falls (without the shortcut)', isFinite(curves.fallE) ? sig(curves.fallE, 3) + ' s' : 'not within ' + P.T + ' s') +
			V('Rim touches the glass at', sig(G.fallTilt(P) * R2D, 3) + '° tilt'));
	}

	/* ---------------- side-view diagram ---------------- */
	function diagram() {
		var svg = $('gy-diagram'), W = 320, H = 300, gy0 = 262, tx = 150;
		var l = P.l, R = P.R, t = P.t, th = P.th, ext = Math.max(l + t + 0.35 * l, R) + R, s = 205 / ext;
		var ex = Math.sin(th), ey = -Math.cos(th), px = Math.cos(th), py = Math.sin(th);
		var cx = tx + s * l * ex, cy = gy0 + s * l * ey;
		function pt(a, b) { return [cx + s * (a * ex + b * px), cy + s * (a * ey + b * py)]; }
		var c = [pt(-t / 2, -R), pt(-t / 2, R), pt(t / 2, R), pt(t / 2, -R)];
		var top = pt(t / 2 + 0.35 * l, 0), acc = 'var(--accent)';
		var o = '<line x1="10" y1="' + gy0 + '" x2="310" y2="' + gy0 + '" style="stroke:var(--gy-mut);stroke-width:2"/>';
		o += '<text x="14" y="' + (gy0 + 18) + '" style="fill:var(--gy-mut);font-size:12px">glass</text>';
		o += '<line x1="' + tx + '" y1="' + gy0 + '" x2="' + tx + '" y2="' + (gy0 - 205) + '" style="stroke:var(--gy-mut);stroke-dasharray:4 4"/>';
		o += '<line x1="' + tx + '" y1="' + gy0 + '" x2="' + top[0] + '" y2="' + top[1] + '" style="stroke:var(--gy-ink);stroke-width:3"/>';
		o += '<polygon points="' + c.map(function (q) { return q.join(','); }).join(' ') + '" style="fill:' + acc + ';fill-opacity:.8;stroke:var(--gy-ink)"/>';
		o += '<circle cx="' + cx + '" cy="' + cy + '" r="4" style="fill:#fff;stroke:var(--gy-ink)"/>';
		/* gravity arrow */
		o += '<line x1="' + cx + '" y1="' + cy + '" x2="' + cx + '" y2="' + (cy + 46) + '" style="stroke:#dc2626;stroke-width:2.5"/><polygon points="' + (cx - 5) + ',' + (cy + 40) + ' ' + (cx + 5) + ',' + (cy + 40) + ' ' + cx + ',' + (cy + 50) + '" style="fill:#dc2626"/>';
		o += '<text x="' + (cx + 7) + '" y="' + (cy + 44) + '" style="fill:#dc2626;font-size:13px">mg</text>';
		/* theta arc */
		var ar = 46, a0 = -Math.PI / 2, a1 = -Math.PI / 2 + th;
		o += '<path d="M' + tx + ',' + (gy0 - ar) + ' A' + ar + ',' + ar + ' 0 0 1 ' + (tx + ar * Math.cos(a1)) + ',' + (gy0 + ar * Math.sin(a1)) + '" style="fill:none;stroke:' + acc + ';stroke-width:2"/>';
		o += '<text x="' + (tx + 54 * Math.cos((a0 + a1) / 2) + 2) + '" y="' + (gy0 + 54 * Math.sin((a0 + a1) / 2) + 4) + '" style="fill:var(--gy-ink);font-size:13px">θ = ' + U.tilt + '°</text>';
		/* l along the axis, offset to the left */
		var off = -16, la = [tx + off * px, gy0 + off * py], lb = [cx + off * px, cy + off * py];
		o += '<line x1="' + la[0] + '" y1="' + la[1] + '" x2="' + lb[0] + '" y2="' + lb[1] + '" style="stroke:var(--gy-mut);stroke-width:1"/>';
		o += '<text x="' + ((la[0] + lb[0]) / 2 - 30) + '" y="' + ((la[1] + lb[1]) / 2) + '" style="fill:var(--gy-ink);font-size:12px">l = ' + U.h + ' mm</text>';
		var dl = pt(t / 2 + 10 / s, -R), dr = pt(t / 2 + 10 / s, R);
		o += '<line x1="' + dl[0] + '" y1="' + dl[1] + '" x2="' + dr[0] + '" y2="' + dr[1] + '" style="stroke:var(--gy-mut);stroke-width:1"/>';
		o += '<text x="' + (dr[0] + 4) + '" y="' + (dr[1] - 4) + '" style="fill:var(--gy-ink);font-size:12px">D = ' + U.D + ' mm</text>';
		o += '<text x="12" y="20" style="fill:var(--gy-ink);font-size:12px">m = ' + U.m + ' g, t = ' + U.t + ' mm</text>';
		svg.innerHTML = o;
	}

	/* ---------------- charts ---------------- */
	function dark() { return document.body.classList.contains('dark-mode'); }
	function C(name) {
		var d = dark();
		return { blue: d ? '#7cb2ff' : '#1d4ed8', orange: d ? '#fdba74' : '#c2410c', grey: d ? '#9ca3af' : '#6b7280', red: d ? '#f87171' : '#dc2626', green: d ? '#6ee7b7' : '#047857',
			axis: d ? '#9aa3af' : '#6b7280', grid: d ? 'rgba(255,255,255,.08)' : 'rgba(0,0,0,.07)', text: d ? '#e5e9ef' : '#1f2937' }[name];
	}
	function nice(lo, hi, n) {
		var span = hi - lo || 1, step = Math.pow(10, Math.floor(Math.log10(span / n))), err = span / n / step;
		if (err >= 7.5) step *= 10; else if (err >= 3.5) step *= 5; else if (err >= 1.5) step *= 2;
		var out = []; for (var v = Math.ceil(lo / step) * step; v <= hi + step * 1e-6; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : v);
		return out;
	}
	function sizeCanvas(cv) {
		var dpr = window.devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
		if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
		var c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); return { c: c, w: w, h: h };
	}
	function chart(cv, o) {
		if (!cv || !cv.clientWidth) return null;
		var z = sizeCanvas(cv), c = z.c, W = z.w, H = z.h, L = 52, Rm = 12, T = 34, B = 34;
		c.clearRect(0, 0, W, H);
		var xs = [], ys = [];
		o.series.forEach(function (s) { for (var i = 0; i < s.x.length; i++) if (isFinite(s.y[i]) && isFinite(s.x[i])) { xs.push(s.x[i]); ys.push(s.y[i]); } });
		var xmin = o.xmin !== undefined ? o.xmin : Math.min.apply(null, xs.length ? xs : [0]), xmax = o.xmax !== undefined ? o.xmax : Math.max.apply(null, xs.length ? xs : [1]);
		var ymin = o.ymin !== undefined ? o.ymin : Math.min.apply(null, ys.length ? ys : [0]), ymax = o.ymax !== undefined ? o.ymax : Math.max.apply(null, ys.length ? ys : [1]);
		if (o.y0 && ymin > 0) ymin = 0;
		if (ymax - ymin < 1e-12) { ymax += 1; ymin -= o.y0 ? 0 : 1; }
		if (xmax - xmin < 1e-12) xmax = xmin + 1;
		var pad = (ymax - ymin) * 0.06; if (!o.ymaxFix) ymax += pad; if (!o.y0 && o.ymin === undefined) ymin -= pad;
		var X = function (v) { return L + (v - xmin) / (xmax - xmin) * (W - L - Rm); }, Y = function (v) { return T + (1 - (v - ymin) / (ymax - ymin)) * (H - T - B); };
		c.font = '11px system-ui, sans-serif'; c.fillStyle = C('text'); c.strokeStyle = C('grid'); c.lineWidth = 1;
		nice(ymin, ymax, 5).forEach(function (v) { var y = Y(v); c.beginPath(); c.moveTo(L, y); c.lineTo(W - Rm, y); c.stroke(); c.textAlign = 'right'; c.fillText(+v.toPrecision(4) + '', L - 5, y + 4); });
		nice(xmin, xmax, Math.max(3, Math.floor((W - L) / 70))).forEach(function (v) { var x = X(v); c.beginPath(); c.moveTo(x, T); c.lineTo(x, H - B); c.stroke(); c.textAlign = 'center'; c.fillText(+v.toPrecision(4) + '', x, H - B + 14); });
		c.strokeStyle = C('axis'); c.beginPath(); c.moveTo(L, T); c.lineTo(L, H - B); c.lineTo(W - Rm, H - B); c.stroke();
		c.textAlign = 'center'; c.fillText(o.xlab || '', (L + W - Rm) / 2, H - 6);
		c.textAlign = 'left'; c.font = 'bold 11px system-ui, sans-serif'; c.fillText(o.title || '', L, 14);
		c.save(); c.beginPath(); c.rect(L, T, W - L - Rm, H - T - B); c.clip();
		if (o.band) { c.fillStyle = o.band.col; c.fillRect(L, Y(o.band.y1), W - L - Rm, Y(o.band.y0) - Y(o.band.y1)); }
		(o.vlines || []).forEach(function (v) { if (!isFinite(v.x)) return; c.strokeStyle = v.col; c.setLineDash(v.dash || [4, 3]); c.beginPath(); c.moveTo(X(v.x), T); c.lineTo(X(v.x), H - B); c.stroke(); c.setLineDash([]); if (v.label) { c.fillStyle = v.col; c.font = '10px system-ui, sans-serif'; c.textAlign = 'left'; c.fillText(v.label, X(v.x) + 3, T + 11); } });
		o.series.forEach(function (s) {
			c.strokeStyle = s.col; c.lineWidth = s.w || 2; c.setLineDash(s.dash || []); c.beginPath(); var pen = false;
			for (var i = 0; i < s.x.length; i++) { var y = s.y[i]; if (!isFinite(y)) { pen = false; continue; } var px = X(s.x[i]), py = Y(y); if (pen) c.lineTo(px, py); else { c.moveTo(px, py); pen = true; } }
			c.stroke(); c.setLineDash([]);
		});
		(o.points || []).forEach(function (p) { if (!isFinite(p.y)) return; c.fillStyle = p.col; c.beginPath(); c.arc(X(p.x), Y(p.y), 5, 0, 7); c.fill(); });
		if (o.cursor !== undefined) { c.strokeStyle = C('red'); c.lineWidth = 1.5; c.beginPath(); c.moveTo(X(o.cursor), T); c.lineTo(X(o.cursor), H - B); c.stroke(); }
		c.restore();
		/* legend: its own row under the title */
		var lx = L; c.font = '10.5px system-ui, sans-serif'; c.textAlign = 'left';
		o.series.forEach(function (s) { if (!s.label) return; var tw = c.measureText(s.label).width; c.strokeStyle = s.col; c.setLineDash(s.dash || []); c.lineWidth = 2; c.beginPath(); c.moveTo(lx, 24); c.lineTo(lx + 16, 24); c.stroke(); c.setLineDash([]); c.fillStyle = C('text'); c.fillText(s.label, lx + 20, 28); lx += tw + 32; });
		return { X: X, Y: Y, xmin: xmin, xmax: xmax, L: L, Rm: Rm, W: W };
	}

	function chartOmega() {
		var th = P.th, mH = G.minSpinSteady(P.I1, P.I3, P.mgl, th), lo = Math.max(30, 0.6 * G.rpm(mH)), hi = Math.max(2.5 * U.rpm, 3 * G.rpm(mH)), n = 300;
		var x = [], f = [], h = [], g = [];
		for (var i = 0; i <= n; i++) {
			var r = lo * Math.pow(hi / lo, i / n), w = G.radps(r); x.push(r);
			f.push(G.fastOmega(P, w));
			var a = G.steady(P.I1, P.I3, w, P.mgl, th), b = G.steady(P.I1c, P.I3, w, P.mgl, th);
			h.push(a.ok ? a.slow : NaN); g.push(b.ok ? b.slow : NaN);
		}
		var ymax = Math.min(Math.max.apply(null, h.filter(isFinite).concat([1])) * 1.05, G.fastOmega(P, G.radps(lo)) * 1.6);
		var cur = U.tip === 'glass' && U.mu === 0 ? G.steady(P.I1c, P.I3, P.w3, P.mgl, th) : G.steady(P.I1, P.I3, P.w3, P.mgl, th);
		chart($('gy-ch-omega'), { title: 'Precession Ω (rad/s) against spin', xlab: 'spin (rpm)', y0: true, ymin: 0, ymax: ymax, ymaxFix: true, xmin: lo, xmax: hi,
			series: [{ x: x, y: f, col: C('grey'), dash: [5, 4], label: 'fast-top m g l/(I₃ω₃)' }, { x: x, y: h, col: C('blue'), label: 'exact, tip held' }, { x: x, y: g, col: C('orange'), label: 'exact, frictionless glass' }],
			vlines: [{ x: G.rpm(mH), col: C('red'), label: 'lowest spin (tip held)' }], points: [{ x: U.rpm, y: cur.ok ? cur.slow : G.fastOmega(P), col: C('red') }] });
	}

	var nutTimer = 0;
	function chartNut() {
		clearTimeout(nutTimer);
		nutTimer = setTimeout(function () {
			var u = Object.assign({}, U, { start: 'rest', ts: 0, air: 0, kp: 0 }), p = G.si(u), nu = G.nutation(I1e, p.I3, p.w3, p.mgl, p.th);
			var per = 2 * Math.PI / nu.rate, T = Math.min(3, Math.max(0.3, 10 * per));
			$('gy-nutT').textContent = sig(T, 2);
			var r = G.runner(p, { T: T, dt: Math.min(1e-4, per / 150), rec: T / 600 }).all();
			var x = r.rows.map(function (q) { return q.t; }), y = r.rows.map(function (q) { return q.th * R2D; });
			chart($('gy-ch-nut'), { title: 'Tilt θ (°) after letting go', xlab: 'time (s)', xmin: 0, xmax: T, ymin: Math.min(p.th * R2D, Math.min.apply(null, y)) - nu.dip * R2D * 0.4, ymax: Math.max(p.th * R2D + nu.dip * R2D, Math.max.apply(null, y)) + nu.dip * R2D * 0.4,
				band: { y0: p.th * R2D, y1: (p.th + nu.dip) * R2D, col: dark() ? 'rgba(124,178,255,.15)' : 'rgba(29,78,216,.1)' }, series: [{ x: x, y: y, col: C('blue'), label: 'simulator' }] });
		}, 120);
	}

	function chartDecay() {
		var c = curves, tEnd = Math.max(c.t.length ? c.t[c.t.length - 1] : 1, c.te.length ? c.te[c.te.length - 1] : 1);
		var rpmF = c.w.map(G.rpm);
		chart($('gy-ch-w'), { title: 'Spin (rpm)', xlab: 'time (s)', y0: true, xmin: 0, xmax: tEnd, series: [{ x: c.t, y: rpmF, col: C('blue'), label: 'ω₃(t)' }] });
		chart($('gy-ch-W'), { title: 'Precession Ω (rad/s)', xlab: 'time (s)', y0: true, xmin: 0, xmax: tEnd, series: [{ x: c.t, y: c.W, col: C('grey'), dash: [5, 4], label: 'fast-top' }, { x: c.te, y: c.We, col: C('blue'), label: 'no shortcut' }] });
		chart($('gy-ch-th'), { title: 'Tilt θ (°)', xlab: 'time (s)', xmin: 0, xmax: tEnd, series: [{ x: c.t, y: c.th.map(function (v) { return v * R2D; }), col: C('grey'), dash: [5, 4], label: 'fast-top' }, { x: c.te, y: c.the.map(function (v) { return v * R2D; }), col: C('blue'), label: 'no shortcut' }] });
	}

	/* ---------------- simulator ---------------- */
	var run = null, rows = [], cur = 0, playing = false, speed = 1, lastFrame = 0, spinAng = 0, cam = { yaw: -0.7, pitch: 0.38, zoom: 1 }, computeTimer = 0, chartsDirty = true, lastCharts = 0;
	function startRun() {
		clearTimeout(computeTimer);
		run = G.runner(P, {}); rows = run.rows; cur = 0; spinAng = 0; chartsDirty = true;
		(function work() { var done = run.next(14); chartsDirty = true; if (!done) computeTimer = setTimeout(work, 0); else { chartsDirty = true; drawAll(true); } })();
	}
	function rowAt(t) { var i = Math.min(rows.length - 1, Math.max(0, Math.round(t / 0.01))); return rows[i]; }
	function smoothOmega(i, half) {
		var a = Math.max(0, i - half), b = Math.min(rows.length - 1, i + half);
		return b > a ? (rows[b].ph - rows[a].ph) / (rows[b].t - rows[a].t) : rows[i].phd;
	}

	function project(cv) {
		var W = cv.clientWidth, H = cv.clientHeight, ext = P.l + P.R, Dc = ext * 7;
		var cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch), d = [cp * Math.sin(cam.yaw), -cp * Math.cos(cam.yaw), sp];
		var foc = [0, 0, P.l * 0.45], pos = [foc[0] + Dc * d[0], foc[1] + Dc * d[1], foc[2] + Dc * d[2]];
		var f = [-d[0], -d[1], -d[2]], r = norm(cross(f, [0, 0, 1])), u = cross(r, f), F = 0.32 * Math.min(W, H) * Dc / ext * cam.zoom;
		return { pos: pos, p: function (q) { var x = q[0] - pos[0], y = q[1] - pos[1], z = q[2] - pos[2], zz = x * f[0] + y * f[1] + z * f[2]; return [W / 2 + F * (x * r[0] + y * r[1] + z * r[2]) / zz, H / 2 - F * (x * u[0] + y * u[1] + z * u[2]) / zz]; } };
	}
	function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
	function norm(a) { var n = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / n, a[1] / n, a[2] / n]; }
	function add(a, b, k) { return [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]; }
	function poly(c, pts) { c.beginPath(); pts.forEach(function (q, i) { if (i) c.lineTo(q[0], q[1]); else c.moveTo(q[0], q[1]); }); c.closePath(); }

	function draw3d(row) {
		var cv = $('gy-3d'); if (!cv.clientWidth) return;
		var z = sizeCanvas(cv), c = z.c, W = z.w, H = z.h, pj = project(cv), P3 = pj.p, l = P.l, Rr = P.R, t = P.t;
		var g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#0b1220'); g.addColorStop(1, '#16233d'); c.fillStyle = g; c.fillRect(0, 0, W, H);
		/* glass: square with a 1 cm grid */
		var gs = Math.max(0.06, Math.ceil((l + Rr) * 2.2 * 100) / 100), cx0 = row.x, cy0 = row.y, step = 0.01;
		var gx0 = Math.floor((cx0 - gs) / step) * step, gy0 = Math.floor((cy0 - gs) / step) * step;
		poly(c, [P3([gx0, gy0, 0]), P3([gx0 + 2 * gs, gy0, 0]), P3([gx0 + 2 * gs, gy0 + 2 * gs, 0]), P3([gx0, gy0 + 2 * gs, 0])]);
		c.fillStyle = 'rgba(120,170,230,.10)'; c.fill();
		c.strokeStyle = 'rgba(180,210,255,.12)'; c.lineWidth = 1;
		for (var k = 0; k <= 2 * gs / step + 1e-9; k++) {
			var a = P3([gx0 + k * step, gy0, 0]), b = P3([gx0 + k * step, gy0 + 2 * gs, 0]); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke();
			a = P3([gx0, gy0 + k * step, 0]); b = P3([gx0 + 2 * gs, gy0 + k * step, 0]); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke();
		}
		var M = G.qmat(row.q), e3 = [M[2], M[5], M[8]], tip = [row.tx, row.ty, 0], cen = add(tip, e3, l);
		var n1 = Math.hypot(e3[0], e3[1]) > 1e-6 ? norm(cross([0, 0, 1], e3)) : [1, 0, 0], n2 = cross(e3, n1);
		var ca = Math.cos(spinAng), sa = Math.sin(spinAng), u1 = add(add([0, 0, 0], n1, ca), n2, sa), u2 = add(add([0, 0, 0], n1, -sa), n2, ca);
		var NS = 36, rimT = [], rimB = [], rad = [];
		for (var i = 0; i < NS; i++) { var an = i / NS * 2 * Math.PI, rv = add(add([0, 0, 0], u1, Math.cos(an)), u2, Math.sin(an)); rad.push(rv); var pc = add(cen, rv, Rr); rimT.push(add(pc, e3, t / 2)); rimB.push(add(pc, e3, -t / 2)); }
		/* shadow */
		c.fillStyle = 'rgba(0,0,0,.35)'; poly(c, rimB.map(function (q) { return P3([q[0], q[1], 0]); })); c.fill();
		/* trails: tip on the glass and centre of mass, last 3 s */
		var i0 = Math.max(0, Math.round(row.t / 0.01) - 300), i1 = Math.round(row.t / 0.01);
		c.lineWidth = 1.5; c.strokeStyle = 'rgba(251,146,60,.85)'; c.beginPath();
		for (var j = i0; j <= i1 && j < rows.length; j++) { var q = P3([rows[j].tx, rows[j].ty, 0]); if (j === i0) c.moveTo(q[0], q[1]); else c.lineTo(q[0], q[1]); } c.stroke();
		c.strokeStyle = 'rgba(124,178,255,.8)'; c.beginPath();
		for (j = i0; j <= i1 && j < rows.length; j++) { q = P3([rows[j].x, rows[j].y, rows[j].z]); if (j === i0) c.moveTo(q[0], q[1]); else c.lineTo(q[0], q[1]); } c.stroke();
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
		c.fillStyle = '#facc15'; c.font = 'bold 12px system-ui, sans-serif'; c.fillText('L', lb[0] + 4, lb[1]);
		c.fillStyle = '#fb923c'; c.beginPath(); c.arc(v0[0], v0[1], 3, 0, 7); c.fill();
	}

	function drawTop(row) {
		var cv = $('gy-top'); if (!cv.clientWidth) return;
		var z = sizeCanvas(cv), c = z.c, W = z.w, H = z.h;
		c.fillStyle = '#0b1220'; c.fillRect(0, 0, W, H);
		var x0 = rows[0].tx, y0 = rows[0].ty, ext = P.l * 1.25, i1 = Math.min(rows.length - 1, Math.round(row.t / 0.01));
		for (var i = 0; i <= i1; i += 4) { ext = Math.max(ext, Math.abs(rows[i].tx - x0) * 1.15, Math.abs(rows[i].ty - y0) * 1.15, Math.abs(rows[i].x - x0) * 1.15, Math.abs(rows[i].y - y0) * 1.15); }
		var s = Math.min(W, H) / 2 / ext * 0.92, X = function (v) { return W / 2 + (v - x0) * s; }, Y = function (v) { return H / 2 - (v - y0) * s; };
		var st = ext > 0.08 ? 0.02 : 0.01;
		c.strokeStyle = 'rgba(180,210,255,.1)'; c.lineWidth = 1;
		for (var g = -Math.ceil(ext / st) * st; g <= ext + 1e-9; g += st) { c.beginPath(); c.moveTo(X(x0 + g), 0); c.lineTo(X(x0 + g), H); c.stroke(); c.beginPath(); c.moveTo(0, Y(y0 + g)); c.lineTo(W, Y(y0 + g)); c.stroke(); }
		c.fillStyle = 'rgba(200,215,240,.7)'; c.font = '10px system-ui, sans-serif'; c.fillText('grid ' + st * 100 + ' cm', 6, 13);
		var stepI = Math.max(1, Math.floor(i1 / 3000));
		c.lineWidth = 1.2; c.strokeStyle = 'rgba(251,146,60,.85)'; c.beginPath();
		for (i = 0; i <= i1; i += stepI) { if (i) c.lineTo(X(rows[i].tx), Y(rows[i].ty)); else c.moveTo(X(rows[i].tx), Y(rows[i].ty)); } c.stroke();
		c.strokeStyle = 'rgba(124,178,255,.85)'; c.beginPath();
		for (i = 0; i <= i1; i += stepI) { if (i) c.lineTo(X(rows[i].x), Y(rows[i].y)); else c.moveTo(X(rows[i].x), Y(rows[i].y)); } c.stroke();
		var M = G.qmat(row.q), e3 = [M[2], M[5], M[8]];
		c.strokeStyle = '#e5e7eb'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(X(row.tx), Y(row.ty)); c.lineTo(X(row.tx + e3[0] * P.l * 1.35), Y(row.ty + e3[1] * P.l * 1.35)); c.stroke();
		c.fillStyle = '#fb923c'; c.beginPath(); c.arc(X(row.tx), Y(row.ty), 3.5, 0, 7); c.fill();
		c.fillStyle = '#7cb2ff'; c.beginPath(); c.arc(X(row.x), Y(row.y), 3.5, 0, 7); c.fill();
	}

	function exactAt(t, arrT, arrV) { if (!arrT.length || t > arrT[arrT.length - 1]) return NaN; var i = 0; while (i < arrT.length - 1 && arrT[i + 1] < t) i++; return arrV[i]; }
	function readouts(row) {
		var i = Math.round(row.t / 0.01), Wm = smoothOmega(i, 25), sE = G.steady(I1e, P.I3, row.w3, P.mgl, row.th), Wf = G.fastOmega(P, row.w3);
		var wF = G.spinAt(P.w3, P.tau0, P.b, P.I3, row.t), thE = exactAt(row.t, curves.te, curves.the);
		var e0 = rows[0].E, endTxt = run.done ? ({ fell: 'fell over (rim touched the glass) at ' + sig(rows[rows.length - 1].t, 3) + ' s', time: 'still spinning at ' + sig(rows[rows.length - 1].t, 3) + ' s (end of run)', stopped: 'stopped', error: 'numbers blew up: try other values' }[run.end] || '') : 'working out the run… ' + sig(rows[rows.length - 1].t, 3) + ' s so far';
		$('gy-status').textContent = 't = ' + row.t.toFixed(2) + ' s · ' + endTxt + (run.note === 'nosteady' ? ' · spin too low for steady precession: let go from rest instead' : '');
		$('gy-ro').innerHTML =
			V('Spin (simulator)', rpmS(row.w3), 'formula 1h: ' + rpmS(wF)) +
			V('Precession (simulator)', omegaS(Wm), 'averaged over 0.5 s · fast-top ' + sig(Wf, 3) + ' · exact ' + (sE.ok ? sig(sE.slow, 3) : 'none')) +
			V('Tilt (simulator)', sig(row.th * R2D, 4) + '°', 'formula 1h without shortcut: ' + (isFinite(thE) ? sig(thE * R2D, 4) + '°' : '–')) +
			V('Tip sliding speed', sig(row.slip * 1000, 3) + ' mm/s', U.tip === 'fixed' ? 'tip held' : (row.slip < 0.002 ? 'sticking' : 'sliding')) +
			V('Push of the glass N', sig(row.N / (P.m * P.g), 4) + ' × m g', 'must stay above 0 (tip on the glass)') +
			V('Energy', sig(row.E * 1000, 4) + ' mJ', 'change since start ' + sig((row.E - e0) * 1000, 3) + ' mJ (friction takes it)');
	}

	function simCharts() {
		if (!rows.length) return;
		var n = rows.length, st = Math.max(1, Math.floor(n / 1400)), t = [], w = [], W = [], th = [], sl = [];
		for (var i = 0; i < n; i += st) { t.push(rows[i].t); w.push(G.rpm(rows[i].w3)); W.push(smoothOmega(i, 10)); th.push(rows[i].th * R2D); sl.push(rows[i].slip * 1000); }
		var tEnd = Math.max(rows[n - 1].t, 1), ft = [], fw = [];
		for (i = 0; i <= 200; i++) { var tt = tEnd * i / 200; ft.push(tt); fw.push(G.rpm(G.spinAt(P.w3, P.tau0, P.b, P.I3, tt))); }
		var cur0 = cur, cg = function (a) { return a.filter(function (v, k) { return curves.t[k] <= tEnd; }); }, cgE = function (a) { return a.filter(function (v, k) { return curves.te[k] <= tEnd; }); };
		var o = { xmin: 0, xmax: tEnd, xlab: 'time (s)', cursor: cur0 };
		hook($('gy-sc-w'), chart($('gy-sc-w'), Object.assign({}, o, { title: 'Spin (rpm)', y0: true, series: [{ x: t, y: w, col: C('blue'), label: 'simulator' }, { x: ft, y: fw, col: C('grey'), dash: [5, 4], label: 'formula' }] })));
		hook($('gy-sc-W'), chart($('gy-sc-W'), Object.assign({}, o, { title: 'Precession Ω (rad/s)', series: [{ x: t, y: W, col: C('blue'), label: 'simulator' }, { x: cg(curves.t), y: cg(curves.W), col: C('grey'), dash: [5, 4], label: 'fast-top' }, { x: cgE(curves.te), y: cgE(curves.We), col: C('orange'), dash: [5, 4], label: 'no shortcut' }] })));
		hook($('gy-sc-th'), chart($('gy-sc-th'), Object.assign({}, o, { title: 'Tilt θ (°)', series: [{ x: t, y: th, col: C('blue'), label: 'simulator' }, { x: cg(curves.t), y: cg(curves.th).map(function (v) { return v * R2D; }), col: C('grey'), dash: [5, 4], label: 'fast-top' }, { x: cgE(curves.te), y: cgE(curves.the).map(function (v) { return v * R2D; }), col: C('orange'), dash: [5, 4], label: 'no shortcut' }] })));
		hook($('gy-sc-slip'), chart($('gy-sc-slip'), Object.assign({}, o, { title: 'Tip sliding speed (mm/s)', y0: true, series: [{ x: t, y: sl, col: C('orange'), label: 'simulator' }] })));
	}
	function hook(cv, info) { cv._ci = info; }
	['gy-sc-w', 'gy-sc-W', 'gy-sc-th', 'gy-sc-slip'].forEach(function (id) {
		$(id).addEventListener('click', function (e) { var ci = this._ci; if (!ci || !rows.length) return; var r = this.getBoundingClientRect(), x = e.clientX - r.left; cur = Math.max(0, Math.min(rows[rows.length - 1].t, ci.xmin + (x - ci.L) / (ci.W - ci.L - ci.Rm) * (ci.xmax - ci.xmin))); drawAll(true); });
	});

	function drawAll(forceCharts) {
		if (!rows.length) return;
		var row = rowAt(cur);
		draw3d(row); drawTop(row); readouts(row);
		$('gy-clock').textContent = row.t.toFixed(1) + ' s';
		var tEnd = rows[rows.length - 1].t; $('gy-scrub').value = tEnd > 0 ? Math.round(cur / tEnd * 1000) : 0;
		var now = performance.now();
		if (forceCharts || (chartsDirty && now - lastCharts > 400) || (playing && now - lastCharts > 250)) { simCharts(); lastCharts = now; chartsDirty = false; }
	}
	function frame(ts) {
		var dt = lastFrame ? Math.min(0.1, (ts - lastFrame) / 1000) : 0; lastFrame = ts;
		if (playing && rows.length) {
			var tEnd = rows[rows.length - 1].t, row = rowAt(cur);
			cur = Math.min(tEnd, cur + dt * speed);
			spinAng += dt * Math.sign(row.w3) * Math.min(Math.abs(row.w3), 9);
			if (cur >= tEnd && run.done) setPlay(false);
		}
		if (playing || chartsDirty) drawAll(false);
		requestAnimationFrame(frame);
	}
	function setPlay(on) { playing = on; $('gy-play').textContent = on ? '❚❚ Pause' : '▶ Play'; $('gy-play').setAttribute('aria-pressed', String(on)); }
	$('gy-play').addEventListener('click', function () { if (!playing && rows.length && run.done && cur >= rows[rows.length - 1].t) cur = 0; setPlay(!playing); });
	$('gy-restart').addEventListener('click', function () { cur = 0; spinAng = 0; drawAll(true); });
	$('gy-speed').addEventListener('change', function () { speed = +this.value; });
	$('gy-scrub').addEventListener('input', function () { if (!rows.length) return; cur = rows[rows.length - 1].t * this.value / 1000; drawAll(true); });
	/* camera: drag to turn, wheel / pinch to zoom */
	(function () {
		var cv = $('gy-3d'), pts = {}, last = null, pinch = 0;
		cv.addEventListener('pointerdown', function (e) { cv.setPointerCapture(e.pointerId); pts[e.pointerId] = [e.clientX, e.clientY]; last = [e.clientX, e.clientY]; });
		cv.addEventListener('pointermove', function (e) {
			if (!pts[e.pointerId]) return; pts[e.pointerId] = [e.clientX, e.clientY];
			var ids = Object.keys(pts);
			if (ids.length === 2) { var a = pts[ids[0]], b = pts[ids[1]], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) cam.zoom = Math.max(0.3, Math.min(5, cam.zoom * d / pinch)); pinch = d; }
			else if (last) { cam.yaw -= (e.clientX - last[0]) * 0.008; cam.pitch = Math.max(0.05, Math.min(1.5, cam.pitch + (e.clientY - last[1]) * 0.006)); last = [e.clientX, e.clientY]; }
			drawAll(false);
		});
		function up(e) { delete pts[e.pointerId]; pinch = 0; last = null; }
		cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
		cv.addEventListener('wheel', function (e) { e.preventDefault(); cam.zoom = Math.max(0.3, Math.min(5, cam.zoom * Math.exp(-e.deltaY * 0.0012))); drawAll(false); }, { passive: false });
		cv.addEventListener('dblclick', function () { cam = { yaw: -0.7, pitch: 0.38, zoom: 1 }; drawAll(false); });
	})();

	/* ---------------- wiring ---------------- */
	var chTimer = 0;
	function changed() {
		syncFields();
		try { localStorage.setItem(KEY, JSON.stringify(U)); } catch (e) { /* */ }
		updateText(); diagram(); chartOmega(); chartDecay(); chartNut();
		clearTimeout(chTimer); chTimer = setTimeout(function () { setPlay(false); startRun(); setTimeout(function () { setPlay(true); }, 60); }, 250);
	}
	$('gy-reset').addEventListener('click', function () { U = Object.assign({}, G.DEF); changed(); });
	buildFields(); syncFields(); updateText(); diagram();
	function redrawStatic() { chartOmega(); chartDecay(); chartNut(); drawAll(true); }
	requestAnimationFrame(function () { chartOmega(); chartDecay(); chartNut(); startRun(); requestAnimationFrame(frame); });
	if (window.ResizeObserver) { var ro = new ResizeObserver(function () { clearTimeout(ro._t); ro._t = setTimeout(redrawStatic, 80); }); ro.observe(root); }
	new MutationObserver(function () { redrawStatic(); }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
	if (window.MESPanel) MESPanel.add($('gy-sim'), { bar: $('gy-simbar'), stage: root.querySelector('.gy-simgrid'), onChange: function () { setTimeout(function () { drawAll(true); }, 60); } });
	window.MESGyroDebug = { U: U, P: function () { return P; }, rows: function () { return rows; }, run: function () { return run; }, seek: function (t) { cur = t; drawAll(true); }, finish: function () { run.all(); drawAll(true); } };
})();
