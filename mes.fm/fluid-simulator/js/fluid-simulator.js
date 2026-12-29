/* MES Fluid Simulator -- solver (pure JS, runs in the browser and in node: require('./tool_apps_src/fluid-simulator/lib.js')).
 *
 * Incompressible Navier-Stokes in 2D on a regular grid ("stable fluids", Stam 1999, with MacCormack advection):
 *     du/dt + (u . grad) u = -grad(p) / rho + nu * laplacian(u) + f          (momentum)
 *     div(u) = 0                                                             (incompressibility)
 * Units inside the solver: length = one grid cell, time = one step, velocity = cells per step, rho = 1. The page converts to the
 * nondimensional numbers people quote (Reynolds number, t* = t U / L).
 * Storage is y-UP (row j = 1 is the bottom); the renderer flips it. Every field has a one-cell ghost ring (index 0 and n+1) that carries
 * the boundary condition, so the interior is i = 1..nx, j = 1..ny and the stride is S = nx + 2.
 *
 * One step = buoyancy + (optional) vorticity confinement -> advect velocity -> implicit viscosity -> pressure projection ->
 *            advect dye and temperature with the new (divergence-free) velocity.
 * Non-Newtonian fluids (setFluid, law in rheo.js): the viscosity is worked out in every cell from the shear rate there, and the viscous step solves
 *     du/dt = div( nu(g) * (grad u + grad u^T) )       implicitly, with the full stress (not only nu * laplacian(u), which is wrong when nu varies).
 * Boundary modes: "tunnel" (inflow on the left, outflow on the right, free-slip top and bottom), "box" (no-slip walls, optional moving lid),
 * "periodic" (wraps in x and y). Solid cells (obstacles, drawn walls) are excluded from the pressure solve (Neumann) and held at zero velocity.
 */
