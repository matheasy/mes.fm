/* MESWave: standing waves on a string (fixed ends) and in air pipes (open-open, closed-open). SI units.
   Driven picture = the exact steady state of a slightly damped wave shaken at the left end: K = k - iα, string and open pipe (pressure) sin K(L-x) / sin KL, pipe closed at the right (pressure) cos K(L-x) / cos KL. */
(function (g) {
	"use strict";
	var M = {}; M.KIND = { string: "String", open: "Pipe, both ends open", closed: "Pipe, one end closed" };
	M.vString = function (F, mu) { return Math.sqrt(F / mu); };
	M.vAir = function (C) { return 331.3 * Math.sqrt(1 + C / 273.15); };
	M.leff = function (kind, L, r) { return kind === "string" ? L : L + 0.6 * (r || 0) * (kind === "open" ? 2 : 1); };   // end correction 0.6 r for each open end
	M.harm = function (kind, i) { return kind === "closed" ? 2 * i - 1 : i; };   // the i-th possible one is harmonic number ...
	M.freq = function (kind, i, v, L) { return kind === "closed" ? (2 * i - 1) * v / (4 * L) : i * v / (2 * L); };
	M.near = function (kind, f, v, L) { var i = kind === "closed" ? Math.round((f * 4 * L / v + 1) / 2) : Math.round(f * 2 * L / v); return Math.max(1, i); };
	/* where it stands still / moves most, as fractions of the length. what = "move" (string or air movement) or "press" (air pressure) */
	M.nodes = function (kind, i, what) { var a = [], b = [], j, q; if (kind === "closed") { q = 2 * i - 1; for (j = 0; j <= q; j++) (((q - j) % 2 === 0) ? a : b).push(j / q); }   // from the closed right end (movement node) back to the open left end
		else { for (j = 0; j <= 2 * i; j++) ((j % 2 === 0) ? a : b).push(j / (2 * i)); if (kind === "open") { q = a; a = b; b = q; } }
		return what === "press" ? { n: b, a: a } : { n: a, a: b }; };
	function sinc(a, b) { return [Math.sin(a) * Math.cosh(b), Math.cos(a) * Math.sinh(b)]; } function cosc(a, b) { return [Math.cos(a) * Math.cosh(b), -Math.sin(a) * Math.sinh(b)]; } function div(p, q) { var d = q[0] * q[0] + q[1] * q[1]; return [(p[0] * q[0] + p[1] * q[1]) / d, (p[1] * q[0] - p[0] * q[1]) / d]; }
	/* complex amplitude at fraction u of the length; ph = kL, al = αL; what as above. The movement in a pipe follows the slope of the pressure. */
	M.amp = function (kind, what, ph, al, u) { var a = ph * (1 - u), b = -al * (1 - u), slope = kind !== "string" && what !== "press"; if (kind === "closed") return div(slope ? sinc(a, b) : cosc(a, b), cosc(ph, -al)); return div(slope ? cosc(a, b) : sinc(a, b), sinc(ph, -al)); };
	/* the biggest swing along the length: 1 / |sin KL| or 1 / |cos KL| */
	M.gain = function (kind, ph, al) { var d = kind === "closed" ? cosc(ph, -al) : sinc(ph, -al); return 1 / Math.hypot(d[0], d[1]); };
	var NN = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
	M.note = function (f) { if (!(f > 15 && f < 20000)) return null; var m = 69 + 12 * Math.log2(f / 440), r = Math.round(m); return { name: NN[((r % 12) + 12) % 12] + (Math.floor(r / 12) - 1), cents: Math.round((m - r) * 100) }; };
	M.pluck = function (p, n) { return 2 * Math.sin(n * Math.PI * p) / (n * n * Math.PI * Math.PI * p * (1 - p)); };   // harmonics of a string pulled to height 1 at fraction p
	if (typeof module !== "undefined" && module.exports) module.exports = M; else g.MESWave = M;
})(typeof window !== "undefined" ? window : this);
