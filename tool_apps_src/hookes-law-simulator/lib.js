/* MESSpring: Hooke's law, springs in series / parallel, an elastic limit, energy, and the exact motion of a mass on a (damped) spring. SI units. Pure; tests tool_apps_src/hookes-law-tests.js */
(function (root) {
	"use strict";
	function series(ks) { var s = 0; ks.forEach(function (k) { s += 1 / k; }); return 1 / s; }
	function parallel(ks) { var s = 0; ks.forEach(function (k) { s += k; }); return s; }
	function kEff(ks, arr) { return arr === "ser" ? series(ks) : arr === "par" ? parallel(ks) : ks[0]; }
	/* one spring past its elastic limit FL: extra stretch that stays, growing with the square of the overload (a simple model, not a material law). FL = Infinity: never. */
	function plastic(F, k, FL) { return F > FL ? 3 * (F - FL) * (F - FL) / (k * FL) : 0; }
	function extOne(F, k, FL, set) { return F / k + Math.max(set || 0, plastic(F, k, FL)); }
	function forceOne(x, k, FL, set) { var el = (x - (set || 0)) * k; if (x <= (set || 0)) return Math.min(0, el); if (el <= FL || plastic(el, k, FL) <= (set || 0)) return el; var lo = 0, hi = x * k; for (var i = 0; i < 80; i++) { var m = (lo + hi) / 2; if (extOne(m, k, FL, set) < x) lo = m; else hi = m; } return (lo + hi) / 2; }
	/* the whole set: extension under force F, and force at extension x. sets = permanent stretch of each spring */
	function ext(F, ks, arr, FL, sets) {
		sets = sets || []; if (arr === "ser") { var s = 0; ks.forEach(function (k, i) { s += extOne(F, k, FL, sets[i]); }); return s; } if (arr !== "par") return extOne(F, ks[0], FL, sets[0]);
		var lo = -Math.abs(F) / Math.min.apply(0, ks) - 1e-9, hi = 1e-9; while (force(hi, ks, arr, FL, sets) < F) hi = hi * 2 + 1e-6; for (var i = 0; i < 100; i++) { var m = (lo + hi) / 2; if (force(m, ks, arr, FL, sets) < F) lo = m; else hi = m; } return (lo + hi) / 2;
	}
	function force(x, ks, arr, FL, sets) {
		sets = sets || []; if (arr === "par") { var s = 0; ks.forEach(function (k, i) { s += forceOne(x, k, FL, sets[i]); }); return s; } if (arr !== "ser") return forceOne(x, ks[0], FL, sets[0]);
		var lo = -1, hi = 1; while (ext(lo, ks, arr, FL, sets) > x) lo *= 2; while (ext(hi, ks, arr, FL, sets) < x) hi *= 2; for (var i = 0; i < 100; i++) { var m = (lo + hi) / 2; if (ext(m, ks, arr, FL, sets) < x) lo = m; else hi = m; } return (lo + hi) / 2;
	}
	/* force in each spring when the whole set carries F */
	function shares(F, ks, arr, FL, sets) { if (arr === "par") { var x = ext(F, ks, arr, FL, sets); return ks.map(function (k, i) { return forceOne(x, k, FL, (sets || [])[i]); }); } return ks.map(function () { return F; }); }
	/* permanent stretch left after the set has carried F */
	function wear(F, ks, arr, FL, sets) { return shares(F, ks, arr, FL, sets).map(function (f, i) { return Math.max((sets || [])[i] || 0, plastic(f, ks[i], FL)); }); }
	function period(m, k) { return 2 * Math.PI * Math.sqrt(m / k); }
	/* exact solution of m x" = -k x - c x' after a time t; x = displacement from rest position, v = speed */
	function osc(m, k, c, x0, v0, t) {
		var g = c / (2 * m), w2 = k / m, d = w2 - g * g, e = Math.exp(-g * t);
		if (d > 1e-12 * w2) { var w = Math.sqrt(d), C = Math.cos(w * t), S = Math.sin(w * t), B = (v0 + g * x0) / w; return [e * (x0 * C + B * S), e * (v0 * C - (g * B + w * x0) * S)]; }
		if (d < -1e-12 * w2) { var q = Math.sqrt(-d), r1 = -g + q, r2 = -g - q, a = (v0 - r2 * x0) / (r1 - r2), b = x0 - a, E1 = Math.exp(r1 * t), E2 = Math.exp(r2 * t); return [a * E1 + b * E2, a * r1 * E1 + b * r2 * E2]; }
		var z = v0 + g * x0; return [e * (x0 + z * t), e * (v0 - g * z * t)];
	}
	/* least-squares line y = a x + b */
	function fit(p) { var n = p.length, sx = 0, sy = 0, sxx = 0, sxy = 0, syy = 0; if (n < 2) return null; p.forEach(function (q) { sx += q[0]; sy += q[1]; sxx += q[0] * q[0]; sxy += q[0] * q[1]; syy += q[1] * q[1]; }); var d = n * sxx - sx * sx; if (Math.abs(d) < 1e-18) return null; var a = (n * sxy - sx * sy) / d, b = (sy - a * sx) / n, u = n * syy - sy * sy; return { a: a, b: b, r2: u > 0 ? Math.pow(n * sxy - sx * sy, 2) / (d * u) : 1 }; }
	var H = { series: series, parallel: parallel, kEff: kEff, extOne: extOne, forceOne: forceOne, ext: ext, force: force, shares: shares, wear: wear, period: period, osc: osc, fit: fit, plastic: plastic };
	if (typeof module !== "undefined" && module.exports) module.exports = H; root.MESSpring = H;
})(typeof window !== "undefined" ? window : globalThis);
