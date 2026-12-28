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

/* MES Home Wiring Simulator -- mes.fm/home-wiring (UI; maths and rules in lib.js, global MESWire).
 * Six scenes drawn in one SVG (#hw-svg, viewBox 1000 x 560): one light + switch, stairway switches, outlets & overload, short circuit &
 * ground fault, shock protection (GFCI / RCD), solar panels. Everything is clickable in the picture (breakers, switches, appliances) and in the
 * side panel. Region switch: North America 120 V or Europe / UK / Australia 230 V (wire colours, breaker sizes, names).
 * Current is drawn as moving dashes from the hot wire, through the load and back on the neutral (AC really wiggles back and forth
 * 50 / 60 times a second; the dashes show the path, said on the page). Fill window / Full screen come from /main_js/panel-view.js.
 * Settings: localStorage "mes-home-wiring:v1". Links: ?tab=light|stairs|outlets|faults|shock|solar&r=na|eu  */
(function () {
	"use strict";
	var W = window.MESWire, $ = function (id) { return document.getElementById(id); };
	var root = $("hw"); if (!root || !W) return;
	var NS = "http://www.w3.org/2000/svg", KEY = "mes-home-wiring:v1";
	var svg = $("hw-svg"), ctl = $("hw-ctl"), read = $("hw-read"), msgEl = $("hw-msg"), lesson = $("hw-lesson"), chartBox = $("hw-chart");
	function el(tag, attrs, parent, text) {
		var e = document.createElementNS(NS, tag);
		if (attrs) for (var k in attrs) if (attrs[k] != null) e.setAttribute(k, attrs[k]);
		if (text != null) e.textContent = text;
		if (parent) parent.appendChild(e);
		return e;
	}
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function pts(a) { return a.map(function (p) { return p[0] + "," + p[1]; }).join(" "); }
	var store = {}; try { store = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) {}
	function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
	var Q = new URLSearchParams(location.search);
	var TABS = ["light", "stairs", "outlets", "faults", "shock", "solar"];

	var S = {
		r: "na", tab: "light", live: true,
		light: { br: true, sw: false, wrong: false, touch: false },
		stairs: { br: true, s1: true, s2: false, mid: false, mids: false },
		outlets: { br: null, wire: null, len: 12, speed: 10, plug: [] },
		faults: { br: null, wire: null, len: 15, gnd: true, fault: "none", person: false },
		shock: { prot: true, skin: "sweat", feet: "barefoot", touch: false },
		solar: { h: 12, kwp: 6, cloud: 0, batt: 0, use: 1, cut: false, backup: true }
	};
	(function load() {
		for (var k in store) if (S[k] && typeof S[k] === "object" && store[k] && typeof store[k] === "object") { for (var j in store[k]) S[k][j] = store[k][j]; } else if (k in S) S[k] = store[k];
		S.light.touch = false; S.shock.touch = false;
		if (Q.get("r") === "eu" || Q.get("r") === "na") S.r = Q.get("r");
		if (TABS.indexOf(Q.get("tab")) >= 0) S.tab = Q.get("tab");
		if (TABS.indexOf(S.tab) < 0) S.tab = "light";
		if (!Array.isArray(S.outlets.plug)) S.outlets.plug = [];
		// a shared link: ?tab=outlets&s=<base64 of that tab's settings>; only known settings of the right kind are taken over
		var code = Q.get("s"); if (!code) return;
		try { W.takeLink(S[S.tab], JSON.parse(atob(code.replace(/-/g, "+").replace(/_/g, "/")))); } catch (e) {}
	})();
	function R() { return W.region(S.r); }
	function fixRegion() {
		var r = R();
		[S.outlets, S.faults].forEach(function (o) {
			if (r.breakers.indexOf(+o.br) < 0) o.br = r.defBreaker;
			if (!r.wires.some(function (w) { return w.id === o.wire; })) o.wire = r.defWire;
		});
	}
	fixRegion();

	/* ------------------------------------------------------------ drawing helpers ------------------------------------------------------------ */
	var L = {};   // layers
	function clear() { while (svg.firstChild) svg.removeChild(svg.firstChild);
		var defs = el("defs", null, svg);
		var g = el("radialGradient", { id: "hw-glow" }, defs); el("stop", { offset: "0", "stop-color": "#fff6b0", "stop-opacity": "1" }, g); el("stop", { offset: "0.45", "stop-color": "#ffd84a", "stop-opacity": "0.55" }, g); el("stop", { offset: "1", "stop-color": "#ffd84a", "stop-opacity": "0" }, g);
		var m = el("marker", { id: "hw-ah", viewBox: "0 0 10 10", refX: "7", refY: "5", markerWidth: "6", markerHeight: "6", orient: "auto-start-reverse" }, defs); el("path", { d: "M0,0 L10,5 L0,10 z", "class": "hw-ahf" }, m);
		L.bg = el("g", null, svg); L.live = el("g", null, svg); L.wire = el("g", null, svg); L.flow = el("g", null, svg); L.top = el("g", null, svg); L.lab = el("g", null, svg);
	}
	function colOf(kind) { var c = R().col; return kind === "hot" ? c.hot : kind === "neu" ? c.neu : kind === "gnd" ? c.gnd : kind === "trav" ? c.trav : kind; }
	// a wire: outline + insulation colour; live halo when it carries the hot voltage; moving dashes when current flows (amps scales speed)
	function wire(p, kind, o) {
		o = o || {};
		var d = pts(p);
		if (o.live && S.live) el("polyline", { points: d, "class": "hw-halo" }, L.live);
		el("polyline", { points: d, "class": "hw-wout" + (kind === "gnd" ? " hw-gndout" : "") }, L.wire);
		var w = el("polyline", { points: d, "class": "hw-win", stroke: colOf(kind) }, L.wire);
		if (kind === "gnd" && S.r === "eu") { el("polyline", { points: d, "class": "hw-win hw-stripe", stroke: "#f2d21b" }, L.wire); }
		if (o.heat != null) w.setAttribute("stroke", heatCol(o.heat, colOf(kind)));
		if (o.flow) { var f = el("polyline", { points: d, "class": "hw-flow" + (o.fault ? " hw-flowbad" : "") }, L.flow);
			var amps = Math.max(0.05, o.flow); f.style.animationDuration = Math.max(0.12, Math.min(3, 1.6 / Math.sqrt(amps))) + "s"; }
		return w;
	}
	function heatCol(T, base) { if (T < 62) return base; if (T < 90) return "#e08a1e"; if (T < 150) return "#e0531e"; return "#c21b1b"; }
	function text(x, y, s, cls, parent) { return el("text", { x: x, y: y, "class": "hw-t " + (cls || "") }, parent || L.lab, s); }
	function box(x, y, w, h, cls, parent) { return el("rect", { x: x, y: y, width: w, height: h, rx: 6, "class": cls }, parent || L.bg); }
	function click(node, fn, label) { node.classList.add("hw-click"); node.setAttribute("tabindex", "0"); node.setAttribute("role", "button"); if (label) node.setAttribute("aria-label", label);
		node.addEventListener("click", fn); node.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fn(); } }); }
	// the service panel at the left, with one breaker (on / tripped) and its neutral + ground bars
	function panel(x, y, h, on, label, cb, extra) {
		box(x, y, 130, h, "hw-panel");
		text(x + 65, y + 22, R().id === "eu" ? "Consumer unit" : "Breaker panel", "hw-tc hw-b hw-sm");
		var g = el("g", null, L.top); box(x + 35, y + 60, 60, 80, "hw-brk", g);
		var lever = el("rect", { x: x + 55, y: on ? y + 70 : y + 102, width: 20, height: 28, rx: 3, "class": "hw-lever" + (on ? " on" : " off") }, g);
		text(x + 65, y + 156, label || (R().breakers.indexOf(15) >= 0 ? "15 A" : "16 A"), "hw-tc hw-sm", g);
		text(x + 65, y + 172, on ? "ON" : "OFF", "hw-tc hw-xs " + (on ? "hw-ok" : "hw-bad"), g);
		if (cb) click(g, cb, (on ? "Turn off" : "Turn on") + " the breaker");
		box(x + 20, y + h - 92, 90, 14, "hw-bar", L.top); text(x + 65, y + h - 98, "neutral bar", "hw-tc hw-xs");
		box(x + 20, y + h - 46, 90, 14, "hw-bar hw-gbar", L.top); text(x + 65, y + h - 52, R().gnd.toLowerCase() + " bar", "hw-tc hw-xs");
		if (extra) extra(g);
		return { hot: [x + 95, y + 100], neu: [x + 110, y + h - 85], gnd: [x + 110, y + h - 39] };
	}
	function bulb(x, y, on, socketLive) {
		el("line", { x1: x, y1: y - 40, x2: x, y2: y - 14, "class": "hw-cord" }, L.top);
		if (on) el("circle", { cx: x, cy: y + 14, r: 70, fill: "url(#hw-glow)" }, L.bg);
		el("rect", { x: x - 12, y: y - 16, width: 24, height: 16, rx: 3, "class": "hw-socket" + (socketLive ? " live" : "") }, L.top);
		el("circle", { cx: x, cy: y + 14, r: 18, "class": "hw-bulb" + (on ? " on" : "") }, L.top);
		el("path", { d: "M" + (x - 6) + " " + (y + 20) + " l3 -9 l3 6 l3 -6 l3 9", "class": "hw-fil" + (on ? " on" : "") }, L.top);
		if (socketLive && S.live) { text(x + 26, y - 4, "⚡ live", "hw-xs hw-bad hw-b"); }
	}
	function msg(kind, title, html) { msgEl.className = "hw-msg hw-" + (kind || "info"); msgEl.innerHTML = title ? "<b>" + esc(title) + "</b><span>" + html + "</span>" : ""; msgEl.hidden = !title; }
	function readout(rows) { read.innerHTML = rows.map(function (r) { return '<div class="hw-r' + (r[2] ? " hw-r-" + r[2] : "") + '"><span>' + esc(r[0]) + "</span><b>" + r[1] + "</b></div>"; }).join(""); }
	function controls(html) { ctl.innerHTML = html; }
	function seg(name, opts, cur) { return '<div class="hw-seg" role="group" data-k="' + name + '">' + opts.map(function (o) { return '<button type="button" data-v="' + esc(o[0]) + '" aria-pressed="' + (String(o[0]) === String(cur)) + '">' + esc(o[1]) + "</button>"; }).join("") + "</div>"; }
	function check(id, label, on) { return '<label class="hw-check"><input type="checkbox" data-c="' + id + '"' + (on ? " checked" : "") + "> " + label + "</label>"; }
	function btn(id, label, cls) { return '<button type="button" class="tu-btn ' + (cls || "") + '" data-b="' + id + '">' + label + "</button>"; }
	function range(id, label, min, max, step, val, out) { return '<label class="hw-range"><span>' + label + ' <output data-o="' + id + '">' + out + '</output></span><input type="range" data-r="' + id + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + val + '"></label>'; }
	function sel(id, label, opts, cur) { return '<label class="hw-sel"><span>' + label + '</span><select data-s="' + id + '">' + opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(cur) ? " selected" : "") + ">" + esc(o[1]) + "</option>"; }).join("") + "</select></label>"; }
	function setLesson(h) { lesson.innerHTML = h; }

	/* ------------------------------------------------------------ 1. one light + switch ------------------------------------------------------------ */
	function drawLight() {
		var s = S.light, r = R(), st = W.oneSwitch(s.br, s.sw, s.wrong), amps = st.on ? 60 / r.v : 0, lv = st.live;
		clear(); room();
		var p = panel(30, 50, 460, s.br, r.breakers[0] + " A", function () { s.br = !s.br; s.touch = false; render(); });
		// switch box
		box(470, 120, 90, 120, "hw-swbox");
		var sw = el("g", null, L.top); box(492, 140, 46, 80, "hw-rocker" + (s.sw ? " on" : ""), sw);
		el("rect", { x: 498, y: s.sw ? 146 : 182, width: 34, height: 32, rx: 4, "class": "hw-paddle" }, sw);
		text(462, 186, s.sw ? "ON" : "OFF", "hw-tr hw-sm hw-b"); text(515, 112, "Switch", "hw-tc hw-sm");
		click(sw, function () { s.sw = !s.sw; s.touch = false; render(); }, "Flip the switch");
		// fixture
		box(780, 60, 100, 26, "hw-fixture"); text(830, 52, "Light fixture", "hw-tc hw-sm");
		bulb(830, 160, st.on, lv.socket);
		var top = [470, 160], botT = [560, 200];
		if (!s.wrong) {
			wire([p.hot, [300, 150], [300, 160], top], "hot", { live: lv.feed, flow: amps });
			wire([[560, 160], [700, 160], [700, 74], [810, 74], [818, 120]], "hot", { live: lv.swOut, flow: amps });
			wire([[842, 120], [850, 74], [930, 74], [930, p.neu[1]], p.neu], "neu", { flow: amps });
		} else {
			wire([p.hot, [250, 150], [250, 40], [810, 40], [810, 74], [818, 120]], "hot", { live: lv.feed, flow: amps });
			wire([[842, 120], [850, 74], [930, 74], [930, 300], [600, 300], [600, 160], [560, 160]], "neu", { live: lv.lampNeu, flow: amps });
			wire([top, [420, 160], [420, p.neu[1]], p.neu], "neu", { flow: amps });
		}
		wire([p.gnd, [960, p.gnd[1]], [960, 66], [880, 66]], "gnd"); wire([[515, p.gnd[1]], [515, 240]], "gnd");
		text(s.wrong ? 640 : 572, s.wrong ? 290 : 150, s.wrong ? "neutral (now through the switch)" : r.hot.toLowerCase() + " (switched)", "hw-xs");
		text(940, 470, r.gnd.toLowerCase(), "hw-xs hw-tr");
		// hand changing the bulb
		if (s.touch) {
			var shock = lv.socket;
			el("path", { d: "M900 250 q-30 -10 -50 -60 l-8 -20 q-2 -8 6 -8 l12 18 q6 -16 14 -18 q8 0 8 10 l-4 30 q24 20 40 48 z", "class": "hw-hand" + (shock ? " zap" : "") }, L.top);
			if (shock) spark(840, 160, true);
		}
		readout([["Light", st.on ? "On" : "Off", st.on ? "ok" : ""], ["Current in the wires", st.on ? W.fmtA(amps) + " A (a 60 W bulb)" : "0 A"],
			["Bulb socket", lv.socket ? "LIVE" : "dead", lv.socket ? "bad" : "ok"], ["Breaker", s.br ? "On" : "Off"]]);
		controls(btn("sw", s.sw ? "Turn the switch off" : "Turn the switch on", "tu-btn--primary") + btn("br", s.br ? "Turn the breaker off" : "Turn the breaker on") +
			btn("touch", "Change the bulb now") + check("wrong", "Wire the switch on the neutral (the wrong way)", s.wrong) + check("live", "Show which wires are live (red glow)", S.live));
		if (s.touch) {
			if (lv.socket) msg("bad", "Shock!", s.wrong && !s.sw ? "The light is <b>off</b>, but the bulb socket is still at full " + r.v + " V. With the switch on the neutral, switching off only breaks the circuit <i>after</i> the bulb: the hot wire still reaches the socket. Touching its metal while standing on the floor sends current through you. This is why the switch always goes on the <b>hot</b> wire, and why you turn the <b>breaker</b> off before changing a fitting." : "The socket is live because the light is on. Always switch off first, and for anything more than a bulb, turn off the breaker.");
			else msg("ok", "Safe", "The socket is dead: " + (s.br ? "the switch is on the hot wire and it is off, so no voltage reaches the bulb." : "the breaker is off, so nothing in this circuit is live."));
		} else if (s.wrong) msg("warn", "Looks fine, but isn't", "The light still turns on and off normally, so nobody notices. But with the switch off, the red glow shows the hot voltage still sitting at the bulb socket. Press <b>Change the bulb now</b> with the switch off to see why it matters.");
		else msg("info", "How it works", "Current leaves on the <b>" + r.hot.toLowerCase() + "</b> wire (" + r.colName.hot + "), goes through the switch and the bulb, and comes back on the <b>neutral</b> (" + r.colName.neu + "). The switch breaks the hot wire, so when it's off, nothing past it is live. The <b>" + r.gnd.toLowerCase() + "</b> wire (" + r.colName.gnd + ") carries no current; it is there for faults.");
		setLesson("<h3>One light, one switch</h3><p>A light needs a complete loop: out on the " + r.hot.toLowerCase() + " wire, through the bulb, back on the neutral. The switch opens the loop. It must sit on the <b>" + r.hot.toLowerCase() + "</b> side, so that \"off\" means \"no voltage at the bulb\".</p><ul><li>Turn the switch on and off and watch the red glow: it shows where the voltage reaches.</li><li>Tick <i>Wire the switch on the neutral</i>. The light still works, but turn it off and look at the socket.</li><li>Press <i>Change the bulb now</i> in each case.</li></ul>");
	}
	function room() { el("rect", { x: 0, y: 0, width: 1000, height: 560, "class": "hw-scene" }, L.bg); }
	function spark(x, y, big) { var g = el("g", { "class": "hw-spark" + (big ? " big" : "") }, L.top); for (var i = 0; i < 8; i++) { var a = i * Math.PI / 4, r1 = 8, r2 = big ? 30 : 18; el("line", { x1: x + r1 * Math.cos(a), y1: y + r1 * Math.sin(a), x2: x + r2 * Math.cos(a), y2: y + r2 * Math.sin(a) }, g); } }

	/* ------------------------------------------------------------ 2. stairway switches ------------------------------------------------------------ */
	function swSpdt(x, y, up, mirror, label, onClick) {
		// box 90 x 100; common on the outer side, two travellers on the inner side (top y+30, bottom y+70)
		var g = el("g", null, L.top); box(x, y, 90, 100, "hw-swbox", g);
		var cx = mirror ? x + 70 : x + 20, tx = mirror ? x + 20 : x + 70;
		el("circle", { cx: cx, cy: y + 50, r: 5, "class": "hw-term" }, g); el("circle", { cx: tx, cy: y + 30, r: 5, "class": "hw-term" }, g); el("circle", { cx: tx, cy: y + 70, r: 5, "class": "hw-term" }, g);
		el("line", { x1: cx, y1: y + 50, x2: tx, y2: up ? y + 30 : y + 70, "class": "hw-blade" }, g);
		text(x + 45, y - 8, label, "hw-tc hw-sm hw-b", g); text(x + 45, y + 118, up ? "up" : "down", "hw-tc hw-xs", g);
		click(g, onClick, "Flip " + label);
		return { c: [mirror ? x + 90 : x, y + 50], t0: [mirror ? x : x + 90, y + 30], t1: [mirror ? x : x + 90, y + 70] };
	}
	function swMid(x, y, cross, label, onClick) {
		var g = el("g", null, L.top); box(x, y, 90, 100, "hw-swbox", g);
		[[x + 20, y + 30], [x + 20, y + 70], [x + 70, y + 30], [x + 70, y + 70]].forEach(function (p) { el("circle", { cx: p[0], cy: p[1], r: 5, "class": "hw-term" }, g); });
		if (!cross) { el("line", { x1: x + 20, y1: y + 30, x2: x + 70, y2: y + 30, "class": "hw-blade" }, g); el("line", { x1: x + 20, y1: y + 70, x2: x + 70, y2: y + 70, "class": "hw-blade" }, g); }
		else { el("line", { x1: x + 20, y1: y + 30, x2: x + 70, y2: y + 70, "class": "hw-blade" }, g); el("line", { x1: x + 20, y1: y + 70, x2: x + 70, y2: y + 30, "class": "hw-blade" }, g); }
		text(x + 45, y - 8, label, "hw-tc hw-sm hw-b", g); text(x + 45, y + 118, cross ? "crossed" : "straight", "hw-tc hw-xs", g);
		click(g, onClick, "Flip " + label);
		return { l0: [x, y + 30], l1: [x, y + 70], r0: [x + 90, y + 30], r1: [x + 90, y + 70] };
	}
	function drawStairs() {
		var s = S.stairs, r = R(), mids = s.mids ? [s.mid] : [], on = s.br && W.stairLight(s.s1, s.s2, mids), amps = on ? 60 / r.v : 0;
		clear(); room();
		// stairs drawn behind
		var st = el("g", { "class": "hw-stairs" }, L.bg); for (var i = 0; i < 9; i++) el("rect", { x: 250 + i * 58, y: 520 - (i + 1) * 36, width: 58, height: (i + 1) * 36 }, st);
		text(300, 548, "Downstairs", "hw-xs hw-tc"); text(820, 120, "Upstairs", "hw-xs hw-tc");
		var p = panel(30, 50, 470, s.br, r.breakers[0] + " A", function () { s.br = !s.br; render(); });
		var y = 300;
		var A = swSpdt(220, y, s.s1, false, r.id === "eu" ? "Switch 1 (two-way)" : "Switch 1 (3-way)", function () { s.s1 = !s.s1; render(); });
		var B = swSpdt(740, y, s.s2, true, r.id === "eu" ? "Switch 2 (two-way)" : "Switch 2 (3-way)", function () { s.s2 = !s.s2; render(); });
		var path = W.travellerPath(s.s1, mids), sel = s.s2 ? 0 : 1, hot = s.br;
		wire([p.hot, [200, 150], [200, y + 50], A.c], "hot", { live: hot, flow: amps });
		function seg(a, b, idx, hotIdx, flowing) { wire([a, b], "trav", { live: hot && idx === hotIdx, flow: flowing && idx === hotIdx ? amps : 0 }); }
		if (s.mids) {
			var M = swMid(480, y, s.mid, r.id === "eu" ? "Middle (intermediate)" : "Middle (4-way)", function () { s.mid = !s.mid; render(); });
			seg(A.t0, M.l0, 0, path[0], on); seg(A.t1, M.l1, 1, path[0], on); seg(M.r0, B.t0, 0, path[1], on); seg(M.r1, B.t1, 1, path[1], on);
		} else { seg(A.t0, B.t0, 0, path[0], on); seg(A.t1, B.t1, 1, path[0], on); }
		var lampHot = hot && path[path.length - 1] === sel;
		wire([B.c, [880, y + 50], [880, 160], [818, 160], [818, 150]], "hot", { live: lampHot, flow: amps });
		box(780, 106, 100, 24, "hw-fixture"); bulb(830, 170, on, lampHot);
		wire([[842, 150], [842, 160], [950, 160], [950, p.neu[1]], p.neu], "neu", { flow: amps });
		text(605, y + 20, "travellers", "hw-xs hw-tc");
		readout([["Light", on ? "On" : "Off", on ? "ok" : ""], ["Switch 1", s.s1 ? "up" : "down"], ["Switch 2", s.s2 ? "up" : "down"]].concat(s.mids ? [["Middle switch", s.mid ? "crossed" : "straight"]] : []));
		// truth table
		var rows = [], combos = s.mids ? 8 : 4;
		for (var k = 0; k < combos; k++) { var a = !(k & 1), b = !(k & 2), m = !(k & 4), l = W.stairLight(a, b, s.mids ? [m] : []);
			var cur = a === s.s1 && b === s.s2 && (!s.mids || m === s.mid);
			rows.push("<tr" + (cur ? ' class="cur"' : "") + "><td>" + (a ? "up" : "down") + "</td><td>" + (b ? "up" : "down") + "</td>" + (s.mids ? "<td>" + (m ? "crossed" : "straight") + "</td>" : "") + "<td>" + (l ? "💡 on" : "off") + "</td></tr>"); }
		controls(btn("s1", "Flip switch 1 (downstairs)", "tu-btn--primary") + btn("s2", "Flip switch 2 (upstairs)") + (s.mids ? btn("mid", "Flip the middle switch") : "") +
			check("mids", "Add a middle switch (for a third place, like a landing)", s.mids) + check("live", "Show which wires are live (red glow)", S.live) +
			'<table class="hw-tt"><thead><tr><th>Switch 1</th><th>Switch 2</th>' + (s.mids ? "<th>Middle</th>" : "") + "<th>Light</th></tr></thead><tbody>" + rows.join("") + "</tbody></table>");
		if (!s.br) msg("warn", "Breaker off", "Nothing is live. Turn the breaker back on in the panel.");
		else msg("info", on ? "Light on" : "Light off", "The two wires between the switches are called <b>travellers</b>. Each " + (r.id === "eu" ? "two-way" : "3-way") + " switch connects its common terminal to one traveller or the other. The light is on when both switches pick the <b>same</b> traveller, so flipping <i>either</i> one always changes the light." + (s.mids ? " The middle switch swaps the two travellers, which adds one more place that can flip it." : ""));
		setLesson("<h3>Stairway switches</h3><p>Turning a light on downstairs and off upstairs needs two special switches (" + r.sw2 + "es) joined by two <b>traveller</b> wires. No matter where the other switch is, flipping one always changes the light. For a third or fourth place, add a " + r.sw3 + " in the middle: it crosses the travellers over.</p><ul><li>Flip each switch and watch which traveller glows red.</li><li>Find the position where one traveller is live but the light is still off: the voltage stops at the far switch.</li><li>Tick <i>Add a middle switch</i> and check the truth table.</li></ul>");
	}

	/* ------------------------------------------------------------ 3. outlets & overload ------------------------------------------------------------ */
	var OL = { T: 30, st: { heat: 0 }, raf: 0, last: 0 };
	function olLoad() { var r = R(), list = S.outlets.plug.map(function (id) { return W.APPLIANCES.find(function (a) { return a.id === id; }); }).filter(Boolean); return W.loadAmps(list, r.id); }
	function drawOutlets() {
		var s = S.outlets, r = R(), wi = W.wireOf(r.id, s.wire), In = +s.br, ld = olLoad(), I = OL.st.tripped ? 0 : ld.a, dr = W.drop(I, s.len, wi.mm2, r.v);
		clear(); room();
		el("rect", { x: 160, y: 330, width: 820, height: 30, "class": "hw-counter" }, L.bg); el("rect", { x: 160, y: 360, width: 820, height: 180, "class": "hw-cabinet" }, L.bg);
		var p = panel(20, 50, 470, !OL.st.tripped, In + " A", function () { if (OL.st.tripped) resetOl(); }, function (g) {
			var hb = OL.st.heat / W.TRIP_HEAT; box(48, 280, 34, 8, "hw-heatbg", g); el("rect", { x: 48, y: 280, width: Math.max(0.5, 34 * Math.min(1, hb)), height: 8, rx: 3, "class": "hw-heatfg" }, g);
			text(85, 276, "bimetal heat", "hw-tc hw-xs", g); });
		var xs = [320, 490, 660, 830];
		wire([p.hot, [200, 150], [200, 200], [880, 200]], "hot", { live: !OL.st.tripped, flow: I, heat: OL.T });
		wire([p.neu, [190, 435], [190, 230], [880, 230]], "neu", { flow: I, heat: OL.T });
		wire([p.gnd, [180, 481], [180, 258], [880, 258]], "gnd");
		xs.forEach(function (x, i) {
			box(x - 34, 180, 68, 96, "hw-outlet", L.top);
			el("rect", { x: x - 10, y: 198, width: 6, height: 16, rx: 2, "class": "hw-slot" }, L.top); el("rect", { x: x + 4, y: 198, width: 6, height: 16, rx: 2, "class": "hw-slot" }, L.top);
			el("rect", { x: x - 10, y: 236, width: 6, height: 16, rx: 2, "class": "hw-slot" }, L.top); el("rect", { x: x + 4, y: 236, width: 6, height: 16, rx: 2, "class": "hw-slot" }, L.top);
			var id = s.plug[i], a = id && W.APPLIANCES.find(function (q) { return q.id === id; });
			if (a) {
				el("path", { d: "M" + x + " 214 C " + x + " 300, " + (x - 10) + " 300, " + x + " 330", "class": "hw-cord" }, L.top);
				var g = el("g", null, L.top); box(x - 62, 372, 124, 110, "hw-app" + (I > 0 ? " run" : ""), g);
				text(x, 418, a.icon, "hw-tc hw-emoji", g); text(x, 446, a.name, "hw-tc hw-sm hw-b", g); text(x, 466, W.fmtW(W.appWatts(a, r.id)), "hw-tc hw-xs", g);
				click(g, function () { s.plug.splice(i, 1); render(); }, "Unplug the " + a.name);
			} else text(x, 310, "free", "hw-tc hw-xs hw-mut");
		});
		if (W.wireVerdict(OL.T) === "smoke") for (var k = 0; k < 5; k++) el("circle", { cx: 300 + k * 140, cy: 180 - (k % 2) * 16, r: 12 + k % 3 * 4, "class": "hw-smoke" }, L.top);
		text(880, 170, "Last outlet: " + (r.v - dr.v).toFixed(1) + " V", "hw-tr hw-xs");
		var pct = I / In * 100, tt = W.tripTime(ld.a, In, r.mag), left = isFinite(tt) ? Math.max(0, tt - OL.st.heat / Math.max(1e-9, (ld.a / In) * (ld.a / In) - 1)) : Infinity;
		readout([["Plugged in", W.fmtW(ld.w)], ["Current", W.fmtA(I) + " A", pct > 100 ? "bad" : pct > 80 ? "warn" : "ok"],
			["Breaker load", '<span class="hw-bar2"><i style="width:' + Math.min(100, pct).toFixed(0) + '%" class="' + (pct > 100 ? "bad" : pct > 80 ? "warn" : "") + '"></i></span> ' + pct.toFixed(0) + "% of " + In + " A"],
			["Breaker trips in", OL.st.tripped ? "TRIPPED" : W.fmtT(left), OL.st.tripped ? "bad" : isFinite(left) ? "warn" : ""],
			["Wire temperature", OL.T.toFixed(0) + " °C", { ok: "ok", warm: "warn", hot: "bad", smoke: "bad" }[W.wireVerdict(OL.T)]],
			["Voltage drop", dr.v.toFixed(1) + " V (" + dr.pct.toFixed(1) + "%)", dr.pct > 5 ? "warn" : ""]]);
		var appBtns = W.APPLIANCES.map(function (a) { return '<button type="button" class="hw-appbtn" data-plug="' + a.id + '">' + a.icon + " " + esc(a.name) + " <small>" + W.fmtW(W.appWatts(a, r.id)) + "</small></button>"; }).join("");
		controls('<div class="hw-sub">Plug in (click an appliance in the picture to unplug it):</div><div class="hw-apps">' + appBtns + "</div>" +
			sel("br", "Breaker", r.breakers.map(function (b) { return [b, b + " A"]; }), In) + sel("wire", "Wire size", r.wires.map(function (w) { return [w.id, w.name + " (good for " + w.amp + " A)"]; }), wi.id) +
			range("len", "Cable length to the last outlet", 3, 40, 1, s.len, s.len + " m") +
			'<div class="hw-sub">Time speed:</div>' + seg("speed", [[1, "Real time"], [10, "10×"], [60, "60×"]], s.speed) +
			btn("unplug", "Unplug everything") + (OL.st.tripped ? btn("reset", "Reset the breaker", "tu-btn--primary") : ""));
		var big = In > wi.amp;
		if (OL.st.tripped) msg(OL.st.why === "magnetic" ? "bad" : "warn", "The breaker tripped", (OL.st.why === "magnetic" ? "A huge current tripped it instantly. " : "The bimetal strip inside heated up and tripped it. ") + "Unplug something, then press <b>Reset the breaker</b> (or click its lever). A breaker that trips is doing its job: it stops the wires from overheating.");
		else if (big) msg("bad", "Breaker too big for the wire", "A " + In + " A breaker on " + wi.name + " wire (good for " + wi.amp + " A) lets the wire get dangerously hot <i>before</i> the breaker trips. The breaker protects the <b>wire</b>, so it must match the wire size.");
		else if (pct > 100) msg("warn", "Overloaded", "The circuit asks for " + W.fmtA(ld.a) + " A from a " + In + " A breaker. It won't trip at once: the bimetal heats up first. Watch the heat bar.");
		else if (ld.w) msg("ok", "Within the limit", "Everything on one circuit adds up. Space heaters, kettles and hair dryers are the big ones; two of them together are often too much for one " + In + " A circuit.");
		else msg("info", "Plug things in", "Outlets on one circuit share one breaker and one cable. Add appliances and watch the current add up.");
		setLesson("<h3>Outlets &amp; overload</h3><p>All the outlets on a circuit share one cable and one breaker, so their currents add up (amps = watts ÷ " + r.v + " V). The breaker is there to protect the <b>wire</b>: a small overload trips it after a while (a bimetal strip heats and bends), a huge one trips it at once (a magnet).</p><ul><li>Plug in a kettle and a space heater together and watch the breaker heat up.</li><li>Pick a breaker bigger than the wire is rated for and see the wire overheat.</li><li>Make the cable long and thin and watch the voltage at the last outlet drop.</li></ul>");
		olTick();
	}
	function resetOl() { OL.st = { heat: OL.st.heat * 0.5 }; render(); }
	function olTick() {
		if (OL.raf) return;
		var need = olLoad().a > 0 || OL.st.heat > 0.01 || OL.T > 30.3;
		if (!need || S.tab !== "outlets") return;
		OL.last = performance.now();
		OL.raf = setTimeout(function step() {
			OL.raf = 0; if (S.tab !== "outlets") return;
			var now = performance.now(), dt = Math.min(0.5, (now - OL.last) / 1000) * S.outlets.speed; OL.last = now;
			var r = R(), wi = W.wireOf(r.id, S.outlets.wire), In = +S.outlets.br, I = OL.st.tripped ? 0 : olLoad().a, was = OL.st.tripped;
			OL.st = W.breakerStep(OL.st, I, In, dt, r.mag); OL.T = W.wireTempStep(OL.T, I, wi.amp, dt, 90);
			if (!was && OL.st.tripped) render(); else drawOutletsQuiet();
		}, 250);
	}
	var quiet = false;
	function drawOutletsQuiet() { quiet = true; drawOutlets(); quiet = false; }

	/* ------------------------------------------------------------ 4. short circuit & ground fault ------------------------------------------------------------ */
	var FT = { tripped: false, timer: 0 };
	function drawFaults() {
		var s = S.faults, r = R(), wi = W.wireOf(r.id, s.wire), In = +s.br, gndMm2 = r.id === "eu" && wi.mm2 <= 1.5 ? 1.0 : r.id === "eu" && wi.mm2 <= 2.5 ? 1.5 : wi.mm2;
		var f = s.fault === "none" ? null : W.shortCircuit(r.id, s.len, wi.mm2, In, s.fault, s.gnd, gndMm2), runA = 600 / r.v;
		var tripped = FT.tripped, on = !tripped;
		clear(); room();
		var p = panel(20, 50, 470, on, In + " A", function () { if (FT.tripped) { FT.tripped = false; s.fault = "none"; render(); } });
		// metal-cased appliance: a washing machine
		var g = el("g", null, L.bg); box(700, 230, 200, 230, "hw-case" + (f && f.caseV > 1 && on && s.fault === "hc" ? " live" : ""), g);
		el("circle", { cx: 800, cy: 350, r: 62, "class": "hw-door" }, g); el("circle", { cx: 800, cy: 350, r: 44, "class": "hw-door2" }, g); box(716, 244, 168, 26, "hw-dial", g);
		text(800, 222, "Washing machine (metal case)", "hw-tc hw-sm");
		var flowN = on && s.fault === "none" ? runA : 0, flowFault = on && f ? f.I : 0;
		wire([p.hot, [300, 150], [300, 290], [700, 290]], "hot", { live: on, flow: flowN || flowFault, fault: !!flowFault });
		wire([p.neu, [320, 435], [320, 330], [700, 330]], "neu", { flow: flowN || (s.fault === "hn" ? flowFault : 0), fault: s.fault === "hn" && !!flowFault });
		if (s.gnd) wire([p.gnd, [340, 481], [340, 370], [700, 370]], "gnd", { flow: s.fault === "hc" ? flowFault : 0, fault: s.fault === "hc" && !!flowFault });
		else { wire([p.gnd, [340, 481], [340, 370], [520, 370]], "gnd"); text(560, 376, "✂ broken", "hw-xs hw-bad hw-b"); }
		if (f && on) spark(s.fault === "hn" ? 640 : 700, s.fault === "hn" ? 310 : 300, true);
		if (f && tripped) text(650, 300, "tripped", "hw-xs hw-tc hw-mut");
		text(520, 282, r.hot.toLowerCase(), "hw-xs"); text(520, 322, "neutral", "hw-xs"); text(380, 362, r.gnd.toLowerCase(), "hw-xs");
		// a person touching the case
		if (s.person) person(930, 330, f && s.fault === "hc" && on && f.caseV > 1);
		var body = f && s.fault === "hc" && on && s.person ? W.bodyCurrent(f.caseV, "sweat", "barefoot") : null;
		var rows = [["Normal running current", W.fmtA(runA) + " A"]];
		if (f) {
			rows.push(["Fault current", f.I ? W.fmtA(f.I) + " A" : "none (no path)", f.I ? "bad" : "warn"]);
			rows.push(["Instant-trip level", (r.mag * In) + " A (" + r.mag + "× " + In + " A)"]);
			rows.push(["Breaker", f.trips ? "trips " + W.fmtT(f.t) : f.I ? "trips in " + W.fmtT(f.t) : "does not trip", f.trips ? "ok" : "bad"]);
			if (s.fault === "hc") rows.push(["Metal case voltage", (tripped ? 0 : f.caseV).toFixed(0) + " V", !tripped && f.caseV > 50 ? "bad" : "ok"]);
			if (body) rows.push(["Through the person", W.fmtMA(body.mA), body.mA > 10 ? "bad" : "warn"]);
		}
		readout(rows);
		controls(seg("fault", [["none", "Normal"], ["hn", R().hot + " touches neutral"], ["hc", R().hot + " touches the metal case"]], s.fault) +
			check("gnd", "The " + r.gnd.toLowerCase() + " wire is connected", s.gnd) + check("person", "Someone touches the machine", s.person) +
			sel("br", "Breaker", r.breakers.map(function (b) { return [b, b + " A"]; }), In) + sel("wire", "Wire size", r.wires.map(function (w) { return [w.id, w.name]; }), wi.id) +
			range("len", "Cable length", 3, 80, 1, s.len, s.len + " m") + (tripped ? btn("reset", "Fix the fault and reset the breaker", "tu-btn--primary") : ""));
		if (!f) msg("info", "Normal", "The machine draws about " + W.fmtA(runA) + " A: out on the " + r.hot.toLowerCase() + ", back on the neutral. The " + r.gnd.toLowerCase() + " wire carries nothing. Pick a fault above.");
		else if (s.fault === "hn") msg(tripped ? "ok" : "bad", tripped ? "Short circuit: breaker tripped" : "Short circuit!", "With almost no resistance in the way, about <b>" + W.fmtA(f.I) + " A</b> rushes through: far more than the " + In + " A rating. " + (f.trips ? "That is above the instant-trip level, so the breaker's magnet trips it in a few thousandths of a second." : "That is <b>below</b> the instant-trip level (long thin cable), so it takes " + W.fmtT(f.t) + " to trip: the cable could get very hot first. That's why electricians check the loop resistance."));
		else if (!s.gnd) msg("bad", "The case is live and nothing trips", "With the " + r.gnd.toLowerCase() + " wire broken, the " + r.hot.toLowerCase() + " wire touching the case has nowhere to send current, so the breaker sees nothing wrong. The metal case now sits at <b>" + r.v + " V</b>, waiting for someone to touch it." + (body ? " The person carries " + W.fmtMA(body.mA) + ": " + W.effect(body.mA).text + " A " + r.rcdName + " would catch this (see the Shock protection tab)." : " Tick <i>Someone touches the machine</i>."));
		else msg(tripped ? "ok" : "bad", tripped ? "Ground fault cleared" : "Ground fault", "The " + r.gnd.toLowerCase() + " wire gives the fault a low-resistance way home, so about <b>" + W.fmtA(f.I) + " A</b> flows and the breaker " + (f.trips ? "trips instantly" : "trips in " + W.fmtT(f.t)) + ". While it flows the case rises to about " + f.caseV.toFixed(0) + " V for that instant; then it is dead. This is what the " + r.gnd.toLowerCase() + " wire is for.");
		if (f && on && f.trips && !FT.timer) FT.timer = setTimeout(function () { FT.timer = 0; if (S.faults.fault !== "none") { FT.tripped = true; render(); } }, 650);
		setLesson("<h3>Short circuits and ground faults</h3><p>A <b>short circuit</b> is the " + r.hot.toLowerCase() + " touching the neutral: a huge current, tripped instantly by the breaker's magnet. A <b>ground fault</b> is the " + r.hot.toLowerCase() + " touching metal that people can touch. The " + r.gnd.toLowerCase() + " wire turns that into a big current too, so the breaker trips and the metal goes dead.</p><ul><li>Make each fault and watch the breaker.</li><li>Untick the " + r.gnd.toLowerCase() + " wire, make the case fault, then let someone touch the machine.</li><li>Pick a big breaker, thin wire and an 80 m cable: the short no longer trips instantly.</li></ul>");
	}
	function person(x, y, zap, dir) { dir = dir || -1;
		var g = el("g", { "class": "hw-person" + (zap ? " zap" : "") }, L.top);
		el("circle", { cx: x, cy: y - 90, r: 18 }, g); el("path", { d: "M" + x + " " + (y - 70) + " L" + x + " " + (y + 30) + " M" + x + " " + (y - 50) + " L" + (x + 34 * dir) + " " + (y - 20) + " M" + x + " " + (y + 30) + " L" + (x - 18) + " " + (y + 128) + " M" + x + " " + (y + 30) + " L" + (x + 18) + " " + (y + 128) }, g);
		if (zap) { spark(x + 34 * dir, y - 20, false); el("polyline", { points: pts([[x + 34 * dir, y - 20], [x, y - 50], [x, y + 30], [x - 18, y + 128]]), "class": "hw-bodyflow" }, L.flow); }
	}

	/* ------------------------------------------------------------ 5. shock protection ------------------------------------------------------------ */
	var SH = { tripped: false, timer: 0 };
	function drawShock() {
		var s = S.shock, r = R(), on = !SH.tripped, runA = (r.id === "eu" ? 1800 : 1200) / r.v;
		var b = W.bodyCurrent(r.v, s.skin, s.feet), leak = s.touch && on ? b.mA : 0, rc = W.rcd(b.mA, r.rcd), willTrip = s.prot && rc.trips;
		clear(); room();
		// bathroom: tiles, sink, mirror
		var bg = el("g", { "class": "hw-tiles" }, L.bg); for (var i = 0; i < 10; i++) el("line", { x1: 0, y1: 40 + i * 50, x2: 1000, y2: 40 + i * 50 }, bg);
		el("rect", { x: 0, y: 470, width: 1000, height: 90, "class": "hw-floor" + (s.feet === "wetfloor" ? " wet" : "") }, L.bg);
		el("rect", { x: 520, y: 300, width: 300, height: 170, "class": "hw-cabinet" }, L.bg); el("rect", { x: 510, y: 288, width: 320, height: 16, "class": "hw-counter" }, L.bg);
		box(640, 270, 140, 24, "hw-sink"); box(640, 80, 140, 150, "hw-mirror");
		if (s.feet === "wetfloor") el("ellipse", { cx: 400, cy: 512, rx: 110, ry: 13, "class": "hw-puddle" }, L.bg);
		// outlet (GFCI / RCD) on the wall
		var ox = 150, oy = 200; box(ox - 40, oy - 60, 80, 120, "hw-outlet" + (s.prot ? " gfci" : ""), L.top);
		if (s.prot) { var tb = el("g", null, L.top); box(ox - 27, oy - 34, 54, 22, "hw-tbtn", tb); text(ox, oy - 18, "TEST", "hw-tc hw-xxs hw-b", tb); click(tb, function () { SH.tripped = true; s.touch = false; render(); msg("ok", "TEST pressed", "The test button makes a small leak on purpose. The " + r.rcdName + " tripped, so it works. Press it once a month, then RESET."); }, "Press TEST");
			var rb = el("g", null, L.top); box(ox - 27, oy - 6, 54, 22, "hw-rbtn", rb); text(ox, oy + 10, "RESET", "hw-tc hw-xxs hw-b", rb); click(rb, function () { SH.tripped = false; s.touch = false; render(); }, "Press RESET"); }
		else { el("rect", { x: ox - 10, y: oy - 28, width: 6, height: 16, rx: 2, "class": "hw-slot" }, L.top); el("rect", { x: ox + 4, y: oy - 28, width: 6, height: 16, rx: 2, "class": "hw-slot" }, L.top); }
		text(ox, oy - 70, s.prot ? (r.id === "eu" ? "Socket on an RCD" : "GFCI outlet") : "Plain outlet", "hw-tc hw-sm hw-b");
		text(ox, oy + 40, SH.tripped ? "power off" : "", "hw-tc hw-xs hw-bad");
		// hair dryer lying on the counter, its worn cord hanging down
		el("path", { d: "M540 248 h56 a20 20 0 0 1 0 40 h-56 z M548 288 l-6 0", "class": "hw-dryer" + (on && !s.touch ? " run" : "") }, L.top);
		var Ih = on ? runA + leak / 1000 : 0, In_ = on ? runA : 0;
		wire([[ox - 10, oy + 60], [ox - 10, 400], [430, 400], [430, 330], [540, 278]], "hot", { live: on, flow: Ih });
		wire([[ox + 10, oy + 60], [ox + 10, 420], [448, 420], [448, 336], [540, 284]], "neu", { flow: In_ });
		el("circle", { cx: 430, cy: 360, r: 11, "class": "hw-damage" }, L.top); text(470, 372, "worn insulation", "hw-xs hw-bad");
		// clamp meters on the hot and the neutral
		el("circle", { cx: 250, cy: 400, r: 15, "class": "hw-meterc" }, L.top); el("circle", { cx: 300, cy: 420, r: 15, "class": "hw-meterc" }, L.top);
		box(212, 300, 168, 62, "hw-mbox", L.top); text(222, 322, "Clamp meters", "hw-xs hw-b"); text(222, 340, "hot " + Ih.toFixed(3) + " A", "hw-xs"); text(222, 356, "neutral " + In_.toFixed(3) + " A", "hw-xs");
		el("line", { x1: 250, y1: 362, x2: 250, y2: 385, "class": "hw-mlead" }, L.top); el("line", { x1: 300, y1: 362, x2: 300, y2: 405, "class": "hw-mlead" }, L.top);
		person(396, 380, s.touch && on && leak > 0.5, 1);
		var eff = W.effect(b.mA);
		readout([["Hair dryer current", W.fmtA(runA) + " A"], ["Through the person", s.touch ? (on || SH.why === "touch" ? W.fmtMA(b.mA) : "0") : "not touching", s.touch && b.mA > 10 ? "bad" : s.touch && b.mA > 1 ? "warn" : ""],
			["Body resistance", (b.R / 1000).toFixed(b.R < 10000 ? 1 : 0) + " kΩ"], ["Hot minus neutral", s.touch ? W.fmtMA(b.mA) : "0 mA"], [r.rcdName + " trips at", s.prot ? "about " + r.rcd + " mA, in ~" + rc.ms + " ms" : "no protection", s.prot ? "ok" : "warn"]]);
		var scale = '<div class="hw-scale">' + W.EFFECTS.map(function (e, i) { var lo = i ? W.EFFECTS[i - 1][0] : 0; return '<div class="hw-sc' + (s.touch && eff.level === i ? " cur" : "") + ' lv' + i + '"><b>' + (isFinite(e[0]) ? (lo ? lo + "–" : "under ") + e[0] + " mA" : "over " + lo + " mA") + "</b><span>" + esc(e[2]) + "</span></div>"; }).join("") + "</div>";
		controls(btn("touch", s.touch ? "Let go" : "Touch the worn cord", "tu-btn--primary") + check("prot", "Protected by a " + r.rcdName + " (" + r.rcd + " mA)", s.prot) +
			sel("skin", "Hands", [["dry", "Dry"], ["sweat", "Damp / sweaty"], ["wet", "Wet"]], s.skin) + sel("feet", "Feet", [["shoes", "Rubber shoes, dry floor"], ["barefoot", "Barefoot, dry floor"], ["wetfloor", "Barefoot, wet floor"]], s.feet) + scale);
		if (!s.touch) msg(SH.tripped ? "ok" : "info", SH.tripped ? r.rcdName + " tripped" : "Ready", SH.tripped ? "Power is off at this outlet. Press RESET on it." : "The hair dryer is running. Its cord's insulation is worn through near the plug. Choose the hands and feet, then touch it.");
		else if (!on) msg("ok", "Saved by the " + r.rcdName, "It noticed " + W.fmtMA(b.mA) + " leaving on the hot wire and not coming back on the neutral, and cut the power in about " + rc.ms + " ms: far too short to hurt the heart. The person felt a jolt and nothing more.");
		else if (willTrip) { msg("warn", "Current through the body...", W.fmtMA(b.mA) + " is flowing through the person to the floor."); if (!SH.timer) SH.timer = setTimeout(function () { SH.timer = 0; if (S.shock.touch) { SH.tripped = true; render(); } }, 700); }
		else msg(b.mA > 30 ? "bad" : b.mA > 5 ? "warn" : "info", s.prot ? "Too small to trip it" : "No protection", W.fmtMA(b.mA) + " through the body: " + eff.text + (s.prot ? " That is under the " + r.rcdName + "'s trip level, so it stays on." : " With a plain outlet nothing switches it off; the breaker only sees a few milliamps extra, far too little to trip. Tick the " + r.rcdName + "."));
		setLesson("<h3>Shock protection: " + (r.id === "eu" ? "RCD" : "GFCI") + "</h3><p>A breaker only trips on big currents, many amps. A shock through a person is milliamps, so a breaker never notices it. A <b>" + r.rcdName + "</b> compares the current going out on the hot wire with the current coming back on the neutral. If some goes missing, it must be flowing somewhere else (maybe through a person), so it cuts the power in a few hundredths of a second.</p><ul><li>Try dry hands with rubber shoes, then wet hands on a wet floor: skin and floor make a huge difference.</li><li>Watch the two clamp meters: the difference is what the " + r.rcdName + " looks at.</li><li>Press TEST on the outlet: it makes a small leak on purpose.</li></ul>");
	}
	function meter(x, y, label, amps) { var g = el("g", { "class": "hw-meter" }, L.top); el("circle", { cx: x, cy: y, r: 16 }, g); text(x, y - 22, label + " " + amps.toFixed(3) + " A", "hw-tc hw-xxs hw-b", g); }

	/* ------------------------------------------------------------ 6. solar ------------------------------------------------------------ */
	var SO = { day: null, key: "", play: 0 };
	function solarDay() { var s = S.solar, k = [s.kwp, s.cloud, s.batt, s.use].join("|"); if (k !== SO.key) { SO.key = k; SO.day = W.day({ kwp: s.kwp, cloud: s.cloud, battCap: s.batt, battKw: 5, peaks: s.use, base: 0.35 * s.use }); } return SO.day; }
	function drawSolar() {
		var s = S.solar, d = solarDay(), idx = Math.round(s.h * 12), pt = d.pts[Math.min(d.pts.length - 1, idx)];
		var b = s.batt ? { kwh: pt.soc * s.batt, cap: s.batt, kw: 5 } : null, f = W.flows(pt.s, pt.l, b, !s.cut, s.backup);
		var sun = W.sunShape(s.h, 6, 20), day = sun > 0;
		clear();
		el("rect", { x: 0, y: 0, width: 1000, height: 560, "class": "hw-sky", style: "fill:" + skyCol(s.h) }, L.bg);
		if (day) { var ang = Math.PI * (s.h - 6) / 14; el("circle", { cx: 500 - 420 * Math.cos(ang), cy: 300 - 230 * Math.sin(ang), r: 26, "class": "hw-sun" }, L.bg); }
		if (s.cloud > 0) for (var c = 0; c < 3; c++) el("ellipse", { cx: 260 + c * 230, cy: 70 + c % 2 * 24, rx: 70, ry: 24, "class": "hw-cloud", style: "opacity:" + (0.3 + s.cloud * 0.7) }, L.bg);
		el("rect", { x: 0, y: 470, width: 1000, height: 90, "class": "hw-grass" }, L.bg);
		// house
		el("polygon", { points: "180,250 440,110 700,250", "class": "hw-roof" }, L.bg); el("rect", { x: 200, y: 250, width: 480, height: 220, "class": "hw-wall" }, L.bg);
		for (var j = 0; j < 6; j++) for (var k = 0; k < 2; k++) el("polygon", { points: pts([[282 + j * 46 - k * 18, 220 - k * 22], [318 + j * 46 - k * 18, 220 - k * 22], [336 + j * 46 - k * 18 - 18 + 18, 198 - k * 22], [300 + j * 46 - k * 18, 198 - k * 22]]), "class": "hw-pvcell" + (f.solar > 0.05 ? " on" : "") }, L.top);
		var lightsOn = f.unserved < 0.01 && pt.l > 0;
		el("rect", { x: 214, y: 258, width: 60, height: 40, "class": "hw-window" + (lightsOn && !day ? " lit" : "") }, L.top); el("rect", { x: 606, y: 258, width: 60, height: 40, "class": "hw-window" + (lightsOn && !day ? " lit" : "") }, L.top);
		// boxes: inverter, battery, meter, grid pole
		var inv = [400, 330], bat = [400, 420], mtr = [620, 330], home = [300, 420];
		box(inv[0] - 45, inv[1] - 30, 90, 60, "hw-dev" + (f.inverterOff ? " off" : "")); text(inv[0], inv[1] - 4, "Inverter", "hw-tc hw-sm hw-b"); text(inv[0], inv[1] + 16, f.inverterOff ? "OFF" : "DC → AC", "hw-tc hw-xs " + (f.inverterOff ? "hw-bad" : ""));
		if (s.batt) { box(bat[0] - 45, bat[1] - 30, 90, 60, "hw-dev"); text(bat[0], bat[1] - 4, "Battery", "hw-tc hw-sm hw-b"); text(bat[0], bat[1] + 16, Math.round(pt.soc * 100) + "% of " + s.batt + " kWh", "hw-tc hw-xs");
			el("rect", { x: bat[0] - 40, y: bat[1] + 22, width: 80 * pt.soc, height: 5, "class": "hw-soc" }, L.top); }
		box(home[0] - 55, home[1] - 30, 110, 60, "hw-dev"); text(home[0], home[1] - 4, "House uses", "hw-tc hw-sm hw-b"); text(home[0], home[1] + 16, pt.l.toFixed(2) + " kW", "hw-tc hw-xs");
		box(mtr[0] - 45, mtr[1] - 30, 90, 60, "hw-dev"); text(mtr[0], mtr[1] - 4, "Meter", "hw-tc hw-sm hw-b"); text(mtr[0], mtr[1] + 16, f.toGrid > 0.01 ? "exporting" : f.fromGrid > 0.01 ? "importing" : "—", "hw-tc hw-xs");
		el("rect", { x: 880, y: 140, width: 12, height: 330, "class": "hw-pole" }, L.bg); el("rect", { x: 846, y: 156, width: 80, height: 8, "class": "hw-pole" }, L.bg);
		text(886, 128, s.cut ? "Grid: POWER CUT" : "Grid", "hw-tc hw-sm hw-b " + (s.cut ? "hw-bad" : ""));
		flowLine([[420, 236], [420, 300]], f.solar, "PV " + f.solar.toFixed(2) + " kW");
		flowLine([[355, 340], [330, 340], [330, 390]], f.toHouse + f.fromBatt + f.fromGrid, null);
		if (s.batt) { flowLine([[400, 360], [400, 390]], f.toBatt, f.toBatt > 0.01 ? "charge " + f.toBatt.toFixed(2) : null); flowLine([[380, 390], [380, 360]], f.fromBatt, f.fromBatt > 0.01 ? "use " + f.fromBatt.toFixed(2) : null); }
		flowLine([[445, 320], [575, 320]], f.toGrid, f.toGrid > 0.01 ? "export " + f.toGrid.toFixed(2) + " kW" : null);
		flowLine([[575, 345], [445, 345]], f.fromGrid, f.fromGrid > 0.01 ? "import " + f.fromGrid.toFixed(2) + " kW" : null);
		el("polyline", { points: pts([[665, 330], [886, 330], [886, 170]]), "class": "hw-gridline" + (s.cut ? " cut" : "") }, L.wire);
		text(500, 30, clock(s.h), "hw-tc hw-b hw-clock");
		readout([["Time", clock(s.h)], ["Solar output", f.solar.toFixed(2) + " kW", f.solar > 0.05 ? "ok" : ""], ["House uses", pt.l.toFixed(2) + " kW"],
			["From the grid", f.fromGrid.toFixed(2) + " kW"], ["To the grid", f.toGrid.toFixed(2) + " kW", f.toGrid > 0.01 ? "ok" : ""]].concat(s.batt ? [["Battery", Math.round(pt.soc * 100) + "%"]] : []).concat(f.unserved > 0.01 ? [["Not powered", f.unserved.toFixed(2) + " kW", "bad"]] : []));
		controls(range("h", "Time of day", 0, 24, 0.25, s.h, clock(s.h)) + btn("play", SO.play ? "⏸ Pause the day" : "▶ Play the day", "tu-btn--primary") +
			range("kwp", "Panels", 1, 15, 0.5, s.kwp, s.kwp + " kW") + range("cloud", "Clouds", 0, 0.9, 0.1, s.cloud, Math.round(s.cloud * 100) + "%") + range("use", "How much the house uses", 0.4, 2.5, 0.1, s.use, "×" + s.use.toFixed(1)) +
			sel("batt", "Home battery", [[0, "None"], [5, "5 kWh"], [10, "10 kWh"], [13.5, "13.5 kWh"]], s.batt) + check("cut", "Power cut on the street", s.cut) + (s.batt ? check("backup", "Battery has a backup switch (gateway)", s.backup) : ""));
		var t = d.tot;
		chart(d, s.h);
		chartBox.querySelector(".hw-tot").innerHTML = "<span>Made today <b>" + t.solar.toFixed(1) + " kWh</b></span><span>Used by the house <b>" + t.load.toFixed(1) + " kWh</b></span><span>Used straight from the sun" + (s.batt ? " or battery" : "") + " <b>" + Math.min(t.load, t.self - t.toBatt + t.fromBatt).toFixed(1) + " kWh</b></span><span>Sent to the grid <b>" + t.toGrid.toFixed(1) + " kWh</b></span><span>Bought from the grid <b>" + t.fromGrid.toFixed(1) + " kWh</b></span>";
		if (f.inverterOff) msg("bad", "Power cut: the panels switch off too", "Even in full sun, a normal solar system shuts down when the grid goes down. This is called <b>anti-islanding</b>: it stops your panels from sending power back up the street wires while line workers think they are dead. To keep your lights on in a power cut you need a battery with a <b>backup switch</b> (gateway) that disconnects the house from the street first.");
		else if (s.cut) msg("ok", "Running on its own", "The backup switch has disconnected the house from the street, so the inverter can run safely from the battery and panels. Spare solar has nowhere to go, so the inverter turns it down." + (f.unserved > 0.01 ? " The battery can't cover everything right now." : ""));
		else if (f.toGrid > 0.01) msg("ok", "Making more than you use", "The extra goes " + (s.batt && f.toBatt > 0 ? "into the battery first, then " : "") + "out through the meter to the street, where the neighbours use it. Many places pay you something for it.");
		else if (f.fromGrid > 0.01) msg("info", "Buying from the grid", day ? "The house uses more than the panels make right now; the grid covers the rest." : "No sun, so the house runs on " + (s.batt && f.fromBatt > 0 ? "the battery and " : "") + "the grid.");
		else msg("info", "Balanced", "Everything the house needs comes from the panels" + (s.batt ? " and the battery" : "") + ".");
		setLesson("<h3>Solar panels</h3><p>Panels make direct current (DC). The <b>inverter</b> turns it into the same AC the house uses. Power goes to whatever is switched on in the house first; any extra " + (s.batt ? "charges the battery, then " : "") + "flows out through the meter to the grid. At night or under cloud, the grid (or a battery) fills the gap.</p><ul><li>Press <i>Play the day</i> and watch the flows change from morning to night.</li><li>Add a battery and see how much less you buy in the evening.</li><li>Tick <i>Power cut</i> at noon, with and without a battery backup switch.</li></ul>");
	}
	function clock(h) { var hh = Math.floor(h) % 24, mm = Math.round((h - Math.floor(h)) * 60); if (mm === 60) { hh = (hh + 1) % 24; mm = 0; } var ap = hh < 12 ? "am" : "pm", h12 = hh % 12 || 12; return h12 + ":" + (mm < 10 ? "0" : "") + mm + " " + ap; }
	function skyCol(h) { var s = W.sunShape(h, 6, 20); if (s <= 0) { var tw = Math.max(0, 1 - Math.min(Math.abs(h - 6), Math.abs(h - 20)) / 1.2); return tw > 0 ? mix("#1b2140", "#e8916a", tw * 0.6) : "#1b2140"; } return mix("#f2b48a", "#9fd0f5", Math.min(1, s * 2.2)); }
	function mix(a, b, t) { var A = parseInt(a.slice(1), 16), B = parseInt(b.slice(1), 16), r = Math.round(((A >> 16) & 255) * (1 - t) + ((B >> 16) & 255) * t), g = Math.round(((A >> 8) & 255) * (1 - t) + ((B >> 8) & 255) * t), bl = Math.round((A & 255) * (1 - t) + (B & 255) * t); return "rgb(" + r + "," + g + "," + bl + ")"; }
	function flowLine(p, kw, label) {
		var on = kw > 0.01; el("polyline", { points: pts(p), "class": "hw-pline" + (on ? " on" : "") }, L.wire);
		if (on) { var f = el("polyline", { points: pts(p), "class": "hw-pflow", "marker-end": "url(#hw-ah)" }, L.flow); f.style.animationDuration = Math.max(0.25, 1.8 / Math.sqrt(kw)) + "s"; }
		if (label && on) { var m = p[Math.floor(p.length / 2)], a = p[0]; text((a[0] + m[0]) / 2 + (a[0] === m[0] ? 8 : 0), (a[1] + m[1]) / 2 - 8, label, "hw-xs hw-b" + (a[0] === m[0] ? "" : " hw-tc")); }
	}
	function chart(d, h) {
		var c = chartBox.querySelector("svg"); while (c.firstChild) c.removeChild(c.firstChild);
		var w = 1000, H = 220, pad = 56, mx = 0; d.pts.forEach(function (p) { mx = Math.max(mx, p.s, p.l); }); mx = Math.max(1, Math.ceil(mx));
		function X(hh) { return pad + (w - pad - 10) * hh / 24; } function Y(v) { return H - 24 - (H - 40) * v / mx; }
		for (var v = 0; v <= mx; v++) { el("line", { x1: pad, y1: Y(v), x2: w - 10, y2: Y(v), "class": "hw-grid" }, c); el("text", { x: pad - 6, y: Y(v) + 4, "class": "hw-t hw-xs hw-tr" }, c, v + " kW"); }
		for (var hh = 0; hh <= 24; hh += 3) el("text", { x: X(hh), y: H - 6, "class": "hw-t hw-xs hw-tc" }, c, hh === 24 ? "" : clock(hh).replace(":00", ""));
		var sp = d.pts.map(function (p) { return [X(p.h), Y(p.s)]; });
		el("polygon", { points: pts([[X(0), Y(0)]].concat(sp).concat([[X(24), Y(0)]])), "class": "hw-carea" }, c);
		el("polyline", { points: pts(d.pts.map(function (p) { return [X(p.h), Y(p.l)]; })), "class": "hw-cuse" }, c);
		el("line", { x1: X(h), y1: 8, x2: X(h), y2: H - 24, "class": "hw-cnow" }, c);
		var hit = el("rect", { x: pad, y: 0, width: w - pad - 10, height: H, fill: "transparent", "class": "hw-chit" }, c);
		function pick(e) { var bb = c.getBoundingClientRect(), x = (e.clientX - bb.left) / bb.width * w; S.solar.h = Math.max(0, Math.min(24, Math.round((x - pad) / (w - pad - 10) * 24 * 4) / 4)); render(); }
		hit.addEventListener("pointerdown", function (e) { pick(e); hit.setPointerCapture(e.pointerId); hit.onpointermove = pick; });
		hit.addEventListener("pointerup", function () { hit.onpointermove = null; });
	}
	function playDay() {
		if (SO.play) { cancelAnimationFrame(SO.play); clearTimeout(SO.play); SO.play = 0; render(); return; }
		var last = performance.now();
		function step() { var now = performance.now(); S.solar.h += (now - last) / 1000 * 1.2; last = now; if (S.solar.h >= 24) S.solar.h = 0; if (S.tab !== "solar") { SO.play = 0; return; } render(); SO.play = setTimeout(step, 80); }
		SO.play = setTimeout(step, 80); render();
	}

	/* ------------------------------------------------------------ wiring up ------------------------------------------------------------ */
	var DRAW = { light: drawLight, stairs: drawStairs, outlets: drawOutlets, faults: drawFaults, shock: drawShock, solar: drawSolar };
	function render() {
		if (!quiet) { root.querySelectorAll("#hw-tabs [data-tab]").forEach(function (b) { b.setAttribute("aria-selected", String(b.dataset.tab === S.tab)); });
			root.querySelectorAll("#hw-reg button").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.v === S.r)); });
			chartBox.hidden = S.tab !== "solar"; }
		var focus = document.activeElement, fk = focus && ctl.contains(focus) ? (focus.dataset.r || focus.dataset.s || focus.dataset.c || focus.dataset.b || focus.dataset.plug) : null;
		DRAW[S.tab]();
		if (fk) { var again = ctl.querySelector('[data-r="' + fk + '"],[data-s="' + fk + '"],[data-c="' + fk + '"],[data-b="' + fk + '"],[data-plug="' + fk + '"]'); if (again) again.focus(); }
		svg.setAttribute("aria-label", ({ light: "A breaker panel, a light switch and a light", stairs: "Two stairway switches joined by traveller wires and a light", outlets: "A kitchen circuit with four outlets", faults: "A washing machine wired to the panel", shock: "A bathroom with a hair dryer and a person", solar: "A house with solar panels, inverter, battery and the grid" })[S.tab]);
		if (!quiet) save();
		if (S.tab !== lastTab) { lastTab = S.tab; setTimeout(centre, 0); }
	}
	root.querySelector("#hw-tabs").addEventListener("click", function (e) { var b = e.target.closest("[data-tab]"); if (!b) return; S.tab = b.dataset.tab; S.light.touch = false; S.shock.touch = false; FT.tripped = false; S.faults.fault = "none"; render(); });
	root.querySelector("#hw-reg").addEventListener("click", function (e) { var b = e.target.closest("button[data-v]"); if (!b) return; S.r = b.dataset.v; fixRegion(); OL.st = { heat: 0 }; render(); });
	ctl.addEventListener("click", function (e) {
		var b = e.target.closest("button"); if (!b) return;
		var sg = b.closest(".hw-seg");
		if (sg && b.dataset.v != null) { var k = sg.dataset.k, v = b.dataset.v;
			if (k === "speed") S.outlets.speed = +v;
			if (k === "fault") { clearTimeout(FT.timer); FT.timer = 0; FT.tripped = false; S.faults.fault = v; }
			render(); return; }
		if (b.dataset.plug) { if (S.outlets.plug.length >= 4) { msg("warn", "All four outlets are in use", "Click an appliance in the picture to unplug it first."); return; } S.outlets.plug.push(b.dataset.plug); render(); return; }
		var id = b.dataset.b, t = S.tab;
		if (t === "light") { if (id === "sw") S.light.sw = !S.light.sw; if (id === "br") S.light.br = !S.light.br; if (id === "touch") { S.light.touch = true; render(); return; } S.light.touch = false; }
		if (t === "stairs") { if (id === "s1") S.stairs.s1 = !S.stairs.s1; if (id === "s2") S.stairs.s2 = !S.stairs.s2; if (id === "mid") S.stairs.mid = !S.stairs.mid; }
		if (t === "outlets") { if (id === "unplug") S.outlets.plug = []; if (id === "reset") { resetOl(); return; } }
		if (t === "faults" && id === "reset") { FT.tripped = false; S.faults.fault = "none"; }
		if (t === "shock" && id === "touch") { S.shock.touch = !S.shock.touch; clearTimeout(SH.timer); SH.timer = 0; if (S.shock.touch) SH.tripped = false; }
		if (t === "solar" && id === "play") { playDay(); return; }
		render();
	});
	ctl.addEventListener("change", function (e) {
		var x = e.target, t = S.tab, o = S[t];
		if (x.dataset.c) { if (x.dataset.c === "live") S.live = x.checked; else o[x.dataset.c] = x.checked; if (t === "light") S.light.touch = false; if (t === "faults") { FT.tripped = false; clearTimeout(FT.timer); FT.timer = 0; } if (t === "shock") { clearTimeout(SH.timer); SH.timer = 0; SH.tripped = false; } }
		if (x.dataset.s) { var v = x.value; o[x.dataset.s] = /^[\d.]+$/.test(v) ? +v : v; if (t === "faults") { FT.tripped = false; clearTimeout(FT.timer); FT.timer = 0; } if (t === "shock") { clearTimeout(SH.timer); SH.timer = 0; SH.tripped = false; } if (t === "outlets" && x.dataset.s === "wire") { /* keep */ } if (x.dataset.s === "wire") o.wire = v; }
		render();
	});
	ctl.addEventListener("input", function (e) { var x = e.target; if (!x.dataset.r) return; S[S.tab][x.dataset.r] = +x.value; if (S.tab === "faults") { FT.tripped = false; clearTimeout(FT.timer); FT.timer = 0; } render(); });

	// phones: the picture is drawn 1.6x larger in a box you swipe sideways (choice saved as S.big; "Fit" goes back)
	var zwrap = $("hw-zoomwrap"), zbtn = $("hw-zoom"), lastTab = null;
	function applyZoom() { root.classList.toggle("hw-big", S.big !== false); zbtn.textContent = S.big !== false ? "Fit the picture to the screen" : "Make the picture bigger";
		zbtn.setAttribute("aria-pressed", String(S.big !== false)); }
	function centre() { if (zwrap.scrollWidth > zwrap.clientWidth + 2) zwrap.scrollLeft = (zwrap.scrollWidth - zwrap.clientWidth) * ({ light: 0.75, stairs: 0.5, outlets: 0.3, faults: 0.75, shock: 0.45, solar: 0.35 }[S.tab] || 0.5); }
	zbtn.addEventListener("click", function () { S.big = S.big === false; applyZoom(); save(); setTimeout(centre, 0); });
	applyZoom();
	$("hw-link").addEventListener("click", function () {
		var o = {}; for (var k in S[S.tab]) if (k !== "touch") o[k] = S[S.tab][k];
		var url = location.origin + "/home-wiring?r=" + S.r + "&tab=" + S.tab + "&s=" + btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""), b = this;
		function done(ok) { b.textContent = ok ? "\u2713 Link copied" : "Copy failed"; clearTimeout(b._t); b._t = setTimeout(function () { b.textContent = "\uD83D\uDD17 Link"; }, 1800); }
		if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(function () { done(true); }, function () { prompt("Copy this link:", url); }); else prompt("Copy this link:", url);
	});
	// Fill window / Full screen on the simulator card
	var simCard = $("hw-sim");
	(function panel() { if (window.MESPanel) window.MESPanel.add(simCard, { bar: simCard.querySelector(".hw-chead") }); else setTimeout(panel, 80); })();
	window.MESWireDebug = { S: S, render: render, OL: OL, tick: function (sec) { var r = R(), wi = W.wireOf(r.id, S.outlets.wire); for (var t = 0; t < sec; t += 0.5) { OL.st = W.breakerStep(OL.st, OL.st.tripped ? 0 : olLoad().a, +S.outlets.br, 0.5, r.mag); OL.T = W.wireTempStep(OL.T, OL.st.tripped ? 0 : olLoad().a, wi.amp, 0.5, 90); } render(); } };
	render();
})();
