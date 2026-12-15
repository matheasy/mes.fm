/* MESCurve: the maths of mes.fm/earth-curvature-calculator (pure, runs in node too: require('./lib.js')).
 * Everything is in metres and radians. The Earth is a sphere of radius R; refraction is modelled the usual surveyor's way, as a
 * sphere of the larger "effective" radius Re = R / (1 - k) with straight light rays (k = refraction coefficient: 0 = no air,
 * 0.13 = a common average over water, about 0.17 for the standard atmosphere, 1 = light bends as much as the Earth, so it looks flat).
 *   drop(d)      = R (sec(d/R) - 1)           how far the ground falls below a level line that starts at your feet (~ d^2 / 2R)
 *   horizon      = Re * acos(Re / (Re + h))    distance along the ground to your horizon (~ sqrt(2 Re h))
 *   hidden(d,h)  = Re (sec(d/Re - horizon angle) - 1) once the object stands beyond your horizon
 * Angles are measured at your eye from the level line (eye level): negative = below eye level.
 */
(function (root) {
	"use strict";
	var M = {};
	M.R_MEAN = 6371008.8;
	M.RADII = { mean: 6371008.8, equator: 6378137, polar: 6356752.3 };
	M.U = { km: 1000, mi: 1609.344, nmi: 1852, m: 1, ft: 0.3048 };
	M.DEG = 180 / Math.PI;
	M.K_STD = 0.13;

	/* effective radius for refraction coefficient k (k must stay below 1) */
	M.effR = function (R, k) {
		k = +k || 0;
		if (k >= 0.999) k = 0.999;
		return R / (1 - k);
	};
	function sec1(a) { return a >= Math.PI / 2 ? Infinity : 1 / Math.cos(a) - 1; }
	M.drop = function (d, R) { return d <= 0 ? 0 : R * sec1(d / R); };
	M.dropApprox = function (d, R) { return d * d / (2 * R); };
	M.dipAngle = function (h, Re) { return h <= 0 ? 0 : Math.acos(Re / (Re + h)); };
	M.horizon = function (h, Re) { return Re * M.dipAngle(h, Re); };
	M.horizonLine = function (h, Re) { return h <= 0 ? 0 : Math.sqrt(2 * Re * h + h * h); };
	M.hidden = function (d, h, Re) {
		var a = d / Re - M.dipAngle(Math.max(0, h), Re);
		return a <= 0 ? 0 : Re * sec1(a);
	};
	/* eye height needed to see the very bottom of an object at distance d */
	M.heightToSee = function (d, Re) { return M.drop(d, Re); };

	/* elevation angle (rad) of a point z metres up at ground distance d, seen from h metres up: on the globe (radius Re) and on a flat plane */
	M.elevGlobe = function (d, z, h, Re) {
		var th = d / Re, px = (Re + z) * Math.sin(th), py = (Re + z) * Math.cos(th) - (Re + h);
		if (px <= 0) return z >= h ? Math.PI / 2 : -Math.PI / 2;
		return Math.atan2(py, px);
	};
	M.elevFlat = function (d, z, h) {
		if (d <= 0) return z >= h ? Math.PI / 2 : -Math.PI / 2;
		return Math.atan2(z - h, d);
	};
	/* straight-line distance from the eye to a point z up at ground distance d (globe) */
	M.sightDist = function (d, z, h, Re) {
		var th = d / Re, px = (Re + z) * Math.sin(th), py = (Re + z) * Math.cos(th) - (Re + h);
		return Math.sqrt(px * px + py * py);
	};

	/* everything the page shows for one set of inputs:
	 * o = {d, h, t (object height), R, k}  (metres)  */
	M.solve = function (o) {
		var R = o.R || M.R_MEAN, k = +o.k || 0, Re = M.effR(R, k);
		var d = Math.max(0, +o.d || 0), h = Math.max(0, +o.h || 0), t = Math.max(0, +o.t || 0);
		var r = { d: d, h: h, t: t, R: R, k: k, Re: Re };
		r.drop = M.drop(d, R);
		r.dropRefr = M.drop(d, Re);
		r.horizon = M.horizon(h, Re);
		r.horizonLine = M.horizonLine(h, Re);
		r.dip = M.dipAngle(h, Re);
		r.hidden = M.hidden(d, h, Re);
		r.visible = Math.max(0, t - r.hidden);
		r.visibleFrac = t > 0 ? r.visible / t : 0;
		r.needH = M.heightToSee(d, Re);
		r.tilt = d / R;
		r.sight = M.sightDist(d, 0, h, Re);
		// angles on the globe (with the chosen refraction) and on a flat plane (no refraction)
		var zLow = Math.min(t, r.hidden);
		r.g = {
			base: M.elevGlobe(d, 0, h, Re), top: M.elevGlobe(d, t, h, Re), low: M.elevGlobe(d, zLow, h, Re), horizon: -r.dip
		};
		r.g.size = t > 0 ? r.g.top - r.g.base : 0;
		r.g.visSize = r.visible > 0 ? r.g.top - r.g.low : 0;
		r.f = { base: M.elevFlat(d, 0, h), top: M.elevFlat(d, t, h), horizon: 0 };
		r.f.size = t > 0 ? r.f.top - r.f.base : 0;
		r.lowered = r.f.top - r.g.top;       // how much lower the top looks on the globe than on a flat plane
		return r;
	};

	/* refraction coefficient from the weather (surveyor's formula): pressure in hPa, temperature in degrees C,
	 * temperature gradient in degrees per metre (the standard atmosphere cools 0.0065 per metre going up) */
	M.kFromWeather = function (p, tC, grad) {
		var T = tC + 273.15;
		if (!(T > 0)) return NaN;
		return 503 * p / (T * T) * (0.0343 + grad);
	};

	/* a slider position 0..steps on a log scale between lo and hi; position 0 = 0 when zero is allowed */
	M.logFromPos = function (pos, lo, hi, steps, zero) {
		steps = steps || 1000;
		if (zero && pos <= 0) return 0;
		var f = zero ? (pos - 1) / (steps - 1) : pos / steps;
		return lo * Math.pow(hi / lo, Math.max(0, Math.min(1, f)));
	};
	M.posFromLog = function (v, lo, hi, steps, zero) {
		steps = steps || 1000;
		if (zero && v <= 0) return 0;
		if (v <= lo) return zero ? 1 : 0;
		var f = Math.log(v / lo) / Math.log(hi / lo);
		f = Math.max(0, Math.min(1, f));
		return zero ? 1 + Math.round(f * (steps - 1)) : Math.round(f * steps);
	};
	/* a value rounded for a box after a slider move: 3 significant figures, whole numbers from 100 up */
	M.niceRound = function (v) {
		if (!isFinite(v) || v === 0) return 0;
		var a = Math.abs(v);
		if (a >= 100) return Math.round(v);
		return Number(v.toPrecision(3));
	};

	/* numbers + lengths for the page */
	M.fmtNum = function (v, sig) {
		if (!isFinite(v)) return "—";
		var a = Math.abs(v);
		if (a === 0) return "0";
		if (a >= 100000) return Math.round(v).toLocaleString("en-US");
		return Number(v.toPrecision(sig || 4)).toLocaleString("en-US", { maximumFractionDigits: 8 });
	};
	/* metres -> one length in the system the person uses ("metric" or "imperial"), smaller units for small values */
	M.fmtOne = function (m, sys) {
		if (!isFinite(m)) return "—";
		if (sys === "imperial") {
			var ft = m / 0.3048;
			if (Math.abs(m) >= 1609.344) return M.fmtNum(m / 1609.344) + " mi";
			if (Math.abs(ft) < 1 && m !== 0) return M.fmtNum(m / 0.0254) + " in";
			return M.fmtNum(ft) + " ft";
		}
		if (Math.abs(m) >= 1000) return M.fmtNum(m / 1000) + " km";
		if (Math.abs(m) < 1 && m !== 0) return M.fmtNum(m * 100) + " cm";
		return M.fmtNum(m) + " m";
	};
	/* both systems: the chosen one first, the other in brackets */
	M.fmtLen = function (m, sys) {
		if (!isFinite(m)) return "—";
		if (m === 0) return "0";
		var other = sys === "imperial" ? "metric" : "imperial";
		return M.fmtOne(m, sys) + " (" + M.fmtOne(m, other) + ")";
	};
	M.fmtAng = function (rad) {
		if (!isFinite(rad)) return "—";
		var d = rad * M.DEG, a = Math.abs(d);
		if (a === 0) return "0°";
		var s = a >= 1 ? d.toFixed(3) : a >= 0.01 ? d.toFixed(4) : Number(d.toPrecision(3)).toString();
		return (d > 0 ? "+" : "") + s.replace("-", "−") + "°";
	};
	/* degrees -> 0°12′34″ style, for people used to theodolites */
	M.fmtDms = function (rad) {
		if (!isFinite(rad)) return "—";
		var d = Math.abs(rad * M.DEG), deg = Math.floor(d), mn = Math.floor((d - deg) * 60), sc = ((d - deg) * 60 - mn) * 60;
		if (sc >= 59.95) { sc = 0; mn++; } if (mn >= 60) { mn = 0; deg++; }
		return (rad < 0 ? "−" : "") + deg + "°" + mn + "′" + sc.toFixed(1) + "″";
	};

	/* parse "22", "22km", "6 mi", "1,450 ft" -> {v, u} (u may be "") */
	M.parseLen = function (s) {
		var m = /^\s*(-?[\d.,]+)\s*(km|mi|nmi|m|ft)?\s*$/i.exec(String(s || ""));
		if (!m) return null;
		var v = parseFloat(m[1].replace(/,/g, ""));
		return isNaN(v) ? null : { v: v, u: (m[2] || "").toLowerCase() };
	};

	/* distances for the table, in the chosen unit */
	M.tableList = function (unit) {
		return unit === "mi" ? [1, 2, 3, 5, 10, 20, 30, 50, 100, 200, 500] : [1, 2, 5, 10, 20, 30, 50, 100, 200, 500, 1000];
	};

	/* share-link round trip */
	M.toQuery = function (s) {
		var q = "?d=" + s.d + s.du + "&h=" + s.h + s.hu;
		if (+s.t > 0) q += "&t=" + s.t + s.hu;
		if (+s.k) q += "&k=" + s.k;
		if (s.adv) q += "&m=a";
		if (s.R && Math.abs(s.R - M.R_MEAN) > 1) q += "&R=" + Math.round(s.R);
		return q;
	};
	M.fromQuery = function (search) {
		var out = {}, q = {}, m;
		String(search || "").replace(/^\?/, "").split("&").forEach(function (p) {
			var i = p.indexOf("=");
			if (i > 0) q[decodeURIComponent(p.slice(0, i))] = decodeURIComponent(p.slice(i + 1).replace(/\+/g, " "));
		});
		if ((m = /^([\d.]+)(km|mi|nmi)?$/.exec(q.d || ""))) { out.d = +m[1]; if (m[2]) out.du = m[2]; }
		if ((m = /^([\d.]+)(m|ft)?$/.exec(q.h || ""))) { out.h = +m[1]; if (m[2]) out.hu = m[2]; }
		if ((m = /^([\d.]+)(m|ft)?$/.exec(q.t || ""))) { out.t = +m[1]; if (m[2] && !out.hu) out.hu = m[2]; }
		if (q.k !== undefined && /^-?[\d.]+$/.test(q.k)) out.k = Math.max(-0.5, Math.min(0.95, +q.k));
		else if (q.r === "1") out.k = M.K_STD;                 // older links: &r=1 = standard refraction
		if (q.m === "a") out.adv = true;
		if (q.R && /^\d+$/.test(q.R) && +q.R > 1000) out.R = +q.R;
		return out;
	};

	if (typeof module !== "undefined" && module.exports) module.exports = M;
	root.MESCurve = M;
})(typeof window !== "undefined" ? window : this);
