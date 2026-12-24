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

/* The Spacetime tab of the Time Dilation Simulator: a spacetime diagram with two events you drag and the interval between them, a 3D light cone, and a path you draw yourself.
   Maths: MESRel (lib.js, node-tested). app.js calls MESSpacetime(ctx) once and then resize() / step(dt). Everything is kept in HOME coordinates; the ship's view is worked out with R.lorentz.
   Links: ?tab=spacetime&sm=diagram|cone|path & ea=x,ct & eb=x,ct & u=0.6 & sv=home|ship|both & p=x,y,ct & path=x:ct,x:ct & curve=1 */
(function () {
	"use strict";
	var HOME = "#6cb2ff", SHIP = "#ff9a86", LIGHT = "#ffd27a", SPACE = "#54c878", TIME = "#5aa9ff", GAP = "#ffd34d", CA = "#ffffff", CB = "#f79ac9", DIM = "#9aa5bb", TXT = "#e8ecf5", BAD = "#ff5a5a", PI = Math.PI, TAU = PI * 2;
	window.MESSpacetime = function (X) {
		var R = X.R, $ = X.$, num = X.num, clamp = X.clamp, cv = $("td-sc"), c = cv.getContext("2d"), stage = $("td-sstage"), wrap = stage.parentNode;
		var MODES = ["diagram", "cone", "path"], UMAX = 0.99;
		var S = { sm: "diagram", a: { x: 0, ct: 0 }, b: { x: 3, ct: 5 }, u: 0.6, view: "home", snap: true, light: true, now: true, read: false, grid: false, hyper: false,
			p: { x: 1.5, y: 1, ct: 3 }, yaw: -0.6, pitch: 0.36, T: 5, plane: true, nodes: null, smooth: false };
		S.nodes = [{ x: 0, ct: 0 }, { x: 4, ct: 5 }, { x: 0, ct: 10 }];
		var play = false, prog = 1, sel = "b", drag = null, hand = false, walk = -1, V = {}, held = 0, PM = null;

		/* ---- words and numbers ---- */
		function f(x, d) { if (Math.abs(x) < 1e-9) return "0"; return R.sig(x, d || 4).replace(/^-/, "−"); }
		function yrs(x) { return f(x) + (Math.abs(Math.abs(x) - 1) < 1e-9 ? " year" : " years"); }
		function lys(x) { return f(x) + (Math.abs(Math.abs(x) - 1) < 1e-9 ? " light-year" : " light-years"); }
		function speedTxt(u) { return Math.abs(u) < 1e-9 ? "at rest" : R.fmtPct(Math.abs(u)) + " of c to the " + (u > 0 ? "right" : "left"); }
		function sub(a, b) { return { x: a.x - b.x, ct: a.ct - b.ct }; }
		var KIND = { timelike: ["Timelike", "more time than space: a clock can travel from one to the other"], lightlike: ["Lightlike", "exactly as much space as time: only light can make the trip"], spacelike: ["Spacelike", "more space than time: nothing can get from one to the other"], same: ["The same event", "same place, same moment"] };
		var KCOL = { timelike: "#8ec5ff", lightlike: LIGHT, spacelike: "#7fdc9c", same: TXT };
		function first(dct) { var o = R.order(dct); return o === 0 ? "same moment" : (o > 0 ? "A" : "B") + " first by " + yrs(Math.abs(dct)); }

		/* ---- drawing helpers ---- */
		function line(x1, y1, x2, y2, col, w, dash) { c.strokeStyle = col; c.lineWidth = w || 1; c.setLineDash(dash || []); c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); c.setLineDash([]); }
		function dot(x, y, r, col, ring) { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); if (ring) { c.strokeStyle = ring; c.lineWidth = 2; c.stroke(); } }
		function text(s, x, y, col, size, align, bold) { c.font = (bold ? "700 " : "") + size + "px sans-serif"; c.textAlign = align || "left"; c.lineJoin = "round"; c.strokeStyle = "rgba(6,9,16,0.9)"; c.lineWidth = 4; c.strokeText(s, x, y); c.fillStyle = col; c.fillText(s, x, y); }
		function math(s, x, y, col, size, align) { c.font = "italic " + size + "px 'Cambria Math','STIX Two Math',Georgia,serif"; c.textAlign = align || "left"; c.fillStyle = col; c.fillText(s, x, y); }
		function box(r) { c.fillStyle = "#080b12"; c.beginPath(); c.rect(r[0], r[1], r[2], r[3]); c.fill(); }
		function wrapText(s, x, y, w, lh, col, size, align) { c.font = size + "px sans-serif"; var ws = s.split(" "), l = "", n = 0; ws.forEach(function (q) { if (l && c.measureText(l + " " + q).width > w) { text(l, x, y + n * lh, col, size, align); n++; l = q; } else l = l ? l + " " + q : q; }); text(l, x, y + n * lh, col, size, align); return n + 1; }

		/* ================= 1. the diagram ================= */
		var RSTEP = [6, 8, 10, 15, 20, 30, 50, 75, 100, 150, 200, 300, 500, 1000, 2000];
		function toView(e, who) { return who === "ship" ? R.lorentz(e, S.u) : e; }
		function fromView(e, who) { return who === "ship" ? R.lorentz(e, -S.u) : e; }
		function reach(views) { var m = 0; views.forEach(function (w) { [S.a, S.b].forEach(function (e) { var q = toView(e, w); m = Math.max(m, Math.abs(q.x), Math.abs(q.ct)); }); }); m *= 1.08; for (var i = 0; i < RSTEP.length; i++) if (m <= RSTEP[i]) return RSTEP[i]; return m; }
		function gridStep(r) { return r <= 10 ? 1 : r <= 20 ? 2 : r <= 50 ? 5 : r <= 100 ? 10 : r <= 200 ? 20 : r <= 500 ? 50 : 200; }
		function diagram(r, who, rr, fs) {   /* r = [x, y, w, h]; rr = half the height (or width) in light-years; both axes share one scale, so light is always at 45 degrees */
			var ox = r[0] + r[2] / 2, oy = r[1] + r[3] / 2, s = Math.min(r[2], r[3]) / 2 / (rr * 1.04), xm = r[2] / 2 / s, tm = r[3] / 2 / s, g = gridStep(rr), i, far = (xm + tm) * 3;
			function PX(e) { return ox + e.x * s; } function PY(e) { return oy - e.ct * s; }
			V[who] = { r: r, ox: ox, oy: oy, s: s };
			c.save(); box(r); c.clip();
			var A = toView(S.a, who), B = toView(S.b, who), ax = PX(A), ay = PY(A), F = far * s;
			if (S.light) {
				c.fillStyle = "rgba(90,169,255,0.10)"; c.beginPath(); c.moveTo(ax, ay); c.lineTo(ax - F, ay - F); c.lineTo(ax + F, ay - F); c.closePath(); c.fill();
				c.fillStyle = "rgba(240,110,150,0.09)"; c.beginPath(); c.moveTo(ax, ay); c.lineTo(ax - F, ay + F); c.lineTo(ax + F, ay + F); c.closePath(); c.fill();
			}
			c.strokeStyle = "#1a2130"; c.lineWidth = 1; c.beginPath(); for (i = -Math.floor(xm / g) * g; i <= xm; i += g) { c.moveTo(ox + i * s, r[1]); c.lineTo(ox + i * s, r[1] + r[3]); } for (i = -Math.floor(tm / g) * g; i <= tm; i += g) { c.moveTo(r[0], oy - i * s); c.lineTo(r[0] + r[2], oy - i * s); } c.stroke();
			var ub = who === "ship" ? -S.u : S.u, moving = Math.abs(S.u) > 1e-9, own = who === "ship" ? SHIP : HOME, oth = who === "ship" ? HOME : SHIP, pr = who === "ship" ? "′" : "", po = who === "ship" ? "" : "′", gam = R.gammaOf(S.u);
			if (S.grid && moving) { c.strokeStyle = who === "ship" ? "rgba(108,178,255,0.22)" : "rgba(255,154,134,0.22)"; c.lineWidth = 1; c.beginPath(); var n = Math.min(60, Math.ceil((xm + tm) * gam / g)); for (i = -n; i <= n; i++) { var k = i * g, p0 = R.lorentz({ x: k, ct: 0 }, -ub), p1 = R.lorentz({ x: 0, ct: k }, -ub); c.moveTo(PX(p0) - ub * F, PY(p0) + F); c.lineTo(PX(p0) + ub * F, PY(p0) - F); c.moveTo(PX(p1) - F, PY(p1) + ub * F); c.lineTo(PX(p1) + F, PY(p1) - ub * F); } c.stroke(); }
			/* light through A */
			if (S.light) { line(ax - F, ay - F, ax + F, ay + F, "rgba(255,210,122,0.6)", 1.4, [6, 5]); line(ax - F, ay + F, ax + F, ay - F, "rgba(255,210,122,0.6)", 1.4, [6, 5]); }
			/* every event with the same interval from A: a hyperbola (two branches) */
			var D = sub(B, A), s2 = R.interval2(D.x, D.ct), kind = R.intervalKind(D.x, D.ct);
			if (S.hyper && (kind === "timelike" || kind === "spacelike")) { var q = Math.sqrt(Math.abs(s2)), L = Math.asinh((xm + tm) * 2 / q) || 1; c.strokeStyle = "rgba(255,211,77,0.75)"; c.lineWidth = 1.6; [1, -1].forEach(function (sg) { c.beginPath(); for (var j = 0; j <= 160; j++) { var w = -L + 2 * L * j / 160, hx = kind === "timelike" ? q * Math.sinh(w) : sg * q * Math.cosh(w), ht = kind === "timelike" ? sg * q * Math.cosh(w) : q * Math.sinh(w); c[j ? "lineTo" : "moveTo"](ax + hx * s, ay - ht * s); } c.stroke(); }); }
			/* the viewer's own axes */
			line(r[0], oy, r[0] + r[2], oy, own, 1.8); line(ox, r[1], ox, r[1] + r[3], own, 1.8);
			var small = Math.max(9, fs * 0.76); for (i = g; i < tm; i += g) { if (rr / g > 8 && Math.round(i / g) % 2) continue; text(f(i), ox - 5, oy - i * s + 4, DIM, small, "right"); text(f(-i), ox - 5, oy + i * s + 4, DIM, small, "right"); } for (i = g; i < xm; i += g) { if (rr / g > 8 && Math.round(i / g) % 2) continue; text(f(i), ox + i * s, oy + small + 4, DIM, small, "center"); text(f(-i), ox - i * s, oy + small + 4, DIM, small, "center"); }
			/* the other one's axes, tilted; ticks where that person's own clock / tape measure shows 1, 2, 3 ... */
			var reachT = Math.min(tm / 1, Math.abs(ub) > 0 ? xm / Math.abs(ub) : 1e9), hd = null;
			if (moving) {
				line(ox - ub * F, oy + F, ox + ub * F, oy - F, oth, 1.8); line(ox - F, oy + ub * F, ox + F, oy - ub * F, oth, 1.8);
				c.fillStyle = oth; for (i = -40; i <= 40; i++) { if (!i) continue; var tk = R.lorentz({ x: 0, ct: i * g }, -ub), sk = R.lorentz({ x: i * g, ct: 0 }, -ub); if (Math.abs(tk.ct) < tm) { c.beginPath(); c.arc(PX(tk), PY(tk), 2.4, 0, TAU); c.fill(); } if (Math.abs(sk.x) < xm) { c.beginPath(); c.arc(PX(sk), PY(sk), 2.4, 0, TAU); c.fill(); } }
			}
			var hk = drag && drag.t === "axis" ? drag.k || 0.8 : [0.8, 0.62, 0.92, 0.45].filter(function (z) { return [A, B].every(function (E) { return Math.hypot(ox + ub * reachT * z * s - PX(E), oy - reachT * z * s - PY(E)) > 36; }); })[0] || 0.8;   /* the grip on the time line keeps clear of A and B */
			hd = { x: ox + ub * reachT * hk * s, y: oy - reachT * hk * s, k: hk }; V[who].hd = hd;
			/* now lines through A */
			if (S.now) { line(r[0], ay, r[0] + r[2], ay, own, 1.3, [2, 5]); if (moving) line(ax - F, ay + ub * F, ax + F, ay - ub * F, oth, 1.3, [2, 5]);
				text((who === "ship" ? "ship" : "home") + ": “now” at A", r[0] + 6, ay - 5, own, small); if (moving && Math.abs(ub) > 0.04) { var lx = Math.min(r[0] + r[2] - 6, ub > 0 ? ax + (ay - r[1] - 20) / ub : ax + (r[1] + r[3] - ay - 12) / -ub); c.save(); c.translate(lx, ay - ub * (lx - ax)); c.rotate(-Math.atan(ub)); text((who === "ship" ? "home" : "ship") + ": “now” at A", -4, -6, oth, small, "right"); c.restore(); } }
			/* reading lines for both events */
			if (S.read) [A, B].forEach(function (E) { var X0 = PX(E), Y0 = PY(E); line(X0, Y0, X0, oy, own, 1.2, [4, 4]); line(X0, Y0, ox, Y0, own, 1.2, [4, 4]); if (moving) { var o = R.lorentz(E, ub), fx = R.lorentz({ x: o.x, ct: 0 }, -ub), ft = R.lorentz({ x: 0, ct: o.ct }, -ub); line(X0, Y0, PX(fx), PY(fx), oth, 1.2, [4, 4]); line(X0, Y0, PX(ft), PY(ft), oth, 1.2, [4, 4]); } });
			line(ax, ay, PX(B), PY(B), KCOL[kind], 2.4);
			/* names */
			var top = r[1] + fs * 1.3;
			text((who === "ship" ? "The ship's view" : "The view from home") + (moving || r[2] < 460 ? "" : " (the ship is at rest)"), r[0] + 8, top, own, fs, "left", true);
			text("ct" + pr, ox + 7, r[1] + fs * 1.4, own, fs, "left", true); text("x" + pr, r[0] + r[2] - 8, oy - 7, own, fs, "right", true);
			if (moving) { var xe = Math.min(xm, tm / Math.max(1e-9, Math.abs(ub))) * 0.9; text("x" + po, ox + xe * s, oy - ub * xe * s + fs + 6, oth, fs, "center", true); }
			dot(hd.x, hd.y, 9, "#0d1220", oth); c.fillStyle = oth; c.font = "700 11px sans-serif"; c.textAlign = "center"; c.fillText("↔", hd.x, hd.y + 4); var hl = (who === "ship" ? "home" : "ship") + (moving ? " ct" + po : ""), hr = ub >= 0; c.font = "700 " + fs * 0.9 + "px sans-serif"; var hw = c.measureText(hl).width + 20; if (hr && hd.x + hw > r[0] + r[2]) hr = false; else if (!hr && hd.x - hw < r[0]) hr = true;
			text(hl, hd.x + (hr ? 14 : -14), hd.y + 4, oth, fs * 0.9, hr ? "left" : "right", true);
			if (S.light && r[2] > 230) { if (ay - r[1] > 70) text("A's future", ax - 28, Math.max(r[1] + fs * 4.4, ay - r[3] * 0.33), "rgba(142,197,255,0.85)", small, "right"); if (r[1] + r[3] - ay > 60) text("A's past", ax - 28, Math.min(r[1] + r[3] - 12, ay + r[3] * 0.34), "rgba(247,154,201,0.85)", small, "right"); }
			[[A, CA, "A", "a"], [B, CB, "B", "b"]].forEach(function (z) { var zx = PX(z[0]), zy = PY(z[0]); dot(zx, zy, sel === z[3] ? 8 : 7, z[1], "#05070d"); if (sel === z[3]) { c.strokeStyle = z[1]; c.lineWidth = 1.5; c.beginPath(); c.arc(zx, zy, 12, 0, TAU); c.stroke(); } var lab = z[2] + " (" + f(z[0].x, 3) + ", " + f(z[0].ct, 3) + ")", right = zx < r[0] + r[2] - 90; text(lab, zx + (right ? 15 : -15), zy + (z[3] === "a" ? fs + 6 : -8), z[1], fs, right ? "left" : "right", true); });
			c.restore(); c.strokeStyle = "#2a3040"; c.lineWidth = 1; c.strokeRect(r[0] + 0.5, r[1] + 0.5, r[2] - 1, r[3] - 1);
		}
		function niceTop(m) { var st = [1, 2, 3, 5, 8, 10, 15, 20, 30, 40, 50, 75, 100, 150, 200, 300, 500], i = 0; for (i = 0; i < st.length; i++) if (m <= st[i] * 0.98) return st[i]; var e = Math.pow(10, Math.floor(Math.log10(m))); return Math.ceil(m / e) * e; }
		function bars(r, fs) {
			var h = sub(S.b, S.a), q = R.lorentz(h, S.u), s2 = R.interval2(h.x, h.ct), kind = R.intervalKind(h.x, h.ct), G = [["(Δx)²", h.x * h.x, q.x * q.x, SPACE], ["−(cΔt)²", -h.ct * h.ct, -q.ct * q.ct, TIME], ["(Δs)²", s2, s2, GAP]], m = 0;
			G.forEach(function (g) { m = Math.max(m, Math.abs(g[1]), Math.abs(g[2])); }); m = niceTop(m || 1);
			box(r); c.strokeStyle = "#2a3040"; c.lineWidth = 1; c.strokeRect(r[0] + 0.5, r[1] + 0.5, r[2] - 1, r[3] - 1);
			var low = r[3] < 230 && r[2] > 300;   /* a low, wide box (phones): formula and name share one line */
			math("(Δs)² = (Δx)² − (cΔt)²", low ? r[0] + 10 : r[0] + r[2] / 2, r[1] + fs * 1.6, TXT, Math.min(fs * 1.25, r[2] / 11.5), low ? "left" : "center"); text(KIND[kind][0].toLowerCase(), low ? r[0] + r[2] - 10 : r[0] + r[2] / 2, r[1] + fs * (low ? 1.6 : 3), KCOL[kind], fs, low ? "right" : "center", true);
			var top = r[1] + fs * (low ? 2.6 : 4.6), bot = r[1] + r[3] - fs * 2.9, mid = (top + bot) / 2, hh = (bot - top) / 2 - fs * 0.6, gw = (r[2] - 12) / 3, bw = Math.min(38, gw * 0.4), sm = Math.max(9, fs * 0.76);
			G.forEach(function (g, i) { var gx = r[0] + 6 + gw * (i + 0.5); [1, 2].forEach(function (k) { var v = g[k] / m, x = gx + (k === 1 ? -bw - 1.5 : 1.5), H = Math.abs(v) * hh; c.globalAlpha = k === 1 ? 1 : 0.55; c.fillStyle = g[3]; c.fillRect(x, v > 0 ? mid - H : mid, bw, Math.max(0.5, H)); c.globalAlpha = 1; if (k === 2) { c.strokeStyle = SHIP; c.lineWidth = 1.5; c.strokeRect(x + 0.75, (v > 0 ? mid - H : mid) + 0.75, bw - 1.5, Math.max(0.5, H - 1.5)); }
					text(k === 1 ? "home" : "ship", x + bw / 2, r[1] + r[3] - fs * 1.7, k === 1 ? HOME : SHIP, Math.min(sm, bw * 0.42 + 2), "center"); var vs = f(g[k], 3), sz = Math.min(sm + 1, bw * 1.9 / Math.max(2.4, vs.length)); text(vs, x + bw / 2, v > 0 ? mid - H - 4 : mid + H + sz + 1, g[3], Math.max(8, sz), "center"); });
				math(g[0], gx, r[1] + r[3] - fs * 0.5, TXT, fs, "center"); });
			line(r[0] + 6, mid, r[0] + r[2] - 6, mid, "#7d879b", 1.2);
		}
		function drawDiagram(W, H, fs) {
			var both = S.view === "both", views = both ? ["home", "ship"] : [S.view === "ship" ? "ship" : "home"], tall = W < H * 1.15, bw, areas; V = {};
			if (!held) V.rr = reach(views); else V.rr = held;
			if (tall) { bw = clamp(H * 0.3, 120, 210); var dh = H - bw - 8; areas = both ? [[4, 4, W - 8, dh / 2 - 6], [4, dh / 2 + 2, W - 8, dh / 2 - 6]] : [[4, 4, W - 8, dh - 4]]; bars([4, H - bw - 4, W - 8, bw], Math.min(fs, 12)); }
			else { bw = clamp(W * (both ? 0.22 : 0.3), 150, 330); var dw = W - bw - 12; areas = both ? [[4, 4, dw / 2 - 4, H - 8], [dw / 2 + 4, 4, dw / 2 - 4, H - 8]] : [[4, 4, dw, H - 8]]; bars([W - bw - 4, 4, bw, H - 8], Math.min(fs, bw / 15)); }
			var rr = V.rr; views.forEach(function (w, i) { diagram(areas[i], w, rr, fs); }); V.rr = rr; V.views = views;
		}

		/* ================= 2. the light cone ================= */
		var HC = 5;
		function proj(x, y, t) { var a = Math.cos(S.yaw), b = Math.sin(S.yaw), x1 = x * a - y * b, y1 = x * b + y * a; return [V.cx + V.k * x1, V.cy - V.k * (t * Math.cos(S.pitch) + y1 * Math.sin(S.pitch)), y1 * Math.cos(S.pitch) - t * Math.sin(S.pitch)]; }
		function poly(pts, fill, stroke, w) { c.beginPath(); pts.forEach(function (p, i) { c[i ? "lineTo" : "moveTo"](p[0], p[1]); }); c.closePath(); if (fill) { c.fillStyle = fill; c.fill(); } if (stroke) { c.strokeStyle = stroke; c.lineWidth = w || 1; c.stroke(); } }
		function ring(rad, t, col, w, fill) { var pts = []; for (var i = 0; i < 72; i++) pts.push(proj(rad * Math.cos(i / 72 * TAU), rad * Math.sin(i / 72 * TAU), t)); poly(pts, fill, col, w); }
		function coneHalf(sg, rgb) {
			var n = 48, tri = [], i; for (i = 0; i < n; i++) { var a = i / n * TAU, b = (i + 1) / n * TAU, m = (a + b) / 2, p = proj(HC * Math.cos(a), HC * Math.sin(a), sg * HC), q = proj(HC * Math.cos(b), HC * Math.sin(b), sg * HC); tri.push({ p: p, q: q, z: (p[2] + q[2]) / 2, l: 0.13 + 0.1 * (0.5 + 0.5 * Math.cos(m + S.yaw - 0.8)) }); }
			tri.sort(function (a, b) { return b.z - a.z; }); var o = proj(0, 0, 0); tri.forEach(function (t) { poly([o, t.p, t.q], "rgba(" + rgb + "," + t.l.toFixed(3) + ")"); });
			for (i = 1; i <= HC; i++) ring(i, sg * i, "rgba(" + rgb + "," + (i === HC ? 0.95 : 0.3) + ")", i === HC ? 1.8 : 1);
			for (i = 0; i < 12; i++) { var e = proj(HC * Math.cos(i / 12 * TAU), HC * Math.sin(i / 12 * TAU), sg * HC); line(o[0], o[1], e[0], e[1], "rgba(" + rgb + ",0.25)", 1); }
		}
		function coneP() { return coneShip() ? R.lorentz(S.p, S.u) : S.p; }
		function coneShip() { return S.view === "ship"; }
		var REG = { future: ["In A's future", "A can still affect it: a ship or a signal gets there in time", "#8ec5ff"], past: ["In A's past", "it could have affected A: a ship or a signal reaches A in time", "#f79ac9"], elsewhere: ["Elsewhere", "too far away for the time between them: neither can affect the other", "#7fdc9c"], "future-light": ["On the future cone", "only light sent out from A arrives there", LIGHT], "past-light": ["On the past cone", "A sees it now: its light is just arriving", LIGHT], here: ["At A itself", "the same event", TXT] };
		function drawCone(W, H, fs) {
			var tall = W < H * 1.15, iw = tall ? Math.min(118, W * 0.3) : clamp(W * 0.26, 130, 240), mapR = tall ? [W - iw - 6, H - iw - 6, iw, iw] : [W - iw - 8, (H - iw) / 2, iw, iw], cw = tall ? W : W - iw - 16;
			var cp = Math.cos(S.pitch), sp = Math.sin(S.pitch), need = HC * (cp + sp) * 2 + 1.2; V = { cx: cw / 2, cy: H / 2 + (tall ? 0 : 4), k: Math.min(H / need, cw / (2 * HC * 1.22)) }; V.map = mapR;
			var ship = coneShip(), own = ship ? SHIP : HOME, oth = ship ? HOME : SHIP, ub = ship ? -S.u : S.u, P = coneP(), T = S.T, sm = Math.max(9, fs * 0.82), i, moving = Math.abs(S.u) > 1e-9;
			coneHalf(-1, "240,110,150");
			/* the "now" sheets: the viewer's (flat) and the other one's (tilted). They touch the cone only at A */
			if (S.plane) { var E = HC * 1.12; c.lineWidth = 1; var gr = []; for (i = -5; i <= 5; i++) { var g1 = proj(i, -5, 0), g2 = proj(i, 5, 0), g3 = proj(-5, i, 0), g4 = proj(5, i, 0); line(g1[0], g1[1], g2[0], g2[1], "rgba(154,165,187,0.2)", 1); line(g3[0], g3[1], g4[0], g4[1], "rgba(154,165,187,0.2)", 1); }
				poly([proj(-E, -E, 0), proj(E, -E, 0), proj(E, E, 0), proj(-E, E, 0)], ship ? "rgba(255,154,134,0.10)" : "rgba(108,178,255,0.10)", own, 1);
				if (moving) poly([proj(-E, -E, -ub * E), proj(E, -E, ub * E), proj(E, E, ub * E), proj(-E, E, -ub * E)], ship ? "rgba(108,178,255,0.13)" : "rgba(255,154,134,0.13)", oth, 1.2); if (cw > 380) { var cor = function (k, sg) { return [[-E, -E], [E, -E], [E, E], [-E, E]].map(function (z) { return proj(z[0], z[1], k * z[0]); }).sort(function (a, b) { return sg * (a[0] - b[0]); })[0]; }, n1 = cor(0, -1), n2 = cor(ub, 1);
					text(ship ? "ship: “now”" : "home: “now”", Math.min(n1[0], cw - 6), n1[1] + sm + 6, own, sm, "right"); if (moving) text(ship ? "home: “now”" : "ship: “now”", Math.max(n2[0], 6), n2[1] + (n2[1] > proj(-E, -E, 0)[1] ? sm + 6 : -6), oth, sm); } }
			/* axes */
			var ex = proj(HC * 1.12, 0, 0), ey = proj(0, HC * 1.12, 0), e0 = proj(0, 0, -HC), e1 = proj(0, 0, HC * 1.1), pr = ship ? "′" : "", o = proj(0, 0, 0), nx = proj(-HC, 0, 0), ny = proj(0, -HC, 0);
			line(nx[0], nx[1], ex[0], ex[1], own, 1.6); line(ny[0], ny[1], ey[0], ey[1], own, 1.6);
			coneHalf(1, "90,169,255");
			line(e0[0], e0[1], e1[0], e1[1], own, 1.8);
			if (moving) { var w0 = proj(-ub * HC, 0, -HC), w1 = proj(ub * HC, 0, HC); line(w0[0], w0[1], w1[0], w1[1], oth, 2.2); text(ship ? "home" : "ship", w1[0] + 8, w1[1] - 4, oth, fs, "left", true); }
			text("x" + pr, ex[0] + 6, ex[1] + 4, own, fs, "left", true); text("y" + pr, ey[0] + 6, ey[1] + 4, own, fs, "left", true); text("ct" + pr, e1[0] - 8, e1[1] + 2, own, fs, "right", true);
			/* the flash of light at the moment T */
			ring(Math.abs(T), T, LIGHT, 2.6, "rgba(255,210,122,0.12)");
			/* where P sits for every other ship: it slides on a curve that never crosses the cone */
			if (ship || drag === "spd") { c.strokeStyle = "rgba(255,211,77,0.75)"; c.lineWidth = 1.6; c.setLineDash([5, 4]); c.beginPath(); for (i = 0; i <= 120; i++) { var ps = R.lorentz(S.p, Math.tanh(-2.4 + 4.8 * i / 120)), pq = proj(ps.x, ps.y, ps.ct); c[i ? "lineTo" : "moveTo"](pq[0], pq[1]); } c.stroke(); c.setLineDash([]); }
			var reg = REG[R.coneRegion(S.p)], pp = proj(P.x, P.y, P.ct), pf = proj(P.x, P.y, 0); line(o[0], o[1], pp[0], pp[1], reg[2], 2.4); line(pp[0], pp[1], pf[0], pf[1], "rgba(247,154,201,0.7)", 1.4, [3, 4]); dot(pf[0], pf[1], 3, "rgba(247,154,201,0.8)");
			dot(o[0], o[1], 6, CA, "#05070d"); text("A", o[0] - 12, o[1] + 16, CA, fs, "right", true); dot(pp[0], pp[1], 9, CB, "#05070d"); text("P", pp[0], pp[1] - 14, CB, fs * 1.05, "center", true);
			V.p = pp; V.ph = [pp[0] + 30, pp[1]]; dot(V.ph[0], V.ph[1], 11, "#0d1220", CB); c.fillStyle = CB; c.font = "700 13px sans-serif"; c.textAlign = "center"; c.fillText("↕", V.ph[0], V.ph[1] + 5);
			var ft = proj(0, 0, HC), pt = proj(0, 0, -HC); text("future", ft[0] - V.k * 2.4, ft[1] + 4, "#8ec5ff", fs, "center", true); text("past", pt[0] - V.k * 2.4, pt[1] + 4, "#f79ac9", fs, "center", true); if (cw > 330) { var el = V.k * 4.1; text("elsewhere", V.cx - el, V.cy - V.k * 1.3, "#7fdc9c", fs, "center", true); }
			text(ship ? "The ship's view" : "The view from home", 10, fs * 1.6, own, fs, "left", true); if (cw > 480) text("drag to turn · drag P to move it · ↕ earlier or later", 10, fs * 3, DIM, sm);
			/* map of space at the moment T: the circle of light */
			var r = mapR, mk = r[2] / 2 / (HC * 1.12), mx = r[0] + r[2] / 2, my = r[1] + r[3] / 2; c.save(); box(r); c.clip(); line(r[0], my, r[0] + r[2], my, "#2a3040", 1); line(mx, r[1], mx, r[1] + r[3], "#2a3040", 1); c.fillStyle = "rgba(255,210,122,0.13)"; c.strokeStyle = LIGHT; c.lineWidth = 2; c.beginPath(); c.arc(mx, my, Math.abs(T) * mk, 0, TAU); c.fill(); c.stroke(); dot(mx, my, 4, CA); dot(mx + P.x * mk, my - P.y * mk, 5, CB); text("A", mx - 6, my + 14, CA, sm, "right", true); text("P", mx + P.x * mk + 8, my - P.y * mk + 4, CB, sm, "left", true); c.restore(); c.strokeStyle = "#2a3040"; c.lineWidth = 1; c.strokeRect(r[0] + 0.5, r[1] + 0.5, r[2] - 1, r[3] - 1);
			text(tall ? "from above" : "Space seen from above", mx, r[1] - 7, TXT, sm, "center", true);
			var tt = Math.abs(T) < 0.05 ? "the flash happens now, at A" : T > 0 ? yrs(+T.toFixed(1)) + " after A: light has spread" : yrs(+(-T).toFixed(1)) + " before A: light closing in"; if (tall) text(tt, 10, H - 10, LIGHT, sm); else { wrapText(tt, mx, r[1] + r[3] + sm * 1.5, r[2] + 6, sm * 1.3, LIGHT, sm, "center"); }
		}

		/* ================= 3. your own path ================= */
		function model() { PM = R.pathModel(S.nodes, S.smooth); return PM; }
		function endT() { return S.nodes[S.nodes.length - 1]; }
		function straightTau() { var e = endT(); return R.ownTime(e.x, e.ct); }
		function drawPath(W, H, fs) {
			var tall = W < H * 1.15, bh = tall ? clamp(H * 0.25, 112, 150) : 0, bw = tall ? 0 : clamp(W * 0.36, 210, 380), r = tall ? [4, 4, W - 8, H - bh - 10] : [4, 4, W - bw - 12, H - 8], E = endT(), T = E.ct;
			var pad = fs * 1.9, s = Math.min((r[3] - pad * 1.7) / T, (r[2] - 20) / (T * 1.06)), ox = r[0] + r[2] / 2, oy = r[1] + r[3] - pad * 0.8, xm = r[2] / 2 / s, i, sm = Math.max(9, fs * 0.8), P = PM || model();
			if (!drag && s > 0) { /* keep both ends in the picture */ }
			V = { r: r, ox: ox, oy: oy, s: s }; function PX(x) { return ox + x * s; } function PY(t) { return oy - t * s; }
			c.save(); box(r); c.clip(); c.strokeStyle = "#1a2130"; c.lineWidth = 1; c.beginPath(); for (i = -Math.floor(xm); i <= xm; i++) { c.moveTo(PX(i), r[1]); c.lineTo(PX(i), r[1] + r[3]); } for (i = 0; i <= T + 1; i++) { c.moveTo(r[0], PY(i)); c.lineTo(r[0] + r[2], PY(i)); } c.stroke();
			/* the diamond that anything slower than light must stay inside: after A, before B */
			var hx1 = (T + E.x) / 2, hx2 = (E.x - T) / 2; poly([[PX(0), PY(0)], [PX(hx1), PY(hx1)], [PX(E.x), PY(T)], [PX(hx2), PY(-hx2)]], "rgba(90,169,255,0.09)"); c.setLineDash([6, 5]); poly([[PX(0), PY(0)], [PX(hx1), PY(hx1)], [PX(E.x), PY(T)], [PX(hx2), PY(-hx2)]], null, "rgba(255,210,122,0.55)", 1.3); c.setLineDash([]);
			var lim = Math.max(9, sm); for (i = 1; i <= T; i++) if (i % 2 === 0) text(f(i), r[0] + 22, PY(i) + 4, DIM, lim, "right"); text("ct (home years)", r[0] + 6, r[1] + sm * 1.4, DIM, lim); text("x (light-years) →", r[0] + r[2] - 6, r[1] + r[3] - 6, DIM, lim, "right"); if (r[2] > 330) { c.save(); c.translate(PX(hx1 * 0.62) + 9, PY(hx1 * 0.62) + 9); c.rotate(-PI / 4); text("light", 0, 0, LIGHT, lim, "center"); c.restore(); }
			/* straight path and your path, with a dot for each year of own time */
			var st = straightTau(), now = P.t0 + prog * (P.t1 - P.t0), unit = 1;
			line(PX(0), PY(0), PX(E.x), PY(T), HOME, 2.6); for (i = unit; i < st - 1e-6; i += unit) { var q = i / st; dot(PX(E.x * q), PY(T * q), 3.6, HOME); }
			c.strokeStyle = CB; c.lineWidth = 3; c.lineJoin = "round"; c.beginPath(); if (S.smooth) for (i = 0; i <= 240; i++) { var t = P.t0 + (P.t1 - P.t0) * i / 240; c[i ? "lineTo" : "moveTo"](PX(P.x(t)), PY(t)); } else S.nodes.forEach(function (n, k) { c[k ? "lineTo" : "moveTo"](PX(n.x), PY(n.ct)); }); c.stroke();
			if (P.ok) for (i = unit; i < P.total - 1e-6; i += unit) { var tq = P.atTau(i); dot(PX(P.x(tq)), PY(tq), 3.8, "#ffe3f1", CB); }
			P.fast.forEach(function (g) { c.strokeStyle = "rgba(255,90,90,0.35)"; c.lineWidth = 11; c.beginPath(); for (var j = 0; j <= 40; j++) { var t2 = g[0] + (g[1] - g[0]) * j / 40; c[j ? "lineTo" : "moveTo"](PX(P.x(t2)), PY(t2)); } c.stroke(); c.strokeStyle = BAD; c.lineWidth = 3; c.setLineDash([7, 5]); c.stroke(); c.setLineDash([]); var tm = (g[0] + g[1]) / 2, xx = PX(P.x(tm)), rt = P.x(tm) >= E.x * tm / T; c.font = "700 " + sm + "px sans-serif"; var fw = c.measureText("too fast: not allowed").width + 18; var ly = PY(tm); if (rt && xx + fw > r[0] + r[2]) { xx = r[0] + r[2] - fw; ly += 30; } else if (!rt && xx - fw < r[0]) { xx = r[0] + fw; ly += 30; } text("too fast: not allowed", xx + (rt ? 14 : -14), ly, BAD, sm, rt ? "left" : "right", true); });
			if (drag && drag.pts) { c.strokeStyle = "#ffe3f1"; c.lineWidth = 2; c.setLineDash([3, 3]); c.beginPath(); drag.pts.forEach(function (p, k) { c[k ? "lineTo" : "moveTo"](PX(p.x), PY(p.ct)); }); c.stroke(); c.setLineDash([]); }
			S.nodes.forEach(function (n, k) { if (k === 0 || k === S.nodes.length - 1) return; dot(PX(n.x), PY(n.ct), 7.5, sel === k ? CB : "#0d1220", CB); });
			dot(PX(0), PY(0), 8, CA, "#05070d"); text("A: goodbye", PX(0) + 14, PY(0) + 5, CA, fs, "left", true); dot(PX(E.x), PY(T), 8, CA, "#05070d"); text("B: meet again", PX(E.x) + 14, PY(T) + 5, CA, fs, "left", true);
			if (prog < 1) { line(r[0], PY(now), r[0] + r[2], PY(now), "rgba(255,255,255,0.35)", 1, [3, 4]); dot(PX(E.x * now / T), PY(now), 8, HOME, "#fff"); if (P.ok) dot(PX(P.x(now)), PY(now), 8, CB, "#fff"); }
			c.restore(); c.strokeStyle = "#2a3040"; c.lineWidth = 1; c.strokeRect(r[0] + 0.5, r[1] + 0.5, r[2] - 1, r[3] - 1);
			/* the two clocks */
			var b = tall ? [4, H - bh - 2, W - 8, bh - 2] : [W - bw - 4, 4, bw, H - 8]; box(b); c.strokeRect(b[0] + 0.5, b[1] + 0.5, b[2] - 1, b[3] - 1);
			var s1 = st * prog, y1 = P.ok ? P.tau(now) : 0, rows = [["Straight path", s1, st, HOME, true], ["Your path", y1, P.total, CB, P.ok]], rh = tall ? bh / 2 - 4 : Math.min(b[3] * 0.27, 130), y0 = tall ? b[1] + 2 : b[1] + fs * 2.6;
			if (!tall) text("Years on each clock", b[0] + 12, b[1] + fs * 1.7, TXT, fs * 1.05, "left", true);
			rows.forEach(function (w, k) { var y = y0 + k * rh, cr = Math.min(rh * 0.34, 34), kx = b[0] + 14 + cr, ky = y + rh / 2, bx = kx + cr + 14, bwid = b[0] + b[2] - 12 - bx;
				c.fillStyle = "#0e1424"; c.strokeStyle = w[4] ? w[3] : BAD; c.lineWidth = 2.5; c.beginPath(); c.arc(kx, ky, cr, 0, TAU); c.fill(); c.stroke(); for (var j = 0; j < 12; j++) { var an = j / 12 * TAU; line(kx + Math.cos(an) * cr * 0.8, ky + Math.sin(an) * cr * 0.8, kx + Math.cos(an) * cr * 0.93, ky + Math.sin(an) * cr * 0.93, "#c9d2e6", 1.2); }
				if (w[4]) { var ha = (w[1] % 1) * TAU - PI / 2; line(kx, ky, kx + Math.cos(ha) * cr * 0.72, ky + Math.sin(ha) * cr * 0.72, w[3], 2.4); dot(kx, ky, 2.5, "#fff"); } else text("✕", kx, ky + cr * 0.35, BAD, cr, "center", true);
				text(w[0], bx, ky - 14, w[3], fs, "left", true); text(w[4] ? yrs(+w[1].toFixed(3)) : "not possible", bx + bwid, ky - 14, w[4] ? TXT : BAD, fs, "right", true);
				c.fillStyle = "#1a2130"; c.fillRect(bx, ky - 6, bwid, 14); if (w[4]) { c.fillStyle = w[3]; c.globalAlpha = 0.35; c.fillRect(bx, ky - 6, bwid * w[2] / T, 14); c.globalAlpha = 1; c.fillRect(bx, ky - 6, bwid * w[1] / T, 14); } });
			if (!tall) { var ty = y0 + rows.length * rh + fs * 1.6, lost = st - P.total, msg = !P.ok ? "The red part goes faster than light. No clock, and no person, can fly it. Pull that bend back inside the dashed diamond." : lost < 5e-4 ? "Your path is the straight one. Drag it sideways anywhere to bend it and see your clock lose time." : "Bending the path cost " + yrs(+lost.toFixed(3)) + ". Every sideways step is taken away from your time, so the straight path always has the most.";
				wrapText(msg, b[0] + 12, ty, b[2] - 24, fs * 1.45, P.ok ? TXT : "#ffb0b0", fs); }
		}

		/* ================= the picture ================= */
		function draw() {
			if (X.tab() !== "spacetime" || !X.SZ.s) return; var W = X.SZ.s.w, H = X.SZ.s.h, d = X.dpr(), wk = $("td-walk"), side = !wk.hidden && wk.offsetHeight ? (W > H * 1.6 && H < 430 ? "l" : "t") : "";
			wk.classList.toggle("td-walk--l", side === "l"); var ctl = $("td-s-ctl"), cb = ctl.offsetParent === null ? 0 : ctl.offsetHeight, l = side === "l" ? wk.offsetWidth : 0, t = side === "t" ? wk.offsetHeight : 0;
			ctl.style.left = l + "px"; c.setTransform(d, 0, 0, d, 0, 0); c.fillStyle = "#05070d"; c.fillRect(0, 0, W, H); c.save(); c.translate(l, t); var w = W - l, h = Math.max(120, H - t - cb), fs = clamp(Math.min(w * 0.0165, h * 0.028), 11, 15);
			if (S.sm === "diagram") drawDiagram(w, h, fs); else if (S.sm === "cone") drawCone(w, h, fs); else drawPath(w, h, fs);
			c.restore(); V.dx = l; V.dy = t;
		}
		function resize() {
			var wk = $("td-walk");
			X.sizeStage(stage, c, cv, function (w) { if (w >= 620) return S.sm === "diagram" && S.view === "both" ? 1.95 : 1.62; return S.sm === "diagram" ? (S.view === "both" ? 0.52 : 0.67) : S.sm === "cone" ? 0.88 : 0.72; }, "s", function () { var ctl = $("td-s-ctl"); return (wk.hidden ? 0 : wk.offsetHeight) + (ctl.offsetParent === null ? 0 : ctl.offsetHeight); });
			draw();
		}

		/* ================= words beside the picture ================= */
		function ro(list) { $("td-s-ros").innerHTML = list.map(function (z) { return '<div class="td-ro"><span>' + z[0] + "</span><b>" + z[1] + "</b><small>" + z[2] + "</small></div>"; }).join(""); }
		function squares(d) { return f(d.x * d.x) + (d.y !== undefined ? " + " + f(d.y * d.y) : "") + " − " + f(d.ct * d.ct); }
		function words() {
			var u = S.u, h = sub(S.b, S.a), q = R.lorentz(h, u), k = R.intervalKind(h.x, h.ct), s2 = R.interval2(h.x, h.ct), g = R.gammaOf(u);
			$("td-s-spv").textContent = speedTxt(u) + " (γ = " + X.gTxt(g) + ")"; $("td-s-ctlv").textContent = Math.abs(u) < 1e-9 ? "at rest" : (u < 0 ? "−" : "") + R.fmtPct(Math.abs(u)) + " of c";
			if (S.sm === "diagram") {
				var pv = R.samePlaceSpeed(h.x, h.ct), mv = R.sameMomentSpeed(h.x, h.ct);
				ro([["Kind of interval", KIND[k][0], KIND[k][1]], ["Interval (Δs)²", f(s2), "home: " + squares(h) + " · ship: " + squares(q)],
					k === "timelike" ? ["Own time from A to B", yrs(R.ownTime(h.x, h.ct)), Math.abs(pv) < 1e-9 ? "on a clock that stays put at home" : "on a clock flying straight from A to B at " + R.fmtPct(Math.abs(pv)) + " of c"] : k === "spacelike" ? ["Own distance from A to B", lys(R.ownLength(h.x, h.ct)), Math.abs(mv) < 1e-9 ? "measured at home, where both happen at once" : "for a ship at " + R.fmtPct(Math.abs(mv)) + " of c, to whom both happen at once"] : ["Own time from A to B", "0", "a clock cannot make this trip, only light can"],
					["Which comes first?", R.order(h.ct) === R.order(q.ct) ? (R.order(h.ct) ? (h.ct > 0 ? "A" : "B") + " for both" : "Same moment for both") : "They disagree", "home: " + first(h.ct) + " · ship: " + first(q.ct)]]);
				$("td-s-tab").innerHTML = "<thead><tr><th></th><th>Home reads</th><th>Ship reads</th></tr></thead><tbody>" + [["Space Δx", f(h.x) + " ly", f(q.x) + " ly"], ["Time Δt", f(h.ct) + " yr", f(q.ct) + " yr"], ["(Δx)²", f(h.x * h.x), f(q.x * q.x)], ["(cΔt)²", f(h.ct * h.ct), f(q.ct * q.ct)], ["(Δs)²", "<b>" + f(s2) + "</b>", "<b>" + f(R.interval2(q.x, q.ct)) + "</b>"], ["First?", first(h.ct), first(q.ct)]].map(function (z) { return "<tr><td>" + z.join("</td><td>") + "</td></tr>"; }).join("") + "</tbody>";
				var b = $("td-s-line"), can = pv !== null ? pv : mv; b.disabled = can === null || Math.abs(can) > UMAX; b.textContent = pv !== null ? "Fly from A to B (same place for the ship)" : mv !== null ? "Make A and B happen at the same moment" : "No ship can line these two up";
				$("td-s-note").innerHTML = k === "spacelike" ? "A and B are <b>spacelike</b>: " + (Math.abs(mv) < 1e-9 ? "at home they happen at the same moment. A ship going one way finds A first, a ship going the other way finds B first. That is allowed, because neither can affect the other." : Math.abs(mv) > UMAX ? "only a ship faster than 99% of c could see their order flip." : "for a ship at " + speedTxt(mv) + " they happen at the same moment. Any faster that way, and B" + (h.ct >= 0 ? " comes before A" : " comes after A") + ". That is allowed, because neither can affect the other.") : k === "timelike" ? "A and B are <b>timelike</b>: " + (h.ct > 0 ? "A comes first" : "B comes first") + " for every ship, whatever its speed. Causes always come before their effects." : k === "lightlike" ? "A and B are joined by a <b>ray of light</b>. Every ship agrees on that, because light has the same speed for all of them." : "A and B are the same event. Drag them apart.";
				[["ax", S.a.x], ["at", S.a.ct], ["bx", S.b.x], ["bt", S.b.ct]].forEach(function (z) { var e = $("td-s-" + z[0]); if (document.activeElement !== e) e.value = +z[1].toFixed(4); });
			} else if (S.sm === "cone") {
				var P = S.p, w = R.lorentz(P, u), rg = REG[R.coneRegion(P)], dist = Math.hypot(P.x, P.y), sp = Math.abs(P.ct) > 1e-12 ? dist / Math.abs(P.ct) : Infinity;
				ro([["Where is P?", rg[0], rg[1]], ["Interval (Δs)² from A", f(R.interval2(P.x, P.ct, P.y)), "home: " + squares(P) + " · ship: " + squares(w)], ["Speed needed to link them", dist < 1e-9 ? "none" : sp === Infinity ? "impossible" : f(sp, 3) + " c", sp > 1 + 1e-9 ? "faster than light, so nothing can" : Math.abs(sp - 1) < 1e-9 ? "exactly the speed of light" : "slower than light: possible"], ["When is P?", first(P.ct).replace("B", "P"), "home; for the ship: " + first(w.ct).replace("B", "P")]]);
				[["px", P.x], ["py", P.y], ["pt", P.ct]].forEach(function (z) { var e = $("td-s-" + z[0]); if (document.activeElement !== e) e.value = +z[1].toFixed(3); }); $("td-s-T").value = Math.round(S.T * 20); $("td-s-Tv").textContent = Math.abs(S.T) < 0.03 ? "the moment of A" : yrs(+Math.abs(S.T).toFixed(2)) + (S.T > 0 ? " after A" : " before A");
			} else {
				var M = model(), st = straightTau(), lost = st - M.total, E = endT(), leg = R.polylineOwnTime(S.nodes);
				ro([["Straight path", yrs(st), "own time from A to B: the longest there is"], ["Your path", M.ok ? yrs(+M.total.toFixed(4)) : "Not possible", M.ok ? "own time on the clock you carry" : "part of it is faster than light"], ["Bending cost you", M.ok ? yrs(+Math.max(0, lost).toFixed(4)) : "–", M.ok && lost > 5e-4 ? f(100 * lost / st, 3) + "% younger than the one who went straight" : M.ok ? "no difference" : "no clock can fly this path"], ["Fastest moment", M.top > 1e9 ? "–" : f(M.top, 3) + " c", M.ok ? "slower than light all the way" : "light speed (1 c) is the limit"]]);
				$("td-s-sum").innerHTML = S.smooth ? "A smooth path is added up in tiny straight steps: <b>" + (M.ok ? yrs(+M.total.toFixed(4)) : "not possible") + "</b>." : S.nodes.length > 9 ? S.nodes.length - 1 + " straight pieces add up to <b>" + (M.ok ? yrs(+M.total.toFixed(4)) : "not possible") + "</b>." : leg.legs.map(function (z, i) { return "<li>Piece " + (i + 1) + ": " + (z.kind === "timelike" ? "√(" + f(z.dct) + "² − " + f(Math.abs(z.dx)) + "²) = <b>" + yrs(z.tau) + "</b>" : '<b class="td-bad">' + (z.kind === "lightlike" ? "light speed: only light can" : "faster than light: not allowed") + "</b>") + "</li>"; }).join("");
				var e2 = $("td-s-ex"); if (document.activeElement !== e2) e2.value = +E.x.toFixed(3); $("td-s-del").disabled = !(typeof sel === "number" && sel > 0 && sel < S.nodes.length - 1);
			}
		}
		function pressed(host, attr, val) { Array.prototype.forEach.call($(host).querySelectorAll("button"), function (b) { b.setAttribute("aria-pressed", b.getAttribute(attr) === val ? "true" : "false"); }); }
		function paint() {
			pressed("td-s-mode", "data-sm", S.sm); pressed("td-s-view", "data-sv", S.sm === "cone" && S.view === "both" ? "home" : S.view);
			Array.prototype.forEach.call(X.root.querySelectorAll("[data-for]"), function (e) { e.hidden = e.getAttribute("data-for").split(" ").indexOf(S.sm) < 0; });
			$("td-s-sp").value = $("td-s-ctlr").value = Math.round(S.u * 100); if (document.activeElement !== $("td-s-u")) $("td-s-u").value = +S.u.toFixed(4);
			["snap", "light", "now", "read", "grid", "hyper", "plane", "smooth"].forEach(function (k) { $("td-s-o-" + k).checked = S[k]; }); $("td-s-hand").setAttribute("aria-pressed", hand ? "true" : "false");
			var pb = $("td-s-play"); pb.hidden = S.sm === "diagram"; pb.textContent = play ? "❚❚ Pause" : S.sm === "cone" ? "▶ Play the flash" : "▶ Fly both paths"; pb.setAttribute("aria-pressed", play ? "true" : "false");
			$("td-s-chips").hidden = S.sm !== "diagram"; $("td-s-pchips").hidden = S.sm !== "path";
		}
		var saveT = 0;
		function save() { clearTimeout(saveT); saveT = setTimeout(function () { if (walk >= 0) return; X.sset({ sp: { sm: S.sm, a: S.a, b: S.b, u: S.u, view: S.view, snap: S.snap, light: S.light, now: S.now, read: S.read, grid: S.grid, hyper: S.hyper, plane: S.plane, p: S.p, nodes: S.nodes, smooth: S.smooth } }); }, 250); }
		function refresh(layout) { paint(); words(); if (layout) resize(); else draw(); save(); }
		function setU(u) { S.u = clamp(+u || 0, -UMAX, UMAX); refresh(); }
		function stop() { play = false; prog = 1; if (S.sm === "cone") S.T = 5; }
		function keepUrl() { try { var u = new URL(location.href); if (u.searchParams.has("sm") && u.searchParams.get("sm") !== S.sm) { ["ea", "eb", "u", "sv", "p", "path", "curve", "walk"].forEach(function (k) { u.searchParams.delete(k); }); u.searchParams.set("sm", S.sm); history.replaceState(null, "", u); } } catch (e) { /* ignore */ } }   /* a link's own picture must not come back on reload after the visitor chose another */
		function setMode(m) { if (MODES.indexOf(m) < 0) return; play = false; prog = 1; S.sm = m; sel = m === "path" ? null : "b"; hand = false; keepUrl(); refresh(true); }

		/* ================= pointer: mouse, pen and touch ================= */
		function at(e) { var b = cv.getBoundingClientRect(); return { x: (e.clientX - b.left) * (cv.clientWidth / b.width) - (V.dx || 0), y: (e.clientY - b.top) * (cv.clientHeight / b.height) - (V.dy || 0) }; }
		function near(p, x, y, d) { return Math.hypot(p.x - x, p.y - y) <= d; }
		function snap(v) { return S.snap ? Math.round(v * 2) / 2 : v; }
		function inR(p, r) { return p.x >= r[0] && p.x <= r[0] + r[2] && p.y >= r[1] && p.y <= r[1] + r[3]; }
		function hit(p, touch) {   /* what is under the pointer? null = nothing (a touch then scrolls the page) */
			var d = touch ? 30 : 16, i, best = null, bd = d;
			if (S.sm === "diagram") {
				(V.views || []).forEach(function (w) { var v = V[w]; if (!v || !inR(p, v.r)) return; ["a", "b"].forEach(function (k) { var e = toView(S[k], w), q = Math.hypot(p.x - v.ox - e.x * v.s, p.y - v.oy + e.ct * v.s) - (k === sel ? 1 : 0); if (q < bd) { bd = q; best = { t: "ev", k: k, w: w }; } }); var h = Math.hypot(p.x - v.hd.x, p.y - v.hd.y); if (h < bd) { bd = h; best = { t: "axis", w: w, k: v.hd.k }; } }); return best;
			}
			if (S.sm === "cone") { if (near(p, V.ph[0], V.ph[1], touch ? 22 : 14)) return { t: "pz" }; if (near(p, V.p[0], V.p[1], touch ? 26 : 15)) return { t: "p" }; if (V.map && inR(p, V.map)) return null; return { t: "turn" }; }
			if (!V.r || !inR(p, V.r)) return null; for (i = 1; i < S.nodes.length; i++) { var n = S.nodes[i], q = Math.hypot(p.x - V.ox - n.x * V.s, p.y - V.oy + n.ct * V.s); if (q < bd) { bd = q; best = { t: "node", i: i }; } }
			if (hand) return { t: "hand" }; if (best) return best;
			var ct = (V.oy - p.y) / V.s; if (ct > 0.2 && ct < endT().ct - 0.2 && Math.abs(PM.x(ct) * V.s + V.ox - p.x) < (touch ? 34 : 24)) return { t: "bend", ct: ct }; return null;
		}
		function moveNode(i, p) { var n = S.nodes, last = n.length - 1, T = n[last].ct, x = (p.x - V.ox) / V.s, ct = (V.oy - p.y) / V.s; if (i === last) { n[last].x = clamp(snap(x), -T * 0.6, T * 0.6); return; } var lo = n[i - 1].ct + 0.1, hi = n[i + 1].ct - 0.1; n[i] = { x: clamp(snap(x), -T, T), ct: clamp(snap(ct), Math.min(lo, hi), Math.max(lo, hi)) }; }
		function down(e) {
			if (e.button) return; var p = at(e), h = hit(p, e.pointerType !== "mouse"); if (!h) return; drag = h; play = false; prog = 1; h.p0 = p; try { cv.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ } cv.classList.add("td-ptr"); cv.focus({ preventScroll: true });
			if (h.t === "ev") { sel = h.k; held = V.rr; var v = V[h.w], q = toView(S[h.k], h.w); h.off = { x: p.x - v.ox - q.x * v.s, y: p.y - v.oy + q.ct * v.s }; }
			else if (h.t === "axis") held = V.rr;
			else if (h.t === "turn") { h.yaw = S.yaw; h.pitch = S.pitch; }
			else if (h.t === "p" || h.t === "pz") h.P = coneP();
			else if (h.t === "node") sel = h.i;
			else if (h.t === "bend") { var i = 1; while (S.nodes[i].ct < h.ct) i++; if (S.nodes.length < 60 && S.nodes[i].ct - S.nodes[i - 1].ct > 0.25) { S.nodes.splice(i, 0, { x: PM.x(h.ct), ct: h.ct }); h.t = "node"; h.i = sel = i; } else drag = null; }
			else if (h.t === "hand") { h.pts = [{ x: 0, ct: 0 }]; }
			refresh();
		}
		function move(e) {
			var p = at(e); if (!drag) { var h = e.pointerType === "mouse" && hit(p, false); cv.style.cursor = !h ? "default" : h.t === "turn" ? "grab" : h.t === "hand" ? "crosshair" : h.t === "bend" ? "ew-resize" : "pointer"; return; }
			var d = drag;
			if (d.t === "ev") { var v = V[d.w], q = { x: snap((p.x - d.off.x - v.ox) / v.s), ct: snap((v.oy - p.y + d.off.y) / v.s) }, mx = v.r[2] / 2 / v.s * 0.96, mt = v.r[3] / 2 / v.s * 0.96; q.x = clamp(q.x, -mx, mx); q.ct = clamp(q.ct, -mt, mt); var hq = fromView(q, d.w); S[d.k] = hq; }
			else if (d.t === "axis") { var w = V[d.w], X1 = p.x - w.ox, Y1 = w.oy - p.y, u = Math.abs(Y1) < 1 ? UMAX * Math.sign(X1) : clamp(X1 / Math.max(Math.abs(Y1), 1), -UMAX, UMAX); if (Y1 < 0) u = -u; u = Math.round((d.w === "ship" ? -u : u) * 100) / 100; S.u = u; }
			else if (d.t === "turn") { S.yaw = d.yaw - (p.x - d.p0.x) * 0.01; S.pitch = clamp(d.pitch + (p.y - d.p0.y) * 0.008, 0, PI / 2); }
			else if (d.t === "p" || d.t === "pz") {
				var P = { x: d.P.x, y: d.P.y, ct: d.P.ct }, X2 = (p.x - d.p0.x) / V.k, Y2 = -(p.y - d.p0.y) / V.k; if (d.t === "pz") P.ct += Y2 / Math.max(0.3, Math.cos(S.pitch)); else { Y2 /= Math.max(0.3, Math.sin(S.pitch)); P.x += X2 * Math.cos(S.yaw) + Y2 * Math.sin(S.yaw); P.y += -X2 * Math.sin(S.yaw) + Y2 * Math.cos(S.yaw); }
				P.x = clamp(snap(P.x), -HC, HC); P.y = clamp(snap(P.y), -HC, HC); P.ct = clamp(snap(P.ct), -HC, HC); S.p = coneShip() ? R.lorentz(P, -S.u) : P;
			}
			else if (d.t === "node") moveNode(d.i, p);
			else if (d.t === "hand") { var T = endT().ct, pt = { x: clamp((p.x - V.ox) / V.s, -T, T), ct: (V.oy - p.y) / V.s }; while (d.pts.length > 1 && d.pts[d.pts.length - 1].ct >= pt.ct - 0.04) d.pts.pop(); if (pt.ct > 0.12 && pt.ct < T - 0.12) d.pts.push(pt); }
			refresh();
		}
		function up() {
			if (!drag) return; var d = drag; drag = null; held = 0;
			if (d.t === "hand" && d.pts.length > 1) { var E = endT(); S.nodes = R.simplify(d.pts.concat([{ x: E.x, ct: E.ct }]), 0.07); sel = null; hand = false; }
			refresh();
		}
		cv.addEventListener("pointerdown", down); cv.addEventListener("pointermove", move); cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
		cv.addEventListener("touchstart", function (e) { if (e.touches.length === 1 && (drag || hit(at(e.touches[0]), true))) e.preventDefault(); }, { passive: false });   /* a finger on something draggable drags it; anywhere else it scrolls the page */
		cv.addEventListener("keydown", function (e) {
			var dx = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0, dy = e.key === "ArrowUp" ? 1 : e.key === "ArrowDown" ? -1 : 0, st = e.shiftKey ? 0.1 : 0.5, k = e.key.toLowerCase(); if (e.ctrlKey || e.metaKey || e.altKey) return; cv.classList.remove("td-ptr");
			if (S.sm === "diagram") { if (k === "a" || k === "b") sel = k; else if (k === "+" || k === "=") S.u = clamp(S.u + 0.05, -UMAX, UMAX); else if (k === "-") S.u = clamp(S.u - 0.05, -UMAX, UMAX); else if (dx || dy) S[sel] = { x: clamp(S[sel].x + dx * st, -1000, 1000), ct: clamp(S[sel].ct + dy * st, -1000, 1000) }; else return; }
			else if (S.sm === "cone") { if (!dx && !dy) return; S.yaw += dx * 0.1; S.pitch = clamp(S.pitch + dy * 0.08, 0, PI / 2); }
			else { var n = S.nodes, L = n.length; if (typeof sel !== "number" || sel < 1 || sel >= L) { if (dx || dy) { if (L < 3) return; sel = 1; } else return; } if (k === "delete" || k === "backspace") removeBend(); else if (dx || dy) { if (sel === L - 1) n[sel].x = clamp(n[sel].x + dx * st, -6, 6); else n[sel] = { x: clamp(n[sel].x + dx * st, -10, 10), ct: clamp(n[sel].ct + dy * st, n[sel - 1].ct + 0.1, n[sel + 1].ct - 0.1) }; } else return; }
			e.preventDefault(); refresh();
		});

		/* ================= controls ================= */
		$("td-s-mode").onclick = function (e) { var b = e.target.closest("button"); if (b) { endWalk(); setMode(b.getAttribute("data-sm")); } };
		$("td-s-view").onclick = function (e) { var b = e.target.closest("button"); if (b) { S.view = b.getAttribute("data-sv"); refresh(true); } };
		$("td-s-sp").oninput = $("td-s-ctlr").oninput = function () { setU(+this.value / 100); };
		$("td-s-u").oninput = function () { setU(num(this.value, -UMAX, UMAX, S.u)); }; $("td-s-u").onchange = function () { this.value = +S.u.toFixed(4); };
		["snap", "light", "now", "read", "grid", "hyper", "plane", "smooth"].forEach(function (k) { $("td-s-o-" + k).onchange = function () { S[k] = this.checked; refresh(); }; });
		[["ax", "a", "x"], ["at", "a", "ct"], ["bx", "b", "x"], ["bt", "b", "ct"]].forEach(function (z) { $("td-s-" + z[0]).oninput = function () { var o = { x: S[z[1]].x, ct: S[z[1]].ct }; o[z[2]] = num(this.value, -1000, 1000, o[z[2]]); S[z[1]] = o; refresh(); }; });
		[["px", "x"], ["py", "y"], ["pt", "ct"]].forEach(function (z) { $("td-s-" + z[0]).oninput = function () { var o = { x: S.p.x, y: S.p.y, ct: S.p.ct }; o[z[1]] = num(this.value, -HC, HC, o[z[1]]); S.p = o; refresh(); }; });
		$("td-s-T").oninput = function () { play = false; S.T = +this.value / 20; refresh(); };
		$("td-s-line").onclick = function () { var h = sub(S.b, S.a), v = R.samePlaceSpeed(h.x, h.ct); if (v === null) v = R.sameMomentSpeed(h.x, h.ct); if (v !== null) setU(v); };
		var PAIRS = [["A clock can go", 3, 5], ["Only light", 4, 4], ["Too far apart", 5, 2], ["Same place", 0, 4], ["Same moment", 4, 0], ["Before A", -2, -5]];
		$("td-s-chips").innerHTML = PAIRS.map(function (p) { return '<button type="button">' + p[0] + "</button>"; }).join(""); $("td-s-chips").onclick = function (e) { var i = Array.prototype.indexOf.call(this.children, e.target.closest("button")); if (i < 0) return; S.a = { x: 0, ct: 0 }; S.b = { x: PAIRS[i][1], ct: PAIRS[i][2] }; sel = "b"; refresh(); };
		var PATHS = [["Straight", [[0, 0], [0, 10]], 0], ["Twin trip at 0.8c", [[0, 0], [4, 5], [0, 10]], 0], ["Smooth there and back", [[0, 0], [2.5, 5], [0, 10]], 1], ["Zigzag", [[0, 0], [1.5, 2], [-1, 5], [1.5, 8], [0, 10]], 0], ["Too fast", [[0, 0], [4.5, 3], [0, 10]], 0]];
		function setPath(l, sm) { S.nodes = l.map(function (n) { return { x: n[0], ct: n[1] }; }); S.smooth = !!sm; sel = null; play = false; prog = 1; }
		$("td-s-pchips").innerHTML = PATHS.map(function (p) { return '<button type="button">' + p[0] + "</button>"; }).join(""); $("td-s-pchips").onclick = function (e) { var i = Array.prototype.indexOf.call(this.children, e.target.closest("button")); if (i < 0) return; setPath(PATHS[i][1], PATHS[i][2]); refresh(); };
		function removeBend() { if (typeof sel === "number" && sel > 0 && sel < S.nodes.length - 1) { S.nodes.splice(sel, 1); sel = null; } }
		$("td-s-del").onclick = function () { removeBend(); refresh(); }; $("td-s-hand").onclick = function () { hand = !hand; refresh(); }; $("td-s-ex").oninput = function () { endT().x = num(this.value, -6, 6, endT().x); refresh(); };
		$("td-s-play").onclick = function () { play = !play; if (play && S.sm === "cone" && S.T >= HC) S.T = -HC; if (play && S.sm === "path" && prog >= 1) prog = 0; refresh(); };
		$("td-s-reset").onclick = function () { stop(); if (S.sm === "diagram") { S.a = { x: 0, ct: 0 }; S.b = { x: 3, ct: 5 }; S.u = 0.6; sel = "b"; } else if (S.sm === "cone") { S.p = { x: 1.5, y: 1, ct: 3 }; S.yaw = -0.6; S.pitch = 0.36; S.u = 0.6; } else setPath(PATHS[1][1], 0); refresh(); };
		$("td-s-link").onclick = function () { var u = new URL(location.href), P = u.searchParams; u.search = ""; u.hash = ""; P = u.searchParams; function n(x) { return String(+x.toFixed(4)); } P.set("tab", "spacetime"); P.set("sm", S.sm); if (S.sm !== "path") { P.set("u", n(S.u)); P.set("sv", S.view); } if (S.sm === "diagram") { P.set("ea", n(S.a.x) + "," + n(S.a.ct)); P.set("eb", n(S.b.x) + "," + n(S.b.ct)); } else if (S.sm === "cone") P.set("p", n(S.p.x) + "," + n(S.p.y) + "," + n(S.p.ct)); else { P.set("path", S.nodes.map(function (z) { return n(z.x) + ":" + n(z.ct); }).join(",")); if (S.smooth) P.set("curve", "1"); } X.copyLink(u.toString()); };
		$("td-s-png").onclick = function () { draw(); X.pngOf(cv, "spacetime-" + S.sm + ".png"); };
		$("td-s-trip").onclick = function () { X.setTab("trip"); };

		/* ================= the guided walk ================= */
		function pose(o) { for (var k in o) S[k] = o[k]; play = false; prog = 1; if (S.sm === "cone") S.T = o.T === undefined ? 5 : o.T; sel = S.sm === "path" ? null : "b"; hand = false; }
		var O = { x: 0, ct: 0 }, plain = { light: false, now: false, read: false, grid: false, hyper: false };
		function mix(a, b) { var o = {}, k; for (k in a) o[k] = a[k]; for (k in b) o[k] = b[k]; return o; }
		var WALK = [
			["A map of space and time", "Across is <b>where</b>, up is <b>when</b>. A dot is an <b>event</b>: one place at one moment. One square is one light-year across and one year up. Drag <b>B</b> around.", mix(plain, { sm: "diagram", view: "home", u: 0, a: O, b: { x: 3, ct: 5 } })],
			["Light goes at 45°", "Light covers one light-year each year, so its path is always a 45° line. Here B lies right on it: <b>only light</b> gets from A to B. The two squares cancel and the interval is <b>0</b>.", mix(plain, { sm: "diagram", view: "home", u: 0, a: O, b: { x: 4, ct: 4 }, light: true })],
			["Distance, with a minus sign", "On a flat map, distances add up as squares. In spacetime the time part is <b>taken away</b>: (Δs)² = (Δx)² − (cΔt)². Here 9 − 25 = −16. A clock flying from A to B shows √16 = <b>4 years</b>, not 5.", mix(plain, { sm: "diagram", view: "home", u: 0, a: O, b: { x: 3, ct: 5 }, light: true })],
			["Now look from a ship", "A ship at 60% of c flies through A and B. Its time line tilts, and its “now” line tilts just as much. For the ship A and B are at the same place, 4 years apart. The bars change, but the yellow one <b>stays the same</b>. Slide the speed.", mix(plain, { sm: "diagram", view: "both", u: 0.6, a: O, b: { x: 3, ct: 5 }, light: true })],
			["Whose “now”?", "These events are too far apart for light to link them. At home A comes first. At 40% of c they happen <b>at the same moment</b>, and for a faster ship <b>B comes first</b>. This flip only happens to spacelike pairs, so no effect ever comes before its cause.", mix(plain, { sm: "diagram", view: "home", u: 0.4, a: O, b: { x: 5, ct: 2 }, light: true, now: true })],
			["The light cone", "Add a second direction in space and the 45° lines become a <b>cone</b>. Above A is its future, below is its past, and outside is “elsewhere”. Turn the picture, drag P, and press <b>Play the flash</b> to see light spread out.", { sm: "cone", view: "home", u: 0.5, p: { x: 1.5, y: 1, ct: 3 }, plane: true, yaw: -0.6, pitch: 0.36 }],
			["The straight path is the longest", "Two people part at A and meet again at B. Each carries a clock. Drag the pink path: every sideways step is <b>taken away</b> from its time, so the straight path always has the <b>most</b> years. Parts faster than light turn red.", { sm: "path", nodes: [{ x: 0, ct: 0 }, { x: 4, ct: 5 }, { x: 0, ct: 10 }], smooth: false }],
			["That is the twin paradox", "The twin who flies away and back takes the bent path, so that twin is younger: 6 years against 10. See it with ships and ages in the <button type=\"button\" class=\"td-lk\" data-go=\"trip\">Twin trip tab</button>, or read the maths in <a href=\"/time-dilation-explained\">Time Dilation Explained</a>.", { sm: "path", nodes: [{ x: 0, ct: 0 }, { x: 4, ct: 5 }, { x: 0, ct: 10 }], smooth: false }]
		];
		var kept = null, KEEP = ["view", "light", "now", "read", "grid", "hyper", "plane"];   /* the visitor's own choices, put back when the walk ends */
		function showWalk(i) {
			if (walk < 0) { kept = {}; KEEP.forEach(function (k) { kept[k] = S[k]; }); }
			walk = clamp(i, 0, WALK.length - 1); var w = WALK[walk]; pose(JSON.parse(JSON.stringify(w[2]))); $("td-walk").hidden = false; $("td-walk-t").textContent = walk + 1 + " of " + WALK.length + " · " + w[0]; $("td-walk-b").innerHTML = w[1];
			$("td-walk-p").disabled = walk === 0; $("td-walk-n").textContent = walk === WALK.length - 1 ? "Finish" : "Next ›"; $("td-s-walk").setAttribute("aria-pressed", "true"); refresh(true);
		}
		function endWalk() { if (walk < 0) return; walk = -1; if (kept) { KEEP.forEach(function (k) { S[k] = kept[k]; }); kept = null; } $("td-walk").hidden = true; $("td-s-walk").setAttribute("aria-pressed", "false"); }
		$("td-s-walk").onclick = function () { if (walk >= 0) { endWalk(); refresh(true); } else showWalk(0); };
		$("td-walk-p").onclick = function () { showWalk(walk - 1); }; $("td-walk-n").onclick = function () { if (walk === WALK.length - 1) { endWalk(); refresh(true); } else showWalk(walk + 1); }; $("td-walk-x").onclick = function () { endWalk(); refresh(true); };
		$("td-walk-b").onclick = function (e) { if (!e.target.closest("[data-go]")) return; endWalk(); refresh(true); X.setTab("trip"); };

		/* ================= start: saved state, then the link ================= */
		function ev(o, d) { return o && isFinite(o.x) && isFinite(o.ct) ? { x: clamp(+o.x, -1000, 1000), ct: clamp(+o.ct, -1000, 1000) } : d; }
		function goodNodes(l) { if (!Array.isArray(l) || l.length < 2 || l.length > 80) return null; var out = []; for (var i = 0; i < l.length; i++) { var n = l[i]; if (!n || !isFinite(n.x) || !isFinite(n.ct) || (i && n.ct - out[i - 1].ct < 0.01) || Math.abs(n.x) > 12) return null; out.push({ x: +n.x, ct: +n.ct }); } var e = out[out.length - 1]; return out[0].x === 0 && out[0].ct === 0 && Math.abs(e.ct - 10) < 1e-6 && Math.abs(e.x) <= 6 ? out : null; }
		(function () {
			var o = X.saved.sp || {}, q = X.q, z, v; if (MODES.indexOf(o.sm) >= 0) S.sm = o.sm; S.a = ev(o.a, S.a); S.b = ev(o.b, S.b); S.u = num(o.u, -UMAX, UMAX, S.u); if (/^(home|ship|both)$/.test(o.view || "")) S.view = o.view;
			["snap", "light", "now", "read", "grid", "hyper", "plane", "smooth"].forEach(function (k) { if (typeof o[k] === "boolean") S[k] = o[k]; }); if (o.p && isFinite(o.p.x) && isFinite(o.p.y) && isFinite(o.p.ct)) S.p = { x: +o.p.x, y: +o.p.y, ct: +o.p.ct }; S.nodes = goodNodes(o.nodes) || S.nodes;
			function list(k, n) { var s = (q.get(k) || "").split(",").map(Number); return s.length === n && s.every(isFinite) && q.get(k) ? s : null; }
			if (MODES.indexOf(q.get("sm")) >= 0) S.sm = q.get("sm"); if ((z = list("ea", 2))) S.a = ev({ x: z[0], ct: z[1] }, S.a); if ((z = list("eb", 2))) S.b = ev({ x: z[0], ct: z[1] }, S.b); if (q.get("u") !== null) S.u = num(q.get("u"), -UMAX, UMAX, S.u); if (/^(home|ship|both)$/.test(q.get("sv") || "")) S.view = q.get("sv");
			if ((z = list("p", 3))) S.p = { x: clamp(z[0], -HC, HC), y: clamp(z[1], -HC, HC), ct: clamp(z[2], -HC, HC) }; if (q.get("path")) { v = goodNodes(q.get("path").split(",").map(function (s) { var a = s.split(":"); return { x: a[0] === "" ? NaN : +a[0], ct: a[1] === undefined ? NaN : +a[1] }; })); if (v) { S.nodes = v; S.smooth = q.get("curve") === "1"; } }
			if (S.sm === "path") sel = null; paint(); words(); if (q.get("walk") === "1") setTimeout(function () { showWalk(0); }, 0);
		})();
		return {
			S: S, resize: resize, draw: draw, setMode: setMode, setU: setU, walk: showWalk, get V() { return V; }, get PM() { return PM; }, hit: hit,
			fromTrip: function (beta) { endWalk(); var b = clamp(beta || 0.8, 0.05, 0.99); setPath([[0, 0], [+(b * 5).toFixed(3), 5], [0, 10]], 0); S.sm = "path"; hand = false; keepUrl(); paint(); words(); save(); X.setTab("spacetime"); },
			step: function (dt) { if (!play) return; if (S.sm === "cone") { S.T += dt * 1.6; if (S.T >= HC) { S.T = HC; play = false; } } else if (S.sm === "path") { prog += dt / 7; if (prog >= 1) { prog = 1; play = false; } } else play = false; if (!play) paint(); if (S.sm === "cone") words(); draw(); }
		};
	};
})();

