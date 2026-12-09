/* MES Grounding & Ground Rod Simulator -- pure maths (browser global MESGnd; node: require('./tool_apps_src/grounding-rod-simulator/lib.js')).
 * Rod resistance: Dwight/Sunde  R = rho/(2 pi L) (ln(4L/a) - 1)   (a = rod radius, L = length in the soil, uniform soil).
 * Several rods: self + mutual (Sunde series) resistance matrix solved for equal potential. Lightning: point-source potential rho I/(2 pi r) on the surface.
 * Everything is a textbook approximation for uniform soil and low frequency / DC; real soil is layered and impulse behaviour differs (said on the page). */
(function (root) {
	"use strict";
	var SOILS = [
		{ id: "marsh", name: "Marsh / wet organic soil", rho: 30, range: "10 - 50" },
		{ id: "clay", name: "Clay", rho: 60, range: "20 - 100" },
		{ id: "loam", name: "Loam / garden soil", rho: 100, range: "40 - 250" },
		{ id: "sandmoist", name: "Damp sand", rho: 250, range: "100 - 500" },
		{ id: "gravel", name: "Gravel / stony soil", rho: 1000, range: "300 - 3000" },
		{ id: "sanddry", name: "Dry sand", rho: 2000, range: "1000 - 5000" },
		{ id: "rock", name: "Rock / bedrock", rho: 10000, range: "3000 - 20000+" }
	];
	var DIAS = [{ id: "d12", name: "1/2 in (12.7 mm)", m: 0.0127 }, { id: "d58", name: "5/8 in (15.9 mm)", m: 0.015875 }, { id: "d34", name: "3/4 in (19 mm)", m: 0.019 }, { id: "d16", name: "16 mm", m: 0.016 }, { id: "d20", name: "20 mm", m: 0.02 }];
	var BODY_OHM = 1000;

	function rodR(rho, L, d) { var a = d / 2; return rho / (2 * Math.PI * L) * (Math.log(4 * L / a) - 1); }
	function mutual(rho, L, d, s) {                       // mutual resistance of two identical vertical rods s metres apart
		if (s <= d) return rodR(rho, L, d);
		var k = rho / (2 * Math.PI * L);
		if (s <= L) return k * (Math.log(4 * L / s) - 1 + s / (2 * L) - s * s / (16 * L * L));
		return k * 0.8238 * L / s;                       // beyond one rod length: falls like 1/s (continuous at s = L)
	}
	function solve(A, b) {                                // small Gaussian elimination with partial pivoting
		var n = b.length, M = A.map(function (r, i) { return r.slice().concat([b[i]]); }), i, j, k;
		for (i = 0; i < n; i++) { var p = i; for (j = i + 1; j < n; j++) if (Math.abs(M[j][i]) > Math.abs(M[p][i])) p = j; var t = M[i]; M[i] = M[p]; M[p] = t;
			for (j = i + 1; j < n; j++) { var f = M[j][i] / M[i][i]; for (k = i; k <= n; k++) M[j][k] -= f * M[i][k]; } }
		var x = new Array(n); for (i = n - 1; i >= 0; i--) { var s = M[i][n]; for (j = i + 1; j < n; j++) s -= M[i][j] * x[j]; x[i] = s / M[i][i]; } return x;
	}
	function groupR(n, rho, L, d, s) {                    // n rods in a straight line, spacing s, all at one potential
		if (n <= 1) return rodR(rho, L, d);
		var A = [], i, j; for (i = 0; i < n; i++) { A.push([]); for (j = 0; j < n; j++) A[i].push(i === j ? rodR(rho, L, d) : mutual(rho, L, d, Math.abs(i - j) * s)); }
		var I = solve(A, new Array(n).fill(1)), tot = 0; I.forEach(function (x) { tot += x; }); return 1 / tot;
	}
	function rodsNeeded(target, rho, L, d, s, max) {
		max = max || 30; for (var n = 1; n <= max; n++) if (groupR(n, rho, L, d, s) <= target) return n; return null;
	}
	// current-voltage of the rod in a fault / lightning
	function lightningV(rho, I, r) { return rho * I / (2 * Math.PI * Math.max(r, 1e-6)); }
	function stepV(rho, I, r, stride) { return lightningV(rho, I, r) - lightningV(rho, I, r + stride); }
	function hemiRadius(rho, R) { return rho / (2 * Math.PI * R); }      // radius of the hemisphere with the same resistance
	function gpr(I, R) { return I * R; }
	function betweenRods(rho, I, R1, d) {                 // strike current I into rod 1 (resistance R1); an unbonded rod d metres away
		var v1 = I * R1, v2 = lightningV(rho, I, d); return { rod1: v1, rod2: Math.min(v2, v1), between: Math.max(0, v1 - Math.min(v2, v1)) };
	}
	// shock
	function bodyEffect(mA) {
		if (mA < 0.5) return { k: 0, t: "Below the feeling threshold" };
		if (mA < 5) return { k: 1, t: "Tingle / perceptible" };
		if (mA < 10) return { k: 2, t: "Painful, can usually let go" };
		if (mA < 30) return { k: 3, t: "Can't let go, muscles lock" };
		if (mA < 100) return { k: 4, t: "Breathing can stop, fibrillation possible" };
		return { k: 5, t: "Very likely fatal if it lasts" };
	}
	var CURVES = { B: { inst: 5, name: "B (trips at 3-5 x)" }, C: { inst: 10, name: "C (5-10 x)" }, D: { inst: 20, name: "D (10-20 x)" }, std: { inst: 10, name: "US thermal-magnetic (about 10 x)" } };
	function tripTime(I, In, curve) {                    // coarse, labelled approximate on the page
		var m = I / In, c = CURVES[curve] || CURVES.std, lo = curve === "B" ? 3 : curve === "D" ? 10 : curve === "C" ? 5 : 5;
		if (m < 1.13) return { trips: false, t: Infinity, note: "does not trip" };
		if (m >= c.inst) return { trips: true, t: 0.02, note: "instantly, about 10 to 20 ms" };
		if (m >= lo) return { trips: true, t: 0.1 + 0.9 * (c.inst - m) / (c.inst - lo), note: "magnetic trip, 0.1 to 1 s" };
		if (m >= 2) return { trips: true, t: 10 + 50 / (m - 1), note: "slow thermal trip, tens of seconds" };
		return { trips: true, t: 60 * 20 / (m - 1.1), note: "very slow thermal trip, minutes" };
	}
	function faultCases(p) {                              // p: V, In, curve, Rline, Regc, Rsrc (supply side up to the transformer neutral), Rrod, Rsrcg (utility ground), Rfloor, rcdmA
		var out = [], body = BODY_OHM, V = p.V;
		var Z1 = p.Rsrc + p.Rline + p.Regc, I1 = V / Z1, T1 = tripTime(I1, p.In, p.curve);
		out.push({ id: "egc", name: "Proper grounding wire (EGC) back to the panel", I: I1, trip: T1, Vcase: I1 * p.Regc, Ibody: (I1 * p.Regc) / (body + p.Rfloor) * 1000, rcd: null });
		var Z2 = p.Rsrc + p.Rline + p.Rrod + p.Rsrcg, I2 = V / Z2, T2 = tripTime(I2, p.In, p.curve);
		out.push({ id: "rod", name: "Only a ground rod, no ground wire to the panel", I: I2, trip: T2, Vcase: I2 * p.Rrod, Ibody: (I2 * p.Rrod) / (body + p.Rfloor) * 1000, rcd: null });
		var Z3 = p.Rsrc + p.Rline + p.Rsrcg + body + p.Rfloor, I3 = V / Z3, T3 = tripTime(I3, p.In, p.curve);
		out.push({ id: "none", name: "No grounding at all: you complete the circuit", I: I3, trip: T3, Vcase: I3 * (body + p.Rfloor), Ibody: I3 * 1000, rcd: null });
		return out;
	}
	function ttMaxRA(mA, limit) { return (limit || 50) / (mA / 1000); }
	// static electricity
	function staticE(C, V) { return 0.5 * C * V * V; }                 // joules
	function staticTau(R, C) { return R * C; }
	function staticDecay(R, C, V0, V1) { return V0 <= V1 ? 0 : R * C * Math.log(V0 / V1); }

	// ---- Ufer ground (concrete-encased electrode) ----
	// Approximate model: the footing is a long horizontal conductor of "equivalent radius" a (rectangle w x t: a ~ (w + t) / 4, the thin-strip rule a = w/4
	// generalised), buried with its centre h below the surface, in uniform soil. Around the steel there is a shell of damp concrete in series.
	// Straight footing: Dwight (1936) horizontal wire, as given in IEEE Std 142-2007 Table 4-5 ("buried horizontal wire, length 2L, depth s/2"):
	//   R = rho / (4 pi L) [ ln(4L/a) + ln(4L/s) - 2 + s/(2L) - s^2/(16 L^2) + s^4/(512 L^4) ]   (here 2L = footing length, s = 2h)
	// Footing around the building (closed loop): IEEE Std 142 Table 4-5 "buried horizontal ring" (Dwight):  R = rho / (2 pi^2 D) [ ln(8D/d) + ln(4D/s) ], D = loop diameter, d = 2a.
	// Concrete shell: coaxial cylinder from the steel's equivalent radius rb to a:  Rc = rho_c / (2 pi len) ln(a / rb). Several bars spread on a ring of radius Rr act like one
	// conductor of geometric-mean radius rb = (n r Rr^(n-1))^(1/n) (the usual bundle formula).
	var UFER_STEEL = [
		{ id: "reb4", name: "1/2 in rebar (No. 4, 12.7 mm)", dia: 0.0127 },
		{ id: "reb5", name: "5/8 in rebar (No. 5, 15.9 mm)", dia: 0.015875 },
		{ id: "cu4", name: "Bare copper 4 AWG (5.2 mm)", dia: 0.00519 },
		{ id: "cu2", name: "Bare copper 2 AWG (6.5 mm)", dia: 0.00654 }
	];
	function uferEqRadius(w, t) { return (w + t) / 4; }
	function uferBundle(n, dia, w, t) {                   // equivalent radius of n bars inside the footing (2 in / 5 cm of cover)
		var r = dia / 2; n = Math.max(1, Math.round(n || 1)); if (n === 1) return r;
		var Rr = Math.max(r * 2, Math.min(w, t) / 2 - 0.05); return Math.pow(n * r * Math.pow(Rr, n - 1), 1 / n);
	}
	function uferSoilR(rho, len, a, h, loop) {            // soil part only
		h = Math.max(h, a * 1.05, 0.05); var s = 2 * h;
		if (loop) { var D = len / Math.PI; return rho / (2 * Math.PI * Math.PI * D) * (Math.log(8 * D / (2 * a)) + Math.log(4 * D / s)); }
		var L = len / 2; if (s > 2 * L) s = 2 * L;
		return rho / (4 * Math.PI * L) * (Math.log(4 * L / a) + Math.log(4 * L / s) - 2 + s / (2 * L) - s * s / (16 * L * L) + Math.pow(s, 4) / (512 * Math.pow(L, 4)));
	}
	function uferConcreteR(rhoC, len, a, rb) { return a > rb ? rhoC / (2 * Math.PI * len) * Math.log(a / rb) : 0; }
	function uferR(p) {                                   // p: rho, rhoC, len, w, t, bottom (depth of the footing's bottom), dia, n, loop
		var a = uferEqRadius(p.w, p.t), h = p.bottom - p.t / 2, rb = Math.min(uferBundle(p.n, p.dia, p.w, p.t), a * 0.9);
		var Rs = uferSoilR(p.rho, p.len, a, h, p.loop), Rc = uferConcreteR(p.rhoC, p.len, a, rb);
		return { R: Rs + Rc, soil: Rs, concrete: Rc, a: a, h: Math.max(h, a * 1.05, 0.05), rb: rb };
	}

	var API = { SOILS: SOILS, DIAS: DIAS, BODY_OHM: BODY_OHM, CURVES: CURVES, rodR: rodR, mutual: mutual, groupR: groupR, rodsNeeded: rodsNeeded, lightningV: lightningV, stepV: stepV, hemiRadius: hemiRadius, gpr: gpr, betweenRods: betweenRods, bodyEffect: bodyEffect, tripTime: tripTime, faultCases: faultCases, ttMaxRA: ttMaxRA, staticE: staticE, staticTau: staticTau, staticDecay: staticDecay, UFER_STEEL: UFER_STEEL, uferEqRadius: uferEqRadius, uferBundle: uferBundle, uferSoilR: uferSoilR, uferConcreteR: uferConcreteR, uferR: uferR };
	if (typeof module !== "undefined" && module.exports) module.exports = API; else root.MESGnd = API;
})(typeof window !== "undefined" ? window : globalThis);

/* MES Grounding Rod Simulator -- real photos: camera badges on the house picture, photo buttons ([data-ph]), a viewer with credits.
   Photos: mes.fm/grounding-rod-simulator/img/real/<key>.jpg, all from Wikimedia Commons (free licences, credited in the viewer). */