(function (root) {
	"use strict";
	var RH = null; function rheo() { return RH || (RH = typeof module !== "undefined" && module.exports ? require("./rheo.js") : root.MESRheo); }

	function Fluid(nx, ny) {
		this.nx = nx; this.ny = ny; this.S = nx + 2;
		var n = this.N = this.S * (ny + 2);
		function A() { return new Float32Array(n); }
		this.u = A(); this.v = A(); this.r = A(); this.g = A(); this.b = A(); this.T = A();
		this.q = A(); this.div = A();
		this.G = [A(), A(), A(), A(), A(), A()];     // advection output
		this.H = [A(), A(), A(), A(), A(), A()];     // forward (semi-Lagrangian) pass
		this.shape = new Uint8Array(n); this.user = new Uint8Array(n); this.solid = new Uint8Array(n);
		this.nb = new Uint8Array(n); this.cnt = new Uint8Array(n);
		this.mode = "tunnel"; this.U = 1.5; this.lidU = 1.5;
		this.nu = 0; this.n = 1; this.Y = 0; this.g0 = 1; this.vis = null; this.gam = null; this.visMax = 40; this.gx = 0;   // n, Y, g0: see rheo.js; vis = viscosity in each cell; gx = a steady push to the right
		this.vort = 0; this.beta = 0; this.fade = 0; this.cool = 0.004;
		this.mac = true; this.macGain = 0.75; this.iters = 40; this.omega = 1.85; this.rake = true;
		this.time = 0; this.steps = 0;
		this.rakeCol = new Float32Array((ny + 2) * 3);
		this.probe = null; this.pv = []; this.cross = []; this.pvPrev = 0;
		this.ghostFix = true;
		this.rebuild();
	}

	/* ---------------- geometry ---------------- */
	Fluid.prototype.rebuild = function () {
		var nx = this.nx, ny = this.ny, S = this.S, i, j, k, m = this.mode;
		for (k = 0; k < this.N; k++) this.solid[k] = this.shape[k] | this.user[k];
		var per = m === "periodic", tun = m === "tunnel";
		for (j = 1; j <= ny; j++) for (i = 1; i <= nx; i++) {
			k = j * S + i; var bits = 0, c = 0;
			if (this.solid[k]) { this.nb[k] = 0; this.cnt[k] = 0; continue; }
			if (i > 1 ? !this.solid[k - 1] : per) { bits |= 1; c++; }
			if (i < nx ? !this.solid[k + 1] : (per || tun)) { bits |= 2; c++; }
			if (j > 1 ? !this.solid[k - S] : per) { bits |= 4; c++; }
			if (j < ny ? !this.solid[k + S] : per) { bits |= 8; c++; }
			this.nb[k] = bits; this.cnt[k] = c;
		}
		this.dirichlet = per ? false : tun;   // outflow fixes the pressure; a closed or periodic domain only knows it up to a constant
		// the rake: bands of coloured dye entering at the inflow
		var bandH = Math.max(3, Math.round(ny / 24));
		for (j = 0; j <= ny + 1; j++) {
			var band = Math.floor((j - 1) / bandH), on = band >= 0 && band % 3 === 1, hue = (Math.floor(band / 3) % 8) / 8;
			var c3 = on ? hsv(0.52 + hue * 0.62, 0.55, 1) : [0, 0, 0];
			this.rakeCol[j * 3] = c3[0]; this.rakeCol[j * 3 + 1] = c3[1]; this.rakeCol[j * 3 + 2] = c3[2];
		}
		this.bndVel(); this.zeroSolid();
	};
	function hsv(h, s, v) {
		h = ((h % 1) + 1) % 1; var i = Math.floor(h * 6), f = h * 6 - i, p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
		return [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i % 6];
	}
	Fluid.prototype.zeroSolid = function () {
		var S = this.S, nx = this.nx, ny = this.ny, i, j, k;
		for (j = 1; j <= ny; j++) for (i = 1; i <= nx; i++) { k = j * S + i; if (this.solid[k]) { this.u[k] = this.v[k] = this.r[k] = this.g[k] = this.b[k] = this.T[k] = 0; this.q[k] = 0; } }
	};
	/* shapes are in fractions of the height / width: cx, cy = centre (0..1), size = diameter / side as a fraction of the height */
	Fluid.prototype.setShape = function (o) {
		var nx = this.nx, ny = this.ny, S = this.S, i, j, k;
		this.shape.fill(0);
		if (o && o.kind && o.kind !== "none") {
			var cx = o.cx * nx, cy = o.cy * ny, D = o.size * ny, r = D / 2, ang = (o.angle || 0) * Math.PI / 180, ca = Math.cos(ang), sa = Math.sin(ang);
			var parts = o.kind === "tandem" ? [[cx, cy + 0.0 * ny], [cx + 2.2 * D, cy + 0.04 * ny]] : o.kind === "pair" ? [[cx, cy + 0.65 * D], [cx, cy - 0.65 * D]] : [[cx, cy]];
			for (j = 1; j <= ny; j++) for (i = 1; i <= nx; i++) {
				var x = i - 0.5, y = j - 0.5, hit = false;
				for (var pI = 0; pI < parts.length && !hit; pI++) {
					var dx = x - parts[pI][0], dy = y - parts[pI][1];
					if (o.kind === "square") hit = Math.abs(dx) <= r && Math.abs(dy) <= r;
					else if (o.kind === "plate") { var lx = dx * ca + dy * sa, ly = -dx * sa + dy * ca; hit = Math.abs(lx) <= D * 0.9 && Math.abs(ly) <= Math.max(1.2, D * 0.045); }
					else if (o.kind === "wedge") { var wx = dx / (D * 0.9) + 0.5; hit = wx >= 0 && wx <= 1 && Math.abs(dy) <= r * (1 - wx) * 1.0 + 0.0; }
					else hit = dx * dx + dy * dy <= r * r;   // cylinder, tandem, pair
				}
				if (hit) this.shape[j * S + i] = 1;
			}
		}
		this.rebuild();
	};
	Fluid.prototype.paintSolid = function (cx, cy, rad, val) {
		var S = this.S, i0 = Math.max(1, Math.floor(cx - rad)), i1 = Math.min(this.nx, Math.ceil(cx + rad)), j0 = Math.max(1, Math.floor(cy - rad)), j1 = Math.min(this.ny, Math.ceil(cy + rad));
		for (var j = j0; j <= j1; j++) for (var i = i0; i <= i1; i++) { var dx = i - 0.5 - cx, dy = j - 0.5 - cy; if (dx * dx + dy * dy <= rad * rad) this.user[j * S + i] = val ? 1 : 0; }
		this.rebuild();
	};
	Fluid.prototype.clearUser = function () { this.user.fill(0); this.rebuild(); };
	Fluid.prototype.clearFields = function () {
		this.u.fill(0); this.v.fill(0); this.r.fill(0); this.g.fill(0); this.b.fill(0); this.T.fill(0); this.q.fill(0); this.div.fill(0); this.dv2 = null; if (this.vis) this.vis.fill(0);
		this.time = 0; this.steps = 0; this.pv = []; this.cross = []; this.pvPrev = 0;
		this.bndVel(); this.bndScalar(this.r, 0); this.bndScalar(this.g, 1); this.bndScalar(this.b, 2); this.bndScalar(this.T, -1);
	};

	/* ---------------- boundary conditions ---------------- */
	function wrap(a, nx, ny, S) {
		var i, j;
		for (j = 1; j <= ny; j++) { a[j * S] = a[j * S + nx]; a[j * S + nx + 1] = a[j * S + 1]; }
		for (i = 0; i <= nx + 1; i++) { a[i] = a[ny * S + i]; a[(ny + 1) * S + i] = a[S + i]; }
	}
	Fluid.prototype.bndVel = function () {
		var u = this.u, v = this.v, nx = this.nx, ny = this.ny, S = this.S, m = this.mode, i, j;
		if (m === "periodic") { wrap(u, nx, ny, S); wrap(v, nx, ny, S); return; }
		for (j = 1; j <= ny; j++) {
			var a = j * S, b = a + nx + 1;
			if (m === "tunnel") { u[a] = this.U; v[a] = 0; u[b] = u[b - 1]; v[b] = v[b - 1]; }
			else { u[a] = -u[a + 1]; v[a] = -v[a + 1]; u[b] = -u[b - 1]; v[b] = -v[b - 1]; }
		}
		for (i = 0; i <= nx + 1; i++) {
			var bt = i, tp = (ny + 1) * S + i, bi = S + i, ti = ny * S + i;
			if (m === "tunnel") { u[bt] = u[bi]; v[bt] = -v[bi]; u[tp] = u[ti]; v[tp] = -v[ti]; }
			else { u[bt] = -u[bi]; v[bt] = -v[bi]; u[tp] = 2 * this.lidU - u[ti]; v[tp] = -v[ti]; }
		}
	};
	Fluid.prototype.bndScalar = function (a, ch) {
		var nx = this.nx, ny = this.ny, S = this.S, m = this.mode, i, j;
		if (m === "periodic") { wrap(a, nx, ny, S); return; }
		for (j = 1; j <= ny; j++) {
			var l = j * S, r = l + nx + 1;
			a[l] = m === "tunnel" ? (ch >= 0 && this.rake ? this.rakeCol[j * 3 + ch] : 0) : a[l + 1];
			a[r] = a[r - 1];
		}
		for (i = 0; i <= nx + 1; i++) { a[i] = a[S + i]; a[(ny + 1) * S + i] = a[ny * S + i]; }
	};

	/* ---------------- advection (semi-Lagrangian, optionally MacCormack-corrected) ---------------- */
	function advect(sim, ins, outs, au, av) {
		var nx = sim.nx, ny = sim.ny, S = sim.S, solid = sim.solid, nf = ins.length, H = sim.H, mac = sim.mac, i, j, k, f;
		var xmax = nx + 0.5, ymax = ny + 0.5, gain = sim.macGain;
		for (j = 1; j <= ny; j++) for (i = 1; i <= nx; i++) {
			k = j * S + i;
			if (solid[k]) { for (f = 0; f < nf; f++) H[f][k] = 0; continue; }
			var x = i - au[k], y = j - av[k];
			x = x < 0.5 ? 0.5 : x > xmax ? xmax : x; y = y < 0.5 ? 0.5 : y > ymax ? ymax : y;
			var i0 = x | 0, j0 = y | 0, sx = x - i0, sy = y - j0, k0 = j0 * S + i0, w00 = (1 - sx) * (1 - sy), w10 = sx * (1 - sy), w01 = (1 - sx) * sy, w11 = sx * sy;
			for (f = 0; f < nf; f++) { var a = ins[f]; H[f][k] = w00 * a[k0] + w10 * a[k0 + 1] + w01 * a[k0 + S] + w11 * a[k0 + S + 1]; }
		}
		if (!mac) { for (f = 0; f < nf; f++) outs[f].set(H[f]); return; }
		for (j = 1; j <= ny; j++) for (i = 1; i <= nx; i++) {
			k = j * S + i;
			if (solid[k]) { for (f = 0; f < nf; f++) outs[f][k] = 0; continue; }
			var x1 = i - au[k], y1 = j - av[k];
			x1 = x1 < 0.5 ? 0.5 : x1 > xmax ? xmax : x1; y1 = y1 < 0.5 ? 0.5 : y1 > ymax ? ymax : y1;
			var i1 = x1 | 0, j1 = y1 | 0, kk = j1 * S + i1;
			var xb = i + au[k], yb = j + av[k];
			xb = xb < 0.5 ? 0.5 : xb > xmax ? xmax : xb; yb = yb < 0.5 ? 0.5 : yb > ymax ? ymax : yb;
			var ib = xb | 0, jb = yb | 0, sxb = xb - ib, syb = yb - jb, kb = jb * S + ib, b00 = (1 - sxb) * (1 - syb), b10 = sxb * (1 - syb), b01 = (1 - sxb) * syb, b11 = sxb * syb;
			for (f = 0; f < nf; f++) {
				var src = ins[f], h = H[f], fwd = h[k];
				var back = b00 * h[kb] + b10 * h[kb + 1] + b01 * h[kb + S] + b11 * h[kb + S + 1];
				var c = fwd + 0.5 * gain * (src[k] - back);
				var p0 = src[kk], p1 = src[kk + 1], p2 = src[kk + S], p3 = src[kk + S + 1];
				var lo = p0 < p1 ? p0 : p1, hi = p0 < p1 ? p1 : p0; if (p2 < lo) lo = p2; if (p2 > hi) hi = p2; if (p3 < lo) lo = p3; if (p3 > hi) hi = p3;
				outs[f][k] = c < lo ? lo : c > hi ? hi : c;
			}
		}
	}

	/* ---------------- forces, viscosity, projection ---------------- */
	Fluid.prototype.addBuoyancy = function () {
		var S = this.S, nx = this.nx, ny = this.ny, beta = this.beta, T = this.T, v = this.v, i, j, k;
		for (j = 1; j <= ny; j++) for (i = 1; i <= nx; i++) { k = j * S + i; v[k] += beta * T[k]; }
	};
	Fluid.prototype.confine = function () {
		var S = this.S, nx = this.nx, ny = this.ny, u = this.u, v = this.v, w = this.div, i, j, k, eps = this.vort;
		for (j = 1; j <= ny; j++) for (i = 1; i <= nx; i++) { k = j * S + i; w[k] = 0.5 * ((v[k + 1] - v[k - 1]) - (u[k + S] - u[k - S])); }
		var fx = this._fx || (this._fx = new Float32Array(this.N)), fy = this._fy || (this._fy = new Float32Array(this.N));
		for (j = 2; j < ny; j++) for (i = 2; i < nx; i++) {
			k = j * S + i; if (this.solid[k]) { fx[k] = fy[k] = 0; continue; }
			var gx = 0.5 * (Math.abs(w[k + 1]) - Math.abs(w[k - 1])), gy = 0.5 * (Math.abs(w[k + S]) - Math.abs(w[k - S])), len = Math.sqrt(gx * gx + gy * gy) + 1e-6;
			fx[k] = eps * (gy / len) * w[k]; fy[k] = -eps * (gx / len) * w[k];
		}
		for (j = 2; j < ny; j++) for (i = 2; i < nx; i++) { k = j * S + i; if (!this.solid[k]) { u[k] += fx[k]; v[k] += fy[k]; } }
	};
	/* n = flow index, Y = yield stress ratio, g0 = reference shear rate (per step), at which the viscosity is nu */
	Fluid.prototype.setFluid = function (n, Y, g0) { this.n = n; this.Y = Y || 0; this.g0 = g0 || 1; if (n !== 1 || Y) { if (!this.vis) this.vis = new Float32Array(this.N); } else this.vis = null; };
	/* shear rate sqrt(2 S:S) in every fluid cell */
	Fluid.prototype.shear = function () {
		var S = this.S, nx = this.nx, ny = this.ny, u = this.u, v = this.v, g = this.gam || (this.gam = new Float32Array(this.N)), i, j, k;
		for (j = 1; j <= ny; j++) for (i = 1; i <= nx; i++) { k = j * S + i; if (this.solid[k]) { g[k] = 0; continue; } var a = 0.5 * (u[k + 1] - u[k - 1]), b = 0.5 * (v[k + S] - v[k - S]), c = 0.5 * (u[k + S] - u[k - S] + v[k + 1] - v[k - 1]); g[k] = Math.sqrt(2 * a * a + 2 * b * b + c * c); }
		return g;
	};
	/* the viscosity of each cell from the shear rate; averaged with the last step (in the logarithm), or a shear-thickening fluid flips between thick and thin from step to step */
	Fluid.prototype.viscosity = function () {
		var S = this.S, nx = this.nx, ny = this.ny, g = this.shear(), m = this.vis, ratio = rheo().ratio, nu = this.nu, n = this.n, Y = this.Y, g0 = this.g0, cap = this.visMax, top = 0, i, j, k;
		for (j = 1; j <= ny; j++) for (i = 1; i <= nx; i++) { k = j * S + i; var t = nu * ratio(g[k] / g0, n, Y); if (t > cap) t = cap; if (m[k] > 0) t = Math.sqrt(t * m[k]); m[k] = t; if (t > top) top = t; }
		if (this.mode === "periodic") wrap(m, nx, ny, S); else { for (j = 1; j <= ny; j++) { m[j * S] = m[j * S + 1]; m[j * S + nx + 1] = m[j * S + nx]; } for (i = 0; i <= nx + 1; i++) { m[i] = m[S + i]; m[(ny + 1) * S + i] = m[ny * S + i]; } }
		return top;
	};
	/* implicit step with a viscosity that differs from cell to cell. Faces use the mean of their two cells, which keeps the system symmetric and positive, so over-relaxed Gauss-Seidel always settles. */
	Fluid.prototype.diffuseVar = function () {
		var top = this.viscosity(), S = this.S, nx = this.nx, ny = this.ny, solid = this.solid, m = this.vis, u = this.u, v = this.v, u0 = this.H[0], v0 = this.H[1], its = Math.min(26, Math.max(6, Math.round(6 + 3.5 * Math.sqrt(top)))), om = top > 0.5 ? 1.45 : 1, it, i, j, k, f, box = this.mode === "box", tun = this.mode === "tunnel";
		u0.set(u); v0.set(v); this.visIts = its; var W = this.warm();
		for (it = 0; it < its; it++) {
			for (f = 0; f < ny; f++) {
				j = it & 1 ? ny - f : f + 1;
				for (i = 1; i <= nx; i++) {
					k = j * S + i; if (solid[k]) continue;
					var c = m[k], mw = solid[k - 1] ? c : m[k - 1], me = solid[k + 1] ? c : m[k + 1], ms = solid[k - S] ? c : m[k - S], mn = solid[k + S] ? c : m[k + S];
					var w = 0.5 * (c + mw), e = 0.5 * (c + me), s = 0.5 * (c + ms), n = 0.5 * (c + mn);
					var cu = 0.25 * (mn * (v[k + S + 1] - v[k + S - 1]) - ms * (v[k - S + 1] - v[k - S - 1])), cv = 0.25 * (me * (u[k + 1 + S] - u[k + 1 - S]) - mw * (u[k - 1 + S] - u[k - 1 - S]));
					/* next to an outer wall the ghost cell mirrors this very cell (ghost = C - u), so it belongs in the diagonal; left as a neighbour it lags one round behind and a thick fluid never comes to rest in the corners.
					   The cross terms reach round the corner there and are left out. */
					var du = 1 + 2 * (w + e) + s + n, dv = 1 + w + e + 2 * (s + n), au = 0, av = 0;
					if (box) {
						if (i === 1) { du += 2 * w; dv += w; au += 2 * w * u[k]; av += w * v[k]; } else if (i === nx) { du += 2 * e; dv += e; au += 2 * e * u[k]; av += e * v[k]; }
						if (j === 1) { du += s; dv += 2 * s; au += s * u[k]; av += 2 * s * v[k]; } else if (j === ny) { du += n; dv += 2 * n; au += n * u[k]; av += 2 * n * v[k]; }
						if (i === 1 || i === nx || j === 1 || j === ny) cu = cv = 0;
					} else if (tun) { if (j === 1) { dv += 2 * s; av += 2 * s * v[k]; } else if (j === ny) { dv += 2 * n; av += 2 * n * v[k]; } if (i === 1 || i === nx || j === 1 || j === ny) cu = cv = 0; }
					u[k] += om * ((u0[k] + 2 * (w * u[k - 1] + e * u[k + 1]) + s * u[k - S] + n * u[k + S] + cu + au) / du - u[k]);
					v[k] += om * ((v0[k] + w * v[k - 1] + e * v[k + 1] + 2 * (s * v[k - S] + n * v[k + S]) + cv + av) / dv - v[k]);
				}
			}
			this.bndVel();
		}
		this.keepWarm(W, u0, v0);
	};
	/* start the viscous solve from what it did in the last step. Without this a thick fluid, which a few rounds cannot settle, comes out far too runny (a ketchup channel ran 3 times too fast);
	   with it a steady flow is exact however few the rounds. */
	Fluid.prototype.warm = function () { var w = this.dv2 || (this.dv2 = [new Float32Array(this.N), new Float32Array(this.N)]), u = this.u, v = this.v, a = w[0], b = w[1], k; for (k = 0; k < this.N; k++) if (!this.solid[k]) { u[k] += a[k]; v[k] += b[k]; } this.bndVel(); return w; };
	Fluid.prototype.keepWarm = function (w, u0, v0) { var u = this.u, v = this.v, a = w[0], b = w[1], k; for (k = 0; k < this.N; k++) { a[k] = u[k] - u0[k]; b[k] = v[k] - v0[k]; } };
	/* the spread of shear rates in the picture now, as ratios to g0: [10%, middle, 90%] */
	Fluid.prototype.shearRange = function () { var g = this.shear(), a = [], k; for (k = this.S + 1; k < this.N; k += 5) if (!this.solid[k] && k % this.S > 0 && k % this.S <= this.nx) a.push(g[k]); a.sort(function (x, y) { return x - y; }); var self = this; return [0.1, 0.5, 0.9].map(function (q) { return a.length ? a[Math.floor(q * (a.length - 1))] / self.g0 : 0; }); };
	Fluid.prototype.diffuse = function () {
		var a = this.nu, S = this.S, nx = this.nx, ny = this.ny, solid = this.solid, d = 1 + 4 * a, comps = [this.u, this.v], c, it, i, j, k, x0 = this.H[0], its = a < 0.3 ? 6 : Math.min(26, Math.round(8 + 4 * a)), W = null, u0 = this.H[0], v0 = this.H[1];   // a thick fluid needs more rounds and a warm start
		if (a >= 0.3) { u0.set(this.u); v0.set(this.v); W = this.warm(); }
		for (c = 0; c < 2; c++) {
			var x = comps[c]; if (W) x0 = c ? v0 : u0; else x0.set(x);
			for (it = 0; it < its; it++) {
				for (j = 1; j <= ny; j++) for (i = 1; i <= nx; i++) { k = j * S + i; if (solid[k]) continue; x[k] = (x0[k] + a * (x[k - 1] + x[k + 1] + x[k - S] + x[k + S])) / d; }
				if (it % 3 === 2 || it === its - 1) this.bndVel();
			}
		}
		if (W) this.keepWarm(W, u0, v0);
	};
	Fluid.prototype.project = function () {
		var S = this.S, nx = this.nx, ny = this.ny, u = this.u, v = this.v, q = this.q, div = this.div, nb = this.nb, cnt = this.cnt, i, j, k, it, color, per = this.mode === "periodic";
		for (j = 1; j <= ny; j++) for (i = 1; i <= nx; i++) { k = j * S + i; div[k] = nb[k] || cnt[k] ? 0.5 * ((u[k + 1] - u[k - 1]) + (v[k + S] - v[k - S])) : 0; }
		if (per) wrap(q, nx, ny, S);
		var om = this.omega, iters = this.iters;
		for (it = 0; it < iters; it++) {
			for (color = 0; color < 2; color++) {
				for (j = 1; j <= ny; j++) {
					for (i = 1 + ((j + color) & 1); i <= nx; i += 2) {
						k = j * S + i; var m = nb[k]; if (!m) continue;
						var s = 0;
						if (m & 1) s += q[k - 1]; if (m & 2) s += q[k + 1]; if (m & 4) s += q[k - S]; if (m & 8) s += q[k + S];
						q[k] += om * ((s - div[k]) / cnt[k] - q[k]);
					}
				}
				if (per) wrap(q, nx, ny, S);
			}
		}
		if (!this.dirichlet) {   // closed / periodic: pressure only matters up to a constant, pin the mean to 0
			var sum = 0, n = 0; for (j = 1; j <= ny; j++) for (i = 1; i <= nx; i++) { k = j * S + i; if (cnt[k]) { sum += q[k]; n++; } }
			if (n) { var mean = sum / n; for (j = 0; j <= ny + 1; j++) for (i = 0; i <= nx + 1; i++) q[j * S + i] -= mean; }
		}
		for (j = 1; j <= ny; j++) for (i = 1; i <= nx; i++) {
			k = j * S + i; var mm = nb[k]; if (!cnt[k]) continue;
			var pl = mm & 1 ? q[k - 1] : q[k], pr = mm & 2 ? q[k + 1] : q[k], pb = mm & 4 ? q[k - S] : q[k], pt = mm & 8 ? q[k + S] : q[k];
			u[k] -= 0.5 * (pr - pl); v[k] -= 0.5 * (pt - pb);
		}
		this.zeroSolid(); this.bndVel();
	};

	/* ---------------- one step ---------------- */
	Fluid.prototype.step = function () {
		var nx = this.nx, ny = this.ny, S = this.S, i, j, k;
		if (this.beta) this.addBuoyancy();
		if (this.vort > 0) this.confine();
		this.bndVel();
		// velocity
		var G = this.G, outV = [G[0], G[1]];
		advect(this, [this.u, this.v], outV, this.u, this.v);
		var tu = this.u, tv = this.v; this.u = G[0]; this.v = G[1]; G[0] = tu; G[1] = tv;
		this.bndVel();
		if (this.gx) for (k = 0; k < this.N; k++) if (!this.solid[k]) this.u[k] += this.gx;
		if (this.nu > 1e-5) { if (this.vis) this.diffuseVar(); else this.diffuse(); }
		this.project();
		// dye + temperature ride the new velocity
		var ins = [this.r, this.g, this.b, this.T], outs = [G[2], G[3], G[4], G[5]];
		advect(this, ins, outs, this.u, this.v);
		this.r = outs[0]; this.g = outs[1]; this.b = outs[2]; this.T = outs[3]; G[2] = ins[0]; G[3] = ins[1]; G[4] = ins[2]; G[5] = ins[3];
		var fade = 1 - this.fade, cool = 1 - this.cool, r = this.r, g = this.g, b = this.b, T = this.T;
		if (fade < 1 || cool < 1) for (j = 1; j <= ny; j++) for (i = 1; i <= nx; i++) { k = j * S + i; r[k] *= fade; g[k] *= fade; b[k] *= fade; T[k] *= cool; }
		this.bndScalar(this.r, 0); this.bndScalar(this.g, 1); this.bndScalar(this.b, 2); this.bndScalar(this.T, -1);
		this.steps++; this.time += 1;
		if (this.probe) this.sampleProbe();
	};

	/* vortex-shedding frequency from the sign changes of the cross-stream velocity at a probe point */
	Fluid.prototype.sampleProbe = function () {
		var p = this.probe, k = Math.round(p.y) * this.S + Math.round(p.x), v = this.v[k];
		if (this.pvPrev <= 0 && v > 0 && this.steps > 2) this.cross.push(this.steps - v / (v - this.pvPrev));   // upward zero crossing: one per period
		this.pvPrev = v; this.lastProbe = v;
		if (this.cross.length > 24) this.cross.shift();
	};
	/* period (steps) from the last few upward crossings, or 0 while there is not enough data */
	Fluid.prototype.period = function () {
		var c = this.cross, n = c.length; if (n < 5) return 0;
		var use = Math.min(n, 8), span = c[n - 1] - c[n - use], per = span / (use - 1);
		var last = c[n - 1] - c[n - 2]; return Math.abs(last - per) / per < 0.25 ? per : 0;
	};

	/* ---------------- user input ---------------- */
	Fluid.prototype.splat = function (x, y, dvx, dvy, rad, col, heat) {
		var S = this.S, i0 = Math.max(1, Math.floor(x - 3 * rad)), i1 = Math.min(this.nx, Math.ceil(x + 3 * rad)), j0 = Math.max(1, Math.floor(y - 3 * rad)), j1 = Math.min(this.ny, Math.ceil(y + 3 * rad)), r2 = rad * rad;
		for (var j = j0; j <= j1; j++) for (var i = i0; i <= i1; i++) {
			var k = j * S + i; if (this.solid[k]) continue;
			var dx = i - 0.5 - x, dy = j - 0.5 - y, w = Math.exp(-(dx * dx + dy * dy) / (2 * r2));
			this.u[k] += dvx * w; this.v[k] += dvy * w;
			if (col) { this.r[k] = Math.min(1.5, this.r[k] + col[0] * w); this.g[k] = Math.min(1.5, this.g[k] + col[1] * w); this.b[k] = Math.min(1.5, this.b[k] + col[2] * w); }
			if (heat) this.T[k] = Math.min(1.5, this.T[k] + heat * w);
		}
	};

	/* ---------------- diagnostics ---------------- */
	Fluid.prototype.stats = function () {
		var S = this.S, nx = this.nx, ny = this.ny, u = this.u, v = this.v, i, j, k, ke = 0, n = 0, vmax = 0, wmax = 0, dmax = 0;
		for (j = 1; j <= ny; j++) for (i = 1; i <= nx; i++) {
			k = j * S + i; if (this.solid[k]) continue;
			var s2 = u[k] * u[k] + v[k] * v[k]; ke += 0.5 * s2; n++; if (s2 > vmax) vmax = s2;
			var w = Math.abs(0.5 * ((v[k + 1] - v[k - 1]) - (u[k + S] - u[k - S]))); if (w > wmax && !(this.nb[k] !== 15 && this.mode !== "periodic")) wmax = w;
			var d = Math.abs(0.5 * ((u[k + 1] - u[k - 1]) + (v[k + S] - v[k - S]))); if (d > dmax) dmax = d;
		}
		return { ke: n ? ke / n : 0, vmax: Math.sqrt(vmax), wmax: wmax, divmax: dmax, cells: n };
	};

	/* ---------------- initial conditions ---------------- */
	Fluid.prototype.initTaylorGreen = function (amp) {
		var S = this.S, nx = this.nx, ny = this.ny;
		for (var j = 1; j <= ny; j++) for (var i = 1; i <= nx; i++) {
			var x = 2 * Math.PI * (i - 0.5) / nx, y = 2 * Math.PI * (j - 0.5) / ny, k = j * S + i;
			this.u[k] = amp * Math.sin(x) * Math.cos(y); this.v[k] = -amp * Math.cos(x) * Math.sin(y);
		}
		this.bndVel();
	};
	Fluid.prototype.initShear = function (amp) {   // two layers sliding past each other + a small wiggle: Kelvin-Helmholtz rolls
		var S = this.S, nx = this.nx, ny = this.ny, th = ny * 0.02 + 1;
		for (var j = 1; j <= ny; j++) for (var i = 1; i <= nx; i++) {
			var k = j * S + i, y = j - 0.5, x = i - 0.5, a = Math.tanh((y - ny * 0.25) / th) - Math.tanh((y - ny * 0.75) / th) - 1;
			this.u[k] = amp * a;
			this.v[k] = 0.05 * amp * Math.sin(4 * Math.PI * x / nx) * (Math.exp(-Math.pow((y - ny * 0.25) / (ny * 0.04), 2)) + Math.exp(-Math.pow((y - ny * 0.75) / (ny * 0.04), 2)));
			var up = y > ny * 0.25 && y < ny * 0.75;
			this.r[k] = up ? 0.15 : 0.95; this.g[k] = up ? 0.8 : 0.45; this.b[k] = up ? 1 : 0.15;
		}
		this.bndVel(); this.bndScalar(this.r, 0); this.bndScalar(this.g, 1); this.bndScalar(this.b, 2);
	};
	Fluid.prototype.initVortices = function (gamma, sep) {   // two same-sign vortices: they orbit and merge
		var S = this.S, nx = this.nx, ny = this.ny, sig = ny * 0.07, cx = nx / 2, cy = ny / 2, vs = [[cx - sep * ny / 2, cy, gamma], [cx + sep * ny / 2, cy, gamma]];
		for (var j = 1; j <= ny; j++) for (var i = 1; i <= nx; i++) {
			var k = j * S + i, x = i - 0.5, y = j - 0.5, uu = 0, vv = 0;
			for (var n = 0; n < 2; n++) {
				var dx = x - vs[n][0], dy = y - vs[n][1], r2 = dx * dx + dy * dy + 1e-9, f = vs[n][2] / (2 * Math.PI * r2) * (1 - Math.exp(-r2 / (sig * sig)));
				uu += -dy * f; vv += dx * f;
				var core = Math.exp(-r2 / (2 * sig * sig));
				if (n === 0) { this.r[k] += 1.0 * core; this.g[k] += 0.35 * core; this.b[k] += 0.1 * core; } else { this.r[k] += 0.1 * core; this.g[k] += 0.7 * core; this.b[k] += 1.0 * core; }
			}
			this.u[k] = uu; this.v[k] = vv;
		}
		this.bndVel(); this.bndScalar(this.r, 0); this.bndScalar(this.g, 1); this.bndScalar(this.b, 2);
	};
	/* flow between two plates: the first and the last row are wall, x wraps. U = the peak speed wanted; the push comes from the exact solution. Vertical stripes of dye show the shape of the flow. */
	Fluid.prototype.initChannel = function (U, keep) {
		var S = this.S, nx = this.nx, ny = this.ny, h = (ny - 1) / 2, R = rheo(), i, j, k;
		if (!keep) { for (i = 1; i <= nx; i++) { this.shape[S + i] = 1; this.shape[ny * S + i] = 1; } this.rebuild(); }
		this.half = h; this.wallT = R.channelT(U / (this.g0 * h), this.n, this.Y); this.gx = this.wallT * this.nu * this.g0 / h;
		if (!keep) { for (j = 2; j < ny; j++) for (i = 1; i <= nx; i++) this.u[j * S + i] = U; this.bndVel(); this.stripes(); }
	};
	Fluid.prototype.stripes = function () { var S = this.S, nx = this.nx, i, j, k, w = Math.max(3, Math.round(nx / 40)); for (j = 2; j < this.ny; j++) for (i = 1; i <= nx; i++) { k = j * S + i; var b = Math.floor((i - 1) / (nx / 5)), on = (i - 1) - b * nx / 5 < w, c = hsv(0.5 + b * 0.13, 0.55, 1); this.r[k] = on ? c[0] : 0; this.g[k] = on ? c[1] : 0; this.b[k] = on ? c[2] : 0; } wrap(this.r, nx, this.ny, S); wrap(this.g, nx, this.ny, S); wrap(this.b, nx, this.ny, S); };
	/* exact speed at the row j of that channel (cells per step) */
	Fluid.prototype.channelExact = function (j) { return this.g0 * this.half * rheo().channel((j - (this.ny + 1) / 2) / this.half, this.wallT, this.n, this.Y); };
	Fluid.prototype.initLayers = function (kind) {   // dye pattern to watch mixing in a closed box
		var S = this.S, nx = this.nx, ny = this.ny;
		for (var j = 1; j <= ny; j++) for (var i = 1; i <= nx; i++) {
			var k = j * S + i, x = (i - 0.5) / nx, y = (j - 0.5) / ny, band = kind === "stripes" ? Math.floor(y * 8) % 2 === 0 : x < 0.5;
			var c = hsv(0.55 + (kind === "stripes" ? Math.floor(y * 8) * 0.05 : (x < 0.5 ? 0 : 0.3)), 0.5, 1);
			if (band) { this.r[k] = c[0] * 0.9; this.g[k] = c[1] * 0.9; this.b[k] = c[2] * 0.9; } else { this.r[k] = 0.05; this.g[k] = 0.05; this.b[k] = 0.08; }
		}
		this.bndScalar(this.r, 0); this.bndScalar(this.g, 1); this.bndScalar(this.b, 2);
	};
	/* start a tunnel at its inflow speed so the first frames are not a long empty transient */
	Fluid.prototype.initUniform = function (U, kick) {
		var S = this.S, nx = this.nx, ny = this.ny;
		for (var j = 1; j <= ny; j++) for (var i = 1; i <= nx; i++) { var k = j * S + i; if (!this.solid[k]) { this.u[k] = U; this.v[k] = kick ? kick * Math.sin(2 * Math.PI * i / nx) * Math.exp(-Math.pow((j - ny / 2) / (ny * 0.2), 2)) : 0; } }
		this.bndVel();
	};

	/* ---------------- rendering into an RGBA buffer at grid resolution (y flipped) ---------------- */
	function lerp3(stops, t) {
		t = t < 0 ? 0 : t > 1 ? 1 : t; var n = stops.length - 1, x = t * n, i = Math.min(n - 1, x | 0), f = x - i, a = stops[i], b = stops[i + 1];
		return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
	}
	var VIRIDIS = [[10, 8, 40], [60, 40, 130], [30, 130, 140], [70, 190, 110], [250, 230, 40]];
	var DIVERGE = [[40, 120, 255], [10, 40, 110], [8, 10, 16], [120, 36, 10], [255, 150, 40]];   // negative = blue, zero = dark, positive = orange
	var THICK = [[255, 226, 120], [226, 128, 60], [96, 52, 92], [48, 74, 150], [150, 214, 255]];   // yellow = thin, dark = usual, pale blue = thick
	Fluid.prototype.render = function (data, view, opt) {
		opt = opt || {};
		var S = this.S, nx = this.nx, ny = this.ny, u = this.u, v = this.v, i, j, k, o, c, scale;
		var bg = opt.light ? [244, 246, 250] : [8, 11, 18], solidC = opt.light ? [90, 98, 112] : [88, 98, 118];
		var Uref = Math.max(0.2, this.U);
		if (view === "vort") {
			var wsum = 0, wn = 0; for (j = 2; j < ny; j++) for (i = 2; i < nx; i++) { k = j * S + i; if (this.nb[k] === 15 || this.mode === "periodic") { wsum += Math.abs(v[k + 1] - v[k - 1] - u[k + S] + u[k - S]) * 0.5; wn++; } }
			var wm = wn ? wsum / wn : 0; this._wm = this._wm ? this._wm * 0.97 + wm * 0.03 : wm; scale = 1 / Math.max(1e-4, this._wm * 3.2);
		} else if (view === "thick" && !this.gam) this.shear();
		if (view === "pressure") {
			var pm = 0; for (j = 1; j <= ny; j++) for (i = 1; i <= nx; i++) { var pq = Math.abs(this.q[j * S + i]); if (pq > pm) pm = pq; }
			this._pm = this._pm ? this._pm * 0.97 + pm * 0.03 : pm; scale = 1 / Math.max(1e-4, this._pm * 0.7);
		}
		for (j = 1; j <= ny; j++) {
			o = ((ny - j) * nx) * 4;
			for (i = 1; i <= nx; i++, o += 4) {
				k = j * S + i;
				if (this.solid[k]) { var hid = opt.hideShape && this.shape[k] && !this.user[k], sc = hid ? bg : solidC; data[o] = sc[0]; data[o + 1] = sc[1]; data[o + 2] = sc[2]; data[o + 3] = 255; continue; }
				if (view === "smoke") {
					var t = this.T[k] * 0.35, rr, gg, bb;
					if (opt.light) { rr = 255 - 255 * Math.min(1, this.g[k] * 0.7 + this.b[k] * 0.7) * 0.9; gg = 255 - 255 * Math.min(1, this.r[k] * 0.7 + this.b[k] * 0.7) * 0.9; bb = 255 - 255 * Math.min(1, this.r[k] * 0.7 + this.g[k] * 0.7) * 0.9; }
					else { rr = bg[0] + (255 - bg[0]) * (1 - Math.exp(-1.6 * this.r[k] - 1.2 * t)); gg = bg[1] + (255 - bg[1]) * (1 - Math.exp(-1.6 * this.g[k] - 0.6 * t)); bb = bg[2] + (255 - bg[2]) * (1 - Math.exp(-1.6 * this.b[k])); }
					data[o] = rr; data[o + 1] = gg; data[o + 2] = bb;
				} else if (view === "speed") {
					c = lerp3(VIRIDIS, Math.sqrt(u[k] * u[k] + v[k] * v[k]) / (Uref * 1.8)); data[o] = c[0]; data[o + 1] = c[1]; data[o + 2] = c[2];
				} else if (view === "vort") {
					var w = 0.5 * ((v[k + 1] - v[k - 1]) - (u[k + S] - u[k - S]));
					c = lerp3(DIVERGE, 0.5 + 0.5 * Math.max(-1, Math.min(1, w * scale))); data[o] = c[0]; data[o + 1] = c[1]; data[o + 2] = c[2];
				} else if (view === "thick") {   // viscosity against the usual one, logarithmic: 1/10 .. 10 times
					c = lerp3(THICK, 0.5 + 0.5 * Math.log((this.vis ? this.vis[k] : this.nu) / Math.max(1e-6, this.nu) || 1) / Math.LN10); data[o] = c[0]; data[o + 1] = c[1]; data[o + 2] = c[2];
				} else {
					c = lerp3(DIVERGE, 0.5 + 0.5 * Math.max(-1, Math.min(1, this.q[k] * scale))); data[o] = c[0]; data[o + 1] = c[1]; data[o + 2] = c[2];
				}
				data[o + 3] = 255;
			}
		}
	};

	/* ---------------- presets ---------------- */
	/* size = obstacle diameter (or the box height) as a fraction of the grid height; Re is based on U and that length. */
	var PRESETS = [
		{ id: "cylinder", name: "Cylinder in a wind tunnel", group: "Wind tunnel", mode: "tunnel", aspect: 2, shape: { kind: "cylinder", cx: 0.22, cy: 0.5, size: 0.2 }, U: 1.4, Re: 200, view: "smoke", vort: 0, lref: 0.2, probe: [3.2, 0.5],
		  note: "Water or air flowing past a round post. Above Re ≈ 47 the wake becomes unstable and sheds a Kármán vortex street: alternating swirls, the same effect that makes wires sing and bridges sway. Watch the Strouhal number settle near 0.2." },
		{ id: "square", name: "Square block", group: "Wind tunnel", mode: "tunnel", aspect: 2, shape: { kind: "square", cx: 0.22, cy: 0.5, size: 0.2 }, U: 1.4, Re: 200, view: "smoke", vort: 0, lref: 0.2, probe: [3.2, 0.5],
		  note: "A sharp-cornered block: the flow separates at the corners at any speed, so the wake is wider and shedding is stronger than behind a cylinder." },
		{ id: "plate", name: "Flat plate at an angle (stall)", group: "Wind tunnel", mode: "tunnel", aspect: 2, shape: { kind: "plate", cx: 0.25, cy: 0.5, size: 0.2, angle: 18 }, U: 1.4, Re: 300, view: "vort", vort: 0, lref: 0.36, probe: [3.0, 0.5],
		  note: "A thin plate tilted into the wind, like a crude wing. Try the angle: at small angles the flow hugs the plate, at larger ones it separates and the plate stalls." },
		{ id: "tandem", name: "Two cylinders in a row", group: "Wind tunnel", mode: "tunnel", aspect: 2, shape: { kind: "tandem", cx: 0.16, cy: 0.5, size: 0.14 }, U: 1.4, Re: 200, view: "smoke", vort: 0, lref: 0.14, probe: [3.0, 0.5],
		  note: "The second cylinder sits in the first one's wake, so the two interact: the flow it sees is already turbulent and the pattern is more irregular." },
		{ id: "pair", name: "Two cylinders side by side", group: "Wind tunnel", mode: "tunnel", aspect: 2, shape: { kind: "pair", cx: 0.22, cy: 0.5, size: 0.14 }, U: 1.4, Re: 200, view: "smoke", vort: 0, lref: 0.14, probe: [3.0, 0.5],
		  note: "Wakes from two neighbours merge and flip between patterns: a classic small CFD puzzle." },
		{ id: "wedge", name: "Wedge", group: "Wind tunnel", mode: "tunnel", aspect: 2, shape: { kind: "wedge", cx: 0.22, cy: 0.5, size: 0.24 }, U: 1.4, Re: 250, view: "vort", vort: 0, lref: 0.24, probe: [3.0, 0.5],
		  note: "A triangular body pointing into the flow. A pointed nose splits the flow cleanly; the blunt back sheds vortices." },
		{ id: "tunnel", name: "Empty tunnel (draw your own)", group: "Wind tunnel", mode: "tunnel", aspect: 2, shape: null, U: 1.4, Re: 300, view: "smoke", vort: 0, lref: 0.2, probe: [3.2, 0.5], draw: true,
		  note: "Nothing in the way yet. Choose Draw wall and paint obstacles with your finger or mouse." },
		{ id: "cavity", name: "Lid-driven cavity", group: "Closed box", mode: "box", aspect: 1, shape: null, U: 1.2, Re: 400, view: "smoke", vort: 0, lref: 1, probe: null, init: "stripes", lid: true,
		  note: "A box whose top lid slides sideways, dragging the fluid into a big rotating eddy with small corner eddies. The standard test problem every CFD code is checked against (Re 100, 400, 1000)." },
		{ id: "stir", name: "Stir a tank", group: "Closed box", mode: "box", aspect: 1, shape: null, U: 1.2, Re: 800, view: "smoke", vort: 0.1, lref: 1, probe: null, init: "halves", lid: false, still: true,
		  note: "A closed tank of two coloured liquids. Drag to stir: viscosity (low Re) calms the swirls quickly, high Re keeps them going and stretches the colours into thin filaments." },
		{ id: "plume", name: "Rising hot plume", group: "Closed box", mode: "box", aspect: 1, shape: null, U: 1.2, Re: 3000, view: "smoke", vort: 0.35, lref: 1, probe: null, lid: false, still: true, beta: 0.012, heat: true,
		  note: "A heater on the floor warms the fluid; hot fluid is lighter, rises and curls into mushroom-shaped puffs. Drag to add heat anywhere." },
		{ id: "channel", name: "Flow between two plates (plug or parabola)", group: "Periodic box", mode: "periodic", aspect: 2, shape: null, U: 1.0, Re: 40, view: "smoke", vort: 0, lref: 1, probe: null, init: "channel", still: true, channel: true,
		  note: "A fluid pushed between two walls, like paste in a tube. The stripes of dye bend into the shape of the flow. Water and honey make a parabola. Ketchup and toothpaste slide as a plug, sheared only near the walls. Oobleck comes to a point. The dashed line is the exact answer." },
		{ id: "shear", name: "Kelvin–Helmholtz rolls", group: "Periodic box", mode: "periodic", aspect: 2, shape: null, U: 1.0, Re: 2000, view: "smoke", vort: 0, lref: 1, probe: null, init: "shear", still: true,
		  note: "Two layers slide past each other and the boundary between them rolls up into spirals: the same billows seen in clouds, ocean layers and on Jupiter." },
		{ id: "merge", name: "Two vortices merging", group: "Periodic box", mode: "periodic", aspect: 1, shape: null, U: 1.0, Re: 3000, view: "vort", vort: 0, lref: 1, probe: null, init: "vortices", still: true,
		  note: "Two swirls spinning the same way orbit each other, then fuse into one bigger swirl. This is also how large eddies form in 2D turbulence." },
		{ id: "taylor", name: "Taylor–Green vortex (exact answer)", group: "Periodic box", mode: "periodic", aspect: 1, shape: null, U: 0.3, Re: 60, view: "vort", vort: 0, lref: 1, probe: null, init: "taylor", still: true, exact: true,
		  note: "A checkerboard of swirls that has a known exact solution: it just fades away, its energy dropping like exp(−4νk²t). The page compares the simulation with that curve so you can see how accurate the solver is." }
	];
	var BYID = {}; PRESETS.forEach(function (p) { BYID[p.id] = p; });

	/* viscosity in cells^2 per step from a Reynolds number: nu = U * L / Re */
	function nuFor(U, Lcells, Re) { return U * Lcells / Math.max(1, Re); }
	/* exact kinetic-energy ratio of the Taylor-Green vortex after time t (steps) in a periodic box of nx cells: E(t)/E(0) = exp(-4 nu k^2 t), k = 2 pi / nx */
	function taylorEnergy(nu, nx, t) { var k = 2 * Math.PI / nx; return Math.exp(-4 * nu * k * k * t); }

	var API = { Fluid: Fluid, THICK: THICK, PRESETS: PRESETS, BYID: BYID, nuFor: nuFor, taylorEnergy: taylorEnergy, hsv: hsv };
	if (typeof module !== "undefined" && module.exports) module.exports = API; else root.MESFluid = API;
})(typeof window !== "undefined" ? window : globalThis);

