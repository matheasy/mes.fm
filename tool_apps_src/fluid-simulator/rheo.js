/* Newtonian and non-Newtonian fluids (global MESRheo): the law, the everyday presets and the exact channel flow. Pure; shared by /fluid-simulator and /3d-fluid-simulator.
 * Tests: node tool_apps_src/fluid-simulator-tests.js. Notes: claude-notes/fluid-simulator.md
 *
 * Herschel-Bulkley, written with ratios so that it works in cells and steps as well as in real units:
 *     nu(g) / nu0 = r^(n - 1) + Y * (1 - exp(-M r)) / r,     r = shear rate / reference shear rate
 * n = 1, Y = 0: Newtonian. n < 1: shear-thinning. n > 1: shear-thickening. Y > 0: yield stress (Y = yield stress / (nu0 * reference shear rate)).
 * The exponential is Papanastasiou's smoothing: below the yield stress the fluid is not a true solid but creeps like something extremely thick.
 * The ratio is kept between LO and HI, because no grid solver can use an infinite viscosity. */
(function (root) {
	"use strict";
	var LO = 0.02, HI = 60, M = 60;
	function ratio(r, n, Y) {
		if (n === 1 && !Y) return 1; if (r < 1e-6) r = 1e-6;
		var v = n === 1 ? 1 : Math.pow(r, n - 1); if (Y) v += Y * (1 - Math.exp(-M * r)) / r;
		return v < LO ? LO : v > HI ? HI : v;
	}
	function stress(r, n, Y) { return ratio(r, n, Y) * r; }   // shear stress / (nu0 * reference shear rate)
	function kind(n, Y) { return Y > 0 ? "yield" : n < 0.98 ? "thin" : n > 1.02 ? "thick" : "newton"; }
	var KINDS = {
		newton: ["Newtonian", "The thickness never changes. Stir gently or hard: it stays the same."],
		thin: ["Shear-thinning", "The harder you push it, the runnier it gets. At rest it is thick."],
		thick: ["Shear-thickening", "The harder you push it, the thicker it gets. Moved slowly, it flows."],
		yield: ["Yield stress", "It sits still like a solid until you push hard enough. Then it flows."]
	};
	/* Re = the Reynolds number the 2D page starts with; nu3 = thickness in the 3D box (cells^2 per step). real = usual figures; recipes, brands and temperatures differ a lot. */
	var FLUIDS = [
		{ id: "water", name: "Water", icon: "💧", n: 1, Y: 0, Re: 1000, nu3: 0.01, real: "about 0.001 Pa·s", note: "Newtonian and thin: it swirls easily and keeps moving. Air, alcohol and thin oil behave the same way." },
		{ id: "honey", name: "Honey", icon: "🍯", n: 1, Y: 0, Re: 10, nu3: 2, real: "about 2 to 10 Pa·s, thousands of times water", note: "Very thick, yet still close to Newtonian: stirring harder does not make it thinner. Thick and non-Newtonian are not the same thing." },
		{ id: "paint", name: "Paint", icon: "🎨", n: 0.5, Y: 0, Re: 60, nu3: 0.6, real: "roughly 10 Pa·s at rest, below 1 Pa·s under the brush", note: "Shear-thinning: thin under the moving brush, thick again on the wall, so it drips less. Blood and shampoo thin in the same way." },
		{ id: "ketchup", name: "Ketchup", icon: "🍅", n: 0.4, Y: 1, Re: 60, nu3: 0.6, real: "starts to flow at roughly 10 to 30 Pa", note: "It has a yield stress and it thins: it sits in the bottle, then rushes out once you shake or hit it." },
		{ id: "toothpaste", name: "Toothpaste", icon: "🪥", n: 0.6, Y: 4, Re: 40, nu3: 0.9, real: "starts to flow at roughly 100 Pa or more", note: "A strong yield stress: it keeps its shape on the brush, and slides out of the tube as a plug." },
		{ id: "oobleck", name: "Cornstarch in water (oobleck)", icon: "🥣", n: 1.8, Y: 0, Re: 60, nu3: 0.6, real: "runny when moved slowly, almost solid when hit", note: "Shear-thickening: it pours slowly, but turns stiff when you punch or stir it fast. That is how people run across a pool of it." }
	];
	var BYID = {}; FLUIDS.forEach(function (f) { BYID[f.id] = f; });
	function match(n, Y) { return FLUIDS.filter(function (f) { return f.id !== "honey" && Math.abs(f.n - n) < 0.005 && Math.abs(f.Y - Y) < 0.005; })[0] || null; }

	/* Exact steady flow between two plates that stand still, driven by a push G per volume. h = half the gap, T = G h / (nu0 g0) = wall stress ratio.
	 * u(y) / (g0 h) = n / ((n + 1) T) * [ (T - Y)^((n+1)/n) - max(0, T |y|/h - Y)^((n+1)/n) ]: a parabola for n = 1, Y = 0; a flat plug in the middle for Y > 0. */
	function channel(s, T, n, Y) { if (T <= Y) return 0; var e = (n + 1) / n, a = T * Math.min(1, Math.abs(s)) - Y; return n / ((n + 1) * T) * (Math.pow(T - Y, e) - (a > 0 ? Math.pow(a, e) : 0)); }
	// the wall stress ratio that gives the peak speed P (in units of g0 h)
	function channelT(P, n, Y) { var a = Y, b = Y + 1, i; while (channel(0, b, n, Y) < P && b < 1e6) b *= 2; for (i = 0; i < 60; i++) { var m = (a + b) / 2; if (channel(0, m, n, Y) < P) a = m; else b = m; } return (a + b) / 2; }

	var API = { LO: LO, HI: HI, ratio: ratio, stress: stress, kind: kind, KINDS: KINDS, FLUIDS: FLUIDS, BYID: BYID, match: match, channel: channel, channelT: channelT };
	if (typeof module !== "undefined" && module.exports) module.exports = API; else root.MESRheo = API;
})(typeof window !== "undefined" ? window : globalThis);
