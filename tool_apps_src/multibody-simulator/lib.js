/* MES Multibody Dynamics Simulator: the maths (pure; node: require('./tool_apps_src/multibody-simulator/lib.js')).
   Planar rigid bodies (x, y, angle; y up, SI units) joined by constraints, solved as an index-1 DAE:
       M a = F + J^T lambda,   J a = -G - 2 k Cdot - k^2 C      (Baumgarte, k = BAUM)
   with the reactions lambda from a sparse Cholesky-free dense solve of A = J M^-1 J^T (+ tiny regularisation for redundant joints),
   fixed-step RK4 on (q, v), then a mass-weighted projection of positions and velocities back onto the constraints after every step,
   so constraint drift stays at round-off and energy is kept to ~1e-7 over minutes when nothing dissipates.
   Joints (rows):  pin 2, weld 3, slider 2, rod 1, gear / belt / chain / ring 1 (ra(ta-tc) + s rb(tb-tc) = const), drive 1 (theta_b - theta_a = f(t)).
   Force elements: spring-damper (point to point), rotational spring-damper, DC motor (torque falls with speed), servo (PD), constant load,
   penalty contact of discs / box corners with a ground polyline and between discs (spring-damper normal, regularised Coulomb friction). */
(function (root) {
	"use strict";
	var M = {};
	var BAUM = 30;              // Baumgarte rate (1/s); the projection after each step does the real work
	M.BAUM = BAUM;

	/* ---------- mass properties ---------- */
	function inertia(b) {
		if (b.I > 0) return b.I;
		var m = b.m;
		if (b.shape === "bar") return m * ((b.L || 1) * (b.L || 1) + (b.w || 0.04) * (b.w || 0.04)) / 12;
		if (b.shape === "box") return m * ((b.w || 0.2) * (b.w || 0.2) + (b.h || 0.2) * (b.h || 0.2)) / 12;
		var r = b.r || 0.1; return (b.kind === "ring" ? 1 : 0.5) * m * r * r;
	}
	M.inertia = inertia;

	/* ---------- model helpers ---------- */
	function clone(o) { return JSON.parse(JSON.stringify(o)); }
	M.clone = clone;
	function rowsOf(j) { return j.type === "pin" ? 2 : j.type === "weld" ? 3 : j.type === "slider" ? 2 : 1; }
	M.rowsOf = rowsOf;
	/* Gruebler count for a planar system: 3 per body minus one per constraint row (redundant rows make it read low) */
	M.dof = function (model) { var n = 3 * model.bodies.length, r = 0; model.joints.forEach(function (j) { r += rowsOf(j); }); return n - r; };

	function fval(d, t) { var a = d.amp || 0, f = d.f || 0, w = 2 * Math.PI * f; return (d.a0 || 0) + (d.w || 0) * t + a * Math.sin(w * t + (d.ph || 0)); }
	function fdot(d, t) { var a = d.amp || 0, w = 2 * Math.PI * (d.f || 0); return (d.w || 0) + a * w * Math.cos(w * t + (d.ph || 0)); }
	function fddot(d, t) { var a = d.amp || 0, w = 2 * Math.PI * (d.f || 0); return -a * w * w * Math.sin(w * t + (d.ph || 0)); }

	/* ---------- the simulation object ---------- */
	M.create = function (model) {
		var S = { model: model, t: 0, N: model.bodies.length, work: 0, lam: null, steps: 0 };
		var N = S.N, m = new Float64Array(N), I = new Float64Array(N);
		model.bodies.forEach(function (b, i) { m[i] = b.m; I[i] = inertia(b); });
		S.m = m; S.I = I;
		var nr = 0; model.joints.forEach(function (j) { nr += rowsOf(j); });
		S.nr = nr;
		var y = new Float64Array(6 * N);
		model.bodies.forEach(function (b, i) { y[3 * i] = b.x; y[3 * i + 1] = b.y; y[3 * i + 2] = b.a || 0; y[3 * N + 3 * i] = b.vx || 0; y[3 * N + 3 * i + 1] = b.vy || 0; y[3 * N + 3 * i + 2] = b.om || 0; });
		S.y = y;
		/* row storage */
		var RB = new Int32Array(nr * 3), RJ = new Float64Array(nr * 9), RC = new Float64Array(nr), RCd = new Float64Array(nr), RG = new Float64Array(nr);
		var A = new Float64Array(nr * nr), rhs = new Float64Array(nr), lam = new Float64Array(nr), F = new Float64Array(3 * N), acc = new Float64Array(3 * N);
		S.lam = lam; S.RC = RC; S.RCd = RCd;
		var row = 0;
		function begin() { row = 0; }
		function put(k, b, j0, j1, j2) { RB[row * 3 + k] = b; var o = row * 9 + 3 * k; RJ[o] = j0; RJ[o + 1] = j1; RJ[o + 2] = j2; }
		function end(c, cd, g) { RC[row] = c; RCd[row] = cd; RG[row] = g; row++; }

		/* geometry of body b (or ground, b < 0) in state y */
		var P = { x: 0, y: 0, rx: 0, ry: 0, vx: 0, vy: 0, w: 0, a: 0 };
		function geo(b, lx, ly, q, v, out) {
			var x = 0, yy = 0, a = 0, vx = 0, vy = 0, w = 0;
			if (b >= 0) { x = q[3 * b]; yy = q[3 * b + 1]; a = q[3 * b + 2]; vx = v[3 * b]; vy = v[3 * b + 1]; w = v[3 * b + 2]; }
			var c = Math.cos(a), s = Math.sin(a), rx = c * lx - s * ly, ry = s * lx + c * ly;
			out.rx = rx; out.ry = ry; out.x = x + rx; out.y = yy + ry; out.vx = vx - w * ry; out.vy = vy + w * rx; out.w = w; out.a = a; out.cx = x; out.cy = yy;
			return out;
		}
		var GA = {}, GB = {}, GC = {};
		function ang(b, q) { return b >= 0 ? q[3 * b + 2] : 0; }
		function om(b, v) { return b >= 0 ? v[3 * b + 2] : 0; }

		/* build every constraint row at state (q, v, t) */
		function buildRows(q, v, t) {
			begin();
			var js = model.joints;
			for (var k = 0; k < js.length; k++) {
				var j = js[k], a = j.a, b = j.b, pa = j.pa || [0, 0], pb = j.pb || [0, 0];
				if (j.type === "pin" || j.type === "weld") {
					var A_ = geo(a, pa[0], pa[1], q, v, GA), B_ = geo(b, pb[0], pb[1], q, v, GB);
					put(0, a, 1, 0, -A_.ry); put(1, b, -1, 0, B_.ry); put(2, -1, 0, 0, 0);
					end(A_.x - B_.x, A_.vx - B_.vx, -A_.w * A_.w * A_.rx + B_.w * B_.w * B_.rx);
					put(0, a, 0, 1, A_.rx); put(1, b, 0, -1, -B_.rx); put(2, -1, 0, 0, 0);
					end(A_.y - B_.y, A_.vy - B_.vy, -A_.w * A_.w * A_.ry + B_.w * B_.w * B_.ry);
					if (j.type === "weld") { put(0, a, 0, 0, -1); put(1, b, 0, 0, 1); put(2, -1, 0, 0, 0); end(ang(b, q) - ang(a, q) - (j.a0 || 0), om(b, v) - om(a, v), 0); }
				} else if (j.type === "slider") {
					var A2 = geo(a, pa[0], pa[1], q, v, GA), B2 = geo(b, pb[0], pb[1], q, v, GB), ax = j.ax || [1, 0];
					var ca = Math.cos(A2.a), sa = Math.sin(A2.a), nlx = -ax[1], nly = ax[0], nx = ca * nlx - sa * nly, ny = sa * nlx + ca * nly;
					var dx = B2.x - A2.x, dy = B2.y - A2.y, ddx = B2.vx - A2.vx, ddy = B2.vy - A2.vy, wa = A2.w, wb = B2.w;
					var pnx = -ny, pny = nx;   // perp(n)
					var cA = pnx * (B2.x - A2.cx) + pny * (B2.y - A2.cy), cB = nx * (-B2.ry) + ny * B2.rx;
					put(0, a, -nx, -ny, cA); put(1, b, nx, ny, cB); put(2, -1, 0, 0, 0);
					var g = -wa * wa * (nx * dx + ny * dy) + 2 * wa * (pnx * ddx + pny * ddy) + nx * (-wb * wb * B2.rx + wa * wa * A2.rx) + ny * (-wb * wb * B2.ry + wa * wa * A2.ry);
					end(nx * dx + ny * dy, wa * (pnx * dx + pny * dy) + nx * ddx + ny * ddy, g);
					put(0, a, 0, 0, -1); put(1, b, 0, 0, 1); put(2, -1, 0, 0, 0); end(ang(b, q) - ang(a, q) - (j.a0 || 0), om(b, v) - om(a, v), 0);
				} else if (j.type === "rod") {
					var A3 = geo(a, pa[0], pa[1], q, v, GA), B3 = geo(b, pb[0], pb[1], q, v, GB);
					var ex = B3.x - A3.x, ey = B3.y - A3.y, evx = B3.vx - A3.vx, evy = B3.vy - A3.vy, L = j.L;
					put(0, a, -ex, -ey, -(ex * (-A3.ry) + ey * A3.rx)); put(1, b, ex, ey, ex * (-B3.ry) + ey * B3.rx); put(2, -1, 0, 0, 0);
					end((ex * ex + ey * ey - L * L) / 2, ex * evx + ey * evy, evx * evx + evy * evy + ex * (-B3.w * B3.w * B3.rx + A3.w * A3.w * A3.rx) + ey * (-B3.w * B3.w * B3.ry + A3.w * A3.w * A3.ry));
				} else if (j.type === "gear") {
					var c = j.c == null ? -1 : j.c, ra = j.ra, s = j.s == null ? 1 : j.s, rb = j.rb;
					put(0, a, 0, 0, ra); put(1, b, 0, 0, s * rb); put(2, c, 0, 0, -(ra + s * rb));
					end(ra * (ang(a, q) - ang(c, q)) + s * rb * (ang(b, q) - ang(c, q)) - (j.k0 || 0), ra * (om(a, v) - om(c, v)) + s * rb * (om(b, v) - om(c, v)), 0);
				} else if (j.type === "drive") {
					put(0, a, 0, 0, -1); put(1, b, 0, 0, 1); put(2, -1, 0, 0, 0);
					end(ang(b, q) - ang(a, q) - fval(j, t), om(b, v) - om(a, v) - fdot(j, t), -fddot(j, t));
				}
			}
		}

		/* A = J M^-1 J^T using the row sparsity (at most 3 bodies per row) */
		function formA(eps) {
			for (var i = 0; i < nr; i++) {
				for (var k = i; k < nr; k++) {
					var s = 0;
					for (var p = 0; p < 3; p++) {
						var bi = RB[i * 3 + p]; if (bi < 0) continue;
						for (var r = 0; r < 3; r++) {
							if (RB[k * 3 + r] !== bi) continue;
							var oi = i * 9 + 3 * p, ok = k * 9 + 3 * r;
							s += (RJ[oi] * RJ[ok] + RJ[oi + 1] * RJ[ok + 1]) / m[bi] + RJ[oi + 2] * RJ[ok + 2] / I[bi];
						}
					}
					A[i * nr + k] = s; A[k * nr + i] = s;
				}
			}
			var mx = 0; for (var d = 0; d < nr; d++) if (A[d * nr + d] > mx) mx = A[d * nr + d];
			var e = (mx || 1) * eps; for (var d2 = 0; d2 < nr; d2++) A[d2 * nr + d2] += e;
		}
		/* in-place Cholesky solve A x = rhs (A symmetric positive (semi)definite + regularisation); falls back to zero rows on a tiny pivot */
		function solve(x) {
			var n = nr, i, j, k;
			for (j = 0; j < n; j++) {
				var s = A[j * n + j];
				for (k = 0; k < j; k++) s -= A[j * n + k] * A[j * n + k];
				if (s <= 1e-300) { s = 1e300; }
				var d = Math.sqrt(s); A[j * n + j] = d;
				for (i = j + 1; i < n; i++) { var t2 = A[i * n + j]; for (k = 0; k < j; k++) t2 -= A[i * n + k] * A[j * n + k]; A[i * n + j] = t2 / d; }
			}
			for (i = 0; i < n; i++) { var u = x[i]; for (k = 0; k < i; k++) u -= A[i * n + k] * x[k]; x[i] = u / A[i * n + i]; }
			for (i = n - 1; i >= 0; i--) { var w = x[i]; for (k = i + 1; k < n; k++) w -= A[k * n + i] * x[k]; x[i] = w / A[i * n + i]; }
		}
		/* out += M^-1 J^T x */
		function addMJt(x, out, scale) {
			for (var r = 0; r < nr; r++) {
				var l = x[r] * scale; if (!l) continue;
				for (var p = 0; p < 3; p++) { var b = RB[r * 3 + p]; if (b < 0) continue; var o = r * 9 + 3 * p; out[3 * b] += RJ[o] * l / m[b]; out[3 * b + 1] += RJ[o + 1] * l / m[b]; out[3 * b + 2] += RJ[o + 2] * l / I[b]; }
			}
		}
		function Jdot(vec, r) { var s = 0; for (var p = 0; p < 3; p++) { var b = RB[r * 3 + p]; if (b < 0) continue; var o = r * 9 + 3 * p; s += RJ[o] * vec[3 * b] + RJ[o + 1] * vec[3 * b + 1] + RJ[o + 2] * vec[3 * b + 2]; } return s; }

		/* ---------- applied forces ---------- */
		var contactPE = 0, contactInfo = [];
		function addForceAt(b, px, py, fx, fy, cx, cy) { if (b < 0) return; F[3 * b] += fx; F[3 * b + 1] += fy; F[3 * b + 2] += (px - cx) * fy - (py - cy) * fx; }
		function forces(q, v, t, record) {
			F.fill(0); contactPE = 0; if (record) contactInfo = [];
			var g = model.g == null ? 9.81 : model.g, i;
			for (i = 0; i < N; i++) F[3 * i + 1] -= m[i] * g;
			var fs = model.forces || [];
			for (var k = 0; k < fs.length; k++) {
				var f = fs[k];
				if (f.off) continue;
				if (f.type === "spring") {
					var A_ = geo(f.a, f.pa[0], f.pa[1], q, v, GA), B_ = geo(f.b, f.pb[0], f.pb[1], q, v, GB);
					var dx = B_.x - A_.x, dy = B_.y - A_.y, L = Math.sqrt(dx * dx + dy * dy) || 1e-12, ux = dx / L, uy = dy / L;
					var Ld = ux * (B_.vx - A_.vx) + uy * (B_.vy - A_.vy), T = (f.k || 0) * (L - f.L0) + (f.c || 0) * Ld;
					f._F = T; f._L = L;
					addForceAt(f.a, A_.x, A_.y, T * ux, T * uy, A_.cx, A_.cy); addForceAt(f.b, B_.x, B_.y, -T * ux, -T * uy, B_.cx, B_.cy);
				} else if (f.type === "rspring" || f.type === "motor" || f.type === "servo") {
					var rel = ang(f.b, q) - ang(f.a, q), wr = om(f.b, v) - om(f.a, v), Tq = 0;
					if (f.type === "rspring") Tq = -(f.k || 0) * (rel - (f.a0 || 0)) - (f.c || 0) * wr;
					else if (f.type === "motor") { var Tm = f.T || 0; Tq = f.wf ? Tm * (1 - wr / f.wf) : Tm; var lim = Math.abs(Tm); if (Tq > lim) Tq = lim; if (Tq < -lim) Tq = -lim; }
					else { Tq = (f.kp || 0) * ((f.target || 0) - rel) - (f.kd || 0) * wr; var tl = f.Tmax || 1e9; if (Tq > tl) Tq = tl; if (Tq < -tl) Tq = -tl; }
					f._T = Tq; f._w = wr;
					if (f.b >= 0) F[3 * f.b + 2] += Tq; if (f.a >= 0) F[3 * f.a + 2] -= Tq;
				} else if (f.type === "load") {
					var L_ = geo(f.b, f.p ? f.p[0] : 0, f.p ? f.p[1] : 0, q, v, GA), fx = f.F[0], fy = f.F[1];
					if (f.oppose) { var sp = Math.sqrt(L_.vx * L_.vx + L_.vy * L_.vy), mag = Math.sqrt(fx * fx + fy * fy), dirx = L_.vx / (sp + 0.02), diry = L_.vy / (sp + 0.02); fx = -mag * dirx; fy = -mag * diry; }
					addForceAt(f.b, L_.x, L_.y, fx, fy, L_.cx, L_.cy);
				}
			}
			/* mouse pull */
			if (S.grab && S.grab.b >= 0 && S.grab.b < N) {
				var gr = S.grab, G_ = geo(gr.b, gr.lx, gr.ly, q, v, GA), kk = gr.k || 60 * m[gr.b], cc = 2 * Math.sqrt(kk * m[gr.b]);
				addForceAt(gr.b, G_.x, G_.y, kk * (gr.tx - G_.x) - cc * G_.vx, kk * (gr.ty - G_.y) - cc * G_.vy, G_.cx, G_.cy);
			}
			contacts(q, v, record);
		}
		function contactForce(b, px, py, nx, ny, d, pw, k, zeta, mu, other, record) {
			/* velocity of the contact point on b (and on the other disc) */
			var vx = 0, vy = 0;
			if (b >= 0) { vx = v_[3 * b] - v_[3 * b + 2] * (py - q_[3 * b + 1]); vy = v_[3 * b + 1] + v_[3 * b + 2] * (px - q_[3 * b]); }
			if (other >= 0) { vx -= v_[3 * other] - v_[3 * other + 2] * (py - q_[3 * other + 1]); vy -= v_[3 * other + 1] + v_[3 * other + 2] * (px - q_[3 * other]); }
			var vn = vx * nx + vy * ny, tx = -ny, ty = nx, vt = vx * tx + vy * ty;
			var meff = other >= 0 ? m[b] * m[other] / (m[b] + m[other]) : m[b];
			var ks = pw ? k * Math.pow(d, pw - 1) : k, cd = 2 * zeta * Math.sqrt(ks * meff), Fn = ks * d - cd * vn;
			if (Fn < 0) Fn = 0;
			var Ft = -mu * Fn * Math.tanh(vt / 0.01);
			contactPE += pw ? k * Math.pow(d, pw + 1) / (pw + 1) : 0.5 * k * d * d;
			var fx = Fn * nx + Ft * tx, fy = Fn * ny + Ft * ty;
			addForceAt(b, px, py, fx, fy, q_[3 * b], q_[3 * b + 1]);
			if (other >= 0) addForceAt(other, px, py, -fx, -fy, q_[3 * other], q_[3 * other + 1]);
			if (record) contactInfo.push({ b: b, o: other, x: px, y: py, nx: nx, ny: ny, Fn: Fn, Ft: Ft });
		}
		var q_ = null, v_ = null;
		function contacts(q, v, record) {
			q_ = q; v_ = v;
			var gd = model.ground, bs = model.bodies, i, k;
			if (gd && gd.pts && gd.pts.length > 1) {
				var pts = gd.pts, kk = gd.k || 2e5, z = gd.zeta == null ? 0.3 : gd.zeta, mu = gd.mu == null ? 0.8 : gd.mu;
				for (i = 0; i < N; i++) {
					var bd = bs[i]; if (!bd.contact) continue;
					var cs = [];
					if (bd.shape === "box") { var hw = bd.w / 2, hh = bd.h / 2, ca = Math.cos(q[3 * i + 2]), sa = Math.sin(q[3 * i + 2]); [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].forEach(function (p) { cs.push([q[3 * i] + ca * p[0] - sa * p[1], q[3 * i + 1] + sa * p[0] + ca * p[1], 0]); }); }
					else cs.push([q[3 * i], q[3 * i + 1], bd.r || 0.1]);
					for (var c = 0; c < cs.length; c++) {
						var cx = cs[c][0], cy = cs[c][1], R = cs[c][2], best = null;
						for (k = 0; k < pts.length - 1; k++) {
							var ax = pts[k][0], ay = pts[k][1], bx = pts[k + 1][0], by = pts[k + 1][1];
							if (cx + R < Math.min(ax, bx) - 0.01 || cx - R > Math.max(ax, bx) + 0.01) continue;
							var ex = bx - ax, ey = by - ay, l2 = ex * ex + ey * ey, tt = ((cx - ax) * ex + (cy - ay) * ey) / l2; if (tt < 0) tt = 0; if (tt > 1) tt = 1;
							var qx = ax + tt * ex, qy = ay + tt * ey, dx = cx - qx, dy = cy - qy, dist = Math.sqrt(dx * dx + dy * dy);
							/* the ground is solid below each segment: points under it count as inside */
							var side = ex * (cy - ay) - ey * (cx - ax);   // > 0 above (segments run left to right)
							var pen = side >= 0 ? R - dist : R + dist;
							if (pen > 0 && (!best || pen > best.pen)) {
								var nx, ny; if (dist > 1e-9 && side >= 0) { nx = dx / dist; ny = dy / dist; } else { var el = Math.sqrt(l2); nx = -ey / el; ny = ex / el; }
								best = { pen: pen, nx: nx, ny: ny };
							}
						}
						if (best) contactForce(i, cx - best.nx * R, cy - best.ny * R, best.nx, best.ny, best.pen, 0, kk, z, mu, -1, record);
					}
				}
			}
			if (model.discContact) {
				var dc = model.discContact, k2 = dc.k || 1e6, z2 = dc.zeta == null ? 0.05 : dc.zeta, mu2 = dc.mu || 0, p2 = dc.p || 0;
				for (i = 0; i < N; i++) {
					if (!bs[i].contact || bs[i].shape !== "disc") continue;
					for (k = i + 1; k < N; k++) {
						if (!bs[k].contact || bs[k].shape !== "disc") continue;
						var ddx = q[3 * i] - q[3 * k], ddy = q[3 * i + 1] - q[3 * k + 1], D = Math.sqrt(ddx * ddx + ddy * ddy), Rs = bs[i].r + bs[k].r;
						if (D < Rs && D > 1e-9) { var nx2 = ddx / D, ny2 = ddy / D; contactForce(i, q[3 * i] - nx2 * bs[i].r, q[3 * i + 1] - ny2 * bs[i].r, nx2, ny2, Rs - D, p2, k2, z2, mu2, k, record); }
					}
				}
			}
		}

		/* ---------- accelerations (and lambda) at a state ---------- */
		function deriv(yy, t, out, record) {
			var q = yy.subarray(0, 3 * N), v = yy.subarray(3 * N);
			forces(q, v, t, record);
			for (var i = 0; i < 3 * N; i++) acc[i] = F[i] / (i % 3 === 2 ? I[(i / 3) | 0] : m[(i / 3) | 0]);
			if (nr) {
				buildRows(q, v, t); formA(1e-11);
				for (var r = 0; r < nr; r++) rhs[r] = -RG[r] - 2 * BAUM * RCd[r] - BAUM * BAUM * RC[r] - Jdot(acc, r);
				solve(rhs);
				for (var r2 = 0; r2 < nr; r2++) lam[r2] = rhs[r2];
				addMJt(lam, acc, 1);
			}
			for (var k = 0; k < 3 * N; k++) { out[k] = v[k]; out[3 * N + k] = acc[k]; }
		}
		var k1 = new Float64Array(6 * N), k2 = new Float64Array(6 * N), k3 = new Float64Array(6 * N), k4 = new Float64Array(6 * N), tmp = new Float64Array(6 * N), dq = new Float64Array(3 * N);

		/* ---------- projection back onto the constraints ---------- */
		function project(yy, t, iters, tol) {
			if (!nr) return 0;
			var q = yy.subarray(0, 3 * N), v = yy.subarray(3 * N), err = 0;
			for (var it = 0; it < iters; it++) {
				buildRows(q, v, t); err = 0;
				for (var r = 0; r < nr; r++) { var e = Math.abs(RC[r]); if (e > err) err = e; rhs[r] = RC[r]; }
				if (err < tol) break;
				formA(1e-12); solve(rhs); dq.fill(0); addMJt(rhs, dq, 1);
				for (var i = 0; i < 3 * N; i++) q[i] -= dq[i];
			}
			buildRows(q, v, t);
			for (var r2 = 0; r2 < nr; r2++) rhs[r2] = RCd[r2];
			formA(1e-12); solve(rhs); dq.fill(0); addMJt(rhs, dq, 1);
			for (var i2 = 0; i2 < 3 * N; i2++) v[i2] -= dq[i2];
			return err;
		}
		S.project = function (iters, tol) { return project(S.y, S.t, iters || 3, tol || 1e-12); };
		/* move everything onto the constraints after an edit (velocities kept consistent) */
		S.assemble = function (keepV) {
			if (!keepV) for (var i = 3 * N; i < 6 * N; i++) S.y[i] = 0;
			var e = project(S.y, S.t, 200, 1e-11); S.syncBack(); return e;
		};

		/* ---------- one RK4 step ---------- */
		S.step = function (dt) {
			var n6 = 6 * N, y0 = S.y, t = S.t, i;
			deriv(y0, t, k1, false);
			S.work += powerNow(y0) * dt;   // power put in by drives / motors / servos / loads (rectangle rule: for the energy balance read-out only)
			for (i = 0; i < n6; i++) tmp[i] = y0[i] + 0.5 * dt * k1[i]; deriv(tmp, t + dt / 2, k2, false);
			for (i = 0; i < n6; i++) tmp[i] = y0[i] + 0.5 * dt * k2[i]; deriv(tmp, t + dt / 2, k3, false);
			for (i = 0; i < n6; i++) tmp[i] = y0[i] + dt * k3[i]; deriv(tmp, t + dt, k4, false);
			for (i = 0; i < n6; i++) y0[i] += dt / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
			S.t = t + dt;
			S.drift = project(y0, S.t, 3, 1e-12);
			S.steps++;
		};
		/* uses lam and the force elements' _T from the deriv() just done at this state */
		function powerNow(yy) {
			var q = yy.subarray(0, 3 * N), v = yy.subarray(3 * N), p = 0, rr = 0;
			model.joints.forEach(function (j) { if (j.type === "drive") p += lam[rr] * (om(j.b, v) - om(j.a, v)); rr += rowsOf(j); });
			(model.forces || []).forEach(function (f) {
				if (f.off) return;
				if (f.type === "motor" || f.type === "servo") p += (f._T || 0) * (om(f.b, v) - om(f.a, v));
				else if (f.type === "load") { var L_ = geo(f.b, f.p ? f.p[0] : 0, f.p ? f.p[1] : 0, q, v, GC), fx = f.F[0], fy = f.F[1]; if (f.oppose) { var sp = Math.sqrt(L_.vx * L_.vx + L_.vy * L_.vy), mg = Math.sqrt(fx * fx + fy * fy); fx = -mg * L_.vx / (sp + 0.02); fy = -mg * L_.vy / (sp + 0.02); } p += fx * L_.vx + fy * L_.vy; }
			});
			return p;
		}
		var tmp2 = new Float64Array(6 * N);
		/* evaluate forces, reactions and contacts at the current state (for display) */
		S.evaluate = function () { deriv(S.y, S.t, tmp2, true); buildRows(S.y.subarray(0, 3 * N), S.y.subarray(3 * N), S.t); S.contacts = contactInfo; return S; };

		/* ---------- read-outs ---------- */
		S.body = function (i) { var y2 = S.y; return { x: y2[3 * i], y: y2[3 * i + 1], a: y2[3 * i + 2], vx: y2[3 * N + 3 * i], vy: y2[3 * N + 3 * i + 1], w: y2[3 * N + 3 * i + 2] }; };
		S.point = function (b, lx, ly) { var o = {}; return geo(b, lx, ly, S.y.subarray(0, 3 * N), S.y.subarray(3 * N), o); };
		S.energy = function () {
			var y2 = S.y, ke = 0, pe = 0, se = 0, g = model.g == null ? 9.81 : model.g, i;
			for (i = 0; i < N; i++) { var vx = y2[3 * N + 3 * i], vy = y2[3 * N + 3 * i + 1], w = y2[3 * N + 3 * i + 2]; ke += 0.5 * m[i] * (vx * vx + vy * vy) + 0.5 * I[i] * w * w; pe += m[i] * g * y2[3 * i + 1]; }
			var q = y2.subarray(0, 3 * N), v = y2.subarray(3 * N);
			(model.forces || []).forEach(function (f) {
				if (f.off) return;
				if (f.type === "spring") { var A_ = geo(f.a, f.pa[0], f.pa[1], q, v, GA), B_ = geo(f.b, f.pb[0], f.pb[1], q, v, GB), L = Math.hypot(B_.x - A_.x, B_.y - A_.y); se += 0.5 * (f.k || 0) * (L - f.L0) * (L - f.L0); }
				else if (f.type === "rspring") { var rel = ang(f.b, q) - ang(f.a, q) - (f.a0 || 0); se += 0.5 * (f.k || 0) * rel * rel; }
			});
			forces(q, v, S.t, false); se += contactPE;
			return { ke: ke, pe: pe, se: se, total: ke + pe + se, work: S.work };
		};
		/* reaction of joint k: force magnitude (N) and torque (N m) where it applies */
		S.reaction = function (k) {
			var rr = 0, js = model.joints; for (var i = 0; i < k; i++) rr += rowsOf(js[i]);
			var j = js[k];
			if (j.type === "pin" || j.type === "weld") { var fx = lam[rr], fy = lam[rr + 1]; return { fx: fx, fy: fy, F: Math.hypot(fx, fy), T: j.type === "weld" ? lam[rr + 2] : 0 }; }
			if (j.type === "slider") return { F: Math.abs(lam[rr]), N: lam[rr], T: lam[rr + 1] };
			if (j.type === "rod") { var p1 = S.point(j.a, j.pa[0], j.pa[1]), p2 = S.point(j.b, j.pb[0], j.pb[1]); var L = Math.hypot(p2.x - p1.x, p2.y - p1.y); return { F: Math.abs(lam[rr] * L), T: 0, tension: -lam[rr] * L }; }
			if (j.type === "gear") return { F: Math.abs(lam[rr]), T: lam[rr] * j.ra };
			if (j.type === "drive") return { F: 0, T: lam[rr] };
			return { F: 0, T: 0 };
		};
		S.maxC = function () { buildRows(S.y.subarray(0, 3 * N), S.y.subarray(3 * N), S.t); var e = 0; for (var r = 0; r < nr; r++) e = Math.max(e, Math.abs(RC[r])); return e; };
		/* write positions / speeds back into the model (for saving, editing) */
		S.syncBack = function () { model.bodies.forEach(function (b, i) { if (i >= N) return; b.x = S.y[3 * i]; b.y = S.y[3 * i + 1]; b.a = S.y[3 * i + 2]; b.vx = S.y[3 * N + 3 * i]; b.vy = S.y[3 * N + 3 * i + 1]; b.om = S.y[3 * N + 3 * i + 2]; }); };
		return S;
	};

	/* ---------- making joints from the current positions ---------- */
	/* local coordinates of world point (px, py) on body b (b < 0: ground = world) */
	M.toLocal = function (model, b, px, py) {
		if (b < 0) return [px, py];
		var B = model.bodies[b], c = Math.cos(B.a || 0), s = Math.sin(B.a || 0), dx = px - B.x, dy = py - B.y;
		return [c * dx + s * dy, -s * dx + c * dy];
	};
	M.toWorld = function (model, b, lx, ly) {
		if (b < 0) return [lx, ly];
		var B = model.bodies[b], c = Math.cos(B.a || 0), s = Math.sin(B.a || 0);
		return [B.x + c * lx - s * ly, B.y + s * lx + c * ly];
	};
	function angOf(model, b) { return b < 0 ? 0 : (model.bodies[b].a || 0); }
	M.pin = function (model, a, b, px, py, extra) { var j = { type: "pin", a: a, b: b, pa: M.toLocal(model, a, px, py), pb: M.toLocal(model, b, px, py) }; if (extra) for (var k in extra) j[k] = extra[k]; model.joints.push(j); return j; };
	M.weld = function (model, a, b, px, py) { var j = { type: "weld", a: a, b: b, pa: M.toLocal(model, a, px, py), pb: M.toLocal(model, b, px, py), a0: angOf(model, b) - angOf(model, a) }; model.joints.push(j); return j; };
	/* slider: b moves along the world direction (ux, uy) through (px, py), measured in a's frame */
	M.slider = function (model, a, b, px, py, ux, uy) {
		var aa = angOf(model, a), c = Math.cos(aa), s = Math.sin(aa), l = Math.hypot(ux, uy) || 1;
		var j = { type: "slider", a: a, b: b, pa: M.toLocal(model, a, px, py), pb: M.toLocal(model, b, px, py), ax: [(c * ux + s * uy) / l, (-s * ux + c * uy) / l], a0: angOf(model, b) - aa };
		model.joints.push(j); return j;
	};
	M.rod = function (model, a, pa, b, pb) { var wa = M.toWorld(model, a, pa[0], pa[1]), wb = M.toWorld(model, b, pb[0], pb[1]); var j = { type: "rod", a: a, b: b, pa: pa, pb: pb, L: Math.hypot(wb[0] - wa[0], wb[1] - wa[1]) }; model.joints.push(j); return j; };
	/* gear pair (kind gear: opposite turning; belt / chain / ring: same turning) with optional carrier c */
	M.gear = function (model, a, b, ra, rb, kind, c) {
		var s = kind === "gear" ? 1 : -1, cc = c == null ? -1 : c;
		var j = { type: "gear", a: a, b: b, c: cc, ra: ra, rb: rb, s: s, kind: kind || "gear" };
		j.k0 = ra * (angOf(model, a) - angOf(model, cc)) + s * rb * (angOf(model, b) - angOf(model, cc));
		model.joints.push(j); return j;
	};
	M.drive = function (model, a, b, w, extra) { var j = { type: "drive", a: a, b: b, w: w, a0: angOf(model, b) - angOf(model, a) }; if (extra) for (var k in extra) j[k] = extra[k]; model.joints.push(j); return j; };

	/* ---------- presets ---------- */
	function base(name) { return { name: name, g: 9.81, dt: 0.001, bodies: [], joints: [], forces: [], ground: null, traces: [] }; }
	function body(model, o) { var b = { shape: "bar", m: 1, x: 0, y: 0, a: 0, vx: 0, vy: 0, om: 0 }; for (var k in o) b[k] = o[k]; model.bodies.push(b); return model.bodies.length - 1; }
	/* a bar from (x1, y1) to (x2, y2) */
	function bar(model, x1, y1, x2, y2, m, extra) { var o = { shape: "bar", L: Math.hypot(x2 - x1, y2 - y1), w: 0.04, m: m, x: (x1 + x2) / 2, y: (y1 + y2) / 2, a: Math.atan2(y2 - y1, x2 - x1) }; if (extra) for (var k in extra) o[k] = extra[k]; return body(model, o); }
	M.bar = bar; M.body = body; M.base = base;

	var PRESETS = {};
	PRESETS.chain = function (o) {
		o = o || {}; var n = o.n || 5, L = o.L || 0.4, md = base("Pendulum chain"), prev = -1, x = 0, y = 2.2;
		for (var i = 0; i < n; i++) { var b = bar(md, x, y, x + L, y, 1, { color: i }); M.pin(md, prev, b, x, y); prev = b; x += L; }
		md.view = { cx: 0, cy: 1.4, span: 2 * n * L + 0.6 }; md.dt = 0.0005;
		return md;
	};
	PRESETS.crank = function (o) {
		o = o || {}; var r = o.r || 0.1, l = o.l || 0.35, rpm = o.rpm == null ? 120 : o.rpm, md = base("Slider-crank engine"), a0 = 0.6;
		md.g = o.g == null ? 9.81 : o.g;
		var cx = r * Math.cos(a0), cy = r * Math.sin(a0), px = cx + Math.sqrt(l * l - cy * cy);
		var crank = bar(md, 0, 0, cx, cy, o.mc == null ? 2 : o.mc, { name: "Crank", color: 0, w: 0.05 });
		var rod = bar(md, cx, cy, px, 0, o.mr == null ? 0.8 : o.mr, { name: "Connecting rod", color: 1, w: 0.035 });
		var pis = body(md, { name: "Piston", shape: "box", w: 0.09, h: 0.08, m: o.mp == null ? 0.6 : o.mp, x: px, y: 0, a: 0, color: 2 });
		M.pin(md, -1, crank, 0, 0, { name: "Main bearing" });
		M.pin(md, crank, rod, cx, cy, { name: "Crank pin" });
		M.pin(md, rod, pis, px, 0, { name: "Wrist pin" });
		M.slider(md, -1, pis, px, 0, 1, 0).name = "Cylinder wall";
		M.drive(md, -1, crank, rpm * 2 * Math.PI / 60).name = "Motor";
		if (o.load) md.forces.push({ type: "load", name: "Gas / load on piston", b: pis, p: [0, 0], F: [-o.load, 0], oppose: true });
		md.view = { cx: 0.2, cy: 0, span: 0.8 }; md.cyl = { x0: px - 0.05, x1: r + l + 0.1, y: 0, h: 0.1 };
		return md;
	};
	PRESETS.fourbar = function (o) {
		o = o || {}; var a = o.a || 0.12, b = o.b || 0.38, c = o.c || 0.3, d = o.d || 0.4, rpm = o.rpm == null ? 40 : o.rpm, md = base("Four-bar linkage");
		/* closed-form start position at crank angle th */
		var th = 1.0, Ax = a * Math.cos(th), Ay = a * Math.sin(th), Dx = d, e = Math.hypot(Dx - Ax, -Ay), f = Math.atan2(-Ay, Dx - Ax);
		var g = Math.acos(Math.max(-1, Math.min(1, (b * b + e * e - c * c) / (2 * b * e)))), Bx = Ax + b * Math.cos(f + g), By = Ay + b * Math.sin(f + g);
		var crank = bar(md, 0, 0, Ax, Ay, 0.5, { name: "Crank", color: 0 });
		var coup = bar(md, Ax, Ay, Bx, By, 1, { name: "Coupler", color: 1 });
		var rock = bar(md, Dx, 0, Bx, By, 0.8, { name: "Rocker", color: 2 });
		M.pin(md, -1, crank, 0, 0, { name: "Crank pivot" }); M.pin(md, crank, coup, Ax, Ay, { name: "Crank to coupler" });
		M.pin(md, coup, rock, Bx, By, { name: "Coupler to rocker" }); M.pin(md, -1, rock, Dx, 0, { name: "Rocker pivot" });
		M.drive(md, -1, crank, rpm * 2 * Math.PI / 60).name = "Motor";
		md.traces.push({ b: coup, p: [0.05, 0.12], name: "Coupler point" });
		md.view = { cx: 0.2, cy: 0.12, span: 1.0 };
		return md;
	};
	PRESETS.gears = function (o) {
		o = o || {}; var rpm = o.rpm == null ? 60 : o.rpm, md = base("Gears, belt and chain");
		var g1 = body(md, { name: "Motor gear", shape: "disc", kind: "gear", r: 0.1, teeth: 12, m: 1, x: 0, y: 0, color: 0 });
		var g2 = body(md, { name: "Big gear + pulley", shape: "disc", kind: "gear", r: 0.2, teeth: 24, m: 3, x: 0.3, y: 0, color: 1, rims: [{ r: 0.07, kind: "pulley" }] });
		var p3 = body(md, { name: "Pulley + sprocket", shape: "disc", kind: "pulley", r: 0.16, m: 2, x: 0.95, y: 0.05, color: 2, rims: [{ r: 0.07, kind: "sprocket", teeth: 10 }] });
		var s4 = body(md, { name: "Output sprocket", shape: "disc", kind: "sprocket", r: 0.14, teeth: 20, m: 2, x: 0.95, y: -0.6, color: 3, arm: 0.12 });
		[g1, g2, p3, s4].forEach(function (b) { M.pin(md, -1, b, md.bodies[b].x, md.bodies[b].y, { name: md.bodies[b].name + " axle" }); });
		var j1 = M.gear(md, g1, g2, 0.1, 0.2, "gear"); j1.name = "Gear mesh";
		var j2 = M.gear(md, g2, p3, 0.07, 0.16, "belt"); j2.name = "Belt";
		var j3 = M.gear(md, p3, s4, 0.07, 0.14, "chain"); j3.name = "Chain";
		M.drive(md, -1, g1, rpm * 2 * Math.PI / 60).name = "Motor";
		md.forces.push({ type: "rspring", name: "Brake on output", a: -1, b: s4, k: 0, c: o.brake == null ? 2 : o.brake });
		md.view = { cx: 0.45, cy: -0.15, span: 1.6 };
		return md;
	};
	PRESETS.planet = function (o) {
		o = o || {}; var rs = 0.1, rp = 0.06, rr = rs + 2 * rp, rpm = o.rpm == null ? 60 : o.rpm, md = base("Planetary gear");
		md.g = 0;
		var sun = body(md, { name: "Sun gear", shape: "disc", kind: "gear", r: rs, teeth: 20, m: 1, x: 0, y: 0, color: 0 });
		var car = body(md, { name: "Carrier", shape: "bar", L: 2 * (rs + rp) + 0.05, w: 0.04, m: 1, x: 0, y: 0, a: 0, color: 4, carrier: 3 });
		M.pin(md, -1, sun, 0, 0, { name: "Sun axle" }); M.pin(md, -1, car, 0, 0, { name: "Carrier axle" });
		for (var i = 0; i < 3; i++) {
			var t = i * 2 * Math.PI / 3, px = (rs + rp) * Math.cos(t), py = (rs + rp) * Math.sin(t);
			var p = body(md, { name: "Planet " + (i + 1), shape: "disc", kind: "gear", r: rp, teeth: 12, m: 0.4, x: px, y: py, color: 1 });
			M.pin(md, car, p, px, py, { name: "Planet " + (i + 1) + " pin" });
			M.gear(md, sun, p, rs, rp, "gear", car).name = "Sun-planet " + (i + 1);
			if (i === 0) M.gear(md, p, -1, rp, rr, "ring", car).name = "Planet-ring";
		}
		md.ring = { x: 0, y: 0, r: rr, teeth: 44 };
		M.drive(md, -1, sun, rpm * 2 * Math.PI / 60).name = "Motor on sun";
		md.view = { cx: 0, cy: 0, span: 0.7 };
		return md;
	};
	PRESETS.car = function (o) {
		o = o || {}; var md = base("Vehicle suspension"), k = o.k || 40000, c = o.c == null ? 3000 : o.c, R = 0.3, H = 0.95;
		md.dt = 0.0005;
		var ch = body(md, { name: "Body", shape: "box", w: 2.6, h: 0.45, m: o.mass || 500, x: 0, y: H, color: 4 });
		var wheels = [];
		[-1, 1].forEach(function (side) {
			var hx = side * 1.0, wx = hx + side * 0.25, wy = R;
			var arm = bar(md, hx, H - 0.15, wx, wy + 0.0001, 8, { name: (side < 0 ? "Rear" : "Front") + " arm", color: 3, w: 0.06 });
			var wh = body(md, { name: (side < 0 ? "Rear" : "Front") + " wheel", shape: "disc", kind: "wheel", r: R, m: 20, x: wx, y: wy, color: 5, contact: true });
			M.pin(md, ch, arm, hx, H - 0.15, { name: (side < 0 ? "Rear" : "Front") + " arm pivot" });
			M.pin(md, arm, wh, wx, wy, { name: (side < 0 ? "Rear" : "Front") + " hub" });
			var top = [wx, H + 0.2];
			md.forces.push({ type: "spring", name: (side < 0 ? "Rear" : "Front") + " spring + damper", a: ch, b: arm, pa: M.toLocal(md, ch, top[0], top[1]), pb: M.toLocal(md, arm, wx, wy), k: k, c: c, L0: 0 });
			wheels.push(wh);
		});
		/* spring free length so the car sits roughly level on its tyres */
		var load = (md.bodies[0].m + 16) * 9.81 / 2;
		md.forces.forEach(function (f) { if (f.type === "spring") f.L0 = (H + 0.2 - R) + load / k; });
		md.forces.push({ type: "motor", name: "Drive motor", a: 1, b: wheels[0], T: -(o.torque == null ? 250 : o.torque), wf: -(o.speed == null ? 28 : o.speed) });
		md.ground = { pts: M.road(o.road || "bumps"), k: 1.5e5, zeta: 0.25, mu: 0.9 };
		md.follow = ch; md.H = H; md.view = { cx: 0, cy: 0.9, span: 7 };
		return md;
	};
	/* road profiles: left to right polylines */
	M.road = function (kind) {
		var p = [[-30, 0], [4, 0]], x = 4, i;
		if (kind === "flat") { p.push([400, 0]); return p; }
		if (kind === "bumps") { for (i = 0; i < 6; i++) { var b = x + 3 + i * 6; p.push([b, 0], [b + 0.25, 0.09], [b + 0.5, 0.09], [b + 0.75, 0]); } x += 3 + 6 * 6; p.push([x, 0]); for (i = 0; i < 40; i++) { var xx = x + i * 0.5; p.push([xx, 0.05 * Math.sin(xx * 3.1) + 0.04 * Math.sin(xx * 7.3)]); } x += 20; p.push([x, 0], [x + 3, 0], [x + 3.01, -0.15], [x + 8, -0.15], [x + 8.01, 0], [400, 0]); return p; }
		if (kind === "washboard") { for (i = 0; i < 300; i++) { var w = x + i * 0.4; p.push([w, 0.035 * (1 - Math.cos(2 * Math.PI * i / 2)) / 2]); } p.push([400, 0]); return p; }
		if (kind === "ramp") { p.push([10, 0], [16, 0.9], [16.05, 0], [400, 0]); return p; }
		return p.concat([[400, 0]]);
	};
	PRESETS.robot = function (o) {
		o = o || {}; var md = base("Robot arm"), L1 = 0.6, L2 = 0.5, L3 = 0.2, pay = o.payload == null ? 2 : o.payload;
		var base0 = body(md, { name: "Base", shape: "box", w: 0.3, h: 0.16, m: 10, x: 0, y: 0.08, color: 4 });
		M.weld(md, -1, base0, 0, 0.08).name = "Base bolts";
		var a1 = bar(md, 0, 0.16, 0, 0.16 + L1, 6, { name: "Upper arm", color: 0, w: 0.08 });
		var a2 = bar(md, 0, 0.16 + L1, L2, 0.16 + L1, 4, { name: "Forearm", color: 1, w: 0.06 });
		var a3 = bar(md, L2, 0.16 + L1, L2, 0.16 + L1 - L3, 1, { name: "Wrist", color: 2, w: 0.05 });
		var p = body(md, { name: "Payload", shape: "box", w: 0.12, h: 0.12, m: pay || 0.001, x: L2, y: 0.16 + L1 - L3 - 0.06, color: 3 });
		M.pin(md, base0, a1, 0, 0.16, { name: "Shoulder" }); M.pin(md, a1, a2, 0, 0.16 + L1, { name: "Elbow" }); M.pin(md, a2, a3, L2, 0.16 + L1, { name: "Wrist joint" });
		M.weld(md, a3, p, L2, 0.16 + L1 - L3 - 0.06).name = "Gripper";
		var kp = o.kp || 5000, kd = o.kd || 350;
		md.forces.push({ type: "servo", name: "Shoulder servo", a: base0, b: a1, kp: kp, kd: kd, Tmax: 400, target: Math.PI / 2 });
		md.forces.push({ type: "servo", name: "Elbow servo", a: a1, b: a2, kp: kp * 0.6, kd: kd * 0.6, Tmax: 250, target: -Math.PI / 2 });
		md.forces.push({ type: "servo", name: "Wrist servo", a: a2, b: a3, kp: kp * 0.3, kd: kd * 0.3, Tmax: 40, target: -Math.PI / 2 });
		md.robot = { L1: L1, L2: L2, L3: L3, y0: 0.16, links: [a1, a2, a3], target: [0.5, 0.45] };
		md.view = { cx: 0.25, cy: 0.6, span: 2.2 };
		return md;
	};
	/* inverse kinematics for the robot: shoulder at (0, y0), wrist pointing straight down, elbow up. Returns absolute-relative joint targets or null. */
	M.robotIK = function (R, tx, ty) {
		var wx = tx, wy = ty + R.L3, dx = wx, dy = wy - R.y0, d = Math.hypot(dx, dy), L1 = R.L1, L2 = R.L2;
		if (d > L1 + L2 - 1e-6) { var k = (L1 + L2 - 1e-6) / d; dx *= k; dy *= k; d = L1 + L2 - 1e-6; }
		if (d < Math.abs(L1 - L2) + 1e-6) return null;
		var c2 = (d * d - L1 * L1 - L2 * L2) / (2 * L1 * L2), q2 = -Math.acos(Math.max(-1, Math.min(1, c2)));
		var q1 = Math.atan2(dy, dx) - Math.atan2(L2 * Math.sin(q2), L1 + L2 * Math.cos(q2));
		var abs3 = -Math.PI / 2, q3 = abs3 - (q1 + q2);
		return [q1, q2, q3];
	};
	PRESETS.cradle = function (o) {
		o = o || {}; var n = o.n || 5, r = 0.05, L = 0.5, md = base("Newton's cradle"), up = o.up == null ? 1 : o.up;
		md.dt = 0.0001;
		for (var i = 0; i < n; i++) {
			var x = (i - (n - 1) / 2) * (2 * r + 0.0002), ang = (i < up) ? -0.6 : 0, bx = x + L * Math.sin(ang), by = 1 - L * Math.cos(ang);
			var b = body(md, { name: "Ball " + (i + 1), shape: "disc", kind: "ball", r: r, m: 0.5, x: bx, y: by, color: i, contact: true });
			M.rod(md, -1, [x, 1], b, [0, 0]).name = "String " + (i + 1);
			md.joints[md.joints.length - 1].L = L;
		}
		md.discContact = { k: 2e8, p: 1.5, zeta: o.zeta == null ? 0.0 : o.zeta, mu: 0 };   // Hertz contact of steel-like balls (F = k d^1.5)
		md.view = { cx: 0, cy: 0.65, span: 1.4 }; md.frame = { y: 1, x0: -(n / 2) * 2 * r - 0.1, x1: (n / 2) * 2 * r + 0.1 };
		return md;
	};
	PRESETS.empty = function () { var md = base("Empty: build your own"); md.ground = { pts: [[-50, 0], [50, 0]], k: 1e5, zeta: 0.3, mu: 0.7 }; md.view = { cx: 0, cy: 1, span: 4 }; return md; };
	M.PRESETS = PRESETS;
	M.PRESET_LIST = [["chain", "Pendulum chain"], ["crank", "Slider-crank engine"], ["fourbar", "Four-bar linkage"], ["gears", "Gears, belt & chain"], ["planet", "Planetary gear"], ["car", "Vehicle suspension"], ["robot", "Robot arm"], ["cradle", "Newton's cradle"], ["empty", "Empty: build your own"]];

	/* analytic checks used by the page and tests */
	M.crankPiston = function (r, l, th) { return r * Math.cos(th) + Math.sqrt(l * l - r * r * Math.sin(th) * Math.sin(th)); };
	M.grashof = function (a, b, c, d) { var s = [a, b, c, d].sort(function (x, y) { return x - y; }); return s[0] + s[3] <= s[1] + s[2]; };

	if (typeof module !== "undefined" && module.exports) module.exports = M; else root.MESMultibody = M;
})(typeof window !== "undefined" ? window : this);