/* Newtonian and non-Newtonian fluids (global MESRheo): the law, the everyday presets and the exact channel flow. Pure; shared by /fluid-simulator and /3d-fluid-simulator.
 * Tests: node tool_apps_src/fluid-simulator-tests.js. Notes: claude-notes/fluid-simulator.md
 *
 * Herschel-Bulkley, written with ratios so that it works in cells and steps as well as in real units:
 *     nu(g) / nu0 = r^(n - 1) + Y * (1 - exp(-M r)) / r,     r = shear rate / reference shear rate
 * n = 1, Y = 0: Newtonian. n < 1: shear-thinning. n > 1: shear-thickening. Y > 0: yield stress (Y = yield stress / (nu0 * reference shear rate)).
 * The exponential is Papanastasiou's smoothing: below the yield stress the fluid is not a true solid but creeps like something extremely thick.
 * The ratio is kept between LO and HI, because no grid solver can use an infinite viscosity. */
(function (root) {
	"use strict";
	var LO = 0.02, HI = 60, M = 60;
	function ratio(r, n, Y) {
		if (n === 1 && !Y) return 1; if (r < 1e-6) r = 1e-6;
		var v = n === 1 ? 1 : Math.pow(r, n - 1); if (Y) v += Y * (1 - Math.exp(-M * r)) / r;
		return v < LO ? LO : v > HI ? HI : v;
	}
	function stress(r, n, Y) { return ratio(r, n, Y) * r; }   // shear stress / (nu0 * reference shear rate)
	function kind(n, Y) { return Y > 0 ? "yield" : n < 0.98 ? "thin" : n > 1.02 ? "thick" : "newton"; }
	var KINDS = {
		newton: ["Newtonian", "The thickness never changes. Stir gently or hard: it stays the same."],
		thin: ["Shear-thinning", "The harder you push it, the runnier it gets. At rest it is thick."],
		thick: ["Shear-thickening", "The harder you push it, the thicker it gets. Moved slowly, it flows."],
		yield: ["Yield stress", "It sits still like a solid until you push hard enough. Then it flows."]
	};
	/* Re = the Reynolds number the 2D page starts with; nu3 = thickness in the 3D box (cells^2 per step). real = usual figures; recipes, brands and temperatures differ a lot. */
	var FLUIDS = [
		{ id: "water", name: "Water", icon: "💧", n: 1, Y: 0, Re: 1000, nu3: 0.01, real: "about 0.001 Pa·s", note: "Newtonian and thin: it swirls easily and keeps moving. Air, alcohol and thin oil behave the same way." },
		{ id: "honey", name: "Honey", icon: "🍯", n: 1, Y: 0, Re: 10, nu3: 2, real: "about 2 to 10 Pa·s, thousands of times water", note: "Very thick, yet still close to Newtonian: stirring harder does not make it thinner. Thick and non-Newtonian are not the same thing." },
		{ id: "paint", name: "Paint", icon: "🎨", n: 0.5, Y: 0, Re: 60, nu3: 0.6, real: "roughly 10 Pa·s at rest, below 1 Pa·s under the brush", note: "Shear-thinning: thin under the moving brush, thick again on the wall, so it drips less. Blood and shampoo thin in the same way." },
		{ id: "ketchup", name: "Ketchup", icon: "🍅", n: 0.4, Y: 1, Re: 60, nu3: 0.6, real: "starts to flow at roughly 10 to 30 Pa", note: "It has a yield stress and it thins: it sits in the bottle, then rushes out once you shake or hit it." },
		{ id: "toothpaste", name: "Toothpaste", icon: "🪥", n: 0.6, Y: 4, Re: 40, nu3: 0.9, real: "starts to flow at roughly 100 Pa or more", note: "A strong yield stress: it keeps its shape on the brush, and slides out of the tube as a plug." },
		{ id: "oobleck", name: "Cornstarch in water (oobleck)", icon: "🥣", n: 1.8, Y: 0, Re: 60, nu3: 0.6, real: "runny when moved slowly, almost solid when hit", note: "Shear-thickening: it pours slowly, but turns stiff when you punch or stir it fast. That is how people run across a pool of it." }
	];
	var BYID = {}; FLUIDS.forEach(function (f) { BYID[f.id] = f; });
	function match(n, Y) { return FLUIDS.filter(function (f) { return f.id !== "honey" && Math.abs(f.n - n) < 0.005 && Math.abs(f.Y - Y) < 0.005; })[0] || null; }

	/* Exact steady flow between two plates that stand still, driven by a push G per volume. h = half the gap, T = G h / (nu0 g0) = wall stress ratio.
	 * u(y) / (g0 h) = n / ((n + 1) T) * [ (T - Y)^((n+1)/n) - max(0, T |y|/h - Y)^((n+1)/n) ]: a parabola for n = 1, Y = 0; a flat plug in the middle for Y > 0. */
	function channel(s, T, n, Y) { if (T <= Y) return 0; var e = (n + 1) / n, a = T * Math.min(1, Math.abs(s)) - Y; return n / ((n + 1) * T) * (Math.pow(T - Y, e) - (a > 0 ? Math.pow(a, e) : 0)); }
	// the wall stress ratio that gives the peak speed P (in units of g0 h)
	function channelT(P, n, Y) { var a = Y, b = Y + 1, i; while (channel(0, b, n, Y) < P && b < 1e6) b *= 2; for (i = 0; i < 60; i++) { var m = (a + b) / 2; if (channel(0, m, n, Y) < P) a = m; else b = m; } return (a + b) / 2; }

	var API = { LO: LO, HI: HI, ratio: ratio, stress: stress, kind: kind, KINDS: KINDS, FLUIDS: FLUIDS, BYID: BYID, match: match, channel: channel, channelT: channelT };
	if (typeof module !== "undefined" && module.exports) module.exports = API; else root.MESRheo = API;
})(typeof window !== "undefined" ? window : globalThis);

