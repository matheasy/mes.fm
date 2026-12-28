/* MESYM: the pure maths of the YouTube Money Calculator (node tool_apps_src/youtubemoney-tests.js). */
(function (root) {
	"use strict";
	var LO = 2, HI = 9; /* the sliders run from 100 to 1,000,000,000 on a log scale, 0..1000 */
	function nice2(v) { /* two leading digits: 123,456 -> 120,000 */
		if (!(v > 0)) return 0;
		var p = Math.pow(10, Math.max(0, Math.floor(Math.log(v) / Math.LN10 + 1e-9) - 1));
		return Math.round(v / p) * p;
	}
	function toSlider(v, lo, hi) { lo = lo == null ? LO : lo; hi = hi == null ? HI : hi; return v > 0 ? Math.max(0, Math.min(1000, Math.round((Math.log(v) / Math.LN10 - lo) / (hi - lo) * 1000))) : 0; }
	function fromSlider(s, lo, hi) { lo = lo == null ? LO : lo; hi = hi == null ? HI : hi; return nice2(Math.pow(10, lo + s / 1000 * (hi - lo))); }
	/** running total of the earnings, [0, month 1, ..., month n]; growth in % a month on the views */
	function project(monthlyViews, growth, months, rpm) {
		var out = [0], v = monthlyViews;
		for (var m = 1; m <= months; m++) { out.push(out[m - 1] + v * rpm / 1000); v *= 1 + growth / 100; }
		return out;
	}
	/** the growth (0..max %, steps of 0.5) whose total after n months comes closest to `total` */
	function growthFor(monthlyViews, months, rpm, total, max) {
		var best = 0, bd = Infinity;
		for (var g = 0; g <= max + 1e-9; g += 0.5) { var t = project(monthlyViews, g, months, rpm)[months], d = Math.abs(t - total); if (d < bd) { bd = d; best = g; } }
		return best;
	}
	/** first month (1, 2, ...) that earns at least `target` a month; 0 = never */
	function monthsTo(monthlyIncome, growth, target) {
		if (!(monthlyIncome > 0) || !(target > 0)) return 0;
		if (monthlyIncome >= target) return 1;
		if (!(growth > 0)) return 0;
		return Math.ceil(Math.log(target / monthlyIncome) / Math.log(1 + growth / 100) - 1e-9) + 1;
	}
	/** next round monthly income above the present one: 100, 200, 500, 1000, ... */
	function nextGoal(income) {
		if (!(income > 0)) return 100;
		var p = Math.pow(10, Math.floor(Math.log(income) / Math.LN10 + 1e-9)), k = [2, 5, 10, 20];
		for (var i = 0; i < k.length; i++) if (k[i] * p > income * 1.2) return Math.max(100, k[i] * p);
		return 50 * p;
	}
	var API = { nice2: nice2, toSlider: toSlider, fromSlider: fromSlider, project: project, growthFor: growthFor, monthsTo: monthsTo, nextGoal: nextGoal };
	root.MESYM = API;
	if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : globalThis);