(function () {
	"use strict";
	var root = document.getElementById("gr"); if (!root) return;
	var IMG = "/grounding-rod-simulator/img/real/";
var CR = {"wrist":["Kms","CC BY 3.0","https://creativecommons.org/licenses/by/3.0","https://commons.wikimedia.org/wiki/File:Antistatic_wrist_strap.jpg",900,675],"esdstation":["Encik Tekateki","CC BY-SA 4.0","https://creativecommons.org/licenses/by-sa/4.0","https://commons.wikimedia.org/wiki/File:ESD_Monitor_Station_connected_to_Wrist_Strap.jpg",900,675],"esdmat":["Giorgio Malvone","CC BY-SA 4.0","https://creativecommons.org/licenses/by-sa/4.0","https://commons.wikimedia.org/wiki/File:Laptop_Maintenance_Work_Area.jpg",900,505],"vdg":["ShakataGaNai","CC BY 3.0","https://creativecommons.org/licenses/by/3.0","https://commons.wikimedia.org/wiki/File:Maker_Faire_2008_San_Mateo_115_cropped.JPG",745,900],"elevator":["Saffron Blaze","CC BY-SA 3.0","https://creativecommons.org/licenses/by-sa/3.0","https://commons.wikimedia.org/wiki/File:Saskatchewan_Farm_Elevator.jpg",900,662],"soiltest":["Petty Officer 1st Class Jonathan Kulp","Public domain","","https://commons.wikimedia.org/wiki/File:Electrical_Resistance_Measurements_DVIDS176151.jpg",900,599],"ltn1":["NOAA Photo Library","Public domain","","https://commons.wikimedia.org/wiki/File:Lightning_in_Dallas_2015.jpg",900,695],"ltntree1":["Amada44","CC BY 4.0","https://creativecommons.org/licenses/by/4.0","https://commons.wikimedia.org/wiki/File:Lightning_strike_in_a_tree_4582.jpg",598,900],"ltntree2":["Rosser1954","CC BY-SA 4.0","https://creativecommons.org/licenses/by-sa/4.0","https://commons.wikimedia.org/wiki/File:Lightning_strike_on_a_beech_tree_(Fagus_sylvatica),_Stewarton,_Ayrshire.jpg",812,900],"burnt":["Karl Palutke","CC BY-SA 2.0","https://creativecommons.org/licenses/by-sa/2.0","https://commons.wikimedia.org/wiki/File:Burned_Receptacle.jpg",778,900],"burnt2":["katyxr","CC BY-SA 3.0","https://creativecommons.org/licenses/by-sa/3.0","https://commons.wikimedia.org/wiki/File:Burned_stove_socket.JPG",900,675],"frayed":["Tony Webster from Minneapolis, Minnesota, United States","CC BY 2.0","https://creativecommons.org/licenses/by/2.0","https://commons.wikimedia.org/wiki/File:Frayed_and_Broken_MacBook_Pro_Charger_Cable_(16868118774).jpg",675,900],"cheater":["PleaseStand","CC BY 3.0","https://creativecommons.org/licenses/by/3.0","https://commons.wikimedia.org/wiki/File:Cheater_plug.jpg",900,675],"toaster":["Chameleon at English Wikipedia","Public domain","","https://commons.wikimedia.org/wiki/File:Light_fitting_plug_with_toaster.jpg",900,583],"washer":["W.carter","CC BY-SA 4.0","https://creativecommons.org/licenses/by-sa/4.0","https://commons.wikimedia.org/wiki/File:Open_top-loading_washing_machine.jpg",669,900],"badearth":["Bela (Bela Nemeth, dipl. ing.).","CC BY-SA 3.0","https://creativecommons.org/licenses/by-sa/3.0","https://commons.wikimedia.org/wiki/File:Improperly_earthed_electrical_socket.jpg",205,462],"lps1":["Infrogmation of New Orleans","CC BY-SA 4.0","https://creativecommons.org/licenses/by-sa/4.0","https://commons.wikimedia.org/wiki/File:Lightning_rod,_Woodland_Plantation_House,_LaPlace,_Louisiana.jpg",900,675],"lps2":["Dilshan Jayakody from Maharagama, Sri Lanka","CC BY-SA 2.0","https://creativecommons.org/licenses/by-sa/2.0","https://commons.wikimedia.org/wiki/File:Conventional_Lightning_Rod_(46429374125).jpg",661,900],"lps3":["Lukas Beck","CC BY 4.0","https://creativecommons.org/licenses/by/4.0","https://commons.wikimedia.org/wiki/File:Berlin_Blitzableiter_lub_2026-03-07.jpg",900,675],"lps4":["Bob Harvey","CC BY-SA 2.0","https://creativecommons.org/licenses/by-sa/2.0","https://commons.wikimedia.org/wiki/File:New_lightning_conductor_-_geograph.org.uk_-_6266685.jpg",600,900],"lps5":["unknown author","Public domain","","https://commons.wikimedia.org/wiki/File:Lightning_protection_system_for_building_with_pavilion_roof.jpg",465,375],"spd":["Stan Zurek, Editor-in-Chief of Encyclopedia Magnetica, E-Magnetica.pl","CC BY-SA 4.0","https://creativecommons.org/licenses/by-sa/4.0","https://commons.wikimedia.org/wiki/File:IMO_SPD_40-275_Surge_Protection_Device_E-Magnetica.jpg",620,900],"ufer1":["Cschirp","CC BY-SA 3.0 de","https://creativecommons.org/licenses/by-sa/3.0/de/deed.en","https://commons.wikimedia.org/wiki/File:Fundamenterder_in_Baugrube.jpg",900,675],"ufer2":["Richard Huber","CC BY-SA 3.0","https://creativecommons.org/licenses/by-sa/3.0","https://commons.wikimedia.org/wiki/File:Erder_fuer_Fundament.jpg",900,891],"ufer3":["O. Brill","Public domain","","https://commons.wikimedia.org/wiki/File:Fundamenterder.jpg",590,742],"ufer4":["Leo Miregalitheo","CC BY-SA 4.0","https://creativecommons.org/licenses/by-sa/4.0","https://commons.wikimedia.org/wiki/File:Potentialausgleichsschiene_verzinkt_mit_Erdungsanschluss_zum_Fundamenterder.jpg",900,600],"ufer5":["Khaosaming","CC BY-SA 3.0","https://creativecommons.org/licenses/by-sa/3.0","https://commons.wikimedia.org/wiki/File:Thai_House_Footing_Base_Rebar_Mesh.JPG",900,675],"brk1":["CyberXRef","CC BY-SA 3.0","https://creativecommons.org/licenses/by-sa/3.0","https://commons.wikimedia.org/wiki/File:Square_D_20-Amp_Single-Pole_Breaker.JPG",900,675],"brk2":["CyberXRef","CC BY-SA 3.0","https://creativecommons.org/licenses/by-sa/3.0","https://commons.wikimedia.org/wiki/File:Square_D_20-Amp_Double-Pole_Breaker.JPG",900,675],"brkin":["Drebert1968","CC BY-SA 3.0","https://creativecommons.org/licenses/by-sa/3.0","https://commons.wikimedia.org/wiki/File:Sicherungsautomat-leitungsschutzschalter-fuse.JPG",900,892],"bimetal":["Dmitry G","CC BY-SA 3.0","https://creativecommons.org/licenses/by-sa/3.0","https://commons.wikimedia.org/wiki/File:Bimetallic_strip_from_circuit_breaker.JPG",900,675],"brkburn":["Dmitry G","CC BY-SA 3.0","https://creativecommons.org/licenses/by-sa/3.0","https://commons.wikimedia.org/wiki/File:Schneider_Electric_iK60N_after_3kA.JPG",900,675],"home-panel":["MES","own photo","","",724,974],"home-lug":["MES","own photo","","",788,520],"xfmr":["Wolfy13399","CC BY-SA 4.0","https://creativecommons.org/licenses/by-sa/4.0","https://commons.wikimedia.org/wiki/File:Hydro-One_pole_mounted_transformer.jpg",900,678],"meter":["","Public domain","","https://commons.wikimedia.org/wiki/File:Electrical_meter.jpg",900,804],"panel1":["Where (English Wikipedia)","Public domain","","https://commons.wikimedia.org/wiki/File:EEUU(GE)BreakerpanelInnards.jpg",900,837],"panel2":["Repeater-reclaim","CC BY-SA 4.0","https://creativecommons.org/licenses/by-sa/4.0","https://commons.wikimedia.org/wiki/File:Stab-Lok_circuit_breaker_panel_interior_.jpg",675,900],"panel3":["BrokenSphere","CC BY-SA 3.0","https://creativecommons.org/licenses/by-sa/3.0","https://commons.wikimedia.org/wiki/File:Eaton_circuit_breaker_panel_open.JPG",604,900],"bond":["Audriusa","CC BY 4.0","https://creativecommons.org/licenses/by/4.0","https://commons.wikimedia.org/wiki/File:Ground-neutral.jpg",829,900],"bars":["Emilian Robert Vicol","CC BY 2.0","https://creativecommons.org/licenses/by/2.0","https://commons.wikimedia.org/wiki/File:Copper-Ground-Bar_28145-480x360_(5000494972).jpg",480,360],"subpanel":["Gvolk","CC BY-SA 3.0","https://creativecommons.org/licenses/by-sa/3.0","https://commons.wikimedia.org/wiki/File:Electrical_panel_and_subpanel_with_cover_removed_from_subpanel.jpg",675,900],"rod1":["","CC BY-SA 3.0","http://creativecommons.org/licenses/by-sa/3.0/","https://commons.wikimedia.org/wiki/File:HomeEarthRodAustralia1.jpg",822,900],"rod2":["RakeshSGP","CC0","http://creativecommons.org/publicdomain/zero/1.0/deed.en","https://commons.wikimedia.org/wiki/File:Copper_Bonded_Earth_Rods.png",480,572],"rod3":["Anibal Maysonet","CC BY-SA 4.0","https://creativecommons.org/licenses/by-sa/4.0","https://commons.wikimedia.org/wiki/File:Ground_rod_installation.jpg",709,900],"pipe":["z22","CC BY-SA 3.0","https://creativecommons.org/licenses/by-sa/3.0","https://commons.wikimedia.org/wiki/File:Metal_water_pipe_as_grounding_electrode.jpg",675,900],"cable":["ArnoldReinhold","CC BY-SA 3.0","https://creativecommons.org/licenses/by-sa/3.0","https://commons.wikimedia.org/wiki/File:Romex_cable.agr.jpg",900,675],"out515":["JAK83 (English Wikipedia)","Public domain","","https://commons.wikimedia.org/wiki/File:NEMA_5-15_Outlet_120V-15A.jpg",480,641],"outs":["Yak99","Public domain","","https://commons.wikimedia.org/wiki/File:NEMA_5_1_devices2.jpg",900,601],"gfci":["Ben Kurtovic","CC BY-SA 4.0","https://creativecommons.org/licenses/by-sa/4.0","https://commons.wikimedia.org/wiki/File:Residential_GFCI_receptacle.jpg",635,900],"tester":["AndrewBuck","CC BY-SA 4.0","https://creativecommons.org/licenses/by-sa/4.0","https://commons.wikimedia.org/wiki/File:Receptacle_tester.jpg",900,675],"plugA":["FF-UK","CC BY-SA 4.0","https://creativecommons.org/licenses/by-sa/4.0","https://commons.wikimedia.org/wiki/File:Europlug_compared_to_polarized_NEMA_1-15_plug.jpg",800,731],"plugG":["Ukpluggerrr","CC BY-SA 4.0","https://creativecommons.org/licenses/by-sa/4.0","https://commons.wikimedia.org/wiki/File:UK_BS_1363_plug_and_socket_(IEC_Type_G).png",817,600],"plugG2":["Gab Mittagong","CC0","http://creativecommons.org/publicdomain/zero/1.0/deed.en","https://commons.wikimedia.org/wiki/File:Electrical_plug_with_three_prongs.jpg",758,900],"sockF":["Retired electrician","CC0","http://creativecommons.org/publicdomain/zero/1.0/deed.en","https://commons.wikimedia.org/wiki/File:Small-outline_Schuko_socket_module_01(DXO).jpg",900,900],"plugF":["Chameleon, bran & plugwash","Public domain","","https://commons.wikimedia.org/wiki/File:Schuko_plug_and_socket_annotated.png",900,431],"plugI":["Jim Donovan","Public domain","","https://commons.wikimedia.org/wiki/File:Aust_AC_plug.jpg",709,900],"sockI":["Fredquint","CC BY-SA 4.0","https://creativecommons.org/licenses/by-sa/4.0","https://commons.wikimedia.org/wiki/File:Australian_Surface_Socket-Outlet_and_Plug.jpg",654,900],"testerEU":["Skatebiker","CC0","http://creativecommons.org/publicdomain/zero/1.0/deed.en","https://commons.wikimedia.org/wiki/File:A_receptacle_tester_for_European_wiring.jpg",900,600]};
	/* groups: title, one-line "what to look for", photos [key, caption] */
	var PH = {
		xfmr: { t: "Utility transformer", d: "The grey can on the pole turns the street's high voltage into the 120 / 240 V your house uses. Its centre point is the neutral, and it is tied to the earth right there at the pole.", p: [["xfmr", "A pole-mounted transformer (Ontario, Canada). The wires coming down from the bottom are the hot legs and the neutral that run to houses."]] },
		meter: { t: "Electric meter", d: "Where the utility's wires end and yours begin. The meter only counts energy; it does not ground or protect anything.", p: [["meter", "A classic spinning-dial meter. Newer ones are digital 'smart' meters, but they sit in the same socket."]] },
		panel: { t: "Main panel (breaker box)", d: "Hot wires go to the breakers, white neutral wires go to the neutral bar, bare / green ground wires go to the ground bar.", p: [
			["panel1", "An open main panel. Top centre: the big main breaker. Top left: the bar full of white wires is the neutral bar (bare ground wires land there too, because in a main panel the bars are bonded). The black and red wires below go to the breakers."],
			["panel2", "Another panel with the cover off. The two vertical rows are the breakers; the hot wires clip into them."],
			["panel3", "What you normally see: the door open, the breakers in rows, the cover (dead front) on, so no live metal shows."]] },
		bond: { t: "N–G bond (neutral tied to ground)", d: "One metal joint, in the main panel only, that connects the neutral bar to the ground bar and the metal box.", p: [
			["home-lug", "A real home panel, close up. The small metal block with the bare copper wires under its screw is a ground lug: it fastens those ground wires (including the thick one that goes down to the ground rod / pipe) to the metal box itself. On the right, the long bar holds white neutral wires AND bare copper ends together, which only happens in a main panel, where that bar is bonded to the box. So everything here is on the bonded side: neutral, ground and box are all joined in this one panel."],
			["home-panel", "The same panel from further back: white neutrals and bare copper grounds land on the bars on the right, red and black hots go to the breakers, and the thick bare copper bundle runs down the left side to the ground lug. Look for a green screw or a metal strap between the neutral bar and the box: that is the bond itself."],
			["bond", "The red box marks a removable link that joins the earth bar (PE, top, green-yellow wires) and the neutral bar (N, blue sleeve) in a European panel. In a North American main panel the same job is done by a green bonding screw or a metal strap between the neutral bar and the box."],
			["panel1", "In many North American main panels the neutral and ground wires share the same bar (top left here, white and bare wires together). That only works because this is the main panel, where the bar is bonded to the box."],
			["bars", "Loose terminal bars like these are the neutral and ground bars. In a sub-panel they are kept apart: the neutral bar sits on plastic insulators, the ground bar is screwed to the metal box."]] },
		breaker: { t: "Circuit breaker", d: "A switch that opens by itself when too much current flows through it: a bimetal strip for slow overloads, an electromagnet for big fault currents.", p: [
			["brk1", "A North American single-pole breaker (20 A). It clips onto one hot bus bar; the circuit's hot wire goes under its screw."],
			["brk2", "A double-pole breaker: two breakers tied together, for 240 V things like a dryer or stove. If one side trips, both open."],
			["brkin", "A breaker opened up (European style). The copper coil is the electromagnet (fast trip), the stack of grey plates is the arc chute that snuffs the spark, and the bimetal strip sits behind the contacts (slow trip)."],
			["bimetal", "The bimetal strip and its parts taken out of a breaker. Two metals that grow by different amounts when hot, so the strip bends as current heats it and pushes the trip latch."],
			["brkburn", "A breaker taken apart after clearing a 3,000 A short circuit: soot and melted plastic from the arc it had to break. This is why breakers have a rating in kA."]] },
		staticg: { t: "Static electricity and how it's controlled", d: "Charge builds up on people and things that are insulated from the ground; it is drained away slowly and safely through high-resistance paths.", p: [
			["vdg", "A Van de Graaff generator charges a person to tens of thousands of volts: their hair stands up because every hair has the same charge and they push each other apart. It is harmless only because the charge is tiny and drains slowly."],
			["wrist", "An anti-static wrist strap. The coiled cord has a 1 MΩ resistor inside, so charge on your body drains away in a fraction of a second but no dangerous current could flow through you if you touched something live."],
			["esdmat", "A repair bench with an anti-static mat and its ground cord. Electronics are worked on here so a spark too small to feel can't kill a chip."],
			["esdstation", "A wrist-strap monitor plugged into the bench's ground. It beeps if the strap or the cord stops connecting."],
			["elevator", "A farm grain elevator. Fine grain dust in the air can be ignited by a spark of about 30 mJ, which is why elevators bond and ground their machinery and keep dust down."]] },
		soil: { t: "Testing the soil and the ground rod", d: "Soil resistivity and rod resistance are measured with stakes driven into the ground, long test leads and a meter that pushes a small current through the soil.", p: [
			["soiltest", "A field team measuring the soil's electrical resistance with reels of test cable run out to stakes in the ground. The same idea, with three stakes in a line, is the fall-of-potential test used to measure a ground rod."],
			["rod3", "A ground rod going in. Its resistance depends mostly on the soil around it, which is why the same rod can read 10 Ω in wet clay and hundreds in dry sand."],
			["rod1", "A finished rod and clamp. To test it properly, the meter's two extra stakes go 20 m or more away so they are outside the rod's own patch of soil."]] },
		ltn: { t: "Lightning", d: "A typical strike carries about 30,000 amps for a few millionths of a second; where it enters the ground, the soil around it rises to huge voltages.", p: [
			["ltn1", "A cloud-to-ground strike in Texas (NOAA). The current spreads out from where it lands, so even the ground nearby is dangerous."],
			["ltntree1", "A tree after a strike: the current boiled the sap under the bark and blew a strip of bark off from top to bottom."],
			["ltntree2", "Another struck tree, split down the trunk. People sheltering under trees are hurt by side flashes and by the voltage in the ground around the roots."],
			["lps1", "A lightning rod gives the strike an easy path down the outside of a building instead."],
			["spd", "A surge protector at the panel deals with the part of a strike that comes in along the power line."]] },
		fltegc: { t: "Fault with a proper ground wire", d: "How a hot-to-metal fault starts, and the parts that make the breaker trip: the bare ground wire back to the panel and the breaker itself.", p: [
			["frayed", "Most faults start like this: insulation worn through where a cord bends or rubs, until bare copper touches something it shouldn't."],
			["washer", "A metal-cased appliance like a washing machine. If a loose hot wire inside touches the cabinet, the green ground wire in its cord carries the fault straight back to the panel."],
			["cable", "The bare copper wire in house cable is that ground path. Hot (black) to metal to bare copper to the panel's N–G bond is an all-metal loop, so hundreds of amps flow."],
			["brk1", "That big current trips the breaker in a fraction of a second. A breaker that trips again right after a reset is telling you there is a real fault: find it, don't keep resetting."],
			["burnt", "What arcing does when a fault or a loose connection is NOT cleared fast: a burnt, melted outlet. A scorched outlet needs an electrician."],
			["burnt2", "Another outlet blackened by arcing. Warm cover plates, a burning smell, buzzing or flickering are warning signs: switch that circuit off and call an electrician."]] },
		fltrod: { t: "Fault with only a ground rod", d: "A rod on its own can't trip a breaker: the fault current has to cross the soil back to the utility's earth, and the soil is far too resistive.", p: [
			["rod1", "A ground rod and clamp. Fine for lightning and for holding the system at earth's voltage, but it is not a return path for faults."],
			["washer", "If this washer's cabinet were grounded only to a rod in the yard, a hot-to-cabinet fault would push just a few amps through the soil. The breaker sees that as a normal load and stays on, and the cabinet sits at a dangerous voltage."],
			["gfci", "What would protect you here: a GFCI / RCD. It notices that current is leaking away (more going out on the hot than coming back on the neutral) and trips at 5 to 30 mA."],
			["tester", "A plug-in tester shows whether the round hole is really connected back to the panel, or only to something like a rod or nothing at all."]] },
		fltnone: { t: "No ground at all", d: "Old two-prong wiring, cheater adapters and broken ground pins leave metal cases with nowhere safe for a fault to go except through a person.", p: [
			["toaster", "An old toaster with bare heating wires on a metal frame, a two-wire cord and no earth, plugged straight into a light socket. If a wire touches the frame, the whole frame is live and nothing trips."],
			["cheater", "A 3-to-2 'cheater' adapter. Its little metal tab is meant to be screwed to a grounded cover plate; left loose, the appliance has no ground at all."],
			["badearth", "A socket whose earth clips look fine from the front, but behind it the earth is not properly connected. You can't see this without opening it or testing it."],
			["gfci", "If you have two-prong wiring, a GFCI outlet or breaker protects people even with no ground wire (it must be labelled 'No equipment ground')."],
			["tester", "Test before you trust: an outlet tester shows an 'open ground' in seconds."]] },
		lps: { t: "Lightning protection system", d: "Rods on the roof (air terminals), thick conductors down the outside walls, their own ground rods bonded to the house ground, and a surge protector at the panel.", p: [
			["lps1", "A lightning rod (air terminal) on the roof of an old Louisiana plantation house. It is the highest point, so a strike lands on it instead of the roof."],
			["lps3", "An air terminal at the end of a roof ridge, with the conductor clamped along the ridge."],
			["lps2", "A classic lightning rod with its thick conductor strap leading down."],
			["lps4", "A new down conductor running down a stone wall to the ground, with a protective cover at the bottom where people could touch it."],
			["lps5", "How the parts fit: air terminals on the roof (Opvanger), conductors along the ridge and down the wall (Geleider), and the ground connection at the bottom (Grondverbinding)."],
			["spd", "A surge protective device (SPD) for a breaker panel. It clips on a DIN rail (European style) or bolts into a North American panel like a breaker, and shorts big voltage spikes to ground in a few millionths of a second."]] },
		ufer: { t: "Ufer ground (concrete-encased / foundation electrode)", d: "Steel bars or a steel strip cast into the bottom of the footing, with a connection brought out to the main panel.", p: [
			["ufer1", "A foundation earth electrode being laid in a German excavation: the steel strip runs around the footing before the concrete is poured."],
			["ufer5", "Rebar mesh at the bottom of a footing hole, before the concrete. Rebar like this, near the bottom and tied together, is what the US code counts as a concrete-encased electrode."],
			["ufer2", "Where the foundation electrode comes out: a steel strip leaving the concrete inside a basement, with a clamp for the earthing wire."],
			["ufer3", "Close-up of the connection clamp on a foundation electrode strip."],
			["ufer4", "A main bonding bar connected to the foundation earth electrode: pipes and the electrical earth all land on this bar."],
			["rod1", "For comparison: an ordinary driven ground rod and clamp."]] },
		subpanel: { t: "Main panel and sub-panel", d: "A sub-panel is fed from the main panel. Its neutral and ground are kept separate: no bond there.", p: [["subpanel", "Two panels side by side, the left one with its cover off. When one feeds the other, only the first (main) panel has the N–G bond."]] },
		rod: { t: "Ground rod (earth electrode)", d: "A copper-coated steel rod driven into the soil (8 ft / 2.4 m is common), clamped to a bare copper wire that runs to the main panel.", p: [
			["rod1", "A home's earth rod with its brass clamp and the green-yellow earth wire (Australia). In North America the wire is usually bare copper."],
			["rod3", "A rod being driven next to a building. Most of it ends up below the ground, only the clamp shows."],
			["rod2", "New copper-bonded earth rods before they go into the ground."],
			["pipe", "A metal water pipe used as a grounding electrode, with a clamp and wire. Codes allow it only if the pipe runs underground for 10 ft (3 m) or more, and a rod is still required as a backup."]] },
		cable: { t: "Circuit wires and the ground wire (EGC)", d: "House cable has a black (hot), a white (neutral) and a bare copper wire (ground). The bare one goes to the round hole of the outlet and to any metal case.", p: [["cable", "Common house cable (\"Romex\", NM cable) stripped open: black = hot, white = neutral, bare copper = ground. The yellow jacket means 12-gauge wire for 20 A circuits; white jackets are 14-gauge for 15 A."]] },
		outlet: { t: "Outlets and the round ground hole", d: "Narrow slot = hot, wide slot = neutral, round hole = ground. The ground hole connects to the same green wire as a metal appliance case.", p: [
			["out515", "A standard North American outlet (NEMA 5-15): narrow slot hot, wide slot neutral, round hole ground."],
			["outs", "Outlets side by side: the ones with a T-shaped slot are 20 A (NEMA 5-20). Every one has the round ground hole."],
			["gfci", "A GFCI outlet (TEST / RESET buttons). It cuts the power in about 1/40 s if a few thousandths of an amp leak out of the loop, even with no ground wire at all."],
			["tester", "A plug-in outlet tester. Its lights show if the hot and neutral are swapped or if the round hole is not really grounded."]] },
		plugA: { t: "North America: Types A and B", d: "Type A has two flat blades (no ground), Type B adds the round ground pin.", p: [["plugA", "Top: a polarized North American 2-prong plug (Type A, NEMA 1-15), with one wider blade for the neutral. Bottom: a Europlug for comparison."], ["out515", "The Type B outlet: the round hole takes the ground pin."]] },
		plugF: { t: "Europe: Type F (Schuko) and Type C", d: "Two round pins (hot and neutral can go either way). The earth is the two metal clips at the sides of the socket.", p: [["sockF", "A Schuko socket: the two metal clips at the top and bottom of the recess are the earth."], ["plugF", "Schuko plug and socket: the clips on the plug's sides (2) touch the socket's earth clips (1) before the pins (4) go into the holes (3)."], ["plugA", "Bottom: a Europlug (Type C), thin, with no earth at all, used for small double-insulated things."], ["testerEU", "A plug-in socket tester for European outlets."]] },
		plugG: { t: "UK: Type G", d: "Three rectangular pins. The big top pin is earth; it also opens the shutters that cover the live and neutral holes.", p: [["plugG", "A UK plug and socket. The top (vertical) pin is earth."], ["plugG2", "A UK plug on a power adapter. The plugs also hold a fuse inside."]] },
		plugI: { t: "Australia / New Zealand: Type I", d: "Two slanted flat pins and a vertical bottom pin, which is earth.", p: [["plugI", "An Australian plug: the vertical pin is earth, the slanted ones live and neutral."], ["sockI", "An Australian socket with its plug."]] }
	};
	function credit(k) {
		var c = CR[k]; if (!c) return "";
		if (!c[3]) return "Photo: " + esc(c[0]) + " (" + esc(c[1]) + ")";
		var who = c[0] ? esc(c[0]) : "unknown author", lic = c[2] ? '<a href="' + c[2] + '" target="_blank" rel="noopener">' + esc(c[1]) + "</a>" : esc(c[1]);
		return 'Photo: <a href="' + c[3] + '" target="_blank" rel="noopener">' + who + ", Wikimedia Commons</a>, " + lic;
	}
	function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

	/* ---- viewer ---- */
	var box = null, cur = null, idx = 0, back = null;
	function build() {
		box = document.createElement("div"); box.className = "gr-lb"; box.id = "gr-lb"; box.hidden = true;
		box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-labelledby", "gr-lb-t");
		box.innerHTML = '<div class="gr-lb__in"><div class="gr-lb__top"><h3 id="gr-lb-t"></h3><button type="button" class="gr-lb__x" aria-label="Close">✕</button></div>' +
			'<p class="gr-lb__d"></p><div class="gr-lb__fig"><button type="button" class="gr-lb__nav gr-lb__prev" aria-label="Previous photo">‹</button><img alt=""><button type="button" class="gr-lb__nav gr-lb__next" aria-label="Next photo">›</button></div>' +
			'<p class="gr-lb__cap"></p><p class="gr-lb__cr"></p><div class="gr-lb__th"></div><div class="gr-lb__all"></div></div>';
		document.body.appendChild(box);
		box.addEventListener("click", function (e) {
			if (e.target === box || e.target.closest(".gr-lb__x")) return close();
			if (e.target.closest(".gr-lb__prev")) return step(-1);
			if (e.target.closest(".gr-lb__next")) return step(1);
			var t = e.target.closest("[data-i]"); if (t) { idx = +t.dataset.i; paint(); return; }
			var g = e.target.closest("[data-g]"); if (g) { open(g.dataset.g, 0); }
		});
		window.addEventListener("keydown", function (e) {
			if (!box || box.hidden) return;
			if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); close(); }
			else if (e.key === "ArrowLeft") { e.preventDefault(); step(-1); }
			else if (e.key === "ArrowRight") { e.preventDefault(); step(1); }
		}, true);
	}
	function step(d) { var n = PH[cur].p.length; idx = (idx + d + n) % n; paint(); }
	function paint() {
		var g = PH[cur], it = g.p[idx], k = it[0], c = CR[k] || [];
		box.querySelector("#gr-lb-t").textContent = g.t + (g.p.length > 1 ? "  (" + (idx + 1) + " of " + g.p.length + ")" : "");
		box.querySelector(".gr-lb__d").textContent = g.d;
		var img = box.querySelector("img"); img.src = IMG + k + ".jpg?v=1"; img.alt = it[1]; if (c[4]) { img.width = c[4]; img.height = c[5]; }
		box.querySelector(".gr-lb__cap").textContent = it[1];
		box.querySelector(".gr-lb__cr").innerHTML = credit(k);
		Array.prototype.forEach.call(box.querySelectorAll(".gr-lb__nav"), function (b) { b.hidden = g.p.length < 2; });
		box.querySelector(".gr-lb__th").innerHTML = g.p.length < 2 ? "" : g.p.map(function (p, i) { return '<button type="button" data-i="' + i + '"' + (i === idx ? ' aria-current="true"' : "") + ' aria-label="Photo ' + (i + 1) + '"><img src="' + IMG + p[0] + '.jpg?v=1" alt="" loading="lazy"></button>'; }).join("");
		box.querySelector(".gr-lb__all").innerHTML = '<span>More real photos:</span> ' + Object.keys(PH).filter(function (x) { return x !== cur; }).map(function (x) { return '<button type="button" data-g="' + x + '">' + esc(PH[x].t) + "</button>"; }).join("");
	}
	function open(key, i) {
		if (!PH[key]) return; if (!box) build();
		if (box.hidden) back = document.activeElement;
		cur = key; idx = i || 0; paint(); box.hidden = false; box.querySelector(".gr-lb__x").focus();
	}
	function close() { box.hidden = true; if (back && back.focus) try { back.focus(); } catch (e) {} }
	var TIPS = {
		found: ["Spark through the foundation", "The soil under the house has jumped to tens of thousands of volts, but the house wiring is still held at the far-away pole's voltage. The difference jumps the shortest gap: from the ground wire or the panel to the rebar, the water pipe or the wet concrete. It can crack concrete, melt the insulation of buried wires and start a fire inside a wall, and it sends a surge back into everything plugged in."],
		feet: ["You become the bridge", "Your feet stand on a floor that rose with the soil, while your hand touches something tied to the house wiring (an appliance, a tap, a metal box). The voltage between them drives current through your body: about 50 mA across the chest can stop the heart (ventricular fibrillation); it also causes deep burns, nerve damage and falls. This is why you stay off corded phones, out of the shower and away from taps during a storm."],
		flash: ["Side flash into the wiring", "Lightning that hits the roof jumps across air and wood to the nearest metal path down: wiring, plumbing, ducts. The jump is a huge arc that ignites the attic, and the current that gets into the wiring blows through outlets, switches and anything plugged in on its way to the panel and the ground."],
		outlet: ["Outlets and appliances blow up", "Thousands of amps rushing along the house wiring raise every metal part it touches to thousands of volts for a moment. Outlets arc over and can catch fire, electronics fry, and a person touching an appliance or a wired phone can be hit. A surge protector at the panel and bonding everything to one ground cut this a lot."],
		"case": ["Hot wire touching the metal case", "A loose or damaged hot wire touches the metal body of an appliance. With a ground wire back to the panel, a big current flows and the breaker trips in a fraction of a second. With only a ground rod or no ground at all, the breaker never trips and the case stays live: whoever touches it next carries the current through their body to the floor."]
	};
	var tip = null;
	function showTip(el) {
		var k = el.getAttribute("data-tip"), t = TIPS[k]; if (!t) return;
		if (!tip) { tip = document.createElement("div"); tip.className = "gr-tipbox"; tip.setAttribute("role", "dialog"); document.body.appendChild(tip); tip.addEventListener("click", function (e) { if (e.target.closest(".gr-tipx")) hideTip(); }); }
		tip.innerHTML = '<button type="button" class="gr-tipx" aria-label="Close">✕</button><h4>⚡ ' + esc(t[0]) + "</h4><p>" + esc(t[1]) + "</p>";
		tip.hidden = false; var r = el.getBoundingClientRect(), w = Math.min(340, window.innerWidth - 16);
		tip.style.width = w + "px"; var x = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2)), y = r.bottom + 8;
		tip.style.left = x + "px"; tip.style.top = y + "px";
		var h = tip.offsetHeight; if (y + h > window.innerHeight - 8) tip.style.top = Math.max(8, r.top - h - 8) + "px";
		tip.querySelector(".gr-tipx").focus();
	}
	function hideTip() { if (tip) tip.hidden = true; }
	window.addEventListener("keydown", function (e) { if (e.key === "Escape" && tip && !tip.hidden) { e.stopImmediatePropagation(); hideTip(); } }, true);
	window.addEventListener("scroll", hideTip, { passive: true });
	document.addEventListener("pointerdown", function (e) { if (tip && !tip.hidden && !e.target.closest(".gr-tipbox") && !e.target.closest("[data-tip]")) hideTip(); }, true);
	window.MESGndPhotos = { open: open, groups: PH, tip: showTip };
	/* one "Real photos for this scenario" button under the house picture, following the scenario chips */
	var SCPH = { normal: ["panel", "the main panel"], egc: ["fltegc", "a fault with a proper ground wire"], rod: ["fltrod", "a fault with only a ground rod"], none: ["fltnone", "no ground at all"], light: ["ltn", "lightning and ground rods"], lightnr: ["ltn", "lightning"], hitp: ["lps", "lightning rods"], hitn: ["lps", "lightning protection"] };
	function scBtn() {
		var b = document.getElementById("gr-scph"), on = document.querySelector("#gr-sc .is-on"); if (!b || !on) return;
		var m = SCPH[on.dataset.sc] || SCPH.normal; b.dataset.ph = m[0]; b.textContent = "📷 Real photos: " + m[1];
	}
	var capEl = document.getElementById("gr-cap"); if (capEl) new MutationObserver(scBtn).observe(capEl, { childList: true, subtree: true, characterData: true });
	setTimeout(scBtn, 0);

	/* ---- clicks: [data-ph] buttons anywhere in the tool, and parts of the house picture (a tap, not a drag) ---- */
	var down = null;
	document.addEventListener("pointerdown", function (e) { var t = e.target.closest && e.target.closest("#gr-svg [data-ph], #gr-svg [data-tip]"); down = t ? { el: t, x: e.clientX, y: e.clientY } : null; }, true);
	document.addEventListener("pointerup", function (e) {
		if (!down) return; var d = down; down = null;
		if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 7) { if (d.el.hasAttribute("data-tip")) showTip(d.el); else open(d.el.getAttribute("data-ph"), 0); }
	}, true);
	root.addEventListener("click", function (e) { var b = e.target.closest("[data-ph]"); if (b && !b.closest("#gr-svg")) { e.preventDefault(); open(b.getAttribute("data-ph"), 0); } });
	root.addEventListener("keydown", function (e) { if ((e.key === "Enter" || e.key === " ") && e.target.closest && e.target.closest("#gr-svg [data-tip]")) { e.preventDefault(); showTip(e.target.closest("[data-tip]")); return; }
		if ((e.key === "Enter" || e.key === " ") && e.target.closest && e.target.closest("#gr-svg [data-ph]")) { e.preventDefault(); open(e.target.closest("[data-ph]").getAttribute("data-ph"), 0); } });

	/* show / hide the camera badges on the picture (saved) */
	var tg = document.getElementById("gr-camtg"), house = document.getElementById("gr-house"), KEYC = "mes-grounding-rod-simulator:cams";
	function setCams(on) { house.classList.toggle("gr-nocams", !on); if (tg) tg.setAttribute("aria-pressed", on ? "true" : "false"); }
	var on0 = true; try { on0 = localStorage.getItem(KEYC) !== "0"; } catch (e) {}
	if (house) setCams(on0);
	if (tg) tg.onclick = function () { var on = house.classList.contains("gr-nocams"); setCams(on); try { if (on) localStorage.removeItem(KEYC); else localStorage.setItem(KEYC, "0"); } catch (e) {} };
})();

