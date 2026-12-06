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