/* The "What kind of fluid?" box of the 2D and 3D fluid simulators: fluid chips, the viscosity / stress graph with a drag handle, two sliders. window.MESRheoUI(opts); the law is in rheo.js.
 * opts: {host, get() -> {fl, n, Y}, set({fl, n, Y}), range() -> [10%, middle, 90%] of the shear rates in the picture} */
(function () {
	"use strict";
	var R = window.MESRheo;
	// the stress graph shows the ideal law; the solver caps the thickness at 60x, which would draw a false dip next to zero
	function push(r, s) { return s.Y + Math.pow(r, s.n); }
	window.MESRheoUI = function (o) {
		var host = o.host, view = "visc", hover = null, drag = false, W = 480, H = 292, L = 54, T = 16, RT = 14, B = 46, live = null;
		host.classList.add("rh");
		host.innerHTML = '<h2 class="rh-h">What kind of fluid?</h2><div class="rh-chips" role="group" aria-label="Fluid">' + R.FLUIDS.map(function (f) { return '<button type="button" class="tu-chip" data-fl="' + f.id + '">' + f.icon + " " + f.name + "</button>"; }).join("") + "</div>" +
			'<div class="rh-cols"><div class="rh-g"><div class="rh-seg" role="group" aria-label="What the graph shows"><button type="button" data-g="visc">Thickness</button><button type="button" data-g="stress">Push needed</button></div><svg viewBox="0 0 ' + W + " " + H + '" role="img"></svg><p class="rh-read" aria-live="off"></p></div>' +
			'<div class="rh-t"><p class="rh-kind"></p><p class="rh-note"></p>' +
			'<label class="rh-f"><span>Flow index n: <b data-v="n"></b></span><input type="range" data-s="n" min="0.2" max="2" step="0.05"><small>Below 1 it thins when pushed, 1 is Newtonian, above 1 it thickens.</small></label>' +
			'<label class="rh-f"><span>Yield stress: <b data-v="Y"></b></span><input type="range" data-s="Y" min="0" max="5" step="0.1"><small>The push it takes before it flows at all.</small></label></div></div>';
		var svg = host.querySelector("svg"), read = host.querySelector(".rh-read");
		function lx(r) { return L + (Math.log(r) / Math.LN10 + 2) / 4 * (W - L - RT); } function ly(v) { return T + (2 - Math.log(v) / Math.LN10) / 4 * (H - T - B); }
		var SX = 3, SY = 6; function sx(r) { return L + r / SX * (W - L - RT); } function sy(v) { return T + (1 - Math.min(v, SY) / SY) * (H - T - B); }
		function fmt(v) { return v >= 10 ? Math.round(v) : +v.toFixed(v < 1 ? 2 : 1); }
		function draw() {
			var s = o.get(), h = "", i, r, d = "", V = view === "visc", X = V ? lx : sx, Y = V ? ly : sy, y0 = H - B;
			if (V) [[.01, "1/100"], [.1, "1/10"], [1, "1"], [10, "10"], [100, "100"]].forEach(function (t) { h += '<path class="g" d="M' + lx(t[0]) + " " + T + "V" + y0 + "M" + L + " " + ly(t[0]) + "H" + (W - RT) + '"/><text x="' + lx(t[0]) + '" y="' + (y0 + 16) + '" text-anchor="middle">' + t[1] + '×</text><text x="' + (L - 6) + '" y="' + (ly(t[0]) + 4) + '" text-anchor="end">' + t[1] + "×</text>"; });
			else { for (i = 0; i <= SX; i++) h += '<path class="g" d="M' + sx(i) + " " + T + "V" + y0 + '"/><text x="' + sx(i) + '" y="' + (y0 + 16) + '" text-anchor="middle">' + i + "×</text>"; for (i = 0; i <= SY; i += 2) h += '<path class="g" d="M' + L + " " + sy(i) + "H" + (W - RT) + '"/><text x="' + (L - 6) + '" y="' + (sy(i) + 4) + '" text-anchor="end">' + i + "×</text>"; }
			h += '<text class="ax" x="' + (L + W - RT) / 2 + '" y="' + (H - 8) + '" text-anchor="middle">How fast it is sheared (shear rate) →</text><text class="ax" x="14" y="' + (T + y0) / 2 + '" text-anchor="middle" transform="rotate(-90 14 ' + (T + y0) / 2 + ')">' + (V ? "Thickness (viscosity)" : "Push needed (stress)") + "</text>";
			if (live && live[2] > 0) { var a = Math.max(V ? .01 : 0, Math.min(V ? 100 : SX, live[0])), b = Math.max(V ? .01 : 0, Math.min(V ? 100 : SX, live[2])); h += '<rect class="band" x="' + X(a) + '" y="' + T + '" width="' + Math.max(2, X(b) - X(a)) + '" height="' + (y0 - T) + '"/>'; }
			h += V ? '<path class="ref" d="M' + lx(.01) + " " + ly(1) + "H" + lx(100) + '"/>' : '<path class="ref" d="M' + sx(0) + " " + sy(0) + "L" + sx(SX) + " " + sy(SX) + '"/>';
			for (i = 0; i <= 160; i++) { r = V ? Math.pow(10, -2 + i / 40) : SX * i / 160 + 1e-4; var v = V ? R.ratio(r, s.n, s.Y) : push(r, s); if (!V && v > SY) break; d += (i ? "L" : "M") + X(r).toFixed(1) + " " + Y(Math.max(.01, v)).toFixed(1); }
			h += '<path class="cv" d="' + d + '"/>';
			if (live && live[1] > 0) { var m = Math.max(V ? .01 : 0, Math.min(V ? 100 : SX, live[1])); h += '<circle class="now" cx="' + X(m) + '" cy="' + Y(V ? R.ratio(m, s.n, s.Y) : Math.min(SY, push(m, s))) + '" r="5"/>'; }
			if (hover != null) h += '<path class="cur" d="M' + X(hover) + " " + T + "V" + y0 + '"/>';
			var hx = V ? lx(10) : sx(0), hy = V ? ly(R.ratio(10, s.n, s.Y)) : sy(s.Y); h += '<circle class="hd" cx="' + hx + '" cy="' + hy + '" r="11"/><path class="hv" d="M' + (hx - 4) + " " + (hy - 2) + "l4 -4l4 4M" + (hx - 4) + " " + (hy + 2) + 'l4 4l4 -4"/>'; svg.innerHTML = h; svg.setAttribute("aria-label", (V ? "Viscosity" : "Shear stress") + " against shear rate. " + R.KINDS[R.kind(s.n, s.Y)][0] + ".");
			if (hover != null) { var q = R.ratio(hover, s.n, s.Y), p = Math.abs(q - 1) < .03 ? "as thick as usual" : q > 1 ? fmt(q) + "× thicker than usual" : fmt(1 / q) + "× thinner than usual"; read.textContent = V ? "Sheared at " + fmt(hover) + "× the usual rate it is " + p + "." : "To shear it at " + fmt(hover) + "× the usual rate, push " + fmt(push(hover, s)) + "× as hard as usual."; }
			else read.textContent = "Drag the round handle to " + (V ? "bend the curve" : "raise the yield stress") + ". Dashed: a Newtonian fluid. Shaded: what the picture shows now.";
		}
		function paint() {
			var s = o.get(), f = R.BYID[s.fl], k = R.KINDS[R.kind(s.n, s.Y)]; host.querySelectorAll("[data-fl]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.fl === s.fl)); }); host.querySelectorAll("[data-g]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.g === view)); });
			host.querySelector(".rh-kind").innerHTML = "<b>" + k[0] + ".</b> " + k[1]; host.querySelector(".rh-note").textContent = f ? f.name + ": " + f.note + " Real figures: " + f.real + "." : "Pick a fluid above, or make your own with the sliders.";
			host.querySelector('[data-v="n"]').textContent = s.n.toFixed(2); host.querySelector('[data-v="Y"]').textContent = s.Y ? s.Y.toFixed(1) + "×" : "none"; host.querySelector('[data-s="n"]').value = s.n; host.querySelector('[data-s="Y"]').value = s.Y; draw();
		}
		function change(n, Y) { o.set({ fl: "", n: Math.round(Math.max(.2, Math.min(2, n)) * 20) / 20, Y: Math.round(Math.max(0, Math.min(5, Y)) * 10) / 10 }); paint(); }
		host.addEventListener("click", function (e) { var b = e.target.closest("[data-fl]"), g = e.target.closest("[data-g]"); if (b) { var f = R.BYID[b.dataset.fl]; o.set({ fl: f.id, n: f.n, Y: f.Y }); paint(); } if (g) { view = g.dataset.g; hover = null; paint(); } });
		host.querySelectorAll("[data-s]").forEach(function (i) { i.addEventListener("input", function () { var s = o.get(); if (i.dataset.s === "n") change(+i.value, s.Y); else change(s.n, +i.value); }); });
		function at(e) { var r = svg.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H]; }
		function onHandle(p) { var s = o.get(), hx = view === "visc" ? lx(10) : sx(0), hy = view === "visc" ? ly(R.ratio(10, s.n, s.Y)) : sy(s.Y); return Math.hypot(p[0] - hx, p[1] - hy) < 26; }
		function toHandle(p) { var s = o.get(), v = Math.max(0, Math.min(1, (p[1] - T) / (H - T - B))); if (view === "visc") { var q = Math.pow(10, 2 - 4 * v) - s.Y / 10; change(1 + Math.log(Math.max(.05, q)) / Math.LN10, s.Y); } else change(s.n, (1 - v) * SY); }
		svg.addEventListener("pointerdown", function (e) { if (onHandle(at(e))) { drag = true; hover = null; try { svg.setPointerCapture(e.pointerId); } catch (x) {} e.preventDefault(); } });
		svg.addEventListener("pointermove", function (e) { var p = at(e); if (drag) { toHandle(p); return; } var t = (p[0] - L) / (W - L - RT); svg.style.cursor = onHandle(p) ? "ns-resize" : "default"; hover = t < 0 || t > 1 ? null : view === "visc" ? Math.pow(10, -2 + 4 * t) : Math.max(.01, SX * t); draw(); });
		["pointerup", "pointercancel"].forEach(function (n) { svg.addEventListener(n, function () { drag = false; }); }); svg.addEventListener("pointerleave", function () { hover = null; draw(); });
		svg.addEventListener("touchstart", function (e) { var t = e.touches[0]; if (t && onHandle(at(t))) e.preventDefault(); }, { passive: false });   // the handle, and only the handle, keeps the page from scrolling
		return { paint: paint, live: function () { if (drag || !host.getClientRects().length) return; live = o.range(); draw(); } };
	};
})();