/* MES Grounding Rod Simulator -- "How a breaker works": animated thermal-magnetic breaker (#gr-bk).
   Uses MESGnd.tripTime (same coarse trip model as the Shock & faults tab) and the fault currents app.js puts in window.MESGndLast. */
(function () {
	"use strict";
	var box = document.getElementById("gr-bk"); if (!box || !window.MESGnd) return;
	var G = window.MESGnd, $ = function (id) { return document.getElementById(id); };
	var svg = $("gr-bk-svg"), sl = $("gr-bk-i"), ratingSel = $("gr-bk-in");
	var S = { I: 10, In: 15, heat: 0, plunge: 0, tripped: false, by: "", t: 0, run: true, last: 0, flash: 0 };
	function lmap(v) { return Math.exp(Math.log(0.5) + v / 1000 * (Math.log(600) - Math.log(0.5))); }      /* slider 0..1000 -> 0.5..600 A (log) */
	function linv(I) { return Math.round((Math.log(I) - Math.log(0.5)) / (Math.log(600) - Math.log(0.5)) * 1000); }
	function fmtA(I) { return I >= 100 ? Math.round(I) + " A" : I >= 10 ? I.toFixed(1).replace(/\.0$/, "") + " A" : I.toFixed(2).replace(/0$/, "") + " A"; }
	function fmtT(t) { if (!isFinite(t)) return "never"; if (t < 0.1) return Math.round(t * 1000) + " ms (" + Math.max(1, Math.round(t * 60)) + " cycle" + (Math.round(t * 60) > 1 ? "s" : "") + ")"; if (t < 60) return t.toFixed(t < 10 ? 1 : 0) + " s"; return (t / 60).toFixed(t < 600 ? 1 : 0) + " min"; }
	function trip() { return G.tripTime(S.I, S.In, "std"); }
	function presets() {
		var L = window.MESGndLast, f = L && L.f, rod = f && f[1] ? f[1].I : 3, bond = f && f[0] ? f[0].I : 240;
		var b = $("gr-bk-pre"); if (!b) return;
		b.querySelector('[data-a="rod"]').dataset.i = rod.toFixed(2); b.querySelector('[data-a="rod"] b').textContent = fmtA(rod);
		b.querySelector('[data-a="bond"]').dataset.i = bond.toFixed(1); b.querySelector('[data-a="bond"] b').textContent = fmtA(bond);
		b.querySelector('[data-a="over"]').dataset.i = (S.In * 2.5).toFixed(1); b.querySelector('[data-a="over"] b').textContent = fmtA(S.In * 2.5);
	}
	function setI(I, keep) { S.I = I; sl.value = linv(I); if (!keep) reset(true); paint(); }
	function reset(soft) { S.tripped = false; S.by = ""; S.heat = soft ? Math.min(S.heat, 0.4) : 0; S.plunge = 0; S.t = 0; S.flash = 0; paint(); }
	/* one frame of simulated time: heat creeps toward the trip point at the rate the trip curve gives; the magnet acts at once above ~10x */
	function step(dt) {
		if (S.tripped) { S.flash = Math.max(0, S.flash - dt * 3); return 1; }
		var tt = trip(), m = S.I / S.In, k = 1;
		if (!tt.trips) { S.heat = Math.max(0, S.heat - dt / 40); S.plunge = 0; return 1; }
		if (tt.t <= 0.05) { k = 0.02; S.t = Math.min(tt.t, S.t); S.plunge = Math.min(1, S.plunge + dt * k / 0.02); S.t += dt * k; if (S.plunge >= 1) { S.tripped = true; S.by = "mag"; S.flash = 1; } return k; }
		k = Math.max(1, tt.t / 6);                       /* show any trip in about 6 s of real time */
		S.t += dt * k; S.heat = Math.min(1, S.heat + dt * k / tt.t * (m >= 2 && tt.t < 1 ? 1 : 1));
		if (tt.t < 1) S.plunge = Math.min(0.9, (m - 3) / 7); else S.plunge = 0;
		if (S.heat >= 1) { S.tripped = true; S.by = tt.t < 1 ? "mag" : "heat"; S.flash = 1; }
		return k;
	}
	function paint() {
		var tt = trip(), m = S.I / S.In;
		/* moving parts */
		var bend = S.heat * 26, flow = !S.tripped && S.I > 0;
		$("gr-bk-bi").setAttribute("d", "M372 236 C 372 196, " + (372 + bend * 0.6) + " 168, " + (372 + bend) + " 132");
		$("gr-bk-plg").setAttribute("transform", "translate(0 " + (-S.plunge * 22).toFixed(1) + ")");
		$("gr-bk-arm").setAttribute("transform", "rotate(" + (S.tripped ? 26 : 0) + " 330 108)");
		$("gr-bk-hdl").setAttribute("transform", "rotate(" + (S.tripped ? 0 : -32) + " 250 48)");
		$("gr-bk-spark").style.opacity = S.flash > 0.05 ? S.flash : 0;
		$("gr-bk-path").classList.toggle("gr-bk-on", flow); $("gr-bk-path").style.strokeWidth = flow ? Math.min(9, 2 + Math.log(1 + S.I) * 1.2) : 3;
		$("gr-bk-path").style.animationDuration = flow ? Math.max(0.15, 2.4 / Math.log(2 + S.I)) + "s" : "0s";
		var hc = Math.round(S.heat * 255); $("gr-bk-bi").style.stroke = "rgb(" + (120 + hc / 2 | 0) + "," + (110 - hc / 3 | 0) + "," + (100 - hc / 3 | 0) + ")";
		$("gr-bk-coil").classList.toggle("gr-bk-hot", tt.trips && tt.t < 1 && !S.tripped);
		$("gr-bk-heatbar").setAttribute("width", (S.heat * 120).toFixed(1));
		$("gr-bk-state").textContent = S.tripped ? "TRIPPED" : "ON";
		$("gr-bk-state").setAttribute("class", "gr-bk-st " + (S.tripped ? "gr-bk-st-off" : "gr-bk-st-on"));
		/* readouts */
		$("gr-bk-iv").textContent = fmtA(S.I) + " (" + (m < 0.995 ? m.toFixed(2) : m.toFixed(m < 10 ? 1 : 0)) + " × the " + S.In + " A rating)";
		var what;
		if (!tt.trips) what = m < 0.8 ? "Normal load. The strip stays cool, the magnet is too weak to pull. The breaker stays on forever." : "Close to the rating. The strip warms a little, but a breaker is made to carry its rating all day without tripping.";
		else if (tt.t <= 0.05) what = "Huge current: the electromagnet snaps the latch at once. The bimetal never gets time to warm up.";
		else if (tt.t < 1) what = "Big current: the magnet pulls hard and the strip heats fast. It trips in under a second.";
		else what = "Overload: the magnet is too weak, but the bimetal strip heats up, bends and trips the latch. The more current, the sooner.";
		$("gr-bk-what").textContent = what;
		$("gr-bk-tt").textContent = tt.trips ? fmtT(tt.t) : "does not trip";
		$("gr-bk-el").textContent = S.tripped ? ("tripped after " + fmtT(S.t) + (S.by === "mag" ? ", by the magnet" + (S.t < 0.1 ? " (shown in slow motion)" : "") : ", by the bimetal strip")) : (tt.trips && tt.t > 0.05 ? fmtT(S.t) + " so far" + (tt.t > 6 ? " (shown " + Math.round(tt.t / 6) + "× faster)" : "") : "");
	}
	var vis = true;
	function loop(ts) {
		var dt = S.last ? Math.min(0.1, (ts - S.last) / 1000) : 0; S.last = ts;
		if (vis && box.closest("details") && box.closest("details").open) { step(dt); paint(); }
		requestAnimationFrame(loop);
	}
	sl.addEventListener("input", function () { S.I = lmap(+sl.value); if (S.tripped) { paint(); return; } paint(); });
	ratingSel.addEventListener("change", function () { S.In = +ratingSel.value; presets(); reset(); });
	$("gr-bk-reset").onclick = function () { reset(); };
	$("gr-bk-pre").addEventListener("click", function (e) { var b = e.target.closest("button[data-i]"); if (!b) return; S.heat = 0; setI(+b.dataset.i); });
	document.addEventListener("mes-gnd-fault", presets);
	document.addEventListener("visibilitychange", function () { vis = !document.hidden; S.last = 0; });
	window.MESGndBreaker = { step: function (s) { var n = Math.round(s / 0.05); for (var i = 0; i < n; i++) step(0.05); paint(); return S; }, state: S };
	S.I = 10; sl.value = linv(10); presets(); paint(); requestAnimationFrame(loop);
})();

