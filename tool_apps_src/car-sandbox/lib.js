/* MES Car Sandbox: pure data and maths (window.MESCar; also require()-able in node for the tests).
   Worlds (gravity, air, sky, terrain recipe), cars, gravity presets, seeded terrain heights, the Earth test track,
   built-in stunt pieces, object spawn layouts, computer-driver steering and felt g-force.
   Conventions: metres, kg, seconds; Y is up; a car with yaw 0 faces +Z; positive steer = turn left (towards +X when facing +Z). */
(function (root) {
	"use strict";
	var C = {};
	C.G0 = 9.80665;

	/* ---------- gravity presets (surface gravity, m/s^2) ---------- */
	C.GRAVITY = [
		["Zero g", 0], ["Ceres", 0.28], ["Pluto", 0.62], ["Moon", 1.62], ["Mars", 3.71], ["Mercury", 3.70], ["Venus", 8.87],
		["Earth", 9.81], ["Saturn", 10.44], ["Neptune", 11.15], ["Jupiter", 24.79], ["Sun", 274]
	];

	/* ---------- worlds ---------- */
	C.WORLDS = {
		earth: { name: "Test track (Earth)", g: 9.81, rho: 1.225, car: "sports", seed: 7, size: 2400, n: 480,
			sky: ["#5d9be0", "#cfe3f5"], fog: ["#cfe3f5", 380, 1700], ground: ["#5f8f3e", "#7aa64e", "#8a7c55"], sun: [0.55, 0.75, 0.35], sunCol: "#fff6e5", amb: 0.55,
			track: true, trees: true, mountains: true, desc: "Grass, an asphalt oval, jumps, a loop, a stunt park and 2.4 km of hills and mountains to fly over." },
		moon: { name: "The Moon", g: 1.62, rho: 0, car: "rover", seed: 11, size: 2400, n: 480,
			sky: ["#000000", "#05060a"], fog: null, ground: ["#8d8d8a", "#a8a8a3", "#6e6e6b"], sun: [-0.4, 0.45, 0.6], sunCol: "#ffffff", amb: 0.18,
			stars: true, planet: "earth", craters: 420, desc: "1/6 of Earth's gravity, no air, craters and the Earth in a black sky." },
		mars: { name: "Mars", g: 3.71, rho: 0.020, car: "rover", seed: 23, size: 2400, n: 480,
			sky: ["#c9905f", "#e8c49a"], fog: ["#d9ad80", 260, 1300], ground: ["#a5532c", "#c06b3c", "#7d3d22"], sun: [0.3, 0.6, -0.5], sunCol: "#fff0dc", amb: 0.5,
			dunes: true, rocks: 420, craters: 110, desc: "38% of Earth's gravity, thin air, red dunes and rocks." },
		ceres: { name: "Ceres (dwarf planet)", g: 0.28, rho: 0, car: "buggy", seed: 31, size: 2000, n: 400,
			sky: ["#000000", "#020205"], fog: null, ground: ["#55524f", "#6c6864", "#3e3c3a"], sun: [0.7, 0.3, 0.3], sunCol: "#ffffff", amb: 0.16,
			stars: true, planet: "saturn", craters: 520, bumpy: true, desc: "3% of Earth's gravity: one bump and you fly for half a minute." },
		jupiter: { name: "Heavy world (Jupiter g)", g: 24.79, rho: 1.225, car: "monster", seed: 41, size: 2400, n: 480,
			sky: ["#b08a5d", "#e6cfa6"], fog: ["#dcc39a", 300, 1400], ground: ["#8c7a5a", "#a08c66", "#6b5c43"], sun: [0.5, 0.7, 0.2], sunCol: "#fff3d6", amb: 0.5,
			track: true, desc: "An imaginary solid surface with Jupiter's gravity (2.5 times Earth's): everything is heavy." }
	};
	C.WORLD_ORDER = ["earth", "moon", "mars", "ceres", "jupiter"];

	/* ---------- cars ----------
	   l/w/h = body box (m); cab = [height, length share, z offset share] or null; wr = wheel radius, ww = wheel width,
	   wx = half track, wf / wb = front / rear axle z, ry = wheel mount height (body-local), rest = suspension rest length,
	   k = spring stiffness (per unit mass, Rapier units), drive: "rwd" | "fwd" | "awd", F = engine force per driven wheel (N) at standstill,
	   vmax = engine top speed (m/s), cdA = drag area (m^2), grip = tyre friction slip. */
	C.CARS = {
		sports: { name: "Sports car", mass: 1250, l: 4.3, w: 1.85, h: 0.55, cab: [0.5, 0.45, -0.05], wr: 0.34, ww: 0.26, wx: 0.82, wf: 1.35, wb: -1.35, ry: -0.05, rest: 0.30, k: 34, drive: "rwd", F: 3400, vmax: 72, cdA: 0.62, grip: 2.4, steer: 0.55, color: "#d62828" },
		suv: { name: "SUV", mass: 2100, l: 4.7, w: 1.95, h: 0.8, cab: [0.7, 0.6, -0.1], wr: 0.40, ww: 0.28, wx: 0.86, wf: 1.45, wb: -1.4, ry: -0.15, rest: 0.42, k: 28, drive: "awd", F: 2600, vmax: 55, cdA: 0.95, grip: 2.0, steer: 0.5, color: "#2b6cb0" },
		truck: { name: "Pickup truck", mass: 2500, l: 5.6, w: 2.0, h: 0.85, cab: [0.75, 0.32, 0.18], wr: 0.42, ww: 0.3, wx: 0.88, wf: 1.85, wb: -1.75, ry: -0.15, rest: 0.45, k: 30, drive: "awd", F: 3000, vmax: 50, cdA: 1.1, grip: 2.0, steer: 0.48, color: "#e5e5e5", bed: true },
		bus: { name: "Bus", mass: 11000, l: 11, w: 2.5, h: 2.6, cab: null, wr: 0.5, ww: 0.34, wx: 1.05, wf: 3.6, wb: -3.2, ry: -1.1, rest: 0.4, k: 34, drive: "rwd", F: 16000, vmax: 30, cdA: 6.5, grip: 2.0, steer: 0.5, color: "#f2b705", windows: true },
		monster: { name: "Monster truck", mass: 4200, l: 4.6, w: 2.2, h: 0.75, cab: [0.7, 0.45, -0.05], wr: 0.95, ww: 0.75, wx: 1.35, wf: 1.65, wb: -1.65, ry: 0.15, rest: 0.85, k: 22, drive: "awd", F: 7500, vmax: 42, cdA: 1.6, grip: 2.6, steer: 0.55, color: "#7b2cbf" },
		buggy: { name: "Dune buggy", mass: 700, l: 3.3, w: 1.7, h: 0.4, cab: null, cage: true, wr: 0.42, ww: 0.32, wx: 0.85, wf: 1.15, wb: -1.1, ry: 0.0, rest: 0.5, k: 26, drive: "rwd", F: 2200, vmax: 45, cdA: 0.8, grip: 2.4, steer: 0.6, color: "#ff8800" },
		rover: { name: "Lunar rover", mass: 700, l: 3.1, w: 1.9, h: 0.3, cab: null, rover: true, wr: 0.41, ww: 0.24, wx: 0.95, wf: 1.15, wb: -1.15, ry: 0.0, rest: 0.45, k: 22, drive: "awd", F: 1200, vmax: 22, cdA: 0.9, grip: 2.2, steer: 0.6, color: "#c9b27c" },
		sedan: { name: "Family car", mass: 1450, l: 4.7, w: 1.83, h: 0.6, cab: [0.5, 0.48, -0.05], wr: 0.33, ww: 0.24, wx: 0.8, wf: 1.42, wb: -1.38, ry: -0.08, rest: 0.30, k: 30, drive: "fwd", F: 2600, vmax: 58, cdA: 0.66, grip: 2.2, steer: 0.55, color: "#4a6f8a" },
		hatch: { name: "Hatchback", mass: 1150, l: 4.0, w: 1.76, h: 0.6, cab: [0.52, 0.55, -0.12], wr: 0.31, ww: 0.22, wx: 0.77, wf: 1.25, wb: -1.25, ry: -0.08, rest: 0.28, k: 32, drive: "fwd", F: 2200, vmax: 52, cdA: 0.62, grip: 2.2, steer: 0.58, color: "#e9e4d4" },
		police: { name: "Police car", mass: 1700, l: 4.9, w: 1.9, h: 0.6, cab: [0.52, 0.46, -0.05], wr: 0.34, ww: 0.26, wx: 0.82, wf: 1.48, wb: -1.42, ry: -0.08, rest: 0.30, k: 32, drive: "rwd", F: 3600, vmax: 68, cdA: 0.7, grip: 2.3, steer: 0.55, color: "#f4f6f8", siren: "police", livery: "police" },
		taxi: { name: "Taxi", mass: 1550, l: 4.8, w: 1.85, h: 0.6, cab: [0.5, 0.48, -0.05], wr: 0.33, ww: 0.24, wx: 0.8, wf: 1.45, wb: -1.4, ry: -0.08, rest: 0.30, k: 30, drive: "fwd", F: 2600, vmax: 56, cdA: 0.68, grip: 2.2, steer: 0.55, color: "#f5c518", taxi: true, livery: "taxi" },
		muscle: { name: "Muscle car", mass: 1650, l: 4.9, w: 1.95, h: 0.62, cab: [0.48, 0.4, -0.12], wr: 0.36, ww: 0.3, wx: 0.84, wf: 1.5, wb: -1.4, ry: -0.06, rest: 0.30, k: 32, drive: "rwd", F: 4400, vmax: 72, cdA: 0.72, grip: 2.3, steer: 0.52, color: "#1b4d9b", livery: "stripes" },
		rally: { name: "Rally car", mass: 1250, l: 4.1, w: 1.82, h: 0.6, cab: [0.52, 0.55, -0.12], wr: 0.33, ww: 0.26, wx: 0.8, wf: 1.28, wb: -1.25, ry: -0.04, rest: 0.38, k: 30, drive: "awd", F: 2700, vmax: 62, cdA: 0.7, grip: 2.7, steer: 0.6, color: "#0f8a5f", livery: "rally" },
		race: { name: "Race car", mass: 760, l: 5.0, w: 1.9, h: 0.42, cab: null, f1: true, wr: 0.33, ww: 0.38, wx: 0.78, wf: 1.75, wb: -1.55, ry: -0.04, rest: 0.13, k: 70, drive: "rwd", F: 4600, vmax: 88, cdA: 0.95, grip: 2.9, steer: 0.5, color: "#c1121f" },
		limo: { name: "Limousine", mass: 2800, l: 6.8, w: 1.95, h: 0.62, cab: [0.52, 0.66, -0.06], wr: 0.35, ww: 0.26, wx: 0.84, wf: 2.4, wb: -2.3, ry: -0.08, rest: 0.30, k: 30, drive: "rwd", F: 3800, vmax: 55, cdA: 0.85, grip: 2.2, steer: 0.5, color: "#111111" },
		van: { name: "Delivery van", mass: 2400, l: 5.4, w: 2.0, h: 0.95, cab: [1.0, 0.78, -0.08], wr: 0.36, ww: 0.26, wx: 0.86, wf: 1.75, wb: -1.75, ry: -0.2, rest: 0.34, k: 30, drive: "rwd", F: 3300, vmax: 44, cdA: 2.1, grip: 2.0, steer: 0.5, color: "#f4f4f4" },
		ambulance: { name: "Ambulance", mass: 3300, l: 5.9, w: 2.1, h: 1.0, cab: [1.15, 0.8, -0.08], wr: 0.38, ww: 0.28, wx: 0.9, wf: 1.95, wb: -1.9, ry: -0.22, rest: 0.36, k: 30, drive: "rwd", F: 3800, vmax: 46, cdA: 2.4, grip: 2.0, steer: 0.5, color: "#f7f7f2", siren: "ems", livery: "ems" },
		fire: { name: "Fire truck", mass: 13000, l: 9.6, w: 2.5, h: 1.1, cab: [1.3, 0.86, -0.05], wr: 0.52, ww: 0.36, wx: 1.05, wf: 3.4, wb: -3.0, ry: -0.42, rest: 0.4, k: 34, drive: "rwd", F: 19000, vmax: 33, cdA: 7, grip: 2.0, steer: 0.48, color: "#c8102e", siren: "fire", ladder: true },
		/* forklift: drives on the front wheels, steers with the back ones (steerRear), cz = the counterweight pulls the centre of mass back, vst = speed (m/s) at which it steers half as far.
		   fork: max = lift height, up / down = m/s, z0 .. z0 + len = where the prongs are, x = half their spread */
		forklift: { name: "Forklift", mass: 3600, l: 2.2, w: 1.15, h: 0.7, cab: null, fork: { max: 3.2, up: 0.75, down: 0.95, z0: 1.3, len: 1.15, x: 0.3, low: -0.06 }, cz: -0.3, steerRear: true, wr: 0.33, ww: 0.24, wx: 0.5, wf: 0.72, wb: -0.68, ry: -0.15, rest: 0.16, k: 60, drive: "fwd", F: 5200, vmax: 7, cdA: 1.8, grip: 2.2, steer: 0.85, vst: 2.6, color: "#f2a900" },
		kart: { name: "Go-kart", mass: 160, l: 1.8, w: 1.25, h: 0.25, cab: null, kart: true, wr: 0.15, ww: 0.18, wx: 0.58, wf: 0.6, wb: -0.6, ry: -0.05, rest: 0.12, k: 60, drive: "rwd", F: 520, vmax: 28, cdA: 0.5, grip: 2.6, steer: 0.55, color: "#16a34a" }
	};
	/* side profiles for the closed cars (drawn by extruding them across the car's width): z from the rear (-0.5) to the front (+0.5) of the length,
	   y from the bottom (0) to the top (1) of body + cabin height. win = side window, ws / rs = front / rear screen edge (bottom, top). */
	C.PROFILES = {
		coupe: { body: [[-.5, .12], [-.5, .45], [-.46, .52], [-.3, .55], [-.13, .88], [.06, .92], [.24, .6], [.46, .47], [.5, .38], [.5, .12]], win: [[-.12, .6], [-.05, .82], [.06, .85], [.2, .6]], ws: [[.235, .6], [.075, .905]], rs: [[-.29, .56], [-.135, .875]] },
		suv: { body: [[-.5, .1], [-.5, .82], [-.46, .93], [.16, .95], [.3, .62], [.47, .55], [.5, .45], [.5, .1]], win: [[-.44, .62], [-.42, .86], [.14, .88], [.26, .63]], ws: [[.295, .63], [.165, .935]] },
		pickup: { body: [[-.5, .1], [-.5, .55], [-.06, .55], [-.05, .94], [.14, .95], [.27, .62], [.47, .55], [.5, .45], [.5, .1]], win: [[-.03, .62], [-.025, .86], [.12, .88], [.235, .63]], ws: [[.265, .63], [.145, .935]] },
		bus: { body: [[-.5, .06], [-.5, .96], [-.48, 1], [.47, 1], [.5, .95], [.5, .06]], win: [[-.46, .55], [-.46, .86], [.38, .86], [.38, .55]], ws: [[.5, .5], [.5, .9]] },
		sedan: { body: [[-.5, .12], [-.5, .5], [-.47, .56], [-.33, .58], [-.2, .9], [.1, .93], [.27, .6], [.47, .52], [.5, .42], [.5, .12]], win: [[-.18, .62], [-.13, .84], [.09, .86], [.23, .62]], ws: [[.265, .62], [.115, .915]], rs: [[-.32, .6], [-.205, .885]] },
		hatch: { body: [[-.5, .12], [-.5, .62], [-.44, .88], [.08, .93], [.27, .6], [.47, .52], [.5, .42], [.5, .12]], win: [[-.38, .62], [-.33, .84], [.06, .86], [.22, .62]], ws: [[.265, .62], [.095, .915]], rs: [[-.49, .64], [-.445, .86]] },
		muscle: { body: [[-.5, .15], [-.5, .5], [-.47, .55], [-.28, .57], [-.14, .88], [.05, .9], [.2, .6], [.46, .55], [.5, .45], [.5, .15]], win: [[-.12, .6], [-.07, .82], [.04, .84], [.16, .6]], ws: [[.195, .6], [.065, .885]], rs: [[-.275, .58], [-.145, .865]] },
		limo: { body: [[-.5, .12], [-.5, .5], [-.47, .55], [-.38, .58], [-.3, .9], [.17, .92], [.3, .6], [.47, .52], [.5, .42], [.5, .12]], win: [[-.28, .62], [-.24, .84], [.15, .86], [.27, .62]], ws: [[.295, .62], [.18, .905]], rs: [[-.37, .6], [-.305, .88]] },
		van: { body: [[-.5, .1], [-.5, .97], [-.48, 1], [.18, 1], [.34, .6], [.47, .52], [.5, .42], [.5, .1]], win: [[.02, .62], [.02, .9], [.17, .92], [.3, .62]], ws: [[.335, .62], [.19, .98]] },
		fire: { body: [[-.5, .1], [-.5, .78], [.16, .78], [.18, 1], [.44, 1], [.5, .82], [.5, .1]], win: [[.2, .62], [.2, .92], [.42, .92], [.46, .62]], ws: [[.5, .6], [.5, .95]] }
	};
	C.STYLE = { sports: "coupe", suv: "suv", truck: "pickup", bus: "bus", monster: "suv", sedan: "sedan", hatch: "hatch", police: "sedan", taxi: "sedan", muscle: "muscle", rally: "hatch", limo: "limo", van: "van", ambulance: "van", fire: "fire" };
	/* how the car menu groups them */
	C.CAR_GROUPS = [["Everyday cars", ["sedan", "hatch", "taxi", "suv", "truck", "van", "limo"]], ["Fast cars", ["sports", "muscle", "rally", "race", "kart"]],
		["Big and emergency", ["police", "ambulance", "fire", "bus", "monster", "forklift"]], ["Off-road and space", ["buggy", "rover"]]];
	/* new cars go at the END of this list: online play sends a car as its index here */
	C.CAR_ORDER = ["sports", "suv", "truck", "bus", "monster", "buggy", "rover", "kart", "sedan", "hatch", "police", "taxi", "muscle", "rally", "race", "limo", "van", "ambulance", "fire", "forklift"];

	/* ---------- aircraft ----------
	   A plane is a "car" with fly: {...}: the same Rapier vehicle controller carries it on its wheels (two main wheels + a twin nose wheel,
	   wxf = nose half track), and C.aero adds the air forces every physics step. Body axes as for the cars: +Z nose, +Y up, +X left wing.
	   fly: S wing area (m^2), b span, c chord, e span efficiency, CL0 lift at zero angle, CLa lift slope (/rad, finite wing), aS stall angle,
	   CD0 parasite drag, flap = [lift, drag, stall-angle change, nose-down pitch] per notch (0, 1, 2), P engine power (W) + eta propeller
	   efficiency (thrust = eta P / v, capped at the static thrust T0) or jet: true (thrust T0 falling 10% by 250 m/s),
	   Cm* pitch (0 / angle / elevator / pitch-rate damping), Cl* roll (aileron / damping / dihedral), Cn* yaw (weathervane / rudder / damping),
	   CY sideways force, I = [pitch, yaw, roll] moments of inertia (kg m^2), cols = fuselage boxes [half x, half y, half z, y, z]
	   (the tail box sits higher, like the upswept tail, so the plane can rotate ~15 degrees before the tail touches). Values are typical light-aircraft / small-jet numbers. */
	C.CARS.plane = { name: "Light plane", mass: 1100, l: 7.6, w: 1.15, h: 1.3, cab: null, wr: 0.28, ww: 0.16, wx: 1.25, wxf: 0.1, wf: 2.2, wb: -0.42, ry: -0.6, rest: 0.42, k: 46,
		drive: "rwd", F: 3300, vmax: 70, cdA: 0.5, grip: 0.9, steer: 0.5, color: "#f4f4f2",
		fly: { S: 16.2, b: 11, c: 1.5, e: 0.8, CL0: 0.3, CLa: 5.0, aS: 0.27, CD0: 0.032, flap: [[0, 0, 0, 0], [0.35, 0.014, -0.02, 0.03], [0.62, 0.045, -0.035, 0.06]],
			P: 120000, eta: 0.8, T0: 3300, Cm0: 0.04, Cma: -0.9, Cme: 0.36, Cmq: -12, Cla: 0.09, Clp: -0.45, Clb: 0.09, Cnb: 0.12, Cnr: -0.15, Cnd: 0.075, CY: -0.6, I: [1350, 2450, 1300],
			wingY: 0.78, wingZ: -0.15, fz: -0.8, tail: [1.7, 0.22, -3.95], eye: [0.28, 0.62, 0.3], cols: [[0.575, 0.65, 2.4, 0.05, 0.6], [0.3, 0.3, 1.4, 0.35, -3.2]], vRot: 28, desc: "A four-seat, 160 hp single-engine plane like a Cessna 172: lifts off at about 100 km/h, cruises near 210 km/h." } };
	C.CARS.jet = { name: "Stunt jet", mass: 4800, l: 11.5, w: 1.5, h: 1.5, cab: null, wr: 0.32, ww: 0.2, wx: 1.6, wxf: 0.12, wf: 3.6, wb: -0.6, ry: -0.75, rest: 0.45, k: 50,
		drive: "rwd", F: 36000, vmax: 260, cdA: 1.0, grip: 0.9, steer: 0.45, color: "#3d5a80",
		fly: { S: 24, b: 9.4, c: 2.8, e: 0.75, CL0: 0.1, CLa: 4.2, aS: 0.3, CD0: 0.022, flap: [[0, 0, 0, 0], [0.3, 0.02, -0.02, 0.02], [0.55, 0.06, -0.04, 0.04]],
			jet: true, T0: 36000, Cm0: 0.01, Cma: -0.6, Cme: 0.3, Cmq: -14, Cla: 0.05,  Clp: -0.35, Clb: 0.04, Cnb: 0.1, Cnr: -0.18, Cnd: 0.06, CY: -0.7, I: [28000, 33000, 6500],
			wingY: 0.05, wingZ: -0.8, fz: -0.45, tail: [2.3, 0.3, -5.3], eye: [0, 0.74, 2.3], cols: [[0.75, 0.75, 3.0, 0.05, 2.35], [0.6, 0.45, 2.8, 0.2, -3.45]], vRot: 60, desc: "A small aerobatic jet trainer with 36 kN of thrust: needs about 200 km/h to lift off, rolls fast and climbs straight up." } };
	/* fighter (2026-12-14): an F-16-sized single-engine fighter. Tab = afterburner thrust: the last 15% of the throttle (above 85%) lights it.
	   I = [pitch, yaw, roll] like an F-16 (Iyy 75,700, Izz 85,600, Ixx 12,900 kg m^2). Lifts off near 280 km/h, rolls very fast. */
	C.CARS.fighter = { name: "Fighter jet", mass: 12000, l: 15, w: 1.6, h: 1.6, cab: null, wr: 0.34, ww: 0.22, wx: 1.2, wxf: 0.12, wf: 4.4, wb: -0.45, ry: -0.95, rest: 0.45, k: 52,
		drive: "rwd", F: 76000, vmax: 400, cdA: 1.2, grip: 0.9, steer: 0.42, color: "#7d8a96", kind: "fighter",
		fly: { S: 27.9, b: 9.96, c: 3.45, e: 0.78, CL0: 0.05, CLa: 4.0, aS: 0.36, CD0: 0.021, flap: [[0, 0, 0, 0], [0.3, 0.02, -0.02, 0.02], [0.5, 0.05, -0.04, 0.035]],
			jet: true, T0: 76000, Tab: 127000, sb: 0.06, Cm0: 0.0, Cma: -0.45, Cme: 0.4, Cmq: -12, Cla: 0.06, Clp: -0.3, Clb: 0.03, Cnb: 0.1, Cnr: -0.2, Cnd: 0.06, CY: -0.7, I: [75700, 85600, 12900],
			wingY: 0.0, wingZ: -1.4, fz: -0.6, tail: [2.8, 0.25, -6.4], eye: [0, 0.95, 3.4], cols: [[0.85, 0.85, 3.6, 0.05, 2.6], [0.7, 0.55, 3.2, 0.25, -4.0]], vRot: 75,
			ck: { stick: true, e: [0, 1.12, 3.55] }, tipX: 4.98, tipZ: -2.6, beacon: [2.95, -6.9], landL: [0, -0.7, 4.6], flameZ: -9.0, flameR: 0.5, flameL: 3.2,
			desc: "An F-16-sized fighter: 76 kN of thrust and 127 kN with the afterburner (full throttle). Lifts off near 280 km/h and goes faster than sound." } };
	/* airliner (2026-12-14): a twin-engine narrow-body jet the size of a Boeing 737-800, no airline's colours. Light load (62 t). Two 121 kN engines.
	   I like a 737 (roll 1.2e6, pitch 3.0e6, yaw 4.1e6 kg m^2): slow to roll and pitch. Needs ~1 km of runway: start it at the long airport runway. */
	C.CARS.airliner = { name: "Airliner", mass: 62000, l: 39.5, w: 3.8, h: 4.0, cab: null, wr: 0.56, ww: 0.4, wx: 2.86, wxf: 0.3, wf: 13.4, wb: -1.3, ry: -1.9, rest: 0.6, k: 40,
		drive: "rwd", F: 240000, vmax: 260, cdA: 10, grip: 0.9, steer: 0.3, color: "#f4f6f8", kind: "airliner",
		fly: { S: 124.6, b: 35.8, c: 3.96, e: 0.82, CL0: 0.25, CLa: 5.2, aS: 0.24, CD0: 0.024, flap: [[0, 0, 0, 0], [0.55, 0.02, -0.02, 0.01], [1.1, 0.075, -0.03, 0.02]],
			jet: true, T0: 242000, sb: 0.09, ezK: 2.2, ezQ: 5, Cm0: 0.03, Cma: -1.0, Cme: 0.4, Cmq: -36, Cla: 0.06, Clp: -0.5, Clb: 0.09, Cnb: 0.13, Cnr: -0.22, Cnd: 0.07, CY: -0.8, I: [3.0e6, 4.1e6, 1.2e6],
			wingY: -1.15, wingZ: 0.2, fz: -0.6, tail: [6.4, 0.9, -17.6], eye: [-0.5, 0.9, 16.6], cols: [[1.9, 1.95, 17.5, 0, 0.5], [1.2, 1.0, 2.5, 1.2, -18.8]], vRot: 75,
			ck: { stick: false, e: [-0.5, 0.75, 16.4] }, tipX: 17.9, tipZ: -4.6, beacon: [2.2, 0.5], landL: [3.2, -1.2, 1.2], flameZ: -1.0, flameR: 0, flameL: 0,
			desc: "A twin-engine airliner the size of a Boeing 737: 62 tonnes, 242 kN of thrust. Slow and steady: it needs about 1 km of runway and lifts off near 270 km/h." } };
	/* helicopter (2026-12-15): a five-seat light helicopter the size of a Bell 206 / Airbus H125 (1.45 t, 10.7 m rotor), no maker's colours.
	   It rides on its four skid corners (the vehicle controller's wheels, brakes on) and has fly: {...} like a plane so every flying menu and
	   camera works, but fly.heli = the rotor model used instead of wings (C.heliAir, flown by C.heliPilot in easy flying).
	   heli: Tmax most rotor thrust at sea level (1.75 x weight), D rotor diameter, A = [side, top, front] drag areas (m^2, incl. Cd), M = cyclic
	   pitch / roll + pedal yaw moments at full stick (N m), K = rotor damping [pitch, yaw, roll] (N m per rad/s), Qr = main-rotor reaction
	   (yaws the cabin right, the tail rotor has to cancel it), fin = tail-fin weathervane, vMax = where the retreating blade starts to stall. */
	C.CARS.heli = { name: "Helicopter", mass: 1450, l: 9.5, w: 1.5, h: 1.6, cab: null, wr: 0.12, ww: 0.1, wx: 1.05, wxf: 1.05, wf: 1.05, wb: -1.05, ry: -0.9, rest: 0.3, k: 40,
		drive: "rwd", F: 0, vmax: 70, cdA: 3, grip: 1.6, steer: 0, color: "#c0392b", kind: "heli",
		fly: { heli: { Tmax: 24900, D: 10.7, A: [8, 14, 3.0], M: [5500, 6500, 3600], K: [4400, 3900, 2700], Qr: 3000, fin: 50, vMax: 68, Zw: 800 },
			S: 1, b: 2.3, c: 0.3, e: 0.8, CL0: 0, CLa: 0.1, aS: 0.3, CD0: 0.3, flap: [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], P: 313000, eta: 0.7, T0: 0,
			Cm0: 0, Cma: 0, Cme: 0, Cmq: 0, Cla: 0, Clp: 0, Clb: 0, Cnb: 0, Cnr: 0, Cnd: 0, CY: 0, I: [2200, 2600, 900],
			wingY: -0.85, wingZ: 0, fz: 0, tail: [0.6, 0.35, -5.2], eye: [0.35, 0.55, 0.9], cols: [[0.75, 0.8, 1.6, 0.05, 0.35], [0.18, 0.2, 2.3, 0.35, -3.6]], vRot: 0,
			ck: { stick: true, e: [0.35, 0.62, 0.95] },
			desc: "A five-seat light helicopter like a Bell 206: lifts straight up, hovers, flies sideways and backwards, cruises near 220 km/h." } };
	C.HELI_ORDER = ["heli"];
	C.isHeli = function (k) { return !!(C.CARS[k] && C.CARS[k].fly && C.CARS[k].fly.heli); };
	/* rotor thrust factor near the ground (ground effect) and in forward flight (translational lift, then retreating-blade stall past vMax) */
	C.heliLift = function (H, agl, V) {
		var ge = 1 + 0.15 * Math.max(0, 1 - (agl || 99) / H.D), etl = 1 + 0.12 * Math.min(1, V / 12) - 0.9 * Math.max(0, (V - H.vMax) / 20);
		return ge * Math.max(0.2, etl);
	};
	/* the rotor and the air on a helicopter. vb = air velocity in body axes, wb = turn rates (body), ctl = {coll 0..1, cp (+1 = cyclic back =
	   nose up), cr (+1 = roll right), ped (+1 = yaw right)}, rho air density, agl height above ground. Returns force F + torque T (body axes). */
	C.heliAir = function (H, vb, wb, ctl, rho, agl) {
		var out = { F: { x: 0, y: 0, z: 0 }, T: { x: 0, y: 0, z: 0 }, thrust: 0, V: 0 }, rk = (rho || 0) / C.AIR_EARTH;
		var V = Math.sqrt(vb.x * vb.x + vb.y * vb.y + vb.z * vb.z); out.V = V;
		var coll = Math.max(0, Math.min(1, ctl.coll || 0)), T = H.Tmax * coll * rk * C.heliLift(H, agl, Math.sqrt(vb.x * vb.x + vb.z * vb.z));
		out.thrust = T; out.F.y += T;
		/* inflow damping: climbing makes the air come down through the disc faster and the blades lift less; sinking does the opposite
		   (Zw N per m/s, about 0.55 / s of the weight, like a real light helicopter; it fades in fast forward flight). So power over a hover gives a steady climb, not a rocket. */
		var hs2 = vb.x * vb.x + vb.z * vb.z; out.F.y -= rk * (H.Zw || 0) * vb.y / (1 + hs2 / 900); /* in fast forward flight the disc is tilted into the wind: no extra brake on it then */
		var h = 0.5 * (rho || 0); out.F.x -= h * H.A[0] * vb.x * Math.abs(vb.x); out.F.y -= h * H.A[1] * vb.y * Math.abs(vb.y); out.F.z -= h * H.A[2] * vb.z * Math.abs(vb.z);
		/* the blades only push on air: cyclic, pedals and damping all scale with the air density (none on the Moon) */
		var cl = function (v) { return Math.max(-1, Math.min(1, v || 0)); };
		out.T.x = rk * (-H.M[0] * cl(ctl.cp) - H.K[0] * wb.x);
		out.T.z = rk * (H.M[2] * cl(ctl.cr) - H.K[2] * wb.z);
		out.T.y = rk * (-H.M[1] * cl(ctl.ped) - H.Qr * coll - H.K[1] * wb.y) + H.fin * h * vb.z * vb.x;
		return out;
	};
	/* the collective that holds a hover here (0..1+; > 1 = too heavy for this air / gravity) */
	C.heliHover = function (H, mass, g, rho, agl) { return rho > 0 ? mass * g / (H.Tmax * rho / C.AIR_EARTH * C.heliLift(H, agl, 0)) : Infinity; };
	/* Realistic flying, power from the keys (Shift / Z, + / -, ↑ ↓ in some setups): held = moves the power up / down; let go and it eases back
	   to a little under a hover (never up), so the helicopter slowly loses lift and sinks, like a car slowing when you lift off the gas.
	   thr 0..1, dir +1 / -1 / 0, hov = hover power here. Returns the new power. */
	C.HELI_IDLE = 0.07; /* how far under a hover the power settles when you let go: about 2 m/s down */
	C.heliPower = function (thr, dir, hov, dt) {
		thr = Math.max(0, Math.min(1, thr || 0));
		if (dir) return Math.max(0, Math.min(1, thr + dir * 0.45 * dt));
		var rest = isFinite(hov) ? Math.max(0, Math.min(1, hov - C.HELI_IDLE)) : 0;
		return thr > rest ? Math.max(rest, thr - 0.35 * dt) : thr;
	};
	/* Realistic flying help (stability augmentation, like the autopilot boxes real helicopters carry): the stick asks for a tilt, not
	   a spin, so holding it leans the helicopter over to at most ~25° forward / back and ~34° sideways and it never flips; let go of an axis
	   and it comes back level, leaning a little against its motion so it slows to a stop (no more drifting off faster and faster); the pedals ask for a turn rate, and with no pedal the tail rotor
	   cancels the main rotor's twist and stops the nose turning.
	   s = {pitch, bank, q, p, r} as for heliPilot, inp = {cp, cr, ped} -1..1 (+cp = nose up, +cr = roll right, +ped = nose right), coll = power.
	   Returns {cp, cr, ped}. */
	C.HELI_TILT = [0.45, 0.6]; /* most pitch / bank the stick asks for (rad) */
	C.heliAssist = function (s, inp, H, coll) {
		var cl = function (v, a) { return Math.max(-a, Math.min(a, v || 0)); }, cp = cl(inp.cp, 1), cr = cl(inp.cr, 1), ped = cl(inp.ped, 1);
		/* a stick let go leans it gently against the way it is moving (s.vf forward, s.vr right, m/s), so it coasts to a stop like a car */
		var tp = Math.abs(cp) < 0.05 ? cl(0.01 * (s.vf || 0), 0.15) : cp * C.HELI_TILT[0], tb = Math.abs(cr) < 0.05 ? cl(-0.012 * (s.vr || 0), 0.15) : cr * C.HELI_TILT[1];
		return {
			cp: cl(2.2 * (tp - s.pitch) - 1.1 * s.q, 1),
			cr: cl(2.8 * (tb - s.bank) - 0.9 * s.p, 1),
			ped: cl(1.5 * (ped * 0.9 - s.r) - (H.Qr * (coll || 0)) / H.M[1], 1)
		};
	};
	/* Easy flying for the helicopter: the keys ask for a speed and the pilot flies the real cyclic, collective and pedals.
	   s = {pitch (+ nose up), bank (+ right wing down), q (nose-up rate), p (roll-right rate), r (yaw-right rate), hdg (heading), vf (forward speed, level),
	   vr (sideways, + = right), vs (climb), y, agl, aglA (clearance over the ground ahead), ground, hov (hover collective here)};
	   inp = {fwd -1..1, turn -1..1, side -1..1, up -1..1, go (take off)}. Lets go = stops and hovers where it is. Returns {coll, cp, cr, ped, toff}. */
	C.heliPilot = function (P, s, inp, H, dt) {
		var cl = function (v, a, b) { return Math.max(a, Math.min(b, v)); }, fwd = cl(inp.fwd || 0, -1, 1), turn = cl(inp.turn || 0, -1, 1), side = cl(inp.side || 0, -1, 1), up = cl(inp.up || 0, -1, 1);
		if (inp.go) { P.toff = true; P.hold = s.y + Math.max(0, 25 - s.agl); }
		if (s.ground && (fwd > 0.2 || up > 0.2)) P.toff = true;
		var out = { coll: 0, cp: 0, cr: 0, ped: 0, toff: !!P.toff };
		if (s.ground && !P.toff) { P.i = 0; P.hold = null; return out; } /* sitting on the skids: rotor at flat pitch */
		/* height: hold it when nothing asks for up / down; climbing out of a take-off goes to at least 6 m before moving off */
		var vsT;
		if (up) { vsT = up * (up > 0 ? 7 : 5 + Math.min(5, Math.max(0, s.agl - 20) / 15)); P.hold = null; } /* comes down faster when high up */
		else { if (P.hold == null) P.hold = s.y; vsT = cl(0.5 * (P.hold - s.y), -4, 4); }
		if (P.toff && s.agl < 6 && up >= 0) vsT = Math.max(vsT, 3);
		/* ground rising ahead (s.aglA = clearance over the next ~2 s of travel): climb over it, and keep the new height */
		var rise = s.aglA != null && !s.ground && up >= 0 && s.aglA < 30;
		if (rise) { vsT = Math.max(vsT, Math.min(12, (30 - s.aglA) * 0.7)); if (P.hold != null) P.hold = Math.max(P.hold, s.y); }
		if (s.agl > 6) P.toff = false;
		/* coming down onto the ground: slow the sink in the last few metres, then settle */
		if (vsT < 0 && s.agl < 8) vsT = Math.max(vsT, -0.6 - s.agl * 0.35);
		if (s.ground && up < 0) { P.i = 0; P.hold = null; P.toff = false; return out; }
		var lowF = s.agl < 4 && !s.ground ? 0.3 : 1; /* no fast forward flight on the skid tips */
		var vfT = fwd * (fwd > 0 ? H.vMax * 0.92 : 15) * lowF * (rise ? Math.max(0.15, s.aglA / 30) : 1), vrT = side * 12 * lowF; /* and slows down while it climbs over */
		var fk = Math.min(1, Math.max(0, s.vf) / 30), bankC = turn * 0.75 * Math.min(1, Math.max(0, s.vf) / 20); /* coordinated bank in fast turns */
		var pitchT = cl(-0.03 * (vfT - s.vf), -0.5, 0.3), bankT = cl((1 - fk) * 0.045 * (vrT - s.vr) + bankC, -0.8, 0.8);
		out.cp = cl(3.2 * (pitchT - s.pitch) - 1.6 * s.q, -1, 1);
		out.cr = cl(5.0 * (bankT - s.bank) - 1.4 * s.p, -1, 1);
		var rT = turn ? turn * 0.9 * (1 - fk) + fk * 9.81 * Math.tan(s.bank) / Math.max(10, s.vf) : 0; /* fast: the nose follows the banked turn */
		rT += fk * 0.06 * s.vr; /* and points into the airflow (no skidding) */
		/* heading hold (s.hdg = atan2(f.x, f.z), which falls as the nose turns right) */
		if (turn || s.hdg == null || P.hh == null) P.hh = s.hdg; else { var eh = s.hdg - P.hh; eh = Math.atan2(Math.sin(eh), Math.cos(eh)); rT = cl(1.5 * eh, -0.5, 0.5); }
		P.i = cl((P.i || 0) + (vsT - s.vs) * 0.04 * dt, -0.25, 0.25);
		var tilt = Math.max(0.5, Math.cos(s.pitch) * Math.cos(s.bank));
		out.coll = cl(s.hov / tilt + 0.06 * (vsT - s.vs) + P.i, 0, 1);
		out.ped = cl(1.5 * (rT - s.r) - (H.Qr * out.coll) / H.M[1], -1, 1);
		return out;
	};
	C.PLANE_ORDER = ["plane", "jet", "fighter", "airliner"];
	C.isPlane = function (k) { return !!(C.CARS[k] && C.CARS[k].fly); };
	C.FLAPS = ["Up", "Takeoff (10°)", "Landing (30°)"];
	C.AIR_EARTH = 1.225;

	/* lift coefficient at angle of attack a (rad) with flaps notch f: straight line up to the stall angle, then it falls away towards
	   the flat-plate value 1.1 sin 2a (what a wing does after the airflow breaks away from its top). Returns {CL, s (0 = flying, 1 = stalled)} */
	C.liftCoef = function (A, a, f) {
		var F = A.flap[f | 0] || A.flap[0], aP = A.aS + F[2], aN = -(A.aS * 0.8), CL0 = A.CL0 + F[0];
		var lin = CL0 + A.CLa * a, plate = 1.1 * Math.sin(2 * a);
		if (a <= aP && a >= aN) return { CL: lin, s: 0 };
		var edge = a > aP ? aP : aN, peak = CL0 + A.CLa * edge, k = Math.exp(-Math.abs(a - edge) / 0.09);
		return { CL: peak * k + plate * (1 - k), s: 1 - k };
	};
	C.dragCoef = function (A, a, f, CL, s, V) {
		var F = A.flap[f | 0] || A.flap[0], AR = A.b * A.b / A.S, sn = Math.sin(a);
		return A.CD0 + F[1] + CL * CL / (Math.PI * A.e * AR) + 1.28 * sn * sn * s + C.waveDrag(V);
	};
	C.AB = 0.85; /* throttle above this lights a fighter's afterburner */
	C.thrust = function (A, v, thr) {
		thr = Math.max(0, Math.min(1, thr));
		if (A.jet) { var T = A.Tab ? (thr <= C.AB ? thr / C.AB * A.T0 : A.T0 + (thr - C.AB) / (1 - C.AB) * (A.Tab - A.T0)) : thr * A.T0; return T * Math.max(0.6, 1 - Math.abs(v) / (A.lapse || 2500)); } /* lapse: big fan engines lose thrust quickly as the speed rises */
		return thr * Math.min(A.T0, A.eta * A.P / Math.max(1, Math.abs(v)));
	};
	C.afterburner = function (A, thr) { return !!(A && A.Tab && thr > C.AB + 0.01); };
	/* drag rise near the speed of sound (sea level, 340 m/s): shock waves add drag above ~Mach 0.85, most of it by Mach 1.1 */
	C.waveDrag = function (V) { var M = Math.abs(V || 0) / 340; if (M < 0.85) return 0; var x = Math.min(M, 1.15) - 0.85; return 0.55 * x * x + (M > 1.15 ? 0.012 * (M - 1.15) : 0); };
	/* stall speed in level flight: weight = lift at the biggest CL. rho 0 (the Moon) = Infinity */
	C.stallSpeed = function (A, mass, g, rho, f) {
		if (!(rho > 0)) return Infinity; if (g <= 0) return 0;
		if (A.heli) return C.heliHover(A.heli, mass, g, rho, 99) <= 1 ? 0 : Infinity; /* a helicopter needs no speed, only enough air to hover */
		var F = A.flap[f | 0] || A.flap[0], clMax = A.CL0 + F[0] + A.CLa * (A.aS + F[2]);
		return Math.sqrt(2 * mass * g / (rho * A.S * clMax));
	};
	/* fastest level flight: thrust = drag (bisection over speed); 0 if it can never hold itself up */
	C.topSpeed = function (A, mass, g, rho) {
		if (!(rho > 0)) return 0;
		if (A.heli) return C.heliHover(A.heli, mass, g, rho, 99) <= 0.95 ? A.heli.vMax : 0;
		function excess(v) { var q = 0.5 * rho * v * v, CL = mass * g / (q * A.S), D = q * A.S * (A.CD0 + CL * CL / (Math.PI * A.e * A.b * A.b / A.S) + C.waveDrag(v)); return C.thrust(A, v, 1) - D; }
		var vs = C.stallSpeed(A, mass, g, rho, 0), hi = 700, lo = vs * 1.02;
		if (excess(lo) < 0) { var best = -1; for (var v = lo; v < hi; v += 2) if (excess(v) >= 0) { best = v; break; } if (best < 0) return 0; lo = best; }
		if (excess(hi) > 0) return hi;
		for (var i = 0; i < 50; i++) { var m = (lo + hi) / 2; if (excess(m) > 0) lo = m; else hi = m; }
		return lo;
	};
	/* the air forces on an aircraft. vb = velocity through the air in body axes {x, y, z}, wb = turn rate in body axes (rad/s),
	   ctl = {elev (+1 = stick back = nose up), ail (+1 = roll right), rud (+1 = yaw right), flap 0..2, thr 0..1}, rho = air density,
	   I + dt (optional) = cap each damping torque so it can never reverse a turn within one physics step.
	   Returns force F and torque T in body axes (N, N m) plus alpha, beta (rad), V, q (dynamic pressure), CL, stall (0..1). */
	C.aero = function (A, vb, wb, ctl, rho, dt, I) {
		var V = Math.sqrt(vb.x * vb.x + vb.y * vb.y + vb.z * vb.z), out = { F: { x: 0, y: 0, z: 0 }, T: { x: 0, y: 0, z: 0 }, alpha: 0, beta: 0, V: V, q: 0, CL: 0, stall: 0, thrust: 0 };
		var f = ctl.flap | 0, Fl = A.flap[f] || A.flap[0];
		out.thrust = C.thrust(A, vb.z, ctl.thr); out.F.z += out.thrust;
		if (!(rho > 0) || V < 0.5) return out;
		var q = 0.5 * rho * V * V, S = A.S, a = Math.atan2(-vb.y, vb.z), bt = Math.asin(Math.max(-1, Math.min(1, vb.x / V)));
		/* flying backwards (a > 90 degrees) keeps the flat-plate behaviour */
		var aw = a > Math.PI / 2 ? Math.PI - a : a < -Math.PI / 2 ? -Math.PI - a : a;
		var L = C.liftCoef(A, aw, f), CD = C.dragCoef(A, aw, f, L.CL, L.s, V) + 0.4 * bt * bt + (ctl.sb || 0) * (A.sb || 0); /* sb = spoilers / speed brakes out */
		out.alpha = a; out.beta = bt; out.q = q; out.CL = L.CL; out.stall = L.s;
		/* lift: at right angles to the airflow and to the wing span, in the plane's symmetry plane; drag: against the airflow */
		var vyz = Math.sqrt(vb.y * vb.y + vb.z * vb.z) || 1, lift = q * S * L.CL * (vyz * vyz) / (V * V), drag = q * S * CD, side = q * S * A.CY * bt;
		out.F.y += lift * vb.z / vyz; out.F.z += lift * -vb.y / vyz;
		out.F.x += -drag * vb.x / V + side; out.F.y += -drag * vb.y / V; out.F.z += -drag * vb.z / V;
		/* turning moments. Damping uses the turn rate scaled by span or chord / 2V (V at least 8 m/s so it stays sensible while taxiing) */
		var Vd = Math.max(8, V), pitchUp = -wb.x, rollR = wb.z, yawL = wb.y, auth = 1 - 0.55 * L.s; /* controls go soft in a stall */
		var CmU = A.Cm0 - Fl[3] + A.Cma * aw + A.Cme * (ctl.elev || 0) * auth, ClR = A.Cla * (ctl.ail || 0) * auth + A.Clb * bt, CnL = A.Cnb * bt - A.Cnd * (ctl.rud || 0);
		var dP = q * S * A.c * A.Cmq * pitchUp * A.c / (2 * Vd), dR = q * S * A.b * A.Clp * rollR * A.b / (2 * Vd), dY = q * S * A.b * A.Cnr * yawL * A.b / (2 * Vd);
		if (dt && I) { /* never more than 80% of the way to stopping the turn in one step */
			var cap = function (d, w, i) { var m = 0.8 * i * Math.abs(w) / dt; return Math.max(-m, Math.min(m, d)); };
			dP = cap(dP, pitchUp, I[0]); dY = cap(dY, yawL, I[1]); dR = cap(dR, rollR, I[2]);
		}
		out.T.x = -(q * S * A.c * CmU + dP); out.T.z = q * S * A.b * ClR + dR; out.T.y = q * S * A.b * CnL + dY;
		return out;
	};
	/* the throttle, flaps etc. are kept on the plane; this turns held keys into smooth control positions */
	C.ease = function (cur, want, rate, dt) { var d = want - cur, m = rate * dt; return cur + Math.max(-m, Math.min(m, d)); };
	/* artificial horizon numbers from the plane's forward / up vectors (world, Y up): pitch (+ = nose up) and bank (+ = right wing down), radians */
	C.attitude = function (f, u) {
		var pitch = Math.asin(Math.max(-1, Math.min(1, f.y)));
		/* left wing = up x forward; bank = how far the left wing is raised */
		var lx = u.y * f.z - u.z * f.y, ly = u.z * f.x - u.x * f.z, lz = u.x * f.y - u.y * f.x;
		var bank = Math.atan2(ly, u.y);
		void lx; void lz; return { pitch: pitch, bank: bank };
	};
	/* Easy flying: the stick asks for a turn and a climb, and this flies the real controls for you (the air forces stay the same).
	   P = memory kept on the plane {i, hold, toff}; s = {pitch, bank (+ = right wing down), V (air speed), vs (climb, m/s), alpha, q (nose-up
	   rate), p (roll-right rate), beta, agl, y, ground, vs0 (stall speed, flaps up), vRot, top, aLim (stall angle with the flaps now)};
	   inp = {climb (+1 = up), turn (+1 = right), spd 0..1 (cruise speed between safe-slow and fast), go (take-off pressed), brk}.
	   Let go of the stick and it levels the wings and holds its height; it never lets the wing stall, flares by itself near the
	   ground, and on the ground it brakes unless you are taking off. Returns {elev, ail, rud, thr, flap, brk, toff}. */
	C.easyPilot = function (P, s, inp, dt) {
		var D = Math.PI / 180, cl = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
		var climb = cl(inp.climb || 0, -1, 1), turn = cl(inp.turn || 0, -1, 1), V = Math.max(0, s.V || 0);
		var vMin = s.vs0 * 1.3, vMax = Math.max(vMin + 8, (s.top || vMin * 2) * 0.9), vc = vMin + cl(inp.spd == null ? 0.15 : inp.spd, 0, 1) * (vMax - vMin);
		var out = { elev: 0, ail: 0, rud: 0, thr: 0, flap: 1, brk: 0, toff: !!P.toff };
		/* after a touchdown it stays landed (small bounces included) until you take off again */
		var ground = s.ground || (s.agl < 2 && V < s.vs0 * 0.6); /* just put down, still settling on its wheels */
		if (ground && !P.toff) P.landed = true;
		if (P.landed && !ground && (s.agl > 4 || climb > 0.3 || inp.go)) P.landed = false;
		if (ground || P.landed) {
			if (inp.go || climb > 0.3) { P.toff = true; P.landed = false; }
			P.hold = null; P.i = 0;
			if (P.toff) {
				out.thr = 1; out.rud = turn * 0.7;
				/* rotate at lift-off speed: nose up to ~9 degrees */
				if (V > s.vRot) out.elev = cl(7 * (10 * D - s.pitch) - 1.5 * s.q, -1, 1);
			} else { out.brk = 1; out.rud = turn; out.elev = -0.6; out.flap = 0; out.sb = 1; } /* flaps up + nose down = the wing stops lifting, so the brakes can grip */
			out.toff = !!P.toff; return out;
		}
		if (P.toff && s.agl > 30) { P.toff = false; P.hold = s.y + Math.max(0, s.vs) * 1.5; }
		var gT;
		if (P.toff) gT = 8 * D;
		else if (Math.abs(climb) > 0.05) { gT = climb > 0 ? climb * 14 * D : climb * 20 * D; P.hold = null; }
		else { if (P.hold == null) P.hold = s.y + s.vs * 1.2; gT = Math.asin(cl((P.hold - s.y) * (s.ezK ? 0.06 : 0.2), -5, 5) / Math.max(V, 12)); }
		/* too slow: lower the nose to get speed back; near the ground: never sink faster than a gentle flare allows */
		if (V < s.vs0 * 1.15) gT = Math.min(gT, -4 * D);
		/* aglA = clearance over the highest ground in the next ~3 s of flight: rising ground ahead makes it climb */
		var clr = s.aglA == null ? s.agl : Math.min(s.agl, s.aglA);
		var vsMax = 1.1 + Math.max(0, clr - (s.vsL ? Math.max(0, -s.vs) * 3 : 0)) * (s.vsL ? 0.12 : 0.3); gT = Math.max(gT, -Math.asin(cl(vsMax / Math.max(V, 1), 0, 1)));
		if (s.aglA != null && s.aglA < 14 && s.agl - s.aglA > 1.5) { gT = Math.max(gT, Math.asin(cl((14 - s.aglA) / 3 / Math.max(V, 1), 0, 0.3))); P.rise = true; } else P.rise = false;
		var g = Math.asin(cl(s.vs / Math.max(V, 1), -1, 1)), err = gT - g;
		P.i = cl((P.i || 0) + err * dt * (s.ezK ? 0.5 : 2.5), -0.6, 0.6);
		/* a banked wing needs more lift (1 / cos bank) to hold its height: pull a little more in turns */
		/* the elevator bites harder the faster it flies (force ~ V^2), so the gains shrink with speed: no porpoising when fast */
		var kv = cl(Math.pow(s.vs0 * 1.5 / Math.max(V, 1), 2), 0.12, 1.4) * (s.ezK || 1); /* ezK / ezQ: a heavy, slow-to-pitch plane (the airliner) needs stronger pitch gains, more pitch damping, a slower trim and a slower height hold */
		var cb = Math.max(0.3, Math.cos(s.bank)), elev = (2.4 * err + P.i) * kv - (s.ezQ || 1.1) * s.q * Math.sqrt(kv) + (inp.bankMax > 40 ? 1.3 : 0.5) * (1 / cb - 1) * kv; /* steep dogfight banks pull harder */
		/* stall protection: the stick can't pull the wing past ~80% of its stall angle */
		var aCap = (s.aLim || 0.25) * 0.75; if (s.alpha > aCap) elev -= 9 * (s.alpha - aCap);
		out.elev = cl(elev, -1, 1);
		var bankT = turn * (inp.bankMax || 40) * D;
		out.ail = cl(2.2 * (bankT - s.bank) - 0.4 * s.p, -1, 1);
		out.rud = cl(-3 * (s.beta || 0), -1, 1);
		/* low down and not climbing = landing: hold only a safe margin over the stall instead of the cruise speed, so a slow
		   approach is not met with a burst of power (players read that as "the gas came on by itself") */
		var landing = s.agl < 30 && climb <= 0.05 && !P.toff && !inp.race; /* race = a ring course: low flying is the point, not a landing */
		if (landing) vc = Math.min(vc, s.vsL ? Math.max(s.vsL * 1.3, vMin * 0.8) : vMin * 1.08); /* big jets fly the approach on their landing-flap stall speed */
		var vT = s.vsL ? Math.max(s.vsL * 1.3, vMin * 0.8) : vMin * 1.08; out.sb = landing && V > vT * 1.04 ? Math.min(1, (V - vT * 1.04) / (vT * 0.25)) : 0; /* big jets: spoilers out to slow down for the landing */
		out.thr = P.toff ? 1 : cl(0.45 + 0.1 * (vc - V) + 2.5 * Math.sin(gT), 0, 1);
		if ((inp.spd || 0) >= 0.99 && !landing && !P.toff) out.thr = 1; /* speed all the way up = full throttle (the fighter's afterburner) */
		if (landing && V > vMin) out.thr = Math.min(out.thr, cl(0.25 + 0.1 * (vMin * 1.08 - V), 0, 0.6));
		/* landing flaps low down on the way in (more drag = slower touchdown), take-off flaps when slow, else up */
		out.flap = s.agl < 40 && s.vs < -0.5 && !P.toff && !inp.race ? 2 : V < s.vs0 * 1.45 ? 1 : 0;
		if (out.flap === 2) out.thr = V > s.vs0 * 1.35 ? 0 : Math.min(out.thr, 0.3);
		if (P.rise) out.thr = s.agl > 10 ? 1 : Math.max(out.thr, 0.55); /* rising ground ahead: full power, but not in the last few metres of a landing */
		out.toff = !!P.toff;
		return out;
	};
	/* how a touchdown went, from the sink rate (m/s, positive = down) */
	C.landingRate = function (vs) { return vs < 1 ? "Butter! Perfect landing" : vs < 2.5 ? "Good landing" : vs < 4 ? "Firm landing" : vs < 6 ? "Hard landing" : "Crash landing"; };
	/* the runway on the test-track worlds: along X, north of the oval */
	C.RUNWAY = { x: 0, z: 180, len: 470, w: 26, name: "Track airfield", num: ["09", "27"] };
	/* the long runway north of the track among the mountains (2026-12-14): long enough for the airliner. Its valley (C.makeTerrain) runs the whole width of
	   the map, so a plane that flies off one edge and comes back in at the other (planes wrap round) has a clear approach to it */
	C.AIRPORT = { x: 200, z: -620, len: 1800, w: 46, name: "Mountain Airport", num: ["09L", "27R"], big: true };
	C.RUNWAYS = [C.RUNWAY, C.AIRPORT];
	C.onRunway = function (x, z, pad, R) {
		pad = pad || 0; var L = R ? [R] : C.RUNWAYS;
		for (var i = 0; i < L.length; i++) { var r = L[i]; if (Math.abs(x - r.x) <= r.len / 2 + pad && Math.abs(z - r.z) <= r.w / 2 + pad) return r; }
		return null;
	};
	/* which runway a plane starts on: the airliner needs the long one */
	C.runwayFor = function (type) { var d = C.CARS[type]; return d && d.kind && d.kind !== "heli" ? C.AIRPORT : C.RUNWAY; }; /* fighter + airliner need the long runway */
	C.PAINT = ["#d62828", "#2b6cb0", "#f2b705", "#16a34a", "#7b2cbf", "#ff8800", "#e5e5e5", "#222222", "#0ea5e9", "#db2777"];

	/* ---------- weather ----------
	   grip = share of dry tyre grip (wet asphalt ~0.7, packed snow ~0.3), fog = fog distance factor, over = how overcast (0-1),
	   p = particles ("rain" streaks, "snow" flakes, "dust"), n = how many, fall = falling speed m/s, wind = sideways drift m/s. */
	C.WEATHER = {
		clear: { name: "Clear", icon: "☀️", grip: 1, fog: 1, over: 0, p: null },
		rain: { name: "Rain", icon: "🌧️", grip: 0.7, fog: 0.4, over: 0.65, p: "rain", n: 4500, fall: 9, wind: 1.5, fogCol: "#8d969f" },
		storm: { name: "Thunderstorm", icon: "⛈️", grip: 0.6, fog: 0.28, over: 0.85, p: "rain", n: 7500, fall: 11, wind: 5, fogCol: "#5d656e", lightning: true },
		snow: { name: "Snow", icon: "🌨️", grip: 0.32, fog: 0.33, over: 0.6, p: "snow", n: 6500, fall: 1.3, wind: 1.2, fogCol: "#d8dee6", snowy: true },
		fog: { name: "Thick fog", icon: "🌫️", grip: 0.9, fog: 0.09, over: 0.5, p: null, fogCol: "#b4bcc4" },
		dust: { name: "Dust storm", icon: "🌪️", grip: 0.8, fog: 0.12, over: 0.6, p: "dust", n: 5000, fall: 0.4, wind: 14, fogCol: "#c98a55" },
		co2snow: { name: "CO₂ snow (Mars poles)", icon: "❄️", grip: 0.4, fog: 0.4, over: 0.4, p: "snow", n: 4500, fall: 0.6, wind: 2, fogCol: "#e6d3c0", snowy: true }
	};
	/* which weather each world can have (no air = no weather) */
	C.weatherFor = function (wid) { var W = C.WORLDS[wid]; if (!W || !W.rho) return ["clear"]; if (wid === "mars") return ["clear", "dust", "co2snow"]; return ["clear", "rain", "storm", "snow", "fog"]; };

	/* ---------- time of day ----------
	   sun direction at hour h (0-24) for a world whose midday-ish sun points along base (its W.sun): rises at 6, highest at 12 (about 67°),
	   sets at 18, swinging across the sky. day = how much daylight (0 night .. 1 full day), dusk = how strong sunrise / sunset colours are,
	   sunK / moonK = strength of direct sun light / moon light (0..1). */
	function sstep(a, b, x) { var t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
	C.sunAt = function (h, base) {
		var a = ((h - 6) / 24) * 2 * Math.PI, elev = Math.sin(a) * 0.92, ce = Math.sqrt(1 - elev * elev);
		var az0 = Math.atan2(base[0], base[2]), az = az0 + (a - Math.PI / 2) * 0.9;
		return { dir: [Math.sin(az) * ce, elev, Math.cos(az) * ce], elev: elev, day: sstep(-0.17, 0.09, elev), dusk: elev > -0.14 ? Math.max(0, 1 - Math.abs(elev - 0.02) / 0.17) : 0, sunK: sstep(0, 0.16, elev), moonK: sstep(0.02, -0.12, elev) };
	};
	C.fmtTime = function (h) { h = ((h % 24) + 24) % 24; var hh = Math.floor(h), mm = Math.floor((h - hh) * 60); return (hh < 10 ? "0" : "") + hh + ":" + (mm < 10 ? "0" : "") + mm; };
	C.timeName = function (h) { h = ((h % 24) + 24) % 24; return h < 4.5 ? "Night" : h < 5.6 ? "Before dawn" : h < 7.2 ? "Sunrise" : h < 11 ? "Morning" : h < 13.5 ? "Midday" : h < 16.8 ? "Afternoon" : h < 18.6 ? "Sunset" : h < 19.6 ? "Dusk" : "Night"; };
	/* how long a whole game day takes when the clock runs (minutes) */
	C.CYCLES = [[2, "2 minutes"], [6, "6 minutes"], [15, "15 minutes"], [60, "1 hour"], [1440, "24 hours (real time)"]];

	/* ---------- seeded randomness + noise ---------- */
	C.rng = function (seed) { var s = (seed >>> 0) || 1; return function () { s = (s + 0x6D2B79F5) >>> 0; var t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
	function hash2(ix, iz, seed) { var h = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 2147483647); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
	function smooth(t) { return t * t * (3 - 2 * t); }
	C.noise = function (x, z, seed) {
		var ix = Math.floor(x), iz = Math.floor(z), fx = smooth(x - ix), fz = smooth(z - iz);
		var a = hash2(ix, iz, seed), b = hash2(ix + 1, iz, seed), c = hash2(ix, iz + 1, seed), d = hash2(ix + 1, iz + 1, seed);
		return (a + (b - a) * fx) + ((c + (d - c) * fx) - (a + (b - a) * fx)) * fz; /* 0..1 */
	};
	C.fbm = function (x, z, seed, oct) { var s = 0, a = 0.5, f = 1, n = 0; for (var i = 0; i < (oct || 4); i++) { s += a * (C.noise(x * f, z * f, seed + i * 17) * 2 - 1); n += a; a *= 0.5; f *= 2.03; } return s / n; /* -1..1 */ };

	/* ---------- the Earth test track: a stadium oval (two straights + two half circles) ---------- */
	C.TRACK = { half: 110, r: 72, width: 16, cz: -40 };
	/* point at distance s (0..length) along the centre line, anticlockwise seen from above, starting at the middle of the near straight */
	C.trackLength = function () { var T = C.TRACK; return 4 * T.half + 2 * Math.PI * T.r; };
	C.trackPoint = function (s) {
		var T = C.TRACK, L = C.trackLength(); s = ((s % L) + L) % L;
		var h = T.half, r = T.r, arc = Math.PI * r;
		/* near straight: z = cz + r, x from 0 to +h (heading +x), then arc round x=+h, far straight from +h to -h, arc round x=-h, back to 0 */
		if (s < h) return { x: s, z: T.cz + r, dir: Math.PI / 2 };
		s -= h; if (s < arc) { var a = s / r; return { x: h + r * Math.sin(a), z: T.cz + r * Math.cos(a), dir: Math.PI / 2 + a }; }
		s -= arc; if (s < 2 * h) return { x: h - s, z: T.cz - r, dir: -Math.PI / 2 };
		s -= 2 * h; if (s < arc) { var b = s / r; return { x: -h - r * Math.sin(b), z: T.cz - r * Math.cos(b), dir: -Math.PI / 2 + b }; }
		s -= arc; return { x: -h + s, z: T.cz + r, dir: Math.PI / 2 };
	};
	/* distance from (x, z) to the track centre line */
	C.trackDist = function (x, z) {
		var T = C.TRACK, h = T.half, dz = z - T.cz;
		if (x >= -h && x <= h) return Math.abs(Math.abs(dz) - T.r);
		var cx = x > h ? h : -h; return Math.abs(Math.hypot(x - cx, dz) - T.r);
	};

	/* nearest point on the track centre line: {s (distance along it, 0 = start line), d (distance from it)}. Exact for the stadium shape. */
	C.trackNearest = function (x, z) {
		var T = C.TRACK, h = T.half, r = T.r, arc = Math.PI * r, dz = z - T.cz, s;
		if (x >= -h && x <= h) s = dz >= 0 ? (x >= 0 ? x : 4 * h + 2 * arc + x) : h + arc + (h - x);
		else if (x > h) { var a = Math.atan2(x - h, dz); if (a < 0) a += 2 * Math.PI; s = h + Math.min(a, Math.PI) * r; }
		else { var b = Math.atan2(-h - x, -dz); if (b < 0) b += 2 * Math.PI; s = 3 * h + arc + Math.min(b, Math.PI) * r; }
		var L = C.trackLength(); s = ((s % L) + L) % L;
		return { s: s, d: C.trackDist(x, z) };
	};
	/* lap timing: a lap counts only when the four quarters of the track are entered in order and the car crosses the start line going forward.
	   lap = state object (start with C.lapNew()); feed it the car's track position each step: returns events [{t: "start"|"sector"|"lap"|"wrong", ...}]. */
	C.SECTORS = 4;
	C.lapNew = function () { return { sec: -1, t0: null, splits: [], next: 0, laps: 0, last: null, valid: false }; };
	C.lapStep = function (st, s, d, now, Lc, wc) {
		var L = Lc || C.trackLength(), n = C.SECTORS, sec = Math.min(n - 1, Math.floor(s / (L / n))), ev = [];
		if (d > (wc || C.TRACK.width) * 1.5) return ev; /* off the track: positions there don't count */
		if (st.sec === -1) { st.sec = sec; return ev; }
		if (sec === st.sec) return ev;
		if (sec === (st.sec + 1) % n) {
			if (sec === 0) { /* crossed the start line forward */
				if (st.valid && st.next === 0 && st.t0 != null) { var lt = now - st.t0; st.splits.push(lt); st.laps++; st.last = { time: lt, splits: st.splits.slice() }; ev.push({ t: "lap", time: lt, splits: st.splits.slice() }); }
				else ev.push({ t: "start" });
				st.t0 = now; st.splits = []; st.next = 1; st.valid = true;
			} else if (st.valid && sec === st.next) { st.splits.push(now - st.t0); st.next = (sec + 1) % n; ev.push({ t: "sector", n: sec, time: now - st.t0 }); }
			else st.valid = false;
		} else { st.valid = false; if (sec === (st.sec + n - 1) % n) ev.push({ t: "wrong" }); }
		st.sec = sec; return ev;
	};
	/* ghost of the best lap: samples [t, x, y, z, qx, qy, qz, qw]; pose at time t (linear position, normalised linear quaternion blend) */
	C.ghostPose = function (g, t) {
		if (!g || !g.length || t < g[0][0] || t > g[g.length - 1][0]) return null;
		var lo = 0, hi = g.length - 1; while (hi - lo > 1) { var m = (lo + hi) >> 1; if (g[m][0] <= t) lo = m; else hi = m; }
		var a = g[lo], b = g[hi], f = b[0] > a[0] ? (t - a[0]) / (b[0] - a[0]) : 0, dot = a[4] * b[4] + a[5] * b[5] + a[6] * b[6] + a[7] * b[7], sg = dot < 0 ? -1 : 1, q = [], n = 0, i;
		for (i = 4; i < 8; i++) { q.push(a[i] + (b[i] * sg - a[i]) * f); n += q[i - 4] * q[i - 4]; }
		n = Math.sqrt(n) || 1;
		return { x: a[1] + (b[1] - a[1]) * f, y: a[2] + (b[2] - a[2]) * f, z: a[3] + (b[3] - a[3]) * f, q: [q[0] / n, q[1] / n, q[2] / n, q[3] / n] };
	};
	C.ghostSample = function (t, p, q) { var r2 = function (v) { return Math.round(v * 100) / 100; }, r3 = function (v) { return Math.round(v * 1000) / 1000; }; return [r2(t), r2(p.x), r2(p.y), r2(p.z), r3(q.x), r3(q.y), r3(q.z), r3(q.w)]; };
	/* stunt name from the turns made in the air (radians about the car's own x = pitch, y = yaw, z = roll; + pitch = nose down = front flip) */
	C.stuntName = function (pitch, yaw, roll) {
		function n(a) { return Math.floor(Math.abs(a) / (2 * Math.PI) + 0.2); }
		var parts = [], words = ["", "", "Double ", "Triple ", "Quadruple "];
		var fp = n(pitch), fr = n(roll), fy = Math.floor(Math.abs(yaw) / Math.PI + 0.15);
		if (fp) parts.push((words[fp] !== undefined ? words[fp] : fp + "x ") + (pitch > 0 ? "front flip" : "backflip"));
		if (fr) parts.push((words[fr] !== undefined ? words[fr] : fr + "x ") + "barrel roll");
		if (fy >= 2) parts.push(fy * 180 + "° spin"); else if (fy === 1 && (fp || fr)) parts.push("180");
		return { name: parts.join(" + "), turns: fp + fr + Math.floor(fy / 2) };
	};
	C.fmtLap = function (t) { if (t == null || !isFinite(t)) return "–"; var m = Math.floor(t / 60), s = t - m * 60; return m + ":" + (s < 10 ? "0" : "") + s.toFixed(2); };
	C.lapKey = function (world, car, g, extra) { return world + "|" + car + "|" + (+g).toFixed(2) + (extra ? "|" + extra : ""); };

	/* ---------- craters (seeded list) ---------- */
	C.craters = function (wid) {
		var W = C.WORLDS[wid], out = []; if (!W.craters) return out;
		var r = C.rng(W.seed * 977 + 5), half = W.size / 2 - 20;
		for (var i = 0; i < W.craters; i++) {
			var R = 4 + Math.pow(r(), 2.2) * 38, x = (r() * 2 - 1) * half, z = (r() * 2 - 1) * half;
			if (Math.hypot(x, z) < 30 + R) continue; /* keep the start clear */
			out.push({ x: x, z: z, R: R, d: R * (0.18 + r() * 0.12) });
		}
		/* a few giant old craters far from the start (worth flying over) */
		for (i = 0; i < Math.floor(W.craters / 45); i++) {
			var GR = 70 + r() * 90, gx = (r() * 2 - 1) * (half - GR), gz = (r() * 2 - 1) * (half - GR);
			if (Math.hypot(gx, gz) < 380 + GR) continue;
			out.push({ x: gx, z: gz, R: GR, d: GR * (0.1 + r() * 0.05) });
		}
		return out;
	};
	/* bucket grid of craters (cell 64 m): a crater sits in every cell its 1.6 R reach touches */
	function craterGrid(cs, size) {
		var cell = 64, n = Math.ceil(size / cell) + 1, half = size / 2, cells = new Array(n * n);
		cs.forEach(function (c) {
			var R = c.R * 1.6, x0 = Math.max(0, Math.floor((c.x - R + half) / cell)), x1 = Math.min(n - 1, Math.floor((c.x + R + half) / cell)),
				z0 = Math.max(0, Math.floor((c.z - R + half) / cell)), z1 = Math.min(n - 1, Math.floor((c.z + R + half) / cell));
			for (var i = x0; i <= x1; i++) for (var j = z0; j <= z1; j++) (cells[i * n + j] = cells[i * n + j] || []).push(c);
		});
		return function (x, z) { var i = Math.floor((x + half) / cell), j = Math.floor((z + half) / cell); return i < 0 || j < 0 || i >= n || j >= n ? null : cells[i * n + j] || null; };
	}
	C.craterGrid = craterGrid;
	function craterH(cs, x, z) {
		var h = 0; if (cs.near) { cs = cs.near(x, z); if (!cs) return 0; }
		for (var i = 0; i < cs.length; i++) {
			var c = cs[i], q = Math.hypot(x - c.x, z - c.z) / c.R; if (q > 1.6) continue;
			if (q < 1) h += c.d * (q * q - 1) + c.d * 0.25 * Math.pow(q, 8); /* bowl, rim rising at the edge */
			else h += c.d * 0.25 * Math.exp(-Math.pow((q - 1) / 0.22, 2)); /* rim falling away outside */
		}
		return h;
	}

	/* ---------- terrain height (deterministic per world) ---------- */
	C.makeTerrain = function (wid) {
		var W = C.WORLDS[wid], seed = W.seed, cs = C.craters(wid), half = W.size / 2, csq = { near: craterGrid(cs, W.size) };
		function edge(x, z) { var e = Math.max(Math.abs(x), Math.abs(z)) - (half - 60); return e > 0 ? e * e * 0.012 : 0; } /* the land rises at the border */
		var f;
		if (W.track) {
			f = function (x, z) {
				var hills = C.fbm(x / 90, z / 90, seed, 4) * 9 + C.fbm(x / 22, z / 22, seed + 3, 2) * 0.8;
				var d = C.trackDist(x, z), T = C.TRACK;
				var inField = (Math.abs(x) < T.half + T.r - 10 && Math.abs(z - T.cz) < T.r - 8) || (Math.abs(x) < T.half && Math.abs(z - T.cz) < T.r);
				var flat = inField ? 0 : Math.min(1, Math.max(0, (d - T.width * 0.5 - 6) / 26));
				if (Math.hypot(x, z - 70) < 50) flat = Math.min(flat, Math.max(0, (Math.hypot(x, z - 70) - 30) / 20));
				var R = C.RUNWAY, rd = Math.max(Math.abs(x - R.x) - R.len / 2, Math.abs(z - R.z) - R.w / 2); /* the runway and its grass strip are flat */
				if (rd < 40) flat = Math.min(flat, Math.max(0, (rd - 10) / 30));
				var AP = C.AIRPORT, ad = Math.max(Math.abs(x - AP.x) - AP.len / 2, Math.abs(z - AP.z) - AP.w / 2), af = ad < 260 ? Math.min(1, Math.max(0, (ad - 40) / 220)) : 1; /* the airport */
				var vd = Math.abs(z - AP.z) - 60, vf = vd < 200 ? Math.max(0, vd / 200) : 1; /* the valley along it, edge to edge: no hills flattened outside the airport, only the mountains */
				if (af < 1) flat = Math.min(flat, af);
				var rr = Math.hypot(x, z - 40), mk = W.mountains ? Math.min(1, Math.max(0, (rr - 560) / 420)) : 0, mtn = 0;
				if (mk > 0) { var ridge = 1 - Math.abs(C.fbm(x / 260, z / 260, seed + 21, 4)); mtn = (Math.pow(ridge, 2.2) * 150 + Math.max(0, C.fbm(x / 520, z / 520, seed + 23, 3)) * 90) * mk * mk; }
				af = af * af * (3 - 2 * af); vf = vf * vf * (3 - 2 * vf);
				return Math.max(0, hills + 3) * flat * flat + mtn * Math.min(af, vf) + edge(x, z);
			};
		} else if (W.dunes) {
			f = function (x, z) {
				var start = Math.min(1, Math.hypot(x, z) / 45);
				var dune = Math.pow(Math.abs(Math.sin(x / 26 + C.fbm(x / 120, z / 120, seed, 3) * 3)), 1.6) * 5;
				return (dune + C.fbm(x / 70, z / 70, seed + 2, 4) * 7 + C.fbm(x / 9, z / 9, seed + 5, 2) * 0.35) * start + craterH(csq, x, z) + edge(x, z);
			};
		} else {
			var amp = W.bumpy ? 12 : 4;
			f = function (x, z) {
				var start = Math.min(1, Math.hypot(x, z) / 45); start *= start;
				return (C.fbm(x / 80, z / 80, seed, 5) * amp + C.fbm(x / 12, z / 12, seed + 9, 2) * (W.bumpy ? 0.9 : 0.35)) * start + craterH(csq, x, z) + edge(x, z);
			};
		}
		/* how deep inside a crater (0 outside, 1 at the middle), for shading the ground */
		function shade(x, z) { var l = csq.near(x, z), m = 0; if (l) for (var i = 0; i < l.length; i++) { var d = Math.hypot(x - l[i].x, z - l[i].z) / l[i].R; if (d < 1) m = Math.max(m, 1 - d); } return m; }
		return { size: W.size, n: W.n, height: f, craters: cs, craterShade: shade };
	};
	/* the height grid laid out the way Rapier's heightfield wants it: index = ix * (n + 1) + iz, x and z from -size/2 to +size/2 */
	C.heightGrid = function (ter) {
		var n = ter.n, s = ter.size, H = new Float32Array((n + 1) * (n + 1));
		for (var ix = 0; ix <= n; ix++) for (var iz = 0; iz <= n; iz++) H[ix * (n + 1) + iz] = ter.height(-s / 2 + ix * s / n, -s / 2 + iz * s / n);
		return H;
	};
	/* height between grid points, interpolated on the same two triangles per cell the physics uses (good to a few cm) */
	C.gridHeight = function (ter, H, x, z) {
		var n = ter.n, s = ter.size, gx = (x + s / 2) / s * n, gz = (z + s / 2) / s * n;
		gx = Math.max(0, Math.min(n - 1e-6, gx)); gz = Math.max(0, Math.min(n - 1e-6, gz));
		var ix = Math.floor(gx), iz = Math.floor(gz), fx = gx - ix, fz = gz - iz, k = n + 1;
		var a = H[ix * k + iz], b = H[(ix + 1) * k + iz], c = H[ix * k + iz + 1], d = H[(ix + 1) * k + iz + 1];
		return (a + (b - a) * fx) * (1 - fz) + (c + (d - c) * fx) * fz;
	};

	/* ---------- built-in stunt pieces per world ----------
	   ramp: {t:"ramp", x, z, yaw, w, l, h} (wedge rising along its facing direction); loop: {t:"loop", x, z, yaw, r, w};
	   block: {t:"block", x, z, yaw, w, l, h}; tube: a half pipe made of planks. */
	C.statics = function (wid) {
		var W = C.WORLDS[wid], s = [];
		if (W.track) {
			var T = C.TRACK, zn = T.cz + T.r;
			s.push({ t: "ramp", x: -60, z: zn - 3, yaw: Math.PI / 2, w: 7, l: 12, h: 2.4 });
			s.push({ t: "ramp", x: 40, z: T.cz - T.r + 3, yaw: -Math.PI / 2, w: 7, l: 10, h: 1.6 });
			/* stunt park inside the oval */
			s.push({ t: "ramp", x: -70, z: T.cz + 10, yaw: Math.PI / 2, w: 10, l: 18, h: 5 });
			s.push({ t: "ramp", x: -30, z: T.cz + 10, yaw: -Math.PI / 2, w: 10, l: 22, h: 4.4 }); /* landing ramp facing back */
			s.push({ t: "loop", x: 40, z: T.cz + 15, yaw: Math.PI / 2, r: 9, w: 7 });
			s.push({ t: "ramp", x: 0, z: T.cz - 30, yaw: 0, w: 6, l: 9, h: 3.2 });
			s.push({ t: "ramp", x: 70, z: T.cz - 25, yaw: Math.PI, w: 14, l: 30, h: 8 }); /* the mega ramp */
			s.push({ t: "pipe", x: -5, z: 70, yaw: 0, r: 10, l: 40 });
			s.push({ t: "block", x: 25, z: 70, yaw: 0.3, w: 12, l: 4, h: 1.2 });
		} else {
			s.push({ t: "ramp", x: 0, z: 40, yaw: 0, w: 8, l: 14, h: 3.5 });
			s.push({ t: "ramp", x: -30, z: -10, yaw: -Math.PI / 2, w: 8, l: 18, h: 6 });
			s.push({ t: "ramp", x: 35, z: -30, yaw: 2.4, w: 10, l: 24, h: 9 });
		}
		return s;
	};
	/* the corners of a wedge ramp (local: x across, y up, z along; high end at +z), for a convex hull */
	C.rampPoints = function (w, l, h) {
		var a = w / 2, b = l / 2;
		return [-a, 0, -b, a, 0, -b, -a, 0, b, a, 0, b, -a, h, b, a, h, b];
	};
	/* a corkscrew loop as planks: each {x, y, z (local, loop starts at z=0 going +z), angle (about x), len, w} */
	C.loopPlanks = function (r, w, n) {
		var out = [], N = n || 40, run = 2 * Math.PI * r / N * 1.04;
		for (var i = 0; i < N; i++) {
			var a = (i + 0.5) / N * 2 * Math.PI; /* 0 at the bottom, going forward then up */
			out.push({ x: (i + 0.5) / N * (w + 1.5), y: r - r * Math.cos(a), z: r * Math.sin(a), angle: -a, len: run, w: w });
		}
		return out;
	};
	/* half pipe cross-section planks: {x, y, angle (about z), len} with the pipe running along z */
	C.pipePlanks = function (r, n) {
		var out = [], N = n || 18;
		for (var i = 0; i <= N; i++) { var a = -Math.PI * 0.47 + i / N * Math.PI * 0.94; out.push({ x: r * Math.sin(a), y: r - r * Math.cos(a), angle: a, len: Math.PI * 0.94 * r / N * 1.08 }); }
		return out;
	};

	/* ---------- spawnable objects ---------- */
	C.OBJECTS = {
		crate: { name: "Crate", icon: "📦", shape: "box", size: [1, 1, 1], mass: 25, color: "#b07a3c", breaks: 7.5, wood: true, frag: { t: "plank", n: 6 } },
		bigcrate: { name: "Big crate", icon: "🟫", shape: "box", size: [2.2, 2.2, 2.2], mass: 160, color: "#9a6630", breaks: 9.5, wood: true, frag: { t: "plank", n: 8 } },
		barrel: { name: "Barrel", icon: "🛢️", shape: "cyl", size: [0.42, 1.2], mass: 40, color: "#c0392b", breaks: 12, frag: { t: "chunk", n: 6, d: [0.42, 0.5, 0.03], metal: true }, snd: "crash", bits: ["#c0392b", "#8e2a20", "#9aa0a6"] },
		ball: { name: "Beach ball", icon: "🏐", shape: "ball", size: [0.6], mass: 1.5, color: "#f5f5f5", bounce: 0.85, breaks: 24, frag: { t: "pop" }, snd: "pop", bits: ["#e63946", "#ffbe0b", "#3a86ff", "#06d6a0", "#f1faee"] },
		bigball: { name: "Giant ball", icon: "🔴", shape: "ball", size: [2.6], mass: 400, color: "#e63946", bounce: 0.6, breaks: 16, frag: { t: "pop" }, snd: "pop", bits: ["#e63946", "#b02a35", "#ffffff"] },
		cone: { name: "Traffic cone", icon: "🔺", shape: "cone", size: [0.25, 0.75], mass: 3, color: "#ff6b00", breaks: 10, frag: { t: "chunk", n: 4, d: [0.22, 0.3, 0.05] }, snd: "thud", bits: ["#ff6b00", "#ffffff", "#e05500"] },
		tyre: { name: "Tyre", icon: "⭕", shape: "tyre", size: [0.5, 0.28], mass: 12, color: "#1c1c1c", bounce: 0.5 },
		boulder: { name: "Boulder", icon: "🪨", shape: "rock", size: [1.6], mass: 4000, color: "#7a7470", breaks: 5, frag: { t: "rock", n: 6 }, snd: "thud", bits: ["#7a7470", "#a39d98", "#5c5753"] },
		melon: { name: "Watermelon", icon: "🍉", shape: "ball", size: [0.22], mass: 7, color: "#2f8f3a", breaks: 7 },
		glass: { name: "Glass pane", icon: "🪟", shape: "box", size: [2.4, 1.8, 0.06], mass: 30, color: "#9fd3ff", breaks: 4, glass: true },
		pin: { name: "Giant bowling pin", icon: "🎳", shape: "pin", size: [0.4, 2.0], mass: 30, color: "#fafafa", breaks: 11, frag: { t: "chunk", n: 3, d: [0.36, 0.65, 0.36] }, snd: "crash", bits: ["#fafafa", "#d62828", "#e8dcc8"] },
		domino: { name: "Domino", icon: "🁢", shape: "box", size: [1.2, 2.4, 0.3], mass: 60, color: "#f1f1f1", breaks: 6.5, spinK: 1.2, frag: { t: "chunk", n: 3, d: [1.15, 0.8, 0.28] }, snd: "crash", bits: ["#f1f1f1", "#cfcfcf", "#222"] },
		pallet: { name: "Pallet", icon: "🪵", shape: "box", size: [1.2, 0.15, 1.1], mass: 22, color: "#c79a5b" },
		/* shape "multi" = several boxes: cols = [half x, half y, half z, x, y, z], measured from the middle of the whole thing */
		shelf: { name: "Warehouse rack", icon: "🗄️", shape: "multi", size: [3.4, 3.0, 1.2], mass: 2600, color: "#1d5fae",
			cols: [[1.7, 0.05, 0.6, 0, -0.35, 0], [1.7, 0.05, 0.6, 0, 1.4, 0], [0.05, 1.5, 0.6, -1.65, 0, 0], [0.05, 1.5, 0.6, 1.65, 0, 0]] },
		dino: { name: "Toy T. rex", icon: "🦖", shape: "multi", size: [1.3, 3.2, 4.2], mass: 320, color: "#4c9a3f",
			cols: [[0.55, 0.65, 0.4, 0, -0.95, 0], [0.5, 0.5, 1.0, 0, 0.1, 0.05], [0.2, 0.2, 0.75, 0, 0.1, -1.7], [0.36, 0.42, 0.65, 0, 1.15, 1.15]] },
		duck: { name: "Giant rubber duck", icon: "🦆", shape: "multi", size: [2.0, 2.4, 2.4], mass: 60, color: "#ffd21f", bounce: 0.55,
			cols: [[0.85, 0.6, 1.0, 0, -0.6, 0], [0.5, 0.5, 0.5, 0, 0.6, 0.35]] }
	};
	C.OBJ_ORDER = ["crate", "bigcrate", "barrel", "ball", "bigball", "cone", "tyre", "boulder", "melon", "glass", "pin", "pallet", "shelf", "dino", "duck"];
	/* group layouts, relative to a base point; the base faces +z (rows go across x) */
	C.LAYOUTS = {
		pyramid: { name: "Crate pyramid", icon: "🔼" }, wall: { name: "Brick wall", icon: "🧱" }, dominoes: { name: "Domino run", icon: "🁢" },
		pins: { name: "Bowling pins", icon: "🎳" }, cones: { name: "Cone slalom", icon: "🚧" }, rain: { name: "Rain of random stuff", icon: "🌧️" },
		yard: { name: "Forklift yard", icon: "🏗️" }, zoo: { name: "Toy dinosaurs and ducks", icon: "🦖" }
	};
	C.layout = function (kind, rnd) {
		var out = [], i, j;
		if (kind === "pyramid") { for (j = 0; j < 5; j++) for (i = 0; i < 5 - j; i++) out.push({ k: "crate", x: (i - (4 - j) / 2) * 1.02, y: 0.5 + j * 1.0, z: 0 }); }
		else if (kind === "wall") { for (j = 0; j < 6; j++) for (i = 0; i < 9; i++) out.push({ k: "brick", x: (i - 4 + (j % 2) * 0.5) * 1.02, y: 0.25 + j * 0.5, z: 0 }); }
		else if (kind === "dominoes") { for (i = 0; i < 24; i++) { var a = i / 23 * Math.PI * 1.2; out.push({ k: "domino", x: Math.sin(a) * 14 - 0, y: 1.2, z: 14 - Math.cos(a) * 14 + i * 0.2, yaw: a }); } }
		else if (kind === "pins") { for (j = 0; j < 4; j++) for (i = 0; i <= j; i++) out.push({ k: "pin", x: (i - j / 2) * 1.3, y: 1.0, z: j * 1.15 }); }
		else if (kind === "cones") { for (i = 0; i < 10; i++) out.push({ k: "cone", x: (i % 2 ? 1 : -1) * 2.2, y: 0.4, z: i * 6 }); }
		else if (kind === "rain") { rnd = rnd || Math.random; for (i = 0; i < 24; i++) out.push({ k: C.OBJ_ORDER.filter(function (q) { return q !== "shelf"; })[Math.floor(rnd() * (C.OBJ_ORDER.length - 1))], x: (rnd() * 2 - 1) * 10, y: 14 + rnd() * 16, z: (rnd() * 2 - 1) * 10 }); }
		else if (kind === "yard") { /* loaded pallets in a row, a stack of empty ones, a rack behind them with room on two shelves */
			var put = function (x, z, load) { out.push({ k: "pallet", x: x, y: 0.075, z: z }); (load || []).forEach(function (q) { out.push({ k: q[0], x: x + (q[1] || 0), y: 0.15 + q[2], z: z + (q[3] || 0) }); }); };
			put(-4.8, 0, [["crate", 0, 0.5]]); put(-1.6, 0, [["crate", 0, 0.5], ["crate", 0, 1.51]]); put(1.6, 0, [["barrel", 0, 0.6]]);
			put(4.8, 0, [["melon", -0.3, 0.22, -0.25], ["melon", 0.3, 0.22, -0.25], ["melon", -0.3, 0.22, 0.25], ["melon", 0.3, 0.22, 0.25]]);
			for (i = 0; i < 3; i++) out.push({ k: "pallet", x: 8, y: 0.075 + i * 0.152, z: 0 });
			out.push({ k: "shelf", x: -2, y: 1.5, z: 9 }); out.push({ k: "shelf", x: 2, y: 1.5, z: 9 });
		}
		else if (kind === "zoo") { for (i = 0; i < 3; i++) out.push({ k: "dino", x: (i - 1) * 5, y: 1.6, z: 5, yaw: Math.PI + (i - 1) * 0.35 }); for (i = 0; i < 4; i++) out.push({ k: "duck", x: (i - 1.5) * 3.4, y: 1.2, z: 0, yaw: Math.PI + (i - 1.5) * 0.2 }); }
		return out;
	};

	/* ---------- the forklift's forks ----------
	   one tick of the lift: want = +1 up, -1 down, 0 hold. st = {h: height (m), v: speed (m/s), tilt (rad)}; the speed builds up and dies away in about
	   a fifth of a second so a load doesn't hop. low (just under the ground line) = the prongs lie on the ground and things can be driven over. */
	C.forkStep = function (st, F, want, dt) {
		var t = want > 0 ? F.up : want < 0 ? -F.down : 0; st.v += (t - st.v) * Math.min(1, dt * 9); if (!want && Math.abs(st.v) < 0.01) st.v = 0;
		st.h += st.v * dt; if (st.h >= F.max) { st.h = F.max; st.v = Math.min(0, st.v); } if (st.h <= F.low) { st.h = F.low; st.v = Math.max(0, st.v); }
		st.tilt += ((st.h > 0.12 ? 0.06 : 0) - st.tilt) * Math.min(1, dt * 3); /* tips a little up, so the load leans on the mast */
		st.on = st.h > F.low + 0.001 || st.v > 0; return st;
	};
	/* heaviest load (kg) with its middle d metres in front of the front axle before the back wheels leave the ground */
	C.forkLimit = function (c, d) { return d > 0 ? c.mass * (c.wf - c.cz) / d : Infinity; };

	/* ---------- angles + computer drivers ---------- */
	C.wrap = function (a) { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
	/* yaw of a direction (x, z) in our convention (0 = +z, positive towards +x) */
	C.yawOf = function (x, z) { return Math.atan2(x, z); };
	/* steering + pedals for a computer driver heading for target (tx, tz). car = {x, z, yaw, v (forward speed m/s)}; o = {vmax, steer, aggr} */
	C.aiDrive = function (car, tx, tz, o) {
		o = o || {};
		var ang = C.wrap(C.yawOf(tx - car.x, tz - car.z) - car.yaw), dist = Math.hypot(tx - car.x, tz - car.z);
		var steer = Math.max(-1, Math.min(1, ang * 1.8));
		var want = (o.vmax || 20) * (1 - Math.min(0.75, Math.abs(ang) / 1.6));
		if (o.aggr) want = (o.vmax || 20) * (Math.abs(ang) > 1.3 ? 0.45 : 1);
		if (Math.abs(ang) > 2.2 && dist < 18 && !o.aggr) return { steer: -steer, throttle: 0, brake: 0, reverse: true };
		var dv = want - car.v;
		return { steer: steer, throttle: dv > 0 ? Math.min(1, dv / 4 + 0.15) : 0, brake: dv < -3 ? Math.min(1, -dv / 8) : 0, reverse: false, ang: ang };
	};
	/* where a cruising computer car aims: a point a little ahead of it on the track (Earth) or on a big circle (elsewhere) */
	C.cruiseTarget = function (wid, x, z, lane, ahead) {
		var W = C.WORLDS[wid];
		if (W.track) {
			var best = 0, bd = 1e9, L = C.trackLength();
			for (var s = 0; s < L; s += 6) { var p = C.trackPoint(s), d = (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z); if (d < bd) { bd = d; best = s; } }
			var q = C.trackPoint(best + (ahead || 18)), off = (lane || 0) * 3.5;
			return { x: q.x + Math.cos(q.dir) * off, z: q.z - Math.sin(q.dir) * off };
		}
		var R = 70 + (lane || 0) * 8, a = Math.atan2(z, x) + (ahead || 18) / R;
		return { x: Math.cos(a) * R, z: Math.sin(a) * R };
	};

	/* ---------- felt g-force ----------
	   accel = change of velocity per second (m/s^2, world); gy = gravity's y component. What a passenger feels = accel - gravity, in g. */
	C.feltG = function (ax, ay, az, gy) { var fy = ay - gy; return Math.sqrt(ax * ax + fy * fy + az * az) / C.G0; };
	/* jump estimates for the explanation: flat-ground range and peak height of a launch at speed v and angle a in gravity g */
	C.jump = function (v, a, g) { if (g <= 0) return { range: Infinity, height: Infinity, time: Infinity }; var vy = v * Math.sin(a), vx = v * Math.cos(a); return { range: 2 * vx * vy / g, height: vy * vy / (2 * g), time: 2 * vy / g }; };
	/* braking distance from v with tyre grip mu in gravity g (no aero) */
	C.stopDist = function (v, mu, g) { return g > 0 ? v * v / (2 * mu * g) : Infinity; };
	/* engine force after the speed taper: full at 0, nothing at vmax */
	C.engineForce = function (F, v, vmax, boost) { var top = vmax * (boost ? 1.35 : 1); var k = Math.max(0, 1 - Math.abs(v) / top); return F * (boost ? 1.8 : 1) * (0.25 + 0.75 * k) * (Math.abs(v) >= top ? 0 : 1); };
	C.dragForce = function (rho, cdA, v) { return 0.5 * rho * cdA * v * Math.abs(v); };
	C.fmtSpeed = function (ms, unit) { return unit === "mph" ? Math.round(ms * 2.236936) + " mph" : Math.round(ms * 3.6) + " km/h"; };
	C.fmtDist = function (m, unit) { if (!isFinite(m)) return "∞"; return unit === "mph" ? (m * 3.28084 >= 1000 ? (m / 1609.344).toFixed(2) + " mi" : Math.round(m * 3.28084) + " ft") : (m >= 1000 ? (m / 1000).toFixed(2) + " km" : (m < 10 ? m.toFixed(1) : Math.round(m)) + " m"); };
	C.gName = function (g) { var best = null; C.GRAVITY.forEach(function (p) { if (Math.abs(p[1] - g) < 0.02) best = p[0]; }); return best; };

	/* ---------- game speed + how lively the cars are ----------
	   SPEEDS = how fast time runs (1 = real time). DRIVE = engine force / top speed / tyre grip multipliers: "real" is the car table as it is,
	   "fast" and "arcade" are livelier (more power, more grip) for play; lap records are kept apart per setting. */
	C.SPEEDS = [[0.25, "¼× slow motion"], [0.5, "½×"], [0.75, "¾×"], [1, "1× real time"], [1.25, "1¼×"], [1.5, "1½×"], [2, "2× fast"], [3, "3× very fast"]];
	C.DRIVE = {
		real: { name: "Realistic", F: 1, v: 1, grip: 1 },
		fast: { name: "Lively", F: 1.7, v: 1.15, grip: 1.12 },
		arcade: { name: "Arcade", F: 2.6, v: 1.35, grip: 1.3 }
	};
	C.DRIVE_ORDER = ["real", "fast", "arcade"];

	/* ---------- map editor: pieces you can place ----------
	   Every piece is a plain object {t (shape), k (catalogue key), x, z, yaw, ...size}; the built-in stunt pieces use the same shapes. */
	C.PIECES = {
		kicker: { name: "Kicker", icon: "◢", t: "ramp", w: 7, l: 8, h: 1.6 },
		ramp: { name: "Ramp", icon: "📐", t: "ramp", w: 8, l: 14, h: 3.5 },
		bigramp: { name: "Big ramp", icon: "⛰️", t: "ramp", w: 10, l: 20, h: 6 },
		mega: { name: "Mega ramp", icon: "🗻", t: "ramp", w: 14, l: 30, h: 8 },
		gap: { name: "Gap jump", icon: "↗↘", t: "gap", w: 8, l: 12, h: 3, gap: 20 },
		table: { name: "Table top", icon: "⏢", t: "table", w: 9, l: 30, h: 3 },
		whoops: { name: "Bumps", icon: "〰️", t: "whoops", w: 8, l: 30, h: 0.7, n: 6 },
		loop: { name: "Loop", icon: "➰", t: "loop", r: 9, w: 7 },
		pipe: { name: "Half pipe", icon: "◡", t: "pipe", r: 10, l: 40 },
		bank: { name: "Banked wall", icon: "◣", t: "bank", w: 6, l: 30, h: 4 },
		block: { name: "Low block", icon: "▬", t: "block", w: 12, l: 4, h: 1.2 },
		wall: { name: "Wall", icon: "🧱", t: "block", w: 16, l: 1, h: 3 },
		platform: { name: "Platform", icon: "⬛", t: "block", w: 14, l: 14, h: 2.5 },
		spring: { name: "Spring (auto)", icon: "🌀", t: "pad", pad: "spring", w: 6, l: 6, v: 22 },
		launchpad: { name: "Launch pad (press L)", icon: "🚀", t: "pad", pad: "press", w: 6, l: 6, v: 30 },
		boost: { name: "Boost strip", icon: "⏩", t: "pad", pad: "boost", w: 6, l: 10, v: 45 }
	};
	C.PIECE_ORDER = ["spring", "launchpad", "boost", "kicker", "ramp", "bigramp", "mega", "gap", "table", "whoops", "loop", "pipe", "bank", "block", "wall", "platform"];
	/* editable sizes: [label, min, max, step] */
	C.PARAMS = { w: ["Width", 1, 40, 0.5], l: ["Length", 1, 80, 0.5], h: ["Height", 0.2, 20, 0.1], r: ["Radius", 4, 20, 0.5], gap: ["Gap", 2, 80, 1], n: ["Bumps", 2, 20, 1], v: ["Launch", 4, 70, 1] };
	C.SHAPE_PARAMS = { ramp: ["h", "l", "w"], gap: ["gap", "h", "l", "w"], table: ["h", "l", "w"], whoops: ["n", "h", "l", "w"], loop: ["r", "w"], pipe: ["r", "l"], bank: ["h", "l", "w"], block: ["h", "l", "w"], pad: ["v", "l", "w"] };
	C.newPiece = function (k, x, z, yaw) { var P = C.PIECES[k], o = { k: k, x: x, z: z, yaw: yaw || 0 }; Object.keys(P).forEach(function (q) { if (q !== "name" && q !== "icon") o[q] = P[q]; }); return o; };
	C.pieceName = function (p) { if (p.k && C.PIECES[p.k]) return C.PIECES[p.k].name; var n = { ramp: "Ramp", gap: "Gap jump", table: "Table top", whoops: "Bumps", loop: "Loop", pipe: "Half pipe", bank: "Banked wall", block: "Block", pad: "Pad" }; return n[p.t] || p.t; };
	C.clampPiece = function (p) { (C.SHAPE_PARAMS[p.t] || []).forEach(function (q) { var D = C.PARAMS[q]; var v = +p[q]; if (!isFinite(v)) v = D[1]; p[q] = Math.max(D[1], Math.min(D[2], q === "n" ? Math.round(v) : v)); }); return p; };
	/* the piece's footprint as a rectangle in its own frame (x across, z along its facing direction): {cx, cz, hx, hz} */
	C.pieceRect = function (p) {
		if (p.t === "gap") return { cx: 0, cz: 0, hx: p.w / 2, hz: p.l + p.gap / 2 };
		if (p.t === "loop") return { cx: (p.w + 1.5) / 2, cz: 0, hx: p.w + 0.75, hz: p.r };
		if (p.t === "pipe") return { cx: 0, cz: 0, hx: p.r, hz: p.l / 2 };
		return { cx: 0, cz: 0, hx: p.w / 2, hz: p.l / 2 };
	};
	/* local (piece frame) to world: yaw 0 faces +z */
	C.toWorld = function (p, lx, lz) { var c = Math.cos(p.yaw), s = Math.sin(p.yaw); return [p.x + lx * c + lz * s, p.z - lx * s + lz * c]; };
	C.toLocal = function (p, x, z) { var c = Math.cos(p.yaw), s = Math.sin(p.yaw), dx = x - p.x, dz = z - p.z; return [dx * c - dz * s, dx * s + dz * c]; };
	C.pieceCorners = function (p) { var R = C.pieceRect(p); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(function (k) { return C.toWorld(p, R.cx + k[0] * R.hx, R.cz + k[1] * R.hz); }); };
	C.pieceHit = function (p, x, z, pad) { var R = C.pieceRect(p), q = C.toLocal(p, x, z); pad = pad || 0; return Math.abs(q[0] - R.cx) <= R.hx + pad && Math.abs(q[1] - R.cz) <= R.hz + pad; };
	/* pads: what a car standing on one gets. spring = straight up at v (m/s) every time it lands on it; press = the same when the driver presses
	   launch; boost = pushed along the pad's direction up to v. Returns the new velocity {x, y, z} or null. lv = car velocity, up = gravity sign (1 or -1). */
	C.PAD_COOLDOWN = 1.0;
	C.padLaunch = function (p, lv, pressed, gsign) {
		var up = gsign < 0 ? -1 : 1;
		if (p.pad === "spring" || (p.pad === "press" && pressed)) return { x: lv.x * 0.9, y: up * p.v, z: lv.z * 0.9 };
		if (p.pad === "boost") {
			var fx = Math.sin(p.yaw), fz = Math.cos(p.yaw), along = lv.x * fx + lv.z * fz; if (along >= p.v) return null;
			var add = Math.max(0, p.v - Math.max(0, along)); return { x: lv.x + fx * add, y: lv.y, z: lv.z + fz * add };
		}
		return null;
	};
	/* how high / how long a spring throws the car straight up in gravity g */
	C.springHeight = function (v, g) { return g > 0 ? v * v / (2 * g) : Infinity; };

	/* the side profile [[z, y], ...] (convex, anticlockwise) of the prism shapes, extruded across their width */
	C.prismParts = function (p) {
		var b, out = [];
		if (p.t === "ramp") out.push({ dz: 0, flip: false, prof: [[-p.l / 2, 0], [p.l / 2, 0], [p.l / 2, p.h]] });
		else if (p.t === "gap") { b = p.gap / 2 + p.l / 2; out.push({ dz: -b, flip: false, prof: [[-p.l / 2, 0], [p.l / 2, 0], [p.l / 2, p.h]] }); out.push({ dz: b, flip: true, prof: [[-p.l / 2, 0], [p.l / 2, 0], [p.l / 2, p.h * 0.9]] }); }
		else if (p.t === "table") { var r = Math.min(p.l / 3, p.h * 3.2); out.push({ dz: 0, flip: false, prof: [[-p.l / 2, 0], [p.l / 2, 0], [p.l / 2 - r, p.h], [-p.l / 2 + r, p.h]] }); }
		else if (p.t === "whoops") {
			var n = Math.max(2, Math.round(p.n)), a = p.l / n / 2;
			for (var i = 0; i < n; i++) { var c = -p.l / 2 + a * (2 * i + 1), pr = []; for (var j = 0; j <= 8; j++) { var t = Math.PI * j / 8; pr.push([-Math.cos(t) * a, Math.sin(t) * p.h]); } out.push({ dz: c, flip: false, prof: pr }); }
		}
		else if (p.t === "bank") { /* a slope that rises across its width: drive along it, leaning in */ out.push({ dz: 0, flip: false, across: true, prof: [[-p.w / 2, 0], [p.w / 2, 0], [p.w / 2, p.h]] }); }
		return out;
	};

	/* ---------- roads you draw ----------
	   a road = {w (width m), closed, pts [[x, z], ...]} drawn as a smooth Catmull-Rom curve through the points. */
	C.ROAD_WIDTHS = [[6, "Narrow (6 m)"], [10, "Normal (10 m)"], [16, "Wide (16 m)"], [24, "Very wide (24 m)"]];
	C.roadPath = function (pts, closed, step) {
		step = step || 2;
		var n = pts.length, out = [], s = 0; if (n < 2) return { pts: [], L: 0, closed: !!closed };
		function P(i) { if (closed) return pts[((i % n) + n) % n]; return pts[Math.max(0, Math.min(n - 1, i))]; }
		var segs = closed ? n : n - 1;
		for (var i = 0; i < segs; i++) {
			var p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2), len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), m = Math.max(1, Math.ceil(len / step));
			for (var j = 0; j < m; j++) {
				var t = j / m, t2 = t * t, t3 = t2 * t;
				var x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
				var z = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
				out.push({ x: x, z: z });
			}
		}
		if (!closed) out.push({ x: pts[n - 1][0], z: pts[n - 1][1] });
		for (i = 0; i < out.length; i++) {
			var a = out[i], nb = out[i + 1] || (closed ? out[0] : null), pv = out[i - 1] || (closed ? out[out.length - 1] : null);
			var dx = (nb ? nb.x : a.x) - (pv ? pv.x : a.x), dz = (nb ? nb.z : a.z) - (pv ? pv.z : a.z);
			a.dir = Math.atan2(dx, dz); if (i) s += Math.hypot(a.x - out[i - 1].x, a.z - out[i - 1].z); a.s = s;
		}
		var L = s + (closed && out.length ? Math.hypot(out[0].x - out[out.length - 1].x, out[0].z - out[out.length - 1].z) : 0);
		return { pts: out, L: L, closed: !!closed };
	};
	/* nearest point of a road path: {s, d, i} */
	C.pathNearest = function (path, x, z) {
		var P = path.pts, best = 0, bd = 1e18;
		for (var i = 0; i < P.length; i++) { var dx = P[i].x - x, dz = P[i].z - z, d = dx * dx + dz * dz; if (d < bd) { bd = d; best = i; } }
		if (!P.length) return { s: 0, d: Infinity, i: 0 };
		/* refine on the two segments next to the nearest sample */
		var res = { s: P[best].s, d: Math.sqrt(bd), i: best };
		[best - 1, best].forEach(function (k) {
			var a = P[k], b = P[k + 1] || (path.closed ? P[0] : null); if (!a || !b) return;
			var ex = b.x - a.x, ez = b.z - a.z, l2 = ex * ex + ez * ez; if (!l2) return;
			var t = Math.max(0, Math.min(1, ((x - a.x) * ex + (z - a.z) * ez) / l2)), px = a.x + ex * t, pz = a.z + ez * t, d = Math.hypot(x - px, z - pz);
			if (d < res.d) res = { s: a.s + Math.sqrt(l2) * t, d: d, i: k };
		});
		return res;
	};
	C.pathPoint = function (path, s) {
		var P = path.pts, L = path.L; if (!P.length) return { x: 0, z: 0, dir: 0 };
		if (path.closed) s = ((s % L) + L) % L; else s = Math.max(0, Math.min(P[P.length - 1].s, s));
		var lo = 0, hi = P.length - 1; if (s >= P[hi].s) { var a0 = P[hi], b0 = path.closed ? P[0] : P[hi], seg = L - a0.s; var f0 = seg > 0 ? (s - a0.s) / seg : 0; return { x: a0.x + (b0.x - a0.x) * f0, z: a0.z + (b0.z - a0.z) * f0, dir: a0.dir }; }
		while (hi - lo > 1) { var m = (lo + hi) >> 1; if (P[m].s <= s) lo = m; else hi = m; }
		var a = P[lo], b = P[hi], f = (s - a.s) / ((b.s - a.s) || 1);
		return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, dir: a.dir };
	};

	/* ---------- layouts (map presets) ---------- */
	C.MAP_PRESETS = [["original", "Original layout"], ["empty", "Empty (no pieces)"], ["jumps", "Jump lines"], ["arena", "Stunt arena"], ["race", "Race circuit (road)"]];
	C.mapPreset = function (kind, wid) {
		var W = C.WORLDS[wid], m = { p: [], r: [], oval: true };
		if (kind === "original") { m.p = C.statics(wid).map(function (s) { return Object.assign({}, s); }); return m; }
		if (kind === "empty") return m;
		var ox = 0, oz = W.track ? C.TRACK.cz : 40, P = function (k, x, z, yaw, o) { var p = C.newPiece(k, ox + x, oz + z, yaw); if (o) Object.assign(p, o); m.p.push(p); };
		if (kind === "jumps") {
			var e = Math.PI / 2, wv = -Math.PI / 2;
			P("kicker", -95, 25, e); P("gap", -55, 25, e); P("table", 0, 25, e); P("whoops", 45, 25, e); P("bigramp", 85, 25, e);
			P("ramp", 90, -25, wv); P("gap", 45, -25, wv, { gap: 28, h: 4 }); P("loop", -5, -25, wv); P("kicker", -50, -25, wv); P("mega", -85, -25, wv, { l: 26, h: 7 });
			P("boost", -112, 25, e); P("spring", 110, 0, 0); P("launchpad", -110, -25, wv);
			if (!W.track) m.p.forEach(function (p) { var t = p.x; p.x = p.z - oz; p.z = oz + t * 0.6 + 40; p.yaw = p.yaw > 0 ? 0 : Math.PI; p.x *= 1.4; });
		} else if (kind === "arena") {
			for (var i = 0; i < 8; i++) { var a = i / 8 * 2 * Math.PI; P(i % 2 ? "ramp" : "bigramp", Math.sin(a) * 55, Math.cos(a) * 55, a + Math.PI); }
			P("loop", -12, 0, 0); P("pipe", 22, 0, 0, { l: 30 }); P("platform", 0, 30, 0, { w: 10, l: 10, h: 2 }); P("kicker", 0, 18, Math.PI);
			P("spring", -30, -30, 0); P("spring", 30, -30, 0, { v: 32 }); P("launchpad", 0, -38, 0); P("boost", -40, 20, Math.PI / 2);
		} else if (kind === "race") {
			m.oval = false; m.p = [];
			var pts = [[-150, 20], [-60, 40], [30, 10], [110, 40], [160, -20], [120, -100], [40, -80], [-20, -130], [-110, -120], [-170, -60]];
			if (!W.track) pts = pts.map(function (q) { return [q[0] * 0.9, q[1] * 0.9 + 60]; });
			m.r.push({ w: 12, closed: true, pts: pts });
			var path = C.roadPath(pts, true, 2), j1 = C.pathPoint(path, path.L * 0.32), j2 = C.pathPoint(path, path.L * 0.7);
			m.p.push(C.newPiece("kicker", j1.x, j1.z, j1.dir)); m.p.push(C.newPiece("whoops", j2.x, j2.z, j2.dir));
			m.p[0].w = 10; m.p[1].w = 11;
		}
		return m;
	};

	/* ---------- a map in a link: compact JSON in base64url ---------- */
	function r1(v) { return Math.round(v * 10) / 10; }
	C.mapEncode = function (m) {
		var o = { v: 1, p: (m.p || []).map(function (p) { var a = [p.k || p.t, r1(p.x), r1(p.z), Math.round(p.yaw * 180 / Math.PI)]; (C.SHAPE_PARAMS[p.t] || []).forEach(function (q) { a.push(r1(p[q])); }); return a; }), r: (m.r || []).map(function (r) { var a = [r.w, r.closed ? 1 : 0]; r.pts.forEach(function (q) { a.push(Math.round(q[0]), Math.round(q[1])); }); return a; }) };
		if (m.oval === false) o.o = 0;
		var js = JSON.stringify(o), b = typeof btoa === "function" ? btoa(unescape(encodeURIComponent(js))) : Buffer.from(js, "utf8").toString("base64");
		return b.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
	};
	C.mapDecode = function (str) {
		try {
			var b = String(str).replace(/-/g, "+").replace(/_/g, "/"); while (b.length % 4) b += "=";
			var js = typeof atob === "function" ? decodeURIComponent(escape(atob(b))) : Buffer.from(b, "base64").toString("utf8"), o = JSON.parse(js);
			if (!o || o.v !== 1) return null;
			var m = { p: [], r: [], oval: o.o !== 0 };
			(o.p || []).slice(0, 200).forEach(function (a) {
				var k = a[0], t; if (C.PIECES[k]) t = C.PIECES[k].t; else if (C.SHAPE_PARAMS[k]) { t = k; k = null; } else return;
				var p = k ? C.newPiece(k, +a[1], +a[2], (+a[3] || 0) * Math.PI / 180) : { t: t, x: +a[1], z: +a[2], yaw: (+a[3] || 0) * Math.PI / 180 };
				if (!isFinite(p.x) || !isFinite(p.z)) return;
				(C.SHAPE_PARAMS[t] || []).forEach(function (q, i) { if (a[4 + i] != null) p[q] = +a[4 + i]; });
				m.p.push(C.clampPiece(p));
			});
			(o.r || []).slice(0, 20).forEach(function (a) { var r = { w: Math.max(3, Math.min(40, +a[0] || 10)), closed: !!a[1], pts: [] }; for (var i = 2; i + 1 < a.length && r.pts.length < 200; i += 2) if (isFinite(+a[i]) && isFinite(+a[i + 1])) r.pts.push([+a[i], +a[i + 1]]); if (r.pts.length >= 2) m.r.push(r); });
			return m;
		} catch (e) { return null; }
	};

	/* ---------- settings in a link ---------- */
	C.parseQuery = function (q) {
		var o = {}, p = new URLSearchParams(q || "");
		if (C.WORLDS[p.get("w")]) o.world = p.get("w");
		if (C.CARS[p.get("car")]) o.car = p.get("car");
		var g = parseFloat(p.get("g")); if (isFinite(g) && g >= 0 && g <= 300) o.g = g;
		var t = parseInt(p.get("cars"), 10); if (t >= 0 && t <= 12) o.traffic = t;
		if (["cruise", "chase", "park"].indexOf(p.get("ai")) >= 0) o.ai = p.get("ai");
		if (C.WEATHER[p.get("wx")]) o.weather = p.get("wx");
		var tt = parseFloat(p.get("t")); if (isFinite(tt) && tt >= 0 && tt < 24) o.tod = tt;
		var sp = parseFloat(p.get("spd")); if (C.SPEEDS.some(function (x) { return x[0] === sp; })) o.speed = sp;
		if (C.DRIVE[p.get("dr")]) o.drive = p.get("dr");
		return o;
	};
	C.query = function (s) { var p = new URLSearchParams(); p.set("w", s.world); if (s.car && C.CARS[s.car]) p.set("car", s.car); if (s.g != null && Math.abs(s.g - C.WORLDS[s.world].g) > 1e-6) p.set("g", String(+s.g.toFixed(3))); if (s.traffic) p.set("cars", s.traffic); if (s.ai && s.ai !== "cruise") p.set("ai", s.ai); if (s.weather && s.weather !== "clear" && C.weatherFor(s.world).indexOf(s.weather) >= 0) p.set("wx", s.weather); if (s.tod != null && Math.abs(s.tod - 13) > 0.01) p.set("t", String(+(+s.tod).toFixed(2))); if (s.speed && s.speed !== 1) p.set("spd", String(s.speed)); if (s.drive && s.drive !== "fast") p.set("dr", s.drive); return p.toString(); };

	/* ---------- online with friends: WebRTC rooms (signalling in mes.fm/api/car-room.js) ----------
	   Every browser runs its own physics; each one sends its own car's pose ~15 times a second over an unreliable data channel
	   (68-byte binary packets, below) and draws the others as smoothly interpolated "remote" cars about 120 ms in the past.
	   Events (names, chat, room settings, race start, laps) are small JSON objects on a second, reliable channel. Star layout:
	   joiners connect only to the host, who passes every packet / event on to the others. */
	C.NET = { V: 1, ABC: "abcdefghjkmnpqrstuvwxyz23456789", HZ: 15, DELAY: 120, MAXP: 8, EXTRA: 250, STALE: 8000, LEN: 68 };
	C.NET.TYPES = C.CAR_ORDER.slice(0, 8).concat(["plane", "jet"], C.CAR_ORDER.slice(8, 19), C.PLANE_ORDER.slice(2), C.HELI_ORDER, C.CAR_ORDER.slice(19)); /* keep old indexes stable: new types only ever go on the end */
	C.netCodeOk = function (s) { return typeof s === "string" && /^[a-hj-km-np-z2-9]{6}$/.test(s); };
	C.netPeerOk = function (s) { return typeof s === "string" && /^[A-Za-z0-9]{12}$/.test(s); };
	C.netCode = function (rnd) { rnd = rnd || Math.random; var s = ""; for (var i = 0; i < 6; i++) s += C.NET.ABC[Math.floor(rnd() * C.NET.ABC.length) % C.NET.ABC.length]; return s; };
	C.netPeerId = function (rnd) { rnd = rnd || Math.random; var a = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789", s = ""; for (var i = 0; i < 12; i++) s += a[Math.floor(rnd() * 62) % 62]; return s; };
	/* a room code typed by hand or a whole share link pasted in */
	C.netParseCode = function (t) { t = String(t || "").trim(); var m = /[?&#]room=([A-Za-z0-9]{6})/.exec(t); if (m) t = m[1]; t = t.toLowerCase().replace(/[\s-]/g, ""); return C.netCodeOk(t) ? t : null; };
	C.netName = function (v) { if (typeof v !== "string") return "Driver"; var s = v.replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/[​-‏‪-‮⁦-⁩]/g, "").replace(/\s+/g, " ").trim().slice(0, 20); return s || "Driver"; };
	C.netText = function (v) { if (typeof v !== "string") return ""; return v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/[​-‏‪-‮⁦-⁩]/g, "").replace(/\s+/g, " ").trim().slice(0, 200); };
	C.netColor = function (v) { return typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v) ? v.toLowerCase() : null; };
	/* one car's state -> 68 bytes. o = {slot, seq, t (ms), type, brake, boost, air, thr 0..1, flap 0..2, p:[x,y,z], q:[x,y,z,w], v:[x,y,z], w:[[y, steer, rot] x4]} */
	C.netEncode = function (o) {
		var b = new ArrayBuffer(C.NET.LEN), d = new DataView(b), ti = C.NET.TYPES.indexOf(o.type);
		d.setUint8(0, 0x43); d.setUint8(1, o.slot & 255); d.setUint16(2, o.seq & 65535); d.setUint32(4, Math.max(0, Math.round(o.t)) >>> 0);
		d.setUint8(8, ti < 0 ? 0 : ti); d.setUint8(9, (o.brake ? 1 : 0) | (o.boost ? 2 : 0) | (o.air ? 4 : 0) | (o.fire ? 8 : 0) | (o.down ? 16 : 0));
		d.setUint8(10, Math.max(0, Math.min(255, Math.round((o.thr || 0) * 255)))); d.setUint8(11, Math.max(0, Math.min(2, o.flap | 0)));
		for (var i = 0; i < 3; i++) d.setFloat32(12 + i * 4, o.p[i]);
		var q = o.q, qn = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
		for (i = 0; i < 4; i++) d.setInt16(24 + i * 2, Math.round(q[i] / qn * 32767));
		for (i = 0; i < 3; i++) d.setFloat32(32 + i * 4, Math.max(-2000, Math.min(2000, (o.v && o.v[i]) || 0)));
		for (i = 0; i < 4; i++) { var w = (o.w && o.w[i]) || [0, 0, 0], r = ((w[2] % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI) - Math.PI; d.setInt16(44 + i * 6, Math.max(-32767, Math.min(32767, Math.round(w[0] * 1000)))); d.setInt16(46 + i * 6, Math.max(-32767, Math.min(32767, Math.round(w[1] * 10000)))); d.setInt16(48 + i * 6, Math.round(r * 10000)); }
		return b;
	};
	C.netDecode = function (b) {
		if (!b || b.byteLength !== C.NET.LEN) return null;
		var d = new DataView(b); if (d.getUint8(0) !== 0x43) return null;
		var ti = d.getUint8(8); if (ti >= C.NET.TYPES.length) return null;
		var f = d.getUint8(9), o = { slot: d.getUint8(1), seq: d.getUint16(2), t: d.getUint32(4), type: C.NET.TYPES[ti], brake: !!(f & 1), boost: !!(f & 2), air: !!(f & 4), fire: !!(f & 8), down: !!(f & 16), thr: d.getUint8(10) / 255, flap: Math.min(2, d.getUint8(11)), p: [], q: [], v: [], w: [] };
		for (var i = 0; i < 3; i++) { o.p.push(d.getFloat32(12 + i * 4)); o.v.push(d.getFloat32(32 + i * 4)); }
		for (i = 0; i < 4; i++) o.q.push(d.getInt16(24 + i * 2) / 32767);
		var qn = Math.hypot(o.q[0], o.q[1], o.q[2], o.q[3]); if (!(qn > 0.5)) return null; o.q = o.q.map(function (x) { return x / qn; });
		for (i = 0; i < 4; i++) o.w.push([d.getInt16(44 + i * 6) / 1000, d.getInt16(46 + i * 6) / 10000, d.getInt16(48 + i * 6) / 10000]);
		if (!o.p.concat(o.v).every(isFinite) || o.p.some(function (x) { return Math.abs(x) > 1e5; })) return null;
		return o;
	};
	/* the slot byte is rewritten by the host before passing a packet on, so a joiner can't pretend to be another car */
	C.netSetSlot = function (b, slot) { var c = b.slice(0); new DataView(c).setUint8(1, slot & 255); return c; };
	/* clock: receive time minus send time, kept at its lowest (= the fastest packet), creeping up 1 ms a second so it follows clock drift */
	C.netClock = function (est, sendT, recvT) {
		var o = recvT - sendT;
		if (est.off == null || o < est.off || recvT - est.last > 20000) est.off = o; else est.off = Math.min(o, est.off + (recvT - est.last) * 0.001);
		est.last = recvT; return est.off;
	};
	/* a remote car's packets, oldest first; old / repeated / out-of-order packets are dropped */
	C.netPush = function (buf, s, max) {
		max = max || 40;
		if (buf.length && s.t <= buf[buf.length - 1].t) { if (buf.some(function (x) { return x.t === s.t; })) return false; buf.push(s); buf.sort(function (a, b) { return a.t - b.t; }); }
		else buf.push(s);
		while (buf.length > max) buf.shift();
		return true;
	};
	function nlerpQ(a, b, k) { var dt = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], sg = dt < 0 ? -1 : 1, q = [0, 1, 2, 3].map(function (i) { return a[i] + (b[i] * sg - a[i]) * k; }), n = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return q.map(function (x) { return x / n; }); }
	function lerpA(a, b, k) { var d = b - a; d = ((d + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI; return a + d * k; }
	C.netNlerp = nlerpQ;
	/* the pose at sender time t: between two packets = interpolated, after the last one = carried on along its velocity for at most
	   NET.EXTRA ms (then it waits), before the first = the first. Returns null for an empty buffer. */
	C.netSample = function (buf, t) {
		if (!buf.length) return null;
		var first = buf[0], last = buf[buf.length - 1], r;
		if (t <= first.t) r = { p: first.p.slice(), q: first.q.slice(), w: first.w, src: first, k: "first" };
		else if (t >= last.t) { var e = Math.min(t - last.t, C.NET.EXTRA) / 1000; r = { p: last.p.map(function (x, i) { return x + last.v[i] * e; }), q: last.q.slice(), w: last.w, src: last, k: t - last.t > C.NET.EXTRA ? "late" : "extra" }; }
		else {
			for (var i = buf.length - 1; i > 0; i--) if (buf[i - 1].t <= t) break;
			var a = buf[i - 1], b = buf[i], k = (t - a.t) / Math.max(1, b.t - a.t);
			if (Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1], b.p[2] - a.p[2]) > 30) k = 1; /* a reset: jump, don't slide across the map */
			r = { p: a.p.map(function (x, j) { return x + (b.p[j] - x) * k; }), q: nlerpQ(a.q, b.q, k), w: a.w.map(function (wa, j) { var wb = b.w[j]; return [wa[0] + (wb[0] - wa[0]) * k, wa[1] + (wb[1] - wa[1]) * k, lerpA(wa[2], wb[2], k)]; }), src: k < 0.5 ? a : b, k: "lerp" };
		}
		r.v = r.src.v; r.type = r.src.type; r.brake = r.src.brake; r.boost = r.src.boost; r.air = r.src.air; r.thr = r.src.thr; r.flap = r.src.flap; r.fire = r.src.fire; r.down = r.src.down;
		return r;
	};
	/* JSON events on the reliable channel: only these kinds and fields get through */
	C.netClean = function (o) {
		if (!o || typeof o !== "object" || typeof o.t !== "string") return null;
		var e = { t: o.t };
		if (typeof o.s === "number" && o.s >= 0 && o.s < 16) e.s = o.s | 0;
		switch (o.t) {
			case "hello": case "me": e.name = C.netName(o.name); e.car = C.CARS[o.car] ? o.car : "sports"; e.color = C.netColor(o.color) || "#d9480f"; if (o.v != null) e.v = o.v | 0; break;
			case "welcome": e.slot = Math.max(1, Math.min(15, o.slot | 0)); e.room = C.netRoom(o.room); if (!e.room) return null; break;
			case "room": e.room = C.netRoom(o.room); if (!e.room) return null; break;
			case "peers": e.list = (Array.isArray(o.list) ? o.list : []).slice(0, 16).map(function (p) { return { s: Math.max(0, Math.min(15, p.s | 0)), name: C.netName(p.name), car: C.CARS[p.car] ? p.car : "sports", color: C.netColor(p.color) || "#d9480f" }; }); break;
			case "chat": e.txt = C.netText(o.txt); if (!e.txt) return null; break;
			case "race": e.laps = Math.max(1, Math.min(10, o.laps | 0)); e.cd = Math.max(3, Math.min(10, o.cd | 0)); e.id = String(o.id || "").replace(/[^a-z0-9]/gi, "").slice(0, 10); break;
			case "stop": break;
			case "lap": e.id = String(o.id || "").replace(/[^a-z0-9]/gi, "").slice(0, 10); e.n = Math.max(0, Math.min(99, o.n | 0)); e.time = +o.time; e.total = +o.total; if (!(e.time > 0 && e.time < 36000 && e.total > 0 && e.total < 36000)) return null; e.fin = !!o.fin; break;
			case "df": e.on = !!o.on; e.sec = Math.max(30, Math.min(1800, o.sec | 0 || 300)); e.left = Math.max(0, Math.min(1800, +o.left || 0)); e.id = String(o.id || "").replace(/[^a-z0-9]/gi, "").slice(0, 10); e.fin = !!o.fin; break;
			case "hit": if (!(+o.n > 0)) return null; e.v = Math.max(0, Math.min(15, o.v | 0)); e.n = Math.min(C.DF.GUN.dmg * 2, +o.n); e.id = String(o.id || "").replace(/[^a-z0-9]/gi, "").slice(0, 10); if (!(e.n > 0)) return null; break;
			case "down": e.k = o.k == null ? -1 : Math.max(-1, Math.min(15, o.k | 0)); e.id = String(o.id || "").replace(/[^a-z0-9]/gi, "").slice(0, 10); break;
			case "dfb": e.rows = (Array.isArray(o.rows) ? o.rows : []).slice(0, 16).map(function (r) { return { s: Math.max(0, Math.min(15, r.s | 0)), k: Math.max(0, Math.min(9999, r.k | 0)), d: Math.max(0, Math.min(9999, r.d | 0)) }; }); e.id = String(o.id || "").replace(/[^a-z0-9]/gi, "").slice(0, 10);
				if (o.kf) e.kf = { k: o.kf.k == null ? -1 : Math.max(-1, Math.min(15, o.kf.k | 0)), v: Math.max(0, Math.min(15, o.kf.v | 0)) }; break;
			/* ring races: the host starts / stops one (rgr), each player reports their progress (rgp) */
			case "rgr": e.on = !!o.on; e.id = String(o.id || "").replace(/[^a-z0-9]/gi, "").slice(0, 10); if (e.on) { e.c = C.RINGS[o.c] ? o.c : null; if (!e.c) return null; e.seed = (+o.seed >>> 0); e.cd = Math.max(3, Math.min(10, o.cd | 0)); e.pl = o.pl === "plane" || o.pl === "jet" ? o.pl : ""; e.late = !!o.late; } break;
			case "rgp": e.id = String(o.id || "").replace(/[^a-z0-9]/gi, "").slice(0, 10); e.i = Math.max(0, Math.min(999, o.i | 0)); e.p = Math.max(0, Math.min(999, o.p | 0)); e.m = Math.max(0, Math.min(999, o.m | 0)); e.sc = Math.max(0, Math.min(1e7, o.sc | 0)); e.tm = Math.max(0, Math.min(36000, +o.tm || 0)); e.fin = !!o.fin; e.out = !!o.out; break;
			case "bye": case "full": break;
			default: return null;
		}
		return e;
	};
	C.netRoom = function (r) {
		if (!r || typeof r !== "object" || !C.WORLDS[r.w]) return null;
		var g = +r.g; if (!isFinite(g) || g < 0 || g > 300) g = C.WORLDS[r.w].g;
		var o = { w: r.w, g: g, host: C.netName(r.host) };
		if (typeof r.map === "string" && /^[A-Za-z0-9_-]{1,12000}$/.test(r.map)) o.map = r.map;
		if (C.WEATHER[r.wx]) o.wx = r.wx;
		return o;
	};
	/* race grid: two lanes behind the start line, 9 m apart, a car's position by its slot */
	C.netGrid = function (slot) { return { s: -12 - Math.floor(slot / 2) * 9, lane: slot % 2 ? 3 : -3 }; };
	/* race results: finished first (by total time), then most laps, then who got there first */
	C.raceOrder = function (rows) {
		return rows.slice().sort(function (a, b) {
			if (!!a.fin !== !!b.fin) return a.fin ? -1 : 1;
			if (a.fin) return a.total - b.total;
			if ((b.n || 0) !== (a.n || 0)) return (b.n || 0) - (a.n || 0);
			return (a.total || 1e9) - (b.total || 1e9);
		});
	};


	/* ===================== dogfight ===================== */
	/* Guns, hits and computer pilots for the planes. Free for all: everyone shoots everyone. Each shooter judges its own bullets
	   (online: it sends a "hit" event, the victim keeps its own damage, the host keeps the scores). Pure maths, so the tests can check it.
	   Bullets: straight lines under gravity (no drag: a gun's range here is ~1 km), fired from the nose with the plane's own velocity
	   added. Hits: the bullet's path in one step (a segment) against the target's boxes in its own axes (C.dfBoxes). */
	C.DF = {
		V: 1, ROUND: 300, RESPAWN: 4, SAFE: 2.5, HP: 100,
		GUN: { mv: 880, rate: 12, spread: 0.004, life: 1.25, dmg: 9, margin: 0.3, heat: 2.6, cool: 1.6 },
		LEVELS: {
			easy: { name: "Easy", bank: 55, cone: 3, aimErr: 0.03, react: 0.55, floor: 140, spd: 0.12, lead: 0.6, fire: 0.5 },
			normal: { name: "Normal", bank: 68, cone: 1.8, aimErr: 0.012, react: 0.25, floor: 90, spd: 0.17, lead: 0.96, fire: 0.8 },
			ace: { name: "Ace", bank: 76, cone: 1.2, aimErr: 0.004, react: 0.1, floor: 60, spd: 0.22, lead: 1, fire: 1 }
		},
		LEVEL_ORDER: ["easy", "normal", "ace"],
		ROUNDS: [[120, "2 minutes"], [300, "5 minutes"], [600, "10 minutes"], [900, "15 minutes"]]
	};
	/* rotate vector v by quaternion q = [x, y, z, w] (and the inverse) */
	C.qRot = function (q, v) {
		var x = q[0], y = q[1], z = q[2], w = q[3], vx = v[0], vy = v[1], vz = v[2];
		var tx = 2 * (y * vz - z * vy), ty = 2 * (z * vx - x * vz), tz = 2 * (x * vy - y * vx);
		return [vx + w * tx + (y * tz - z * ty), vy + w * ty + (z * tx - x * tz), vz + w * tz + (x * ty - y * tx)];
	};
	C.qInv = function (q) { return [-q[0], -q[1], -q[2], q[3]]; };
	/* a plane's hit boxes in its own axes: [half x, half y, half z, centre x, centre y, centre z, part] (fuselage, wing, tail), a little
	   bigger than the real shapes (GUN.margin) so a near-miss through a propeller disc still counts */
	C.dfBoxes = function (d) {
		var A = d.fly, m = C.DF.GUN.margin, out = [];
		if (!A) return [[d.w / 2 + m, d.h / 2 + m, d.l / 2 + m, 0, 0, 0, "body"]];
		A.cols.forEach(function (b, i) { out.push([b[0] + m, b[1] + m, b[2] + m, 0, b[3], b[4], i ? "tail" : "body"]); });
		out.push([A.b / 2 + m * 0.5, 0.1 + m * 0.5, A.c / 2 + m * 0.5, 0, A.wingY, A.wingZ, "wing"]);
		out.push([A.tail[0] + m * 0.5, 0.1 + m * 0.5, 0.45 + m * 0.5, 0, A.tail[1], A.tail[2], "tail"]);
		return out;
	};
	/* where a bullet leaves the gun and how fast: pose {p, q, v}; rnd = seeded random (spread). Returns {p, v, age} */
	C.dfMuzzle = function (d, pose, rnd) {
		var G = C.DF.GUN, nose = d.l / 2 + 0.6, sp = G.spread, a = (rnd() - 0.5) * 2 * sp, b = (rnd() - 0.5) * 2 * sp;
		var dir = C.qRot(pose.q, [a, b, 1]), n = Math.hypot(dir[0], dir[1], dir[2]), off = C.qRot(pose.q, [0, 0, nose]);
		return { p: [pose.p[0] + off[0], pose.p[1] + off[1], pose.p[2] + off[2]], v: [pose.v[0] + dir[0] / n * G.mv, pose.v[1] + dir[1] / n * G.mv, pose.v[2] + dir[2] / n * G.mv], age: 0 };
	};
	/* move a bullet dt seconds (gravity g pulls it down); returns the segment it flew [p0, p1] */
	C.dfFly = function (b, dt, g) {
		var p0 = b.p.slice();
		b.p[0] += b.v[0] * dt; b.p[1] += b.v[1] * dt - 0.5 * g * dt * dt; b.p[2] += b.v[2] * dt; b.v[1] -= g * dt; b.age += dt;
		return [p0, b.p.slice()];
	};
	/* segment p0 -> p1 (world) against one box in the target's axes: returns the share of the segment (0..1) where it enters, or -1 */
	function slab(o, dv, bx) {
		var t0 = 0, t1 = 1, c = [bx[3], bx[4], bx[5]];
		for (var i = 0; i < 3; i++) {
			var lo = c[i] - bx[i] - o[i], hi = c[i] + bx[i] - o[i];
			if (Math.abs(dv[i]) < 1e-9) { if (lo > 0 || hi < 0) return -1; continue; }
			var a = lo / dv[i], b = hi / dv[i]; if (a > b) { var t = a; a = b; b = t; }
			if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) return -1;
		}
		return t0;
	}
	/* target = {p, q, boxes}: returns {t (0..1 along the segment), part} of the first box hit, or null */
	C.dfHit = function (p0, p1, target) {
		var qi = C.qInv(target.q), r0 = C.qRot(qi, [p0[0] - target.p[0], p0[1] - target.p[1], p0[2] - target.p[2]]), r1 = C.qRot(qi, [p1[0] - target.p[0], p1[1] - target.p[1], p1[2] - target.p[2]]);
		var dv = [r1[0] - r0[0], r1[1] - r0[1], r1[2] - r0[2]], best = null;
		/* quick reject: the segment's closest approach to the plane's centre further away than its biggest box reach */
		var L2 = dv[0] * dv[0] + dv[1] * dv[1] + dv[2] * dv[2], k = L2 > 0 ? Math.max(0, Math.min(1, -(r0[0] * dv[0] + r0[1] * dv[1] + r0[2] * dv[2]) / L2)) : 0;
		var cx = r0[0] + dv[0] * k, cy = r0[1] + dv[1] * k, cz = r0[2] + dv[2] * k, reach = 0;
		target.boxes.forEach(function (b) { reach = Math.max(reach, Math.hypot(Math.abs(b[3]) + b[0], Math.abs(b[4]) + b[1], Math.abs(b[5]) + b[2])); });
		if (cx * cx + cy * cy + cz * cz > reach * reach) return null;
		target.boxes.forEach(function (b) { var t = slab(r0, dv, b); if (t >= 0 && (!best || t < best.t)) best = { t: t, part: b[6] }; });
		return best;
	};
	/* damage of one bullet by the part it hit (wings and tail are thinner than the cockpit and engine) */
	C.dfDamage = function (part) { var g = C.DF.GUN.dmg; return part === "body" ? g * 1.2 : part === "wing" ? g * 0.8 : g; };
	/* where to aim so a bullet (muzzle speed s, carrying the shooter's velocity) meets a target flying straight on: the time t and the aim
	   point (world) = target + (target velocity - shooter velocity) t + the drop. Returns null when it can never catch it. */
	C.dfLead = function (sp, sv, tp, tv, s, g) {
		var r = [tp[0] - sp[0], tp[1] - sp[1], tp[2] - sp[2]], u = [tv[0] - sv[0], tv[1] - sv[1], tv[2] - sv[2]];
		var a = u[0] * u[0] + u[1] * u[1] + u[2] * u[2] - s * s, b = 2 * (r[0] * u[0] + r[1] * u[1] + r[2] * u[2]), c = r[0] * r[0] + r[1] * r[1] + r[2] * r[2], t;
		if (Math.abs(a) < 1e-9) t = b < 0 ? -c / b : -1;
		else { var disc = b * b - 4 * a * c; if (disc < 0) return null; var q = Math.sqrt(disc), t1 = (-b - q) / (2 * a), t2 = (-b + q) / (2 * a); t = Math.min(t1, t2) > 0 ? Math.min(t1, t2) : Math.max(t1, t2); }
		if (!(t > 0)) return null;
		var drop = 0.5 * (g || 0) * t * t;
		return { t: t, aim: [tp[0] + u[0] * t, tp[1] + u[1] * t + drop, tp[2] + u[2] * t] };
	};
	/* angle (rad) between the plane's nose f and the direction to point w seen from p */
	C.dfOffAngle = function (p, f, w) { var d = [w[0] - p[0], w[1] - p[1], w[2] - p[2]], n = Math.hypot(d[0], d[1], d[2]) || 1; return Math.acos(Math.max(-1, Math.min(1, (d[0] * f[0] + d[1] * f[1] + d[2] * f[2]) / n))); };
	/* a computer pilot: what to ask the easy-flying autopilot for. me = {p, v, f (nose, world), agl, aglA (clearance ahead)},
	   tgt = {p, v} or null, lvl = a C.DF.LEVELS key, rnd = seeded random. Returns {climb, turn, spd, bankMax, fire, mode, aim}.
	   Easy flying turns "turn" into a bank angle and "climb" into a climb angle (+1 = 14 degrees up, -1 = 20 down), so the steering
	   here is in those terms: bearing error -> turn, elevation of the aim point -> climb. */
	C.dfAi = function (me, tgt, lvl, rnd) {
		var L = C.DF.LEVELS[lvl] || C.DF.LEVELS.normal, D = Math.PI / 180, cl = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
		var out = { climb: 0, turn: 0, spd: L.spd, bankMax: L.bank, fire: false, mode: "patrol", aim: null };
		var clear = me.aglA == null ? me.agl : Math.min(me.agl, me.aglA);
		var V = Math.hypot(me.v[0], me.v[1], me.v[2]);
		/* break off: too low (or diving at the ground) = pull up, wings level */
		if (clear < L.floor * 0.6 || (clear < L.floor && me.v[1] < -V * 0.25)) { out.climb = 1; out.turn = 0; out.spd = 0.5; out.mode = "pullup"; return out; }
		if (!tgt) { out.climb = me.agl < L.floor * 1.6 ? 0.6 : 0; out.turn = 0.3; out.mode = "patrol"; return out; }
		var dx = tgt.p[0] - me.p[0], dy = tgt.p[1] - me.p[1], dz = tgt.p[2] - me.p[2], dist = Math.hypot(dx, dy, dz);
		var ld = C.dfLead(me.p, me.v, tgt.p, tgt.v, C.DF.GUN.mv, 9.81), aim;
		if (ld && L.lead > 0) aim = [tgt.p[0] + (ld.aim[0] - tgt.p[0]) * L.lead, tgt.p[1] + (ld.aim[1] - tgt.p[1]) * L.lead, tgt.p[2] + (ld.aim[2] - tgt.p[2]) * L.lead];
		else aim = tgt.p.slice();
		/* far away: fly to where it will be in a few seconds (cutting the corner closes the gap; chasing its tail never does) */
		if (dist > 500) { var tl = Math.min(5, dist / 220); aim = [tgt.p[0] + tgt.v[0] * tl, tgt.p[1] + tgt.v[1] * tl, tgt.p[2] + tgt.v[2] * tl]; }
		/* a pilot's hands aren't perfect: a small random offset, bigger for weaker pilots */
		var e = L.aimErr * Math.max(60, dist);
		aim[0] += (rnd() - 0.5) * 2 * e; aim[1] += (rnd() - 0.5) * 2 * e; aim[2] += (rnd() - 0.5) * 2 * e;
		out.aim = aim;
		/* head-on and very close: swerve (to its left, so two computer planes go opposite ways) instead of colliding */
		var closing = (me.v[0] - tgt.v[0]) * dx + (me.v[1] - tgt.v[1]) * dy + (me.v[2] - tgt.v[2]) * dz;
		if (dist < 70 && closing > 0) { out.turn = -1; out.climb = me.agl > L.floor * 1.5 ? -0.3 : 0.6; out.mode = "break"; return out; }
		var ax = aim[0] - me.p[0], ay = aim[1] - me.p[1], az = aim[2] - me.p[2], ah = Math.hypot(ax, az);
		var hv = Math.hypot(me.v[0], me.v[2]) > 1 ? [me.v[0], me.v[2]] : [me.f[0], me.f[2]];
		var bErr = C.wrap(Math.atan2(ax, az) - Math.atan2(hv[0], hv[1]));
		/* + = right; heading angle grows to the left (towards +X). Plus the turn the target's crossing needs (how fast its bearing moves):
		   without it the pilot always trails a turning target by the angle the error has to build up to bank the plane */
		var ux = tgt.v[0] - me.v[0], uz = tgt.v[2] - me.v[2], r2 = dx * dx + dz * dz, wLos = r2 > 1 ? (dz * ux - dx * uz) / r2 : 0;
		var ff = Math.atan(wLos * Math.max(V, 30) / 9.81) / (L.bank * D);
		out.turn = cl(-bErr * 4 - ff, -1, 1);
		var elev = Math.atan2(ay, ah);
		/* behind it = full turn: easy flying would hold height in a steep bank, so stop climbing until the nose comes round */
		if (Math.abs(bErr) > 100 * D) elev = Math.min(elev, 0.05);
		out.climb = elev >= 0 ? cl(elev / (14 * D), 0, 1) : cl(elev / (20 * D), -1, 0);
		if (me.agl < L.floor * 1.3) out.climb = Math.max(out.climb, 0.2);
		/* a steep bank costs height (the wing has to lift more): slow, or sinking fast low down = bank less and climb */
		if ((me.vs0 && V < me.vs0 * 1.4) || (me.v[1] < -12 && clear < L.floor * 2.5)) { out.turn *= 0.5; out.climb = Math.max(out.climb, 0.4); }
		/* turning fights are won slow (a tight turn needs a low speed: radius = v^2 / (g tan bank)); far away = speed up to close in */
		out.spd = dist > 900 ? 0.45 : dist < 150 ? L.spd * 0.7 : L.spd;
		out.mode = "attack";
		var off = C.dfOffAngle(me.p, me.f, aim);
		out.fire = dist < C.DF.GUN.mv * C.DF.GUN.life * 0.75 && off < L.cone * D && rnd() < L.fire;
		return out;
	};
	/* the computer pilot's hands: real control positions from where the aim point is in the plane's own axes, the way fighter pilots
	   fly: roll until the aim point is "above your head" (in the plane of the lift), then pull towards it; small errors with the rudder.
	   s = {q (attitude, [x,y,z,w]), p (position), V, vs (climb m/s), agl, aglA (clearance ahead), p_r (roll-right rate), q_r (nose-up
	   rate), alpha, aLim (stall angle), vs0 (stall speed)}, aim = world point, lvl = C.DF.LEVELS key.
	   Returns {elev (+ = nose up), ail (+ = roll right), rud (+ = nose right), thr, mode}. */
	C.dfPilot = function (s, aim, lvl) {
		var L = C.DF.LEVELS[lvl] || C.DF.LEVELS.normal, cl = function (v, a, b) { return Math.max(a, Math.min(b, v)); }, D = Math.PI / 180;
		var b = C.qRot(C.qInv(s.q), [aim[0] - s.p[0], aim[1] - s.p[1], aim[2] - s.p[2]]), n = Math.hypot(b[0], b[1], b[2]) || 1;
		var dx = b[0] / n, dy = b[1] / n, dz = b[2] / n; /* +x = left wing, +y = up (canopy), +z = nose */
		var up = C.qRot(s.q, [0, 1, 0]), bank = Math.atan2(C.qRot(s.q, [1, 0, 0])[1], up[1]); /* + = right wing down */
		var out = { elev: 0, ail: 0, rud: 0, thr: 1, mode: "attack" };
		var clear = s.aglA == null ? s.agl : Math.min(s.agl, s.aglA), tImpact = s.vs < -1 ? clear / -s.vs : 99;
		var vC = (s.vs0 || 40) * (L.spd > 0.2 ? 1.9 : L.spd > 0.15 ? 2.1 : 2.3); /* "corner speed": slow enough to turn tight, fast enough to pull hard */
		if (clear < L.floor || tImpact < 7) {
			/* ground: wings level first, then pull up */
			out.mode = "pullup"; out.ail = cl(-bank * 2.5 - (s.p_r || 0) * 0.4, -1, 1);
			out.elev = Math.abs(bank) < 70 * D ? 1 : 0.1; out.thr = 1;
		} else {
			var rollTo = Math.atan2(-dx, dy); /* how far to roll right so the aim point is overhead; + = right */
			var off = Math.acos(cl(dz, -1, 1));
			if (off < 12 * D && dz > 0) { /* nearly lined up: fine aim, little roll (keep the wings where they are) */
				out.mode = "aim"; out.elev = cl(Math.atan2(dy, dz) * 9 - (s.q_r || 0) * 0.5, -1, 1); out.rud = cl(-Math.atan2(dx, dz) * 6, -1, 1); out.ail = cl(-Math.atan2(dx, dz) * 3 - (s.p_r || 0) * 0.35, -1, 1);
			} else {
				/* rolling past 100 degrees means pulling down at the ground: only with plenty of height */
				if (Math.abs(bank + rollTo) > 110 * D && clear < L.floor * 3) rollTo = cl(rollTo, -60 * D - bank, 60 * D - bank);
				out.ail = cl(rollTo * 2.2 - (s.p_r || 0) * 0.35, -1, 1);
				out.elev = Math.abs(rollTo) < 50 * D ? cl(off * 2.5, 0, 1) : 0.15;
				out.rud = cl(-dx * 0.6, -1, 1);
			}
			/* far away and roughly ahead: full power to catch up (it runs away at the same speed otherwise); close or turning: corner speed */
			if (n > 450 && off < 60 * D) vC = Math.max(vC, (s.vs0 || 40) * 4);
			out.thr = cl(0.55 + 0.04 * (vC - s.V), 0, 1); if (off > 90 * D) out.thr = Math.min(out.thr, 0.6);
		}
		/* never past ~85% of the stall angle (a stalled wing can't turn), and keep a little speed */
		var aCap = (s.aLim || 0.25) * 0.85; if (s.alpha > aCap) out.elev = Math.min(out.elev, out.elev - 8 * (s.alpha - aCap));
		if (s.vs0 && s.V < s.vs0 * 1.2) { out.elev = Math.min(out.elev, 0.2); out.thr = 1; }
		out.elev = cl(out.elev, -1, 1);
		return out;
	};
	/* pick a target: the nearest other plane that is alive, with the human player counted a little nearer (they are the point) */
	C.dfPick = function (me, list, keep) {
		var best = null, bd = Infinity;
		/* the one it is already chasing counts 40% nearer, so it doesn't swap targets every second */
		list.forEach(function (o) { if (o.id === me.id || o.down) return; var d = Math.hypot(o.p[0] - me.p[0], o.p[1] - me.p[1], o.p[2] - me.p[2]) * (o.human ? 0.55 : 1) * (keep != null && o.id === keep ? 0.6 : 1); if (d < bd) { bd = d; best = o; } });
		return best;
	};
	/* a fresh spot in the air: inside the middle 60% of the world, 250-450 m above the ground (ground(x, z) = height there) */
	C.dfSpawn = function (rnd, size, ground) {
		var h = size * 0.3, x = (rnd() * 2 - 1) * h, z = (rnd() * 2 - 1) * h, yaw = (rnd() * 2 - 1) * Math.PI;
		return { x: x, z: z, y: (ground ? ground(x, z) : 0) + 250 + rnd() * 200, yaw: yaw };
	};
	/* scores: rows by id {k (kills), d (deaths)}. killer -1 / the victim itself = crashed or flew into the ground (a death, no kill) */
	C.dfBoard = function () { return { rows: {}, feed: [] }; };
	C.dfRow = function (B, id) { return B.rows[id] || (B.rows[id] = { k: 0, d: 0 }); };
	C.dfKill = function (B, killer, victim, t) {
		C.dfRow(B, victim).d++;
		if (killer != null && killer !== -1 && killer !== victim) C.dfRow(B, killer).k++;
		B.feed.unshift({ k: killer == null ? -1 : killer, v: victim, t: t || 0 }); if (B.feed.length > 8) B.feed.length = 8;
		return B;
	};
	/* most kills first, then fewest deaths */
	C.dfOrder = function (B) { return Object.keys(B.rows).map(function (id) { return { id: id, k: B.rows[id].k, d: B.rows[id].d }; }).sort(function (a, b) { return b.k - a.k || a.d - b.d; }); };
	C.dfClock = function (sec) { sec = Math.max(0, Math.ceil(sec)); return Math.floor(sec / 60) + ":" + ("0" + (sec % 60)).slice(-2); };
	/* gun heat: firing heats it (rate per s), it cools when you let go; at 1 it jams until it is back under 0.4 */
	C.dfHeat = function (h, firing, dt, jam) {
		var G = C.DF.GUN; h = firing && !jam ? h + dt / G.heat : h - dt / G.cool; h = Math.max(0, Math.min(1, h));
		if (h >= 1) jam = true; else if (jam && h < 0.4) jam = false;
		return { h: h, jam: jam };
	};

	/* ===================== Fly through rings =====================
	   A course = glowing rings over the world. ring = {x, y, z (centre), nx, ny, nz (the way to fly through it, unit), r (inner radius)}.
	   The fixed courses are seeded per world, so they are the same every time (best times + a ghost make sense); "endless" makes new
	   rings ahead as you fly, from a fresh seed each run, and ends after 3 misses. Time = first ring to last ring + 5 s per missed ring. */
	C.RING = { PEN: 5, LIVES: 3, AHEAD: 8, FAR: 6 };
	C.RINGS = {
		easy: { name: "Easy loop", plane: "plane", n: 12, r: 18, sp: 190, clear: 32, mode: "loop", up: 0.2, down: 0.22, desc: "12 big rings in a gentle circle round the track. Light plane, take your time." },
		low: { name: "Skim the ground", plane: "plane", n: 18, r: 14, sp: 160, clear: 12, mode: "slalom", turn: 20, up: 0.16, down: 0.2, desc: "Low and twisty: 18 smaller rings a few metres off the ground." },
		valley: { name: "Mountain valley run", plane: "plane", n: 16, r: 15, sp: 210, clear: 24, mode: "valley", turn: 32, up: 0.2, down: 0.24, desc: "Out among the mountains, following the valleys between the peaks." },
		jet: { name: "Jet speed course", plane: "jet", n: 18, r: 26, sp: 330, clear: 60, mode: "loop", up: 0.16, down: 0.2, wave: 40, desc: "18 rings on a big, fast loop out over the mountains, with climbs and dives. Made for the stunt jet." },
		endless: { name: "Endless rings", plane: "plane", n: 10, r: 18, sp: 170, clear: 18, mode: "endless", turn: 16, up: 0.17, down: 0.22, desc: "Rings keep coming, a little smaller each time. 3 misses and it is over: go for the highest score." }
	};
	C.RING_ORDER = ["easy", "low", "valley", "jet", "endless"];
	/* the highest ground along a straight line (8 samples + both ends) */
	function lineGround(h, x0, z0, x1, z1) { var m = -1e9; for (var i = 0; i <= 8; i++) { var k = i / 8; m = Math.max(m, h(x0 + (x1 - x0) * k, z0 + (z1 - z0) * k)); } return m; }
	/* the next ring's spot on the ground map: x, z, heading (radians, 0 = +z) */
	function ringNextXZ(R, o, ter, rnd, prev, k) {
		var lim = ter.size / 2 - 170, D = Math.PI / 180, h = prev.h, back = function (x, z) { return Math.max(Math.abs(x), Math.abs(z)) > lim; };
		if (R.mode === "loop") {
			var a = o.a0 + o.dir * (k / R.n) * 2 * Math.PI * 0.93, rr = o.R; rnd(); /* a true circle: an even turn all the way round */
			return { x: o.cx + Math.sin(a) * rr, z: o.cz + Math.cos(a) * rr, h: a + o.dir * Math.PI / 2 };
		}
		var best = null, bs = Infinity, turn = (R.turn || 30) * D;
		if (R.mode !== "valley" && Math.hypot(prev.x, prev.z) > o.keep) turn = Math.max(turn, 26 * D); /* far out: allow a firmer turn back towards the middle */
		for (var c = 0; c < 9; c++) {
			var dh = (c / 8 * 2 - 1) * turn, nh = h + dh, x = prev.x + Math.sin(nh) * R.sp, z = prev.z + Math.cos(nh) * R.sp, sc;
			if (back(x, z)) sc = 1e6 + Math.max(Math.abs(x), Math.abs(z)); /* out of the world: worst (the least far out if all are) */
			else if (R.mode === "valley") {
				var rr2 = Math.hypot(x, z - 40), band = rr2 < o.rmin ? (o.rmin - rr2) * 2 : rr2 > o.rmax ? (rr2 - o.rmax) * 2 : 0;
				sc = lineGround(ter.height, prev.x, prev.z, x, z) + band + Math.abs(dh) * 12 + rnd() * 18;
			} else {
				/* slalom: swing the other way each time, drift back towards the middle near the edge, stay low */
				var want = (k % 2 ? 1 : -1) * turn * 0.7, toC = C.wrap(Math.atan2(-prev.x, -prev.z) - h), far = Math.max(Math.abs(prev.x), Math.abs(prev.z)) > o.keep ? toC : 0;
				sc = Math.abs(dh - (far ? Math.max(-turn, Math.min(turn, far)) : want)) * 40 + rnd() * 25 + lineGround(ter.height, prev.x, prev.z, x, z) * 0.3;
			}
			if (sc < 1e6 && R.mode !== "valley") sc += Math.max(0, Math.hypot(x, z) - (lim - R.sp * 2.8)) * 4; /* near the border: turn back in good time */
			if (sc < bs) { bs = sc; best = { x: x, z: z, h: nh }; }
		}
		/* every flyable turn leaves the world (a small world): the gentlest sharper turn that stays inside */
		if (bs >= 1e6) for (var w = 1; w <= 18; w++) for (var sg = -1; sg <= 1; sg += 2) { var h2 = h + sg * (turn + w * 5 * D), x2 = prev.x + Math.sin(h2) * R.sp, z2 = prev.z + Math.cos(h2) * R.sp; if (!back(x2, z2)) return { x: x2, z: z2, h: h2 }; }
		return best;
	}
	/* height of a new ring: clearance over the ground at the ring and under the line to it; then keep climbs / dives flyable */
	function ringY(R, o, ter, prev, p, k) {
		var g = ter.height(p.x, p.z), y = Math.max(g + R.clear, prev ? lineGround(ter.height, prev.x, prev.z, p.x, p.z) + R.clear * 0.6 : -1e9);
		if (R.wave) y += (Math.sin(k * 1.3 + o.ph) * 0.5 + 0.5) * R.wave;
		if (prev) y = Math.max(y, prev.y - R.sp * R.down);
		return y;
	}
	function ringNormals(rs, from) {
		for (var i = Math.max(0, from); i < rs.length; i++) {
			var a = rs[Math.max(0, i - 1)], b = rs[Math.min(rs.length - 1, i + 1)], r = rs[i];
			var dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z; if (a === b) { dx = Math.sin(r.h); dy = 0; dz = Math.cos(r.h); }
			var n = Math.hypot(dx, dy, dz) || 1; r.nx = dx / n; r.ny = dy / n; r.nz = dz / n;
		}
	}
	/* raise rings (never below index keep) until the straight line between every two rings clears the ground by half the clearance */
	function ringClear(R, ter, rs, keep) {
		for (var it = 0; it < 6; it++) {
			var moved = false;
			for (var k = Math.max(1, keep); k < rs.length; k++) {
				var a = rs[k - 1], b = rs[k], need = 0, nf = 1;
				for (var q = 1; q < 16; q++) { var f = q / 16, d = ter.height(a.x + (b.x - a.x) * f, a.z + (b.z - a.z) * f) + R.clear * 0.55 - (a.y + (b.y - a.y) * f); if (d > need) { need = d; nf = f; } }
				if (need > 0.01) { moved = true; if (k - 1 >= keep) { a.y += need; b.y += need; } else b.y += need / nf; }
			}
			if (!moved) break;
		}
	}
	/* raise rings (never below index keep) so no climb between two rings is steeper than the course allows */
	function ringClimbs(R, rs, keep) { for (var i = rs.length - 2; i >= Math.max(0, keep); i--) rs[i].y = Math.max(rs[i].y, rs[i + 1].y - R.sp * R.up); }
	/* a course for a world: {id, seed, rings, endless, o (walker state for endless)} */
	C.ringCourse = function (id, ter, seed) {
		var R = C.RINGS[id] || C.RINGS.easy, rnd = C.rng(seed >>> 0), lim = ter.size / 2 - 170;
		var o = { ph: rnd() * 6.28, dir: rnd() < 0.5 ? 1 : -1, keep: Math.min(520, lim * 0.55) };
		var start;
		if (R.mode === "loop") {
			o.R = Math.min(lim - 210, R.n * R.sp / (2 * Math.PI * 0.93)); o.cx = 0; o.cz = id === "jet" ? 40 : -20; o.a0 = rnd() * 6.28;
		} else if (R.mode === "valley") {
			o.rmin = Math.min(780, lim * 0.6); o.rmax = Math.min(1050, lim - 120); var a = rnd() * 6.28, r0 = (o.rmin + o.rmax) / 2;
			start = { x: Math.sin(a) * r0, z: 40 + Math.cos(a) * r0, h: a + o.dir * Math.PI / 2 };
		} else {
			var a2 = rnd() * 6.28; start = { x: Math.sin(a2) * 260, z: Math.cos(a2) * 260, h: a2 + Math.PI * (0.75 + rnd() * 0.5) };
		}
		var rs = [], prev = null;
		for (var k = 0; k < R.n; k++) {
			var p = k === 0 && start ? start : ringNextXZ(R, o, ter, rnd, prev || start || { x: 0, z: 0, h: 0 }, k);
			var y = ringY(R, o, ter, prev, p, k);
			var ring = { x: p.x, y: y, z: p.z, h: p.h, r: R.r, nx: 0, ny: 0, nz: 1 };
			rs.push(ring); prev = ring;
		}
		ringClear(R, ter, rs, 0); ringClimbs(R, rs, 0); ringNormals(rs, 0);
		var c = { id: id, seed: seed >>> 0, rings: rs, endless: R.mode === "endless", o: o };
		if (c.endless) C.ringExtend(c, ter, 0, R.n + C.RING.AHEAD);
		return c;
	};
	/* endless: add rings until there are `upTo`, never moving rings before index `keep` (already flown or in sight) */
	C.ringExtend = function (c, ter, keep, upTo) {
		var R = C.RINGS[c.id], rs = c.rings, added = 0;
		while (rs.length < upTo) {
			var k = rs.length, rnd = C.rng((c.seed + k * 7919) >>> 0), prev = rs[k - 1], mode = Math.floor(k / 12) % 2 ? "valley" : "slalom";
			var Rk = Object.assign({}, R, { mode: mode, r: Math.max(9, R.r - k * 0.06), turn: Math.min(32, R.turn + k * 0.2) }) /* smaller and twistier as you go */, o = Object.assign({}, c.o, { rmin: 0, rmax: ter.size / 2 - 320 });
			var p = ringNextXZ(Rk, o, ter, rnd, prev, k), y = ringY(Rk, o, ter, prev, p, k);
			rs.push({ x: p.x, y: y, z: p.z, h: p.h, r: Rk.r, nx: 0, ny: 0, nz: 1 }); added++;
		}
		if (added) { ringClear(R, ter, rs, keep); ringClimbs(R, rs, keep); ringNormals(rs, Math.max(0, keep)); }
		return added;
	};
	/* does the move p0 -> p1 go through the ring's plane forwards? -> {d: distance from the centre where it crossed, t: 0..1 along
	   the move, pass: inside the ring}. null = no forward crossing. A crossing far outside (over FAR radii, and over 350 m) is ignored
	   (you are nowhere near it, e.g. turning back across the course): it is neither a pass nor a miss. */
	C.ringCross = function (g, p0, p1) {
		var s0 = (p0[0] - g.x) * g.nx + (p0[1] - g.y) * g.ny + (p0[2] - g.z) * g.nz, s1 = (p1[0] - g.x) * g.nx + (p1[1] - g.y) * g.ny + (p1[2] - g.z) * g.nz;
		if (!(s0 < 0 && s1 >= 0)) return null;
		var t = s0 / (s0 - s1), qx = p0[0] + (p1[0] - p0[0]) * t - g.x, qy = p0[1] + (p1[1] - p0[1]) * t - g.y, qz = p0[2] + (p1[2] - p0[2]) * t - g.z, d = Math.hypot(qx, qy, qz);
		if (d > Math.max(g.r * C.RING.FAR, 350)) return null;
		return { d: d, t: t, pass: d <= g.r };
	};
	/* points for a ring: 100 + up to 100 for the middle, +50 for a bullseye (inner quarter), times the combo (rings in a row before
	   this one: x1, x1.25 ... up to x3) */
	C.ringPoints = function (d, r, combo) {
		var k = Math.max(0, 1 - d / r), bull = d <= r * 0.25, base = 100 + Math.round(100 * k) + (bull ? 50 : 0), mult = 1 + 0.25 * Math.min(8, combo || 0);
		return { pts: Math.round(base * mult), bull: bull, mult: mult };
	};
	C.ringNew = function (c) { return { i: 0, t0: null, score: 0, combo: 0, best: 0, miss: 0, pass: 0, bull: 0, done: false, end: null, lives: c && c.endless ? C.RING.LIVES : null }; };
	/* one physics step of the run: p0 -> p1 between times ta and tb. Events: pass / miss / start / finish */
	C.ringStep = function (st, c, p0, p1, ta, tb) {
		var ev = []; if (st.done) return ev;
		var rs = c.rings;
		for (var j = st.i; j < Math.min(rs.length, st.i + 3); j++) {
			var x = C.ringCross(rs[j], p0, p1); if (!x) continue;
			if (j > st.i && !x.pass) continue; /* crossing a later ring's plane outside it means nothing */
			var tc = ta + (tb - ta) * x.t;
			if (st.t0 == null) { st.t0 = tc; ev.push({ t: "start", time: tc }); }
			for (var m = st.i; m < j; m++) { st.miss++; st.combo = 0; ev.push({ t: "miss", i: m, skipped: true }); }
			if (x.pass) {
				var P = C.ringPoints(x.d, rs[j].r, st.combo); st.score += P.pts; st.combo++; st.best = Math.max(st.best, st.combo); st.pass++; if (P.bull) st.bull++;
				ev.push({ t: "pass", i: j, d: x.d, pts: P.pts, bull: P.bull, mult: P.mult, combo: st.combo });
			} else { st.miss++; st.combo = 0; ev.push({ t: "miss", i: j, d: x.d }); }
			st.i = j + 1;
			var out = st.lives != null && st.miss >= st.lives, fin = !c.endless && st.i >= rs.length;
			if (out || fin) { st.done = true; st.end = tc; ev.push({ t: "finish", time: C.ringTime(st), score: st.score, out: out }); }
			break;
		}
		return ev;
	};
	/* the run's time so far (or final): from the first ring + the miss penalty */
	C.ringTime = function (st, now) { if (st.t0 == null) return 0; return ((st.done ? st.end : now) - st.t0) + st.miss * C.RING.PEN; };
	/* the online ring race board. rows: {s, i (rings done), p, m, sc, tm, fin, out}. Timed course: finished first, fastest first; then
	   the ones still flying, furthest first. Endless: most points first. */
	C.ringRaceOrder = function (rows, endless) {
		return rows.slice().sort(function (a, b) {
			if (endless) return (b.sc || 0) - (a.sc || 0) || (b.i || 0) - (a.i || 0) || a.s - b.s;
			var fa = a.fin && !a.out ? 1 : 0, fb = b.fin && !b.out ? 1 : 0;
			if (fa !== fb) return fb - fa;
			if (fa) return a.tm - b.tm || a.s - b.s;
			return (b.i || 0) - (a.i || 0) || (a.tm || 0) - (b.tm || 0) || a.s - b.s;
		});
	};
	/* ring race start spots: in a line behind the first ring, each plane 80 m further back and 10 m higher (everyone lines up with ring 1;
	   each player's clock starts at their own first ring, so the spot gives no head start) */
	C.ringRaceSpot = function (slot) { slot = Math.max(0, slot | 0); return { back: slot * 80, up: slot * 10 }; };
	C.ringKey = function (id, world, plane, easy) { return "rings|" + id + "|" + world + "|" + plane + "|" + (easy ? "e" : "r"); };
	/* is this run better than the stored best? timed courses: faster (score breaks a tie); endless: higher score */
	C.ringBetter = function (id, run, best) {
		if (!best) return true;
		if (C.RINGS[id] && C.RINGS[id].mode === "endless") return run.s > best.s;
		return run.t < best.t - 1e-6 || (Math.abs(run.t - best.t) < 1e-6 && run.s > best.s);
	};

	/* ---------- missions (2026-12-14): goals with stars, in three chapters ----------
	   A mission = world + vehicle + start + steps done in order: go (reach a point; air gates have h = height above the ground and are flown
	   through anywhere inside the radius), stop (park inside the circle and wait), land (touch down on a runway and roll to a stop), speed
	   (reach an air speed), park (stand still inside a painted space: x, z, yaw, len, wid; parked = the cars round it, pushing one fails),
	   coins (pick up every coin, any order), chase (stay close to the fleeing car for need seconds), goals (stunts:
	   any order, stars = how many). stars: {time: [3-star, 2-star] seconds} = finish faster for more; {land: true} = how soft the touchdown
	   was; {kills: [1, 2, 3]} = dogfight kills. limit = seconds before it is failed. fragile = felt g that breaks the cargo. */
	C.PLACES = { bakery: [-280, 250, "the bakery"], village: [200, 420, "the village"], farm: [330, 300, "Sunny Farm"], hospital: [-320, -200, "the hospital"],
		mine: [620, -250, "the old mine"], camp: [380, -250, "the campsite"], apron: [320, -695, "Mountain Airport"], quarry: [-200, -420, "the quarry"], peak: [-980, 480, "the hiker on Eagle Peak"] };
	function P(k, o) { var p = C.PLACES[k]; return Object.assign({ x: p[0], z: p[1], name: p[2] }, o || {}); }
	C.MISSION_CH = [["road", "🚗 On the road", 0], ["air", "✈ In the air", 6], ["space", "🌙 Other worlds", 15]];
	var PK = [-55, 0]; /* the parking test: flat empty ground inside the oval */
	C.MISSIONS = [
		{ id: "oval", ch: "road", icon: "🏁", name: "Oval sprint", car: "sports", world: "earth", start: "track", desc: "Two laps of the oval in the sports car. Every gate counts.",
			route: { oval: true, laps: 2, every: 75 }, limit: 150, stars: { time: [56, 68] } },
		{ id: "bread", ch: "road", icon: "🥖", name: "Bread run", car: "van", world: "earth", start: "track", desc: "Pick up fresh bread at the bakery and take it to the village. Gently: crash and the cakes are ruined.",
			steps: [{ t: "stop", at: "bakery", wait: 2, say: "Loading the bread…", label: "Pick up the bread at the bakery" }, { t: "stop", at: "village", wait: 1.5, say: "Delivered!", label: "Take it to the village" }],
			fragile: 3.2, limit: 180, stars: { time: [62, 84] } },
		{ id: "coins", ch: "road", icon: "🪙", name: "Coin hunt", car: "buggy", world: "earth", start: "track", desc: "15 gold coins hidden around the fields. Find them all.",
			coins: { n: 15, x: 0, z: 40, r: 330, seed: 7, gap: 45 }, limit: 300, stars: { time: [120, 170] } },
		{ id: "fire", ch: "road", icon: "🔥", name: "Barn fire!", car: "fire", world: "earth", start: "track", desc: "The barn at Sunny Farm is on fire. Get the fire truck there and park next to it.",
			steps: [{ t: "stop", at: "farm", wait: 5, say: "Spraying water…", label: "Park at the burning barn", fire: true }], limit: 160, stars: { time: [42, 58] } },
		{ id: "chase", ch: "road", icon: "🚓", name: "Police chase", car: "police", world: "earth", start: "track", desc: "A speeding muscle car is racing round the track. Stay right behind it for 8 seconds to pull it over.",
			chase: { car: "muscle", need: 8, near: 16, v: 36, ahead: 70 }, limit: 100, stars: { time: [32, 55] } },
		{ id: "rally", ch: "road", icon: "🏔", name: "Country rally", car: "rally", world: "earth", start: "track", desc: "A 12-gate rally stage across the open country. Cut corners where you can.",
			route: { pts: [[-150, 180], [-280, 250], [-450, 150], [-520, -60], [-320, -200], [-200, -420], [0, -400], [380, -250], [480, -60], [330, 300], [200, 420], [0, 250]] }, limit: 300, stars: { time: [115, 150] } },
		{ id: "rescue", ch: "road", icon: "🚑", name: "Mine rescue", car: "ambulance", world: "earth", start: "track", desc: "A miner is hurt at the old mine. Bring them to the hospital, and drive smoothly.",
			steps: [{ t: "stop", at: "mine", wait: 3, say: "Lifting the patient in…", label: "Get to the old mine" }, { t: "stop", at: "hospital", wait: 2, say: "Safe at the hospital!", label: "Drive to the hospital" }],
			fragile: 3.6, limit: 210, stars: { time: [80, 108] } },
		{ id: "forklift", ch: "road", icon: "🏗️", name: "Warehouse shift", car: "forklift", world: "earth", start: { at: { x: -100, z: -70, yaw: Math.PI / 2 } }, desc: "Three loaded pallets have to go to the blue circle. Drive the forks under a pallet, lift it (E), carry it over and set it down (Q).",
			cargo: [[-88, -70, Math.PI / 2, [["crate", 0.5]]], [-88, -78, Math.PI / 2, [["crate", 0.5], ["crate", 1.51]]], [-88, -62, Math.PI / 2, [["crate", 0.5]]]], steps: [{ t: "cargo", n: 3, x: -66, z: -70, r: 5, label: "Bring the pallets to the blue circle" }], limit: 330, stars: { time: [130, 190] } },
		{ id: "shuttle", ch: "road", icon: "🚕", name: "Airport shuttle", car: "taxi", world: "earth", start: "track", desc: "Pick up a passenger in the village and get them to Mountain Airport before the flight leaves.",
			steps: [{ t: "stop", at: "village", wait: 1.5, say: "Passenger on board", label: "Pick up the passenger in the village" }, { t: "stop", at: "apron", wait: 1.5, say: "Made the flight!", label: "Drive to Mountain Airport (north)" }],
			limit: 220, stars: { time: [78, 104] } },
		{ id: "stunt", ch: "road", icon: "🤸", name: "Stunt show", car: "monster", world: "earth", start: "track", desc: "Three tricks for the crowd: a 35 m jump, 2.5 seconds in the air, and a flip you land on your wheels.",
			goals: [{ k: "jump", v: 35, label: "Jump 35 m" }, { k: "air", v: 2.5, label: "2.5 s in the air" }, { k: "flip", label: "Land a flip or roll" }], limit: 180, stars: { goals: true } },
		{ id: "parking", ch: "road", icon: "🅿️", name: "Parking test", car: "hatch", world: "earth", start: { at: { x: PK[0] - 26, z: PK[1], yaw: Math.PI / 2 } }, desc: "Three parking spaces: a wide one at the side of the road, one between two cars, and a tight one. Don't push the parked cars.",
			pad: [PK[0] + 14, PK[1] - 2, 96, 22],
			parked: [["sedan", "#3b6ea5", -7.4, 3.2, 1], ["suv", "#7a3b3b", 7.4, 3.2, 1], ["taxi", "#f5c518", 18.7, -7, 0], ["sedan", "#e8e8e8", 25.3, -7, 0], ["muscle", "#2e7d4f", 37, 3.2, 1], ["hatch", "#d08a2a", 50.6, 3.2, 1]].map(function (q) { return [q[0], q[1], PK[0] + q[2], PK[1] + q[3], q[4] ? Math.PI / 2 : 0]; }),
			steps: [{ t: "park", x: PK[0], z: PK[1] + 3.2, yaw: Math.PI / 2, len: 9.4, wid: 2.9, label: "Park at the side of the road, between the two cars" }, { t: "park", x: PK[0] + 22, z: PK[1] - 7, yaw: 0, len: 5.8, wid: 3.4, label: "Now the space between the two cars" }, { t: "park", x: PK[0] + 44, z: PK[1] + 3.2, yaw: Math.PI / 2, len: 8.4, wid: 2.9, label: "The tight one: drive past it, then back in" }],
			limit: 270, stars: { time: [80, 130] } },
		{ id: "busround", ch: "road", icon: "🚌", name: "Bus round", car: "bus", world: "earth", start: "track", desc: "Pick people up at the bakery and the village and take them where they want to go. Stop in the circle, and drive smoothly: they are standing.",
			steps: [{ t: "stop", at: "village", wait: 2.5, on: 4, say: "4 people get on", label: "Pick up 4 people in the village" }, { t: "stop", at: "farm", wait: 2, off: 2, say: "2 people get off", label: "2 people want to go to Sunny Farm" }, { t: "stop", at: "bakery", wait: 2.5, on: 5, say: "5 people get on", label: "Pick up 5 people at the bakery" }, { t: "stop", at: "hospital", wait: 2, off: 7, say: "Everybody is there!", label: "Take all 7 to the hospital" }],
			fragile: 3.6, limit: 330, stars: { time: [140, 185] } },
		{ id: "first", ch: "air", icon: "🛫", name: "First flight", car: "plane", world: "earth", start: "runway", desc: "Take off, fly the circuit through 5 gates and land back on the runway. The softer the landing, the more stars.",
			steps: [{ t: "go", x: 450, z: 180, h: 50, r: 32 }, { t: "go", x: 700, z: 420, h: 70, r: 32 }, { t: "go", x: 300, z: 650, h: 80, r: 32 }, { t: "go", x: -450, z: 560, h: 70, r: 32 }, { t: "go", x: -700, z: 330, h: 55, r: 32 }, { t: "go", x: -560, z: 180, h: 30, r: 32, label: "Line up with the runway" }, { t: "land", rw: "main" }],
			limit: 420, stars: { land: true } },
		{ id: "hop", ch: "air", icon: "🗻", name: "Airport hop", car: "plane", world: "earth", start: "runway", desc: "Fly from the little track airfield to Mountain Airport in the north and land there.",
			steps: [{ t: "go", x: 500, z: 0, h: 70, r: 34 }, { t: "go", x: 820, z: -380, h: 70, r: 34 }, { t: "go", x: 560, z: -620, h: 35, r: 34, label: "Line up with the big runway" }, { t: "land", rw: "airport" }],
			limit: 360, stars: { land: true } },
		{ id: "heli", ch: "air", icon: "🚁", name: "Mountain rescue", car: "heli", world: "earth", start: "runway", desc: "A hiker is stuck on top of Eagle Peak, far in the west. Fly the helicopter up there, land next to them, then fly them to the hospital.",
			steps: [{ t: "stop", at: "peak", r: 14, wait: 3, say: "Helping the hiker in…", label: "Land on Eagle Peak (west)" }, { t: "stop", at: "hospital", r: 14, wait: 2, say: "Safe at the hospital!", label: "Fly to the hospital" }],
			limit: 300, stars: { time: [115, 160] } },
		{ id: "glide", ch: "air", icon: "🪂", name: "Engine failure!", car: "plane", world: "earth", start: { air: { x: -850, z: 180, y: 145, yaw: Math.PI / 2, v: 44 } }, noEngine: true,
			desc: "The engine has stopped. Glide down and land on the runway ahead, with no power at all.", steps: [{ t: "land", rw: "main" }], limit: 240, stars: { land: true } },
		{ id: "airliner", ch: "air", icon: "🛬", name: "Round-the-world hop", car: "airliner", world: "earth", start: "runway", desc: "Take the airliner off, fly out over the east edge of the map, come back in from the west (planes fly round the world here) and land on the same runway.",
			steps: [{ t: "go", x: 1100, z: -620, h: 80, r: 95, label: "Climb out to the east edge" }, { t: "go", x: -1080, z: -620, h: 40, r: 80, label: "Back in from the west: line up" }, { t: "land", rw: "airport" }],
			limit: 420, stars: { land: true } },
		{ id: "sonic", ch: "air", icon: "💥", name: "Sound barrier", car: "fighter", world: "earth", start: "runway", desc: "Take the fighter up, light the afterburner (full throttle) and go faster than sound (1,225 km/h), then land back at Mountain Airport.",
			steps: [{ t: "speed", v: 340, label: "Go faster than sound: 1,225 km/h" }, { t: "land", rw: "airport", label: "Slow down and land at Mountain Airport" }], limit: 420, stars: { land: true } },
		{ id: "bandits", ch: "air", icon: "⚔️", name: "Bandits!", car: "fighter", world: "earth", start: "air", desc: "Three computer fighters are coming. Shoot down as many as you can in 3 minutes: 1, 3 and 5 kills for the stars.",
			dogfight: { n: 3, lvl: "easy", sec: 180 }, limit: 200, stars: { kills: [1, 3, 5] } },
		{ id: "moon", ch: "space", icon: "🌙", name: "Moon coins", car: "rover", world: "moon", start: "track", desc: "10 coins scattered across the craters. One-sixth gravity: don't fly off the bumps!",
			coins: { n: 10, x: 0, z: 0, r: 260, seed: 11, gap: 50 }, limit: 360, stars: { time: [150, 210] } },
		{ id: "mars", ch: "space", icon: "🧪", name: "Mars samples", car: "rover", world: "mars", start: "track", desc: "Collect rock samples at 3 sites and bring them back to the base.",
			steps: [{ t: "stop", x: 200, z: 0, wait: 2, say: "Drilling…", label: "Sample site 1" }, { t: "stop", x: -150, z: 180, wait: 2, say: "Drilling…", label: "Sample site 2" }, { t: "stop", x: 0, z: -220, wait: 2, say: "Drilling…", label: "Sample site 3" }, { t: "stop", x: 0, z: 0, wait: 1.5, say: "Samples home!", label: "Back to base" }],
			limit: 360, stars: { time: [125, 170] } },
		{ id: "ceres", ch: "space", icon: "🚀", name: "Ceres long jump", car: "buggy", world: "ceres", start: "track", desc: "Gravity here is 3% of Earth's. Jump 150 m, stay in the air 15 seconds and land a flip.",
			goals: [{ k: "jump", v: 150, label: "Jump 150 m" }, { k: "air", v: 15, label: "15 s in the air" }, { k: "flip", label: "Land a flip or roll" }], limit: 240, stars: { goals: true } }
	];
	C.mission = function (id) { for (var i = 0; i < C.MISSIONS.length; i++) if (C.MISSIONS[i].id === id) return C.MISSIONS[i]; return null; };
	/* coins spread over a disc, seeded, at least gap apart and 25 m from the middle */
	C.coinSpots = function (o, ter) {
		var r = C.rng(o.seed || 1), out = [], tries = 0;
		while (out.length < o.n && tries++ < 5000) {
			var a = r() * Math.PI * 2, d = 25 + Math.sqrt(r()) * (o.r - 25), x = o.x + Math.sin(a) * d, z = o.z + Math.cos(a) * d;
			if (out.some(function (q) { return Math.hypot(q.x - x, q.z - z) < (o.gap || 30); })) continue;
			if (o.avoid && o.avoid(x, z)) continue;
			out.push({ x: x, z: z, y: (ter ? ter.height(x, z) : 0) + 1.3 });
		}
		return out;
	};
	/* the mission's steps with every point placed (y from the ground) */
	C.missionPlan = function (m, ter) {
		var H = function (x, z) { return ter ? ter.height(x, z) : 0; }, steps = [];
		if (m.route && m.route.oval) {
			var L = C.trackLength(), n = Math.max(3, Math.round(L / (m.route.every || 75)));
			for (var lap = 0; lap < m.route.laps; lap++) for (var i = 1; i <= n; i++) {
				var p = C.trackPoint(i / n * L), last = lap === m.route.laps - 1 && i === n;
				steps.push({ t: "go", x: p.x, z: p.z, y: H(p.x, p.z), r: C.TRACK.width * 0.8, ground: true, dir: p.dir, label: last ? "Finish line!" : "Lap " + (lap + 1) + " of " + m.route.laps });
			}
		} else if (m.route) {
			m.route.pts.forEach(function (q, i) { steps.push({ t: "go", x: q[0], z: q[1], y: H(q[0], q[1]), r: 13, ground: true, label: i === m.route.pts.length - 1 ? "Last gate!" : "Gate " + (i + 1) + " of " + m.route.pts.length }); });
		} else (m.steps || []).forEach(function (s0) {
			var s = Object.assign({}, s0), at = s.at ? C.PLACES[s.at] : null;
			if (at) { s.x = at[0]; s.z = at[1]; s.name = at[2]; }
			if (s.t === "go" || s.t === "stop" || s.t === "cargo") { s.y = H(s.x, s.z) + (s.h || 0); s.ground = !s.h; s.r = s.r || (s.t === "stop" ? 10 : 13); }
			if (s.t === "park") { s.y = H(s.x, s.z); s.ground = true; s.r = s.wid / 2; }
			if (s.t === "land") { var R = s.rw === "airport" ? C.AIRPORT : C.RUNWAY; s.R = R; s.x = R.x; s.z = R.z; s.y = 0; s.label = s.label || "Land on the " + (R.big ? R.name : "runway") + " and stop"; }
			steps.push(s);
		});
		/* air gates face the next point */
		steps.forEach(function (s, i) {
			if (s.t !== "go" || s.ground) return;
			var nx = steps[i + 1] && steps[i + 1].x != null ? steps[i + 1] : null, px = i > 0 && steps[i - 1].x != null ? steps[i - 1] : null;
			var a = nx || s, b = px || { x: s.x - (nx ? nx.x - s.x : 1), z: s.z - (nx ? nx.z - s.z : 0) };
			var dx = (nx ? nx.x : s.x) - (px ? px.x : b.x), dz = (nx ? nx.z : s.z) - (px ? px.z : b.z), d = Math.hypot(dx, dz) || 1; void a;
			s.nx = dx / d; s.nz = dz / d;
			if (!s.label) s.label = "Fly through gate " + (steps.slice(0, i + 1).filter(function (q) { return q.t === "go"; }).length);
		});
		return { steps: steps, coins: m.coins ? C.coinSpots(m.coins, ter) : null };
	};
	C.missionNew = function (m, plan) { return { i: 0, t0: null, now: 0, done: false, fail: null, got: plan && plan.coins ? plan.coins.map(function () { return false; }) : null, n: 0, near: 0, wait: 0, loaded: false, sink: null, goals: {}, kills: 0, stars: 0 }; };
	C.missionTime = function (st) { return st.t0 == null ? 0 : st.now - st.t0; };
	/* closest distance from point c to the segment a-b (3D) */
	function segDist(a, b, c) { var ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], L2 = ux * ux + uy * uy + uz * uz, t = L2 ? Math.max(0, Math.min(1, ((c[0] - a[0]) * ux + (c[1] - a[1]) * uy + (c[2] - a[2]) * uz) / L2)) : 0; return Math.hypot(a[0] + ux * t - c[0], a[1] + uy * t - c[1], a[2] + uz * t - c[2]); }
	C.missionSegDist = segDist;
	/* one tick. s = {t (s), p, pp ([x, y, z] now / before), v (ground speed m/s), V (air speed), ground (wheels down), g (felt g, smoothed),
	   touch ({sink, rw: runway object or null} at a touchdown), air ({t, dist, flip} when a jump ends), chaseD (m to the fleeing car), wreck}.
	   Returns events: {t: "start" | "step" (i = the step just done) | "coin" (k) | "load" | "goal" (k) | "done" | "fail" (why) | "near"} */
	/* is a car (middle x, z, heading yaw, kind) inside the painted space g? Nose in or nose out both count. */
	C.inBay = function (g, car, x, z, yaw) {
		var d = C.CARS[car], dx = x - g.x, dz = z - g.z, sn = Math.sin(g.yaw), cs = Math.cos(g.yaw), da = Math.abs(Math.sin(yaw - g.yaw));
		return Math.abs(dx * sn + dz * cs) <= (g.len - d.l) / 2 + 0.3 && Math.abs(dx * cs - dz * sn) <= (g.wid - d.w) / 2 + 0.25 && da < 0.3;
	};
	C.missionStep = function (st, m, plan, s) {
		var ev = [], steps = plan.steps;
		st.now = s.t; if (st.done || st.fail) return ev;
		if (st.t0 == null) { st.t0 = s.t; ev.push({ t: "start" }); }
		var el = st.now - st.t0;
		function finish() { st.done = true; st.time = el; st.stars = C.missionStars(m, st); ev.push({ t: "done", stars: st.stars, time: el }); }
		function fail(why) { st.fail = why; ev.push({ t: "fail", why: why }); }
		if (s.wreck && !m.dogfight) { fail(m.car && C.CARS[m.car] && C.CARS[m.car].fly ? "The plane crashed." : "The vehicle is wrecked."); return ev; }
		if (m.fragile && st.loaded && s.g > m.fragile) { fail(m.id === "busround" ? "Too rough: somebody fell over (" + s.g.toFixed(1) + " g)." : m.id === "rescue" ? "Too rough: the patient got hurt (" + s.g.toFixed(1) + " g)." : "Too rough: the cargo broke (" + s.g.toFixed(1) + " g)."); return ev; }
		if (m.parked && s.push > 0.5) { fail("You pushed a parked car."); return ev; }
		if (plan.coins) {
			plan.coins.forEach(function (c, k) { if (!st.got[k] && Math.hypot(c.x - s.p[0], c.z - s.p[2]) < 4.2 && Math.abs(c.y - s.p[1]) < 6) { st.got[k] = true; st.n++; ev.push({ t: "coin", k: k, n: st.n }); } });
			if (st.n >= plan.coins.length) finish();
		} else if (m.chase) {
			if (s.chaseD != null && s.chaseD < m.chase.near) { st.near += s.dt || 0; ev.push({ t: "near" }); }
			if (st.near >= m.chase.need) finish();
		} else if (m.goals) {
			if (s.air) {
				m.goals.forEach(function (g) {
					if (st.goals[g.k]) return;
					var ok = g.k === "jump" ? s.air.dist >= g.v : g.k === "air" ? s.air.t >= g.v : g.k === "flip" ? !!s.air.flip : false;
					if (ok) { st.goals[g.k] = true; ev.push({ t: "goal", k: g.k, label: g.label }); }
				});
			}
			var nG = Object.keys(st.goals).length; st.n = nG;
			if (nG >= m.goals.length) finish();
			else if (el >= m.limit) { if (nG) finish(); else fail("Time's up: no tricks landed."); }
			return ev;
		} else if (m.dogfight) {
			return ev; /* the page ends it from the dogfight's result (C.missionDogfight) */
		} else {
			var g = steps[st.i];
			if (g) {
				var hit = false;
				if (g.t === "go") {
					if (g.ground) hit = Math.hypot(g.x - s.p[0], g.z - s.p[2]) < g.r && Math.abs(s.p[1] - g.y) < 25;
					else hit = segDist(s.pp || s.p, s.p, [g.x, g.y, g.z]) < g.r;
				} else if (g.t === "stop") {
					var inside = Math.hypot(g.x - s.p[0], g.z - s.p[2]) < g.r && s.v < 2.5 && s.ground;
					st.wait = inside ? st.wait + (s.dt || 0) : 0;
					if (inside && st.wait > 0 && !g._said) { g._said = true; ev.push({ t: "say", say: g.say }); }
					hit = st.wait >= (g.wait || 1);
				} else if (g.t === "park") {
					st.wait = s.ground && s.v < 0.4 && C.inBay(g, m.car, s.p[0], s.p[2], s.yaw || 0) ? st.wait + (s.dt || 0) : 0; hit = st.wait >= 0.8;
				} else if (g.t === "cargo") { /* s.cargo = how many loads stand in the circle, off the forks */
					var had = st.n; st.n = Math.min(g.n, s.cargo || 0); if (st.n > had) ev.push({ t: "cargo", n: st.n, of: g.n });
					st.wait = st.n >= g.n ? st.wait + (s.dt || 0) : 0; hit = st.wait >= 0.4;
				} else if (g.t === "speed") hit = (s.V || 0) >= g.v;
				else if (g.t === "land") {
					if (s.touch) {
						if (s.touch.rw === g.R) { st.sink = st.sink == null ? s.touch.sink : st.sink; ev.push({ t: "touch", sink: s.touch.sink, on: true }); }
						else { st.offTouch = true; ev.push({ t: "touch", sink: s.touch.sink, on: false }); }
					}
					if (st.sink != null && s.ground && s.v < 5) {
						if (C.onRunway(s.p[0], s.p[2], 6, g.R)) hit = true;
						else { fail("You rolled off the runway."); return ev; }
					}
					if (st.sink != null && !s.ground && (s.agl || 0) > 15) st.sink = null; /* took off again: a go-around */
					if (st.offTouch && st.sink == null && s.ground && s.v < 3) { fail("You came down off the runway."); return ev; } /* stopped on the grass */
				}
				if (hit) {
					if (g.t === "stop" && m.fragile && st.i === 0) st.loaded = true;
					st.wait = 0; st.pax = (st.pax || 0) + (g.on || 0) - (g.off || 0); ev.push({ t: "step", i: st.i, say: g.t === "park" ? "Parked!" : g.say }); st.i++;
					if (st.i >= steps.length) finish();
				}
			}
		}
		if (!st.done && !st.fail && el >= m.limit) fail("Time's up!");
		return ev;
	};
	/* dogfight missions end with the round: kills decide */
	C.missionDogfight = function (st, m, kills) { st.kills = kills; st.time = C.missionTime(st); var s = C.missionStars(m, st); if (s > 0) { st.done = true; st.stars = s; } else st.fail = "No kills this time. Try again!"; return s; };
	C.missionStars = function (m, st) {
		var S = m.stars || {};
		if (S.time) { var t = st.time != null ? st.time : C.missionTime(st); return t <= S.time[0] ? 3 : t <= S.time[1] ? 2 : 1; }
		if (S.land) { var k = st.sink == null ? 9 : st.sink; return k < 1.2 ? 3 : k < 2.5 ? 2 : k < 6 ? 1 : 0; }
		if (S.kills) { var n = st.kills || 0; return n >= S.kills[2] ? 3 : n >= S.kills[1] ? 2 : n >= S.kills[0] ? 1 : 0; }
		if (S.goals) return Math.min(3, Object.keys(st.goals || {}).length);
		return 1;
	};
	/* what to do now, for the HUD */
	C.missionGoalText = function (m, plan, st) {
		if (plan.coins) return "Coins: " + st.n + " / " + plan.coins.length;
		if (m.chase) return "Stay close: " + Math.min(m.chase.need, st.near).toFixed(1) + " / " + m.chase.need + " s";
		if (m.goals) return m.goals.map(function (g) { return (st.goals[g.k] ? "✓ " : "○ ") + g.label; }).join("  ");
		if (m.dogfight) return "Kills: " + (st.kills || 0);
		var g = plan.steps[st.i]; if (!g) return "";
		if (g.t === "cargo") return g.label + ": " + st.n + " / " + g.n;
		return g.label || (g.t === "stop" ? "Stop at " + (g.name || "the marker") : "Go");
	};
	/* saved progress: {id: {s: stars, t: best time, d: day}}; chapter unlocks need stars */
	C.missionTotal = function (P) { var n = 0; C.MISSIONS.forEach(function (m) { n += (P[m.id] && P[m.id].s) || 0; }); return n; };
	C.missionUnlocked = function (P, ch, all) { if (all) return true; for (var i = 0; i < C.MISSION_CH.length; i++) if (C.MISSION_CH[i][0] === ch) return C.missionTotal(P) >= C.MISSION_CH[i][2]; return true; };
	C.missionSave = function (P, m, st, day) {
		var o = P[m.id] || { s: 0 }, better = st.stars > (o.s || 0) || (st.stars === (o.s || 0) && st.time != null && (o.t == null || st.time < o.t));
		if (better) P[m.id] = { s: Math.max(st.stars, o.s || 0), t: st.time != null ? Math.round(st.time * 100) / 100 : o.t, d: day || o.d };
		return better;
	};
	C.missionNext = function (id) { var i = C.MISSIONS.findIndex(function (m) { return m.id === id; }); return C.MISSIONS[(i + 1) % C.MISSIONS.length]; };

	if (typeof module !== "undefined" && module.exports) module.exports = C; else root.MESCar = C;
})(typeof window !== "undefined" ? window : this);
