/* MES Home Wiring Simulator -- pure maths and rules (browser global MESWire; node: require('./tool_apps_src/home-wiring/lib.js')).
 * Everything is a teaching model with typical values, said on the page:
 *  - breaker: thermal part = heat that grows with (I/In)^2 - 1 above rating and cools below it; magnetic part = instant above
 *    a multiple of the rating (EU type B 3-5 x, we use 5 x; North America about 10 x);
 *  - wires: copper 0.0172 ohm mm^2 / m at 20 C, round trip = 2 x length; temperature rise ~ (I / ampacity)^2 x 30 C;
 *  - body: IEC 60479-style total body resistance (inner ~ 650 ohm hand-to-feet) + skin + footwear / floor;
 *  - GFCI / RCD: trips when hot and neutral currents differ by its rating (5 mA North American GFCI, 30 mA EU RCD), ~25 ms;
 *  - solar: clear-sky bell curve between sunrise and sunset x panel kWp x 0.8 system losses x (1 - cloud). */
(function (root) {
	"use strict";
	var REGIONS = {
		na: { id: "na", name: "North America", v: 120, hz: 60, big: 240,
			hot: "Hot", neu: "Neutral", gnd: "Ground", col: { hot: "#1d1f23", neu: "#f2f2f2", gnd: "#2e8b3a", trav: "#c62828" },
			colName: { hot: "black", neu: "white", gnd: "green or bare copper", trav: "red" },
			breakers: [15, 20, 30], wires: [{ id: "14", name: "14 AWG", mm2: 2.08, amp: 15 }, { id: "12", name: "12 AWG", mm2: 3.31, amp: 20 }, { id: "10", name: "10 AWG", mm2: 5.26, amp: 30 }],
			defBreaker: 15, defWire: "14", mag: 10, rcd: 5, rcdName: "GFCI", sw2: "3-way switch", sw3: "4-way switch", breakerName: "breaker", ze: 0.15 },
		eu: { id: "eu", name: "Europe, UK, Australia", v: 230, hz: 50, big: 400,
			hot: "Live", neu: "Neutral", gnd: "Earth", col: { hot: "#8a5a2b", neu: "#2f6fd6", gnd: "#2e8b3a", trav: "#2b2b2b" },
			colName: { hot: "brown", neu: "blue", gnd: "green and yellow", trav: "black / grey" },
			breakers: [10, 16, 20, 32], wires: [{ id: "1.5", name: "1.5 mm²", mm2: 1.5, amp: 16 }, { id: "2.5", name: "2.5 mm²", mm2: 2.5, amp: 24 }, { id: "4", name: "4 mm²", mm2: 4, amp: 32 }],
			defBreaker: 16, defWire: "2.5", mag: 5, rcd: 30, rcdName: "RCD", sw2: "two-way switch", sw3: "intermediate switch", breakerName: "MCB (breaker)", ze: 0.35 }
	};
	var RHO_CU = 0.0172;                                   // ohm mm^2 / m
	var AMBIENT = 30, RISE_AT_RATING = 30;                 // C; a wire at its ampacity runs ~60 C
	var TRIP_HEAT = 60;                                    // thermal "heat" units to trip: 2 x rating -> 20 s, 1.5 x -> 48 s
	var APPLIANCES = [
		{ id: "kettle", name: "Kettle", w: 1500, wEu: 2400, icon: "☕" },
		{ id: "toaster", name: "Toaster", w: 900, wEu: 900, icon: "🍞" },
		{ id: "micro", name: "Microwave", w: 1100, wEu: 1100, icon: "📦" },
		{ id: "heater", name: "Space heater", w: 1500, wEu: 2000, icon: "🔥" },
		{ id: "dryer", name: "Hair dryer", w: 1200, wEu: 1800, icon: "💨" },
		{ id: "vacuum", name: "Vacuum", w: 900, wEu: 900, icon: "🧹" },
		{ id: "tv", name: "TV", w: 100, wEu: 100, icon: "📺" },
		{ id: "laptop", name: "Laptop", w: 60, wEu: 60, icon: "💻" },
		{ id: "lamp", name: "LED lamp", w: 10, wEu: 10, icon: "💡" },
		{ id: "fridge", name: "Fridge", w: 150, wEu: 150, icon: "🧊" }
	];

	function region(id) { return REGIONS[id] || REGIONS.na; }
	function wireOf(reg, id) { var r = region(reg); for (var i = 0; i < r.wires.length; i++) if (r.wires[i].id === id) return r.wires[i]; return r.wires[0]; }
	function appWatts(a, reg) { return region(reg).id === "eu" ? a.wEu : a.w; }
	function loadAmps(list, reg) { var r = region(reg), w = 0; list.forEach(function (a) { w += appWatts(a, r.id); }); return { w: w, a: w / r.v }; }

	// copper wire: resistance of the loop (there and back)
	function loopR(lenM, mm2) { return RHO_CU * 2 * lenM / mm2; }
	function drop(I, lenM, mm2, V) { var d = I * loopR(lenM, mm2); return { v: d, pct: V ? d / V * 100 : 0 }; }
	function wireTempSteady(I, amp) { var r = I / amp; return AMBIENT + RISE_AT_RATING * r * r; }
	// first-order heating: temperature moves toward steady with time constant tau seconds
	function wireTempStep(T, I, amp, dt, tau) { var Ts = wireTempSteady(I, amp); tau = tau || 90; return Ts + (T - Ts) * Math.exp(-dt / tau); }
	function wireVerdict(T) { return T < 62 ? "ok" : T < 90 ? "warm" : T < 150 ? "hot" : "smoke"; }

	// breaker: state = {heat, tripped, why}
	function breakerStep(st, I, In, dt, magX) {
		st = { heat: st.heat || 0, tripped: !!st.tripped, why: st.why || "" };
		if (st.tripped) return st;
		var r = I / In;
		if (r >= (magX || 10)) { st.tripped = true; st.why = "magnetic"; st.heat = TRIP_HEAT; return st; }
		if (r > 1.05) st.heat += (r * r - 1) * dt; else st.heat = Math.max(0, st.heat - st.heat / 30 * dt);
		if (st.heat >= TRIP_HEAT) { st.tripped = true; st.why = "thermal"; st.heat = TRIP_HEAT; }
		return st;
	}
	function tripTime(I, In, magX) { var r = I / In; if (r >= (magX || 10)) return 0.01; if (r <= 1.05) return Infinity; return TRIP_HEAT / (r * r - 1); }

	// switches. sw: true = "up". One switch: light on when up (closed). Stairway: light on when the switches' positions XOR to true
	// (a two-way / 3-way pair: on when both are the same, so up+up = on). Middle (intermediate / 4-way) switches swap the travellers.
	function stairLight(s1, s2, mids) { var on = s1 === s2; (mids || []).forEach(function (m) { if (m) on = !on; }); return on; }
	// which traveller (0 = top / 1 = bottom) carries the hot after switch 1 and after each middle switch
	function travellerPath(s1, mids) { var t = s1 ? 0 : 1, out = [t]; (mids || []).forEach(function (m) { if (m) t = 1 - t; out.push(t); }); return out; }

	// one light + switch, with the switch on the hot (right) or the neutral (wrong). Returns which parts are live and whether it lights.
	function oneSwitch(breakerOn, switchOn, switchOnNeutral) {
		var live = {}, on = breakerOn && switchOn;
		if (!switchOnNeutral) {
			live.feed = breakerOn; live.swOut = breakerOn && switchOn; live.lampHot = live.swOut; live.lampNeu = false; live.socket = live.swOut;
		} else {
			live.feed = breakerOn; live.lampHot = breakerOn; live.socket = breakerOn;
			live.lampNeu = breakerOn && !switchOn;        // through the filament, nothing flows, but it is at full voltage
			live.swIn = live.lampNeu; live.swOut = false;
		}
		return { on: on, live: live, danger: live.socket && !on };
	}

	// faults: returns {I, trips, t, caseV, why}
	function shortCircuit(reg, lenM, mm2, In, kind, groundOk, gndMm2) {
		var r = region(reg), V = r.v, Ze = r.ze;
		if (kind === "hn") { var I = V / (Ze + loopR(lenM, mm2)); return { I: I, trips: I >= r.mag * In, t: tripTime(I, In, r.mag), caseV: 0 }; }
		// hot to metal case
		if (!groundOk) return { I: 0, trips: false, t: Infinity, caseV: V };
		var Rg = RHO_CU * lenM / (gndMm2 || mm2), Rh = RHO_CU * lenM / mm2, Ig = V / (Ze + Rh + Rg);
		return { I: Ig, trips: Ig >= r.mag * In, t: tripTime(Ig, In, r.mag), caseV: Ig * Rg };
	}

	// shock: body current. skin: dry | sweat | wet; feet: shoes | barefoot | wetfloor
	var SKIN = { dry: 20000, sweat: 3000, wet: 300 }, FEET = { shoes: 1000000, barefoot: 40000, wetfloor: 300 }, BODY_IN = 650;
	function bodyCurrent(V, skin, feet) { var R = BODY_IN + (SKIN[skin] || SKIN.dry) + (FEET[feet] || FEET.shoes); return { R: R, mA: V / R * 1000 }; }
	var EFFECTS = [
		[0.5, "none", "Not felt."], [1, "feel", "A faint tingle."], [5, "pain", "Felt clearly, painful."],
		[10, "grip", "Painful; muscles start to lock, it gets hard to let go."], [30, "letgo", "Can't let go. Muscles clamp onto the wire."],
		[75, "breath", "Breathing becomes hard; dangerous after a second or two."], [Infinity, "heart", "The heart can go into fibrillation: deadly without help."]
	];
	function effect(mA) { for (var i = 0; i < EFFECTS.length; i++) if (mA < EFFECTS[i][0]) return { id: EFFECTS[i][1], text: EFFECTS[i][2], level: i }; return { id: "heart", text: EFFECTS[6][2], level: 6 }; }
	/** settings from a shared link into `to`: only names it already has, only the same kind of value (a null place takes a number or a short word) */
	function takeLink(to, from) {
		if (!from || typeof from !== "object") return to;
		var word = function (v) { return typeof v === "string" && /^[\w .\/+-]{1,24}$/.test(v); }, num = function (v) { return typeof v === "number" && isFinite(v); };
		Object.keys(to).forEach(function (k) {
			if (!Object.prototype.hasOwnProperty.call(from, k)) return; var v = from[k], o = to[k];
			if (Array.isArray(o)) { if (Array.isArray(v)) to[k] = v.filter(function (x) { return word(x) || num(x); }).slice(0, 24); }
			else if (o === null ? word(v) || num(v) : typeof o === "string" ? word(v) || num(v) : typeof o === "number" ? num(v) || word(v) : typeof o === typeof v) to[k] = v;
		});
		return to;
	}
	function rcd(leakMA, ratingMA) { return { trips: leakMA >= ratingMA * 0.8, ms: leakMA >= ratingMA * 5 ? 15 : 25 }; }   // trips somewhere 50-100% of rating; we use 80%

	// solar. hour 0-24, returns 0..1 clear-sky output
	function sunShape(h, rise, set) { if (h <= rise || h >= set) return 0; var x = (h - rise) / (set - rise); return Math.pow(Math.sin(Math.PI * x), 1.3); }
	function solarKw(h, kwp, rise, set, cloud) { return kwp * 0.8 * sunShape(h, rise, set) * (1 - (cloud || 0)); }
	// house use through a day: base + morning and evening peaks (kW)
	function houseKw(h, base, peaks) { base = base == null ? 0.35 : base; peaks = peaks == null ? 1 : peaks;
		var m = Math.exp(-Math.pow((h - 7.5) / 1.1, 2)) * 1.4, e = Math.exp(-Math.pow((h - 18.5) / 1.6, 2)) * 2.2, d = Math.exp(-Math.pow((h - 12.5) / 1.5, 2)) * 0.5;
		return base + peaks * (m + e + d); }
	// one moment: where the power goes. batt = {kwh, cap, kw} or null. gridUp false = power cut
	function flows(solar, load, batt, gridUp, backup) {
		var f = { solar: solar, load: load, toHouse: 0, toBatt: 0, fromBatt: 0, toGrid: 0, fromGrid: 0, unserved: 0, inverterOff: false };
		var hasB = batt && batt.cap > 0;
		if (!gridUp && !(hasB && backup)) { f.inverterOff = true; f.solar = 0; f.unserved = load; return f; }   // anti-islanding: no grid, no backup gateway -> inverter stops
		var s = solar, use = Math.min(s, load); f.toHouse = use; s -= use; var need = load - use;
		if (hasB) {
			if (s > 0) { var room = Math.max(0, batt.cap - batt.kwh); f.toBatt = Math.min(s, batt.kw, room * 60); s -= f.toBatt; }   // room*60: room in kWh is plenty over one minute
			if (need > 0) { f.fromBatt = Math.min(need, batt.kw, batt.kwh * 60); need -= f.fromBatt; }
		}
		if (gridUp) { f.toGrid = s; f.fromGrid = need; } else { f.unserved = need; if (s > 0) f.solar -= s; }   // islanded with backup: extra solar is curtailed
		return f;
	}
	function day(opt) {
		var o = opt || {}, dt = 5 / 60, b = o.battCap ? { kwh: o.battCap * 0.5, cap: o.battCap, kw: o.battKw || 5 } : null, pts = [], tot = { solar: 0, load: 0, self: 0, toGrid: 0, fromGrid: 0, toBatt: 0, fromBatt: 0 };
		for (var h = 0; h <= 24 + 1e-9; h += dt) {
			var s = solarKw(h, o.kwp == null ? 5 : o.kwp, o.rise == null ? 6 : o.rise, o.set == null ? 20 : o.set, o.cloud), l = houseKw(h, o.base, o.peaks);
			var f = flows(s, l, b, true, false);
			if (b) b.kwh = Math.min(b.cap, Math.max(0, b.kwh + (f.toBatt - f.fromBatt) * dt));
			pts.push({ h: h, s: s, l: l, f: f, soc: b ? b.kwh / b.cap : null });
			if (h < 24) { tot.solar += s * dt; tot.load += l * dt; tot.self += (f.toHouse + f.toBatt) * dt; tot.toGrid += f.toGrid * dt; tot.fromGrid += f.fromGrid * dt; tot.toBatt += f.toBatt * dt; tot.fromBatt += f.fromBatt * dt; }
		}
		return { pts: pts, tot: tot };
	}

	function fmtA(a) { return a < 10 ? a.toFixed(2) : a < 100 ? a.toFixed(1) : Math.round(a).toLocaleString("en-US"); }
	function fmtW(w) { return w >= 1000 ? (w / 1000).toFixed(w >= 10000 ? 0 : 1) + " kW" : Math.round(w) + " W"; }
	function fmtMA(m) { return m < 1 ? m.toFixed(2) + " mA" : m < 100 ? m.toFixed(1) + " mA" : m < 1000 ? Math.round(m) + " mA" : (m / 1000).toFixed(2) + " A"; }
	function fmtT(s) { if (!isFinite(s)) return "never"; if (s < 0.1) return "instantly (under 0.1 s)"; if (s < 60) return s.toFixed(s < 10 ? 1 : 0) + " s"; if (s < 3600) return (s / 60).toFixed(1) + " min"; return (s / 3600).toFixed(1) + " h"; }

	var M = { REGIONS: REGIONS, APPLIANCES: APPLIANCES, RHO_CU: RHO_CU, TRIP_HEAT: TRIP_HEAT, SKIN: SKIN, FEET: FEET, BODY_IN: BODY_IN, EFFECTS: EFFECTS,
		region: region, wireOf: wireOf, appWatts: appWatts, loadAmps: loadAmps, loopR: loopR, drop: drop, wireTempSteady: wireTempSteady, wireTempStep: wireTempStep, wireVerdict: wireVerdict,
		breakerStep: breakerStep, tripTime: tripTime, stairLight: stairLight, travellerPath: travellerPath, oneSwitch: oneSwitch, shortCircuit: shortCircuit,
		bodyCurrent: bodyCurrent, effect: effect, rcd: rcd, sunShape: sunShape, solarKw: solarKw, houseKw: houseKw, flows: flows, day: day,
		fmtA: fmtA, fmtW: fmtW, fmtMA: fmtMA, fmtT: fmtT, takeLink: takeLink };
	if (typeof module !== "undefined" && module.exports) module.exports = M; else root.MESWire = M;
})(this);