/* MES Grounding Rod Simulator -- Static tab visuals: walking person that charges up, spark on touching a grounded doorknob, decay chart, spark-energy vs ignition chart. */
(function () {
	"use strict";
	var $ = function (id) { return document.getElementById(id); };
	if (!$("gr-st") || !window.MESGnd) return;
	var G = window.MESGnd, NS = "http://www.w3.org/2000/svg";
	var MAX = { carpet: [35000, 1500], vinyl: [12000, 250], esd: [120, 50] };       /* [10% RH, 80% RH] typical walking voltage */
	var st = { V: 0, x: 60, walking: 0, phase: 0, spark: 0, lastStep: 0 };
	function num(s) { var x = Number(String(s).replace(/[\s,]/g, "")); return isFinite(x) ? x : NaN; }
	function maxV() { var m = MAX[$("gr-st-fl").value], rh = +$("gr-st-rh").value, f = (rh - 10) / 70; return Math.exp(Math.log(m[0]) * (1 - f) + Math.log(m[1]) * f); }
	function C() { return (num($("gr-sC").value) || 150) * 1e-12; }
	function fmtV(v) { return v >= 1000 ? (v / 1000).toFixed(v >= 10000 ? 0 : 1) + " kV" : Math.round(v) + " V"; }
	function dk() { return document.body.classList.contains("dark-mode"); }
	function charges() {
		var g = $("gr-st-q"), n = Math.min(24, Math.round(Math.sqrt(st.V / 120))); g.innerHTML = "";
		for (var i = 0; i < n; i++) { var a = i * 2.39996, r = 10 + 7 * Math.sqrt(i), t = document.createElementNS(NS, "text"); t.setAttribute("x", (Math.cos(a) * r * 0.9).toFixed(1)); t.setAttribute("y", (-80 + Math.sin(a) * r * 1.6).toFixed(1)); t.setAttribute("class", "gr-st-plus"); t.textContent = "+"; g.appendChild(t); }
	}
	function paint() {
		$("gr-st-man").setAttribute("transform", "translate(" + st.x.toFixed(1) + " 250) scale(1.3)");
		var sw = st.walking ? Math.sin(st.phase) * 14 : 0;
		$("gr-st-l1").setAttribute("x2", (-sw).toFixed(1)); $("gr-st-l2").setAttribute("x2", sw.toFixed(1));
		var reach = st.x > 280; $("gr-st-arm").setAttribute("x2", reach ? 30 : 22); $("gr-st-arm").setAttribute("y2", reach ? -92 : -66);
		$("gr-st-v").textContent = fmtV(st.V) + " on you";
		var E = 0.5 * C() * st.V * st.V;
		$("gr-st-spark").setAttribute("d", st.spark > 0 ? "M" + (st.x + 39) + " 130 L" + (st.x + 44) + " 142 L" + (st.x + 40) + " 146 L342 150" : "");
		$("gr-st-spark").style.opacity = st.spark; $("gr-st-spark").style.strokeWidth = 1.5 + Math.min(6, Math.log10(1 + E * 1e6));
		$("gr-st-floorl").textContent = $("gr-st-fl").selectedOptions[0].textContent.toLowerCase();
		charges();
	}
	function msg(t) { $("gr-st-msg").textContent = t; }
	function loop(ts) {
		var dt = st.lastStep ? Math.min(0.05, (ts - st.lastStep) / 1000) : 0; st.lastStep = ts;
		if (st.walking) {
			st.x += dt * 70 * st.walking; st.phase += dt * 11;
			var vm = maxV(); st.V += (vm - st.V) * dt * 0.9;
			if (st.x > 270 && st.walking > 0) { st.walking = 0; msg("Charged to about " + fmtV(st.V) + ". Now touch the doorknob."); }
			if (st.x < 60 && st.walking < 0) { st.x = 60; st.walking = 0; }
		} else if ($("gr-st-fl").value === "esd") st.V *= Math.exp(-dt * 3);
		if (st.spark > 0) st.spark = Math.max(0, st.spark - dt * 2.5);
		paint(); requestAnimationFrame(loop);
	}
	$("gr-st-walk").onclick = function () { if (st.x > 250) st.x = 60; st.walking = 1; st.V = Math.min(st.V, 50); msg("Walking… every step rubs charge off the floor."); };
	$("gr-st-touch").onclick = function () {
		st.walking = 0; st.x = Math.max(st.x, 292);
		var V = st.V, E = 0.5 * C() * V * V;
		if (V < 500) { msg("Nothing to feel: only " + fmtV(V) + "."); st.V = 0; paint(); return; }
		st.spark = 1; st.V = 0;
		msg(V < 3000 ? "A tiny spark you don't feel (" + fmtV(V) + ", " + (E * 1000).toFixed(2) + " mJ)." : V < 8000 ? "ZAP! You feel it (" + fmtV(V) + ", " + (E * 1000).toFixed(1) + " mJ)." : "ZAP! A visible, audible spark (" + fmtV(V) + ", " + (E * 1000).toFixed(1) + " mJ).");
		paint();
	};
	$("gr-st-use").onclick = function () { var v = Math.round(st.V || maxV()), el = $("gr-sV"); el.value = v; el.dispatchEvent(new Event("input", { bubbles: true })); charts(); };
	$("gr-st-rh").oninput = function () { $("gr-st-rhv").textContent = this.value + "%"; };
	$("gr-st-fl").onchange = function () { paint(); };
	/* charts */
	function canvas(id) { var c = $(id), r = c.getBoundingClientRect(), d = window.devicePixelRatio || 1, w = Math.max(280, r.width || 560), h = Math.round(w * 0.43); c.width = w * d; c.height = h * d; c.style.height = h + "px"; var x = c.getContext("2d"); x.setTransform(d, 0, 0, d, 0, 0); return { x: x, w: w, h: h }; }
	function charts() {
		var V0 = num($("gr-sV").value), Cv = C(), opt = $("gr-sR"), Rp = null;
		var tauTxt = $("gr-sTs").textContent; /* reuse the tab's own result: tau shown as "τ = R × C = ..."; recompute from the select's index */
		try { Rp = window.MESGndSPATH ? window.MESGndSPATH[+opt.value][1] : null; } catch (e) {}
		if (!(V0 > 0)) return;
		var fg = dk() ? "#e6e8ec" : "#223", grc = dk() ? "#3a3f48" : "#dde2e8", ac = "#a16207";
		/* decay */
		var c = canvas("gr-st-decay"), x = c.x, L = 56, B = 34, T = 12, Rm = 12, W = c.w - L - Rm, H = c.h - T - B;
		x.clearRect(0, 0, c.w, c.h); x.font = "12px system-ui,sans-serif";
		var tau = Rp ? Rp * Cv : NaN;
		if (!isFinite(tau)) { x.fillStyle = fg; x.fillText("Pick a path to ground above.", L, T + 20); }
		else {
			var tmax = 5 * tau, Y = function (v) { return T + H - v / V0 * H; }, X = function (t) { return L + t / tmax * W; };
			x.strokeStyle = grc; x.fillStyle = fg; x.lineWidth = 1;
			for (var i = 0; i <= 5; i++) { var xx = X(i * tau); x.beginPath(); x.moveTo(xx, T); x.lineTo(xx, T + H); x.stroke(); x.textAlign = "center"; x.fillText(i ? i + "τ" : "0", xx, T + H + 16); }
			x.fillText("time (τ = " + durTxt(tau) + ")", L + W / 2, c.h - 2);
			x.textAlign = "right"; for (var j = 0; j <= 4; j++) { var v = V0 * j / 4, yy = Y(v); x.beginPath(); x.moveTo(L, yy); x.lineTo(L + W, yy); x.stroke(); x.fillText(fmtV(v), L - 4, yy + 4); }
			[[3000, "feel it"], [100, "100 V"]].forEach(function (k) { if (k[0] < V0) { var yy = Y(k[0]); x.setLineDash([5, 4]); x.strokeStyle = "#ef4444"; x.beginPath(); x.moveTo(L, yy); x.lineTo(L + W, yy); x.stroke(); x.setLineDash([]); x.textAlign = "right"; x.fillStyle = "#ef4444"; x.fillText(k[1], L + W - 2, yy - 4); x.fillStyle = fg; x.strokeStyle = grc; } });
			x.strokeStyle = ac; x.lineWidth = 3; x.beginPath(); for (var k2 = 0; k2 <= 100; k2++) { var t = tmax * k2 / 100; var px = X(t), py = Y(V0 * Math.exp(-t / tau)); if (k2) x.lineTo(px, py); else x.moveTo(px, py); } x.stroke();
		}
		/* ignition */
		var rows = [].map.call(document.querySelectorAll("#gr-mie tbody tr"), function (tr) { return [tr.cells[0].textContent, parseFloat(tr.cells[1].textContent.replace(/,/g, ""))]; }).filter(function (r) { return r[1] > 0; });
		var E = 0.5 * Cv * V0 * V0 * 1000, d = canvas("gr-st-mie"), y = d.x; y.clearRect(0, 0, d.w, d.h); y.font = "12px system-ui,sans-serif";
		var L2 = Math.min(190, d.w * 0.38), W2 = d.w - L2 - 14, lo = -3, hi = 3, X2 = function (mj) { return L2 + (Math.log10(Math.max(1e-3, Math.min(1e3, mj))) - lo) / (hi - lo) * W2; }, rh = (d.h - 30) / Math.max(1, rows.length);
		y.strokeStyle = grc; y.fillStyle = fg; y.textAlign = "center";
		for (var e = lo; e <= hi; e++) { var gx = X2(Math.pow(10, e)); y.beginPath(); y.moveTo(gx, 4); y.lineTo(gx, d.h - 24); y.stroke(); y.fillText(e < 0 ? Math.pow(10, e).toFixed(-e) : String(Math.pow(10, e)), gx, d.h - 8); }
		rows.forEach(function (r, i) { var yy = 6 + i * rh, can = E >= r[1]; y.fillStyle = can ? "#ef4444" : (dk() ? "#4ade80" : "#16a34a"); y.fillRect(L2, yy + rh * 0.2, X2(r[1]) - L2, rh * 0.6); y.fillStyle = fg; y.textAlign = "right"; y.fillText(r[0].length > 28 ? r[0].slice(0, 27) + "…" : r[0], L2 - 6, yy + rh * 0.62); });
		var ex = X2(E); y.strokeStyle = ac; y.lineWidth = 3; y.beginPath(); y.moveTo(ex, 2); y.lineTo(ex, d.h - 24); y.stroke(); y.lineWidth = 1; y.fillStyle = ac; y.textAlign = ex > d.w - 90 ? "right" : "left"; y.font = "bold 12px system-ui,sans-serif"; y.fillText("your spark " + (E >= 1 ? E.toFixed(1) : E.toPrecision(2)) + " mJ", ex + (ex > d.w - 90 ? -5 : 5), 14);
	}
	function durTxt(t) { return t < 1e-3 ? (t * 1e6).toPrecision(2) + " µs" : t < 1 ? (t * 1e3).toPrecision(2) + " ms" : t < 120 ? t.toPrecision(2) + " s" : t < 7200 ? (t / 60).toPrecision(2) + " min" : (t / 3600).toPrecision(2) + " h"; }
	["gr-sC", "gr-sV", "gr-sR", "gr-sobj"].forEach(function (id) { var el = $(id); if (el) { el.addEventListener("input", function () { setTimeout(charts, 0); }); el.addEventListener("change", function () { setTimeout(charts, 0); }); } });
	new MutationObserver(function () { setTimeout(charts, 0); }).observe($("gr-mie"), { childList: true });
	new MutationObserver(charts).observe(document.body, { attributes: true, attributeFilter: ["class"] });
	var lastW = 0; if (window.ResizeObserver) new ResizeObserver(function (en) { var w = Math.round(en[0].contentRect.width); if (w !== lastW) { lastW = w; requestAnimationFrame(charts); } }).observe($("gr-st"));
	paint(); requestAnimationFrame(loop); setTimeout(charts, 50);
	window.MESGndStatic = { charts: charts, state: st };
})();

