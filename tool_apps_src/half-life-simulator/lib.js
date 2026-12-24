/* MESHalf: radioactive decay. Times in any one unit; UNIT turns a unit into seconds. Every nucleus gets its own random life, drawn once from the exponential law, so any moment can be shown exactly (forwards and backwards). */
(function (g) {
	"use strict";
	var LN2 = Math.LN2, NA = 6.02214076e23, UNIT = { us: 1e-6, s: 1, min: 60, h: 3600, d: 86400, y: 365.25 * 86400 }, UN = { us: "µs", s: "s", min: "min", h: "h", d: "days", y: "years" };
	/* key: [name, half-life, unit, molar mass, what comes out, what it is used for] */
	var ISO = {
		c14: ["Carbon-14", 5730, "y", 14.003, "beta", "dating wood, bone and cloth"], tc99m: ["Technetium-99m", 6.01, "h", 98.906, "gamma", "hospital scans"], i131: ["Iodine-131", 8.02, "d", 130.906, "beta, gamma", "treating the thyroid"], f18: ["Fluorine-18", 109.8, "min", 18.001, "beta plus", "PET scans"],
		pa234m: ["Protactinium-234m", 1.16, "min", 234.043, "beta", "school half-life experiment"], rn222: ["Radon-222", 3.82, "d", 222.018, "alpha", "gas that collects in cellars"], co60: ["Cobalt-60", 5.27, "y", 59.934, "beta, gamma", "treating cancer, sterilising tools"], cs137: ["Caesium-137", 30.1, "y", 136.907, "beta, gamma", "nuclear fallout, gauges"],
		sr90: ["Strontium-90", 28.8, "y", 89.908, "beta", "thickness gauges"], h3: ["Tritium (hydrogen-3)", 12.32, "y", 3.016, "beta", "glowing exit signs"], am241: ["Americium-241", 432.6, "y", 241.057, "alpha, gamma", "smoke alarms"], ra226: ["Radium-226", 1600, "y", 226.025, "alpha, gamma", "old glowing watch dials"],
		po210: ["Polonium-210", 138.4, "d", 209.983, "alpha", "removing static, very poisonous"], u235: ["Uranium-235", 7.04e8, "y", 235.044, "alpha, gamma", "nuclear fuel"], k40: ["Potassium-40", 1.25e9, "y", 39.964, "beta, gamma", "dating rocks, found in bananas"], u238: ["Uranium-238", 4.468e9, "y", 238.051, "alpha", "dating the oldest rocks"]
	};
	var M = { LN2: LN2, NA: NA, UNIT: UNIT, UN: UN, ISO: ISO };
	M.lambda = function (T) { return LN2 / T; };
	M.frac = function (t, T) { return Math.pow(2, -t / T); };
	M.age = function (f, T) { return f > 0 ? T * Math.log(1 / f) / LN2 : Infinity; };   // time until the fraction f is left
	M.halfFrom = function (N0, N, t) { return N > 0 && N < N0 ? t * LN2 / Math.log(N0 / N) : NaN; };
	M.lives = function (n, rnd) { rnd = rnd || Math.random; var a = new Float64Array(n); for (var i = 0; i < n; i++) a[i] = -Math.log(1 - rnd()) / LN2; return a; };   // in half-lives
	M.left = function (lives, x) { var n = 0; for (var i = 0; i < lives.length; i++) if (lives[i] > x) n++; return n; };   // x = time in half-lives
	M.spread = function (N0, x) { var p = Math.pow(2, -x); return Math.sqrt(N0 * p * (1 - p)); };   // standard deviation of the number left (binomial)
	M.perGram = function (key) { var i = ISO[key]; return LN2 / (i[1] * UNIT[i[2]]) * NA / i[3]; };   // becquerels in one gram
	M.nice = function (sec) { var y = sec / UNIT.y; if (y >= 1) return [y, "y"]; if (sec >= 86400) return [sec / 86400, "d"]; if (sec >= 3600) return [sec / 3600, "h"]; if (sec >= 60) return [sec / 60, "min"]; if (sec >= 1e-3) return [sec, "s"]; return [sec * 1e6, "us"]; };
	if (typeof module !== "undefined" && module.exports) module.exports = M; else g.MESHalf = M;
})(typeof window !== "undefined" ? window : this);
