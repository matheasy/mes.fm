/* MESProj: projectile motion with and without air resistance (pure; node tests tool_apps_src/projectile-motion-tests.js). SI units, y up, ground at y = 0.
 * No air: exact formulas. Air: quadratic drag F = 1/2 rho Cd A v^2 against the motion, integrated with RK4 (small fixed steps), landing found by bisection inside the last step. */
(function (root) {
	"use strict";
	var DEG = Math.PI / 180;
	/* g = surface gravity (m/s^2), rho = air density at the surface (kg/m^3; Jupiter: at the 1 bar level). NASA planetary fact sheets, rounded. */
	var WORLDS = [
		{ id: "earth", name: "Earth", g: 9.81, rho: 1.225, sky: ["#bfe0ff", "#eaf5ff", "#0f2742", "#1b3a5c"], ground: ["#7fb069", "#35513a"] },
		{ id: "moon", name: "Moon", g: 1.62, rho: 0, sky: ["#dfe3ea", "#f3f5f8", "#05070c", "#0d1118"], ground: ["#b8bcc4", "#4a4e57"] },
		{ id: "mars", name: "Mars", g: 3.71, rho: 0.020, sky: ["#f2cfae", "#fbe9d8", "#2b1710", "#43261a"], ground: ["#c96f45", "#6e3a22"] },
		{ id: "venus", name: "Venus", g: 8.87, rho: 65, sky: ["#f6dc9a", "#fdf3d2", "#33270d", "#4b3a14"], ground: ["#b9853b", "#5e4119"] },
		{ id: "jupiter", name: "Jupiter (cloud tops)", g: 24.79, rho: 0.16, sky: ["#f1dcc4", "#fbf1e4", "#2c1f17", "#46331f"], ground: ["#d3a676", "#6d4d31"] },
		{ id: "titan", name: "Titan", g: 1.352, rho: 5.4, sky: ["#f5cf8b", "#fdeecb", "#2d2009", "#463410"], ground: ["#b98d4e", "#5d4420"] },
		{ id: "custom", name: "Your own", g: 9.81, rho: 1.225, sky: ["#d5dcf5", "#eef1fc", "#171b30", "#232947"], ground: ["#8f9bc4", "#3e4667"] }];
	/* mass kg, diameter m, drag coefficient (typical, at the speeds these are thrown) */
	var THINGS = [
		{ id: "football", name: "Football (soccer)", m: 0.43, d: 0.22, cd: 0.25, col: "#f4f4f4" }, { id: "tennis", name: "Tennis ball", m: 0.058, d: 0.067, cd: 0.55, col: "#cfe34a" },
		{ id: "baseball", name: "Baseball", m: 0.145, d: 0.0737, cd: 0.35, col: "#f1ede2" }, { id: "golf", name: "Golf ball", m: 0.0459, d: 0.0427, cd: 0.25, col: "#fafafa" },
		{ id: "pingpong", name: "Table tennis ball", m: 0.0027, d: 0.04, cd: 0.47, col: "#ffb067" }, { id: "basket", name: "Basketball", m: 0.62, d: 0.24, cd: 0.5, col: "#d9782d" },
		{ id: "shot", name: "Shot put (men)", m: 7.26, d: 0.125, cd: 0.47, col: "#8b94a1" }, { id: "cannon", name: "Cannonball (12 pounder)", m: 5.44, d: 0.117, cd: 0.47, col: "#59606b" },
		{ id: "shuttle", name: "Shuttlecock", m: 0.005, d: 0.065, cd: 0.6, col: "#ffffff" }, { id: "custom", name: "Your own", m: 1, d: 0.1, cd: 0.47, col: "#6fb0ff" }];
	function by(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return list[0]; }

	/* ---- no air ---- */
	function flightTime(v, a, g, h) { var vy = v * Math.sin(a); return (vy + Math.sqrt(vy * vy + 2 * g * h)) / g; }
	function vacuum(v, deg, g, h) {
		var a = deg * DEG, vx = v * Math.cos(a), vy = v * Math.sin(a), T = flightTime(v, a, g, h), up = vy > 0 ? vy / g : 0;
		return { vx: vx, vy: vy, T: T, R: vx * T, H: h + (vy > 0 ? vy * vy / (2 * g) : 0), tH: up, vEnd: Math.sqrt(v * v + 2 * g * h), vyEnd: vy - g * T, angEnd: Math.atan2(g * T - vy, vx) / DEG,
			at: function (t) { return { t: t, x: vx * t, y: h + vy * t - g * t * t / 2, vx: vx, vy: vy - g * t, ax: 0, ay: -g }; } };
	}
	/* angle (degrees) that throws furthest: tan(a) = v / sqrt(v^2 + 2 g h) */
	function bestAngleVac(v, g, h) { return Math.atan(v / Math.sqrt(v * v + 2 * g * h)) / DEG; }
	/* the two angles that hit (X, Y) with launch height h; [] when out of reach. [low, high] */
	function hitVac(v, g, h, X, Y) {
		var y = Y - h; if (X <= 0) return []; var D = v * v * v * v - g * (g * X * X + 2 * y * v * v); if (D < 0) return D > -1e-9 * v * v * v * v ? [Math.atan(v * v / (g * X)) / DEG] : []; var s = Math.sqrt(D);
		return [Math.atan((v * v - s) / (g * X)) / DEG, Math.atan((v * v + s) / (g * X)) / DEG];
	}

	/* ---- with air ---- */
	function dragK(o) { return 0.5 * o.rho * o.cd * Math.PI * o.d * o.d / 4 / o.m; }        // a_drag = k v^2 (1/m)
	function terminal(g, k) { return k > 0 ? Math.sqrt(g / k) : Infinity; }
	function deriv(s, g, k) { var sp = Math.sqrt(s[2] * s[2] + s[3] * s[3]); return [s[2], s[3], -k * sp * s[2], -g - k * sp * s[3]]; }
	function rk4(s, dt, g, k) {
		var a = deriv(s, g, k), t = [0, 0, 0, 0], i, b, c, d;
		for (i = 0; i < 4; i++) t[i] = s[i] + dt / 2 * a[i]; b = deriv(t, g, k); for (i = 0; i < 4; i++) t[i] = s[i] + dt / 2 * b[i]; c = deriv(t, g, k); for (i = 0; i < 4; i++) t[i] = s[i] + dt * c[i]; d = deriv(t, g, k);
		return [0, 1, 2, 3].map(function (j) { return s[j] + dt / 6 * (a[j] + 2 * b[j] + 2 * c[j] + d[j]); });
	}
	/* whole flight; o = {v, deg, g, h, k}. pts = [{t, x, y, vx, vy}] */
	function fly(o) {
		var g = o.g, k = o.k || 0, a = o.deg * DEG, s = [0, o.h, o.v * Math.cos(a), o.v * Math.sin(a)], pts = [{ t: 0, x: 0, y: o.h, vx: s[2], vy: s[3] }], t = 0;
		if (!k) {
			var V = vacuum(o.v, o.deg, g, o.h), N = 240; for (var i = 1; i <= N; i++) { var q = V.at(V.T * i / N); pts.push({ t: q.t, x: q.x, y: i === N ? 0 : q.y, vx: q.vx, vy: q.vy }); }
			return finish(pts, { T: V.T, R: V.R, H: V.H, tH: V.tH, xH: V.vx * V.tH }, g, 0);
		}
		/* time step: a small part of the slowest-changing scale: the vacuum flight time, and the drag time 1/(k v) at the current speed */
		var T0 = Math.max(flightTime(o.v, a, g, o.h), 1e-6), vt = terminal(g, k), base = Math.min(T0 / 600, 0.02 * vt / g), n = 0, top = { y: o.h, t: 0, x: 0 }, sp, dt, nx;
		while (n++ < 60000) {
			sp = Math.sqrt(s[2] * s[2] + s[3] * s[3]); dt = Math.min(base, 0.02 / (k * Math.max(sp, 1e-9)));
			nx = rk4(s, dt, g, k);
			if (s[3] > 0 && nx[3] <= 0) { var lo = 0, hi = dt, m, z; for (var j = 0; j < 50; j++) { m = (lo + hi) / 2; z = rk4(s, m, g, k); if (z[3] > 0) lo = m; else hi = m; } z = rk4(s, hi, g, k); top = { y: z[1], t: t + hi, x: z[0] }; }
			if (nx[1] < 0) { var l = 0, r = dt, mm, zz; for (j = 0; j < 60; j++) { mm = (l + r) / 2; zz = rk4(s, mm, g, k); if (zz[1] > 0) l = mm; else r = mm; } zz = rk4(s, r, g, k); t += r; pts.push({ t: t, x: zz[0], y: 0, vx: zz[2], vy: zz[3] }); break; }
			s = nx; t += dt; pts.push({ t: t, x: s[0], y: s[1], vx: s[2], vy: s[3] });
		}
		var e = pts[pts.length - 1]; return finish(pts, { T: e.t, R: e.x, H: top.y, tH: top.t, xH: top.x }, g, k);
	}
	function finish(pts, r, g, k) {
		var e = pts[pts.length - 1]; r.pts = pts; r.k = k; r.g = g; r.vEnd = Math.hypot(e.vx, e.vy); r.angEnd = Math.atan2(-e.vy, e.vx) / DEG;
		r.at = function (t) {   // cubic Hermite between the stored points (exact for the parabola)
			if (t <= 0) t = 0; if (t >= r.T) t = r.T; var lo = 0, hi = pts.length - 1; while (hi - lo > 1) { var m = (lo + hi) >> 1; if (pts[m].t <= t) lo = m; else hi = m; }
			var A = pts[lo], B = pts[hi], h = B.t - A.t || 1, u = (t - A.t) / h, u2 = u * u, u3 = u2 * u, h0 = 2 * u3 - 3 * u2 + 1, h1 = u3 - 2 * u2 + u, h2 = -2 * u3 + 3 * u2, h3 = u3 - u2;
			var o = { t: t, x: h0 * A.x + h1 * h * A.vx + h2 * B.x + h3 * h * B.vx, y: h0 * A.y + h1 * h * A.vy + h2 * B.y + h3 * h * B.vy, vx: A.vx + (B.vx - A.vx) * u, vy: A.vy + (B.vy - A.vy) * u }, sp = Math.hypot(o.vx, o.vy); o.ax = -k * sp * o.vx; o.ay = -g - k * sp * o.vy; o.v = sp; return o;
		};
		return r;
	}
	function golden(f, a, b, n) { var G = (Math.sqrt(5) - 1) / 2, c = b - G * (b - a), d = a + G * (b - a), fc = f(c), fd = f(d); for (var i = 0; i < (n || 40); i++) { if (fc > fd) { b = d; d = c; fd = fc; c = b - G * (b - a); fc = f(c); } else { a = c; c = d; fc = fd; d = a + G * (b - a); fd = f(d); } } return (a + b) / 2; }
	function withDeg(o, deg) { return { v: o.v, deg: deg, g: o.g, h: o.h, k: o.k }; }
	function bestAngle(o) { if (!o.k) return bestAngleVac(o.v, o.g, o.h); return golden(function (d) { return fly(withDeg(o, d)).R; }, 1, 75, 26); }
	/* height of the ball when it passes x = X (null = it lands before) */
	function heightAt(f, X) { if (X > f.R) return null; var p = f.pts, lo = 0, hi = p.length - 1; if (X <= 0) return p[0].y; while (hi - lo > 1) { var m = (lo + hi) >> 1; if (p[m].x <= X) lo = m; else hi = m; } var A = p[lo], B = p[hi], a = A.t, b = B.t; for (var i = 0; i < 40; i++) { var c = (a + b) / 2; if (f.at(c).x < X) a = c; else b = c; } return f.at((a + b) / 2).y; }
	/* angles that hit a target at (X, Y) for the current throw, air or not: [low, high] (0, 1 or 2 of them) */
	function hit(o, X, Y) {
		if (!o.k) return hitVac(o.v, o.g, o.h, X, Y);
		function miss(d) { var f = fly(withDeg(o, d)), y = heightAt(f, X); return y === null ? -(Y + (X - f.R) + 0.001) : y - Y; }
		var out = [], N = 44, a = -60, pa = a, fa = miss(a); for (var i = 1; i <= N; i++) { var b = a + (89.5 - a) * i / N, fb = miss(b); if (fa < 0 !== fb < 0) { var l = pa, r = b, fl = fa; for (var j = 0; j < 30; j++) { var m = (l + r) / 2, fm = miss(m); if (fm < 0 === fl < 0) l = m; else r = m; } var res = (l + r) / 2; if (Math.abs(miss(res)) < 0.05 + X * 0.002) out.push(res); } pa = b; fa = fb; } return out;
	}
	var P = { WORLDS: WORLDS, THINGS: THINGS, by: by, vacuum: vacuum, flightTime: flightTime, bestAngleVac: bestAngleVac, hitVac: hitVac, dragK: dragK, terminal: terminal, fly: fly, bestAngle: bestAngle, heightAt: heightAt, hit: hit };
	if (typeof module !== "undefined" && module.exports) module.exports = P; root.MESProj = P;
})(typeof window !== "undefined" ? window : globalThis);