/* MES Grounding Rod Simulator -- Ufer tab extras: rod vs Ufer comparison numbers, and Fill window / Full screen for any .gr-fullable card. */
(function () {
	"use strict";
	var $ = function (id) { return document.getElementById(id); };
	if (!$("gr")) return;
	function num(s) { var x = parseFloat(String(s).replace(/,/g, "")); return isFinite(x) ? x : NaN; }
	function upd() {
		if (!$("gr-ucsvg")) return;
		$("gr-uc-r1").textContent = $("gr-uR1") ? $("gr-uR1").textContent : "–";
		$("gr-uc-r2").textContent = $("gr-uR") ? $("gr-uR").textContent : "–";
		var L = num($("gr-ulen").value), lu = $("gr-ulu").value, w = num($("gr-uw").value) / 100, t = num($("gr-ut").value) / 100;
		if (lu === "ft") L *= 0.3048;
		var a2 = L * (w + 2 * t), a1 = Math.PI * 0.0159 * 2.44;
		if (isFinite(a2)) $("gr-uc-a2").textContent = "≈ " + (a2 >= 10 ? Math.round(a2) : a2.toFixed(1)) + " m² (" + Math.round(a2 / a1) + "× the rod)";
		$("gr-uc-a1").textContent = "≈ " + a1.toFixed(2) + " m² of soil";
	}
	["gr-usoil", "gr-urho", "gr-urc", "gr-ushape", "gr-ulen", "gr-ulu", "gr-usteel", "gr-ubars", "gr-uw", "gr-ut", "gr-ub", "gr-uvb"].forEach(function (id) { var el = $(id); if (el) { el.addEventListener("input", function () { setTimeout(upd, 0); }); el.addEventListener("change", function () { setTimeout(upd, 0); }); } });
	if ($("gr-uR")) new MutationObserver(upd).observe($("gr-uR"), { childList: true, characterData: true, subtree: true });
	setTimeout(upd, 60);
	/* Fill window / Full screen */
	var cur = null;
	function label(card) { var w = card.querySelector('[data-full="win"]'), f = card.querySelector('[data-full="fs"]'); if (w) w.textContent = card.classList.contains("gr-full") && !document.fullscreenElement ? "✕ Close" : "⤢ Fill window"; if (f) f.textContent = document.fullscreenElement === card ? "✕ Exit full screen" : "⛶ Full screen"; }
	function win(card, on) { card.classList.toggle("gr-full", on); document.documentElement.style.overflow = on ? "hidden" : ""; cur = on ? card : null; label(card); window.dispatchEvent(new Event("resize")); }
	document.addEventListener("click", function (e) {
		var b = e.target.closest("[data-full]"); if (!b) return; var card = b.closest(".gr-fullable"); if (!card) return;
		if (b.dataset.full === "win") { if (document.fullscreenElement) document.exitFullscreen(); win(card, !card.classList.contains("gr-full")); }
		else if (document.fullscreenElement === card) document.exitFullscreen();
		else if (card.requestFullscreen) { if (cur) win(cur, false); card.requestFullscreen().catch(function () { win(card, true); }); }
		else win(card, true);
	});
	document.addEventListener("fullscreenchange", function () { [].forEach.call(document.querySelectorAll(".gr-fullable"), label); window.dispatchEvent(new Event("resize")); });
	document.addEventListener("keydown", function (e) { if (e.key === "Escape" && cur && !document.querySelector(".gr-lb:not([hidden])")) win(cur, false); });
})();