/* MES Fluid Simulator -- mes.fm/fluid-simulator
 * UI around MESFluid (lib.js: the Navier-Stokes solver). Scenarios, live stirring / heating / wall drawing, four views (smoke, spin, speed, pressure),
 * Reynolds-number slider, readouts (flow-through time, top speed, vortex-shedding Strouhal number, energy / probe trace), share links,
 * localStorage mes-fluid-simulator:v1. All maths lives in lib.js (node-tested: tool_apps_src/fluid-simulator-tests.js).
 */
(function () {
	"use strict";
	var $ = function (id) { return document.getElementById(id); };
	var root = $("fl");
	if (!root) return;
	var F = window.MESFluid;
	var KEY = "mes-fluid-simulator:v1";
	function sget() { try { return JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { return {}; } }
	function sset(o) { try { var c = sget(); for (var k in o) c[k] = o[k]; localStorage.setItem(KEY, JSON.stringify(c)); } catch (e) {} }
	function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function fmt(x, d) { return (+x).toFixed(d); }
	var coarse = window.matchMedia && matchMedia("(pointer: coarse)").matches;

	var saved = sget(), q = new URLSearchParams(location.search);
	var cfg = {
		preset: F.BYID[q.get("p")] ? q.get("p") : (F.BYID[saved.preset] ? saved.preset : "cylinder"),
		res: [64, 96, 128, 192].indexOf(+(q.get("res") || saved.res)) >= 0 ? +(q.get("res") || saved.res) : (coarse ? 64 : 96),
		speed: [0.5, 1, 2, 3].indexOf(+saved.speed) >= 0 ? +saved.speed : 2,
		view: /^(smoke|vort|speed|pressure|thick)$/.test(q.get("v") || saved.view || "") ? (q.get("v") || saved.view) : null,
		arrows: q.get("a") === "1" || (q.get("a") == null && !!saved.arrows),
		brush: "push", mac: saved.mac !== false, rake: saved.rake !== false
	};
	var fromLink = !!q.get("p"), RH = window.MESRheo, fluid = { fl: "", n: 1, Y: 0 }, box = null;   // fluid: what the "What kind of fluid?" box says; it stays when the scenario changes
	(function () { var f = RH.BYID[q.get("fl")], n = parseFloat(q.get("n")), Y = parseFloat(q.get("ys")); if (f) fluid = { fl: f.id, n: f.n, Y: f.Y }; else if (isFinite(n) || isFinite(Y)) fluid = { fl: "", n: isFinite(n) ? Math.max(0.2, Math.min(2, n)) : 1, Y: isFinite(Y) ? Math.max(0, Math.min(5, Y)) : 0 }; })();

	var canvas = $("fl-canvas"), ctx = canvas.getContext("2d"), off = document.createElement("canvas"), offctx = off.getContext("2d"), img = null;
	var sim = null, P = null, par = null, nx = 0, ny = 0, running = true, acc = 0, lastT = 0, view = "smoke";
	var hist = [], histT = 0, e0 = 0, vmaxS = 0, frameN = 0, cursor = null, hue = 0.55;

	/* ---------- scenario setup ---------- */
	function lrefCells() {
		if (par.shape && par.shape.kind !== "none") return par.shape.size * ny * (par.shape.kind === "plate" ? 1.8 : 1);
		return ny * (P.lref || 1);
	}
	function refU() { return P.mode === "tunnel" ? par.U : (P.mode === "box" && P.lid ? par.U : P.U); }
	function updateNu() {
		sim.nu = F.nuFor(refU(), lrefCells(), par.re); sim.setFluid(fluid.n, fluid.Y, Math.max(0.05, refU()) / lrefCells());
		if (P.channel) sim.initChannel(P.U, true);
	}
	function reToSlider(re) { return Math.round(1000 * Math.log(Math.max(10, Math.min(5000, re)) / 10) / Math.log(500)); }
	function sliderToRe(t) { return 10 * Math.pow(500, t / 1000); }
	function niceRe(re) { return re < 100 ? Math.round(re) : re < 1000 ? Math.round(re / 5) * 5 : Math.round(re / 50) * 50; }

	function load(id, ov) {
		ov = ov || {};
		P = F.BYID[id]; cfg.preset = id;
		ny = cfg.res; nx = Math.round(cfg.res * P.aspect);
		sim = new F.Fluid(nx, ny); sim.mac = cfg.mac; sim.rake = cfg.rake;
		par = {
			re: ov.re != null ? ov.re : fluid.fl && !P.exact ? RH.BYID[fluid.fl].Re : P.Re, U: ov.U || P.U, vort: ov.vort != null ? ov.vort : (P.vort || 0), beta: ov.beta != null ? ov.beta : (P.beta || 0), fade: ov.fade != null ? !!ov.fade : P.mode === "tunnel",
			shape: P.shape ? { kind: ov.ob || P.shape.kind, cx: P.shape.cx, cy: P.shape.cy, size: ov.sz || P.shape.size, angle: ov.ang != null ? ov.ang : (P.shape.angle || 0) } : (P.draw ? { kind: ov.ob || "none", cx: 0.22, cy: 0.5, size: ov.sz || 0.2, angle: ov.ang != null ? ov.ang : 18 } : null)
		};
		if (par.shape) par.shape.cx = shapeCx(par.shape.kind);
		sim.mode = P.mode; sim.U = par.U; sim.lidU = P.lid ? par.U : 0; sim.vort = par.vort; sim.beta = par.beta; sim.fade = par.fade ? (P.mode === "tunnel" ? 0.006 : 0.004) : 0;
		applyShape(true);
		sim.clearFields(); initFields();
		view = cfg.view || P.view;
		hist = []; histT = 0; e0 = 0; vmaxS = 0; frameN = 0;
		$("fl-preset").value = id;
		sizeCanvas(); paintUi(); paintViews(); updateNu(); if (P.channel) { sim.initChannel(P.U); e0 = sim.stats().ke; } readouts(true); draw(); if (box) { box.paint(); box.live(); }
	}
	function shapeCx(kind) { return kind === "tandem" ? 0.16 : kind === "plate" ? 0.25 : 0.22; }
	function applyShape(silent) {
		var s = par.shape; sim.setShape(s && s.kind !== "none" ? s : null);
		if (s && s.kind !== "none" && P.probe) {
			var D = s.size * ny, off0 = s.kind === "tandem" ? 2.2 * D : 0;
			sim.probe = { x: Math.min(nx - 2, s.cx * nx + off0 + P.probe[0] * D), y: P.probe[1] * ny + 0.35 * D };
		} else sim.probe = null;
		sim.cross = []; sim.pvPrev = 0;
		if (!silent) { sim.zeroSolid(); updateNu(); }
	}
	function initFields() {
		var U = par.U;
		if (P.mode === "tunnel") sim.initUniform(U, 0.05);
		else if (P.init === "stripes" || P.init === "halves") sim.initLayers(P.init);
		else if (P.init === "shear") sim.initShear(P.U);
		else if (P.init === "vortices") sim.initVortices(2 * Math.PI * ny * 0.07 * P.U / 0.64, 0.28);
		else if (P.init === "taylor") { sim.initTaylorGreen(P.U); }
		if (P.mode === "box" && !P.lid) { /* still tank: nothing moves until you stir */ }
		e0 = sim.stats().ke;
	}
	function restart() { var keepWalls = sim ? sim.user.slice() : null; load(cfg.preset, { re: par.re, U: par.U, vort: par.vort, beta: par.beta, fade: par.fade, ob: par.shape && par.shape.kind, sz: par.shape && par.shape.size, ang: par.shape && par.shape.angle }); if (keepWalls && keepWalls.length === sim.user.length) { sim.user.set(keepWalls); sim.rebuild(); } }

	function setFluid(f) { fluid = f; if (f.fl) par.re = RH.BYID[f.fl].Re; updateNu(); sim.dv2 = null; $("fl-re-in").value = reToSlider(par.re); paintNums(); paintViews(); readouts(true); if (!running) draw(); }

	/* ---------- UI wiring ---------- */
	(function buildPresets() {
		var groups = {}, order = [];
		F.PRESETS.forEach(function (p) { if (!groups[p.group]) { groups[p.group] = []; order.push(p.group); } groups[p.group].push(p); });
		$("fl-preset").innerHTML = order.map(function (g) { return '<optgroup label="' + esc(g) + '">' + groups[g].map(function (p) { return '<option value="' + p.id + '">' + esc(p.name) + "</option>"; }).join("") + "</optgroup>"; }).join("");
	})();
	var TRY = {
		cylinder: [["Re 20: smooth, steady wake", { re: 20 }], ["Re 60: just starting to wobble", { re: 60 }], ["Re 200: vortex street", { re: 200 }], ["Re 1000: messy wake", { re: 1000 }]],
		square: [["Re 40", { re: 40 }], ["Re 200", { re: 200 }], ["Re 1000", { re: 1000 }]],
		plate: [["5°: flow stays attached", { ang: 5 }], ["18°", { ang: 18 }], ["35°: stalled", { ang: 35 }]],
		tandem: [["Re 60", { re: 60 }], ["Re 200", { re: 200 }], ["Re 800", { re: 800 }]],
		pair: [["Re 60", { re: 60 }], ["Re 200", { re: 200 }]],
		wedge: [["Re 80", { re: 80 }], ["Re 250", { re: 250 }]],
		cavity: [["Re 100", { re: 100 }], ["Re 400", { re: 400 }], ["Re 1000", { re: 1000 }], ["Re 3000", { re: 3000 }]],
		stir: [["Water: keeps swirling", { fl: "water" }], ["Honey: oozes", { fl: "honey" }], ["Ketchup: stops dead", { fl: "ketchup" }], ["Oobleck: fights a fast stir", { fl: "oobleck" }], ["Thin air (Re 5000)", { re: 5000 }]],
		channel: [["Honey: a parabola", { fl: "honey" }], ["Paint: a flatter curve", { fl: "paint" }], ["Toothpaste: a plug", { fl: "toothpaste" }], ["Oobleck: a point", { fl: "oobleck" }]],
		plume: [["Gentle heat", { beta: 0.006 }], ["Strong buoyancy", { beta: 0.02 }], ["Smooth (no swirl boost)", { vort: 0 }]],
		shear: [["Re 300", { re: 300 }], ["Re 2000", { re: 2000 }], ["Re 8000", { re: 5000 }]],
		merge: [["Re 300", { re: 300 }], ["Re 3000", { re: 3000 }]],
		taylor: [["Re 30: fades fast", { re: 30 }], ["Re 100", { re: 100 }], ["Re 1000: barely fades", { re: 1000 }]]
	};
	function paintUi() {
		var tun = P.mode === "tunnel", sh = par.shape, plate = sh && sh.kind === "plate";
		$("fl-note").textContent = P.note;
		function show(id, on) { $(id).hidden = !on; }
		show("fl-u-f", tun || (P.mode === "box" && P.lid)); show("fl-beta-f", P.mode === "box");
		show("fl-ob-f", !!(tun && (P.shape || P.draw))); show("fl-sz-f", !!(tun && sh && sh.kind !== "none")); show("fl-ang-f", !!(tun && plate));
		$("fl-rake").parentNode.hidden = !tun;
		$("fl-u-l").firstChild.textContent = (P.mode === "box" ? "Lid speed" : "Wind speed") + ": ";
		var per = P.mode === "periodic";
		[].forEach.call(document.querySelectorAll('[data-brush="wall"],[data-brush="erase"]'), function (b) { b.hidden = per; });
		$("fl-clearwalls").hidden = per;
		if (per && (cfg.brush === "wall" || cfg.brush === "erase")) cfg.brush = "push";
		if (!(P.heat || P.mode === "box") && cfg.brush === "heat") cfg.brush = "push";
		[].forEach.call(document.querySelectorAll('[data-brush="heat"]'), function (b) { b.hidden = !(P.mode === "box"); });
		$("fl-re-in").value = reToSlider(par.re); $("fl-u-in").value = par.U; $("fl-vort-in").value = par.vort; $("fl-beta-in").value = par.beta;
		if (sh) { $("fl-ob").value = sh.kind; $("fl-sz-in").value = sh.size; $("fl-ang-in").value = sh.angle; }
		$("fl-res").value = String(cfg.res); $("fl-speed").value = String(cfg.speed); $("fl-mac").checked = cfg.mac; $("fl-rake").checked = cfg.rake; $("fl-fade").checked = par.fade;
		paintNums(); paintBrush(); paintTry();
		$("fl-st-box").hidden = !(sim.probe);
		$("fl-hint").textContent = per ? "Drag on the flow to stir it" : tun ? "Drag to stir · pick Wall to draw obstacles" : "Drag on the flow to stir it";
		$("fl-hint").classList.remove("is-gone");
	}
	function paintNums() {
		$("fl-re-v").textContent = niceRe(par.re); $("fl-u-v").textContent = fmt(par.U, 2) + " cells/step"; $("fl-vort-v").textContent = par.vort ? fmt(par.vort, 2) : "off";
		$("fl-beta-v").textContent = par.beta ? fmt(par.beta * 1000, 0) + "‰" : "off";
		if (par.shape) { $("fl-sz-v").textContent = Math.round(par.shape.size * 100) + "% of height"; $("fl-ang-v").textContent = par.shape.angle + "°"; }
	}
	function paintTry() {
		var t = TRY[P.id] || []; $("fl-try").innerHTML = t.length ? '<span class="tu-label">Try this</span> ' + t.map(function (x, i) { return '<button type="button" class="tu-chip" data-try="' + i + '">' + esc(x[0]) + "</button>"; }).join("") : "";
	}
	function paintViews() { [].forEach.call(document.querySelectorAll("[data-view]"), function (b) { b.setAttribute("aria-pressed", String(b.dataset.view === view)); }); $("fl-arrows").setAttribute("aria-pressed", String(cfg.arrows)); }
	function paintBrush() { [].forEach.call(document.querySelectorAll("[data-brush]"), function (b) { b.setAttribute("aria-pressed", String(b.dataset.brush === cfg.brush)); }); canvas.style.cursor = cfg.brush === "erase" ? "cell" : "crosshair"; }

	$("fl-preset").onchange = function () { load(this.value); sset({ preset: cfg.preset }); history.replaceState(null, "", location.pathname); };
	$("fl-play").onclick = function () { setRunning(!running); };
	function setRunning(on) { running = on; var b = $("fl-play"); b.setAttribute("aria-pressed", String(on)); b.textContent = on ? "❚❚ Pause" : "▶ Play"; }
	$("fl-step").onclick = function () { setRunning(false); stepOnce(); readouts(true); draw(); };
	$("fl-reset").onclick = restart;
	$("fl-re-in").oninput = function () { par.re = sliderToRe(+this.value); updateNu(); paintNums(); readouts(true); };
	$("fl-u-in").oninput = function () { par.U = +this.value; sim.U = par.U; if (P.lid) sim.lidU = par.U; sim.bndVel(); updateNu(); paintNums(); };
	$("fl-vort-in").oninput = function () { par.vort = +this.value; sim.vort = par.vort; paintNums(); };
	$("fl-beta-in").oninput = function () { par.beta = +this.value; sim.beta = par.beta; paintNums(); };
	$("fl-ob").onchange = function () { par.shape.kind = this.value; par.shape.cx = shapeCx(this.value); if (this.value === "plate" && !par.shape.angle) par.shape.angle = 18; applyShape(); paintUi(); };
	$("fl-sz-in").oninput = function () { par.shape.size = +this.value; applyShape(); paintNums(); };
	$("fl-ang-in").oninput = function () { par.shape.angle = +this.value; applyShape(); paintNums(); };
	$("fl-res").onchange = function () { cfg.res = +this.value; sset({ res: cfg.res }); restart(); };
	$("fl-speed").onchange = function () { cfg.speed = +this.value; sset({ speed: cfg.speed }); };
	$("fl-mac").onchange = function () { cfg.mac = this.checked; sim.mac = cfg.mac; sset({ mac: cfg.mac }); };
	$("fl-rake").onchange = function () { cfg.rake = this.checked; sim.rake = cfg.rake; sset({ rake: cfg.rake }); };
	$("fl-fade").onchange = function () { par.fade = this.checked; sim.fade = par.fade ? (P.mode === "tunnel" ? 0.006 : 0.004) : 0; };
	$("fl-clearwalls").onclick = function () { sim.clearUser(); sim.zeroSolid(); toast("Drawn walls cleared"); };
	$("fl-clearsmoke").onclick = function () { sim.r.fill(0); sim.g.fill(0); sim.b.fill(0); sim.T.fill(0); sim.bndScalar(sim.r, 0); sim.bndScalar(sim.g, 1); sim.bndScalar(sim.b, 2); if (P.init === "stripes" || P.init === "halves") { sim.initLayers(P.init); } toast("Smoke cleared"); };
	$("fl-try").addEventListener("click", function (e) {
		var b = e.target.closest("[data-try]"); if (!b) return; var o = TRY[P.id][+b.dataset.try][1];
		if (o.fl) { var fx = RH.BYID[o.fl]; setFluid({ fl: fx.id, n: fx.n, Y: fx.Y }); if (box) box.paint(); }
		if (o.re != null) par.re = o.re; if (o.vort != null) { par.vort = o.vort; sim.vort = o.vort; } if (o.beta != null) { par.beta = o.beta; sim.beta = o.beta; }
		if (o.ang != null && par.shape) { par.shape.angle = o.ang; applyShape(); }
		updateNu(); paintUi(); readouts(true);
	});
	document.querySelector(".fl-views").addEventListener("click", function (e) {
		var b = e.target.closest("button"); if (!b) return;
		if (b.dataset.view) { view = cfg.view = b.dataset.view; sset({ view: view }); } else if (b.id === "fl-arrows") { cfg.arrows = !cfg.arrows; sset({ arrows: cfg.arrows }); }
		paintViews(); draw();
	});
	document.querySelector(".fl-brushes").addEventListener("click", function (e) { var b = e.target.closest("[data-brush]"); if (!b) return; cfg.brush = b.dataset.brush; paintBrush(); });

	/* ---------- stepping ---------- */
	function stepOnce() {
		if (P.heat) sim.splat(nx / 2, 3, 0, 0, Math.max(2, ny * 0.035), [0.25, 0.25, 0.25], 0.5);
		sim.step();
		if (P.channel && sim.steps % Math.round(1.6 * nx / P.U) === 0) sim.stripes();   // fresh stripes, before the old ones are wound up
		if (sim.steps % (sim.probe ? 2 : 8) === 0) {
			var v = sim.probe ? sim.lastProbe || 0 : sim.stats().ke;
			hist.push([sim.steps, v]); if (hist.length > 260) hist.shift();
		}
	}
	function frame(t) {
		requestAnimationFrame(frame);
		if (!sim || document.hidden) { lastT = t; return; }
		var dt = Math.min(0.1, (t - (lastT || t)) / 1000); lastT = t;
		if (running) {
			acc += dt * 60 * cfg.speed; if (acc > 8) acc = 8;
			var t0 = performance.now(), n = 0;
			while (acc >= 1 && (n === 0 || performance.now() - t0 < 14)) { stepOnce(); acc -= 1; n++; }
			if (acc >= 1) acc = 0;   // can't keep up: drop the backlog instead of running ahead
		}
		draw();
		if ((frameN++ & 3) === 0) readouts(false);
		if (box && frameN % 20 === 0) box.live();
	}

	/* ---------- drawing ---------- */
	function sizeCanvas() {
		var wrap = $("fl-wrap"), st = $("fl-stage"), full = (document.fullscreenElement === wrap || wrap.classList.contains("mes-fill")), W = wrap.clientWidth, asp = nx / ny;
		var maxH = full ? wrap.clientHeight - 40 : window.innerHeight * 0.78, w = Math.max(240, Math.min(W, maxH * asp));
		st.style.width = w + "px"; st.style.height = w / asp + "px";
		var dpr = Math.min(2, window.devicePixelRatio || 1);
		canvas.width = Math.round(w * dpr); canvas.height = Math.round(w / asp * dpr);
		off.width = nx; off.height = ny; img = offctx.createImageData(nx, ny);
	}
	function draw() {
		if (!sim || !img) return;
		sim.render(img.data, view, { hideShape: true }); offctx.putImageData(img, 0, 0);
		ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
		ctx.drawImage(off, 0, 0, canvas.width, canvas.height);
		drawShapes(); if (P.channel) drawProfile();
		if (cfg.arrows) drawArrows();
		if (cursor && (cfg.brush === "wall" || cfg.brush === "erase")) {
			var sx = canvas.width / nx, rad = brushWallR() * sx; ctx.strokeStyle = "rgba(255,255,255,0.8)"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(cursor.x * sx, (ny - cursor.y) * sx, rad, 0, 6.2832); ctx.stroke();
		}
	}
	/* The obstacle is a handful of grid cells, which stretched to screen size looks stair-stepped and soft; draw its exact outline as a crisp vector shape instead
	   (the cells under it are painted as background by render({hideShape})). Same geometry as Fluid.setShape in lib.js. */
	function drawShapes() {
		var s = par.shape; if (!s || s.kind === "none") return;
		var sx = canvas.width / nx, X = function (x) { return x * sx; }, Y = function (y) { return (ny - y) * sx; };
		var cx = s.cx * nx, cy = s.cy * ny, D = s.size * ny, r = D / 2, i;
		ctx.fillStyle = "#586276"; ctx.strokeStyle = "#9aa7c0"; ctx.lineWidth = Math.max(1.5, sx * 0.18); ctx.lineJoin = "round";
		function disc(x, y) { ctx.beginPath(); ctx.arc(X(x), Y(y), r * sx, 0, 6.2832); ctx.fill(); ctx.stroke(); }
		function poly(pts) { ctx.beginPath(); pts.forEach(function (p, k) { k ? ctx.lineTo(X(p[0]), Y(p[1])) : ctx.moveTo(X(p[0]), Y(p[1])); }); ctx.closePath(); ctx.fill(); ctx.stroke(); }
		if (s.kind === "cylinder") disc(cx, cy);
		else if (s.kind === "tandem") { disc(cx, cy); disc(cx + 2.2 * D, cy + 0.04 * ny); }
		else if (s.kind === "pair") { disc(cx, cy + 0.65 * D); disc(cx, cy - 0.65 * D); }
		else if (s.kind === "square") poly([[cx - r, cy - r], [cx + r, cy - r], [cx + r, cy + r], [cx - r, cy + r]]);
		else if (s.kind === "wedge") poly([[cx - 0.45 * D, cy + r], [cx + 0.45 * D, cy], [cx - 0.45 * D, cy - r]]);
		else if (s.kind === "plate") {
			var a = (s.angle || 0) * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), hl = D * 0.9, ht = Math.max(1.2, D * 0.045), pts = [[-hl, -ht], [hl, -ht], [hl, ht], [-hl, ht]];
			poly(pts.map(function (p) { return [cx + p[0] * ca - p[1] * sa, cy + p[0] * sa + p[1] * ca]; }));
		}
	}
	/* the speed across the channel (solid: simulated, dashed: exact) */
	function drawProfile() {
		var sx = canvas.width / nx, S = sim.S, j, i, x0 = nx * 0.12, len = nx * 0.3 / P.U, a = [], b = [];
		for (j = 1; j <= ny; j++) { var m = 0; for (i = 1; i <= nx; i++) m += sim.u[j * S + i]; a.push([x0 + m / nx * len, j - 0.5]); b.push([x0 + sim.channelExact(j) * len, j - 0.5]); }
		function path(p) { ctx.beginPath(); p.forEach(function (q, k) { if (k) ctx.lineTo(q[0] * sx, (ny - q[1]) * sx); else ctx.moveTo(q[0] * sx, (ny - q[1]) * sx); }); }
		path(a); ctx.lineTo(x0 * sx, (0.5) * sx); ctx.lineTo(x0 * sx, (ny - 0.5) * sx); ctx.closePath(); ctx.fillStyle = "rgba(255,255,255,0.16)"; ctx.fill(); ctx.lineWidth = Math.max(2, sx * 0.4); ctx.strokeStyle = "#fff"; path(a); ctx.stroke();
		ctx.strokeStyle = "#fbbf24"; ctx.setLineDash([sx * 2, sx * 1.4]); path(b); ctx.stroke(); ctx.setLineDash([]);
		ctx.lineWidth = Math.max(1, sx * 0.2); ctx.strokeStyle = "rgba(255,255,255,0.7)"; for (j = Math.round(ny / 12); j < ny; j += Math.round(ny / 9)) { ctx.beginPath(); ctx.moveTo(x0 * sx, (ny - j + 0.5) * sx); ctx.lineTo(a[j - 1][0] * sx, (ny - j + 0.5) * sx); ctx.stroke(); }
	}
	function drawArrows() {
		var sx = canvas.width / nx, step = Math.max(10, Math.round(26 / sx * (window.devicePixelRatio || 1) * 1.2)), S = sim.S, u = sim.u, v = sim.v, U = Math.max(0.2, refU());
		ctx.strokeStyle = "rgba(255,255,255,0.75)"; ctx.fillStyle = "rgba(255,255,255,0.75)"; ctx.lineWidth = Math.max(1, sx * 0.12);
		for (var j = Math.floor(step / 2) + 1; j <= ny; j += step) for (var i = Math.floor(step / 2) + 1; i <= nx; i += step) {
			var k = j * S + i; if (sim.solid[k]) continue;
			var ux = u[k], uy = v[k], sp = Math.sqrt(ux * ux + uy * uy); if (sp < 0.03 * U) continue;
			var L = Math.min(1.4, sp / U) * step * 0.8 * sx, a = Math.atan2(-uy, ux), x0 = (i - 0.5) * sx, y0 = (ny - j + 0.5) * sx, x1 = x0 + Math.cos(a) * L, y1 = y0 + Math.sin(a) * L;
			ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
			var h = Math.min(6 * sx * 0.5, L * 0.4); ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x1 - Math.cos(a - 0.5) * h, y1 - Math.sin(a - 0.5) * h); ctx.lineTo(x1 - Math.cos(a + 0.5) * h, y1 - Math.sin(a + 0.5) * h); ctx.closePath(); ctx.fill();
		}
	}

	/* ---------- readouts + trace chart ---------- */
	function readouts(force) {
		var L = lrefCells(), U = Math.max(0.05, refU()), s = sim.stats();
		$("fl-t").textContent = fmt(sim.steps * U / L, 1);
		$("fl-re").textContent = niceRe(par.re);
		$("fl-re-s").textContent = P.mode === "tunnel" && par.shape && par.shape.kind !== "none" ? "based on the obstacle size" : "based on the box size"; if (sim.vis) $("fl-re-s").textContent += ", at the usual shear rate";
		vmaxS = s.vmax; $("fl-vmax").textContent = fmt(s.vmax / U, 2);
		if (sim.probe) {
			var per = sim.period();
			if (per) { $("fl-st").textContent = fmt(L / (U * per), 3); $("fl-st-s").textContent = "Strouhal number (about 0.2 for a cylinder)"; }
			else { $("fl-st").textContent = sim.steps > 400 && par.re < 45 ? "none" : "…"; $("fl-st-s").textContent = par.re < 45 && sim.steps > 400 ? "steady wake: no vortices shed below Re ≈ 47" : "waiting for a steady rhythm"; }
		}
		drawChart();
	}
	function drawChart() {
		var c = $("fl-chart"); if (c.clientHeight) { var cw = Math.round(c.clientWidth * c.height / c.clientHeight); if (Math.abs(c.width - cw) > 2) c.width = cw; }   /* same shape as its place, or the curve is stretched */
		var g = c.getContext("2d"), W = c.width, H = c.height, probe = !!sim.probe, accent = getComputedStyle(root).getPropertyValue("--accent").trim() || "#0369a1";
		var dark = document.body.classList.contains("dark-mode"), fg = dark ? "#cfd6e2" : "#4b5563", grid = dark ? "#3a3f4a" : "#d7dce4";
		g.clearRect(0, 0, W, H);
		$("fl-chart-t").textContent = probe ? "Sideways speed behind the obstacle" : P.exact && !sim.vis ? "Energy: simulated vs exact" : "Energy in the flow";
		if (hist.length < 2) { $("fl-chart-s").textContent = ""; return; }
		var t0 = hist[0][0], t1 = hist[hist.length - 1][0], lo = Infinity, hi = -Infinity, i, v, sc;
		if (!probe) { var ke0 = e0 || hist[0][1] || 1; sc = ke0; lo = 0; hi = 1; } else { for (i = 0; i < hist.length; i++) { lo = Math.min(lo, hist[i][1]); hi = Math.max(hi, hist[i][1]); } var m = Math.max(Math.abs(lo), Math.abs(hi), 0.05); lo = -m; hi = m; }
		function X(t) { return 4 + (t - t0) / Math.max(1, t1 - t0) * (W - 8); }
		function Y(val) { return H - 5 - (val - lo) / (hi - lo) * (H - 10); }
		g.strokeStyle = grid; g.lineWidth = 1; g.beginPath(); var zy = probe ? Y(0) : Y(0); g.moveTo(0, zy); g.lineTo(W, zy); g.stroke();
		g.strokeStyle = accent; g.lineWidth = 2; g.beginPath();
		for (i = 0; i < hist.length; i++) { v = probe ? hist[i][1] : Math.min(1.05, hist[i][1] / sc); var px = X(hist[i][0]), py = Y(v); if (i) g.lineTo(px, py); else g.moveTo(px, py); }
		g.stroke();
		if (P.exact && !probe && !sim.vis) {
			g.strokeStyle = fg; g.setLineDash([4, 3]); g.lineWidth = 1.5; g.beginPath();
			for (i = 0; i < hist.length; i++) { var ev = F.taylorEnergy(sim.nu, nx, hist[i][0]), ex = X(hist[i][0]), ey = Y(ev); if (i) g.lineTo(ex, ey); else g.moveTo(ex, ey); }
			g.stroke(); g.setLineDash([]);
			var last = hist[hist.length - 1]; $("fl-chart-s").textContent = "now: simulated " + Math.round(100 * last[1] / sc) + "% · exact " + Math.round(100 * F.taylorEnergy(sim.nu, nx, last[0])) + "% (dashed)";
		} else $("fl-chart-s").textContent = probe ? "the swing from side to side is the vortex street" : P.channel ? "levels off when the push and the friction balance" : "falls as viscosity turns motion into heat";
	}

	/* ---------- pointer: stir / heat / draw walls ---------- */
	function brushWallR() { return Math.max(1.8, ny * 0.028); }
	function toGrid(e) { var r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * nx, y: ny - (e.clientY - r.top) / r.height * ny }; }
	var drag = null;
	canvas.addEventListener("pointerdown", function (e) {
		if (e.button > 0) return; canvas.setPointerCapture(e.pointerId); canvas.focus({ preventScroll: true }); drag = toGrid(e); $("fl-hint").classList.add("is-gone"); apply(drag, drag, e);
	});
	canvas.addEventListener("pointermove", function (e) {
		var p = toGrid(e); cursor = p; if (!drag) { if (!running) draw(); return; }
		apply(drag, p, e); drag = p; if (!running) draw();
	});
	function end() { drag = null; }
	canvas.addEventListener("pointerup", end); canvas.addEventListener("pointercancel", end); canvas.addEventListener("pointerleave", function () { cursor = null; });
	function apply(a, b, e) {
		var rad = Math.max(2.4, ny * 0.032), U = Math.max(0.3, refU());
		if (cfg.brush === "wall" || cfg.brush === "erase") {
			var n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 1.2)); for (var i = 0; i <= n; i++) sim.paintSolid(a.x + (b.x - a.x) * i / n, a.y + (b.y - a.y) * i / n, brushWallR(), cfg.brush === "wall");
			sim.zeroSolid(); return;
		}
		if (cfg.brush === "heat") { sim.splat(b.x, b.y, 0, 0, rad, [0.12, 0.08, 0.04], 0.35); return; }
		var dx = b.x - a.x, dy = b.y - a.y, mag = Math.hypot(dx, dy), gain = 0.9, cap = 5 * U;
		if (mag * gain > cap) { dx *= cap / (mag * gain); dy *= cap / (mag * gain); }
		hue = (hue + 0.004 + mag * 0.0015) % 1; var c = F.hsv(hue, 0.6, 1);
		sim.splat(b.x, b.y, dx * gain, dy * gain, rad, [c[0] * 0.2, c[1] * 0.2, c[2] * 0.2], 0);
	}

	/* ---------- page tools ---------- */
	$("fl-full").onclick = function () { var w = $("fl-wrap"); if (document.fullscreenElement) document.exitFullscreen(); else if (w.requestFullscreen) w.requestFullscreen().catch(function () { toast("Full screen is not available here"); }); };
	document.addEventListener("fullscreenchange", function () { setTimeout(function () { sizeCanvas(); draw(); }, 60); });
	$("fl-png").onclick = function () { draw(); canvas.toBlob(function (b) { if (!b) return; var a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = "fluid-simulation-" + P.id + ".png"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000); }); };
	var rt; window.addEventListener("resize", function () { clearTimeout(rt); rt = setTimeout(function () { if (sim) { sizeCanvas(); draw(); } }, 80); });
	if (window.ResizeObserver) new ResizeObserver(function () { clearTimeout(rt); rt = setTimeout(function () { if (typeof sim !== "undefined" && sim) { sizeCanvas(); draw(); } }, 60); }).observe($("fl-wrap"));
	document.addEventListener("keydown", function (e) {
		var tag = (e.target.tagName || "").toLowerCase(); if (/^(input|textarea|select)$/.test(tag) || e.ctrlKey || e.metaKey || e.altKey) return;
		if (e.key === " " && (tag === "canvas" || tag === "body")) { e.preventDefault(); setRunning(!running); }
		else if (e.key === "r" || e.key === "R") restart(); else if (e.key === "ArrowRight" && tag === "canvas") { e.preventDefault(); $("fl-step").onclick(); }
	});
	document.addEventListener("visibilitychange", function () { lastT = 0; });

	/* ---------- share link + toast ---------- */
	var toastT;
	function toast(msg) { var t = $("fl-toast"); if (!t) { t = document.createElement("div"); t.id = "fl-toast"; t.className = "tu-toast"; document.body.appendChild(t); } t.textContent = msg; t.classList.add("tu-toast--show"); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove("tu-toast--show"); }, 2200); }
	$("fl-link").onclick = function () {
		var o = new URLSearchParams(); o.set("p", P.id); o.set("re", niceRe(par.re)); if (P.mode === "tunnel" || P.lid) o.set("u", fmt(par.U, 2)); o.set("v", view); o.set("res", cfg.res);
		if (par.vort) o.set("vort", fmt(par.vort, 2)); if (par.beta) o.set("beta", fmt(par.beta, 3)); if (cfg.arrows) o.set("a", "1"); if (fluid.fl) o.set("fl", fluid.fl); else if (sim.vis) { o.set("n", fluid.n); o.set("ys", fluid.Y); }
		if (par.shape && P.mode === "tunnel") { o.set("ob", par.shape.kind); o.set("sz", fmt(par.shape.size, 2)); o.set("ang", par.shape.angle); }
		var url = location.origin + location.pathname + "?" + o.toString();
		function done() { toast("Link copied"); } if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, function () { prompt("Copy this link:", url); }); else prompt("Copy this link:", url);
	};

	/* ---------- start ---------- */
	var ov = {};
	if (fromLink || fluid.fl || fluid.n !== 1 || fluid.Y) {
		var nn = function (k) { var x = parseFloat(q.get(k)); return isFinite(x) ? x : null; };
		ov = { re: nn("re"), U: nn("u"), vort: nn("vort"), beta: nn("beta"), sz: nn("sz"), ang: nn("ang"), ob: /^(cylinder|square|plate|wedge|tandem|pair|none)$/.test(q.get("ob") || "") ? q.get("ob") : null };
		if (ov.re != null) ov.re = Math.max(10, Math.min(5000, ov.re)); if (ov.U != null) ov.U = Math.max(0.3, Math.min(2.5, ov.U));
		if (ov.sz != null) ov.sz = Math.max(0.08, Math.min(0.4, ov.sz)); if (ov.ang != null) ov.ang = Math.max(-45, Math.min(45, ov.ang));
	}
	load(cfg.preset, ov);
	box = window.MESRheoUI({ host: $("fl-rheo"), get: function () { return fluid; }, set: setFluid, range: function () { return sim.shearRange(); } }); box.paint(); box.live();
	window.__fl = { sim: function () { return sim; }, step: function (n) { while (n--) stepOnce(); draw(); readouts(true); box.live(); }, load: load, fluid: function () { return fluid; }, par: function () { return par; } };
	if (fromLink || q.get("fl") || q.get("n") || q.get("ys")) history.replaceState(null, "", location.pathname);
	requestAnimationFrame(frame);
})();
