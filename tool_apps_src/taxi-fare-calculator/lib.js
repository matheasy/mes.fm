/* MES Taxi Fare Calculator maths (global TX). Pure; tests: node tool_apps_src/taxi-fare-calculator-tests.js. Rates: data.js.
 * The fare is worked out without the meter's small steps (cities do the same in their own examples), so a real meter can be up to one step higher. */
(function (r) {
	"use strict";
	var D = null, MI = 1.609344;
	function data() { return D || (D = (typeof module !== "undefined" && module.exports) ? require("./data.js") : r.TX_DATA); }
	function city(id) { return data().filter(function (c) { return c.id === id; })[0] || null; }
	function tariffs(c, day) { return c.next && day >= c.next.from ? c.next.t : c.t; }
	function T(a) { return { name: a[0], when: a[1], flag: a[2], inc: a[3], perKm: a[4] / a[5], perMin: a[6] / a[7] * 60, stepFare: a[4], stepKm: a[5], waitFare: a[6], waitSec: a[7], bands: (a[8] || []).map(function (b) { return { from: b[0], perKm: b[1] / b[2] }; }) }; }
	// the distance part, band by band
	function pieces(t, km) { var o = [], from = t.inc, rate = t.perKm, i, to; for (i = 0; i <= t.bands.length; i++) { to = i < t.bands.length ? Math.max(from, t.bands[i].from) : Infinity; var k = Math.min(km, to) - from; if (k > 1e-9) o.push({ km: k, perKm: rate, fare: k * rate }); if (i < t.bands.length) { from = to; rate = t.bands[i].perKm; } } return o; }
	/* o: {city, tariff (index), km, wait (minutes), move (minutes on the move, only counted where the whole trip is charged by time), extras {index: how many}, flat (index or null), tip (percent), day "YYYY-MM-DD"} */
	function fare(o) {
		var c = o.city, ts = tariffs(c, o.day || "9999"), t = T(ts[Math.min(o.tariff || 0, ts.length - 1)]), km = Math.max(0, +o.km || 0), p = pieces(t, km), min = Math.max(0, +o.wait || 0) + (c.both ? Math.max(0, +o.move || 0) : 0), out = { t: t, pieces: p, min: min, start: t.flag, dist: p.reduce(function (a, x) { return a + x.fare; }, 0), time: min * t.perMin, up: 0, extras: [], flat: null };
		out.meter = out.start + out.dist + out.time; if (c.min && out.meter < c.min) { out.up = c.min - out.meter; out.meter = c.min; }
		if (o.flat != null && c.f && c.f[o.flat]) { out.flat = c.f[o.flat]; out.meter = out.flat[1]; }
		var all = 0; (c.x || []).forEach(function (x, i) { var n = o.extras ? +o.extras[i] || 0 : x[4] ? 1 : 0, v; if (!n || x[2] === "%%") return; v = x[2] === "%" ? out.meter * x[1] / 100 : x[1] * (x[2] === "f" ? 1 : n); out.extras.push({ i: i, name: x[0], n: n, v: v }); all += v; });
		(c.x || []).forEach(function (x, i) { var n = o.extras ? +o.extras[i] || 0 : x[4] ? 1 : 0; if (n && x[2] === "%%") { var v = (out.meter + all) * x[1] / 100; out.extras.push({ i: i, name: x[0], n: 1, v: v }); all += v; } });
		out.extra = all; out.sub = out.meter + all; out.tip = out.sub * Math.max(0, +o.tip || 0) / 100; out.total = out.sub + out.tip; return out;
	}
	function base(c) { var o = {}; (c.x || []).forEach(function (x, i) { if (x[4]) o[i] = 1; }); return o; }
	// own rates -> a city
	function own(v) { var n = function (x, d) { x = parseFloat(String(x).replace(",", ".")); return x >= 0 && x < 1e7 ? x : d; }; return { id: "own", n: "My rates", own: 1, cur: /^[A-Z]{3}$/.test(v.cur) ? v.cur : "CAD", t: [["My rate", "", n(v.flag, 0), n(v.inc, 0), n(v.km, 0), 1, n(v.min, 0), 60]], min: n(v.least, 0) || undefined, both: v.both ? 1 : undefined }; }
	var ZERO = { JPY: 1, KRW: 1 };
	function money(v, cur) { var d = ZERO[cur] ? 0 : 2; try { return new Intl.NumberFormat("en-CA", { style: "currency", currency: cur, currencyDisplay: "narrowSymbol", minimumFractionDigits: d, maximumFractionDigits: d }).format(v); } catch (e) { return v.toFixed(d) + " " + cur; } }
	// the same trip in the other cities that use the same money
	function compare(o) { return data().filter(function (c) { return c.cur === o.city.cur; }).map(function (c) { return { id: c.id, n: c.n, v: fare({ city: c, tariff: 0, km: o.km, wait: o.wait, move: o.move, day: o.day, extras: base(c) }).total }; }).sort(function (a, b) { return a.v - b.v; }); }
	var TX = { MI: MI, data: data, city: city, tariffs: tariffs, T: T, pieces: pieces, fare: fare, base: base, own: own, money: money, compare: compare };
	if (typeof module !== "undefined" && module.exports) module.exports = TX; else r.TX = TX;
})(typeof window !== "undefined" ? window : globalThis);
