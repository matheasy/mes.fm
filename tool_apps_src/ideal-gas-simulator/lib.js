/* MESGas: pV = nRT, speeds of the molecules, and a small box of hard discs whose wall hits are counted. SI units (Pa, m³, K, mol, kg/mol). */
(function (g) {
	"use strict";
	var R = 8.314462618, kB = 1.380649e-23, NA = 6.02214076e23, M = { R: R, kB: kB, NA: NA };
	/* key: [name, molar mass g/mol, γ] */
	M.GAS = { he: ["Helium", 4.0026, 5 / 3], ne: ["Neon", 20.18, 5 / 3], ar: ["Argon", 39.95, 5 / 3], n2: ["Nitrogen", 28.014, 1.4], o2: ["Oxygen", 31.998, 1.4], co2: ["Carbon dioxide", 44.01, 1.3] };
	M.p = function (n, T, V) { return n * R * T / V; }; M.V = function (n, T, p) { return n * R * T / p; }; M.T = function (n, p, V) { return p * V / (n * R); };
	M.adiT = function (T, V1, V2, ga) { return T * Math.pow(V1 / V2, ga - 1); };   // no heat in or out
	M.rms = function (T, m) { return Math.sqrt(3 * R * T / m); }; M.mean = function (T, m) { return Math.sqrt(8 * R * T / (Math.PI * m)); }; M.top = function (T, m) { return Math.sqrt(2 * R * T / m); };
	M.mb = function (v, T, m) { var a = m / (2 * R * T); return 4 * Math.PI * Math.pow(a / Math.PI, 1.5) * v * v * Math.exp(-a * v * v); };   // Maxwell-Boltzmann, per (m/s)
	M.ke = function (T) { return 1.5 * kB * T; };
	/* work done BY the gas from V1 to V2 */
	M.work = function (how, n, T, V1, V2, ga) { if (how === "p") return n * R * T * (V2 / V1 - 1); if (how === "ad") return n * R * T * (1 - Math.pow(V1 / V2, ga - 1)) / (ga - 1); return n * R * T * Math.log(V2 / V1); };
	/* discs: {x, y, u, v} in a W x H box, radius r, mass 1. step returns the momentum given to the walls. */
	M.fill = function (N, W, H, r, sp, rnd) { rnd = rnd || Math.random; var a = [], i; for (i = 0; i < N; i++) { var t = rnd() * 2 * Math.PI, s = sp * Math.sqrt(-Math.log(1 - rnd())); a.push({ x: r + rnd() * (W - 2 * r), y: r + rnd() * (H - 2 * r), u: s * Math.cos(t), v: s * Math.sin(t) }); } return a; };   // 2D thermal speeds with rms = sp
	M.msq = function (a) { var s = 0; a.forEach(function (p) { s += p.u * p.u + p.v * p.v; }); return a.length ? s / a.length : 0; };
	M.scale = function (a, sp) { var m = Math.sqrt(M.msq(a)); if (m > 0) a.forEach(function (p) { p.u *= sp / m; p.v *= sp / m; }); };
	M.step = function (a, W, H, r, dt) {
		var J = 0, i, j, p, q; for (i = 0; i < a.length; i++) { p = a[i]; p.x += p.u * dt; p.y += p.v * dt; if (p.x < r) { p.x = Math.min(2 * r - p.x, W - r); if (p.u < 0) { J -= 2 * p.u; p.u = -p.u; } } else if (p.x > W - r) { p.x = Math.max(r, 2 * (W - r) - p.x); if (p.u > 0) { J += 2 * p.u; p.u = -p.u; } } if (p.y < r) { p.y = 2 * r - p.y; if (p.v < 0) { J -= 2 * p.v; p.v = -p.v; } } else if (p.y > H - r) { p.y = 2 * (H - r) - p.y; if (p.v > 0) { J += 2 * p.v; p.v = -p.v; } } }
		a.sort(function (b, c) { return b.x - c.x; }); var d2 = 4 * r * r;
		for (i = 0; i < a.length; i++) { p = a[i]; for (j = i + 1; j < a.length && a[j].x - p.x < 2 * r; j++) { q = a[j]; var dx = q.x - p.x, dy = q.y - p.y, s = dx * dx + dy * dy; if (s >= d2 || s === 0) continue; var k = ((q.u - p.u) * dx + (q.v - p.v) * dy) / s; if (k >= 0) continue; p.u += k * dx; p.v += k * dy; q.u -= k * dx; q.v -= k * dy; } }
		return J;
	};
	/* how much more often discs that fill a share e of the box hit the walls than points would (Henderson's hard-disc formula) */
	M.crowd = function (e) { return (1 + e * e / 8) / ((1 - e) * (1 - e)); };
	if (typeof module !== "undefined" && module.exports) module.exports = M; else g.MESGas = M;
})(typeof window !== "undefined" ? window : this);