/* MES Grounding & Ground Rod Simulator -- UI (maths in lib.js, global MESGnd). State: localStorage "mes-grounding-rod-simulator:v1"; links ?tab=&rho=&L=&d=&n=&s=&t= */
(function () {
	"use strict";
	var $ = function (id) { return document.getElementById(id); };
	var root = $("gr"); if (!root) return;
	var G = window.MESGnd, KEY = "mes-grounding-rod-simulator:v1", FT = 0.3048;
	function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function sget() { try { return JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { return {}; } }
	function sset(o) { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) {} }
	function num(s) { s = String(s).trim().replace(/\s/g, ""); if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, ""); else s = s.replace(",", "."); var x = Number(s); return isFinite(x) && s !== "" ? x : NaN; }
	function sig(x, n) { if (x === 0) return "0"; var a = Math.abs(x); n = n || 3; if (a >= 1e5 || a < 1e-2) { var e = x.toExponential(n - 1).split("e"); return e[0] + " × 10" + sup(+e[1]); } return Number(x.toPrecision(n)).toLocaleString(undefined, { maximumFractionDigits: 6 }); }
	function sup(n) { var m = { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" }; return String(n).split("").map(function (c) { return m[c] || c; }).join(""); }
	function si(x, u, n) { var a = Math.abs(x); if (!isFinite(x)) return "–"; var P = [[1e9, "G"], [1e6, "M"], [1e3, "k"], [1, ""], [1e-3, "m"], [1e-6, "µ"], [1e-9, "n"], [1e-12, "p"]]; for (var i = 0; i < P.length; i++) if (a >= P[i][0] * 0.9995 || i === P.length - 1) return sig(x / P[i][0], n || 3) + " " + P[i][1] + u; return sig(x, n) + " " + u; }
	function dur(t) { if (!isFinite(t)) return "never"; if (t < 1e-3) return si(t, "s"); if (t < 60) return sig(t, 3) + " s"; if (t < 3600) return sig(t / 60, 3) + " min"; if (t < 86400) return sig(t / 3600, 3) + " h"; if (t < 3.15e7) return sig(t / 86400, 3) + " days"; return sig(t / 3.15e7, 3) + " years"; }

	var q = new URLSearchParams(location.search), saved = sget(), fromLink = q.has("rho") || q.has("L") || q.has("n");
	function pick(k, ok, d) { var v = q.has(k) ? q.get(k) : (!fromLink ? saved[k] : null); return v != null && v !== "" && ok(v) ? v : d; }
	var S = {
		tab: q.get("tab") && /^(rod|fault|light|static|rules|ufer)$/.test(q.get("tab")) ? q.get("tab") : (saved.tab || "rod"),
		soil: pick("soil", function (v) { return G.SOILS.some(function (s) { return s.id === v; }); }, "loam"),
		rho: pick("rho", function (v) { return num(v) > 0; }, "100"), L: pick("L", function (v) { return num(v) > 0; }, "2.4"), lu: pick("lu", function (v) { return v === "m" || v === "ft"; }, "m"),
		d: pick("d", function (v) { return G.DIAS.some(function (s) { return s.id === v; }); }, "d58"), n: pick("n", function (v) { return num(v) >= 1; }, "1"),
		sp: pick("s", function (v) { return num(v) > 0; }, "2.4"), su: "m", t: pick("t", function (v) { return num(v) > 0; }, "25"),
		u: Object.assign({ soil: "sanddry", rho: "2000", rc: "50", shape: "line", len: "20", lu: "ft", steel: "reb4", bars: "1", w: "40", t: "30", b: "75", vb: false }, saved.u || {}),
		reg: saved.reg || "us", show: Object.assign({ pic: true, "in": true, res: true, more: true }, saved.show || {})
	};
	/* ---- regions (summaries; hedged on the page) ---- */
	var REGSRC = {"us": [["NFPA 70 (NEC), free read-only access", "https://link.nfpa.org/free-access/publications/70/2023"], ["NFPA 70 information page (latest edition)", "https://www.nfpa.org/codes-and-standards/nfpa-70-standard-development/70"], ["NFPA 780, lightning protection", "https://www.nfpa.org/product/nfpa-780-standard/p0780code"], ["Overview: National Electrical Code (Wikipedia)", "https://en.wikipedia.org/wiki/National_Electrical_Code"]], "ca": [["CSA C22.1, Canadian Electrical Code (CSA Group store)", "https://www.csagroup.org/store/product/CSA%20C22.1:24/"], ["Ontario: Electrical Safety Authority, code and bulletins", "https://www.esasafe.com/contractors/electrical-safety-code/"], ["B.C.: Technical Safety BC", "https://www.technicalsafetybc.ca/"], ["Overview: Canadian Electrical Code (Wikipedia)", "https://en.wikipedia.org/wiki/Canadian_Electrical_Code"]], "uk": [["BS 7671, IET Wiring Regulations", "https://electrical.theiet.org/bs-7671/"], ["HSE: electricity at work", "https://www.hse.gov.uk/electricity/index.htm"], ["Overview: BS 7671 (Wikipedia)", "https://en.wikipedia.org/wiki/BS_7671"]], "au": [["AS/NZS 3000:2018, Wiring Rules (Standards Australia)", "https://www.standards.org.au/standards-catalogue/standard-details?designation=as-nzs-3000-2018"], ["AS/NZS 1768:2021, lightning protection", "https://www.standards.org.au/standards-catalogue/standard-details?designation=as-nzs-1768-2021"], ["Overview: AS/NZS 3000 (Wikipedia)", "https://en.wikipedia.org/wiki/AS/NZS_3000"]], "eu": [["Overview: IEC 60364 (Wikipedia)", "https://en.wikipedia.org/wiki/IEC_60364"], ["DKE (German standards body for DIN VDE / DIN 18014)", "https://www.din.de/en/getting-involved/standards-committees/dke"], ["Earthing systems TN / TT / IT explained (Wikipedia)", "https://en.wikipedia.org/wiki/Earthing_system"]], "vn": [["Vietnam national standards database (search TCVN 7447)", "https://tieuchuan.vsqi.gov.vn"], ["EVN, the national power company", "https://evn.com.vn"], ["Overview: IEC 60364, which TCVN 7447 follows (Wikipedia)", "https://en.wikipedia.org/wiki/IEC_60364"]], "iec": [["Overview: IEC 60364 (Wikipedia)", "https://en.wikipedia.org/wiki/IEC_60364"], ["Earthing systems TN / TT / IT explained (Wikipedia)", "https://en.wikipedia.org/wiki/Earthing_system"], ["Residual-current devices (RCD / GFCI) (Wikipedia)", "https://en.wikipedia.org/wiki/Residual-current_device"]]};
	var REG = [
		{ id: "us", name: "United States (NEC / NFPA 70)", sys: "Neutral and ground are tied together at the main panel only. A grounding electrode system is required; all electrodes present must be bonded together.", items: [
			["Rod size", "A rod electrode is at least 8 ft (2.44 m) long, in contact with the soil for its whole length, and at least 5/8 in (15.9 mm) steel, or 1/2 in (12.7 mm) if listed (NEC 250.52, 250.53)."],
			["One rod or two", "A single rod, pipe or plate must be supplemented by another electrode unless it is shown to measure 25 Ω or less. In practice two rods are usually installed and no resistance test is made (NEC 250.53(A)(2))."],
			["Spacing", "Rods used to meet the requirement are at least 6 ft (1.8 m) apart (NEC 250.53)."],
			["Other electrodes", "A concrete-encased electrode (Ufer: 20 ft of ½ in rebar or #4 bare copper in the footing) and metal water pipe in contact with earth for 10 ft or more must be used when present, and bonded to the rods."],
			["Ground wire", "If a rod is the only electrode, the wire to it need not be larger than #6 copper (NEC 250.66(A))."],
			["Other safety rules", "GFCI protection in kitchens, bathrooms, garages, outdoors, basements and more (210.8); AFCI in living areas; a surge-protective device at the service for dwellings (230.67, since 2020); an intersystem bonding termination for cable/phone/antenna (250.94)."]] },
		{ id: "ca", name: "Canada (CSA C22.1, CEC)", sys: "Neutral bonded to ground at the service. Section 10 covers grounding and bonding.", items: [
			["Rods", "Where rods are the electrode, the code calls for two rods about 3 m (10 ft) long driven full length, spaced at least 3 m apart and bonded together (Rule 10-700/10-702; older editions said 2 m spacing, and provinces amend it)."],
			["Resistance", "No resistance test is normally required for dwellings."],
			["Other electrodes", "A plate, a concrete-encased electrode or the metal water pipe may be used or added where the code allows."],
			["Other safety rules", "GFCIs for bathrooms, outdoors, garages and kitchens counters; AFCIs in bedrooms; surge protection is a utility/provincial matter. Electrical work needs a permit and inspection."]] },
		{ id: "uk", name: "United Kingdom (BS 7671, IET Wiring Regulations)", sys: "Most homes are TN-C-S (PME): the supplier gives you an earth terminal, so no rod is normally needed. In places with no supplier earth (some rural supplies) it is a TT system and your own earth electrode is the only earth.", items: [
			["TT rule", "R<sub>A</sub> × I<sub>Δn</sub> ≤ 50 V (Regulation 411.5.3). With a 30 mA RCD the limit is 1,667 Ω; designers aim under about 200 Ω because the soil dries out and the reading drifts."],
			["Testing", "The electrode resistance must be measured to verify a TT system (643.7.2), by fall-of-potential or a loop-impedance test."],
			["Bonding", "Main protective bonding connects incoming metal gas and water pipes to the main earthing terminal."],
			["RCDs", "30 mA RCD protection is required for sockets that could supply outdoor equipment and, since the 17th/18th editions, most socket circuits in homes."],
			["PME warning", "A rod is not added to a PME supply to 'improve' it without the supplier's agreement."]] },
		{ id: "au", name: "Australia and New Zealand (AS/NZS 3000)", sys: "MEN (Multiple Earthed Neutral): the neutral is earthed at the street and at your switchboard, with the main earth conductor to an earth electrode.", items: [
			["Electrode", "A driven vertical earth electrode must go in at least 1.2 m (cl. 5.3.6), with a main earthing conductor sized to Table 5.1; it must be protected against damage."],
			["Role", "Fault clearing relies on the metal MEN return path, not on the electrode's resistance."],
			["RCDs", "30 mA RCDs are required on final sub-circuits in homes."],
			["Lightning protection", "A lightning protection system has its own standard (AS/NZS 1768), with a stated electrode resistance goal; it is bonded to the installation earth."]] },
		{ id: "eu", name: "Europe (IEC 60364, e.g. Germany)", sys: "TN-S, TN-C-S or TT depending on the country; rules are written in national standards based on IEC 60364.", items: [
			["Germany", "New buildings usually have a foundation earth electrode (Fundamenterder, DIN 18014) cast into the footing, with the main earthing bar and equipotential bonding of pipes."],
			["TT systems", "R<sub>A</sub> × I<sub>Δn</sub> ≤ 50 V (IEC 60364-4-41), as in the UK."],
			["RCDs", "30 mA RCDs protect socket circuits in homes (rules vary, usually sockets up to 20 A)."],
			["Surge protection", "Required in many countries by IEC 60364-4-44 / 5-53 depending on the building and risk."]] },
		{ id: "vn", name: "Vietnam (TCVN 7447, IEC-based)", sys: "TCVN 7447 follows IEC 60364 (TT / TN systems); household supplies are commonly TT or TN-C-S depending on the provider.", items: [
			["Standards", "TCVN 7447-4-41 (protection against shock) and 7447-5-54 (earthing arrangements) are the IEC 60364 equivalents; the TT rule R<sub>A</sub> × I<sub>Δn</sub> ≤ 50 V applies."],
			["Rule of thumb", "Retail advice often says to aim for a dedicated earth of about 4 Ω or less. I could not verify this as a legal limit from the standards, so treat it as a common good-practice target."],
			["Practice", "Use a leakage breaker (ELCB/RCD, 30 mA) on home circuits, a proper earth wire to sockets and a measured earth resistance from a licensed electrician."]] },
		{ id: "iec", name: "Anywhere else (general principles)", sys: "Most countries follow IEC 60364. Ask your electrician which system you have (TN-S, TN-C-S or TT).", items: [
			["Always", "Bond all incoming metal services to one main earthing terminal; keep one earth system; use an RCD/GFCI of 30 mA (or 5 mA in North America) on socket circuits."],
			["TT supply", "Check R<sub>A</sub> × I<sub>Δn</sub> ≤ 50 V and measure the electrode, because it is your only earth."],
			["Lightning", "Add a surge protector at the panel; bond any lightning protection system to the electrical earth."]] }
	];

	/* ---- setup ---- */
	$("gr-soil").innerHTML = G.SOILS.map(function (s) { return '<option value="' + s.id + '">' + esc(s.name + " (" + s.range + " Ω·m)") + "</option>"; }).join("");
	$("gr-dia").innerHTML = G.DIAS.map(function (s) { return '<option value="' + s.id + '">' + esc(s.name) + "</option>"; }).join("");
	$("gr-curve").innerHTML = Object.keys(G.CURVES).map(function (k) { return '<option value="' + k + '">' + esc(G.CURVES[k].name) + "</option>"; }).join("");
	$("gr-reg").innerHTML = REG.map(function (r) { return '<option value="' + r.id + '">' + esc(r.name) + "</option>"; }).join("");
	var SOBJ = [["A person after walking on carpet", 150, 15000], ["A person touching a doorknob in dry winter air", 150, 5000], ["A plastic jug being filled with fuel", 100, 10000], ["Grain dust on a conveyor belt", 500, 30000], ["Custom (type your own)", 150, 10000]];
	var SPATH = [["Bare finger to a metal doorknob (1 kΩ)", 1e3], ["Wrist strap (1 MΩ)", 1e6], ["Anti-static floor and shoes (100 MΩ)", 1e8], ["Ordinary carpet and shoes (10 GΩ)", 1e10], ["Rubber soles on a dry floor (1 TΩ)", 1e12], ["Good insulator, plastic on plastic (100 TΩ)", 1e14]]; window.MESGndSPATH = SPATH;
	var MIE = [["Hydrogen / air", 0.017], ["Gasoline vapour", 0.24], ["Propane or methane", 0.28], ["Flour, sugar or grain dust cloud", 30], ["Fine sulphur or coal dust", 15]];
	$("gr-sobj").innerHTML = SOBJ.map(function (o, i) { return '<option value="' + i + '">' + esc(o[0]) + "</option>"; }).join("");
	$("gr-sR").innerHTML = SPATH.map(function (o, i) { return '<option value="' + i + '"' + (i === 3 ? " selected" : "") + ">" + esc(o[0]) + "</option>"; }).join("");
	$("gr-sC").value = SOBJ[0][1]; $("gr-sV").value = SOBJ[0][2]; $("gr-reg").value = S.reg;

	function lenM() { var x = num($("gr-len").value); return x * ($("gr-lu").value === "ft" ? FT : 1); }
	function spM() { var x = num($("gr-spv").value); return x * ($("gr-su").value === "ft" ? FT : 1); }
	function write() { $("gr-soil").value = S.soil; $("gr-rho").value = S.rho; $("gr-len").value = S.L; $("gr-lu").value = S.lu; $("gr-dia").value = S.d; $("gr-n").value = S.n; $("gr-spv").value = S.sp; $("gr-su").value = S.su; $("gr-target").value = S.t; }
	function read() { S.soil = $("gr-soil").value; S.rho = $("gr-rho").value; S.L = $("gr-len").value; S.lu = $("gr-lu").value; S.d = $("gr-dia").value; S.n = $("gr-n").value; S.sp = $("gr-spv").value; S.su = $("gr-su").value; S.t = $("gr-target").value; S.reg = $("gr-reg").value; }
	function geom() { var dm = G.DIAS.filter(function (x) { return x.id === S.d; })[0].m; return { rho: num(S.rho), L: lenM(), d: dm, n: Math.max(1, Math.min(12, Math.round(num(S.n)))), s: spM(), t: num(S.t) }; }
	function ok(g) { return g.rho > 0 && g.L > 0.2 && g.s > 0 && g.n >= 1; }
	function rodTxt(g, R) { return g.n + " rod" + (g.n > 1 ? "s" : "") + ", " + sig(g.L, 3) + " m long, soil " + sig(g.rho, 3) + " Ω·m = " + sig(R, 3) + " Ω"; }

	var LASTF = null, LASTP = null, LASTL = null, LASTR = null, LASTG = null;
	/* ---- tab 1 ---- */
	function rodTab() {
		var g = geom(); if (!ok(g)) { $("gr-R").textContent = "–"; return; }
		var R = G.groupR(g.n, g.rho, g.L, g.d, g.s), R1 = G.rodR(g.rho, g.L, g.d);
		$("gr-R").textContent = sig(R, 3) + " Ω"; $("gr-Rs").innerHTML = g.n + " rod" + (g.n > 1 ? "s" : "") + " " + sig(g.s, 2) + " m apart" + (g.t ? (R <= g.t ? ' · <span class="gr-ok">meets ' + g.t + " Ω</span>" : ' · <span class="gr-no">above ' + g.t + " Ω</span>") : "");
		$("gr-R1").textContent = sig(R1, 3) + " Ω"; $("gr-R1s").textContent = g.n > 1 ? "adding rods gives " + sig(100 * (1 - R / R1), 2) + "% less" : "one rod, " + sig(g.L, 2) + " m";
		var need = g.t > 0 ? G.rodsNeeded(g.t, g.rho, g.L, g.d, g.s, 30) : null;
		$("gr-need").textContent = need ? String(need) : (g.t > 0 ? "30+" : "–"); $("gr-needs").textContent = need ? "at " + sig(g.s, 2) + " m spacing, " + sig(g.L, 2) + " m rods" : "this soil is hard: try longer rods, a deeper electrode, a ground ring or soil treatment";
		var Ls = [1.2, 2.4, 3, 4.8, 6], ns = [1, 2, 3, 4, 6], h = "<thead><tr><th>Rod length</th>" + ns.map(function (n) { return "<th>" + n + " rod" + (n > 1 ? "s" : "") + "</th>"; }).join("") + "</tr></thead><tbody>";
		Ls.forEach(function (L) { h += "<tr><td>" + sig(L, 2) + " m (" + sig(L / FT, 2) + " ft)</td>" + ns.map(function (n) { var r = G.groupR(n, g.rho, L, g.d, Math.max(g.s, L)); return '<td class="' + (g.t && r <= g.t ? "gr-ok" : "") + '">' + sig(r, 3) + " Ω</td>"; }).join("") + "</tr>"; });
		$("gr-grid").innerHTML = h + "</tbody>"; $("gr-gridn").textContent = "Rods are spaced at least one rod-length apart here, so they don't crowd each other. Green meets your " + (g.t || "–") + " Ω target. Doubling the length roughly halves the resistance; doubling the number of rods helps less than that because their patches of soil overlap.";
		$("gr-rodused").textContent = rodTxt(g, R); $("gr-rodused2").textContent = rodTxt(g, R); LASTR = R; LASTG = g;
	}
	/* ---- tab 2 ---- */
	function faultTab() {
		var g = geom(); if (!ok(g)) return; var R = G.groupR(g.n, g.rho, g.L, g.d, g.s);
		var p = { V: +$("gr-v").value, In: num($("gr-in").value), curve: $("gr-curve").value, Rline: num($("gr-rline").value), Regc: num($("gr-regc").value), Rsrc: num($("gr-rsrc").value), Rsrcg: num($("gr-rsg").value), Rfloor: +$("gr-rfl").value, Rrod: R };
		if (!(p.In > 0) || !(p.Rline >= 0) || !(p.Regc >= 0) || !(p.Rsrc >= 0) || !(p.Rsrcg >= 0)) return;
		var f = G.faultCases(p); LASTF = f; LASTP = p; window.MESGndLast = { f: f, p: p }; document.dispatchEvent(new CustomEvent("mes-gnd-fault")); var h = "<thead><tr><th>If a hot wire touches a metal case…</th><th>Fault current</th><th>Does the breaker trip?</th><th>Case voltage</th><th>Current through you</th></tr></thead><tbody>";
		f.forEach(function (c) { var e = G.bodyEffect(c.Ibody); h += "<tr><td>" + esc(c.name) + "</td><td>" + si(c.I, "A", 3) + " (" + (c.I / p.In < 0.01 ? "under 0.01" : sig(c.I / p.In, 3)) + " × rating)</td><td>" + (c.trip.trips ? '<span class="gr-ok">Yes</span> ' + esc(c.trip.note) : '<span class="gr-no">No</span>: the case stays live') + "</td><td>" + si(c.Vcase, "V", 3) + '</td><td>' + si(c.Ibody / 1000, "A", 2) + (c.trip.trips && c.trip.t < 5 ? " for about " + dur(c.trip.t) : "") + ' <span class="gr-risk gr-r' + e.k + '">' + esc(e.t) + "</span></td></tr>"; });
		$("gr-faults").innerHTML = h + "</tbody>"; $("gr-nogcurrent").textContent = si(f[2].Ibody / 1000, "A", 2);
		var t = "<thead><tr><th>RCD rating I<sub>Δn</sub></th><th>Max electrode resistance (50 V)</th><th>Your rod</th></tr></thead><tbody>";
		[[10, "10 mA"], [30, "30 mA"], [100, "100 mA"], [300, "300 mA"], [500, "500 mA"]].forEach(function (r) { var mx = G.ttMaxRA(r[0]); t += "<tr><td>" + r[1] + "</td><td>" + sig(mx, 3) + " Ω</td><td>" + (R <= mx ? '<span class="gr-ok">OK</span>' : '<span class="gr-no">too high</span>') + "</td></tr>"; });
		$("gr-tt").innerHTML = t + "</tbody>"; $("gr-ttn").textContent = "Your rod measures about " + sig(R, 3) + " Ω. The rod's resistance plus the earth wire is what counts; in a TT system the fault current is tiny (120 V over 25 Ω ≈ 5 A), which is why an RCD, not the breaker, does the protecting.";
	}
	/* ---- tab 3 ---- */
	var cv = $("gr-cv"), cx = cv.getContext("2d");
	function lightTab() {
		var g = geom(); if (!ok(g)) return; var R = G.groupR(g.n, g.rho, g.L, g.d, g.s), I = +$("gr-ipk").value * 1000, r = num($("gr-dist").value), st = num($("gr-stride").value), d2 = num($("gr-d2").value);
		if (!(r > 0) || !(st > 0) || !(d2 > 0)) return;
		var gp = G.gpr(I, R), sv = G.stepV(g.rho, I, r, st), bt = G.betweenRods(g.rho, I, R, d2), r0 = G.hemiRadius(g.rho, R);
		$("gr-gpr").textContent = si(gp, "V", 3); $("gr-gprs").textContent = "I × R = " + si(I, "A", 2) + " × " + sig(R, 3) + " Ω (the whole rod system floats this high above far-away ground)";
		$("gr-step").textContent = si(sv, "V", 3); $("gr-steps").textContent = "across a " + sig(st, 2) + " m stride at " + sig(r, 3) + " m: " + (sv > 1000 ? "lethal if current crosses your chest" : sv > 50 ? "dangerous" : "low");
		$("gr-btw").textContent = si(bt.between, "V", 3); $("gr-btws").textContent = "between this rod and one " + sig(d2, 3) + " m away that is not bonded to it: an arc waiting to happen. Bond them.";
		LASTL = { gp: gp, sv: sv, bt: bt, I: I, R: R, r: r, d2: d2, st: st };
		drawLight(g, I, R, r, r0, st);
	}
	function drawLight(g, I, R, r, r0, st) {
		var W = cv.width, H = cv.height, dk = document.body.classList.contains("dark-mode"), fg = dk ? "#e6e8ec" : "#223", gr = dk ? "#3a3f48" : "#dde2e8", L = 84, B = 48, T = 14, Rr = 12, x0 = Math.log10(0.3), x1 = Math.log10(200);
		var vmax = Math.max(1e5, Math.pow(10, Math.ceil(Math.log10(G.lightningV(g.rho, I, Math.max(0.3, r0)) * 1.2)))), y0 = 1, y1 = Math.log10(vmax);
		cx.clearRect(0, 0, W, H); cx.fillStyle = dk ? "#161616" : "#fff"; cx.fillRect(0, 0, W, H);
		function X(m) { return L + (Math.log10(m) - x0) / (x1 - x0) * (W - L - Rr); } function Y(v) { return H - B - (Math.log10(Math.max(v, 1)) - y0) / (y1 - y0) * (H - B - T); }
		cx.font = "17px system-ui,sans-serif"; cx.strokeStyle = gr; cx.fillStyle = fg; cx.lineWidth = 1;
		[0.3, 1, 3, 10, 30, 100].forEach(function (m) { cx.beginPath(); cx.moveTo(X(m), T); cx.lineTo(X(m), H - B); cx.stroke(); cx.textAlign = "center"; cx.fillText(m + " m", X(m), H - B + 20); });
		for (var e = 1; e <= y1; e++) { var v = Math.pow(10, e); cx.beginPath(); cx.moveTo(L, Y(v)); cx.lineTo(W - Rr, Y(v)); cx.stroke(); cx.textAlign = "right"; cx.fillText(si(v, "V", 1), L - 6, Y(v) + 4); }
		cx.setLineDash([6, 4]); cx.strokeStyle = "#c46a00"; [[50, "50 V"], [1000, "1 kV"]].forEach(function (h) { if (Math.log10(h[0]) <= y1) { cx.beginPath(); cx.moveTo(L, Y(h[0])); cx.lineTo(W - Rr, Y(h[0])); cx.stroke(); cx.fillStyle = "#c46a00"; cx.textAlign = "left"; cx.fillText(h[1], L + 6, Y(h[0]) - 4); } }); cx.setLineDash([]);
		cx.strokeStyle = "#c2410c"; cx.lineWidth = 3; cx.beginPath(); var first = true, rs = Math.max(0.3, r0); for (var i = 0; i <= 200; i++) { var m = rs * Math.pow(200 / rs, i / 200), vv = Math.min(G.lightningV(g.rho, I, m), I * R); if (first) { cx.moveTo(X(m), Y(vv)); first = false; } else cx.lineTo(X(m), Y(vv)); } cx.stroke();
		var a = Math.min(Math.max(r, rs), 200), b = Math.min(a + st, 200); cx.fillStyle = "rgba(220,38,38,0.25)"; cx.fillRect(X(a), T, Math.max(2, X(b) - X(a)), H - B - T);
		var va = Math.min(G.lightningV(g.rho, I, Math.max(r, rs)), I * R); cx.fillStyle = "#dc2626"; cx.beginPath(); cx.arc(X(Math.max(r, rs)), Y(va), 6, 0, 7); cx.fill(); cx.fillStyle = fg; cx.textAlign = "left"; cx.fillText("you: " + si(va, "V", 2), Math.min(X(Math.max(r, rs)) + 10, W - 130), Math.max(Y(va) - 10, T + 12));
		cx.textAlign = "center"; cx.fillStyle = fg; cx.fillText("distance from the strike point (m)", (L + W - Rr) / 2, H - 6);
	}
	/* ---- tab 4 ---- */
	function staticTab() {
		var C = num($("gr-sC").value) * 1e-12, V = num($("gr-sV").value), Rp = SPATH[+$("gr-sR").value][1]; if (!(C > 0) || !(V > 0)) return;
		var E = G.staticE(C, V), tau = G.staticTau(Rp, C), t100 = G.staticDecay(Rp, C, V, 100);
		$("gr-sE").textContent = si(E, "J", 3); $("gr-sEs").textContent = "½ C V² = " + sig(E * 1000, 3) + " millijoules" + (E < 1e-4 ? ": you feel it only above ~1 to 3 kV" : "");
		$("gr-sT").textContent = dur(tau); $("gr-sTs").textContent = "τ = R × C = " + si(Rp, "Ω", 2) + " × " + si(C, "F", 2);
		$("gr-s100").textContent = dur(t100); $("gr-s100s").textContent = V <= 100 ? "already under 100 V" : "τ × ln(" + sig(V, 3) + " V ÷ 100 V)";
		var h = "<thead><tr><th>Atmosphere</th><th>Minimum spark energy</th><th>Your spark</th></tr></thead><tbody>"; MIE.forEach(function (m) { var can = E * 1000 >= m[1]; h += "<tr><td>" + esc(m[0]) + "</td><td>" + sig(m[1], 2) + " mJ</td><td>" + (can ? '<span class="gr-no">can ignite</span>' : '<span class="gr-ok">too weak</span>') + "</td></tr>"; });
		$("gr-mie").innerHTML = h + "</tbody>";
	}
	/* ---- tab 5 ---- */
	function rulesTab() {
		var r = REG.filter(function (x) { return x.id === S.reg; })[0] || REG[0];
		$("gr-rules").innerHTML = '<h2 class="gr-h">' + esc(r.name) + '</h2><p><strong>System:</strong> ' + r.sys + '</p><dl class="gr-reg">' + r.items.map(function (i) { return "<dt>" + i[0] + "</dt><dd>" + i[1] + "</dd>"; }).join("") + "</dl>" + (REGSRC[r.id] ? '<div class="gr-src"><h3>Check it yourself: sources</h3><ul>' + REGSRC[r.id].map(function (x) { return '<li><a href="' + x[1] + '" target="_blank" rel="noopener">' + esc(x[0]) + " ↗</a></li>"; }).join("") + '</ul><p>Codes change every few years and states, provinces and countries amend them, so the edition your inspector uses wins. The full standards are sold by the standards bodies (the NEC can be read free online). The section numbers above are for checking, not legal advice.</p></div>' : "");
	}

	/* ---- tab 6: Ufer ground ---- */
	var UIDS = { soil: "gr-usoil", rho: "gr-urho", rc: "gr-urc", shape: "gr-ushape", len: "gr-ulen", lu: "gr-ulu", steel: "gr-usteel", bars: "gr-ubars", w: "gr-uw", t: "gr-ut", b: "gr-ub" };
	$("gr-usoil").innerHTML = $("gr-soil").innerHTML;
	$("gr-usteel").innerHTML = G.UFER_STEEL.map(function (s) { return '<option value="' + s.id + '">' + esc(s.name) + "</option>"; }).join("");
	function uWrite() { Object.keys(UIDS).forEach(function (k) { $(UIDS[k]).value = S.u[k]; }); $("gr-uvb").checked = !!S.u.vb; }
	function uRead() { Object.keys(UIDS).forEach(function (k) { S.u[k] = $(UIDS[k]).value; }); S.u.vb = $("gr-uvb").checked; }
	var SVGNS = "http://www.w3.org/2000/svg";
	function el(tag, a, txt) { var e = document.createElementNS(SVGNS, tag); Object.keys(a).forEach(function (k) { e.setAttribute(k, a[k]); }); if (txt != null) e.textContent = txt; return e; }
	function uferTab() {
		var u = S.u, st = G.UFER_STEEL.filter(function (x) { return x.id === u.steel; })[0] || G.UFER_STEEL[0];
		var p = { rho: num(u.rho), rhoC: num(u.rc), len: num(u.len) * (u.lu === "ft" ? FT : 1), w: num(u.w) / 100, t: num(u.t) / 100, bottom: num(u.b) / 100, dia: st.dia, n: +u.bars, loop: u.shape === "loop" };
		var good = p.rho > 0 && p.rhoC > 0 && p.len >= 0.5 && p.w > 0.05 && p.t > 0.05 && p.bottom > 0;
		$("gr-urclab").textContent = (p.rhoC > 0 ? sig(p.rhoC, 3) : "–") + " Ω·m"; $("gr-urlab").textContent = (p.rho > 0 ? sig(p.rho, 3) : "–") + " Ω·m";
		$("gr-uvbline").style.display = u.vb ? "" : "none"; $("gr-uvbtxt").textContent = u.vb ? "plastic sheet: the concrete no longer touches the soil" : "";
		var bg = $("gr-ubarsg"); bg.textContent = ""; var nb = +u.bars, xs = nb === 1 ? [160] : nb === 2 ? [160, 260] : [160, 260, 160, 260], ys = nb === 4 ? [237, 237, 176, 176] : [237, 237];
		for (var i = 0; i < nb; i++) bg.appendChild(el("circle", { cx: xs[i], cy: ys[i], r: st.id.indexOf("cu") === 0 ? 4 : 6, "class": st.id.indexOf("cu") === 0 ? "gr-u-cu" : "gr-u-bar" }));
		if (!good) { ["gr-uR", "gr-uR1", "gr-uR2"].forEach(function (id) { $(id).textContent = "–"; }); $("gr-uRs").textContent = "type numbers above"; $("gr-ubar").textContent = ""; return; }
		var r = G.uferR(p), R1 = G.rodR(p.rho, 2.44, 0.015875), R2 = G.groupR(2, p.rho, 2.44, 0.015875, 1.83), minLen = 6.0;
		if (u.vb) { $("gr-uR").textContent = "not an Ufer"; $("gr-uRs").innerHTML = '<span class="gr-no">With plastic under the footing the steel is insulated from the soil, so it does not count as an electrode.</span>'; }
		else { $("gr-uR").textContent = sig(r.R, 3) + " Ω"; $("gr-uRs").innerHTML = "soil " + sig(r.soil, 3) + " Ω + concrete " + sig(r.concrete, 2) + " Ω" + (p.len < minLen ? ' · <span class="gr-no">shorter than the 20 ft code minimum</span>' : "") + (r.R <= 25 ? ' · <span class="gr-ok">under 25 Ω</span>' : ""); }
		$("gr-uR1").textContent = sig(R1, 3) + " Ω"; $("gr-uR1s").textContent = u.vb ? "5/8 in rod" : "the Ufer is " + (R1 >= r.R ? sig(R1 / r.R, 2) + " × lower" : sig(r.R / R1, 2) + " × higher");
		$("gr-uR2").textContent = sig(R2, 3) + " Ω"; $("gr-uR2s").textContent = u.vb ? "the usual US pair" : "the Ufer is " + (R2 >= r.R ? sig(R2 / r.R, 2) + " × lower" : sig(r.R / R2, 2) + " × higher");
		var bars = [["Ufer ground", u.vb ? NaN : r.R, "gr-u-b1"], ["One 8 ft rod", R1, "gr-u-b2"], ["Two rods", R2, "gr-u-b2"]], svg = $("gr-ubar"), Lx = 116, Wd = 236, mx = 0;
		bars.forEach(function (b) { if (isFinite(b[1])) mx = Math.max(mx, b[1]); }); mx = Math.max(mx, 30) * 1.08; svg.textContent = "";
		bars.forEach(function (b, k) { var y = 22 + k * 58, w = isFinite(b[1]) ? Math.max(2, b[1] / mx * Wd) : 0;
			svg.appendChild(el("text", { x: Lx - 8, y: y + 23, "class": "gr-u-t gr-u-r" }, b[0]));
			svg.appendChild(el("rect", { x: Lx, y: y, width: w, height: 34, rx: 4, "class": b[2] }));
			svg.appendChild(el("text", { x: Lx + w + 6, y: y + 23, "class": "gr-u-t gr-u-b" }, isFinite(b[1]) ? sig(b[1], 3) + " Ω" : "does not count")); });
		var x25 = Lx + 25 / mx * Wd; svg.appendChild(el("line", { x1: x25, y1: 12, x2: x25, y2: 196, "class": "gr-u-25" })); svg.appendChild(el("text", { x: x25, y: 214, "class": "gr-u-t gr-u-c gr-u-s gr-u-lab" }, "25 Ω (US single-rod benchmark)"));
		$("gr-ubarn").textContent = "Same soil (" + sig(p.rho, 3) + " Ω·m) for all three. Footing: " + sig(p.len, 3) + " m of steel" + (p.loop ? " in a loop round the building" : " in a straight footing") + ", " + sig(p.w * 100, 3) + " × " + sig(p.t * 100, 3) + " cm, centre " + sig(r.h, 2) + " m deep. In the US the Ufer and any rods are bonded together, which lowers it a little more.";
	}

	/* ---- the house picture ---- */
	var SC = { normal: 1, egc: 1, rod: 1, none: 1, light: 1, lightnr: 1, hitp: 1, hitn: 1 }, TABSC = { rod: "normal", fault: "egc", light: "light", static: "normal", rules: "normal", ufer: "normal" };
	function diagram() {
		var sc = S.sc || "normal", svg = $("gr-svg"), g = LASTG, R = LASTR; if (!g || R == null) return;
		svg.classList.toggle("gr-norod", sc === "lightnr"); Array.prototype.forEach.call(svg.querySelectorAll("[data-show]"), function (el) { el.classList.toggle("on", el.getAttribute("data-show").split(" ").indexOf(sc) >= 0); });
		Array.prototype.forEach.call($("gr-sc").children, function (b) { b.classList.toggle("is-on", b.dataset.sc === sc); b.setAttribute("aria-pressed", b.dataset.sc === sc ? "true" : "false"); });
		var n = Math.min(g.n, 3), h = "";
		for (var i = 0; i < n; i++) { var x = 494 + i * 46; h += (i ? '<line x1="' + (x - 46) + '" y1="272" x2="' + x + '" y2="272" class="gr-wg"/>' : "") + '<line x1="' + x + '" y1="266" x2="' + x + '" y2="272" class="gr-wg"/><rect x="' + (x - 4) + '" y="270" width="8" height="100" rx="3" class="gr-rod"/>'; }
		if (g.n > 3) h += '<text x="' + (494 + 2 * 46 + 16) + '" y="330" class="gr-t gr-sm">+' + (g.n - 3) + " more</text>";
		$("gr-houserods").innerHTML = h;
		$("gr-rh").textContent = "House rod" + (g.n > 1 ? "s" : "") + " ≈ " + sig(R, 3) + " Ω";
		var rsg = LASTP ? LASTP.Rsrcg : 20; $("gr-ru").textContent = "≈ " + sig(rsg, 3) + " Ω";
		var f = LASTF, L = LASTL, cap = "", fl = "";
		if (sc === "normal") cap = "<strong>Everyday:</strong> current goes out on the hot wire (red) and comes back on the neutral (grey) to the transformer. The ground wire (green) carries nothing. The neutral is tied to ground at the panel only (the N–G bond), and the ground rod just holds the whole system at the earth's voltage. Nothing here flows through the soil.";
		else if (sc === "egc" && f) { var c = f[0]; cap = "<strong>Hot touches the case, with a proper ground wire:</strong> the fault current takes the metal road back (case → green wire → panel bond → neutral) and is about <strong>" + si(c.I, "A", 3) + "</strong>, " + sig(c.I / LASTP.In, 3) + " × the breaker rating, so it " + (c.trip.trips ? "<strong>trips " + c.trip.note + "</strong>" : "does not trip") + ". The case only rises to ~" + si(c.Vcase, "V", 2) + " for that instant. The rod isn't what trips the breaker."; fl = "fault current ≈ " + si(c.I, "A", 3); }
		else if (sc === "rod" && f) { var d = f[1]; cap = "<strong>Hot touches a case that is connected only to a ground rod:</strong> the current must go down the rod, across the soil to the utility's earth and back up to the transformer. That path is " + sig(LASTP.Rrod + LASTP.Rsrcg, 3) + " Ω, so the fault current is just <strong>" + si(d.I, "A", 3) + "</strong>: the breaker <strong>" + (d.trip.trips ? "eventually trips" : "does not trip") + "</strong> and the case stays at about <strong>" + si(d.Vcase, "V", 3) + "</strong> above the earth until someone touches it."; fl = "fault current ≈ " + si(d.I, "A", 3); }
		else if (sc === "none" && f) { var e = f[2], k = G.bodyEffect(e.Ibody); cap = "<strong>Hot touches an ungrounded case and you touch it:</strong> you are the path (case → you → floor → soil → utility earth). About <strong>" + sig(e.Ibody, 3) + " mA</strong> flows through you: " + k.t.toLowerCase() + ". The breaker " + (e.trip.trips ? "trips" : "does not notice") + ". A GFCI / RCD would cut this in ~30 ms."; fl = "through you ≈ " + sig(e.Ibody, 3) + " mA"; }
		else if (sc === "light" && L) cap = "<strong>Lightning strikes nearby:</strong> the current spreads out through the soil as rings of voltage. Your house rods rise to ~<strong>" + si(L.gp, "V", 2) + "</strong>, and the step voltage across a stride " + sig(L.r, 3) + " m from the strike is ~<strong>" + si(L.sv, "V", 2) + "</strong>. If everything (rods, pipes, panel) is bonded they all rise together and nothing sparks; an unbonded rod " + sig(L.d2, 3) + " m away could differ by ~" + si(L.bt.between, "V", 2) + ".";
		else if (sc === "lightnr" && L && g) { var Vh = G.lightningV(g.rho, L.I, L.r), Vp = G.lightningV(g.rho, L.I, L.r + 30), dV = Math.max(0, Vh - Vp);
			cap = "<strong>Lightning strikes nearby, and the house has no ground rod:</strong> the soil under the house still jumps to about <strong>" + si(Vh, "V", 2) + "</strong>, but the house wiring is only tied to the earth far away at the utility pole, which rises much less. So for a moment there is roughly <strong>" + si(dV, "V", 2) + "</strong> between your wiring and anything touching the ground under you: water pipes, a concrete floor, a person standing on it. It jumps that gap as sparks through the foundation, through appliances (a washer touching both the pipes and the wiring) and through people touching a tap and an appliance at once. A ground rod, bonded to the pipes and the panel, lets the whole house rise together instead."; fl = "≈ " + si(dV, "V", 2) + " between the wiring and the ground"; }
		else if (sc === "hitp" && L && R != null) { var gp = L.I * R;
			cap = "<strong>Lightning hits the house, with a lightning protection system:</strong> the strike lands on a rod on the roof (air terminal), runs down a thick copper down conductor on the outside wall and into its own ground rods, bonded to the house's ground. About <strong>" + si(L.I, "A", 2) + "</strong> flows into the earth and the whole grounding system rises to roughly <strong>" + si(gp, "V", 2) + "</strong> for a few millionths of a second, but everything bonded rises together, so it doesn't jump inside. A surge protector at the panel clamps what gets onto the wiring. Electronics can still be damaged; the house should not burn."; fl = "strike goes outside the walls into the rods"; }
		else if (sc === "hitn" && L) {
			cap = "<strong>Lightning hits the house with no protection:</strong> it hits the highest point (chimney, roof peak, antenna), burns through wood and shingles (fires start in the attic) and jumps to the nearest metal path down, usually the house wiring or plumbing (a \"side flash\"). Then about <strong>" + si(L.I, "A", 2) + "</strong> rushes through the wiring to the panel and out through the ground rod and the utility neutral, blowing outlets and appliances on the way. <strong>A ground rod alone does not stop a direct hit</strong>, but it gives that current a way out at the panel; with no rod at all it jumps from the wiring to pipes and the foundation wherever it can, and the damage is much worse. Only an air terminal + down conductor system keeps it outside the walls."; fl = "≈ " + si(L.I, "A", 2) + " through the house wiring"; }
		$("gr-cap").innerHTML = cap; $("gr-flab").textContent = fl;
	}
	$("gr-sc").onclick = function (e) { var b = e.target.closest("button"); if (!b) return; S.sc = b.dataset.sc; diagram(); };

	/* ---- zoom / pan / reset / expand for the house picture ---- */
	(function () {
		var svg = $("gr-svg"), W0 = 900, H0 = 440, V = { x: 0, y: 0, w: W0 }, pts = {}, drag = null, pinch = null;
		function clamp() { V.w = Math.max(W0 / 8, Math.min(W0, V.w)); var h = V.w * H0 / W0; V.x = Math.max(0, Math.min(W0 - V.w, V.x)); V.y = Math.max(0, Math.min(H0 - h, V.y)); }
		function apply() { clamp(); svg.setAttribute("viewBox", V.x.toFixed(1) + " " + V.y.toFixed(1) + " " + V.w.toFixed(1) + " " + (V.w * H0 / W0).toFixed(1)); svg.classList.toggle("gr-zoomed", V.w < W0 - 0.5); $("gr-zhint").style.visibility = "visible"; }
		function zoomAt(f, px, py) { var r = svg.getBoundingClientRect(), fx = (px - r.left) / r.width, fy = (py - r.top) / r.height, ow = V.w, nh; V.w = Math.max(W0 / 8, Math.min(W0, V.w / f)); V.x += (ow - V.w) * fx; V.y += (ow - V.w) * H0 / W0 * fy; apply(); }
		function center(f) { var r = svg.getBoundingClientRect(); zoomAt(f, r.left + r.width / 2, r.top + r.height / 2); }
		$("gr-zin").onclick = function () { center(1.5); }; $("gr-zout").onclick = function () { center(1 / 1.5); };
		$("gr-zreset").onclick = function () { V = { x: 0, y: 0, w: W0 }; apply(); };
		$("gr-zfull").onclick = function () { var on = !$("gr-house").classList.contains("gr-full"); $("gr-house").classList.toggle("gr-full", on); document.documentElement.style.overflow = on ? "hidden" : ""; this.setAttribute("aria-pressed", on ? "true" : "false"); this.textContent = on ? "✕ Close" : "⛶ Expand"; };
		document.addEventListener("keydown", function (e) { if (e.key === "Escape" && $("gr-house").classList.contains("gr-full")) $("gr-zfull").click(); });
		svg.addEventListener("wheel", function (e) { if (!(e.ctrlKey || e.metaKey || $("gr-house").classList.contains("gr-full"))) return; e.preventDefault(); zoomAt(Math.exp(-e.deltaY * (e.deltaMode === 1 ? 16 : 1) * 0.0025), e.clientX, e.clientY); }, { passive: false });
		svg.addEventListener("dblclick", function (e) { zoomAt(e.shiftKey ? 1 / 1.8 : 1.8, e.clientX, e.clientY); });
		svg.addEventListener("pointerdown", function (e) { if (e.button) return; pts[e.pointerId] = [e.clientX, e.clientY]; try { svg.setPointerCapture(e.pointerId); } catch (x) {} var k = Object.keys(pts); if (k.length === 2) { pinch = { d: Math.hypot(pts[k[0]][0] - pts[k[1]][0], pts[k[0]][1] - pts[k[1]][1]) }; drag = null; } else { drag = { x: e.clientX, y: e.clientY, vx: V.x, vy: V.y }; svg.classList.add("gr-drag"); } });
		svg.addEventListener("pointermove", function (e) {
			if (!pts[e.pointerId]) return; pts[e.pointerId] = [e.clientX, e.clientY]; var k = Object.keys(pts);
			if (k.length === 2 && pinch) { var d = Math.hypot(pts[k[0]][0] - pts[k[1]][0], pts[k[0]][1] - pts[k[1]][1]); if (pinch.d > 0 && d > 0) zoomAt(d / pinch.d, (pts[k[0]][0] + pts[k[1]][0]) / 2, (pts[k[0]][1] + pts[k[1]][1]) / 2); pinch.d = d; return; }
			if (drag && V.w < W0 - 0.5) { var r = svg.getBoundingClientRect(), s = V.w / r.width; V.x = drag.vx - (e.clientX - drag.x) * s; V.y = drag.vy - (e.clientY - drag.y) * s; apply(); }
		});
		function up(e) { delete pts[e.pointerId]; pinch = null; drag = null; svg.classList.remove("gr-drag"); }
		svg.addEventListener("pointerup", up); svg.addEventListener("pointercancel", up); svg.addEventListener("pointerleave", function (e) { if (e.pointerType === "mouse") up(e); });
	})();
	var P = { rod: $("gr-p-rod"), fault: $("gr-p-fault"), light: $("gr-p-light"), static: $("gr-p-static"), rules: $("gr-p-rules"), ufer: $("gr-p-ufer") };
	function applyShow() {
		var picOk = S.tab === "rod" || S.tab === "fault" || S.tab === "light";
		Array.prototype.forEach.call(root.querySelectorAll("[data-part]"), function (el) { var p = el.getAttribute("data-part"); el.classList.toggle("gr-off", !S.show[p] || (p === "pic" && !picOk)); });
		Array.prototype.forEach.call($("gr-show").children, function (b) { if (!b.dataset.p) return; var on = !!S.show[b.dataset.p]; b.setAttribute("aria-pressed", on ? "true" : "false"); b.hidden = b.dataset.p === "pic" && !picOk; });
	}
	$("gr-show").onclick = function (e) { var b = e.target.closest("button"); if (!b || !b.dataset.p) return; S.show[b.dataset.p] = !S.show[b.dataset.p]; applyShow(); save(); };
	function show() { S.sc = TABSC[S.tab] || "normal"; var hs = P[S.tab] && P[S.tab].querySelector('[data-part="more"]'); if (hs) hs.parentNode.insertBefore($("gr-house"), hs);   /* picture sits after the inputs and results, before the notes */ Object.keys(P).forEach(function (k) { P[k].hidden = k !== S.tab; }); Array.prototype.forEach.call($("gr-tabs").children, function (b) { b.setAttribute("aria-pressed", b.dataset.tab === S.tab ? "true" : "false"); }); applyShow(); }
	function all() { rodTab(); faultTab(); lightTab(); staticTab(); rulesTab(); uferTab(); diagram(); }
	function save() { sset({ tab: S.tab, soil: S.soil, rho: S.rho, L: S.L, lu: S.lu, d: S.d, n: S.n, s: S.sp, t: S.t, reg: S.reg, show: S.show, u: S.u }); }
	function link() { var u = new URL(location.href); u.search = ""; u.searchParams.set("tab", S.tab); u.searchParams.set("rho", S.rho); u.searchParams.set("L", S.lu === "ft" ? String(+(num(S.L) * FT).toFixed(3)) : S.L); u.searchParams.set("d", S.d); u.searchParams.set("n", S.n); u.searchParams.set("s", String(+spM().toFixed(3))); u.searchParams.set("t", S.t); return u.toString(); }

	$("gr-tabs").onclick = function (e) { var b = e.target.closest("button"); if (!b) return; S.tab = b.dataset.tab; show(); all(); save(); };
	$("gr-soil").onchange = function () { var s = G.SOILS.filter(function (x) { return x.id === this.value; }.bind(this))[0]; $("gr-rho").value = s.rho; read(); all(); save(); };
	$("gr-rho").addEventListener("input", function () { read(); all(); save(); });
	["gr-len", "gr-lu", "gr-dia", "gr-n", "gr-spv", "gr-su", "gr-target", "gr-reg"].forEach(function (id) { $(id).addEventListener("input", function () { read(); all(); save(); }); $(id).addEventListener("change", function () { read(); all(); save(); }); });
	["gr-v", "gr-in", "gr-curve", "gr-rline", "gr-regc", "gr-rsrc", "gr-rsg", "gr-rfl"].forEach(function (id) { $(id).addEventListener("input", function () { faultTab(); diagram(); }); $(id).addEventListener("change", function () { faultTab(); diagram(); }); });
	["gr-ipk", "gr-dist", "gr-stride", "gr-d2"].forEach(function (id) { $(id).addEventListener("input", function () { lightTab(); diagram(); }); $(id).addEventListener("change", function () { lightTab(); diagram(); }); });
	$("gr-usoil").onchange = function () { var s = G.SOILS.filter(function (x) { return x.id === this.value; }.bind(this))[0]; $("gr-urho").value = s.rho; uRead(); uferTab(); save(); };
	$("gr-ulu").addEventListener("change", function () { var v = num($("gr-ulen").value), from = S.u.lu === "ft" ? FT : 1, to = this.value === "ft" ? FT : 1; if (v > 0 && from !== to) $("gr-ulen").value = String(+(v * from / to).toFixed(2)); uRead(); uferTab(); save(); });
	["gr-urho", "gr-urc", "gr-ushape", "gr-ulen", "gr-ulu", "gr-usteel", "gr-ubars", "gr-uw", "gr-ut", "gr-ub", "gr-uvb"].forEach(function (id) { $(id).addEventListener("input", function () { uRead(); uferTab(); save(); }); $(id).addEventListener("change", function () { uRead(); uferTab(); save(); }); });
	$("gr-sobj").onchange = function () { var o = SOBJ[+this.value]; $("gr-sC").value = o[1]; $("gr-sV").value = o[2]; staticTab(); };
	["gr-sC", "gr-sV", "gr-sR"].forEach(function (id) { $(id).addEventListener("input", staticTab); $(id).addEventListener("change", staticTab); });
	$("gr-link").onclick = function () { var u = link(), b = this; (navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(u) : Promise.reject()).then(function () { b.textContent = "✓ Copied"; }, function () { window.prompt("Copy this link", u); }); setTimeout(function () { b.textContent = "🔗 Copy link"; }, 1600); };
	new MutationObserver(function () { lightTab(); }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
	write(); uWrite(); show(); all();
})();