/* Time Dilation Simulator UI: clocks + ageing (a person at home and one on a fast ship), the light clock, the twin trip with a spacetime diagram, the Spacetime tab (spacetime.js), and a calculator.
   Maths: MESRel (node-tested: tool_apps_src/time-dilation-tests.js). State: localStorage mes-time-dilation:v1; links ?tab=&v=0.9&age=20&ts=1 ... */
(function () {
	"use strict";
	var $ = function (id) { return document.getElementById(id); };
	var root = $("td"); if (!root) return;
	var R = window.MESRel, KEY = "mes-time-dilation:v1", PI = Math.PI, TAU = PI * 2;
	function sget() { try { return JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { return {}; } }
	function sset(o) { try { var c = sget(); for (var k in o) c[k] = o[k]; localStorage.setItem(KEY, JSON.stringify(c)); } catch (e) {} }
	function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function num(v, lo, hi, d) { if (v === null || v === undefined || v === "") return d; v = Number(v); return isFinite(v) && v >= lo && v <= hi ? v : d; }
	function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
	function lerp(a, b, t) { return a + (b - a) * t; }
	function frac(x) { return x - Math.floor(x); }
	var q = new URLSearchParams(location.search), saved = sget();
	function toast(msg) { var t = $("td-toast"); if (!t) { t = document.createElement("div"); t.id = "td-toast"; t.className = "tu-toast"; document.body.appendChild(t); } t.textContent = msg; t.classList.add("tu-toast--show"); clearTimeout(toast.t); toast.t = setTimeout(function () { t.classList.remove("tu-toast--show"); }, 1800); }
	function copyLink(url) { var done = function () { toast("Link copied"); }; if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, function () { prompt("Copy this link:", url); }); else prompt("Copy this link:", url); }
	function pngOf(cv, name) { cv.toBlob(function (bl) { if (!bl) return; var a = document.createElement("a"); a.href = URL.createObjectURL(bl); a.download = name; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000); }); }
	function betaTxt(b) { return R.fmtPct(b) + " of c"; }
	function gTxt(g) { return g < 1.0005 ? "1.000" : g < 100 ? R.sig(g, 4) : g < 1e5 ? R.commas(g, 5) : R.sig(g, 3); }

	/* ================= tabs ================= */
	var tab = /^(clocks|light|trip|spacetime|calc)$/.test(q.get("tab") || "") ? q.get("tab") : "clocks";
	function setTab(t, init) {
		tab = t; Array.prototype.forEach.call(root.querySelectorAll("[data-tab]"), function (b) { b.setAttribute("aria-selected", b.dataset.tab === t ? "true" : "false"); });
		Array.prototype.forEach.call(root.querySelectorAll("[data-panel]"), function (p) { p.hidden = p.dataset.panel !== t; });
		if (!init) try { var u = new URL(location.href); if (t === "clocks") u.searchParams.delete("tab"); else u.searchParams.set("tab", t); history.replaceState(null, "", u); } catch (e) {}
		setTimeout(function () { onResize(); if (t === "calc") calcRender(); }, 0);
	}
	Array.prototype.forEach.call(root.querySelectorAll("[data-tab]"), function (b) { b.onclick = function () { setTab(b.dataset.tab); }; });

	/* ================= shared state ================= */
	var st = { beta: 0.9, age: 20, ts: 1, view: "home", water: false, mol: true, pulse: true, play: true, fig: "mm" };
	function female(k) { return st.fig === "ff" || (k === 0 ? st.fig === "fm" : st.fig === "mf"); }   /* k: 0 = the one at home, 1 = the traveller */
	var PRE = [["Walking", 1.4 / R.C], ["Jet", 250 / R.C], ["ISS", 7660 / R.C], ["10% of c", 0.1], ["50% of c", 0.5], ["87% (γ = 2)", R.betaOf(2)], ["90%", 0.9], ["99%", 0.99], ["99.9%", 0.999], ["99.999%", 0.99999], ["γ = 1000", R.betaOf(1000)]];
	function presetChips(host, onPick, getB) {
		host.innerHTML = PRE.map(function (p, i) { return '<button type="button" data-i="' + i + '" aria-pressed="false">' + esc(p[0]) + "</button>"; }).join("");
		host.onclick = function (e) { var b = e.target.closest("button"); if (b) onPick(PRE[+b.dataset.i][1]); };
		return function () { var cur = getB(); Array.prototype.forEach.call(host.children, function (b, i) { b.setAttribute("aria-pressed", Math.abs(PRE[i][1] - cur) < 1e-9 * Math.max(1, cur) || (cur > 0 && Math.abs(PRE[i][1] / cur - 1) < 1e-6) ? "true" : "false"); }); };
	}
	/* ---- A person, drawn for any age ---- */
	function ageFrac(age) { if (age < 1) return 0.4 + 0.06 * age; if (age < 18) { var u = (age - 1) / 17; return 0.46 + 0.54 * (u * u * (3 - 2 * u)); } if (age > 65) return 1 - 0.07 * clamp((age - 65) / 40, 0, 1); return 1; }
	function mixc(a, b, t) { return "rgb(" + [0, 1, 2].map(function (i) { return Math.round(lerp(a[i], b[i], clamp(t, 0, 1))); }).join(",") + ")"; }
	function person(c, cx, by, hh, age, o) {
		age = clamp(age, 0, 125); var f = ageFrac(age), H = hh * f, t = Math.min(1, age / 18), headR = H * (0.1 + 0.07 * (1 - t));
		var torso = H * 0.32, leg = Math.max(H * 0.14, H - headR * 2.1 - torso - H * 0.03), arm = H * 0.27, lw = Math.max(2, H * 0.07);
		var stoop = age > 72 ? Math.min(0.3, (age - 72) * 0.007) : 0, hipX = cx, hipY = by - leg;
		var shX = hipX + Math.sin(stoop) * torso, shY = hipY - Math.cos(stoop) * torso, hx = shX + Math.sin(stoop) * headR * 1.1, hy = shY - headR * 1.15;
		c.lineCap = "round"; c.lineJoin = "round";
		var fem = !!o.female, dress = fem && age >= 2;
		if (dress) {   /* legs in skin colour, a dress from the shoulders to the knees */
			c.strokeStyle = o.skin; c.lineWidth = lw * 0.7; c.beginPath(); c.moveTo(hipX - lw * 0.5, hipY + leg * 0.4); c.lineTo(cx - H * 0.06, by); c.moveTo(hipX + lw * 0.5, hipY + leg * 0.4); c.lineTo(cx + H * 0.06, by); c.stroke();
		} else { c.strokeStyle = o.pants; c.lineWidth = lw; c.beginPath(); c.moveTo(hipX - lw * 0.6, hipY); c.lineTo(cx - H * 0.07, by); c.moveTo(hipX + lw * 0.6, hipY); c.lineTo(cx + H * 0.07, by); c.stroke(); }
		c.strokeStyle = "#222"; c.lineWidth = lw * 0.8; c.beginPath(); c.moveTo(cx - H * 0.07, by); c.lineTo(cx - H * 0.07 - lw * 0.8, by); c.moveTo(cx + H * 0.07, by); c.lineTo(cx + H * 0.07 + lw * 0.8, by); c.stroke();
		c.strokeStyle = "#222"; c.lineWidth = lw * 0.8; c.beginPath(); c.moveTo(cx - H * 0.07, by); c.lineTo(cx - H * 0.07 - lw * 0.8, by); c.moveTo(cx + H * 0.07, by); c.lineTo(cx + H * 0.07 + lw * 0.8, by); c.stroke();
		if (dress) { c.fillStyle = o.shirt; c.beginPath(); c.moveTo(shX - lw * 1.0, shY); c.lineTo(shX + lw * 1.0, shY); c.lineTo(hipX + H * 0.15, hipY + leg * 0.45); c.lineTo(hipX - H * 0.15, hipY + leg * 0.45); c.closePath(); c.fill(); }
		else { c.strokeStyle = o.shirt; c.lineWidth = lw * 1.7; c.beginPath(); c.moveTo(hipX, hipY); c.lineTo(shX, shY); c.stroke(); }
		var wave = o.wave || 0, ax = shX - Math.sin(stoop) * 0, ay = shY + lw * 0.2;
		c.strokeStyle = o.shirt; c.lineWidth = lw * 0.8; c.beginPath(); c.moveTo(ax - lw * 0.7, ay); c.lineTo(ax - lw * 1.3 - arm * 0.3, ay + arm * 0.9); c.stroke();
		var hx2 = ax + lw * 1.4 + arm * 0.25 + Math.sin(wave) * arm * 0.18, hy2 = ay + arm * 0.9 - Math.max(0, Math.sin(wave)) * arm * 0.35;
		c.beginPath(); c.moveTo(ax + lw * 0.7, ay); c.lineTo(hx2, hy2); c.stroke();
		c.fillStyle = o.skin; c.beginPath(); c.arc(hx2, hy2, lw * 0.5, 0, TAU); c.fill(); c.beginPath(); c.arc(ax - lw * 1.3 - arm * 0.3, ay + arm * 0.9, lw * 0.5, 0, TAU); c.fill();
		if (age > 80) { c.strokeStyle = "#8a6a3a"; c.lineWidth = Math.max(2, lw * 0.35); c.beginPath(); c.moveTo(hx2, hy2); c.lineTo(hx2 + arm * 0.08, by); c.stroke(); }
		/* heart under the shirt */
		var beat = o.beat || 0, hs = Math.max(3, H * 0.045) * (1 + 0.45 * beat), hxh = lerp(hipX, shX, 0.72) - lw * 0.35, hyh = lerp(hipY, shY, 0.72);
		c.fillStyle = mixc([255, 214, 224], [255, 40, 90], beat); c.strokeStyle = "#fff"; c.lineWidth = Math.max(1.3, hs * 0.2); c.beginPath(); c.moveTo(hxh, hyh + hs * 0.9); c.bezierCurveTo(hxh - hs * 1.6, hyh - hs * 0.2, hxh - hs * 0.6, hyh - hs * 1.3, hxh, hyh - hs * 0.4); c.bezierCurveTo(hxh + hs * 0.6, hyh - hs * 1.3, hxh + hs * 1.6, hyh - hs * 0.2, hxh, hyh + hs * 0.9); c.closePath(); c.stroke(); c.fill();   /* white outline: visible on red and blue clothes alike */
		/* head */
		var grey = clamp((age - 38) / 30, 0, 1), hair = o.female ? mixc([122, 66, 28], [214, 214, 218], grey) : mixc([74, 47, 27], [214, 214, 218], grey);
		if (fem && age >= 3 && age < 90) { c.fillStyle = hair; [-1, 1].forEach(function (sg) { c.beginPath(); c.moveTo(hx + sg * headR * 1.06, hy - headR * 0.2); c.quadraticCurveTo(hx + sg * headR * 1.3, hy + headR * 1.2, hx + sg * headR * 1.05, hy + headR * 1.75); c.lineTo(hx + sg * headR * 0.72, hy + headR * 1.7); c.quadraticCurveTo(hx + sg * headR * 0.95, hy + headR * 0.9, hx + sg * headR * 0.8, hy + headR * 0.1); c.closePath(); c.fill(); }); }   /* two side curtains: the chin and neck stay clear */
		if (fem && age >= 78) { c.fillStyle = hair; c.beginPath(); c.arc(hx - headR * 0.1, hy - headR * 1.25, headR * 0.38, 0, TAU); c.fill(); }   /* a bun */
		c.fillStyle = o.skin; c.beginPath(); c.arc(hx, hy, headR, 0, TAU); c.fill();
		if (age < 1.5) { c.strokeStyle = hair; c.lineWidth = Math.max(1.5, headR * 0.12); c.beginPath(); c.arc(hx, hy - headR, headR * 0.18, PI * 0.2, PI * 1.3); c.stroke(); }
		else if (age > 78) { c.strokeStyle = hair; c.lineWidth = Math.max(1.5, headR * 0.16); c.beginPath(); c.arc(hx, hy, headR * 1.02, PI * 0.95, PI * 1.22); c.stroke(); c.beginPath(); c.arc(hx, hy, headR * 1.02, PI * 1.78, PI * 2.05); c.stroke(); }
		else { c.fillStyle = hair; c.beginPath(); c.arc(hx, hy, headR * 1.04, PI * 1.02, PI * 1.98); c.lineTo(hx + headR * 0.7, hy - headR * 0.38); c.quadraticCurveTo(hx, hy - headR * 0.7, hx - headR * 0.7, hy - headR * 0.38); c.closePath(); c.fill(); }
		var ey = hy - headR * 0.05, ex = headR * 0.38, er = Math.max(1.2, headR * 0.1), blink = o.blink;
		c.fillStyle = "#222"; if (blink) { c.fillRect(hx - ex - er, ey, er * 2, Math.max(1, er * 0.4)); c.fillRect(hx + ex - er, ey, er * 2, Math.max(1, er * 0.4)); } else { c.beginPath(); c.arc(hx - ex, ey, er, 0, TAU); c.arc(hx + ex, ey, er, 0, TAU); c.fill(); }
		c.strokeStyle = fem ? "#c2415a" : "#7a3b2e"; c.lineWidth = Math.max(1, headR * (fem ? 0.1 : 0.07)); c.beginPath(); c.arc(hx, hy + headR * 0.15, headR * 0.4, 0.15 * PI, 0.85 * PI); c.stroke();
		if (fem && !blink && age > 3) { c.strokeStyle = "#222"; c.lineWidth = Math.max(1, er * 0.5); [-1, 1].forEach(function (sg) { c.beginPath(); c.moveTo(hx + sg * ex + sg * er, ey - er * 0.4); c.lineTo(hx + sg * ex + sg * er * 2.1, ey - er * 1.5); c.stroke(); }); }
		if (age > 52) { c.strokeStyle = "rgba(90,60,40," + clamp((age - 52) / 40, 0, 0.6) + ")"; c.lineWidth = Math.max(1, headR * 0.05); for (var k = 0; k < 3; k++) { c.beginPath(); c.moveTo(hx - headR * 0.5, hy - headR * (0.42 - k * 0.1)); c.lineTo(hx + headR * 0.5, hy - headR * (0.42 - k * 0.1)); c.stroke(); } }
		if (age > 62) { c.strokeStyle = "#333"; c.lineWidth = Math.max(1, headR * 0.06); c.beginPath(); c.arc(hx - ex, ey, headR * 0.24, 0, TAU); c.arc(hx + ex, ey, headR * 0.24, 0, TAU); c.moveTo(hx - ex + headR * 0.24, ey); c.lineTo(hx + ex - headR * 0.24, ey); c.stroke(); }
	}
	function ecg(p) {
		if (p < 0.10) return 0; if (p < 0.18) return 0.12 * Math.sin((p - 0.10) / 0.08 * PI); if (p < 0.26) return 0; if (p < 0.29) return -0.15 * ((p - 0.26) / 0.03);
		if (p < 0.33) return -0.15 + (p - 0.29) / 0.04 * 1.15; if (p < 0.37) return 1 - (p - 0.33) / 0.04 * 1.25; if (p < 0.40) return -0.25 + (p - 0.37) / 0.03 * 0.25; if (p < 0.55) return 0;
		if (p < 0.70) return 0.2 * Math.sin((p - 0.55) / 0.15 * PI); return 0;
	}
	function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
	/* the age bars share one scale that grows with the ages: 100, 200, 500, 1000, 2000 ... */
	var barMax = 100, dragMax = 0, MAXY = 1e10;   /* clocks stop at 10 billion years (about the age of the universe) */
	function niceMax(x) { var m = 100; while (m < x - 1e-9) m *= (m.toString().charAt(0) === "2" ? 2.5 : 2); return Math.round(m); }
	function ageStr(a) { if (a >= 1e6) return R.fmtYears(a); return a < 1 ? (a * 12).toFixed(1) + " months" : a.toFixed(a < 100 ? 1 : 0) + " years"; }
	function ownStr(y) { if (y >= 1e5) return R.fmtYears(y); if (y < 1) return R.sig(y * 365.25, 3) + " days"; return y.toFixed(y < 100 ? 2 : 1) + " yr"; }

	/* ================= sizing ================= */
	var cv = $("td-c"), cx = cv.getContext("2d"), stage = $("td-stage");
	var lcv = $("td-lc"), lcx = lcv.getContext("2d"), lstage = $("td-lstage");
	var tcv = $("td-tc"), tcx = tcv.getContext("2d"), tstage = $("td-tstage");
	var dpr = 1, SZ = {};
	function sizeStage(stg, c2d, canvas, aspect, key, extraFn) {
		var wrap = stg.parentNode, w = wrap.clientWidth || 640; dpr = Math.min(2, window.devicePixelRatio || 1); wrap.setAttribute("data-mes-free", "1");
		stg.style.width = w + "px"; var extra = extraFn ? extraFn(w) : 0, h = Math.round(w / aspect(w)) + extra; SZ[key + "x"] = extra;
		if (window.MESStage && window.MESStage.sh) h = window.MESStage.sh(stg, h);   /* Small / Medium / Large and the corner grip */
		if (document.fullscreenElement === wrap || wrap.classList.contains("mes-fill")) h = window.MESStage && window.MESStage.fillH ? window.MESStage.fillH(wrap) : window.innerHeight - 90;   /* Fill window: the whole window, laid out for its own shape */
		stg.style.height = h + "px"; var cw = Math.round(w * dpr), ch = Math.round(h * dpr); if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
		SZ[key] = { w: w, h: h };
	}
	function onResize() {
		if (tab === "clocks") { sizeStage(stage, cx, cv, function (w) { return w < 620 ? 0.78 : 1.72; }, "c", function () { var c = $("td-ctl"); return c.offsetParent === null ? 0 : (c.offsetHeight || 48); }); drawClocks(); }
		else if (tab === "light") { sizeStage(lstage, lcx, lcv, function (w) { return w < 620 ? 1 : 2.1; }, "l"); drawLight(); }
		else if (tab === "trip") { sizeStage(tstage, tcx, tcv, function (w) { return w < 700 ? 0.8 : 1.9; }, "t"); drawTrip(); }
		else if (tab === "spacetime" && space) space.resize();
	}

	/* ================= tab 1: clocks and ageing ================= */
	var eH = 0, eS = 0, bphH = 0, bphS = 0, blinkT = 0, last = 0, rates = [1, 1], uiT = 0;
	var mols = [[], []], stars = [], bubbles = [[], []];
	(function () { var i, k; for (k = 0; k < 2; k++) { for (i = 0; i < 36; i++) { var a = Math.random() * TAU; mols[k].push({ x: Math.random(), y: Math.random(), vx: Math.cos(a), vy: Math.sin(a) }); } for (i = 0; i < 16; i++) bubbles[k].push({ x: Math.random(), y: Math.random(), r: 0.01 + Math.random() * 0.02, ph: Math.random() * TAU }); } for (i = 0; i < 90; i++) stars.push({ x: Math.random(), y: Math.random(), z: 0.3 + Math.random() * 0.7 }); })();
	function gamma() { return R.gammaOf(st.beta); }
	function resetClocks() { eH = 0; eS = 0; updateReadouts(); drawClocks(); }
	function curRates() { var g = gamma(); return st.view === "home" ? [1, 1 / g] : [1 / g, 1]; }   /* [home, ship] rate of own time relative to the viewer's */
	function stepClocks(dt) {
		rates = curRates(); var adv = dt * st.ts;
		if (st.view === "home") { eH += adv; eS += adv * rates[1]; } else { eS += adv; eH += adv * rates[0]; }
		capYears();
		bphH += dt * 1.2 * rates[0]; bphS += dt * 1.2 * rates[1]; blinkT += dt;
		for (var k = 0; k < 2; k++) mols[k].forEach(function (m) { var s = dt * 0.45 * rates[k]; m.x += m.vx * s; m.y += m.vy * s; if (m.x < 0) { m.x = -m.x; m.vx = Math.abs(m.vx); } if (m.x > 1) { m.x = 2 - m.x; m.vx = -Math.abs(m.vx); } if (m.y < 0) { m.y = -m.y; m.vy = Math.abs(m.vy); } if (m.y > 1) { m.y = 2 - m.y; m.vy = -Math.abs(m.vy); } });
		for (k = 0; k < 2; k++) bubbles[k].forEach(function (b) { b.y -= dt * 0.12 * rates[k]; b.ph += dt * 1.5 * rates[k]; if (b.y < -0.05) { b.y = 1.05; b.x = Math.random(); } });
		var r = Math.atanh(Math.min(0.99999999, st.beta)), v = clamp(r / 3, 0, 1.2);
		stars.forEach(function (s) { s.x -= dt * (0.02 + 0.9 * v) * s.z; if (s.x < -0.05) { s.x += 1.1; s.y = Math.random(); } });
	}
	function panelRects(W, H) { return W < 620 ? [[4, 4, W - 8, H / 2 - 8], [4, H / 2 + 4, W - 8, H / 2 - 8]] : [[4, 4, W / 2 - 8, H - 8], [W / 2 + 4, 4, W / 2 - 8, H - 8]]; }
	function drawClocks() {
		if (tab !== "clocks" || !SZ.c) return; var W = SZ.c.w, H = SZ.c.h, c = cx, g = gamma(); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.fillStyle = "#05070d"; c.fillRect(0, 0, W, H);
		barMax = dragMax ? dragMax : niceMax(Math.max(st.age + eH, st.age + eS)); var rects = panelRects(W, H - (SZ.cx || 0)), eg = [eH, eS], bph = [bphH, bphS]; bars = [];
		for (var k = 0; k < 2; k++) panel(c, rects[k], k, eg[k], bph[k], g);
		if (eH >= MAXY || eS >= MAXY) { var fz = clamp(W * 0.02, 11, 15); c.font = "700 " + fz + "px sans-serif"; c.textAlign = "center"; var msg = "Clocks stopped at 10 billion years (about the age of the universe). Press Restart.", mw = c.measureText(msg).width + 24, my = (H - (SZ.cx || 0)) / 2; c.fillStyle = "rgba(10,13,20,0.88)"; rr(c, W / 2 - mw / 2, my - fz, mw, fz * 2.2, 8); c.fill(); c.fillStyle = "#ffd27a"; c.fillText(msg, W / 2, my + fz * 0.4); }
	}
	function panel(c, rc, k, own, bph, g) {
		var px = rc[0], py = rc[1], pw = rc[2], ph = rc[3], ship = k === 1, rate = rates[k], age = st.age + own, fs = clamp(pw * 0.034, 10, 15), slowed = rate < 0.9995;
		c.save(); rr(c, px, py, pw, ph, 10); c.clip();
		var gr = c.createLinearGradient(0, py, 0, py + ph); if (ship) { gr.addColorStop(0, "#0a1024"); gr.addColorStop(1, "#141b34"); } else { gr.addColorStop(0, "#0b1736"); gr.addColorStop(0.62, "#274a7a"); gr.addColorStop(1, "#1c3a22"); }
		c.fillStyle = gr; c.fillRect(px, py, pw, ph);
		/* sky / stars */
		var r = Math.atanh(Math.min(0.99999999, st.beta)), v = clamp(r / 3, 0, 1.2);
		stars.forEach(function (s, i) { if (!ship && i > 45) return; var x = px + s.x * pw, y = py + s.y * ph * (ship ? 1 : 0.6), len = ship ? v * 60 * s.z : 0; c.strokeStyle = "rgba(255,255,255," + (0.35 + 0.5 * s.z) + ")"; c.lineWidth = Math.max(1, s.z * 1.4); c.beginPath(); c.moveTo(x, y); c.lineTo(x + len, y); c.stroke(); if (!len) { c.fillStyle = c.strokeStyle; c.fillRect(x, y, 1.5, 1.5); } });
		var floorY = py + ph * 0.64; c.fillStyle = ship ? "#2a3350" : "#1d4a2a"; c.fillRect(px, floorY, pw, py + ph - floorY); c.fillStyle = ship ? "#3a4670" : "#2a6a3a"; c.fillRect(px, floorY, pw, 3);
		/* title */
		c.fillStyle = "#e8ecf5"; c.font = "700 " + fs * 1.15 + "px sans-serif"; c.textAlign = "left"; c.fillText(ship ? "TRAVELLER on the ship" : "HOME, standing still", px + 12, py + fs * 1.9);
		c.fillStyle = "#9aa5bb"; c.font = fs * 0.9 + "px sans-serif"; c.fillText((ship ? betaTxt(st.beta) : "the ship passes by") + (st.water && slowed ? "  ·  🌊 slow motion" : ""), px + 12, py + fs * 3.2);
		/* year clock */
		var clr = Math.min(pw * 0.15, ph * 0.105), ccx = px + pw * 0.21, ccy = py + ph * 0.285;
		c.fillStyle = "#0e1424"; c.strokeStyle = slowed ? "#7fd0ff" : "#ffd27a"; c.lineWidth = 3; c.beginPath(); c.arc(ccx, ccy, clr, 0, TAU); c.fill(); c.stroke();
		for (var i = 0; i < 12; i++) { var a = i / 12 * TAU - PI / 2; c.strokeStyle = "#c9d2e6"; c.lineWidth = 1.5; c.beginPath(); c.moveTo(ccx + Math.cos(a) * clr * 0.82, ccy + Math.sin(a) * clr * 0.82); c.lineTo(ccx + Math.cos(a) * clr * 0.95, ccy + Math.sin(a) * clr * 0.95); c.stroke(); }
		var ha = frac(own) * TAU - PI / 2; c.strokeStyle = slowed ? "#7fd0ff" : "#ffd27a"; c.lineWidth = 3; c.lineCap = "round"; c.beginPath(); c.moveTo(ccx, ccy); c.lineTo(ccx + Math.cos(ha) * clr * 0.78, ccy + Math.sin(ha) * clr * 0.78); c.stroke();
		c.fillStyle = "#e8ecf5"; c.beginPath(); c.arc(ccx, ccy, 3, 0, TAU); c.fill();
		c.textAlign = "center"; c.fillStyle = "#e8ecf5"; c.font = "700 " + fs * 1.1 + "px sans-serif"; c.fillText(ownStr(own), ccx, ccy + clr + fs * 1.5); c.fillStyle = "#9aa5bb"; c.font = fs * 0.8 + "px sans-serif"; c.fillText("1 turn = 1 year of their own time", ccx, ccy + clr + fs * 2.6);
		/* molecules */
		if (st.mol) {
			var mw = pw * 0.34, mh = ph * 0.15, mx = px + pw * 0.04, my = py + ph * 0.545; rr(c, mx, my, mw, mh, 6); c.fillStyle = st.water && slowed ? "rgba(40,120,210,0.35)" : "rgba(255,255,255,0.06)"; c.fill(); c.strokeStyle = "#3a4258"; c.lineWidth = 1; c.stroke();
			mols[k].forEach(function (m) { c.fillStyle = st.water ? (slowed ? "#8fd3ff" : "#cfe9ff") : (slowed ? "#7fd0ff" : "#ffd27a"); c.beginPath(); c.arc(mx + 4 + m.x * (mw - 8), my + 4 + m.y * (mh - 8), Math.max(1.6, mh * 0.04), 0, TAU); c.fill(); });
			c.fillStyle = "#9aa5bb"; c.font = fs * 0.78 + "px sans-serif"; c.textAlign = "left"; c.fillText("molecules in their body: " + (slowed ? R.sig(rate * 100, 3) + "% speed" : "full speed"), mx, my + mh + fs * 1.05);
		}
		/* person */
		var o = { female: female(k), shirt: ship ? "#e0574b" : "#3b82f6", pants: "#2c3550", skin: "#f1c9a3", beat: Math.exp(-Math.pow((frac(bph) - 0.31) / 0.05, 2)), blink: frac(blinkT * (rate * 0.35 + 0.01) + k * 0.4) > 0.94, wave: Math.sin(blinkT * 3 * rate) * 0.8 };
		person(c, px + pw * 0.69, floorY + ph * 0.02, ph * (pw > ph * 1.2 ? 0.5 : 0.42), age, o);   /* stacked phone panels are wide and short: a bigger figure */
		c.textAlign = "center"; c.fillStyle = "#fff"; c.font = "700 " + fs * 1.3 + "px sans-serif"; c.fillText("age " + ageStr(age), px + pw * 0.69, floorY + ph * 0.095);
		/* life bar: drag it (or click) to jump this person to any age from 0 to 100 */
		var bx = px + pw * 0.06, bw = pw * 0.88, bh = Math.max(9, ph * 0.034), by2 = py + ph * 0.775, frc = clamp(age / barMax, 0, 1), kx = bx + Math.max(bh * 0.5, bw * frc);
		c.fillStyle = "#1b2238"; rr(c, bx, by2, bw, bh, bh / 2); c.fill(); c.fillStyle = slowed ? "#7fd0ff" : "#ffd27a"; rr(c, bx, by2, Math.max(bh, kx - bx), bh, bh / 2); c.fill();
		c.fillStyle = "#fff"; c.strokeStyle = slowed ? "#2a7fb5" : "#c28a1c"; c.lineWidth = 2; c.beginPath(); c.arc(kx, by2 + bh / 2, bh * 0.85, 0, TAU); c.fill(); c.stroke();
		bars[k] = { x: bx, y: by2 - 10, w: bw, h: bh + 20 };
		c.fillStyle = "#9aa5bb"; c.font = fs * 0.75 + "px sans-serif"; c.textAlign = "left"; c.fillText("0", bx, by2 + bh + fs * 0.95); c.textAlign = "center"; c.fillText("◂ drag to change age ▸", bx + bw / 2, by2 + bh + fs * 0.95); c.textAlign = "right"; c.fillText(R.commas(barMax, 5) + " years", bx + bw, by2 + bh + fs * 0.95);
		/* heartbeat */
		if (st.pulse) {
			var ex = px + pw * 0.06, ew = pw * 0.88, ey = py + ph * 0.935, eh = ph * 0.04; c.strokeStyle = slowed ? "#7fd0ff" : "#7dff9a"; c.lineWidth = 2; c.beginPath();
			for (var j = 0; j <= 90; j++) { var xx = ex + ew * j / 90, p = frac(bph - (1 - j / 90) * 2.6), yy = ey - ecg(p) * eh; if (j) c.lineTo(xx, yy); else c.moveTo(xx, yy); } c.stroke();
			c.fillStyle = "#9aa5bb"; c.font = fs * 0.78 + "px sans-serif"; c.textAlign = "right"; c.fillText(R.sig(72 * rate, 3) + " beats a minute as seen by " + (st.view === "home" ? "home" : "the ship"), px + pw - 10, py + ph - 6);
		}
		/* underwater look on the slowed panel */
		if (st.water && slowed) {
			var wt = clamp(1 - rate, 0.12, 0.62); c.fillStyle = "rgba(20,110,200," + wt * 0.8 + ")"; c.fillRect(px, py, pw, ph); var g2 = c.createLinearGradient(0, py, 0, py + ph); g2.addColorStop(0, "rgba(120,200,255," + wt * 0.5 + ")"); g2.addColorStop(1, "rgba(0,30,90," + wt * 0.7 + ")"); c.fillStyle = g2; c.fillRect(px, py, pw, ph);
			c.strokeStyle = "rgba(200,235,255," + wt * 0.5 + ")"; c.lineWidth = 1.2; for (var l = 0; l < 5; l++) { c.beginPath(); for (var x2 = 0; x2 <= pw; x2 += 8) { var y2 = py + ph * (0.12 + l * 0.17) + Math.sin(x2 * 0.03 + blinkT * 0.8 * rate + l) * 5; if (x2) c.lineTo(px + x2, y2); else c.moveTo(px + x2, y2); } c.stroke(); }
			bubbles[k].forEach(function (b) { c.strokeStyle = "rgba(220,245,255,0.75)"; c.lineWidth = 1.2; c.beginPath(); c.arc(px + (b.x + Math.sin(b.ph) * 0.01) * pw, py + b.y * ph, b.r * pw * 0.7, 0, TAU); c.stroke(); });
		}
		c.strokeStyle = "#2a3040"; c.lineWidth = 2; rr(c, px, py, pw, ph, 10); c.stroke(); c.restore();
	}
	function updateReadouts() {
		var g = gamma(), b = st.beta;
		$("td-r-v").textContent = betaTxt(b); $("td-r-vs").textContent = R.fmtSpeed(b);
		$("td-r-g").textContent = gTxt(g); $("td-r-gs").textContent = g < 1.0001 ? "no visible effect" : "1 ship year = " + R.fmtYears(g) + " at home";
		$("td-r-h").textContent = ageStr(st.age + eH); $("td-r-hs").textContent = "lived " + ownStr(eH);
		$("td-r-t").textContent = ageStr(st.age + eS); $("td-r-ts").textContent = "lived " + ownStr(eS) + (eH > 0 ? " · " + R.fmtYears(Math.max(0, eH - eS)) + " younger" : "");
	}
	function note1() {
		var g = gamma(), b = st.beta, per = R.slowdown(b) * R.YEAR, ref = st.view === "home" ? "Seen from home" : "Seen from the ship";
		var other = st.view === "home" ? "the traveller's" : "the home person's";
		$("td-note").innerHTML = g < 1.0001
			? "At this speed the effect is far too small to see: in a whole year " + other + " clock would fall behind by only <b>" + R.sig(per * 1e6, 3) + " millionths of a second</b>. It is real, and your satellite navigation corrects for it. Try 90% of the speed of light."
			: "<b>" + ref + ":</b> " + other + " clock runs <b>" + R.sig(g, 4) + " times slower</b> (it keeps " + R.sig(100 / g, 3) + "% of the pace). While " + (st.view === "home" ? "1 year passes on the ship, " + R.fmtYears(g) + " pass at home" : "1 year passes for the traveller, only " + R.fmtYears(1 / g) + " pass at home") + ". " + (st.view === "ship" ? "On a steady journey each side sees the other's clock slow; the twin trip tab shows who is really younger at a reunion." : "The traveller themselves feels nothing unusual.");
	}
	/* ---- drag the life bars: set a person's age directly; the other one follows at the right rate ---- */
	var bars = [], dragBar = -1, wasPlaying = true;
	function capYears() { if (!(eH <= MAXY)) eH = MAXY; if (!(eS <= MAXY)) eS = MAXY; if (!(eH >= 0)) eH = 0; if (!(eS >= 0)) eS = 0; if (eH >= MAXY || eS >= MAXY) { /* stop at the cap rather than run off to infinity */ st.play = false; syncPlay(); } }
	function barAt(e) { var r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; for (var k = 0; k < bars.length; k++) { var b = bars[k]; if (b && x >= b.x - 14 && x <= b.x + b.w + 14 && y >= b.y && y <= b.y + b.h) return k; } return -1; }
	function setAgeFromBar(k, e) {
		var r = cv.getBoundingClientRect(), b = bars[k]; if (!b) return; var f = clamp((e.clientX - r.left - b.x) / b.w, 0, 1), own = Math.max(0, f * barMax - st.age), g = gamma(), refIsHome = st.view === "home", isRef = (k === 0) === refIsHome;
		var ref = isRef ? own : own * g;                 /* the reference person's own time; the other has lived ref / gamma */
		if (refIsHome) { eH = ref; eS = ref / g; } else { eS = ref; eH = ref / g; }
		capYears(); updateReadouts(); drawClocks();
	}
	cv.addEventListener("pointerdown", function (e) { var k = barAt(e); if (k < 0) return; dragBar = k; dragMax = barMax; wasPlaying = st.play; st.play = false; try { cv.setPointerCapture(e.pointerId); } catch (x) {} setAgeFromBar(k, e); e.preventDefault(); });
	cv.addEventListener("pointermove", function (e) { if (dragBar >= 0) { setAgeFromBar(dragBar, e); return; } cv.className = barAt(e) >= 0 ? "td-bar" : ""; });
	function endDrag() { if (dragBar < 0) return; dragBar = -1; dragMax = 0; st.play = wasPlaying; syncPlay(); }
	cv.addEventListener("pointerup", endDrag); cv.addEventListener("pointercancel", endDrag);
	cv.tabIndex = 0;
	cv.addEventListener("keydown", function (e) { var d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (!d) return; var g = gamma(); if (st.view === "home") { eH = Math.max(0, eH + d); eS = eH / g; } else { eS = Math.max(0, eS + d); eH = eS / g; } capYears(); updateReadouts(); drawClocks(); e.preventDefault(); });
	function syncPlay() { var b = $("td-play"); b.setAttribute("aria-pressed", st.play ? "true" : "false"); b.textContent = st.play ? "❚❚ Pause" : "▶ Play"; }

	/* controls */
	var spEl = $("td-sp"), setPre1;
	function setBeta(b, keepText) {
		st.beta = clamp(b, 0, 0.99999999); spEl.value = Math.round(R.toSlider(st.beta) * 1000); $("td-ctl-sp").value = spEl.value; $("td-sp-v").textContent = betaTxt(st.beta) + " (γ = " + gTxt(gamma()) + ")";
		if (!keepText) { $("td-sp-t").value = ""; $("td-sp-err").textContent = ""; } setPre1(); note1(); updateReadouts(); sset({ beta: st.beta });
	}
	spEl.oninput = function () { setBeta(R.fromSlider(+spEl.value / 1000)); };   /* the clocks keep what they have already counted: the traveller adds up dt / gamma as the speed changes */
	$("td-sp-t").oninput = function () { var v = this.value, r = R.parseSpeed(v); if (!v.trim()) { $("td-sp-err").textContent = ""; return; } if (r.error) { $("td-sp-err").textContent = r.error; return; } $("td-sp-err").textContent = ""; setBeta(r.beta, true); };
	function syncTs() { Array.prototype.forEach.call($("td-ctl-ts").querySelectorAll("button"), function (b) { b.setAttribute("aria-pressed", Math.abs(+b.dataset.ts - st.ts) < 1e-9 ? "true" : "false"); }); }
	$("td-ts").onchange = function () { st.ts = +this.value; sset({ ts: st.ts }); syncTs(); };
	$("td-ctl-sp").oninput = function () { spEl.value = this.value; spEl.oninput(); };
	$("td-ctl-ts").onclick = function (e) { var b = e.target.closest("button"); if (!b) return; st.ts = +b.dataset.ts; $("td-ts").value = String(b.dataset.ts); if ($("td-ts").value !== String(b.dataset.ts)) $("td-ts").selectedIndex = Array.prototype.findIndex.call($("td-ts").options, function (o) { return Math.abs(+o.value - st.ts) < 1e-9; }); sset({ ts: st.ts }); syncTs(); };
	$("td-age").onchange = function () { st.age = clamp(Math.round(+this.value || 0), 0, 110); this.value = st.age; sset({ age: st.age }); updateReadouts(); };
	Array.prototype.forEach.call(root.querySelectorAll("#td-view button"), function (b) { b.onclick = function () { st.view = b.dataset.view; Array.prototype.forEach.call(b.parentNode.children, function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); }); sset({ view: st.view }); resetClocks(); note1(); }; });
	$("td-fig").onchange = function () { st.fig = this.value; sset({ fig: st.fig }); drawClocks(); drawTrip(); };
	$("td-o-water").onchange = function () { st.water = this.checked; sset({ water: st.water }); }; $("td-o-mol").onchange = function () { st.mol = this.checked; sset({ mol: st.mol }); }; $("td-o-pulse").onchange = function () { st.pulse = this.checked; sset({ pulse: st.pulse }); };
	$("td-play").onclick = function () { st.play = !st.play; syncPlay(); };
	$("td-reset").onclick = resetClocks;
	$("td-png").onclick = function () { drawClocks(); pngOf(cv, "time-dilation-" + R.sig(st.beta * 100, 4) + "pc.png"); };
	$("td-link").onclick = function () { var u = new URL(location.href); u.search = ""; u.searchParams.set("v", String(st.beta)); u.searchParams.set("age", st.age); if (st.ts !== 1) u.searchParams.set("ts", st.ts); if (st.view !== "home") u.searchParams.set("view", st.view); if (st.water) u.searchParams.set("water", "1"); if (st.fig !== "mm") u.searchParams.set("fig", st.fig); copyLink(u.toString()); };

	/* ================= tab 2: light clock ================= */
	var lightBeta, lt = { x: 0, t: 0, n0: 0, n1: 0, y0: 0, dir0: 1, y1: 0, dir1: 1, trail: [], play: true }, setPreL;
	function lightReset() { lt.x = 0; lt.t = 0; lt.n0 = 0; lt.n1 = 0; lt.trail = []; lt.p0 = 0; lt.p1 = 0; lt.c0 = 0; lt.c1 = 0; }
	function lightGeo() { if (!SZ.l) return null; var W = SZ.l.w, H = SZ.l.h, stacked = W < 620, h = stacked ? H * 0.2 : H * 0.44; return { W: W, H: H, h: h, stacked: stacked, rx: stacked ? 20 : W * 0.2, rw: stacked ? W - 40 : W * 0.44 }; }
	function tri(p) { var f = frac(p / 2) * 2; return f < 1 ? f : 2 - f; }   /* 0..1..0 */
	function lightStep(dt) {
		var b = lightBeta, g = R.gammaOf(b), geo = lightGeo(); if (!geo) return; var cpx = geo.h / 1.2, vx = b * cpx, vy = cpx / g; lt.t += dt;
		/* resting clock: the photon goes up and down at c */
		lt.p0 += dt * cpx / geo.h; var n0 = Math.floor(lt.p0); if (n0 > lt.c0) { lt.n0 += n0 - lt.c0; lt.c0 = n0; }
		/* moving clock seen from the lab: sideways vx, and up/down at only c / gamma, so each bounce takes gamma times longer */
		lt.x += vx * dt; lt.p1 += dt * vy / geo.h; var n1 = Math.floor(lt.p1); if (n1 > lt.c1) { lt.n1 += n1 - lt.c1; lt.c1 = n1; }
		lt.trail.push([lt.x, tri(lt.p1)]); if (lt.trail.length > 600) lt.trail.shift();
		if (lt.x > geo.rw) { lt.x = 0; lt.trail = []; }
	}
	function drawLight() {
		if (tab !== "light" || !SZ.l) return; var G = lightGeo(), W = G.W, H = G.H, c = lcx, b = lightBeta, g = R.gammaOf(b), fs = clamp(W * 0.0175, 10, 15), h = G.h, stacked = G.stacked; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.fillStyle = "#05070d"; c.fillRect(0, 0, W, H);
		var x0 = stacked ? W * 0.5 - W * 0.09 : W * 0.06, top0 = stacked ? H * 0.1 : H * 0.18, mw = stacked ? W * 0.18 : W * 0.07, top1 = stacked ? H * 0.5 : H * 0.18;
		clockBox(c, x0, top0, mw, h, tri(lt.p0), 0, "RESTING clock", fs, "#ffd27a");
		c.strokeStyle = "rgba(127,208,255,0.55)"; c.lineWidth = 1.6; c.beginPath(); lt.trail.forEach(function (pt, i) { var xx = G.rx + pt[0] + mw / 2, y2 = top1 + h - pt[1] * h; if (i) c.lineTo(xx, y2); else c.moveTo(xx, y2); }); c.stroke();
		clockBox(c, G.rx + lt.x, top1, mw, h, tri(lt.p1), 0, "MOVING clock", fs, "#7fd0ff");
		c.fillStyle = "#9aa5bb"; c.font = fs * 0.9 + "px sans-serif"; c.textAlign = "left"; c.fillText("moving at " + betaTxt(b) + " →", G.rx, top1 - 10);
		triangle(c, stacked ? W * 0.06 : W * 0.7, stacked ? H * 0.8 : H * 0.2, stacked ? W * 0.4 : W * 0.26, stacked ? H * 0.12 : H * 0.34, b, g, fs);
		c.fillStyle = "#9aa5bb"; c.font = fs * 0.85 + "px sans-serif"; c.textAlign = "center"; c.fillText(g < 1.0001 ? "At this speed the zig-zag is hardly longer than the straight path." : "Longer path, same speed of light: " + R.sig(g, 4) + "× more time per tick.", W / 2, H - 8);
		$("td-l-n0").textContent = String(lt.n0); $("td-l-n1").textContent = String(lt.n1); $("td-l-n1s").textContent = lt.n0 ? "about " + R.sig(lt.n0 / g, 3) + " expected (the resting count ÷ γ)" : "";
		$("td-l-p").textContent = "× " + R.sig(g, 4); $("td-l-pyth").textContent = "1² + " + R.sig(b * g, 4) + "² = " + R.sig(g, 4) + "²";
	}
	function clockBox(c, x, y, w, h, pos, _, label, fs, col, moving) {
		c.strokeStyle = "#c9d2e6"; c.lineWidth = 4; c.beginPath(); c.moveTo(x - w * 0.15, y); c.lineTo(x + w * 1.15, y); c.moveTo(x - w * 0.15, y + h); c.lineTo(x + w * 1.15, y + h); c.stroke();
		c.strokeStyle = "rgba(255,255,255,0.18)"; c.lineWidth = 2; c.strokeRect(x, y, w, h);
		var px = x + w / 2, py = y + h - pos * h; c.fillStyle = col; c.shadowColor = col; c.shadowBlur = 12; c.beginPath(); c.arc(px, py, 6, 0, TAU); c.fill(); c.shadowBlur = 0;
		c.fillStyle = "#e8ecf5"; c.font = "700 " + fs + "px sans-serif"; c.textAlign = "center"; c.fillText(label, x + w / 2, y + h + fs * 1.6);
	}
	function triangle(c, x, y, w, h, b, g, fs) {
		c.save(); c.fillStyle = "rgba(255,255,255,0.05)"; rr(c, x - 8, y - 22, w + 16, h + 52, 8); c.fill(); c.restore();
		var cdtau = h * 0.9, vdt = cdtau * b * g;                      /* sides in the ratio v dt : c dtau = beta*gamma : 1 */
		var sc = Math.min(1, w * 0.78 / Math.max(vdt, 1)); vdt *= sc; cdtau *= sc; var x0 = x + 6, y0 = y + h * 0.95;
		c.strokeStyle = "#ffd27a"; c.lineWidth = 2; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x0 + vdt, y0); c.lineTo(x0 + vdt, y0 - cdtau); c.closePath(); c.stroke();
		c.fillStyle = "#e8ecf5"; c.font = fs * 0.85 + "px sans-serif"; c.textAlign = "center"; c.fillText("v·Δt", x0 + vdt / 2, y0 + fs * 1.15); c.textAlign = "left"; c.fillText("c·Δτ", x0 + vdt + 4, y0 - cdtau / 2); c.fillStyle = "#7fd0ff"; c.fillText("c·Δt", x0 + 2, y0 - 6 - Math.min(cdtau * 0.4, 30));
		c.fillStyle = "#9aa5bb"; c.font = fs * 0.8 + "px sans-serif"; c.fillText("one tick of the moving clock", x, y - 6);
	}
	$("td-l-sp").oninput = function () { setLightBeta(R.fromSlider(+this.value / 1000)); lightReset(); };
	function setLightBeta(b) { lightBeta = clamp(b, 0, 0.99999999); $("td-l-sp").value = Math.round(R.toSlider(lightBeta) * 1000); var g = R.gammaOf(lightBeta); $("td-l-sp-v").textContent = betaTxt(lightBeta) + " (γ = " + gTxt(g) + ")"; setPreL(); $("td-l-note").textContent = g < 1.0001 ? "At everyday speeds the zig-zag is no longer than the straight path, so you cannot tell the clocks apart. Slide the speed up." : "In the time the resting clock ticks " + R.sig(g, 4) + " times, the moving one ticks once. Light has the same speed in both pictures, so the only way both clocks can agree about light is for time itself to differ."; sset({ lbeta: lightBeta }); }
	$("td-l-play").onclick = function () { lt.play = !lt.play; this.setAttribute("aria-pressed", lt.play ? "true" : "false"); this.textContent = lt.play ? "❚❚ Pause" : "▶ Play"; };
	$("td-l-reset").onclick = lightReset;

	/* ================= tab 3: twin trip ================= */
	var DEST = [["Proxima Centauri", 4.24], ["Sirius", 8.6], ["Vega", 25], ["Pleiades", 444], ["Galactic centre", 26000], ["Andromeda", 2537000]];
	var tr = { mode: "g", d: 4.24, beta: 0.9, age: 20, round: true, s: 0, play: false, model: null }, TRIP_SECS = 16, setPreT;
	function tripModel() {
		tr.beta = Math.max(+tr.beta || 0, R.fromSlider(0.001));   /* at speed 0 the trip never ends: the drawing looped for ever and the page froze (also from a saved 0) */
		if (tr.mode === "const") { var m = R.tripConst(tr.d, tr.beta, tr.round); m.kind = "const"; m.beta = tr.beta; return m; }
		var m2 = R.trip1g(tr.d, tr.round); m2.kind = "g"; return m2;
	}
	function tripUpdate(keepS) {
		tr.model = tripModel(); if (!keepS) tr.s = 0; var m = tr.model, tg = m.tEarth - m.tShip;
		$("td-t-sp-l").parentNode.style.display = tr.mode === "const" ? "" : "none";
		$("td-t-sp-v").textContent = betaTxt(tr.beta) + " (γ = " + gTxt(R.gammaOf(tr.beta)) + ")";
		$("td-t-pk").textContent = betaTxt(m.peakBeta); $("td-t-pks").textContent = "γ = " + gTxt(m.peakGamma);
		$("td-t-gap").textContent = R.fmtYears(tg); $("td-t-gaps").textContent = "traveller " + (tr.round ? "returns " : "arrives ") + R.fmtYears(tg) + " younger";
		var dd = R.commas(tr.d, 6);
		$("td-t-note").innerHTML = (tr.mode === "g" ? "A ship under a steady <b>1 g</b> (the pull you feel on Earth) accelerates for half the way and brakes for the other half, so passengers feel normal gravity all the way." : "The ship moves at one fixed speed and turns round instantly (the textbook version; real turn-arounds take acceleration). ") +
			" To go " + (tr.round ? "to a place " + dd + " light-years away and back" : dd + " light-years") + " the <b>traveller lives through " + R.fmtYears(m.tShip) + "</b> while <b>" + R.fmtYears(m.tEarth) + "</b> pass at home. Peak speed " + R.fmtPct(m.peakBeta) + " of c.";
		tripReadouts(); sset({ trip: { mode: tr.mode, d: tr.d, beta: tr.beta, age: tr.age, round: tr.round } });
		var destMatch = DEST.map(function (x) { return Math.abs(x[1] - tr.d) < 1e-9; }); Array.prototype.forEach.call($("td-t-dest").children, function (b, i) { b.setAttribute("aria-pressed", destMatch[i] ? "true" : "false"); });
		drawTrip();
	}
	function tripReadouts() {
		var s = R.tripState(tr.model, tr.s); $("td-t-h").textContent = ageStr(tr.age + s.t); $("td-t-hs").textContent = "lived " + ownStr(s.t); $("td-t-v").textContent = ageStr(tr.age + s.tau); $("td-t-vs").textContent = "lived " + ownStr(s.tau);
	}
	function nice(x) { var e = Math.pow(10, Math.floor(Math.log10(x))), f = x / e; return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * e; }
	function drawTrip() {
		if (tab !== "trip" || !SZ.t || !tr.model) return; var W = SZ.t.w, H = SZ.t.h, c = tcx, m = tr.model, s = R.tripState(m, tr.s), stacked = W < 700, fs = clamp(W * 0.0165, 10, 14);
		c.setTransform(dpr, 0, 0, dpr, 0, 0); c.fillStyle = "#05070d"; c.fillRect(0, 0, W, H);
		var L = stacked ? [4, 4, W - 8, H * 0.46] : [4, 4, W * 0.44 - 8, H - 8], D = stacked ? [4, H * 0.5 + 4, W - 8, H * 0.5 - 8] : [W * 0.44 + 4, 4, W * 0.56 - 8, H - 8];
		/* ---- left: the trip ---- */
		c.save(); rr(c, L[0], L[1], L[2], L[3], 10); c.clip(); c.fillStyle = "#0a1024"; c.fillRect(L[0], L[1], L[2], L[3]);
		for (var i = 0; i < 60; i++) { var sx = L[0] + ((i * 977) % 1000) / 1000 * L[2], sy = L[1] + ((i * 613) % 1000) / 1000 * L[3]; c.fillStyle = "rgba(255,255,255," + (0.2 + ((i * 37) % 10) / 20) + ")"; c.fillRect(sx, sy, 1.5, 1.5); }
		var ax = L[0] + L[2] * 0.12, bx = L[0] + L[2] * 0.88, ly = L[1] + L[3] * 0.34;
		c.strokeStyle = "#3a4258"; c.lineWidth = 2; c.setLineDash([4, 5]); c.beginPath(); c.moveTo(ax, ly); c.lineTo(bx, ly); c.stroke(); c.setLineDash([]);
		c.fillStyle = "#3b82f6"; c.beginPath(); c.arc(ax, ly, 11, 0, TAU); c.fill(); c.fillStyle = "#ffd27a"; c.beginPath(); c.arc(bx, ly, 8, 0, TAU); c.fill(); c.shadowColor = "#ffd27a"; c.shadowBlur = 14; c.fill(); c.shadowBlur = 0;
		c.fillStyle = "#e8ecf5"; c.font = fs + "px sans-serif"; c.textAlign = "center"; c.fillText("Earth", ax, ly + 28); c.textAlign = "right"; c.fillText(tr.d < 100 ? R.sig(tr.d, 3) + " light-years" : R.commas(tr.d, 5) + " ly", bx + 12, ly + 28); c.textAlign = "center";
		var shipX = ax + (bx - ax) * clamp(s.x / tr.d, 0, 1); c.save(); c.translate(shipX, ly); if (s.beta < 0) c.scale(-1, 1); c.fillStyle = "#e0574b"; c.beginPath(); c.moveTo(16, 0); c.lineTo(-10, -9); c.lineTo(-6, 0); c.lineTo(-10, 9); c.closePath(); c.fill(); c.restore();
		var ph = s.phase === "out" ? "outbound" : "returning";
		if (m.kind === "g") { var s2 = R.tripState(m, Math.min(1, tr.s + 0.003)); ph += Math.abs(s2.beta) > Math.abs(s.beta) + 1e-9 ? ", speeding up" : Math.abs(s2.beta) < Math.abs(s.beta) - 1e-9 ? ", slowing down" : ""; } else ph += ", cruising";
		if (tr.s <= 0) ph = "ready at Earth"; else if (tr.s >= 1) ph = tr.round ? "home again" : "arrived";
		c.fillStyle = "#9aa5bb"; c.font = fs * 0.95 + "px sans-serif"; c.fillText(ph + " · " + (Math.abs(s.beta) < 0.0005 ? "at rest" : R.fmtPct(Math.abs(s.beta)) + " of c"), L[0] + L[2] / 2, ly - 22);
		var by = L[1] + L[3] * 0.92 - (stacked ? 0 : 0), pw2 = L[2] / 2, hh = L[3] * 0.38, py = L[1] + L[3] * 0.9;
		person(c, L[0] + pw2 * 0.5, py - 18, hh, tr.age + s.t, { female: female(0), shirt: "#3b82f6", pants: "#2c3550", skin: "#f1c9a3", beat: 0, blink: false });
		person(c, L[0] + pw2 * 1.5, py - 18, hh, tr.age + s.tau, { female: female(1), shirt: "#e0574b", pants: "#2c3550", skin: "#f1c9a3", beat: 0, blink: false });
		c.fillStyle = "#e8ecf5"; c.font = "700 " + fs + "px sans-serif"; c.textAlign = "center"; c.fillText("Home twin: " + ageStr(tr.age + s.t), L[0] + pw2 * 0.5, py + 2); c.fillText("Traveller: " + ageStr(tr.age + s.tau), L[0] + pw2 * 1.5, py + 2);
		c.restore(); c.strokeStyle = "#2a3040"; c.lineWidth = 2; rr(c, L[0], L[1], L[2], L[3], 10); c.stroke();
		/* ---- right: spacetime diagram ---- */
		c.save(); rr(c, D[0], D[1], D[2], D[3], 10); c.clip(); c.fillStyle = "#080b12"; c.fillRect(D[0], D[1], D[2], D[3]);
		var padL = 44, padB = 34, padT = 26, padR = 14, pw = D[2] - padL - padR, phh = D[3] - padT - padB, T = m.tEarth, dX = tr.d * (tr.round ? 1 : 1);
		var xr = Math.max(dX * 1.18, T * 0.34), tr2 = T * 1.06, sc = Math.min(pw / xr, phh / tr2), ox = D[0] + padL, oy = D[1] + padT + phh;
		function X(x) { return ox + x * sc; } function Y(t) { return oy - t * sc; }
		c.strokeStyle = "#2a3040"; c.lineWidth = 1; c.fillStyle = "#9aa5bb"; c.font = fs * 0.85 + "px sans-serif"; c.textAlign = "right";
		var tick = nice(T / 5); for (var tv = 0; tv <= T * 1.03; tv += tick) { c.beginPath(); c.moveTo(ox, Y(tv)); c.lineTo(ox + xr * sc, Y(tv)); c.stroke(); c.fillText(R.sig(tv, 3), ox - 4, Y(tv) + 4); }
		c.save(); c.translate(D[0] + 12, D[1] + D[3] / 2); c.rotate(-PI / 2); c.textAlign = "center"; c.fillText("time at home (years)", 0, 0); c.restore(); c.textAlign = "center"; c.fillText("distance from Earth (light-years)", ox + xr * sc / 2, D[1] + D[3] - 6);
		var xt = nice(xr / 4); c.textAlign = "center"; for (var xv = 0; xv <= xr; xv += xt) { c.fillText(R.sig(xv, 3), X(xv), D[1] + D[3] - 20); }
		/* light cone from the start */
		c.strokeStyle = "rgba(255,210,122,0.35)"; c.setLineDash([5, 5]); c.beginPath(); c.moveTo(X(0), Y(0)); c.lineTo(X(Math.min(xr, tr2)), Y(Math.min(xr, tr2))); c.stroke(); c.setLineDash([]); c.fillStyle = "rgba(255,210,122,0.7)"; c.textAlign = "left"; c.fillText("light", X(Math.min(xr, tr2)) - 34, Y(Math.min(xr, tr2)) + 14);
		var wl = R.worldline(m, 300), unit = nice(m.tShip / 18);
		/* home world line */
		c.strokeStyle = "#3b82f6"; c.lineWidth = 2.5; c.beginPath(); c.moveTo(X(0), Y(0)); c.lineTo(X(0), Y(T)); c.stroke();
		c.strokeStyle = "#e0574b"; c.lineWidth = 2.5; c.beginPath(); wl.forEach(function (p, i) { if (i) c.lineTo(X(p.x), Y(p.t)); else c.moveTo(X(p.x), Y(p.t)); }); c.stroke();
		/* dots every `unit` years of own time */
		var nh = 0, ns = 0; c.fillStyle = "#3b82f6"; for (var u = unit; u <= T / 1 + 1e-9; u += unit) { c.beginPath(); c.arc(X(0), Y(u), 3.2, 0, TAU); c.fill(); nh++; if (nh > 400) break; }
		c.fillStyle = "#e0574b"; for (var w = unit; w <= m.tShip + 1e-9; w += unit) { var f2 = w / m.tShip, p = m.kind === "g" ? R.tripState(m, f2) : tripAtTau(m, w); c.beginPath(); c.arc(X(p.x), Y(p.t), 3.4, 0, TAU); c.fill(); ns++; if (ns > 400) break; }
		/* now */
		c.strokeStyle = "rgba(255,255,255,0.45)"; c.setLineDash([3, 4]); c.beginPath(); c.moveTo(X(0), Y(s.t)); c.lineTo(X(s.x), Y(s.t)); c.stroke(); c.setLineDash([]);
		c.fillStyle = "#3b82f6"; c.beginPath(); c.arc(X(0), Y(s.t), 6, 0, TAU); c.fill(); c.fillStyle = "#e0574b"; c.beginPath(); c.arc(X(s.x), Y(s.t), 6, 0, TAU); c.fill();
		c.fillStyle = "#e8ecf5"; c.font = fs * 0.9 + "px sans-serif"; c.textAlign = "left"; c.fillText("● = " + (unit < 1 ? R.fmtYears(unit) : R.sig(unit, 3) + (unit === 1 ? " year" : " years")) + " of their own time", D[0] + padL + 6, D[1] + 17);
		c.fillStyle = "#3b82f6"; c.fillText(nh + " dots home", D[0] + D[2] - padR - 150, D[1] + 17); c.fillStyle = "#e0574b"; c.fillText(ns + " dots ship", D[0] + D[2] - padR - 150 + 78, D[1] + 17);
		c.restore(); c.strokeStyle = "#2a3040"; c.lineWidth = 2; rr(c, D[0], D[1], D[2], D[3], 10); c.stroke();
	}
	function tripAtTau(m, w) { var T = m.tEarth, g = m.peakGamma, t = w * g; return R.tripState(m, t / T); }
	var tProg = $("td-t-prog");
	function tripProg() { tProg.value = Math.round(tr.s * 1000); $("td-t-prog-v").textContent = Math.round(tr.s * 100) + "%"; }
	tProg.oninput = function () { tr.s = +this.value / 1000; $("td-t-prog-v").textContent = Math.round(tr.s * 100) + "%"; tripReadouts(); drawTrip(); };
	$("td-t-play").onclick = function () { if (tr.s >= 1) tr.s = 0; tr.play = !tr.play; this.setAttribute("aria-pressed", tr.play ? "true" : "false"); this.textContent = tr.play ? "❚❚ Pause" : "▶ Play the trip"; };
	$("td-t-reset").onclick = function () { tr.s = 0; tr.play = false; $("td-t-play").setAttribute("aria-pressed", "false"); $("td-t-play").textContent = "▶ Play the trip"; tripProg(); tripReadouts(); drawTrip(); };
	Array.prototype.forEach.call(root.querySelectorAll("#td-t-mode button"), function (b) { b.onclick = function () { tr.mode = b.dataset.mode; Array.prototype.forEach.call(b.parentNode.children, function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); }); tripUpdate(); tripProg(); }; });
	$("td-t-d").onchange = function () { tr.d = num(this.value, 0.01, 1e8, tr.d); this.value = tr.d; tripUpdate(); tripProg(); };
	$("td-t-age").onchange = function () { tr.age = clamp(Math.round(+this.value || 0), 0, 100); this.value = tr.age; tripUpdate(true); };
	$("td-t-sp").oninput = function () { tr.beta = R.fromSlider(+this.value / 1000); tripUpdate(); tripProg(); };
	$("td-t-round").onchange = function () { tr.round = this.checked; tripUpdate(); tripProg(); };
	$("td-t-dest").innerHTML = DEST.map(function (d) { return '<button type="button" aria-pressed="false">' + esc(d[0]) + " · " + R.commas(d[1], 4) + " ly</button>"; }).join("");
	$("td-t-dest").onclick = function (e) { var b = e.target.closest("button"); if (!b) return; var i = Array.prototype.indexOf.call(this.children, b); tr.d = DEST[i][1]; $("td-t-d").value = tr.d; tripUpdate(); tripProg(); };
	$("td-t-link").onclick = function () { var u = new URL(location.href); u.search = ""; u.searchParams.set("tab", "trip"); u.searchParams.set("d", String(tr.d)); u.searchParams.set("mode", tr.mode); if (tr.mode === "const") u.searchParams.set("tv", String(tr.beta)); u.searchParams.set("age", tr.age); u.searchParams.set("round", tr.round ? "1" : "0"); copyLink(u.toString()); };

	/* ================= tab 4: spacetime (spacetime.js) ================= */
	var space = window.MESSpacetime ? window.MESSpacetime({ R: R, $: $, root: root, num: num, clamp: clamp, q: q, saved: saved, sset: sset, copyLink: copyLink, pngOf: pngOf, gTxt: gTxt, setTab: setTab, sizeStage: sizeStage, SZ: SZ, tab: function () { return tab; }, dpr: function () { return dpr; } }) : null;
	$("td-t-bend").onclick = function () { space.fromTrip(tr.mode === "const" ? tr.beta : 0.8); };

	/* ================= tab 5: calculator ================= */
	var calc = { text: "0.9c", years: 10, mass: 70 }, setPreC;
	function cell(label, val, sub, hl) { return '<div' + (hl ? ' class="td-hl"' : "") + "><span>" + esc(label) + "</span><b>" + val + "</b>" + (sub ? "<small>" + sub + "</small>" : "") + "</div>"; }
	function calcRender() {
		var r = R.parseSpeed(calc.text), out = $("td-c-res"); $("td-c-err").textContent = r.error || "";
		if (r.error) { out.innerHTML = ""; return; }
		var b = r.beta, g = r.gamma || R.gammaOf(b), yrs = calc.years, S = R.summary(b, yrs), E = R.kineticEnergy(calc.mass, b), world = 6e20;
		setPreC && setPreC();
		out.innerHTML =
			cell("Speed", R.fmtPct(b) + " of c", R.fmtSpeed(b) + " · " + R.commas(b * R.C * 2.2369363, 4) + " mph") +
			cell("Time-stretch γ", gTxt(g), "the Lorentz factor, 1 / √(1 − v²/c²)", true) +
			cell("A moving clock runs", R.sig(100 / g, 4) + "% of the pace", g < 1.0001 ? "slower by " + R.sig(R.slowdown(b) * 100, 3) + " parts in a hundred" : "slower by " + R.sig(100 * R.slowdown(b), 4) + "%") +
			cell("While " + R.fmtYears(yrs) + " pass for the observer", R.fmtYears(S.shipYears) + " for the traveller", "the traveller ages " + R.fmtYears(yrs - S.shipYears) + " less", true) +
			cell("Distance covered", R.commas(S.distanceLy, 5) + " light-years", "as measured by the observer at rest") +
			cell("To the traveller that distance seems", R.commas(S.distanceLy / g, 5) + " light-years", "space is squeezed along the direction of travel: " + R.sig(100 / g, 4) + "% of its length") +
			cell("1 year on the ship is", R.fmtYears(g) + " at home", "") +
			cell("Energy to reach this speed", R.sig(E, 3) + " J", "for " + R.sig(calc.mass, 4) + " kg: " + R.sig(E / world, 3) + " × all the energy humanity uses in a year (≈ 6 × 10²⁰ J)");
	}
	$("td-c-v").value = calc.text; $("td-c-y").value = calc.years; $("td-c-m").value = calc.mass;
	$("td-c-v").oninput = function () { calc.text = this.value; calcRender(); sset({ calc: calc }); };
	$("td-c-y").oninput = function () { calc.years = num(this.value, 0, 1e12, calc.years); calcRender(); sset({ calc: calc }); };
	$("td-c-m").oninput = function () { calc.mass = num(this.value, 0, 1e30, calc.mass); calcRender(); sset({ calc: calc }); };
	setPreC = presetChips($("td-c-pre"), function (b) { calc.text = R.sig(b, 8) + "c"; if (b < 1e-4) calc.text = R.sig(b * R.C, 5) + " m/s"; $("td-c-v").value = calc.text; calcRender(); sset({ calc: calc }); }, function () { var r = R.parseSpeed(calc.text); return r.error ? -1 : r.beta; });
	/* everyday table */
	(function () {
		var rows = R.EVERYDAY.map(function (e) { var b = e.v / R.C, sl = R.slowdown(b), lost = sl * R.YEAR; return "<tr><td>" + esc(e.n) + "</td><td>" + R.sig(e.v, 4) + " m/s</td><td>" + R.sig(sl, 3) + "</td><td>" + (lost < 1e-3 ? R.sig(lost * 1e6, 3) + " µs" : lost < 1 ? R.sig(lost * 1e3, 3) + " ms" : R.sig(lost, 3) + " s") + '</td><td><button type="button" data-v="' + e.v + '">Use</button></td></tr>'; });
		$("td-c-tab").querySelector("tbody").innerHTML = rows.join("");
		$("td-c-tab").onclick = function (e) { var b = e.target.closest("button[data-v]"); if (!b) return; calc.text = b.dataset.v + " m/s"; $("td-c-v").value = calc.text; calcRender(); sset({ calc: calc }); };
	})();
	/* muons */
	var MUON_TAU = 2.1969811e-6, mu = { n: 322, h: 15 };
	function muRender() {
		var beta = 1 - Math.pow(10, -(mu.n / 100)), m = R.muon(beta, mu.h);
		$("td-m-sv").textContent = R.fmtPct(beta) + " of c (γ = " + gTxt(m.gamma) + ")";
		$("td-m-res").innerHTML = cell("Muon's own clock", "2.197 µs", "mean lifetime at rest") + cell("Lifetime on our clocks", R.sig(m.lifetimeLab * 1e6, 4) + " µs", "γ times longer", true) + cell("Typical distance travelled", R.sig(m.meanRangeKm, 3) + " km", "without time dilation: " + R.sig(R.C * MUON_TAU * beta / 1000, 3) + " km") + cell("Survive a " + mu.h + " km fall", R.sig(m.survive * 100, 3) + "%", "without time dilation only " + R.sig(m.surviveNoDilation * 100, 3) + "%", true);
	}
	$("td-m-s").value = mu.n; $("td-m-h").value = mu.h; $("td-m-s").oninput = function () { mu.n = +this.value; muRender(); }; $("td-m-h").oninput = function () { mu.h = num(this.value, 1, 100, mu.h); muRender(); };

	/* ================= start-up ================= */
	function init() {
		if (saved.beta !== undefined) st.beta = num(saved.beta, 0, 0.99999999, st.beta); st.age = Math.round(num(saved.age, 0, 110, st.age)); st.ts = num(saved.ts, 0.001, 1000, st.ts); if (saved.view === "ship") st.view = "ship"; if (/^(mm|ff|mf|fm)$/.test(saved.fig || "")) st.fig = saved.fig;
		["water", "mol", "pulse"].forEach(function (k) { if (typeof saved[k] === "boolean") st[k] = saved[k]; });
		lightBeta = num(saved.lbeta, 0, 0.99999999, 0.8); if (saved.trip) { tr.mode = saved.trip.mode === "const" ? "const" : "g"; tr.d = num(saved.trip.d, 0.01, 1e8, tr.d); tr.beta = num(saved.trip.beta, 0, 0.99999999, tr.beta); tr.age = Math.round(num(saved.trip.age, 0, 100, 20)); tr.round = saved.trip.round !== false; }
		if (saved.calc) { calc.text = String(saved.calc.text || calc.text); calc.years = num(saved.calc.years, 0, 1e12, 10); calc.mass = num(saved.calc.mass, 0, 1e30, 70); }
		/* links */
		if (q.get("v") !== null) { var vv = R.parseSpeed(q.get("v")); if (!vv.error) st.beta = vv.beta; lightBeta = st.beta; } if (q.get("age") !== null) { st.age = Math.round(num(q.get("age"), 0, 110, st.age)); tr.age = st.age; } if (q.get("ts") !== null) st.ts = num(q.get("ts"), 0.001, 1000, st.ts); if (q.get("view") === "ship") st.view = "ship"; if (/^(mm|ff|mf|fm)$/.test(q.get("fig") || "")) st.fig = q.get("fig"); if (q.get("water") === "1") st.water = true;
		if (q.get("d") !== null) { tr.d = num(q.get("d"), 0.01, 1e8, tr.d); if (q.get("mode") === "const" || q.get("mode") === "g") tr.mode = q.get("mode"); if (q.get("tv") !== null) tr.beta = num(q.get("tv"), 0, 0.99999999, tr.beta); tr.round = q.get("round") !== "0"; }
		setPre1 = presetChips($("td-pre"), function (b) { setBeta(b); }, function () { return st.beta; }); setPreL = presetChips($("td-l-pre"), function (b) { setLightBeta(b); lightReset(); }, function () { return lightBeta; });
		$("td-age").value = st.age; $("td-ts").value = String(st.ts); if ($("td-ts").value !== String(st.ts)) $("td-ts").selectedIndex = 2; st.ts = +$("td-ts").value;
		$("td-fig").value = st.fig; $("td-o-water").checked = st.water; $("td-o-mol").checked = st.mol; $("td-o-pulse").checked = st.pulse;
		Array.prototype.forEach.call(root.querySelectorAll("#td-view button"), function (b) { b.setAttribute("aria-pressed", b.dataset.view === st.view ? "true" : "false"); });
		Array.prototype.forEach.call(root.querySelectorAll("#td-t-mode button"), function (b) { b.setAttribute("aria-pressed", b.dataset.mode === tr.mode ? "true" : "false"); });
		$("td-t-d").value = tr.d; $("td-t-age").value = tr.age; $("td-t-sp").value = Math.round(R.toSlider(tr.beta) * 1000); $("td-t-round").checked = tr.round;
		setBeta(st.beta); syncTs(); setLightBeta(lightBeta); lightReset(); tripUpdate(); tripProg(); muRender(); calcRender(); setTab(tab, true);
		window.addEventListener("resize", onResize); if (window.ResizeObserver) { new ResizeObserver(onResize).observe(stage.parentNode); } setTimeout(onResize, 0);
		requestAnimationFrame(function (t) { last = t; requestAnimationFrame(frame); });
	}
	function frame(t) {
		var dt = Math.min(0.1, (t - last) / 1000 || 0); last = t;
		if (!document.hidden) {
			if (tab === "clocks") { if (st.play) stepClocks(dt); drawClocks(); uiT += dt; if (uiT > 0.1) { uiT = 0; updateReadouts(); } }
			else if (tab === "light") { if (lt.play) lightStep(dt); drawLight(); }
			else if (tab === "trip") { if (tr.play) { tr.s = Math.min(1, tr.s + dt / TRIP_SECS); tripProg(); tripReadouts(); if (tr.s >= 1) { tr.play = false; $("td-t-play").setAttribute("aria-pressed", "false"); $("td-t-play").textContent = "▶ Play the trip"; } } drawTrip(); }
			else if (tab === "spacetime" && space) space.step(dt);
		}
		requestAnimationFrame(frame);
	}
	var setPre1;
	init();
	/* phone reading aid: a floating pill jumps between the tool and the explanation under it (and back to where you were) */
	(function () {
		var seo = document.querySelector('#td .tu-seo, .tu-seo'), root = document.getElementById('td'); if (!seo || !root) return;
		var b = document.createElement('button'), back = 0; b.type = 'button'; b.className = 'td-jump'; document.body.appendChild(b);
		function inText() { return seo.getBoundingClientRect().top < window.innerHeight * 0.35; }
		function paint() { var t = inText(); b.textContent = t ? '↑ Back to the tool' : '↓ Read the explanation'; b.hidden = !t && root.getBoundingClientRect().bottom < 0; }
		b.onclick = function () { if (inText()) { window.scrollTo({ top: back || root.getBoundingClientRect().top + window.scrollY - 60, behavior: 'smooth' }); } else { back = window.scrollY; seo.scrollIntoView({ behavior: 'smooth', block: 'start' }); } };
		window.addEventListener('scroll', paint, { passive: true }); window.addEventListener('resize', paint); paint();
	})();
	window.__td = { st: st, tr: tr, lt: lt, R: R, space: space, get eH() { return eH; }, get eS() { return eS; }, step: function (n) { for (var i = 0; i < (n || 1); i++) stepClocks(0.1); } };
})();
