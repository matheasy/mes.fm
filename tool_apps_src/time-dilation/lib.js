/* MESRel: special-relativity time-dilation maths (pure, no DOM). Tests: node tool_apps_src/time-dilation-tests.js
   Units in the trip functions: years and light-years, so c = 1. */
(function (root, factory) { if (typeof module === "object" && module.exports) module.exports = factory(); else root.MESRel = factory(); })(typeof self !== "undefined" ? self : this, function () {
	"use strict";
	var C = 299792458, G0 = 9.80665, DAY = 86400, YEAR = 365.25 * DAY, LY = C * YEAR, AU = 1.495978707e11;
	var A1G = G0 * YEAR / C;                 /* 1 g in light-years per year^2 (about 1.0323) */
	var MAXR = 7.6;                          /* slider range: rapidity 0..7.6 -> gamma up to ~1000 */

	function gammaOf(b) { b = Math.abs(b); if (b >= 1) return Infinity; return 1 / Math.sqrt((1 - b) * (1 + b)); }
	function betaOf(g) { if (g < 1) return 0; return Math.sqrt((g - 1) * (g + 1)) / g; }
	function slowdown(b) { b = Math.abs(b); return b * b / (1 + Math.sqrt((1 - b) * (1 + b))); }   /* 1 - 1/gamma without cancellation */
	function fromSlider(x) { var r = Math.max(0, Math.min(1, x)) * MAXR; return Math.tanh(r); }
	function toSlider(b) { b = Math.max(0, Math.min(0.9999999999, b)); return 0.5 * Math.log((1 + b) / (1 - b)) / MAXR; }

	var UNITS = { "m/s": 1, "mps": 1, "km/s": 1000, "kps": 1000, "km/h": 1000 / 3600, "kph": 1000 / 3600, "kmh": 1000 / 3600, "mph": 1609.344 / 3600, "mi/h": 1609.344 / 3600, "mi/s": 1609.344, "ft/s": 0.3048, "kn": 1852 / 3600, "mach": 340.29 };
	/* "0.9c", "90%", "270000 km/s", "900 mph", "gamma 7", "g=7": returns { beta, gamma, error } */
	function parseSpeed(str) {
		var s = String(str == null ? "" : str).trim().toLowerCase().replace(/,/g, "").replace(/\s+/g, " ");
		if (!s) return { error: "Type a speed." };
		var m = /^(?:gamma|γ|g|lorentz factor)\s*[=:]?\s*([0-9]*\.?[0-9]+(?:e[+-]?\d+)?)$/.exec(s);
		if (m) { var g = parseFloat(m[1]); if (!(g >= 1)) return { error: "The Lorentz factor is at least 1." }; return { beta: betaOf(g), gamma: g }; }
		m = /^([0-9]*\.?[0-9]+(?:e[+-]?\d+)?)\s*(%|c|\*c|x c|times c|percent|% of c|% c|%c|percent of c)?\s*(?:of the speed of light|speed of light)?$/.exec(s);
		if (m && m[2]) {
			var v = parseFloat(m[1]), b = /^(c|\*c|x c|times c)$/.test(m[2]) ? v : v / 100;
			if (!(b >= 0 && b < 1)) return { error: "A speed at or above the speed of light is not possible for anything with mass. Try less than 100%." };
			return { beta: b, gamma: gammaOf(b) };
		}
		m = /^([0-9]*\.?[0-9]+(?:e[+-]?\d+)?)\s*(m\/s|mps|km\/s|kps|km\/h|kph|kmh|mph|mi\/h|mi\/s|ft\/s|kn|mach)$/.exec(s);
		if (m) { var ms = parseFloat(m[1]) * UNITS[m[2]], b2 = ms / C; if (!(b2 < 1)) return { error: "That is the speed of light or more. Nothing with mass gets there." }; return { beta: b2, gamma: gammaOf(b2) }; }
		m = /^([0-9]*\.?[0-9]+(?:e[+-]?\d+)?)$/.exec(s);
		if (m) { var n = parseFloat(m[1]); if (n < 1) return { beta: n, gamma: gammaOf(n) }; return { error: "Add a unit (c, %, km/s, mph...) or write gamma 7." }; }
		return { error: "I could not read that. Try 0.9c, 90%, 270000 km/s or gamma 7." };
	}

	/* ------- formatting ------- */
	function sig(x, d) { if (!isFinite(x)) return x > 0 ? "∞" : "–"; if (x === 0) return "0"; d = d || 3; var a = Math.abs(x), e = Math.floor(Math.log10(a)); if (a >= 1e9 || a < 1e-3) { var s = x.toExponential(d - 1), p = s.split("e"); return p[0] + " × 10" + sup(parseInt(p[1], 10)); } var dec = Math.max(0, d - 1 - e); return trim(x.toFixed(Math.min(10, dec))); }
	function trim(s) { return s.indexOf(".") < 0 ? s : s.replace(/0+$/, "").replace(/\.$/, ""); }
	function sup(n) { var m = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", "-": "⁻" }; return String(n).split("").map(function (c) { return m[c] || c; }).join(""); }
	function commas(x, d) { var s = sig(x, d || 4); if (/×|∞|–/.test(s)) return s; var p = s.split("."); p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ","); return p.join("."); }
	function fmtYears(y) {   /* a duration given in years -> plain words */
		if (!isFinite(y)) return "∞"; var a = Math.abs(y);
		if (a === 0) return "0";
		if (a < 1 / 365.25 / 24 / 60) return sig(a * YEAR, 3) + " seconds";
		if (a < 1 / 365.25 / 24) return sig(a * 365.25 * 24 * 60, 3) + " minutes";
		if (a < 1 / 365.25) return sig(a * 365.25 * 24, 3) + " hours";
		if (a < 0.1) return sig(a * 365.25, 3) + " days";
		if (a < 1000) return sig(a, 3) + (Math.abs(a - 1) < 1e-9 ? " year" : " years");
		if (a < 1e6) return commas(a, 4) + " years";
		if (a < 1e9) return sig(a / 1e6, 4) + " million years";
		return sig(a / 1e9, 4) + " billion years";
	}
	function fmtSpeed(b) { var v = b * C; if (v < 1e3) return sig(v, 3) + " m/s"; if (v < 1e6) return sig(v / 1e3, 4) + " km/s"; return commas(v / 1e3, 6) + " km/s"; }
	function fmtPct(b) { var p = b * 100; if (p < 99) return sig(p, 3) + "%"; var nines = Math.min(12, Math.max(2, Math.floor(-Math.log10(1 - b) + 1e-9))); return trim((b * 100).toFixed(Math.max(0, nines - 1))) + "%"; }

	/* ------- twin trips (c = 1, years, light-years) ------- */
	/* constant speed with an instant turn-around (the textbook version). model: { kind: "const", beta, d, round } */
	function tripConst(d, beta, round) {
		var legs = round ? 2 : 1, g = gammaOf(beta), t = legs * d / beta;
		return { tEarth: t, tShip: t / g, peakBeta: beta, peakGamma: g, d: d, round: !!round };
	}
	/* one half of a leg under constant proper acceleration a (ly/yr^2): accelerate for the first half of the distance, decelerate for the second.
	   u = ship (proper) time since the leg started, 0..2*tau1. Returns x (ly), t (years), beta. */
	function legGeom(d, a) { var gp = 1 + a * d / 2, tau1 = Math.acosh(gp) / a; return { gp: gp, tau1: tau1, tauLeg: 2 * tau1, tLeg: 2 * Math.sqrt(gp * gp - 1) / a }; }
	function legAt(d, a, u) {
		var L = legGeom(d, a), tau1 = L.tau1;
		if (u <= tau1) { var th = a * u; return { x: (Math.cosh(th) - 1) / a, t: Math.sinh(th) / a, beta: Math.tanh(th) }; }
		var w = Math.max(0, L.tauLeg - u), th2 = a * w;               /* time still to go until arrival */
		return { x: d - (Math.cosh(th2) - 1) / a, t: L.tLeg - Math.sinh(th2) / a, beta: Math.tanh(th2) };
	}
	function trip1g(d, round, aG) {
		var a = (aG == null ? 1 : aG) * A1G, L = legGeom(d, a), legs = round ? 2 : 1;
		return { tEarth: legs * L.tLeg, tShip: legs * L.tauLeg, peakGamma: L.gp, peakBeta: betaOf(L.gp), a: a, d: d, round: !!round, legTau: L.tauLeg, legT: L.tLeg };
	}
	/* where is everyone at progress s in 0..1 of the trip? constant speed: s is Earth time; constant acceleration: s is the traveller's own time. */
	function tripState(model, s) {
		s = Math.max(0, Math.min(1, s));
		if (model.kind === "const") {
			var T = model.tEarth, t = s * T, half = T / (model.round ? 2 : 1), out = t <= half, b = model.beta, x;
			if (!model.round) x = b * t; else x = out ? b * t : model.d - b * (t - half);
			var back = model.round && t > half;
			return { t: t, tau: t / model.peakGamma, x: x, beta: (t > 0 && t < T) ? (back ? -b : b) : 0, phase: out ? "out" : "back", gamma: (t > 0 && t < T) ? model.peakGamma : 1 };
		}
		var tauTot = model.tShip, tau = s * tauTot, leg = model.legTau, a = model.a, d = model.d;
		if (!model.round || tau <= leg) { var g1 = legAt(d, a, Math.min(tau, leg)); return { t: g1.t, tau: tau, x: g1.x, beta: g1.beta, phase: "out", gamma: gammaOf(g1.beta) }; }
		var g2 = legAt(d, a, Math.min(tau - leg, leg));
		return { t: model.legT + g2.t, tau: tau, x: d - g2.x, beta: -g2.beta, phase: "back", gamma: gammaOf(g2.beta) };
	}
	function worldline(model, n) {   /* points {x,t,tau} along the traveller's path */
		var pts = []; n = n || 240; for (var i = 0; i <= n; i++) { var st = tripState(model, i / n); pts.push({ x: st.x, t: st.t, tau: st.tau }); }
		if (model.kind === "const") { var half = model.round ? model.tEarth / 2 : model.tEarth; var h = tripState(model, half / model.tEarth); pts.push({ x: h.x, t: h.t, tau: h.tau }); pts.sort(function (a, b) { return a.t - b.t; }); }
		return pts;
	}

	/* ------- light clock: a photon bounces between mirrors L apart ------- */
	function lightClock(beta) { var g = gammaOf(beta); return { gamma: g, pathRatio: g, tickRatio: 1 / g, sideways: beta * g /* v dt / (c dtau) */ }; }

	/* ------- a few real-world numbers ------- */
	var EVERYDAY = [
		{ n: "Walking", v: 1.4 }, { n: "A fast car (120 km/h)", v: 120 / 3.6 }, { n: "Passenger jet (900 km/h)", v: 250 }, { n: "Concorde (2,180 km/h)", v: 605.6 },
		{ n: "Space Shuttle in orbit", v: 7800 }, { n: "GPS satellite (orbital speed only)", v: 3874 }, { n: "Earth around the Sun", v: 29780 }, { n: "Parker Solar Probe, closest approach", v: 192000 },
		{ n: "Sun around the Milky Way", v: 230000 }, { n: "Earth's motion relative to the cosmic microwave background", v: 369820 }
	];
	var MUON = { tau0: 2.1969811e-6 };
	function muon(beta, distKm) { var g = gammaOf(beta), v = beta * C, tLab = MUON.tau0 * g, tTravel = (distKm * 1000) / v; return { gamma: g, lifetimeLab: tLab, travelTime: tTravel, survive: Math.exp(-tTravel / tLab), surviveNoDilation: Math.exp(-tTravel / MUON.tau0), meanRangeKm: v * tLab / 1000 }; }
	function kineticEnergy(mKg, beta) { return (gammaOf(beta) - 1) * mKg * C * C; }

	/* the full "what does this speed do" block used by the calculator */
	function summary(beta, years) {
		var g = gammaOf(beta);
		return { beta: beta, gamma: g, rate: 1 / g, slowPct: 100 * slowdown(beta), shipYears: years / g, distanceLy: beta * years, lengthContraction: 1 / g };
	}

	/* ------- spacetime: events, the interval, the Lorentz transformation, light cones and own time along a path -------
	   Units: x, y in light-years and ct in light-years (so ct = 5 means 5 years). An event is { x, ct } (or { x, y, ct } for the light cone).
	   Sign convention: (Delta s)^2 = (Delta x)^2 - (c Delta t)^2, so timelike is negative and spacelike is positive. */
	function interval2(dx, dct, dy) { return (dx - dct) * (dx + dct) + (dy ? dy * dy : 0); }   /* factored: no cancellation close to the light line */
	/* "timelike" | "lightlike" | "spacelike" | "same" (one and the same event). The tolerance is relative and only absorbs rounding (0.1 + 0.2 = 0.3) */
	function intervalKind(dx, dct, dy) {
		var r = Math.sqrt(dx * dx + (dy || 0) * (dy || 0)), t = Math.abs(dct), m = Math.max(r, t);
		if (m < 1e-12) return "same"; if (Math.abs(r - t) <= 1e-9 * m) return "lightlike"; return t > r ? "timelike" : "spacelike";
	}
	/* own time (years) of a clock carried steadily between two timelike events; the own length (light-years) between two spacelike ones */
	function ownTime(dx, dct, dy) { var s = interval2(dx, dct, dy); return s < 0 ? Math.sqrt(-s) : 0; }
	function ownLength(dx, dct, dy) { var s = interval2(dx, dct, dy); return s > 0 ? Math.sqrt(s) : 0; }
	/* home frame -> the frame of a ship moving at beta along +x (both share the origin). lorentz(lorentz(e, b), -b) = e */
	function lorentz(e, beta) { var g = gammaOf(beta), o = { x: g * (e.x - beta * e.ct), ct: g * (e.ct - beta * e.x) }; if (e.y !== undefined) o.y = e.y; return o; }
	function addSpeeds(a, b) { return (a + b) / (1 + a * b); }
	/* the ship speed that makes two events happen at the same moment (spacelike pairs only) or at the same place (timelike pairs only); null when no speed below c does it */
	function sameMomentSpeed(dx, dct) { return intervalKind(dx, dct) === "spacelike" ? dct / dx : null; }
	function samePlaceSpeed(dx, dct) { return intervalKind(dx, dct) === "timelike" ? dx / dct : null; }
	/* which event comes first, given B - A: 1 = A first, -1 = B first, 0 = the same moment */
	function order(dct) { return dct > 1e-9 ? 1 : dct < -1e-9 ? -1 : 0; }
	/* where P is as seen from the event at the apex (d = P - apex): future | past | elsewhere | future-light | past-light | here */
	function coneRegion(d) { var k = intervalKind(d.x, d.ct, d.y); return k === "same" ? "here" : k === "spacelike" ? "elsewhere" : (d.ct > 0 ? "future" : "past") + (k === "lightlike" ? "-light" : ""); }

	/* ------- a path drawn between two events: nodes [{x, ct}] with ct increasing; straight pieces, or a smooth curve (a natural cubic spline x(ct)) ------- */
	var GX = [0, 0.5384693101056831, 0.906179845938664], GW = [0.5688888888888889, 0.47862867049936647, 0.23692688505618908];   /* 5-point Gauss-Legendre */
	function gauss(f, a, b) { var m = (a + b) / 2, h = (b - a) / 2; return h * (GW[0] * f(m) + GW[1] * (f(m - h * GX[1]) + f(m + h * GX[1])) + GW[2] * (f(m - h * GX[2]) + f(m + h * GX[2]))); }
	/* own time along any speed curve: the integral of sqrt(1 - v^2) over ct */
	function ownTimeOf(v, a, b, n) { n = n || 64; var s = 0, h = (b - a) / n; for (var i = 0; i < n; i++) s += gauss(function (t) { var u = v(t); return Math.sqrt(Math.max(0, (1 - u) * (1 + u))); }, a + i * h, a + (i + 1) * h); return s; }
	function polylineOwnTime(nodes) {   /* { tau, legs: [{ dx, dct, beta, kind, tau }], ok }: ok = every piece is slower than light */
		var legs = [], tau = 0, good = true;
		for (var i = 1; i < nodes.length; i++) { var dx = nodes[i].x - nodes[i - 1].x, dct = nodes[i].ct - nodes[i - 1].ct, k = intervalKind(dx, dct), own = k === "timelike" ? ownTime(dx, dct) : 0; if (k !== "timelike" || dct <= 0) good = false; tau += own; legs.push({ dx: dx, dct: dct, beta: dct ? dx / dct : Infinity, kind: k, tau: own }); }
		return { tau: tau, legs: legs, ok: good };
	}
	function spline(nodes) {   /* natural cubic spline: second derivatives at the nodes */
		var n = nodes.length, M = [], u = [], i; for (i = 0; i < n; i++) { M[i] = 0; u[i] = 0; }
		for (i = 1; i < n - 1; i++) { var h0 = nodes[i].ct - nodes[i - 1].ct, h1 = nodes[i + 1].ct - nodes[i].ct, sg = h0 / (h0 + h1), p = sg * M[i - 1] + 2; M[i] = (sg - 1) / p; u[i] = (6 * ((nodes[i + 1].x - nodes[i].x) / h1 - (nodes[i].x - nodes[i - 1].x) / h0) / (h0 + h1) - sg * u[i - 1]) / p; }
		M[n - 1] = 0; for (i = n - 2; i >= 0; i--) M[i] = M[i] * M[i + 1] + u[i]; return M;
	}
	/* everything the picture needs about a path: x(ct), speed(ct), own time up to ct (tau), the pieces at or above light speed (fast), the top speed */
	function pathModel(nodes, smooth) {
		var n = nodes.length, M = smooth && n > 2 ? spline(nodes) : null, t0 = nodes[0].ct, t1 = nodes[n - 1].ct, fast = [], top = 0, i;
		function seg(t) { var k = 0; while (k < n - 2 && t > nodes[k + 1].ct) k++; return k; }
		function xOf(k, t) { var a = nodes[k], b = nodes[k + 1], h = b.ct - a.ct, A = (b.ct - t) / h, B = (t - a.ct) / h, x = A * a.x + B * b.x; return M ? x + ((A * A * A - A) * M[k] + (B * B * B - B) * M[k + 1]) * h * h / 6 : x; }
		function vOf(k, t) { var a = nodes[k], b = nodes[k + 1], h = b.ct - a.ct, v = (b.x - a.x) / h; if (!M) return v; var A = (b.ct - t) / h, B = (t - a.ct) / h; return v + ((3 * B * B - 1) * M[k + 1] - (3 * A * A - 1) * M[k]) * h / 6; }
		function mark(a, b) { var l = fast[fast.length - 1]; if (l && a - l[1] < 1e-9) l[1] = b; else fast.push([a, b]); }
		var LIM = 1 - 1e-9;
		for (i = 0; i < n - 1; i++) {
			var a = nodes[i].ct, b = nodes[i + 1].ct, h = b - a;
			if (!M) { var v = Math.abs(vOf(i, a)); top = Math.max(top, v); if (v >= LIM) mark(a, b); continue; }
			/* the speed is a parabola in t on each piece: its peak and its crossings of +-c are exact */
			var q2 = (M[i + 1] - M[i]) / (2 * h), q1 = M[i], q0 = vOf(i, a), cuts = [0, h], tp = q2 ? -q1 / (2 * q2) : -1;
			top = Math.max(top, Math.abs(q0), Math.abs(vOf(i, b)), tp > 0 && tp < h ? Math.abs(q0 + tp * (q1 + tp * q2)) : 0);
			[1, -1].forEach(function (c) { var k0 = q0 - c; if (Math.abs(q2) < 1e-14) { if (q1) cuts.push(-k0 / q1); } else { var D = q1 * q1 - 4 * q2 * k0; if (D > 0) { D = Math.sqrt(D); cuts.push((-q1 - D) / (2 * q2), (-q1 + D) / (2 * q2)); } } });
			cuts = cuts.filter(function (t) { return t >= 0 && t <= h; }).sort(function (x, y) { return x - y; });
			for (var j = 1; j < cuts.length; j++) { if (cuts[j] - cuts[j - 1] < 1e-9) continue; var mid = (cuts[j] + cuts[j - 1]) / 2; if (Math.abs(q0 + mid * (q1 + mid * q2)) >= LIM) mark(a + cuts[j - 1], a + cuts[j]); }
		}
		var cum = [0]; for (i = 0; i < n - 1; i++) cum.push(cum[i] + piece(i, nodes[i + 1].ct));
		function piece(k, t) { var a = nodes[k].ct; if (t <= a) return 0; if (!M) { var v = vOf(k, a); return (t - a) * Math.sqrt(Math.max(0, (1 - v) * (1 + v))); } return ownTimeOf(function (s) { return vOf(k, s); }, a, t, 24); }
		function tau(t) { t = Math.max(t0, Math.min(t1, t)); var k = seg(t); return cum[k] + piece(k, t); }
		function atTau(w) { var lo = t0, hi = t1; for (var z = 0; z < 50; z++) { var m = (lo + hi) / 2; if (tau(m) < w) lo = m; else hi = m; } return (lo + hi) / 2; }   /* the moment (home time) at which the path's own clock shows w */
		return { t0: t0, t1: t1, x: function (t) { t = Math.max(t0, Math.min(t1, t)); return xOf(seg(t), t); }, v: function (t) { t = Math.max(t0, Math.min(t1, t)); return vOf(seg(t), t); }, tau: tau, atTau: atTau, total: cum[n - 1], fast: fast, top: top, ok: fast.length === 0 };
	}
	/* a freehand line -> a few nodes (Ramer-Douglas-Peucker on x(ct)); the first and last points are kept */
	function simplify(pts, tol) {
		if (pts.length < 3) return pts.slice(); var a = pts[0], b = pts[pts.length - 1], w = -1, k = 0;
		for (var i = 1; i < pts.length - 1; i++) { var d = Math.abs(pts[i].x - (a.x + (b.x - a.x) * (pts[i].ct - a.ct) / (b.ct - a.ct))); if (d > w) { w = d; k = i; } }
		if (w <= tol) return [a, b]; return simplify(pts.slice(0, k + 1), tol).slice(0, -1).concat(simplify(pts.slice(k), tol));
	}

	return { C: C, G0: G0, DAY: DAY, YEAR: YEAR, LY: LY, AU: AU, A1G: A1G, MAXR: MAXR, gammaOf: gammaOf, betaOf: betaOf, slowdown: slowdown, fromSlider: fromSlider, toSlider: toSlider, parseSpeed: parseSpeed,
		sig: sig, commas: commas, fmtYears: fmtYears, fmtSpeed: fmtSpeed, fmtPct: fmtPct, tripConst: tripConst, trip1g: trip1g, legAt: legAt, legGeom: legGeom, tripState: tripState, worldline: worldline,
		lightClock: lightClock, EVERYDAY: EVERYDAY, muon: muon, kineticEnergy: kineticEnergy, summary: summary,
		interval2: interval2, intervalKind: intervalKind, ownTime: ownTime, ownLength: ownLength, lorentz: lorentz, addSpeeds: addSpeeds, sameMomentSpeed: sameMomentSpeed, samePlaceSpeed: samePlaceSpeed, order: order, coneRegion: coneRegion,
		ownTimeOf: ownTimeOf, polylineOwnTime: polylineOwnTime, pathModel: pathModel, simplify: simplify };
});
